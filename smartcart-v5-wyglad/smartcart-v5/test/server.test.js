const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDelivery, normalizeOffer, normalizeImmersiveStore, safeHttpUrl } = require('../offers');

test('rozpoznaje darmową dostawę', () => {
  assert.deepEqual(parseDelivery('Darmowa dostawa'), { amount: 0, label: 'Darmowa dostawa (podana przez źródło)', sourceKnown: true });
});
test('rozpoznaje cenę dostawy w złotówkach', () => {
  assert.equal(parseDelivery('Dostawa: 12,99 zł').amount, 12.99);
  assert.equal(parseDelivery('Shipping 8 PLN').amount, 8);
});
test('nie zgaduje kosztu dostawy i nie myli EUR z PLN', () => {
  assert.equal(parseDelivery('Delivery 5 EUR').amount, null);
  assert.equal(parseDelivery('Koszt dostawy zależy od adresu').amount, null);
});
test('nie przyjmuje linków innych niż HTTP/HTTPS', () => {
  assert.equal(safeHttpUrl('javascript:alert(1)'), '');
  assert.equal(safeHttpUrl('https://example.com'), 'https://example.com/');
});
test('nie uznaje ceny produktu i dostawy za końcowy koszt checkoutu', () => {
  const offer = normalizeOffer({ title: 'Test', extracted_price: 100, currency: 'PLN', delivery: 'Dostawa: 10 zł' }, 0);
  assert.equal(offer.total, null);
  const unknown = normalizeOffer({ title: 'Test', extracted_price: 100, currency: 'PLN' }, 1);
  assert.equal(unknown.total, null);
  const foreign = normalizeOffer({ title: 'Test', extracted_price: 100, currency: 'EUR', delivery: 'Free delivery' }, 2);
  assert.equal(foreign.price, null);
  assert.equal(foreign.total, null);
});

test('brak ceny nie jest traktowany jako 0 zł', () => {
  const offer = normalizeOffer({ title: 'Bez ceny', extracted_price: null, delivery: 'Darmowa dostawa' }, 3);
  assert.equal(offer.price, null);
  assert.equal(offer.total, null);
});


test('optymalizator koszyka minimalizuje koszt produktów i nalicza dostawę raz na sklep', () => {
  const optimize = require('../public/basket-optimizer');
  const result = optimize([
    { query: 'A', offers: [
      { store: 'Sklep X', price: 100, delivery: 15, total: 115, baseCost: 100, costComplete: true },
      { store: 'Sklep Y', price: 90, delivery: 20, total: 110, baseCost: 90, costComplete: true }
    ]},
    { query: 'B', offers: [
      { store: 'Sklep X', price: 80, delivery: 15, total: 95, baseCost: 80, costComplete: true },
      { store: 'Sklep Y', price: 100, delivery: 20, total: 120, baseCost: 100, costComplete: true }
    ]}
  ]);
  // X: 100 + 80 + 15 = 195; Y: 90 + 100 + 20 = 210.
  assert.equal(result.cost, 195);
  assert.deepEqual(result.stores, ['Sklep X']);
  assert.equal(result.shipping, 15);
});

test('optymalizator potrafi rozdzielić zakupy, gdy łączna kwota jest niższa', () => {
  const optimize = require('../public/basket-optimizer');
  const result = optimize([
    { query: 'A', offers: [
      { store: 'Sklep X', price: 100, delivery: 25, total: 125, baseCost: 100, costComplete: true },
      { store: 'Sklep Y', price: 70, delivery: 10, total: 80, baseCost: 70, costComplete: true }
    ]},
    { query: 'B', offers: [
      { store: 'Sklep X', price: 50, delivery: 25, total: 75, baseCost: 50, costComplete: true },
      { store: 'Sklep Y', price: 100, delivery: 10, total: 110, baseCost: 100, costComplete: true }
    ]}
  ]);
  // X dla B (50+25) i Y dla A (70+10) = 155, taniej niż jeden sklep.
  assert.equal(result.cost, 155);
  assert.equal(result.stores.length, 2);
});

test('optymalizator pomija oferty jawnie niedostępne i zgłasza brak opcji', () => {
  const optimize = require('../public/basket-optimizer');
  const result = optimize([{ query: 'A', offers: [
    { store: 'Sklep X', price: 10, delivery: 0, unavailable: true }
  ]}]);
  assert.equal(result.impossibleIndex, 0);
});


test('normalizuje dodatkowych sprzedawców z Google Immersive Product', () => {
  const offer = normalizeImmersiveStore({
    name: 'Sklep Test', title: 'Produkt X', extracted_price: 123.45, price: '123,45 zł',
    shipping: 'Free', checkout_total: 123.45, total_includes_shipping: true, fees_included: true, link: 'https://example.com/product', details_and_offers: ['In stock online']
  }, 20);
  assert.equal(offer.store, 'Sklep Test');
  assert.equal(offer.price, 123.45);
  assert.equal(offer.delivery, 0);
  assert.equal(offer.total, 123.45);
  assert.equal(offer.unavailable, false);
});

test('nie przyjmuje sprzedawcy bez jawnej ceny liczbowej', () => {
  const offer = normalizeImmersiveStore({ name: 'Sklep', price: 'Cena nieznana', link: 'https://example.com' }, 21);
  assert.equal(offer.price, null);
});

const { scoreProductMatch, annotateOffers } = require('../product-matcher');

test('dopasowuje zgodny numer modelu i nazwę produktu', () => {
  const match = scoreProductMatch('Samsung 990 PRO 2TB', 'Dysk Samsung 990 PRO 2TB NVMe');
  assert.equal(match.exactModel, true);
  assert.ok(match.score >= 75);
});
test('nie oznacza innego numeru modelu jako zgodnego', () => {
  const match = scoreProductMatch('iPhone 16 Pro 256GB', 'Apple iPhone 15 Pro 256GB');
  assert.equal(match.exactModel, false);
  assert.ok(match.score < 60);
});
test('oznacza oferty etykietą dopasowania bez zmiany danych cenowych', () => {
  const result = annotateOffers('Kingston Fury 32GB DDR5', [{ title: 'Kingston Fury 32GB DDR5', price: 200, total: 210 }]);
  assert.equal(result[0].price, 200);
  assert.equal(result[0].total, 210);
  assert.equal(typeof result[0].matchScore, 'number');
});

const { interpretQuery, rankOffers, parseBudget } = require('../smart-search');

test('rozpoznaje kategorię i budżet z naturalnego zapytania', () => {
  const intent=interpretQuery('telefon Samsung do 2000 zł z 256 GB');
  assert.equal(intent.category,'telefon');
  assert.equal(intent.budget,2000);
  assert.ok(intent.attributes.some(item=>item.value==='256 GB'));
  assert.match(intent.searchQuery,/samsung/);
  assert.doesNotMatch(intent.searchQuery,/2000/);
});
test('poprawia popularną literówkę bez zmiany numeru modelu', () => {
  const intent=interpretQuery('telofon samsng 256 GB');
  assert.match(intent.searchQuery,/telefon/);
  assert.match(intent.searchQuery,/samsung/);
  assert.match(intent.searchQuery,/256/);
});
test('nie usuwa numerów modelu ani pojemności z zapytania', () => {
  const intent=interpretQuery('Samsung 990 PRO 2TB');
  assert.match(intent.searchQuery,/990/);
  assert.match(intent.searchQuery,/2tb/);
});
test('priorytetyzuje oferty mieszczące się w budżecie', () => {
  const intent=interpretQuery('telefon do 2000 zł');
  const ranked=rankOffers([
    {title:'Telefon A',price:1800,total:1850,matchScore:90},
    {title:'Telefon B',price:2100,total:2150,matchScore:98}
  ],intent);
  assert.equal(ranked[0].withinBudget,true);
});
test('wyciąga budżet tylko z jawnej kwoty granicznej', () => {
  assert.equal(parseBudget('telefon do 1500 zł'),1500);
  assert.equal(parseBudget('Samsung S24 256 GB'),null);
});


const { checkRateLimit, getCached, setCached } = require('../server');

test('ogranicza serię zapytań z jednego źródła', () => {
  const key = 'test-rate-limit-' + Date.now();
  for (let i = 0; i < 30; i += 1) assert.equal(checkRateLimit(key, 1000).allowed, true);
  assert.equal(checkRateLimit(key, 1000).allowed, false);
});

test('cache wyszukiwania zwraca kopię danych i wygasa po TTL', () => {
  const key = 'test-cache-' + Date.now();
  const value = { offers: [{ price: 123 }] };
  setCached(key, value, 1000);
  const cached = getCached(key, 1001);
  assert.deepEqual(cached, value);
  cached.offers[0].price = 999;
  assert.equal(getCached(key, 1002).offers[0].price, 123);
  assert.equal(getCached(key, 46_001), null);
});


const { rankComparisonOffers, summarizeComparison, getComparisonMatchLabel } = require('../public/comparison');

test('porównanie sortuje tylko znane koszty całkowite przed nieznanymi', () => {
  const ranked = rankComparisonOffers([
    { store: 'Sklep A', price: 90, total: null, deliveryText: 'Dostawa nieznana' },
    { store: 'Sklep B', price: 100, total: 110 },
    { store: 'Sklep C', price: 80, total: 105 }
  ]);
  assert.deepEqual(ranked.map(offer => offer.store), ['Sklep C', 'Sklep B', 'Sklep A']);
});

test('porównanie umieszcza niedostępne oferty na końcu i usuwa duplikaty', () => {
  const ranked = rankComparisonOffers([
    { store: 'Sklep A', link: 'https://a.example/p', total: 100 },
    { store: 'Sklep A', link: 'https://a.example/p', total: 100 },
    { store: 'Sklep B', link: 'https://b.example/p', total: 50, unavailable: true }
  ]);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].store, 'Sklep A');
  assert.equal(ranked[1].unavailable, true);
});

test('podsumowanie nie uznaje nieznanej dostawy za pełny koszt', () => {
  const summary = summarizeComparison({ offers: [
    { store: 'Sklep A', price: 90, total: null, matchScore: 99 },
    { store: 'Sklep B', price: 100, total: 110, exactModelMatch: true },
    { store: 'Sklep C', price: 80, total: 100, unavailable: true }
  ]});
  assert.equal(summary.offerCount, 3);
  assert.equal(summary.availableCount, 2);
  assert.equal(summary.knownTotalCount, 1);
  assert.equal(summary.bestOffer.store, 'Sklep B');
  assert.equal(summary.exactModelCount, 1);
});

test('etykieta dopasowania odróżnia zgodny model od samej nazwy', () => {
  assert.equal(getComparisonMatchLabel({ exactModelMatch: true, matchScore: 80 }), 'Zgodny model');
  assert.equal(getComparisonMatchLabel({ exactModelMatch: false, matchScore: 50 }), 'Sprawdź wariant');
  assert.equal(getComparisonMatchLabel({}), 'Dopasowanie nieznane');
});


const { extractSpecs, compareSpecs, median, analyzeOffers } = require('../public/intelligence');

test('wyciąga podstawowe parametry techniczne z nazwy produktu', () => {
  const specs = extractSpecs('Laptop Ryzen 7 8845HS RTX 4060 16GB RAM 1TB SSD 165Hz');
  assert.equal(specs.cpu, 'Ryzen 7 8845HS');
  assert.equal(specs.gpu, 'RTX 4060');
  assert.equal(specs.ram, '16GB RAM');
  assert.equal(specs.storage, '1TB');
  assert.equal(specs.refreshRate, '165Hz');
});

test('wykrywa różnicę w modelu GPU i brak parametru w opisie', () => {
  const result = compareSpecs('Laptop RTX 5070 32GB RAM 1TB SSD', 'Laptop RTX 5060 32GB RAM');
  assert.equal(result.conflicts[0].key, 'gpu');
  assert.equal(result.matched.includes('ram'), true);
  assert.equal(result.missing.includes('storage'), true);
});

test('nie myli samej pamięci RAM z pojemnością dysku', () => {
  const specs = extractSpecs('Kingston Fury 32GB DDR5 6000');
  assert.equal(specs.ram, '32GB DDR5');
  assert.equal(specs.storage, undefined);
});

test('wylicza medianę i nie tworzy sygnału ceny bez trzech zgodnych modeli', () => {
  assert.equal(median([100, 80, 120, 90]), 95);
  const offers = analyzeOffers('produkt', [
    { title: 'Produkt X', total: 100, matchScore: 90, exactModelMatch: true },
    { title: 'Produkt X', total: 80, matchScore: 90, exactModelMatch: true }
  ]);
  assert.equal(offers.some(offer => offer.intelligence.priceSignal), false);
});

test('sygnalizuje cenę wyraźnie poniżej mediany tylko dla zgodnego modelu', () => {
  const offers = analyzeOffers('RTX 5070 1TB', [
    { title: 'RTX 5070 1TB', total: 1000, matchScore: 95, exactModelMatch: true },
    { title: 'RTX 5070 1TB', total: 1000, matchScore: 95, exactModelMatch: true },
    { title: 'RTX 5070 1TB', total: 1000, matchScore: 95, exactModelMatch: true },
    { title: 'RTX 5070 1TB', total: 700, matchScore: 95, exactModelMatch: true },
    { title: 'RTX 5060 1TB', total: 300, matchScore: 40, exactModelMatch: false }
  ]);
  assert.equal(offers.find(offer => offer.total === 700).intelligence.priceSignal.type, 'low');
  assert.equal(offers.find(offer => offer.total === 300).intelligence.priceSignal, undefined);
  assert.match(offers.find(offer => offer.total === 700).intelligence.priceSignal.detail, /nie dowodzi oszustwa/);
});

test('ocena jakości nie zastępuje ani nie zmienia ceny źródłowej', () => {
  const [offer] = analyzeOffers('Samsung 990 PRO 2TB', [
    { title: 'Samsung 990 PRO 2TB SSD', price: 500, total: 510, matchScore: 95, exactModelMatch: true }
  ]);
  assert.equal(offer.price, 500);
  assert.equal(offer.total, 510);
  assert.ok(offer.intelligence.qualityScore >= 0 && offer.intelligence.qualityScore <= 100);
});

test('rozpoznaje kategorię i porównuje parametry wędzisk', () => {
  const result = compareSpecs('wędka spinningowa 2,7m 10-30g carbon', 'Wędzisko spinning 2,7m 10-30g carbon');
  assert.equal(result.category.id, 'fishing_rod');
  assert.equal(result.matched.length, 3);
  assert.equal(result.conflicts.length, 0);
});
test('wykrywa różnice rozmiaru butów i brak materiału', () => {
  const result = compareSpecs('buty do biegania rozmiar 42 mesh', 'Buty running EU 43');
  assert.equal(result.category.id, 'shoes');
  assert.ok(result.conflicts.some(item => item.key === 'size'));
  assert.ok(result.missing.includes('material'));
});
test('porównuje parametry opon, lodówek i monitorów według kategorii', () => {
  const tire = compareSpecs('opona 205/55 R16 zimowa', 'Opona 205/60 R16 letnia');
  assert.equal(tire.category.id, 'tire');
  assert.ok(tire.conflicts.some(item => item.key === 'tireSize'));
  assert.ok(tire.conflicts.some(item => item.key === 'season'));
  const fridge = compareSpecs('lodówka 300l no frost 38db', 'Lodówka 300 l No Frost 38 dB');
  assert.equal(fridge.category.id, 'fridge');
  assert.equal(fridge.matched.length, 3);
  const monitor = compareSpecs('monitor 27 cali 144hz IPS', 'Monitor 27 inch 165Hz IPS');
  assert.equal(monitor.category.id, 'monitor');
  assert.ok(monitor.conflicts.some(item => item.key === 'refreshRate'));
});
test('nie uznaje brakującego parametru w tytule za konflikt', () => {
  const result = compareSpecs('kołowrotek 3000 5.2:1 7 łożysk', 'Kołowrotek spinningowy 3000');
  assert.equal(result.conflicts.length, 0);
  assert.ok(result.missing.includes('gearRatio'));
  assert.ok(result.missing.includes('bearings'));
});

test('ładuje moduł inteligencji synchronicznie przed aplikacją i wersjonuje zasoby', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  const intelligence = html.search(/<script src="\/intelligence\.js\?v=[^"]+"><\/script>/);
  const app = html.search(/<script src="\/app\.js\?v=[^"]+" defer><\/script>/);
  assert.notEqual(intelligence, -1, 'moduł inteligencji musi być ładowany bez defer');
  assert.notEqual(app, -1, 'aplikacja musi używać wersjonowanego adresu');
  assert.ok(intelligence < app, 'moduł inteligencji musi być przed app.js');
});

test('odczytuje szczegóły produktu z metadanych i schema.org Product', () => {
  const { extractProductDetails } = require('../product-details');
  const html = '<title>Test</title><meta property="og:title" content="Wędka testowa"><script type="application/ld+json">{"@type":"Product","name":"Wędka spinningowa X","brand":{"name":"TestBrand"},"model":"X-240","sku":"ABC","offers":{"price":"199.99","priceCurrency":"PLN","availability":"https://schema.org/InStock"},"additionalProperty":[{"name":"Długość","value":"2,4 m"}]}</script>';
  const result = extractProductDetails(html, 'https://example.com/product');
  assert.equal(result.title, 'Wędka spinningowa X');
  assert.equal(result.brand, 'TestBrand');
  assert.equal(result.model, 'X-240');
  assert.equal(result.price, '199.99');
  assert.equal(result.attributes[0].value, '2,4 m');
});

test('blokuje lokalne i niebezpieczne adresy podczas pobierania szczegółów', () => {
  const { validateProductUrl } = require('../product-details');
  assert.throws(() => validateProductUrl('file:///etc/passwd'));
  assert.throws(() => validateProductUrl('http://localhost/admin'));
  assert.throws(() => validateProductUrl('http://127.0.0.1/'));
});


test('odczytuje cenę, dostawę i czas dostawy z danych schema.org', () => {
  const { extractProductDetails } = require('../product-details');
  const html = '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Produkt testowy","offers":{"@type":"Offer","price":"199.99","priceCurrency":"PLN","availability":"https://schema.org/InStock","shippingDetails":{"@type":"OfferShippingDetails","shippingRate":{"@type":"MonetaryAmount","value":"14.99","currency":"PLN"},"shippingDestination":{"@type":"DefinedRegion","name":"Polska"},"deliveryTime":{"@type":"ShippingDeliveryTime","transitTime":"2-3 dni"}}}}</script>';
  const result = extractProductDetails(html, 'https://allegro.pl/oferta/test');
  assert.equal(result.price, '199.99');
  assert.equal(result.currency, 'PLN');
  assert.equal(result.shipping.amount, 14.99);
  assert.equal(result.shipping.currency, 'PLN');
  assert.equal(result.shipping.destination, 'Polska');
  assert.equal(result.shipping.deliveryTime, '2-3 dni');
  assert.equal(result.costComplete, false);
  assert.equal(result.checkoutTotal, null);
});

test('nie uznaje samej ceny i dostawy ze strony produktu za potwierdzony koszt końcowy', () => {
  const { extractProductDetails } = require('../product-details');
  const html = '<meta property="product:price:amount" content="89.90"><meta property="product:price:currency" content="PLN"><title>Produkt</title>';
  const result = extractProductDetails(html, 'https://example.com/produkt');
  assert.equal(result.price, '89.90');
  assert.equal(result.priceEvidence, 'Open Graph product price metadata');
  assert.equal(result.costComplete, false);
  assert.equal(result.checkoutTotal, null);
});


test('odczytuje produkt z publicznego payloadu Next.js bez JSON-LD', () => {
  const { extractProductDetails } = require('../product-details');
  const html = '<title>Strona sklepu</title><script id="__NEXT_DATA__" type="application/json">' +
    JSON.stringify({ props: { pageProps: { product: { '@type': 'Product', name: 'Telefon testowy', brand: { name: 'Marka' }, sku: 'SKU-123', offers: { '@type': 'Offer', price: '1299.00', priceCurrency: 'PLN', availability: 'https://schema.org/InStock' } } } } }) +
    '</script>';
  const result = extractProductDetails(html, 'https://allegro.pl/oferta/test');
  assert.equal(result.title, 'Telefon testowy');
  assert.equal(result.brand, 'Marka');
  assert.equal(result.sku, 'SKU-123');
  assert.equal(result.price, '1299.00');
  assert.equal(result.priceEvidence, 'schema.org Product/Offer');
  assert.equal(result.costComplete, false);
});

test('nie uruchamia skryptów strony i ignoruje niepoprawne payloady hydration', () => {
  const { extractProductDetails } = require('../product-details');
  const html = '<title>Bez danych</title><script>window.__INITIAL_STATE__ = {not valid json};</script>';
  const result = extractProductDetails(html, 'https://example.com/product');
  assert.equal(result.title, 'Bez danych');
  assert.equal(result.price, '');
  assert.equal(result.costComplete, false);
});


const { mapAllegroOffer, searchAllegroOffers, resetAllegroTokenCache } = require('../marketplace-providers');

test('mapuje publiczną ofertę Allegro i nigdy nie uznaje jej za pełny koszt checkoutu', () => {
  const offer = mapAllegroOffer({
    id: '1234567890', name: 'Telefon testowy 128 GB',
    sellingMode: { price: { amount: '1299.00', currency: 'PLN' } },
    seller: { login: 'sklep-test' }, stock: { available: 5 },
    delivery: { availableForFree: false },
    images: [{ url: 'https://example.com/image.jpg' }]
  });
  assert.equal(offer.provider, 'Allegro API');
  assert.equal(offer.store, 'Allegro · sklep-test');
  assert.equal(offer.price, 1299);
  assert.equal(offer.link, 'https://allegro.pl/oferta/1234567890');
  assert.equal(offer.delivery, null);
  assert.equal(offer.total, null);
  assert.equal(offer.costComplete, false);
});

test('oznacza darmową dostawę Allegro tylko przy jawnym fladze źródła', () => {
  const offer = mapAllegroOffer({
    id: 'free-1', name: 'Produkt', sellingMode: { price: { amount: '50', currency: 'PLN' } },
    delivery: { availableForFree: true }
  });
  assert.equal(offer.delivery, 0);
  assert.match(offer.deliveryText, /Darmowa dostawa/);
  assert.equal(offer.total, null);
});

test('pobiera oferty Allegro przez oficjalne OAuth i publiczny endpoint listing', async () => {
  resetAllegroTokenCache();
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).includes('/auth/oauth/token')) {
      return { ok: true, json: async () => ({ access_token: 'mock-token', expires_in: 3600 }) };
    }
    return { ok: true, json: async () => ({ items: { regular: [{
      id: 'offer-1', name: 'Laptop testowy',
      sellingMode: { price: { amount: '2500', currency: 'PLN' } },
      delivery: { availableForFree: true }
    }] } }) };
  };
  const offers = await searchAllegroOffers('Laptop testowy', {
    env: { ALLEGRO_CLIENT_ID: 'test-id', ALLEGRO_CLIENT_SECRET: 'test-secret' }, fetchImpl
  });
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /allegro\.pl\/auth\/oauth\/token/);
  assert.match(calls[1].url, /api\.allegro\.pl\/offers\/listing/);
  assert.match(calls[1].url, /phrase=Laptop\+testowy/);
  assert.equal(calls[1].options.headers.Authorization, 'Bearer mock-token');
  assert.equal(offers.length, 1);
  assert.equal(offers[0].provider, 'Allegro API');
  resetAllegroTokenCache();
});
