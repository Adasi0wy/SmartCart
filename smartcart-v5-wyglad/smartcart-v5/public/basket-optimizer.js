(function(root) {
  function optimizeBasket(items, maxStores = 15) {
    if (!Array.isArray(items) || items.length === 0) return null;
    const storeMap = new Map();
    items.forEach((item, itemIndex) => (item.offers || []).forEach(offer => {
      if (offer.costComplete !== true || offer.total == null || offer.unavailable) return;
      const name = String(offer.store || 'Sklep nieznany');
      if (!storeMap.has(name)) storeMap.set(name, { name, fee: 0 });
      const entry = storeMap.get(name);
      entry.fee = Math.max(entry.fee, Number(offer.delivery));
    }));
    let stores = [...storeMap.values()];
    const truncated = stores.length > maxStores;
    if (truncated) {
      stores.sort((a,b) => {
        const score = store => items.reduce((sum,item) => {
          const offers = (item.offers || []).filter(o => o.store === store.name && o.costComplete === true && o.total != null && !o.unavailable);
          return sum + (offers.length ? Math.min(...offers.map(o=>Number(o.price))) : 1e12);
        }, 0) + store.fee;
        return score(a)-score(b);
      });
      stores = stores.slice(0,maxStores);
    }
    const index = new Map(stores.map((s,i)=>[s.name,i]));
    const choices = items.map(item => {
      const byStore = new Map();
      (item.offers || []).forEach(offer => {
        if (!index.has(offer.store) || offer.costComplete !== true || offer.total == null || offer.unavailable) return;
        const idx=index.get(offer.store), old=byStore.get(idx);
        if (!old || Number(offer.total)<Number(old.total)) byStore.set(idx,offer);
      });
      return [...byStore.entries()].map(([idx,offer])=>({idx,offer}));
    });
    if (choices.some(c=>c.length===0)) return { impossibleIndex: choices.findIndex(c=>c.length===0), truncated, stores };
    let dp=new Map([[0,{cost:0,selected:[]}]]);
    for (const productChoices of choices) {
      const next=new Map();
      for (const [mask,state] of dp) for (const choice of productChoices) {
        const bit=1<<choice.idx, first=(mask&bit)===0, nextMask=mask|bit;
        const cost=state.cost+Number(choice.offer.price)+Number(choice.offer.additionalFeesTotal||0)+(first?stores[choice.idx].fee:0);
        const prev=next.get(nextMask);
        if (!prev || cost<prev.cost) next.set(nextMask,{cost,selected:[...state.selected,choice.offer]});
      }
      dp=next;
    }
    const best=[...dp.values()].sort((a,b)=>a.cost-b.cost)[0];
    const usedStores=[...new Set(best.selected.map(o=>String(o.store||'Sklep nieznany')))];
    const shipping=usedStores.reduce((sum,name)=>sum+(stores.find(s=>s.name===name)?.fee||0),0);
    return {
      cost: Math.round(best.cost*100)/100,
      selected: best.selected,
      stores: usedStores,
      shipping: Math.round(shipping*100)/100,
      products: Math.round(best.selected.reduce((sum,o)=>sum+Number(o.price)+Number(o.additionalFeesTotal||0),0)*100)/100,
      truncated
    };
  }
  root.BasketOptimizer=optimizeBasket;
  if (typeof module!=='undefined' && module.exports) module.exports=optimizeBasket;
})(typeof window!=='undefined'?window:globalThis);
