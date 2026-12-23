// Mutual funds. A fund is tracked like a stock (units = shares, NAV = price) but it is not on PSX, so there is no live feed:
// FUND_CATALOG (fund-catalog.js) lists every open-end fund MUFAP publishes (symbol, name, category, AMC) pulled from mufap.com.pk;
// you pick one from that list and type in its current NAV, which you then update by hand whenever you check mufap.com.pk again.
// Funds live in S.funds = { SYMBOL: { name, category, amc, nav, navDate, cashPct } } and are resolved by stock() (app.js) directly from there,
// so holdings, stats, the Asset Allocation donut and every chart work without special cases — only buying/selling and NAV entry are special here.
// cashPct (optional, 0 by default): most funds — even a "gold fund" or "equity fund" — keep a slice of their assets as plain bank deposits for liquidity
// (e.g. Mahaana Islamic Gold Fund runs about 90% gold / 10% bank deposits per its own factsheet). That slice doesn't belong in the Commodity/Equity bucket
// of the Asset Allocation donut, so assetClassCard (pfpages.js) splits a fund's value by cashPct before bucketing it.
// Loaded before pfpages.js / tradeui.js; uses app.js helpers (openForm, stock, save, render, esc, num, dstr, today, askConfirm, askInfo, isM) at call time.

const isFund = sym => !!(S.funds && S.funds[sym]);
// Asset classes the dashboard's Asset Allocation chart (assetClassCard, pfpages.js) can show. Each row is [key, label, CSS color variable (styles.css :root)].
// To support a new directly-held asset class later (crypto, real estate, …), add a row here and a case in assetClassCard's bucketOf — nothing else changes.
const AC_CLASSES = [['eq', 'Equity', '--ac-eq'], ['cm', 'Commodity', '--ac-cm'], ['mm', 'Money Market', '--ac-mm'], ['mf', 'Mutual Funds', '--ac-mf'], ['re', 'Property', '--ac-re'], ['cr', 'Crypto', '--ac-cr'], ['other', 'Other Assets', '--ac-other'], ['cash', 'Cash', '--ac-cash']];
// which Asset Allocation bucket a fund's category rolls into: a money-market fund is its own class, every other fund category (equity, gold/commodity,
// income, balanced, asset allocation, index tracker, fund of funds, pension, capital protected, other) is still a fund holding, not a direct asset,
// so it rolls up as "Mutual Funds" rather than being counted as Equity/Commodity itself.
function fundBucket(cat) {
  const c = String(cat || '').toLowerCase();
  if (/money market/.test(c)) return 'mm';
  return 'mf';
}
const fundPoolStocks = () => Object.keys(S.funds || {}).sort().map(stock);
// every NAV you enter (via a trade or Manage Funds) is kept, not just overwritten, so a real value-over-time chart can build up on its own —
// no external source needed, since a trade or an NAV edit already tells us exactly what the fund was worth that day.
function fundRecordNav(sym, date, nav) {
  if (!(nav > 0) || !date || !(S.funds && S.funds[sym])) return;
  const f = S.funds[sym], h = f.navHistory = f.navHistory || [];
  const i = h.findIndex(x => x[0] === date); if (i >= 0) h[i][1] = nav; else h.push([date, nav]);
  h.sort((a, b) => a[0].localeCompare(b[0])); if (h.length > 3650) h.splice(0, h.length - 3650);
}
// A fund symbol only means anything through its S.funds registry entry (name/category/AMC/NAV) — a trade or dividend
// recorded against a symbol that was never registered there (an import path that didn't go through Add Fund, or an
// older/partial cloud sync) prices that holding at Rs 0 with no error, same shape as the Export/Restore bug fixed
// 2026-10-21. This finds and backfills any such gap on boot: known catalog funds get their real name/category/AMC,
// anything else gets the same generic stub Restore already uses (name=symbol, last trade's own price as the NAV).
function fundBackfillRegistry() {
  if (!S.portfolios) return; S.funds = S.funds || {}; let changed = false;
  S.portfolios.filter(p => p.kind === 'funds').forEach(pf => {
    const syms = new Set([...(pf.trades || []).map(t => t.sym), ...(pf.dividends || []).map(d => d.sym)]);
    syms.forEach(sym => { if (S.funds[sym]) return;
      const cat = FUND_CATALOG.find(c => c[0] === sym), last = [...pf.trades].filter(t => t.sym === sym).sort(tradeCmp).at(-1);
      S.funds[sym] = cat ? { name: cat[1], category: cat[2], amc: cat[3], nav: last ? last.price : 0, navDate: last ? last.date : today(), cashPct: 0 }
        : { name: sym, category: 'Other', amc: '', nav: last ? last.price : 0, navDate: last ? last.date : today(), cashPct: 0 };
      if (last) fundRecordNav(sym, last.date, last.price); changed = true; }); });
  return changed;
}

// ---------- Add a fund: search the catalog, then enter its current NAV ----------
function fundAddForm(edit) {
  const e = edit || null;
  if (e) { // editing an already-registered fund: NAV, date and the cash-held split can change; name/category/AMC are fixed
    openForm(`<h2>Update NAV</h2><div class="lbl" style="margin-bottom:10px"><b>${esc(e.name)}</b><br>${esc(e.category || '')}${e.amc ? ' · ' + esc(e.amc) : ''}</div>
      <div class="row2"><label class="lbl">Current NAV (Rs)<input id="f_fnav" type="number" step="0.0001" min="0" value="${e.nav || ''}"></label>
      <label class="lbl">As of<input id="f_fdate" type="date" value="${e.navDate || today()}"></label></div>
      <label class="lbl">Cash / bank deposits held in this fund <em>(%, optional)</em><input id="f_fcash" type="number" min="0" max="100" step="1" placeholder="0" value="${e.cashPct || ''}"></label>
      <div class="lbl note">Check <b>mufap.com.pk</b> (NAV / Daily Prices Announcement) for the latest NAV. The fund's own factsheet or app usually shows its cash/bank-deposit weight (e.g. a gold fund that's 90% gold, 10% bank deposits) — that slice is counted as Cash, not Commodity, in your Asset Allocation chart.</div>
      <div id="f_err" class="dn" role="alert" style="font-size:13px;min-height:1em"></div>`, f => {
      const err = m => { const el = $('#f_err'); if (el) el.textContent = m; return false; };
      const nav = +f('fnav'), cashPct = +f('fcash') || 0; if (!(nav > 0)) return err('Enter the current NAV, above zero.'); if (cashPct < 0 || cashPct > 100) return err('Cash % must be between 0 and 100.');
      const navDate = f('fdate') || today(); S.funds[e.sym].nav = nav; S.funds[e.sym].navDate = navDate; S.funds[e.sym].cashPct = cashPct; fundRecordNav(e.sym, navDate, nav);
    }, 'Save changes');
    return;
  }
  const already = new Set(Object.keys(S.funds || {}));
  openForm(`<h2>Add a mutual fund</h2>
    <label class="lbl" for="f_fq">Search by fund name or AMC</label>
    <div class="symbox"><input id="f_fq" type="text" autocomplete="off" spellcheck="false" placeholder="e.g. Mahaana gold, or HBL" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="f_flist">
    <div id="f_flist" class="symlist hidden" role="listbox" aria-label="Matching funds"></div><div id="f_fsel" class="symsel hidden"></div></div>
    <input type="hidden" id="f_fsym">
    <div class="row2"><label class="lbl">Current NAV (Rs)<input id="f_fnav" type="number" step="0.0001" min="0" placeholder="0.0000"></label>
    <label class="lbl">As of<input id="f_fdate" type="date" value="${today()}"></label></div>
    <label class="lbl">Cash / bank deposits held in this fund <em>(%, optional)</em><input id="f_fcash" type="number" min="0" max="100" step="1" placeholder="0"></label>
    <div class="lbl note">Most funds keep some of their assets as plain bank deposits for liquidity (e.g. a "gold fund" that's 90% gold, 10% bank deposits per its factsheet). Check the AMC's app or factsheet if you want this split reflected in your Asset Allocation chart — otherwise leave at 0.</div>
    <div class="lbl note">Can't find it in the list? <button type="button" class="sm ghost" id="f_fmanual">Add it by hand instead</button></div>
    <div id="f_err" class="dn" role="alert" style="font-size:13px;min-height:1em"></div>`, f => {
    const err = m => { const el = $('#f_err'); if (el) el.textContent = m; return false; };
    const sym = f('fsym'); if (!sym) return err('Pick a fund from the list.');
    const nav = +f('fnav'), cashPct = +f('fcash') || 0; if (!(nav > 0)) return err('Enter the current NAV, above zero.'); if (cashPct < 0 || cashPct > 100) return err('Cash % must be between 0 and 100.');
    const c = FUND_CATALOG.find(x => x[0] === sym), navDate = f('fdate') || today();
    S.funds = S.funds || {}; S.funds[sym] = { name: c ? c[1] : sym, category: c ? c[2] : 'Other', amc: c ? c[3] : '', nav, navDate, cashPct }; fundRecordNav(sym, navDate, nav);
  }, 'Add fund');
  const q = $('#f_fq'), list = $('#f_flist'), sel = $('#f_fsel'), hid = $('#f_fsym');
  const acro = n => n.split(/[\s-]+/).map(w => w[0] || '').join('').toLowerCase(); // matches a natural acronym too (e.g. "MIGF" for "Mahaana Islamic Gold Fund"), since our catalog symbols are shortened and don't always match
  const rank = term => { term = term.trim().toLowerCase(); if (!term) return [];
    return FUND_CATALOG.filter(c => !already.has(c[0]) && (c[0].toLowerCase().includes(term) || c[1].toLowerCase().includes(term) || c[3].toLowerCase().includes(term) || c[2].toLowerCase().includes(term) || acro(c[1]).includes(term))).slice(0, 20); };
  const draw = () => { const hits = rank(q.value);
    list.innerHTML = hits.length ? hits.map(c => `<div class="symopt" role="option" data-s="${esc(c[0])}"><span class="so-id"><b>${esc(c[1])}</b><small>${esc(c[2])} · ${esc(c[3])}</small></span></div>`).join('')
      : `<div class="symnone">${q.value.trim() ? 'No matching fund. You can add it by hand below.' : 'Type a fund name or AMC to search.'}</div>`;
    list.classList.toggle('hidden', !q.value.trim()); };
  q.oninput = draw;
  list.onmousedown = ev => { const o = ev.target.closest('[data-s]'); if (!o) return; const c = FUND_CATALOG.find(x => x[0] === o.dataset.s); if (!c) return;
    hid.value = c[0]; q.classList.add('hidden'); list.classList.add('hidden'); sel.classList.remove('hidden');
    sel.innerHTML = `<div class="symsel-in"><div class="symsel-id"><b>${esc(c[1])}</b><div class="lbl">${esc(c[2])} · ${esc(c[3])}</div></div><button type="button" class="sm ghost" id="f_fchg">Change</button></div>`;
    $('#f_fchg').onclick = () => { hid.value = ''; sel.classList.add('hidden'); q.classList.remove('hidden'); q.value = ''; q.focus(); }; };
  $('#f_fmanual').onclick = () => fundManualAddForm();
  setTimeout(() => { if (typeof isM === 'function' && !isM()) q.focus(); });
}

// ---------- Add a fund not in the catalog, by hand ----------
function fundManualAddForm() {
  openForm(`<h2>Add a fund by hand</h2>
    <label class="lbl">Symbol (your own short code)<input id="f_fsym2" maxlength="18" autocomplete="off" spellcheck="false" placeholder="e.g. MYFUND"></label>
    <label class="lbl">Fund name<input id="f_fname2" maxlength="100" placeholder="e.g. Example Islamic Gold Fund"></label>
    <label class="lbl">Category<input id="f_fcat2" maxlength="60" placeholder="e.g. Shariah Compliant Commodities"></label>
    <label class="lbl">AMC <em>(optional)</em><input id="f_famc2" maxlength="80" placeholder="e.g. Example Asset Management Limited"></label>
    <div class="row2"><label class="lbl">Current NAV (Rs)<input id="f_fnav2" type="number" step="0.0001" min="0" placeholder="0.0000"></label>
    <label class="lbl">As of<input id="f_fdate2" type="date" value="${today()}"></label></div>
    <label class="lbl">Cash / bank deposits held in this fund <em>(%, optional)</em><input id="f_fcash2" type="number" min="0" max="100" step="1" placeholder="0"></label>
    <div id="f_err" class="dn" role="alert" style="font-size:13px;min-height:1em"></div>`, f => {
    const err = m => { const el = $('#f_err'); if (el) el.textContent = m; return false; };
    const sym = f('fsym2').trim().toUpperCase().replace(/[^A-Z0-9]/g, ''), name = f('fname2').trim(), category = f('fcat2').trim() || 'Other', amc = f('famc2').trim(), nav = +f('fnav2'), navDate = f('fdate2'), cashPct = +f('fcash2') || 0;
    if (!sym) return err('Give the fund a short symbol.');
    if ((S.funds || {})[sym]) return err('You already have a fund with that symbol.');
    if (STOCKS.some(s => s.s === sym) || FUND_CATALOG.some(c => c[0] === sym)) return err('That symbol is already used. Pick another.');
    if (!name) return err('Give the fund a name.');
    if (!(nav > 0)) return err('Enter the current NAV, above zero.');
    if (cashPct < 0 || cashPct > 100) return err('Cash % must be between 0 and 100.');
    const nd = navDate || today(); S.funds = S.funds || {}; S.funds[sym] = { name, category, amc, nav, navDate: nd, cashPct }; fundRecordNav(sym, nd, nav);
  }, 'Add fund');
}

// ---------- Manage funds (list + add/edit/delete) ----------
function manageFundsSheet() {
  const sh = $('#sheet'); sh.oninput = null; sh.onchange = null; sh.className = 'sheet';
  const funds = Object.entries(S.funds || {}).sort((a, b) => a[0].localeCompare(b[0]));
  sh.innerHTML = `<h2>Manage funds</h2>
    ${funds.length ? `<div class="fundlist">${funds.map(([sym, f]) => `<div class="fundrow"><div class="fundrow-id"><b>${esc(f.name || sym)}</b><small>${esc(f.category || '')}${f.amc ? ' · ' + esc(f.amc) : ''}${f.cashPct ? ' · ' + f.cashPct + '% cash' : ''}</small></div>
      <div class="fundrow-nav"><b>Rs ${num(f.nav)}</b><small>${f.navDate ? dstr(f.navDate) : '—'}</small></div>
      <div class="fundrow-act"><button type="button" class="sm ghost" data-fedit="${esc(sym)}">Edit</button><button type="button" class="sm ghost" data-fdel="${esc(sym)}">Delete</button></div></div>`).join('')}</div>`
      : '<div class="empty">No funds added yet. Search mufap.com.pk\'s catalog and add one when you record your first trade, or start here.</div>'}
    <div class="row" style="margin-top:12px"><button class="ghost" id="fcancel">Close</button><button id="fAddNew">+ Add fund</button></div>`;
  $('#modal').classList.remove('hidden');
  $('#fcancel').onclick = closeForm;
  $('#fAddNew').onclick = () => fundAddForm();
  sh.querySelectorAll('[data-fedit]').forEach(b => b.onclick = () => fundAddForm({ sym: b.dataset.fedit, ...S.funds[b.dataset.fedit] }));
  sh.querySelectorAll('[data-fdel]').forEach(b => b.onclick = async () => { const sym = b.dataset.fdel;
    if (S.portfolios.some(p => p.trades.some(t => t.sym === sym))) return askInfo({ title: 'Cannot delete ' + (S.funds[sym] || {}).name, text: 'It has trades recorded against it. Delete those trades first, then remove the fund.' });
    if (!(await askConfirm({ title: 'Delete ' + (S.funds[sym] || {}).name + '?', text: 'This removes it from your fund list. You can add it again later.', ok: 'Delete' }))) return;
    delete S.funds[sym]; save(); manageFundsSheet(); });
}
document.addEventListener('click', e => { if (e.target.closest('#fundMng')) { e.preventDefault(); manageFundsSheet(); } });
