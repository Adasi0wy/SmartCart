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

const DEFAULT_PRODUCTS = [
  {
    id: 'seed-fishing-ryobi-ecusima-6000',
    name: 'Kołowrotek',
    brand: 'Ryobi',
    model: 'Ecusima 6000',
    category: 'fishing',
    query: 'Ryobi Ecusima 6000 Kołowrotek',
    createdAt: '2026-12-10T00:00:00.000Z'
  },
  {
    id: 'seed-fishing-mikado-nihonto-fine-018',
    name: 'Plecionka',
    brand: 'Mikado',
    model: 'Nihonto Fine 0,18 mm',
    category: 'fishing',
    query: 'Mikado Nihonto Fine 0,18 mm Plecionka',
    createdAt: '2026-12-10T00:00:00.000Z'
  },
  {
    id: 'seed-fishing-jaxon-satori-premium-050',
    name: 'Fluorocarbon',
    brand: 'Jaxon',
    model: 'Satori Premium 0,50 mm',
    category: 'fishing',
    query: 'Jaxon Satori Premium 0,50 mm Fluorocarbon',
    createdAt: '2026-12-10T00:00:00.000Z'
  }
,
  {
    id: 'seed-fishing-savage-gear-gravity-minnow-50-sardine-php',
    name: 'Wobler',
    brand: 'Savage Gear',
    model: 'Gravity Minnow 50, Sardine PHP',
    category: 'fishing',
    query: 'Savage Gear Gravity Minnow 50 Sardine PHP wobler',
    createdAt: '2026-12-10T00:00:00.000Z'
  },
  {
    id: 'seed-fishing-abu-garcia-solv-spirr-purple-poison',
    name: 'Pilker',
    brand: 'Abu Garcia',
    model: 'Solv Spirr, Purple Poison',
    category: 'fishing',
    query: 'Abu Garcia Solv Spirr Purple Poison pilker',
    createdAt: '2026-12-10T00:00:00.000Z'
  },
  {
    id: 'seed-fishing-savage-gear-cannibal-15cm-33g-blue-pearl',
    name: 'Przynęta gumowa',
    brand: 'Savage Gear',
    model: 'Cannibal 15 cm / 33 g, Blue Pearl',
    category: 'fishing',
    query: 'Savage Gear Cannibal 15 cm 33 g Blue Pearl przyneta gumowa',
    createdAt: '2026-12-10T00:00:00.000Z'
  },
  {
    id: 'seed-fishing-mustad-big-game-jig-head-3pcs',
    name: 'Główka jigowa',
    brand: 'Mustad',
    model: 'Big Game (3 szt.)',
    category: 'fishing',
    query: 'Mustad Big Game glowka jigowa 3 sztuki',
    createdAt: '2026-12-10T00:00:00.000Z'
  },
  {
    id: 'seed-fishing-savage-gear-3d-jig-minnow-59-10-pink-flash-php',
    name: 'Przynęta',
    brand: 'Savage Gear',
    model: '3D Jig Minnow 5,9 cm / 10 g, Pink Flash PHP',
    category: 'fishing',
    query: 'Savage Gear 3D Jig Minnow 5,9 cm 10 g Pink Flash PHP',
    createdAt: '2026-12-10T00:00:00.000Z'
  },
  {
    id: 'seed-fishing-owner-chinu-size-2-9pcs',
    name: 'Haczyki gruntowe i spławikowe',
    brand: 'Owner',
    model: 'Chinu nr 2 (9 szt.), EAN 4953873051593',
    category: 'fishing',
    query: 'Owner Chinu haczyki nr 2 9 sztuk 4953873051593',
    createdAt: '2026-12-10T00:00:00.000Z'
  }];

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
if (typeof window !== 'undefined') window.SmartCartCatalog = { PRODUCT_CATEGORIES, DEFAULT_PRODUCTS, createProduct, searchCatalog, sameProduct };
if (typeof module !== 'undefined' && module.exports) module.exports = { PRODUCT_CATEGORIES, DEFAULT_PRODUCTS, createProduct, searchCatalog, sameProduct };
