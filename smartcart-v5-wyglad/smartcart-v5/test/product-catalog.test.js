const test = require('node:test');
const assert = require('node:assert/strict');
const { PRODUCT_CATEGORIES, createProduct, searchCatalog, sameProduct } = require('../product-catalog');

test('tworzy produkt niezależny od sprzedawcy i składa zapytanie z marki oraz modelu', () => {
  const product = createProduct({ name: 'Kołowrotek Stradic', brand: 'Shimano', model: 'FM 3000', category: 'fishing' }, () => 'p-1');
  assert.equal(product.id, 'p-1');
  assert.equal(product.query, 'Shimano FM 3000 Kołowrotek Stradic');
  assert.equal(product.category, 'fishing');
});
test('odrzuca zbyt krótką nazwę i nieznaną kategorię zamienia na pozostałe', () => {
  assert.equal(createProduct({ name: 'x' }), null);
  assert.equal(createProduct({ name: 'Produkt testowy', category: 'made-up' }).category, 'other');
});
test('wyszukuje produkty w lokalnym katalogu po wszystkich słowach', () => {
  const products = [
    createProduct({ name: 'Kołowrotek Stradic', brand: 'Shimano', model: 'FM 3000' }),
    createProduct({ name: 'Wędka spinningowa', brand: 'Dragon' })
  ];
  assert.equal(searchCatalog(products, 'shimano 3000').length, 1);
  assert.equal(searchCatalog(products, 'wędka').length, 1);
});
test('rozpoznaje duplikaty produktu bez uzależnienia od sklepu', () => {
  const a = createProduct({ name: 'Laptop Pro', brand: 'Example', model: '14' });
  const b = createProduct({ name: 'Laptop Pro', brand: 'Example', model: '14' });
  assert.equal(sameProduct(a, b), true);
  assert.ok(PRODUCT_CATEGORIES.length >= 10);
});
