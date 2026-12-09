// SmartCart Intelligence: transparent, deterministic heuristics; no external AI model.
const SPEC_PATTERNS = {
  storage: /(\b\d{2,4}(?:[.,]\d+)?\s?(?:tb|gb)\b)/i,
  ram: /(\b(?:4|6|8|12|16|18|24|32|36|48|64|96|128)\s?gb\s?(?:ram|ddr[345])\b|\bddr[345]\s?\d{1,2}\s?gb\b)/i,
  refreshRate: /(\b(?:60|75|90|100|120|144|165|180|200|240|280|300|360)\s?hz\b)/i,
  screen: /(\b\d{1,2}(?:[.,]\d)?\s?(?:in|inch|cali|")\b)/i,
  color: /(\b(?:black|white|czarny|czarna|biały|biała|silver|srebrny|blue|niebieski|red|czerwony)\b)/i,
  gpu: /(\b(?:rtx\s?\d{4}(?:\s?ti)?|rx\s?\d{4}(?:\s?xt)?|radeon\s?\w+|geforce\s?\w+)\b)/i,
  cpu: /(\b(?:ryzen\s?[3579]\s?\d{4,5}\w*|core\s?i[3579]-?\d{4,5}\w*|ultra\s?[3579]\s?\d{3}\w*)\b)/i
};

function extractSpecs(value) {
  const text = String(value || '').replace(/\s+/g, ' ');
  const specs = {};
  for (const [key, pattern] of Object.entries(SPEC_PATTERNS)) {
    if (key === 'storage') continue;
    const match = text.match(pattern);
    if (match) specs[key] = match[1].replace(/\s+/g, ' ').trim();
  }
  const ramCapacity = specs.ram && specs.ram.match(/\b\d{1,3}\s?gb\b/i);
  const storageCandidates = [...text.matchAll(/\b(\d{1,4}(?:[.,]\d+)?\s?(?:tb|gb))\b/ig)]
    .map(match => match[1].replace(/\s+/g, ' ').trim());
  const storage = storageCandidates.find(value => !ramCapacity || normalizeSpec(value) !== normalizeSpec(ramCapacity[0]));
  if (storage) specs.storage = storage;
  return specs;
}

function normalizeSpec(value) {
  return String(value || '').toLocaleLowerCase('pl').replace(/[.,]/g, '.').replace(/\s+/g, '').replace(/inch|cali/g, 'in');
}

function compareSpecs(query, title) {
  const requested = extractSpecs(query);
  const found = extractSpecs(title);
  const matched = [];
  const conflicts = [];
  const missing = [];
  for (const [key, expected] of Object.entries(requested)) {
    if (!found[key]) missing.push(key);
    else if (normalizeSpec(found[key]) === normalizeSpec(expected)) matched.push(key);
    else conflicts.push({ key, expected, actual: found[key] });
  }
  return { requested, found, matched, conflicts, missing, comparedCount: Object.keys(requested).length };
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
    const knownTotal = typeof offer.total === 'number' && Number.isFinite(offer.total) && offer.total >= 0;
    const available = offer.unavailable !== true;
    const confirmedAvailability = /in stock|dostępny|dostępna|w magazynie/i.test(String(offer.availability || ''));
    const specScore = specs.comparedCount
      ? Math.round((specs.matched.length / specs.comparedCount) * 100)
      : null;
    const qualityScore = Math.max(0, Math.min(100, Math.round(
      baseMatch * 0.55 + (exact ? 20 : 0) + (knownTotal ? 15 : 0) +
      (available ? 5 : 0) + (confirmedAvailability ? 5 : 0) +
      (specScore === null ? 0 : specScore * 0.05)
    )));
    const specLabels = Object.entries(specs.found).map(([key, value]) => ({ key, value }));
    return {
      ...offer,
      intelligence: {
        specs: specLabels,
        specMatch: specs,
        specScore,
        qualityScore,
        qualityLabel: qualityScore >= 85 ? 'Bardzo dobre dopasowanie'
          : qualityScore >= 70 ? 'Dobre dopasowanie'
            : qualityScore >= 50 ? 'Sprawdź wariant' : 'Niska zgodność'
      }
    };
  });

  // Price outliers are assessed only among offers with strong name/model similarity.
  const comparable = enriched.filter(offer =>
    offer.unavailable !== true && offer.exactModelMatch === true &&
    typeof offer.total === 'number' && Number.isFinite(offer.total) && offer.total > 0
  );
  const baseline = comparable.length >= 3 ? median(comparable.map(offer => offer.total)) : null;
  if (baseline !== null && baseline > 0) {
    for (const offer of enriched) {
      if (!comparable.includes(offer)) continue;
      const ratio = offer.total / baseline;
      if (ratio <= 0.8) offer.intelligence.priceSignal = {
        type: 'low', label: 'Cena wyraźnie poniżej mediany',
        detail: 'Sprawdź sprzedawcę, wariant produktu i warunki oferty. Niska cena sama w sobie nie dowodzi oszustwa.'
      };
      else if (ratio >= 1.25) offer.intelligence.priceSignal = {
        type: 'high', label: 'Cena wyraźnie powyżej mediany',
        detail: 'Ta oferta jest droższa od mediany porównywalnych ofert znalezionych w tym wyszukiwaniu.'
      };
    }
  }

  return enriched.sort((a, b) => b.intelligence.qualityScore - a.intelligence.qualityScore);
}

const api = { extractSpecs, compareSpecs, median, analyzeOffers };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.SmartCartIntelligence = api;
