// Analyst forecasts for every PSX stock, refreshed once a day.
// Source: the same data TradingView shows on tradingview.com/symbols/PSX-<SYMBOL>/forecast-price-target/ (price target, analyst rating split, EPS and revenue estimates, reported history),
// read in one request for the whole market from TradingView's public scanner, so nothing is fetched per stock.
const fs = require('fs'), path = require('path');
const COLS = ['name', 'close', 'price_target_average', 'price_target_high', 'price_target_low', 'price_target_median', 'price_target_estimates_num',
  'recommendation_buy', 'recommendation_over', 'recommendation_hold', 'recommendation_under', 'recommendation_sell', 'recommendation_total', 'recommendation_mark',
  'earnings_per_share_forecast_fq', 'earnings_per_share_fq', 'eps_surprise_fq', 'revenue_forecast_fq', 'revenue_surprise_fq', 'total_revenue_fq',
  'earnings_per_share_forecast_next_fy', 'revenue_forecast_next_fy',
  'earnings_per_share_diluted_fy_h', 'total_revenue_fy_h', 'earnings_per_share_diluted_fq_h', 'total_revenue_fq_h',
  'earnings_release_date', 'earnings_release_next_date', 'fiscal_period_fy', 'fiscal_period_current', 'fiscal_period_end_fy',
  'earnings_per_share_diluted_ttm', 'debt_to_equity', 'current_ratio', 'net_debt', 'total_debt', 'ebitda'];
const MARK = ['', 'Strong buy', 'Buy', 'Hold', 'Sell', 'Strong sell'];
const EVERY = 24 * 3600e3;

function createForecast(dataDir) {
  const file = path.join(dataDir, 'json', 'forecast.json'); let st = { at: 0, error: null, map: {} };
  try { st = { ...st, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (e) { }
  const n = x => (typeof x === 'number' && isFinite(x) ? x : null), arr = x => (Array.isArray(x) ? x.filter(v => v != null).slice(0, 40) : []);
  const round = (x, d = 2) => (x == null ? null : +x.toFixed(d));
  function shape(sym, d) { // one row of the scanner into the shape the app uses
    const g = k => d[COLS.indexOf(k)];
    const tgt = n(g('price_target_average')), mark = n(g('recommendation_mark')), close = n(g('close'));
    const fyNow = parseInt(g('fiscal_period_fy'), 10) || null, fyEnd = n(g('fiscal_period_end_fy')), rel = n(g('earnings_release_date'));
    const latestFy = fyNow && fyEnd && rel && rel > fyEnd ? fyNow : fyNow ? fyNow - 1 : null; // the newest year in the history list: this year if its results are out, otherwise last year
    const eps = arr(g('earnings_per_share_diluted_fy_h')), rev = arr(g('total_revenue_fy_h'));
    const years = []; for (let i = 0; i < Math.min(10, Math.max(eps.length, rev.length)); i++) years.push({ fy: latestFy ? latestFy - i : null, eps: round(eps[i]), rev: rev[i] == null ? null : Math.round(rev[i]) });
    const out = {
      sym, price: close,
      target: tgt ? { avg: round(tgt), high: round(n(g('price_target_high'))), low: round(n(g('price_target_low'))), median: round(n(g('price_target_median'))), n: n(g('price_target_estimates_num')) || (n(g('price_target_high')) === n(g('price_target_low')) ? 1 : null), upside: close ? round((tgt / close - 1) * 100, 1) : null } : null,
      rating: n(g('recommendation_total')) ? { total: g('recommendation_total'), strongBuy: n(g('recommendation_buy')) || 0, buy: n(g('recommendation_over')) || 0, hold: n(g('recommendation_hold')) || 0, sell: n(g('recommendation_under')) || 0, strongSell: n(g('recommendation_sell')) || 0, label: mark ? MARK[Math.max(1, Math.min(5, Math.round(mark)))] : null } : null,
      eps: { ttm: round(n(g('earnings_per_share_diluted_ttm'))), lastQ: round(n(g('earnings_per_share_fq'))), lastQEst: round(n(g('earnings_per_share_forecast_fq'))), surprise: round(n(g('eps_surprise_fq'))), nextYear: round(n(g('earnings_per_share_forecast_next_fy'))) },
      revenue: { lastQ: n(g('total_revenue_fq')), lastQEst: n(g('revenue_forecast_fq')), nextYear: n(g('revenue_forecast_next_fy')) },
      fund: { eps: round(n(g('earnings_per_share_diluted_ttm'))), de: round(n(g('debt_to_equity'))), cr: round(n(g('current_ratio'))), nd: n(g('net_debt')), debt: n(g('total_debt')), ebitda: n(g('ebitda')) }, // consolidated earnings per share and balance-sheet strength for the stock scorecards
      years, quarters: arr(g('earnings_per_share_diluted_fq_h')).slice(0, 12).map(round),
      fiscal: g('fiscal_period_current') || null, lastReport: rel ? new Date(rel * 1000).toISOString().slice(0, 10) : null, nextReport: n(g('earnings_release_next_date')) ? new Date(g('earnings_release_next_date') * 1000).toISOString().slice(0, 10) : null
    };
    return out;
  }
  let busy = false;
  async function refresh() {
    if (busy) return; busy = true;
    try {
      const r = await fetch('https://scanner.tradingview.com/pakistan/scan', { method: 'POST', headers: { 'content-type': 'application/json', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36' }, body: JSON.stringify({ columns: COLS, range: [0, 1500], sort: { sortBy: 'name', sortOrder: 'asc' } }), signal: AbortSignal.timeout(45000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(), map = {};
      for (const row of j.data || []) { const sym = String(row.s || '').split(':')[1]; if (!sym) continue; const o = shape(sym, row.d); if (o.target || o.rating || o.years.length) map[sym] = o; }
      if (!Object.keys(map).length) throw new Error('empty answer');
      st = { at: Date.now(), error: null, map };
      try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(st)); } catch (e) { }
      console.log('forecast: ' + Object.keys(map).length + ' stocks, ' + Object.values(map).filter(x => x.target).length + ' with a price target');
    } catch (e) { st.error = e.message; console.log('forecast: ' + e.message); }
    finally { busy = false; }
  }
  function reply(sym) {
    if (Date.now() - st.at > EVERY * 1.2 && !busy) refresh(); // a server that was asleep catches up as soon as someone asks
    sym = String(sym || '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (!sym) { const list = {}; for (const [k, x] of Object.entries(st.map)) if (x.target || x.rating) list[k] = { t: x.target ? x.target.avg : null, n: x.target ? x.target.n : null, r: x.rating ? x.rating.label : null, rn: x.rating ? x.rating.total : null }; const fund = {}; for (const [k, x] of Object.entries(st.map)) if (x.fund && (x.fund.eps != null || x.fund.de != null)) fund[k] = x.fund; return { updatedAt: st.at, fund, covered: Object.values(st.map).filter(x => x.target).length, error: st.error, list }; } // the short form: one small row per covered stock
    const f = st.map[sym]; return { updatedAt: st.at, error: st.error, sym, forecast: f || null };
  }
  const left = st.at ? Math.max(30e3, EVERY - (Date.now() - st.at)) : 30e3;
  setTimeout(() => { refresh(); setInterval(refresh, EVERY); }, left);
  return { refresh, reply, state: () => st };
}
module.exports = { createForecast };
