const { normalizeOffer } = require('./offers');

let tokenCache = { value: '', expiresAt: 0 };
function allegroConfigured(env = process.env) { return Boolean(env.ALLEGRO_CLIENT_ID && env.ALLEGRO_CLIENT_SECRET); }

function mapAllegroOffer(item, index = 0) {
  const id = String(item && item.id || '');
  const price = item && item.sellingMode && item.sellingMode.price || {};
  const seller = item && item.seller || {};
  const stock = item && item.stock || {};
  const delivery = item && item.delivery || {};
  const image = Array.isArray(item && item.images) ? item.images[0] : null;
  const freeDelivery = delivery.availableForFree === true;
  const offer = normalizeOffer({
    id: 'allegro-' + (id || index), title: item && item.name || 'Oferta Allegro',
    source: seller.login ? 'Allegro · ' + seller.login : 'Allegro',
    extracted_price: price.amount, price: price.amount == null ? '' : String(price.amount) + ' ' + (price.currency || ''),
    currency: price.currency || '', delivery: freeDelivery ? 'Darmowa dostawa' : '',
    availability: Number.isFinite(Number(stock.available)) && Number(stock.available) <= 0 ? 'out of stock' : 'availability not confirmed',
    link: id ? 'https://allegro.pl/oferta/' + encodeURIComponent(id) : '', thumbnail: image && image.url || ''
  }, index);
  offer.provider = 'Allegro API'; offer.providerId = id || null;
  offer.deliveryText = freeDelivery ? 'Darmowa dostawa (deklaracja Allegro)' : 'Dostawa do sprawdzenia na Allegro';
  offer.delivery = freeDelivery ? 0 : null; offer.costComplete = false; offer.total = null;
  offer.baseCost = null; offer.costStatus = 'incomplete';
  return offer;
}

async function getAllegroToken({ env = process.env, fetchImpl = fetch, signal, now = Date.now() } = {}) {
  if (!allegroConfigured(env)) return null;
  if (tokenCache.value && tokenCache.expiresAt > now + 30000) return tokenCache.value;
  const credentials = Buffer.from(env.ALLEGRO_CLIENT_ID + ':' + env.ALLEGRO_CLIENT_SECRET).toString('base64');
  const response = await fetchImpl('https://allegro.pl/auth/oauth/token', {
    method: 'POST', signal, headers: { Authorization: 'Basic ' + credentials, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: 'grant_type=client_credentials'
  });
  if (!response.ok) throw new Error('Allegro OAuth zwróciło HTTP ' + response.status + '.');
  const data = await response.json();
  if (!data.access_token) throw new Error('Allegro OAuth nie zwróciło tokenu dostępu.');
  const expiresIn = Math.max(60, Math.min(86400, Number(data.expires_in) || 3600));
  tokenCache = { value: data.access_token, expiresAt: now + expiresIn * 1000 };
  return tokenCache.value;
}

async function searchAllegroOffers(query, { env = process.env, fetchImpl = fetch, signal, limit = 20 } = {}) {
  if (!allegroConfigured(env)) return [];
  const token = await getAllegroToken({ env, fetchImpl, signal });
  const url = new URL('https://api.allegro.pl/offers/listing');
  url.searchParams.set('phrase', String(query).slice(0, 120));
  url.searchParams.set('limit', String(Math.max(1, Math.min(60, Number(limit) || 20))));
  url.searchParams.set('sort', '-relevance');
  const response = await fetchImpl(url, { signal, headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.allegro.public.v1+json', 'Accept-Language': 'pl-PL' } });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error('Allegro API odrzuciło dostęp. Sprawdź konfigurację aplikacji i uprawnienia.');
    if (response.status === 429) throw new Error('Allegro API: limit zapytań został przekroczony.');
    throw new Error('Allegro API zwróciło HTTP ' + response.status + '.');
  }
  const data = await response.json();
  const regular = data && data.items && Array.isArray(data.items.regular) ? data.items.regular : [];
  return regular.map(mapAllegroOffer).filter(offer => offer.title && offer.price !== null);
}

function resetAllegroTokenCache() { tokenCache = { value: '', expiresAt: 0 }; }
module.exports = { allegroConfigured, mapAllegroOffer, getAllegroToken, searchAllegroOffers, resetAllegroTokenCache };