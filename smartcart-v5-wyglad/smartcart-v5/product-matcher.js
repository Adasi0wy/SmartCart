// Ostrożne dopasowanie nazw produktów. To heurystyka, nie gwarancja identycznego SKU.
const STOP_WORDS = new Set(['nowy','nowa','nowe','oryginalny','oryginalna','sklep','oferta','cena','promocja','zestaw','produkt','black','white']);

function normalizeText(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pl')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function tokens(value) {
  return normalizeText(value).split(/\s+/).filter(token => token && !STOP_WORDS.has(token));
}

function modelTokens(value) {
  return tokens(value).filter(token => /\d/.test(token));
}

function scoreProductMatch(query, title) {
  const queryTokens = [...new Set(tokens(query))];
  const titleTokens = new Set(tokens(title));
  if (!queryTokens.length || !titleTokens.size) return { score: 0, label: 'Niepewne dopasowanie', exactModel: false };

  const queryModels = [...new Set(modelTokens(query))];
  const titleModels = new Set(modelTokens(title));
  const matched = queryTokens.filter(token => titleTokens.has(token)).length;
  const tokenScore = matched / queryTokens.length;
  const matchedModels = queryModels.filter(token => titleModels.has(token));
  const exactModel = queryModels.length > 0 && matchedModels.length === queryModels.length;
  const modelScore = queryModels.length ? matchedModels.length / queryModels.length : null;
  let score = queryModels.length ? tokenScore * 0.55 + modelScore * 0.45 : tokenScore;
  score = Math.round(score * 100);

  // Jeżeli zapytanie zawiera oznaczenie modelu, brak zgodności choć jednego
  // tokenu modelowego ogranicza ocenę — podobna nazwa nie oznacza tego samego modelu.
  if (queryModels.length && !exactModel) score = Math.min(score, 59);
  const label = exactModel && score >= 75 ? 'Model zgodny'
    : score >= 75 ? 'Wysoka zgodność nazwy'
      : score >= 45 ? 'Sprawdź wariant' : 'Słabe dopasowanie';
  return { score, label, exactModel };
}

function annotateOffers(query, offers) {
  return offers.map(offer => {
    const match = scoreProductMatch(query, offer.title);
    return { ...offer, matchScore: match.score, matchLabel: match.label, exactModelMatch: match.exactModel };
  });
}

module.exports = { normalizeText, tokens, modelTokens, scoreProductMatch, annotateOffers };
