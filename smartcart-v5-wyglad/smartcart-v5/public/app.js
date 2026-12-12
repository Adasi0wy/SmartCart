const $ = selector => document.querySelector(selector);
const form = $('#searchForm');
const queryInput = $('#query');
const button = $('#searchButton');
const statusEl = $('#status');
const resultsEl = $('#results');
const noticeEl = $('#notice');
const sortEl = $('#sort');
const maxPriceEl = $('#maxPrice');
const storeFilterEl = $('#storeFilter');
const knownOnlyEl = $('#knownOnly');
const summaryEl = $('#summary');
let currentOffers = [];
let lastQuery = '';
const PRODUCT_CATALOG_KEY = 'smartcart-product-catalog-v1';
const BASKET_KEY = 'smartcart-product-basket-v1';
let productCatalog = safeRead(PRODUCT_CATALOG_KEY, []);
if (!Array.isArray(productCatalog)) productCatalog = [];
const starterProducts = window.SmartCartCatalog.DEFAULT_PRODUCTS || [];
let catalogSeedChanged = false;
starterProducts.forEach(product => {
  if (!productCatalog.some(saved => window.SmartCartCatalog.sameProduct(saved, product))) {
    productCatalog.unshift(product);
    catalogSeedChanged = true;
  }
});
if (catalogSeedChanged) {
  productCatalog = productCatalog.slice(0, 500);
  safeWrite(PRODUCT_CATALOG_KEY, productCatalog);
}
let basket = safeRead(BASKET_KEY, []);
if (!Array.isArray(basket)) basket = [];
basket = basket.map(item => {
  if (item && item.product && item.product.query) return { ...item, offers: Array.isArray(item.offers) ? item.offers : [] };
  const product = window.SmartCartCatalog.createProduct({ name: item?.query || item?.selectedTitle || 'Produkt', category: 'other' }, () => String(item?.id || Date.now()));
  return { id: String(item?.id || product.id), product, query: product.query, offers: [] };
});
let compareItems = safeRead('smartcart-compare-v1', []);
if (!Array.isArray(compareItems)) compareItems = [];
compareItems = compareItems.slice(0, 5);
const MAX_BASKET_PRODUCTS = 8;
const MAX_BASKET_STORES = 15;

const money = value => new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' }).format(value);
const FAVORITES_KEY = 'smartcart-favorites-v1';
const PRICE_HISTORY_KEY = 'smartcart-price-history-v1';
const PRICE_ALERTS_KEY = 'smartcart-price-alerts-v1';
let activeTab = 'offers';
let searchSequence = 0;
function safeRead(key, fallback) {
  try { const value = JSON.parse(localStorage.getItem(key) || 'null'); return value ?? fallback; }
  catch { return fallback; }
}
function safeWrite(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
function saveBasket() { safeWrite(BASKET_KEY, basket); }
function productCategoryLabel(id) { return window.SmartCartCatalog.PRODUCT_CATEGORIES.find(item => item.id === id)?.label || 'Pozostałe'; }
function addProductToCatalog(product) {
  const existing = productCatalog.find(item => window.SmartCartCatalog.sameProduct(item, product));
  if (existing) return existing;
  productCatalog.unshift(product); productCatalog = productCatalog.slice(0, 500); safeWrite(PRODUCT_CATALOG_KEY, productCatalog); return product;
}
function addCatalogProductToBasket(product) {
  if (basket.length >= MAX_BASKET_PRODUCTS) { showNotice(`Koszyk obsługuje maksymalnie ${MAX_BASKET_PRODUCTS} produktów.`); return; }
  if (basket.some(item => window.SmartCartCatalog.sameProduct(item.product, product))) { showNotice('Ten produkt jest już w koszyku.'); return; }
  basket.push({ id: product.id, product, query: product.query, offers: [] }); saveBasket(); renderBasket();
  showNotice(`Dodano „${product.name}” do koszyka. Sklepy zostaną wyszukane dopiero podczas analizy.`);
}
function renderCatalogMatches() {
  const target = $('#catalogMatches'); if (!target) return; target.replaceChildren();
  const query = $('#catalogSearch').value; const matches = window.SmartCartCatalog.searchCatalog(productCatalog, query);
  if (!matches.length) { const empty = document.createElement('p'); empty.className = 'catalog-note'; empty.textContent = query.trim() ? 'Nie znaleziono produktu w Twojej bazie. Możesz dodać go jako własny.' : 'Twoja baza będzie się rozbudowywać wraz z dodawaniem produktów.'; target.append(empty); return; }
  matches.forEach(product => {
    const row = document.createElement('div'); row.className = 'catalog-match'; const info = document.createElement('div');
    const name = document.createElement('strong'); name.textContent = product.name; const meta = document.createElement('span'); meta.textContent = [product.brand, product.model, productCategoryLabel(product.category)].filter(Boolean).join(' · '); info.append(name, meta);
    const add = document.createElement('button'); add.type = 'button'; add.textContent = 'Dodaj'; add.addEventListener('click', () => addCatalogProductToBasket(product)); row.append(info, add); target.append(row);
  });
}
function setupProductCatalog() {
  const category = $('#customProductCategory');
  if (category) window.SmartCartCatalog.PRODUCT_CATEGORIES.forEach(item => { const option = document.createElement('option'); option.value = item.id; option.textContent = item.label; category.append(option); });
  $('#catalogSearch')?.addEventListener('input', renderCatalogMatches);
  $('#customProductForm')?.addEventListener('submit', event => {
    event.preventDefault(); const product = window.SmartCartCatalog.createProduct({ name: $('#customProductName').value, brand: $('#customProductBrand').value, model: $('#customProductModel').value, category: $('#customProductCategory').value });
    if (!product) { showNotice('Wpisz nazwę produktu (minimum 2 znaki).'); return; }
    const saved = addProductToCatalog(product); addCatalogProductToBasket(saved); $('#customProductForm').reset(); renderCatalogMatches();
  });
  renderCatalogMatches();
}
function offerKey(offer) { return `${offer.store}|${offer.link || offer.title}`; }
function getFavorites() { const value=safeRead(FAVORITES_KEY,[]); return Array.isArray(value)?value:[]; }
function isFavorite(offer) { return getFavorites().some(x=>x.key===offerKey(offer)); }
function toggleFavorite(offer) {
  let favorites=getFavorites();
  const key=offerKey(offer);
  favorites=favorites.some(x=>x.key===key)?favorites.filter(x=>x.key!==key):[{key,offer,addedAt:new Date().toISOString()},...favorites].slice(0,100);
  safeWrite(FAVORITES_KEY,favorites);
  render(); renderFavorites(); updateTabCounts();
}
function storeFavicon(offer) {
  try { const host=new URL(offer.link).hostname; return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`; }
  catch { return ''; }
}
function recordPriceHistory(query, offers) {
  const history=safeRead(PRICE_HISTORY_KEY,{});
  const now=new Date().toISOString();
  const snapshot={at:now,offers:offers.filter(o=>o.total!==null).map(o=>({store:o.store,total:o.total,price:o.price,delivery:o.delivery}))};
  if (!snapshot.offers.length) return;
  const key=query.toLocaleLowerCase('pl');
  history[key]={query,points:[...(history[key]?.points||[]),snapshot].slice(-60)};
  safeWrite(PRICE_HISTORY_KEY,history);
}
function updateSavings() {
  const known=currentOffers.filter(o=>o.total!==null);
  const panel=$('#savingsPanel');
  panel.classList.toggle('hidden',known.length<2);
  if(known.length<2) return;
  const values=known.map(o=>o.total);
  const saving=Math.max(...values)-Math.min(...values);
  $('#savingsAmount').textContent=money(saving);
  $('#savingsCaption').textContent=`Różnica między ${money(Math.min(...values))} a ${money(Math.max(...values))}; ${known.length} znalezionych ofert. To nie jest gwarantowana oszczędność względem całego rynku.`;
}
function getPriceAlerts(){const value=safeRead(PRICE_ALERTS_KEY,[]);return Array.isArray(value)?value:[];}
function updateAlertCount(){const el=$('#tabAlertCount');if(el)el.textContent=String(getPriceAlerts().length);}
function createPriceAlert(){
  const known=currentOffers.filter(o=>o.total!==null&&!o.unavailable);
  if(!lastQuery||!known.length){showNotice('Nie ma ofert z potwierdzoną ceną całkowitą, dla których można ustawić alert.');return;}
  const current=Math.min(...known.map(o=>o.total));
  const raw=window.prompt(`Najniższa znana cena to ${money(current)}. Przy jakiej cenie mam pokazać alert? Wpisz kwotę w zł.`);
  if(raw===null)return;const target=Number(String(raw).replace(',','.'));
  if(!Number.isFinite(target)||target<=0){showNotice('Podaj poprawną kwotę większą od zera.');return;}
  const alerts=getPriceAlerts();
  if(alerts.some(a=>a.query.toLowerCase()===lastQuery.toLowerCase()&&a.target===target)){showNotice('Taki alert już istnieje.');return;}
  alerts.unshift({id:`${Date.now()}-${Math.random().toString(36).slice(2,7)}`,query:lastQuery,target,createdAt:new Date().toISOString(),lastTriggeredAt:null});
  safeWrite(PRICE_ALERTS_KEY,alerts.slice(0,50));updateAlertCount();renderPriceAlerts();showNotice(`Ustawiono alert dla „${lastQuery}” poniżej ${money(target)}.`);
}
function checkPriceAlerts(query,offers){
  const alerts=getPriceAlerts();let changed=false;const known=offers.filter(o=>o.total!==null&&!o.unavailable);
  if(!known.length)return;const lowest=Math.min(...known.map(o=>o.total));
  alerts.forEach(a=>{if(a.query.toLowerCase()===query.toLowerCase()&&lowest<=a.target&&(!a.lastTriggeredAt||lowest<(a.lastSeenPrice??Infinity))){a.lastTriggeredAt=new Date().toISOString();a.lastSeenPrice=lowest;changed=true;showNotice(`♢ ALERT CENOWY: ${a.query} kosztuje teraz ${money(lowest)} (próg ${money(a.target)}).`);}});
  if(changed)safeWrite(PRICE_ALERTS_KEY,alerts);updateAlertCount();
}
function renderPriceAlerts(){const target=$('#alertsList');if(!target)return;target.replaceChildren();const alerts=getPriceAlerts();if(!alerts.length){const empty=document.createElement('div');empty.className='empty';empty.textContent='Nie masz jeszcze alertów. Wyszukaj produkt i ustaw próg cenowy przy jednej z ofert.';target.append(empty);return;}alerts.forEach(a=>{const card=document.createElement('article');card.className='alert-card';const info=document.createElement('div');const title=document.createElement('strong');title.textContent=a.query;const detail=document.createElement('p');detail.textContent=`Powiadom przy cenie ≤ ${money(a.target)}${a.lastTriggeredAt?` · Ostatnio wykryto ${money(a.lastSeenPrice)} (${new Date(a.lastTriggeredAt).toLocaleString('pl-PL')})`:' · Oczekuje na kolejne wyszukiwanie'}`;info.append(title,detail);const remove=document.createElement('button');remove.type='button';remove.className='remove-basket';remove.textContent='Usuń';remove.addEventListener('click',()=>{safeWrite(PRICE_ALERTS_KEY,getPriceAlerts().filter(x=>x.id!==a.id));renderPriceAlerts();updateAlertCount();});card.append(info,remove);target.append(card);});}
function updateTabCounts() {
  $('#tabBasketCount').textContent=String(basket.length);
  $('#tabCompareCount').textContent=String(compareItems.length);
  $('#tabFavoriteCount').textContent=String(getFavorites().length);
}
function setTab(tab) {
  activeTab=tab;
  document.querySelectorAll('.main-tab').forEach(b=>{const active=b.dataset.tab===tab;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
  document.querySelectorAll('.offers-only').forEach(el=>el.classList.toggle('hidden',tab!=='offers'));
  $('#results').classList.toggle('hidden',tab!=='offers');
  $('#savingsPanel').classList.toggle('hidden',tab!=='offers'||currentOffers.filter(o=>o.total!==null).length<2);
  $('#basketPanel').classList.toggle('hidden',tab!=='basket');
  $('#compareView').classList.toggle('hidden',tab!=='compare');
  if(tab==='compare') renderCompare();
  $('#favoritesView').classList.toggle('hidden',tab!=='favorites');
  $('#priceHistoryView').classList.toggle('hidden',tab!=='history');
  $('#alertsView').classList.toggle('hidden',tab!=='alerts');
  if(tab==='alerts') renderPriceAlerts();
  if(tab==='favorites') renderFavorites();
  if(tab==='history') renderPriceHistory();
}
function addToCompare() {
  if (!lastQuery || !currentOffers.length) return;
  if (compareItems.some(item => item.query.toLocaleLowerCase('pl') === lastQuery.toLocaleLowerCase('pl'))) {
    showNotice('Ten produkt jest już w porównaniu.');
    return;
  }
  if (compareItems.length >= 5) {
    showNotice('Porównanie obsługuje maksymalnie 5 produktów. Usuń jeden, aby dodać kolejny.');
    return;
  }
  compareItems.push({ query: lastQuery, offers: currentOffers.slice(0, 30), addedAt: new Date().toISOString() });
  safeWrite('smartcart-compare-v1', compareItems);
  updateTabCounts();
  showNotice(`Dodano „${lastQuery}” do porównania.`);
}
function renderCompare() {
  const target = $('#compareList');
  target.replaceChildren();
  if (!compareItems.length) {
    const empty = document.createElement('div'); empty.className='empty';
    empty.textContent='Nie dodano jeszcze produktów. Wróć do Ofert, wyszukaj produkt i kliknij „Porównaj”.';
    target.append(empty); return;
  }

  const summaries = compareItems.map(item => ({ item, summary: window.SmartCartComparison.summarizeComparison(item) }));
  const overview = document.createElement('div');
  overview.className = 'compare-overview';
  const metrics = [
    ['Porównywane wyszukiwania', String(summaries.length)],
    ['Znalezione oferty', String(summaries.reduce((sum, entry) => sum + entry.summary.offerCount, 0))],
    ['Oferty z pełnym kosztem', String(summaries.reduce((sum, entry) => sum + entry.summary.knownTotalCount, 0))]
  ];
  metrics.forEach(([label, value]) => {
    const metric = document.createElement('div'); metric.className = 'compare-metric';
    const caption = document.createElement('span'); caption.textContent = label;
    const strong = document.createElement('strong'); strong.textContent = value;
    metric.append(caption, strong); overview.append(metric);
  });
  target.append(overview);

  summaries.forEach(({item, summary}, index) => {
    const card=document.createElement('article'); card.className='compare-card';
    const head=document.createElement('div'); head.className='compare-card-head';
    const title=document.createElement('strong'); title.textContent=item.query || 'Produkt bez nazwy';
    const remove=document.createElement('button'); remove.type='button'; remove.className='remove-basket'; remove.textContent='Usuń';
    remove.setAttribute('aria-label', `Usuń ${item.query || 'produkt'} z porównania`);
    remove.addEventListener('click',()=>{compareItems.splice(index,1);safeWrite('smartcart-compare-v1',compareItems);renderCompare();updateTabCounts();});
    head.append(title,remove); card.append(head);

    const meta=document.createElement('div'); meta.className='compare-stats';
    [
      [`Sklepy: ${summary.storeCount}`],
      [`Oferty: ${summary.availableCount}`],
      [`Pełny koszt: ${summary.knownTotalCount}`],
      [`Zgodne modele: ${summary.exactModelCount}`]
    ].forEach(([label])=>{const chip=document.createElement('span');chip.textContent=label;meta.append(chip);});
    card.append(meta);

    const best=document.createElement('p'); best.className='compare-meta';
    best.textContent=summary.bestOffer
      ? `Najlepsza znana oferta: ${money(summary.bestOffer.total)} · ${summary.bestOffer.store}. Ranking nie obejmuje ofert z nieznaną dostawą.`
      : 'Brak dostępnej oferty z potwierdzoną ceną całkowitą i dostawą.';
    card.append(best);

    const list=document.createElement('div'); list.className='compare-offers';
    if (!summary.offers.length) {
      const empty=document.createElement('p');empty.className='muted';empty.textContent='Brak zapisanych ofert dla tego wyszukiwania.';list.append(empty);
    }
    summary.offers.slice(0,5).forEach((offer, offerIndex)=>{
      const row=document.createElement('div');
      row.className='compare-offer-row'+(offerIndex===0 && summary.bestOffer===offer?' compare-offer-best':'');
      const details=document.createElement('div');details.className='compare-offer-details';
      const store=document.createElement('strong');store.textContent=offer.store || 'Sklep nieznany';
      const product=document.createElement('span');product.textContent=offer.title || item.query || 'Produkt';
      const match=document.createElement('small');match.textContent=window.SmartCartComparison.getComparisonMatchLabel(offer);
      details.append(store,product,match);

      const prices=document.createElement('div');prices.className='compare-offer-prices';
      const productPrice=document.createElement('span');productPrice.textContent=typeof offer.price==='number' ? `Produkt: ${money(offer.price)}` : 'Cena produktu nieznana';
      const delivery=document.createElement('span');delivery.textContent=offer.deliveryText || (typeof offer.delivery==='number' ? (offer.delivery===0?'Darmowa dostawa':`Dostawa: ${money(offer.delivery)}`) : 'Dostawa nieznana');
      const total=document.createElement('strong');
      total.textContent=typeof offer.total==='number' && Number.isFinite(offer.total) ? money(offer.total) : 'Brak pełnego kosztu';
      if (offer.unavailable) total.textContent='Niedostępny według źródła';
      prices.append(productPrice,delivery,total);
      row.append(details,prices);
      if(offer.link){const link=document.createElement('a');link.href=offer.link;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Oferta ↗';link.className='compare-offer-link';row.append(link);}
      list.append(row);
    });
    card.append(list);
    if(summary.offers.length>5){const more=document.createElement('p');more.className='muted';more.textContent=`Pokazano 5 z ${summary.offers.length} zapisanych ofert.`;card.append(more);}
    target.append(card);
  });
}
function renderFavorites() {
  const target=$('#favoritesList'); target.replaceChildren();
  const favorites=getFavorites();
  if(!favorites.length){const empty=document.createElement('div');empty.className='empty';empty.textContent='Nie masz jeszcze ulubionych ofert. Kliknij serduszko przy wybranej ofercie.';target.append(empty);return;}
  favorites.forEach(item=>{
    const offer=item.offer, card=document.createElement('article');card.className='favorite-card';
    const imgUrl=offer.thumbnail||storeFavicon(offer);
    if(imgUrl){const img=document.createElement('img');img.src=imgUrl;img.alt='';img.loading='lazy';img.className='favorite-image';img.onerror=()=>img.remove();card.append(img);}
    const info=document.createElement('div');info.className='favorite-info';
    const title=document.createElement('strong');title.textContent=offer.title;
    const store=document.createElement('span');store.textContent=offer.store;
    const price=document.createElement('b');price.textContent=offer.total===null?'Cena całkowita nieznana':money(offer.total);
    info.append(title,store,price);card.append(info);
    const actions=document.createElement('div');actions.className='favorite-actions';
    if(offer.link){const a=document.createElement('a');a.href=offer.link;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Sklep ↗';actions.append(a);}
    const remove=document.createElement('button');remove.type='button';remove.className='remove-basket';remove.textContent='Usuń';remove.addEventListener('click',()=>{safeWrite(FAVORITES_KEY,getFavorites().filter(x=>x.key!==item.key));renderFavorites();updateTabCounts();});
    actions.append(remove);card.append(actions);target.append(card);
  });
}
function renderPriceHistory() {
  const target=$('#priceHistoryList');target.replaceChildren();
  const history=safeRead(PRICE_HISTORY_KEY,{});
  const entries=Object.values(history).sort((a,b)=>b.points.length-a.points.length);
  if(!entries.length){const empty=document.createElement('div');empty.className='empty';empty.textContent='Brak historii cen. Wyszukaj produkty w różnych dniach, aby zacząć zbierać dane.';target.append(empty);return;}
  entries.forEach(entry=>{
    const card=document.createElement('article');card.className='history-chart-card';
    const heading=document.createElement('div');heading.className='history-chart-heading';
    const title=document.createElement('strong');title.textContent=entry.query;
    const count=document.createElement('span');count.textContent=`${entry.points.length} pomiarów`;
    heading.append(title,count);card.append(heading);
    const values=entry.points.map(point=>Math.min(...point.offers.map(o=>o.total)));
    const chart=document.createElementNS('http://www.w3.org/2000/svg','svg');
    chart.setAttribute('viewBox','0 0 600 150');chart.setAttribute('role','img');chart.setAttribute('aria-label',`Historia najniższych cen dla ${entry.query}`);
    const min=Math.min(...values),max=Math.max(...values),range=Math.max(max-min,1);
    const points=values.map((v,i)=>`${values.length===1?300:i*560/(values.length-1)+20},${125-(v-min)/range*95}`).join(' ');
    const poly=document.createElementNS('http://www.w3.org/2000/svg','polyline');poly.setAttribute('points',points);poly.setAttribute('fill','none');poly.setAttribute('stroke','#77e0bd');poly.setAttribute('stroke-width','4');poly.setAttribute('stroke-linecap','round');poly.setAttribute('stroke-linejoin','round');chart.append(poly);
    const latest=entry.points[entry.points.length-1];
    const current=Math.min(...latest.offers.map(o=>o.total));
    const footer=document.createElement('p');footer.textContent=`Ostatni najniższy pomiar: ${money(current)} · ${new Date(latest.at).toLocaleString('pl-PL')}`;
    card.append(chart,footer);target.append(card);
  });
}

function showNotice(message) { noticeEl.textContent = message; noticeEl.classList.remove('hidden'); }
function hideNotice() { noticeEl.textContent = ''; noticeEl.classList.add('hidden'); }

function readHistory() {
  try { return JSON.parse(localStorage.getItem('smartcart-history') || '[]').filter(x => typeof x === 'string').slice(0, 8); }
  catch { return []; }
}
function saveHistory(query) {
  const history = [query, ...readHistory().filter(item => item.toLowerCase() !== query.toLowerCase())].slice(0, 8);
  try { localStorage.setItem('smartcart-history', JSON.stringify(history)); } catch {}
  renderHistory();
}
function renderHistory() {
  const target = $('#history');
  target.replaceChildren();
  const history = readHistory();
  if (!history.length) {
    const empty = document.createElement('span'); empty.className = 'muted'; empty.textContent = 'Brak historii.'; target.append(empty); return;
  }
  history.forEach(query => {
    const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'history-chip'; chip.textContent = query;
    chip.addEventListener('click', () => { queryInput.value = query; search(query); });
    target.append(chip);
  });
}
function sortOffers(offers) {
  const mode = sortEl.value;
  return [...offers].sort((a, b) => {
    if (mode === 'store') return a.store.localeCompare(b.store, 'pl');
    if (mode === 'smart') {
      const relevance = (b.intelligence?.qualityScore ?? b.relevanceScore ?? b.matchScore ?? 0) - (a.intelligence?.qualityScore ?? a.relevanceScore ?? a.matchScore ?? 0);
      if (relevance) return relevance;
      return (a.total ?? Infinity) - (b.total ?? Infinity);
    }
    if (mode === 'price') return (a.price ?? Infinity) - (b.price ?? Infinity);
    if (a.total === null && b.total === null) return (a.price ?? Infinity) - (b.price ?? Infinity);
    if (a.total === null) return 1;
    if (b.total === null) return -1;
    return a.total - b.total;
  });
}
function filteredOffers() {
  const max = maxPriceEl.value === '' ? Infinity : Number(maxPriceEl.value);
  const store = storeFilterEl.value.trim().toLocaleLowerCase('pl');
  return sortOffers(currentOffers).filter(offer => {
    if (knownOnlyEl.checked && offer.total === null) return false;
    if (Number.isFinite(max) && (offer.total === null || offer.total > max)) return false;
    if (store && !offer.store.toLocaleLowerCase('pl').includes(store)) return false;
    return true;
  });
}
function updateSummary() {
  const complete = currentOffers.filter(offer => offer.total !== null).sort((a, b) => a.total - b.total);
  summaryEl.classList.toggle('hidden', currentOffers.length === 0);
  $('#bestPrice').textContent = complete.length ? money(complete[0].total) : 'Brak danych';
  $('#bestStore').textContent = complete.length ? complete[0].store : '—';
  $('#knownCount').textContent = `${complete.length} / ${currentOffers.length}`;
}
function calculateOfferTotal(offer, deliveryCost) {
  const amount=Number(deliveryCost);
  if(offer.price===null||!Number.isFinite(amount)||amount<0||amount>10000)return null;
  return Math.round((offer.price+amount)*100)/100;
}

function render() {
  const offers = filteredOffers();
  resultsEl.replaceChildren();
  if (!currentOffers.length) return;
  if (!offers.length) {
    const empty = document.createElement('div'); empty.className = 'empty'; empty.textContent = 'Brak ofert pasujących do filtrów. Zmień kryteria.';
    resultsEl.append(empty); return;
  }
  offers.forEach(offer => {
    const isBest = offer.total !== null && offer.total === Math.min(...currentOffers.filter(x => x.total !== null).map(x => x.total));
    const article = document.createElement('article'); article.className = `offer${isBest ? ' best' : ''}`;
    const imageWrap = document.createElement('div'); imageWrap.className = 'image-wrap';
    if (offer.thumbnail) {
      const img = document.createElement('img'); img.className = 'thumb'; img.src = offer.thumbnail; img.alt = ''; img.loading = 'lazy';
      img.onerror = () => { img.remove(); imageWrap.textContent = '▧'; imageWrap.classList.add('placeholder'); };
      imageWrap.append(img);
    } else { imageWrap.textContent = '▧'; imageWrap.classList.add('placeholder'); }
    const details = document.createElement('div'); details.className = 'details';
    const title = document.createElement('h3'); title.className = 'product-title'; title.textContent = offer.title;
    const store = document.createElement('p'); store.className = 'store'; store.textContent = offer.store;
    const availability = document.createElement('p'); availability.className = 'availability'; availability.textContent = offer.availability || 'Dostępność niepotwierdzona';
    details.append(title);
    const storeLine=document.createElement('div');storeLine.className='store-line';
    const favicon=storeFavicon(offer);
    if(favicon){const logo=document.createElement('img');logo.src=favicon;logo.alt='';logo.className='store-logo';logo.loading='lazy';logo.onerror=()=>logo.remove();storeLine.append(logo);}
    storeLine.append(store);details.append(storeLine, availability);
    if (isBest) { const tag = document.createElement('span'); tag.className = 'best-tag'; tag.textContent = 'NAJTANIEJ Z DOSTAWĄ'; details.append(tag); }
    if (offer.matchLabel) {
      const matchTag=document.createElement('span');
      matchTag.className='match-tag'+(offer.exactModelMatch?' exact':'');
      matchTag.textContent=`${offer.matchLabel} · ${offer.matchScore}%`;
      matchTag.title='Automatyczna ocena podobieństwa nazwy. Przed zakupem sprawdź pełny model, pamięć, kolor i wariant.';
      details.append(matchTag);
    }
    if (offer.intelligence) {
      const category = document.createElement('span');
      category.className = 'intelligence-category';
      category.textContent = `Kategoria: ${offer.intelligence.category.label}`;
      details.append(category);
      const quality = document.createElement('span');
      quality.className = 'intelligence-quality';
      quality.textContent = `Ocena oferty: ${offer.intelligence.qualityScore}/100 · ${offer.intelligence.qualityLabel}`;
      details.append(quality);
      if (offer.intelligence.specs.length) {
        const specs = document.createElement('div'); specs.className = 'intelligence-specs';
        offer.intelligence.specs.forEach(spec => {
          const chip = document.createElement('span'); chip.className = 'intelligence-chip';
          const labels = { storage:'Pamięć', ram:'RAM', battery:'Bateria', screen:'Ekran', refreshRate:'Odświeżanie', camera:'Aparat', cpu:'Procesor', gpu:'Grafika', resolution:'Rozdzielczość', panel:'Matryca', response:'Czas reakcji', length:'Długość', castingWeight:'Ciężar wyrzutowy', sections:'Sekcje', material:'Materiał', action:'Akcja', size:'Rozmiar', gearRatio:'Przełożenie', bearings:'Łożyska', drag:'Hamulec', retrieve:'Nawój', volume:'Pojemność', energyClass:'Klasa energ.', noise:'Hałas', noFrost:'No Frost', dimensions:'Wymiary', tireSize:'Rozmiar opony', loadIndex:'Indeks nośności', speedIndex:'Indeks prędkości', season:'Sezon', engine:'Silnik', power:'Moc', fuel:'Paliwo', gearbox:'Skrzynia', purpose:'Przeznaczenie', weight:'Waga', color:'Kolor', capacity:'Pojemność' };
          chip.textContent = `${labels[spec.key] || spec.key}: ${spec.value}`; specs.append(chip);
        });
        details.append(specs);
      }
      const specMatch = offer.intelligence.specMatch;
      if (specMatch.conflicts.length || specMatch.missing.length) {
        const warning = document.createElement('p'); warning.className = 'intelligence-warning';
        const conflicts = specMatch.conflicts.map(item => `${item.key}: ${item.expected} → ${item.actual}`);
        const missing = specMatch.missing.map(key => `${key}: nie znaleziono w opisie`);
        warning.textContent = 'Sprawdź parametry: ' + [...conflicts, ...missing].join(' · ');
        details.append(warning);
      } else if (specMatch.comparedCount > 0) {
        const verified = document.createElement('span'); verified.className = 'intelligence-spec-ok';
        verified.textContent = `Parametry zgodne w opisie: ${specMatch.matched.length}/${specMatch.comparedCount}`;
        details.append(verified);
      }
      if (offer.intelligence.priceSignal) {
        const signal = document.createElement('div');
        signal.className = `intelligence-price-signal ${offer.intelligence.priceSignal.type}`;
        signal.textContent = offer.intelligence.priceSignal.label;
        signal.title = offer.intelligence.priceSignal.detail;
        details.append(signal);
      }
    }
    const numbers = document.createElement('div'); numbers.className = 'numbers';
    const total = document.createElement('strong'); total.className = `total${offer.total === null ? ' unknown' : ''}`;
    total.textContent = offer.costComplete && offer.total !== null ? money(offer.total) : 'KOSZT NIEZWERYFIKOWANY';
    const breakdown = document.createElement('p'); breakdown.className = 'breakdown';
    breakdown.textContent = `Produkt: ${offer.price === null ? offer.priceText : money(offer.price)} · Dostawa: ${offer.delivery === null ? offer.deliveryText : (offer.delivery === 0 ? 'Darmowa' : money(offer.delivery))}`;
    numbers.append(total, breakdown);
    if (offer.additionalFees?.length) {
      const fees = document.createElement('p'); fees.className = 'breakdown';
      fees.textContent = 'Dodatkowe opłaty wykryte w danych: ' + offer.additionalFees.map(fee => fee.label + ': ' + money(fee.amount)).join(' · ');
      numbers.append(fees);
    }
    if (!offer.costComplete) {
      const warning = document.createElement('p'); warning.className = 'basket-warning';
      warning.textContent = offer.unresolvedAdditionalFees ? 'Niepełny koszt: wykryto opłatę, której kwoty źródło nie podało.' : 'Niepełny koszt: źródło nie potwierdziło ceny w PLN i/lub kosztu dostawy. Oferta nie bierze udziału w rankingu cen całkowitych.';
      numbers.append(warning);
    }
    if (offer.link) {
      const link = document.createElement('a'); link.className = 'open-link'; link.href = offer.link;
      link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'Otwórz ofertę ↗'; numbers.append(link);
    }
    const detailsButton=document.createElement('button');
    detailsButton.type='button'; detailsButton.className='favorite-toggle'; detailsButton.textContent='⌕ Analizuj szczegóły strony';
    detailsButton.addEventListener('click',async()=>{
      detailsButton.disabled=true; detailsButton.textContent='Analizuję stronę…';
      try {
        const response=await fetch('/api/product-details?url='+encodeURIComponent(offer.link));
        const data=await response.json().catch(()=>({}));
        if(!response.ok) throw new Error(data.error||'Nie udało się odczytać strony.');
        offer.pageDetails=data;
        const panel=document.createElement('div'); panel.className='intelligence-specs';
        const heading=document.createElement('strong'); heading.textContent='Dane odczytane ze strony:';
        panel.append(heading);
        const fields=[['Źródło',data.source],['Nazwa',data.title],['Marka',data.brand],['Model',data.model],['SKU / GTIN',data.sku],['Opis',data.description],['Cena na stronie',data.price?(data.price+' '+(data.currency||'')):''],['Źródło ceny',data.priceEvidence],['Dostawa',data.shipping?.amount!==null&&data.shipping?.amount!==undefined?(data.shipping.amount+' '+(data.shipping.currency||'')):'Nie podano w danych strony'],['Dostawa do',data.shipping?.destination],['Przewidywany czas',data.shipping?.deliveryTime],['Dostępność',data.availability]];
        fields.filter(item=>item[1]).forEach(([label,value])=>{const line=document.createElement('p');line.textContent=label+': '+value;panel.append(line);});
        const warning=document.createElement('p');warning.textContent=data.costNotice||'Koszt końcowy wymaga potwierdzenia w koszyku sklepu.';panel.append(warning);
        (data.attributes||[]).forEach(item=>{const line=document.createElement('p');line.textContent=item.name+': '+item.value;panel.append(line);});
        const old=details.querySelector('.product-page-details'); if(old) old.remove();
        panel.classList.add('product-page-details'); details.append(panel);
        detailsButton.textContent='✓ Szczegóły odczytane';
      } catch(error) {
        showNotice('Nie udało się przeanalizować strony: '+error.message);
        detailsButton.disabled=false; detailsButton.textContent='⌕ Spróbuj ponownie';
      }
    });
    numbers.append(detailsButton);
    const alertButton=document.createElement('button');alertButton.type='button';alertButton.className='favorite-toggle';alertButton.textContent='♢ Ustaw alert cenowy';alertButton.addEventListener('click',createPriceAlert);numbers.append(alertButton);
    const favoriteButton=document.createElement('button');
    favoriteButton.type='button';favoriteButton.className='favorite-toggle';
    favoriteButton.textContent=isFavorite(offer)?'♥ Zapisano':'♡ Ulubione';
    favoriteButton.setAttribute('aria-label',isFavorite(offer)?'Usuń z ulubionych':'Dodaj do ulubionych');
    favoriteButton.addEventListener('click',()=>toggleFavorite(offer));
    numbers.append(favoriteButton);
    const compareButton=document.createElement('button');
    compareButton.type='button'; compareButton.className='favorite-toggle';
    compareButton.textContent=compareItems.some(item=>item.query.toLocaleLowerCase('pl')===lastQuery.toLocaleLowerCase('pl'))?'✓ W porównaniu':'⇄ Porównaj';
    compareButton.disabled=compareItems.some(item=>item.query.toLocaleLowerCase('pl')===lastQuery.toLocaleLowerCase('pl'))||compareItems.length>=5;
    compareButton.addEventListener('click',addToCompare);
    numbers.append(compareButton);
    const addButton = document.createElement('button');
    addButton.type = 'button'; addButton.className = 'add-basket-button';
    addButton.textContent = '＋ Dodaj produkt do koszyka';
    addButton.disabled = false;
    addButton.title = 'Dodaj sam produkt. Aktualne sklepy i ceny zostaną sprawdzone później.';
    addButton.addEventListener('click', () => addProductToBasket(offer));
    numbers.append(addButton);
    article.append(imageWrap, details, numbers); resultsEl.append(article);
  });
}

function addProductToBasket(selectedOffer) {
  if (!selectedOffer) return;
  const product = window.SmartCartCatalog.createProduct({ name: selectedOffer.title || lastQuery, category: 'other' });
  if (!product) { showNotice('Nie udało się rozpoznać nazwy produktu.'); return; }
  addCatalogProductToBasket(addProductToCatalog(product));
}
function renderBasket() {
  const target = $('#basketItems'); target.replaceChildren();
  $('#basketCount').textContent = `${basket.length} / ${MAX_BASKET_PRODUCTS} produktów`;
  $('#optimizeBasket').disabled = basket.length === 0; $('#clearBasket').disabled = basket.length === 0; updateTabCounts(); $('#basketResult').classList.add('hidden');
  if (!basket.length) { const empty = document.createElement('div'); empty.className = 'empty'; empty.textContent = 'Koszyk jest pusty. Wyszukaj produkt w bazie lub dodaj własny.'; target.append(empty); return; }
  basket.forEach(item => {
    const row = document.createElement('div'); row.className = 'basket-item'; const copy = document.createElement('div'); copy.className = 'basket-item-copy';
    const name = document.createElement('strong'); name.textContent = item.product.name;
    const sub = document.createElement('span'); sub.className = 'basket-item-meta'; sub.textContent = [item.product.brand, item.product.model, productCategoryLabel(item.product.category)].filter(Boolean).join(' · ');
    const state = document.createElement('span'); state.className = 'basket-item-state'; state.textContent = item.offers?.length ? `Znaleziono ${item.offers.length} ofert — analiza może być ponowiona` : 'Produkt niezależny od sklepu · jeszcze nie analizowano';
    copy.append(name, sub, state); const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'remove-basket'; remove.textContent = 'Usuń'; remove.setAttribute('aria-label', `Usuń ${item.product.name} z koszyka`);
    remove.addEventListener('click', () => { basket = basket.filter(x => x.id !== item.id); saveBasket(); renderBasket(); }); row.append(copy, remove); target.append(row);
  });
}
async function optimizeBasket() {
  const output = $('#basketResult'); const optimizeButton = $('#optimizeBasket'); output.replaceChildren(); if (!basket.length) return;
  if (typeof window.BasketOptimizer !== 'function') { const p = document.createElement('p'); p.className = 'basket-warning'; p.textContent = 'Nie udało się załadować modułu optymalizacji. Odśwież stronę.'; output.append(p); output.classList.remove('hidden'); return; }
  optimizeButton.disabled = true; optimizeButton.textContent = 'Wyszukuję oferty…';
  const progress = document.createElement('p'); progress.className = 'basket-note'; output.append(progress); output.classList.remove('hidden');
  try {
    const intelligence = await ensureIntelligenceLoaded();
    for (let i = 0; i < basket.length; i += 1) {
      const item = basket[i]; progress.textContent = `Sprawdzam rynek: ${i + 1}/${basket.length} — ${item.product.name}`;
      const response = await fetch(`/api/search?q=${encodeURIComponent(item.product.query)}`);
      const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.error || `Nie udało się wyszukać: ${item.product.name}`);
      item.offers = intelligence.analyzeOffers(item.product.query, Array.isArray(data.offers) ? data.offers : []).filter(offer => offer.costComplete === true && offer.total !== null && !offer.unavailable);
    }
    saveBasket();
    const best = window.BasketOptimizer(basket.map(item => ({ query: item.product.name, offers: item.offers })), MAX_BASKET_STORES); output.replaceChildren();
    if (!best || best.impossibleIndex !== undefined) { const p = document.createElement('p'); p.className = 'basket-warning'; p.textContent = best && best.impossibleIndex !== undefined ? `Nie znaleziono oferty z rozpoznaną ceną i dostawą dla: ${basket[best.impossibleIndex].product.name}. Spróbuj poprawić nazwę lub parametry produktu.` : 'Nie udało się obliczyć koszyka.'; output.append(p); return; }
    const title = document.createElement('h3'); title.textContent = `Najniższy obliczony koszt: ${money(best.cost)}`;
    const note = document.createElement('p'); note.className = 'basket-note'; note.textContent = `Wybrane sklepy: ${best.stores.join(', ')}. Dostawa liczona raz na sklep według najwyższej znanej stawki. Stan magazynowy i łączenie paczek wymagają potwierdzenia.`;
    const list = document.createElement('div'); list.className = 'basket-optimal-list';
    best.selected.forEach((offer, i) => { const line = document.createElement('div'); line.className = 'basket-optimal-row'; const label = document.createElement('span'); label.textContent = `${basket[i].product.name} — ${offer.store}`; const price = document.createElement('strong'); price.textContent = money(offer.price); line.append(label, price); if (offer.link) { const a = document.createElement('a'); a.href = offer.link; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = 'Oferta ↗'; line.append(a); } list.append(line); });
    const delivery = document.createElement('p'); delivery.className = 'basket-note'; delivery.textContent = `Suma produktów: ${money(best.products)} · Szacowana dostawa: ${money(best.shipping)}`; output.append(title, note, list, delivery);
    if (best.truncated) { const limited = document.createElement('p'); limited.className = 'basket-warning'; limited.textContent = `Dla szybkości uwzględniono maksymalnie ${MAX_BASKET_STORES} sklepów.`; output.append(limited); }
  } catch (error) { output.replaceChildren(); const warning = document.createElement('p'); warning.className = 'basket-warning'; warning.textContent = error.message || 'Nie udało się przeanalizować koszyka.'; output.append(warning); }
  finally { optimizeButton.disabled = basket.length === 0; optimizeButton.textContent = 'Analizuj koszyk i znajdź najlepsze oferty'; }
}
$('#optimizeBasket').addEventListener('click', optimizeBasket);
$('#clearCompare').addEventListener('click',()=>{compareItems=[];safeWrite('smartcart-compare-v1',compareItems);renderCompare();updateTabCounts();});
$('#clearBasket').addEventListener('click', () => { basket=[]; saveBasket(); renderBasket(); });

let intelligenceLoadPromise = null;

async function ensureIntelligenceLoaded() {
  if (window.SmartCartIntelligence && typeof window.SmartCartIntelligence.analyzeOffers === 'function') {
    return window.SmartCartIntelligence;
  }
  if (!intelligenceLoadPromise) {
    intelligenceLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/intelligence.js?v=9.0.2&recovery=1';
      script.async = true;
      script.onload = () => {
        if (window.SmartCartIntelligence && typeof window.SmartCartIntelligence.analyzeOffers === 'function') {
          resolve(window.SmartCartIntelligence);
        } else {
          reject(new Error('Moduł analizy został pobrany, ale nie udostępnił funkcji analyzeOffers.'));
        }
      };
      script.onerror = () => reject(new Error('Nie udało się pobrać modułu analizy /intelligence.js. Sprawdź dostępność pliku na serwerze.'));
      document.head.appendChild(script);
    }).catch(error => {
      intelligenceLoadPromise = null;
      throw error;
    });
  }
  return intelligenceLoadPromise;
}

async function search(rawQuery) {
  const requestId = ++searchSequence;
  const q = String(rawQuery || '').trim().replace(/\s+/g, ' ');
  if (q.length < 2) { showNotice('Wpisz co najmniej 2 znaki.'); return; }
  lastQuery = q; queryInput.value = q;
  button.disabled = true; button.textContent = 'Szukam…'; hideNotice();
  resultsEl.replaceChildren(); summaryEl.classList.add('hidden');
  const loading = document.createElement('div'); loading.className = 'empty'; loading.textContent = 'Wyszukiwanie ofert w toku…'; resultsEl.append(loading);
  statusEl.textContent = 'Łączenie z wyszukiwarką zakupową…';
  try {
    const response = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
    const data = await response.json().catch(() => ({}));
    if (requestId !== searchSequence) return;
    if (!response.ok) throw new Error(data.error || `Błąd serwera (${response.status}).`);
    const intelligence = await ensureIntelligenceLoaded();
    currentOffers = intelligence.analyzeOffers(q, Array.isArray(data.offers) ? data.offers : []);
    recordPriceHistory(q,currentOffers);
    checkPriceAlerts(q,currentOffers);
    const intent=data.interpretedQuery||{};
    const smartInfo=$('#smartSearchInfo');
    const summary=Array.isArray(intent.summary)?intent.summary:[];
    smartInfo.replaceChildren();
    if(summary.length){
      const label=document.createElement('strong');label.textContent='Smart Search rozpoznał:';
      const chips=document.createElement('div');chips.className='smart-search-chips';
      summary.forEach(value=>{const chip=document.createElement('span');chip.className='smart-search-chip';chip.textContent=value;chips.append(chip);});
      smartInfo.append(label,chips);smartInfo.classList.remove('hidden');
    }else{smartInfo.classList.add('hidden');}
    if(intent.corrections?.length){
      const note=document.createElement('p');note.className='smart-search-note';
      note.textContent='Możliwa korekta: '+intent.corrections.map(x=>`${x.from} → ${x.to}`).join(', ');
      smartInfo.append(note);
    }
    const providerNames = Array.isArray(data.providers) ? data.providers.filter(provider => provider.status === 'ok').map(provider => provider.name) : [];
    const providerErrors = Array.isArray(data.providers) ? data.providers.filter(provider => provider.status === 'error') : [];
    statusEl.textContent = `Znaleziono ${data.count} ofert z ${data.storeCount || 0} sklepów. Źródła: ${providerNames.join(', ') || 'brak informacji'}. Dopasowanie modelu: ${data.exactModelMatchCount || 0}. Ranking ceny całkowitej obejmuje wyłącznie oferty z kompletnymi danymi kosztowymi.${data.cached ? ' Wyniki z pamięci podręcznej.' : ''}`;
    const coverage = $('#storeCoverage');
    coverage.textContent = data.stores && data.stores.length ? `Sklepy znalezione w tej sesji: ${data.stores.join(' · ')}` : '';
    coverage.classList.toggle('hidden', !(data.stores && data.stores.length));
    if (providerErrors.length) showNotice(`Nie udało się pobrać danych ze wszystkich źródeł: ${providerErrors.map(provider => provider.name).join(', ')}. Pokazuję wyniki z działających źródeł.`);
    if (data.expansionFailures > 0) showNotice(`Część dodatkowych zapytań o sprzedawców nie powiodła się (${data.expansionFailures}). Pokazuję pozostałe znalezione oferty.`);
    if (currentOffers.some(offer => offer.costComplete !== true || offer.total === null)) {
      showNotice('Część ofert ma niepełny lub niezweryfikowany koszt (np. brak potwierdzonej dostawy albo nierozpoznana opłata). Nie są uwzględniane w rankingu ceny całkowitej.');
    }
    if (!currentOffers.length) showNotice('Nie znaleziono ofert. Spróbuj wpisać dokładniejszą nazwę lub numer modelu.');
    saveHistory(q); updateSummary(); updateSavings(); render();
  } catch (error) {
    if (requestId !== searchSequence) return;
    currentOffers = []; resultsEl.replaceChildren(); statusEl.textContent = 'Wyszukiwanie nie powiodło się.'; $('#storeCoverage').classList.add('hidden'); $('#smartSearchInfo').classList.add('hidden');
    showNotice(error.message || 'Wystąpił nieznany błąd.');
  } finally {
    if (requestId === searchSequence) { button.disabled = false; button.innerHTML = 'Szukaj ofert <span>→</span>'; }
  }
}
form.addEventListener('submit', event => { event.preventDefault(); search(queryInput.value); });
sortEl.addEventListener('change', render);
[maxPriceEl, storeFilterEl, knownOnlyEl].forEach(el => el.addEventListener('input', render));
$('#clearFilters').addEventListener('click', () => {
  maxPriceEl.value = ''; storeFilterEl.value = ''; knownOnlyEl.checked = false; render();
});
$('#clearHistory').addEventListener('click', () => {
  try { localStorage.removeItem('smartcart-history'); } catch {}
  renderHistory();
});
document.querySelectorAll('[data-query]').forEach(chip => chip.addEventListener('click', () => search(chip.dataset.query)));
renderHistory();
setupProductCatalog();
renderBasket();
updateTabCounts();
renderCompare();
document.querySelectorAll('.main-tab').forEach(tab=>tab.addEventListener('click',()=>setTab(tab.dataset.tab)));
renderFavorites();
updateAlertCount();

// Umożliwia uruchomienie wyszukiwania z poziomu konsoli tylko do diagnostyki.
window.smartCartSearch = search;
