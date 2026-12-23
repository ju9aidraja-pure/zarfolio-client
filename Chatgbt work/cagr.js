// CAGR calculator (Settings > CAGR calculator): the average yearly growth between a starting amount and a final value.
// CAGR = (final / start) ^ (1 / years) - 1. Loaded before app.js; uses app.js helpers (num, esc, cls) at call time.
const CG = { inv: 100000, fin: 150000, yrs: 5 };
const cgRs = v => (v < 0 ? '−' : '') + 'Rs ' + Math.round(Math.abs(v)).toLocaleString('en-PK');
const cgShort = v => v >= 1e9 ? +(v / 1e9).toFixed(1) + 'B' : v >= 1e6 ? +(v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? +(v / 1e3).toFixed(0) + 'K' : String(Math.round(v));
const cgPct = (v, d = 2) => (v < 0 ? '−' : '') + Math.abs(v * 100).toFixed(d) + '%';
function cagrCalc() {
  const { inv, fin, yrs } = CG; if (!(inv > 0) || !(fin > 0) || !(yrs > 0) || yrs > 100) return null;
  const r = Math.pow(fin / inv, 1 / yrs) - 1, n = Math.min(60, Math.ceil(yrs)), rows = [];
  for (let k = 1; k <= n; k++) { const t = Math.min(k, yrs), prev = inv * Math.pow(1 + r, k - 1), val = inv * Math.pow(1 + r, t); rows.push({ label: (Number.isInteger(t) ? t : +t.toFixed(2)) + 'Y', start: prev, gain: val - prev, val }); }
  return { r, abs: fin / inv - 1, gain: fin - inv, rows, double: r > 0 ? Math.log(2) / Math.log(1 + r) : null };
}
function cgChart(c) { // each bar is the value after that year: the amount put in (grey) with the growth on top (accent), or the shrunk value in red for a loss
  const W = 640, H = 250, L = 52, R = 8, T = 10, B = 26, rows = c.rows, inv = CG.inv, mx0 = Math.max(inv, ...rows.map(r => r.val)), step = Math.pow(10, Math.floor(Math.log10(mx0 / 4))) * ([1, 2, 2.5, 5, 10].find(m => mx0 / (Math.pow(10, Math.floor(Math.log10(mx0 / 4))) * m) <= 5) || 10), top = Math.ceil(mx0 / step) * step;
  const Y = v => T + (1 - v / top) * (H - T - B), bw = Math.min(46, (W - L - R) / rows.length * 0.62), X = i => L + (i + 0.5) * (W - L - R) / rows.length, ticks = []; for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v);
  const every = Math.ceil(rows.length / 12);
  return `<svg viewBox="0 0 ${W} ${H}" class="cgsvg" role="img" aria-label="Value of the investment after each year">
    ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="grid"/><text x="${L - 6}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end" class="ax">${cgShort(v)}</text>`).join('')}
    ${rows.map((r, i) => { const x = (X(i) - bw / 2).toFixed(1), loss = c.r < 0;
      const body = loss ? `<rect x="${x}" y="${Y(r.val).toFixed(1)}" width="${bw.toFixed(1)}" height="${(Y(0) - Y(r.val)).toFixed(1)}" rx="3" fill="var(--dn)"/>`
        : `<rect x="${x}" y="${Y(inv).toFixed(1)}" width="${bw.toFixed(1)}" height="${(Y(0) - Y(inv)).toFixed(1)}" fill="var(--mut)" opacity=".38"/><rect x="${x}" y="${Y(r.val).toFixed(1)}" width="${bw.toFixed(1)}" height="${(Y(inv) - Y(r.val)).toFixed(1)}" rx="3" fill="var(--ac)"/>`;
      return `<g><title>${r.label}: ${cgRs(r.val)}</title>${body}${i % every === 0 || i === rows.length - 1 ? `<text x="${X(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ax">${r.label}</text>` : ''}</g>`; }).join('')}
    ${c.r < 0 ? `<line x1="${L}" x2="${W - R}" y1="${Y(inv).toFixed(1)}" y2="${Y(inv).toFixed(1)}" stroke="var(--mut)" stroke-dasharray="4 4"/>` : ''}</svg>
    <div class="cgkey"><span><i style="background:var(--mut);opacity:.5"></i>Amount invested</span><span><i style="background:${c.r < 0 ? 'var(--dn)' : 'var(--ac)'}"></i>${c.r < 0 ? 'Value' : 'Growth'}</span></div>`;
}
function cagrPaint() {
  const c = cagrCalc(), sum = document.getElementById('cgSum'), res = document.getElementById('cgRes'); if (!sum || !res) return;
  if (!c) { sum.innerHTML = '<div class="empty">Enter an investment, a final value and a duration (up to 100 years).</div>'; res.innerHTML = ''; return; }
  const row = (l, v, k = '') => `<div class="cgrow"><span>${l}</span><b class="${k}">${v}</b></div>`;
  sum.innerHTML = `<div class="cghero"><span class="lbl">CAGR</span><b class="${cls(c.r)}">${cgPct(c.r)}</b><small class="lbl">per year</small></div>
    ${row('Total invested', cgRs(CG.inv))}${row('Final value', cgRs(CG.fin))}${row('Gain', cgRs(c.gain), cls(c.gain))}${row('Absolute return', cgPct(c.abs, 1), cls(c.abs))}`;
  res.innerHTML = `<div class="card"><h2>Year by year</h2>${cgChart(c)}</div>
    <div class="card tcard"><div class="scroll"><table class="cgtbl"><tr><th>Year</th><th>Start of year</th><th>Gain</th><th>End of year</th></tr>${c.rows.map(r => `<tr><td><b>${r.label}</b></td><td>${cgRs(r.start)}</td><td class="${cls(r.gain)}">${r.gain >= 0 ? '+' : ''}${cgRs(r.gain)}</td><td><b>${cgRs(r.val)}</b></td></tr>`).join('')}</table></div></div>`;
}
function viewCagr() {
  setTimeout(() => {
    [['cgInv', 'inv'], ['cgFin', 'fin'], ['cgYrs', 'yrs']].forEach(([id, k]) => { const el = document.getElementById(id); if (el) el.oninput = () => { CG[k] = parseFloat(el.value); cagrPaint(); }; });
    const rs = document.getElementById('cgReset'); if (rs) rs.onclick = () => { Object.assign(CG, { inv: 100000, fin: 150000, yrs: 5 }); render(); };
    cagrPaint();
  });
  const f = (id, label, v, extra = '') => `<label class="cgf"><span>${label}</span><input id="${id}" type="number" inputmode="decimal" min="0" step="any" value="${v}" ${extra}></label>`;
  return `<a href="#/settings" class="sub">← Settings</a><h1>CAGR calculator</h1>
  <div class="cgtop"><div class="card cgform"><div class="row"><h2>Calculator</h2><button type="button" class="sm ghost" id="cgReset">Reset</button></div>
      ${f('cgInv', 'Total investment (Rs)', CG.inv)}<div class="cgtwo">${f('cgFin', 'Final value (Rs)', CG.fin)}${f('cgYrs', 'Duration (years)', CG.yrs, 'max="100"')}</div></div>
    <div class="card cgsum"><h2>Summary</h2><div id="cgSum"></div></div></div>
  <div class="cgbot" id="cgRes"></div>`;
}
