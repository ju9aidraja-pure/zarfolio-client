// Phone layout: cash ledger. Loaded after mobile-stock.js. Keeps the desktop ids and data-attributes (cashAdd2, cashPast, data-lt, data-cedit, ...).
function mCashHtml(pf, rows, totalRows, map) {
  const act = r => r[6] && r[6][0] === 'c' ? `${/^(Broker charge|Capital Gains Tax|CGT Refund)$/.test(r[0]) ? '' : `<button class="ghost" data-cedit="${r[6].slice(2)}">Edit</button>`}<button class="ghost dn" data-cdel="${r[6].slice(2)}">Delete</button>`
    : r[6] && r[6][0] === 'i' ? (/^Deleted/.test(r[0]) ? `<button class="ghost" data-irestore="${r[6].slice(2)}">Restore</button>` : `<button class="ghost" data-iedit="${r[6].slice(2)}">Edit</button><button class="ghost dn" data-idel="${r[6].slice(2)}">Remove</button>`) : '';
  const ico = r => r[1] ? avatar(r[1]) : `<span class="m-ico ${r[3] >= 0 ? 'up' : 'dn'}">${({ 'Capital Gains Tax': '%', 'CGT Refund': '%', Deposit: '↓', 'Past deposit': '↓', Withdrawal: '↑', Reconciliation: '≈' })[r[0]] || r[0][0]}</span>`;
  const list = rows.map(r => { const a = act(r);
    return `<div class="m-trade"><${a ? 'button data-open' : 'div'} class="m-row ${a ? 'm-tap' : ''}">${ico(r)}<span class="m-main"><b>${esc(r[0])}${r[1] ? ' · ' + esc(r[1]) : ''}</b><small>${dstr(r[2])}${r[5] ? ' · ' + esc(r[5]) : ''}</small></span><span class="m-end"><b class="${cls(r[3])}">${r[3] > 0 ? '+' : ''}${fmt(r[3]).replace('Rs ', '')}</b>${r[4] == null ? '' : `<small${r[4] < -0.5 ? ' class="dn" title="Negative cash balance — usually a reinvested purchase with no matching money-in entry"' : ''}>bal ${fmt(r[4]).replace('Rs ', '')}${r[4] < -0.5 ? ' ⚠' : ''}</small>`}</span></${a ? 'button' : 'div'}>${a ? `<div class="m-acts">${a}</div>` : ''}</div>`; }).join('');
  return `<div class="m-nav"><a class="m-back" href="#/portfolio/${pf.id}">‹ ${esc(pf.name)}</a></div><h1 class="m-title">Cash ledger</h1>
  <div class="m-segs m-pfsw">${S.portfolios.map(p => `<a class="${p.id === pf.id ? 'on' : ''}" href="#/cash/${p.id}">${esc(p.name)}</a>`).join('')}</div>
  <div class="m-qas m-qas2 m-cashbar"><button class="m-qa" id="cashAdd2"><span>⇅</span>Deposit / withdraw</button><button class="m-qa" id="cashPast"><span>＋</span>Add earlier deposit</button></div>${typeof cashCards === 'function' ? cashCards(pf) : ''}
  <div class="m-segs m-ledtabs" role="group" aria-label="Filter ledger">${['All', ...Object.keys(map)].map(k => `<button data-lt="${k}" class="${k === ledType ? 'on' : ''}">${k}</button>`).join('')}</div>
  <div class="m-list m-led">${list || '<div class="empty m-empty">No entries</div>'}</div>
  <div class="lbl m-ledfoot">Showing ${rows.length} of ${totalRows}${pf.id === 'ahl-main-old' ? ' (latest 50 of 80 entries imported)' : ''}</div>`;
}
