const PRODUCT_CATEGORIES = [
  { id: 'electronics', label: 'Elektronika' },
  { id: 'computers', label: 'Komputery i podzespoły' },
  { id: 'phones', label: 'Telefony i tablety' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'fishing', label: 'Wędkarstwo' },
  { id: 'sports', label: 'Sport i turystyka' },
  { id: 'home', label: 'Dom i ogród' },
  { id: 'appliances', label: 'AGD' },
  { id: 'clothing', label: 'Odzież i obuwie' },
  { id: 'automotive', label: 'Motoryzacja' },
  { id: 'tools', label: 'Narzędzia' },
  { id: 'toys', label: 'Zabawki i hobby' },
  { id: 'beauty', label: 'Kosmetyki i pielęgnacja' },
  { id: 'food', label: 'Żywność' },
  { id: 'other', label: 'Pozostałe' }
];
function normalizeProductText(value) {
  return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pl').replace(/[^a-z0-9]+/g, ' ').trim();
}
function createProduct(input, idFactory = () => (globalThis.crypto?.randomUUID?.() || `product-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`)) {
  const name = String(input?.name || '').trim().replace(/\s+/g, ' ').slice(0, 180);
  if (name.length < 2) return null;
  const brand = String(input?.brand || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const model = String(input?.model || '').trim().replace(/\s+/g, ' ').slice(0, 100);
  const category = PRODUCT_CATEGORIES.some(item => item.id === input?.category) ? input.category : 'other';
  const query = [brand, model, name].filter(Boolean).join(' ').slice(0, 180);
  return { id: idFactory(), name, brand, model, category, query, createdAt: new Date().toISOString() };
}
function searchCatalog(products, query) {
  const needle = normalizeProductText(query);
  if (!needle) return Array.isArray(products) ? products.slice(0, 30) : [];
  const terms = needle.split(' ').filter(Boolean);
  return (Array.isArray(products) ? products : []).filter(product => {
    const haystack = normalizeProductText([product.name, product.brand, product.model, product.category].join(' '));
    return terms.every(term => haystack.includes(term));
  }).slice(0, 30);
}
function sameProduct(a, b) {
  return normalizeProductText([a?.brand, a?.model, a?.name].join(' ')) === normalizeProductText([b?.brand, b?.model, b?.name].join(' '));
}
if (typeof window !== 'undefined') window.SmartCartCatalog = { PRODUCT_CATEGORIES, createProduct, searchCatalog, sameProduct };
if (typeof module !== 'undefined' && module.exports) module.exports = { PRODUCT_CATEGORIES, createProduct, searchCatalog, sameProduct };
