// Trade and dividend forms: Buy / Sell toggle, a searchable company picker (type a ticker or a name), the shares you hold, and a live receipt.
// Loaded before app.js; uses app.js helpers (openForm, holdings, stock, avatar, fmt, num, esc, cashEffect, tradeCmp, logAdj, estFee, feeCfg, feeForm, heldOn, actionEditForm) at call time.

// Stocks and commodities never mix: share forms only offer shares, and anything that opens a share form picks a stocks portfolio.
const stockPfFor = sym => { const st = S.portfolios.filter(p => p.kind !== 'metals'); return st.find(p => p.id === S.home) || st.find(p => holdings(p).some(h => h.sym === sym && h.qty > 0)) || st[0] || null; };
// "Buy" from the watchlist asks which stocks portfolio the purchase belongs to (straight to the form when there is only one)
function buyInPortfolio(sym) {
  const list = S.portfolios.filter(p => p.kind !== 'metals');
  if (!list.length) return askInfo({ title: 'Create a stocks portfolio first', text: 'Commodities portfolios only hold gold and silver.' });
  if (list.length === 1) return tradeForm(list[0], sym, 'BUY');
  const st = stock(sym), rows = list.map(p => { const h = holdings(p).find(x => x.sym === sym && x.qty > 0);
    return `<button type="button" class="pickpf" data-pickpf="${p.id}">${avSpan(p, p.name)}<span class="pickpf-t"><b>${esc(p.name)}</b><small>${h ? 'Holds ' + h.qty.toLocaleString() + ' ' + esc(sym) : 'Does not hold ' + esc(sym) + ' yet'} · cash ${fmt(p.cash)}</small></span><span class="pickpf-c">›</span></button>`; }).join('');
  $('#sheet').oninput = null; $('#sheet').onchange = null; $('#sheet').className = 'sheet';
  $('#sheet').innerHTML = `<h2 style="margin:0 0 2px">Buy ${esc(sym)}</h2><div class="lbl" style="margin-bottom:10px">${esc(st.n || '')} · Rs ${num(st.p)}<br>Which portfolio is this purchase for?</div><div class="pickpfs">${rows}</div><div class="row" style="margin-top:12px"><button class="ghost" id="fcancel">Cancel</button></div>`;
  $('#modal').classList.remove('hidden'); $('#fcancel').onclick = closeForm;
  $('#sheet').querySelectorAll('[data-pickpf]').forEach(b => b.onclick = () => { const pf = getPf(b.dataset.pickpf); closeForm(); if (pf) tradeForm(pf, sym, 'BUY'); });
}
const heldOf = (pf, sym) => { const h = holdings(pf).find(x => x.sym === sym); return h && h.qty > 0 ? h : null; };
const tradedSyms = pf => [...new Set([...pf.trades.map(t => t.sym), ...pf.dividends.map(d => d.sym)])];

// ---------- company picker ----------
function rankStocks(q, pool, limit = 8) {
  q = q.trim().toLowerCase();
  const score = s => { if (!q) return 5; const t = s.s.toLowerCase(), n = String(s.n || '').toLowerCase(); if (t === q) return 0; if (t.startsWith(q)) return 1; if (n.startsWith(q)) return 2; if (t.includes(q)) return 3; if (n.split(/[^a-z0-9]+/).some(w => w.startsWith(q)) || n.includes(q)) return 4; return 99; };
  return pool.map(s => [score(s), s]).filter(x => x[0] < 99).sort((a, b) => a[0] - b[0] || (b[1].mcap || 0) - (a[1].mcap || 0)).slice(0, limit).map(x => x[1]);
}
const pickerHtml = label => `<label class="lbl" for="f_symq">${label}</label><div class="symbox"><input id="f_symq" type="text" autocomplete="off" spellcheck="false" placeholder="Type a ticker or company name" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="f_symlist">
  <input id="f_sym" type="hidden"><div id="f_symlist" class="symlist hidden" role="listbox" aria-label="Matching companies"></div><div id="f_symsel" class="symsel hidden"></div></div>`;
function bindPicker({ pool, heldNote, onChange, emptyNote }) { // pool(): stocks to choose from; heldNote(sym): text under the chosen company
  const q = $('#f_symq'), list = $('#f_symlist'), sel = $('#f_symsel'), hid = $('#f_sym'); let hits = [], act = -1;
  const close = () => { list.classList.add('hidden'); q.setAttribute('aria-expanded', 'false'); act = -1; };
  const draw = () => { if (hid.value || !q.value.trim()) { close(); return; } hits = rankStocks(q.value, pool()); list.innerHTML = hits.length ? hits.map((s, i) => { const h = pool.held && pool.held(s.s);
      return `<div class="symopt ${i === act ? 'act' : ''}" role="option" id="so${i}" data-i="${i}" aria-selected="${i === act}">${avatar(s.s)}<span class="so-id"><b>${esc(s.s)}</b><small>${esc(s.n || '')}</small></span><span class="so-px">Rs ${num(s.p)}${h ? `<small>you hold ${h.qty.toLocaleString()}</small>` : ''}</span></div>`; }).join('')
      : `<div class="symnone">${esc(emptyNote ? emptyNote(q.value) : 'No matching company.')}</div>`;
    list.classList.remove('hidden'); q.setAttribute('aria-expanded', 'true'); if (act >= 0) q.setAttribute('aria-activedescendant', 'so' + act); };
  const set = sym => { hid.value = sym || ''; if (!sym) { sel.classList.add('hidden'); q.classList.remove('hidden'); q.value = ''; onChange(null); return; }
    const st = stock(sym), d = st.p - st.pc; q.classList.add('hidden'); close(); sel.classList.remove('hidden'); q.value = sym;
    sel.innerHTML = `<div class="symsel-in">${avatar(sym)}<div class="symsel-id"><b>${esc(sym)}</b>${shBadge(st)}<div class="lbl">${esc(st.n || '')}${st.sec ? ' · ' + esc(st.sec) : ''}</div></div><div class="symsel-px"><b>Rs ${num(st.p)}</b>${st.pc ? `<small class="${cls(d)}">${arrow(d)} ${pct(d / st.pc * 100)}</small>` : ''}</div><button type="button" class="sm ghost" id="f_symchg">Change</button></div>`;
    $('#f_symchg').onclick = () => { set(null); q.focus(); }; onChange(sym); };
  q.oninput = () => { act = 0; draw(); }; // the list stays invisible until you type something
  q.onkeydown = e => { if (e.key === 'ArrowDown') { e.preventDefault(); act = Math.min(hits.length - 1, act + 1); draw(); } else if (e.key === 'ArrowUp') { e.preventDefault(); act = Math.max(0, act - 1); draw(); } else if (e.key === 'Enter') { if (hits[act]) { e.preventDefault(); e.stopPropagation(); set(hits[act].s); } } else if (e.key === 'Escape') close(); };
  list.onmousedown = e => { const o = e.target.closest('.symopt'); if (o) { e.preventDefault(); set(hits[+o.dataset.i].s); } };
  q.onblur = () => setTimeout(close, 120);
  return { set, value: () => hid.value, redraw: () => { if (!hid.value && q.value.trim()) draw(); else close(); } };
}

// ---------- receipt helpers ----------
const rcLine = (l, v, cl = '') => `<div class="rcl ${cl}"><span>${l}</span><i></i><b>${v}</b></div>`;

// ---------- trade form ----------
let TRADE_IPO = false; // set by the Add menu's "IPO allotment": the next trade form records shares received at the offer price (no commission)
const tradeForm = (pf, sym, type, edit) => { const e = edit || null, ipo = (TRADE_IPO && !edit) || !!(edit && edit.ipo); TRADE_IPO = false; if (pf.kind === 'metals' || (e && isMetal(e.sym))) return metalForm(pf, type, e, sym); if (e && e.action) return actionEditForm(pf, e);
  openForm(`<h2>${e ? 'Edit trade' : ipo ? 'IPO allotment' : 'New trade'} <span class="lbl">· ${esc(pf.name)}</span></h2>
    <div class="seg" id="f_bsseg" role="group" aria-label="Buy or sell"><button type="button" data-t="BUY" class="on" aria-pressed="true">Buy</button><button type="button" data-t="SELL" aria-pressed="false">Sell</button></div><input type="hidden" id="f_type" value="BUY">
    ${pickerHtml(pf.kind === 'funds' ? 'Fund' : 'Company')}<div id="f_held" class="held" aria-live="polite"></div>
    ${pf.kind === 'funds' ? '<div class="seg sm" id="f_byseg" role="group" aria-label="Enter by"><button type="button" data-by="units" class="on" aria-pressed="true">Units</button><button type="button" data-by="inv" aria-pressed="false">Investment</button></div>' : ''}
    <div class="row2"><label class="lbl" id="f_qtyl">${pf.kind === 'funds' ? 'Units' : 'Shares'}<input id="f_qty" type="number" min="0" step="${pf.kind === 'funds' ? 'any' : '1'}" placeholder="0"></label><label class="lbl" id="f_pricel">${pf.kind === 'funds' ? 'NAV' : 'Price per share'} (Rs)<input id="f_price" type="number" step="0.01" placeholder="0.00"></label></div>
    <div id="f_qbtns" class="qbtns hidden" role="group" aria-label="Quick ${pf.kind === 'funds' ? 'unit' : 'share'} amounts"><span class="lbl">Sell:</span><button type="button" class="sm ghost" data-pct="25">25%</button><button type="button" class="sm ghost" data-pct="50">Half</button><button type="button" class="sm ghost" data-pct="100">All ${pf.kind === 'funds' ? 'units' : 'shares'}</button></div>
    <div class="row2"><label class="lbl" id="f_feel">${pf.kind === 'funds' ? 'Deductions (front-end load, Rs)' : 'Broker fees & taxes (Rs)'}<input id="f_fee" type="number" min="0" step="0.01" placeholder="0.00"></label><label class="lbl hidden" id="f_cgtl">Capital gains tax withheld (Rs)<input id="f_cgt" type="number" min="0" step="0.01" placeholder="optional"></label></div>
    <div class="row" style="gap:8px"><div id="f_feehint" class="lbl" style="flex:1"></div>${pf.kind === 'funds' ? '' : '<button type="button" class="sm ghost" id="f_feecfg">Fee rates</button>'}</div>
    <label class="lbl">Date<input id="f_date" type="date" value="${today()}"></label>
    <label class="fcheck" id="f_reinl"><input type="checkbox" id="f_rein"> Reinvested: bought with dividend money</label>
    <div id="f_receipt" class="receipt" aria-live="polite"></div><div id="f_err" class="dn" role="alert" style="font-size:13px;min-height:1em"></div>`, async f => {
    const err = m => { const el = $('#f_err'); if (el) el.textContent = m; return false; };
    const price = +f('price'), fe = +f('fee') || 0, qty = pf.kind === 'funds' && byMode === 'inv' ? unitsFromInv(+f('qty'), price, fe, f('type')) : +f('qty'),
      t = { id: e ? e.id : uid(), type: f('type'), sym: f('sym'), qty, price, fee: fe, date: f('date'), own: e ? e.own : true, ...(ipo ? { ipo: true } : {}), ...(f('type') === 'BUY' && $('#f_rein').checked ? { reinvest: true } : {}), ...(+f('cgt') > 0 && f('type') === 'SELL' ? { cgt: +f('cgt') } : {}) };
    if (!t.sym) return err(pf.kind === 'funds' ? 'Choose a fund from the list.' : 'Choose a company from the list.'); if (!(qty > 0) || !(price > 0)) return err(`Enter ${pf.kind === 'funds' ? 'units' : 'shares'} and price above zero.`); if (!t.date) return err('Pick a date.'); if (t.fee < 0) return err('Fees cannot be negative.');
    const others = pf.trades.filter(x => !e || x.id !== e.id), run = [...others.filter(x => x.sym === t.sym), t].sort(tradeCmp); let held = 0;
    for (const x of run) { held += x.type === 'BUY' ? x.qty : -x.qty; if (held < -1e-9) return err(x === t ? `You only hold ${(held + x.qty).toLocaleString()} ${t.sym} on ${t.date}; cannot sell ${qty.toLocaleString()}.` : `This would leave ${t.sym} short on ${x.date}: a later sale needs these shares.`); }
    const base = pf.cash - (e ? cashEffect(e) : 0);
    if (t.type === 'BUY' && base + cashEffect(t) < 0 && !(await askConfirm({ title: 'Cash will go negative', text: `Cash will drop to ${fmt(base + cashEffect(t))}. Save the trade anyway? (Deposit cash first to avoid this.)`, ok: 'Save anyway', danger: false, icon: CFM_WARN }))) return false;
    if (pf.kind === 'funds' && S.funds[t.sym]) { S.funds[t.sym].nav = price; S.funds[t.sym].navDate = t.date; if (typeof fundRecordNav === 'function') fundRecordNav(t.sym, t.date, price); }
    if (e) { const was = pf.trades.find(x => x.id === e.id); if (!was.own) logAdj(pf, cashEffect(t) - cashEffect(was), `Edited ${was.type} ${was.sym}`); delete was.pnl; delete was.cgt; delete was.reinvest; Object.assign(was, t); } else pf.trades.push(t);
    pf.cash = base + cashEffect(t); }, e ? 'Save changes' : 'Confirm trade');
  $('#sheet').classList.add('wide');
  const typeEl = $('#f_type'), qtyEl = $('#f_qty'), priceEl = $('#f_price'), fee = $('#f_fee'), cgtEl = $('#f_cgt'), hint = $('#f_feehint'), c = feeCfg(pf);
  let manualFee = !!e, priceTouched = !!e;
  const isSell = () => typeEl.value === 'SELL';
  const pool = () => { const base = pf.kind === 'funds' ? fundPoolStocks() : STOCKS.filter(s => !s.metal); return isSell() && !e ? base.filter(s => heldOf(pf, s.s)) : base.filter(s => s.p > 0 || heldOf(pf, s.s)); };
  pool.held = s => heldOf(pf, s);
  const uw = pf.kind === 'funds' ? 'unit' : 'share';
  const receipt = () => { const box = $('#f_receipt'), s = picker.value(), q = curUnits(), p = +priceEl.value, fe = +fee.value || 0, cg = isSell() ? +cgtEl.value || 0 : 0;
    if (!s || !(q > 0) || !(p > 0)) { box.innerHTML = `<div class="rc-empty">Choose a ${pf.kind === 'funds' ? 'fund' : 'company'}, ${uw}s and price to see your receipt.</div>`; return; }
    const st = stock(s), h = heldOf(pf, s), gross = q * p, net = isSell() ? gross - fe - cg : -(gross + fe), base = pf.cash - (e ? cashEffect(e) : 0), lines = [];
    lines.push(rcLine(pf.kind === 'funds' ? 'Fund' : 'Company', `${esc(st.n || s)} <small>(${esc(s)})</small>`), rcLine('Order', `${isSell() ? 'Sell' : 'Buy'} ${q.toLocaleString()} ${uw}${q === 1 ? '' : 's'} at Rs ${num(p)}`), rcLine('Gross amount', fmt(gross)), rcLine(pf.kind === 'funds' ? 'Deductions' : 'Broker fees &amp; taxes', fe ? '−' + fmt(fe) : fmt(0)));
    if (isSell()) lines.push(rcLine('Capital gains tax withheld', cg ? '−' + fmt(cg) : fmt(0)));
    lines.push(rcLine(isSell() ? 'You receive' : 'You pay', fmt(Math.abs(net)), 'tot'), rcLine('Cash after this trade', fmt(base + net), base + net < 0 ? 'dn' : ''));
    if (!e) { const hq = h ? h.qty : 0;
      if (isSell()) { const avg = h && q > 0 ? saleCost(pf, s, q) / q : h ? h.avg : 0, pl = (p - avg) * q - fe; lines.push(rcLine(uw[0].toUpperCase() + uw.slice(1) + 's left', (hq - q).toLocaleString(), hq - q < 0 ? 'dn' : ''), h ? rcLine('Profit on this sale (before tax)', `<span class="${cls(pl)}">${fmt(pl)}</span> <small>vs ${isFifo(pf) ? 'FIFO cost' : 'avg cost'} Rs ${num(avg)}</small>`) : ''); }
      else lines.push(rcLine(uw[0].toUpperCase() + uw.slice(1) + 's after purchase', (hq + q).toLocaleString()), rcLine('New average cost', 'Rs ' + num(((h ? h.cost : 0) + gross + fe) / (hq + q)))); }
    box.innerHTML = `<div class="rc-title"><b>Receipt</b><span>${esc(dstr(($('#f_date').value) || today()))}</span></div>${lines.join('')}`; };
  const heldText = () => { const s = picker.value(), box = $('#f_held'), qb = $('#f_qbtns'); qb.classList.toggle('hidden', !(isSell() && s && heldOf(pf, s)) || (pf.kind === 'funds' && byMode === 'inv'));
    if (!s) { box.innerHTML = pf.kind === 'funds' && !Object.keys(S.funds || {}).length ? '<span class="dn">You have not added any funds yet. Close this and use “＋ Add → Manage funds” to add one first.</span>' : isSell() && !e ? (pool().length ? `<span class="lbl">Showing only the ${pf.kind === 'funds' ? 'funds' : 'stocks'} you hold in this portfolio.</span>` : `<span class="dn">You do not hold any ${uw}s in this portfolio yet.</span>`) : ''; return; }
    const h = heldOf(pf, s); box.innerHTML = h ? `<span class="heldchip">You hold <b>${h.qty.toLocaleString()}</b> ${uw}${h.qty === 1 ? '' : 's'} · avg cost Rs ${num(h.avg)} · worth ${fmt(h.value)}</span>` : (isSell() ? `<span class="dn">You do not hold ${esc(s)} in ${esc(pf.name)}.</span>` : `<span class="lbl">You do not hold this ${pf.kind === 'funds' ? 'fund' : 'stock'} yet.</span>`); };
  const auto = () => { if (pf.kind === 'funds') { hint.textContent = ''; receipt(); return; }
    const q = +qtyEl.value, p = +priceEl.value; if (!manualFee && q > 0 && p > 0) fee.value = estFee(pf, q, p);
    if (ipo) { hint.textContent = 'IPO allotment: no broker commission. Change the fee if your broker charged one.'; receipt(); return; }
    hint.textContent = manualFee ? 'Fee entered by hand.' : `Auto fee${pf.broker && typeof brokerById === 'function' && brokerById(pf.broker) ? ' (' + brokerById(pf.broker).name + ')' : ''}: ${c.comm}% commission${c.minShare ? ' (at least Rs ' + c.minShare + '/share)' : ''} + ${c.sst}% tax on it + Rs ${c.cdc}/share CDC. Type to override.`; receipt(); };
  const picker = bindPicker({ pool, heldNote: null, emptyNote: q => isSell() && !e ? (pf.kind === 'funds' ? 'Only funds you hold can be sold. Switch to Buy to pick any fund.' : 'Only stocks you hold can be sold. Switch to Buy to pick any company.') : pf.kind === 'funds' ? 'No matching fund. Add it first from “＋ Add → Manage funds”.' : 'No matching company.', onChange: s => { if (s && !priceTouched && stock(s).p > 0) priceEl.value = stock(s).p; heldText(); auto(); } });
  const setType = t => { typeEl.value = t; document.querySelectorAll('#f_bsseg button').forEach(b => { b.classList.toggle('on', b.dataset.t === t); b.setAttribute('aria-pressed', b.dataset.t === t); });
    $('#f_cgtl').classList.toggle('hidden', t !== 'SELL'); $('#f_reinl').classList.toggle('hidden', t === 'SELL');
    if (pf.kind === 'funds') { const fl = $('#f_feel'); if (fl && fl.firstChild) fl.firstChild.textContent = t === 'SELL' ? 'Deductions (back-end load, Rs)' : 'Deductions (front-end load, Rs)'; applyByMode(); }
    const s = picker.value(); if (s && t === 'SELL' && !e && !heldOf(pf, s)) { picker.set(null); } heldText(); picker.redraw(); auto(); };
  document.querySelectorAll('#f_bsseg button').forEach(b => b.onclick = () => setType(b.dataset.t));
  document.querySelectorAll('#f_qbtns [data-pct]').forEach(b => b.onclick = () => { const h = heldOf(pf, picker.value()); if (!h) return; qtyEl.value = b.dataset.pct === '100' ? h.qty : Math.max(1, Math.floor(h.qty * +b.dataset.pct / 100)); auto(); });
  fee.oninput = () => { manualFee = fee.value !== ''; auto(); }; qtyEl.oninput = auto; priceEl.oninput = () => { priceTouched = true; auto(); }; cgtEl.oninput = receipt; $('#f_date').onchange = receipt;
  if (pf.kind !== 'funds') $('#f_feecfg').onclick = () => feeForm(pf);
  let byMode = 'units';
  const unitsFromInv = (inv, nav, ded, type) => nav > 0 ? Math.max(0, (type === 'SELL' ? inv + ded : inv - ded) / nav) : 0;
  const curUnits = () => pf.kind === 'funds' && byMode === 'inv' ? unitsFromInv(+qtyEl.value, +priceEl.value, +fee.value || 0, typeEl.value) : +qtyEl.value;
  const applyByMode = () => { if (pf.kind !== 'funds') return; const lb = $('#f_qtyl'); if (lb && lb.firstChild) lb.firstChild.textContent = byMode === 'inv' ? (isSell() ? 'You receive (Rs)' : 'Investment (Rs)') : 'Units';
    $('#f_qbtns').classList.toggle('hidden', byMode === 'inv' || !(isSell() && picker.value() && heldOf(pf, picker.value()))); };
  if (pf.kind === 'funds') { $('#f_byseg').querySelectorAll('button').forEach(b => b.onclick = () => { byMode = b.dataset.by; $('#f_byseg').querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); qtyEl.value = ''; applyByMode(); auto(); }); applyByMode(); }
  if (e) { setType(e.type); picker.set(e.sym); qtyEl.value = e.qty; priceEl.value = e.price; fee.value = e.fee; cgtEl.value = e.cgt || ''; $('#f_date').value = e.date; $('#f_rein').checked = !!e.reinvest; auto(); }
  if (ipo) { const sg = document.querySelector('#sheet .seg'); if (sg) sg.classList.add('hidden'); const pl = priceEl.closest('label'); if (pl && pl.firstChild) pl.firstChild.textContent = 'Offer price per share (Rs)'; if (!e) { manualFee = true; priceTouched = true; fee.value = 0; setType('BUY'); } heldText(); auto(); if (!sym) $('#f_symq').focus(); }
  else { if (type) setType(type); if (sym) { picker.set(sym); } else { heldText(); } auto(); if (!sym) $('#f_symq').focus(); } };

// ---------- dividend form ----------
const divForm = (pf, sym, edit) => { const e = edit || null;
  openForm(`<h2>${e ? 'Edit dividend' : 'New dividend'} <span class="lbl">· ${esc(pf.name)}</span></h2>${pickerHtml('Company')}<div id="f_held" class="held" aria-live="polite"></div>
    <label class="lbl">Amount received (Rs)<input id="f_amt" type="number" min="0" step="0.01" placeholder="0.00"></label><label class="lbl">Date<input id="f_date" type="date" value="${today()}"></label>
    <div id="f_receipt" class="receipt" aria-live="polite"></div><div id="f_err" class="dn" role="alert" style="font-size:13px;min-height:1em"></div>`, f => {
    const err = m => { const el = $('#f_err'); if (el) el.textContent = m; return false; }, amount = +f('amt');
    if (!f('sym')) return err('Choose a company from the list.'); if (!(amount > 0)) return err('Enter an amount above zero.'); if (!f('date') && !(e && !e.date)) return err('Pick a date.');
    if (e) { const was = pf.dividends.find(x => x.id === e.id); if (!was.own) logAdj(pf, amount - was.amount, `Edited dividend ${was.sym}`); if (!was.bank) pf.cash += amount - was.amount; Object.assign(was, { sym: f('sym'), amount, date: f('date') || was.date }); }
    else { const bank = dqBank(pf); pf.dividends.push({ id: uid(), sym: f('sym'), amount, date: f('date'), own: true, ...(bank ? { bank: true } : {}) }); if (!bank) pf.cash += amount; } }, e ? 'Save changes' : 'Confirm dividend');
  $('#sheet').classList.add('wide');
  const traded = tradedSyms(pf), pool = () => { const base = pf.kind === 'funds' ? fundPoolStocks() : STOCKS.filter(s => !s.metal); const mine = base.filter(s => traded.includes(s.s)); return mine.length ? mine : base.filter(s => s.p > 0); }; pool.held = s => heldOf(pf, s);
  const receipt = () => { const box = $('#f_receipt'), s = picker.value(), a = +$('#f_amt').value, d = $('#f_date').value;
    if (!s || !(a > 0)) { box.innerHTML = '<div class="rc-empty">Choose a company and the amount to see your receipt.</div>'; return; }
    const st = stock(s), q = d ? heldOn(pf, s, d, e ? null : undefined) : (heldOf(pf, s) || { qty: 0 }).qty, base = pf.cash - (e ? (pf.dividends.find(x => x.id === e.id) || { amount: 0 }).amount : 0);
    box.innerHTML = `<div class="rc-title"><b>Receipt</b><span>${esc(dstr(d || today()))}</span></div>${rcLine('Company', `${esc(st.n || s)} <small>(${esc(s)})</small>`)}${rcLine('Shares held on that date', q > 0 ? q.toLocaleString() : '<span class="lbl">none recorded</span>')}${rcLine('Dividend received', fmt(a), 'tot')}${q > 0 ? rcLine('Per share', 'Rs ' + (a / q).toFixed(2)) : ''}${e && e.bank || !e && dqBank(pf) ? rcLine('Paid to', 'Your bank account <small>(cash stays ' + fmt(pf.cash) + ')</small>') : rcLine('Cash after', fmt(base + a))}`; };
  const heldText = () => { const s = picker.value(), h = s && heldOf(pf, s); $('#f_held').innerHTML = s ? (h ? `<span class="heldchip">You hold <b>${h.qty.toLocaleString()}</b> share${h.qty === 1 ? '' : 's'} · avg cost Rs ${num(h.avg)}</span>` : '<span class="lbl">You do not hold this stock right now.</span>') : '<span class="lbl">Showing the companies you have traded in this portfolio.</span>'; };
  const picker = bindPicker({ pool, emptyNote: () => 'No matching company.', onChange: () => { heldText(); receipt(); } });
  $('#f_amt').oninput = receipt; $('#f_date').onchange = receipt;
  if (e) { picker.set(e.sym); $('#f_amt').value = e.amount; $('#f_date').value = e.date || ''; receipt(); } else { if (sym) picker.set(sym); else { heldText(); $('#f_symq').focus(); } receipt(); } };
