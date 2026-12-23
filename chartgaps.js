// Splits a chart's points into separate runs wherever two consecutive points are further apart in time than `maxGapSec`,
// so the chart (drawChart, app.js) can draw each run as its own disconnected line instead of one smooth curve that would
// otherwise bridge the gap as if the price moved continuously through it (e.g. overnight, across a data outage, or — the
// bug this was written for — across a day boundary the server failed to separate). Pure and dependency-free so it can be
// loaded as a plain <script> in the browser (chartgaps.js in index.html, before app.js) and required from Node tests.
function splitByGap(pts, maxGapSec) {
  if (!pts || !pts.length) return [];
  const segs = [[pts[0]]];
  for (let i = 1; i < pts.length; i++) {
    if (pts[i][0] - pts[i - 1][0] > maxGapSec) segs.push([]);
    segs[segs.length - 1].push(pts[i]);
  }
  return segs;
}
if (typeof module !== 'undefined' && module.exports) module.exports = { splitByGap };
