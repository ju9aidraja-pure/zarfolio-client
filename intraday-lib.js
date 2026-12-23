// Pure helpers for the 1D ("intraday") stock chart: the Pakistan trading-day boundary and filtering ticks to it.
// Used by serve.js (what gets served and what the in-memory recorder keeps) and by test/intraday.test.js. No dependencies, so it loads the same way under Node either side.
const PKT_OFFSET_MS = 5 * 3600e3; // PSX has no DST; this fixed offset matches the rest of the server (see serve.js's pkNow/todayKey)

// Pakistan calendar date (YYYY-MM-DD) that `ms` (a UTC epoch) falls on.
function pktDateKey(ms) { return new Date(ms + PKT_OFFSET_MS).toISOString().slice(0, 10); }

// Unix seconds at 00:00 PKT on the Pakistan calendar date that `ms` falls on.
function pktDayStartUnixSec(ms) { return Math.floor(Date.parse(pktDateKey(ms) + 'T00:00:00+05:00') / 1000); }

// Keeps only the ticks recorded on the same Pakistan trading day as `nowMs`, in their original order.
// The in-memory recorder (serve.js) is itself reset at day rollover, so this would normally be a no-op — it exists as a second,
// independent guard so a server process that has been running across midnight (or across days without restarting) can never
// hand out a "1D" chart that silently mixes yesterday evening's ticks with this morning's.
function todaysIntraday(points, nowMs) {
  if (nowMs == null) nowMs = Date.now();
  const cut = pktDayStartUnixSec(nowMs);
  return (points || []).filter(p => p[0] >= cut);
}

module.exports = { PKT_OFFSET_MS, pktDateKey, pktDayStartUnixSec, todaysIntraday };
