// Exchange traded funds for the Zarfolio price server.
// The exchange's market screener leaves ETFs out, so they are read here from their own pages and merged into the screener answer, which makes them behave like any other symbol:
// they show in the Market page and in portfolios with a price, a logo (psx-data/logos has all of them) and a daily price history (psx-data/history).
//  - price, change, day range, volume: the company page dps.psx.com.pk/company/SYM (the same page parser as every other stock), every minute while the market is open
//  - NAV: the ETF page dps.psx.com.pk/etf/SYM shows the intraday iNAV (indicative NAV, every 15 seconds on the exchange) and the day-end NAV the fund manager reports
//    ("Underlying Basket Per 10,000 ETF Units"). It is read every 30 minutes and one NAV per day is kept in json/etf-nav.json, so there is a daily NAV history.
// The list of ETFs comes from the daily market summary (sector EXCHANGE TRADED FUNDS), with the known ETFs below as a fallback for whatever that summary is missing or stale on.
const fs = require('fs'), path = require('path');
const KNOWN = { ACIETF: 'Alfalah Consumer Index ETF', HBLTETF: 'HBL Total Treasury ETF', JSGBETF: 'JS Global Banking Sector ETF', JSKSE100ETF: 'JS KSE100 Exchange Traded Fund', JSMFETF: 'JS Momentum Factor ETF', MIIETF: 'Mahaana Islamic Index ETF', MZNPETF: 'Meezan Pakistan ETF', NBPGETF: 'NBP Pakistan Growth ETF', NITGETF: 'NIT Pakistan Gateway ETF', UBLPETF: 'UBL Pakistan Enterprise ETF' };

function createEtf(dataDir, P, isOpen) {
  const rd = f => { try { return JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8')); } catch (e) { return null; } };
  const navFile = path.join(dataDir, 'json', 'etf-nav.json'), st = { at: 0, items: {}, err: null }, navHist = rd('json/etf-nav.json') || {};
  const n = x => (typeof x === 'number' && isFinite(x) ? x : null), num = P.num;
  function symbols() { // ETF symbols and names from the saved daily summary
    const md = rd('json/market-daily.json'), out = { ...KNOWN };
    Object.values((md && md.companies) || {}).forEach(c => { if (/EXCHANGE TRADED/i.test(c.sector || '')) out[c.symbol] = String(c.name || KNOWN[c.symbol] || c.symbol).replace(/\s+/g, ' ').trim(); });
    return out;
  }
  const toIso = x => { const d = new Date(String(x).replace(/(\d)(st|nd|rd|th)/, '$1') + ' 12:00 UTC'); return isNaN(d) ? (/^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null) : d.toISOString().slice(0, 10); };
  function parseEtfPage(html) { // tolerant: the labels, not the markup, are what is looked for
    const t = P.strip(html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' '));
    const inav = num((/i\s?NAV[^\d]{0,60}?([\d,]+\.\d+)/i.exec(t) || [])[1]), basket = num((/Underlying Basket Per 10,?000 ETF Units[^\d]{0,60}?([\d,]+(?:\.\d+)?)/i.exec(t) || [])[1]);
    const upd = (/Last Updated[:\s]*([A-Za-z0-9 ,:\-\/]{4,40}?)(?=\s(?:i?NAV|ETF|Open|High|Low|Volume|Market|Underlying)|$)/i.exec(t) || [])[1];
    const dm = /Underlying Basket[\s\S]{0,200}?(\d{4}-\d{2}-\d{2}|\d{1,2}[ \-\/][A-Za-z]{3,9}[ \-\/]\d{2,4}|[A-Za-z]{3,9} \d{1,2}, \d{4})/i.exec(t), iso = dm ? toIso(dm[1]) : null;
    return { inav: inav != null && inav > 0 ? inav : null, nav: basket != null && basket > 0 ? basket / 10000 : null, basketPer10k: basket, navDate: iso, inavAt: upd ? upd.trim() : null };
  }
  const hist = sym => { const h = rd('history/' + sym + '.json'); return h && h.daily ? h.daily : []; };
  function row(sym, name, live, etfp, mdc) { // one screener-shaped row
    const daily = hist(sym), last = daily.at(-1), price = n(live && live.price) ?? (last ? last[4] : null) ?? n(mdc && mdc.eod && mdc.eod.close);
    if (!(price > 0)) return null;
    const ldcp = n(live && live.stats && live.stats.ldcp) ?? (!live && last ? n(last[6]) : null) ?? n(mdc && mdc.lastClose) ?? (daily.length > 1 ? daily.at(-2)[4] : null), pct = n(live && live.changePct) ?? (ldcp ? +((price / ldcp - 1) * 100).toFixed(2) : 0);
    const ago = daily.length ? daily.find(d => d[0] >= new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10)) : null, vols = daily.slice(-30).map(d => d[5]).filter(v => v >= 0);
    const shares = n(mdc && mdc.shares);
    return { symbol: sym, name, sectorCode: '0837', listedIn: [], marketCap: shares ? Math.round(shares * price) : null, price, changePct: pct, oneYearChangePct: ago && ago[4] ? +((price / ago[4] - 1) * 100).toFixed(2) : null,
      peTTM: null, dividendYieldPct: null, freeFloat: null, avgVolume30d: vols.length ? Math.round(vols.reduce((a, b) => a + b, 0) / vols.length) : 0,
      etf: true, nav: etfp && etfp.nav, inav: etfp && etfp.inav, navDate: etfp && etfp.navDate, inavAt: etfp && etfp.inavAt };
  }
  const today = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10); // Karachi date
  let busy = false, lastNavAt = 0;
  async function refresh(withNav) {
    if (busy) return; busy = true;
    try {
      const syms = symbols(), md = rd('json/market-daily.json'), comp = (md && md.companies) || {}, items = {};
      for (const [sym, name] of Object.entries(syms)) {
        let live = null, etfp = (st.items[sym] && st.items[sym]._etfp) || null;
        try { live = P.parseCompany(await P.get('/company/' + sym), sym); } catch (e) { st.err = e.message; }
        if (withNav) { try { const p = parseEtfPage(await P.get('/etf/' + sym));
            if (p.nav && live && live.price && (p.nav < live.price * 0.4 || p.nav > live.price * 2.5)) p.nav = null; // not a believable NAV per unit for this price: ignore it rather than show it
            if (p.nav || p.inav) { etfp = p;
              if (p.nav) { const d = today(), h = navHist[sym] = navHist[sym] || []; if (!h.length || h.at(-1)[1] !== p.nav) { if (h.length && h.at(-1)[0] === d) h.at(-1)[1] = p.nav; else h.push([d, p.nav]); } if (h.length > 400) h.splice(0, h.length - 400); } } } catch (e) { } }
        const r = row(sym, name, live, etfp, comp[sym]); if (r) { r._etfp = etfp; items[sym] = r; }
        await new Promise(res => setTimeout(res, 250));
      }
      if (Object.keys(items).length) { st.items = items; st.at = Date.now(); st.err = null; }
      if (withNav) { lastNavAt = Date.now(); try { fs.mkdirSync(path.dirname(navFile), { recursive: true }); fs.writeFileSync(navFile, JSON.stringify(navHist)); } catch (e) { } }
    } finally { busy = false; }
  }
  function offlineRows() { // before the first live read (or when the exchange cannot be reached): the saved daily summary and history
    const syms = symbols(), md = rd('json/market-daily.json'), comp = (md && md.companies) || {}, out = [];
    for (const [sym, name] of Object.entries(syms)) { const r = row(sym, name, null, null, comp[sym]); if (r) out.push(r); } return out;
  }
  const rows = () => { const a = Object.values(st.items).map(({ _etfp, ...r }) => r); return a.length ? a : offlineRows(); };
  const merge = stocks => { const have = new Set(stocks.map(s => s.symbol)); return stocks.concat(rows().filter(r => !have.has(r.symbol))); };
  function reply(sym) {
    const list = rows(); if (!sym) return { updatedAt: st.at, error: st.err, count: list.length, items: list };
    sym = String(sym).toUpperCase().replace(/[^A-Z0-9]/g, ''); const it = list.find(r => r.symbol === sym); return { updatedAt: st.at, error: st.err, sym, item: it || null, navHistory: (navHist[sym] || []).slice(-60) };
  }
  // prices every minute while the market is open and every 15 minutes otherwise; the NAV pages every 30 minutes
  const tick = () => refresh(Date.now() - lastNavAt > 30 * 60e3).catch(() => { });
  setTimeout(tick, 25e3); setInterval(() => { if (isOpen() || Date.now() - st.at > 15 * 60e3) tick(); }, 60e3).unref();
  return { merge, reply, refresh, rows, parseEtfPage };
}
module.exports = { createEtf };
