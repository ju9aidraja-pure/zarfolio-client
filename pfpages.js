// ---------- profile and portfolio pictures: chosen in Settings, shrunk on this device, saved with the account ----------
const avOk = o => !!o && typeof o.avatar === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(o.avatar);
const avInit = nm => esc(String(nm || '').split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase());
const avSpan = (o, nm, cls = '') => avOk(o) ? `<span class="pfinit has ${cls}" style="background-image:url('${o.avatar}')" role="img" aria-label="${esc(nm)}"></span>` : `<span class="pfinit ${cls}">${avInit(nm)}</span>`;
const PK_ICO = { c: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l2.5-6h13L21 17z"/><path d="M8 11l1.5-5h5L16 11"/></svg>', s: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l5-6 4 4 8-9"/><path d="M15 6h5v5"/></svg>', f: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/></svg>' };
const PK_LABEL = { c: 'Commodities', s: 'Stocks', f: 'Mutual Funds' }, PK_TITLE = { c: 'Commodities portfolio (gold and silver)', s: 'Stocks portfolio (PSX shares)', f: 'Mutual funds portfolio' };
const pfKind = (p, full = true) => { const k = p && p.kind === 'metals' ? 'c' : p && p.kind === 'funds' ? 'f' : 's'; return `<span class="pkt ${k}${full ? '' : ' i'}" title="${PK_TITLE[k]}">${PK_ICO[k]}${full ? PK_LABEL[k] : ''}</span>`; };
const avTarget = key => key === 'me' ? S : getPf(key);
const avRow = (key, nm, sub) => { const o = avTarget(key); return `<div class="avrow">${avSpan(o, nm, 'avbig')}<span class="avtx"><b>${esc(nm)}</b><small>${esc(sub)}</small></span><button type="button" class="sm ghost" data-avset="${key}">${avOk(o) ? 'Change' : 'Upload'}</button>${avOk(o) ? `<button type="button" class="sm ghost" data-avrm="${key}">Remove</button>` : ''}</div>`; };
const avName = () => { const u = typeof CLOUD !== 'undefined' && CLOUD.user, mine = String(S.name || '').trim(); return mine || (u ? (u.displayName || (u.email || '').split('@')[0] || 'You') : (typeof userName === 'function' ? userName() : 'You')); };
const PR_EDIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
function profileRow() {
  const u = typeof CLOUD !== 'undefined' && CLOUD.user, cloud = typeof cloudOn === 'function' && cloudOn(), nm = avName(), sub = u ? esc(u.email || '') + ' · <span id="syncState">' + esc((CLOUD && CLOUD.status) || 'Synced') + '</span>' : (cloud ? 'Not signed in' : 'Saved on this device only');
  return `<button type="button" class="card profrow" data-profopen="me" aria-label="Edit profile">${avSpan(S, nm, 'avbig')}<span class="pc-id"><b>${esc(nm)}</b><small>${sub}</small></span><span class="pr-edit">${PR_EDIT}</span></button>`;
}
const pfProfileRow = pf => `<button type="button" class="card setcard profrow" data-profopen="${pf.id}" aria-label="Edit portfolio profile">${avSpan(pf, pf.name, 'avbig')}<span class="pc-id"><b>${esc(pf.name)}</b><small>${pf.kind === 'metals' ? 'Commodities portfolio' : 'Stocks portfolio'}</small></span><span class="pr-edit">${PR_EDIT}</span></button>`;
const PF_CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.2" r="3.4"/></svg>';
const PF_BIN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3"/></svg>';
function profSheetOpen(html, key) { const sh = $('#sheet'); sh.oninput = null; sh.onchange = null; sh.className = 'sheet pfsheet'; sh.dataset.prof = key; sh.innerHTML = html; $('#modal').classList.remove('hidden'); const c = $('#fcancel'); if (c) c.onclick = closeForm; }
// one popup layout for both: centred picture with a camera badge, one field, one main button, quiet actions underneath
function profSheetHtml(o) {
  return `<div class="pf-hero"><div class="pf-ph"><button type="button" class="pf-photo" data-avset="${o.key}" aria-label="${o.has ? 'Change' : 'Upload'} picture" title="${o.has ? 'Change' : 'Upload'} picture">${o.av}<span class="pf-cam">${PF_CAM}</span></button>${o.has ? `<button type="button" class="pf-trash" data-avrm="${o.key}" aria-label="Remove picture" title="Remove picture">${PF_BIN}</button>` : ''}</div>
    <b class="pf-nm">${esc(o.name)}</b><small class="pf-sub">${o.sub}</small></div>
  <label class="pf-field"><span>${o.label}</span><input id="${o.inputId}" value="${esc(o.value)}" maxlength="${o.max}" autocomplete="off" placeholder="${esc(o.ph)}"></label>
  <button type="button" class="pf-main" id="${o.saveId}" ${o.saveData || ''}>Save changes</button>
  <div class="pf-foot"><button type="button" class="pf-link" id="fcancel">Close</button>${o.extra || ''}</div>`;
}
function profileSheet() {
  const u = typeof CLOUD !== 'undefined' && CLOUD.user, nm = avName();
  profSheetOpen(profSheetHtml({ key: 'me', has: avOk(S), av: avSpan(S, nm, 'avhuge'), name: nm, sub: u ? esc(u.email || '') : 'Saved on this device only', label: 'Display name', inputId: 'pf_name', value: S.name || nm, max: 40, ph: 'Your name', saveId: 'pf_save'}), 'me');
}
function pfProfileSheet(id) {
  const pf = getPf(id); if (!pf) return;
  profSheetOpen(profSheetHtml({ key: pf.id, has: avOk(pf), av: avSpan(pf, pf.name, 'avhuge'), name: pf.name, sub: pf.kind === 'metals' ? 'Commodities portfolio' : 'Stocks portfolio', label: 'Portfolio name', inputId: 'pp_name', value: pf.name, max: 60, ph: 'Portfolio name', saveId: 'pp_save', saveData: 'data-pp="' + pf.id + '"' }), pf.id);
}
const profReopen = () => { const sh = $('#sheet'); if (!sh || !sh.dataset.prof || $('#modal').classList.contains('hidden')) return; if (sh.dataset.prof === 'me') profileSheet(); else pfProfileSheet(sh.dataset.prof); };
const viewProfile = () => { setTimeout(() => { location.replace('#/settings'); profileSheet(); }, 0); return ''; };
function saveMyName() { const el = $('#pf_name'); if (!el) return; const v = el.value.trim().replace(/\s+/g, ' ').slice(0, 40); if (!v) { el.focus(); return askInfo({ title: 'Enter a name', text: 'Please type a name first.' }); }
  S.name = v; try { const u = typeof CLOUD !== 'undefined' && CLOUD.user; if (u && u.updateProfile) u.updateProfile({ displayName: v }).catch(() => { }); } catch (e) { } save(); closeForm(); render(); }
function savePfName() { const b = $('#pp_save'), el = $('#pp_name'); if (!b || !el) return; const pf = getPf(b.dataset.pp), v = el.value.trim(); if (!pf) return; if (!v) { el.focus(); return askInfo({ title: 'Enter a name', text: 'Please type a name first.' }); } pf.name = v; save(); closeForm(); render(); }
document.addEventListener('click', e => { const o = e.target.closest('[data-profopen]'); if (o) { e.preventDefault(); if (o.dataset.profopen === 'me') profileSheet(); else pfProfileSheet(o.dataset.profopen); return; }
  if (e.target.closest('#pf_save')) { e.preventDefault(); saveMyName(); } else if (e.target.closest('#pp_save')) { e.preventDefault(); savePfName(); } });
document.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.target) return; if (e.target.id === 'pf_name') { e.preventDefault(); saveMyName(); } else if (e.target.id === 'pp_name') { e.preventDefault(); savePfName(); } });
function avPick(key) { let f = $('#avFile'); if (!f) { f = document.createElement('input'); f.type = 'file'; f.id = 'avFile'; f.accept = 'image/*'; f.hidden = true; document.body.appendChild(f); } f.onchange = () => { const file = f.files[0]; f.value = ''; if (file) avSave(key, file); }; f.click(); }
// a chosen photo opens a small editor: drag to move, slide or scroll to zoom, then it is cropped to a round picture (about 160 px)
function avSave(key, file) {
  const o = avTarget(key); if (!o) return; if (!/^image\//.test(file.type)) return askInfo({ title: 'Not a picture', text: 'Please choose a picture (JPG, PNG or WebP).' });
  const url = URL.createObjectURL(file), im = new Image(); im.onerror = () => { URL.revokeObjectURL(url); askInfo({ title: 'Picture not opened', text: 'That picture could not be opened.' }); };
  im.onload = () => { URL.revokeObjectURL(url); avCrop(key, im); };
  im.src = url;
}
function avCrop(key, im) {
  const V = 240, N = 160, sh = $('#sheet'); if (!sh) return; const st = { z: 1, ox: 0, oy: 0 };
  const base = Math.max(V / im.width, V / im.height), clamp = () => { const hw = im.width * base * st.z / 2, hh = im.height * base * st.z / 2; st.ox = Math.max(-(hw - V / 2), Math.min(hw - V / 2, st.ox)); st.oy = Math.max(-(hh - V / 2), Math.min(hh - V / 2, st.oy)); };
  sh.oninput = null; sh.onchange = null; sh.className = 'sheet pfsheet'; sh.dataset.prof = key; $('#modal').classList.remove('hidden');
  sh.innerHTML = `<div class="cr-wrap"><canvas id="crCv" width="${V}" height="${V}" aria-label="Drag to move the picture"></canvas></div>
    <div class="cr-zoom"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4M8.5 11h5"/></svg><input type="range" id="crZ" min="100" max="400" value="100" aria-label="Zoom"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4M8.5 11h5M11 8.5v5"/></svg></div>
    <div class="cr-hint">Drag to move, slide to zoom</div>
    <div class="row pc-save"><button type="button" class="ghost" id="crCancel">Cancel</button><button type="button" id="crOk">Use picture</button></div>`;
  const cv = $('#crCv'), g = cv.getContext('2d');
  const draw = (ctx, S2, ox, oy, size) => { const k = size / V; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size); const w = im.width * base * st.z * k, h = im.height * base * st.z * k; ctx.drawImage(im, size / 2 + ox * k - w / 2, size / 2 + oy * k - h / 2, w, h); };
  const paint = () => { clamp(); draw(g, null, st.ox, st.oy, V); g.save(); g.fillStyle = 'rgba(12,16,28,.55)'; g.beginPath(); g.rect(0, 0, V, V); g.arc(V / 2, V / 2, V / 2 - 6, 0, Math.PI * 2, true); g.fill('evenodd'); g.restore(); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; g.beginPath(); g.arc(V / 2, V / 2, V / 2 - 6, 0, Math.PI * 2); g.stroke(); };
  let drag = null; cv.style.touchAction = 'none';
  cv.onpointerdown = e => { drag = { x: e.clientX, y: e.clientY, ox: st.ox, oy: st.oy }; cv.setPointerCapture(e.pointerId); cv.classList.add('grab'); };
  cv.onpointermove = e => { if (!drag) return; const sc = V / cv.getBoundingClientRect().width; st.ox = drag.ox + (e.clientX - drag.x) * sc; st.oy = drag.oy + (e.clientY - drag.y) * sc; paint(); };
  cv.onpointerup = cv.onpointercancel = () => { drag = null; cv.classList.remove('grab'); };
  cv.onwheel = e => { e.preventDefault(); st.z = Math.max(1, Math.min(4, st.z * (e.deltaY < 0 ? 1.06 : 1 / 1.06))); $('#crZ').value = Math.round(st.z * 100); paint(); };
  $('#crZ').oninput = e => { st.z = e.target.value / 100; paint(); };
  $('#crCancel').onclick = () => profReopen();
  $('#crOk').onclick = () => { const o = avTarget(key); if (!o) return; const out = document.createElement('canvas'); out.width = out.height = N; draw(out.getContext('2d'), null, st.ox, st.oy, N); o.avatar = out.toDataURL('image/jpeg', 0.86); save(); render(); profReopen(); };
  paint();
}
document.addEventListener('click', e => { const a = e.target.closest('[data-avset]'), r = e.target.closest('[data-avrm]'); if (a) { e.preventDefault(); avPick(a.dataset.avset); } else if (r) { e.preventDefault(); const o = avTarget(r.dataset.avrm); if (o) { delete o.avatar; save(); render(); profReopen(); } } });

// Portfolio pages: the "all portfolios" list (#/portfolio), the sector > stock sunburst with a Today / Total switch, and the Diversification analytics tab.
// Loaded before app.js; uses app.js helpers (stats, fmt, pct, cls, arrow, esc, S, isM, big) at call time.

let sbMode = 'day', divBy = 'stock';

// ---------- all portfolios ----------
function viewPortfolios() {
  const r0 = v => Math.round(v).toLocaleString('en-US'), sg = v => (v < 0 ? '-' : '') + r0(Math.abs(v)), tr = (v, p) => `<span class="pfw-t ${cls(v)}">${v < 0 ? '↘' : '↗'} ${v < 0 ? '-' : '+'}${Math.abs(p).toFixed(2)}%</span>`;
  const card = p => { const s = stats(p), ini = p.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
    return `<a class="card pfw" href="#/portfolio/${p.id}" data-pfid="${p.id}" draggable="false"><span class="pfw-grip" aria-label="Drag to reorder" title="Drag to reorder">⋮⋮</span><div class="pfw-id"><span class="pfw-av${avOk(p) ? ' has' : ''}"${avOk(p) ? ` style="background-image:url('${p.avatar}')"` : ''}>${avOk(p) ? '' : esc(ini)}</span><b>${esc(p.name)}</b>${pfKind(p)}</div>
      <div class="pfw-c" title="Deposits into this portfolio, minus withdrawals — not the cost of what you still hold"><small>Net<span class="pfw-x"> invested</span></small><b>${r0(p.deposits)}</b></div><div class="pfw-c" title="What your current holdings are worth today — cash not included"><small>Market Value</small><b>${r0(s.value)}</b></div>
      <div class="pfw-c"><small>Today Return (%)</small><b>${sg(s.day)}</b>${tr(s.day, s.dayPct)}</div><div class="pfw-c" title="Unrealized gain/loss on what you currently hold — does not include money already taken off the table (realized gains, dividends)"><small>Unrealized P&amp;L (%)</small><b>${sg(s.pnl)}</b>${tr(s.pnl, s.pnlPct)}</div>
      <div class="pfw-c"><small>Payouts</small><b>${r0(s.divs)}</b></div><span class="pfw-go" aria-hidden="true">↗</span></a>`; };
  const grp = (k, t) => { const l = S.portfolios.filter(p => (p.kind === 'metals') === (k === 'c')); return l.length ? `<div class="pfgh">${t}</div><div class="pfws" data-grp="${k}">${l.map(card).join('')}</div>` : ''; };
  const cards = grp('s', 'Equities') + grp('c', 'Commodities');
  return `<div class="row wrap" style="margin-bottom:12px"><div><h1>Portfolios</h1><div class="sub">${S.portfolios.length} portfolio${S.portfolios.length === 1 ? '' : 's'}</div></div><a class="btn" href="#/create">+ New portfolio</a></div>
    ${cards || '<div class="empty">No portfolios yet. <a href="#/create">Create one</a></div>'}`;
}
function paintTopPf(page, id) { // every page's title lives in the top bar (desktop); the heading and its description are removed from the page body
  const e = $('#topPf'); if (!e) return; let name = '';
  if (!isM()) { const v = $('#view');
    if (page === 'home') name = 'Dashboard';
    else if (page === 'portfolio' && id) { const pf = getPf(id); name = pf ? pf.name : ''; }
    else if (page !== 'stock') { const h = v.querySelector('h1'); if (h && !h.closest('.card')) { name = h.textContent.trim(); const n = h.nextElementSibling; if (n && n.classList.contains('sub') && !n.querySelector('a,button')) n.remove(); h.remove(); } } }
  e.hidden = !name; if (name) e.innerHTML = `<i class="tpsep"></i><b>${esc(name)}</b>`;
}

function pfTabsHtml(pf) {
  const tabs = [['holdings', 'Holdings'], ['analytics', 'Analytics'], ...(pf.kind === 'metals' ? [] : [['realized', 'Realized']]), ...(pf.kind === 'metals' ? [['news', 'News']] : []), ['history', 'Trade history'], ...(pf.kind === 'metals' ? [] : [['dividends', 'Payouts']]), ['zakat', 'Zakat'], ...(pf.kind === 'metals' ? [] : [['cash', 'Cash'], ['deductions', 'Deductions']]), ...((pf.kind || 'stocks') === 'stocks' ? [['rebalance', 'Rebalance']] : []), ['settings', 'Settings']], link = [];
  return (pf.kind === 'metals' ? spotStripHtml() : '') + `<div class="tabs btntabs pftabs" role="tablist">${tabs.map(([k, l]) => `<a href="#" data-pt="${k}" role="tab" aria-selected="${k === pfTab}" class="btn sm ghost ${k === pfTab ? 'on' : ''}">${l}</a>`).join('')}${link.map(([h, l]) => `<a href="${h}" class="btn sm ghost">${l}</a>`).join('')}</div>`;
}

// one "+ Add" menu in place of the row of action buttons (same element ids, so the existing handlers keep working)
function pfAddMenu(pf) {
  const mt = pf.kind === 'metals', fn = pf.kind === 'funds', ICO = {
    add: '<path d="M12 5v14M5 12h14"/>', div: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M14.5 9.5c-.5-.8-1.4-1.2-2.5-1.2-1.4 0-2.5.7-2.5 1.7s1 1.5 2.5 1.8 2.5.8 2.5 1.8-1.1 1.7-2.5 1.7c-1.1 0-2-.4-2.5-1.2"/>',
    cash: '<path d="M7 8h11l-3-3M17 16H6l3 3"/>', bonus: '<path d="M12 3l2.6 5.4 5.9.8-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.2l5.9-.8z"/>',
    imp: '<path d="M12 4v11M8 11l4 4 4-4M5 20h14"/>', bk: '<path d="M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 7v5c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12v5c0 1.7 3.6 3 8 3s8-1.3 8-3v-5"/>', exp: '<path d="M12 16V5M8 9l4-4 4 4M5 20h14"/>', buy: '<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>', sell: '<path d="M12 20V8M7 13l5-5 5 5M5 4h14"/>' },
    it = (ic, id, t, d, tag, href) => { const body = `<span class="amic"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[ic]}</svg></span><span class="amtx"><b>${t}</b><small>${d}</small></span>`;
      return tag === 'a' ? `<a class="amitem" role="menuitem" href="${href}">${body}</a>` : `<button type="button" class="amitem" role="menuitem" id="${id}">${body}</button>`; };
  return `<div class="addmenu"><button type="button" class="sm" id="addBtn" aria-haspopup="menu" aria-expanded="false">＋ Add ▾</button><div class="addback" id="addBack" hidden></div><div class="ampanel" id="addPanel" role="menu" hidden>
    ${mt ? [['GOLD', 'BUY', 'Gold buy', 'Record gold you bought'], ['GOLD', 'SELL', 'Gold sell', 'Record gold you sold'], ['SILVER', 'BUY', 'Silver buy', 'Record silver you bought'], ['SILVER', 'SELL', 'Silver sell', 'Record silver you sold']].map(([m, t, ti, d]) => it(t === 'BUY' ? 'buy' : 'sell', 'madd_' + m + '_' + t, ti, d)).join('') : it('add', 'trade', 'Add trade', fn ? 'Buy or sell a fund' : 'Buy or sell a share')}${mt ? '' : it('cash', 'cashAdd', 'Deposit / withdraw', 'Move money in or out of cash')}${mt ? '' : it('div', 'div', 'Add dividend', fn ? 'Cash distribution received' : 'Cash dividend received')}${mt || fn ? '' : it('buy', 'ipo', 'IPO allotment', 'Shares received at the offer price')}${mt || fn ? '' : it('bonus', 'act', 'Bonus / split', 'Shares received at no cost')}${fn ? it('bk', 'fundMng', 'Manage funds', 'Add a fund or update its NAV') : ''}
    <div class="amsep"></div><div class="amsec">${mt ? 'Export' : 'Import, export &amp; backup'}</div>${mt || fn ? '' : it('imp', '', 'Import from file', 'Contract note, holdings screenshot or CSV', 'a', '#/import/' + pf.id)}${it('bk', 'pfExport', 'Export this portfolio', 'Save only this portfolio to a file')}${it('imp', 'pfRestore', 'Restore this portfolio', 'Replace only this portfolio from a saved file')}${it('exp', 'exp', 'Export CSV', 'Download the trades of this portfolio')}</div></div>`;
}
document.addEventListener('click', e => { const btn = e.target.closest('#addBtn'), pan = $('#addPanel'); if (!pan) return;
  const bk = $('#addBack'); if (btn) { pan.hidden = !pan.hidden; if (bk) bk.hidden = pan.hidden; btn.setAttribute('aria-expanded', !pan.hidden);
    if (!pan.hidden && !isM()) { addOpenAt = Date.now(); const r = btn.getBoundingClientRect(); Object.assign(pan.style, { position: 'fixed', top: Math.round(r.bottom + 8) + 'px', right: Math.round(innerWidth - r.right) + 'px', left: 'auto', maxHeight: Math.max(160, innerHeight - r.bottom - 24) + 'px', overflowY: 'auto' }); } // pinned to the screen under the button, so it never drifts with the page
    return; }
  if (!pan.hidden) { pan.hidden = true; if (bk) bk.hidden = true; const b = $('#addBtn'); if (b) b.setAttribute('aria-expanded', 'false'); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { const pan = $('#addPanel'); if (pan && !pan.hidden) { pan.hidden = true; const bk = $('#addBack'); if (bk) bk.hidden = true; const b = $('#addBtn'); if (b) { b.setAttribute('aria-expanded', 'false'); b.focus(); } } } });

// ---------- sunburst: centre = whole portfolio, inner ring = sectors, outer ring = stocks, coloured by return ----------
// A continuous loss/gain gradient (not fixed buckets), same idea as the native app's sunburst: each slice mixes toward
// a darker shade of red or green the further its return is from zero, refilled from the active theme's colours before every draw.
const sbRgb = c => { c = String(c || '').trim(); let m = /^#([0-9a-f]{3})$/i.exec(c); if (m) c = '#' + [...m[1]].map(x => x + x).join(''); m = /^#([0-9a-f]{6})$/i.exec(c); if (m) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)); m = /rgba?(([^)]+))/i.exec(c); return m ? m[1].split(',').slice(0, 3).map(x => Math.round(+x)) : null; };
const sbMix = (a, b, t) => '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
let SB_UP = [74, 174, 124], SB_UPD = [15, 107, 67], SB_DN = [217, 83, 79], SB_DND = [127, 29, 29]; // light/dark ends, refilled below
function sbRefreshCols() {
  const cs = getComputedStyle(document.documentElement), up = sbRgb(cs.getPropertyValue('--up')), dn = sbRgb(cs.getPropertyValue('--dn')), blk = [0, 0, 0]; if (!up || !dn) return;
  SB_UP = up; SB_UPD = sbRgb(sbMix(up, blk, .55)); SB_DN = dn; SB_DND = sbRgb(sbMix(dn, blk, .5));
}
const sbColor = (pct, scale) => { const k = Math.min(1, Math.abs(pct || 0) / scale); return pct < 0 ? sbMix(SB_DN, SB_DND, k) : sbMix(SB_UP, SB_UPD, k); };
const SB_LEGEND = [-3, -1.5, -0.4, 0.4, 1.5, 3]; // fixed legend swatches, same scale regardless of Today/Total mode (matches the native app)
const sbInk = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)), L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.0585) ? '#ffffff' : '#0f172a'; }; // contrast with white vs with #0f172a
function sbParts(pf) {
  sbRefreshCols();
  const st = stats(pf), by = {};
  st.hs.forEach(h => { const k = h.st.sec || 'Other'; (by[k] = by[k] || []).push(h); });
  const agg = hs => { const value = hs.reduce((a, h) => a + h.value, 0), day = hs.reduce((a, h) => a + h.day, 0), cost = hs.reduce((a, h) => a + h.cost, 0), pnl = hs.reduce((a, h) => a + h.pnl, 0);
    return { value, day, pnl, dayPct: value - day > 0 ? day / (value - day) * 100 : 0, totPct: cost ? pnl / cost * 100 : 0 }; };
  const secs = Object.entries(by).map(([n, hs]) => ({ n, hs: hs.sort((a, b) => b.value - a.value), ...agg(hs) })).sort((a, b) => b.value - a.value);
  if (pf.cash > 0) secs.push({ n: 'Cash', cash: true, value: pf.cash, hs: [] });
  return { secs, total: secs.reduce((a, s) => a + s.value, 0) || 1, all: { ...agg(st.hs), value: st.value } };
}
function sbArc(cx, cy, r0, r1, a0, a1) { // annulus segment, angles in degrees clockwise from the top
  if (a1 - a0 >= 359.99) a1 = a0 + 359.99;
  const p = (a, r) => { const x = cx + r * Math.sin(a * Math.PI / 180), y = cy - r * Math.cos(a * Math.PI / 180); return x.toFixed(2) + ' ' + y.toFixed(2); }, lg = a1 - a0 > 180 ? 1 : 0;
  return `M${p(a0, r1)}A${r1} ${r1} 0 ${lg} 1 ${p(a1, r1)}L${p(a1, r0)}A${r0} ${r0} 0 ${lg} 0 ${p(a0, r0)}Z`;
}
function sbSvg(pf) {
  const { secs, total, all } = sbParts(pf), cx = 150, cy = 150, cells = [], R = { s: [48, 83], c: [85, 118], t: [120, 150] }; let acc = 0, svg = '', stockV = 0;
  let pid = 0; // labels follow the curve of their ring (text on an arc); on the lower half the arc runs the other way so the text is never upside down
  const lab = (a0, a1, r0, r1, text, bg) => { if (!text) return ''; const rm = (r0 + r1) / 2, f = 7.5, cw = 4.4, span = (a1 - a0) * Math.PI / 180 * rm; if (span < 14) return '';
    const max = Math.floor((span - 4) / cw); if (max < 2) return ''; const t = text.length > max ? text.slice(0, Math.max(2, max - 1)) + '…' : text, need = t.length * cw + 6, half = Math.min(span, need) / rm / 2 * 180 / Math.PI, mid = (a0 + a1) / 2, lower = mid > 90 && mid < 270, rp = lower ? rm + f * 0.36 : rm - f * 0.36;
    const A = a => [cx + rp * Math.sin(a * Math.PI / 180), cy - rp * Math.cos(a * Math.PI / 180)], s = A(mid - half), e = A(mid + half), id = 'sbp' + (pid++), g = v => v.toFixed(2);
    const d = lower ? `M${g(e[0])} ${g(e[1])}A${g(rp)} ${g(rp)} 0 0 0 ${g(s[0])} ${g(s[1])}` : `M${g(s[0])} ${g(s[1])}A${g(rp)} ${g(rp)} 0 0 1 ${g(e[0])} ${g(e[1])}`;
    return `<path id="${id}" d="${d}" fill="none"/><text class="sblab" fill="${sbInk(bg || '#ffffff')}"><textPath href="#${id}" startOffset="50%" text-anchor="middle">${esc(t)}</textPath></text>`; };
  const cell = c => { cells.push(c); return cells.length - 1; }, ret = (day, tot) => sbMode === 'day' ? day : tot, scale = sbMode === 'day' ? 3 : 60;
  secs.forEach(s => { const a0 = acc / total * 360, a1 = (acc + s.value) / total * 360; acc += s.value;
    if (s.cash) { const i = cell({ n: 'Cash', value: s.value, ret: null }); svg += `<path class="sbs" data-i="${i}" d="${sbArc(cx, cy, R.s[0], R.t[1], a0, a1)}" fill="#fdf6d0"><title>Cash</title></path>${lab(a0, a1, R.s[0], R.t[1], 'Cash', '#fdf6d0')}`; return; }
    stockV += s.value; const sr = ret(s.dayPct, s.totPct), i = cell({ n: s.n, value: s.value, ret: sr }), col = sbColor(sr, scale);
    svg += `<path class="sbs" data-i="${i}" d="${sbArc(cx, cy, R.c[0], R.c[1], a0, a1)}" fill="${col}"><title>${esc(s.n)}</title></path>${lab(a0, a1, R.c[0], R.c[1], s.n, col)}`;
    let b = a0; s.hs.forEach(h => { const w = h.value / s.value * (a1 - a0), pr = sbMode === 'day' ? (h.value - h.day > 0 ? h.day / (h.value - h.day) * 100 : 0) : (h.cost ? h.pnl / h.cost * 100 : 0), j = cell({ n: h.sym, value: h.value, ret: pr, href: `#/portfolio/${pf.id}/stock/${h.sym}` }), hcol = sbColor(pr, scale);
      svg += `<path class="sbs" data-i="${j}" d="${sbArc(cx, cy, R.t[0], R.t[1], b, b + w)}" fill="${hcol}"><title>${esc(h.sym)}</title></path>${lab(b, b + w, R.t[0], R.t[1], h.sym, hcol)}`; b += w; }); });
  const aS = stockV / total * 360; if (stockV > 0) { const overall = ret(all.dayPct, all.totPct), i = cell({ n: 'Stock', value: stockV, ret: overall }), scol = sbColor(overall, scale); svg = `<path class="sbs" data-i="${i}" d="${sbArc(cx, cy, R.s[0], R.s[1], 0, aS)}" fill="${scol}"><title>Stock</title></path>${lab(0, aS, R.s[0], R.s[1], 'Stock', scol)}` + svg; }
  const r0 = sbMode === 'day' ? all.dayPct : all.totPct, lbl = sbMode === 'day' ? 'Today' : 'Total';
  return { cells, all, html: `<svg viewBox="0 0 300 300" class="sbsvg" role="img" aria-label="Portfolio sunburst: stock, sectors and holdings coloured by ${lbl.toLowerCase()} return">${svg}<g id="sbCentre" text-anchor="middle" pointer-events="none"><text class="sbc1 ${cls(r0)}" x="150" y="148">${pct(r0)}</text><text class="sbc2" x="150" y="163">${lbl}</text></g></svg>` };
}
function sunburstCard(pf) {
  if (!stats(pf).hs.length) return '';
  const { html } = sbSvg(pf);
  return `<div class="card sbcard" id="sbCard"><div class="row wrap"><div><b>Holdings map</b> <span class="lbl">${stats(pf).hs.length} positions</span></div><div class="pill" role="group" aria-label="Colour by"><button type="button" data-sbm="day" class="${sbMode === 'day' ? 'on' : ''}">Today</button><button type="button" data-sbm="total" class="${sbMode === 'total' ? 'on' : ''}">Total</button></div></div>
    <div class="sbwrap">${html}<div class="sbtip" id="sbTip" hidden></div></div><div class="sblegend" aria-hidden="true"><span>Loss</span>${SB_LEGEND.map(v => `<i style="background:${sbColor(v, 3)}"></i>`).join('')}<span>Gain</span></div><div class="lbl sbhint" id="sbHint">${isM() ? 'Tap a slice for details, tap again to open it' : 'Hover a slice for details, click a stock to open it'}</div></div>`;
}
function bindSunburst(pf) {
  const card = $('#sbCard'); if (!card) return;
  card.querySelectorAll('[data-sbm]').forEach(b => b.onclick = () => { sbMode = b.dataset.sbm; card.outerHTML = sunburstCard(pf); bindSunburst(pf); });
  const { cells } = sbSvg(pf), wrap = card.querySelector('.sbwrap'), tip = $('#sbTip'), lbl = sbMode === 'day' ? 'Daily' : 'Total', cmp = v => v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(2) + 'K' : v.toFixed(0);
  const show = (c, e) => { tip.innerHTML = `<b>${esc(c.n)}</b><span>${cmp(c.value)}</span>${c.ret == null ? '' : `<em class="${cls(c.ret)}">${lbl}: ${c.ret < 0 ? '-' : '+'}${Math.abs(c.ret).toFixed(2)}%</em>`}`; tip.hidden = false;
    const w = wrap.getBoundingClientRect(); let x = e.clientX - w.left + 14, y = e.clientY - w.top - tip.offsetHeight - 8; x = Math.max(0, Math.min(x, w.width - tip.offsetWidth)); y = Math.max(0, y); tip.style.left = x + 'px'; tip.style.top = y + 'px'; };
  let pinned = -1; const hide = () => { tip.hidden = true; pinned = -1; };
  card.querySelectorAll('.sbs').forEach(p => { const i = +p.dataset.i, c = cells[i];
    p.addEventListener('mousemove', e => { if (!isM()) show(c, e); }); p.addEventListener('mouseleave', () => { if (!isM()) tip.hidden = true; });
    p.addEventListener('click', e => { if (c.href && (!isM() || pinned === i)) { location.hash = c.href; return; } pinned = i; show(c, e); e.stopPropagation(); }); });
  card.addEventListener('click', e => { if (!e.target.closest('.sbs')) hide(); });
}
// ---------- Analytics > Diversification ----------
const DIVPAL = ['#1fbf8a', '#4c8dff', '#a78bfa', '#f5b942', '#ff7a59', '#2dd4bf', '#f472b6', '#64748b', '#84cc16', '#0ea5e9', '#e11d48', '#c084fc', '#fb923c', '#14b8a6'];
function divDonut(parts, tot, cols) { // ring with small gaps between slices
  const R = 80, C = 2 * Math.PI * R, GAP = parts.length > 1 ? 2 : 0; let off = 0;
  return `<svg viewBox="0 0 200 200" class="donut divring" role="img" aria-label="Allocation">${parts.map((p, i) => { const len = p.v / tot * C, d = Math.max(0.5, len - GAP), el = `<circle class="dvs" data-i="${i}" cx="100" cy="100" r="${R}" fill="none" stroke="${cols[i]}" stroke-width="26" stroke-dasharray="${d.toFixed(2)} ${(C - d).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 100 100)"><title>${esc(p.n)}: ${(p.v / tot * 100).toFixed(1)}%</title></circle>`; off += len; return el; }).join('')}</svg>`;
}
function diversificationTab(rep, pf) {
  const st = stats(pf), hs = st.hs; let parts;
  if (divBy === 'sector') { const by = {}; hs.forEach(h => { const k = h.st.sec || 'Other'; by[k] = (by[k] || 0) + h.value; }); parts = Object.entries(by).map(([n, v]) => ({ n, v })); }
  else if (divBy === 'class') { const by = {}; hs.forEach(h => { const k = h.st.metal ? 'Precious metals' : 'Stocks'; by[k] = (by[k] || 0) + h.value; }); parts = Object.entries(by).map(([n, v]) => ({ n, v })); }
  else parts = hs.map(h => ({ n: h.sym, v: h.value, sub: h.st.sec || '' }));
  if (pf.cash > 0) parts.push({ n: 'Cash', v: pf.cash, cash: true });
  parts.sort((a, b) => b.v - a.v); const tot = parts.reduce((a, p) => a + p.v, 0) || 1;
  if (parts.length > 14) { const rest = parts.slice(13); parts = parts.slice(0, 13); parts.push({ n: 'Others (' + rest.length + ')', v: rest.reduce((a, p) => a + p.v, 0) }); }
  const cols = parts.map((p, i) => p.cash ? '#fdf6d0' : DIVPAL[i % DIVPAL.length]), mx = Math.max(...parts.map(p => p.v), 1);
  const label = divBy === 'sector' ? 'sectors' : divBy === 'class' ? 'asset classes' : 'holdings';
  return `<div class="card divcard"><div class="row wrap"><div><b style="font-size:15px">Diversification</b> <span class="lbl">· ${parts.length} ${label}</span></div><select id="divBy" style="width:auto;margin:0" aria-label="Group by"><option value="stock" ${divBy === 'stock' ? 'selected' : ''}>By stock</option><option value="sector" ${divBy === 'sector' ? 'selected' : ''}>By sector</option><option value="class" ${divBy === 'class' ? 'selected' : ''}>By asset class</option></select></div>
    ${parts.length ? `<div class="divgrid"><div class="divpie"><div class="donutbox divbox">${divDonut(parts, tot, cols)}<div class="dcenter"><div class="lbl">Total</div><b>${big(tot)}</b></div></div></div>
    <div class="divlist">${parts.map((p, i) => `<div class="divrow"><span class="dot" style="background:${cols[i]}"></span><span class="dvn"><b>${esc(p.n)}</b>${p.sub ? `<small>${esc(p.sub)}</small>` : ''}</span><span class="dvbar"><i style="width:${(p.v / mx * 100).toFixed(1)}%;background:${cols[i]}"></i></span><span class="dvv">${fmt(p.v)}</span><b class="dvp">${(p.v / tot * 100).toFixed(1)}%</b></div>`).join('')}</div></div>` : '<div class="empty">No holdings.</div>'}</div>`;
}
// ---------- dashboard: which portfolios are ticked, asset-class allocation, top gainers and losers ----------
function homeSel() { const ids = S.homeSel, a = Array.isArray(ids) ? S.portfolios.filter(p => ids.includes(p.id)) : S.portfolios; return a.length ? a : S.portfolios; }
document.addEventListener('click', e => { const b = e.target.closest('[data-hsel]'); if (!b) return; e.preventDefault(); const id = b.dataset.hsel, cur = homeSel().map(p => p.id); let next;
  if (id === '__all') next = null; else { next = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]; if (!next.length) return; if (next.length === S.portfolios.length) next = null; }
  S.homeSel = next; save(); render(); });
function homeFilterCards(sel) {
  const ids = sel.map(p => p.id), n = S.portfolios.length;
  const oaCards = typeof oaActive === 'function' ? oaActive().map(otherAssetCardHtml).join('') : '';
  return `<div class="hfhead"><span class="lbl">Click to filter · ${ids.length === n ? 'All ' + n + ' selected' : ids.length + ' of ' + n + ' selected'}</span>${ids.length < n ? '<a href="#" data-hsel="__all" class="sm-link">Select all</a>' : ''}</div>
  <div class="hfcards">${S.portfolios.map(p => { const s = stats(p), on = ids.includes(p.id), nw = s.value + p.cash;
    return `<button type="button" class="card hfcard${on ? ' on' : ''}" data-hsel="${p.id}" aria-pressed="${on}"><span class="hfchk" aria-hidden="true">${on ? '✓' : ''}</span>
      <span class="row" style="justify-content:flex-start;gap:10px">${avSpan(p, p.name)}<b>${esc(p.name)}</b>${pfKind(p)}</span>
      <span class="hfnum">${fmt(nw)}</span><span class="${cls(s.day)} hfday">${arrow(s.day)} ${fmt(Math.abs(s.day))} (${sgn(s.dayPct)})</span>
      <span class="hfstats"><span title="Deposits minus withdrawals"><small>Net invested</small><b>Rs ${big(p.deposits)}</b></span><span><small>Unrealized</small><b class="${cls(s.pnl)}">${s.pnl < 0 ? '−' : ''}Rs ${big(Math.abs(s.pnl))}</b></span><span title="On what you currently hold — not realized gains or dividends"><small>Unrealized P&amp;L %</small><b class="${cls(s.pnl)}">${sgn(s.pnlPct)}</b></span></span></button>`; }).join('')}${oaCards}</div>`;
}
function homeChips(sel) { const ids = sel.map(p => p.id); return `<div class="m-chips" role="group" aria-label="Portfolios shown"><button type="button" data-hsel="__all" class="${ids.length === S.portfolios.length ? 'on' : ''}">All</button>${S.portfolios.map(p => `<button type="button" data-hsel="${p.id}" class="${ids.includes(p.id) && ids.length < S.portfolios.length ? 'on' : ''}" aria-pressed="${ids.includes(p.id)}">${pfKind(p, false)}${esc(p.name)}</button>`).join('')}</div>`; }
let acShown = false; document.addEventListener('click', e => { if (e.target.closest('[data-htab]')) acShown = false; }); addEventListener('hashchange', () => { acShown = false; });
// polar helpers shared by every pop-out donut (Asset Allocation, Top Holdings): all use a 200x200 viewBox, centre (100,100) unless given otherwise
function acXY(r, deg, cx = 100, cy = 100) { const rad = (deg - 90) * Math.PI / 180; return [+(cx + r * Math.cos(rad)).toFixed(2), +(cy + r * Math.sin(rad)).toFixed(2)]; }
function acArc(ri, ro, a0, a1, cx = 100, cy = 100) { if (a1 - a0 >= 360) a1 = a0 + 359.999; const large = a1 - a0 > 180 ? 1 : 0;
  const [x0, y0] = acXY(ro, a1, cx, cy), [x1, y1] = acXY(ro, a0, cx, cy), [x2, y2] = acXY(ri, a0, cx, cy), [x3, y3] = acXY(ri, a1, cx, cy);
  return `M${x0} ${y0}A${ro} ${ro} 0 ${large} 0 ${x1} ${y1}L${x2} ${y2}A${ri} ${ri} 0 ${large} 1 ${x3} ${y3}Z`; }
// stagger a set of callout labels so ones landing close together (small slices bunched together) don't overlap; the leader line still bends back
// to the slice's true position on the ring. items: [{right, sx, sy, ex0, ey}], mutates ey in place.
// sort by the slice's own angle, not its computed y — right at the top/bottom pole of the circle, y = sin(angle) goes nearly flat, so several tightly
// clustered tiny slices there can land within floating-point noise of each other in y and sort in a near-random order (labels end up stacked out of
// ring order, crossing leader lines and looking jumbled even though no two labels technically overlap). Angle itself has no such precision collapse.
function acStagger(items, gap = 13) { ['L', 'R'].forEach(side => { const list = items.filter(it => (side === 'R') === it.right).sort((a, b) => side === 'R' ? a.p.mid - b.p.mid : b.p.mid - a.p.mid);
  for (let i = 1; i < list.length; i++) if (list[i].ey - list[i - 1].ey < gap) list[i].ey = list[i - 1].ey + gap; }); }
const AC_RI = 56, AC_RO = 84, AC_POP = 98;
let acPin = -1;
function assetClassCard(pf, shPct, includeOther) {
  const hs = stats(pf).hs, bucketOf = h => h.st.metal ? 'cm' : h.st.fund ? (typeof fundBucket === 'function' ? fundBucket(h.st.sec) : 'mf') : 'eq';
  const tot = {}; // a fund often keeps part of its own assets as plain bank deposits (cashPct, set on the fund) — that slice counts as Cash here, not its fund's own bucket
  hs.forEach(h => { const b = bucketOf(h), slice = h.st.fund ? h.value * (Math.min(100, Math.max(0, h.st.cashPct || 0)) / 100) : 0;
    tot.cash = (tot.cash || 0) + slice; tot[b] = (tot[b] || 0) + (h.value - slice); });
  // manually-tracked assets (property, crypto, bank accounts, …) aren't part of any portfolio, so they only ever blend into the dashboard's own chart
  if (includeOther && typeof oaActive === 'function') oaActive().forEach(a => { const b = typeof oaBucket === 'function' ? oaBucket(a.category) : 'other'; tot[b] = (tot[b] || 0) + (+a.value || 0); });
  const classes = typeof AC_CLASSES !== 'undefined' ? AC_CLASSES : [['eq', 'Equity', '--ac-eq'], ['cm', 'Commodity', '--ac-cm'], ['mm', 'Money Market', '--ac-mm'], ['mf', 'Mutual Funds', '--ac-mf'], ['cash', 'Cash', '--ac-cash']];
  let parts = classes.map(([k, n, cvar]) => ({ k, n, v: k === 'cash' ? pf.cash + (tot.cash || 0) : (tot[k] || 0), c: `var(${cvar})` })).filter(p => p.v > 0);
  parts.sort((a, b) => b.v - a.v);
  const grand = parts.reduce((a, p) => a + p.v, 0) || 1;
  const anim = !acShown; if (parts.length) setTimeout(() => { if (!document.documentElement.classList.contains('locked')) acShown = true; }, 1800);
  let acc = 0; parts = parts.map((p, i) => { const a0 = acc, a1 = acc + p.v / grand * 360; acc = a1; return { ...p, a0, a1, mid: (a0 + a1) / 2, pct: p.v / grand * 100, i }; });
  const wedges = parts.map(p => `<path class="ac2w${anim ? ' ac2in' : ''}" data-i="${p.i}" data-a0="${p.a0.toFixed(3)}" data-a1="${p.a1.toFixed(3)}" data-n="${esc(p.n)}" data-p="${p.pct.toFixed(1)}" d="${acArc(AC_RI, AC_RO, p.a0, p.a1)}" fill="${p.c}" stroke="var(--card)" stroke-width="2" style="--d:${p.i * 90}ms" aria-label="${esc(p.n)} ${p.pct.toFixed(1)} percent"><title>${esc(p.n)} ${p.pct.toFixed(1)}%</title></path>`).join('');
  // every class gets a callout, even a sliver — when several land close together (small slices bunched next to a dominant one), stagger their
  // label rows vertically so the text doesn't overlap; the leader line still bends back to the slice's true position on the ring.
  const callouts = (() => {
    const items = parts.map(p => { const right = p.mid % 360 < 180, [sx, sy] = acXY(AC_RO + 4, p.mid), [ex0, ey0] = acXY(AC_RO + 22, p.mid); return { p, right, sx, sy, ex0, ey: ey0 }; });
    acStagger(items, 20);
    return items.map(it => { const ex = +(it.ex0 + (it.right ? 14 : -14)).toFixed(2), ey = +it.ey.toFixed(2);
      return `<g class="ac2call" data-i="${it.p.i}"><polyline class="ac2line" points="${it.sx},${it.sy} ${it.ex0.toFixed(2)},${ey} ${ex},${ey}" fill="none" stroke="${it.p.c}"/><text class="ac2txt" x="${ex + (it.right ? 4 : -4)}" y="${ey}" text-anchor="${it.right ? 'start' : 'end'}" dominant-baseline="middle">${esc(it.p.n)}</text></g>`; }).join('');
  })();
  const hole = `<circle cx="100" cy="100" r="${AC_RI - 1}" fill="none" class="achole"/>`;
  const rows = parts.map(p => `<button type="button" class="aclrow ac2row" data-i="${p.i}"><span class="dot" style="background:${p.c}"></span><span class="lname">${esc(p.n)}</span><b>${p.pct.toFixed(1)}%</b></button>`).join('');
  return `<div class="card acard ac2${anim ? ' acanim' : ''}" id="assetClassCard" data-pf="${esc(pf.id)}"><div class="row wrap"><b>Asset Allocation</b></div>
    ${parts.length ? `<div class="acwrap"><div class="donutbox" style="width:225px;height:225px;overflow:visible"><svg viewBox="0 0 200 200" class="donut ac2svg" role="img" aria-label="Allocation: ${parts.map(p => p.n + ' ' + p.pct.toFixed(1) + '%').join(', ')}" style="overflow:visible"><g class="ac2wedges">${wedges}</g>${hole}<g class="ac2callouts">${callouts}</g></svg><div class="dcenter" id="acCenter"><div class="lbl">Classes</div><b class="acbig">${parts.length}</b></div></div>
    <div class="acleg">${rows}</div></div>` : '<div class="empty">Nothing to chart yet.</div>'}</div>`;
}
function bindAssetClass(pf) {
  const card = $('#assetClassCard'); if (!card || card.dataset.pf !== pf.id) return;
  const svg = card.querySelector('.ac2svg'); if (!svg) return;
  const wedges = [...svg.querySelectorAll('.ac2w')], calls = [...svg.querySelectorAll('.ac2call')], rows = [...card.querySelectorAll('.ac2row')], center = $('#acCenter');
  if (acPin >= wedges.length) acPin = -1;
  const dflt = () => { center.innerHTML = `<div class="lbl">Classes</div><b class="acbig">${wedges.length}</b>`; };
  const show = i => { const w = wedges[i]; center.innerHTML = `<div class="lbl">${esc(w.dataset.n)}</div><b class="acbig">${w.dataset.p}%</b>`; };
  const pop = i => wedges.forEach((w, k) => w.setAttribute('d', acArc(AC_RI, k === i ? AC_POP : AC_RO, +w.dataset.a0, +w.dataset.a1)));
  const mark = i => { svg.classList.toggle('dimmed', i >= 0); wedges.forEach((w, k) => w.classList.toggle('on', k === i)); calls.forEach(c => { const k = +c.dataset.i; c.classList.toggle('on', k === i); c.classList.toggle('dim', i >= 0 && k !== i); }); rows.forEach((r, k) => { r.classList.toggle('on', k === i); r.classList.toggle('dim', i >= 0 && k !== i); }); };
  const focusOn = i => { pop(i); mark(i); show(i); }, release = () => { if (acPin >= 0) focusOn(acPin); else { pop(-1); mark(-1); dflt(); } };
  // the pop-out/dim/callout motion is a donut-only hover reaction; the legend below just pins a slice on click and otherwise stays passive (only reflects .on/.dim, never triggers them on hover)
  wedges.forEach(w => { const i = +w.dataset.i; w.addEventListener('mouseenter', () => focusOn(i)); w.addEventListener('mouseleave', release); });
  [...wedges, ...rows].forEach(el => { const i = +el.dataset.i; el.addEventListener('click', () => { acPin = acPin === i ? -1 : i; el.setAttribute && el.setAttribute('aria-pressed', acPin === i); release(); }); });
  dflt(); if (acPin >= 0) focusOn(acPin);
}
function gainLoss(hs) { const r = hs.filter(h => h.st.pc).map(h => ({ h, d: dayPctOf(h.st) })); return { gain: r.filter(x => x.d > 0).sort((a, b) => b.d - a.d).slice(0, 5), lose: r.filter(x => x.d < 0).sort((a, b) => a.d - b.d).slice(0, 5) }; }
function moversRows(list, pf, isAll, none) { return list.map(({ h, d }) => `<a class="mv" href="${stockHref(pf, h.sym, isAll)}"><span class="mv-id">${avatar(h.sym)}<span><b>${esc(h.sym)}</b><small>${esc(h.st.n)}</small></span></span><span class="mv-px">${num(h.st.p)}</span><b class="mv-pc ${d >= 0 ? 'up' : 'dn'}">${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}%</b></a>`).join('') || `<div class="lbl" style="padding:10px 0">${none}</div>`; }
function moversCards(gl, pf, isAll) {
  return `<div class="grid g2" style="margin-top:12px"><div class="card mvcard"><div class="row"><b>Top Gainers</b><span class="lbl">Today</span></div>${moversRows(gl.gain, pf, isAll, 'None of your holdings is up today')}</div>
    <div class="card mvcard"><div class="row"><b>Top Losers</b><span class="lbl">Today</span></div>${moversRows(gl.lose, pf, isAll, 'None of your holdings is down today')}</div></div>`;
}

let homeTab = 'overview';
function homeTabsHtml() { return `<div class="tabs btntabs pftabs" role="tablist" style="margin-top:6px">${[['overview', 'Overview'], ['holdings', 'Top holdings'], ['activity', 'Recent activity'], ['ann', 'Announcements'], ['events', 'Upcoming events'], ['assets', 'Other Assets']].map(([k, l]) => `<a href="#" data-htab="${k}" role="tab" aria-selected="${k === homeTab}" class="btn sm ghost ${k === homeTab ? 'on' : ''}">${l}</a>`).join('')}</div>`; }
document.addEventListener('click', e => { const b = e.target.closest('[data-htab]'); if (!b) return; e.preventDefault(); homeTab = b.dataset.htab; render(); });

// ---------- portfolio page: ten compact hero tiles, label on top, amount with its percentage beside it ----------
function pfHeroTiles(pf, st) {
  const mt = pf.kind === 'metals', rs = v => fmt(v).replace('Rs ', ''), num0 = v => rs(Math.abs(v)).replace('−', ''), sg = v => (v < 0 ? '−' : v > 0 ? '+' : '') + num0(v),
    tot = st.pnl + st.realized + st.divs, legacyDivTax = (pf.deductionsOld || {}).divTax, divTax = legacyDivTax || pf.dividends.reduce((a, d) => a + (d.tax || 0) + (d.zakat || 0), 0),
    // "Dividends" above is net of tax, so comparing Dividend Tax against it can make an ordinary-looking withholding look
    // like it ate the whole payout. Compare against the gross distribution instead, and flag anything past ~30% of gross
    // as worth a second look rather than just totalling it in — tax that high is unusual, even if the numbers do add up.
    divGross = legacyDivTax ? 0 : pf.dividends.reduce((a, d) => a + (d.gross || (d.amount + (d.tax || 0) + (d.zakat || 0))), 0), divTaxPct = divGross ? divTax / divGross * 100 : 0, taxOutlier = divGross > 0 && divTaxPct > 30;
  const t = (label, val, side, c, title) => `<div class="htile"${title ? ` title="${esc(title)}"` : ''}><small>${label}</small><div class="htrow"><b class="${c || ''}">${val}</b>${side || ''}</div></div>`, pc = p => `<span class="hpct ${cls(p)}">${sgn(p)}</span>`;
  const tiles = [t('Cost of current holdings', rs(st.cost), '', '', 'What you paid for the shares you still hold — excludes the cost of anything already sold, so it is not the same as your net invested amount'), t('Unrealized Gain/Loss', sg(st.pnl), pc(st.pnlPct), cls(st.pnl), 'On what you currently hold — not realized gains or dividends already received'), t("Today's Return", sg(st.day), pc(st.dayPct), cls(st.day)),
    mt ? '' : t('Dividends', rs(st.divs), '<a href="#" data-pt="dividends" class="hlink hicon" aria-label="Open dividend details" title="Dividend details"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg></a>', '', 'Net of tax and zakat already withheld'),
    mt ? '' : t('Dividend Tax', rs(divTax), taxOutlier ? '<span class="hpct dn" title="Unusually high — more than 30% of the gross distribution. Worth checking the import against the original statement.">⚠ outlier</span>' : '', '', divGross ? `Rs ${num(divTax)} of Rs ${num(divGross)} gross (${divTaxPct.toFixed(0)}%)` : undefined),
    mt ? '' : t('Available Cash', rs(pf.cash)), t('Realized Gain/Loss', sg(st.realized), '<a href="#" data-realdet class="hlink hicon" aria-label="Open realized gain and loss" title="Realized details"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg></a>', cls(st.realized)), t('Total Return', sg(tot), pc(pf.deposits ? tot / pf.deposits * 100 : 0), cls(tot), `Unrealized + realized + dividends, as a percentage of net invested (Rs ${num(pf.deposits)}) — not of the cost of what you still hold, so selling or withdrawing doesn\u2019t inflate it`),
    mt ? '' : t('Deductions', rs(st.fees + st.taxes)), mt ? '' : t('CGT (Payable)', rs(cgtEst(pf)))];
  return `<div class="htilebox"><div class="htiles">${tiles.join('')}</div></div>`;
}

// ---------- dashboard: five compact hero tiles (same look as the portfolio page tiles, no icons) ----------
function homeHeroTiles(pf, st, nw) {
  const rs = v => fmt(Math.abs(v)).replace('Rs ', '').replace('−', ''), sg = v => (v < 0 ? '−' : v > 0 ? '+' : '') + rs(v), pc = p => `<span class="hpct ${cls(p)}">${sgn(p)}</span>`,
    t = (label, val, side, c, title) => `<div class="htile"${title ? ` title="${esc(title)}"` : ''}><small>${label}</small><div class="htrow"><b class="${c || ''}">${val}</b>${side || ''}</div></div>`;
  return `<div class="htilebox"><div class="htiles htiles5">${[t('Total Net Worth', rs(nw), pc(st.dayPct), '', 'Your holdings\u2019 value plus cash and other assets — not the same as a portfolio\u2019s own Market Value, which excludes cash'), t("Today's P&L", (st.day < 0 ? '-' : '+') + big(Math.abs(st.day)), pc(st.dayPct), cls(st.day)), t('Unrealized P&L', (st.pnl < 0 ? '-' : '+') + big(Math.abs(st.pnl)), pc(st.pnlPct), cls(st.pnl), 'Gain/loss on what you currently hold — does not include realized gains or dividends already received'), t('Net invested', big(pf.deposits), '', '', 'Deposits minus withdrawals — not the cost of what you still hold'), t('Available Cash', big(pf.cash), `<span class="hpct lbl">${nw ? (pf.cash / nw * 100).toFixed(1) : '0.0'}%</span>`)].join('')}</div></div>`;
}

// ---------- gold & silver portfolio: split card in place of the stock sunburst ----------
function metalSplitCard(pf) {
  const hs = stats(pf).hs.filter(h => h.st.metal), tot = hs.reduce((a, h) => a + h.value, 0), R = 70, C = 2 * Math.PI * R, col = { GOLD: '#f5b942', SILVER: '#94a3b8' }; let off = 0;
  if (!tot) return '<div class="card metsplit"><b>Allocation</b><div class="empty">Nothing held yet.</div></div>';
  const arcs = hs.map(h => { const len = h.value / tot * C, gap = hs.length > 1 ? 2 : 0, el = `<circle cx="100" cy="100" r="${R}" fill="none" stroke="${col[h.sym] || '#4c8dff'}" stroke-width="26" stroke-dasharray="${(len - gap).toFixed(2)} ${(C - len + gap).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 100 100)"><title>${esc(METAL_DEF[h.sym].name)}</title></circle>`; off += len; return el; }).join('');
  return `<div class="card metsplit"><b>Allocation</b><div class="acwrap"><div class="donutbox"><svg viewBox="0 0 200 200" class="donut" role="img" aria-label="Gold and silver split"><circle cx="100" cy="100" r="${R}" fill="none" stroke="var(--line)" stroke-width="26" opacity=".35"/>${arcs}</svg><div class="dcenter"><div class="lbl">Total</div><b class="acbig" style="font-size:18px">${big(tot)}</b></div></div>
    <div class="acleg">${hs.map(h => `<div class="aclrow"><span class="dot" style="background:${col[h.sym] || '#4c8dff'}"></span><span class="lname">${esc(METAL_DEF[h.sym].name)}<small>${fmt(h.value)}</small></span><b>${(h.value / tot * 100).toFixed(1)}%</b></div>`).join('')}</div></div></div>`;
}

// ---------- mutual funds portfolio: split by fund, in place of the stock sunburst (no per-stock sector data applies here) ----------
function fundSplitCard(pf) {
  const hs = holdOrdered(pf, stats(pf).hs).filter(h => h.st.fund), tot = hs.reduce((a, h) => a + h.value, 0), R = 70, C = 2 * Math.PI * R; let off = 0;
  if (!tot) return '<div class="card metsplit"><b>Allocation</b><div class="empty">Nothing held yet.</div></div>';
  const arcs = hs.map((h, i) => { const len = h.value / tot * C, gap = hs.length > 1 ? 2 : 0, col = DIVPAL[i % DIVPAL.length], el = `<circle cx="100" cy="100" r="${R}" fill="none" stroke="${col}" stroke-width="26" stroke-dasharray="${(len - gap).toFixed(2)} ${(C - len + gap).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 100 100)"><title>${esc(h.st.n)}</title></circle>`; off += len; return el; }).join('');
  return `<div class="card metsplit"><b>Allocation</b><div class="acwrap"><div class="donutbox"><svg viewBox="0 0 200 200" class="donut" role="img" aria-label="Fund split"><circle cx="100" cy="100" r="${R}" fill="none" stroke="var(--line)" stroke-width="26" opacity=".35"/>${arcs}</svg><div class="dcenter"><div class="lbl">Total</div><b class="acbig" style="font-size:18px">${big(tot)}</b></div></div>
    <div class="acleg">${hs.map((h, i) => `<div class="aclrow"><span class="dot" style="background:${DIVPAL[i % DIVPAL.length]}"></span><span class="lname">${esc(h.st.n)}<small>${fmt(h.value)}</small></span><b>${(h.value / tot * 100).toFixed(1)}%</b></div>`).join('')}</div></div></div>`;
}

// ---------- holdings order: your own order (drag the grip up or down), new holdings follow by value ----------
const holdOrdered = (pf, hs) => { const o = pf.horder || []; return [...hs].sort((a, b) => { const ia = o.indexOf(a.sym), ib = o.indexOf(b.sym); if (ia >= 0 && ib >= 0) return ia - ib; if (ia >= 0) return -1; if (ib >= 0) return 1; return b.value - a.value; }); };
(() => {
  let d = null, timer = null;
  const rowsOf = list => [...list.children].filter(x => x.dataset && x.dataset.sym);
  const place = () => { d.row.style.transform = ''; const nat = d.row.getBoundingClientRect().top; d.row.style.transform = 'translateY(' + (d.y - d.off - nat) + 'px)'; };
  document.addEventListener('pointerdown', e => {
    const g = e.target.closest('[data-grip]'); if (!g) return; const row = g.closest('[data-sym]'); if (!row) return; e.preventDefault();
    d = { row, list: row.parentElement, id: e.pointerId, off: e.clientY - row.getBoundingClientRect().top, y: e.clientY, g }; try { g.setPointerCapture(e.pointerId); } catch (x) { }
    row.classList.add('dragging'); timer = setInterval(() => { if (!d) return; if (d.y < 80) scrollBy(0, -14); else if (d.y > innerHeight - 120) scrollBy(0, 14); else return; move(d.y); }, 30);
  });
  const move = y => { d.y = y; const others = rowsOf(d.list).filter(r => r !== d.row); let before = null;
    for (const r of others) { const b = r.getBoundingClientRect(); if (y < b.top + b.height / 2) { before = r; break; } }
    const cur = d.row.nextElementSibling; if (before ? before !== d.row.nextElementSibling : rowsOf(d.list).at(-1) !== d.row) { d.row.style.transform = ''; d.list.insertBefore(d.row, before); }
    place(); };
  document.addEventListener('pointermove', e => { if (d && e.pointerId === d.id) { e.preventDefault(); move(e.clientY); } }, { passive: false });
  const end = e => { if (!d || (e && e.pointerId !== d.id)) return; clearInterval(timer); const { row, list } = d; d = null; row.classList.remove('dragging'); row.style.transform = '';
    const pf = (location.hash.split('/')[1] === 'portfolio') ? getPf(location.hash.split('/')[2]) : null; if (pf) { pf.horder = rowsOf(list).map(r => r.dataset.sym); save(); } };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  document.addEventListener('click', e => { if (e.target.closest('[data-grip]')) { e.preventDefault(); e.stopPropagation(); } }, true);
})();

// phone: a small button shows move-up / move-down arrows on every holding
let mhRe = false;
document.addEventListener('click', e => {
  const t = e.target.closest('#mhReorder'); if (t) { e.preventDefault(); mhRe = !mhRe; t.classList.toggle('on', mhRe); t.setAttribute('aria-pressed', mhRe); t.textContent = mhRe ? 'Done' : '⇅ Reorder'; const l = document.querySelector('.mh-list'); if (l) l.classList.toggle('reorder', mhRe); return; }
}, true);

// ---------- phone holdings row: symbol and price | cost, average, shares | market value with the day's and total P&L ----------
function holdCard3(h, href, rv) {
  const mt = isMetal(h.sym), fn = !!h.st.fund, r0 = v => Math.round(Math.abs(v)).toLocaleString('en-US'), px = v => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }), sg = v => (v < 0 ? '-' : '+') + r0(v),
    dp = dayPctOf(h.st), tp = h.cost ? h.pnl / h.cost * 100 : 0, ar = v => v < 0 ? '▼' : '▲', sp = v => (v < 0 ? '-' : '+') + Math.abs(v).toFixed(2) + '%';
  const pl = (label, amt, p) => `<div class="mhp ${cls(amt)}"><small>${label}</small><b>${sg(amt)}</b><span>${sp(p)} <i>${ar(amt)}</i></span></div>`;
  const costShown = rv ? rv.own : h.cost, avgShown = rv ? rv.free : h.avg;
  return `<a class="mh" href="${href}" data-sym="${esc(h.sym)}"><span class="hgrip" data-grip role="button" tabindex="-1" aria-label="Drag to change the order" title="Drag to change the order"><i></i><i></i><i></i></span><div class="mh1"><b class="mhsym">${esc(h.sym)}</b><small>${fn ? 'NAV' : 'PRICE'}</small><span>${px(h.st.p)}</span></div>
    <div class="mh2"><small>TOTAL COST</small><span>${r0(costShown)}</span><small>AVG BUY</small><span${rv ? ' class="rvfree" title="Dividend-bought shares counted as free"' : ''}>${px(avgShown)}</span><small>${mt ? 'WEIGHT' : fn ? 'UNITS' : 'SHARES'}</small><span>${mt ? gTxt(h.qty) : Math.round(h.qty).toLocaleString('en-US')}</span></div>
    <div class="mh3"><small>MARKET VALUE</small><span class="mhmv"><i>Rs.</i>${r0(h.value)}</span><div class="mhpl">${pl("DAY'S P&L", h.day, dp)}${pl('TOTAL P&L', h.pnl, tp)}</div></div></a>`;
}

// ---------- dashboard "Top holdings" tab: same pop-out donut as Asset Allocation (shaded by rank instead of by class), and a list with logo, share and a bar ----------
let thShown = false; document.addEventListener('click', e => { if (e.target.closest('[data-htab]')) thShown = false; }); addEventListener('hashchange', () => { thShown = false; });
const TH_COLORS = typeof ALLOC_COLORS !== 'undefined' ? ALLOC_COLORS : ['#1fbf8a', '#4c8dff', '#a78bfa', '#f5b942', '#ff7a59', '#2dd4bf', '#f472b6', '#94a3b8', '#38bdf8', '#fb923c', '#84cc16', '#e879f9'];
function topHoldingsCard(hs, pf, isAll) {
  const all = [...hs].sort((a, b) => b.value - a.value), top = all.slice(0, 10), rest = all.slice(10), restV = rest.reduce((a, h) => a + h.value, 0);
  const rows = top.map(h => ({ sym: h.sym, name: h.st.n, v: h.value, href: stockHref(pf, h.sym, isAll), logo: true })); if (restV > 0) rows.push({ sym: 'Others', name: rest.length + ' more holdings', v: restV, logo: false, href: '' });
  let tot = rows.reduce((a, r) => a + r.v, 0) || 1, n = rows.length, anim = !thShown;
  const col = (i, sym) => sym === 'Others' ? '#94a3b8' : TH_COLORS[i % TH_COLORS.length]; // one vivid colour per holding; "Others" is always neutral grey
  let acc = 0; const parts = rows.map((r, i) => { const a0 = acc / tot * 360, a1 = (acc + r.v) / tot * 360; acc += r.v; return { ...r, a0, a1, mid: (a0 + a1) / 2, pct: r.v / tot * 100, c: col(i, r.sym), i }; });
  const wedges = parts.map(p => `<path class="ac2w${anim ? ' ac2in' : ''}" data-i="${p.i}" data-a0="${p.a0.toFixed(3)}" data-a1="${p.a1.toFixed(3)}" data-n="${esc(p.sym)}" data-p="${p.pct.toFixed(1)}" d="${acArc(AC_RI, AC_RO, p.a0, p.a1)}" fill="${p.c}" stroke="var(--card)" stroke-width="2" style="--d:${p.i * 70}ms" aria-label="${esc(p.sym)} ${p.pct.toFixed(1)} percent"><title>${esc(p.sym)} ${p.pct.toFixed(1)}%</title></path>`).join('');
  const hole = `<circle cx="100" cy="100" r="${AC_RI - 1}" fill="none" class="achole"/>`;
  // every holding gets its own tag + leader line, not just the hovered one — the line stays in the SVG, the tag (with its logo) is an HTML overlay so avatar() logos can be reused as-is
  const items = parts.map(p => { const right = p.mid % 360 < 180, [sx, sy] = acXY(AC_RO + 4, p.mid), [ex0, ey0] = acXY(AC_RO + 22, p.mid); return { p, right, sx, sy, ex0, ey: ey0 }; });
  acStagger(items, 22);
  const lines = items.map(it => { const ex = +(it.ex0 + (it.right ? 14 : -14)).toFixed(2), ey = +it.ey.toFixed(2);
    return `<g class="ac2call" data-i="${it.p.i}"><polyline class="ac2line" points="${it.sx},${it.sy} ${it.ex0.toFixed(2)},${ey} ${ex},${ey}" fill="none" stroke="${it.p.c}"/></g>`; }).join('');
  const tags = items.map(it => { const ex = +(it.ex0 + (it.right ? 14 : -14)).toFixed(2), ey = +it.ey.toFixed(2), xPct = (ex / 200 * 100).toFixed(2), yPct = (ey / 200 * 100).toFixed(2);
    return `<div class="ac2htmlcall" data-i="${it.p.i}" style="left:${xPct}%;top:${yPct}%${it.right ? '' : ';--flip:1'}">${it.p.sym !== 'Others' ? `<span class="ac2hlogo">${avatar(it.p.sym)}</span>` : ''}<span class="ac2hlbl">${esc(it.p.sym)}</span></div>`; }).join('');
  const list = rows.map((r, i) => { const share = r.v / tot * 100, c = col(i, r.sym), inner = `<span class="thdot" style="background:${c}"></span>${r.logo ? avatar(r.sym) : '<span></span>'}<span class="thn"><b>${esc(r.sym)}</b><small>${esc(r.name || '')}</small></span><span class="thp">${+share.toFixed(1)}%</span><span class="thbar"><i style="width:${Math.max(2, share).toFixed(1)}%;background:${c}"></i></span>`;
    return r.href ? `<a class="throw" href="${r.href}" data-i="${i}">${inner}</a>` : `<div class="throw" data-i="${i}">${inner}</div>`; }).join('');
  if (rows.length) setTimeout(() => { if (!document.documentElement.classList.contains('locked')) thShown = true; }, 1500);
  return `<div class="card thcard${anim ? ' thanim' : ''}" id="topHoldingsCard" data-pf="${esc(pf.id)}"><b>Top Holdings</b>${rows.length ? `<div class="thwrap"><div class="donutbox" style="width:300px;height:300px;overflow:visible"><svg viewBox="0 0 200 200" class="donut ac2svg" role="img" aria-label="Top holdings: ${parts.map(p => p.sym + ' ' + p.pct.toFixed(1) + '%').join(', ')}" style="overflow:visible"><g class="ac2wedges">${wedges}</g>${hole}<g class="ac2callouts">${lines}</g></svg><div class="ac2htmlcallouts">${tags}</div><div class="dcenter" id="thCenter"><div class="lbl">Holdings</div><b class="acbig">${n}</b></div></div><div class="thlist">${list}</div></div>` : '<div class="empty">No holdings.</div>'}</div>`;
}
function bindTopHoldings(pf) {
  const card = $('#topHoldingsCard'); if (!card || card.dataset.pf !== pf.id) return;
  const svg = card.querySelector('.ac2svg'); if (!svg) return;
  const wedges = [...svg.querySelectorAll('.ac2w')], calls = [...svg.querySelectorAll('.ac2call')], tags = [...card.querySelectorAll('.ac2htmlcall')], center = $('#thCenter');
  const dflt = () => { center.innerHTML = `<div class="lbl">Holdings</div><b class="acbig">${wedges.length}</b>`; };
  const show = i => { const w = wedges[i]; center.innerHTML = `<div class="lbl">${esc(w.dataset.n)}</div><b class="acbig">${w.dataset.p}%</b>`; };
  const pop = i => wedges.forEach((w, k) => w.setAttribute('d', acArc(AC_RI, k === i ? AC_POP : AC_RO, +w.dataset.a0, +w.dataset.a1)));
  const mark = i => { svg.classList.toggle('dimmed', i >= 0); wedges.forEach((w, k) => w.classList.toggle('on', k === i));
    calls.forEach(c => { const k = +c.dataset.i; c.classList.toggle('on', k === i); c.classList.toggle('dim', i >= 0 && k !== i); });
    tags.forEach(t => { const k = +t.dataset.i; t.classList.toggle('on', k === i); t.classList.toggle('dim', i >= 0 && k !== i); }); };
  const focusOn = i => { pop(i); mark(i); show(i); }, release = () => { pop(-1); mark(-1); dflt(); };
  // on this tab (unlike Asset Allocation) the list is wired to the chart too: hovering a holding pops/dims/labels it exactly like hovering its wedge
  [...wedges, ...card.querySelectorAll('.throw')].forEach(el => { const i = +el.dataset.i; el.addEventListener('mouseenter', () => focusOn(i)); el.addEventListener('mouseleave', release); });
  dflt();
}

// ---------- back buttons: return to the page you came from (falls back to the button's own link when the app was opened on this page) ----------
const navStack = [location.hash || '#/home'];
addEventListener('hashchange', () => { const h = location.hash || '#/home', n = navStack.length; if (n > 1 && navStack[n - 2] === h) navStack.pop(); else if (navStack[n - 1] !== h) navStack.push(h); });
document.addEventListener('click', e => { const a = e.target.closest('a'); if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  const back = a.classList.contains('m-back') || (a.classList.contains('sub') && /^←/.test(a.textContent.trim()));
  if (back && navStack.length > 1) { e.preventDefault(); history.back(); } });

// ---------- top bar: other indices drop-down and the portfolio picker ----------
const KX_LIST = ['KSE100', 'KSE30', 'KMI30', 'ALLSHR', 'BKTI', 'OGTI', 'KMIALLSHR'];
function kxFill() { const panel = $('#kxPanel'); if (!panel) return; if (typeof mpIsMetalsCtx === 'function' && mpIsMetalsCtx()) { panel.innerHTML = spotPanel(); return; } const rows = (typeof INDICES !== 'undefined' ? INDICES : []).filter(r => KX_LIST.includes(r[0])).sort((a, b) => KX_LIST.indexOf(a[0]) - KX_LIST.indexOf(b[0]));
  panel.innerHTML = rows.length ? rows.map(r => { const ch = parseFloat(String(r[4]).replace(/,/g, '')), dn = ch < 0; return `<div class="kxrow"><b>${esc(r[0])}</b><span>${esc(r[3])}</span><em class="${dn ? 'dn' : 'up'}">${dn ? '' : '+'}${esc(r[4])} (${esc(String(r[5]).replace('-', ''))})</em></div>`; }).join('') : '<div class="kxrow"><span>Loading…</span></div>'; }
// the whole index line (name, value, change, volume and the chevron) opens the list of other indices; it stays current while open
document.addEventListener('click', e => { const panel = $('#kxPanel'); if (!panel) return; const open = e.target.closest('#indexTicker');
  if (open) { if (panel.hidden) kxFill(); panel.hidden = !panel.hidden; const b = $('#kxMore'); if (b) b.setAttribute('aria-expanded', !panel.hidden); return; }
  if (!panel.hidden && !e.target.closest('#kxPanel')) { panel.hidden = true; const b = $('#kxMore'); if (b) b.setAttribute('aria-expanded', 'false'); } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const t = e.target.closest && e.target.closest('#indexTicker'); if (t && e.target.id !== 'kxMore') { e.preventDefault(); t.click(); } } });
let pfLastId = null;
function paintPfSel() { const box = $('#pfSelTop'); if (!box) return; const m = (location.hash || '').split('/'), cur = m[1] === 'portfolio' && m[2] && getPf(m[2]) ? m[2] : null; if (cur) pfLastId = cur;
  box.hidden = !cur; if (!cur) { box.innerHTML = ''; return; } // the picker only belongs on a portfolio's own page
  const act = getPf(cur); if (!act) { box.innerHTML = ''; return; }
  const ini = p => esc(p.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()), open = box.querySelector('.pfpanel') && !box.querySelector('.pfpanel').hidden;
  box.innerHTML = `<button type="button" class="pfchip" id="pfChip" aria-haspopup="listbox" aria-expanded="${open}">${avSpan(act, act.name)}<span class="pfchip-t"><small>${act.kind === 'metals' ? 'COMMODITIES' : act.kind === 'funds' ? 'MUTUAL FUNDS' : 'STOCKS'}</small><b>${esc(act.name)}</b></span><span class="pfchip-c">⌄</span></button>
    <div class="pfpanel" id="pfPanel" role="listbox" ${open ? '' : 'hidden'}><div class="pfp-h">Your portfolios</div>${S.portfolios.map(p => `<a class="pfp-i ${p.id === act.id ? 'on' : ''}" role="option" aria-selected="${p.id === act.id}" href="#/portfolio/${p.id}">${avSpan(p, p.name)}<span class="pfp-n">${esc(p.name)}<small>${pfKind(p)} ${stats(p).hs.length} holding${stats(p).hs.length === 1 ? '' : 's'}</small></span>${p.id === act.id ? '<span class="pfp-ck">✓</span>' : ''}</a>`).join('')}<div class="amsep"></div><a class="pfp-new" href="#/create">＋ New portfolio</a></div>`; }
document.addEventListener('click', e => { const panel = $('#pfPanel'); if (!panel) return; const chip = e.target.closest('#pfChip');
  if (chip) { panel.hidden = !panel.hidden; chip.setAttribute('aria-expanded', !panel.hidden); return; }
  if (!panel.hidden) { panel.hidden = true; const c = $('#pfChip'); if (c) c.setAttribute('aria-expanded', 'false'); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { ['#kxPanel', '#pfPanel'].forEach(s => { const x = $(s); if (x) x.hidden = true; }); } });

// ---------- Cash, Deductions and Settings live inside the portfolio page as tabs (same data, no separate page) ----------
// The standalone pages (viewCashFull, viewDeductionsFull) keep their own heading and portfolio switcher; inside a tab those are stripped.
const stripHead = (html, res) => { for (const re of res) html = html.replace(re, ''); return html; };
function viewCash(id, bare) {
  const h = viewCashFull(id);
  return bare ? stripHead(h, [/^<a href="#\/portfolio\/[^"]*" class="sub">[^<]*<\/a><h1>Cash Ledger<\/h1><div class="sub">[\s\S]*?<\/div>/, /^<div class="m-nav">[\s\S]*?<\/div><h1 class="m-title">Cash ledger<\/h1>\s*<div class="m-segs m-pfsw">[\s\S]*?<\/div>/]) : h;
}
function viewDeductions(id, bare) {
  const h = viewDeductionsFull(id);
  return bare ? stripHead(h, [/^<a href="#\/home" class="sub">← Home<\/a><h1>Deductions<\/h1><div class="sub">[^<]*<\/div>/, /^<h2>By Stock<\/h2>/]).replace('<h2>By Stock</h2>', '<div class="lbl" style="margin:14px 0 6px"><b>By stock</b></div>') : h;
}
function viewEdit(id, bare) {
  const pf = getPf(id); if (!pf) return viewCreate();
  return `${bare ? '' : `<a href="#/portfolio/${pf.id}" class="sub">← ${esc(pf.name)}</a><h1>Portfolio settings</h1>`}
  ${pfProfileRow(pf)}
  ${pf.kind === 'metals' ? '' : brokerCard(pf)}
  ${pf.kind === 'metals' ? '' : `<div class="card setcard taxrow"><b>Tax status</b><div class="pprange cr-range" role="group" aria-label="Tax status">${[['filer', 'Filer 15%'], ['nonfiler', 'Non-filer 30%'], ['nonresident', 'Non-resident 15%']].map(([k, l]) => `<button type="button" data-filer="${k}" class="${dqStatus(pf) === k ? 'on' : ''}" aria-pressed="${dqStatus(pf) === k}" title="${k === 'nonresident' ? 'Non-resident with an RDA account: treated as a filer' : ''}">${l}</button>`).join('')}</div>${dqHistText(pf) ? `<div class="lbl taxhist">${esc(dqHistText(pf))} · <a href="#" data-taxreset>use only today's status</a></div>` : ''}</div>`}
  <div class="card setcard taxrow"><b>Dividends are paid to</b><div class="pprange cr-range" role="group" aria-label="Where dividends are paid">${[['bank', 'My bank account'], ['portfolio', 'This portfolio']].map(([k, l]) => `<button type="button" data-divto="${k}" class="${(dqBank(pf) ? 'bank' : 'portfolio') === k ? 'on' : ''}" aria-pressed="${(dqBank(pf) ? 'bank' : 'portfolio') === k}">${l}</button>`).join('')}</div><div class="lbl taxhist">${dqBank(pf) ? 'A new dividend is recorded as income only. Your available cash stays the same.' : 'A new dividend is added to this portfolio\'s available cash.'} Dividends you already added keep how they were recorded.</div></div>
  <div class="card setcard danger"><b>Delete portfolio</b><div class="lbl">Removes this portfolio and every trade${pf.kind === 'metals' ? '' : ', dividend and cash entry'} in it. This cannot be undone.</div><div class="row" style="justify-content:flex-start"><button class="ghost dn" id="ep_del">Delete portfolio</button></div></div>`;
}

// ---------- profile card at the bottom of the side menu: name, email and log out ----------
function paintProfile() {
  const rail = document.querySelector('.side'); if (!rail) return; let box = $('#profCard'); if (!box) { box = document.createElement('div'); box.id = 'profCard'; box.className = 'prof'; rail.appendChild(box); }
  const u = typeof CLOUD !== 'undefined' && CLOUD.user, name = avName(), email = u ? (u.email || '') : '',
    ini = esc(name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()), open = !!(box.querySelector('#profPop') && !box.querySelector('#profPop').hidden);
  box.innerHTML = `<button type="button" class="prof-b" id="profBtn" aria-haspopup="dialog" aria-expanded="${open}" title="${esc(email || name)}">${avSpan(S, name, 'prof-av')}<span class="prof-n">${esc(name.split(' ')[0])}</span></button>
    <div class="prof-pop" id="profPop" role="dialog" aria-label="Your account" ${open ? '' : 'hidden'}>${avSpan(S, name, 'prof-big')}<b>${esc(name)}</b><small>${esc(email || 'Saved on this device only')}</small>${u ? `<small class="prof-sync">${esc((CLOUD && CLOUD.status) || 'Synced to your account')}</small><button type="button" class="js-signout">Log out</button>` : ''}</div>`;
}
document.addEventListener('click', e => { const pop = $('#profPop'); if (!pop) return; const b = e.target.closest('#profBtn');
  if (b) { pop.hidden = !pop.hidden; b.setAttribute('aria-expanded', !pop.hidden); return; }
  if (!pop.hidden && !e.target.closest('#profPop')) { pop.hidden = true; const x = $('#profBtn'); if (x) x.setAttribute('aria-expanded', 'false'); } });

// keep the active tab visible when the tab row scrolls sideways (phones, narrow windows)
function centerActiveTab() { document.querySelectorAll('.pftabs, .m-seg').forEach(row => { const a = row.querySelector('a.on, button.on'); if (a && row.scrollWidth > row.clientWidth) row.scrollLeft = Math.max(0, a.offsetLeft - (row.clientWidth - a.offsetWidth) / 2); }); }

// the desktop Add menu closes when the page scrolls or the window changes size (it is pinned to the screen, so it would otherwise float over the content)
let addOpenAt = 0;
const closeAddMenu = e => { const pan = $('#addPanel'); if (!pan || pan.hidden || isM() || Date.now() - addOpenAt < 400) return; if (e && e.target && e.target.nodeType === 1 && pan.contains(e.target)) return; pan.hidden = true; const b = $('#addBtn'); if (b) b.setAttribute('aria-expanded', 'false'); };
addEventListener('scroll', closeAddMenu, { passive: true, capture: true }); addEventListener('resize', () => closeAddMenu());

// ---------- dividends found for you: exchange announcements matched against your own trades ----------
// For every stock this portfolio has traded, the announced dividends are read (book closure dates, percent of face value), then:
//  - the shares you are entitled to are the ones held on the last day a purchase still settles before the book closure starts
//    (T+1 settlement: two business days before the closure begins; public holidays are not taken into account),
//  - the estimated cash is shares x dividend per share, less dividend tax (15% for filers, 30% for non-filers; changeable),
//  - once the closure has started the dividend waits for the user's confirmation (amount and date can be corrected); only then is it recorded as a payout and added to cash.
const DIVC = {};
async function actionsOf(sym) { const c = DIVC[sym]; if (c && Date.now() - c.at < 30 * 60e3) return c.list; let list = []; try { const r = await fetch('/api/actions/' + encodeURIComponent(sym)); list = r.ok ? await r.json() : []; } catch (e) { } DIVC[sym] = { at: Date.now(), list: Array.isArray(list) ? list : [] }; return DIVC[sym].list; }
const dqAdd = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dqPrevBiz = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); while (n > 0) { d.setUTCDate(d.getUTCDate() - 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) n--; } return d.toISOString().slice(0, 10); };
const dqLots = (pf, sym, date) => openLots({ trades: pf.trades.filter(t => t.sym === sym && t.date <= date) }, sym); // shares still held at the end of that day, oldest buys first
// Dividend tax withheld at source: 15% for filers and 30% for non-filers; dividends of the listed power producers (IPPs) are taxed at half those rates (7.5% / 15%).
// Each portfolio has its own filer status (Portfolio > Settings). The rate is an estimate: the confirmation form lets you correct the amount that really arrived.
const DQ_IPP = new Set(['KAPCO', 'NPL', 'NCPL', 'LPL', 'PKGP', 'SPWL', 'EPQL', 'ALTN', 'KOHE', 'TSPL']);
const dqStatusBase = pf => !pf ? 'filer' : pf.taxStatus || (pf.filer === false ? 'nonfiler' : 'filer'), DQ_RATES = [0, 7.5, 15, 30];
// pf.taxHistory = [{ from: 'YYYY-MM-DD', status }]: the filer status in force on a date (dividend tax is withheld at the status of the payment date); without it the one status in Settings counts for every date
const dqStatusAt = (pf, date) => { const h = pf && Array.isArray(pf.taxHistory) ? [...pf.taxHistory].sort((a, b) => a.from.localeCompare(b.from)) : []; if (!h.length) return dqStatusBase(pf); let st = h[0].status; for (const x of h) if (x.from <= (date || today())) st = x.status; return st; };
const dqStatus = pf => dqStatusAt(pf, today()), dqFiler = pf => dqStatus(pf) !== 'nonfiler';
const dqStatusNames = { filer: 'Filer', nonfiler: 'Non-filer', nonresident: 'Non-resident (RDA)' };
const dqHistText = pf => { const h = Array.isArray(pf.taxHistory) ? [...pf.taxHistory].sort((a, b) => a.from.localeCompare(b.from)) : []; return h.length > 1 ? h.map((x, i) => (i ? 'from ' + new Date(x.from + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + ': ' : 'Started as ') + dqStatusNames[x.status]).join(' · ') : ''; };
const dqLast = (pf, sym) => [...(pf.dividends || [])].filter(d => d.sym === sym && d.gross > 0 && d.tax != null && d.date).sort((a, b) => b.date.localeCompare(a.date))[0];
const dqSnap = (l) => { const r = l.tax / l.gross * 100, s = DQ_RATES.reduce((b, x) => Math.abs(x - r) < Math.abs(b - r) ? x : b, 15); return Math.abs(s - r) < 1.5 ? s : null; }; // 15 / 30 per cent (half for power producers), allowing for rounding
const dqLearned = (pf, sym) => { const l = dqLast(pf, sym); return !!l && dqSnap(l) != null; };
const dqRateInfo = (pf, sym, date) => { const st = dqStatusAt(pf, date), base = (st === 'nonfiler' ? 30 : 15) / (DQ_IPP.has(sym) ? 2 : 1);
  const seen = [...(pf && pf.dividends || []).filter(d => d.sym === sym && d.gross > 0 && d.tax != null && d.date).map(d => ({ date: d.date, rate: dqSnap({ gross: d.gross, tax: d.tax }) })), ...((pf && pf.taxEvidence) || []).filter(x => x.sym === sym)].filter(x => x.rate != null).sort((a, b) => b.date.localeCompare(a.date));
  for (const x of seen) if (dqStatusAt(pf, x.date) === st) return { rate: x.rate, learned: true }; return { rate: base, learned: false }; };
const dqRate = (pf, sym, date) => dqRateInfo(pf, sym, date || today()).rate;
const dqRateOld = (pf, sym) => { const l = dqLast(pf, sym), s = l ? dqSnap(l) : null; return s != null ? s : pf && pf.dqRates && pf.dqRates[sym] != null ? pf.dqRates[sym] : (dqFiler(pf) ? 15 : 30) / (DQ_IPP.has(sym) ? 2 : 1); }; // pf.dqRates: the rate per company read from a CDC dividend report (the issuer's record can differ from the portfolio's filer status)
const dqBank = pf => pf.divTo !== 'portfolio'; // Settings > Dividends are paid to: the bank account (default, cash is not touched) or this portfolio's cash
const dqMoney = v => 'Rs ' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dqDate = d => d ? new Date(d + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const dqLabel = d => { const t = d.tag ? String(d.tag).replace(/^f(inal)?$/i, 'Final').replace(/^i(nterim)?$/i, 'Interim') : ''; return `${t ? t[0].toUpperCase() + t.slice(1) + ' ' : ''}${d.pct}%`; };
// how far back announced dividends are looked at: 10 weeks normally; back to the first trade (at most 13 months) while nothing has been confirmed yet, or when the portfolio asked for earlier ones
const dqLook = pf => { if (pf.dqAll || !(pf.dividends || []).length) { const first = pf.trades.reduce((m, x) => x.date && x.date < m ? x.date : m, '9999-12-31'); return first === '9999-12-31' ? 75 : Math.max(75, Math.min(400, Math.ceil((Date.parse(today() + 'T12:00:00Z') - Date.parse(first + 'T12:00:00Z')) / 864e5) + 14)); } return 75; };
// A dividend announced as "250%" is a percentage of the share's FACE value, and the server estimates Rs per share as if every face value were Rs 10 (perShareFV10).
// After a share split the face value is smaller (LUCK went from Rs 10 to Rs 2 in April 2025: 250% is Rs 5 a share, not Rs 25), and some companies simply have another face value (SYM Rs 1, NATF Rs 5).
// dqFactor(sym, date) is the number to multiply that estimate by: first what your own recorded dividends show for the company, else the splits seen in its price history, else 1.
const DQSP = {}, DQ_OK = [0.1, 0.2, 0.25, 0.5, 1];
async function dqSplits(sym) { // price-history jumps of a round ratio that no bonus announcement explains are splits
  if (DQSP[sym]) return DQSP[sym]; let ev = [], acts = []; try { const r = await fetch('/api/chart/' + encodeURIComponent(sym) + '?range=ALL'); const j = r.ok ? await r.json() : {}; ev = (j.adjustments || []).filter(e => e.date >= '2019-01-01'); acts = await actionsOf(sym); } catch (e) { }
  return DQSP[sym] = ev.filter(e => [2, 3, 4, 5, 10].some(x => Math.abs(e.ratio - x) < 0.06 * x) && !acts.some(a => a.bonusPct && Math.abs(1 + a.bonusPct / 100 - e.ratio) < 0.08 * e.ratio && a.bookFrom && Math.abs(Date.parse(a.bookFrom) - Date.parse(e.date)) < 75 * 864e5));
}
async function dqLearned2(sym) { // the face-value factor your own recorded dividends imply (latest one that is a plausible factor)
  const acts = (await actionsOf(sym)).filter(a => a.dividends && a.dividends.length && a.bookFrom && (Array.isArray(a.perShare) || Array.isArray(a.perShareFV10))), found = [];
  (S.portfolios || []).forEach(p => (p.dividends || []).forEach(d => { if (d.sym !== sym || !(d.qty > 0) || !(d.gross > 0) || !d.date) return; const a = acts.filter(x => x.bookFrom <= d.date && Date.parse(d.date) - Date.parse(x.bookFrom) < 90 * 864e5).sort((x, y) => y.bookFrom.localeCompare(x.bookFrom))[0]; if (!a) return;
    const base = (Array.isArray(a.perShare) ? a.perShare : a.perShareFV10).reduce((s, x) => s + x, 0); if (!(base > 0)) return; const k = d.gross / d.qty / base, ok = DQ_OK.find(v => Math.abs(k - v) < 0.04 * v); if (ok != null) found.push({ date: d.date, from: a.bookFrom, k: ok }); }));
  return found.sort((x, y) => y.date.localeCompare(x.date))[0] || null;
}
async function dqFactor(sym, bookFrom, a) { const L = await dqLearned2(sym); if (L && bookFrom >= L.from) return L.k; if (a && Array.isArray(a.perShare)) return 1; const sp = await dqSplits(sym); return 1 / sp.filter(e => e.date <= bookFrom).reduce((p, e) => p * e.ratio, 1); }
async function dividendsFor(pf, lookOverride) {
  const t = today(), out = [], syms = [...new Set(pf.trades.map(x => x.sym))], skip = new Set(pf.divSkip || []), ledger = (typeof ledgerOf === 'function' ? ledgerOf(pf) : []).filter(r => r[0] === 'Dividend');
  // Ledger "Dividend" rows for a non-imported portfolio are just pf.dividends re-shaped (divRow, id 'd:'+d.id) — so a
  // row backed by an `auto`-tagged dividend must be skipped here too, for the same reason as the pf.dividends check
  // below, or confirming one of two upcoming dividends for the same symbol would wrongly hide the other via this
  // second, separate fallback. Only genuinely-imported ledger rows (no backing pf.dividends id) keep matching by date.
  const autoIds = new Set(pf.dividends.filter(d => d.auto).map(d => 'd:' + d.id));
  const look = lookOverride != null ? lookOverride : dqLook(pf);
  for (const sym of syms) { if (typeof isMetal === 'function' && isMetal(sym)) continue; const list = await actionsOf(sym);
    for (const a of list) { if (!a.dividends || !a.dividends.length || !a.bookFrom) continue; const from = a.bookFrom, to = a.bookTo || a.bookFrom; if (to < dqAdd(t, -look)) continue; // older than the lookback window: treated as history
      const cut = dqPrevBiz(from, 2), lots = dqLots(pf, sym, cut), qty = lots.reduce((s, l) => s + l.qty, 0), late = pf.trades.filter(x => x.sym === sym && x.type === 'BUY' && x.date > cut && x.date <= t).reduce((s, x) => s + x.qty, 0);
      if (qty <= 0) continue; const key = `${sym}|${from}|${a.dividends.map(d => d.pct + (d.tag || '')).join('+')}`; if (skip.has(key)) continue;
      const near = dqAdd(from, -21); // a payout you typed in yourself may carry the announcement date instead of the pay date
      // The date-proximity fallback below is only for dividends with no `auto` key (manual/imported entries, matched
      // by date since they aren't linked to a specific announcement). A dividend that DOES have an `auto` key was
      // confirmed through this very flow for one specific announcement, so it must only match that exact key —
      // otherwise confirming one of two upcoming dividends for the same symbol (e.g. two book closures close
      // together) could wrongly hide the other, since its date would also fall within this one's "near" window.
      if (pf.dividends.some(d => d.auto === key || (!d.auto && d.sym === sym && d.date && d.date >= near)) || ledger.some(r => r[1] === sym && r[2] >= near && !autoIds.has(r[6]))) continue; // already recorded
      const fv = Array.isArray(a.perShareFV10) && a.perShareFV10.length === a.dividends.length ? a.perShareFV10 : a.dividends.map(d => d.pct / 10), dps = (Array.isArray(a.perShare) && a.perShare.length === a.dividends.length ? a.perShare : fv).reduce((s, x) => s + x, 0) * await dqFactor(sym, a.bookFrom, a), ri = dqRateInfo(pf, sym, dqAdd(to, 14)), rate = ri.rate, gross = Math.round(qty * dps * 100) / 100, tax = Math.round(gross * rate) / 100;
      out.push({ key, sym, name: (typeof stock === 'function' ? (stock(sym) || {}).n : '') || a.name || '', tags: a.dividends, dps, qty, lots, late, cut, from, to, payBy: dqAdd(to, 14), gross, tax, rate, learned: ri.learned, net: Math.round((gross - tax) * 100) / 100, status: t < from ? 'upcoming' : 'pending', soon: t <= cut }); } }
  return out.sort((x, y) => (x.status === y.status ? x.from.localeCompare(y.from) : x.status === 'pending' ? -1 : 1));
}
function divqRow(d) {
  const st = d.status === 'pending', lots = d.lots.map(l => `<span>${l.qty.toLocaleString()} sh${l.opening ? ' · opening position' : ' · bought ' + dqDate(l.date)}</span>`).join('');
  return `<div class="dqrow ${d.status}" data-dq="${esc(d.key)}"><div class="dqhead">${avatar(d.sym)}<div class="dqid"><b>${esc(d.sym)}</b><small>${esc(d.name)}</small></div><span class="dqchip ${d.status}">${st ? 'Awaiting payment' : d.soon ? 'Upcoming · you qualify' : 'Upcoming'}</span></div>
    <div class="dqbody"><div class="dqcol"><small>Dividend</small><b>${d.tags.map(dqLabel).join(' + ')}</b><span>Rs ${d.dps.toFixed(2)} a share</span></div>
      <div class="dqcol"><small>Your shares</small><b>${d.qty.toLocaleString()}</b><span class="dqlots">${lots}</span>${d.late ? `<span class="dqnote">${d.late.toLocaleString()} bought after ${dqDate(d.cut)}: not eligible</span>` : ''}</div>
      <div class="dqcol"><small>Book closure</small><b>${dqDate(d.from)}</b><span>to ${dqDate(d.to)}</span><span>${d.soon ? `buy by ${dqDate(d.cut)} to qualify` : `cut-off was ${dqDate(d.cut)}`}</span></div>
      <div class="dqcol dqamt"><small>You get about</small><b class="up">${dqMoney(d.net)}</b><span>${dqMoney(d.gross)} − ${dqMoney(d.tax)} tax (${d.rate}%${d.learned ? ', as withheld on your last ' + esc(d.sym) + ' payout' : DQ_IPP.has(d.sym) ? ', power producer rate' : ''})</span><span>usually paid by ${dqDate(d.payBy)}</span></div></div>
    <div class="dqact">${st ? `<button type="button" class="sm" data-dqok="${esc(d.key)}">Confirm received</button>` : '<span class="lbl">You can confirm it once the book closure has started.</span>'}<button type="button" class="sm ghost" data-dqskip="${esc(d.key)}">Not for me</button></div></div>`;
}
const divqHead = pf => `<div class="row wrap dqtop"><div><b>Dividends for you</b><div class="lbl">Found from exchange announcements and your own buying dates. Nothing is added to your portfolio until you confirm.</div></div><span class="lbl dqtax">Tax estimate: <b>${{ filer: 'Filer · 15%', nonfiler: 'Non-filer · 30%', nonresident: 'Non-resident (RDA) · 15%' }[dqStatus(pf)]}</b> <a href="#" data-dqset="1">change in Settings</a></span></div>`;
let dvTab = 'for'; // Payouts: 'for' = dividends for you and upcoming ones, 'rec' = received
const dvTabsHtml = pf => { const tabs = [['for', 'For you & upcoming'], ['rec', `Received${pf.dividends.length ? ' ' + pf.dividends.length : ''}`]]; return `<div class="tabs dvtabs" role="tablist" aria-label="Payouts">${tabs.map(([k, l]) => `<a href="#" role="tab" data-dvt="${k}" aria-selected="${k === dvTab}" class="${k === dvTab ? 'on' : ''}">${l}</a>`).join('')}</div>`; };
document.addEventListener('click', e => { const a = e.target.closest('[data-dvt]'); if (a) { e.preventDefault(); dvTab = a.dataset.dvt; render(); } });
function divqSlot(pf) { setTimeout(() => divqFill(pf.id)); return `<div class="card divq" id="divq" data-pf="${pf.id}">${divqHead(pf)}<div class="dqskel">${[0, 1, 2].map(() => '<div class="dqskrow"><i></i><i></i><i></i></div>').join('')}</div></div>`; }
let DQ = { pf: null, list: [] };
const DQ_TIMEOUT_MS = 20000;
function withTimeout(p, ms) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]); }
async function divqFill(id) {
  const box = $('#divq'); if (!box || box.dataset.pf !== id) return; const pf = getPf(id); if (!pf) return;
  box.innerHTML = `${divqHead(pf)}<div class="dqskel">${[0, 1, 2].map(() => '<div class="dqskrow"><i></i><i></i><i></i></div>').join('')}</div>`;
  let list = null; try { list = await withTimeout(dividendsFor(pf), DQ_TIMEOUT_MS); } catch (e) { list = null; }
  const b2 = $('#divq'); if (!b2 || b2.dataset.pf !== id) return;
  if (list == null) { // either the lookup threw, or it didn't finish within DQ_TIMEOUT_MS — either way this is a failure to load, not "nothing found", so say so and offer a retry instead of leaving the skeleton up forever
    b2.querySelector('.dqskel').outerHTML = `<div class="dqerr"><div class="lbl">Could not check for upcoming dividends right now — this can happen if a lot of holdings need checking or the connection is slow.</div><button type="button" class="sm" id="dqRetry">Retry</button></div>`;
    const r = b2.querySelector('#dqRetry'); if (r) r.onclick = () => divqFill(id); return; }
  DQ = { pf: id, list }; const n = (pf.divSkip || []).length;
  b2.querySelector('.dqskel').outerHTML = `<div class="dqlist">${list.length ? list.map(divqRow).join('') : '<div class="empty">No dividends to confirm right now. When a company you hold announces one, it shows here with the shares you qualify for.</div>'}${n ? `<div class="lbl dqrest">${n} dismissed · <a href="#" id="dqRestore">Show them again</a></div>` : ''}</div>`;
}
document.addEventListener('click', async e => { const ok = e.target.closest('[data-dqok]'), sk = e.target.closest('[data-dqskip]'), rs = e.target.closest('#dqRestore'); if (!ok && !sk && !rs) return; e.preventDefault();
  const pf = getPf(DQ.pf || ($('#divq') && $('#divq').dataset.pf)); if (!pf) return;
  if (rs) { pf.divSkip = []; save(); divqFill(pf.id); return; }
  const d = DQ.list.find(x => x.key === (ok || sk).dataset.dqok || x.key === (ok || sk).dataset.dqskip); if (!d) return;
  if (sk) { if (!(await askConfirm({ title: `Hide the ${d.sym} dividend?`, text: 'You can show dismissed ones again from this card.', ok: 'Hide it', danger: false, icon: CFM_LIST }))) return; (pf.divSkip = pf.divSkip || []).push(d.key); save(); divqFill(pf.id); return; }
  const net = d.net, dflt = today();
  openForm(`<h2>Confirm ${esc(d.sym)} dividend <span class="lbl">· ${esc(pf.name)}</span></h2>
    <div class="lbl" style="margin-bottom:8px">${d.tags.map(dqLabel).join(' + ')} (Rs ${d.dps.toFixed(2)} a share) on ${d.qty.toLocaleString()} shares: ${dqMoney(d.gross)} before tax, about ${dqMoney(d.net)} after ${dqMoney(d.tax)} tax (${d.rate}%).</div>
    <label class="lbl">Amount that reached your account (Rs)<input id="f_amt" type="number" min="0" step="0.01" value="${net.toFixed(2)}"></label><label class="lbl">Zakat deducted, if any (Rs)<input id="f_zk" type="number" min="0" step="0.01" placeholder="0"></label><label class="lbl">Date received<input id="f_date" type="date" value="${dflt}" max="${today()}"></label>
    <label class="fcheck"><input type="checkbox" id="f_bank" ${dqBank(pf) ? 'checked' : ''}> Paid to my bank account, not to the broker (cash stays the same)</label><div id="f_err" class="dn" role="alert" style="font-size:13px;min-height:1em"></div>`, f => {
    const amount = +f('amt'), date = f('date'), err = m => { const el = $('#f_err'); if (el) el.textContent = m; return false; };
    if (!(amount > 0)) return err('Enter an amount above zero.'); if (!date) return err('Pick the date it arrived.'); if (date > today()) return err('The date cannot be in the future.');
    const zk = Math.max(0, +f('zk') || 0), bank = !!($('#f_bank') && $('#f_bank').checked), tax = +Math.max(0, d.gross - amount - zk).toFixed(2); // what was really withheld is whatever is missing from the gross
    pf.dividends.push({ id: uid(), sym: d.sym, amount, date, own: true, auto: d.key, gross: d.gross, tax, ...(zk ? { zakat: zk } : {}), qty: d.qty, ...(bank ? { bank: true } : {}), note: `${d.tags.map(dqLabel).join(' + ')} · ${d.qty.toLocaleString()} sh` }); if (!bank) pf.cash += amount; }, 'Add to my payouts');
});

document.addEventListener('click', e => { const dt = e.target.closest('[data-divto]'); if (dt) { const m1 = (location.hash || '').split('/'), p1 = getPf(m1[2]) || getPf(m1[1]); if (p1) { p1.divTo = dt.dataset.divto === 'portfolio' ? 'portfolio' : 'bank'; save(); render(); } return; }
  const r = e.target.closest('[data-taxreset]'); if (r) { e.preventDefault(); const m0 = (location.hash || '').split('/'), p0 = getPf(m0[2]) || getPf(m0[1]); if (p0) { p0.taxStatus = dqStatus(p0); p0.filer = p0.taxStatus !== 'nonfiler'; p0.taxHistory = []; save(); render(); } return; }
  const b = e.target.closest('[data-filer]'); if (!b) return; const m = (location.hash || '').split('/'), pf = getPf(m[2]) || getPf(m[1]); if (!pf) return;
  const k = ['filer', 'nonfiler', 'nonresident'].includes(b.dataset.filer) ? b.dataset.filer : b.dataset.filer === 'no' ? 'nonfiler' : 'filer', old = dqStatus(pf); if (k === old) return;
  openForm(`<h2>Tax status: ${dqStatusNames[k]} <span class="lbl">· ${esc(pf.name)}</span></h2><label class="lbl">Applies to<select id="f_how"><option value="from">dividends paid from a date</option><option value="all">every dividend of this portfolio (it was always ${dqStatusNames[k]})</option></select></label><label class="lbl">From<input id="f_date" type="date" value="${today()}"></label><div class="lbl">Dividends paid before the date keep ${dqStatusNames[old]}. A payout you already confirmed keeps the tax it really had. The Payouts tab follows this at once.</div>`, f => {
    const how = f('how'), date = f('date') || today(); if (how === 'all') pf.taxHistory = [{ from: '0000-01-01', status: k }]; else { const h = (Array.isArray(pf.taxHistory) && pf.taxHistory.length ? pf.taxHistory : [{ from: '0000-01-01', status: old }]).filter(x => x.from < date); h.push({ from: date, status: k }); pf.taxHistory = h; }
    pf.taxStatus = dqStatusAt(pf, today()); pf.filer = pf.taxStatus !== 'nonfiler'; }, 'Save'); });
document.addEventListener('click', e => { if (!e.target.closest('[data-dqset]')) return; e.preventDefault(); pfTab = 'settings'; render(); });

document.addEventListener('click', e => { const r = e.target.closest('[data-pfset]'); if (r) pfTab = 'settings'; });

// ---------- Create Portfolio popup ----------
function createPfSheet() {
  const sh = $('#sheet'); sh.oninput = null; sh.onchange = null; sh.className = 'sheet cpf'; delete sh.dataset.prof;
  sh.innerHTML = `<button type="button" class="cpf-x" id="cpfX" aria-label="Close">✕</button><h2>Create Portfolio</h2>
    <div class="cpf-k" id="cpfKind" role="group" aria-label="Portfolio type"><button type="button" data-k="stocks" class="on">Stocks (PSX)</button><button type="button" data-k="metals">Commodities</button><button type="button" data-k="funds">Mutual Funds</button></div>
    <label class="cpf-l"><span>Portfolio Name</span><input id="cpfName" type="text" maxlength="40" placeholder="e.g. My Savings" autocomplete="off"></label>
    <label class="cpf-l" id="cpfCashRow"><span>Initial Amount <em>(Optional)</em></span><input id="cpfCash" type="number" min="0" step="any" inputmode="decimal" placeholder="Amount in PKR"></label>
    <label class="cpf-l"><span>Description <em>(Optional)</em></span><textarea id="cpfDesc" rows="3" maxlength="200" placeholder="Brief description of this portfolio"></textarea></label>
    <div id="cpfErr" class="dn" role="alert" style="font-size:13px;min-height:1.2em"></div>
    <div class="cpf-f"><button type="button" class="ghost" id="cpfDiscard">Discard</button><button type="button" id="cpfOk">Create</button></div>`;
  $('#modal').classList.remove('hidden');
  const shut = () => { closeForm(); if ((location.hash || '').split('/')[1] === 'create') location.hash = '#/portfolio'; };
  $('#cpfX').onclick = $('#cpfDiscard').onclick = shut;
  sh.querySelectorAll('#cpfKind [data-k]').forEach(b => b.onclick = () => { sh.querySelectorAll('#cpfKind button').forEach(x => x.classList.toggle('on', x === b)); const m = b.dataset.k === 'metals'; $('#cpfCashRow').classList.toggle('hidden', m); $('#cpfName').placeholder = m ? 'e.g. Gold savings' : b.dataset.k === 'funds' ? 'e.g. Mutual Funds' : 'e.g. My Savings'; });
  const ok = () => { const n = $('#cpfName').value.trim(), err = t => { $('#cpfErr').textContent = t; };
    if (!n) return err('Give the portfolio a name.'); if (S.portfolios.some(p => p.name.toLowerCase() === n.toLowerCase())) return err('You already have a portfolio with that name.');
    const k0 = (sh.querySelector('#cpfKind .on') || {}).dataset.k, kind = k0 === 'metals' ? 'metals' : k0 === 'funds' ? 'funds' : 'stocks', c0 = kind === 'metals' ? 0 : (+$('#cpfCash').value || 0), id = uid(), desc = $('#cpfDesc').value.trim();
    S.portfolios.push({ id, name: n, kind, cash: c0, deposits: c0, trades: [], dividends: [], fixed: {}, ...(desc ? { desc } : {}) }); save(); closeForm(); location.hash = '#/portfolio/' + id; };
  $('#cpfOk').onclick = ok; sh.onkeydown = e => { if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); ok(); } else if (e.key === 'Escape') shut(); };
  setTimeout(() => { const i = $('#cpfName'); if (i && !isM()) i.focus(); });
}
document.addEventListener('click', e => { const a = e.target.closest('a[href="#/create"]'); if (a) { e.preventDefault(); createPfSheet(); } }, true);

// drag a portfolio card up or down by its grip; it stays inside its own group (Equities / Commodities)
(() => { let d = null;
  document.addEventListener('click', e => { if (e.target.closest('.pfw-grip')) { e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener('pointerdown', e => { const g = e.target.closest('.pfw-grip'); if (!g) return; e.preventDefault(); const c = g.closest('.pfw'); d = { c, box: c.parentNode, id: e.pointerId }; c.classList.add('pfdrag'); try { g.setPointerCapture(e.pointerId); } catch (x) {} });
  document.addEventListener('pointermove', e => { if (!d) return; e.preventDefault(); const sib = [...d.box.children].filter(x => x !== d.c && x.classList.contains('pfw')); let before = null; for (const x of sib) { const r = x.getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { before = x; break; } }
    if (before) { if (d.c.nextElementSibling !== before) d.box.insertBefore(d.c, before); } else if (sib.length && d.c !== d.box.lastElementChild) d.box.appendChild(d.c);
    const r = d.box.getBoundingClientRect(); if (e.clientY < 70) scrollBy(0, -12); else if (e.clientY > innerHeight - 70) scrollBy(0, 12); }, { passive: false });
  const end = () => { if (!d) return; d.c.classList.remove('pfdrag'); const ord = [...d.box.children].filter(x => x.dataset.pfid).map(x => x.dataset.pfid), mine = new Set(ord), pool = ord.map(id => S.portfolios.find(p => p.id === id)); let i = 0;
    S.portfolios = S.portfolios.map(p => mine.has(p.id) ? pool[i++] : p); d = null; save(); };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
})();

// ---------- save and restore ONE portfolio: only the portfolio on screen is touched, never the others ----------
(() => {
  const cur = () => getPf((location.hash.split('/')[2] || '').split('?')[0]), clone = x => JSON.parse(JSON.stringify(x));
  const KEYS = ['trades', 'dividends', 'cashLog', 'cash', 'deposits', 'fixed', 'broker', 'feeCfg', 'taxStatus', 'filer', 'divSkip', 'desc']; // everything except the id, name and picture
  const kindWord = k => k === 'metals' ? 'commodities' : k === 'funds' ? 'mutual funds' : 'stocks';
  document.addEventListener('click', e => {
    if (e.target.closest('#pfExport,[data-pfexport]')) { const pf = cur(); if (!pf) return;
      // a fund symbol only means something through S.funds (name, category, AMC, NAV) — unlike a PSX symbol, which the site already knows.
      // Without bundling those entries too, restoring this file anywhere they are not already registered leaves every holding priced at Rs 0.
      const extra = {}; if (pf.kind === 'funds' && S.funds) { const syms = new Set([...pf.trades.map(t => t.sym), ...pf.dividends.map(d => d.sym)]); const funds = {}; syms.forEach(s => { if (S.funds[s]) funds[s] = S.funds[s]; }); if (Object.keys(funds).length) extra.funds = funds; }
      const blob = new Blob([JSON.stringify({ app: 'zarfolio', kind: 'portfolio', version: 1, savedAt: new Date().toISOString(), portfolio: pf, ...extra }, null, 1)], { type: 'application/json' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'zarfolio-' + (pf.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'portfolio') + '-' + today() + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); return; }
    if (!e.target.closest('#pfRestore,[data-pfrestore]')) return; const pf = cur(); if (!pf) return;
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
    inp.onchange = async () => { const f = inp.files[0]; if (!f) return;
      try { const o = JSON.parse(await f.text()); if (!o || o.app !== 'zarfolio') throw new Error('This is not a Zarfolio file.');
        let list = o.portfolio ? [o.portfolio] : o.data && Array.isArray(o.data.portfolios) ? o.data.portfolios : []; list = list.filter(p => p && Array.isArray(p.trades) && Array.isArray(p.dividends)); if (!list.length) throw new Error('No portfolio found in this file.');
        let src = list.length === 1 ? list[0] : list.find(p => p.name === pf.name); if (!src) { const n = await askChoice({ title: 'Which portfolio?', text: 'This file holds several portfolios. Pick the one to restore into "' + pf.name + '".', choices: list.map(p => ({ label: p.name, sub: p.trades.length + ' trades, ' + p.dividends.length + ' dividends' })) }); src = n >= 0 ? list[n] : null; if (!src) return; if (!src) return; }
        if ((src.kind || 'stocks') !== (pf.kind || 'stocks')) throw new Error('That is a ' + kindWord(src.kind) + ' portfolio, and this one is not.');
        if (!(await askConfirm({ title: 'Replace this portfolio?', text: 'Replace the trades, dividends and cash of "' + pf.name + '" with the saved copy of "' + src.name + '" (' + src.trades.length + ' trades, ' + src.dividends.length + ' dividends)? Your other portfolios are not touched.', ok: 'Replace' }))) return;
        try { localStorage.setItem('zarfolio-v1-before-pf-restore', JSON.stringify({ at: new Date().toISOString(), portfolio: pf })); } catch (err) { }
        KEYS.forEach(k => { if (k in src) pf[k] = clone(src[k]); else delete pf[k]; });
        if (pf.kind === 'funds') { // bring back any fund registry entries the file carried, and backfill a usable stub for anything still missing (an older export, or a fund removed since)
          S.funds = S.funds || {}; if (o.funds) Object.entries(o.funds).forEach(([sym, f]) => { if (!S.funds[sym]) S.funds[sym] = f; });
          const syms = new Set([...pf.trades.map(t => t.sym), ...pf.dividends.map(d => d.sym)]);
          syms.forEach(sym => { if (S.funds[sym]) return; const last = [...pf.trades].filter(t => t.sym === sym).sort(tradeCmp).at(-1);
            S.funds[sym] = { name: sym, category: 'Other', amc: '', nav: last ? last.price : 0, navDate: last ? last.date : today(), cashPct: 0 }; if (typeof fundRecordNav === 'function' && last) fundRecordNav(sym, last.date, last.price); });
        }
        save(); render();
      } catch (err) { askInfo({ title: 'Could not restore', text: err.message }); } };
    inp.click(); });
})();

// the sticky bar under the top bar sits exactly below it, whatever height the top bar has on this screen (text size, zoom)
(() => { const set = () => { const e = document.querySelector('.stick'); if (e) document.documentElement.style.setProperty('--sticky-h', Math.round(e.getBoundingClientRect().height) + 'px'); };
  const start = () => { set(); const e = document.querySelector('.stick'); if (e && window.ResizeObserver) new ResizeObserver(set).observe(e); addEventListener('resize', set); setTimeout(set, 1500); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start(); })();
