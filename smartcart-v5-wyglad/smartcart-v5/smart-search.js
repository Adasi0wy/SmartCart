// SmartCart Smart Search: lokalne rozpoznawanie intencji i parametrów bez zewnętrznego AI API.
const CATEGORY_TERMS = {
  telefon: ['telefon','smartfon','smartphone','iphone','smartfonu'],
  laptop: ['laptop','notebook','ultrabook'],
  komputer: ['komputer','pc','desktop','gamingowy komputer'],
  karta_graficzna: ['karta graficzna','gpu','grafika'],
  procesor: ['procesor','cpu'],
  pamiec_ram: ['ram','pamiec ram','pamięć ram'],
  dysk_ssd: ['ssd','dysk ssd','dysk nvme'],
  monitor: ['monitor','ekran'],
  mysz: ['mysz','myszka'],
  klawiatura: ['klawiatura'],
  sluchawki: ['sluchawki','słuchawki','headset'],
  telewizor: ['telewizor','tv'],
  konsola: ['konsola','playstation','xbox','nintendo switch']
};
const CATEGORY_LABELS = {
  telefon:'telefon', laptop:'laptop', komputer:'komputer', karta_graficzna:'karta graficzna',
  procesor:'procesor', pamiec_ram:'pamięć RAM', dysk_ssd:'dysk SSD', monitor:'monitor',
  mysz:'mysz', klawiatura:'klawiatura', sluchawki:'słuchawki', telewizor:'telewizor', konsola:'konsola'
};
const TYPO_MAP = {
  telofon:'telefon', tel:'telefon', samsng:'samsung', samsumg:'samsung', ipone:'iphone',
  lapotp:'laptop', laptoop:'laptop', sluchawki:'słuchawki', sluchawki:'słuchawki',
  procesr:'procesor', procek:'procesor', monitro:'monitor', klawiatura:'klawiatura',
  myszka:'mysz', dyskik:'dysk', pamiec:'pamięć'
};
const STOP_WORDS = new Set(['szukam','kupie','kupię','znajdz','znajdź','pokaz','pokaż','najlepszy','najlepsza','dobry','dobra','tani','tania','towar','produkt','do','za','max','maksymalnie','ponizej','poniżej','kosztuje','cena','cenie','zl','zł','pln','z','w','na','i','oraz','dla','mnie']);
function normalize(value) {
  return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pl').replace(/[^a-z0-9.,-]+/g,' ').replace(/\s+/g,' ').trim();
}
function levenshtein(a,b) {
  const row=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    let prev=row[0]; row[0]=i;
    for(let j=1;j<=b.length;j++){const old=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=old;}
  }
  return row[b.length];
}
function correctToken(token) {
  if(TYPO_MAP[token]) return TYPO_MAP[token];
  if(token.length<5 || /\d/.test(token)) return token;
  const candidates=Object.keys(TYPO_MAP);
  let best=token, distance=2;
  for(const candidate of candidates){const d=levenshtein(token,candidate);if(d<distance){distance=d;best=TYPO_MAP[candidate];}}
  return best;
}
function parseBudget(text) {
  const value=normalize(text);
  const match=value.match(/(?:do|ponizej|max|maxymalnie|maksymalnie|budzet|budzetem)\s*(\d{2,6}(?:[.,]\d{1,2})?)\s*(?:zl|pln)?/);
  if(!match) return null;
  const amount=Number(match[1].replace(',','.'));
  return Number.isFinite(amount)&&amount>0?amount:null;
}
function detectCategory(value) {
  for(const [category,terms] of Object.entries(CATEGORY_TERMS)){
    if(terms.some(term=>value.includes(normalize(term)))) return category;
  }
  return null;
}
function extractAttributes(original) {
  const value=normalize(original), attributes=[];
  const budget=parseBudget(original);
  if(budget!==null) attributes.push({key:'budget',label:`budżet do ${budget} zł`,value:budget});
  const storage=value.match(/\b(\d{2,4})\s*(gb|tb)\b/g)||[];
  for(const item of storage){const m=item.match(/(\d{2,4})\s*(gb|tb)/);attributes.push({key:'capacity',label:`${m[1]} ${m[2].toUpperCase()}`,value:`${m[1]} ${m[2].toUpperCase()}`});}
  const ram=value.match(/\b(8|12|16|24|32|48|64|96|128)\s*gb\s*(?:ram|ddr[345])\b/);
  if(ram) attributes.push({key:'ram',label:`RAM ${ram[1]} GB`,value:Number(ram[1])});
  const refresh=value.match(/\b(60|75|90|120|144|165|180|240|360)\s*hz\b/);
  if(refresh) attributes.push({key:'refresh_rate',label:`${refresh[1]} Hz`,value:Number(refresh[1])});
  const color=['czarny','czarna','black','bialy','biały','white','srebrny','silver','niebieski','blue'].find(c=>value.includes(normalize(c)));
  if(color) attributes.push({key:'color',label:color,value:color});
  return attributes;
}
function interpretQuery(raw) {
  const original=String(raw||'').trim().replace(/\s+/g,' ');
  const normalized=normalize(original);
  const correctedTokens=normalized.split(' ').map(correctToken);
  const corrected=correctedTokens.join(' ');
  const category=detectCategory(corrected);
  const budget=parseBudget(original);
  const attributes=extractAttributes(original);
  const searchTokens=correctedTokens.filter(token=>!STOP_WORDS.has(token)&&!/^(?:do|ponizej|max|maksymalnie|budzet)$/.test(token)&&!(budget!==null&&Number(token.replace(',','.'))===budget));
  const searchQuery=searchTokens.join(' ').slice(0,120)||original;
  const corrections=[];
  normalized.split(' ').forEach((token,index)=>{if(correctedTokens[index]!==token) corrections.push({from:token,to:correctedTokens[index]});});
  return {
    original,
    correctedQuery: corrected===normalized?original:corrected,
    searchQuery,
    category,
    categoryLabel:category?CATEGORY_LABELS[category]:null,
    budget,
    attributes,
    corrections,
    summary:[
      category?CATEGORY_LABELS[category]:null,
      ...attributes.map(a=>a.label),
      corrections.length?'poprawiono możliwe literówki':null
    ].filter(Boolean)
  };
}
function rankOffers(offers,intent) {
  return offers.map(offer=>{
    const reasons=[];
    let score=Number(offer.matchScore||0);
    if(intent.category){
      const categoryTerms=CATEGORY_TERMS[intent.category]||[];
      const title=normalize(offer.title);
      const categoryHit=categoryTerms.some(term=>title.includes(normalize(term)));
      if(categoryHit){score=Math.min(100,score+12);reasons.push('zgodna kategoria');}
    }
    for(const attr of intent.attributes||[]){
      if(attr.key==='budget') continue;
      const title=normalize(offer.title);
      const raw=normalize(offer.title);
      const needle=normalize(String(attr.value));
      if(needle && raw.replace(/\s/g,'').includes(needle.replace(/\s/g,''))){score=Math.min(100,score+8);reasons.push(`zgodny parametr: ${attr.label}`);}
    }
    let withinBudget=null;
    if(intent.budget!==null&&intent.budget!==undefined&&offer.total!==null){
      withinBudget=offer.total<=intent.budget;
      if(withinBudget){score=Math.min(100,score+18);reasons.push('mieści się w budżecie');}
      else {score=Math.max(0,score-20);reasons.push('powyżej budżetu');}
    }
    return {...offer,relevanceScore:Math.max(0,Math.min(100,score)),withinBudget,matchReasons:reasons};
  }).sort((a,b)=>{
    if(a.withinBudget===true&&b.withinBudget!==true)return -1;
    if(b.withinBudget===true&&a.withinBudget!==true)return 1;
    if(b.relevanceScore!==a.relevanceScore)return b.relevanceScore-a.relevanceScore;
    return (a.total??Infinity)-(b.total??Infinity);
  });
}
module.exports={interpretQuery,rankOffers,parseBudget,levenshtein};
