// Live gold and silver prices in PKR per gram of pure metal, for serve.js.
// World spot price (USD per troy ounce) from gold-api.com (free, no key) and the USD to PKR rate from open.er-api.com (updated daily).
// price per gram = USD per ounce / 31.1035 x USD/PKR. Local shop and sarafa rates differ a little from this (the client lets you add a premium).
const OZ = 31.1034768, UA = { headers: { 'User-Agent': 'Mozilla/5.0 (personal portfolio tracker)' } };
let spot = { at: 0, data: null }, fx = { at: 0, rate: null };
const getJson = async url => { const r = await fetch(url, UA); if (!r.ok) throw new Error(url + ' HTTP ' + r.status); return r.json(); };
async function usdPkr() { if (fx.rate && Date.now() - fx.at < 6 * 3600e3) return fx.rate; try { const j = await getJson('https://open.er-api.com/v6/latest/USD'); if (j.rates && j.rates.PKR) fx = { at: Date.now(), rate: j.rates.PKR }; } catch (e) { if (!fx.rate) throw e; } return fx.rate; }
// day change: both numbers come from the same futures contract (live price and previous close), so the percentage is consistent; applied to the spot-based price
async function dayRatio(sym) { try { const m = (await getJson('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) + '?range=5d&interval=1d')).chart.result[0].meta; return m.chartPreviousClose && m.regularMarketPrice ? m.chartPreviousClose / m.regularMarketPrice : null; } catch (e) { return null; } }
async function liveMetals() {
  if (spot.data && Date.now() - spot.at < 60e3) return spot.data;
  const [g, s, rate, rg, rs] = await Promise.all([getJson('https://api.gold-api.com/price/XAU'), getJson('https://api.gold-api.com/price/XAG'), usdPkr(), dayRatio('GC=F'), dayRatio('SI=F')]);
  const conv = usd => +(usd / OZ * rate).toFixed(2);
  spot = { at: Date.now(), data: { usdpkr: rate, gold: { usdOz: g.price, perGram: conv(g.price), prev: rg ? conv(g.price * rg) : null }, silver: { usdOz: s.price, perGram: conv(s.price), prev: rs ? conv(s.price * rs) : null }, updatedAt: g.updatedAt || new Date().toISOString(), source: 'gold-api.com spot x open.er-api.com USD/PKR' } };
  return spot.data;
}
module.exports = { liveMetals, OZ };
