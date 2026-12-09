// SmartCart 9.0: category-aware, deterministic product specification comparison.
// Only facts explicitly present in the search query or offer title are compared.
// Missing title data is reported as unknown, never treated as a product defect.
const COMMON_PATTERNS = {
  ram: /(\b(?:4|6|8|12|16|18|24|32|36|48|64|96|128)\s?gb\s?(?:ram|ddr[345])\b|\bddr[345]\s?\d{1,2}\s?gb\b)/i,
  storage: /(\b\d{2,4}(?:[.,]\d+)?\s?(?:tb|gb)\b)/i,
  refreshRate: /(\b(?:60|75|90|100|120|144|165|180|200|240|280|300|360)\s?hz\b)/i,
  screen: /(\b\d{1,2}(?:[.,]\d)?\s?(?:in|inch|cali|")\b)/i,
  gpu: /(\b(?:rtx\s?\d{4}(?:\s?ti)?|rx\s?\d{4}(?:\s?xt)?|radeon\s?\w+|geforce\s?\w+)\b)/i,
  cpu: /(\b(?:ryzen\s?[3579]\s?\d{4,5}\w*|core\s?i[3579]-?\d{4,5}\w*|ultra\s?[3579]\s?\d{3}\w*)\b)/i,
  color: /(?:^|\b)(black|white|czarny|czarna|czarne|biały|biała|białe|silver|srebrny|blue|niebieski|red|czerwony|green|zielony|pink|różowy)(?:\b|$)/i,
  weight: /(\b\d+(?:[.,]\d+)?\s?(?:kg|g)\b)/i,
  power: /(\b\d{2,5}\s?w\b)/i,
  dimensions: /(\b\d{2,4}\s?[x×]\s?\d{2,4}(?:\s?[x×]\s?\d{2,4})?\s?(?:mm|cm)\b)/i,
  capacity: /(\b\d{1,4}(?:[.,]\d+)?\s?(?:l|ml)\b)/i
};

const CATEGORY_RULES = [
  { id: "phone", label: "Telefon", test: /\b(telefon|smartfon|smartphone|iphone|galaxy s\d|pixel \d)\b/i, specs: {
    ram: /(\b(?:4|6|8|12|16|18|24)\s?gb\s?ram\b)/i,
    storage: /(\b(?:64|128|256|512|1024|2048)\s?gb\b|\b[12]\s?tb\b)/i,
    battery: /(\b\d{3,5}\s?mah\b)/i, screen: /(\b\d{1,2}(?:[.,]\d)?\s?(?:in|inch|cali|")\b)/i,
    refreshRate: /(\b(?:60|90|120|144|165)\s?hz\b)/i, camera: /(\b\d{2,3}\s?mp\b)/i
  }},
  { id: "laptop", label: "Laptop", test: /\b(laptop|notebook|ultrabook)\b/i, specs: {
    cpu: /(\b(?:ryzen\s?[3579]\s?\d{4,5}\w*|core\s?i[3579]-?\d{4,5}\w*|ultra\s?[3579]\s?\d{3}\w*)\b)/i,
    gpu: /(\b(?:rtx\s?\d{4}(?:\s?ti)?|rx\s?\d{4}(?:\s?xt)?)\b)/i,
    ram: /(\b(?:8|12|16|18|24|32|48|64|96|128)\s?gb\s?(?:ram|ddr[345])\b)/i,
    storage: /(\b(?:256|512|1024|2048|4096)\s?gb\b|\b[124]\s?tb\b)/i,
    screen: /(\b\d{1,2}(?:[.,]\d)?\s?(?:in|inch|cali|")\b)/i,
    refreshRate: /(\b(?:60|90|120|144|165|180|240|360)\s?hz\b)/i
  }},
  { id: "monitor", label: "Monitor", test: /\b(monitor|ekran komputerowy)\b/i, specs: {
    screen: /(\b\d{1,2}(?:[.,]\d)?\s?(?:in|inch|cali|")\b)/i,
    resolution: /(\b(?:1920\s?[x×]\s?1080|2560\s?[x×]\s?1440|3440\s?[x×]\s?1440|3840\s?[x×]\s?2160|4k|5k|8k)\b)/i,
    refreshRate: /(\b(?:60|75|100|120|144|165|180|200|240|280|360)\s?hz\b)/i,
    panel: /(\b(?:ips|va|oled|amoled|tn|mini-led)\b)/i, response: /(\b\d+(?:[.,]\d+)?\s?ms\b)/i
  }},
  { id: "fishing_rod", label: "Wędka", test: /\b(wędka|wedka|wędzisko|wedzisko|feeder|spinning|match rod|float rod)\b/i, specs: {
    length: /(\b\d(?:[.,]\d{1,2})?\s?m\b)/i,
    castingWeight: /(\b\d+(?:[.,]\d+)?\s?[-–]\s?\d+(?:[.,]\d+)?\s?g\b)/i,
    sections: /(\b\d+\s?(?:części|sekcje|elementy|pcs)\b)/i, material: /(\b(?:carbon|włókno węglowe|włókno szklane|fiberglass|composite)\b)/i,
    action: /(\b(?:fast|medium|slow|moderate|szybka akcja|średnia akcja|wolna akcja)\b)/i
  }},
  { id: "fishing_reel", label: "Kołowrotek", test: /\b(kołowrotek|reel|spinning reel|carp reel)\b/i, specs: {
    size: /(\b(?:1000|2000|2500|3000|3500|4000|5000|6000|8000|10000|12000)\b)/i,
    gearRatio: /(\b\d(?:[.,]\d)?\s?:\s?1\b)/i, bearings: /(\b\d{1,2}\s?(?:łożysk|bearings)\b)/i,
    drag: /(\b\d{1,2}(?:[.,]\d)?\s?kg\b)/i, retrieve: /(\b\d{2,3}\s?cm\b)/i
  }},
  { id: "fridge", label: "Lodówka", test: /\b(lodówka|lodowka|chłodziarko|chłodziarka|fridge|refrigerator)\b/i, specs: {
    volume: /(\b\d{2,4}\s?l\b)/i, energyClass: /(\b(?:a|b|c|d|e|f|g)\s?(?:\+{1,3})?\b)/i,
    noise: /(\b\d{1,2}\s?db\b)/i, noFrost: /(\bno[\s-]?frost\b)/i,
    dimensions: COMMON_PATTERNS.dimensions
  }},
  { id: "tire", label: "Opona", test: /\b(opona|opony|tire|tyre)\b/i, specs: {
    tireSize: /(\b\d{3}\/\d{2}\s?r\d{2}\b)/i, loadIndex: /(\b\d{2,3}\/\d{2,3}\b)/i,
    speedIndex: /(\b(?:q|r|s|t|u|h|v|w|y|zr)\b)(?=\s|$)/i,
    season: /(\b(?:letnia|zimowa|całoroczna|all season|summer|winter)\b)/i
  }},
  { id: "car", label: "Samochód", test: /\b(samochód|samochod|auto|car|SUV)\b/i, specs: {
    engine: /(\b\d(?:[.,]\d)?\s?(?:t|tdi|tsi|d|hdi|l)\b)/i, power: /(\b\d{2,4}\s?(?:km|hp|kw)\b)/i,
    fuel: /(\b(?:benzyna|diesel|hybryda|elektryczny|petrol|electric)\b)/i,
    gearbox: /(\b(?:manualna|automatyczna|manual|automatic|dsg)\b)/i
  }},
  { id: "shoes", label: "Buty", test: /\b(buty|butów|buty sportowe|sneakers|obuwie|running shoes)\b/i, specs: {
    size: /(\b(?:eu\s?)?(?:35|36|37|38|39|40|41|42|43|44|45|46|47|48)(?:[.,]5)?\b)/i,
    material: /(\b(?:skóra|skórzane|leather|mesh|siateczka|syntetyk|synthetic)\b)/i,
    purpose: /(\b(?:bieganie|running|trekking|piłka nożna|football|halowe|indoor|casual)\b)/i
  }}
];

function normalizeSpec(value) {
  return String(value || "").toLocaleLowerCase("pl").replace(/[.,]/g, ".").replace(/\s+/g, "").replace(/inch|cali/g, "in");
}

function detectCategory(value) {
  const text = String(value || "");
  const found = CATEGORY_RULES.find(rule => rule.test.test(text));
  return found ? { id: found.id, label: found.label } : { id: "general", label: "Ogólne" };
}

function extractSpecs(value, categoryHint) {
  const text = String(value || "").replace(/\s+/g, " ");
  const category = categoryHint ? CATEGORY_RULES.find(rule => rule.id === categoryHint) : CATEGORY_RULES.find(rule => rule.test.test(text));
  const patterns = { ...COMMON_PATTERNS, ...(category?.specs || {}) };
  const specs = {};
  for (const [key, pattern] of Object.entries(patterns)) {
    if (key === "storage") continue;
    const match = text.match(pattern);
    if (match) specs[key] = match[1].replace(/\s+/g, " ").trim();
  }
  // Keep RAM and storage distinct: a RAM capacity is not an SSD capacity.
  const ramCapacity = specs.ram && specs.ram.match(/\b\d{1,3}\s?gb\b/i);
  const storageCandidates = [...text.matchAll(/\b(\d{1,4}(?:[.,]\d+)?\s?(?:tb|gb))\b/ig)].map(match => match[1].trim());
  const storage = storageCandidates.find(value => !ramCapacity || normalizeSpec(value) !== normalizeSpec(ramCapacity[0]));
  if (storage) specs.storage = storage;
  if (specs.volume) delete specs.capacity;
  if (specs.castingWeight) delete specs.weight;
  return specs;
}

function compareSpecs(query, title) {
  const category = detectCategory(query);
  const requested = extractSpecs(query, category.id === "general" ? undefined : category.id);
  const found = extractSpecs(title, category.id === "general" ? undefined : category.id);
  const matched = [], conflicts = [], missing = [];
  for (const [key, expected] of Object.entries(requested)) {
    if (!found[key]) missing.push(key);
    else if (normalizeSpec(found[key]) === normalizeSpec(expected)) matched.push(key);
    else conflicts.push({ key, expected, actual: found[key] });
  }
  return { category, requested, found, matched, conflicts, missing, comparedCount: Object.keys(requested).length };
}

function median(values) {
  const sorted = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function analyzeOffers(query, offers) {
  const source = Array.isArray(offers) ? offers : [];
  const enriched = source.map(offer => {
    const specs = compareSpecs(query, offer.title);
    const baseMatch = Math.max(0, Math.min(100, Number(offer.matchScore) || 0));
    const exact = offer.exactModelMatch === true;
    const knownTotal = typeof offer.total === "number" && Number.isFinite(offer.total) && offer.total >= 0;
    const available = offer.unavailable !== true;
    const confirmedAvailability = /in stock|dostępny|dostępna|w magazynie/i.test(String(offer.availability || ""));
    const specScore = specs.comparedCount ? Math.round((specs.matched.length / specs.comparedCount) * 100) : null;
    const qualityScore = Math.max(0, Math.min(100, Math.round(
      baseMatch * 0.55 + (exact ? 20 : 0) + (knownTotal ? 15 : 0) +
      (available ? 5 : 0) + (confirmedAvailability ? 5 : 0) +
      (specScore === null ? 0 : specScore * 0.05)
    )));
    const specLabels = Object.entries(specs.found).map(([key, value]) => ({ key, value }));
    return { ...offer, intelligence: {
      category: specs.category, specs: specLabels, specMatch: specs, specScore, qualityScore,
      qualityLabel: qualityScore >= 85 ? "Bardzo dobre dopasowanie" : qualityScore >= 70 ? "Dobre dopasowanie" : qualityScore >= 50 ? "Sprawdź wariant" : "Niska zgodność"
    }};
  });
  const comparable = enriched.filter(offer => offer.unavailable !== true && offer.exactModelMatch === true &&
    typeof offer.total === "number" && Number.isFinite(offer.total) && offer.total > 0);
  const baseline = comparable.length >= 3 ? median(comparable.map(offer => offer.total)) : null;
  if (baseline !== null && baseline > 0) for (const offer of comparable) {
    const ratio = offer.total / baseline;
    if (ratio <= 0.8) offer.intelligence.priceSignal = { type: "low", label: "Cena wyraźnie poniżej mediany", detail: "Sprawdź sprzedawcę, wariant produktu i warunki oferty. Niska cena sama w sobie nie dowodzi oszustwa." };
    else if (ratio >= 1.25) offer.intelligence.priceSignal = { type: "high", label: "Cena wyraźnie powyżej mediany", detail: "Ta oferta jest droższa od mediany porównywalnych ofert znalezionych w tym wyszukiwaniu." };
  }
  return enriched.sort((a, b) => b.intelligence.qualityScore - a.intelligence.qualityScore);
}

const api = { detectCategory, extractSpecs, compareSpecs, median, analyzeOffers };
if (typeof module !== "undefined" && module.exports) module.exports = api;
if (typeof window !== "undefined") window.SmartCartIntelligence = api;
