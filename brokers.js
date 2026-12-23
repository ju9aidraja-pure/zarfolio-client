// Broker selection for a portfolio (Portfolio settings > Broker & fees). Choosing a broker copies its fee structure into the portfolio (pf.feeCfg),
// which the trade form already uses to fill in the fee of every new trade. A broker that is not listed can be added by hand and is kept in S.customBrokers.
// The list is the brokers PSX names in its monthly top-10 rankings (most active accounts, new UINs opened, traded volume; September 2026, psx.com.pk/psx/resources-and-tools/investors/top-10-brokers).
// PSX publishes only those three top-10 lists, so these are 17 different firms, not 30. Fee figures: a broker's own published rate sheet where one was found, otherwise the PSX standard
// (0.15% of the trade value or Re 0.03 a share, whichever is higher), Sindh sales tax 15% on the commission, CDC Rs 0.005 a share. Rates differ by account type: check your contract note.
const BRK_STD = { comm: 0.15, minShare: 0.03, sst: 15, cdc: 0.005, cgt: 15 };
const BROKERS = [
  { id: 'akd', name: 'AKD Securities', fee: BRK_STD, src: 'Published rate, matched against an AKD trade confirmation (October 2026): 0.15% commission, 15% sales tax on it, CDC Rs 0.005 a share. SECP, PSX and NCCPL charges are borne by AKD.' },
  { id: 'jsgcl', name: 'JS Global Capital', fee: BRK_STD, src: 'No public rate sheet found: PSX standard assumed.' },
  { id: 'ktrade', name: 'KTrade Securities', fee: BRK_STD, src: 'Published: 3 paisa or 0.15%, 15% Sindh sales tax, CDC at actual. Some account types are listed at 0.25% to 0.30%: check yours.' },
  { id: 'mmk', name: 'Mohammad Munir Mohammad Ahmed Khanani Securities', fee: BRK_STD, src: 'No public rate sheet found: PSX standard assumed.' },
  { id: 'ahl', name: 'Arif Habib Limited', fee: { ...BRK_STD, cdc: 0 }, src: 'Published rate, matched against an Arif Habib memo of confirmation (September 2026): 0.15% with a minimum of 3 paisa a share, 15% sales tax on it. CDC charges are not on the memo.' },
  { id: 'next', name: 'Next Capital', fee: BRK_STD, src: 'Published: 0.15% with 3 paisa a share; sales tax and CDC at actual cost.' },
  { id: 'bma', name: 'BMA Capital Management', fee: BRK_STD, src: 'No public rate sheet found: PSX standard assumed.' },
  { id: 'scs', name: 'Standard Capital Securities', fee: BRK_STD, src: 'No public rate sheet found: PSX standard assumed.' },
  { id: 'foundation', name: 'Foundation Securities', fee: BRK_STD, src: 'No public rate sheet found: PSX standard assumed.' },
  { id: 'faraz', name: 'Syed Faraz Equities', fee: BRK_STD, src: 'No public rate sheet found: PSX standard assumed.' },
  { id: 'chase', name: 'Chase Securities Pakistan', fee: BRK_STD, src: 'No public rate sheet found: PSX standard assumed.' },
  { id: 'youngs', name: 'Youngs Capital', fee: BRK_STD, src: 'No public rate sheet found: PSX standard assumed.' },
  { id: 'mra', name: 'MRA Securities', fee: BRK_STD, src: 'No public rate sheet found: PSX standard assumed.' },
  { id: 'growth', name: 'Growth Securities', fee: BRK_STD, src: 'No public rate sheet found: PSX standard assumed.' },
  { id: 'adam', name: 'Adam Securities', fee: BRK_STD, src: 'No public rate sheet found: PSX standard assumed.' },
  { id: 'adamusman', name: 'Adam Usman Securities', fee: BRK_STD, src: 'No public rate sheet found: PSX standard assumed.' },
  { id: 'apex', name: 'Apex Capital Securities', fee: BRK_STD, src: 'No public rate sheet found: PSX standard assumed.' },
  { id: 'finqalab', name: 'Finqalab', extra: true, fee: { ...BRK_STD, comm: 0.25 }, src: 'Published rate, matched against a Finqalab periodic trade report (September to October 2026): 0.25% commission with a minimum of 3 paisa a share. Finqalab is the online brand of Next Capital. Sales tax and CDC are billed at actual and are not in that report.' }
];
let BRK_ADDING = false, BRK_EDITING = false; // the fee fields stay hidden behind a small Edit button until it is pressed
const brokerById = id => BROKERS.find(b => b.id === id) || (S.customBrokers || []).find(b => b.id === id) || null;
function brokerCard(pf) {
  const cur = pf.broker && brokerById(pf.broker), c = feeCfg(pf), mine = S.customBrokers || [];
  const num_ = (id, label, v, step) => `<label class="cgf"><span>${label}</span><input id="${id}" type="number" step="${step}" min="0" value="${v}"></label>`;
  const feeFields = (p, c) => `<div class="brkfees">${num_(p + 'Comm', 'Commission (% of trade value)', c.comm, 0.01)}${num_(p + 'Min', 'Minimum per share (Rs)', c.minShare ?? 0, 0.001)}${num_(p + 'Sst', 'Sales tax on commission (%)', c.sst, 0.01)}${num_(p + 'Cdc', 'CDC charge (Rs per share)', c.cdc, 0.001)}${num_(p + 'Cgt', 'Capital gains tax (%)', c.cgt, 0.01)}</div>`;
  const opts = `<option value="">Not selected</option><optgroup label="Top brokers on PSX">${BROKERS.filter(b => !b.extra).map(b => `<option value="${b.id}" ${pf.broker === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</optgroup><optgroup label="Other brokers">${BROKERS.filter(b => b.extra).map(b => `<option value="${b.id}" ${pf.broker === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</optgroup>${mine.length ? `<optgroup label="My brokers">${mine.map(b => `<option value="${b.id}" ${pf.broker === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</optgroup>` : ''}<option value="__add" ${BRK_ADDING ? 'selected' : ''}>+ My broker is not listed</option>`;
  const body = BRK_ADDING ? `<div class="brkadd"><label class="cgf"><span>Broker name</span><input id="bk_name" maxlength="60" placeholder="e.g. My Securities Ltd" autocomplete="off"></label>${feeFields('bk_', { ...BRK_STD })}<div class="row" style="justify-content:flex-start;gap:8px"><button type="button" id="bk_add">Save broker</button><button type="button" class="ghost" id="bk_cancel">Cancel</button><span class="dn" id="bk_err" role="alert"></span></div></div>`
    : cur && !BRK_EDITING ? `<div class="brkcur"><div class="row wrap brksum"><b>${esc(cur.name)}</b><span class="badge" title="${esc(cur.src || '')}">${cur.src ? (/^Published/.test(cur.src) ? 'Published rates' : 'PSX standard rates') : 'Your own rates'}</span><span class="lbl">${c.comm}%${c.minShare ? ' · min Rs ' + c.minShare + '/share' : ''} · tax ${c.sst}% · CDC Rs ${c.cdc}</span><button type="button" class="sm ghost brkedit" id="bk_edit">Edit fees</button></div></div>`
    : cur ? `<div class="brkcur"><div class="row wrap" style="justify-content:flex-start;gap:8px"><b>${esc(cur.name)}</b><span class="badge" title="${esc(cur.src || '')}">${cur.src ? (/^Published/.test(cur.src) ? 'Published rates' : 'PSX standard rates') : 'Your own rates'}</span></div>
        ${feeFields('bk_', c)}<div class="row" style="justify-content:flex-start;gap:8px"><button type="button" class="sm" id="bk_save">Save fees</button><button type="button" class="sm ghost" id="bk_done">Cancel</button>${cur.src ? '' : '<button type="button" class="sm ghost dn" id="bk_del">Remove this broker</button>'}<span class="lbl" id="bk_msg"></span></div></div>`
    : '';
  return `<div class="card setcard" id="brkCard"><b>Broker &amp; fees</b><label class="lbl">My broker<select id="ep_broker">${opts}</select></label>${body}</div>`;
}
(function () { // events for the card, delegated so they survive every re-draw
  const pfOf = () => { const m = (location.hash || '').split('/'); return getPf(m[2]) || getPf(m[1]); };
  const read = () => { const g = id => +document.getElementById('bk_' + id).value; const v = { comm: g('Comm'), minShare: g('Min'), sst: g('Sst'), cdc: g('Cdc'), cgt: g('Cgt') }; return Object.values(v).every(x => x >= 0) ? v : null; };
  document.addEventListener('change', e => { if (!e.target.closest('#ep_broker')) return; const pf = pfOf(); if (!pf) return; const v = e.target.value;
    BRK_EDITING = false; if (v === '__add') { BRK_ADDING = true; render(); return; } BRK_ADDING = false;
    if (!v) { delete pf.broker; save(); render(); return; }
    const b = brokerById(v); if (b) { pf.broker = b.id; pf.feeCfg = { ...b.fee }; save(); } render(); });
  document.addEventListener('click', e => { const pf = pfOf(); if (!pf) return;
    if (e.target.closest('#bk_cancel')) { BRK_ADDING = false; render(); return; }
    if (e.target.closest('#bk_edit')) { BRK_EDITING = true; render(); return; }
    if (e.target.closest('#bk_done')) { BRK_EDITING = false; render(); return; }
    if (e.target.closest('#bk_save')) { const f = read(), m = document.getElementById('bk_msg'); if (!f) { if (m) m.textContent = 'Fees cannot be negative.'; return; } pf.feeCfg = f; const b = brokerById(pf.broker); if (b && !b.src) b.fee = f; BRK_EDITING = false; save(); render(); return; }
    if (e.target.closest('#bk_add')) { const name = (document.getElementById('bk_name').value || '').trim(), f = read(), err = document.getElementById('bk_err'); if (!name) { err.textContent = 'Enter the broker name.'; return; } if (!f) { err.textContent = 'Fees cannot be negative.'; return; }
      S.customBrokers = S.customBrokers || []; const b = { id: 'c_' + uid(), name, fee: f }; S.customBrokers.push(b); pf.broker = b.id; pf.feeCfg = f; BRK_ADDING = false; save(); render(); return; }
    if (e.target.closest('#bk_del')) { const b = brokerById(pf.broker); if (!b || b.src) return; askConfirm({ title: 'Remove ' + b.name + '?', text: 'Portfolios keep the fees they already have.', ok: 'Remove' }).then(ok => { if (!ok) return; S.customBrokers = (S.customBrokers || []).filter(x => x.id !== b.id); S.portfolios.forEach(p => { if (p.broker === b.id) delete p.broker; }); save(); render(); }); } });
})();
