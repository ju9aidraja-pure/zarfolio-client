// ---------- Analytics: concentric allocation rings and animated cards ----------
// Three rings (outer: stocks, middle: sectors, inner: asset classes), a legend that follows the ring you pick, slices that react to hover, tap and keys,
// and a draw-in animation. Colours come from the active theme (DIVPAL is recoloured per theme), so every theme looks native.
const RG = { R: [86, 64, 42], W: 17, GAP: 3 };
const rgRings = pf => {
  const st = stats(pf), hs = st.hs, cash = pf.cash > 0 ? pf.cash : 0, group = (keyOf, subOf) => { const by = new Map(); hs.forEach(h => { const k = keyOf(h), o = by.get(k) || { n: k, v: 0, sub: subOf ? subOf(h) : '' }; o.v += h.value; by.set(k, o); }); return [...by.values()]; };
  const finish = (arr, fixed) => { arr = arr.filter(p => p.v > 0).sort((a, b) => b.v - a.v); if (arr.length > 13) { const rest = arr.slice(12); arr = arr.slice(0, 12); arr.push({ n: 'Others (' + rest.length + ')', v: rest.reduce((a, p) => a + p.v, 0) }); }
    if (cash) arr.push({ n: 'Cash', v: cash, cash: true }); arr.forEach((p, i) => { p.col = p.cash ? 'var(--mut)' : fixed ? fixed[p.n] || DIVPAL[i % DIVPAL.length] : DIVPAL[i % DIVPAL.length]; }); return arr; };
  const classes = group(h => h.st.metal ? 'Commodities' : h.st.fund ? 'Mutual Funds' : 'Stocks');
  return [{ id: 'stock', title: 'Stocks', parts: finish(hs.map(h => ({ n: h.sym, v: h.value, sub: h.st.sec || '' }))) },
    { id: 'sector', title: 'Sectors', parts: finish(group(h => h.st.sec || 'Other')) },
    { id: 'class', title: 'Asset classes', parts: finish(classes, { Stocks: DIVPAL[0], Commodities: DIVPAL[3] }) }];
};
const rgTotal = ring => ring.parts.reduce((a, p) => a + p.v, 0) || 1;
function rgSvg(rings) {
  return `<svg viewBox="0 0 200 200" class="rgsvg" role="group" aria-label="Allocation rings: stocks outside, sectors in the middle, asset classes inside">${rings.map((rg, ri) => { const R = RG.R[ri], C = 2 * Math.PI * R, tot = rgTotal(rg); let off = 0;
    return `<circle cx="100" cy="100" r="${R}" fill="none" stroke="var(--line)" stroke-width="${RG.W}" opacity=".5"/>` + rg.parts.map((p, i) => { const len = p.v / tot * C, d = Math.max(0.6, len - (rg.parts.length > 1 ? RG.GAP : 0)), el = `<circle class="rg-seg" data-r="${ri}" data-i="${i}" tabindex="0" cx="100" cy="100" r="${R}" fill="none" stroke="${p.col}" stroke-width="${RG.W}" stroke-dasharray="0 ${C.toFixed(2)}" data-da="${d.toFixed(2)} ${(C - d).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 100 100)" style="--d:${(ri * 0.16 + i * 0.03).toFixed(2)}s" aria-label="${esc(p.n)}, ${(p.v / tot * 100).toFixed(1)} percent"/>`; off += len; return el; }).join(''); }).join('')}</svg>`;
}
function diversificationTab(rep, pf) {
  const rings = rgRings(pf), mi = Math.max(0, ['stock', 'sector'].indexOf(divBy)), cur = rings[mi], tot = rgTotal(cur), mx = Math.max(...cur.parts.map(p => p.v), 1);
  if (!cur.parts.length) return '<div class="card divcard"><div class="empty">No holdings.</div></div>';
  const chips = rings.filter(r => r.id !== 'class').map(r => `<button type="button" data-dvby="${r.id}" class="${r.id === (divBy || 'stock') ? 'on' : ''}">${r.title}<span>${r.parts.length}</span></button>`).join('');
  return `<div class="card divcard rgcard" data-mi="${mi}"><div class="anhd rgh"><b>Diversification</b><small></small></div>
    <div class="seg rgseg" role="group" aria-label="Show list for">${chips}</div>
    <div class="rggrid"><div class="rgwrap"><div class="rgbox">${rgSvg(rings)}<div class="rgc" aria-live="polite"><small class="rgc-l">Total</small><b class="rgc-v">${big(tot)}</b><span class="rgc-s">${cur.parts.length} ${['holdings', 'sectors', 'asset classes'][mi]}</span></div></div></div>
    <div class="rglist" role="list">${cur.parts.map((p, i) => `<div class="rgrow" role="listitem" tabindex="0" data-i="${i}">${mi === 0 && !p.cash && !p.n.startsWith('Others (') ? avatar(p.n) : `<span class="dot" style="background:${p.col}"></span>`}<span class="rgn"><b>${esc(p.n)}</b>${p.sub ? `<small>${esc(p.sub)}</small>` : ''}</span><span class="rgb"><i style="width:${(p.v / mx * 100).toFixed(1)}%;background:${p.col}"></i></span><span class="rgv">${fmt(p.v)}</span><b class="rgp">${(p.v / tot * 100).toFixed(1)}%</b></div>`).join('')}</div></div></div>`;
}
function bindRings(host) {
  const card = host.querySelector('.rgcard'); if (!card) return; const pf = getPf(host.dataset.pf); if (!pf) return;
  const rings = rgRings(pf), mi = +card.dataset.mi, svg = card.querySelector('.rgsvg'), segs = [...svg.querySelectorAll('.rg-seg')], rows = [...card.querySelectorAll('.rgrow')];
  const L = card.querySelector('.rgc-l'), V = card.querySelector('.rgc-v'), S = card.querySelector('.rgc-s'), tot0 = rgTotal(rings[mi]), v0 = V.innerHTML, s0 = S.textContent;
  const pick = (ri, i) => { const rg = rings[ri], p = rg.parts[i]; if (!p) return; svg.classList.add('has-sel');
    segs.forEach(s => s.classList.toggle('on', +s.dataset.r === ri && +s.dataset.i === i)); rows.forEach((r, k) => r.classList.toggle('on', ri === mi && k === i));
    L.textContent = p.n; V.textContent = (p.v / rgTotal(rg) * 100).toFixed(1) + '%'; S.textContent = fmt(p.v); card.classList.add('rg-sel'); };
  const clear = () => { svg.classList.remove('has-sel'); segs.forEach(s => s.classList.remove('on')); rows.forEach(r => r.classList.remove('on')); L.textContent = 'Total'; V.innerHTML = v0; S.textContent = s0; card.classList.remove('rg-sel'); };
  segs.forEach(s => { const go = () => pick(+s.dataset.r, +s.dataset.i); s.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') go(); }); s.addEventListener('pointerdown', go); s.addEventListener('focus', go); s.addEventListener('blur', clear); });
  svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') clear(); });
  rows.forEach((r, k) => { const go = () => pick(mi, k); r.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') go(); }); r.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') clear(); }); r.addEventListener('click', go); r.addEventListener('focus', go); r.addEventListener('blur', clear); });
  document.addEventListener('pointerdown', function off(e) { if (!card.isConnected) return document.removeEventListener('pointerdown', off); if (!e.target.closest('.rgcard')) clear(); });
  card.querySelectorAll('[data-dvby]').forEach(b => b.onclick = () => { divBy = b.dataset.dvby; const c = healthCache[host.dataset.pf]; if (c) { host.innerHTML = renderHealth(c.rep, pf); bindHealth(); } });
  // draw-in: slices grow from zero, outer ring last; skipped when the user prefers reduced motion
  const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  requestAnimationFrame(() => requestAnimationFrame(() => segs.forEach(s => { if (still) s.style.transition = 'none'; s.setAttribute('stroke-dasharray', s.dataset.da); })));
}
// cards rise in, bars grow and figures count up, once each time a tab opens (not on every redraw)
let anMotionKey = '';
function anMotion(host) {
  const key = (host.dataset.pf || '') + '|' + (typeof anTab !== 'undefined' ? anTab : ''); if (key === anMotionKey) return; anMotionKey = key;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  host.classList.add('an-anim'); [...host.querySelectorAll('.card')].slice(0, 12).forEach((c, i) => c.style.setProperty('--ad', (i * 0.05).toFixed(2) + 's'));
  host.querySelectorAll('.mt-v, .kval').forEach(el => { if (el.children.length || /⁣/.test(el.textContent)) return; const m = el.textContent.trim().match(/^(−?)(Rs\s)?([\d,]*\.?\d+)(.*)$/); if (!m) return; const to = parseFloat(m[3].replace(/,/g, '')), dec = (m[3].split('.')[1] || '').length, t0 = performance.now();
    const tick = t => { const k = Math.min(1, (t - t0) / 700), e = 1 - Math.pow(1 - k, 3), v = to * e; el.textContent = m[1] + (m[2] || '') + (dec ? v.toFixed(dec) : Math.round(v).toLocaleString('en-US')) + m[4]; if (k < 1) requestAnimationFrame(tick); else el.textContent = m[1] + (m[2] || '') + m[3] + m[4]; }; requestAnimationFrame(tick); });
  setTimeout(() => host.classList.remove('an-anim'), 1400);
}
