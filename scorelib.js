// Pure math used by the stock/portfolio scoring engine (health.js): interpolation, weighted averages, grade boundaries.
// Pulled out on its own so it can be unit-tested without a browser (health.js needs STOCKS/fetch/app.js globals; this needs nothing).
// Loaded as a plain <script> before health.js (chartgaps.js/intraday-lib.js in this project follow the same split) and required from test/scorelib.test.js.

// Grade boundaries — the single place they're defined; gradeOf() and GRADE_SCALE (health.js, shown to the user) both read this.
const GRADE_BOUNDARIES = [['A+', 90], ['A', 80], ['B+', 70], ['B', 60], ['C', 50], ['D', 40], ['F', -Infinity]];

// Piecewise-linear lookup: interp(x, [[x0,y0],[x1,y1],...]) with the table sorted by x. Flat beyond either end.
// A missing/non-numeric x returns null — the caller must treat that as "no data for this component", never as 0 or a favourable score.
function interp(x, t) {
  if (x == null || isNaN(x)) return null;
  if (x <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (x <= t[i][0]) { const [x0, y0] = t[i - 1], [x1, y1] = t[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  return t.at(-1)[1];
}
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const sdev = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
const covar = (a, b) => { const n = Math.min(a.length, b.length); if (n < 2) return 0; const ma = mean(a.slice(0, n)), mb = mean(b.slice(0, n)); let s = 0; for (let i = 0; i < n; i++) s += (a[i] - ma) * (b[i] - mb); return s / (n - 1); };
const medianOf = a => { const b = [...a].sort((x, y) => x - y); return b.length ? (b.length % 2 ? b[(b.length - 1) / 2] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2) : null; };
// Weighted average that SKIPS missing values rather than counting them as 0 — a holding with no score must not drag (or flatter) the average
// by being silently treated as a zero. Returns null (not 0) when nothing had both a value and a positive weight.
const wavg = (items, f, w) => { let sw = 0, s = 0; items.forEach(i => { const v = f(i); if (v != null && !isNaN(v)) { const wt = w(i); if (wt > 0) { s += v * wt; sw += wt; } } }); return sw ? s / sw : null; };
const R0 = x => Math.round(x);
const clamp = (x, a = 0, b = 100) => Math.max(a, Math.min(b, x));
const gradeOf = s => { if (s == null || isNaN(s)) return '—'; for (const [g, min] of GRADE_BOUNDARIES) if (s >= min) return g; return 'F'; };
const toneOf = s => s == null ? 'mut' : s >= 70 ? 'up' : s >= 50 ? 'warn' : 'dn';
const verdictOf = s => s == null ? '—' : s >= 70 ? 'Strong' : s >= 55 ? 'Sound' : s >= 40 ? 'Watch' : 'Weak';
const pn = s => { if (s == null) return null; const t = String(s).trim(), n = parseFloat(t.replace(/[^\d.\-]/g, '')); return isNaN(n) ? null : /^\(.*\)$/.test(t) ? -Math.abs(n) : n; };
const sg = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d);

// A pillar/report score built from named {score, weight} rows, skipping rows with no score (missing data), never treating them as 0.
// Returns null — not 0 — when nothing had a score at all, so the caller can disclose "not scored" instead of showing a fabricated 0.
function weightedScore(rows) {
  let sw = 0, ss = 0;
  rows.forEach(r => { if (r.score != null && !isNaN(r.score)) { ss += r.score * r.weight; sw += r.weight; } });
  return sw ? ss / sw : null;
}

// Decides whether a company's "latest quarter" EPS figure is safe to score as fresh, incremental earnings information.
// quarterYear/annualYear are the fiscal years of the latest quarterly and latest annual figures (e.g. 2026 and 2025).
// Two reasons a quarter is excluded from scoring (but still shown, see health.js):
//  - overlapsAnnual: the quarter's fiscal year is not strictly after the annual report's year, so it is already at least
//    partly counted inside that annual EPS — scoring it again as "growth" double-counts the same underlying profit.
//  - exceptional: QoQ-YoY growth far outside the annual trend (>80% and >60pts above the annual growth rate) usually means
//    a one-off item (asset sale, inventory gain, tax reversal) rather than a repeatable improvement in the business.
function quarterReliability(quarterYear, annualYear, qYoY, annualGrowth) {
  const overlapsAnnual = quarterYear != null && annualYear != null && quarterYear <= annualYear;
  const exceptional = !overlapsAnnual && qYoY != null && qYoY > 80 && (annualGrowth == null || qYoY > annualGrowth + 60);
  return { overlapsAnnual, exceptional, usable: !overlapsAnnual && !exceptional };
}

const EXPORTS = { GRADE_BOUNDARIES, interp, mean, sdev, covar, medianOf, wavg, R0, clamp, gradeOf, toneOf, verdictOf, pn, sg, weightedScore, quarterReliability };
if (typeof module !== 'undefined' && module.exports) module.exports = EXPORTS;
