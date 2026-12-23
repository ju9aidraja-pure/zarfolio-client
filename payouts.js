// Payouts page, redone: tab 1 "Received" (income numbers, a monthly chart, a stock breakdown and the payments grouped by year),
// tab 2 "Upcoming" (dividends the exchange announced for shares you hold, each with a collapsed Details panel that lists the shares behind it).
// Loaded after realized.js. It reuses the old confirm / dismiss handlers and the dividend chart from perfchart.js.
dvTab = 'rec'; // Received opens first
let dvRange = 'ALL', dvFilter = null, dvShown = 80, dvPf = null, dvMetric = 'yield'; // dvPf: the stock filter and paging belong to one portfolio

// Per-stock totals (all-time, last 12 months, the 12 before that) — shared by the Received tab's "By stock" breakdown and the
// Upcoming tab's Future payments chart, so both work from the same numbers.
function divGroupsOf(pf) {
  const all = (pf.dividends || []).filter(d => d.amount > 0), cut12 = new Date(Date.now() - 366 * 864e5).toISOString().slice(0, 10), cut24 = new Date(Date.now() - 2 * 366 * 864e5).toISOString().slice(0, 10);
  const gm = new Map(); all.forEach(d => { const g = gm.get(d.sym) || { sym: d.sym, net: 0, n: 0, last: '', l12: 0, prev12: 0 }; g.net += d.amount; g.n++; if (d.date && d.date >= cut12) g.l12 += d.amount; else if (d.date && d.date >= cut24) g.prev12 += d.amount; if ((d.date || '') > g.last) g.last = d.date || ''; gm.set(d.sym, g); });
  return [...gm.values()].sort((a, b) => b.net - a.net);
}

const payTabs = pf => { const tabs = [['rec', 'Received' + (pf.dividends.length ? ' ' + pf.dividends.length : '')], ['for', 'Upcoming'], ['rein', 'Reinvested']]; return `<div class="tabs dvtabs" role="tablist" aria-label="Payouts">${tabs.map(([k, l]) => `<a href="#" role="tab" data-dvt="${k}" aria-selected="${k === dvTab}" class="${k === dvTab ? 'on' : ''}">${l}</a>`).join('')}</div>`; };
function payoutsBody(pf) { if (dvPf !== pf.id) { dvPf = pf.id; dvFilter = null; dvShown = 80; payoutSeen = false; dvAnimKey = ''; } return payTabs(pf) + (dvTab === 'for' ? fwdSlot(pf) + divqSlot(pf) : dvTab === 'rein' ? viewReinvest(pf) : payoutsReceived(pf)); }

const DIV_PAL = ['#d9a441', '#c9695a', '#4f9e8c', '#a8657e', '#8a8b3f', '#6b7f99', '#b9562f', '#6fa37c']; // earthy, categorical — deliberately not Snowball's blue/purple/cyan
const divCol = i => i < DIV_PAL.length ? DIV_PAL[i] : 'var(--mut)';
function divDonutSvg(groups, net) {
  const top = groups.slice(0, 7), restV = groups.slice(7).reduce((a, g) => a + g.net, 0), restN = groups.length - 7;
  const parts = restV > 0 ? [...top, { sym: restN === 1 ? groups[7].sym : restN + ' others', net: restV, other: true }] : top;
  const R = 70, C = 2 * Math.PI * R; let cum = 0;
  const segs = parts.map((g, i) => { const frac = g.net / net, len = Math.max(0, frac * C - (parts.length > 1 ? 1.4 : 0)), off = -cum, col = g.other ? 'var(--mut)' : divCol(i);
    cum += frac * C; return `<circle class="ddseg" cx="90" cy="90" r="${R}" fill="none" stroke="${col}" stroke-width="24" stroke-dasharray="${len.toFixed(1)} ${(C - len).toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" tabindex="0" ${g.other ? '' : `data-pys="${esc(g.sym)}"`} data-sym="${esc(g.sym)}" data-amt="${g.net}" data-pct="${(frac * 100).toFixed(1)}" aria-label="${esc(g.sym)}, ${fmt(g.net)}, ${(frac * 100).toFixed(1)} percent"/>`; }).join('');
  return `<svg viewBox="0 0 180 180" class="divdonut" role="img" aria-label="Dividend income by stock"><g transform="rotate(-90 90 90)">${segs}</g><text x="90" y="84" text-anchor="middle" class="ddtot">Rs ${realK(net)}</text><text x="90" y="103" text-anchor="middle" class="ddlbl">total income</text></svg>`;
}

// Yield & payout: a dual-axis column chart, one column per currently-held stock, sorted high to low — the same shape as
// Snowball's Yield/Payout chart (solid bar on the left axis, a line marking a second value, a light gap where that second
// value sits above the bar), redrawn with this app's own colours instead of Snowball's blue/purple.
// Payout mode: bar = last 12 months paid by that stock (left axis); line = what the holding cost you (right axis, its own scale).
// Yield mode: bar = yield on today's value; line = yield on what you paid — both percentages, so they share one axis.
let dvYpData = [], dvYpAnimKey = '';
function divYpSvg(rows, metric) {
  const n = rows.length, W = 680, H = 260, L = 54, R = 54, T = 14, B = 28, innerW = W - L - R, innerH = H - T - B;
  const prim = rows.map(r => metric === 'payout' ? r.payout : r.yield), sec = rows.map(r => metric === 'payout' ? r.cost : r.yoc);
  const nice = top0 => { const p10 = Math.pow(10, Math.floor(Math.log10(top0 / 4 || 1))), step = [1, 2, 2.5, 5, 10].map(m => m * p10).find(s => s * 4 >= top0) || p10 * 10; return { step, top: step * 4 }; };
  const pA = nice(Math.max(...prim, 1)), sA = metric === 'payout' ? nice(Math.max(...sec, 1)) : pA;
  const Y1 = v => T + (1 - v / pA.top) * innerH, Y2 = v => T + (1 - v / sA.top) * innerH, base = Y1(0);
  const bw = Math.min(50, innerW / n * 0.5), slot = innerW / n, X = i => L + (i + 0.5) * slot;
  const PRI = 'var(--brand,var(--ac))', SEC = '#b9562f'; // rust — paired with the app's own brand colour, not Snowball's blue/purple
  const k = v => v >= 1e6 ? +(v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? +(v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'K' : String(Math.round(v));
  const lab = v => metric === 'payout' ? k(v) : v.toFixed(1) + '%';
  const anim = dvYpAnimKey !== metric + n; dvYpAnimKey = metric + n;
  const grid = [0, 1, 2, 3, 4].map(i => { const y = Y1(pA.step * i).toFixed(1); return `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="dvgrid${i ? '' : ' base'}"/><text x="${L - 8}" y="${(+y + 3.5).toFixed(1)}" text-anchor="end" class="ax">${lab(pA.step * i)}</text>${metric === 'payout' ? `<text x="${W - R + 8}" y="${(Y2(sA.step * i) + 3.5).toFixed(1)}" text-anchor="start" class="ax">${k(sA.step * i)}</text>` : ''}`; }).join('');
  dvYpData = rows.map(() => ({}));
  const bars = rows.map((r, i) => { const x = (X(i) - bw / 2).toFixed(1), rx = Math.min(3, bw * 0.12).toFixed(1), v1 = prim[i], v2 = sec[i], y1 = Y1(v1), y2 = Y2(v2), d = 'animation-delay:' + Math.min(i * 50, 600) + 'ms', capped = y2 < y1 - 0.5;
    dvYpData[i] = { sym: r.sym, prim: v1, sec: v2 };
    return `<g class="dvg ypg" data-i="${i}">
      <rect class="dvhit" x="${(X(i) - slot / 2).toFixed(1)}" y="${T}" width="${slot.toFixed(1)}" height="${innerH}" fill="transparent"/>
      ${capped ? `<rect class="ypcap" style="${d}" x="${x}" y="${y2.toFixed(1)}" width="${bw.toFixed(1)}" height="${(y1 - y2).toFixed(1)}" rx="${rx}" fill="${SEC}" opacity=".18"/><line class="ypln" x1="${x}" x2="${(+x + bw).toFixed(1)}" y1="${y2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${SEC}" stroke-width="2"/>` : ''}
      <rect class="dvb" style="${d}" x="${x}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${(base - y1).toFixed(1)}" rx="${rx}" fill="${PRI}"/>
      ${!capped ? `<line class="ypln" x1="${x}" x2="${(+x + bw).toFixed(1)}" y1="${y2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${SEC}" stroke-width="2" stroke-dasharray="3 2"/>` : ''}
      <text x="${X(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ax">${esc(r.sym)}</text>
    </g>`; }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="cgsvg dvsvg ypsvg${anim ? ' dvanim' : ''}" role="img" aria-label="Yield and payout by stock">${grid}${bars}</svg>`;
}
function bindYpChart(box) {
  if (!box) return; const tip = box.querySelector('#ypTip'), svg = box.querySelector('.ypsvg'); if (!svg || !tip) return;
  svg.querySelectorAll('.ypg').forEach(g => { const d = dvYpData[+g.dataset.i]; if (!d) return;
    g.onmouseenter = g.onmousemove = e => { svg.querySelectorAll('.ypg').forEach(x => x.classList.toggle('dim', x !== g)); tip.hidden = false;
      tip.innerHTML = dvMetric === 'payout' ? '<b>' + esc(d.sym) + '</b><span>Annual payout <i>' + fmt(d.prim) + '</i></span><span>Invested <i>' + fmt(d.sec) + '</i></span>' : '<b>' + esc(d.sym) + '</b><span>Div. yield <i>' + d.prim.toFixed(2) + '%</i></span><span>Yield on cost <i>' + d.sec.toFixed(2) + '%</i></span>';
      const r = box.getBoundingClientRect(); let x = e.clientX - r.left + 12; if (x + tip.offsetWidth > r.width) x = e.clientX - r.left - tip.offsetWidth - 12; tip.style.left = Math.max(0, x) + 'px'; tip.style.top = Math.max(0, e.clientY - r.top - tip.offsetHeight - 10) + 'px'; };
    g.onmouseleave = () => { tip.hidden = true; svg.querySelectorAll('.ypg').forEach(x => x.classList.remove('dim')); };
  });
}
// One panel, one row of three toggle buttons: Yield, Annual payout and Dividend growth — all just different cuts of the
// same per-stock dividend numbers, so there's one place to look instead of two separate cards.
function divYpHtml(pf, groups) {
  const holds = Object.fromEntries((typeof stats === 'function' ? stats(pf).hs : []).map(h => [h.sym, h]));
  const controls = `<div class="pprange cr-range" style="margin-left:auto" role="group" aria-label="Metric">${[['yield', 'Yield'], ['payout', 'Annual payout'], ['growth', 'Dividend growth']].map(([k, l]) => `<button type="button" data-dvm="${k}" class="${k === dvMetric ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  if (dvMetric === 'growth') {
    // a stock you've sold will show l12 dropping to 0 too, but that's you exiting, not the company cutting its dividend —
    // only flag a "cut" for stocks you still hold, where a lower payout is actually a fact about the company.
    const rows = groups.filter(g => g.prev12 > 0 && holds[g.sym] && holds[g.sym].qty > 0).map(g => ({ sym: g.sym, l12: g.l12, prev12: g.prev12, chg: (g.l12 - g.prev12) / g.prev12 * 100 })).sort((a, b) => a.chg - b.chg);
    // a proportional bar (reusing "Where it comes from"'s own .rgbar/.rzr grid below) so a -60% cut visibly dwarfs a -5% dip,
    // instead of every row reading as equally alarming just because it's in the list at all.
    const maxChg = Math.max(...rows.map(r => Math.abs(r.chg)), 1);
    const row = r => `<div class="rzr"><span class="rzn">${avatar(r.sym)}<b>${esc(r.sym)}</b><small>${fmt(r.l12)} vs ${fmt(r.prev12)} the 12 months before</small></span><span class="rgbar"><i class="${r.chg < 0 ? 'dn' : 'up'}" style="width:${(Math.abs(r.chg) / maxChg * 100).toFixed(1)}%"></i></span><span class="rzv ${r.chg < 0 ? 'dn' : 'up'}">${r.chg >= 0 ? '▲' : '▼'} ${Math.abs(r.chg).toFixed(0)}%${r.chg <= -20 ? '<small class="dn">cut</small>' : ''}</span></div>`;
    const body = rows.length ? rows.map(row).join('') : '<div class="empty">Not enough history yet to compare this year to last.</div>';
    return `<div class="card rcard" id="ypBox"><div class="row wrap"><b>Dividend growth</b><span class="lbl">last 12 months vs the 12 before, by stock</span>${controls}</div><div class="rgrs">${body}</div></div>`;
  }
  const rows = groups.map(g => { const h = holds[g.sym]; if (!h || !(h.cost > 0)) return null;
    const payout = g.l12 || 0; return { sym: g.sym, payout, cost: h.cost, value: h.value, yield: h.value > 0 ? payout / h.value * 100 : 0, yoc: payout / h.cost * 100 }; }).filter(Boolean);
  if (!rows.length) return `<div class="card rcard" id="ypBox"><div class="row wrap"><b>Yield &amp; payout</b><span class="lbl">current holdings · last 12 months · highest first</span>${controls}</div><div class="empty">No current holdings with both a dividend and a cost basis yet.</div></div>`;
  const metric = dvMetric === 'payout' ? 'payout' : 'yield', sorted = [...rows].sort((a, b) => b[metric] - a[metric]).slice(0, 12);
  const legend = metric === 'payout' ? `<div class="cgkey"><span><i style="background:var(--brand,var(--ac))"></i>Annual payout</span><span><i style="background:#b9562f"></i>Invested</span></div>` : `<div class="cgkey"><span><i style="background:var(--brand,var(--ac))"></i>Yield on value</span><span><i style="background:#b9562f"></i>Yield on cost</span></div>`;
  setTimeout(() => bindYpChart(document.getElementById('ypBox')));
  return `<div class="card rcard" id="ypBox"><div class="row wrap"><b>Yield &amp; payout</b><span class="lbl">current holdings · last 12 months · highest first</span>${controls}</div>${divYpSvg(sorted, metric)}${legend}<div class="dvtip" id="ypTip" hidden></div></div>`;
}

// Future payments: a forward-looking bar chart, one bar per of the next 12 months, matching Snowball's "Future payments"
// chart — announced book closures use the declared (after-tax) amount; a currently-held stock with nothing announced yet
// gets a "usual month" estimate instead, built from which calendar month it has actually paid in at least twice before,
// sized from its own trailing-12-months income. Disclosed as an estimate, not a forecast of the next declared rate.
function divForwardBuckets(pf, groups, L) {
  const holds = Object.fromEntries((typeof stats === 'function' ? stats(pf).hs : []).map(h => [h.sym, h])), announced = new Set((L || []).map(d => d.sym));
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + i); return d; });
  const mkey = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), bucket = new Map(months.map(d => [mkey(d), []]));
  (L || []).forEach(d => { const k = (d.payBy || d.from || '').slice(0, 7); if (bucket.has(k)) bucket.get(k).push({ sym: d.sym, amt: d.net, kind: 'announced', from: d.from, payBy: d.payBy, dps: d.dps }); });
  const histMonth = new Map(); (pf.dividends || []).forEach(d => { if (!d.date || !d.sym) return; const g = histMonth.get(d.sym) || new Array(12).fill(0); g[+d.date.slice(5, 7) - 1]++; histMonth.set(d.sym, g); });
  groups.forEach(g => { if (announced.has(g.sym) || !(holds[g.sym] && holds[g.sym].qty > 0) || !(g.l12 > 0)) return; const hm = histMonth.get(g.sym); if (!hm) return;
    const regular = hm.map((c, i) => ({ i, c })).filter(x => x.c >= 2); if (!regular.length) return; const per = g.l12 / regular.length;
    regular.forEach(({ i, c }) => months.forEach(d => { if (d.getMonth() === i) bucket.get(mkey(d)).push({ sym: g.sym, amt: per, kind: 'estimated', years: c }); })); });
  return { months, bucket, mkey };
}
let fwdChartData = [], fwdAnimKey = '';
function divForwardSvg(months, bucket, mkey) {
  const now = new Date(), bars = months.map(d => { const items = bucket.get(mkey(d)) || []; return { label: d.toLocaleDateString('en-GB', { month: 'short' }), amt: items.reduce((s, x) => s + x.amt, 0), items, isNow: d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear() }; });
  const W = 600, H = 180, L = 50, R = 8, T = 10, B = 24, top0 = Math.max(...bars.map(b => b.amt), 1), p10 = Math.pow(10, Math.floor(Math.log10(top0 / 4 || 1))), step = [1, 2, 2.5, 5, 10].map(m => m * p10).find(s => s * 4 >= top0) || p10 * 10, top = step * 4 || 1;
  const Y = v => T + (1 - v / top) * (H - T - B), slot = (W - L - R) / bars.length, bw = Math.min(40, slot * 0.6), X = i => L + (i + 0.5) * slot;
  const k = v => v >= 1e6 ? +(v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? +(v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'K' : String(Math.round(v));
  const anim = fwdAnimKey !== bars.map(b => b.label).join(''); fwdAnimKey = bars.map(b => b.label).join('');
  fwdChartData = bars.map(b => ({ label: b.label, amt: b.amt, items: b.items }));
  return `<svg viewBox="0 0 ${W} ${H}" class="cgsvg dvsvg${anim ? ' dvanim' : ''}" role="img" aria-label="Estimated dividends by month"><defs><linearGradient id="fwdg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--brand,var(--ac))" stop-opacity=".55"/><stop offset="1" stop-color="var(--brand,var(--ac))" stop-opacity=".3"/></linearGradient></defs>${[0, 1, 2, 3, 4].map(i => `<line x1="${L}" x2="${W - R}" y1="${Y(step * i).toFixed(1)}" y2="${Y(step * i).toFixed(1)}" class="dvgrid${i ? '' : ' base'}"/><text x="${L - 8}" y="${(Y(step * i) + 3.5).toFixed(1)}" text-anchor="end" class="ax">${k(step * i)}</text>`).join('')}
    ${bars.map((b, i) => { const x = (X(i) - bw / 2).toFixed(1), rx = Math.min(3, bw * 0.12).toFixed(1), h = Math.max(2, Y(0) - Y(b.amt)), d = 'animation-delay:' + Math.min(i * 40, 700) + 'ms';
      return `<g class="dvg" data-i="${i}"><rect class="dvhit" x="${(X(i) - slot / 2).toFixed(1)}" y="${T}" width="${slot.toFixed(1)}" height="${H - T - B}" fill="transparent"/><rect class="dvb" style="${d}" x="${x}" y="${Y(b.amt).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx}" fill="${b.isNow ? 'var(--brand,var(--ac))' : 'url(#fwdg)'}"/><text x="${X(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ax">${esc(b.label)}</text></g>`; }).join('')}</svg>`;
}
function bindFwdChart(box) {
  if (!box) return; const tip = box.querySelector('#fwdTip'), svg = box.querySelector('.dvsvg'); if (!svg || !tip) return;
  svg.querySelectorAll('.dvg').forEach(g => { const d = fwdChartData[+g.dataset.i]; if (!d) return;
    g.onmouseenter = g.onmousemove = e => { tip.hidden = false;
      const parts = d.items.map(it => `<span><span class="dvtip-l">${avatar(it.sym)}${esc(it.sym)} <em>${it.kind === 'estimated' ? 'Estimated' : 'Announced'}</em></span><i>${fmt(it.amt)}</i></span>`).join('');
      tip.innerHTML = `<b>${esc(d.label)}: ${fmt(d.amt)}</b>${parts}`;
      const r = box.getBoundingClientRect(); let x = e.clientX - r.left + 12; if (x + tip.offsetWidth > r.width) x = e.clientX - r.left - tip.offsetWidth - 12; tip.style.left = Math.max(0, x) + 'px'; tip.style.top = Math.max(0, e.clientY - r.top - tip.offsetHeight - 10) + 'px'; };
    g.onmouseleave = () => { tip.hidden = true; }; });
}
// L is the Upcoming tab's own already-fetched DQ.list (announced book closures) — reused here rather than fetched a second time.
// Calendar grid: built from the SAME months/bucket as the chart (divForwardBuckets), so the two views never disagree on
// amounts. Each month shows its total and every stock as a clickable/hoverable chip with the full detail behind it.
let calChipData = [];
function divCalGrid(months, bucket, mkey) {
  const now = new Date(), mlab = d => d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
  calChipData = [];
  const cell = (d, mi) => { const items = bucket.get(mkey(d)) || [], total = items.reduce((s, x) => s + x.amt, 0), isNow = d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    const chips = items.map((it, ii) => { const ci = calChipData.length; calChipData.push(it); return `<span class="dqcal-chip ${it.kind}" data-ci="${ci}" tabindex="0">${avatar(it.sym)}${esc(it.sym)}</span>`; }).join('');
    return `<div class="dqcal-m${isNow ? ' now' : ''}"><small>${mlab(d)}</small>${total > 0 ? `<b class="dqcal-amt">${fmt(total)}</b>` : ''}${chips || '<span class="dqcal-empty">—</span>'}</div>`; };
  return `<div class="dqcal">${months.map(cell).join('')}</div><div class="lbl" style="margin-top:6px">Solid chips are announced book closures with a declared amount; faint ones are a usual-month estimate from your history, not an announcement. Tap or hover a chip for details.</div><div class="dvtip" id="calTip" hidden></div>`;
}
function bindCalGrid(box) {
  if (!box) return; const tip = box.querySelector('#calTip'); if (!tip) return;
  const show = (chip, e) => { const it = calChipData[+chip.dataset.ci]; if (!it) return; tip.hidden = false;
    const detail = it.kind === 'announced' ? `Announced · book closure ${it.from ? dstr(it.from) : '—'}${it.payBy ? ', usually paid by ' + dstr(it.payBy) : ''}${it.dps != null ? `<br>Rs ${(+it.dps).toFixed(2)} a share` : ''}`
      : `Estimated · paid in this month in ${it.years} of your past years holding it, not yet announced for this year`;
    tip.innerHTML = `<b>${esc(it.sym)}: ${fmt(it.amt)}</b><small>${detail}</small>`;
    const r = box.getBoundingClientRect(), p = chip.getBoundingClientRect(); let x = p.left - r.left; if (x + 220 > r.width) x = r.width - 220; tip.style.left = Math.max(0, x) + 'px'; tip.style.top = (p.bottom - r.top + 6) + 'px'; };
  box.querySelectorAll('.dqcal-chip').forEach(chip => { chip.onmouseenter = e => show(chip, e); chip.onfocus = e => show(chip, e);
    chip.onclick = () => show(chip); chip.onmouseleave = chip.onblur = () => { tip.hidden = true; }; });
}
// Future payments: its own card with its own fetch, deliberately NOT sharing the Upcoming dividends card's divqFill chain —
// that chain calls dividendsFor() once per held stock, one at a time, and can take a while on a large portfolio; this card
// should not look stuck just because that slower list hasn't finished yet.
let dqFwdView = 'chart', fwdCache = { pf: null, list: null };
function fwdSlot(pf) { setTimeout(() => fwdFill(pf.id)); return `<div class="card rcard fwdcard" id="fwdCard" data-pf="${pf.id}"><div class="row wrap"><b>Future payments</b></div><div class="empty">Working out expected payments…</div></div>`; }
async function fwdFill(id) {
  const pf = getPf(id); if (!pf) return;
  let L = fwdCache.pf === id ? fwdCache.list : null;
  if (L == null) { try { L = (typeof dividendsFor === 'function') ? await dividendsFor(pf) : []; } catch (e) { L = []; } fwdCache = { pf: id, list: L }; }
  const box = $('#fwdCard'); if (!box || box.dataset.pf !== id) return;
  box.innerHTML = divForwardBody(pf, L);
  const inner = $('#fwdCard'); if (dqFwdView === 'chart') bindFwdChart(inner); else bindCalGrid(inner);
}
const FWD_ICONS = {
  monthly: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V11M12 20V4M20 20v-6"/></svg>',
  daily: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M4.5 4.5l1.8 1.8M17.7 17.7l1.8 1.8M2 12h2.5M19.5 12H22M4.5 19.5l1.8-1.8M17.7 6.3l1.8-1.8"/></svg>',
  yield: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M19 5L5 19"/><circle cx="6.5" cy="6.5" r="2.3"/><circle cx="17.5" cy="17.5" r="2.3"/></svg>',
};
function divForwardBody(pf, L) {
  const groups = divGroupsOf(pf), { months, bucket, mkey } = divForwardBuckets(pf, groups, L || []);
  const total = months.reduce((a, d) => a + (bucket.get(mkey(d)) || []).reduce((s, x) => s + x.amt, 0), 0);
  if (!total) return '<div class="row wrap"><b>Future payments</b></div><div class="empty">Nothing expected yet — add some dividend history or confirm an upcoming one.</div>';
  const value = (typeof stats === 'function' ? stats(pf).value : 0) || 0, yld = value > 0 ? total / value * 100 : null;
  const view = `<label class="lbl" style="margin-left:auto">View <select id="fwdView">${[['chart', 'Chart'], ['calendar', 'Calendar']].map(([v, l]) => `<option value="${v}" ${v === dqFwdView ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  const body = dqFwdView === 'calendar' ? divCalGrid(months, bucket, mkey) : `${divForwardSvg(months, bucket, mkey)}<div class="dvtip" id="fwdTip" hidden></div>`;
  const row = (icon, label, val) => `<div class="fwd-row"><span class="fwd-ic">${icon}</span><span class="fwd-lbl">${label}</span><b class="fwd-val">${val}</b></div>`;
  const left = `<div class="fwd-annual"><div class="row" style="gap:5px"><small class="lbl">Annual income</small><span class="fwd-info" tabindex="0" title="Announced dividends use the declared amount; months with nothing announced yet use a usual-month estimate from your own history — not a forecast of the next declared rate.">?</span></div><b class="fwd-big">${fmt(total)}</b><small class="lbl">Estimated</small>
    <div class="fwd-rows">${row(FWD_ICONS.monthly, 'Monthly', fmt(total / 12))}${row(FWD_ICONS.daily, 'Daily', fmt(total / 365))}${row(FWD_ICONS.yield, 'Yield', yld != null ? yld.toFixed(2) + '%' : '—')}</div></div>`;
  return `<div class="row wrap"><b>Future payments</b>${view}</div><div class="fwd-split">${left}<div class="fwd-right">${body}</div></div>`;
}
document.addEventListener('change', e => { if (e.target.id !== 'fwdView') return; dqFwdView = e.target.value; const pf = getPf((document.getElementById('fwdCard') || {}).dataset && document.getElementById('fwdCard').dataset.pf); if (pf) fwdFill(pf.id); });

function payoutsReceived(pf) {
  const all = (pf.dividends || []).filter(d => d.amount > 0); if (!all.length) return '<div class="card"><div class="empty">No dividends recorded yet. Add one from + Add, drop a dividend statement into Import from file, or confirm one under Upcoming.</div></div>';
  setTimeout(() => bindPayouts(pf.id));
  const net = all.reduce((a, d) => a + d.amount, 0), withheld = all.reduce((a, d) => a + incWithheld(d), 0);
  const cut12 = new Date(Date.now() - 366 * 864e5).toISOString().slice(0, 10), cut24 = new Date(Date.now() - 2 * 366 * 864e5).toISOString().slice(0, 10);
  const last12 = all.filter(d => d.date >= cut12).reduce((a, d) => a + d.amount, 0), prev12 = all.filter(d => d.date >= cut24 && d.date < cut12).reduce((a, d) => a + d.amount, 0), dated = all.filter(d => d.date).sort((a, b) => a.date.localeCompare(b.date));
  const growth = prev12 > 0 ? (last12 - prev12) / prev12 * 100 : null;
  const months = dated.length ? Math.max(1, Math.round((Date.now() - Date.parse(dated[0].date + 'T12:00:00Z')) / (30.44 * 864e5))) : 1, cost = (typeof stats === 'function' ? stats(pf).cost : 0) || 0;
  const rng = ['1Y', '3Y', 'ALL'], money = v => fmt(v);
  const gr = growth != null ? `<span class="gr ${growth >= 0 ? 'up' : 'dn'}">${growth >= 0 ? '▲' : '▼'} ${Math.abs(growth).toFixed(0)}%</span>` : '';
  const withTile = `<div class="card rzk"><small>Tax &amp; zakat withheld</small><b class="dn">${money(withheld)}</b><i>${net + withheld > 0 ? (withheld / (net + withheld) * 100).toFixed(1) + '% of the gross' : ''}</i></div>`;
  const strip = !dated.length ? `<div class="pykpis"><div class="card rzk big"><small>Received</small><b>${money(net)}</b><i>in total · ${all.length} payment${all.length === 1 ? '' : 's'}</i></div><div class="card rzk"><small>Yield on cost</small><b>${cost > 0 ? (net / cost * 100).toFixed(2) + '%' : '—'}</b><i>total received ÷ what your shares cost</i></div>${withTile}</div>` : `<div class="pykpis"><div class="card rzk big"><small>Received</small><b>${money(net)}</b><i>in total · ${all.length} payment${all.length === 1 ? '' : 's'}</i></div><div class="card rzk"><small>Last 12 months</small><b>${money(last12)}</b>${gr}<i>${growth != null ? 'vs the 12 months before' : ''}</i></div><div class="card rzk"><small>Average a month</small><b>${money(net / months)}</b><i>over ${months} month${months === 1 ? '' : 's'}</i></div><div class="card rzk"><small>Yield on cost</small><b>${cost > 0 ? (last12 / cost * 100).toFixed(2) + '%' : '—'}</b><i>last 12 months ÷ what your shares cost</i></div>${withTile}</div>`;
  const chart = !dated.length ? `<div class="card rcard"><div class="lbl">${esc(pf.name)} keeps its dividends as one saved total per stock (${esc(all[0].note || 'no dates')}), so there is no month-by-month chart. Add dividends with dates and the chart appears here.</div></div>` : `<div class="card rcard" id="dvBox"><div class="row wrap"><b>Income</b><span class="lbl">received each month</span><div class="pprange cr-range" style="margin-left:auto" role="group" aria-label="Period">${rng.map(r => `<button type="button" data-dvr="${r}" class="${r === dvRange ? 'on' : ''}">${r}</button>`).join('')}</div></div>${divChartHtml(pf, dvRange)}</div>`;
  // by stock, paired with a donut using the same colour order; each row also shows that stock's own yield on cost over the last 12 months
  const groups = divGroupsOf(pf), gmax = Math.max(...groups.map(g => g.net), 1), anim = !payoutSeen; setTimeout(() => { payoutSeen = true; }, 1600);
  const holds = Object.fromEntries((typeof stats === 'function' ? stats(pf).hs : []).map(h => [h.sym, h]));
  const bars = groups.map((g, i) => { const h = holds[g.sym], yc = h && h.cost > 0 && g.l12 > 0 ? (g.l12 / h.cost * 100).toFixed(1) + '%' : null, yv = h && h.value > 0 && g.l12 > 0 ? (g.l12 / h.value * 100).toFixed(1) + '%' : null;
    return `<div class="rzr${dvFilter === g.sym ? ' sel' : ''}" data-pys="${esc(g.sym)}"><span class="rzn">${avatar(g.sym)}<b>${esc(g.sym)}</b><small>${g.n} payment${g.n === 1 ? '' : 's'}${yc || yv ? ` · yield on cost ${yc || '—'} · on value ${yv || '—'}` : ''}</small></span><span class="rgbar"><i class="${anim ? 'ranimw' : ''}" style="width:${(g.net / gmax * 100).toFixed(1)}%;background:${divCol(i)};animation-delay:${Math.min(i * 30, 600)}ms"></i></span><span class="rzv">${money(g.net)}<small>${(g.net / net * 100).toFixed(1)}% of total</small></span></div>`; }).join('');
  const donut = groups.length > 1 ? divDonutSvg(groups, net) : '';
  const ypHtml = divYpHtml(pf, groups);
  // payments by year — the full transaction history
  const list = all.filter(d => !dvFilter || d.sym === dvFilter).sort((a, b) => (b.date || '').localeCompare(a.date || '')), shown = list.slice(0, dvShown), byY = new Map(); shown.forEach(d => { const y = (d.date || '').slice(0, 4) || 'Earlier'; (byY.get(y) || byY.set(y, []).get(y)).push(d); });
  const yearTot = y => list.filter(d => ((d.date || '').slice(0, 4) || 'Earlier') === y).reduce((a, d) => a + d.amount, 0), yearN = y => list.filter(d => ((d.date || '').slice(0, 4) || 'Earlier') === y).length;
  const RI = typeof reinData === 'function' ? reinData(pf) : null, row = d => { const wh = (d.tax || 0) + (d.zakat || 0), ru = RI && RI.used.get(d.id) || 0, rtag = ru > 0.5 ? (RI.rem(d) < 0.5 ? '<em class="rntag on">✓ reinvested</em>' : '<em class="rntag">part reinvested</em>') : '', per = d.qty && (d.gross || d.amount) ? (d.gross || d.amount + wh) / d.qty : 0, st = typeof stock === 'function' ? stock(d.sym) : null;
    // a payment can go to the bank AND later be reinvested; show that as one "Received -> reinvested" line instead of two separate, seemingly contradictory tags.
    const bankNote = !d.bank ? rtag : ru > 0.5 ? `<em class="rntag${RI.rem(d) < 0.5 ? ' on' : ''}">Received → ${RI.rem(d) < 0.5 ? 'reinvested' : 'part reinvested'} ${fmt(ru)}</em>` : '<em>to your bank</em>';
    return `<div class="pyrow"><div class="pyid">${avatar(d.sym)}<div><b>${esc(d.sym)}</b><small>${esc((st && st.n) || d.note || '')}</small></div></div><div class="pydate">${d.date ? esc(dstr(d.date)) : esc(d.note || '—')}<small>${d.qty ? d.qty.toLocaleString() + ' shares' + (per ? ' · Rs ' + (+per.toFixed(4)) + ' each' : '') : ''}</small></div><div class="pygross">${d.gross ? fmt(d.gross) : '—'}<small>before tax</small></div><div class="pytax">${wh ? '−' + fmt(wh).replace('Rs ', 'Rs ') : '—'}<small>${d.tax ? 'tax ' + num(d.tax) : ''}${d.tax && d.zakat ? ' · ' : ''}${d.zakat ? 'zakat ' + num(d.zakat) : ''}</small></div><div class="pynet"><b>${fmt(d.amount)}</b>${bankNote}</div><div class="pyact"><button class="sm ghost" data-dedit="${d.id}" title="Edit this dividend" aria-label="Edit dividend">✎</button><button class="sm ghost" data-del="d:${d.id}" title="Delete" aria-label="Delete dividend">✕</button></div></div>`; };
  const years = [...byY.entries()].map(([y, ds]) => `<div class="pyyear"><b>${y === 'Earlier' ? 'Saved totals' : y}</b><span>${fmt(yearTot(y))} · ${yearN(y)} payment${yearN(y) === 1 ? '' : 's'}</span></div>${ds.map(row).join('')}`).join('');
  const more = list.length > dvShown ? `<div class="row" style="justify-content:center;margin:10px 0 2px"><button type="button" class="sm ghost" data-dvmore>Show ${Math.min(100, list.length - dvShown)} more (${list.length - dvShown} left)</button></div>` : '';
  const chip = dvFilter ? `<button type="button" class="rchip" data-dvclear>${esc(dvFilter)} <span aria-hidden="true">✕</span></button>` : '';
  return `${strip}${chart}${ypHtml}
  <div class="card rcard"><div class="row wrap"><b>Where it comes from</b><span class="lbl">tap a stock to filter the transaction history below</span></div><div class="divbd">${donut}<div class="rgrs">${bars}</div><div class="dvtip" id="ddTip" hidden></div></div></div>
  <div class="card rcard" id="pyList"><div class="row wrap" style="gap:8px"><b>Transaction history</b><span class="lbl">${fmt(list.reduce((a, d) => a + d.amount, 0))} in ${list.length} payment${list.length === 1 ? '' : 's'}</span>${chip}</div><div class="pyhead"><span>Stock</span><span>Date</span><span>Gross</span><span>Tax &amp; zakat</span><span>Received</span><span></span></div>${years}${more}</div>`;
}
let payoutSeen = false;

function bindPayouts(id) {
  const root = document.getElementById('view') || document.body, pf = getPf(id); if (!pf) return;
  root.querySelectorAll('[data-dvr]').forEach(b => b.onclick = () => { dvRange = b.dataset.dvr; dvAnimKey = ''; render(); });
  root.querySelectorAll('[data-dvm]').forEach(b => b.onclick = () => { dvMetric = b.dataset.dvm; render(); });
  root.querySelectorAll('[data-pys]').forEach(r => r.onclick = () => { dvFilter = dvFilter === r.dataset.pys ? null : r.dataset.pys; dvShown = 80; render(); const l = document.getElementById('pyList'); if (l && dvFilter) l.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  const m = root.querySelector('[data-dvmore]'); if (m) m.onclick = () => { dvShown += 100; render(); };
  const c = root.querySelector('[data-dvclear]'); if (c) c.onclick = () => { dvFilter = null; render(); };
  const box = document.getElementById('dvBox'); if (box && typeof bindDivChart === 'function') bindDivChart(box);
  const bd = root.querySelector('.divbd'), tip = root.querySelector('#ddTip');
  if (bd && tip) bd.querySelectorAll('.ddseg').forEach(seg => {
    seg.onmouseenter = seg.onmousemove = e => { tip.hidden = false; tip.innerHTML = '<b>' + esc(seg.dataset.sym) + '</b><span>Received <i>' + fmt(+seg.dataset.amt) + '</i></span><small>' + seg.dataset.pct + '% of total income</small>';
      const r = bd.getBoundingClientRect(); let x = e.clientX - r.left + 12; if (x + tip.offsetWidth > r.width) x = e.clientX - r.left - tip.offsetWidth - 12; tip.style.left = Math.max(0, x) + 'px'; tip.style.top = Math.max(0, e.clientY - r.top - tip.offsetHeight / 2) + 'px'; };
    seg.onmouseleave = () => { tip.hidden = true; };
  });
}

// Upcoming: the shares behind a dividend stay folded away until you open Details
divqRow = d => {
  const st = d.status === 'pending', lots = d.lots.map(l => `<li><span><b>${l.qty.toLocaleString()}</b> shares</span><em>${l.opening ? 'opening position' : 'bought ' + dqDate(l.date)}</em></li>`).join('');
  return `<div class="dqrow2 ${d.status}" data-dq="${esc(d.key)}"><div class="dqh2">${avatar(d.sym)}<div class="dqid"><b>${esc(d.sym)}</b><small>${esc(d.name)}</small></div><span class="dqchip ${d.status}">${st ? 'Awaiting payment' : d.soon ? 'Upcoming · you qualify' : 'Upcoming'}</span></div>
    <div class="dqm2"><div class="dqnet"><small>You get about</small><b class="up">${dqMoney(d.net)}</b><span>${d.qty.toLocaleString()} shares × Rs ${d.dps.toFixed(2)} = ${dqMoney(d.gross)}, less ${d.rate}% tax</span></div>
      <div class="dqdates"><div><small>${esc(d.tags.map(dqLabel).join(' + '))}</small><b>Rs ${d.dps.toFixed(2)} a share</b></div><div><small>Book closure</small><b>${dqDate(d.from)}</b></div><div><small>Usually paid by</small><b>${dqDate(d.payBy)}</b></div></div></div>
    <details class="dqdet"><summary>Details<span>${d.qty.toLocaleString()} shares</span></summary><div class="dqdetb"><div><small>Shares that qualify</small><ul class="dqlots2">${lots}</ul>${d.late ? `<p class="dqnote">${d.late.toLocaleString()} more bought after ${dqDate(d.cut)}: not eligible for this one.</p>` : ''}</div>
      <div><small>Dates</small><p>${d.soon ? `Buy by <b>${dqDate(d.cut)}</b> to qualify.` : `Cut-off was <b>${dqDate(d.cut)}</b>.`}<br>Book closure ${dqDate(d.from)} to ${dqDate(d.to)}.<br>Usually paid by ${dqDate(d.payBy)}.</p></div>
      <div><small>Tax</small><p>${dqMoney(d.gross)} − ${dqMoney(d.tax)} tax (${d.rate}%${d.learned ? ', as withheld on your last ' + esc(d.sym) + ' payout' : DQ_IPP.has(d.sym) ? ', power producer rate' : ''}).</p></div></div></details>
    <div class="dqact">${st ? `<button type="button" class="sm" data-dqok="${esc(d.key)}">Confirm received</button>` : '<span class="lbl">You can confirm it once the book closure has started.</span>'}<button type="button" class="sm ghost" data-dqskip="${esc(d.key)}">Not for me</button></div></div>`;
};
divqSlot = pf => { setTimeout(() => divqFill(pf.id)); return `<div class="card divq" id="divq" data-pf="${pf.id}"><div class="row wrap dqtop"><div><b>Upcoming dividends</b><div class="lbl">Found from exchange announcements and your own buying dates. Nothing is added until you confirm.</div></div><span class="lbl dqtax">Tax estimate: <b>${{ filer: 'Filer · 15%', nonfiler: 'Non-filer · 30%', nonresident: 'Non-resident (RDA) · 15%' }[dqStatus(pf)]}</b> <a href="#" data-dqset="1">change in Settings</a></span></div><div class="dqsum" id="dqSum"></div><div class="dqskel">${[0, 1, 2].map(() => '<div class="dqskrow"><i></i><i></i><i></i></div>').join('')}</div><div class="lbl dqearlier" id="dqEarlier"></div></div>`; };
{ const _fill = divqFill; divqFill = async id => { await _fill(id); const box = $('#divq'); if (!box || box.dataset.pf !== id) return; const L = (DQ && DQ.list) || [], s = $('#dqSum'); if (!s || !L.length) { if (s) s.innerHTML = ''; return; }
    const net = L.reduce((a, d) => a + d.net, 0), nextD = [...L].sort((a, b) => a.from.localeCompare(b.from))[0], wait = L.filter(d => d.status === 'pending').length;
    s.dataset.look = dqLook(getPf(id));
    s.innerHTML = `<div><small>Expected</small><b class="up">${dqMoney(net)}</b><i>${L.length} dividend${L.length === 1 ? '' : 's'}</i></div><div><small>Awaiting payment</small><b>${wait}</b><i>book closure has started</i></div><div><small>Next book closure</small><b>${esc(nextD.sym)}</b><i>${dqDate(nextD.from)}</i></div>`; }; }

// a link under the list to look further back when the portfolio already has confirmed dividends (otherwise it already looks back to the first trade).
// Some companies take well over 10 weeks to actually pay after their book closure (a final dividend needs AGM approval first), so a dividend you are
// genuinely owed can age out of this default window before the money arrives — flag that plainly instead of leaving it to a quiet "show earlier" link.
{ const _fill2 = divqFill; divqFill = async id => { await _fill2(id); const pf = getPf(id), e = $('#dqEarlier'); if (!pf || !e) return;
    if (pf.dqAll) { e.innerHTML = '<div class="dqinfo">Showing every announced dividend since your first trade · <a href="#" id="dqLess">only the recent ones</a></div>'; return; }
    if (!(pf.dividends || []).length) { e.innerHTML = ''; return; }
    e.innerHTML = '<div class="dqinfo">Showing the last 10 weeks · <a href="#" id="dqMore">show earlier dividends</a></div>';
    try { const ext = await dividendsFor(pf, 400); if ($('#dqEarlier') !== e || getPf(id) !== pf || pf.dqAll) return; const hidden = ext.length - (DQ.list || []).length;
      if (hidden > 0) e.innerHTML = `<div class="dqolder"><b>${hidden} older dividend${hidden === 1 ? '' : 's'}</b> from more than 10 weeks ago may not be confirmed yet — some companies take months to pay after the book closure. <a href="#" id="dqMore">Show ${hidden === 1 ? 'it' : 'them'}</a></div>`; }
    catch (err) { } }; }
document.addEventListener('click', e => { const m = e.target.closest('#dqMore'), l = e.target.closest('#dqLess'); if (!m && !l) return; e.preventDefault(); const pf = getPf(($('#divq') || {}).dataset && $('#divq').dataset.pf); if (!pf) return; pf.dqAll = !!m; save(); divqFill(pf.id); });
