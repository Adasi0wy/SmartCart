require('dotenv').config();
const express = require('express');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const API_TIMEOUT_MS = 25000;
const MAX_QUERY_LENGTH = 120;
const { normalizeOffer, normalizeImmersiveStore } = require('./offers');
const { annotateOffers } = require('./product-matcher');
const { interpretQuery, rankOffers } = require('./smart-search');

app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

function boundedInt(value, fallback, min, max) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

async function serpApiRequest(params, signal) {
  const url = new URL('https://serpapi.com/search.json');
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(response.status === 429
      ? 'Przekroczono limit zapytań API. Sprawdź limit SerpApi i spróbuj później.'
      : `Wyszukiwarka zwróciła błąd HTTP ${response.status}.`);
  }
  const data = await response.json();
  if (data.error) throw new Error(String(data.error).slice(0, 250));
  return data;
}

async function fetchMoreSellers(product, apiKey, signal, maxPages) {
  if (!product.immersive_product_page_token) return [];
  const sellers = [];
  let nextPageToken = '';
  for (let page = 0; page < maxPages; page += 1) {
    const data = await serpApiRequest({
      engine: 'google_immersive_product',
      page_token: product.immersive_product_page_token,
      more_stores: 'true',
      next_page_token: nextPageToken,
      api_key: apiKey,
      gl: 'pl',
      hl: 'pl'
    }, signal);
    const result = data.product_results || {};
    const pageStores = Array.isArray(result.stores) ? result.stores : [];
    sellers.push(...pageStores.map(store => ({ ...store, __parentTitle: product.title })));
    nextPageToken = result.stores_next_page_token || '';
    if (!nextPageToken) break;
  }
  return sellers;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'porownywarka-cen', version: '6.0.0' });
});

app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').trim().replace(/\s+/g, ' ');
  if (q.length < 2 || q.length > MAX_QUERY_LENGTH) {
    return res.status(400).json({ error: `Wpisz nazwę produktu (2–${MAX_QUERY_LENGTH} znaków).` });
  }
  const intent = interpretQuery(q);\n  const apiKey = process.env.SERPAPI_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'Brakuje klucza SerpApi. Skopiuj .env.example do .env i uzupełnij SERPAPI_KEY.' });
  }

  const maxExpandedProducts = boundedInt(process.env.MAX_EXPANDED_PRODUCTS, 5, 0, 12);
  const maxStorePages = boundedInt(process.env.MAX_STORE_PAGES, 2, 1, 5);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const data = await serpApiRequest({
      engine: 'google_shopping', q: intent.searchQuery, api_key: apiKey, gl: 'pl', hl: 'pl', location: 'Poland'
    }, controller.signal);
    const shoppingResults = Array.isArray(data.shopping_results) ? data.shopping_results : [];
    const baseOffers = shoppingResults.map(normalizeOffer).filter(offer => offer.title);

    // Shopping returns the broad merchant discovery set. For the first few exact
    // product matches, Immersive Product expands the seller list (up to 13+ per product).
    const productsToExpand = shoppingResults
      .filter(item => item.immersive_product_page_token)
      .slice(0, maxExpandedProducts);
    const expandedBatches = await Promise.allSettled(productsToExpand.map(product =>
      fetchMoreSellers(product, apiKey, controller.signal, maxStorePages)
    ));
    const expandedStores = expandedBatches.flatMap(result => result.status === 'fulfilled' ? result.value : []);
    const expandedOffers = expandedStores.map((store, index) =>
      normalizeImmersiveStore(store, 10000 + index, store.__parentTitle)
    ).filter(offer => offer.title && offer.price !== null);

    // Dedupe the same merchant/product link while retaining distinct stores.
    const seen = new Set();
    const dedupedOffers = [...baseOffers, ...expandedOffers].filter(offer => {
      const key = `${offer.store.toLowerCase()}|${offer.link || offer.title.toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const offers = annotateOffers(q, dedupedOffers);
    offers.sort((a, b) => {
      if (a.total === null && b.total === null) return (a.price ?? Infinity) - (b.price ?? Infinity);
      if (a.total === null) return 1;
      if (b.total === null) return -1;
      return a.total - b.total;
    });
    const storeNames = [...new Set(offers.map(offer => offer.store).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pl'));
    res.json({
      query: q,
      offers,
      count: offers.length,
      storeCount: storeNames.length,
      stores: storeNames,
      knownTotalCount: offers.filter(offer => offer.total !== null).length,
      exactModelMatchCount: offers.filter(offer => offer.exactModelMatch).length,
      expandedProductCount: productsToExpand.length,
      expandedStoreOfferCount: expandedOffers.length,
      expansionFailures: expandedBatches.filter(result => result.status === 'rejected').length,
      searchedAt: new Date().toISOString()
    });
  } catch (error) {
    const message = error.name === 'AbortError'
      ? 'Wyszukiwanie trwało zbyt długo. Spróbuj ponownie.'
      : error.message;
    console.error('[search]', message);
    res.status(502).json({ error: `Nie udało się pobrać ofert: ${message}` });
  } finally {
    clearTimeout(timeout);
  }
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`SmartCart działa: http://localhost:${PORT}`));
}

module.exports = { boundedInt };
