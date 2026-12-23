// Broker cash book (a statement of every money movement on the account): Finqalab "Cash Book Report".
// Trades are never added again: they are already in the portfolio. What the cash book adds is what the trade report does not show:
//  - the real deposits and withdrawals,
//  - charges the broker posts outside any trade (CDC custody and transaction fees, SMS, KYC, UIN, CGT tariff),
//  - capital gains tax taken each month (a refund is a negative amount),
//  - the tax printed on each trade line (FED / sales tax, CVT, WHT), added to the matching trade's fee.
// Margin lines ("READY EXPOSURE") are blocks that are reversed again, so they are left out.
// Loaded before importer.js; the importer calls cbParse / drawCashbook / approveCashbook.
const cbNum = s => { const v = parseFloat(String(s ?? '').replace(/,/g, '')); return isNaN(v) ? null : v; };
const cbIso = d => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const cbDays = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
function cbParse(lines) {
  const head = lines.slice(0, 14).map(l => l.text).join(' ');
  if (!/cash\s*book/i.test(head) || !lines.some(l => /settlement\s*date/i.test(l.text) && /description/i.test(l.text) && /balance/i.test(l.text))) return null;
  const recs = []; let cur = null;
  for (const l of lines) {
    const c = l.cells.map(x => String(x).trim()).filter(x => x !== '');
    if (c.length >= 4 && /^\d{2}\/\d{2}\/\d{4}$/.test(c[0]) && cbNum(c.at(-2)) != null && cbNum(c.at(-1)) != null && /^-?[\d,]*\.?\d+$/.test(c.at(-2))) { cur = { date: cbIso(c[0]), desc: c.slice(1, -2).join(' '), amount: cbNum(c.at(-2)), bal: cbNum(c.at(-1)) }; recs.push(cur); }
    else if (cur && c.length && !/^(cash book report|client name|period|total records|settlement date|page \d)/i.test(l.text)) cur.desc += ' ' + c.join(' ');
  }
  if (!recs.length) return null;
  const out = { n: recs.length, deposits: [], withdrawals: [], fees: [], tax: [], trades: [], margin: 0, other: [], finalBalance: recs.at(-1).bal, from: recs[0].date, to: recs.at(-1).date };
  recs.forEach((r, i) => {
    const d = r.desc.replace(/\s+/g, ' ').trim(), prev = i ? recs[i - 1].bal : 0;
    let m;
    if (/OPENING BALANCE/i.test(d)) return;
    if ((m = /^(\S+)\s+(BUY|SELL)\s+([\d,]+)\s*@\s*([\d,]+(?:\.\d+)?)\s*,\s*BRK\s*=\s*([\d.,]*)\s*,?\s*CVT\s*=\s*([\d.,]*)\s*,?\s*WHT\s*=\s*([\d.,]*)\s*,?\s*FED\s*=\s*([\d.,]*)/i.exec(d))) { out.trades.push({ date: r.date, sym: m[1].toUpperCase(), type: m[2].toUpperCase(), qty: cbNum(m[3]), rate: cbNum(m[4]), brk: cbNum(m[5]) || 0, cvt: cbNum(m[6]) || 0, wht: cbNum(m[7]) || 0, fed: cbNum(m[8]) || 0, amount: r.amount }); return; }
    if (/READY EXPOSURE/i.test(d)) { out.margin++; return; }
    if (/^Pay to/i.test(d)) { out.withdrawals.push({ date: r.date, amount: r.amount, note: d }); return; }
    if (/^(RCD|Received|Rd\b)/i.test(d)) { out.deposits.push({ date: r.date, amount: r.amount, note: d.replace(/\s*tr_cdc\s*=\s*\d+/i, '').replace(/\s*transaction id\s*=?\s*$/i, '') }); return; }
    if (/CGT FOR THE MONTH/i.test(d)) { const credit = Math.abs(r.bal - prev - r.amount) < 0.02; out.tax.push({ date: r.date, amount: credit ? -r.amount : r.amount, note: d }); return; } // a refund moves the balance up by exactly its amount
    if (/CGT TARRIF|CDC|SMS|UIN|KYC/i.test(d)) { out.fees.push({ date: r.date, amount: r.amount, note: d }); return; }
    out.other.push({ date: r.date, amount: r.amount, note: d });
  });
  return out;
}
// what importing would do to this portfolio
function cbPlan(pf, cb) {
  const used = new Set(), matched = [], unmatched = [], have = new Set((pf.cashLog || []).filter(c => c.src === 'cashbook').map(c => c.key));
  [...cb.trades].sort((a, b) => a.date.localeCompare(b.date)).forEach(t => {
    const c = pf.trades.find(x => !used.has(x.id) && !x.opening && !x.action && x.sym === t.sym && x.type === t.type && x.qty === t.qty && Math.abs(x.price - t.rate) < 0.006 && x.date <= t.date && cbDays(x.date, t.date) <= 7);
    if (c) { used.add(c.id); matched.push({ t, c }); } else unmatched.push(t);
  });
  const key = (k, e) => `${k}|${e.date}|${e.amount}|${e.note.slice(0, 40)}`, fresh = (k, list) => list.filter(e => !have.has(key(k, e)));
  const topups = matched.filter(({ t, c }) => c.cbx == null && t.fed + t.cvt + t.wht > 0.004), mismatch = matched.filter(({ t, c }) => { const extra = c.cbx != null ? 0 : t.fed + t.cvt + t.wht, fee = c.fee + extra, net = t.type === 'BUY' ? t.qty * c.price + fee : t.qty * c.price - fee - (c.cgt || 0); return Math.abs(net - t.amount) > 0.05; });
  return { matched, unmatched, topups, mismatch, key, deposits: fresh('D', cb.deposits), withdrawals: fresh('W', cb.withdrawals), fees: fresh('F', cb.fees), tax: fresh('T', cb.tax),
    extra: +topups.reduce((a, { t }) => a + t.fed + t.cvt + t.wht, 0).toFixed(2), synth: (pf.cashLog || []).filter(c => /Deposit recorded with the imported trades/.test(c.note || '')) };
}
const cbSum = l => +l.reduce((a, e) => a + e.amount, 0).toFixed(2);
function cbAfter(pf, cb, p, dropSynth) { // cash the portfolio would have after the import
  return +(pf.cash + cbSum(p.deposits) - cbSum(p.withdrawals) - cbSum(p.fees) - cbSum(p.tax) - p.extra - (dropSynth ? p.synth.reduce((a, c) => a + c.amount, 0) : 0)).toFixed(2);
}
function drawCashbook(box) {
  const pf = getPf(IMP.pfId), cb = IMP.cb; if (!pf || !cb) return; const p = cbPlan(pf, cb), after = cbAfter(pf, cb, p, true);
  const row = (e, k) => `<tr><td>${esc(dstr(e.date))}</td><td>${esc(e.note.slice(0, 80))}</td><td class="${k}">${fmt(Math.abs(e.amount))}${e.amount < 0 ? ' <small>refund</small>' : ''}</td></tr>`;
  const sec = (title, list, k) => list.length ? `<div class="impsec"><b>${title}</b><small>${list.length} · ${fmt(Math.abs(cbSum(list)))}</small></div><div class="impscroll"><table class="imptbl"><thead><tr><th>Date</th><th>Description</th><th>Amount</th></tr></thead><tbody>${list.slice(0, 80).map(e => row(e, k)).join('')}</tbody></table></div>` : '';
  const diff = Math.abs(after - cb.finalBalance);
  box.innerHTML = impFilesHtml() + `<div class="impkpis">
      <div class="impk"><span>Deposits / withdrawals</span><b>${p.deposits.length} / ${p.withdrawals.length}</b><small>${fmt(cbSum(p.deposits))} in · ${fmt(cbSum(p.withdrawals))} out</small></div>
      <div class="impk"><span>Broker charges</span><b>${fmt(cbSum(p.fees))}</b><small>${p.fees.length} outside the trades</small></div>
      <div class="impk"><span>Capital gains tax</span><b>${fmt(cbSum(p.tax))}</b><small>${p.tax.length} monthly entries (net of refunds)</small></div>
      <div class="impk"><span>Tax on trade lines</span><b>${fmt(p.extra)}</b><small>added to ${p.topups.length} of your ${p.matched.length} matched trades</small></div>
      <div class="impk"><span>Cash after (${esc(pf.name)})</span><b>${fmt(after)}</b><small class="${diff < 1 ? 'up' : 'dn'}">cash book ends at ${fmt(cb.finalBalance)}${diff < 1 ? ' · matches' : ' · differs by ' + fmt(diff)}</small></div></div>
    <div class="lbl" style="margin:6px 0 10px">${p.matched.length} of ${cb.trades.length} trade lines in the cash book are already in this portfolio and are not added again.${p.unmatched.length ? ` <b class="dn">${p.unmatched.length} are not in the portfolio</b> (import the trade report first); they are not added here.` : ''}${p.mismatch.length ? ` <b class="dn">${p.mismatch.length} trade amount${p.mismatch.length === 1 ? '' : 's'} differ from the cash book by more than 5 paisa.</b>` : ''} ${cb.margin} margin blocks and their reversals are left out.${cb.other.length ? ` <b class="dn">${cb.other.length} line${cb.other.length === 1 ? '' : 's'} not recognised and skipped.</b>` : ''}</div>
    ${sec('Deposits', p.deposits, 'up')}${sec('Withdrawals', p.withdrawals, 'dn')}${sec('Broker charges outside the trades', p.fees, 'dn')}${sec('Capital gains tax', p.tax, 'dn')}${p.unmatched.length ? `<div class="impsec"><b>Trade lines not in the portfolio</b><small>${p.unmatched.length}</small></div><div class="impscroll"><table class="imptbl"><tbody>${p.unmatched.slice(0, 30).map(t => `<tr><td>${esc(dstr(t.date))}</td><td>${t.type} ${t.qty.toLocaleString()} ${esc(t.sym)} @ ${t.rate}</td><td>${fmt(t.amount)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${p.synth.length ? `<label class="impdep"><input type="checkbox" id="cbSynth" ${IMP.cbSynth === false ? '' : 'checked'}><span>Remove the ${fmt(p.synth.reduce((a, c) => a + c.amount, 0))} deposit that was recorded with the imported trades: the real deposits above replace it</span></label>` : ''}
    <div class="row wrap impfoot"><button type="button" id="impOk" ${p.deposits.length + p.withdrawals.length + p.fees.length + p.tax.length + p.topups.length ? '' : 'disabled'}>Add to portfolio</button><button type="button" class="ghost" id="impClear">Clear</button><span id="impErr" class="dn" role="alert"></span></div>`;
  const sy = $('#cbSynth'); if (sy) sy.onchange = () => { IMP.cbSynth = sy.checked; drawCashbook(box); };
}
function approveCashbook(pf, err) {
  const cb = IMP.cb; if (!cb) return; const p = cbPlan(pf, cb), dropSynth = IMP.cbSynth !== false && p.synth.length > 0;
  if (dropSynth) p.synth.forEach(c => { pf.cash -= cashDelta(c); pf.deposits -= investedDelta(c); pf.cashLog = pf.cashLog.filter(x => x.id !== c.id); });
  const add = (kind, e, k, note) => { const c = { id: uid(), kind, amount: Math.abs(e.amount), date: e.date, note, src: 'cashbook', key: p.key(k, e) }; if (kind === 'TAX') c.amount = e.amount; (pf.cashLog = pf.cashLog || []).push(c); pf.cash += cashDelta(c); pf.deposits += investedDelta(c); };
  p.deposits.forEach(e => add('DEPOSIT', e, 'D', e.note.slice(0, 80))); p.withdrawals.forEach(e => add('WITHDRAW', e, 'W', e.note.slice(0, 80)));
  p.fees.forEach(e => add('FEE', e, 'F', e.note.slice(0, 80))); p.tax.forEach(e => add('TAX', e, 'T', e.note.slice(0, 80)));
  p.topups.forEach(({ t, c }) => { const x = +(t.fed + t.cvt + t.wht).toFixed(2); c.fee = +(c.fee + x).toFixed(2); c.tax = +((c.tax || 0) + x).toFixed(2); c.cbx = x; pf.cash -= x; });
  p.matched.filter(({ c }) => c.cbx == null).forEach(({ c }) => { c.cbx = 0; }); // matched, nothing extra to add: never touched again
  save(); finishImport(pf, `Added ${p.deposits.length} deposit${p.deposits.length === 1 ? '' : 's'}, ${p.withdrawals.length} withdrawal${p.withdrawals.length === 1 ? '' : 's'}, ${p.fees.length} broker charge${p.fees.length === 1 ? '' : 's'}, ${p.tax.length} tax entr${p.tax.length === 1 ? 'y' : 'ies'} and the tax on ${p.topups.length} trade${p.topups.length === 1 ? '' : 's'} to ${pf.name}. No trade was added twice. Cash is now ${fmt(pf.cash)}; the cash book ends at ${fmt(cb.finalBalance)}.`);
}
