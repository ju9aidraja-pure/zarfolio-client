// SIP calculator (Settings > SIP calculator): monthly investing, a one-time lump sum, or both. Loaded after cagr.js, whose small formatters it reuses.
// FV of a monthly SIP = P x ((1+i)^n - 1) / i x (1+i), with i = annual rate / 12 and n = months (each instalment is invested at the start of its month); a lump sum grows by (1+i)^n the same way.
const SP = { mode: 'sip', sip: 10000, lump: 500000, rate: 15, yrs: 10 };
const SP_MODES = [['sip', 'SIP only'], ['lump', 'Lump sum'], ['both', 'SIP + lump sum']];
function sipCalc() {
  const m = SP.mode, P = m === 'lump' ? 0 : SP.sip, L = m === 'sip' ? 0 : SP.lump, yrs = SP.yrs, r = SP.rate / 100;
  if (!(yrs > 0) || yrs > 60 || !(r >= 0) || r > 1 || (m !== 'lump' && !(P > 0)) || (m !== 'sip' && !(L > 0))) return null;
  const n = Math.max(1, Math.round(yrs * 12)), i = r / 12, rows = []; let sipBal = 0, lumpBal = L, put = L;
  for (let k = 1; k <= n; k++) { sipBal = (sipBal + P) * (1 + i); lumpBal *= 1 + i; put += P;
    if (k % 12 === 0 || k === n) { const val = sipBal + lumpBal; rows.push({ label: (k % 12 === 0 ? k / 12 : +(k / 12).toFixed(1)) + 'Y', put, gain: val - put, val }); } }
  const last = rows.at(-1); return { rows, put: last.put, val: last.val, gain: last.gain, sipBal, lumpBal, P, L, n, mult: last.val / last.put };
}
function sipChart(c) { // each bar is the value after that year: what you put in (grey) with the earnings on top (accent)
  const W = 640, H = 250, L = 52, R = 8, T = 10, B = 26, rows = c.rows, mx0 = Math.max(...rows.map(r => r.val)), p10 = Math.pow(10, Math.floor(Math.log10(mx0 / 4))), step = p10 * ([1, 2, 2.5, 5, 10].find(m => mx0 / (p10 * m) <= 5) || 10), top = Math.ceil(mx0 / step) * step;
  const Y = v => T + (1 - v / top) * (H - T - B), bw = Math.min(46, (W - L - R) / rows.length * 0.62), X = i => L + (i + 0.5) * (W - L - R) / rows.length, ticks = []; for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v);
  const every = Math.ceil(rows.length / 12);
  return `<svg viewBox="0 0 ${W} ${H}" class="cgsvg" role="img" aria-label="Value of the investment after each year">
    ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="grid"/><text x="${L - 6}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end" class="ax">${cgShort(v)}</text>`).join('')}
    ${rows.map((r, i) => { const x = (X(i) - bw / 2).toFixed(1);
      return `<g><title>${r.label}: ${cgRs(r.val)} (invested ${cgRs(r.put)})</title><rect x="${x}" y="${Y(r.put).toFixed(1)}" width="${bw.toFixed(1)}" height="${(Y(0) - Y(r.put)).toFixed(1)}" fill="var(--mut)" opacity=".38"/><rect x="${x}" y="${Y(r.val).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, Y(r.put) - Y(r.val)).toFixed(1)}" rx="3" fill="var(--ac)"/>${i % every === 0 || i === rows.length - 1 ? `<text x="${X(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ax">${r.label}</text>` : ''}</g>`; }).join('')}</svg>
    <div class="cgkey"><span><i style="background:var(--mut);opacity:.5"></i>Amount invested</span><span><i style="background:var(--ac)"></i>Earnings</span></div>`;
}
function sipPaint() {
  const c = sipCalc(), sum = document.getElementById('spSum'), res = document.getElementById('spRes'); if (!sum || !res) return;
  if (!c) { sum.innerHTML = '<div class="empty">Enter the amounts, a return between 0% and 100%, and a duration of up to 60 years.</div>'; res.innerHTML = ''; return; }
  const row = (l, v, k = '') => `<div class="cgrow"><span>${l}</span><b class="${k}">${v}</b></div>`;
  sum.innerHTML = `<div class="cghero"><span class="lbl">Future value</span><b>${cgRs(c.val)}</b><small class="lbl">${c.mult.toFixed(2)}× what you put in</small></div>
    ${row('Total invested', cgRs(c.put))}${row('Total earnings', cgRs(c.gain), 'up')}${row('Absolute return', cgPct(c.gain / c.put, 1), 'up')}
    ${SP.mode === 'both' ? row('Lump sum grows to', cgRs(c.lumpBal)) + row('SIP grows to', cgRs(c.sipBal)) : ''}`;
  res.innerHTML = `<div class="card"><h2>Year by year</h2>${sipChart(c)}</div>
    <div class="card tcard"><div class="scroll"><table class="cgtbl"><tr><th>Year</th><th>Invested</th><th>Earnings</th><th>Value</th></tr>${c.rows.map(r => `<tr><td><b>${r.label}</b></td><td>${cgRs(r.put)}</td><td class="up">+${cgRs(r.gain)}</td><td><b>${cgRs(r.val)}</b></td></tr>`).join('')}</table></div></div>`;
}
function sipFields() { // only the amounts that the chosen mode uses
  const f = (id, label, v, extra = '') => `<label class="cgf"><span>${label}</span><input id="${id}" type="number" inputmode="decimal" min="0" step="any" value="${v}" ${extra}></label>`, m = SP.mode;
  return `${m !== 'lump' ? f('spSip', 'Monthly investment (Rs)', SP.sip) : ''}${m !== 'sip' ? f('spLump', 'Lump sum (Rs)', SP.lump) : ''}<div class="cgtwo">${f('spRate', 'Expected return (% a year)', SP.rate, 'max="100"')}${f('spYrs', 'Duration (years)', SP.yrs, 'max="60"')}</div>`;
}
function viewSip() {
  setTimeout(() => {
    document.querySelectorAll('[data-spm]').forEach(b => b.onclick = () => { SP.mode = b.dataset.spm; render(); });
    [['spSip', 'sip'], ['spLump', 'lump'], ['spRate', 'rate'], ['spYrs', 'yrs']].forEach(([id, k]) => { const el = document.getElementById(id); if (el) el.oninput = () => { SP[k] = parseFloat(el.value); sipPaint(); }; });
    const rs = document.getElementById('spReset'); if (rs) rs.onclick = () => { Object.assign(SP, { sip: 10000, lump: 500000, rate: 15, yrs: 10 }); render(); };
    sipPaint();
  });
  return `<a href="#/settings" class="sub">← Settings</a><h1>SIP calculator</h1>
  <div class="cgtop"><div class="card cgform"><div class="row"><h2>Calculator</h2><button type="button" class="sm ghost" id="spReset">Reset</button></div>
      <div class="fpills spmodes" role="group" aria-label="Investment type">${SP_MODES.map(([k, l]) => `<button type="button" class="fpill ${k === SP.mode ? 'on' : ''}" data-spm="${k}" aria-pressed="${k === SP.mode}">${l}</button>`).join('')}</div>
      <div style="height:12px"></div>${sipFields()}</div>
    <div class="card cgsum"><h2>Summary</h2><div id="spSum"></div></div></div>
  <div class="cgbot" id="spRes"></div>`;
}
