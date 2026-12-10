// Strict cost completeness gate: never calculate a total from an unknown delivery fee.
function parseLabeledAmount(text, labels) {
  const escaped = labels.join('|');
  const patterns = [new RegExp('(?:' + escaped + ')[^0-9]{0,32}(\\d{1,5}(?:[,.]\\d{1,2})?)\\s*(?:zł|pln)', 'i'), new RegExp('(\\d{1,5}(?:[,.]\\d{1,2})?)\\s*(?:zł|pln)[^.;,]{0,24}(?:' + escaped + ')', 'i')];
  for (const pattern of patterns) { const match=String(text||'').match(pattern); if(match){const amount=Number(match[1].replace(',','.'));if(Number.isFinite(amount)&&amount>=0&&amount<=10000)return amount;} }
  return null;
}
function parseDelivery(value) {
  const text=String(value||'').trim(); if(!text)return {amount:null,label:'Koszt dostawy nieznany',sourceKnown:false};
  if(/(^free$|darmowa dostawa|bezpłatna dostawa|dostawa gratis|free delivery|free shipping)/i.test(text))return {amount:0,label:'Darmowa dostawa (podana przez źródło)',sourceKnown:true};
  const amount=parseLabeledAmount(text,['dostaw\\w*','wysyłk\\w*','shipping','delivery']);
  if(amount!==null)return {amount,label:amount===0?'Darmowa dostawa':amount.toFixed(2)+' zł',sourceKnown:true};
  return {amount:null,label:text.slice(0,180),sourceKnown:false};
}
const FEE_LABELS=['opłata serwisowa','opłata manipulacyjna','opłata za pakowanie','koszt pakowania','opłata transakcyjna','opłata za płatność','opłata płatnicza','opłata za pobranie','koszt pobrania','handling fee','service fee','processing fee','packaging fee'];
function parseAdditionalCosts(value) {
  const text=String(value||''); const fees=[]; let unresolved=false;
  for(const label of FEE_LABELS){if(!text.toLocaleLowerCase('pl').includes(label))continue;const amount=parseLabeledAmount(text,[label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')]);if(amount===null)unresolved=true;else fees.push({label,amount});}
  return {fees,amount:fees.reduce((sum,fee)=>sum+fee.amount,0),unresolved};
}
function safeHttpUrl(value){try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)?url.toString():'';}catch{return '';}}
function normalizeOffer(item,index){
  const rawPrice=item.extracted_price;const price=rawPrice!==null&&rawPrice!==undefined&&rawPrice!==''&&Number.isFinite(Number(rawPrice))?Number(rawPrice):null;
  const priceTextRaw=String(item.price||'');const currency=String(item.currency||'').toUpperCase();const foreignCurrencyInText=/(?:€|\bEUR\b|\bUSD\b|\$|\bGBP\b|£)/i.test(priceTextRaw);
  const priceIsPln=['PLN','ZŁ'].includes(currency)||(!currency&&!foreignCurrencyInText);
  const deliveryInfo=parseDelivery([item.delivery,item.shipping].filter(Boolean).join(' · '));
  const extraInfo=parseAdditionalCosts([item.details_and_offers,item.additional_fees,item.fees,item.checkout_fees].filter(Boolean).join(' · '));
  const availabilityText=String(item.availability||item.stock_status||'').toLowerCase();const unavailable=/(out of stock|sold out|niedostępny|brak w magazynie|wyprzedan)/i.test(availabilityText);
  const availability=unavailable?'Niedostępny według źródła':(availabilityText?'Status: '+availabilityText.slice(0,100):'Dostępność niepotwierdzona');
  const validPrice=price!==null&&price>=0&&priceIsPln?price:null;
  const declaredTotal=Number(item.checkout_total ?? item.total_cost);
  const explicitFinalTotal=Number.isFinite(declaredTotal)&&declaredTotal>=0&&item.total_includes_shipping===true&&item.fees_included===true;
  const costComplete=validPrice!==null&&deliveryInfo.sourceKnown&&deliveryInfo.amount!==null&&!extraInfo.unresolved&&explicitFinalTotal&&declaredTotal>=validPrice;
  const total=costComplete?Math.round(declaredTotal*100)/100:null;
  return {id:String(item.product_id||item.id||(Date.now()+'-'+index)),title:String(item.title||'Produkt bez nazwy').slice(0,300),store:String(item.source||'Sklep nieznany').slice(0,100),price:validPrice,priceText:validPrice!==null?validPrice.toFixed(2)+' zł':(priceTextRaw||'Brak ceny w PLN'),delivery:deliveryInfo.amount,deliveryText:deliveryInfo.label,additionalFees:extraInfo.fees,additionalFeesTotal:extraInfo.amount,unresolvedAdditionalFees:extraInfo.unresolved,baseCost:costComplete?Math.round((declaredTotal-deliveryInfo.amount)*100)/100:null,costComplete,costStatus:costComplete?'source_complete':'incomplete',total,availability,unavailable,link:safeHttpUrl(item.link||item.product_link||''),thumbnail:safeHttpUrl(item.thumbnail||'')};
}
function normalizeImmersiveStore(store,index,fallbackTitle='Produkt'){
  const shipping=store.shipping!=null&&String(store.shipping).trim()!==''?store.shipping:(store.shipping_extracted!==null&&store.shipping_extracted!==undefined&&Number.isFinite(Number(store.shipping_extracted))?'Dostawa: '+Number(store.shipping_extracted)+' PLN':'');
  const details=Array.isArray(store.details_and_offers)?store.details_and_offers.join(' · '):String(store.details_and_offers||'');
  return normalizeOffer({title:store.title||fallbackTitle,source:store.name||'Sklep nieznany',extracted_price:store.extracted_price,price:store.price||'',currency:store.currency||'',delivery:shipping,details_and_offers:details,availability:details,additional_fees:store.additional_fees,fees:store.fees,checkout_total:store.checkout_total??store.total_cost,total_includes_shipping:store.total_includes_shipping,fees_included:store.fees_included,link:store.link||'',thumbnail:store.logo||''},index);
}
module.exports={parseDelivery,parseAdditionalCosts,normalizeOffer,normalizeImmersiveStore,safeHttpUrl};
