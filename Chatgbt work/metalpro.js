// ---------- Gold and silver: analytics (redesigned) and the News tab ----------
// Loaded after metal-ui.js, so metalAnalytics here replaces the older one. Uses app.js helpers at call time.
// Analytics: key figures, your price history with every purchase marked and your average cost drawn in, the gold-silver ratio, a purchases table,
// the zakat nisab check, and the holdings. News: gold and silver headlines gathered by the price server a few times a day.

let mpMetal = 'GOLD', mpRange = '1Y';
const MP_RANGES = ['1M', '3M', '6M', '1Y', '3Y', '5Y'];
const mpRs = v => (v < 0 ? '−' : '') + 'Rs ' + num(Math.round(Math.abs(v)));
const mpSg = (v, d = 1) => (v < 0 ? '−' : '+') + Math.abs(v).toFixed(d) + '%';
const mpAnh = (t, s) => `<div class="anhd"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</div>`;

function metalAnalytics(pf, bare) {
  const st = stats(pf), hs = st.hs.filter(h => h.st.metal);
  const head = bare ? '' : `<div class="row wrap" style="margin-bottom:10px"><div><h1>Analytics</h1><div class="sub">Commodities summary · ${esc(pf.name)}</div></div><div class="pill" style="flex-wrap:wrap">${S.portfolios.map(p => `<a href="#" data-apf="${p.id}" class="pbtn ${p.id === pf.id ? 'on' : ''}">${esc(p.name)}</a>`).join('')}</div></div>`;
  if (!hs.length) return head + '<div class="empty">No gold or silver recorded yet. Use Buy / sell on the portfolio page.</div>';
  const buys = pf.trades.filter(t => isMetal(t.sym) && t.type === 'BUY'), paid = hs.reduce((a, h) => a + h.cost, 0), making = buys.reduce((a, t) => a + (t.fee || 0), 0), pureBought = buys.reduce((a, t) => a + t.qty * t.price, 0), pl = st.value - paid, plPct = paid ? pl / paid * 100 : 0;
  const by = sym => hs.find(h => h.sym === sym), g = by('GOLD'), s = by('SILVER');
  const tile = (l, v, sub, badge) => `<div class="card mtile"><div class="mt-h"><span class="lbl">${l}</span>${badge ? `<span class="tb ${badge[1]}">${badge[0]}</span>` : ''}</div><div class="mt-v">${v}</div><small class="lbl">${sub}</small></div>`;
  const nisab = (h, lim, name) => !h ? '' : `<span class="tb ${h.qty >= lim ? 'up' : 'mut'}">${name} ${h.qty >= lim ? 'above' : 'below'} nisab</span>`;
  const brk = h => h && h.qty ? `${METAL_DEF[h.sym].name} Rs ${num(Math.round(h.cost / h.qty))}/g` : '';
  const wt = [g && `${tolaTxt(g.qty)} gold`, s && `${tolaTxt(s.qty)} silver`].filter(Boolean).join(' · ');
  const tiles = `<div class="grid g3 mtgrid">${tile('Value today', fmt(st.value), 'pure-metal value at today\'s rate')}${tile('Total cost', fmt(paid), 'including making charges')}${tile('Profit / loss', (pl < 0 ? '−' : '+') + fmt(Math.abs(pl)), mpSg(plPct, 2) + ' on cost', [pl >= 0 ? 'Gain' : 'Loss', pl >= 0 ? 'up' : 'dn'])}
    ${tile('Breakeven', [g, s].filter(Boolean).map(h => `Rs ${num(Math.round(h.cost / h.qty))}<small>/g ${METAL_DEF[h.sym].name.toLowerCase()}</small>`).join(' · '), 'the rate you need to get your money back')}${tile('Making charges paid', fmt(making), making > 0 && pureBought ? mpSg(making / pureBought * 100, 1).replace('+', '') + ' of the pure-metal price on average' : making > 0 ? 'a cost that does not come back when you sell' : 'none recorded, enter them when you buy')}${tile('Weight held', wt, [nisab(g, NISAB_GOLD_G, 'Gold'), nisab(s, NISAB_SILVER_G, 'Silver')].join(' ') || '&nbsp;')}</div>`;
  // purchases: how each one is doing now
  const lots = [...buys].sort((a, b) => b.date.localeCompare(a.date)).map(t => { const px = STOCKS.find(x => x.s === t.sym).p, cost = t.qty * t.price + (t.fee || 0), now = t.qty * px, gain = cost ? (now - cost) / cost * 100 : 0, mk = t.qty * t.price ? (t.fee || 0) / (t.qty * t.price) * 100 : 0;
    return `<tr><td>${dstr(t.date)}</td><td><span class="symcell">${avatar(t.sym)}<b>${esc(METAL_DEF[t.sym].name)}</b></span></td><td>${gTxt(t.qty)}<small class="sub2">${tolaTxt(t.qty)}</small></td><td>Rs ${num(Math.round(t.price))}/g</td><td class="hm">${t.fee ? mpRs(t.fee) + `<small class="sub2">${mk.toFixed(1)}%</small>` : '—'}</td><td>${fmt(now)}</td><td class="${cls(gain)}">${mpSg(gain, 1)}</td></tr>`; });
  const rows = hs.map(h => { const dp = dayPctOf(h.st), up = h.cost ? h.pnl / h.cost * 100 : 0;
    return `<tr><td><span class="symcell">${avatar(h.sym)}<span><b>${esc(METAL_DEF[h.sym].name)}</b></span></span></td><td>${qtyTxt(h.sym, h.qty)}</td><td>Rs ${num(Math.round(h.avg))}/g</td><td>Rs ${num(Math.round(h.st.p))}/g<small class="sub2 ${cls(dp)}">${arrow(dp)} ${pct(dp)} today</small></td><td>${fmt(h.value)}</td><td class="${cls(h.pnl)}">${(h.pnl < 0 ? '−' : '+') + fmt(Math.abs(h.pnl))}<small class="sub2">${mpSg(up, 1)}</small></td></tr>`; }).join('');
  const tot = hs.reduce((a, h) => a + h.value, 0) || 1, split = hs.map(h => `<div class="hrow"><div class="row"><span>${avatar(h.sym)} ${esc(METAL_DEF[h.sym].name)}</span><b>${(h.value / tot * 100).toFixed(1)}%</b></div><div class="bar"><i style="width:${(h.value / tot * 100).toFixed(1)}%;background:${h.sym === 'GOLD' ? COL.gold : COL.silver}"></i></div></div>`).join('');
  setTimeout(() => mpDraw(pf.id));
  return head + `${tiles}
    <div class="card mpcard">${mpAnh('Price and your purchases', 'price per gram of pure metal; triangles are your buys, the dashed line is your average cost')}
      <div class="mpbar"><div class="seg mpseg" role="group" aria-label="Metal"><button type="button" data-mpm="GOLD" class="${mpMetal === 'GOLD' ? 'on' : ''}">Gold</button><button type="button" data-mpm="SILVER" class="${mpMetal === 'SILVER' ? 'on' : ''}">Silver</button></div>
        <div class="seg mpseg" role="group" aria-label="Range">${MP_RANGES.map(r => `<button type="button" data-mpr="${r}" class="${mpRange === r ? 'on' : ''}">${r}</button>`).join('')}</div></div>
      <div id="mpChart" class="mpchart"><div class="empty">Loading the price history…</div></div><div class="mpstats" id="mpStats"></div></div>
    <div class="grid maingrid2" style="margin-top:12px"><div class="card mpcard" style="margin:0">${mpAnh('Gold–silver ratio', 'how many grams of silver one gram of gold is worth')}<div class="mpratio" id="mpRatioTop"></div><div id="mpRatio" class="mpchart"><div class="empty">Loading…</div></div></div>
      <div class="card" style="margin:0">${mpAnh('Split', 'share of the pure-metal value you hold')}${split}<div class="lbl" style="margin-top:12px">Zakat: nisab is ${NISAB_GOLD_G} g of gold (7.5 tola) or ${NISAB_SILVER_G} g of silver (52.5 tola). The Zakat tab works out the amount.</div></div></div>
    ${mpSentCard()}
    <div class="lbl note" style="margin-top:10px">Values use the pure-metal rate. Jewellery usually resells for less because of making charges and shop deductions. Informational only, not investment advice.</div>`;
}

// ---- charts ----
const mpPts = d => (d && d.points || []).map(p => [p[0], p[1]]);
async function mpDraw(pfId) {
  const box = document.getElementById('mpChart'); if (!box) return; const pf = getPf(pfId); if (!pf) return;
  let d, other;
  try { [d, other] = await Promise.all([histFrom(mpMetal, mpRange), histFrom(mpMetal === 'GOLD' ? 'SILVER' : 'GOLD', mpRange)]); } catch (e) { box.innerHTML = '<div class="empty">The price history could not be loaded. Try again in a moment.</div>'; return; }
  if (document.getElementById('mpChart') !== box) return;
  const pts = mpPts(d), live = STOCKS.find(x => x.s === mpMetal); if (pts.length && live && live.p > 0 && pkDay(pts.at(-1)[0]) < pkDay(Date.now() / 1000)) pts.push([tsOf(pkDay(Date.now() / 1000)), live.p]);
  if (pts.length < 2) { box.innerHTML = '<div class="empty">Not enough price history for this range yet.</div>'; document.getElementById('mpStats').innerHTML = ''; mpRatio(pfId, d, other); return; }
  const h = stats(pf).hs.find(x => x.sym === mpMetal), t0 = pts[0][0], t1 = pts.at(-1)[0], col = mpMetal === 'GOLD' ? COL.gold : COL.silver;
  const buys = pf.trades.filter(t => t.sym === mpMetal && t.type === 'BUY' && tsOf(t.date) >= t0 - 86400 && tsOf(t.date) <= t1 + 86400).map(t => ({ t: tsOf(t.date), v: t.price, kind: 'BUY', label: `Bought ${gTxt(t.qty)} at Rs ${num(Math.round(t.price))}/g on ${dstr(t.date)}` }));
  const series = [{ name: METAL_DEF[mpMetal].name + ' per gram', color: col, pts, fill: true }];
  if (h && h.qty) series.push({ name: 'Your average cost', color: 'var(--tx)', pts: [[t0, h.avg], [t1, h.avg]], dash: true });
  drawLines(box, { fmt: 'rs', series, markers: buys });
  const first = pts[0][1], last = pts.at(-1)[1], hi = Math.max(...pts.map(p => p[1])), lo = Math.min(...pts.map(p => p[1])), chg = (last / first - 1) * 100;
  const sp = (l, v, c = '') => `<div class="mps"><small>${l}</small><b class="${c}">${v}</b></div>`;
  document.getElementById('mpStats').innerHTML = sp('Change over ' + mpRange, mpSg(chg, 2), cls(chg)) + sp('Highest', 'Rs ' + num(Math.round(hi))) + sp('Lowest', 'Rs ' + num(Math.round(lo))) + (h && h.qty ? sp('Now vs your cost', mpSg((last / h.avg - 1) * 100, 1), cls(last - h.avg)) : sp('Today', 'Rs ' + num(Math.round(last))));
  mpRatio(pfId, mpMetal === 'GOLD' ? d : other, mpMetal === 'GOLD' ? other : d);
}
function mpRatio(pfId, gd, sd) {
  const box = document.getElementById('mpRatio'), top = document.getElementById('mpRatioTop'); if (!box) return;
  const day = new Map(mpPts(sd).map(p => [pkDay(p[0]), p[1]])), pts = mpPts(gd).filter(p => day.get(pkDay(p[0])) > 0).map(p => [p[0], p[1] / day.get(pkDay(p[0]))]);
  const G = STOCKS.find(x => x.s === 'GOLD'), Sv = STOCKS.find(x => x.s === 'SILVER'); if (G && Sv && G.p > 0 && Sv.p > 0 && pts.length) pts.push([pts.at(-1)[0] + 1, G.p / Sv.p]);
  if (pts.length < 2) { box.innerHTML = '<div class="empty">Not enough history for the ratio yet.</div>'; if (top) top.innerHTML = ''; return; }
  const now = pts.at(-1)[1], vs = pts.map(p => p[1]), avg = vs.reduce((a, b) => a + b, 0) / vs.length, t0 = pts[0][0], t1 = pts.at(-1)[0];
  const read = now > 80 ? ['Silver looks cheap against gold', 'up'] : now < 50 ? ['Silver looks expensive against gold', 'warn'] : ['In the usual range', 'mut'];
  if (top) top.innerHTML = `<div class="mpr-v">${now.toFixed(1)}</div><div class="mpr-t"><span class="tb ${read[1]}">${read[0]}</span><small>${mpRange} average ${avg.toFixed(1)} · low ${Math.min(...vs).toFixed(1)} · high ${Math.max(...vs).toFixed(1)}</small></div>`;
  drawLines(box, { fmt: 'num', series: [{ name: 'Gold ÷ silver', color: 'var(--brand)', pts, fill: true }, { name: '80: silver cheap', color: COL.silver, pts: [[t0, 80], [t1, 80]], dash: true }, { name: '50: silver dear', color: COL.gold, pts: [[t0, 50], [t1, 50]], dash: true }] });
}
document.addEventListener('click', e => {
  const m = e.target.closest('[data-mpm]'), r = e.target.closest('[data-mpr]'); if (!m && !r) return; e.preventDefault();
  if (m) mpMetal = m.dataset.mpm; if (r) mpRange = r.dataset.mpr;
  document.querySelectorAll('[data-mpm]').forEach(b => b.classList.toggle('on', b.dataset.mpm === mpMetal)); document.querySelectorAll('[data-mpr]').forEach(b => b.classList.toggle('on', b.dataset.mpr === mpRange));
  const pf = getPf(location.hash.split('/')[2]) || S.portfolios.find(p => p.kind === 'metals'); if (pf) mpDraw(pf.id);
});

// ---------- News: one row of tabs (All, Gold, Silver, Pakistan, International), a short list at the bottom of Holdings, the full list in the News tab ----------
let mpNews = null, mpNewsTab = 'all', mpNewsLoading = null;
const MP_TABS = [['all', 'All'], ['gold', 'Gold'], ['silver', 'Silver'], ['pk', 'Pakistan'], ['world', 'International']];
const mpAgo = t => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 2 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
const mpDayHead = t => { const d = new Date(t), n = new Date(), y = new Date(Date.now() - 864e5), same = (a, b) => a.toDateString() === b.toDateString(); return same(d, n) ? 'Today' : same(d, y) ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); };
const mpNewsPass = (i, t) => t === 'all' || (t === 'gold' ? i.k === 'gold' || i.k === 'both' : t === 'silver' ? i.k === 'silver' || i.k === 'both' : t === 'pk' ? !!i.p : !i.p);
function mpNewsGet(force) {
  if (mpNews && !force && Date.now() - mpNews.fetched < 10 * 60e3) return Promise.resolve(mpNews); if (mpNewsLoading) return mpNewsLoading;
  return mpNewsLoading = (async () => { try { const r = await fetch('/api/news/metals'); if (!r.ok) throw new Error(r.status); mpNews = await r.json(); mpNews.fetched = Date.now(); } catch (e) { } finally { mpNewsLoading = null; } return mpNews; })();
}
const mpTabsHtml = (id, items) => `<div class="seg mpntabs" id="${id}" role="tablist" aria-label="News groups">${MP_TABS.map(([k, l]) => `<button type="button" role="tab" data-mpnt="${k}" aria-selected="${k === mpNewsTab}" class="${k === mpNewsTab ? 'on' : ''}">${l}<span>${items.filter(i => mpNewsPass(i, k)).length}</span></button>`).join('')}</div>`;
const mpTone = s => s > 0 ? '<i class="mpt up" title="The headline reads bullish for the price">▲ Bullish</i>' : s < 0 ? '<i class="mpt dn" title="The headline reads bearish for the price">▼ Bearish</i>' : '';
function mpItemHtml(i) { return `<a class="mpni" href="${esc(i.u)}" target="_blank" rel="noopener noreferrer"><span class="mpk ${esc(i.k)}">${i.k === 'both' ? 'Gold · Silver' : i.k === 'silver' ? 'Silver' : 'Gold'}</span><span class="mpnt"><b>${esc(i.t)}</b><small>${esc(i.src || 'News')} · ${mpAgo(i.d)}${i.p ? ' · Pakistan' : ' · International'} ${mpTone(i.sent)}</small></span><span class="mpx" aria-hidden="true">↗</span></a>`; }
function metalNewsTab() {
  setTimeout(mpNewsDraw);
  return `<div class="mpnews"><div class="anhd"><b>Gold and silver news</b><small id="mpnSub">Headlines from news sites, collected by the Zarfolio server every few hours. The mood they add up to is in Analytics.</small></div><div id="mpnT"></div><div id="mpnList"><div class="empty">Loading the latest headlines…</div></div><div class="lbl note">Headlines link to the publisher's own page. Zarfolio does not write or check these stories. Informational only, not investment advice.</div></div>`;
}
async function mpNewsDraw(force) {
  const need = document.getElementById('mpnList') || document.getElementById('mpvList'); if (!need) return;
  const d = await mpNewsGet(force);
  const list = document.getElementById('mpnList'), prev = document.getElementById('mpvList');
  if (!d) { const msg = '<div class="empty">The news could not be loaded right now.<br><button type="button" class="ghost sm" data-mpnretry style="margin-top:10px">Try again</button></div>'; if (list) list.innerHTML = msg; if (prev) prev.innerHTML = msg; return; }
  const items = (d.items || []).map(i => ({ ...i, src: i.s, sent: i.m })), f = i => mpNewsPass(i, mpNewsTab), shown = items.filter(f);
  if (list) {
    document.getElementById('mpnT').outerHTML = mpTabsHtml('mpnT', items);
    document.getElementById('mpnSub').textContent = d.updatedAt ? `Updated ${mpAgo(d.updatedAt)} · the server checks for new stories every ${d.everyHours || 3} hours. The mood they add up to is in Analytics.` : 'The server has not collected any stories yet.';
    if (!shown.length) list.innerHTML = `<div class="empty">${items.length ? 'No stories in this group yet.' : (d.error ? 'The news sources could not be reached. The server will try again soon.' : 'No stories yet. The server collects them every few hours.')}</div>`;
    else { let day = '', html = ''; shown.forEach(i => { const h = mpDayHead(i.d); if (h !== day) { day = h; html += `<div class="mpnd">${esc(h)}</div>`; } html += mpItemHtml(i); }); list.innerHTML = html; }
  }
  if (prev) { document.getElementById('mpvT').outerHTML = mpTabsHtml('mpvT', items); prev.innerHTML = shown.slice(0, 6).map(mpItemHtml).join('') || '<div class="empty">No stories in this group yet.</div>'; const more = document.getElementById('mpvMore'); if (more) more.hidden = shown.length <= 6; }
}
function mpPreviewHtml() { setTimeout(mpNewsDraw); return `<div class="card mpprev" id="mpPrev"><div class="mpvh"><div class="anhd" style="margin:0"><b>Gold and silver news</b><small>latest headlines, newest first</small></div><button type="button" class="linkbtn" id="mpvMore" data-mpopennews>All news ›</button></div><div id="mpvT"></div><div id="mpvList"><div class="empty">Loading the latest headlines…</div></div></div>`; }
// the short news list sits at the bottom of the Holdings tab of a commodities portfolio
function mpAfterRender() {
  const m = (location.hash || '').split('/'), pf = m[1] === 'portfolio' && m[2] ? getPf(m[2]) : null, host = document.getElementById('mHolds') || document.getElementById('view');
  return; // the news now lives only in the News tab
  if (!pf || pf.kind !== 'metals' || pfTab !== 'holdings' || !host || document.getElementById('mpPrev')) return;
  host.insertAdjacentHTML('beforeend', mpPreviewHtml());
}
{ const v = document.getElementById('view'); if (v) { let t = null; new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => { try { mpAfterRender(); } catch (e) { } }, 90); }).observe(v, { childList: true }); } }
document.addEventListener('click', e => {
  const t = e.target.closest('[data-mpnt]'); if (t) { e.preventDefault(); mpNewsTab = t.dataset.mpnt; mpNewsDraw(); return; }
  if (e.target.closest('[data-mpnretry]')) { e.preventDefault(); mpNewsDraw(true); return; }
  if (e.target.closest('[data-mpopennews]')) { e.preventDefault(); pfTab = 'news'; render(); window.scrollTo(0, 0); }
});

// ---------- Market sentiment (Analytics): the mood of the gold and silver headlines, worked out on the server ----------
const mpSentColor = s => s >= 10 ? 'var(--up)' : s <= -10 ? 'var(--dn)' : 'var(--mut)';
const mpSgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v);
function mpGauge(score) { // five-zone dial (like the fear-and-greed dials): the marker sits on the arc at the score
  const cx = 110, cy = 108, r = 84, sw = 12, pt = (v, rr = r) => { const a = Math.PI * (1 - (v + 100) / 200); return [cx + rr * Math.cos(a), cy - rr * Math.sin(a)]; };
  const zone = (v0, v1, col) => { const [x0, y0] = pt(v0), [x1, y1] = pt(v1); return `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="butt"/>`; };
  const s = Math.max(-100, Math.min(100, score)), [mx, my] = pt(s), [l0x, l0y] = pt(-100, r + 14), [l1x, l1y] = pt(0, r + 14), [l2x, l2y] = pt(100, r + 14);
  return `<svg viewBox="0 0 220 128" class="mpg" role="img" aria-label="Sentiment dial: ${score} on a scale from -100 to +100">
    ${zone(-100, -61, 'var(--dn)')}${zone(-59, -21, 'color-mix(in srgb,var(--dn) 45%,var(--card))')}${zone(-19, 19, 'color-mix(in srgb,var(--mut) 40%,var(--card))')}${zone(21, 59, 'color-mix(in srgb,var(--up) 45%,var(--card))')}${zone(61, 100, 'var(--up)')}
    <circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="9" fill="var(--tx)" stroke="var(--card)" stroke-width="3"/>
    <text x="${l0x.toFixed(0)}" y="${(l0y + 14).toFixed(0)}" text-anchor="middle" class="mpgl">−100</text><text x="${l1x.toFixed(0)}" y="${(l1y + 2).toFixed(0)}" text-anchor="middle" class="mpgl">0</text><text x="${l2x.toFixed(0)}" y="${(l2y + 14).toFixed(0)}" text-anchor="middle" class="mpgl">+100</text></svg>`;
}
function mpSentCard() { setTimeout(mpSentDraw); return `<div class="card mpcard" id="mpSent" style="margin-top:12px">${mpAnh('News sentiment', 'the mood of today\'s gold and silver headlines')}<div class="empty">Loading the latest headlines…</div></div>`; }
async function mpSentDraw() {
  const box = document.getElementById('mpSent'); if (!box) return; const d = await mpNewsGet(); if (!document.getElementById('mpSent')) return;
  const sm = d && d.sentiment; if (!sm || !sm.overall || !sm.overall.n) { box.innerHTML = mpAnh('News sentiment', 'the mood of today\'s gold and silver headlines') + '<div class="empty">No headlines have been collected yet, so there is no mood to show. The server gathers them every few hours.</div>'; return; }
  const o = sm.overall, tot = o.n || 1, bp = Math.round(o.bull / tot * 100), rp = Math.round(o.bear / tot * 100), np = Math.max(0, 100 - bp - rp);
  const have = sm.days.filter(x => x.score != null), yest = sm.days.length > 1 ? sm.days[sm.days.length - 2] : null, today = sm.days[sm.days.length - 1];
  const avg = have.length ? Math.round(have.reduce((a, x) => a + x.score, 0) / have.length) : null;
  const stat = (k, v) => `<div class="nsst"><small>${k}</small><b style="color:${v == null ? 'var(--mut)' : mpSentColor(v)}">${v == null ? '—' : mpSgn(v)}</b></div>`;
  const tile = (n, x) => `<div class="nstile"><div class="nsth"><span>${n}</span><em style="color:${mpSentColor(x.score)}">${x.n ? mpSgn(x.score) : '—'}</em></div><div class="nsmeter"><i></i><b style="${x.score >= 0 ? 'left:50%;width:' + (x.score / 2) + '%' : 'right:50%;width:' + (-x.score / 2) + '%'};background:${mpSentColor(x.score)}"></b></div><small>${x.n ? x.label : 'no stories yet'}</small></div>`;
  const days = sm.days.map((x, i) => { const v = x.score, h = v == null ? 0 : Math.max(4, Math.abs(v) / 100 * 34); return `<div class="nsd${i === sm.days.length - 1 ? ' now' : ''}" title="${x.day}: ${v == null ? 'no stories' : mpSgn(v) + ' from ' + x.n + ' stories'}"><span class="nsdv" style="color:${v == null ? 'var(--mut)' : mpSentColor(v)}">${v == null ? '' : mpSgn(v)}</span><div class="nsdc"><i style="height:${h}px;${v == null ? '' : v >= 0 ? 'bottom:50%' : 'top:50%'};background:${v == null ? 'transparent' : mpSentColor(v)}"></i></div><small>${new Date(x.day + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short' })}</small></div>`; }).join('');
  const mx = Math.max(1, ...(sm.drivers || []).map(x => x.n));
  const drivers = (sm.drivers || []).map(x => { const w = x.n / mx * 100, bu = x.n ? x.bull / x.n * 100 : 0, be = x.n ? x.bear / x.n * 100 : 0; return `<div class="nsdr" title="${x.n} headlines: ${x.bull} bullish, ${x.bear} bearish"><span class="nsdn">${esc(x.name)}</span><span class="nsdb" style="width:${w.toFixed(0)}%"><i class="u" style="width:${bu}%"></i><i class="m" style="width:${100 - bu - be}%"></i><i class="d" style="width:${be}%"></i></span><span class="nsdc2"><b class="up">${x.bull ? '▲' + x.bull : ''}</b><b class="dn">${x.bear ? '▼' + x.bear : ''}</b></span></div>`; }).join('');
  box.innerHTML = `<div class="nshead"><div class="anhd" style="margin:0"><b>News sentiment</b><small>gold and silver headlines, scored for the price</small></div><span class="nsmeta">${o.n} headlines · updated ${d.updatedAt ? mpAgo(d.updatedAt) : 'never'}</span></div>
    <div class="nsmain"><div class="nsdial"><div class="mpgwrap">${mpGauge(o.score)}<div class="mpgv"><b style="color:${mpSentColor(o.score)}">${mpSgn(o.score)}</b><span class="tb ${o.tone}">${o.label}</span></div></div>
        <div class="nsstats">${stat('Today', today && today.score)}${stat('Yesterday', yest && yest.score)}${stat('7-day average', avg)}</div></div>
      <div class="nsright"><div class="nssec"><div class="nsh">Tone of the headlines</div><div class="mpsplit" aria-label="Headlines by tone"><i class="u" style="width:${bp}%"></i><i class="m" style="width:${np}%"></i><i class="d" style="width:${rp}%"></i></div><div class="mpslg"><span class="up">▲ ${o.bull} bullish · ${bp}%</span><span>${o.neutral} neutral · ${np}%</span><span class="dn">▼ ${o.bear} bearish · ${rp}%</span></div></div>
        <div class="nssec"><div class="nsh">By market</div><div class="nstiles">${tile('Gold', sm.gold)}${tile('Silver', sm.silver)}${tile('Pakistan', sm.pk)}${tile('International', sm.world)}</div></div></div></div>
    <div class="nsmain nsbot"><div class="nssec"><div class="nsh">Last 7 days</div><div class="nsdays">${days}</div></div>
      <div class="nssec"><div class="nsh">What the news is about</div><div class="nsdrs">${drivers || '<span class="lbl">Not enough stories on one theme yet.</span>'}</div></div></div>
    ${o.low ? '<div class="lbl" style="margin-top:10px">Only a few headlines so far, so treat the reading as rough.</div>' : ''}
    <details class="mpwhy"><summary>How this is worked out</summary><div class="lbl"><p>Every headline gets a tone for the <b>price</b> of the metal from a list of price words: <i>rises, rallies, surges</i> count as bullish; <i>falls, slips, plunges</i> as bearish. Negations such as "fails to rise" flip the tone, and the US dollar and bond yields count the other way round (a stronger dollar is bearish for gold, a weaker one bullish).</p><p>The tones are combined into one score from −100 (all bearish) to +100 (all bullish). Newer headlines count more: a story loses half its weight every 24 hours. The topic bars group the headlines by theme and show how many were bullish (▲) and bearish (▼).</p><p>It reads the tone of the news, not the market itself, so it often follows a price move rather than predicting it, and one-word rules can misread a headline. Gold is mainly driven by the dollar, interest rates and demand. Use it as a mood check, not as advice.</p></div></details>
    <div class="mpsfoot"><button type="button" class="linkbtn" data-mpopennews>Read the headlines ›</button></div>`;
}
// Add menu on a commodities portfolio: Gold buy / Gold sell / Silver buy / Silver sell
document.addEventListener('click', e => { const b = e.target.closest('[id^="madd_"]'); if (!b) return; e.preventDefault(); const [, m, t] = b.id.split('_'); const pf = getPf(location.hash.split('/')[2]); if (pf && pf.kind === 'metals') setTimeout(() => metalForm(pf, t, null, m)); });

// ---------- spot prices: the top panel on a commodities portfolio (replaces the KSE-100 line there) ----------
const mpIsMetalsCtx = () => { const m = (location.hash || '').split('/'), pf = m[1] === 'portfolio' && m[2] ? getPf(m[2]) : null; return !!pf && pf.kind === 'metals'; };
const mpSpot = (k, sym) => { const d = typeof METAL_INFO !== 'undefined' && METAL_INFO && METAL_INFO[k], st = STOCKS.find(s => s.s === sym); if (!d || !d.usdOz || !st || !(st.p > 0)) return null; const dp = st.pc ? (st.p - st.pc) / st.pc * 100 : 0; return { usd: d.usdOz, gram: st.p, tola: st.p * TOLA_G, dp }; };
const mpUsd = v => '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function spotHtml() {
  const g = mpSpot('gold', 'GOLD'), s = mpSpot('silver', 'SILVER'); if (!g || !s) return '<span class="kx-n">Gold · Silver</span><span class="kx-vol">loading spot prices…</span>';
  const one = (name, x) => `<span class="spot"><span class="kx-n">${name}</span><b class="kx-v">${mpUsd(x.usd)}</b><span class="kx-u">/oz</span><span class="kx-vol">Rs ${num(Math.round(x.tola))}/tola</span><span class="kx-c ${cls(x.dp)}">${arrow(x.dp)} ${pct(x.dp)}</span></span>`;
  return one('Gold', g) + '<span class="spotsep"></span>' + one('Silver', s) + '<button type="button" id="kxMore" class="kx-more" aria-label="More about the spot prices" aria-expanded="false">⌄</button>';
}
function spotPanel() {
  const d = typeof METAL_INFO !== 'undefined' ? METAL_INFO : null, g = mpSpot('gold', 'GOLD'), s = mpSpot('silver', 'SILVER'); if (!d || !g || !s) return '<div class="kxrow"><span>Loading…</span></div>';
  const row = (n, x) => `<div class="spr"><b>${n}</b><span><small>USD per ounce</small>${mpUsd(x.usd)}</span><span><small>PKR per gram</small>Rs ${num(Math.round(x.gram))}</span><span><small>PKR per tola</small>Rs ${num(Math.round(x.tola))}</span><em class="${cls(x.dp)}">${arrow(x.dp)} ${pct(x.dp)}</em></div>`;
  return row('Gold', g) + row('Silver', s) + `<div class="sprn">USD/PKR ${num(d.usdpkr)} · gold ÷ silver ${(g.usd / s.usd).toFixed(1)} · ${esc(d.source || 'world spot price')}${d.updatedAt ? ' · ' + new Date(d.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</div>`;
}
function spotStripHtml() {
  const g = mpSpot('gold', 'GOLD'), s = mpSpot('silver', 'SILVER'); if (!g || !s) return '<div class="spotstrip"><div class="spc"><span class="lbl">Loading gold and silver spot prices…</span></div></div>';
  const c = (n, x, col) => `<div class="spc"><div class="spc-h"><i style="background:${col}"></i><b>${n}</b><span class="${cls(x.dp)}">${arrow(x.dp)} ${pct(x.dp)}</span></div><div class="spc-v">${mpUsd(x.usd)}<small>/oz</small></div><div class="spc-p">Rs ${num(Math.round(x.tola))}<small>/tola</small></div><div class="spc-p">Rs ${num(Math.round(x.gram))}<small>/gram</small></div></div>`;
  return `<div class="spotstrip" aria-label="Gold and silver spot prices">${c('Gold', g, COL.gold)}${c('Silver', s, COL.silver)}</div>`;
}
setInterval(() => { if (mpIsMetalsCtx() && typeof showIndex === 'function') { showIndex(); const p = document.getElementById('kxPanel'); if (p && !p.hidden) p.innerHTML = spotPanel(); } }, 4000);

// ---------- Zakat tab for a commodities portfolio: nisab check for gold and silver ----------
function metalZakat(pf) {
  const st = stats(pf), by = sym => st.hs.find(h => h.sym === sym && h.qty > 0), LIM = { GOLD: NISAB_GOLD_G, SILVER: NISAB_SILVER_G }, T = { GOLD: '7.5 tola', SILVER: '52.5 tola' };
  const card = sym => { const h = by(sym), name = METAL_DEF[sym].name, q = h ? h.qty : 0, ok = q >= LIM[sym], val = h ? h.value : 0, due = ok ? val * 0.025 : 0, p = Math.min(100, q / LIM[sym] * 100);
    return `<div class="card mpcard zkc" style="margin:0"><div class="mt-h"><b class="zkn">${avatar(sym)} ${name}</b><span class="tb ${ok ? 'up' : 'mut'}">${q ? (ok ? 'Above nisab' : 'Below nisab') : 'None held'}</span></div>
      <div class="zkv">${q ? gTxt(q) : '0 g'}<small>${q ? tolaTxt(q) : ''}</small></div><div class="albar zkbar"><i style="width:${p.toFixed(1)}%;background:${ok ? 'var(--up)' : 'var(--mut)'}"></i></div>
      <div class="lbl">Nisab: ${LIM[sym]} g (${T[sym]}) of pure ${name.toLowerCase()} · you hold ${p.toFixed(0)}% of it</div>
      <div class="zkd">${ok ? `<span>Zakat due, 2.5%</span><b>${fmt(due)}</b><small>or ${gTxt(q * 0.025)} of ${name.toLowerCase()} in kind</small>` : q ? '<span>Nothing due on this metal alone</span>' : '<span>Nothing held</span>'}</div></div>`; };
  return `<div class="mpzk">${mpAnh('Zakat on gold and silver', 'Zakat is 2.5% of the value once you hold at least the nisab, for one full lunar year')}<div class="grid maingrid2">${card('GOLD')}${card('SILVER')}</div>
    <div class="card" style="margin-top:12px"><b>Before you decide</b><ul class="lbl mlist"><li>The nisab is measured in pure metal, so jewellery of lower purity counts only for its pure weight (Total weight × karat ÷ 24).</li><li>The year starts the day you first held at least the nisab and the weight must stay at or above it.</li><li>Many scholars add gold, silver, cash and business assets together, and some count gold against the silver nisab. If you hold other wealth, the full calculator counts everything together: <a href="#/zakat">open the Zakat calculator</a>. Scholars differ, so confirm with yours.</li></ul></div></div>`;
}
