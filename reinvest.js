// Reinvest tab. The question it answers: "how much of my dividend money have I put back into shares, how much is still waiting, and what did it do for me?"
// Model: every reinvestment is a real Buy (pf.trades[].reinvest) that records which dividends paid for it (reinFrom: [{ id, amt }]) and, when the money came from the bank,
// a Deposit marked dividend money (pf.cashLog[].div, reinTrade). A dividend is reinvested for the amounts that purchases took from it; what is left is "waiting".
// Older ticks still count: a Buy ticked "Reinvested" without a link uses up the oldest waiting dividends first, and a dividend marked "only" counts as fully reinvested (reinOnly).
// Loaded after payouts.js.
let reinSeen = false, reinPf = null, rnFilter = 'all', rnShown = 30, rnMonths = 6, rzData = [];
const reinCost = t => t.qty * t.price + (t.fee || 0);
const dKey = (a, b) => (a.date || '').localeCompare(b.date || '') || String(a.id).localeCompare(String(b.id));
const RN_RANGES = [[6, '6 months'], [12, '12 months'], [24, '24 months'], [0, 'All']];

// Reinvested shares' own return, accounting for WHEN each purchase happened (unlike a plain worth-vs-spent %, which treats a
// purchase from 3 years ago the same as one from last week). Solves for the annualised rate r where discounting every
// purchase (as a cash outflow, on its own date) and today's worth (as one inflow, today) at r nets to zero — money-weighted
// (XIRR-style), which is the standard practical stand-in for a true time-weighted return when flows are irregular and small.
function reinXirr(buys, worth) {
  if (!buys.length || !(worth > 0)) return null;
  const now = Date.now(), flows = buys.map(t => ({ amt: -reinCost(t), days: (now - Date.parse(t.date + 'T00:00:00Z')) / 86400000 })).concat([{ amt: worth, days: 0 }]);
  // each flow is grown forward to today at rate r (days ago, so a flow from further in the past compounds for longer) — not discounted back, since "today" (days=0) is the reference point, not the earliest date.
  const npv = r => flows.reduce((s, f) => s + f.amt * Math.pow(1 + r, f.days / 365), 0);
  let lo = -0.99, hi = 10, flo = npv(lo), fhi = npv(hi);
  if (!((flo < 0 && fhi > 0) || (flo > 0 && fhi < 0))) return null; // all cash flows one-sided (e.g. still underwater on every purchase): no solvable rate
  for (let i = 0; i < 100 && hi - lo > 1e-6; i++) { const mid = (lo + hi) / 2, fm = npv(mid); if ((fm < 0) === (flo < 0)) { lo = mid; flo = fm; } else hi = mid; }
  return (lo + hi) / 2;
}

// ---------- Month by month: a grouped bar chart (dividends received vs. put into shares), oldest -> newest ----------
// Drawn the same way as perfchart.js's divChartHtml (same grid/axis/hover/animation system) so it matches the rest of the app.
let rnMonthData = [];
function reinMonthChart(R, anim) {
  const mon = new Map(), add = (d, k, v) => { if (!d) return; const m = d.slice(0, 7), o = mon.get(m) || { m, got: 0, buy: 0 }; o[k] += v; mon.set(m, o); };
  R.divs.forEach(d => add(d.date, 'got', d.amount)); R.buys.forEach(t => add(t.date, 'buy', reinCost(t)));
  const all = [...mon.values()].sort((a, b) => a.m.localeCompare(b.m)); // oldest -> newest, like the Dividends chart
  const bars = rnMonths ? all.slice(-rnMonths) : all;
  if (!bars.length) return '<div class="empty">Nothing yet.</div>';
  const spansYears = bars[0].m.slice(0, 4) !== bars[bars.length - 1].m.slice(0, 4); // a 12-month range almost always crosses a year boundary — show the year whenever two bars could otherwise share the same "Oct" label
  const mlab = m => new Date(m + '-01T12:00').toLocaleDateString('en-GB', { month: 'short', year: spansYears ? '2-digit' : undefined });
  const W = 640, H = 240, L = 54, Rm = 8, T = 10, B = 26, top0 = Math.max(...bars.map(g => Math.max(g.got, g.buy)), 1), p10 = Math.pow(10, Math.floor(Math.log10(top0 / 4 || 1))), step = [1, 2, 2.5, 5, 10].map(m => m * p10).find(s => s * 4 >= top0) || p10 * 10, top = step * 4 || 1;
  const Y = v => T + (1 - v / top) * (H - T - B), slot = (W - L - Rm) / bars.length, gw = Math.min(22, slot * 0.3), gap = 4, X = i => L + (i + 0.5) * slot, every = Math.ceil(bars.length / 10);
  const k = v => v >= 1e6 ? +(v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? +(v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'K' : String(Math.round(v));
  const bar = (x, v, color, i) => { const h = Math.max(v > 0 ? 2 : 0, Y(0) - Y(v)); return `<rect class="dvb" fill="${color}" style="animation-delay:${Math.min(i * 40, 700)}ms" x="${x.toFixed(1)}" y="${Y(v).toFixed(1)}" width="${gw.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(5, gw * 0.3).toFixed(1)}"/>`; };
  const svg = `<svg viewBox="0 0 ${W} ${H}" class="cgsvg dvsvg${anim ? ' dvanim' : ''}" role="img" aria-label="Dividends received vs put into shares, by month">${[0, 1, 2, 3, 4].map(i => `<line x1="${L}" x2="${W - Rm}" y1="${Y(step * i).toFixed(1)}" y2="${Y(step * i).toFixed(1)}" class="dvgrid${i ? '' : ' base'}"/><text x="${L - 8}" y="${(Y(step * i) + 3.5).toFixed(1)}" text-anchor="end" class="ax">${k(step * i)}</text>`).join('')}
    ${bars.map((g, i) => { const cx = X(i), x1 = cx - gw - gap / 2, x2 = cx + gap / 2, slotW = slot;
      return `<g class="dvg" data-i="${i}"><rect class="dvhit" x="${(cx - slotW / 2).toFixed(1)}" y="${T}" width="${slotW.toFixed(1)}" height="${H - T - B}" fill="transparent"/>${bar(x1, g.got, 'var(--up)', i)}${bar(x2, g.buy, 'var(--ac)', i)}${i % every === 0 || i === bars.length - 1 ? `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ax">${esc(mlab(g.m))}</text>` : ''}</g>`; }).join('')}</svg>`;
  rnMonthData = bars.map(g => ({ label: mlab(g.m), got: g.got, buy: g.buy }));
  return `${svg}<div class="cgkey"><span><i style="background:var(--up)"></i>Dividends received</span><span><i style="background:var(--ac)"></i>Put into shares</span></div><div class="dvtip" id="rnmTip" hidden></div>`;
}
function bindReinMonthChart(box) {
  if (!box) return; const tip = box.querySelector('#rnmTip'), svg = box.querySelector('.dvsvg'); if (!svg || !tip) return;
  svg.querySelectorAll('.dvg').forEach(g => { const d = rnMonthData[+g.dataset.i]; if (!d) return;
    g.onmouseenter = g.onmousemove = e => { svg.querySelectorAll('.dvg').forEach(x => x.classList.toggle('dim', x !== g)); tip.hidden = false;
      tip.innerHTML = '<b>' + esc(d.label) + '</b><span>Received <i>' + fmt(d.got) + '</i></span><span>Put into shares <i>' + fmt(d.buy) + '</i></span>';
      const r = box.getBoundingClientRect(); let x = e.clientX - r.left + 12; if (x + tip.offsetWidth > r.width) x = e.clientX - r.left - tip.offsetWidth - 12; tip.style.left = Math.max(0, x) + 'px'; tip.style.top = Math.max(0, e.clientY - r.top - tip.offsetHeight - 10) + 'px'; };
    g.onmouseleave = () => { tip.hidden = true; svg.querySelectorAll('.dvg').forEach(x => x.classList.remove('dim')); }; });
}
// "By stock" bars: hover shows the received / reinvested / still-waiting breakdown behind that one bar
function bindRzTooltips(root) {
  const box = root.querySelector('#rzBox'), tip = root.querySelector('#rzTip'); if (!box || !tip) return;
  box.querySelectorAll('.rzr').forEach(r => { const d = rzData[+r.dataset.rzi]; if (!d) return;
    r.onmouseenter = r.onmousemove = e => { tip.hidden = false;
      tip.innerHTML = '<b>' + esc(d.sym) + '</b><span>Received <i>' + fmt(d.got) + '</i></span><span>Reinvested <i class="up">' + fmt(d.used) + '</i></span>' + (d.waiting > 0.5 ? '<span>Not reinvested <i>' + fmt(d.waiting) + '</i></span>' : '') + '<small>' + d.pct.toFixed(0) + '% reinvested</small>';
      const br = box.closest('#rzCard').getBoundingClientRect(); let x = e.clientX - br.left + 12; if (x + tip.offsetWidth > br.width) x = e.clientX - br.left - tip.offsetWidth - 12; tip.style.left = Math.max(0, x) + 'px'; tip.style.top = Math.max(0, e.clientY - br.top - tip.offsetHeight - 10) + 'px'; };
    r.onmouseleave = () => { tip.hidden = true; }; });
}

function reinData(pf) {
  const divs = (pf.dividends || []).filter(d => d.amount > 0).sort(dKey), got = divs.reduce((a, d) => a + d.amount, 0), byId = new Map(divs.map(d => [d.id, d])), used = new Map(divs.map(d => [d.id, 0])), links = new Map(divs.map(d => [d.id, []]));
  const buys = pf.trades.filter(t => t.type === 'BUY' && t.reinvest).sort((a, b) => (a.date || '').localeCompare(b.date || '')), unlinked = [];
  const put = (d, amt, t) => { const take = Math.min(amt, Math.max(0, d.amount - used.get(d.id))); if (take > 0.004) { used.set(d.id, used.get(d.id) + take); if (t) links.get(d.id).push({ t, amt: take }); } return take; };
  divs.forEach(d => { if (d.reinOnly || (d.rein && !d.reinTrade && !d.reinOnly)) used.set(d.id, d.amount); });   // marked "only": fully reinvested
  buys.forEach(t => { const from = Array.isArray(t.reinFrom) && t.reinFrom.length ? t.reinFrom : t.reinOf ? [{ id: t.reinOf, amt: reinCost(t) }] : null; if (!from) { unlinked.push(t); return; } let left = reinCost(t); from.forEach(a => { const d = byId.get(a.id); if (d) left -= put(d, a.amt, t); }); });
  let extra = 0; unlinked.forEach(t => { let left = reinCost(t); for (const d of divs) { if (left <= 0.004) break; left -= put(d, left, t); } extra += Math.max(0, left); });
  const reinvested = divs.reduce((a, d) => a + used.get(d.id), 0), rem = d => Math.max(0, d.amount - used.get(d.id)), waiting = divs.filter(d => rem(d) > 0.5);
  const spent = buys.reduce((a, t) => a + reinCost(t), 0), shares = buys.reduce((a, t) => a + t.qty, 0), now = t => { const s = typeof stock === 'function' ? stock(t.sym) : null; return s && s.p > 0 ? t.qty * s.p : null; };
  const worth = buys.reduce((a, t) => a + (now(t) ?? reinCost(t)), 0);
  // what the reinvested shares have paid since: the dividends of the same company after the purchase, scaled by their share of the shares held then (an estimate)
  const earned = buys.reduce((a, t) => a + divs.filter(d => d.sym === t.sym && d.date && t.date && d.date > t.date && d.qty > 0).reduce((s, d) => s + d.amount * Math.min(1, t.qty / d.qty), 0), 0);
  const deps = (pf.cashLog || []).filter(c => c.kind === 'DEPOSIT' && c.div).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return { divs: [...divs].reverse(), got, byId, used, rem, links, waiting, waitSum: waiting.reduce((a, d) => a + rem(d), 0), reinvested, extra, buys: [...buys].reverse(), spent, shares, worth, earned, deps, put: deps.reduce((a, c) => a + c.amount, 0), now };
}

function viewReinvest(pf) {
  if (reinPf !== pf.id) { reinPf = pf.id; reinSeen = false; rnFilter = 'all'; rnShown = 30; rnMonths = 6; }
  const R = reinData(pf), anim = !reinSeen; setTimeout(() => { reinSeen = true; }, 1600); setTimeout(() => bindReinvest(pf.id));
  const money = v => fmt(v), kpi = (l, v, s, c = '') => `<div class="rn-k"><small>${l}</small><b class="${c}">${v}</b><i>${s}</i></div>`;
  if (!R.divs.length && !R.deps.length && !R.buys.length) return `<div class="card rcard rn-empty"><b>Reinvest</b><div class="lbl" style="margin:6px 0 10px">Follow what happens to your dividend money after it reaches your bank.</div>
    <div class="rn-flow"><span class="rn-step"><b>1</b>Dividend received<small>it shows under Received</small></span><span class="rn-arrow" aria-hidden="true">→</span><span class="rn-step"><b>2</b>Reinvest it<small>say how many shares you bought and at what price</small></span><span class="rn-arrow" aria-hidden="true">→</span><span class="rn-step"><b>3</b>Watch it work<small>value today and what those shares paid since</small></span></div></div>${reinExplain(pf)}`;
  const rate = R.got > 0 ? R.reinvested / R.got * 100 : 0, gain = R.worth - R.spent, gainPct = R.spent > 0 ? gain / R.spent * 100 : 0, CIRC = 2 * Math.PI * 44, arcL = Math.min(100, rate) / 100 * CIRC;
  const xirr = reinXirr(R.buys, R.worth);
  const hero = `<div class="card rcard rn-hero"><div class="rn-ringbox"><svg viewBox="0 0 110 110" class="rn-ring" role="img" aria-label="${rate.toFixed(0)} percent of dividends reinvested"><circle cx="55" cy="55" r="44" fill="none" stroke="var(--line)" stroke-width="11" opacity=".7"/><circle class="rn-arc${anim ? ' rn-anim' : ''}" cx="55" cy="55" r="44" fill="none" stroke="url(#rnGrad)" stroke-width="11" stroke-linecap="round" stroke-dasharray="${arcL.toFixed(1)} ${CIRC.toFixed(1)}" transform="rotate(-90 55 55)" style="--a:${arcL.toFixed(1)};--c:${CIRC.toFixed(1)}"/><defs><linearGradient id="rnGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1fbf8a"/><stop offset="1" stop-color="#4c8dff"/></linearGradient></defs></svg><div class="rn-ringc"><b>${rate.toFixed(0)}%</b><small>reinvested</small></div></div>
    <div class="rn-kgrid">${kpi('Dividends received', money(R.got), `${R.divs.length} payment${R.divs.length === 1 ? '' : 's'} · after tax`, 'up')}${kpi('Reinvested', money(R.reinvested), 'dividend money put into shares')}${kpi('Shares bought', R.shares.toLocaleString(), `${R.buys.length} purchase${R.buys.length === 1 ? '' : 's'} · ${money(R.spent)} paid incl. fees`)}${kpi('Worth today', money(R.worth), R.buys.length ? `<span class="${gain >= 0 ? 'up' : 'dn'}">${gain >= 0 ? '▲' : '▼'} ${money(Math.abs(gain))} (${gain >= 0 ? '+' : '−'}${Math.abs(gainPct).toFixed(1)}%)</span>` : 'nothing bought yet')}${kpi('Paid by those shares', money(R.earned), 'dividends since you bought them (estimate)', R.earned > 0 ? 'up' : '')}${xirr != null ? kpi('Annualised return', `${xirr >= 0 ? '+' : '−'}${Math.abs(xirr * 100).toFixed(1)}%`, 'money-weighted, accounts for when each purchase happened — not a forecast', xirr >= 0 ? 'up' : 'dn') : ''}</div></div>`;
  const months = R.divs.length || R.buys.length ? `<div class="card rcard"><div class="row wrap"><b>Month by month</b><label class="lbl" style="margin-left:auto">Range <select id="rnRangeSel">${RN_RANGES.map(([v, l]) => `<option value="${v}" ${v === rnMonths ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div><div id="rnMonthBox">${reinMonthChart(R, anim)}</div></div>` : '';
  // purchases, with the arithmetic and what paid for them. Unlinking only clears the dividend link (and its deposit) —
  // the purchase is a normal trade and stays in your portfolio; delete trades only from Trade history.
  const prow = t => { const w = R.now(t), g = w == null ? null : w - reinCost(t), gp = g == null ? null : g / reinCost(t) * 100, st = typeof stock === 'function' ? stock(t.sym) : null, from = [...new Set((Array.isArray(t.reinFrom) ? t.reinFrom : []).map(a => R.byId.get(a.id)).filter(Boolean).map(d => d.sym + (d.date ? ' ' + dstr(d.date).replace(/ \d{4}$/, '') : '')))];
    const feeNote = t.fee ? `<small>${money(t.qty * t.price)} + ${money(t.fee)} fees</small>` : '';
    return `<div class="rn-row"><div class="pyid">${avatar(t.sym)}<div><b>${esc(t.sym)}</b><small>${esc((st && st.n) || '')}</small></div></div><div class="pydate">${esc(dstr(t.date))}<small>${t.qty.toLocaleString()} shares at Rs ${num(t.price)}</small></div><div class="pygross"><small class="rn-lbl">Paid</small><b>${money(reinCost(t))}</b>${feeNote}${from.length ? `<small>from ${esc(from.join(', '))} dividend${from.length === 1 ? '' : 's'}</small>` : ''}</div><div class="pynet"><small class="rn-lbl">Worth today</small><b>${w == null ? '—' : money(w)}</b>${g == null ? '' : `<em class="${g >= 0 ? 'up' : 'dn'}">${g >= 0 ? '▲' : '▼'} ${money(Math.abs(g))} (${gp >= 0 ? '+' : '−'}${Math.abs(gp).toFixed(1)}%)</em>`}</div><button type="button" class="sm ghost rn-unlink" data-rnundo="${t.id}" title="Unlink from dividends (the purchase stays — delete trades from Trade history)" aria-label="Unlink this purchase from dividends">↩</button></div>`; };
  const buys = R.buys.length ? `<div class="card rcard"><div class="row wrap"><b>Shares bought with dividends</b><span class="lbl">worth today at current prices</span></div><div class="rn-head"><span>Stock</span><span>Bought</span><span>Paid</span><span>Worth today</span><span></span></div>${R.buys.map(prow).join('')}${R.extra > 0.5 ? `<div class="lbl" style="margin-top:8px">${money(R.extra)} of these purchases is more than your dividends, so it came from other money.</div>` : ''}<div class="lbl" style="margin-top:8px">Compare these with your broker's contract notes. Each one is a normal purchase: it is counted at the price you paid, like any other buy.</div></div>` : `<div class="card rcard"><b>Shares bought with dividends</b><div class="lbl" style="margin-top:6px">None yet. When you buy shares with dividend money, tick Reinvested on the trade and it shows here.</div></div>`;
  // every stock that ever paid a dividend here, reinvested or not — the bar's full (outlined) width is that stock's share
  // of total dividends received across all stocks; the solid fill inside it is how much of ITS OWN dividends went back in.
  const gmBuys = new Map(); R.buys.forEach(t => { const g = gmBuys.get(t.sym) || { sym: t.sym, spent: 0, qty: 0, worth: 0 }; g.spent += reinCost(t); g.qty += t.qty; g.worth += R.now(t) ?? reinCost(t); gmBuys.set(t.sym, g); });
  const divBySym = new Map(); R.divs.forEach(d => { const g = divBySym.get(d.sym) || { sym: d.sym, got: 0, used: 0 }; g.got += d.amount; g.used += R.used.get(d.id) || 0; divBySym.set(d.sym, g); });
  const groups = [...divBySym.values()].map(g => ({ ...g, buy: gmBuys.get(g.sym) || null })).sort((a, b) => b.got - a.got);
  const gmax = Math.max(...groups.map(g => g.got), 1), hold = Object.fromEntries(stats(pf).hs.map(h => [h.sym, h]));
  const impact = g => { const buy = g.buy, h = buy && hold[g.sym]; if (!buy || !h || !(h.qty > 0)) return ''; const paid = buy.spent / buy.qty; if (h.qty - buy.qty > 0.5) { const without = (h.cost - buy.spent) / (h.qty - buy.qty), d = h.avg - without; return `<div class="rn-impact">Paid Rs ${num(paid)} a share · your average cost is <b>Rs ${num(h.avg)}</b>, and would be Rs ${num(without)} without these shares: they ${Math.abs(d) < 0.005 ? 'leave it unchanged' : d < 0 ? `<b class="up">lower it by Rs ${num(Math.abs(d))}</b>` : `<b class="dn">raise it by Rs ${num(d)}</b>`}.</div>`; } return `<div class="rn-impact">Paid Rs ${num(paid)} a share · your average cost is <b>Rs ${num(h.avg)}</b>.</div>`; };
  rzData = groups.map(g => ({ sym: g.sym, got: g.got, used: g.used, waiting: Math.max(0, g.got - g.used), pct: g.got > 0.004 ? Math.min(100, g.used / g.got * 100) : 0 }));
  const stockRow = (g, i) => { const pct = rzData[i].pct, outW = (g.got / gmax * 100).toFixed(1);
    // g.buy is only set when a purchase trade is linked; a dividend can also be marked reinvested without one (pct > 0 then,
    // from the reinOnly mark), so "no linked purchase" must not be shown as "not reinvested" when pct says otherwise.
    const noBuyNote = g.buy ? `<small>${g.buy.qty.toLocaleString()} shares · avg Rs ${num(g.buy.spent / g.buy.qty)}</small>` : pct > 0 ? '<small>marked reinvested, no purchase recorded</small>' : '<small>not reinvested</small>';
    return `<div class="rzr" data-rzi="${i}"><span class="rzn">${avatar(g.sym)}<b>${esc(g.sym)}</b>${noBuyNote}</span><span class="rgtrack"><span class="rgbar" style="width:${outW}%"><i class="up${anim ? ' ranimw' : ''}" style="width:${pct.toFixed(1)}%;animation-delay:${Math.min(i * 40, 600)}ms"></i></span></span><span class="rzv">${money(g.got)}<small class="${pct > 0 ? 'up' : ''}">${pct > 0 ? pct.toFixed(0) + '% reinvested' : 'not reinvested'}</small></span></div>${impact(g)}`; };
  const stocks = groups.length ? `<div class="card rcard" id="rzCard"><div class="row wrap"><b>By stock</b><span class="lbl">every dividend, reinvested or not</span></div><div class="rgrs" id="rzBox">${groups.map(stockRow).join('')}</div><div class="dvtip" id="rzTip" hidden></div></div>` : '';
  const deps = R.deps.length ? `<div class="card rcard"><div class="row wrap"><b>Dividend money put back</b><span class="lbl">deposits made by Reinvest or marked by you</span></div>${R.deps.map(c => `<div class="rn-dep"><span>${esc(dstr(c.date))}</span><span class="lbl">${esc(c.note || 'Deposit')}</span><b class="up">${money(c.amount)}</b></div>`).join('')}</div>` : '';
  const nMark = R.divs.filter(d => d.reinOnly || (d.rein && !d.reinTrade)).length, marksNote = nMark ? `<div class="lbl rn-marks">${nMark} dividend${nMark === 1 ? ' is' : 's are'} marked as reinvested without a purchase. <a href="#" data-rnclear>Clear the mark${nMark === 1 ? '' : 's'}</a></div>` : '';
  return `${hero}${marksNote}<div class="rn-main">${months}</div><div class="grid maingrid2 rn2">${stocks}${deps}</div>${buys}${reinExplain(pf, false)}`;
}

function bindReinvest(id) {
  const root = document.getElementById('view') || document.body, pf = getPf(id); if (!pf) return;
  const go = () => { render(); };
  root.querySelectorAll('[data-rnone]').forEach(b => b.onclick = () => reinForm(pf, [b.dataset.rnone]));
  const all = root.querySelector('[data-rnall]'); if (all) all.onclick = () => reinForm(pf, reinData(pf).waiting.map(d => d.id));
  root.querySelectorAll('[data-rnunmark]').forEach(b => b.onclick = () => { const d = pf.dividends.find(x => x.id === b.dataset.rnunmark); if (d) { delete d.reinOnly; delete d.rein; save(); go(); } });
  root.querySelectorAll('[data-rnundo]').forEach(b => b.onclick = () => reinUndo(pf, b.dataset.rnundo));
  root.querySelectorAll('[data-rnf]').forEach(b => b.onclick = () => { rnFilter = b.dataset.rnf; rnShown = 30; go(); });
  const m = root.querySelector('[data-rnmore]'); if (m) m.onclick = () => { rnShown += 30; go(); };
  const rs = root.querySelector('#rnRangeSel'); if (rs) rs.onchange = () => { rnMonths = +rs.value; go(); };
  const cl = root.querySelector('[data-rnclear]'); if (cl) cl.onclick = async ev => { ev.preventDefault(); if (!(await askConfirm({ ok: 'Clear marks', danger: false, title: 'Clear the marks?', text: 'Dividends you marked as reinvested without a purchase go back to waiting. Purchases stay in your portfolio.' }))) return; pf.dividends.forEach(d => { delete d.rein; delete d.reinOnly; }); save(); go(); };
  bindReinMonthChart(root.querySelector('#rnMonthBox')); bindRzTooltips(root);
}

// ---------- Reinvest…: which dividends pay, what you bought, at what price, and where the money came from ----------
function reinForm(pf, pre) {
  const R0 = reinData(pf), cand = R0.waiting; if (!cand.length) return;
  const sel0 = new Set((pre || []).filter(i => cand.some(d => d.id === i))); if (!sel0.size) cand.forEach(d => sel0.add(d.id));
  const first = cand.find(d => sel0.has(d.id));
  openForm(`<h2>Reinvest dividends <span class="lbl">· ${esc(pf.name)}</span></h2>
    <div class="lbl" style="margin-bottom:6px">1. Which dividends pay for this purchase?</div>
    <div class="rn-pick" id="rn_pick">${cand.map(d => `<label class="rn-pk"><input type="checkbox" data-pk="${d.id}" ${sel0.has(d.id) ? 'checked' : ''}><span class="pyid">${avatar(d.sym)}<b>${esc(d.sym)}</b></span><span class="lbl">${d.date ? esc(dstr(d.date)) : 'saved total'}</span><b class="up">${fmt(R0.rem(d))}</b></label>`).join('')}</div>
    <div class="lbl" id="rn_avail" style="margin:4px 0 8px"></div>
    <label class="fcheck"><input type="checkbox" id="f_only"> I already added the purchase, only mark these dividends as reinvested</label>
    <div id="rn_fields"><div class="lbl" style="margin:8px 0 2px">2. What did you buy?</div>${pickerHtml('Company you bought')}<div id="f_held" class="held" aria-live="polite"></div>
    <div class="row2"><label class="lbl">Number of shares<input id="f_qty" type="number" min="0" step="1" placeholder="0"></label><label class="lbl">Price per share (Rs)<input id="f_price" type="number" step="0.01" placeholder="0.00"></label></div>
    <div class="row" style="gap:8px"><button type="button" class="sm ghost" id="rn_fit">Use all the selected money</button><span class="lbl" id="rn_fithint"></span></div>
    <div class="row2"><label class="lbl">Broker fees &amp; taxes (Rs)<input id="f_fee" type="number" min="0" step="0.01" placeholder="0.00"></label><label class="lbl">Date bought<input id="f_date" type="date" value="${today()}"></label></div>
    <label class="lbl">Where the money came from<select id="f_src"><option value="bank">My bank account (adds a deposit for what I spend)</option><option value="cash">Already in this portfolio's cash (no deposit)</option></select></label></div>
    <div id="f_receipt" class="receipt" aria-live="polite"></div><div id="f_err" class="dn" role="alert" style="font-size:13px;min-height:1em"></div>`, async f => {
    const err = m => { const el = $('#f_err'); if (el) el.textContent = m; return false; }, ids = chosen(), ds = cand.filter(d => ids.includes(d.id)); if (!ds.length) return err('Pick at least one dividend.');
    if ($('#f_only').checked) { ds.forEach(d => { d.reinOnly = true; }); return; }
    const sym = f('sym'), qty = Math.floor(+f('qty')), price = +f('price'), fee = +f('fee') || 0, date = f('date'), src = f('src');
    if (!sym) return err('Choose the company you bought.'); if (!(qty > 0) || !(price > 0)) return err('Enter the number of shares and the price per share.'); if (!date) return err('Pick the date you bought.'); if (date > today()) return err('The date cannot be in the future.');
    const cost = qty * price + fee, avail = ds.reduce((a, d) => a + R0.rem(d), 0), dep = src === 'bank' ? Math.min(avail, cost) : 0, cashAfter = pf.cash + dep - cost;
    if (cashAfter < -0.005 && !(await askConfirm({ title: 'Cash will go negative', text: `The purchase costs ${fmt(cost)}, more than the ${fmt(avail)} you picked, and cash would drop to ${fmt(cashAfter)}. Save anyway?`, ok: 'Save anyway', danger: false, icon: CFM_WARN }))) return false;
    let left = cost; const reinFrom = []; ds.sort(dKey).forEach(d => { const take = Math.min(R0.rem(d), left); if (take > 0.004) { reinFrom.push({ id: d.id, amt: +take.toFixed(2) }); left -= take; } });
    const t = { id: uid(), type: 'BUY', sym, qty, price, fee, date, own: true, reinvest: true, reinFrom }; pf.trades.push(t); pf.cash += cashEffect(t);
    if (dep > 0) { const c = { id: uid(), kind: 'DEPOSIT', amount: +dep.toFixed(2), date, note: `Dividend money · ${[...new Set(ds.map(d => d.sym))].join(', ')}`, div: true, reinTrade: t.id }; (pf.cashLog = pf.cashLog || []).push(c); pf.cash += c.amount; pf.deposits += c.amount; } }, 'Reinvest');
  $('#sheet').classList.add('wide'); const chosen = () => [...document.querySelectorAll('#rn_pick [data-pk]:checked')].map(x => x.dataset.pk);
  $('#f_src').value = cand.filter(d => sel0.has(d.id)).every(d => d.bank !== false) ? 'bank' : 'cash';
  const pool = () => STOCKS.filter(s => !s.metal && (s.p > 0 || heldOf(pf, s.s))); pool.held = s => heldOf(pf, s);
  const qtyEl = $('#f_qty'), priceEl = $('#f_price'), feeEl = $('#f_fee'); let manualFee = false, priceTouched = false;
  const avail = () => cand.filter(d => chosen().includes(d.id)).reduce((a, d) => a + R0.rem(d), 0);
  const fit = () => { const p = +priceEl.value, X = avail(); if (!(p > 0)) return 0; let q = Math.floor(X / p); while (q > 0 && q * p + estFee(pf, q, p) > X + 0.005) q--; return q; };
  const receipt = () => { const box = $('#f_receipt'), s = picker.value(), q = Math.floor(+qtyEl.value), p = +priceEl.value, fe = +feeEl.value || 0, src = $('#f_src').value, X = avail();
    $('#rn_avail').innerHTML = `Selected: <b>${fmt(X)}</b> from ${chosen().length} dividend${chosen().length === 1 ? '' : 's'}`;
    if ($('#f_only').checked) { box.innerHTML = '<div class="rc-empty">Nothing is added to your portfolio. These dividends are only marked as reinvested.</div>'; return; }
    if (!s || !(q > 0) || !(p > 0)) { box.innerHTML = '<div class="rc-empty">Choose the company, the number of shares and the price to see how it works out.</div>'; return; }
    const st = stock(s), h = heldOf(pf, s), gross = q * p, cost = gross + fe, dep = src === 'bank' ? Math.min(X, cost) : 0, diff = X - cost, cashAfter = pf.cash + dep - cost, nowV = st && st.p > 0 ? q * st.p : null, hq = h ? h.qty : 0;
    box.innerHTML = `<div class="rc-title"><b>How it works out</b><span>${esc(dstr($('#f_date').value || today()))}</span></div>${rcLine('Dividend money selected', fmt(X))}${rcLine('Shares bought', `${q.toLocaleString()} × Rs ${num(p)} = ${fmt(gross)}`)}${rcLine('Broker fees &amp; taxes', fe ? '+' + fmt(fe) : fmt(0))}${rcLine('Total paid', fmt(cost), 'tot')}
      ${rcLine(diff >= 0 ? 'Still waiting after this' : 'More than the dividends', `<span class="${diff >= 0 ? '' : 'dn'}">${fmt(Math.abs(diff))}</span>`)}${src === 'bank' ? rcLine('Deposit added to this portfolio', fmt(dep)) : ''}
      ${rcLine('Your ' + esc(s) + ' shares', `${hq.toLocaleString()} → ${(hq + q).toLocaleString()}`)}${nowV != null ? rcLine('Added to market value', `${fmt(nowV)} <small>at today's Rs ${num(st.p)}</small>`) : ''}${rcLine('Cash after', fmt(cashAfter), cashAfter < 0 ? 'dn' : '')}`; };
  const heldText = () => { const s = picker.value(), h = s && heldOf(pf, s); $('#f_held').innerHTML = s ? (h ? `<span class="heldchip">You hold <b>${h.qty.toLocaleString()}</b> share${h.qty === 1 ? '' : 's'} · avg cost Rs ${num(h.avg)}</span>` : '<span class="lbl">You do not hold this stock yet.</span>') : ''; };
  const auto = () => { const q = Math.floor(+qtyEl.value), p = +priceEl.value; if (!manualFee && q > 0 && p > 0) feeEl.value = estFee(pf, q, p); const f = fit(); $('#rn_fithint').textContent = f > 0 ? `${f.toLocaleString()} shares fit, fees included` : ''; receipt(); };
  const picker = bindPicker({ pool, emptyNote: () => 'No matching company.', onChange: s => { if (s && !priceTouched && stock(s).p > 0) priceEl.value = stock(s).p; heldText(); auto(); } });
  qtyEl.oninput = auto; priceEl.oninput = () => { priceTouched = true; auto(); }; feeEl.oninput = () => { manualFee = feeEl.value !== ''; auto(); }; $('#f_date').onchange = receipt; $('#f_src').onchange = receipt;
  document.querySelectorAll('#rn_pick [data-pk]').forEach(c => c.onchange = () => { const f = fit(); if (f > 0 && !manualQty) { qtyEl.value = f; manualFee = false; } auto(); });
  let manualQty = false; qtyEl.addEventListener('input', () => { manualQty = true; });
  $('#rn_fit').onclick = () => { const f = fit(); if (f > 0) { qtyEl.value = f; manualQty = false; manualFee = false; auto(); } };
  $('#f_only').onchange = () => { $('#rn_fields').classList.toggle('hidden', $('#f_only').checked); receipt(); };
  picker.set(first.sym); const f0 = fit(); if (f0 > 0) { qtyEl.value = f0; auto(); }
}
// unlink one reinvestment: only the dividend link (and the deposit made for it) is removed, so those dividends wait
// again. The purchase itself is a normal trade and is never touched here — trades are only ever deleted from Trade history.
async function reinUndo(pf, tradeId) {
  const t = pf.trades.find(x => x.id === tradeId); if (!t) return; const cs = (pf.cashLog || []).filter(c => c.reinTrade === t.id), dep = cs.reduce((a, c) => a + c.amount, 0);
  if (!(await askConfirm({ title: 'Unlink this purchase from dividends?', text: `${t.qty.toLocaleString()} ${t.sym} at Rs ${num(t.price)} stays in your portfolio as a normal purchase${dep ? '; its ' + fmt(dep) + ' deposit (added because it was dividend money) is removed' : ''}. These dividends go back to waiting.`, ok: 'Unlink' }))) return;
  delete t.reinvest; delete t.reinFrom; delete t.reinOf;
  if (cs.length) { pf.cash -= dep; pf.deposits -= dep; pf.cashLog = pf.cashLog.filter(c => !cs.includes(c)); }
  save(); render();
}

// ---------- "How reinvesting works": what it is, how it looks in Pakistan, and a small what-if you can move ----------
let reinCalc = { y: null, g: 8, n: 10, r: 100 };
function reinExplain(pf, open) {
  setTimeout(() => bindReinCalc(pf));
  const tax = typeof dqStatus === 'function' && dqStatus(pf) === 'nonfiler' ? 30 : 15, V0 = Math.max(0, stats(pf).value) || 100000;
  if (reinCalc.y == null) { const cost = stats(pf).cost, cut = new Date(Date.now() - 366 * 864e5).toISOString().slice(0, 10), l12 = (pf.dividends || []).filter(d => d.date >= cut).reduce((a, d) => a + d.amount, 0); reinCalc.y = cost > 0 && l12 > 0 ? Math.min(15, Math.max(1, Math.round(l12 / cost * 200) / 2)) : 5; }
  const sl = (id, l, min, max, step, v, u) => `<label class="rn-sl"><span>${l} <b id="rc_${id}v">${v}${u}</b></span><input type="range" id="rc_${id}" min="${min}" max="${max}" step="${step}" value="${v}"></label>`;
  return `<details class="card rcard rn-how"><summary><b>What if you reinvest?</b><span class="lbl">an illustration with your portfolio's numbers, not a forecast</span></summary>
    <div class="rn-calc"><div class="rn-sls">${sl('y', 'Dividend yield a year', 0, 20, 0.5, reinCalc.y, '%')}${sl('g', 'Share price growth a year', 0, 25, 1, reinCalc.g, '%')}${sl('n', 'Years', 1, 30, 1, reinCalc.n, '')}${sl('r', 'Share of dividends reinvested', 0, 100, 5, reinCalc.r, '%')}</div>
      <div class="rn-out" id="rnOut" data-v0="${V0}" data-tax="${tax}"></div></div></details>`;
}
function bindReinCalc() {
  const out = document.getElementById('rnOut'); if (!out) return; const V0 = +out.dataset.v0, tax = +out.dataset.tax;
  const sim = r => { let v = V0, d = 0; for (let t = 0; t < reinCalc.n; t++) { const x = v * reinCalc.y / 100 * (1 - tax / 100); d += x; v = v * (1 + reinCalc.g / 100) + x * r / 100; } return { v, taken: d * (1 - r / 100), d }; };
  const draw = () => { const a = sim(reinCalc.r), b = sim(0), tot = a.v + a.taken, base = b.v + b.taken, gain = tot - base, mx = Math.max(a.v, b.v + b.taken, 1);
    out.innerHTML = `<div class="rn-o"><small>Reinvesting ${reinCalc.r}%</small><b>${fmt(a.v)}</b><span class="rgbar"><i class="rn-buy" style="width:${(a.v / mx * 100).toFixed(1)}%"></i></span><em>${a.taken > 0 ? fmt(a.taken) + ' taken as cash' : 'nothing taken as cash'}</em></div><div class="rn-o"><small>Taking all dividends as cash</small><b>${fmt(b.v)}</b><span class="rgbar"><i class="up" style="width:${(b.v / mx * 100).toFixed(1)}%"></i></span><em>${fmt(b.taken)} received as cash</em></div><div class="rn-o rn-diff"><small>Difference in ${reinCalc.n} years</small><b class="${gain >= 0 ? 'up' : 'dn'}">${gain >= 0 ? '+' : '−'}${fmt(Math.abs(gain))}</b><em>including the cash, reinvesting vs not</em></div>`; };
  [['y', ''], ['g', ''], ['n', ''], ['r', '']].forEach(([k]) => { const el = document.getElementById('rc_' + k), lab = document.getElementById('rc_' + k + 'v'); if (!el) return; el.oninput = () => { reinCalc[k] = +el.value; lab.textContent = el.value + (k === 'n' ? '' : '%'); draw(); }; }); draw();
}

// ---------- Holdings > Reinvest view: how reinvesting dividends pulls the average cost of a share down (display only, real cost and profit are never changed) ----------
// For each holding with shares bought from dividends (Buy marked reinvested):  real average cost = what the app already shows;  without reinvesting = your own money / the shares you bought yourself;
// if reinvested shares were free = your own money / all shares you hold, the lowest average you can reach by putting dividends back into the same share.
function rvRows(pf) {
  const by = {}; pf.trades.filter(t => t.type === 'BUY' && t.reinvest).forEach(t => { const g = by[t.sym] || (by[t.sym] = { qty: 0, spent: 0 }); g.qty += t.qty; g.spent += reinCost(t); });
  return stats(pf).hs.filter(h => by[h.sym]).map(h => { const g = by[h.sym], rq = Math.min(h.qty, g.qty), rs = g.qty ? g.spent * rq / g.qty : 0, own = Math.max(0, h.cost - rs), ownQty = h.qty - rq;
    const without = ownQty > 0.5 ? own / ownQty : null, free = h.qty > 0 ? own / h.qty : 0; return { h, rq, rs, own, ownQty, without, free, real: h.avg, down: without ? Math.max(0, (1 - free / without) * 100) : 100, lowered: without != null ? without - h.avg : null, paid: g.qty ? g.spent / g.qty : 0 }; });
}
function rvCard(pf) {
  if (!pf || pf.kind === 'metals') return ''; const on = !!pf.reinView, rows = on ? rvRows(pf) : [];
  const sw = `<button type="button" class="pswitch${on ? ' on' : ''}" role="switch" aria-checked="${on}" data-rvtog="${pf.id}" aria-label="Reinvest view"><i></i></button>`;
  return `<div class="card rcard rv-card"><div class="row wrap"><b>Reinvest view</b><span style="margin-left:auto">${sw}</span></div>${on && !rows.length ? '<div class="empty" style="padding:10px 0">No shares bought with dividends yet. Tick Reinvested when you add a Buy, then see it in the <a href="#" data-gorein>Reinvested tab in Payouts</a>.</div>' : ''}</div>`;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-rvtog]'); if (!b) return; const pf = getPf(b.dataset.rvtog); if (!pf) return; pf.reinView = !pf.reinView; save(); render(); });

document.addEventListener('click', e => { if (!e.target.closest('[data-gorein]')) return; e.preventDefault(); pfTab = 'dividends'; dvTab = 'rein'; render(); window.scrollTo({ top: 0 }); });
