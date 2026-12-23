// Performance chart card for a single portfolio (same chart as the dashboard: all together / vs invested / vs KSE-100 / vs KMI-30, with ranges).
// Loaded before app.js; uses app.js helpers (analyse, compareSpec, drawLines, portfolioSeries, drawChart, dchip, MODES, RANGE_LIST, CMP_NOTE) at call time.

let pfSel = ['mv'], pfSelM = ['gd'], pfRange = '1M', pfView = 'value'; // pfView: the Value chart or the Dividends chart // legend items are independent on/off switches (a gold & silver portfolio has its own set, defaulting to the gold price history)
const PF_RANGES = ['1W', '1M', '3M', '1Y', '3Y', 'ALL'], isMetalPf = pf => pf && pf.kind === 'metals', isFundPf = pf => pf && pf.kind === 'funds', selOf = pf => isMetalPf(pf) ? pfSelM : pfSel, pfRg = (r, pf) => r === 'ALL' ? (isMetalPf(pf) ? 'ALL' : '5Y') : r;
const retCol = () => COL.ret || (COL.ret = '#9b6dff');
const PF_ITEMS = pf => isMetalPf(pf) ? [['mv', 'Market Value', COL.port, 'v'], ['inv', 'Invested', COL.inv, 'v'], ['pt', 'Return', retCol(), 'p'], ['gd', 'Gold', COL.gold, 'p'], ['sv', 'Silver', COL.silver, 'p']] : [['mv', 'Market Value', COL.port, 'v'], ['inv', 'Invested', COL.inv, 'v'], ['pt', 'Return', retCol(), 'p'], ['kse', 'KSE-100', COL.kse, 'p'], ['kmi', 'KMI-30', COL.kmi, 'p']];
// a mutual fund has no live feed, so there is no ready-made daily price history like PSX or the metals rate — but every NAV you've ever entered
// (fundRecordNav, fund-ui.js) is kept, so once there are at least two distinct dates on record for the funds in this portfolio, a real value line
// can be built by replaying the trades against that NAV history, exactly the way analyse() replays trades against the PSX/metals history.
function fundValueSeries(pf) {
  const trades = [...pf.trades].filter(t => !t.opening).sort(tradeCmp); if (!trades.length) return null;
  const syms = [...new Set(trades.map(t => t.sym))], hist = {};
  syms.forEach(s => { hist[s] = ((S.funds[s] && S.funds[s].navHistory) || []).slice().sort((a, b) => a[0].localeCompare(b[0])); });
  const dates = new Set(trades.map(t => t.date)); syms.forEach(s => hist[s].forEach(([d]) => dates.add(d)));
  const today0 = today(); dates.add(today0);
  const navOn = (s, d) => { const h = hist[s]; if (!h.length) return null; let v = h[0][1]; for (const [dt, nv] of h) { if (dt <= d) v = nv; else break; } return v; };
  const sorted = [...dates].sort(); if (sorted.length < 2) return null;
  const pos = {}; syms.forEach(s => pos[s] = { qty: 0, cost: 0 }); let ti = 0, value = [], invested = [];
  sorted.forEach(d => {
    while (ti < trades.length && trades[ti].date <= d) { const t = trades[ti++], p = pos[t.sym]; if (t.type === 'BUY') { p.qty += t.qty; p.cost += t.qty * t.price + t.fee; } else { const avg = p.qty ? p.cost / p.qty : 0; p.cost -= avg * t.qty; p.qty -= t.qty; } }
    let v = 0, c = 0; syms.forEach(s => { const nv = navOn(s, d); if (nv != null) v += pos[s].qty * nv; c += pos[s].cost; });
    value.push([tsOf(d), v]); invested.push([tsOf(d), c]); });
  return { value, invested };
}
function fundPerfNote(pf) {
  const st = stats(pf), diff = st.value - st.cost, pl = st.cost ? diff / st.cost * 100 : 0;
  return `<div class="empty" style="text-align:left"><b style="display:block;font-size:20px;margin-bottom:4px">${fmt(st.value)}</b><span class="lbl">Invested ${fmt(st.cost)} · <span class="${cls(diff)}">${diff >= 0 ? '+' : '−'}${fmt(Math.abs(diff))} (${pct(pl)})</span></span>
    <div class="lbl" style="margin-top:10px">Mutual fund NAV isn't tracked day by day, so there's no historical chart here — just the current value, which updates whenever you enter a fresh NAV on a trade.</div></div>`;
}
function perfCardHtml(pf) {
  const fundPf = isFundPf(pf), first = pf.trades.reduce((m, t) => !t.opening && t.date && t.date < m ? t.date : m, '9999'), age = first === '9999' ? 0 : (Date.now() - Date.parse(first + 'T12:00:00Z')) / 864e5, ranges = PF_RANGES.filter(r => r === 'ALL' || !RANGE_D[r] || RANGE_D[r] <= age + 31 || r === '1W' || r === '1M'); if (!ranges.includes(pfRange)) pfRange = 'ALL';
  const tot = fmt(stats(pf).value).replace('Rs ', ''), sel = selOf(pf), dv = !isMetalPf(pf) && pfView === 'div', divTot = (pf.dividends || []).reduce((a, d) => a + d.amount, 0), showRanges = dv || !fundPf;
  const fundHist = fundPf && !dv ? fundValueSeries(pf) : null;
  return `<div class="card pfperf" id="pfPerf"><div class="pphead"><div class="ppt"><b>${dv ? (fundPf ? 'Distributions received' : 'Dividends received') : 'Market Value'}</b><span class="pptot">${dv ? '' : 'Value and return over time'}</span></div>${isMetalPf(pf) ? '' : `<div class="pprange pfview" role="group" aria-label="Chart type">${[['value', 'Value'], ['div', fundPf ? 'Distributions' : 'Dividends']].map(([k, l]) => `<button type="button" data-pv="${k}" class="${(k === 'div') === dv ? 'on' : ''}">${l}</button>`).join('')}</div>`}${showRanges && !(fundPf && !dv && !fundHist) ? `<div class="pprange" role="group" aria-label="Chart range">${ranges.map(r => `<button type="button" data-pr="${r}" class="${r === pfRange ? 'on' : ''}">${r}</button>`).join('')}</div>` : ''}</div>
    ${dv ? '' : '<div class="period-report" aria-live="polite"></div>'}
    ${!dv && !fundPf && !isMetalPf(pf) ? `<div class="compare-modes" role="group" aria-label="Comparison presets">${[['value','Holdings value'],['kse','vs KSE-100'],['kmi','vs KMI-30']].map(([k,l])=>`<button type="button" data-preset="${k}" aria-pressed="${k==='value' ? pfSel.join()==='mv' : pfSel.join()==='pt,'+k}">${l}</button>`).join('')}</div>` : ''}
    <div id="perfBox" data-fill="1">${fundPf && !dv ? (fundHist ? '<div class="empty">Loading chart…</div>' : fundPerfNote(pf)) : '<div class="empty">Loading chart…</div>'}</div>
    ${dv || fundPf ? '' : `${!isMetalPf(pf) && (sel.includes('kse') || sel.includes('kmi')) ? '<div class="lbl pfnote">Index lines are rebuilt from each index\'s companies, so they are approximate.</div>' : ''}<div class="pplegend" role="group" aria-label="Chart lines">${PF_ITEMS(pf).map(([k, l, c]) => `<button type="button" data-psel="${k}" class="${sel.includes(k) ? 'on' : ''}" aria-pressed="${sel.includes(k)}"><i style="background:${c}"></i>${l}</button>`).join('')}</div>`}</div>`;
}
async function pfSpecM(pf, res, rg) { // gold & silver portfolio: Market Value and Invested are amounts; Return, Gold and Silver are percent change from the start of the period (rate history from the saved daily prices)
  const sel = pfSelM, hasV = res.value.length >= 2, pc = sel.some(k => ['pt', 'gd', 'sv'].includes(k));
  const amt = []; if (hasV && sel.includes('mv')) amt.push({ name: 'Market Value', color: COL.port, pts: res.value, fill: !pc }); if (hasV && sel.includes('inv')) amt.push({ name: 'Invested', color: COL.inv, pts: res.invested, dash: true, step: true });
  if (!pc) return { fmt: 'rs', series: amt };
  const t0 = hasV ? res.value[0][0] : 0, ser = []; if (hasV && sel.includes('pt')) ser.push({ name: 'Return', color: retCol(), pts: res.twr });
  for (const [k, sym, name, color] of [['gd', 'GOLD', 'Gold', COL.gold], ['sv', 'SILVER', 'Silver', COL.silver]]) if (sel.includes(k)) {
    const pts = ((await histOf(sym, rg)).points || []).map(p => [p[0], p[1]]).filter(p => p[0] >= t0), z = pts.find(p => p[1]); if (z) ser.push({ name, color, pts: pts.map(p => [p[0], (p[1] / z[1] - 1) * 100]) }); }
  return { fmt: 'pct', dual: amt.length > 0, markers: [], series: [...amt.map(x => ({ ...x, axis: 'rs', fill: false })), ...ser] };
}
async function pfSpec(pf, res, rg) { // Market Value and Invested are always amounts; with a return line on they use a second (left) axis
  if (isMetalPf(pf)) return pfSpecM(pf, res, rg);
  const pc = pfSel.some(k => ['pt', 'kse', 'kmi'].includes(k)), v = await compareSpec(res, 'value', rg, null, 'Market Value'), keep = [pfSel.includes('mv'), pfSel.includes('inv')];
  if (!pc) return { ...v.spec, series: v.spec.series.filter((x, i) => keep[i]) };
  const c = await compareSpec(res, 'all', rg, null, 'Return'), want = { Return: 'pt', 'KSE-100': 'kse', 'KMI-30': 'kmi' };
  { const r = c.spec.series.find(x => x.name === 'Return'); if (r && res.twrD && res.twrD.length) { r.pts = res.twrD; } if (r) { r.color = retCol(); r.fill = false; } } // the return counts the dividends received; its own colour
  const amt = v.spec.series.filter((x, i) => keep[i]).map(x => ({ ...x, axis: 'rs', fill: false }));
  return { ...c.spec, dual: amt.length > 0, markers: [], series: (arr => arr.length > 1 ? arr.map(x => ({ ...x, fill: false })) : arr)([...amt, ...c.spec.series.filter(x => pfSel.includes(want[x.name]))]) };
}
// the Dividends chart: money received, one bar per month (one per payment on the short ranges), with what was withheld stacked on top
let dvAnimKey = '', dvData = []; // dvAnimKey: the bars grow in once each time this chart is opened, not on every refresh
function divChartHtml(pf, rg) {
  const days = { '1W': 7, '1M': 31, '3M': 92, '1Y': 366, '3Y': 1096 }[rg], from = days ? new Date(Date.now() - days * 864e5).toISOString().slice(0, 10) : '', list = (pf.dividends || []).filter(d => d.date && d.date >= from).sort((a, b) => a.date.localeCompare(b.date));
  if (!list.length) return '<div class="empty">No dividends received in this period.</div>';
  const per = days && days <= 31, groups = new Map(); list.forEach(d => { const k = per ? d.date + '|' + d.sym + '|' + d.id : d.date.slice(0, 7), g = groups.get(k) || { k, label: per ? d.sym + ' · ' + new Date(d.date + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : new Date(d.date.slice(0, 7) + '-01T12:00').toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }), net: 0, cut: 0, n: 0, syms: new Set() }; g.net += d.amount; g.cut += d.tax || d.zakat ? (d.tax || 0) + (d.zakat || 0) : Math.max(0, (d.gross || d.amount) - d.amount); g.n++; g.syms.add(d.sym); groups.set(k, g); });
  const bars = [...groups.values()], net = list.reduce((a, d) => a + d.amount, 0), cut = bars.reduce((a, g) => a + g.cut, 0), best = bars.reduce((a, g) => g.net > a.net ? g : a, bars[0]);
  const W = 640, H = 240, L = 54, R = 8, T = 10, B = 26, top0 = Math.max(...bars.map(g => g.net + g.cut)), p10 = Math.pow(10, Math.floor(Math.log10(top0 / 4 || 1))), step = [1, 2, 2.5, 5, 10].map(m => m * p10).find(s => s * 4 >= top0) || p10 * 10, top = step * 4;
  const Y = v => T + (1 - v / top) * (H - T - B), bw = Math.min(40, (W - L - R) / bars.length * 0.62), X = i => L + (i + 0.5) * (W - L - R) / bars.length, every = Math.ceil(bars.length / 10), k = v => v >= 1e6 ? +(v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? +(v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'K' : String(Math.round(v));
  // a month a with no dividend never gets a bar, so dividing by bars.length (months that DID pay) overstates the monthly average
  // compared to the "Average a month" KPI card, which divides by every elapsed month including the dry ones. Match that here.
  const elapsedMonths = Math.max(1, Math.round((Date.now() - Date.parse(list[0].date + 'T12:00:00Z')) / (30.44 * 864e5)));
  const avg = net / elapsedMonths, lab = bars.length <= 14, anim = dvAnimKey !== pf.id + '|' + rg; dvAnimKey = pf.id + '|' + rg;
  const svg = `<svg viewBox="0 0 ${W} ${H}" class="cgsvg dvsvg${anim ? ' dvanim' : ''}" role="img" aria-label="Dividends received"><defs><linearGradient id="dvg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--brand,var(--ac))" stop-opacity=".95"/><stop offset="1" stop-color="var(--brand,var(--ac))" stop-opacity=".5"/></linearGradient></defs>${[0, 1, 2, 3, 4].map(i => `<line x1="${L}" x2="${W - R}" y1="${Y(step * i).toFixed(1)}" y2="${Y(step * i).toFixed(1)}" class="dvgrid${i ? '' : ' base'}"/><text x="${L - 8}" y="${(Y(step * i) + 3.5).toFixed(1)}" text-anchor="end" class="ax">${k(step * i)}</text>`).join('')}
    ${bars.map((g, i) => { const x = (X(i) - bw / 2).toFixed(1), rx = Math.min(3, bw * 0.12).toFixed(1), h = Math.max(2, Y(0) - Y(g.net)), d = 'animation-delay:' + Math.min(i * 40, 700) + 'ms', slot = (W - L - R) / bars.length;
      return `<g class="dvg" data-i="${i}"><rect class="dvhit" x="${(X(i) - slot / 2).toFixed(1)}" y="${T}" width="${slot.toFixed(1)}" height="${H - T - B}" fill="transparent"/>${g.cut ? `<rect class="dvb dvcut" style="${d}" x="${x}" y="${Y(g.net + g.cut).toFixed(1)}" width="${bw.toFixed(1)}" height="${(Y(g.net) - Y(g.net + g.cut) + rx * 0.6).toFixed(1)}" rx="${rx}" fill="var(--dn)" opacity=".3"/>` : ''}<rect class="dvb" style="${d}" x="${x}" y="${Y(g.net).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx}" fill="url(#dvg)"/>${lab ? `<text class="dvval" style="animation-delay:${Math.min(i * 40, 700) + 350}ms" x="${X(i).toFixed(1)}" y="${(Y(g.net + g.cut) - 5).toFixed(1)}" text-anchor="middle">${k(g.net)}</text>` : ''}${i % every === 0 || i === bars.length - 1 ? `<text x="${X(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ax">${esc(g.label)}</text>` : ''}</g>`; }).join('')}
    ${bars.length > 2 ? `<line class="dvavg" x1="${L}" x2="${W - R}" y1="${Y(avg).toFixed(1)}" y2="${Y(avg).toFixed(1)}"/><text class="dvavgt" x="${W - R - 2}" y="${(Y(avg) - 5).toFixed(1)}" text-anchor="end">average ${k(avg)}</text>` : ''}</svg>`;
  dvData = bars.map(g => ({ label: g.label, net: g.net, cut: g.cut, syms: [...g.syms] }));
  return `<div class="divkpis"><span><small>Received</small><b data-dvc="${net}">${fmt(net)}</b></span><span><small>Withheld (tax and zakat)</small><b class="dn" data-dvc="${cut}">${fmt(cut)}</b></span><span><small>Payments</small><b>${list.length}</b></span><span><small>Best ${per ? 'payment' : 'month'}</small><b>${fmt(best.net)}</b><em>${esc(best.label)}</em></span></div>${svg}<div class="cgkey"><span><i style="background:var(--brand,var(--ac))"></i>Received</span><span><i style="background:var(--dn);opacity:.35"></i>Withheld</span>${bars.length > 2 ? '<span><i class="dvdash"></i>Average</span>' : ''}</div><div class="dvtip" id="dvTip" hidden></div>`;
}
function bindPerfCard(pf) {
  const card = $('#pfPerf'); if (!card) return;
  const again = () => { const c = $('#pfPerf'); if (c) { c.outerHTML = perfCardHtml(pf); bindPerfCard(pf); } };
  card.querySelectorAll('[data-psel]').forEach(b => b.onclick = () => { const k = b.dataset.psel, cur = selOf(pf), next = cur.includes(k) ? (cur.length > 1 ? cur.filter(x => x !== k) : cur) : [...cur, k]; if (isMetalPf(pf)) pfSelM = next; else pfSel = next; again(); });
  card.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>{ pfSel=b.dataset.preset==='value'?['mv']:['pt',b.dataset.preset]; again(); });
  card.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => { pfRange = b.dataset.pr; again(); });
  card.querySelectorAll('[data-pv]').forEach(b => b.onclick = () => { pfView = b.dataset.pv; again(); });
  if (!isMetalPf(pf) && pfView === 'div') { $('#perfBox').innerHTML = divChartHtml(pf, pfRange); bindDivChart($('#perfBox')); return; }
  if (isFundPf(pf)) { const h = fundValueSeries(pf); if (!h) return; // not enough recorded NAV points yet: perfCardHtml already shows the static current-value note
    const box = $('#perfBox'); drawLines(box, { fmt: 'rs', series: [{ name: 'Market Value', color: COL.port, pts: h.value, fill: true }, { name: 'Invested', color: COL.inv, pts: h.invested, dash: true, step: true }] }); return; }
  const box = $('#perfBox'); if (!pf.trades.length) { box.innerHTML = '<div class="empty">Add a trade to see how this portfolio performs over time.</div>'; return; }
  const mine = box; // guard against the page changing while the chart loads
  const rg = pfRg(pfRange, pf); analyse(pf.trades, rg, undefined, pf.dividends).then(async res => { if ($('#perfBox') !== mine) return; const spec = await pfSpec(pf, res, rg); if ($('#perfBox') !== mine) return; drawLines(mine, spec); periodReadout(card, res.value, spec); const key = { 'Market Value': 'mv', Invested: 'inv', Return: 'pt', 'KSE-100': 'kse', 'KMI-30': 'kmi', Gold: 'gd', Silver: 'sv' }; spec.series.forEach(s => { const b = card.querySelector(`[data-psel="${key[s.name]}"]`); if (b && s.pts.length) { const v = s.pts.at(-1)[1], pc = spec.fmt === 'pct' && s.axis !== 'rs'; b.insertAdjacentHTML('beforeend', ` <b class="plv">${pc ? (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1) + '%' : 'Rs ' + big(Math.abs(v))}</b>`); } }); });
}

// ---------- "vs Deposits": portfolio value including cash against the money you put in, stepping on the dates of your cash entries ----------
const modesPf = () => [...MODES, ['deposit', 'vs Deposits']]; // a function because MODES is defined later, in app.js
const DEP_NOTE = 'Deposited = the dated deposits and withdrawals in your cash ledger, plus any earlier amount that is not listed. Value includes cash. Triangles mark deposits (green) and withdrawals (red). If the line sits far below your value, earlier deposits are missing: use "Add earlier deposit" on the Cash ledger.';
const noteFor = mode => mode === 'deposit' ? DEP_NOTE : mode !== 'value' ? CMP_NOTE : '';
function depositEvents(pf) {
  if (pf.parts) return pf.parts.flatMap(depositEvents).sort((a, b) => a[0].localeCompare(b[0]));
  const ev = [];
  if (isImported(pf)) importedRows(pf).filter(r => !/^Deleted/.test(r[0])).forEach(r => { if (r[0] === 'Deposit' && r[3] > 0) ev.push([r[2], r[3], 'Deposit']); else if (r[0] === 'Withdrawal' && r[3] < 0) ev.push([r[2], r[3], 'Withdrawal']); });
  (pf.cashLog || []).forEach(c => ev.push([c.date, c.kind === 'WITHDRAW' ? -c.amount : c.amount, c.kind === 'PAST' ? 'Earlier deposit' : c.kind === 'WITHDRAW' ? 'Withdrawal' : 'Deposit']));
  return ev.filter(e => e[0]).sort((a, b) => a[0].localeCompare(b[0]));
}
function cashHistory(pf) { // [[date, balance after]] oldest first, from the cash ledger
  const rows = ledgerOf(pf).filter(r => r[4] != null && r[2]).reverse().map(r => [r[2], r[4], r[3]]); return rows;
}
function specFor(pf, res, mode, range) {
  if (mode !== 'deposit') return compareSpec(res, mode, range, null, 'Portfolio');
  const openOf = p => Math.max(0, p.deposits - depositEvents(p).reduce((s, e) => s + e[1], 0)), cashAtOf = p => { if (p.parts) { const fs = p.parts.map(cashAtOf); return d => fs.reduce((s, f) => s + f(d), 0); }
    const cash = cashHistory(p); return d => { let bal = cash.length ? cash[0][1] - cash[0][2] : p.cash; for (const r of cash) { if (r[0] <= d) bal = r[1]; else break; } return bal; }; };
  const ev = depositEvents(pf), opening = pf.parts ? pf.parts.reduce((s, p) => s + openOf(p), 0) : openOf(pf), cashAt = cashAtOf(pf);
  const depAt = d => opening + ev.filter(e => e[0] <= d).reduce((s, e) => s + e[1], 0);
  const valuePts = res.value.map(([t, v]) => [t, v + cashAt(pkDay(t))]), depPts = res.value.map(([t]) => [t, depAt(pkDay(t))]), t0 = res.value[0][0], t1 = res.value.at(-1)[0];
  const markers = ev.filter(e => { const t = tsOf(e[0]); return t >= t0 - 7 * 86400 && t <= t1 + 86400; }).map(e => ({ t: Math.max(tsOf(e[0]), t0), kind: e[1] >= 0 ? 'BUY' : 'SELL', label: `${e[2]} ${fmt(Math.abs(e[1]))} · ${dstr(e[0])}`, v: (valuePts.find(p => p[0] >= tsOf(e[0])) || valuePts.at(-1))[1] }));
  const last = valuePts.at(-1)[1], dep = depPts.at(-1)[1], pl = last - dep;
  return Promise.resolve({ spec: { fmt: 'rs', markers, series: [{ name: 'Value incl. cash', color: COL.port, pts: valuePts, fill: true }, { name: 'Deposited', color: COL.inv, pts: depPts, dash: true, step: true }] },
    note: dchip(pl, dep ? pl / dep * 100 : 0, 'value vs deposited') + shortHistory(range, t0, null) });
}

// Dividends chart: the numbers count up, a card follows the pointer over a bar, and the bars grow in (styles.css .dvanim)
function bindDivChart(box) {
  if (!box) return; const tip = box.querySelector('#dvTip'), svg = box.querySelector('.dvsvg');
  if (svg && svg.classList.contains('dvanim') && !matchMedia('(prefers-reduced-motion: reduce)').matches) box.querySelectorAll('[data-dvc]').forEach(el => { const to = +el.dataset.dvc, t0 = performance.now(); const step = t => { const p = Math.min(1, (t - t0) / 800), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(to * e); if (p < 1) requestAnimationFrame(step); else el.textContent = fmt(to); }; requestAnimationFrame(step); });
  if (!svg || !tip) return;
  svg.querySelectorAll('.dvg').forEach(g => { const d = dvData[+g.dataset.i]; if (!d) return;
    g.onmouseenter = g.onmousemove = e => { svg.querySelectorAll('.dvg').forEach(x => x.classList.toggle('dim', x !== g)); tip.hidden = false; tip.innerHTML = '<b>' + esc(d.label) + '</b><span>Received <i>' + fmt(d.net) + '</i></span>' + (d.cut ? '<span>Withheld <i class="dn">' + fmt(d.cut) + '</i></span>' : '') + '<small>' + esc(d.syms.join(', ')) + '</small>';
      const r = box.getBoundingClientRect(); let x = e.clientX - r.left + 12; if (x + tip.offsetWidth > r.width) x = e.clientX - r.left - tip.offsetWidth - 12; tip.style.left = Math.max(0, x) + 'px'; tip.style.top = Math.max(0, e.clientY - r.top - tip.offsetHeight - 10) + 'px'; };
    g.onmouseleave = () => { tip.hidden = true; svg.querySelectorAll('.dvg').forEach(x => x.classList.remove('dim')); }; });
}


function periodReadout(card, points, spec) {
  const panel=card.querySelector('.period-report');
  if (!panel || !points || points.length<2) return;
  const first=points[0], last=points.at(-1);
  const dates=tfmt(first[0],'daily')+' – '+tfmt(last[0],'daily');
  const metric=(label,value,color='')=>`<div><small>${label}</small><strong class="money-private ${color}">${value}</strong></div>`;
  const change=last[1]-first[1], signed=n=>(n>0?'+':'')+fmt(n);
  const benchmark=spec.series.find(s=>s.name==='KSE-100'||s.name==='KMI-30');
  const ret=spec.series.find(s=>s.name==='Return');
  const isPreset=pfSel.join()==='pt,kse'||pfSel.join()==='pt,kmi';
  let metrics;
  if (isPreset && (spec.fmt==='pct')) {
    const symbol=pfSel.includes('kse')?'KSE-100':'KMI-30';
    const display=s=>s?.pts?.length ? sgn(s.pts.at(-1)[1]) : 'Unavailable';
    metrics=metric('Portfolio return',display(ret))+metric(symbol+' · estimated',display(benchmark));
  } else {
    metrics=metric('Opening value',fmt(first[1]))+metric('Closing value',fmt(last[1]))+metric('Value change',signed(change),cls(change));
  }
  panel.innerHTML=`<p>${dates}</p><div class="period-values">${metrics}</div>`;
}

function stylePerformancePlot(svg, series, x, y) {
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label',series.map(s=>s.name).join(' and ')+' over the selected period');
  const ns='http://www.w3.org/2000/svg';
  series.forEach((s,i)=>{
    const p=s.pts.at(-1);
    if(s.fill){
      const area=[...svg.querySelectorAll('path[opacity]')].find(path=>path.getAttribute('fill')===s.color);
      if(area){
        const id='performance-area-'+i;
        svg.insertAdjacentHTML('afterbegin',`<defs><linearGradient id="${id}" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".28"/><stop offset="1" stop-color="${s.color}" stop-opacity=".02"/></linearGradient></defs>`);
        area.setAttribute('fill','url(#'+id+')');area.setAttribute('opacity','1');
      }
    }
    const dot=document.createElementNS(ns,'circle');
    Object.entries({cx:x(p[0]),cy:y(p[1],s),r:3.5,fill:s.color,stroke:'var(--card)','stroke-width':1.5}).forEach(([k,v])=>dot.setAttribute(k,v));
    svg.append(dot);
  });
}
