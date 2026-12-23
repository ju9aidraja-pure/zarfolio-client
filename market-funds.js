// ---------- Market > Mutual Funds tab: browse every open-end fund MUFAP publishes (FUND_CATALOG, fund-catalog.js), not just the ones you track ----------
// There is no live NAV feed (MUFAP blocks automated fetches), so this is a directory to search and filter, not a live price table.
// A fund you've already added to a portfolio (S.funds) shows its last recorded NAV; any other fund shows "Not tracked" with a quick "+ Add" into Manage Funds.
// Loaded after fund-catalog.js / fund-ui.js; uses their helpers (fundAddForm, FUND_CATALOG) and app.js helpers (esc, avatar, num, pagerHtml, isM) at call time.

let mfQ = '', mfAmc = '', mfCat = 'all', mfShariah = false, mfPage = 1, mfPer = 20, mfSig = '';
const MF_CATS = [
  ['all', 'All'], ['eq', 'Equity'], ['mm', 'Money Market'], ['inc', 'Income'], ['aa', 'Asset Allocation'],
  ['gold', 'Commodities (Gold)'], ['cap', 'Capital Protected'], ['fof', 'Fund of Funds'], ['other', 'Other']
];
function mfCatOf(cat) {
  const c = String(cat || '').toLowerCase();
  if (/commodit/.test(c)) return 'gold';
  if (/equity/.test(c)) return 'eq';
  if (/money market/.test(c)) return 'mm';
  if (/asset allocation/.test(c)) return 'aa';
  if (/capital protected/.test(c)) return 'cap';
  if (/fund of funds/.test(c)) return 'fof';
  if (/income|fixed rate|aggressive fixed/.test(c)) return 'inc';
  return 'other';
}
function marketFundsHtml(idx) {
  const amcs = [...new Set(FUND_CATALOG.map(c => c[3]))].sort();
  let list = FUND_CATALOG.filter(c => (mfCat === 'all' || mfCatOf(c[2]) === mfCat) && (!mfAmc || c[3] === mfAmc) && (!mfShariah || /shariah/i.test(c[2])));
  // matches the catalog symbol, the fund name, the AMC — and the fund name's own natural acronym (e.g. "MIGF" for "Mahaana Islamic Gold Fund"),
  // since our catalog symbols are shortened for brevity (MIG) and don't always match the longer acronym someone would type from memory
  if (mfQ) { const t = mfQ.toLowerCase(), acro = n => n.split(/[\s-]+/).map(w => w[0] || '').join('').toLowerCase();
    list = list.filter(c => c[0].toLowerCase().includes(t) || c[1].toLowerCase().includes(t) || c[3].toLowerCase().includes(t) || acro(c[1]).includes(t)); }
  list = [...list].sort((a, b) => a[1].localeCompare(b[1]));
  const sig = [mfQ, mfAmc, mfCat, mfShariah].join('|'); if (sig !== mfSig) { mfSig = sig; mfPage = 1; }
  const total = list.length, pages = Math.max(1, Math.ceil(total / mfPer)); mfPage = Math.min(Math.max(1, mfPage), pages);
  const page = list.slice((mfPage - 1) * mfPer, mfPage * mfPer);
  const row = c => { const [sym, name, cat, amc] = c, tracked = isFund(sym), f = tracked ? S.funds[sym] : null;
    return `<tr><td><span class="symcell">${avatar(sym)}<span><b>${esc(name)}</b><small>${esc(amc)}</small></span></span></td><td>${esc(cat)}</td>
      <td>${tracked ? `<b>Rs ${num(f.nav)}</b><small class="sub2">${f.navDate ? dstr(f.navDate) : ''}</small>` : '<span class="lbl">Not tracked</span>'}</td>
      <td>${tracked ? `<a href="#" data-mfedit="${esc(sym)}" class="sm-link">Update NAV</a>` : `<button type="button" class="sm ghost" data-mfadd="${esc(sym)}">+ Add</button>`}</td></tr>`; };
  const rows = page.map(row).join('');
  setTimeout(() => {
    const i = $('#mfq'); if (i && mfQ) { i.focus(); i.setSelectionRange(mfQ.length, mfQ.length); }
    const sel = $('#mfAmcSel'); if (sel) sel.onchange = () => { mfAmc = sel.value; render(); };
    document.querySelectorAll('[data-mfc]').forEach(b => b.onclick = e => { e.preventDefault(); mfCat = b.dataset.mfc; render(); });
    const sh = $('#mfShariah'); if (sh) sh.onchange = () => { mfShariah = sh.checked; render(); };
    document.querySelectorAll('[data-mfpg]').forEach(b => b.onclick = () => { mfPage = +b.dataset.mfpg; render(); const t = $('.mkmain'); if (t) t.scrollIntoView({ block: 'start' }); });
    document.querySelectorAll('[data-mfadd]').forEach(b => b.onclick = e => { e.preventDefault(); fundAddForm(); setTimeout(() => { const q = $('#f_fq'); if (q) { q.value = (FUND_CATALOG.find(c => c[0] === b.dataset.mfadd) || [])[1] || ''; q.dispatchEvent(new Event('input')); } }); });
    document.querySelectorAll('[data-mfedit]').forEach(a => a.onclick = e => { e.preventDefault(); const sym = a.dataset.mfedit; fundAddForm({ sym, ...S.funds[sym] }); });
  });
  return `<div class="row wrap" style="gap:8px;margin:0 0 10px"><input id="mfq" placeholder="Search fund or AMC" value="${esc(mfQ)}" style="flex:1;min-width:150px;margin:0"><select id="mfAmcSel" style="width:auto;margin:0"><option value="">All AMCs</option>${amcs.map(a => `<option value="${esc(a)}" ${a === mfAmc ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
    <label class="fcheck" style="margin:0"><input type="checkbox" id="mfShariah" ${mfShariah ? 'checked' : ''}> Shariah only</label></div>
    <div class="fchips" style="margin-bottom:10px">${MF_CATS.map(([k, l]) => `<button type="button" data-mfc="${k}" class="fchip${k === mfCat ? ' on' : ''}">${esc(l)}</button>`).join('')}</div>
    <div class="lbl" style="margin:0 0 8px"><b>${total}</b> fund${total === 1 ? '' : 's'}${mfAmc || mfCat !== 'all' || mfShariah || mfQ ? ' match' + (total === 1 ? 'es' : '') + ' your filters' : " from MUFAP's official listing"}</div>
    <div class="card tcard"><div class="scroll"><table class="mktbl"><tr><th>Fund</th><th>Category</th><th>Last recorded NAV</th><th></th></tr>${rows || '<tr><td colspan=4 class="empty">No funds match these filters.</td></tr>'}</table></div></div>
    ${total ? pagerHtml(total, mfPage, mfPer).replace(/data-pg=/g, 'data-mfpg=') : ''}
    <div class="lbl note" style="margin-top:10px">409 open-end funds, pulled from MUFAP's official NAV listing. NAV here is whatever you last recorded for a fund you track — not live. Search mufap.com.pk for the current rate before adding one.</div>`;
}
document.addEventListener('input', e => { if (e.target.id === 'mfq') { mfQ = e.target.value; clearTimeout(window.__mfT); window.__mfT = setTimeout(() => render(), 220); } });
