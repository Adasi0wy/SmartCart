const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDelivery, normalizeOffer, normalizeImmersiveStore, safeHttpUrl } = require('../offers');

test('rozpoznaje darmową dostawę', () => {
  assert.deepEqual(parseDelivery('Darmowa dostawa'), { amount: 0, label: 'Darmowa dostawa' });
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
test('liczy sumę tylko przy cenie w PLN i znanej dostawie', () => {
  const offer = normalizeOffer({ title: 'Test', extracted_price: 100, currency: 'PLN', delivery: 'Dostawa: 10 zł' }, 0);
  assert.equal(offer.total, 110);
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
      { store: 'Sklep X', price: 100, delivery: 15 },
      { store: 'Sklep Y', price: 90, delivery: 20 }
    ]},
    { query: 'B', offers: [
      { store: 'Sklep X', price: 80, delivery: 15 },
      { store: 'Sklep Y', price: 100, delivery: 20 }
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
      { store: 'Sklep X', price: 100, delivery: 25 },
      { store: 'Sklep Y', price: 70, delivery: 10 }
    ]},
    { query: 'B', offers: [
      { store: 'Sklep X', price: 50, delivery: 25 },
      { store: 'Sklep Y', price: 100, delivery: 10 }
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
    shipping: 'Free', link: 'https://example.com/product', details_and_offers: ['In stock online']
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
