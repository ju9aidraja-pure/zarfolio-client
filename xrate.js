// X-rate calculator (Settings > X-rate calculator): the theoretical price a share opens at on its ex-date, after a cash dividend and / or bonus shares.
// X-rate = (price - cash dividend per share) / (1 + bonus%). The cash dividend per share is dividend% x face value / 100. Loaded after sip.js; uses app.js helpers (stock, STOCKS, num, esc) at call time.
const XR = { sym: '', price: '', face: 10, div: 20, bonus: 10 };
const xrRs = v => (v < 0 ? '−' : '') + 'Rs ' + Math.abs(v).toLocaleString('en-PK', { maximumFractionDigits: 2 });
function xrateCalc() {
  const p = +XR.price, f = +XR.face, d = +XR.div || 0, b = +XR.bonus || 0;
  if (!(p > 0) || !(f > 0) || d < 0 || b < 0) return null;
  const divRs = d * f / 100, afterDiv = p - divRs, afterBonus = p / (1 + b / 100), x = afterDiv / (1 + b / 100);
  if (afterDiv <= 0) return null;
  return { divRs, afterDiv, afterBonus, x, drop: p - x, dropPct: (p - x) / p * 100 };
}
function xratePaint() {
  const c = xrateCalc(), box = document.getElementById('xrSum'); if (!box) return;
  const st = XR.sym ? stock(XR.sym) : null, row = (l, v, k = '') => `<div class="cgrow"><span>${l}</span><b class="${k}">${v}</b></div>`;
  if (!c) { box.innerHTML = '<div class="empty">Enter a price above zero, the face value, and the dividend and bonus percentages. The dividend must be smaller than the price.</div>'; return; }
  box.innerHTML = `<div class="cghero"><span class="lbl">X-rate</span><b>${xrRs(c.x)}</b><small class="lbl"><span class="${c.drop > 0 ? 'dn' : ''}">−${xrRs(c.drop).replace('Rs ', 'Rs ')} (${c.dropPct.toFixed(2)}%)</span></small></div>
    ${row('Company', st && st.n ? esc(st.n) : '—')}${row('Current price', st && st.p > 0 ? xrRs(st.p) : '—')}${row('Entering price', xrRs(+XR.price))}${row('Face value', xrRs(+XR.face))}
    ${row('Dividend per share', xrRs(c.divRs) + ` <small class="lbl">(${+XR.div || 0}%)</small>`)}${row('Bonus', `${+XR.bonus || 0} for every 100 held`)}${row('Price after dividend', xrRs(c.afterDiv))}${row('Price after bonus', xrRs(c.afterBonus))}`;
}
async function xrateFromAnnouncement() { // the most recent dividend and bonus the exchange announced for the chosen company
  const msg = document.getElementById('xrMsg'); if (!XR.sym) { if (msg) msg.textContent = 'Choose a company first.'; return; }
  if (msg) msg.textContent = 'Looking…';
  try { const a = await (await fetch('/api/actions/' + encodeURIComponent(XR.sym))).json(), e = (Array.isArray(a) ? a : []).find(x => (x.dividends && x.dividends.length) || x.bonus > 0);
    if (!e) { if (msg) msg.textContent = 'No dividend or bonus announcement found for ' + XR.sym + '.'; return; }
    XR.div = (e.dividends || []).reduce((t, d) => t + (d.pct || 0), 0); XR.bonus = +e.bonus || 0; if (msg) msg.textContent = 'Filled from the announcement of ' + dstr(e.date) + '.';
    const set = (id, v) => { const i = document.getElementById(id); if (i) i.value = v; }; set('xrDiv', XR.div); set('xrBonus', XR.bonus); xratePaint();
  } catch (x) { if (msg) msg.textContent = 'Could not load announcements.'; }
}
function viewXrate() {
  setTimeout(() => {
    const co = document.getElementById('xrCo'), pick = () => { const v = (co.value || '').trim().toUpperCase(), s = STOCKS.find(x => x.s === v); if (!s) return; XR.sym = s.s; if (s.p > 0) { XR.price = s.p; const i = document.getElementById('xrPrice'); if (i) i.value = s.p; } xratePaint(); };
    if (co) co.onchange = pick;
    [['xrPrice', 'price'], ['xrFace', 'face'], ['xrDiv', 'div'], ['xrBonus', 'bonus']].forEach(([id, k]) => { const el = document.getElementById(id); if (el) el.oninput = () => { XR[k] = el.value === '' ? '' : parseFloat(el.value); xratePaint(); }; });
    const ann = document.getElementById('xrAnn'); if (ann) ann.onclick = xrateFromAnnouncement;
    const rs = document.getElementById('xrReset'); if (rs) rs.onclick = () => { Object.assign(XR, { sym: '', price: '', face: 10, div: 20, bonus: 10 }); render(); };
    xratePaint();
  });
  const f = (id, label, v, extra = '') => `<label class="cgf"><span>${label}</span><input id="${id}" type="number" inputmode="decimal" min="0" step="any" value="${v}" ${extra}></label>`;
  return `<a href="#/settings" class="sub">← Settings</a><h1>X-rate calculator</h1>
  <div class="cgtop"><div class="card cgform"><div class="row"><h2>Calculator</h2><button type="button" class="sm ghost" id="xrReset">Reset</button></div>
      <label class="cgf"><span>Company symbol</span><input id="xrCo" list="symList" autocomplete="off" spellcheck="false" placeholder="Search a symbol, e.g. ABL" value="${esc(XR.sym)}"></label>
      ${f('xrPrice', 'Entering price (Rs)', XR.price)}
      <div class="cgtwo">${f('xrFace', 'Face value (Rs)', XR.face)}${f('xrDiv', 'Dividend %', XR.div)}</div>
      ${f('xrBonus', 'Bonus % (shares per 100 held)', XR.bonus)}
      <div class="row" style="justify-content:flex-start;gap:10px"><button type="button" class="sm ghost" id="xrAnn">Use the latest announcement</button><span class="lbl" id="xrMsg"></span></div></div>
    <div class="card cgsum"><h2>Summary</h2><div id="xrSum"></div></div></div>`;
}
