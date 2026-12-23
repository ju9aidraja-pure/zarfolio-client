// Deductions page: every tax and charge in one place (capital gains tax, dividend tax, zakat, commission, sales tax, CDC charges, other charges),
// each one openable down to the single entry. Loaded after app.js; the old page stays for portfolios that carry a hand-entered legacy summary.
let dedCat = 'all', dedView = 'stock', dedShown = 60;
const DED_CATS = [
  ['cgt', 'Capital gains tax', '#e5424f'], ['divtax', 'Dividend tax', '#f59e0b'], ['zakat', 'Zakat', '#8b5cf6'], ['comm', 'Commission', '#3b82f6'],
  ['sst', 'Sales tax on commission', '#06b6d4'], ['fee', 'Broker fees (not split)', '#64748b'], ['cdc', 'CDC charges', '#10b981'], ['other', 'Other charges', '#ec4899']];

function dedItems(pf) {
  const out = [], add = (cat, date, amount, sym, desc) => { if (Math.abs(amount) > 0.004) out.push({ cat, date: date || '', amount, sym: sym || '', desc }); };
  pf.trades.forEach(t => { if (t.opening || t.action) return; const what = (t.type === 'BUY' ? 'Buy ' : 'Sell ') + t.qty.toLocaleString() + ' at Rs ' + num(t.price);
    if (t.comm != null || t.tax != null) { add('comm', t.date, +t.comm || 0, t.sym, what + ': commission'); add('sst', t.date, +t.tax || 0, t.sym, what + ': sales tax'); }
    else add('fee', t.date, +t.fee || 0, t.sym, what + ': fees and taxes'); });
  (pf.dividends || []).forEach(d => { add('divtax', d.date, +d.tax || 0, d.sym, 'Tax withheld on a dividend' + (d.gross ? ' of Rs ' + num(d.gross) : '')); add('zakat', d.date, +d.zakat || 0, d.sym, 'Zakat deducted on a dividend' + (d.gross ? ' of Rs ' + num(d.gross) : '')); });
  (pf.cashLog || []).forEach(c => {
    if (c.kind === 'FEE') { if (c.src === 'cdc' || c.label === 'CDC charges') add('cdc', c.date, c.amount, '', c.note || 'CDC charges'); else add('other', c.date, c.amount, '', c.note || 'Charge'); }
    else if (c.kind === 'TAX') add('cgt', c.date, c.amount, '', (c.amount < 0 ? 'Capital gains tax refunded: ' : 'Capital gains tax taken: ') + String(c.note || '').replace(/^CGT FOR THE MONTH OF\s*/i, '')); });
  // Kept out of the 'cgt' category (and so out of every total built from DED_CATS, including "Total deductions") since
  // none of it has actually been taken yet — it's what you'd owe if you sold everything you hold today, not a deduction.
  const est = cgtEst(pf); if (est > 0.004) add('cgtest', today(), est, '', 'Estimated tax on your realized profit, not taken yet (Settings sets the rate)');
  return out;
}

function viewDeductionsNew(pf) {
  const funds = pf.kind === 'funds'; // a mutual fund never has a PSX broker commission, sales tax split or CDC charge, so those categories can never hold anything — drop them, and call plain trade fees what they are (front/back-end loads, not broker fees)
  const CATS = funds ? DED_CATS.filter(([k]) => !['comm', 'sst', 'cdc'].includes(k)).map(([k, l, c]) => k === 'fee' ? [k, 'Fund loads (front/back-end)', c] : [k, l, c]) : DED_CATS;
  const items = dedItems(pf), sum = l => l.reduce((a, x) => a + x.amount, 0);
  // 'cgtest' (the estimated-but-not-yet-taken CGT) is deliberately excluded here: Total deductions, the "Everything"
  // card and every category total below are actual money already taken, never a projection of what selling would cost.
  const actual = items.filter(x => x.cat !== 'cgtest'), cgtEstAmt = sum(items.filter(x => x.cat === 'cgtest')), by = {};
  CATS.forEach(([k]) => { by[k] = actual.filter(x => x.cat === k); });
  const total = sum(actual), shown = CATS.filter(([k]) => by[k].length || k === 'zakat' || (!funds && k === 'cdc'));
  if (dedCat !== 'all' && !shown.some(c => c[0] === dedCat)) dedCat = 'all';
  const list = dedCat === 'all' ? actual : by[dedCat], lt = sum(list), cur = CATS.find(c => c[0] === dedCat), name = cur ? cur[1] : 'Everything';
  const bar = shown.filter(([k]) => sum(by[k]) > 0).map(([k, , col]) => `<i style="width:${(sum(by[k]) / (total || 1) * 100).toFixed(2)}%;background:${col}" title="${esc(CATS.find(c => c[0] === k)[1])}"></i>`).join('');
  const cards = [['all', 'Everything', '#94a3b8', total, actual.length + ' entries'], ...shown.map(([k, l, col]) =>
    [k, l, col, sum(by[k]), by[k].length + (by[k].length === 1 ? ' entry' : ' entries')])]
    .map(([k, l, col, v, sub]) => `<button type="button" data-dc="${k}" class="card dedc ${k === dedCat ? 'sel' : ''}"><span class="dedcd" style="background:${col}"></span><span class="lbl">${esc(l)}</span><b>${fmt(v)}</b><small>${sub}</small></button>`).join('')
    + (cgtEstAmt > 0.004 ? `<div class="card dedc" style="cursor:default"><span class="dedcd" style="background:#e5424f66"></span><span class="lbl">Estimated CGT payable <small>(not yet deducted)</small></span><b>${fmt(cgtEstAmt)}</b><small>what you'd owe if you sold everything you hold today — not in Total deductions above</small></div>` : '');
  // group rows for the chosen view
  const groups = new Map(), keyOf = x => dedView === 'stock' ? (x.sym || (CATS.find(c => c[0] === x.cat) || [])[1] || 'Other') : dedView === 'month' ? x.date.slice(0, 7) : x.date.slice(0, 4);
  list.forEach(x => { const k = keyOf(x) || 'No date', g = groups.get(k) || { k, n: 0, v: 0 }; g.n++; g.v += x.amount; groups.set(k, g); });
  const rows = [...groups.values()].sort((a, b) => dedView === 'stock' ? b.v - a.v : b.k.localeCompare(a.k)), mname = k => /^\d{4}-\d{2}$/.test(k) ? new Date(k + '-01T12:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : k;
  const body = dedView === 'all'
    ? [...list].sort((a, b) => b.date.localeCompare(a.date)).slice(0, dedShown).map(x => `<tr><td>${x.date ? esc(dstr(x.date)) : '—'}</td><td><span class="dedtag" style="background:${(CATS.find(c => c[0] === x.cat) || [])[2]}"></span>${esc((CATS.find(c => c[0] === x.cat) || [])[1])}${x.sym ? ' · <b>' + esc(x.sym) + '</b>' : ''}<small>${esc(x.desc)}</small></td><td class="${x.amount < 0 ? 'up' : ''}">${x.amount < 0 ? '−' : ''}${fmt(Math.abs(x.amount))}</td></tr>`).join('')
    : rows.map(g => `<tr><td colspan="2">${esc(dedView === 'month' ? mname(g.k) : g.k)}<small>${g.n} ${g.n === 1 ? 'entry' : 'entries'}</small></td><td>${fmt(g.v)}</td></tr>`).join('');
  const more = dedView === 'all' && list.length > dedShown ? `<div class="row" style="justify-content:center;margin-top:8px"><button type="button" class="sm ghost" data-dmore>Show ${Math.min(100, list.length - dedShown)} more of ${list.length - dedShown} left</button></div>` : '';
  // extra facts for the chosen category
  const traded = pf.trades.filter(t => !t.opening && !t.action).reduce((a, t) => a + t.qty * t.price, 0), facts = [];
  if (dedCat === 'cdc') { let cu = 0, se = 0, nd = 0, ns = 0; by.cdc.forEach(x => { const m = /custody fee Rs ([\d,.]+) \((\d+) days?\).*settlement fees Rs ([\d,.]+) \((\d+)/i.exec(x.desc); if (m) { cu += parseFloat(m[1].replace(/,/g, '')); nd += +m[2]; se += parseFloat(m[3].replace(/,/g, '')); ns += +m[4]; } }); if (cu || se) facts.push(['CDC custody fee', fmt(cu), nd + ' days, charged daily'], ['CDC settlement fees', fmt(se), ns + ' settlements']); }
  if ((dedCat === 'comm' || dedCat === 'sst') && traded > 0) { const c = sum(by.comm), s = sum(by.sst); if (c) facts.push(['Commission as % of everything you traded', (c / traded * 100).toFixed(3) + '%', 'on ' + fmt(traded) + ' bought and sold']); if (s && c) facts.push(['Sales tax as % of commission', (s / c * 100).toFixed(1) + '%', '']); }
  if (dedCat === 'zakat') facts.push(['Zakat deducted at source', fmt(sum(by.zakat)), sum(by.zakat) ? 'taken from dividends' : 'none was deducted from your dividends. Your own zakat is worked out in the Zakat tab']);
  if (dedCat === 'divtax') { const g = (pf.dividends || []).reduce((a, d) => a + (+d.gross || 0), 0), t = sum(by.divtax); if (g && t) facts.push(['Dividend tax as % of gross dividends', (t / g * 100).toFixed(1) + '%', 'on ' + fmt(g) + ' gross']); }
  const factHtml = facts.length ? `<div class="dedfacts">${facts.map(([l, v, s]) => `<div><span class="lbl">${esc(l)}</span><b>${v}</b>${s ? `<small>${esc(s)}</small>` : ''}</div>`).join('')}</div>` : '';
  const views = [['stock', 'By stock'], ['month', 'By month'], ['year', 'By year'], ['all', 'Every entry']];
  return `<a href="#/home" class="sub">← Home</a><h1>Deductions</h1><div class="sub">Taxes and ${funds ? 'fund charges' : 'broker fees'} breakdown · ${esc(pf.name)}</div>
  <div class="card dedhero"><div class="lbl">Total deductions</div><div class="big">${fmt(total)}</div><div class="dedbar">${bar}</div></div>
  <div class="dedcats">${cards}</div>
  <div class="card dedbox"><div class="row wrap" style="gap:8px"><b>${esc(name)}</b><span class="lbl">${fmt(lt)} in ${list.length} ${list.length === 1 ? 'entry' : 'entries'}</span></div>${factHtml}
    <div class="pprange cr-range dedviews" role="group" aria-label="Group by">${views.map(([k, l]) => `<button type="button" data-dv="${k}" class="${k === dedView ? 'on' : ''}">${l}</button>`).join('')}</div>
    <table class="dedtbl"><tbody>${body || '<tr><td colspan="3" class="empty">Nothing here yet.</td></tr>'}</tbody><tfoot><tr><td colspan="2">Total</td><td>${fmt(lt)}</td></tr></tfoot></table>${more}</div>
  <div class="lbl note" style="margin-top:10px">The Holdings page's own "Deductions" tile only shows broker &amp; CDC fees — this page's Total deductions also includes capital gains tax already paid and dividend tax/zakat withheld, which is why the two numbers differ.</div>`;
}

{ const _old = viewDeductionsFull;
  viewDeductionsFull = id => { const pf = getPf(id) || getPf(S.home) || S.portfolios[0]; if (!pf) return ''; const legacy = pf.deductionsOld || (pf.id === 'ahl-main-old' && typeof DEDUCTIONS_OLD !== 'undefined' ? DEDUCTIONS_OLD : null); return legacy || pf.kind === 'metals' ? _old(id) : viewDeductionsNew(pf); }; }
document.addEventListener('click', e => {
  const c = e.target.closest('[data-dc]'), v = e.target.closest('[data-dv]'), m = e.target.closest('[data-dmore]');
  if (c) { e.preventDefault(); dedCat = c.dataset.dc; dedShown = 60; render(); } else if (v) { e.preventDefault(); dedView = v.dataset.dv; dedShown = 60; render(); } else if (m) { e.preventDefault(); dedShown += 100; render(); } });
