require('dotenv').config();
const express = require('express');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const API_TIMEOUT_MS = 25000;
const MAX_QUERY_LENGTH = 120;
const CACHE_TTL_MS = 45_000;
const CACHE_MAX_ENTRIES = 100;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 30;
const searchCache = new Map();
const rateBuckets = new Map();
const { normalizeOffer, normalizeImmersiveStore } = require('./offers');
const { annotateOffers } = require('./product-matcher');
const { interpretQuery, rankOffers } = require('./smart-search');
const { fetchProductDetails } = require('./product-details');
const { allegroConfigured, searchAllegroOffers } = require('./marketplace-providers');

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  next();
});
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public'), {
  etag: true,
  maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0
}));

function boundedInt(value, fallback, min, max) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function checkRateLimit(key, now = Date.now()) {
  const current = rateBuckets.get(key);
  if (!current || now - current.startedAt >= RATE_WINDOW_MS) {
    rateBuckets.set(key, { startedAt: now, count: 1 });
    return { allowed: true, remaining: RATE_MAX_REQUESTS - 1 };
  }
  current.count += 1;
  return { allowed: current.count <= RATE_MAX_REQUESTS, remaining: Math.max(0, RATE_MAX_REQUESTS - current.count) };
}

function getCached(key, now = Date.now()) {
  const entry = searchCache.get(key);
  if (!entry || now - entry.createdAt > CACHE_TTL_MS) {
    if (entry) searchCache.delete(key);
    return null;
  }
  return JSON.parse(JSON.stringify(entry.data));
}

function setCached(key, data, now = Date.now()) {
  if (searchCache.size >= CACHE_MAX_ENTRIES) searchCache.delete(searchCache.keys().next().value);
  searchCache.set(key, { createdAt: now, data });
}

async function serpApiRequest(params, signal) {
  const url = new URL('https://serpapi.com/search.json');
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) {
    if (response.status === 429) throw new Error('Przekroczono limit zapytań API. Sprawdź limit SerpApi i spróbuj później.');
    if (response.status >= 500) throw new Error('Dostawca wyszukiwania chwilowo nie odpowiada.');
    throw new Error(`Wyszukiwarka zwróciła błąd HTTP ${response.status}.`);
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

app.get('/api/product-details', async (req, res) => {
  try {
    const url = String(req.query.url || '');
    if (url.length > 2048) return res.status(400).json({ error: 'Adres oferty jest zbyt długi.' });
    const details = await fetchProductDetails(url);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.json(details);
  } catch (error) {
    res.status(422).json({ error: error.message || 'Nie udało się odczytać szczegółów produktu.' });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'smartcart',
    version: '7.0.0',
    searchProviderConfigured: Boolean(process.env.SERPAPI_KEY || allegroConfigured()),
    searchProviders: { googleShopping: Boolean(process.env.SERPAPI_KEY), allegro: allegroConfigured() },
    cacheEntries: searchCache.size,
    timestamp: new Date().toISOString()
  });
});

app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').trim().replace(/\s+/g, ' ');
  if (q.length < 2 || q.length > MAX_QUERY_LENGTH || /[\u0000-\u001f]/.test(q)) {
    return res.status(400).json({ error: `Wpisz nazwę produktu (2–${MAX_QUERY_LENGTH} znaków).` });
  }

  const cacheKey = q.toLocaleLowerCase('pl');
  const cached = getCached(cacheKey);
  if (cached) return res.json({ ...cached, cached: true });

  const clientKey = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 100);
  const limit = checkRateLimit(clientKey);
  res.setHeader('X-RateLimit-Limit', String(RATE_MAX_REQUESTS));
  res.setHeader('X-RateLimit-Remaining', String(limit.remaining));
  if (!limit.allowed) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ error: 'Za dużo wyszukiwań w krótkim czasie. Odczekaj chwilę i spróbuj ponownie.' });
  }

  const intent = interpretQuery(q);
  const apiKey = process.env.SERPAPI_KEY;
  const allegroEnabled = allegroConfigured();
  if (!apiKey && !allegroEnabled) {
    return res.status(503).json({ error: 'Wyszukiwanie jest niedostępne — skonfiguruj SerpApi lub oficjalne API Allegro.' });
  }

  const maxExpandedProducts = boundedInt(process.env.MAX_EXPANDED_PRODUCTS, 5, 0, 12);
  const maxStorePages = boundedInt(process.env.MAX_STORE_PAGES, 2, 1, 5);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const providerJobs = [];
    if (apiKey) providerJobs.push((async () => {
      const data = await serpApiRequest({
        engine: 'google_shopping', q: intent.searchQuery, api_key: apiKey, gl: 'pl', hl: 'pl', location: 'Poland'
      }, controller.signal);
      const shoppingResults = Array.isArray(data.shopping_results) ? data.shopping_results : [];
      const baseOffers = shoppingResults.map(normalizeOffer).filter(offer => offer.title);
      const productsToExpand = shoppingResults.filter(item => item.immersive_product_page_token).slice(0, maxExpandedProducts);
      const expandedBatches = await Promise.allSettled(productsToExpand.map(product =>
        fetchMoreSellers(product, apiKey, controller.signal, maxStorePages)
      ));
      const expandedStores = expandedBatches.flatMap(result => result.status === 'fulfilled' ? result.value : []);
      const expandedOffers = expandedStores.map((store, index) =>
        normalizeImmersiveStore(store, 10000 + index, store.__parentTitle)
      ).filter(offer => offer.title && offer.price !== null);
      return {
        name: 'Google Shopping', offers: [...baseOffers, ...expandedOffers],
        expandedProductCount: productsToExpand.length, expandedStoreOfferCount: expandedOffers.length,
        expansionFailures: expandedBatches.filter(batch => batch.status === 'rejected').length
      };
    })().catch(error => { error.providerName = 'Google Shopping'; throw error; }));
    if (allegroEnabled) providerJobs.push(searchAllegroOffers(intent.searchQuery, {
      signal: controller.signal,
      limit: boundedInt(process.env.ALLEGRO_SEARCH_LIMIT, 20, 1, 60)
    }).then(offers => ({ name: 'Allegro', offers, expandedProductCount: 0, expandedStoreOfferCount: 0, expansionFailures: 0 })).catch(error => { error.providerName = 'Allegro'; throw error; }));

    const batches = await Promise.allSettled(providerJobs);
    const successful = batches.filter(batch => batch.status === 'fulfilled').map(batch => batch.value);
    const failed = batches.filter(batch => batch.status === 'rejected');
    if (!successful.length) {
      const firstError = failed[0] && failed[0].reason;
      throw firstError || new Error('Żadne źródło ofert nie zwróciło wyników.');
    }
    const combinedOffers = successful.flatMap(batch => batch.offers);
    const seen = new Set();
    const dedupedOffers = combinedOffers.filter(offer => {
      const key = String(offer.store || '').toLocaleLowerCase('pl') + '|' + (offer.link || String(offer.title || '').toLocaleLowerCase('pl'));
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const annotated = annotateOffers(q, dedupedOffers);
    const offers = rankOffers(annotated, intent);
    const storeNames = [...new Set(offers.map(offer => offer.store).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pl'));
    const result = {
      query: q,
      interpretedQuery: intent,
      offers,
      count: offers.length,
      storeCount: storeNames.length,
      stores: storeNames,
      knownTotalCount: offers.filter(offer => offer.total !== null).length,
      exactModelMatchCount: offers.filter(offer => offer.exactModelMatch).length,
      expandedProductCount: successful.reduce((sum, batch) => sum + batch.expandedProductCount, 0),
      expandedStoreOfferCount: successful.reduce((sum, batch) => sum + batch.expandedStoreOfferCount, 0),
      expansionFailures: successful.reduce((sum, batch) => sum + batch.expansionFailures, 0),
      providers: successful.map(batch => ({ name: batch.name, offerCount: batch.offers.length, status: 'ok' })).concat(failed.map(batch => ({ name: batch.reason && batch.reason.providerName || 'Dostawca zewnętrzny', offerCount: 0, status: 'error', message: String(batch.reason && batch.reason.message || 'Błąd źródła').slice(0, 180) }))),
      searchedAt: new Date().toISOString(),
      cached: false
    };
    setCached(cacheKey, result);
    res.json(result);
  } catch (error) {
    const message = error.name === 'AbortError'
      ? 'Wyszukiwanie trwało zbyt długo. Spróbuj ponownie.'
      : (error.message || 'Nieznany błąd dostawcy wyszukiwania');
    console.error('[search]', message);
    res.status(502).json({ error: `Nie udało się pobrać ofert: ${message}` });
  } finally {
    clearTimeout(timeout);
  }
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`SmartCart działa na porcie ${PORT}`));
}

module.exports = { boundedInt, checkRateLimit, getCached, setCached, app };
