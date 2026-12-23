// Analytics > Diversification donut, drawn as two rings the way allocation charts in annual reports are: the inner ring is your sectors (solid colour, name inside),
// the outer ring is the stocks of each sector (a lighter shade of the sector colour, percentage inside), and the small slices get a label outside on a leader line.
// Replaces rgSvg from anmotion.js; the hover, tap and list behaviour (bindRings) is unchanged because the slices keep the same classes and data-r / data-i.
// ring 0 = stocks, ring 1 = sectors (as built by rgRings); the asset-class list stays available from the chips above the chart.
function rgSvg(rings) {
  const stocks = rings[0].parts, sectors = rings[1].parts, mob = typeof isM === 'function' && isM(), TAU = Math.PI * 2;
  const G = mob ? { W: 380, H: 290, a: 46, b: 74, c: 77, d: 104, lab: 9.5, inn: 8.5, pct: 8.5, gap: 13 } : { W: 560, H: 440, a: 80, b: 122, c: 126, d: 168, lab: 11, inn: 10.5, pct: 10, gap: 16 };
  const SB = mob ? 22 : 26, HT = G.H + SB, cx = G.W / 2, cy = SB + G.H / 2, tot = stocks.reduce((a, p) => a + p.v, 0) || 1, f = n => (+n).toFixed(1);
  const secIdx = new Map(sectors.map((s, i) => [s.n, i])), secOf = p => p.cash ? (secIdx.has('Cash') ? secIdx.get('Cash') : sectors.length) : secIdx.has(p.sub || '') ? secIdx.get(p.sub) : sectors.length;
  stocks.forEach(p => { const s = sectors[secOf(p)]; if (s) p.col = s.col; }); // the list dots next to the chart follow the sector colour
  const pt = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const arc = (r0, r1, a0, a1) => { if (a1 - a0 > TAU - 0.002) a1 = a0 + TAU - 0.002; const lg = a1 - a0 > Math.PI ? 1 : 0, [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0); return `M${f(x0)} ${f(y0)}A${r1} ${r1} 0 ${lg} 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${r0} ${r0} 0 ${lg} 0 ${f(x3)} ${f(y3)}Z`; };
  const tint = c => `color-mix(in srgb, ${c} 42%, var(--card))`, ink = c => `color-mix(in srgb, ${c} 60%, var(--tx))`, cut = (s, n) => s.length > n ? s.slice(0, Math.max(2, n - 1)) + '…' : s;
  let a = -Math.PI / 2;
  const inner = sectors.map((s, i) => { const a0 = a, a1 = a + s.v / tot * TAU; a = a1; return { s, i, a0, a1, m: (a0 + a1) / 2 }; });
  const order = stocks.map((p, i) => ({ p, i, g: secOf(p) })).sort((x, y) => x.g - y.g || y.p.v - x.p.v); a = -Math.PI / 2;
  const outer = order.map(o => { const a0 = a, a1 = a + o.p.v / tot * TAU; a = a1; return { ...o, a0, a1, m: (a0 + a1) / 2, col: (sectors[o.g] || { col: 'var(--mut)' }).col }; });
  const pc = v => (v / tot * 100).toFixed(v / tot < 0.095 ? 1 : 1);
  let svg = '', lab = '', ban = '', out = [];
  inner.forEach((o, k) => { svg += `<path class="rg-seg" data-r="1" data-i="${o.i}" tabindex="0" d="${arc(G.a, G.b, o.a0, o.a1)}" fill="${o.s.col}" stroke="var(--card)" stroke-width="2" style="--d:${(k * 0.04).toFixed(2)}s" aria-label="${esc(o.s.n)}, ${pc(o.s.v)} percent"/>`;
    const text = `${o.s.n} · ${pc(o.s.v)}%`, fs = mob ? 9 : 10, bw = Math.ceil(text.length * fs * 0.6 + 14), bh = mob ? 17 : 19, bx = Math.max(2, Math.min(G.W - 2 - bw, cx - bw / 2)), by = 2;
    ban += `<g class="rg-sb" data-i="${o.i}"><rect x="${f(bx)}" y="${by}" width="${bw}" height="${bh}" rx="6" fill="var(--tx)"/><text x="${f(bx + bw / 2)}" y="${f(by + bh / 2 + 0.5)}" text-anchor="middle" dominant-baseline="middle" font-size="${fs}" font-weight="700" fill="var(--card)">${esc(text)}</g>`; } );
  outer.forEach((o, k) => { svg += `<path class="rg-seg" data-r="0" data-i="${o.i}" tabindex="0" d="${arc(G.c, G.d, o.a0, o.a1)}" fill="${tint(o.col)}" stroke="var(--card)" stroke-width="2" style="--d:${(0.15 + k * 0.03).toFixed(2)}s" aria-label="${esc(o.p.n)}, ${pc(o.p.v)} percent"/>`;
    
    out.push(o); });
  // labels for the small slices, outside the ring on a leader line; pushed apart so they never overlap
  const side = s => out.filter(o => (Math.cos(o.m) >= 0 ? 1 : -1) === s).map(o => { const [x1, y1] = pt(G.d + 2, o.m), [ex, ey] = pt(G.d + 12, o.m); return { o, x1, y1, ex, ey, y: ey }; }).sort((p, q) => p.y - q.y);
  [1, -1].forEach(s => { const L = side(s); L.forEach((l, i) => { if (i && l.y < L[i - 1].y + G.gap) l.y = L[i - 1].y + G.gap; }); for (let i = L.length - 1; i >= 0; i--) { const max = HT - 8 - (L.length - 1 - i) * G.gap; if (L[i].y > max) L[i].y = max; if (L[i].y < SB + 10 + i * G.gap) L[i].y = SB + 10 + i * G.gap; }
    L.forEach(l => { const tx = cx + s * (G.d + (mob ? 22 : 30)), col = l.o.col; lab += `<g class="rg-ol"><polyline points="${f(l.x1)},${f(l.y1)} ${f(l.ex)},${f(l.ey)} ${f(tx - s * 4)},${f(l.y)}" fill="none" stroke="${col}" stroke-width="1" opacity=".75"/><circle cx="${f(l.x1)}" cy="${f(l.y1)}" r="2.4" fill="${col}"/><text x="${f(tx)}" y="${f(l.y)}" text-anchor="${s > 0 ? 'start' : 'end'}" dominant-baseline="middle" font-size="${G.lab}" fill="var(--tx)">${esc(cut(l.o.p.n, 12))} <tspan font-weight="700" fill="${ink(col)}">${pc(l.o.p.v)}%</tspan></text></g>`; }); });
  const sty = `<style>${inner.map(o => `.rgsvg2:has(.rg-seg[data-r="1"][data-i="${o.i}"].on) .rg-sb[data-i="${o.i}"]{opacity:1}`).join('')}</style>`;
  return `<svg viewBox="0 0 ${G.W} ${HT}" class="rgsvg rgsvg2" role="group" aria-label="Diversification: sectors in the inner ring, the stocks of each sector in the outer ring">${sty}${svg}${lab}${ban}</svg>`;
}
