'use strict';

// Keep the selected view when an incoming quote refreshes the dashboard.
const summaryView = { metric: 'net', group: 'sector', selected: null };
const summaryPalette = ['#288779','#5579ae','#b7793a','#956ea9','#7e8b95'];

function summaryPanel(pf, st, hs, sel, worth, largest) {
  const positions = hs.filter(h => h.value > 0);
  const sectors = new Map();
  for (const h of positions) {
    const name = h.st.sec || 'Unclassified';
    sectors.set(name,(sectors.get(name) || 0) + h.value);
  }
  if (pf.cash > 0) sectors.set('Cash',(sectors.get('Cash') || 0) + pf.cash);
  const byHolding = positions.map(h => [h.sym,h.value]);
  if (pf.cash > 0) byHolding.push(['Cash',pf.cash]);
  function group(entries) {
    const sorted = entries.sort((a,b) => b[1] - a[1]);
    if (sorted.length <= 5) return sorted;
    return [...sorted.slice(0,4), ['Remainder',sorted.slice(4).reduce((sum,x) => sum+x[1],0)]];
  }
  const money = value => fmt(value);
  const signed = value => (value>0?'+':'')+money(value);
  const metrics = [
    ['net','Net worth',money(worth),'Holdings, cash and other assets'],
    ['day','Day change',signed(st.day),'Change in the value of your holdings today'],
    ['gain','Unrealized P&L',signed(st.pnl),'Current holdings value less purchase cost']
  ];
  const leaders = hs.filter(h=>Number.isFinite(h.day) && h.day!==0).sort((a,b)=>Math.abs(b.day)-Math.abs(a.day)).slice(0,3);
  const drivers = leaders.map(h=>`<a href="#/stock/${encodeURIComponent(h.sym)}"><b>${esc(h.sym)}</b><span class="money-private">${signed(h.day)}</span></a>`).join('');
  const data = {metrics,sector:group([...sectors]),holding:group(byHolding)};
  return `<portfolio-summary class="studio-hero desk-summary" data-model="${esc(JSON.stringify(data))}">
    <div class="report-primary"><section class="balance-pane"><div class="account-line"><span class="account-mark" aria-hidden="true">◈</span><strong>${sel.length===1?esc(pf.name):sel.length+' selected portfolios'}</strong><span class="currency-code">PKR</span></div>
    <div class="metric-tabs" role="group" aria-label="Portfolio metric">${metrics.map(([key,label])=>`<button type="button" data-metric="${key}">${esc(label)}</button>`).join('')}</div>
    <div class="metric-readout" aria-live="polite"><strong class="metric-number money-private"></strong><small class="metric-note"></small></div>
    <div class="day-drivers" hidden><small>Largest daily contributions</small><div>${drivers || 'No price changes recorded'}</div></div><div class="balance-footer"><div><small>Holdings value</small><b class="money-private">${money(st.value)}</b></div><div><small>Cash balance</small><b class="money-private">${money(pf.cash)}</b></div></div></section>
    <div class="report-chart">${perfCardHtml(pf)}</div></div><aside class="report-secondary"><section class="exposure-pane"><header><h2>Allocation</h2><div class="group-tabs" role="group" aria-label="Group allocation"><button type="button" data-group="sector">Sector</button><button type="button" data-group="holding">Holding</button></div></header>
    <div class="allocation-body"><div class="exposure-dial"><svg viewBox="0 0 120 120" aria-hidden="true"></svg><div class="dial-text"><b></b><small></small></div></div><div class="allocation-list" role="group" aria-label="Allocation details"></div></div>
    <div class="allocation-detail" aria-live="polite"></div></section>${largest}</aside></portfolio-summary>`;
}
class PortfolioSummary extends HTMLElement {
  connectedCallback() {
    this.model = JSON.parse(this.dataset.model);
    this.paintMetric();
    this.paintGroups();
    this.onclick = event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.metric) {
        summaryView.metric = button.dataset.metric;
        this.paintMetric();
        this.flash('.metric-readout');
      } else if (button.dataset.group) {
        summaryView.group = button.dataset.group;
        summaryView.selected = null;
        this.paintGroups();
        this.flash('.allocation-body');
      } else if (button.hasAttribute('data-part')) {
        const name = this.entries[+button.dataset.part][0];
        summaryView.selected = summaryView.selected===name ? null : name;
        this.paintSelection();
      }
    };
  }
  flash(selector) {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      this.querySelector(selector).animate([{opacity:.45,transform:'translateY(3px)'},{opacity:1,transform:'translateY(0)'}],{duration:220,easing:'ease-out'});
  }
  paintMetric() {
    const [key,,amount,note] = this.model.metrics.find(m=>m[0]===summaryView.metric);
    this.querySelector('.metric-number').textContent=amount;
    this.querySelector('.metric-note').textContent=note; this.querySelector('.day-drivers').hidden=key!=='day';
    this.querySelectorAll('[data-metric]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.metric===key));
  }
  paintGroups() {
    this.entries=this.model[summaryView.group];
    this.total=this.entries.reduce((sum,x)=>sum+x[1],0);
    this.querySelectorAll('[data-group]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.group===summaryView.group));
    let offset=0;
    this.querySelector('.exposure-dial svg').innerHTML='<circle cx="60" cy="60" r="49" class="dial-track"/>'+this.entries.map(([,value],i)=>{
      const pct=100*value/this.total, start=offset;
      offset+=pct;
      return `<circle cx="60" cy="60" r="49" pathLength="100" transform="rotate(-90 60 60)" stroke="${summaryPalette[i]}" stroke-dasharray="${pct} ${100-pct}" stroke-dashoffset="${-start}" data-arc="${i}"/>`;
    }).join('');
    this.querySelector('.allocation-list').innerHTML=this.entries.map(([name,value],i)=>`<button type="button" data-part="${i}"><i style="background:${summaryPalette[i]}"></i><span>${esc(name)}</span><b>${(100*value/this.total).toFixed(1)}%</b></button>`).join('');
    this.paintSelection();
  }
  paintSelection() {
    const found=this.entries.findIndex(([name])=>name===summaryView.selected);
    const index=found>=0 ? found : this.entries.findIndex(([name])=>name!=='Remainder');
    const entry=this.entries[index];
    this.querySelectorAll('[data-part]').forEach((b,i)=>b.setAttribute('aria-pressed',i===index));
    this.querySelectorAll('[data-arc]').forEach((arc,i)=>arc.classList.toggle('muted',index>=0 && i!==index));
    this.querySelector('.dial-text b').textContent=entry?(100*entry[1]/this.total).toFixed(1)+'%':(this.total?'100%':'0%');
    this.querySelector('.dial-text small').textContent=entry?entry[0]:'allocated';
    this.querySelector('.allocation-detail').innerHTML=`<span>${esc(entry?entry[0]:'Holdings + positive cash')}</span><strong class="money-private">${fmt(entry?entry[1]:this.total)}</strong>`;
  }
}
customElements.define('portfolio-summary',PortfolioSummary);

