// ---------- Rebalance (stocks portfolios only): set a target allocation, then review + execute the exact buy/sell trades needed to reach it ----------
// Two steps, both driven by the same pf.rebalanceTargets map (symbol -> target %, autosaved as you edit so it's not lost): 'target' lets you set/lock/add
// rows and see a live donut of where the plan currently sits; 'review' turns the gap between current and target into exact share counts to buy/sell,
// and each row's button opens the normal Add Trade form (tradeui.js) pre-filled with that quantity and price — the user still reviews and confirms it.
let rbPfId = null, rbStep = 'target', rbTargets = {}, rbLocked = {};
const RB_CASH = '__CASH__';
const RB_ICO = { lock: '<path d="M7 11V8a5 5 0 0 1 10 0v3"/><rect x="5" y="11" width="14" height="10" rx="2"/>', unlock: '<path d="M7 11V8a5 5 0 0 1 9.3-2.5"/><rect x="5" y="11" width="14" height="10" rx="2"/>', trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3"/>' };
const rbIco = k => `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${RB_ICO[k]}</svg>`;

// targets = exactly what you hold right now, i.e. "no change" — the starting point before any plan, and what Reset puts you back to
function rbSeedFromHoldings(pf, st, tot) {
  rbTargets = {}; st.hs.forEach(h => rbTargets[h.sym] = +(h.value / tot * 100).toFixed(2)); rbTargets[RB_CASH] = +(pf.cash / tot * 100).toFixed(2);
}
function rbInit(pf) {
  if (rbPfId === pf.id) return;
  rbPfId = pf.id; rbStep = 'target'; rbLocked = { [RB_CASH]: true };
  const st = stats(pf), tot = st.value + pf.cash || 1, saved = pf.rebalanceTargets;
  if (saved && Object.keys(saved).length) rbTargets = { ...saved };
  else rbSeedFromHoldings(pf, st, tot);
}
const rbSave = pf => { pf.rebalanceTargets = { ...rbTargets }; save(); };
const rbTotal = () => Object.values(rbTargets).reduce((a, v) => a + (+v || 0), 0);
const rbUnlockedRemain = () => { const lockedSum = Object.keys(rbLocked).filter(k => rbLocked[k] && rbTargets[k] != null).reduce((a, k) => a + (+rbTargets[k] || 0), 0);
  return { remain: Math.max(0, 100 - lockedSum), unlocked: Object.keys(rbTargets).filter(k => !rbLocked[k]) }; };
// every unlocked row gets the exact same weight — a true equal split of whatever % the locked rows left behind
function rbEqualize() {
  const { remain, unlocked } = rbUnlockedRemain(); if (!unlocked.length) return;
  const each = +(remain / unlocked.length).toFixed(2);
  unlocked.forEach(k => rbTargets[k] = each);
}
// tilts the remaining % toward this portfolio's own better performers (total return %, from its own trades) — a quick starting point, not investment advice
function rbSuggestByPerformance(pf, st) {
  const { remain, unlocked } = rbUnlockedRemain(); if (!unlocked.length) return;
  const scored = unlocked.map(k => { if (k === RB_CASH) return { k, score: 1 }; const h = st.hs.find(x => x.sym === k), retPct = h && h.cost ? h.pnl / h.cost * 100 : 0; return { k, score: Math.max(0.25, 1 + retPct / 100) }; });
  const sum = scored.reduce((a, s) => a + s.score, 0) || 1;
  scored.forEach(s => rbTargets[s.k] = +(s.score / sum * remain).toFixed(2));
}

function rbRows(pf, st, tot) {
  st.hs.forEach(h => { if (rbTargets[h.sym] == null) rbTargets[h.sym] = 0; });
  const rows = Object.keys(rbTargets).filter(k => k !== RB_CASH).map(sym => { const h = st.hs.find(x => x.sym === sym), s = stock(sym);
    return { sym, name: s.n || sym, price: s.p || 0, curVal: h ? h.value : 0, curPct: tot ? (h ? h.value : 0) / tot * 100 : 0, target: +rbTargets[sym] || 0, locked: !!rbLocked[sym] }; });
  rows.sort((a, b) => b.curPct - a.curPct);
  const cash = { sym: RB_CASH, name: 'Cash', curVal: pf.cash, curPct: tot ? pf.cash / tot * 100 : 0, target: +rbTargets[RB_CASH] || 0, locked: !!rbLocked[RB_CASH] };
  return { rows, cash };
}

function rebalanceBody(pf, st) {
  rbInit(pf);
  const tot = st.value + pf.cash || 1, { rows, cash } = rbRows(pf, st, tot);
  return rbStep === 'target' ? rbTargetStep(rows, cash, tot) : rbReviewStep(pf, rows, cash, tot);
}

// ---------- step 1: set targets ----------
function rbRowHtml(r) {
  const isCash = r.sym === RB_CASH;
  return `<div class="rbrow" data-sym="${esc(r.sym)}">
    <div class="rbr-id">${isCash ? '<span class="thdot" style="background:#7cc7e8;width:28px;height:28px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;flex:none"></span>' : avatar(r.sym)}<span class="rbr-n"><b>${esc(isCash ? 'Cash' : r.sym)}</b><small>${esc(r.name)}</small></span></div>
    <div class="rbr-cur">${r.curPct.toFixed(1)}%</div>
    <div class="rbr-tgt"><input type="range" min="0" max="100" step="0.1" value="${r.target}" class="rbslider"${r.locked ? ' disabled' : ''} aria-label="${esc(r.sym)} target percent"><input type="number" min="0" max="100" step="0.1" value="${r.target.toFixed(1)}" class="rbnum"${r.locked ? ' disabled' : ''} aria-label="${esc(r.sym)} target percent, typed"><span class="lbl">%</span></div>
    <div class="rbr-act"><button type="button" class="iconbtn rblock${r.locked ? ' on' : ''}" title="${r.locked ? 'Unlock this target' : 'Lock this target'}" aria-pressed="${r.locked}">${rbIco(r.locked ? 'lock' : 'unlock')}</button>${isCash ? '' : `<button type="button" class="iconbtn rbdel" title="Remove from plan">${rbIco('trash')}</button>`}</div></div>`;
}
let rbDonutShown = false;
// same pop-out, hover-labelled donut used everywhere else in the app (Asset Allocation, Top Holdings) — wedges pop and dim on hover, centre shows the
// hovered symbol and its %; the wedges themselves carry the entrance pop-in motion the first time this step is shown, not on every slider drag redraw.
function rbDonutHtml(parts, anim) {
  if (!parts.length) return '<div class="empty">Set a target above 0% to see it here.</div>';
  const tot = parts.reduce((a, p) => a + p.v, 0) || 1; let acc = 0;
  const items = parts.map((p, i) => { const a0 = acc, a1 = acc + p.v / tot * 360; acc = a1; return { ...p, a0, a1, i, pct: p.v / tot * 100 }; });
  const wedges = items.map(p => `<path class="ac2w${anim ? ' ac2in' : ''}" data-i="${p.i}" data-a0="${p.a0.toFixed(3)}" data-a1="${p.a1.toFixed(3)}" data-n="${esc(p.n)}" data-p="${p.pct.toFixed(1)}" d="${acArc(AC_RI, AC_RO, p.a0, p.a1)}" fill="${p.c}" stroke="var(--card)" stroke-width="2" style="--d:${p.i * 70}ms" aria-label="${esc(p.n)} ${p.pct.toFixed(1)} percent"><title>${esc(p.n)} ${p.pct.toFixed(1)}%</title></path>`).join('');
  const hole = `<circle cx="100" cy="100" r="${AC_RI - 1}" fill="none" class="achole"/>`;
  return `<svg viewBox="0 0 200 200" class="donut ac2svg" role="img" aria-label="Target allocation" style="overflow:visible"><g class="ac2wedges">${wedges}</g>${hole}</svg><div class="dcenter" id="rbDonutCenter"><div class="lbl">Rows</div><b class="acbig">${items.length}</b></div>`;
}
function rbBindDonut() {
  const box = document.querySelector('.rbside .donutbox'); if (!box) return;
  const svg = box.querySelector('.ac2svg'), center = $('#rbDonutCenter'); if (!svg || !center) return;
  const wedges = [...svg.querySelectorAll('.ac2w')];
  const dflt = () => { center.innerHTML = `<div class="lbl">Rows</div><b class="acbig">${wedges.length}</b>`; };
  const show = i => { const w = wedges[i]; center.innerHTML = `<div class="lbl">${esc(w.dataset.n)}</div><b class="acbig">${w.dataset.p}%</b>`; };
  const pop = i => wedges.forEach((w, k) => w.setAttribute('d', acArc(AC_RI, k === i ? AC_POP : AC_RO, +w.dataset.a0, +w.dataset.a1)));
  const mark = i => { svg.classList.toggle('dimmed', i >= 0); wedges.forEach((w, k) => w.classList.toggle('on', k === i)); };
  const focusOn = i => { pop(i); mark(i); show(i); }, release = () => { pop(-1); mark(-1); dflt(); };
  wedges.forEach(w => { const i = +w.dataset.i; w.addEventListener('mouseenter', () => focusOn(i)); w.addEventListener('mouseleave', release); });
  dflt();
}
function rbTargetStep(rows, cash, tot) {
  const totalTarget = rbTotal(), ok = Math.abs(totalTarget - 100) < 0.05;
  const parts = [...rows, cash].filter(r => r.target > 0).map((r, i) => ({ v: r.target, n: r.sym === RB_CASH ? 'Cash' : r.sym, c: r.sym === RB_CASH ? '#7cc7e8' : TH_COLORS[i % TH_COLORS.length] }));
  const anim = !rbDonutShown; if (parts.length) setTimeout(() => { rbDonutShown = true; }, 1200);
  const legend = parts.map(p => `<div class="aclrow" style="cursor:default"><span class="dot" style="background:${p.c}"></span><span class="lname">${esc(p.n)}</span><b>${(p.v).toFixed(1)}%</b></div>`).join('');
  return `<div class="card rbcard">
    <div class="row wrap"><div><b>Rebalance · Target Allocation</b><div class="lbl">Set a target % per holding. Lock a row to protect it from the quick-fill buttons, and add any stock you want to start buying into.</div></div>
    <div class="row" style="gap:8px"><button type="button" class="sm ghost" id="rbReset" title="Set every target back to what you currently hold">Reset to holdings</button><button type="button" class="sm ghost" id="rbSuggest" title="Tilt the unlocked rows toward this portfolio's own better performers">Suggest by performance</button><button type="button" class="sm ghost" id="rbEqualize">Equalize to 100%</button></div></div>
    <div class="rbaddwrap"><button type="button" class="sm ghost" id="rbAddBtn">+ Add a stock to the plan</button>
      <div class="rbaddbox hidden" id="rbAddBox"><input type="text" id="rbAddQ" placeholder="Search by symbol or company name" autocomplete="off" spellcheck="false"><div class="rbaddlist" id="rbAddList"></div></div></div>
    <div class="rbwrap">
      <div class="rbtable">
        <div class="rbrow rbhead lbl"><div class="rbr-id">Symbol</div><div class="rbr-cur">Curr %</div><div class="rbr-tgt">Target %</div><div class="rbr-act">Action</div></div>
        ${rows.map(rbRowHtml).join('')}
        ${rbRowHtml(cash)}
        <div class="rbrow rbtotal"><div class="rbr-id"><b>Total</b></div><div class="rbr-cur"></div><div class="rbr-tgt"><b id="rbTotalPct" class="${ok ? 'up' : 'dn'}">${totalTarget.toFixed(1)}%</b></div><div class="rbr-act"></div></div>
      </div>
      <div class="rbside">
        <div class="lbl">Target allocation</div>
        <div class="donutbox" style="width:190px;height:190px;overflow:visible">${rbDonutHtml(parts, anim)}</div>
        <div class="rbleg" id="rbLegend">${legend}</div>
      </div>
    </div>
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button type="button" class="${ok ? '' : 'ghost'}" id="rbStart"${ok ? '' : ' disabled'}>Start Rebalancing →</button></div>
  </div>`;
}

// ---------- step 2: review & execute ----------
function rbPlanRow(r, tot) {
  const targetVal = r.target / 100 * tot, diffVal = targetVal - r.curVal, qty = r.price > 0 ? Math.floor(Math.abs(diffVal) / r.price) : 0;
  const action = qty < 1 || r.price <= 0 ? 'none' : diffVal > 0 ? 'buy' : 'sell';
  return { ...r, targetVal, diffVal, diffPct: r.target - r.curPct, qty, action };
}
function rbReviewStep(pf, rows, cash, tot) {
  const plan = rows.map(r => rbPlanRow(r, tot)), totalTarget = rbTotal();
  const totalBuy = plan.filter(p => p.action === 'buy').reduce((a, p) => a + p.qty * p.price, 0), totalSell = plan.filter(p => p.action === 'sell').reduce((a, p) => a + p.qty * p.price, 0);
  const cashTargetVal = cash.target / 100 * tot;
  const tile = (l, v, c) => `<div class="card" style="flex:1;min-width:150px"><div class="lbl">${l}</div><b style="font-size:calc(18px * var(--fs,1))" class="${c || ''}">${v}</b></div>`;
  const row = (p, i) => `<div class="rbtr"><div>${i + 1}</div><div class="rbr-id">${avatar(p.sym)}<span class="rbr-n"><b>${esc(p.sym)}</b><small>${esc(p.name)}</small></span></div>
    <div class="rbcell"><b>${p.curPct.toFixed(1)}%</b><small class="sub2">${fmt(p.curVal).replace('Rs ', '')}</small></div>
    <div class="rbcell"><b>${p.target.toFixed(1)}%</b><small class="sub2">${fmt(p.targetVal).replace('Rs ', '')}</small></div>
    <div class="rbcell"><b class="${p.diffPct >= 0 ? 'up' : 'dn'}">${p.diffPct >= 0 ? '+' : ''}${p.diffPct.toFixed(1)}%</b><small class="sub2">${fmt(Math.abs(p.diffVal)).replace('Rs ', '')}</small></div>
    <div class="rbcell">${p.action === 'none' ? '<span class="lbl">On target</span>' : `<span class="chip ${p.action === 'buy' ? 'up' : 'dn'}">${p.action === 'buy' ? 'Buy' : 'Sell'}</span><small class="sub2">${p.action === 'buy' ? 'Under' : 'Over'} allocated</small>`}</div>
    <div class="rbcell">${p.action === 'none' ? '<span class="lbl">—</span>' : `<b>${p.qty.toLocaleString()} shares</b><small class="sub2">@ ${num(p.price)}</small>`}</div>
    <div>${p.action === 'none' ? '' : `<button type="button" class="sm rbtrade${p.action === 'buy' ? '' : ' rbsell'}" data-sym="${esc(p.sym)}" data-type="${p.action === 'buy' ? 'BUY' : 'SELL'}" data-qty="${p.qty}" data-price="${p.price}">${p.action === 'buy' ? 'Buy' : 'Sell'}</button>`}</div></div>`;
  const cashRow = `<div class="rbtr"><div>${plan.length + 1}</div><div class="rbr-id">${'<span class="thdot" style="background:#7cc7e8;width:28px;height:28px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;flex:none"></span>'}<span class="rbr-n"><b>Cash</b></span></div>
    <div class="rbcell"><b>${cash.curPct.toFixed(1)}%</b><small class="sub2">${fmt(cash.curVal).replace('Rs ', '')}</small></div>
    <div class="rbcell"><b>${cash.target.toFixed(1)}%</b><small class="sub2">${fmt(cashTargetVal).replace('Rs ', '')}</small></div>
    <div class="rbcell"><b class="${cash.target - cash.curPct >= 0 ? 'up' : 'dn'}">${cash.target - cash.curPct >= 0 ? '+' : ''}${(cash.target - cash.curPct).toFixed(1)}%</b></div>
    <div class="rbcell"><span class="chip">Auto</span><small class="sub2">Adjusts with trades</small></div><div class="rbcell"><span class="lbl">—</span></div><div></div></div>`;
  return `<div class="card rbcard">
    <div class="row wrap"><a href="#" id="rbBack" class="sub">← Back to targets</a></div>
    <div class="row wrap" style="gap:12px;margin-top:10px">${tile('Total Portfolio Value', fmt(tot))}${tile('Total Buy', fmt(totalBuy), 'up')}${tile('Total Sell', fmt(totalSell), 'dn')}${tile('Target Allocation Total', totalTarget.toFixed(1) + '%')}</div>
    <div style="margin-top:16px"><b>Rebalance Your Portfolio</b><div class="lbl">We've calculated the exact trades needed to reach your target allocation. Review each trade and execute them one by one.</div></div>
    <div class="rbtwrap"><div class="rbtr rbthead lbl"><div>No</div><div>Symbol</div><div>Current</div><div>Target</div><div>Difference</div><div>Required action</div><div>Trade detail</div><div>Action</div></div>
      ${plan.map(row).join('')}${cashRow}</div>
  </div>`;
}

// ---------- binding ----------
function rbRedraw(pf, st, tot) {
  const { rows, cash } = rbRows(pf, st, tot), totalTarget = rbTotal(), ok = Math.abs(totalTarget - 100) < 0.05;
  const totalEl = $('#rbTotalPct'); if (totalEl) { totalEl.textContent = totalTarget.toFixed(1) + '%'; totalEl.className = ok ? 'up' : 'dn'; }
  const start = $('#rbStart'); if (start) { start.disabled = !ok; start.className = ok ? '' : 'ghost'; }
  const parts = [...rows, cash].filter(r => r.target > 0).map((r, i) => ({ v: r.target, n: r.sym === RB_CASH ? 'Cash' : r.sym, c: r.sym === RB_CASH ? '#7cc7e8' : TH_COLORS[i % TH_COLORS.length] }));
  const box = document.querySelector('.rbside .donutbox'); if (box) { box.innerHTML = rbDonutHtml(parts, false); rbBindDonut(); }
  const leg = $('#rbLegend'); if (leg) leg.innerHTML = parts.map(p => `<div class="aclrow" style="cursor:default"><span class="dot" style="background:${p.c}"></span><span class="lname">${esc(p.n)}</span><b>${p.v.toFixed(1)}%</b></div>`).join('');
}
function bindRebalance(pf) {
  const card = document.querySelector('.rbcard'); if (!card) return;
  const st = stats(pf), tot = st.value + pf.cash || 1;
  if (rbStep === 'review') {
    const back = $('#rbBack'); if (back) back.onclick = e => { e.preventDefault(); rbStep = 'target'; render(); };
    card.querySelectorAll('.rbtrade').forEach(b => b.onclick = () => tradeFormPreset(pf, b.dataset.sym, b.dataset.type, +b.dataset.qty, +b.dataset.price));
    return;
  }
  rbBindDonut();
  const setLabel = (row, k) => { const num = row.querySelector('.rbnum'), range = row.querySelector('.rbslider'); if (k != null) { num.value = (+k).toFixed(1); range.value = k; } };
  card.querySelectorAll('.rbrow[data-sym]').forEach(row => {
    const sym = row.dataset.sym, range = row.querySelector('.rbslider'), numEl = row.querySelector('.rbnum');
    const onMove = v => { v = Math.max(0, Math.min(100, +v || 0)); rbTargets[sym] = v; setLabel(row, v); rbRedraw(pf, st, tot); };
    range.oninput = () => onMove(range.value); numEl.oninput = () => onMove(numEl.value);
    range.onchange = numEl.onchange = () => rbSave(pf);
    const lockBtn = row.querySelector('.rblock'); if (lockBtn) lockBtn.onclick = () => { rbLocked[sym] = !rbLocked[sym]; rbSave(pf); render(); };
    const delBtn = row.querySelector('.rbdel'); if (delBtn) delBtn.onclick = () => { delete rbTargets[sym]; delete rbLocked[sym]; rbSave(pf); render(); };
  });
  const eq = $('#rbEqualize'); if (eq) eq.onclick = () => { rbEqualize(); rbSave(pf); render(); };
  const sug = $('#rbSuggest'); if (sug) sug.onclick = () => { rbSuggestByPerformance(pf, st); rbSave(pf); render(); };
  const reset = $('#rbReset'); if (reset) reset.onclick = () => { rbLocked = { [RB_CASH]: true }; rbSeedFromHoldings(pf, st, tot); rbSave(pf); render(); };
  const start = $('#rbStart'); if (start) start.onclick = () => { if (start.disabled) return; rbStep = 'review'; render(); };
  const addBtn = $('#rbAddBtn'), addBox = $('#rbAddBox'), addQ = $('#rbAddQ'), addList = $('#rbAddList');
  if (addBtn) addBtn.onclick = () => { addBox.classList.toggle('hidden'); if (!addBox.classList.contains('hidden')) addQ.focus(); };
  if (addQ) addQ.oninput = () => { const term = addQ.value.trim().toLowerCase();
    if (!term) { addList.innerHTML = ''; return; }
    const hits = STOCKS.filter(s => !s.metal && rbTargets[s.s] == null && (s.s.toLowerCase().includes(term) || (s.n || '').toLowerCase().includes(term))).slice(0, 8);
    addList.innerHTML = hits.length ? hits.map(s => `<div class="symopt" data-add="${esc(s.s)}"><span class="so-id"><b>${esc(s.s)}</b><small>${esc(s.n || '')}</small></span></div>`).join('') : '<div class="symnone">No matching stock.</div>'; };
  if (addList) addList.onmousedown = e => { const o = e.target.closest('[data-add]'); if (!o) return; rbTargets[o.dataset.add] = 0; rbSave(pf); addQ.value = ''; addList.innerHTML = ''; addBox.classList.add('hidden'); render(); };
}
// pre-fill the normal Add Trade form (tradeui.js) with the exact rebalance quantity and price, instead of inventing a separate trade flow
function tradeFormPreset(pf, sym, type, qty, price) {
  tradeForm(pf, sym, type);
  const q = $('#f_qty'), p = $('#f_price');
  if (q) { q.value = qty; q.dispatchEvent(new Event('input', { bubbles: true })); }
  if (p) { p.value = price; p.dispatchEvent(new Event('input', { bubbles: true })); }
}
