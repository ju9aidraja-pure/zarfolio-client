// Portfolio settings, rebuilt as sections of plain rows (what it is, what it does, the control), the way portfolio trackers lay them out:
// Portfolio, Broker & fees, Tax & dividends, How numbers are worked out, Your data, Danger zone. Replaces viewEdit from pfpages.js; loaded after income.js.
// The controls keep their old handlers (data-filer, data-taxreset, data-divto, the broker card, #pfExport, #pfRestore, #ep_del); new here are the dashboard switch and CSV downloads.
const stRow = (title, sub, control, o = {}) => `<div class="srow static strow${o.cls ? ' ' + o.cls : ''}"><div class="stx"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}${o.extra || ''}</div>${control ? `<div class="sctl">${control}</div>` : ''}</div>`;
const stSeg = (attr, items, cur, label) => `<div class="pprange cr-range" role="group" aria-label="${label}">${items.map(([k, l, t]) => `<button type="button" ${attr}="${k}" class="${cur === k ? 'on' : ''}" aria-pressed="${cur === k}"${t ? ` title="${t}"` : ''}>${l}</button>`).join('')}</div>`;
const stSection = (title, rows, note) => `<section class="sgrp stsec"><h2>${title}</h2><div class="card slist">${rows.join('')}</div>${note ? `<div class="lbl stnote">${note}</div>` : ''}</section>`;
const stBtn = (id, label, extra = '') => `<button type="button" class="sm ghost" ${id ? `id="${id}"` : ''} ${extra}>${label}</button>`;

function viewEdit(id, bare) {
  const pf = getPf(id); if (!pf) return viewCreate();
  const metals = pf.kind === 'metals', funds = pf.kind === 'funds', fifo = isFifo(pf), fee = typeof feeCfg === 'function' ? feeCfg(pf) : null;
  const profile = stSection('Portfolio', [
    stRow('Name &amp; picture', metals ? 'Commodities portfolio' : funds ? 'Mutual funds portfolio' : 'Stocks portfolio', `<button type="button" class="sm ghost" data-profopen="${pf.id}">${avSpan(pf, pf.name, 'avsm')}<span>Edit</span></button>`, { cls: 'stinline' }),
    stRow('Currency', 'Every value is shown in Pakistani rupees.', '<span class="stval">PKR · Rs</span>', { cls: 'stinline' })
]);
  // a mutual fund has no PSX broker: there is no commission, minimum per share or CDC charge to set up here
  const brk = metals || funds ? '' : `<section class="sgrp stsec"><h2>Broker &amp; fees</h2>${brokerCard(pf)}<div class="lbl stnote">These rates fill in the fee on every new trade. You can still change the fee on a single trade.</div></section>`;
  const st = dqStatus(pf), tax = metals ? '' : stSection(funds ? 'Tax &amp; distributions' : 'Tax &amp; dividends', [
    stRow('Tax status', `Decides the tax taken from your ${funds ? 'distributions' : 'dividends'}: ${st === 'nonfiler' ? '30%' : '15%'} for you now.`, stSeg('data-filer', [['filer', 'Filer'], ['nonfiler', 'Non-filer'], ['nonresident', 'Non-resident', 'Non-resident with an RDA account: treated as a filer']], st, 'Tax status'),
      { extra: dqHistText(pf) ? `<small class="taxhist">${esc(dqHistText(pf))} · <a href="#" data-taxreset>use only today's status</a></small>` : '' }),
    stRow(funds ? 'Distributions are paid to' : 'Dividends are paid to', dqBank(pf) ? `Your bank account. A new ${funds ? 'distribution' : 'dividend'} is recorded as income only and your available cash stays the same.` : `This portfolio. A new ${funds ? 'distribution' : 'dividend'} is added to this portfolio's available cash.`, stSeg('data-divto', [['bank', 'My bank'], ['portfolio', 'This portfolio']], dqBank(pf) ? 'bank' : 'portfolio', funds ? 'Where distributions are paid' : 'Where dividends are paid'))],
    `Changing either setting does not rewrite ${funds ? 'distributions' : 'dividends'} you already added. Payouts that you confirmed keep the tax they really had.`);
  const calc = metals ? '' : stSection('How numbers are worked out', [
    stRow(funds ? 'Profit on units you sell' : 'Profit on shares you sell', fifo ? `First in, first out: a sale uses your oldest ${funds ? 'units' : 'shares'} first.${funds ? '' : ' This is how the tax office (NCCPL) works out capital gains tax in Pakistan.'}` : `Average cost: a sale uses the average price you paid for all your ${funds ? 'units of that fund' : 'shares of that company'}.`, stSeg('data-cmeth', [['fifo', 'First in, first out'], ['avg', 'Average cost']], fifo ? 'fifo' : 'avg', 'How profit on a sale is worked out'),
      { extra: `<details class="stdet"><summary>How the two differ</summary><div class="stdetb"><p>Say you buy 100 ${funds ? 'units' : 'shares'} at Rs 100, then 100 more at Rs 120, and sell 100 at Rs 130.</p><p><b>First in, first out</b> sells the Rs 100 ${funds ? 'units' : 'shares'}, so the profit is <b>Rs 3,000</b>, and the 100 you still hold are carried at Rs 120 each.</p><p><b>Average cost</b> treats every ${funds ? 'unit' : 'share'} as Rs 110, so the profit is <b>Rs 2,000</b>, and the 100 you still hold are carried at Rs 110 each.</p><p>Over the life of the investment the total profit is the same. The difference is how much of it is counted as sold (realized) and how much is still unrealized.</p>${funds ? "<p>Changing this recalculates every sale, your realized profit, and the profit on each holding.</p>" : "<p>NCCPL uses first in, first out for capital gains tax, so it is the method that matches your tax. A broker's app may show average cost on your holdings. Changing this recalculates every sale, your realized profit, and the profit on each holding.</p>"}</div></details>` }),
    stRow('Capital gains tax estimate', funds ? 'A standard estimate, applied to profit on sales.' : 'Taken from the rate in Broker &amp; fees, and applied to profit on sales.', `<span class="stval">${fee ? fee.cgt + '%' : '—'}</span>`, { cls: 'stinline' })]);
  const data = stSection('Your data', [
    stRow('Download as spreadsheet', 'Open it in Excel or Google Sheets.', `<div class="stbtns">${stBtn('', 'Trades', 'data-pcsv="trades"')}${metals ? '' : stBtn('', funds ? 'Distributions' : 'Dividends', 'data-pcsv="dividends"')}${metals ? '' : stBtn('', 'Cash', 'data-pcsv="cash"')}</div>`),
    stRow('Payout activity format', 'Every dividend / distribution as one row each (action, amount, date, symbol, tax, net settlement) — for portfolio trackers that import payouts separately from trades.', stBtn('', 'Download', 'data-pcsv="payout"'), { cls: 'stinline' }),
    stRow('Activity ledger format', 'Trades only (buys, sells, bonus shares) — no cash deposits/withdrawals or payouts — broken into action/asset/quantity/price/fees. For portfolio trackers that import a detailed trade feed.', stBtn('', 'Download', 'data-pcsv="activity"'), { cls: 'stinline' }),
    stRow('Back up this portfolio', 'Saves this portfolio only, with its trades, dividends and cash, in one file.', stBtn('', 'Export', 'data-pfexport'), { cls: 'stinline' }),
    stRow('Restore this portfolio', 'Adds a saved portfolio file. Your other portfolios are not touched.', stBtn('', 'Restore', 'data-pfrestore'), { cls: 'stinline' }),
    // "Import from a file" only parses broker contract notes / holdings screenshots, which have no equivalent for a mutual fund AMC
    metals || funds ? '' : stRow('Import from a file', 'Contract notes, holdings screenshots, CSV and Excel files.', `<a class="btn sm ghost" href="#/import/${pf.id}">Import</a>`, { cls: 'stinline' })].filter(Boolean));
  const danger = `<section class="sgrp stsec"><h2>Danger zone</h2><div class="card slist stdanger">${stRow('Delete this portfolio', `Removes the portfolio and every trade${metals ? '' : ', dividend and cash entry'} in it. This cannot be undone.`, '<button type="button" class="ghost dn" id="ep_del">Delete portfolio</button>', { cls: 'stinline' })}</div></section>`;
  return `${bare ? '' : `<a href="#/portfolio/${pf.id}" class="sub">← ${esc(pf.name)}</a><h1>Portfolio settings</h1>`}<div class="stwrap">${profile}${brk}${tax}${calc}${data}${danger}</div>`;
}

document.addEventListener('click', e => {
  const c = e.target.closest('[data-pcsv]'); if (!c) return; const m = (location.hash || '').split('/'), pf = getPf(m[2]) || getPf(m[1]); if (!pf) return;
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"', kind = c.dataset.pcsv; let head, rows;
  if (kind === 'trades') { head = ['date', 'symbol', 'type', 'shares', 'price', 'fees', 'tax_withheld', 'note']; rows = pf.trades.map(t => [t.date, t.sym, t.action || (t.ipo ? 'IPO' : t.type), t.qty, t.price, t.fee || 0, t.cgt || 0, [t.note, t.reinvest ? 'reinvested dividend money' : ''].filter(Boolean).join(' · ')]); }
  else if (kind === 'dividends') { head = ['date', 'symbol', 'shares', 'gross', 'tax', 'zakat', 'received', 'paid_to', 'note']; rows = (pf.dividends || []).map(x => [x.date || '', x.sym, x.qty || '', x.gross || '', x.tax || 0, x.zakat || 0, x.amount, x.bank ? 'bank' : 'portfolio', x.note || '']); }
  else if (kind === 'payout') { // every dividend/distribution as its own PAYOUT row, same unified column schema as 'activity' below (their importer's preview table shows the same Quantity/Price/Total columns for payouts too)
    head = ['action', 'asset_type', 'symbol', 'asset_name', 'quantity', 'price_per_unit', 'total_value', 'amount', 'date', 'currency', 'cash_account', 'fees', 'taxes', 'net_settlement', 'auto_cash_deposit', 'deposit_to_cash', 'transferred_amount', 'notes'];
    const assetType = pf.kind === 'metals' ? 'COMMODITY' : pf.kind === 'funds' ? 'MUTUAL_FUND' : 'PSX_STOCK', nameOf = s => (typeof stock === 'function' ? stock(s).n : '') || '';
    // Zarfolio keeps gross and net separately (d.gross before any deduction, d.amount after both tax AND zakat) — the
    // importer's own validator checks total_value - fees - taxes == amount, so taxes must fold zakat in too, not just
    // tax, or that equation is off by whatever zakat was withheld. deposit_to_cash + transferred_amount only when it
    // actually went into this portfolio's own cash, not an outside bank account.
    rows = (pf.dividends || []).map(d => { const toCash = !d.bank, gross = d.gross || d.amount, perShare = d.qty && gross ? +(gross / d.qty).toFixed(4) : '', deductions = (d.tax || 0) + (d.zakat || 0);
      return ['PAYOUT', assetType, d.sym, nameOf(d.sym), d.qty || '', perShare, gross, d.amount, d.date || '', 'PKR', toCash ? pf.name : '', 0, deductions, d.amount, '', toCash, toCash ? d.amount : '', d.note || '']; });
  }
  else if (kind === 'activity') { // trades only (BUY/SELL/BONUS) — no cash deposits/withdrawals, no payouts, matching a specific importer's action-based schema
    head = ['action', 'asset_type', 'symbol', 'asset_name', 'quantity', 'price_per_unit', 'total_value', 'amount', 'date', 'currency', 'cash_account', 'fees', 'taxes', 'net_settlement', 'auto_cash_deposit', 'deposit_to_cash', 'transferred_amount', 'notes'];
    const assetType = pf.kind === 'metals' ? 'COMMODITY' : pf.kind === 'funds' ? 'MUTUAL_FUND' : 'PSX_STOCK', nameOf = s => (typeof stock === 'function' ? stock(s).n : '') || '';
    // BUY / SELL (an IPO is just a BUY at the offer price; auto_cash_deposit tells the importer to fund the purchase itself for a reinvested buy)
    const tradeRows = pf.trades.filter(t => !t.action).map(t => [t.type, assetType, t.sym, nameOf(t.sym), t.qty, t.price, t.qty * t.price, '', t.date, 'PKR', pf.name, (t.fee || 0) + (t.cgt || 0), '', '', t.type === 'BUY' ? !!t.reinvest : '', '', '', [t.note, t.ipo ? 'IPO allotment' : '', t.reinvest ? 'reinvested dividend money' : ''].filter(Boolean).join(' · ')]);
    // BONUS shares and splits: both are zero-cost share additions in Zarfolio's own model, and BONUS is the only action this schema has for that
    const bonusRows = pf.trades.filter(t => t.action === 'BONUS' || t.action === 'SPLIT').map(t => ['BONUS', assetType, t.sym, nameOf(t.sym), t.qty, '', '', '', t.date, 'PKR', pf.name, t.fee || 0, '', '', '', '', '', [t.note, t.action === 'SPLIT' ? 'Split (modeled as bonus shares)' : ''].filter(Boolean).join(' · ')]);
    rows = [...tradeRows, ...bonusRows];
    rows.sort((a, b) => String(a[8]).localeCompare(String(b[8]))); // date is column index 8 here, not 0
  }
  else { head = ['date', 'type', 'amount', 'note']; rows = (pf.cashLog || []).map(x => [x.date, x.label || x.kind, x.amount, [x.note, x.div ? 'dividend money' : ''].filter(Boolean).join(' · ')]); }
  if (kind === 'payout') rows.sort((a, b) => String(a[8]).localeCompare(String(b[8]))); // date is column index 8 here (same unified schema as 'activity'), not 0
  else if (kind !== 'activity') rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + [head, ...rows].map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = (pf.name + '-' + kind).replace(/[^\w\-]+/g, '-') + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});

document.addEventListener('click', e => { const b = e.target.closest('[data-cmeth]'); if (!b) return; const m = (location.hash || '').split('/'), pf = getPf(m[2]) || getPf(m[1]); if (!pf) return; pf.costMethod = b.dataset.cmeth === 'fifo' ? 'fifo' : 'avg'; save(); render(); });
// the Realized tab says which method its numbers use
{ const _vr = viewRealized; viewRealized = pf => { const h = _vr(pf); return pf.kind === 'metals' || !h ? h : `<div class="lbl rzmethod">Profit on sales is worked out ${isFifo(pf) ? 'first in, first out (as NCCPL does for capital gains tax)' : 'against your average cost'}. Change it in Settings.</div>` + h; }; }
