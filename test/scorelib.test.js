// Regression tests for the scoring engine's pure math (scorelib.js). `node test/scorelib.test.js`.
// These guard the specific defects this round of work fixed: missing data must never read as 0 or as a favourable score, and a
// pillar/report score must be the value-weighted average of its real inputs — not inflated by redundant derived rows that move
// in the same direction as that average (the "69 reads as 90" bug in health.js's Holdings quality pillar).
const assert = require('assert');
const { interp, mean, sdev, medianOf, wavg, gradeOf, toneOf, verdictOf, clamp, weightedScore, GRADE_BOUNDARIES, quarterReliability } = require('../scorelib.js');

let n = 0, failed = 0;
function test(name, fn) { n++; try { fn(); console.log('ok  -', name); } catch (e) { failed++; console.log('FAIL -', name); console.log('     ', e.message); } }

// ---------- interp ----------
test('interp: missing/NaN input returns null, not 0 or a guessed score', () => {
  assert.strictEqual(interp(null, [[0, 10], [10, 90]]), null);
  assert.strictEqual(interp(undefined, [[0, 10], [10, 90]]), null);
  assert.strictEqual(interp(NaN, [[0, 10], [10, 90]]), null);
});
test('interp: flat below the first breakpoint and above the last', () => {
  const t = [[10, 20], [20, 80]];
  assert.strictEqual(interp(0, t), 20);
  assert.strictEqual(interp(100, t), 80);
});
test('interp: linear between two breakpoints, exact at the midpoint', () => {
  assert.strictEqual(interp(15, [[10, 20], [20, 80]]), 50);
});

// ---------- wavg: the core "missing data is not 0" guarantee ----------
test('wavg: a holding with no score is excluded, not averaged in as 0', () => {
  const items = [{ v: 80, w: 1 }, { v: null, w: 1 }, { v: 60, w: 1 }]; // the null must not pull the average toward 0
  assert.strictEqual(wavg(items, i => i.v, i => i.w), 70); // (80+60)/2, NOT (80+0+60)/3
});
test('wavg: all-missing returns null, never 0 (0 would read as a real, terrible score)', () => {
  assert.strictEqual(wavg([{ v: null, w: 1 }, { v: null, w: 2 }], i => i.v, i => i.w), null);
});
test('wavg: zero-weight items (e.g. a closed position) do not distort the average', () => {
  const items = [{ v: 80, w: 1 }, { v: 10, w: 0 }];
  assert.strictEqual(wavg(items, i => i.v, i => i.w), 80);
});
test('wavg: value-weighted, not equal-weighted', () => {
  const items = [{ v: 100, w: 9 }, { v: 0, w: 1 }]; // one huge good holding, one tiny worthless one
  assert.strictEqual(wavg(items, i => i.v, i => i.w), 90);
});

// ---------- weightedScore: the fixed "Holdings quality" pillar shape ----------
test('weightedScore: a single real row IS the score — no redundant rows needed to "prove" it', () => {
  // This is the exact shape health.js's P.qual now builds: one real row (the value-weighted stock average) plus two
  // informational rows with score:null. Before the fix, those two rows were NOT null and both biased upward whenever no
  // holding scored badly — turning a 69 average into ~90. With score:null they must contribute nothing.
  const rows = [{ score: 69, weight: 1 }, { score: null, weight: 1 }, { score: null, weight: 1 }];
  assert.strictEqual(weightedScore(rows), 69);
});
test('weightedScore: regression — the old inflation shape would have produced ~90 from a 69 average', () => {
  // Reproduces the bug directly: if the two informational rows were wrongly scored (100 each, as the old code did when
  // no holding was weak), the blended result is inflated. This test exists so the OLD behavior is never silently reintroduced.
  const inflatedRows = [{ score: 69, weight: 1 }, { score: 100, weight: 1 }, { score: 100, weight: 1 }];
  const inflated = weightedScore(inflatedRows);
  assert.ok(inflated > 85, 'sanity check: the old shape really was inflationary (got ' + inflated + ')');
  // ...and the fixed shape (score:null on the derived rows) does not reproduce that:
  const fixedRows = [{ score: 69, weight: 1 }, { score: null, weight: 1 }, { score: null, weight: 1 }];
  assert.strictEqual(weightedScore(fixedRows), 69);
});
test('weightedScore: all rows missing returns null, not 0', () => {
  assert.strictEqual(weightedScore([{ score: null, weight: 20 }, { score: null, weight: 80 }]), null);
});
test('weightedScore: weight carries through correctly (not equal-split)', () => {
  assert.strictEqual(weightedScore([{ score: 90, weight: 75 }, { score: 30, weight: 25 }]), 75);
});

// ---------- grade boundaries: published, and gradeOf matches them exactly ----------
test('GRADE_BOUNDARIES are published and gradeOf agrees with them at every boundary', () => {
  assert.deepStrictEqual(GRADE_BOUNDARIES.map(x => x[0]), ['A+', 'A', 'B+', 'B', 'C', 'D', 'F']);
  for (const [grade, min] of GRADE_BOUNDARIES) if (isFinite(min)) { assert.strictEqual(gradeOf(min), grade, `${min} should grade ${grade}`); assert.notStrictEqual(gradeOf(min - 0.1), grade, `just under ${min} should not grade ${grade}`); }
});
test('gradeOf: a null/NaN score is "—", never a letter grade (would imply it was actually scored)', () => {
  assert.strictEqual(gradeOf(null), '—'); assert.strictEqual(gradeOf(undefined), '—'); assert.strictEqual(gradeOf(NaN), '—');
});
test('toneOf and verdictOf: null is neutral/"—", not a guessed tone or verdict', () => {
  assert.strictEqual(toneOf(null), 'mut'); assert.strictEqual(verdictOf(null), '—');
});

// ---------- other pure helpers ----------
test('medianOf: even and odd counts', () => {
  assert.strictEqual(medianOf([1, 3, 2]), 2);
  assert.strictEqual(medianOf([1, 2, 3, 4]), 2.5);
  assert.strictEqual(medianOf([]), null);
});
test('mean/sdev: degenerate (0 or 1 element) do not throw and read as 0, not NaN', () => {
  assert.strictEqual(mean([]), 0); assert.strictEqual(sdev([]), 0); assert.strictEqual(sdev([5]), 0);
});
test('clamp: bounds to [0,100] by default', () => {
  assert.strictEqual(clamp(150), 100); assert.strictEqual(clamp(-10), 0); assert.strictEqual(clamp(42), 42);
});

// ---------- the PILLARS/STOCK_PILLARS weight tables in health.js must total 100 ----------
function readTable(name) {
  const fs = require('fs'), src = fs.readFileSync(require('path').join(__dirname, '..', 'health.js'), 'utf8');
  const m = src.match(new RegExp('const ' + name + ' = (\\[[\\s\\S]*?\\n\\]);'));
  assert.ok(m, name + ' not found in health.js');
  return eval(m[1]); // static array literal of [key, label, weight, description] tuples — safe to eval in this test context
}
test('PILLARS and STOCK_PILLARS weights total exactly 100', () => {
  for (const name of ['PILLARS', 'STOCK_PILLARS']) {
    const rows = readTable(name), total = rows.reduce((s, r) => s + r[2], 0);
    assert.strictEqual(total, 100, `${name} weights sum to ${total}, not 100`);
  }
});
test('STOCK_PILLARS does not include liquidity (position-dependent — kept out of the universal stock score)', () => {
  assert.ok(!readTable('STOCK_PILLARS').some(r => r[0] === 'liq'), 'STOCK_PILLARS must not have a liq row — see scLiquidity in health.js for where it is shown instead');
});
test('PILLARS (portfolio Health/construction score) does not include performance', () => {
  assert.ok(!readTable('PILLARS').some(r => r[0] === 'perf'), 'PILLARS must not have a perf row — Performance is scored separately via perfScore/perfScoreBadge, never blended into Health');
});

// ---------- quarterReliability: the Q4/overlap/exceptional-earnings guard ----------
test('quarterReliability: a quarter from after the latest annual year is usable', () => {
  const r = quarterReliability(2026, 2025, 12, 10); assert.deepStrictEqual(r, { overlapsAnnual: false, exceptional: false, usable: true });
});
test('quarterReliability: a quarter from the same or an earlier year than the latest annual overlaps it — not usable', () => {
  assert.strictEqual(quarterReliability(2025, 2025, 12, 10).overlapsAnnual, true);
  assert.strictEqual(quarterReliability(2025, 2025, 12, 10).usable, false);
  assert.strictEqual(quarterReliability(2024, 2025, 12, 10).overlapsAnnual, true); // a stale quarterly table lagging behind a newer annual report
});
test('quarterReliability: explosive quarter growth far above the annual trend is flagged exceptional, not usable', () => {
  const r = quarterReliability(2026, 2025, 150, 10); // +150% QoQ-YoY vs only +10% annual — looks like a one-off item
  assert.strictEqual(r.overlapsAnnual, false); assert.strictEqual(r.exceptional, true); assert.strictEqual(r.usable, false);
});
test('quarterReliability: strong but plausible growth in line with the annual trend is usable', () => {
  const r = quarterReliability(2026, 2025, 35, 28); assert.strictEqual(r.exceptional, false); assert.strictEqual(r.usable, true);
});
test('quarterReliability: missing annual growth does not itself trigger "exceptional" unless the quarter growth is already huge', () => {
  assert.strictEqual(quarterReliability(2026, 2025, 30, null).usable, true);
  assert.strictEqual(quarterReliability(2026, 2025, 95, null).usable, false); // still caught by the absolute >80% threshold
});

console.log(`\n${n - failed}/${n} passed`);
if (failed) process.exit(1);
