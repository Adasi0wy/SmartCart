// Pure helpers for comparing seller offers without inventing unknown costs.
function validAmount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function rankComparisonOffers(offers) {
  const source = Array.isArray(offers) ? offers.filter(offer => offer && typeof offer === 'object') : [];
  const unique = [];
  const seen = new Set();
  for (const offer of source) {
    const key = `${String(offer.store || '').trim().toLocaleLowerCase('pl')}|${String(offer.link || offer.title || '').trim().toLocaleLowerCase('pl')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(offer);
  }
  return unique.sort((a, b) => {
    if (Boolean(a.unavailable) !== Boolean(b.unavailable)) return a.unavailable ? 1 : -1;
    const aKnown = validAmount(a.total);
    const bKnown = validAmount(b.total);
    if (aKnown !== bKnown) return aKnown ? -1 : 1;
    if (aKnown && a.total !== b.total) return a.total - b.total;
    const scoreDiff = (Number(b.matchScore) || 0) - (Number(a.matchScore) || 0);
    if (scoreDiff) return scoreDiff;
    return String(a.store || '').localeCompare(String(b.store || ''), 'pl');
  });
}

function summarizeComparison(item) {
  const offers = rankComparisonOffers(item && item.offers);
  const available = offers.filter(offer => !offer.unavailable);
  const known = available.filter(offer => validAmount(offer.total));
  const stores = new Set(available.map(offer => String(offer.store || '').trim()).filter(Boolean));
  return {
    offers,
    offerCount: offers.length,
    availableCount: available.length,
    knownTotalCount: known.length,
    storeCount: stores.size,
    exactModelCount: available.filter(offer => offer.exactModelMatch === true).length,
    bestOffer: known[0] || null
  };
}

function getComparisonMatchLabel(offer) {
  if (offer && offer.exactModelMatch === true) return 'Zgodny model';
  if (offer && typeof offer.matchScore === 'number') {
    if (offer.matchScore >= 75) return 'Wysoka zgodność nazwy';
    if (offer.matchScore >= 45) return 'Sprawdź wariant';
    return 'Słabe dopasowanie';
  }
  return 'Dopasowanie nieznane';
}

const api = { validAmount, rankComparisonOffers, summarizeComparison, getComparisonMatchLabel };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.SmartCartComparison = api;
