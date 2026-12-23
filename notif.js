// ---------- Notification bell: dividends/EPS/bonus/book-closures/AGMs for your holdings + triggered price alerts, one inbox ----------
// Corporate actions reuse /api/actions/:sym (psx-data/build-corporate-actions.js), the same already-parsed, face-value-correct
// records the stock page's Announcements tab and Financials card use — so the dividend Rs/share and EPS shown here always
// agree with those pages. Price-alert hits reuse alerts.js's own S.alerts (the alert still toasts/pushes when it first
// fires; this bell is the standing inbox of everything recent, merged by time). Clicking a corporate-action row jumps to
// that stock's Announcements tab, scrolls to and flashes the exact announcement, and closes the panel.
const NOTIF_ICO = { close: '<path d="M6 6l12 12M18 6L6 18"/>', bell: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8z"/><path d="M10 20a2 2 0 0 0 4 0"/>', up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>' };
const notifIco = (k, s = 18) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NOTIF_ICO[k]}</svg>`;
let NOTIFS = null, notifOpen = false, notifBusy = false;
// every symbol with a current position in any stocks portfolio (metals, funds and other-assets never get exchange announcements)
function notifHeldSyms() {
  const set = new Set();
  (S.portfolios || []).filter(p => (p.kind || 'stocks') === 'stocks').forEach(p => holdings(p).forEach(h => { if (h.qty > 1e-9) set.add(h.sym); }));
  return set;
}
const NOTIF_WINDOW = 31 * 864e5; // the bell only ever holds the last 31 days — older announcements and alert hits age out
function notifLoad() {
  notifBusy = true; const held = [...notifHeldSyms()], cutoff = Date.now() - NOTIF_WINDOW;
  return Promise.all(held.map(sym => fetch('/api/actions/' + encodeURIComponent(sym)).then(r => r.ok ? r.json() : []).catch(() => [])
    .then(list => list.filter(e => Date.parse(e.date + 'T00:00') >= cutoff).slice(0, 3).map(e => ({ ...e, symbol: sym })))))
    .then(lists => { NOTIFS = lists.flat(); notifBusy = false; notifPaintBadge(); return NOTIFS; })
    .catch(() => { notifBusy = false; NOTIFS = NOTIFS || []; return NOTIFS; });
}
// one merged, time-sorted feed: each item is { ts (ms), type: 'corp'|'alert', ... }
function notifMerged() {
  const cutoff = Date.now() - NOTIF_WINDOW;
  const corp = (NOTIFS || []).map(e => ({ ts: Date.parse(e.date + 'T00:00') || 0, type: 'corp', e }));
  const hits = (typeof alList === 'function' ? alList() : []).filter(a => a.hit && a.hit.at >= cutoff).map(a => ({ ts: a.hit.at, type: 'alert', a }));
  return [...corp, ...hits].filter(it => it.ts >= cutoff).sort((x, y) => y.ts - x.ts).slice(0, 40);
}
const notifSeenMs = () => { const v = S.notifSeenAt; if (!v) return 0; return typeof v === 'number' ? v : Date.parse(v + 'T00:00') || 0; };
const notifUnseen = () => notifMerged().filter(it => it.ts > notifSeenMs()).length;
function notifPaintBadge() {
  const b = $('#notifTop'); if (!b) return; const n = notifUnseen(); let dot = b.querySelector('.notifdot');
  if (n > 0) { if (!dot) { dot = document.createElement('span'); dot.className = 'notifdot'; b.appendChild(dot); } dot.textContent = n > 9 ? '9+' : String(n); }
  else if (dot) dot.remove();
}
const notifAgo = ts => { if (!ts) return ''; const days = Math.floor((Date.now() - ts) / 864e5); return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 30 ? days + ' days ago' : shortDay(new Date(ts).toISOString().slice(0, 10)); };
// what this announcement is mainly about, for the headline label
const notifKindLabel = e => (e.dividends && e.dividends.some(d => !d.nil)) ? 'Dividend' : e.bonusPct ? 'Bonus issue' : e.rightPct ? 'Right issue' : e.agm ? (e.agmKind === 'EGM' ? 'Extraordinary meeting' : 'Annual general meeting') : e.period ? 'Financial result' : 'Notice';
// colour-coded fact chips: dividend (Rs/share), EPS (green/red by sign), bonus, right, book closure, AGM
function notifFactsHtml(e) {
  const chips = [];
  const divs = (e.dividends || []).filter(d => !d.nil);
  if (divs.length) { const rs = (e.perShare || e.perShareFV10 || []).reduce((a, b) => a + b, 0); chips.push(`<span class="nf nf-div">${esc(divs.map(d => d.pct + '%' + (d.tag ? ' ' + d.tag : '')).join(' + '))}${rs ? ' · Rs ' + rs.toFixed(2) : ''}</span>`); }
  if (e.bonusPct) chips.push(`<span class="nf nf-bonus">${e.bonusPct}% bonus</span>`);
  if (e.rightPct) chips.push(`<span class="nf nf-right">${e.rightPct}% right</span>`);
  if (e.eps != null) chips.push(`<span class="nf ${e.eps < 0 ? 'nf-dn' : 'nf-up'}">EPS Rs ${e.eps.toFixed(2)}</span>`);
  // dateIssue: the build flagged this announcement's own closure/meeting date as implausible (e.g. a parse that put it
  // years from its own announcement) — show that something was announced without stating a date neither format explains.
  if (e.bookFrom && !e.dateIssue) chips.push(`<span class="nf nf-mut">Book closure ${shortDay(e.bookFrom)}${e.bookTo && e.bookTo !== e.bookFrom ? ' – ' + shortDay(e.bookTo) : ''}</span>`);
  if (e.agm && !e.dateIssue) chips.push(`<span class="nf nf-mut">${e.agmKind === 'EGM' ? 'EGM' : 'AGM'} ${shortDay(e.agm)}</span>`);
  if (e.dateIssue) chips.push(`<span class="nf nf-mut" title="The closure or meeting date in this announcement didn't parse to a believable date">Date unclear</span>`);
  return chips.length ? `<span class="notiffacts">${chips.join('')}</span>` : '';
}
function notifCorpRowHtml(it) {
  const e = it.e;
  return `<a class="notifrow" href="#/stock/${encodeURIComponent(e.symbol)}" data-ann="${esc(e.date)}" data-sym="${esc(e.symbol)}">${avatar(e.symbol)}<span class="notifmain"><span class="notiftop"><b>${esc(e.symbol)}</b><span class="notifkind">${esc(notifKindLabel(e))}</span></span>${notifFactsHtml(e)}${e.period ? `<span class="notifperiod">${esc(e.period)}</span>` : ''}</span><span class="notifago">${notifAgo(it.ts)}</span></a>`;
}
function notifAlertRowHtml(it) {
  const a = it.a, above = a.dir === 'above';
  return `<a class="notifrow" href="#/stock/${encodeURIComponent(a.sym)}"><span class="notifalico ${above ? 'up' : 'dn'}">${notifIco(above ? 'up' : 'down', 16)}</span><span class="notifmain"><span class="notiftop"><b>${esc(a.sym)}</b><span class="notifkind">Price alert</span></span><small>${above ? 'Rose to' : 'Fell to'} ${alPx(a.hit.px)}</small><small class="notifwhen">Your alert was ${alPx(a.px)}</small></span><span class="notifago">${notifAgo(it.ts)}</span></a>`;
}
const notifRowHtml = it => it.type === 'alert' ? notifAlertRowHtml(it) : notifCorpRowHtml(it);
function notifListHtml() {
  if (notifBusy && NOTIFS == null) return '<div class="empty">Loading…</div>';
  const list = notifMerged();
  return list.length ? list.map(notifRowHtml).join('') : '<div class="empty">Nothing recent for your holdings or alerts.</div>';
}
function notifRepaint() { const l = document.querySelector('#notifWrap .notiflist'); if (l) l.innerHTML = notifListHtml(); }
function notifOpenPanel() {
  if (notifOpen) return; notifOpen = true;
  const wrap = document.createElement('div'); wrap.className = 'notifwrap'; wrap.id = 'notifWrap';
  wrap.innerHTML = `<div class="notifbd" id="notifBd"></div><aside class="notifpanel" role="dialog" aria-label="Notifications">
    <div class="notifhead"><b>Notifications</b><button type="button" class="ghost iconbtn" id="notifX" aria-label="Close">${notifIco('close', 16)}</button></div>
    <div class="notiflist">${notifListHtml()}</div></aside>`;
  document.body.appendChild(wrap); requestAnimationFrame(() => wrap.classList.add('in'));
  S.notifSeenAt = Date.now(); save(); notifPaintBadge();
  const close = () => { notifOpen = false; wrap.classList.remove('in'); document.removeEventListener('keydown', onEsc, true); setTimeout(() => wrap.remove(), 260); };
  const onEsc = ev => { if (ev.key === 'Escape') close(); };
  wrap.querySelector('#notifBd').onclick = close; wrap.querySelector('#notifX').onclick = close;
  wrap.querySelector('.notiflist').addEventListener('click', e => {
    const row = e.target.closest('.notifrow'); if (!row) return;
    if (row.dataset.ann) { // a corporate-action row: jump straight to that announcement on the stock's Announcements tab
      e.preventDefault(); annScrollTo = row.dataset.ann; coTab = 'announcements'; annFilter = 'all';
      const target = '#/stock/' + encodeURIComponent(row.dataset.sym);
      if (location.hash === target) render(); else location.hash = target;
    }
    close();
  });
  document.addEventListener('keydown', onEsc, true);
  notifLoad().then(notifRepaint);
}
const nt = $('#notifTop'); if (nt) nt.onclick = e => { e.stopPropagation(); notifOpenPanel(); };
notifLoad();
