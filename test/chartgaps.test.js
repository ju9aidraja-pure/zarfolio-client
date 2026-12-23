// Regression tests for splitByGap (chartgaps.js), used by the stock chart to break the drawn line across a large time gap
// instead of smoothly bridging it (the bug this guards against: an overnight or cross-day gap rendered as if the price moved
// continuously through it). `node test/chartgaps.test.js`.
const assert = require('assert');
const { splitByGap } = require('../chartgaps.js');

let n = 0, failed = 0;
function test(name, fn) { n++; try { fn(); console.log('ok  -', name); } catch (e) { failed++; console.log('FAIL -', name); console.log('     ', e.message); } }

test('no gap: one point, one run', () => {
  const pts = [[0, 1], [60, 1.1], [120, 1.2]];
  assert.deepStrictEqual(splitByGap(pts, 300), [pts]);
});

test('a gap above the threshold starts a new run', () => {
  const pts = [[0, 1], [60, 1.1], [5000, 2], [5060, 2.1]];
  assert.deepStrictEqual(splitByGap(pts, 300), [[[0, 1], [60, 1.1]], [[5000, 2], [5060, 2.1]]]);
});

test('a gap exactly at the threshold does not split (strictly greater than only)', () => {
  const pts = [[0, 1], [300, 1.1]];
  assert.deepStrictEqual(splitByGap(pts, 300), [pts]);
});

test('multiple gaps produce multiple runs, in order', () => {
  const pts = [[0, 1], [10000, 2], [10010, 2.1], [30000, 3]];
  assert.deepStrictEqual(splitByGap(pts, 300), [[[0, 1]], [[10000, 2], [10010, 2.1]], [[30000, 3]]]);
});

test('empty or single-point input', () => {
  assert.deepStrictEqual(splitByGap([], 300), []);
  assert.deepStrictEqual(splitByGap(undefined, 300), []);
  assert.deepStrictEqual(splitByGap([[5, 1]], 300), [[[5, 1]]]);
});

console.log(`\n${n - failed}/${n} passed`);
if (failed) process.exit(1);
