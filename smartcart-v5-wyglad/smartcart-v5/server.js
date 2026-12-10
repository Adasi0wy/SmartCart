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

const MARKETPLACE_HOSTS = ['allegro.pl','ceneo.pl','skapiec.pl','morele.net','x-kom.pl','mediaexpert.pl','euro.com.pl','decathlon.pl'];
function marketplaceLabel(urlValue) {
  try {
    const host = new URL(urlValue).hostname.toLowerCase().replace(/^www\\./, '');
    if (!MARKETPLACE_HOSTS.some(domain => host === domain || host.endsWith('.' + domain))) return '';
    return ({'allegro.pl':'Allegro','ceneo.pl':'Ceneo','skapiec.pl':'Skąpiec','morele.net':'Morele.net','x-kom.pl':'x-kom','mediaexpert.pl':'Media Expert','euro.com.pl':'RTV EURO AGD','decathlon.pl':'Decathlon'})[MARKETPLACE_HOSTS.find(domain => host === domain || host.endsWith('.' + domain))] || host;
  } catch { return ''; }
}
async function fetchMarketplaceOffers(query, apiKey, signal, maxPages = 8) {
  const domains = MARKETPLACE_HOSTS.map(host => 'site:' + host).join(' OR ');
  const data = await serpApiRequest({ engine: 'google', q: query + ' (' + domains + ')', api_key: apiKey, gl: 'pl', hl: 'pl', num: maxPages }, signal);
  const results = Array.isArray(data.organic_results) ? data.organic_results : [];
  const selected = results.filter(item => item.link && marketplaceLabel(item.link)).slice(0, maxPages);
  const settled = await Promise.allSettled(selected.map(async (item, index) => {
    const store = marketplaceLabel(item.link);
    const details = await fetchProductDetails(item.link, fetch, MARKETPLACE_HOSTS);
    const price = details.price !== '' && Number.isFinite(Number(String(details.price).replace(',', '.'))) ? Number(String(details.price).replace(',', '.')) : null;
    return normalizeOffer({ title: details.title || item.title, source: store, extracted_price: price, currency: details.currency || 'UNKNOWN', delivery: details.delivery || '', availability: details.availability || '', link: details.url || item.link, thumbnail: details.image || '', details_and_offers: details.description || '' }, 20000 + index);
  }));
  return { offers: settled.filter(item => item.status === 'fulfilled').map(item => item.value), resultCount: selected.length, pageReadFailures: settled.filter(item => item.status === 'rejected').length };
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
    searchProviderConfigured: Boolean(process.env.SERPAPI_KEY),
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
  if (!apiKey) {
    return res.status(503).json({ error: 'Wyszukiwanie jest chwilowo niedostępne — administrator musi skonfigurować dostawcę ofert.' });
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
    const marketplaceResult = await fetchMarketplaceOffers(intent.searchQuery, apiKey, controller.signal, boundedInt(process.env.MAX_MARKETPLACE_PAGES, 8, 0, 12)).catch(error => { console.warn('[marketplaces]', error.message); return { offers: [], resultCount: 0, pageReadFailures: 0 }; });
    const baseOffers = shoppingResults.map(normalizeOffer).filter(offer => offer.title);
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

    const seen = new Set();
    const dedupedOffers = [...baseOffers, ...expandedOffers, ...marketplaceResult.offers].filter(offer => {
      const key = offer.link ? offer.link.replace(/[?#].*$/, '').replace(/\\/$/, '').toLowerCase() : `${offer.store.toLocaleLowerCase('pl')}|${offer.title.toLocaleLowerCase('pl')}`;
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
      expandedProductCount: productsToExpand.length,
      expandedStoreOfferCount: expandedOffers.length,
      marketplaceSearchResultCount: marketplaceResult.resultCount,
      marketplacePageReadCount: marketplaceResult.offers.length,
      marketplacePageReadFailures: marketplaceResult.pageReadFailures,
      marketplaceSources: [...new Set(marketplaceResult.offers.map(offer => offer.store))],
      expansionFailures: expandedBatches.filter(batch => batch.status === 'rejected').length,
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

module.exports = { boundedInt, checkRateLimit, getCached, setCached, marketplaceLabel, fetchMarketplaceOffers, app };
