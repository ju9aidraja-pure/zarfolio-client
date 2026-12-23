// ---------- Mutual funds: Analytics tab ----------
// The stock health score (health.js) is built around P/E, EPS growth, beta and balance-sheet leverage — none of which a mutual fund has.
// This mirrors metalAnalytics' approach instead: key figures, a value-over-time chart per fund (built from the NAV history you record,
// fund-ui.js's fundRecordNav), and three breakdowns — by fund, by MUFAP category and by fund manager (AMC) — plus a holdings table.
// Loaded after pfpages.js / fund-ui.js / perfchart.js; uses their helpers (donut, legendRows, PALETTE, drawLines, anHead, avatar) at call time.

let faFund = null;
function faSeriesOne(pf, sym) {
  const trades = pf.trades.filter(t => t.sym === sym && !t.opening).sort(tradeCmp); if (!trades.length) return null;
  const hist = ((S.funds[sym] || {}).navHistory || []).slice().sort((a, b) => a[0].localeCompare(b[0]));
  const dates = new Set(trades.map(t => t.date)); hist.forEach(([d]) => dates.add(d)); dates.add(today());
  const navOn = d => { if (!hist.length) return null; let v = hist[0][1]; for (const [dt, nv] of hist) { if (dt <= d) v = nv; else break; } return v; };
  const sorted = [...dates].sort(); if (sorted.length < 2) return null;
  let qty = 0, ti = 0; const pts = [];
  sorted.forEach(d => { while (ti < trades.length && trades[ti].date <= d) { const t = trades[ti++]; qty += t.type === 'BUY' ? t.qty : -t.qty; } const nv = navOn(d); if (nv != null) pts.push([tsOf(d), qty * nv]); });
  return pts;
}
function faDraw(pfId) {
  const box = document.getElementById('faChart'); if (!box) return; const pf = getPf(pfId); if (!pf) return;
  const hs = stats(pf).hs.filter(h => h.st.fund); if (!hs.length) return;
  const sym = faFund && hs.some(h => h.sym === faFund) ? faFund : hs[0].sym;
  const pts = faSeriesOne(pf, sym);
  if (!pts || pts.length < 2) { box.innerHTML = `<div class="empty">Not enough recorded NAV points yet for ${esc(sym)}. Every trade and every NAV you enter in Manage Funds adds one — update it a few times to build a chart.</div>`; return; }
  const buys = pf.trades.filter(t => t.sym === sym && t.type === 'BUY').map(t => ({ t: tsOf(t.date), v: t.price, kind: 'BUY', label: `Bought ${t.qty.toLocaleString(undefined, { maximumFractionDigits: 2 })} units at Rs ${num(t.price)} on ${dstr(t.date)}` }));
  drawLines(box, { fmt: 'rs', series: [{ name: stock(sym).n + ' value', color: COL.port, pts, fill: true }], markers: buys });
}
document.addEventListener('click', e => { const b = e.target.closest('[data-fam]'); if (!b) return; e.preventDefault(); faFund = b.dataset.fam;
  document.querySelectorAll('[data-fam]').forEach(x => x.classList.toggle('on', x.dataset.fam === faFund));
  const pf = getPf(location.hash.split('/')[2]) || S.portfolios.find(p => p.kind === 'funds'); if (pf) faDraw(pf.id); });

function fundAnalytics(pf, bare) {
  const st = stats(pf), hs = st.hs.filter(h => h.st.fund);
  const head = bare ? '' : `<div class="row wrap" style="margin-bottom:10px"><div><h1>Analytics</h1><div class="sub">Mutual funds summary · ${esc(pf.name)}</div></div><div class="pill" style="flex-wrap:wrap">${S.portfolios.map(p => `<a href="#" data-apf="${p.id}" class="pbtn ${p.id === pf.id ? 'on' : ''}">${esc(p.name)}</a>`).join('')}</div></div>`;
  if (!hs.length) return head + '<div class="empty">No mutual funds recorded yet. Use + Add → Add trade on the portfolio page.</div>';
  const buys = pf.trades.filter(t => isFund(t.sym) && t.type === 'BUY'), paid = hs.reduce((a, h) => a + h.cost, 0), loads = buys.reduce((a, t) => a + (t.fee || 0), 0), pl = st.value - paid, plPct = paid ? pl / paid * 100 : 0;
  const tile = (l, v, sub, badge) => `<div class="card mtile"><div class="mt-h"><span class="lbl">${l}</span>${badge ? `<span class="tb ${badge[1]}">${badge[0]}</span>` : ''}</div><div class="mt-v">${v}</div><small class="lbl">${sub || '&nbsp;'}</small></div>`;
  const byVal = [...hs].sort((a, b) => b.value - a.value), biggest = byVal[0], amcSet = new Set(hs.map(h => h.st.amc).filter(Boolean));
  const tiles = `<div class="grid g3 mtgrid">${tile('Value today', fmt(st.value), hs.length + ' fund' + (hs.length === 1 ? '' : 's'))}
    ${tile('Total invested', fmt(paid), loads ? 'incl. ' + fmt(loads) + ' in loads' : '')}
    ${tile('Profit / loss', (pl < 0 ? '−' : '+') + fmt(Math.abs(pl)), pct(plPct) + ' on cost', [pl >= 0 ? 'Gain' : 'Loss', pl >= 0 ? 'up' : 'dn'])}
    ${tile('Largest holding', biggest ? esc(biggest.st.n) : '—', biggest ? (biggest.value / st.value * 100).toFixed(1) + '% of this portfolio' : '', biggest && biggest.value / st.value > 0.5 ? ['Concentrated', 'warn'] : null)}
    ${tile('Fund managers (AMCs)', amcSet.size || '—', [...amcSet].join(', '))}
    ${tile('Loads paid', fmt(loads), loads && paid ? pct(loads / paid * 100) + ' of invested amount' : 'front / back-end loads on your trades')}</div>`;
  setTimeout(() => faDraw(pf.id));
  const fundToggle = `<div class="seg mpseg" role="group" aria-label="Fund">${byVal.map((h, i) => `<button type="button" data-fam="${esc(h.sym)}" class="${(faFund || byVal[0].sym) === h.sym ? 'on' : ''}">${esc(h.sym)}</button>`).join('')}</div>`;
  const fundParts = byVal.map(h => ({ n: h.st.n, v: h.value }));
  const catMap = {}; hs.forEach(h => { const k = h.st.sec || 'Other'; catMap[k] = (catMap[k] || 0) + h.value; });
  const catParts = Object.entries(catMap).map(([n, v]) => ({ n, v })).sort((a, b) => b.v - a.v);
  const amcMap = {}; hs.forEach(h => { const k = h.st.amc || 'Not recorded'; amcMap[k] = (amcMap[k] || 0) + h.value; });
  const amcParts = Object.entries(amcMap).map(([n, v]) => ({ n, v })).sort((a, b) => b.v - a.v);
  const amcBars = amcParts.map((p, i) => `<div class="hrow"><div class="row"><span>${esc(p.n)}</span><b>${(p.v / st.value * 100).toFixed(1)}%</b></div><div class="bar"><i style="width:${(p.v / st.value * 100).toFixed(1)}%;background:${PALETTE[i % PALETTE.length]}"></i></div></div>`).join('');
  const rows = byVal.map(h => { const up = h.cost ? h.pnl / h.cost * 100 : 0;
    return `<tr><td><span class="symcell">${avatar(h.sym)}<span><b>${esc(h.st.n)}</b><small>${esc(h.st.sec || '')}</small></span></span></td><td>${h.qty.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td><td>Rs ${num(h.avg)}</td><td>Rs ${num(h.st.p)}</td><td>${fmt(h.value)}</td><td class="${cls(h.pnl)}">${(h.pnl < 0 ? '−' : '+') + fmt(Math.abs(h.pnl))}<small class="sub2">${(up >= 0 ? '+' : '−') + Math.abs(up).toFixed(1)}%</small></td></tr>`; }).join('');
  return head + tiles + `
    <div class="card mpcard">${anHead('Value over time')}${fundToggle}<div id="faChart" class="mpchart"><div class="empty">Loading…</div></div></div>
    <div class="grid maingrid2" style="margin-top:12px">
      <div class="card">${anHead('By fund')}${fundParts.length ? `<div class="allocwrap"><div class="donutbox">${donut(fundParts)}<div class="dcenter"><div class="lbl">Total</div><b>${big(st.value)}</b></div></div><div class="legend">${legendRows(fundParts, st.value)}</div></div>` : ''}</div>
      <div class="card">${anHead('By category')}${catParts.length ? `<div class="allocwrap"><div class="donutbox">${donut(catParts)}<div class="dcenter"><div class="lbl">Categories</div><b>${catParts.length}</b></div></div><div class="legend">${legendRows(catParts, st.value)}</div></div>` : ''}</div>
    </div>
    <div class="card" style="margin-top:12px">${anHead('By fund manager (AMC)')}${amcBars}</div>
    <div class="card tcard" style="margin-top:12px"><div class="scroll"><table class="anrt"><tr><th>Fund</th><th>Units</th><th>Avg cost</th><th>NAV</th><th>Value</th><th>P&amp;L</th></tr>${rows}</table></div></div>
    <div class="lbl note" style="margin-top:10px">Mutual fund NAV is updated by hand (Manage Funds), not a live feed. Informational only, not investment advice.</div>`;
}
