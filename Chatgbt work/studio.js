'use strict';
function studioOverview({pf, st, hs, sel}) {
  const worth = st.value + pf.cash + (typeof oaActiveTotal === 'function' ? oaActiveTotal() : 0);
  const rows = hs.slice(0,5).map(h => `<a class="studio-holding" href="#/stock/${encodeURIComponent(h.sym)}"><span class="studio-symbol">${avatar(h.sym)}<span><strong>${esc(h.sym)}</strong><small>${esc(h.st.n || h.sym)}</small></span></span><span><strong>${fmt(h.value)}</strong><small class="${cls(h.pnl)}">${h.pnl>=0?'+':''}${fmt(h.pnl)}</small></span></a>`).join('');
  const largest = `<section class="card studio-list"><header><h2>Largest holdings</h2><span>By market value</span></header>${rows||'<p>No holdings yet.</p>'}<a class="studio-link" href="#/portfolio">Open portfolio &nbsp; →</a></section>`;
  return `<section class="studio"><header class="studio-heading"><div><h1>Portfolio overview</h1></div><button id="homeExp" class="ghost studio-export">↓ &nbsp; Export holdings</button></header>
  ${homeTabsHtml()}
  ${summaryPanel(pf, st, hs, sel, worth, largest)}
  ${homeFilterCards(sel)}${moversCards(gainLoss(hs),pf,sel.length>1)}</section>`;
}



function holdingsMapPage() {
  const held = holdings(combinedPf()).filter(h=>h.qty>0 && h.value>0).sort((a,b)=>b.value-a.value).slice(0,12);
  const value = list=>list.reduce((sum,h)=>sum+h.value,0);
  function tiles(list,width,height) {
    if(!list.length) return '<p>No priced holdings yet.</p>';
    if(list.length===1) {
      const h=list[0], change=h.st.pc ? (h.st.p/h.st.pc-1)*100 : null;
      const label=change===null?'No change data':(change>0?'+':'')+change.toFixed(2)+'%';
      return `<a href="#/stock/${encodeURIComponent(h.sym)}" class="map-tile ${change>0?'rise':change<0?'fall':'flat'}" title="${esc(h.st.n)} · ${label}" aria-label="${esc(h.sym)}: ${label}"><strong>${esc(h.sym)}</strong><span>${label}</span></a>`;
    }
    const total=value(list);
    let split=1,partial=list[0].value;
    while(split<list.length-1 && Math.abs(total/2-partial-list[split].value)<Math.abs(total/2-partial)) partial+=list[split++].value;
    const ratio=partial/total, row=width>=height;
    const piece=(items,share)=>`<div style="flex:${share} 1 0">${tiles(items,row?width*share:width,row?height:height*share)}</div>`;
    return `<div class="map-split" style="flex-direction:${row?'row':'column'}">${piece(list.slice(0,split),ratio)}${piece(list.slice(split),1-ratio)}</div>`;
  }
  const tabs=MKT_TABS.map(([id,name])=>`<a href="#" data-mt="${id}" class="${id==='map'?'on':''}">${name}</a>`).join('');
  return `<h1>Market</h1><div class="tabs pftabs mktabs">${tabs}</div><section class="card map-card"><h2>Holdings map</h2><p>Up to 12 largest positions across your portfolios. Tile size shows market value. The percentage is the daily price change.</p><div class="map-frame">${tiles(held,800,430)}</div></section>`;
}
