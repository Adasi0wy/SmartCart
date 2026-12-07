// Funkcje niezależne od serwera HTTP — używane także w testach.
// Dostawę uznajemy za znaną wyłącznie wtedy, gdy źródło jasno podaje PLN
// albo informuje o darmowej dostawie. Nie zgadujemy kosztu wysyłki.
function parseDelivery(value) {
  const text = String(value || '').trim();
  if (!text) return { amount: null, label: 'Koszt dostawy nieznany' };
  const lower = text.toLowerCase();

  if (/(^free$|free delivery|free shipping|darmowa dostawa|bezpłatna dostawa|dostawa gratis)/i.test(lower)) {
    return { amount: 0, label: 'Darmowa dostawa' };
  }

  const patterns = [
    /(?:dostaw\w*|wysyłk\w*|shipping|delivery)[^0-9]{0,24}(\d{1,5}(?:[,.]\d{1,2})?)\s*(?:zł|pln)/i,
    /(\d{1,5}(?:[,.]\d{1,2})?)\s*(?:zł|pln)\s*(?:dostaw\w*|wysyłk\w*|shipping|delivery)/i
  ];
  for (const pattern of patterns) {
    const match = lower.match(pattern);
    if (match) {
      const amount = Number(match[1].replace(',', '.'));
      if (Number.isFinite(amount) && amount >= 0 && amount <= 10000) {
        return { amount, label: `${amount.toFixed(2)} zł` };
      }
    }
  }
  return { amount: null, label: text.slice(0, 180) };
}

function safeHttpUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : '';
  } catch {
    return '';
  }
}

function normalizeOffer(item, index) {
  const rawPrice = item.extracted_price;
  const price = rawPrice !== null && rawPrice !== undefined && rawPrice !== ''
    && Number.isFinite(Number(rawPrice)) ? Number(rawPrice) : null;
  const priceTextRaw = String(item.price || '');
  const currency = String(item.currency || '').toUpperCase();
  const foreignCurrencyInText = /(?:€|\bEUR\b|\bUSD\b|\$|\bGBP\b|£)/i.test(priceTextRaw);
  // Wyszukiwanie jest ograniczone do Polski (gl=pl); jeżeli API jawnie
  // zwróci walutę obcą, nie dodajemy jej do rankingu PLN.
  const priceIsPln = ['PLN', 'ZŁ'].includes(currency) || (!currency && !foreignCurrencyInText);
  const deliveryInfo = parseDelivery(item.delivery || item.shipping || '');
  const availabilityText = String(item.availability || item.stock_status || '').toLowerCase();
  const unavailable = /(out of stock|sold out|niedostępny|brak w magazynie|wyprzedan)/i.test(availabilityText);
  const availability = unavailable ? 'Niedostępny według źródła'
    : (availabilityText ? 'Status: ' + availabilityText.slice(0, 100) : 'Dostępność niepotwierdzona');
  const validPrice = price !== null && price >= 0 && priceIsPln ? price : null;
  const total = validPrice !== null && deliveryInfo.amount !== null
    ? Math.round((validPrice + deliveryInfo.amount) * 100) / 100
    : null;

  return {
    id: `${Date.now()}-${index}`,
    title: String(item.title || 'Produkt bez nazwy').slice(0, 300),
    store: String(item.source || 'Sklep nieznany').slice(0, 100),
    price: validPrice,
    priceText: validPrice !== null ? `${validPrice.toFixed(2)} zł` : (priceTextRaw || 'Brak ceny w PLN'),
    delivery: deliveryInfo.amount,
    deliveryText: deliveryInfo.label,
    availability,
    unavailable,
    total,
    link: safeHttpUrl(item.link || item.product_link || ''),
    thumbnail: safeHttpUrl(item.thumbnail || '')
  };
}

function normalizeImmersiveStore(store, index, fallbackTitle = 'Produkt') {
  const shipping = store.shipping != null && String(store.shipping).trim() !== ''
    ? store.shipping
    : (Number.isFinite(Number(store.shipping_extracted)) && store.shipping_extracted !== null
      ? `Dostawa: ${Number(store.shipping_extracted)} PLN` : '');
  const details = Array.isArray(store.details_and_offers) ? store.details_and_offers.join(' · ') : String(store.details_and_offers || '');
  return normalizeOffer({
    title: store.title || fallbackTitle,
    source: store.name || 'Sklep nieznany',
    extracted_price: store.extracted_price,
    price: store.price || '',
    currency: store.currency || '',
    delivery: shipping,
    availability: details,
    link: store.link || '',
    thumbnail: store.logo || ''
  }, index);
}

module.exports = { parseDelivery, normalizeOffer, normalizeImmersiveStore, safeHttpUrl };
