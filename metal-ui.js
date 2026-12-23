// Gold and silver. A metal is tracked like a stock with a price per gram of PURE metal: symbols GOLD and SILVER, quantity = grams of pure metal.
// So holdings, average cost, profit and loss, charts and the combined dashboard all work without special cases. What is special here is how you
// ENTER metal (weight in tola, gram, masha or ounce, purity in karats, making charges), how quantities are shown, and where the price comes from.
// Prices: server /api/metals (world spot price x USD/PKR). Local shop and sarafa rates differ a little; S.metalPrem lets you add a premium or discount in %.
// Loaded before app.js; uses app.js helpers at call time.

const TOLA_G = 11.6638038, MASHA_G = TOLA_G / 12, OZ_G = 31.1034768;
const METAL_UNITS = { tola: ['Tola', TOLA_G], gram: ['Gram', 1], masha: ['Masha', MASHA_G], oz: ['Troy ounce', OZ_G] };
const METAL_DEF = {
  GOLD: { name: 'Gold', purities: [['24K (pure)', 1], ['22K', 22 / 24], ['21K', 21 / 24], ['18K', 0.75], ['14K', 14 / 24]], unit: 'tola' },
  SILVER: { name: 'Silver', purities: [['999 (pure)', 1], ['Sterling 925', 0.925], ['900', 0.9], ['800', 0.8]], unit: 'tola' } };
const isMetal = sym => sym === 'GOLD' || sym === 'SILVER';
const metalPrem = sym => +((S.metalPrem || {})[sym]) || 0; // percent added to the world-based price
let METAL_INFO = null;

function addMetalStocks() {
  if (!STOCKS.some(s => s.s === 'GOLD')) STOCKS.push({ s: 'GOLD', n: 'Gold', p: 0, pc: 0, sec: 'Precious metals', v: null, kse: false, metal: true }, { s: 'SILVER', n: 'Silver', p: 0, pc: 0, sec: 'Precious metals', v: null, kse: false, metal: true });
}
async function refreshMetals() {
  try { const r = await fetch('/api/metals'); if (!r.ok) return; METAL_INFO = await r.json(); METAL_INFO.at = Date.now();
    for (const [sym, k] of [['GOLD', 'gold'], ['SILVER', 'silver']]) { const s = STOCKS.find(x => x.s === sym), d = METAL_INFO[k], f = 1 + metalPrem(sym) / 100; if (s && d && d.perGram) { s.p = +(d.perGram * f).toFixed(2); s.pc = +((d.prev || d.perGram) * f).toFixed(2); } } } catch (e) { }
}
setInterval(() => { if (typeof refreshMetals === 'function') refreshMetals().then(() => { if (/^#\/(home|portfolio|stock)/.test(location.hash || '#/home') && typeof render === 'function' && !document.querySelector('#modal:not(.hidden)')) render(); }); }, 120e3);

// ---- display helpers ----
const gTxt = g => (+g.toFixed(3)).toLocaleString('en-PK', { maximumFractionDigits: 3 }) + ' g';
const tolaTxt = g => (+(g / TOLA_G).toFixed(3)).toLocaleString('en-PK', { maximumFractionDigits: 3 }) + ' tola';
const qtyTxt = (sym, q) => isMetal(sym) ? `${gTxt(q)}<small class="mtola"> · ${tolaTxt(q)}</small>` : q.toLocaleString();
const qtyShort = (sym, q) => isMetal(sym) ? `${gTxt(q)} (${tolaTxt(q)})` : `${q.toLocaleString()} sh`;
const avgTxt = (sym, avg) => isMetal(sym) ? `avg Rs ${num(avg)}/g` : `avg ${num(avg)}`;
const perTola = (sym, perGram) => perGram * TOLA_G;

// ---- the rates card (shown on a Commodities portfolio) ----
function metalRatesCard() {
  const d = METAL_INFO, g = STOCKS.find(s => s.s === 'GOLD'), s = STOCKS.find(x => x.s === 'SILVER');
  if (!d || !g || !(g.p > 0)) return '<div class="card mrates"><b>Gold and silver rates</b><div class="lbl">Loading the latest rates…</div></div>';
  const chip = (sym, st) => { const dp = st.pc ? (st.p - st.pc) / st.pc * 100 : 0; return `<span class="${cls(dp)}">${arrow(dp)} ${pct(dp)}</span>`; };
  const row = (name, sym, st) => `<div class="mrrow"><div><b>${name}</b><small>${sym === 'GOLD' ? '24K, pure' : '999 fine'}</small></div><div class="mrv"><b>Rs ${num(Math.round(st.p * TOLA_G))}</b><small>per tola</small></div><div class="mrv"><b>Rs ${num(Math.round(st.p))}</b><small>per gram</small></div><div class="mrv">${chip(sym, st)}<small>today</small></div></div>`;
  return `<div class="card mrates"><div class="row wrap"><b>Gold and silver rates</b><span class="lbl">${esc(d.source || '')} · USD/PKR ${num(d.usdpkr)}</span></div>${row('Gold', 'GOLD', g)}${row('Silver', 'SILVER', s)}
    <div class="mprem"><label class="lbl">Gold local premium %<input id="mpGOLD" type="number" step="0.1" value="${metalPrem('GOLD')}" aria-label="Gold local premium percent"></label><label class="lbl">Silver local premium %<input id="mpSILVER" type="number" step="0.1" value="${metalPrem('SILVER')}" aria-label="Silver local premium percent"></label></div>
    <div class="lbl note">Rates are the world price converted to rupees, so your local sarafa or shop rate may differ a little: add the difference as a premium (or a minus number) above. Jewellery usually sells for less than the pure-metal value because of making charges. For information only.</div></div>`;
}
document.addEventListener('change', e => { const i = e.target.closest('#mpGOLD,#mpSILVER'); if (!i) return; S.metalPrem = { ...(S.metalPrem || {}), [i.id.slice(2)]: +i.value || 0 }; save(); refreshMetals().then(() => render()); });

// ---- Buy / sell form ----
function metalForm(pf, type0, edit, sym0) {
  const e = edit || null, mt = e && e.meta ? e.meta : {};
  const unitOpts = Object.entries(METAL_UNITS).map(([k, [l]]) => `<option value="${k}">${l}</option>`).join('');
  const sym1 = (e ? e.sym : sym0) || 'GOLD', type1 = (e ? e.type : type0) || 'BUY', def = METAL_DEF[sym1], isBuy = type1 === 'BUY', live = STOCKS.find(x => x.s === sym1), mrate = live && live.p > 0 ? live.p : 0;
  const title = e ? 'Edit ' + def.name.toLowerCase() + (isBuy ? ' purchase' : ' sale') : def.name + (isBuy ? ' buy' : ' sell');
  openForm(`<div class="mf-head"><span class="mf-ico ${sym1 === 'GOLD' ? 'au' : 'ag'}" aria-hidden="true">${sym1 === 'GOLD' ? 'Au' : 'Ag'}</span><div class="mf-t"><h2>${title}</h2><small>${esc(pf.name)}${mrate ? ` · market rate Rs ${num(Math.round(mrate))}/g (Rs ${num(Math.round(mrate * TOLA_G))}/tola)` : ''}</small></div><span class="mf-tag ${isBuy ? 'up' : 'dn'}">${isBuy ? 'BUY' : 'SELL'}</span></div>
    <input type="hidden" id="f_type" value="${type1}"><input type="hidden" id="f_sym" value="${sym1}"><div id="f_tseg" hidden></div><div id="f_mseg" hidden></div>
    <div id="f_held" class="held" aria-live="polite"></div>
    <div class="mf-sec">Weight and purity</div>
    <div class="row2"><label class="lbl">Weight<input id="f_wt" type="number" step="any" min="0" placeholder="0" inputmode="decimal"></label><label class="lbl">Unit<select id="f_unit">${unitOpts}</select></label></div>
    <div class="row2"><label class="lbl">Purity<select id="f_pur"></select></label><label class="lbl">Form<select id="f_form"><option>Bar or coin</option><option>Jewellery</option><option>Other</option></select></label></div>
    <div class="mf-sec">Amount</div>
    <div class="row2"><label class="lbl" id="f_totl"><span id="f_totlbl">Total paid (Rs)</span><input id="f_total" type="number" step="0.01" min="0" placeholder="0.00" inputmode="decimal"></label>
      <label class="lbl"><span id="f_mklbl">Making charges (Rs)</span><input id="f_mk" type="number" step="0.01" min="0" placeholder="0.00" inputmode="decimal"></label></div>
    <div class="mf-help" id="f_mkh">Making charges are part of the total paid.</div>
    <div class="row mf-quick"><button type="button" class="linkbtn" id="f_mkt">Use today's market price</button><button type="button" class="linkbtn hidden" id="f_all">Sell all I hold</button></div>
    <div class="mf-sec">Details</div>
    <div class="row2"><label class="lbl">Date<input id="f_date" type="date" value="${today()}"></label><label class="lbl">Note<input id="f_note" type="text" maxlength="80" placeholder="Optional, e.g. shop name"></label></div>
    <div id="f_receipt" class="receipt" aria-live="polite"></div><div id="f_err" class="dn" role="alert" style="font-size:13px;min-height:1em"></div>`, f => {
    const err = m => { const el = $('#f_err'); if (el) el.textContent = m; return false; };
    const type = f('type'), sym = f('sym'), unit = f('unit'), wt = +f('wt'), pur = +f('pur'), total = +f('total'), mk = +f('mk') || 0, date = f('date'), buy = type === 'BUY';
    if (!(wt > 0)) return err('Enter the weight.'); if (!(total > 0)) return err(buy ? 'Enter the total you paid.' : 'Enter the amount you received.'); if (!date) return err('Pick a date.'); if (mk < 0 || mk > total * 5) return err('Check the making charges.');
    const gross = wt * METAL_UNITS[unit][1], pure = +(gross * pur).toFixed(4), price = +((buy ? total - mk : total + mk) / pure).toFixed(4);
    if (!(price > 0)) return err('The making charges are larger than the total. Check the numbers.');
    const t = { id: e ? e.id : uid(), type, sym, qty: pure, price, fee: mk, date, own: e ? e.own : true, meta: { wt, unit, purity: pur, form: f('form'), note: f('note').trim() } };
    const others = pf.trades.filter(x => !e || x.id !== e.id), run = [...others.filter(x => x.sym === sym), t].sort(tradeCmp); let held = 0;
    for (const x of run) { held += x.type === 'BUY' ? x.qty : -x.qty; if (held < -1e-6) return err(x === t ? `You only hold ${gTxt(held + x.qty)} of pure ${METAL_DEF[sym].name.toLowerCase()} on ${t.date}; cannot sell ${gTxt(pure)}.` : `This would leave ${METAL_DEF[sym].name.toLowerCase()} short on ${x.date}: a later sale needs it.`); }
    if (e) { const old = pf.trades.find(x => x.id === e.id); metalUnfund(pf, old); delete old.pnl; Object.assign(old, t); } else pf.trades.push(t);
    metalFund(pf, t); }, e ? 'Save changes' : 'Save ' + def.name.toLowerCase() + (isBuy ? ' purchase' : ' sale'));
  $('#sheet').classList.add('wide');
  const typeEl = $('#f_type'), symEl = $('#f_sym'), wtEl = $('#f_wt'), unitEl = $('#f_unit'), purEl = $('#f_pur'), totEl = $('#f_total'), mkEl = $('#f_mk');
  const buy = () => typeEl.value === 'BUY', pure = () => (+wtEl.value || 0) * METAL_UNITS[unitEl.value][1] * (+purEl.value || 0);
  const fillPur = () => { const d = METAL_DEF[symEl.value]; purEl.innerHTML = d.purities.map(([l, v]) => `<option value="${v}">${l}</option>`).join(''); };
  const mkt = () => { const st = STOCKS.find(s => s.s === symEl.value); return st && st.p > 0 ? st.p : 0; };
  const heldPure = () => { const h = heldOf(pf, symEl.value); return h ? h.qty : 0; };
  const receipt = () => { const box = $('#f_receipt'), g = pure(), tot = +totEl.value || 0, mk = +mkEl.value || 0, st = STOCKS.find(s => s.s === symEl.value), name = METAL_DEF[symEl.value].name;
    if (!(g > 0) || !(tot > 0)) { box.innerHTML = '<div class="rc-empty">Enter the weight and the amount to see your receipt.</div>'; return; }
    const price = (buy() ? tot - mk : tot + mk) / g, lines = [rcLine('Metal', `${name} · ${esc(purEl.options[purEl.selectedIndex].text)}`), rcLine('Weight entered', `${num(+wtEl.value)} ${METAL_UNITS[unitEl.value][0].toLowerCase()}${+wtEl.value === 1 ? '' : 's'} = ${gTxt(+wtEl.value * METAL_UNITS[unitEl.value][1])}`), rcLine('Pure metal', `${gTxt(g)} <small>(${tolaTxt(g)})</small>`), rcLine('Price per gram of pure metal', 'Rs ' + num(Math.round(price))), rcLine(buy() ? 'You pay' : 'You receive', fmt(tot), 'tot')];
    if (st && st.p > 0) { const worth = g * st.p, diff = buy() ? tot - worth : worth - tot; lines.push(rcLine('Worth at today\'s rate', fmt(worth)), rcLine(buy() ? 'Paid above market' : 'Received below market', `<span class="${diff > 0 ? 'dn' : 'up'}">${fmt(Math.abs(diff))}${diff > 0 ? '' : ' (better than market)'}</span>`)); }
    if (!buy()) { const h = heldOf(pf, symEl.value), avg = h ? h.avg : 0, pl = tot - avg * g; lines.push(rcLine('Pure metal left', gTxt(heldPure() - g), heldPure() - g < -1e-6 ? 'dn' : ''), h ? rcLine('Profit on this sale', `<span class="${cls(pl)}">${fmt(pl)}</span> <small>vs average cost</small>`) : ''); }
    box.innerHTML = `<div class="rc-title"><b>Receipt</b><span>${esc(dstr($('#f_date').value || today()))}</span></div>${lines.join('')}`; };
  const heldText = () => { const q = heldPure(), box = $('#f_held'); box.innerHTML = q > 0 ? `<span class="heldchip">You hold <b>${gTxt(q)}</b> pure ${METAL_DEF[symEl.value].name.toLowerCase()} (${tolaTxt(q)}) · avg cost Rs ${num(Math.round(heldOf(pf, symEl.value).avg))}/g</span>` : (buy() ? '' : `<span class="dn">You do not hold any ${METAL_DEF[symEl.value].name.toLowerCase()} in ${esc(pf.name)}.</span>`); $('#f_all').classList.toggle('hidden', buy() || !(q > 0)); };
  const labels = () => { $('#f_totlbl').textContent = buy() ? 'Total paid (Rs)' : 'Amount received (Rs)'; $('#f_mklbl').textContent = buy() ? 'Making charges (Rs)' : 'Selling charges (Rs)'; $('#f_mkh').textContent = buy() ? 'Making charges, wastage and other costs are part of the total paid.' : 'Charges or deductions already taken off the amount received.'; $('#f_mkt').textContent = buy() ? "Use today's market price" : "Use today's value"; };
  const seg = (box, attr, set) => box.querySelectorAll('[' + attr + ']').forEach(b => b.onclick = () => { box.querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); set(b.getAttribute(attr)); labels(); heldText(); receipt(); });
  fillPur(); unitEl.value = def.unit; labels(); heldText(); // the metal and side come from the Add menu entry (Gold buy, Gold sell, Silver buy, Silver sell)
  if (!isBuy) $('#f_all').classList.remove('hidden');
  $('#f_mkt').onclick = () => { const g = pure(), p = mkt(); if (!(g > 0)) { $('#f_err').textContent = 'Enter the weight first.'; return; } $('#f_err').textContent = ''; totEl.value = Math.round(g * p); receipt(); };
  $('#f_all').onclick = () => { const q = heldPure(); if (!(q > 0)) return; const per = METAL_UNITS[unitEl.value][1] * (+purEl.value || 1); wtEl.value = +(q / per).toFixed(4); receipt(); };
  $('#sheet').oninput = receipt; $('#sheet').onchange = () => { heldText(); receipt(); }; // property handlers, so reopening the form never stacks old ones
  if (e) { // edit: put the saved values back
    typeEl.value = e.type; symEl.value = e.sym;
    fillPur(); unitEl.value = mt.unit || 'gram'; wtEl.value = mt.wt != null ? mt.wt : +(e.qty / (mt.purity || 1)).toFixed(4); purEl.value = String(mt.purity || 0.999); if (!purEl.value) purEl.selectedIndex = 0; $('#f_form').value = mt.form || 'Bar or coin';
    totEl.value = e.type === 'BUY' ? +(e.qty * e.price + e.fee).toFixed(2) : +(e.qty * e.price - e.fee).toFixed(2); mkEl.value = e.fee || ''; $('#f_date').value = e.date; $('#f_note').value = mt.note || ''; labels(); heldText(); }
  receipt();
}
// a purchase also records the matching deposit, so Invested equals what you paid and cash stays untouched; a sale puts the proceeds into cash
function metalFund(pf, t) {
  const amt = t.qty * t.price + (t.type === 'BUY' ? t.fee : -t.fee);
  if (t.type === 'BUY') { (pf.cashLog = pf.cashLog || []).push({ id: uid(), kind: 'DEPOSIT', amount: +amt.toFixed(2), date: t.date, note: `Funds for ${METAL_DEF[t.sym].name.toLowerCase()} purchase`, ref: t.id }); pf.deposits += +amt.toFixed(2); }
  else pf.cash += +amt.toFixed(2);
}
function metalUnfund(pf, t) {
  if (t.type === 'BUY') { (pf.cashLog || []).filter(c => c.ref === t.id).forEach(c => { pf.deposits -= investedDelta(c); }); pf.cashLog = (pf.cashLog || []).filter(c => c.ref !== t.id); }
  else pf.cash -= t.qty * t.price - t.fee;
}

// ---- the page for #/stock/GOLD and #/stock/SILVER ----
function metalPage(sym) {
  const st = stock(sym), d = st.p - st.pc, def = METAL_DEF[sym], info = METAL_INFO && METAL_INFO[sym === 'GOLD' ? 'gold' : 'silver'];
  setTimeout(() => { loadChart(sym); document.querySelectorAll('[data-cr]').forEach(b => b.onclick = () => { chartRange = b.dataset.cr; document.querySelectorAll('[data-cr]').forEach(x => x.classList.toggle('on', x === b)); loadChart(sym); }); });
  const mine = S.portfolios.map(p => ({ p, h: heldOf(p, sym) })).filter(x => x.h);
  const purRows = def.purities.map(([l, v]) => `<tr><td>${l}</td><td>Rs ${num(Math.round(st.p * v * TOLA_G))}</td><td>Rs ${num(Math.round(st.p * v))}</td><td>Rs ${num(Math.round(st.p * v * 10))}</td></tr>`).join('');
  return `<a href="#/home" class="sub">← Dashboard</a>
  <div class="row wrap" style="margin:6px 0 10px"><div class="row" style="gap:12px;justify-content:flex-start">${avatar(sym, 'lg')}<div><h1 style="margin:0">${esc(def.name)}</h1><div class="sub" style="margin:0">Pure ${esc(def.name.toLowerCase())} · price per gram</div></div></div>
    <div><b style="font-size:22px">Rs ${num(st.p)}</b> <span class="${cls(d)}">${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}</span> <span class="chip ${cls(d)}">${arrow(d)} ${pct(st.pc ? d / st.pc * 100 : 0)}</span><div class="lbl">Rs ${num(Math.round(st.p * TOLA_G))} per tola</div></div></div>
  <div class="card"><div class="pill" style="flex-wrap:wrap">${RANGE_LIST.map(r => `<button data-cr="${r}" class="${r === chartRange ? 'on' : ''}">${r}</button>`).join('')}</div><div id="chartBox"></div><div class="lbl note">History is the world price converted to rupees at each day's USD/PKR rate, per gram of pure metal.</div></div>
  <h2>Rate by purity</h2><div class="card tcard"><div class="scroll"><table><tr><th>${sym === 'GOLD' ? 'Karat' : 'Fineness'}</th><th>Per tola</th><th>Per gram</th><th>Per 10 grams</th></tr>${purRows}</table></div></div>
  ${METAL_INFO ? `<div class="lbl note" style="margin-top:8px">World price $${num(info ? info.usdOz : 0)} per troy ounce · USD/PKR ${num(METAL_INFO.usdpkr)}${metalPrem(sym) ? ` · includes your ${metalPrem(sym)}% local premium` : ''}. Shop and sarafa rates differ a little; jewellery sells for less than pure-metal value.</div>` : ''}
  <h2>Your ${esc(def.name.toLowerCase())}</h2>${mine.length ? `<div class="card tcard"><div class="scroll"><table><tr><th>Portfolio</th><th>Weight (pure)</th><th>Value</th><th>Profit / loss</th></tr>${mine.map(({ p, h }) => `<tr><td><a href="#/portfolio/${p.id}/stock/${sym}">${esc(p.name)}</a></td><td>${qtyTxt(sym, h.qty)}</td><td>${fmt(h.value)}</td><td class="${cls(h.pnl)}">${fmt(h.pnl)} <small>(${pct(h.cost ? h.pnl / h.cost * 100 : 0)})</small></td></tr>`).join('')}</table></div></div>` : `<div class="empty">You do not hold any ${esc(def.name.toLowerCase())} yet. Create a Commodities portfolio to record what you own.</div><a class="btn" href="#/create">Create a Commodities portfolio</a>`}`;
}

// ---- Analytics for a Commodities portfolio (the share health score does not apply to metal) ----
function metalAnalytics(pf, bare) {
  const st = stats(pf), hs = st.hs.filter(h => h.st.metal), tot = hs.reduce((a, h) => a + h.value, 0) || 1;
  const head = bare ? '' : `<div class="row wrap" style="margin-bottom:10px"><div><h1>Analytics</h1><div class="sub">Commodities summary · ${esc(pf.name)}</div></div><div class="pill" style="flex-wrap:wrap">${S.portfolios.map(p => `<a href="#" data-apf="${p.id}" class="pbtn ${p.id === pf.id ? 'on' : ''}">${esc(p.name)}</a>`).join('')}</div></div>`;
  if (!hs.length) return head + '<div class="empty">No gold or silver recorded yet. Use Buy / sell on the portfolio page.</div>';
  const paid = hs.reduce((a, h) => a + h.cost, 0), making = pf.trades.filter(t => t.type === 'BUY').reduce((a, t) => a + (t.fee || 0), 0), pl = st.value - paid;
  const k = (l, v, s = '', c = '') => `<div class="card"><div class="lbl">${l}</div><div class="val ${c}">${v}</div><small class="lbl">${s}</small></div>`;
  const rows = hs.map(h => { const dp = dayPctOf(h.st), up = h.cost ? h.pnl / h.cost * 100 : 0, brk = h.cost && h.qty ? h.cost / h.qty : 0;
    return `<tr><td><span class="symcell">${avatar(h.sym)}<span><b>${esc(METAL_DEF[h.sym].name)}</b></span></span></td><td>${qtyTxt(h.sym, h.qty)}</td><td>Rs ${num(Math.round(h.avg))}/g<small class="sub2">breakeven Rs ${num(Math.round(brk))}/g</small></td><td>Rs ${num(Math.round(h.st.p))}/g<small class="sub2 ${cls(dp)}">${arrow(dp)} ${pct(dp)} today</small></td><td>${fmt(h.value)}<small class="sub2">${(h.value / tot * 100).toFixed(1)}% of metals</small></td><td class="${cls(h.pnl)}">${fmt(h.pnl)}<small class="sub2">${pct(up)}</small></td></tr>`; }).join('');
  const bars = hs.map(h => `<div class="hrow"><div class="row"><span>${avatar(h.sym)} ${esc(METAL_DEF[h.sym].name)}</span><b>${(h.value / tot * 100).toFixed(1)}%</b></div><div class="bar"><i style="width:${(h.value / tot * 100).toFixed(1)}%"></i></div></div>`).join('');
  return head + `<div class="grid g3">${k('Value today', fmt(st.value), 'pure-metal value at today\'s rate')}${k('Total cost', fmt(paid), 'including making charges')}${k('Profit / loss', fmt(pl), pct(paid ? pl / paid * 100 : 0), cls(pl))}${k('Making charges paid', fmt(making), 'a cost that does not come back when you sell')}${k('Breakeven', hs.map(h => `${METAL_DEF[h.sym].name} Rs ${num(Math.round(h.cost / h.qty))}/g`).join(' · '), 'rate needed to recover cost')}${k('Today', mDeltaTxt(st.day), pct(st.dayPct), cls(st.day))}</div>
  <h2>Holdings</h2><div class="card tcard"><div class="scroll"><table><tr><th>Metal</th><th>Pure weight</th><th>Avg cost</th><th>Rate now</th><th>Value</th><th>Profit / loss</th></tr>${rows}</table></div></div>
  <h2>Split</h2><div class="card">${bars}</div>
  <div class="lbl note" style="margin-top:10px">Values use the pure-metal rate. Jewellery usually resells for less because of making charges and shop deductions. Informational only, not investment advice.</div>`;
}
const mDeltaTxt = a => `${arrow(a)} ${fmt(Math.abs(a))}`;
