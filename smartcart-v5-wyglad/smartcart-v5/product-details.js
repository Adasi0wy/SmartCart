const net = require('node:net');

function validateProductUrl(value) {
  let url;
  try { url = new URL(String(value || '')); } catch { throw new Error('Nieprawidłowy adres oferty.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Dozwolone są wyłącznie adresy HTTP/HTTPS.');
  if (url.username || url.password) throw new Error('Adresy z danymi logowania są niedozwolone.');
  const host = url.hostname.toLowerCase().replace(/^\\[|\\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || net.isIP(host)) {
    throw new Error('Ten adres nie jest publiczną stroną produktu.');
  }
  return url;
}

function cleanText(value, max = 1200) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"').replace(/&#39;/g, "'")
    .replace(/\\u0026/gi, '&').replace(/\\u003c/gi, '<')
    .replace(/\\u003e/gi, '>').replace(/\\u0022/gi, '"')
    .replace(/\\s+/g, ' ').trim().slice(0, max);
}

function asObject(value) {
  if (Array.isArray(value)) return value.find(item => item && typeof item === 'object') || null;
  return value && typeof value === 'object' ? value : null;
}

function lastPathPart(value) {
  return cleanText(value, 120).split('/').filter(Boolean).pop() || '';
}

function extractShipping(offer) {
  const details = asObject(offer && offer.shippingDetails);
  const rate = asObject(details && details.shippingRate);
  const destination = asObject(details && details.shippingDestination);
  const deliveryTime = asObject(details && details.deliveryTime);
  const amount = rate && rate.value !== undefined ? Number(String(rate.value).replace(',', '.')) : null;
  const currency = cleanText(rate && rate.currency, 12).toUpperCase();
  return {
    amount: Number.isFinite(amount) && amount >= 0 ? amount : null,
    currency: currency || '',
    destination: cleanText(destination && (destination.name || destination.addressCountry), 100),
    deliveryTime: cleanText(deliveryTime && (deliveryTime.name || deliveryTime.transitTime), 120),
    evidence: details ? 'schema.org OfferShippingDetails' : ''
  };
}

function extractProductDetails(html, pageUrl) {
  const meta = {};
  for (const tag of html.match(/<meta\\b[^>]*>/gi) || []) {
    const key = (tag.match(/(?:property|name)\\s*=\\s*["']([^"']+)["']/i) || [])[1];
    const value = (tag.match(/content\\s*=\\s*["']([^"']*)["']/i) || [])[1];
    if (key && value) meta[key.toLowerCase()] = cleanText(value);
  }

  const result = {
    url: pageUrl,
    title: cleanText((html.match(/<title\\b[^>]*>([\\s\\S]*?)<\\/title>/i) || [])[1]) || meta['og:title'] || meta['twitter:title'] || '',
    description: meta.description || meta['og:description'] || '',
    brand: '', model: '', sku: '', image: meta['og:image'] || '',
    availability: '', price: '', currency: '',
    shipping: { amount: null, currency: '', destination: '', deliveryTime: '', evidence: '' },
    priceEvidence: '', attributes: [],
    source: new URL(pageUrl).hostname, fetched: true,
    checkoutTotal: null, costComplete: false,
    costNotice: 'Cena i dostawa odczytane ze strony nie potwierdzają wszystkich opłat końcowych. Koszt całkowity pozostaje niezweryfikowany.'
  };

  const scripts = html.match(/<script\\b[^>]*type\\s*=\\s*["']application\\/ld\\+json["'][^>]*>[\\s\\S]*?<\\/script>/gi) || [];
  const products = [];
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(visit); return; }
    const type = node['@type'];
    if (type === 'Product' || (Array.isArray(type) && type.includes('Product'))) products.push(node);
    if (node['@graph']) visit(node['@graph']);
    if (node.itemListElement) visit(node.itemListElement);
    if (node.mainEntity) visit(node.mainEntity);
  }
  for (const script of scripts) {
    try {
      const json = script.replace(/^<script\\b[^>]*>/i, '').replace(/<\\/script>$/i, '');
      visit(JSON.parse(json));
    } catch {}
  }

  const product = products[0];
  if (product) {
    result.title = cleanText(product.name) || result.title;
    result.description = cleanText(product.description) || result.description;
    result.brand = cleanText(typeof product.brand === 'object' ? product.brand.name : product.brand, 160);
    result.model = cleanText(product.model || product.mpn, 160);
    result.sku = cleanText(product.sku || product.gtin13 || product.gtin14 || product.gtin, 160);
    result.image = cleanText(Array.isArray(product.image) ? product.image[0] : (typeof product.image === 'object' ? product.image.url : product.image), 1000) || result.image;

    const offersValue = product.offers;
    const offers = Array.isArray(offersValue) ? offersValue : [offersValue];
    const offer = offers.find(item => item && typeof item === 'object' && item.price !== undefined)
      || offers.find(item => item && typeof item === 'object') || null;
    if (offer) {
      const rawPrice = offer.price !== undefined ? offer.price : offer.lowPrice;
      result.price = rawPrice !== undefined ? cleanText(rawPrice, 80) : '';
      result.currency = cleanText(offer.priceCurrency, 12).toUpperCase();
      result.availability = lastPathPart(offer.availability);
      result.priceEvidence = 'schema.org Product/Offer';
      result.shipping = extractShipping(offer);
    }
    result.attributes = (Array.isArray(product.additionalProperty) ? product.additionalProperty : [])
      .slice(0, 30)
      .map(item => ({ name: cleanText(item.name, 100), value: cleanText(item.value, 200) }))
      .filter(item => item.name && item.value);
  }

  if (!result.price && meta['product:price:amount']) {
    result.price = cleanText(meta['product:price:amount'], 80);
    result.currency = cleanText(meta['product:price:currency'] || meta['og:price:currency'], 12).toUpperCase();
    result.priceEvidence = 'Open Graph product price metadata';
  }
  if (!result.availability && meta['product:availability']) result.availability = meta['product:availability'];

  // Meta price and shipping values are evidence from the page, not proof of checkout total.
  result.priceIsNumeric = result.price !== '' && Number.isFinite(Number(result.price.replace(',', '.')));
  result.priceIsPln = result.currency === 'PLN' || result.currency === 'ZŁ';
  result.shipping.knownPln = result.shipping.amount !== null && ['PLN', 'ZŁ'].includes(result.shipping.currency);
  return result;
}

async function fetchProductDetails(value, fetchImpl = fetch) {
  let url = validateProductUrl(value);
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    const response = await fetchImpl(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: { 'User-Agent': 'SmartCartProductDetails/1.1', Accept: 'text/html,application/xhtml+xml' }
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location || redirects === 3) throw new Error('Strona przekierowuje zbyt wiele razy.');
      url = validateProductUrl(new URL(location, url).toString());
      continue;
    }
    if (!response.ok) throw new Error('Sklep nie udostępnił strony produktu (HTTP ' + response.status + ').');
    if (!/text\\/html|application\\/xhtml\\+xml/i.test(response.headers.get('content-type') || '')) {
      throw new Error('Adres nie zwrócił strony HTML produktu.');
    }
    const html = await response.text();
    if (html.length > 2000000) throw new Error('Strona produktu jest zbyt duża do analizy.');
    const result = extractProductDetails(html, url.toString());
    if (!result.title && !result.description && !result.brand) {
      throw new Error('Nie znaleziono czytelnych szczegółów produktu na tej stronie. Sklep może ładować dane dynamicznie lub blokować odczyt.');
    }
    return result;
  }
  throw new Error('Nie udało się pobrać szczegółów produktu.');
}

module.exports = { validateProductUrl, extractProductDetails, fetchProductDetails, extractShipping };
