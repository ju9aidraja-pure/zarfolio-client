// Watchlist page: stocks you are tracking, with a buy target, notes, "since added" change, 52-week position and a one-month trend.
// Data: S.watch (symbols, as before) + S.watchMeta[symbol] = { added, px, target, note }. Loaded before app.js; uses app.js helpers at call time.

let wlSort = 'added', wlFilter = 'all';
const watchMeta = s => { S.watchMeta = S.watchMeta || {}; return S.watchMeta[s] || (S.watchMeta[s] = { added: null, px: null, target: null, note: '' }); };
function watchAdd(sym) { wlEnsure(); if (!sym || S.watch.includes(sym)) return; S.watch.push(sym); S.watchMeta = S.watchMeta || {}; const st = stock(sym); S.watchMeta[sym] = { added: today(), px: st.p > 0 ? st.p : null, target: null, note: '' }; save(); }
function watchRemove(sym) { const a = wlEnsure(); a.syms = a.syms.filter(x => x !== sym); S.watch = a.syms; if (S.watchMeta && !wlInAny(sym)) delete S.watchMeta[sym]; save(); }
const heldQtyAll = sym => S.portfolios.reduce((q, p) => q + (heldOf(p, sym) || { qty: 0 }).qty, 0);

function wlRow(sym) {
  const st = stock(sym), m = watchMeta(sym), day = st.pc > 0 ? (st.p - st.pc) / st.pc * 100 : null, since = m.px > 0 && st.p > 0 ? (st.p / m.px - 1) * 100 : null, w = (typeof STATS52 !== 'undefined' && STATS52[sym]) || null,
    pos = w && w[1] > w[0] ? Math.max(0, Math.min(100, (st.p - w[0]) / (w[1] - w[0]) * 100)) : null, tgt = null, toTgt = tgt && st.p > 0 ? (st.p / tgt - 1) * 100 : null;
  return { sym, st, m, day, since, w, pos, tgt, toTgt, zone: tgt != null && st.p > 0 && st.p <= tgt, held: heldQtyAll(sym) };
}
const wlUpside = r => { const f = (FCALL.map || {})[r.sym]; return f && f.t && r.st.p > 0 ? f.t / r.st.p - 1 : -1e9; };
const wlTargetText = r => r.tgt == null ? '<span class="lbl">no target set</span>' : r.zone ? `<span class="wlzone">In buy zone</span> <small>${Math.abs(r.toTgt).toFixed(1)}% below target</small>` : `<small>${r.toTgt.toFixed(1)}% above target</small>`;

function viewWatchlist() {
  wlEnsure();
  const all = S.watch.map(wlRow), shown = all.filter({
    all: () => true, zone: r => r.zone, held: r => r.held > 0, notheld: r => !r.held, shariah: r => r.st.shariah, up: r => r.day > 0, down: r => r.day < 0 }[wlFilter] || (() => true));
  const sorters = { added: () => 0, day: (a, b) => (b.day ?? -1e9) - (a.day ?? -1e9), since: (a, b) => (b.since ?? -1e9) - (a.since ?? -1e9), target: (a, b) => Math.abs(a.toTgt ?? 1e9) - Math.abs(b.toTgt ?? 1e9), pe: (a, b) => (a.st.pe > 0 ? a.st.pe : 1e9) - (b.st.pe > 0 ? b.st.pe : 1e9), yield: (a, b) => (b.st.dy || 0) - (a.st.dy || 0), upside: (a, b) => wlUpside(b) - wlUpside(a), ticker: (a, b) => a.sym.localeCompare(b.sym) };
  shown.sort(sorters[wlSort] || sorters.added);
  const avgDay = all.filter(r => r.day != null).length ? all.reduce((s, r) => s + (r.day || 0), 0) / all.filter(r => r.day != null).length : null, zones = all.filter(r => r.zone), best = all.filter(r => r.since != null).sort((a, b) => b.since - a.since)[0];
  const chips = [['all', 'All', all.length], ['held', 'I hold', all.filter(r => r.held > 0).length], ['notheld', 'Not held', all.filter(r => !r.held).length], ['shariah', 'Shariah', all.filter(r => r.st.shariah).length], ['up', 'Up today', all.filter(r => r.day > 0).length], ['down', 'Down today', all.filter(r => r.day < 0).length]];
  const tile = (l, v, s, c = '') => `<div class="card"><div class="lbl">${l}</div><div class="val ${c}">${v}</div><small class="lbl">${s}</small></div>`;
  const suggestions = STOCKS.filter(s => s.kse && s.p > 0 && !S.watch.includes(s.s)).sort((a, b) => (b.mcap || 0) - (a.mcap || 0)).slice(0, 8);
  setTimeout(bindWatchlist); fcAllLoad(() => { if ((location.hash || '').startsWith('#/watchlist') && document.querySelector('.wltbl, .m-wls')) render(); });
  if (isM()) return mWatchHtml({ all, shown, chips, suggestions });
  return `${wlHeadHtml(all)}${all.length ? '' : wlEmptyHtml()}
    ${all.length ? `<div class="grid kpis wlsum">${tile('Tracking', all.length, `${all.filter(r => r.held > 0).length} you already hold`)}${tile('Today (average)', avgDay == null ? '—' : `${arrow(avgDay)} ${pct(avgDay)}`, 'across the list', avgDay == null ? '' : cls(avgDay))}${tile('Best since added', best ? `${best.sym} ${best.since >= 0 ? '+' : '−'}${Math.abs(best.since).toFixed(1)}%` : '—', best ? `added ${annShort(best.m.added)}` : 'adds as you track', best ? cls(best.since) : '')}</div>
    <div class="row wrap" style="gap:10px;margin:14px 0 8px"><div class="pill wlchips" role="group" aria-label="Filter watchlist" style="flex-wrap:wrap">${chips.filter(c => c[0] === 'all' || c[2]).map(([k, l, n]) => `<button data-wlf="${k}" class="${k === wlFilter ? 'on' : ''}">${l} <span class="lbl">${n}</span></button>`).join('')}</div>
      <label class="lbl" style="margin-left:auto">Sort <select id="wlsort">${[['added', 'Order added'], ['day', 'Today’s change'], ['since', 'Change since added'], ['pe', 'Lowest P/E'], ['yield', 'Highest dividend yield'], ['upside', 'Biggest analyst upside'], ['ticker', 'Ticker A–Z']].map(([k, l]) => `<option value="${k}" ${k === wlSort ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="scroll"><table class="wltbl"><tr><th>Company</th><th title="Zarfolio score out of 100: valuation, earnings quality, momentum, risk, income and liquidity">Score</th><th>Price</th><th>Analyst target</th><th>Today</th><th>Since added</th><th class="hm">1 month</th><th class="hm">52-week range</th><th class="hm">P/E · yield</th><th></th></tr>
    ${shown.map(r => `<tr data-wr="${esc(r.sym)}" class="${r.zone ? 'zone' : ''}"><td><a class="symcell" href="#/stock/${encodeURIComponent(r.sym)}">${avatar(r.sym)}<span><b class="wlsy">${esc(r.sym)}${shBadge(r.st)}${xdBadge(r.st)}</b><small>${esc(r.st.n || '')}</small></span></a>${r.held > 0 ? `<span class="wlheld">holding ${r.held.toLocaleString()}</span>` : ''}<label class="wlnote"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg><input class="wln" data-wln="${esc(r.sym)}" type="text" maxlength="120" placeholder="Add a note…" value="${esc(r.m.note || '')}" aria-label="Note for ${esc(r.sym)}"></label></td>
      <td class="wsc"><button type="button" class="schip mut" data-wscore="${esc(r.sym)}">…</button></td><td><b>${r.st.p > 0 ? 'Rs ' + num(r.st.p) : '—'}</b></td><td>${fcShort((FCALL.map || {})[r.sym], r.st.p)}</td><td class="${r.day == null ? '' : cls(r.day)}">${r.day == null ? '—' : `${arrow(r.day)} ${pct(r.day)}`}</td><td class="${r.since == null ? '' : cls(r.since)}">${r.since == null ? '—' : `${r.since >= 0 ? '+' : '−'}${Math.abs(r.since).toFixed(1)}%`}${r.m.added ? `<small class="wlsub">since ${shortDay(r.m.added)}</small>` : ''}</td>
      <td class="hm"><span class="wlsp" data-sp="${esc(r.sym)}"></span></td><td class="hm">${r.w ? `<div class="wlrng"><small>${num(r.w[0])}</small><span class="rbar"><i style="left:${r.pos.toFixed(0)}%"></i></span><small>${num(r.w[1])}</small></div>` : '—'}</td><td class="hm">${r.st.pe > 0 ? r.st.pe.toFixed(1) : '—'} <span class="lbl">·</span> ${r.st.dy ? r.st.dy.toFixed(2) + '%' : '—'}</td>
      <td style="white-space:nowrap"><button class="sm" data-wlbuy="${esc(r.sym)}">Buy</button> <button class="sm ghost" data-wlrm="${esc(r.sym)}" title="Remove from watchlist" aria-label="Remove ${esc(r.sym)} from watchlist">✕</button></td></tr>`).join('') || `<tr><td colspan="10" class="empty">Nothing matches this filter.</td></tr>`}</table></div>` : ''}`;
}

function bindWatchlist() {
  fillWatchScores();
  document.querySelectorAll('[data-wlf]').forEach(b => b.onclick = () => { wlFilter = b.dataset.wlf; render(); }); const so = $('#wlsort'); if (so) so.onchange = () => { wlSort = so.value; render(); };
  document.querySelectorAll('[data-wlrm]').forEach(b => b.onclick = () => { watchRemove(b.dataset.wlrm); render(); });
  document.querySelectorAll('[data-wlbuy]').forEach(b => b.onclick = () => { buyInPortfolio(b.dataset.wlbuy); });
  document.querySelectorAll('[data-wlt]').forEach(i => i.onchange = () => { const m = watchMeta(i.dataset.wlt); m.target = +i.value > 0 ? +i.value : null; save(); const r = wlRow(i.dataset.wlt), tr = document.querySelector(`[data-wr="${CSS.escape(r.sym)}"]`); if (tr) { tr.classList.toggle('zone', r.zone); tr.querySelector('.wlti').innerHTML = wlTargetText(r); } });
  document.querySelectorAll('[data-wln]').forEach(i => i.onchange = () => { watchMeta(i.dataset.wln).note = i.value.trim(); save(); });
  document.querySelectorAll('.wlsp[data-sp]').forEach(async el => { try { const d = await histFrom(el.dataset.sp, '1M'), pts = (d.points || []).map(p => [p[0], p[1]]); if (pts.length > 1) el.innerHTML = spark(pts, pts.at(-1)[1] >= pts[0][1]); } catch (e) { } });
}

// ---------- several watchlists + the "Add assets" popup ----------
// S.watchlists = [{ id, name, syms }]; S.wlActive = id of the list on screen; S.watch always points at the active list's symbols, so the stars everywhere else keep working.
function wlEnsure() {
  if (!Array.isArray(S.watchlists) || !S.watchlists.length) { S.watchlists = [{ id: 'wl1', name: 'My watchlist', syms: Array.isArray(S.watch) ? S.watch : [] }]; S.wlActive = 'wl1'; }
  const a = S.watchlists.find(x => x.id === S.wlActive) || S.watchlists[0]; S.wlActive = a.id; S.watch = a.syms; return a;
}
const wlInAny = sym => (S.watchlists || []).some(l => l.syms.includes(sym));
const wlCat = s => s.metal ? 'Commodity' : /etf|fund|reit/i.test((s.sec || '') + ' ' + (s.n || '')) ? 'Fund' : 'Stock';
function wlHeadHtml(all) {
  const a = wlEnsure();
  return `<div class="wlhead"><div class="wlbar" role="tablist" aria-label="Watchlists">${S.watchlists.map(l => `<button type="button" role="tab" aria-selected="${l.id === a.id}" class="wlt${l.id === a.id ? ' on' : ''}" data-wls="${esc(l.id)}">${esc(l.name)}<span class="lbl">${l.syms.length}</span></button>`).join('')}<button type="button" class="wlnew" data-wlnew>+ New watchlist</button></div>
    <div class="wltools"><div class="wltt"><h1>${esc(a.name)}</h1><div class="sub">${all.length} instrument${all.length === 1 ? '' : 's'} tracked</div></div><div class="wlbtns"><button type="button" class="wladd" data-wladd>+ Add asset</button><button type="button" class="ghost iconbtn" data-wlmenu aria-label="Rename or delete this watchlist" title="Rename or delete this watchlist">⋮</button></div></div></div>`;
}
const wlEmptyHtml = () => `<div class="card wlempty"><b>This watchlist is empty</b><div class="lbl">Add stocks, funds or commodities to follow their price, score and change since you added them.</div><button type="button" class="wladd" data-wladd>+ Add asset</button></div>`;

function wlNewSheet() {
  openForm(`<h2>New watchlist</h2><label class="lbl">Name<input id="f_name" type="text" maxlength="40" placeholder="e.g. Banks, Dividend ideas" autocomplete="off"></label>`, f => {
    const n = (f('name') || '').trim(); if (!n) return false; wlEnsure(); const id = 'wl' + Date.now().toString(36); S.watchlists.push({ id, name: n, syms: [] }); S.wlActive = id; wlFilter = 'all'; wlEnsure(); }, 'Create');
  setTimeout(() => { const i = $('#f_name'); if (i) i.focus(); });
}
function wlMenuSheet() {
  const a = wlEnsure();
  openForm(`<h2>${esc(a.name)}</h2><label class="lbl">Rename<input id="f_name" type="text" maxlength="40" value="${esc(a.name)}"></label>${S.watchlists.length > 1 ? `<label class="lbl" style="display:flex;gap:8px;align-items:center;margin-top:12px"><input id="f_del" type="checkbox" style="width:auto"> Delete this watchlist (${a.syms.length} instrument${a.syms.length === 1 ? '' : 's'} on it)</label>` : '<div class="lbl" style="margin-top:10px">You need at least one watchlist.</div>'}`, f => {
    if ($('#f_del') && $('#f_del').checked) { S.watchlists = S.watchlists.filter(l => l.id !== a.id); S.wlActive = S.watchlists[0].id; wlFilter = 'all'; wlEnsure(); return; }
    const n = (f('name') || '').trim(); if (!n) return false; a.name = n; }, 'Save');
}

let wlAddState = null;
function wlAddSheet() {
  const a = wlEnsure(), sh = $('#sheet'); sh.oninput = null; sh.onchange = null; sh.className = 'sheet wlm'; delete sh.dataset.prof;
  const pool = STOCKS.filter(s => s.p > 0).sort((x, y) => (y.kse ? 1 : 0) - (x.kse ? 1 : 0) || (y.mcap || 0) - (x.mcap || 0));
  wlAddState = { sel: new Set(a.syms), cat: '', q: '', pool };
  sh.innerHTML = `<div class="wlm-h"><h2>Add assets to watchlist</h2><button type="button" class="wlm-x" id="wlmX" aria-label="Close">✕</button></div>
    <div class="wlm-s"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="wlmQ" type="text" autocomplete="off" spellcheck="false" placeholder="Search by symbol or name" aria-label="Search assets"></div>
    <div class="wlm-c" role="group" aria-label="Asset type">${['Stock', 'Fund', 'Commodity'].map(c => `<button type="button" data-wlc="${c}">${c === 'Fund' ? 'Fund / ETF' : c}</button>`).join('')}</div>
    <div class="wlm-l" id="wlmL" role="listbox" aria-multiselectable="true"></div>
    <div class="wlm-f"><button type="button" class="ghost" id="wlmCancel">Cancel</button><button type="button" id="wlmApply">Apply</button></div>`;
  $('#modal').classList.remove('hidden'); wlAddDraw();
  $('#wlmX').onclick = $('#wlmCancel').onclick = closeForm;
  $('#wlmQ').oninput = e => { wlAddState.q = e.target.value; wlAddDraw(); };
  sh.querySelectorAll('[data-wlc]').forEach(b => b.onclick = () => { wlAddState.cat = wlAddState.cat === b.dataset.wlc ? '' : b.dataset.wlc; wlAddDraw(); });
  $('#wlmL').onclick = e => { const r = e.target.closest('[data-wlsym]'); if (!r) return; const s = r.dataset.wlsym; if (wlAddState.sel.has(s)) wlAddState.sel.delete(s); else wlAddState.sel.add(s); r.classList.toggle('on', wlAddState.sel.has(s)); r.setAttribute('aria-selected', wlAddState.sel.has(s)); wlAddCount(); };
  $('#wlmApply').onclick = () => { const cur = new Set(a.syms); wlAddState.sel.forEach(s => { if (!cur.has(s)) watchAdd(s); }); [...cur].forEach(s => { if (!wlAddState.sel.has(s)) watchRemove(s); }); closeForm(); render(); };
  setTimeout(() => { const i = $('#wlmQ'); if (i && !isM()) i.focus(); });
}
function wlAddCount() { const b = $('#wlmApply'); if (b) { const a = wlEnsure(), add = [...wlAddState.sel].filter(s => !a.syms.includes(s)).length, rm = a.syms.filter(s => !wlAddState.sel.has(s)).length; b.textContent = add || rm ? 'Apply' + (add ? ' · add ' + add : '') + (rm ? ' · remove ' + rm : '') : 'Apply'; } }
function wlAddDraw() {
  const st = wlAddState, box = $('#wlmL'); if (!box) return;
  let rows = st.q.trim() ? rankStocks(st.q, st.pool, 2000) : st.pool; if (st.cat) rows = rows.filter(s => wlCat(s) === st.cat);
  const total = rows.length; rows = rows.slice(0, 300);
  box.innerHTML = rows.map(s => `<div class="wlm-r${st.sel.has(s.s) ? ' on' : ''}" role="option" aria-selected="${st.sel.has(s.s)}" data-wlsym="${esc(s.s)}"><span class="wlm-k"></span><b>${esc(s.s)}</b><span class="wlm-n">${esc(s.n || '')}</span><span class="wlm-p">${s.p > 0 ? num(s.p) : ''}</span></div>`).join('') + (total > rows.length ? `<div class="wlm-more">Showing ${rows.length} of ${total}. Search to narrow it down.</div>` : '') || '<div class="wlm-more">Nothing matches.</div>';
  $('#sheet').querySelectorAll('[data-wlc]').forEach(b => b.classList.toggle('on', b.dataset.wlc === st.cat)); wlAddCount();
}

document.addEventListener('click', e => {
  const s = e.target.closest('[data-wls]'); if (s) { e.preventDefault(); wlEnsure(); S.wlActive = s.dataset.wls; wlFilter = 'all'; wlEnsure(); save(); render(); return; }
  if (e.target.closest('[data-wlnew]')) { e.preventDefault(); wlNewSheet(); return; }
  if (e.target.closest('[data-wladd]')) { e.preventDefault(); wlAddSheet(); return; }
  if (e.target.closest('[data-wlmenu]')) { e.preventDefault(); wlMenuSheet(); }
});
