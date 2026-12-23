// ---------- Price alerts: pick a stock (with its live price), set a level above or below, and see every alert like a watchlist ----------
// Alert: { id, sym, dir: 'above' | 'below', px, base (price when created), created, paused?, hit?: { at, px } }. Levels are checked on every price refresh while Zarfolio is open.
let alFilter = 'active';
const AL_ICO = {
  bell: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8z"/><path d="M10 20a2 2 0 0 0 4 0"/>', pause: '<path d="M8 5v14M16 5v14"/>', play: '<path d="M7 4l13 8-13 8z"/>',
  bin: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3"/>', plus: '<path d="M12 5v14M5 12h14"/>', up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>', back: '<path d="M15 6l-6 6 6 6"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>' };
const alIco = (k, s = 18) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${AL_ICO[k]}</svg>`;
function alList() {
  S.alerts = S.alerts || [];
  S.alerts.forEach(a => { if (!a.id) { a.id = uid(); a.dir = a.dir || 'above'; a.created = a.created || Date.now(); if (a.base == null) { const s = stock(a.sym); a.base = s && s.p > 0 ? s.p : null; } } });
  return S.alerts;
}
const alState = a => a.hit ? 'hit' : a.paused ? 'paused' : 'on';
const alDay = s => s && s.pc > 0 ? (s.p - s.pc) / s.pc * 100 : null;
const alPx = n => 'Rs ' + Number(n).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const alDate = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function alProgress(a, s) { if (a.hit) return 100; if (a.base == null || !(s.p > 0) || a.base === a.px) return 0; return Math.max(0, Math.min(100, (s.p - a.base) / (a.px - a.base) * 100)); }
function alRowHtml(a) {
  const s = stock(a.sym), st = alState(a), day = alDay(s), away = s.p > 0 ? (a.px - s.p) / s.p * 100 : null, above = a.dir === 'above';
  const sub = a.hit ? `Reached ${alDate(a.hit.at)} at ${alPx(a.hit.px)}` : away == null ? 'Waiting for a price' : `${Math.abs(away).toFixed(1)}% ${above ? 'above' : 'below'} the current price`;
  const chip = { on: 'Active', paused: 'Paused', hit: 'Triggered' }[st];
  return `<div class="card alrow ${st}" data-al="${esc(a.id)}">
    <a class="symcell alsym" href="#/stock/${encodeURIComponent(a.sym)}">${avatar(a.sym)}<span><b>${esc(a.sym)}${typeof shBadge === 'function' ? shBadge(s) : ''}</b><small>${esc(s.n || '')}</small></span></a>
    <div class="alpx"><small class="lbl">Price now</small><b>${s.p > 0 ? alPx(s.p) : '—'}</b>${day == null ? '' : `<span class="aldy ${cls(day)}">${arrow(day)} ${pct(day)}</span>`}</div>
    <div class="alcond"><span class="alwhen ${above ? 'up' : 'dn'}">${alIco(above ? 'up' : 'down', 15)}${above ? 'Rises to' : 'Falls to'} <b>${alPx(a.px)}</b></span><small>${sub}</small><div class="albar ${above ? 'up' : 'dn'}"><i style="width:${alProgress(a, s).toFixed(0)}%"></i></div></div>
    <div class="alact"><span class="alchip ${st}">${chip}</span>${a.hit ? `<button type="button" class="alib" data-alre="${esc(a.id)}" title="Set it again" aria-label="Set alert again">${alIco('bell')}</button>` : `<button type="button" class="alib" data-alpause="${esc(a.id)}" title="${a.paused ? 'Resume' : 'Pause'}" aria-label="${a.paused ? 'Resume' : 'Pause'} alert">${alIco(a.paused ? 'play' : 'pause', 16)}</button>`}<button type="button" class="alib dn" data-aldel="${esc(a.id)}" title="Delete" aria-label="Delete alert">${alIco('bin', 16)}</button></div>
  </div>`;
}
function alertsView() {
  const list = alList(), act = list.filter(a => !a.hit), hit = list.filter(a => a.hit);
  const shown = (alFilter === 'hit' ? hit : alFilter === 'all' ? list : act).slice().sort((a, b) => (b.hit ? b.hit.at : b.created) - (a.hit ? a.hit.at : a.created));
  const chips = [['active', 'Active', act.length], ['hit', 'Triggered', hit.length], ['all', 'All', list.length]];
  return `<a href="#/settings" class="sub alback">${alIco('back', 16)} Settings</a>
  <div class="alhead"><div><h1>Alerts</h1><div class="lbl">Get told when a stock reaches your price. Levels are checked every time prices refresh while Zarfolio is open.</div></div><button type="button" class="alnew" data-alnew>${alIco('plus', 16)} New alert</button></div>
  ${list.length ? `<div class="pill alchips" role="group" aria-label="Filter alerts">${chips.map(([k, l, n]) => `<button type="button" data-alf="${k}" class="${k === alFilter ? 'on' : ''}">${l} <span class="lbl">${n}</span></button>`).join('')}</div>` : ''}
  ${shown.length ? `<div class="allist">${shown.map(alRowHtml).join('')}</div>` : `<div class="card alempty"><span class="alempty-i">${alIco('bell', 26)}</span><b>${list.length ? (alFilter === 'hit' ? 'Nothing has triggered yet' : 'No active alerts') : 'No price alerts yet'}</b><div class="lbl">${list.length ? 'Alerts you create will show here.' : 'Pick a stock, choose a price above or below today’s, and Zarfolio will tell you when it gets there.'}</div><button type="button" class="alnew" data-alnew>${alIco('plus', 16)} Create an alert</button></div>`}`;
}
// ---- create popup: search every stock with its price, then set the level ----
function alertForm(sym, dir) {
  const sh = $('#sheet'); sh.oninput = null; sh.onchange = null; sh.className = 'sheet pfsheet alsheet'; delete sh.dataset.prof; $('#modal').classList.remove('hidden');
  const pool = () => STOCKS.filter(s => s.p > 0 && !s.metal);
  const pick = () => {
    sh.innerHTML = `<div class="alf-t"><b>New alert</b><button type="button" class="alib" id="alX" aria-label="Close">✕</button></div>
      <div class="symbox"><input id="alq" type="text" autocomplete="off" spellcheck="false" placeholder="Search a stock or company" aria-label="Search stocks"></div><div class="alpick" id="alpick" role="listbox"></div>`;
    const q = $('#alq'), box = $('#alpick');
    const draw = () => { const v = q.value.trim(), hits = (v ? rankStocks(v, pool(), 5000) : [...pool()].sort((a, b) => (b.kse ? 1 : 0) - (a.kse ? 1 : 0) || (b.mcap || 0) - (a.mcap || 0)));
      box.innerHTML = hits.length ? hits.map(s => { const d = alDay(s); return `<button type="button" class="alopt" role="option" data-sym="${esc(s.s)}">${avatar(s.s)}<span class="so-id"><b>${esc(s.s)}</b><small>${esc(s.n || '')}</small></span><span class="so-px"><b>${alPx(s.p)}</b>${d == null ? '' : `<small class="${cls(d)}">${arrow(d)} ${pct(d)}</small>`}</span></button>`; }).join('') : '<div class="symnone">No matching company.</div>'; };
    q.oninput = draw; draw(); $('#alX').onclick = closeForm; box.onclick = e => { const o = e.target.closest('[data-sym]'); if (o) level(o.dataset.sym); }; setTimeout(() => q.focus(), 50);
  };
  const level = (sy, d0) => {
    const s = stock(sy), day = alDay(s); let dirv = d0 || 'above';
    const quick = () => (dirv === 'above' ? [2, 5, 10, 20] : [-2, -5, -10, -20]).map(p => `<button type="button" class="alq" data-q="${p}">${p > 0 ? '+' : '−'}${Math.abs(p)}%</button>`).join('');
    sh.innerHTML = `<div class="alf-t"><button type="button" class="alib" id="alBack" aria-label="Choose another stock">${alIco('back', 18)}</button><b>New alert</b><button type="button" class="alib" id="alX" aria-label="Close">✕</button></div>
      <div class="alsel">${avatar(sy, 'lg')}<span class="so-id"><b>${esc(sy)}</b><small>${esc(s.n || '')}</small></span><span class="alsel-px"><b>${alPx(s.p)}</b>${day == null ? '' : `<small class="${cls(day)}">${arrow(day)} ${pct(day)} today</small>`}</span></div>
      <div class="seg alseg" role="group" aria-label="Alert when the price"><button type="button" data-d="above" class="${dirv === 'above' ? 'on' : ''}">${alIco('up', 16)} Rises to</button><button type="button" data-d="below" class="${dirv === 'below' ? 'on' : ''}">${alIco('down', 16)} Falls to</button></div>
      <label class="pf-field"><span>Target price (Rs)</span><input id="alPx" type="number" inputmode="decimal" step="any" min="0" placeholder="${(s.p * (dirv === 'above' ? 1.05 : 0.95)).toFixed(2)}"></label>
      <div class="alqs" id="alqs">${quick()}</div><div class="alhint" id="alHint"></div>
      <button type="button" class="pf-main" id="alGo" disabled>Create alert</button>`;
    const inp = $('#alPx'), hint = $('#alHint'), go = $('#alGo');
    const check = () => { const v = +inp.value; if (!v) { hint.textContent = ''; hint.className = 'alhint'; go.disabled = true; return; } const away = (v - s.p) / s.p * 100, ok = dirv === 'above' ? v > s.p : v < s.p;
      hint.className = 'alhint ' + (ok ? 'ok' : 'bad'); hint.textContent = ok ? `${Math.abs(away).toFixed(1)}% ${dirv === 'above' ? 'above' : 'below'} the current price` : dirv === 'above' ? 'Choose a price higher than the current price.' : 'Choose a price lower than the current price.'; go.disabled = !ok; };
    inp.oninput = check;
    $('#alqs').onclick = e => { const b = e.target.closest('[data-q]'); if (!b) return; inp.value = (s.p * (1 + +b.dataset.q / 100)).toFixed(2); check(); };
    sh.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { dirv = b.dataset.d; sh.querySelectorAll('[data-d]').forEach(x => x.classList.toggle('on', x === b)); $('#alqs').innerHTML = quick(); inp.placeholder = (s.p * (dirv === 'above' ? 1.05 : 0.95)).toFixed(2); check(); });
    $('#alBack').onclick = pick; $('#alX').onclick = closeForm;
    go.onclick = () => { const v = +inp.value; if (!v) return; alList().push({ id: uid(), sym: sy, dir: dirv, px: +v.toFixed(2), base: s.p, created: Date.now() }); save(); try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { } closeForm(); alFilter = 'active'; render(); };
    setTimeout(() => inp.focus(), 50);
  };
  if (sym) level(sym, dir); else pick();
}
// ---- checking: runs after every price refresh ----
function alToast(a, s) {
  const t = document.createElement('a'); t.className = 'altoast'; t.href = '#/alerts'; t.setAttribute('role', 'status');
  t.innerHTML = `<span class="altoast-i">${alIco('bell', 18)}</span><span><b>${esc(a.sym)} ${a.dir === 'above' ? 'rose to' : 'fell to'} ${alPx(s.p)}</b><small>Your alert was ${alPx(a.px)}</small></span>`;
  document.body.appendChild(t); setTimeout(() => t.classList.add('in'), 20); setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 400); }, 9000);
}
function checkAlerts() {
  const list = alList(); let changed = false;
  list.forEach(a => { if (a.hit || a.paused) return; const s = stock(a.sym); if (!(s.p > 0)) return; if (a.dir === 'above' ? s.p >= a.px : s.p <= a.px) {
    a.hit = { at: Date.now(), px: s.p }; changed = true; alToast(a, s);
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification(`${a.sym} ${a.dir === 'above' ? 'rose to' : 'fell to'} ${alPx(s.p)}`, { body: `Your alert was ${alPx(a.px)}`, tag: 'zf-' + a.id }); } catch (e) { } } });
  if (changed) { save(); if (typeof notifPaintBadge === 'function') notifPaintBadge(); if (location.hash.split('/')[1] === 'alerts' && !document.querySelector('#modal:not(.hidden)')) render(); }
}
const alActiveCount = () => alList().filter(a => !a.hit && !a.paused).length;
document.addEventListener('click', e => {
  const t = e.target; let el;
  if ((el = t.closest('[data-alnew]'))) { e.preventDefault(); alertForm(); }
  else if ((el = t.closest('[data-alf]'))) { e.preventDefault(); alFilter = el.dataset.alf; render(); }
  else if ((el = t.closest('[data-alpause]'))) { e.preventDefault(); const a = alList().find(x => x.id === el.dataset.alpause); if (a) { a.paused = !a.paused; save(); render(); } }
  else if ((el = t.closest('[data-aldel]'))) { e.preventDefault(); const i = alList().findIndex(x => x.id === el.dataset.aldel); if (i >= 0) askConfirm({ title: 'Delete this alert?', ok: 'Delete alert' }).then(ok => { if (ok) { const j = alList().findIndex(x => x.id === el.dataset.aldel); if (j >= 0) { S.alerts.splice(j, 1); save(); render(); } } }); }
  else if ((el = t.closest('[data-alre]'))) { e.preventDefault(); const a = alList().find(x => x.id === el.dataset.alre); if (a) alertForm(a.sym, a.dir); }
});
