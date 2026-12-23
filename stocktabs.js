// Stock page tabs that come from the price server: Forecast (analyst targets, ratings, EPS and revenue estimates) and News (headlines about the company).
const STOCK_TABS = [['overview', 'Overview'], ['financials', 'Financials'], ['peers', 'Peers comparison'], ['announcements', 'Announcements'], ['forecast', 'Forecast'], ['calls', 'Broker views'], ['news', 'News'], ['profile', 'Company profile']];
const stockTabsHtml = sym => `<div class="tabs stktabs" role="tablist">${(typeof etfTabs === 'function' && sym ? etfTabs(sym) : STOCK_TABS).map(([k, l]) => `<a href="#" role="tab" data-ct="${k}" class="${k === coTab ? 'on' : ''}" aria-selected="${k === coTab}">${l}</a>`).join('')}</div>`;

// short forecast for every covered stock (Analytics > Holdings): /api/forecast without a symbol
let FCALL = { map: null, fund: null, p: null, at: null };
function fcAllLoad(done) { if (FCALL.map) return; if (!FCALL.p) FCALL.p = fetch('/api/forecast').then(r => r.ok ? r.json() : {}).then(d => { FCALL.map = d.list || {}; FCALL.fund = d.fund || {}; FCALL.at = d.updatedAt || null; /* when this balance-sheet/group-EPS data was last pulled — read by health.js's fundExtra() so the scorecards can disclose its age, not just the company page's own fetchedAt */ setTimeout(() => { FCALL.map = null; FCALL.fund = null; FCALL.at = null; FCALL.p = null; }, 30 * 60e3); if (done) done(); }).catch(() => { FCALL.p = null; }); }

// ---- Forecast ----
const fcCache = new Map();
const fcGet = sym => { const c = fcCache.get(sym); if (c && Date.now() - c.at < 30 * 60e3) return c.p; const p = fetch('/api/forecast/' + encodeURIComponent(sym)).then(r => r.ok ? r.json() : { forecast: null, error: 'HTTP ' + r.status }).catch(() => ({ forecast: null, error: 'unreachable' })); fcCache.set(sym, { at: Date.now(), p }); return p; };
const fcMoney = v => v == null ? '—' : Math.abs(v) >= 1e12 ? (v / 1e12).toFixed(2) + ' T' : Math.abs(v) >= 1e9 ? (v / 1e9).toFixed(2) + ' B' : Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + ' M' : num(v);
const fcTone = l => /sell/i.test(l || '') ? 'dn' : /hold/i.test(l || '') ? 'warn' : /buy/i.test(l || '') ? 'up' : 'mut';
const fcTile = (l, v, sub, c = '') => `<div class="card"><div class="lbl">${l}</div><div class="val ${c}">${v}</div>${sub ? `<small class="lbl">${sub}</small>` : ''}</div>`;
function fcBars(years, nextYear, nextFy) { // EPS by year, oldest to newest, the estimate in a different colour
  const rows = years.filter(y => y.eps != null).slice(0, 8).reverse().map(y => ({ l: y.fy ? 'FY' + String(y.fy).slice(-2) : '', v: y.eps, est: false }));
  if (nextYear != null) rows.push({ l: nextFy ? 'FY' + String(nextFy).slice(-2) : 'Next', v: nextYear, est: true });
  if (rows.length < 2) return '';
  const mx = Math.max(...rows.map(r => Math.abs(r.v)), 1), W = 100 / rows.length;
  return `<div class="fcbars" role="img" aria-label="Earnings per share by year">${rows.map(r => `<div class="fcb" style="width:${W}%"><span class="fcv">${r.v.toFixed(1)}</span><i class="${r.est ? 'est' : r.v < 0 ? 'neg' : ''}" style="height:${Math.max(3, Math.abs(r.v) / mx * 100)}%"></i><span class="fcl">${r.l}${r.est ? ' est.' : ''}</span></div>`).join('')}</div>`;
}
async function loadForecast(sym) {
  const box = $('#fcBox'); if (!box) return; box.innerHTML = '<div class="empty">Loading analyst forecasts…</div>';
  const d = await fcGet(sym); if ($('#fcBox') !== box) return; const f = d.forecast, s = stock(sym), px = s.p > 0 ? s.p : f && f.price;
  if (!f) { box.innerHTML = `<div class="empty">${d.error && d.error !== 'HTTP 200' ? 'The forecast server could not be reached right now.' : 'No analyst forecasts are available for ' + esc(sym) + ' yet.'}${d.updatedAt ? '' : ' The server collects them once a day, shortly after it starts.'}</div>`; return; }
  const t = f.target, r = f.rating, up = t && px ? (t.avg / px - 1) * 100 : null, e = f.eps, rv = f.revenue;
  const tgt = t ? `<h2>Price target</h2><div class="grid kpis">${fcTile('Average target', 'Rs ' + num(t.avg), (t.n ? t.n + ' analyst' + (t.n === 1 ? '' : 's') + ' · ' : '') + '1-year forecast')}${fcTile('Upside', up == null ? '—' : (up >= 0 ? '+' : '−') + Math.abs(up).toFixed(1) + '%', px ? 'from Rs ' + num(px) : '', up == null ? '' : up >= 0 ? 'up' : 'dn')}${fcTile('Highest', 'Rs ' + num(t.high))}${fcTile('Lowest', 'Rs ' + num(t.low))}</div>
    ${t.high > t.low && px ? (() => { const lo = Math.min(t.low, px), hi = Math.max(t.high, px), pos = v => ((v - lo) / ((hi - lo) || 1) * 100).toFixed(1); return `<div class="fcrange" aria-hidden="true"><i class="fcspan" style="left:${pos(t.low)}%;width:${(pos(t.high) - pos(t.low)).toFixed(1)}%"></i><b class="fcnow" style="left:${pos(px)}%"></b><b class="fcavg" style="left:${pos(t.avg)}%"></b></div><div class="lbl fcleg"><span><i class="fcnow"></i> Price now</span><span><i class="fcavg"></i> Average target</span><span><i class="fcspan"></i> Lowest to highest</span></div>`; })() : ''}` : '<h2>Price target</h2><div class="empty">No analyst has published a price target for this stock.</div>';
  const seg = r ? [['Strong buy', r.strongBuy, 'sb'], ['Buy', r.buy, 'b'], ['Hold', r.hold, 'h'], ['Sell', r.sell, 's'], ['Strong sell', r.strongSell, 'ss']] : [];
  const rat = r ? `<h2>Analyst rating</h2><div class="card"><div class="row wrap" style="margin-bottom:8px"><b class="fcrate ${fcTone(r.label)}">${esc(r.label || '—')}</b><span class="lbl">based on ${r.total} analyst${r.total === 1 ? '' : 's'} in the past 3 months</span></div>
    <div class="fcsplit" role="img" aria-label="Rating split">${seg.filter(x => x[1]).map(x => `<i class="${x[2]}" style="flex:${x[1]}" title="${x[0]}: ${x[1]}"></i>`).join('')}</div><div class="fcsplitl">${seg.map(x => `<span><i class="${x[2]}"></i>${x[0]} <b>${x[1]}</b></span>`).join('')}</div></div>` : '';
  const sur = e.surprise, ests = (e.lastQ != null || e.nextYear != null || e.ttm != null) ? `<h2>Earnings per share</h2><div class="grid kpis">${fcTile('EPS (last 12 months)', e.ttm == null ? '—' : e.ttm.toFixed(2), f.fiscal ? 'current period ' + esc(f.fiscal) : '')}${fcTile('Last quarter', e.lastQ == null ? '—' : e.lastQ.toFixed(2), e.lastQEst == null ? '' : 'estimate ' + e.lastQEst.toFixed(2) + (sur == null ? '' : ' · ' + (sur >= 0 ? 'beat by ' : 'missed by ') + Math.abs(sur).toFixed(2)), sur == null ? '' : sur >= 0 ? 'up' : 'dn')}${fcTile('Next year (estimate)', e.nextYear == null ? '—' : e.nextYear.toFixed(2), rv.nextYear == null ? '' : 'revenue ' + fcMoney(rv.nextYear))}${fcTile('Reports', f.nextReport ? dstr(f.nextReport) : '—', f.lastReport ? 'last: ' + dstr(f.lastReport) : '')}</div>` : '';
  const ys = f.years || [], hist = ys.length ? `<h2>Reported history <span class="lbl">(per financial year)</span></h2>${fcBars(ys, e.nextYear, f.years[0] && f.years[0].fy ? f.years[0].fy + 1 : null)}<div class="card tcard"><div class="scroll"><table><tr><th>Year</th><th>EPS (Rs)</th><th>Change</th><th>Revenue</th><th>Change</th></tr>${ys.slice(0, 10).map((y, i) => { const o = ys[i + 1], g = (a, b) => a != null && b != null && b > 0 ? (a / b - 1) * 100 : null, ge = g(y.eps, o && o.eps), gr = g(y.rev, o && o.rev), gc = v => v == null ? '<td>—</td>' : `<td class="${cls(v)}">${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}%</td>`; return `<tr><td><b>${y.fy ? 'FY ' + y.fy : '—'}</b></td><td>${y.eps == null ? '—' : y.eps.toFixed(2)}</td>${gc(ge)}<td>${fcMoney(y.rev)}</td>${gc(gr)}</tr>`; }).join('')}</table></div></div>` : '';
  box.innerHTML = tgt + rat + ests + hist + `<div class="lbl note">Forecasts come from the analysts TradingView collects, read by the Zarfolio server once a day${d.updatedAt ? ' (last read ' + new Date(d.updatedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ')' : ''}. Only a few analysts cover most Pakistani stocks, so treat them as one opinion, not a promise. Not investment advice.</div>`;
}

// ---- News ----
const snCache = new Map();
const snGet = sym => { const c = snCache.get(sym); if (c && Date.now() - c.at < 20 * 60e3) return c.p; const p = fetch('/api/stocknews/' + encodeURIComponent(sym) + '?name=' + encodeURIComponent(stock(sym).n || '')).then(r => r.ok ? r.json() : { items: [], error: 'HTTP ' + r.status }).catch(() => ({ items: [], error: 'unreachable' })); snCache.set(sym, { at: Date.now(), p }); return p; };
const snAgo = ms => { const h = (Date.now() - ms) / 36e5; return h < 1 ? Math.max(1, Math.round(h * 60)) + ' min ago' : h < 24 ? Math.round(h) + ' h ago' : Math.round(h / 24) + ' d ago'; };
async function loadStockNews(sym) {
  const box = $('#newsBox'); if (!box) return; box.innerHTML = '<div class="empty">Looking for news…</div>';
  const d = await snGet(sym); if ($('#newsBox') !== box) return;
  if (!d.items || !d.items.length) { box.innerHTML = `<div class="empty">${d.error ? 'The news search could not be reached right now. Try again in a minute.' : 'No recent headlines about ' + esc(sym) + ' were found in the last 30 days.'}</div>`; return; }
  box.innerHTML = `<div class="anhd" style="margin:4px 0 8px"><b>Latest headlines</b><small>${d.items.length} from the last 30 days · each opens the publisher's page</small></div><div class="card cl-list">${d.items.map(i => `<a class="newsrow" href="${esc(i.u)}" target="_blank" rel="noopener noreferrer"><span class="newst">${esc(i.t)}</span><small class="lbl">${esc(i.s || 'News')} · ${snAgo(i.d)}${i.m > 0 ? ' · <span class="up">positive tone</span>' : i.m < 0 ? ' · <span class="dn">negative tone</span>' : ''}</small></a>`).join('')}</div><div class="lbl note">Headlines are collected from public news feeds. The tone is a quick word-based guess from the headline, not an analysis.</div>`;
}

// a short analyst line on the Overview tab, only when analysts cover the stock (the full picture is in the Forecast tab)
async function stockSnapshot(sym) {
  const d = await fcGet(sym), box = $('#snapBox'); if (!box || !d.forecast || !(d.forecast.target || d.forecast.rating)) return;
  const f = d.forecast, t = f.target, r = f.rating, px = stock(sym).p, up = t && px > 0 ? (t.avg / px - 1) * 100 : null;
  box.innerHTML = `<a class="card snapcard" href="#" data-gotab="forecast"><span class="lbl">Analysts</span>${r ? `<b class="${fcTone(r.label)}">${esc(r.label || '')}</b>` : ''}${t ? `<span>target <b>Rs ${num(t.avg)}</b>${up == null ? '' : ` <span class="${up >= 0 ? 'up' : 'dn'}">${up >= 0 ? '+' : '−'}${Math.abs(up).toFixed(1)}%</span>`}</span>` : ''}<span class="lbl">${t && t.n ? t.n + ' analyst' + (t.n === 1 ? '' : 's') : r ? r.total + ' rating' + (r.total === 1 ? '' : 's') : ''}</span><span class="schev">›</span></a>`;
  const a = box.querySelector('[data-gotab]'); if (a) a.onclick = e => { e.preventDefault(); coTab = 'forecast'; render(); };
}

// one cell: the average analyst target, the upside from today's price and the consensus word
function fcShort(f, px) {
  if (!f) return '<span class="lbl">—</span>'; const p = px > 0 ? px : null, up = f.t && p ? (f.t / p - 1) * 100 : null;
  return `<span class="fcshort">${f.t ? '<b>' + num(f.t) + '</b>' : ''}${up == null ? '' : ` <span class="${up >= 0 ? 'up' : 'dn'}">${up >= 0 ? '+' : '−'}${Math.abs(up).toFixed(0)}%</span>`}${f.r ? ` <small class="${fcTone(f.r)}">${esc(f.r)}</small>` : ''}</span>`;
}
function fcSummary(rows, fc) { // weighted upside of the holdings that analysts cover
  const cov = rows.filter(c => fc[c.sym] && fc[c.sym].t && stock(c.sym).p > 0); if (!cov.length) return '';
  const w = cov.reduce((a, c) => a + c.weight, 0), up = cov.reduce((a, c) => a + (fc[c.sym].t / stock(c.sym).p - 1) * 100 * c.weight, 0) / (w || 1);
  return `<div class="lbl note" style="margin-top:8px">Analysts cover ${cov.length} of your ${rows.length} holdings (${w.toFixed(0)}% of the portfolio). Their average targets are ${up >= 0 ? '+' : '−'}${Math.abs(up).toFixed(1)}% from today's prices, weighted by holding size.</div>`;
}
