// Regression tests for the stock page's 1D chart data. Plain Node, no dependencies: `node test/intraday.test.js`.
// Covers the bug this guards against: a server process that runs past midnight PKT must not serve a "1D" chart that
// silently mixes yesterday's ticks with today's (points out of session order, a huge overnight gap bridged by one line).
const assert = require('assert');
const { pktDateKey, pktDayStartUnixSec, todaysIntraday } = require('../intraday-lib.js');

let n = 0, failed = 0;
function test(name, fn) { n++; try { fn(); console.log('ok  -', name); } catch (e) { failed++; console.log('FAIL -', name); console.log('     ', e.message); } }

// A fixed instant: 2026-10-23 11:00 PKT = 2026-10-23T06:00:00Z
const NOON_PKT_UTC_MS = Date.parse('2026-10-23T06:00:00Z');

test('pktDateKey reads the Pakistan calendar date, not the UTC one', () => {
  // 2026-10-23 23:30 PKT = 2026-10-23T18:30:00Z — still the 23rd in PKT, so pktDateKey must not roll to the 24th
  assert.strictEqual(pktDateKey(Date.parse('2026-10-23T18:30:00Z')), '2026-10-23');
  // 2026-10-23 00:30 UTC = 2026-10-23 05:30 PKT — same PKT day as the UTC day here, sanity check the offset direction
  assert.strictEqual(pktDateKey(Date.parse('2026-10-23T00:30:00Z')), '2026-10-23');
  // just before midnight PKT: 2026-10-23T18:59:59Z = 2026-10-23 23:59:59 PKT
  assert.strictEqual(pktDateKey(Date.parse('2026-10-23T18:59:59Z')), '2026-10-23');
  // just after midnight PKT: 2026-10-23T19:00:01Z = 2026-10-24 00:00:01 PKT
  assert.strictEqual(pktDateKey(Date.parse('2026-10-23T19:00:01Z')), '2026-10-24');
});

test('pktDayStartUnixSec matches the start of the session day used by recorded ticks', () => {
  const start = pktDayStartUnixSec(NOON_PKT_UTC_MS);
  // 2026-10-23 00:00 PKT = 2026-10-22T19:00:00Z
  assert.strictEqual(start, Math.floor(Date.parse('2026-10-22T19:00:00Z') / 1000));
});

test('todaysIntraday drops yesterday evening\'s ticks and keeps today\'s, in order', () => {
  const todayStart = pktDayStartUnixSec(NOON_PKT_UTC_MS);
  const yesterdayClose = todayStart - 3 * 3600, // 09:00 yesterday would be further back; this is just "some time before today started"
        todayOpen = todayStart + 9 * 3600 + 15 * 60, // 09:15 PKT
        todayLater = todayOpen + 2 * 3600;
  const points = [[yesterdayClose - 1000, 10], [yesterdayClose, 10.5], [todayOpen, 11], [todayLater, 11.4]];
  const kept = todaysIntraday(points, NOON_PKT_UTC_MS);
  assert.deepStrictEqual(kept, [[todayOpen, 11], [todayLater, 11.4]]);
});

test('todaysIntraday is a no-op when every point already belongs to today', () => {
  const todayStart = pktDayStartUnixSec(NOON_PKT_UTC_MS);
  const points = [[todayStart + 100, 1], [todayStart + 200, 2]];
  assert.deepStrictEqual(todaysIntraday(points, NOON_PKT_UTC_MS), points);
});

test('todaysIntraday handles an empty or missing series', () => {
  assert.deepStrictEqual(todaysIntraday([], NOON_PKT_UTC_MS), []);
  assert.deepStrictEqual(todaysIntraday(undefined, NOON_PKT_UTC_MS), []);
});

console.log(`\n${n - failed}/${n} passed`);
if (failed) process.exit(1);
