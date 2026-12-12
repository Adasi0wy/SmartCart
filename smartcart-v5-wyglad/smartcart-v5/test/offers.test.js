const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDelivery, parseAdditionalCosts, normalizeOffer } = require('../offers');

test('delivery is known only when the source explicitly states a price or free delivery', () => {
  assert.equal(parseDelivery('Dostawa: 12,99 zł').amount, 12.99);
  assert.equal(parseDelivery('Darmowa dostawa').amount, 0);
  assert.equal(parseDelivery('Koszt wysyłki zależny od adresu').amount, null);
  assert.equal(parseDelivery('').sourceKnown, false);
});

test('known additional fees are detected but do not prove a final checkout total', () => {
  const offer = normalizeOffer({ title: 'Produkt', source: 'Sklep', extracted_price: 100, currency: 'PLN', delivery: 'Dostawa: 10 zł', details_and_offers: 'Opłata serwisowa: 2,50 zł' }, 1);
  assert.equal(offer.costComplete, false);
  assert.equal(offer.total, null);
  assert.equal(offer.additionalFeesTotal, 2.5);
});

test('unknown delivery never produces a total', () => {
  const offer = normalizeOffer({ title: 'Produkt', source: 'Sklep', extracted_price: 100, currency: 'PLN' }, 1);
  assert.equal(offer.costComplete, false);
  assert.equal(offer.total, null);
});

test('fee mention without an amount blocks total calculation', () => {
  const parsed = parseAdditionalCosts('Opłata serwisowa może zostać doliczona');
  assert.equal(parsed.unresolved, true);
  const offer = normalizeOffer({ title: 'Produkt', source: 'Sklep', extracted_price: 100, currency: 'PLN', delivery: 'Dostawa: 10 zł', details_and_offers: 'Opłata serwisowa może zostać doliczona' }, 1);
  assert.equal(offer.costComplete, false);
  assert.equal(offer.total, null);
});

test('foreign currency is excluded from PLN total', () => {
  const offer = normalizeOffer({ title: 'Produkt', source: 'Sklep', extracted_price: 100, currency: 'EUR', delivery: 'Dostawa: 10 zł' }, 1);
  assert.equal(offer.costComplete, false);
  assert.equal(offer.total, null);
});

test('only an explicitly declared checkout total including shipping and fees is complete', () => {
  const offer = normalizeOffer({ title: 'Produkt', source: 'Sklep', extracted_price: 100, currency: 'PLN', delivery: 'Dostawa: 10 zł', checkout_total: 112.5, total_includes_shipping: true, fees_included: true, details_and_offers: 'Opłata serwisowa: 2,50 zł' }, 2);
  assert.equal(offer.costComplete, true);
  assert.equal(offer.total, 112.5);
  assert.equal(offer.baseCost, 102.5);
});
