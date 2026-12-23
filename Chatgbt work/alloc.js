// Interactive asset allocation donut for the dashboard: draws in, pops a slice on hover or focus, shows its details in the centre,
// click pins a slice, and the view can be grouped by sector or by stock. Loaded before app.js; uses app.js helpers at call time.

let allocBy = 'sector', allocPin = -1;
const ALLOC_COLORS = ['#1fbf8a', '#4c8dff', '#a78bfa', '#f5b942', '#ff7a59', '#2dd4bf', '#f472b6', '#94a3b8', '#38bdf8', '#fb923c', '#84cc16', '#e879f9'];

function allocParts(pf, mode) {
  const hs = stats(pf).hs; let parts;
  if (mode === 'stock') {
    const sorted = [...hs].sort((a, b) => b.value - a.value); parts = sorted.map(h => ({ n: h.sym, full: h.st.n, v: h.value, sym: h.sym, qty: h.qty, sub: `${h.qty.toLocaleString()} shares`, day: h.st.pc ? (h.st.p - h.st.pc) / h.st.pc * 100 : null }));
    const rest = []; if (rest.length) parts.push({ n: 'Other holdings', v: rest.reduce((s, h) => s + h.value, 0), count: rest.length, qty: rest.reduce((q, h) => q + h.qty, 0), day: (() => { const v = rest.reduce((x, h) => x + h.value, 0), d = rest.reduce((x, h) => x + h.day, 0); return v - d > 0 ? d / (v - d) * 100 : null; })(), sub: `${rest.length} more stock${rest.length === 1 ? '' : 's'}: ${rest.slice(0, 4).map(h => h.sym).join(', ')}${rest.length > 4 ? '…' : ''}` });
  } else {
    const by = {}; hs.forEach(h => { const k = h.st.sec || 'Other'; const o = (by[k] = by[k] || { v: 0, d: 0, syms: [] }); o.v += h.value; o.d += h.day; o.syms.push(h.sym); });
    const dayPct = (v, d) => v - d > 0 ? d / (v - d) * 100 : null;
    const arr = Object.entries(by).sort((a, b) => b[1].v - a[1].v); parts = arr.map(([n, o]) => ({ n, v: o.v, count: o.syms.length, day: dayPct(o.v, o.d), sub: o.syms.slice(0, 4).join(', ') + (o.syms.length > 4 ? ` +${o.syms.length - 4}` : '') }));
    const rest = []; if (rest.length) parts.push({ n: 'Other sectors', v: rest.reduce((s, [, o]) => s + o.v, 0), count: rest.reduce((c, [, o]) => c + o.syms.length, 0), day: dayPct(rest.reduce((x, [, o]) => x + o.v, 0), rest.reduce((x, [, o]) => x + o.d, 0)), sub: `${rest.length} more sector${rest.length === 1 ? '' : 's'}` });
  }
  if (pf.cash > 0) parts.push({ n: 'Cash', v: pf.cash, sub: 'available balance' });
  return parts;
}
const allocColor = (i, n) => n === 'Cash' ? '#7cc7e8' : i < ALLOC_COLORS.length ? ALLOC_COLORS[i] : `hsl(${Math.round((i * 137.5) % 360)} 62% 55%)`; // every holding gets its own colour
const rsShort = v => (v < 0 ? '−' : '') + 'Rs ' + (Math.abs(v) >= 1e6 ? bigMark((Math.abs(v) / 1e6).toFixed(2) + 'M', Math.abs(v).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })) : Math.abs(v) >= 1e3 ? Math.round(Math.abs(v)).toLocaleString('en-PK') : Math.abs(v).toFixed(0));

function allocCard(pf, shPct) {
  const parts = allocParts(pf, allocBy), total = parts.reduce((s, p) => s + p.v, 0) || 1, R = 70, C = 2 * Math.PI * R; let cum = 0;
  const circles = parts.map((p, i) => { const len = p.v / total * C, gap = parts.length > 1 ? Math.min(3, len * 0.3) : 0, el = `<circle class="aslice" data-i="${i}" cx="100" cy="100" r="${R}" fill="none" stroke="${allocColor(i, p.n)}" stroke-width="26" data-len="${(len - gap).toFixed(2)}" data-off="${(-cum).toFixed(2)}" stroke-dasharray="0 ${C.toFixed(2)}" stroke-dashoffset="${(-cum).toFixed(2)}" transform="rotate(-90 100 100)" style="--c:${allocColor(i, p.n)}"><title>${esc(p.n)} ${(p.v / total * 100).toFixed(1)}%</title></circle>`; cum += len; return el; }).join('');
  const rows = parts.map((p, i) => `<button type="button" class="lrow alr" data-i="${i}" aria-pressed="false"><span class="dot" style="background:${allocColor(i, p.n)}"></span><span class="lname" title="${esc(p.full || p.n)}">${esc(p.n)}${p.full ? `<small>${esc(p.full.replace(/ (Limited|Ltd.?|Company|Corporation)\b.*$/i, ''))}</small>` : ''}</span><b>${(p.v / total * 100).toFixed(1)}%</b></button>`).join('');
  return `<div class="card allocard" id="allocCard"><div class="row wrap"><b>Asset Allocation</b><span class="chip" title="Share of your portfolio value held in Shariah-compliant stocks (members of the KMI All Shares index)">${shBadge({ shariah: true })} ${shPct.toFixed(0)}% Shariah-compliant</span></div>
    <div class="pill" style="margin-top:10px" role="group" aria-label="Group the allocation by"><button type="button" data-allocby="sector" class="${allocBy === 'sector' ? 'on' : ''}">By sector</button><button type="button" data-allocby="stock" class="${allocBy === 'stock' ? 'on' : ''}">By stock</button></div>
    ${parts.length ? `<div class="allocwrap"><div class="allocleft"><div class="allochead" id="allocHead" aria-live="polite"></div><div class="donutbox alivebox" id="allocBox" data-total="${total}"><svg viewBox="0 0 200 200" class="donut alive" role="img" aria-label="Asset allocation donut chart"><circle cx="100" cy="100" r="${R}" fill="none" stroke="var(--line)" stroke-width="26" opacity=".35"/>${circles}</svg><div class="dcenter" id="allocCenter"></div></div><div class="allocfoot" id="allocFoot" aria-live="polite"></div></div><div class="legend${parts.length > 10 && allocBy === 'stock' ? ' two' : ''}" id="allocLegend">${rows}</div></div>` : '<div class="empty">No holdings to chart yet.</div>'}</div>`;
}

function bindAlloc(pf) {
  const card = $('#allocCard'); if (!card) return;
  card.querySelectorAll('[data-allocby]').forEach(b => b.onclick = () => { allocBy = b.dataset.allocby; allocPin = -1; const sh = stats(pf), v = sh.value ? sh.hs.filter(h => h.st.shariah || h.st.metal).reduce((x, h) => x + h.value, 0) / sh.value * 100 : 0; card.outerHTML = allocCard(pf, v); bindAlloc(pf); });
  const box = $('#allocBox'); if (!box) return; const parts = allocParts(pf, allocBy), total = parts.reduce((s, p) => s + p.v, 0) || 1, svg = box.querySelector('svg'), center = $('#allocCenter'), slices = [...svg.querySelectorAll('.aslice')], rows = [...card.querySelectorAll('.alr')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const head = $('#allocHead'), foot = $('#allocFoot');
  const dflt = () => { center.innerHTML = `<div class="lbl">Total</div><b class="acbig">${big(total)}</b>`; head.innerHTML = `<div class="ar1 lbl">${isM() ? 'Tap a slice' : 'Hover or tap a slice'}</div><div class="ar2 lbl">${parts.length} ${allocBy === 'stock' ? 'holdings' : 'groups'}</div><div class="ar3">&nbsp;</div><div class="ar4 lbl">${rsShort(total)} in total</div>`; foot.innerHTML = ''; };
  const show = i => { const p = parts[i], c = allocColor(i, p.n), stock = allocBy === 'stock';
    const r2 = stock ? esc(p.full || p.sub || '') : esc(p.sub || ''), cnt = stock ? (p.qty != null ? `<b>${p.qty.toLocaleString()}</b> share${p.qty === 1 ? '' : 's'}` : '') : (p.count ? `<b>${p.count}</b> stock${p.count === 1 ? '' : 's'}` : '');
    head.innerHTML = `<div class="ar1" style="color:${c}"><i style="background:${c}"></i>${esc(p.n)}</div><div class="ar2 lbl">${r2 || '&nbsp;'}</div><div class="ar3">${cnt ? cnt + ' · ' : ''}<b class="acpct">${(p.v / total * 100).toFixed(1)}%</b></div><div class="ar4"><b>${rsShort(p.v)}</b>${p.day != null ? ` · <span class="${cls(p.day)}">${arrow(p.day)} ${pct(p.day)}</span>` : ''}</div>`; foot.innerHTML = ''; };
  const mark = i => { svg.classList.toggle('dimmed', i >= 0); slices.forEach((s, k) => s.classList.toggle('on', k === i)); rows.forEach((r, k) => { r.classList.toggle('on', k === i); r.classList.toggle('dim', i >= 0 && k !== i); }); };
  const focusOn = i => { mark(i); show(i); }, release = () => { if (allocPin >= 0) focusOn(allocPin); else { mark(-1); dflt(); } };
  [...slices, ...rows].forEach(el => { const i = +el.dataset.i; el.addEventListener('mouseenter', () => focusOn(i)); el.addEventListener('mouseleave', release); el.addEventListener('focus', () => focusOn(i));
    el.addEventListener('blur', release); el.addEventListener('click', () => { allocPin = allocPin === i ? -1 : i; rows.forEach((r, k) => r.setAttribute('aria-pressed', k === allocPin)); release(); }); });
  slices.forEach(s => { s.setAttribute('tabindex', '0'); s.setAttribute('role', 'button'); s.setAttribute('aria-label', `${parts[+s.dataset.i].n} ${(parts[+s.dataset.i].v / total * 100).toFixed(1)} percent`); });
  dflt(); if (allocPin >= 0 && allocPin < parts.length) focusOn(allocPin); else allocPin = -1;
  // draw-in: every slice grows from zero in turn, and the centre total counts up
  const circ = 2 * Math.PI * 70; slices.forEach((s, i) => { const len = +s.dataset.len; if (reduce) { s.setAttribute('stroke-dasharray', `${len} ${circ}`); return; } s.style.transition = `stroke-dasharray .7s cubic-bezier(.2,.8,.2,1) ${i * 70}ms, stroke-width .22s, opacity .22s, filter .22s`; requestAnimationFrame(() => requestAnimationFrame(() => s.setAttribute('stroke-dasharray', `${len} ${circ}`))); });
  if (!reduce) { const big0 = center.querySelector('.acbig'), t0 = performance.now(); const tick = now => { const k = Math.min(1, (now - t0) / 700); if (center.querySelector('.acbig') === big0 && big0 && allocPin < 0) big0.textContent = big(total * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(tick); else if (big0 && allocPin < 0) big0.textContent = big(total); }; requestAnimationFrame(tick); }
}

// ---------- one stock's exact slice of its portfolio, cut out of the pie (holding page and company page) ----------
function pieCutCard(pf, sym) {
  const hs = [...stats(pf).hs].sort((a, b) => b.value - a.value), me = hs.find(h => h.sym === sym); if (!me) return '';
  let parts = hs.map(h => ({ n: h.sym, v: h.value, name: h.st.n })); if (pf.cash > 0) parts.push({ n: 'Cash', v: pf.cash, name: 'Cash balance' });
  const total = parts.reduce((s, p) => s + p.v, 0) || 1, keep = parts.filter(p => p.n === sym || p.v / total >= 0.025), rest = parts.filter(p => !keep.includes(p));
  if (rest.length) keep.push({ n: 'Others', v: rest.reduce((s, p) => s + p.v, 0), name: `${rest.length} smaller slice${rest.length === 1 ? '' : 's'}` }); parts = keep;
  const RAD = Math.PI / 180, cx = 120, cy = 128, R = 78, E = 16; let acc = 0; const ang = parts.map(p => { const a0 = acc, a1 = acc + p.v / total * 360; acc = a1; return [a0, a1]; });
  const si = parts.findIndex(p => p.n === sym), rot = -90 - (ang[si][0] + ang[si][1]) / 2, pt = (a, r) => [cx + Math.cos((a + rot) * RAD) * r, cy + Math.sin((a + rot) * RAD) * r];
  const path = ([a0, a1]) => { const [x0, y0] = pt(a0, R), [x1, y1] = pt(a1, R); return parts.length === 1 ? `M${cx - R} ${cy}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0Z` : `M${cx} ${cy}L${x0.toFixed(2)} ${y0.toFixed(2)}A${R} ${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}Z`; };
  const others = parts.filter(p => p.n !== sym && p.n !== 'Cash' && p.n !== 'Others').length; let k = 0;
  const wedges = parts.map((p, i) => { const sel = i === si, pctv = p.v / total * 100; let fill;
    if (sel) fill = COL.port; else if (p.n === 'Cash') fill = '#7cc7e8'; else if (p.n === 'Others') fill = '#cbd5e1'; else { fill = `hsl(214 ${52 - k * 2}% ${Math.min(82, 46 + k * (30 / Math.max(1, others)))}%)`; k++; }
    return `<path class="pwedge ${sel ? 'sel' : ''}" d="${path(ang[i])}" fill="${fill}" stroke="var(--card)" stroke-width="1.6" ${sel ? 'style="--dx:0px;--dy:' + (-E) + 'px"' : ''}><title>${esc(p.n)} · ${pctv.toFixed(1)}% · ${fmt(p.v)}</title></path>`; }).join('');
  const [lx, ly] = pt((ang[si][0] + ang[si][1]) / 2, R + E + 15), pctMe = me.value / total * 100, rank = hs.findIndex(h => h.sym === sym) + 1, avg = 100 / (hs.length || 1);
  return `<div class="card pcut"><div class="row wrap"><b>Share of portfolio</b><span class="lbl">${esc(pf.name)}</span></div>
    <div class="pcutwrap"><svg viewBox="0 0 240 250" class="pcutsvg" role="img" aria-label="${esc(sym)} is ${pctMe.toFixed(1)} percent of ${esc(pf.name)}">${wedges}<text class="pcutlbl" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="middle">${esc(sym)} ${pctMe.toFixed(1)}%</text></svg>
    <div class="pcutinfo"><div class="lbl">${esc(sym)} is</div><div class="pcutbig">${pctMe.toFixed(1)}%</div><div class="lbl">of this portfolio's value</div>
      <div class="pcutlines"><div><span>Value</span><b>${fmt(me.value)}</b></div><div><span>Rank</span><b>#${rank} of ${hs.length}</b></div><div><span>Largest</span><b>${esc(hs[0].sym)} ${(hs[0].value / total * 100).toFixed(1)}%</b></div></div></div></div></div>`;
}
function positionCard(sym) { const pf = [getPf(S.home), ...S.portfolios].find(p => p && stats(p).hs.some(h => h.sym === sym)); return pf ? pieCutCard(pf, sym) : ''; }

// ---------- dashboard: the portfolios list under the performance chart, same width as that card ----------
function portfoliosCard() {
  const cell = (a, p) => `<div class="pfc ${cls(a)}"><b>${arrow(a)} ${fmt(Math.abs(a))}</b><small>${pct(p)}</small></div>`;
  const rows = S.portfolios.map(p => { const s = stats(p); return `<a class="pfrow" href="#/portfolio/${p.id}"><div class="pfname"><b>${esc(p.name)}</b> ${pfKind(p)}<span class="lbl">${s.hs.length} holding${s.hs.length === 1 ? '' : 's'}</span></div><div class="pfval">${fmt(s.value)}</div><div class="pfcol" data-l="Today">${cell(s.day, s.dayPct)}</div><div class="pfcol" data-l="All-time">${cell(s.pnl, s.pnlPct)}</div></a>`; }).join('');
  return `<div class="card pfpanel"><div class="row"><b>Portfolios</b><a class="sm-link" href="#/create">+ Create</a></div><div class="pfhead"><span>Portfolio</span><span>Value</span><span>Today</span><span>All-time</span></div><div class="pflist">${rows || '<div class="empty">No portfolios yet.</div>'}</div></div>`;
}

// small "share of portfolio" panel for the line of range panels on a stock page
function shareMini(sym) {
  const pf = [getPf(S.home), ...S.portfolios].find(p => p && p.kind !== 'metals' && stats(p).hs.some(h => h.sym === sym)); if (!pf) return '';
  const st = stats(pf), me = st.hs.find(h => h.sym === sym), tot = st.value + (pf.cash > 0 ? pf.cash : 0) || 1, share = me.value / tot * 100, C = 2 * Math.PI * 15, d = Math.max(1, Math.min(100, share)) / 100 * C;
  return `<div class="card shmini" title="${esc(sym)} is ${share.toFixed(1)}% of ${esc(pf.name)}"><div class="lbl">Share of portfolio</div><div class="shm-b"><svg viewBox="0 0 40 40" width="42" height="42" aria-hidden="true"><circle cx="20" cy="20" r="15" fill="none" stroke="var(--line)" stroke-width="6"/><circle cx="20" cy="20" r="15" fill="none" stroke="${COL.port}" stroke-width="6" stroke-dasharray="${d.toFixed(2)} ${(C - d).toFixed(2)}" transform="rotate(-90 20 20)"/></svg><div class="shm-t"><b>${share.toFixed(1)}%</b><small>Rs ${big(me.value)} · ${esc(pf.name)}</small></div></div></div>`;
}
