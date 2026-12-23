const http = require('http'), fs = require('fs'), path = require('path');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.map': 'application/json' };

// ---- live quotes: reads the public PSX company pages, cached so the exchange is hit at most once per symbol per TTL ----
const TTL = 5 * 60 * 1000, CONCURRENCY = 3, cache = new Map(); // sym -> { at, data }
const toNum = s => s == null ? null : Number(String(s).replace(/[^\d.\-]/g, ''));
async function fetchQuote(sym) {
  const hit = cache.get(sym);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  try {
    const r = await fetch('https://dps.psx.com.pk/company/' + encodeURIComponent(sym), { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' } });
    if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + (await r.text().catch(() => '')).replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220));
    const t = await r.text();
    const stat = label => { const m = t.match(new RegExp('stats_label">\\s*' + label + '\\s*<\\/div>\\s*<div class="stats_value">([^<]+)<', 'i')); return m ? m[1].trim() : null; };
    const price = toNum((t.match(/quote__close">Rs\.?([\d,\.]+)/) || [])[1]);
    if (!price) throw new Error('price not found');
    const data = { sym, name: ((t.match(/quote__name">([^<]+)</) || [])[1] || '').trim(), sector: ((t.match(/quote__sector"><span>([^<]+)</) || [])[1] || '').trim(),
      price, ldcp: toNum(stat('LDCP')), open: toNum(stat('Open')), high: toNum(stat('High')), low: toNum(stat('Low')), volume: toNum(stat('Volume')) };
    cache.set(sym, { at: Date.now(), data });
    return data;
  } catch (e) { const why = e.message + (e.cause ? ' (' + (e.cause.code || e.cause.message) + ')' : ''); console.log('quote failed', sym, why); return hit ? hit.data : { sym, error: why }; }
}
async function quotes(symbols) {
  const out = [], queue = [...symbols];
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => { while (queue.length) out.push(await fetchQuote(queue.shift())); }));
  return out;
}

// ---- whole-market snapshot (one request gives every listed stock) + indices, cached ----
const P = require('./psx.js'), DATA = path.join(__dirname, 'psx-data');
const snap = {};

// ---- market status: the exchange's own "Regular" market state (portal home page) + the typical session schedule ----
// Official PSX Regular Market hours (psx.com.pk/psx/exchange/general/trading-hours), each session split into its
// own Pre-Open window (order collection, no trades yet) and the actual Open window (order matching, real trades):
//   Mon-Thu: Pre-Open 09:15-09:30 (+ a 2-min order-matching pause to 09:32), Open 09:32-15:30.
//   Fri:     session 1 Pre-Open 09:00-09:15 (+pause to 09:17), Open 09:17-12:00;
//            session 2 Pre-Open 14:15-14:30 (+pause to 14:32), Open 14:32-16:30.
// The exchange's own state (fetched below) is authoritative for holidays/changed hours; this schedule only fills in
// "pre-open vs open" and "opens at" between checks.
const SESSIONS = { 1: [{ pre: '09:15', open: '09:32', close: '15:30' }], 2: [{ pre: '09:15', open: '09:32', close: '15:30' }], 3: [{ pre: '09:15', open: '09:32', close: '15:30' }], 4: [{ pre: '09:15', open: '09:32', close: '15:30' }],
  5: [{ pre: '09:00', open: '09:17', close: '12:00' }, { pre: '14:15', open: '14:32', close: '16:30' }] };
const hm = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const pkNow = () => { const d = new Date(Date.now() + 5 * 3600e3); return { dow: d.getUTCDay(), mins: d.getUTCHours() * 60 + d.getUTCMinutes(), date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 19) }; };
let _hol = null; // official PSX trading holidays (psx-data/json/market-holidays.json, from fetch-holidays.js)
const holidayOf = date => { if (!_hol) { _hol = new Map(); try { JSON.parse(fs.readFileSync(path.join(DATA, 'json', 'market-holidays.json'), 'utf8')).holidays.forEach(h => h.dates.forEach(d => _hol.set(d, h))); } catch (e) { } } return _hol.get(date); };
const addDays = (date, i) => new Date(Date.parse(date + 'T00:00:00Z') + i * 864e5).toISOString().slice(0, 10);
function scheduleInfo() {
  const n = pkNow(), hol = holidayOf(n.date), today = hol ? [] : (SESSIONS[n.dow] || []);
  const inOpen = today.find(s => n.mins >= hm(s.open) && n.mins < hm(s.close)), inPre = !inOpen && today.find(s => n.mins >= hm(s.pre) && n.mins < hm(s.open));
  let state = 'closed', next = null;
  if (inOpen) { state = 'open'; next = { type: 'close', day: 0, at: inOpen.close }; }
  else if (inPre) { state = 'preopen'; next = { type: 'open', day: 0, at: inPre.open }; }
  else if (today.length) {
    const firstPre = hm(today[0].pre), lastClose = hm(today.at(-1).close), upcoming = today.find(s => n.mins < hm(s.open));
    state = n.mins < firstPre ? 'closed' : n.mins < lastClose ? 'break' : 'closed'; // 'break': between today's sessions (e.g. the Friday midday gap), not yet in the next one's pre-open
    if (upcoming) next = { type: 'open', day: 0, at: upcoming.open };
  }
  if (!next) for (let i = 1; i <= 14; i++) { const s = SESSIONS[(n.dow + i) % 7]; if (s && !holidayOf(addDays(n.date, i))) { next = { type: 'open', day: i, at: s[0].open }; break; } } // next trading day, skipping holidays
  const active = !!today.length && n.mins >= hm(today[0].pre) - 5 && n.mins <= hm(today.at(-1).close) + 15; // worth checking often
  return { state, next, active, holiday: hol ? { name: hol.name, tentative: hol.tentative } : null, sessionsToday: today.map(s => s.open + '–' + s.close) };
}
const MARKET = { open: false, state: 'unknown' };
const ETF = require('./etf.js').createEtf(DATA, P, () => MARKET.open); // exchange traded funds: prices, NAV and daily NAV history, merged into the screener answer
async function marketStatus() {
  const sch = scheduleInfo(); let ex = null;
  try {
    const h = await P.get('/'), clock = (h.match(/topbar__status__label">([A-Z][a-z]{2} \d{1,2}, \d{4} \d{1,2}:\d{2} [AP]M)/) || [])[1] || null;
    const txt = h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|').replace(/\s+/g, ' ');
    const segs = [...txt.matchAll(/\|([^|]{2,40})\|State\|([^|]{2,20})\|Trades\|([\d,]+)\|Volume\|([\d,]+)/g)].map(m => ({ name: m[1].trim(), state: m[2].trim(), trades: +m[3].replace(/,/g, ''), volume: +m[4].replace(/,/g, '') }));
    const regular = segs.find(s => s.name === 'Regular'); if (regular) ex = { clock, regular };
  } catch (e) { }
  // The exchange page's Open/Closed text is a snapshot that can lag (its trade counter did not move for 15 minutes), so it is only reported, not trusted.
  // State comes from the schedule, corrected by real price activity: a day on which no prices have moved is a holiday; prices still moving outside the usual hours means trading continues.
  const n = pkNow(), sc = snap.screener && snap.screener.data, moving = sc ? sc.filter(x => x.changePct).length : null, startMins = hm((SESSIONS[n.dow] || [{ pre: '09:15' }])[0].pre);
  const tradedToday = n.dow >= 1 && n.dow <= 5 && n.mins >= hm('09:15') && (moving == null || moving >= 20);
  let state = sch.state, source = 'schedule';
  if (state === 'open' && !tradedToday && n.mins > startMins + 15) { state = 'closed'; source = 'no price movement today (holiday?)'; }
  if (state !== 'open' && n.dow >= 1 && n.dow <= 5 && MARKET.lastMoveAt && Date.now() - MARKET.lastMoveAt < 5 * 60e3) { state = 'open'; source = 'prices still moving outside the usual hours'; }
  MARKET.open = state === 'open'; MARKET.state = state;
  if (sch.holiday && state === 'closed' && source === 'schedule') source = 'PSX holiday: ' + sch.holiday.name + (sch.holiday.tentative ? ' (date follows the moon sighting)' : '');
  return { state, source, holiday: sch.holiday, exchangeState: ex ? ex.regular.state : null, exchangeNote: 'snapshot, may lag', portalClock: ex ? ex.clock : null, trades: ex ? ex.regular.trades : null, volume: ex ? ex.regular.volume : null,
    tradedToday, stocksMoved: moving, lastMoveAt: MARKET.lastMoveAt || null, pkt: n.date + ' ' + n.time, sessionsToday: sch.sessionsToday, next: sch.next, dataAt: snap.screener ? snap.screener.at : null, serverNow: Date.now() };
}
const statusTtl = () => scheduleInfo().active ? 60e3 : 10 * 60e3; // check the exchange every minute around the sessions, every 10 minutes otherwise
const ttlNow = () => MARKET.open ? 60e3 : 15 * 60e3;               // refresh prices every minute while trading, every 15 minutes otherwise
const inflight = {};
async function cached(key, fn, ttl = ttlNow()) {
  const h = snap[key]; if (h && Date.now() - h.at < ttl - Math.min(15000, ttl * 0.25)) return h.data; // expire a little early so a poll exactly one interval later always refetches
  if (inflight[key]) return inflight[key]; // many clients at once share one request to the exchange
  return inflight[key] = (async () => { try { const data = await fn(); snap[key] = { at: Date.now(), data }; return data; } catch (e) { if (h) return h.data; throw e; } finally { delete inflight[key]; } })();
}
const ttlScreener = () => MARKET.open ? 20e3 : 15 * 60e3, ttlIndex = () => MARKET.open ? 10e3 : 5 * 60e3; // stocks every 20 s and the index every 10 s while trading
// The exchange's Trading Panel page: every index with its exact points change and its own volume, plus the market summary (advancers, decliners, trades). Small and quick to fetch.
async function liveIndex() {
  const h = await P.get('/trading-panel'), rows = P.tableRows(h).map(r => r.map(c => c.t)), n0 = v => +String(v).replace(/,/g, ''), indices = []; let summary = null;
  rows.forEach(r => { if (r.length === 7 && r[0] !== 'Name' && /^[\d,.]+$/.test(r[1])) { const m = String(r[4]).match(/^(-?[\d,.]+)\s*\((-?[\d.]+)%\)/); indices.push({ name: r[0], value: n0(r[1]), high: n0(r[2]), low: n0(r[3]), change: m ? n0(m[1]) : null, pct: m ? +m[2] : null, volume: n0(r[5]), amount: n0(r[6]) }); }
    else if (r.length === 9 && /\d{4}/.test(r[0])) summary = { date: r[0], time: r[1], trades: n0(r[2]), advance: n0(r[3]), decline: n0(r[4]), unchanged: n0(r[5]), total: n0(r[6]), volume: n0(r[7]), amount: n0(r[8]) }; });
  const clock = (h.match(/topbar__status__label">([A-Z][a-z]{2} \d{1,2}, \d{4} \d{1,2}:\d{2} [AP]M)/) || [])[1] || null;
  if (!indices.length) throw new Error('no index rows on the trading panel');
  return { clock, summary, indices, fetchedAt: Date.now() };
}
// After the session, the real closing level of KSE-100 and KMI-30 is saved as the latest point of the index history (the older points are reconstructed from the constituents).
function recordIndexClose(li) {
  try { if (!li || !li.summary || MARKET.open) return; const m = String(li.summary.date).match(/^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/), mon = m ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(m[1]) + 1 : 0; if (!mon) return;
    const d = `${m[3]}-${String(mon).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`, h = readJson('json/index-history.json'); if (!h) return; let changed = false;
    for (const name of ['KSE100', 'KMI30']) { const ix = li.indices.find(i => i.name === name), p = h[name] && h[name].points; if (!ix || !p || !p.length) continue; const last = p.at(-1); if (last[0] < d) { p.push([d, ix.value]); changed = true; } else if (last[0] === d && last[1] !== ix.value) { last[1] = ix.value; changed = true; } }
    if (changed) fs.writeFileSync(path.join(DATA, 'json/index-history.json'), JSON.stringify(h)); } catch (e) { }
}
const statusNow = () => cached('status', marketStatus, statusTtl());
const readJson = f => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch (e) { return null; } };
const { verifyToken } = require('./fbauth.js'), FB_PROJECT = process.env.FIREBASE_PROJECT_ID || (process.env.K_SERVICE ? 'zarfolio-27be2' : ''), rate = new Map(), RATE_PER_MIN = +process.env.RATE_PER_MIN || 600; // FB_PROJECT is set automatically on Cloud Run; empty when running locally (no check)
setInterval(() => { const cut = Date.now() - 120e3; for (const [k, v] of rate) if (v.t < cut) rate.delete(k); }, 300e3).unref();
const zlib = require('zlib'), gzMemo = new Map(); // gzip big JSON replies (the screener is ~210 KB, ~25 KB compressed); the compressed copy of an identical reply is reused
const json = (res, code, o) => { const body = JSON.stringify(o), h = { 'Content-Type': 'application/json' }, ae = (res.req && res.req.headers['accept-encoding']) || '';
  if (body.length > 1024 && /gzip/.test(ae)) { let z = gzMemo.get(body); if (!z) { z = zlib.gzipSync(body); if (gzMemo.size > 24) gzMemo.delete(gzMemo.keys().next().value); gzMemo.set(body, z); } h['Content-Encoding'] = 'gzip'; h['Vary'] = 'Accept-Encoding'; res.writeHead(code, h); return res.end(z); }
  res.writeHead(code, h); res.end(body); };

let eodMemo = null;
function eodNow(d) {
  if (eodMemo && Date.now() - eodMemo.at < 10 * 60e3) return eodMemo;
  const companies = { ...d.companies }, rows = (snap.screener && snap.screener.data) || []; let date = '';
  new Set([...Object.keys(companies), ...rows.map(r => baseSym(r.symbol))]).forEach(sym => { const h = readJson('history/' + sym.replace(/[^\w\-]/g, '_') + '.json'), r = h && h.daily && h.daily[h.daily.length - 1]; if (!r) return; // [date, open, high, low, close, volume, ldcp]
    companies[sym] = { ...(companies[sym] || { symbol: sym }), eod: { open: r[1], high: r[2], low: r[3], close: r[4], volume: r[5], ldcp: r[6] }, eodDate: r[0] }; if (r[0] > date) date = r[0]; });
  return eodMemo = { at: Date.now(), date, companies };
}
const baseSym = sym => String(sym || '').replace(/(\s+(?:NC|X[DBR]))+$/, ''); // 'OGDC XD' (ex-dividend) is still OGDC
// ---- intraday recorder: while the server runs, every 5 min inside PKT trading hours, store each symbol's price when it changes ----
const { pktDateKey, todaysIntraday } = require('./intraday-lib.js');
const todayKey = () => pktDateKey(Date.now()); // Pakistan date (UTC+5)
let intra = {}; // sym -> [[unixSec, price]], reset below whenever the Pakistan calendar date rolls over
function loadIntraday(day) { try { fs.readFileSync(path.join(DATA, 'intraday', day + '.jsonl'), 'utf8').split('\n').filter(Boolean).forEach(l => { const [t, s0, p] = JSON.parse(l), s = baseSym(s0); (intra[s] = intra[s] || []).push([t, p]); }); } catch (e) { } }
let intraDay = todayKey();
loadIntraday(intraDay);
// A server process that keeps running past midnight PKT must not keep appending today's ticks onto yesterday's in-memory array —
// that previously made the "1D" chart silently span more than one trading day (an evening session directly followed by the next
// morning's, bridged by one smooth line). Called from poll(), which already runs every 10s.
function rollIntradayDay() { const tk = todayKey(); if (tk === intraDay) return; intra = {}; intraDay = tk; loadIntraday(tk); }
const seen = {}; // last price seen per symbol, to notice real movement (ignores the very first sighting)
function recordTick(stocks) {
  let moved = 0; stocks.forEach(s => { const k = baseSym(s.symbol); if (seen[k] != null && seen[k] !== s.price) moved++; seen[k] = s.price; });
  if (moved) MARKET.lastMoveAt = Date.now();
  if (MARKET.state === 'unknown' ? scheduleInfo().state !== 'open' : !MARKET.open) return; // only save ticks while the market is open
  const t = Math.floor(Date.now() / 1000), lines = [];
  stocks.forEach(s => { const sym = baseSym(s.symbol), a = intra[sym] = intra[sym] || [], last = a[a.length - 1]; if (!last || last[1] !== s.price) { a.push([t, s.price]); lines.push(JSON.stringify([t, sym, s.price])); } });
  if (lines.length) { fs.mkdirSync(path.join(DATA, 'intraday'), { recursive: true }); fs.appendFileSync(path.join(DATA, 'intraday', todayKey() + '.jsonl'), lines.join('\n') + '\n'); }
}
// gold and silver (PKR per gram of pure metal): world spot price x USD/PKR; markets trade almost around the clock so ticks are saved whenever the price changes
const M = require('./metals.js');
async function metalsNow() { const d = await M.liveMetals(), today = todayKey(), prevClose = n => { const h = readJson('history/' + n + '.json'); if (!h) return null; const r = h.daily.filter(x => x[0] < today).at(-1); return r ? r[4] : null; }; return { ...d, gold: { ...d.gold, prev: d.gold.prev ?? prevClose('GOLD') }, silver: { ...d.silver, prev: d.silver.prev ?? prevClose('SILVER') } }; }
async function recordMetals() { try { const d = await M.liveMetals(), t = Math.floor(Date.now() / 1000); for (const [n, p] of [['GOLD', d.gold.perGram], ['SILVER', d.silver.perGram]]) { const a = intra[n] = intra[n] || [], last = a[a.length - 1]; if (!last || last[1] !== p) a.push([t, p]); } } catch (e) { } }
const poll = async () => { rollIntradayDay(); recordMetals(); try { await statusNow(); recordTick(await cached('screener', async () => ETF.merge(P.parseScreener(await P.get('/screener'))), ttlScreener())); cached('index', liveIndex, ttlIndex()).then(recordIndexClose).catch(() => { }); } catch (e) { } };
// Daily price history: after each session the exchange publishes a daily summary file; this adds any missing trading day to every symbol's history (on start and every 30 min).
const HS = require('./histsync.js'); let histBusy = false;
async function syncHistory() { if (histBusy) return; histBusy = true; try { const r = await HS.catchUp(DATA, m => { if (!/^no file/.test(m)) console.log('[history]', m); }); if (r.added.length) { gzMemo.clear(); eodMemo = null; require('child_process').execFile(process.execPath, [path.join(DATA, 'build-52w.js')], { timeout: 120000 }, e => e && console.log('[52w] failed:', e.message)); require('child_process').execFile(process.execPath, [path.join(DATA, 'build-index-history.js')], { timeout: 120000 }, e => e && console.log('[index-history] failed:', e.message)); } } catch (e) { console.log('[history] failed:', e.message); } finally { histBusy = false; } }
setTimeout(syncHistory, 15e3); setInterval(syncHistory, 30 * 60e3).unref();
// Announcements, corporate actions (dividends, bonus, book closures) and upcoming events: the exchange's whole archive is downloaded on start and every 3 hours (2 MB) and the saved files are rebuilt from it
const AN = require('./announcesync.js'); let anBusy = false;
async function syncAnnouncements() { if (anBusy) return; anBusy = true; try { await AN.sync(DATA, m => console.log('[announcements]', m)); } catch (e) { console.log('[announcements] failed:', e.message); } finally { anBusy = false; } }
setTimeout(syncAnnouncements, 30e3); setInterval(syncAnnouncements, 3 * 3600e3).unref();
// Daily NAV for UBL Fund Managers' open-end funds, scraped from their own public price table (psx-data/fetch-fund-nav.js) — the one AMC whose own site isn't bot-protected, unlike MUFAP's industry-wide table. Other AMCs stay manual.
let fnBusy = false;
function syncFundNav() { if (fnBusy) return Promise.resolve(); fnBusy = true; return new Promise(resolve => { require('child_process').execFile(process.execPath, [path.join(DATA, 'fetch-fund-nav.js')], { timeout: 60000 }, e => { if (e) console.log('[fund-nav] failed:', e.message); else console.log('[fund-nav] ok'); fnBusy = false; resolve(); }); }); }
setTimeout(syncFundNav, 40e3); setInterval(syncFundNav, 3 * 3600e3).unref();
// Dividend announcements straight from Arif Habib Dolmen REIT Management's own site (psx-data/fetch-reit-announcements.js)
// — confirms exactly the kind of filing PSX's bulk archive is confirmed to miss for REITs. build-corporate-actions.js
// reads whatever copy of this file already exists on disk (even if one sync cycle stale), so there's no ordering
// dependency between this and the announcements sync that actually consumes it.
let raBusy = false;
function syncReitAnnouncements() { if (raBusy) return Promise.resolve(); raBusy = true; return new Promise(resolve => { require('child_process').execFile(process.execPath, [path.join(DATA, 'fetch-reit-announcements.js')], { timeout: 30000 }, e => { if (e) console.log('[reit-announcements] failed:', e.message); else console.log('[reit-announcements] ok'); raBusy = false; resolve(); }); }); }
setTimeout(syncReitAnnouncements, 45e3); setInterval(syncReitAnnouncements, 3 * 3600e3).unref();
// Re-runs just the local rebuild step (no re-download of the 2 MB PSX archive) so a fresh reit-announcements.json
// gets picked up into dividend-watch.json right away instead of waiting for the next full announcements sync.
function rebuildCorporateActions() { return new Promise(resolve => { require('child_process').execFile(process.execPath, [path.join(DATA, 'build-corporate-actions.js')], { timeout: 60000 }, e => { if (e) console.log('[corporate-actions] rebuild failed:', e.message); resolve(); }); }); }

// Firestore as a shared cache layer for everything the syncs above produce — see fsCache.js for why this exists
// (local disk is per-instance and ephemeral; a sync that "succeeds" can still be invisible to the next cold start).
const FSC = FB_PROJECT ? require('./fsCache.js').createFsCache(FB_PROJECT, 'psxcache') : null;
async function pushCacheToFirestore() {
  if (!FSC) return;
  try {
    await FSC.batchSet([
      { id: 'upcoming', data: readJson('json/upcoming-events.json') || { events: [] } },
      { id: 'dividendWatch', data: readJson('json/dividend-watch.json') || { entries: [] } },
      { id: 'fundNav', data: readJson('json/fund-nav.json') || { bySymbol: {} } },
      { id: 'reitAnnouncements', data: readJson('json/reit-announcements.json') || { bySymbol: {} } },
    ]);
    const actDir = path.join(DATA, 'announcements', 'actions'), recDir = path.join(DATA, 'announcements', 'recent-by-symbol');
    const syms = new Set(); try { fs.readdirSync(actDir).forEach(f => syms.add(f.replace(/\.json$/, ''))); } catch (e) { } try { fs.readdirSync(recDir).forEach(f => syms.add(f.replace(/\.json$/, ''))); } catch (e) { }
    const entries = [...syms].map(sym => ({ id: sym, data: { actions: readJson('announcements/actions/' + sym + '.json') || [], recent: readJson('announcements/recent-by-symbol/' + sym + '.json') || [] } }));
    await FSC.batchSet(entries);
    // Recent price-history tail only (not the full multi-year file — stays small): fixes short chart ranges (1W/1M)
    // going empty when a request happens to land on a freshly cold-started instance whose baked-in history/*.json
    // baseline is a few days older than this one's. A stale instance filtering "last 7 days" out of old rows gets
    // nothing back; this cache gives it the last 70 days from whichever instance synced most recently instead.
    let histSyms = []; try { histSyms = fs.readdirSync(path.join(DATA, 'history')).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, '')); } catch (e) { }
    const histEntries = histSyms.map(sym => ({ id: 'hist:' + sym, data: { daily: ((readJson('history/' + sym + '.json') || {}).daily || []).slice(-70) } }));
    await FSC.batchSet(histEntries);
    console.log('[fsCache] pushed misc + ' + entries.length + ' symbols + ' + histEntries.length + ' histories');
  } catch (e) { console.log('[fsCache] push failed:', e.message); }
}
// Read-through: prefer the shared Firestore copy (survives cold starts across every instance), fall back to
// whatever's on this instance's own disk if Firestore isn't reachable or this isn't running on Cloud Run at all.
// Cached in-memory for 2 minutes (the existing `cached()` helper) so normal traffic doesn't hit Firestore on every request.
async function fsRead(key, fallbackLocal) {
  if (!FSC) return fallbackLocal();
  return cached('fsCache:' + key, async () => { try { const d = await FSC.get(key); if (d != null) return d; } catch (e) { } return fallbackLocal(); }, 2 * 60e3);
}
// Company financials: the saved page is used while it is fresh (3 days); older or missing ones are fetched from the exchange (at most 3 at a time, remembered for 6 hours), so a newly added stock still has data to score.
const companyMem = {}; let companyBusy = 0; const companyQueue = [];
const companySlot = () => new Promise(r => { const go = () => { companyBusy++; r(); }; companyBusy < 3 ? go() : companyQueue.push(go); }), companyFree = () => { companyBusy--; const nx = companyQueue.shift(); if (nx) nx(); };
async function companyData(sym) {
  const f = 'companies/' + sym + '.json', saved = readJson(f), age = saved && saved.fetchedAt ? Date.now() - Date.parse(saved.fetchedAt) : Infinity; if (saved && age < 3 * 864e5) return saved;
  const m = companyMem[sym]; if (m && Date.now() - m.at < 6 * 3600e3) return m.data || saved;
  await companySlot(); try { const html = await P.get('/company/' + encodeURIComponent(sym)), d = P.parseCompany(html, sym);
    if (d && (d.financialTables || []).length) { companyMem[sym] = { at: Date.now(), data: d }; try { fs.writeFileSync(path.join(DATA, f), JSON.stringify(d)); } catch (e) { } return d; } } catch (e) { } finally { companyFree(); }
  companyMem[sym] = { at: Date.now(), data: null }; return saved;
}
setInterval(poll, 10e3); poll(); // every 10 s; the cache decides whether the exchange is actually asked (stocks 30 s, index 10 s while open; 15 / 5 min otherwise)
const RANGE_DAYS = { '1W': 7, '1M': 31, '3M': 92, '6M': 183, '1Y': 366, '2Y': 731, '3Y': 1096, '5Y': 1827 };

// ---- access code: anything that does not come straight from this computer (other devices on the Wi-Fi, or a tunnel) must enter a code first ----
// Code = env ZARFOLIO_CODE, else the first line of access-code.txt. No code set = no gate (local use only). Local requests (this machine, no forwarding headers) never need it.
const crypto = require('crypto');
let ACCESS = process.env.ZARFOLIO_CODE || ''; try { if (!ACCESS) ACCESS = fs.readFileSync(path.join(__dirname, 'access-code.txt'), 'utf8').split(/\r?\n/)[0].trim(); } catch (e) { }
const CRON_KEY = process.env.CRON_KEY || ''; // shared secret for /api/cron/sync (Cloud Scheduler); unset = route disabled
const sha = s => crypto.createHash('sha256').update('zarfolio|' + s).digest('hex');
const isExternal = req => { const ra = req.socket.remoteAddress || '', loop = ra === '::1' || ra === '127.0.0.1' || ra === '::ffff:127.0.0.1'; return !loop || !!(req.headers['x-forwarded-for'] || req.headers['cf-connecting-ip'] || req.headers['x-forwarded-host']); }; // a tunnel connects from localhost but adds forwarding headers
const cookiesOf = req => Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
const clientIp = req => String(req.headers['cf-connecting-ip'] || (req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || '').trim();
const BLOCKED_EXTERNAL = /^\/(samples|\.claude|memory|psx-data\/(source|raw|unpacked|downloads))(\/|$)|^\/(serve|psx)\.js$|^\/access-code\.txt$/; // never served to outside devices
const attempts = {}; // ip -> { n, t } : 8 wrong codes per 10 minutes
const loginPage = (msg = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Zarfolio — private</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#090c11;color:#e8edf3;font:15px system-ui,sans-serif}form{width:min(340px,88vw);background:#10151c;border:1px solid #1c2430;border-radius:16px;padding:24px}h1{font-size:20px;margin:0 0 6px}p{color:#8592a0;margin:0 0 16px;font-size:13px}input{width:100%;box-sizing:border-box;height:42px;border-radius:10px;border:1px solid #1c2430;background:#090c11;color:#e8edf3;padding:0 12px;font-size:16px}button{width:100%;height:42px;margin-top:12px;border:0;border-radius:10px;background:#1fbf8a;color:#04140d;font-weight:700;font-size:15px}em{display:block;color:#ff7684;font-style:normal;margin-top:10px;font-size:13px}</style></head><body><form method="post" action="/__login"><h1>Zarfolio</h1><p>This is a private portfolio. Enter the access code.</p><input name="code" type="password" autocomplete="current-password" autofocus aria-label="Access code" placeholder="Access code"><button>Open</button>${msg ? '<em>' + msg + '</em>' : ''}</form></body></html>`;

// Split / bonus adjustment: the exchange's last-day-close (ldcp) already reflects a split or bonus, so prev close / ldcp of 1.2 or more marks one.
// Earlier prices are divided by the cumulative ratio (and volumes multiplied) so charts and portfolio values have no artificial cliff. adj=0 returns the raw prices.
function splitAdjust(rows, sym) {
  const n = rows.length, ev = []; if (/-/.test(sym) || n < 2) return { rows, events: [] };
  for (let i = 1; i < n; i++) { const prev = rows[i - 1][4], ldcp = rows[i][6]; if (prev > 0 && ldcp > 0 && prev / ldcp >= 1.2) ev.push({ i, date: rows[i][0], ratio: prev / ldcp }); }
  if (!ev.length) return { rows, events: [] };
  const at = new Map(ev.map(e => [e.i, e.ratio])), f = new Array(n).fill(1); let cum = 1; for (let i = n - 1; i >= 0; i--) { f[i] = cum; if (at.has(i)) cum *= at.get(i); }
  const r2 = v => v == null ? v : +(v / 1).toFixed(4);
  return { rows: rows.map((r, i) => f[i] === 1 ? r : [r[0], r2(r[1] / f[i]), r2(r[2] / f[i]), r2(r[3] / f[i]), r2(r[4] / f[i]), Math.round((r[5] || 0) * f[i]), r2(r[6] / f[i])]), events: ev.map(e => ({ date: e.date, ratio: +e.ratio.toFixed(3) })) };
}
// Engro Corporation (ENGRO) became Engro Holdings (ENGROH) on 2025-01-06 in a share swap of 2.243 ENGROH for every ENGRO: ENGROH's chart starts with ENGRO's history
const PREDECESSOR = { ENGROH: { sym: 'ENGRO', ratio: 2.243 } };
// FACE VALUE. A dividend is announced as a percentage of the share's face value, so Rs per share = percent / 100 x face value. The face value is Rs 10 for most companies and
// falls when the company splits its shares (LUCK 10 -> 2 in April 2025). It is worked out here, for every symbol, from two things already on disk: price jumps of a round ratio
// in the daily history that no bonus announcement explains are splits, and psx-data/json/face-values.json lists companies whose original face value is not Rs 10 (SYM 1, NATF 5, ...).
function faceInfo(sym) {
  const rows = (readJson('history/' + sym + '.json') || {}).daily || [], acts = readJson('announcements/actions/' + sym + '.json') || [], over = readJson('json/face-values.json') || {};
  const ev = /-/.test(sym) ? [] : splitAdjust(rows, sym).events.filter(e => e.date >= '2019-01-01'), base = +over[sym] > 0 ? +over[sym] : 10;
  const splits = ev.filter(e => [2, 3, 4, 5, 10].some(x => Math.abs(e.ratio - x) < 0.06 * x) && !acts.some(a => a.bonusPct && a.bookFrom && Math.abs(1 + a.bonusPct / 100 - e.ratio) < 0.08 * e.ratio && Math.abs(Date.parse(a.bookFrom) - Date.parse(e.date)) < 75 * 864e5));
  const at = date => +(base / splits.filter(s => s.date <= (date || '9999')).reduce((p, s) => p * s.ratio, 1)).toFixed(4);
  return { base, splits, at, now: at() };
}
const NEWS = require('./news.js').createNews(DATA);
const FORECAST = require('./forecast.js').createForecast(DATA); // analyst price targets, ratings and EPS / revenue estimates for every stock, one request a day
const SNEWS = require('./stocknews.js').createStockNews(); // headlines about one company, searched when its News tab is opened
const CALLS = require('./calls.js').createCalls(DATA, sym => { const f = FORECAST.reply(sym).forecast; return f; }); // broker price targets and buy / hold / sell views from public headlines, refreshed every 6 hours // gold and silver headlines, refreshed every 3 hours
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (/^\/(api|logos)\//.test(url.pathname)) { res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS'); res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type'); res.setHeader('Access-Control-Max-Age', '86400'); if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); } } // the website may be hosted on another address
  if (FB_PROJECT && url.pathname.startsWith('/api/') && url.pathname !== '/api/cron/sync' && url.pathname !== '/api/cron/push') { // on Cloud Run the API is for signed-in Zarfolio users only (logos stay public: they are plain images; the cron routes authenticate with their own key, below, since the caller is Cloud Scheduler, not a Zarfolio user)
    let who = null; try { who = await verifyToken((req.headers.authorization || '').replace(/^Bearer\s+/i, ''), FB_PROJECT); } catch (e) { }
    if (!who) return json(res, 401, { error: 'Sign in to Zarfolio to use this service.' });
    const w = rate.get(who.sub) || { n: 0, t: Date.now() }; if (Date.now() - w.t > 60e3) { w.n = 0; w.t = Date.now(); } rate.set(who.sub, w); if (++w.n > RATE_PER_MIN) return json(res, 429, { error: 'Too many requests. Please slow down.' });
  }
  if (ACCESS && isExternal(req)) {
    const cookieOk = cookiesOf(req).zf === sha(ACCESS), ip = clientIp(req);
    if (url.pathname === '/__login' && req.method === 'POST') {
      let body = ''; req.on('data', d => { body += d; if (body.length > 2000) req.destroy(); });
      return req.on('end', () => { const a = attempts[ip] = (attempts[ip] && Date.now() - attempts[ip].t < 600e3) ? attempts[ip] : { n: 0, t: Date.now() };
        if (a.n >= 8) { res.writeHead(429, { 'Content-Type': 'text/html' }); return res.end(loginPage('Too many attempts. Try again in 10 minutes.')); }
        const code = new URLSearchParams(body).get('code') || '', ok = code.length === ACCESS.length && crypto.timingSafeEqual(Buffer.from(code), Buffer.from(ACCESS));
        if (!ok) { a.n++; res.writeHead(401, { 'Content-Type': 'text/html' }); return res.end(loginPage('Wrong code.')); }
        delete attempts[ip]; const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
        res.writeHead(303, { 'Set-Cookie': `zf=${sha(ACCESS)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}`, Location: '/' }); res.end(); });
    }
    if (!cookieOk) { res.writeHead(401, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' }); return res.end(loginPage()); }
    if (BLOCKED_EXTERNAL.test(url.pathname)) { res.writeHead(404); return res.end('Not found'); }
  }
  if (url.pathname === '/api/market-status') { try { return json(res, 200, await statusNow()); } catch (e) { return json(res, 502, { error: e.message }); } }
  if (url.pathname === '/api/index-history') { // reconstructed KSE100 / KMI30 daily levels (see psx-data/build-index-history.js)
    const name = (url.searchParams.get('name') || 'KSE100').toUpperCase().replace(/[^A-Z0-9]/g, ''), range = (url.searchParams.get('range') || '1Y').toUpperCase(), from = url.searchParams.get('from');
    const h = readJson('json/index-history.json'); if (!h || !h[name]) return json(res, 404, { error: 'unknown index' });
    let rows = h[name].points;
    if (from) rows = rows.filter(r => r[0] >= from); else if (range === 'YTD') rows = rows.filter(r => r[0] >= todayKey().slice(0, 4) + '-01-01'); else if (RANGE_DAYS[range]) { const f = new Date(Date.now() - RANGE_DAYS[range] * 864e5).toISOString().slice(0, 10); rows = rows.filter(r => r[0] >= f); }
    return json(res, 200, { name, approximate: true, note: h.method, points: rows.map(r => [Math.floor(Date.parse(r[0] + 'T12:00:00+05:00') / 1000), r[1]]) });
  }
  if (url.pathname === '/api/forecast' || url.pathname.startsWith('/api/forecast/')) return json(res, 200, FORECAST.reply(decodeURIComponent(url.pathname.slice(14))));
  if (url.pathname.startsWith('/api/stocknews/')) { try { return json(res, 200, await SNEWS.reply(decodeURIComponent(url.pathname.slice(15)), (url.searchParams.get('name') || (((snap.screener && snap.screener.data) || []).find(x => baseSym(x.symbol) === decodeURIComponent(url.pathname.slice(15)).toUpperCase()) || {}).name || '').slice(0, 80))); } catch (e) { return json(res, 502, { error: e.message }); } }
  if (url.pathname.startsWith('/api/consensus/')) { try { return json(res, 200, await CALLS.consensus(decodeURIComponent(url.pathname.slice(15)))); } catch (e) { return json(res, 502, { error: e.message }); } }
  if (url.pathname === '/api/calls') { try { return json(res, 200, await CALLS.reply(url.searchParams.get('sym') ? url.searchParams.get('sym').toUpperCase().replace(/[^A-Z0-9-]/g, '') : '')); } catch (e) { return json(res, 502, { error: e.message }); } }
  if (url.pathname === '/api/news/metals') { try { return json(res, 200, await NEWS.reply()); } catch (e) { return json(res, 502, { error: e.message }); } }
  if (url.pathname === '/api/metals') { try { return json(res, 200, await metalsNow()); } catch (e) { return json(res, 502, { error: e.message }); } }
  if (url.pathname.startsWith('/api/chart/')) { // { kind, points:[[t,price,volume?]], first/last dates }
    const sym = decodeURIComponent(url.pathname.slice(11)).replace(/[^\w\-]/g, '_'), range = (url.searchParams.get('range') || '1D').toUpperCase();
    if (range === '1D') { const pts = todaysIntraday(intra[sym] || []).map(([t, p]) => [t, p]); return json(res, 200, { symbol: sym, kind: 'intraday', range, points: pts, date: todayKey() }); }
    const h = readJson('history/' + sym + '.json'); let rows = h ? h.daily : []; const since = url.searchParams.get('from'); let adjustments = [];
    // This instance's own history/<sym>.json can be a few days behind whichever instance last ran the sync (ephemeral
    // per-instance disk — see fsCache.js). For short ranges (1W/1M) that staleness can filter every row out below and
    // return an empty chart even though the symbol is perfectly fine. Top up with the shared Firestore tail (last 70
    // days, refreshed every sync) whenever it reaches further than what's on local disk.
    if (FSC && (!rows.length || rows.at(-1)[0] < new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10))) {
      try { const tail = await fsRead('hist:' + sym, () => null); if (tail && tail.daily && tail.daily.length && (!rows.length || tail.daily.at(-1)[0] > rows.at(-1)[0])) {
        rows = rows.filter(r => r[0] < tail.daily[0][0]).concat(tail.daily); } } catch (e) { }
    }
    { const pre = PREDECESSOR[sym], ph = pre && rows.length ? readJson('history/' + pre.sym + '.json') : null; if (ph) { const f = url.searchParams.get('adj') === '0' ? 1 : 1 / pre.ratio; rows = ph.daily.filter(r => r[0] < rows[0][0]).map(r => f === 1 ? r : [r[0], ...[1, 2, 3, 4].map(k => +(r[k] * f).toFixed(4)), Math.round((r[5] || 0) / f), r[6] == null ? r[6] : +(r[6] * f).toFixed(4)]).concat(rows); } } if (url.searchParams.get('adj') !== '0') { const a = splitAdjust(rows, sym); rows = a.rows; adjustments = a.events; }
    if (since) rows = rows.filter(r => r[0] >= since); else if (range === 'YTD') rows = rows.filter(r => r[0] >= todayKey().slice(0, 4) + '-01-01'); else if (RANGE_DAYS[range]) { const from = new Date(Date.now() - RANGE_DAYS[range] * 864e5).toISOString().slice(0, 10); rows = rows.filter(r => r[0] >= from); }
    return json(res, 200, { symbol: sym, kind: 'daily', range, adjustments: adjustments.filter(e => !rows.length || e.date > rows[0][0]), points: rows.map(r => [Math.floor(Date.parse(r[0] + 'T12:00:00+05:00') / 1000), r[4], r[5], r[1], r[2], r[3]]) }); // t, close, volume, open, high, low
  }
  if (url.pathname === '/api/etf' || url.pathname.startsWith('/api/etf/')) return json(res, 200, ETF.reply(decodeURIComponent(url.pathname.slice(9))));
  if (url.pathname === '/api/screener') { // live from PSX, falls back to the saved crawl
    try { const stocks = await cached('screener', async () => ETF.merge(P.parseScreener(await P.get('/screener'))), ttlScreener()); return json(res, 200, { live: true, count: stocks.length, stocks, fetchedAt: snap.screener ? snap.screener.at : Date.now() }); }
    catch (e) { const s = readJson('json/screener.json'); if (s && Array.isArray(s.stocks)) s.stocks = ETF.merge(s.stocks); return s ? json(res, 200, { live: false, ...s }) : json(res, 502, { error: e.message }); }
  }
  if (url.pathname === '/api/prices') { // tiny prices-only feed: { at, live, p: { SYMBOL: [price, change %] } }. With ?since=<at> an unchanged feed answers with a few bytes
    try { const stocks = await cached('screener', async () => ETF.merge(P.parseScreener(await P.get('/screener'))), ttlScreener()), at = snap.screener ? snap.screener.at : Date.now();
      if (+url.searchParams.get('since') === at) return json(res, 200, { at, unchanged: true });
      const p = {}; stocks.forEach(x => { p[baseSym(x.symbol)] = [x.price, x.changePct]; }); return json(res, 200, { at, live: true, count: stocks.length, p }); }
    catch (e) { return json(res, 502, { error: e.message }); }
  }
  if (url.pathname === '/api/index') { // light and fast: every index with exact points, high, low, volume, plus the market summary
    try { return json(res, 200, await cached('index', liveIndex, ttlIndex())); } catch (e) { return json(res, 502, { error: e.message }); }
  }
  if (url.pathname === '/api/indices') {
    try { const t = await cached('indices', async () => P.tablesOf(await P.get('/indices')), ttlIndex()); return json(res, 200, { live: true, rows: t[0] || [] }); }
    catch (e) { const s = readJson('json/indices.json'); return s ? json(res, 200, { live: false, rows: s.tables[0] || [] }) : json(res, 502, { error: e.message }); }
  }
  if (url.pathname === '/api/logos') { // { SYMBOL: 'file.ext' } for every logo saved in psx-data/logos
    let out = {}; try { fs.readdirSync(path.join(DATA, 'logos')).forEach(f => { const m = f.match(/^(.+)\.(png|jpe?g|webp|svg)$/i); if (m) out[m[1].toUpperCase()] = f; }); } catch (e) { }
    return json(res, 200, out);
  }
  if (url.pathname.startsWith('/logos/')) {
    const f = path.join(DATA, 'logos', path.basename(decodeURIComponent(url.pathname)));
    return fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': types[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'public, max-age=86400' }); res.end(d); });
  }
  if (url.pathname.startsWith('/api/facevalue/')) { const sym = decodeURIComponent(url.pathname.slice(15)).replace(/[^\w\-]/g, '_'), f = faceInfo(sym); return json(res, 200, { symbol: sym, faceValue: f.now, original: f.base, splits: f.splits.map(s => ({ date: s.date, ratio: s.ratio })) }); }
  if (url.pathname.startsWith('/api/actions/')) { const sym = decodeURIComponent(url.pathname.slice(13)).replace(/[^\w\-]/g, '_'), f = faceInfo(sym); // each dividend gets the face value in force at its book closure and the real Rs per share
    const combo = await fsRead(sym, () => ({ actions: readJson('announcements/actions/' + sym + '.json') || [], recent: readJson('announcements/recent-by-symbol/' + sym + '.json') || [] })), list = combo.actions || [];
    return json(res, 200, list.map(e => e.dividends && e.dividends.length ? { ...e, faceValue: f.at(e.bookFrom || e.date), perShare: e.dividends.map(d => +(d.pct / 100 * f.at(e.bookFrom || e.date)).toFixed(4)) } : e)); } // dividends, bonus / right issues, book closures
  if (url.pathname === '/api/upcoming') return json(res, 200, await fsRead('upcoming', () => readJson('json/upcoming-events.json') || { events: [] }));
  if (url.pathname === '/api/dividend-watch') return json(res, 200, await fsRead('dividendWatch', () => readJson('json/dividend-watch.json') || { entries: [] })); // regular payers whose next dividend looks overdue vs their own history (psx-data/build-corporate-actions.js)
  // Cloud Run only grants CPU while a request is in flight — the setTimeout/setInterval syncs below this point
  // can stall for a long time on a lightly-trafficed instance, since there's no request keeping CPU allocated
  // for them to run on. This lets an external scheduler (Cloud Scheduler, free tier) force a sync to run and
  // finish *inside* a real request instead, which gets normal CPU allocation under the default billing model —
  // no "always-on CPU" setting, no extra cost. Key = env CRON_KEY; unset means this route is disabled.
  if (url.pathname === '/api/cron/sync') {
    if (!CRON_KEY || (url.searchParams.get('key') || req.headers['x-cron-key']) !== CRON_KEY) { res.writeHead(403); return res.end('forbidden'); }
    const results = {};
    try { await syncAnnouncements(); results.announcements = 'ok'; } catch (e) { results.announcements = 'failed: ' + e.message; }
    try { await syncHistory(); results.history = 'ok'; } catch (e) { results.history = 'failed: ' + e.message; }
    try { await syncFundNav(); results.fundNav = 'ok'; } catch (e) { results.fundNav = 'failed: ' + e.message; }
    try { await syncReitAnnouncements(); await rebuildCorporateActions(); results.reitAnnouncements = 'ok'; } catch (e) { results.reitAnnouncements = 'failed: ' + e.message; }
    try { await pushCacheToFirestore(); results.firestoreCache = 'ok'; } catch (e) { results.firestoreCache = 'failed: ' + e.message; }
    return json(res, 200, { syncedAt: new Date().toISOString(), ...results });
  }
  // Price alerts need a much tighter cadence than the other syncs (every minute, to match push.js's own tick interval) — a separate route and a separate, more frequent Cloud Scheduler job, same CRON_KEY.
  if (url.pathname === '/api/cron/push') {
    if (!CRON_KEY || (url.searchParams.get('key') || req.headers['x-cron-key']) !== CRON_KEY) { res.writeHead(403); return res.end('forbidden'); }
    if (!PUSH) return json(res, 200, { ran: false, reason: 'no FB_PROJECT (not running on Cloud Run)' });
    try { await PUSH.tick(); return json(res, 200, { ran: true, at: new Date().toISOString() }); } catch (e) { return json(res, 500, { ran: false, error: e.message }); }
  }
  if (url.pathname === '/api/fund-nav') return json(res, 200, await fsRead('fundNav', () => readJson('json/fund-nav.json') || { bySymbol: {} })); // UBL Fund Managers' daily NAV (psx-data/fetch-fund-nav.js); other AMCs stay manual
  if (url.pathname === '/api/rates') return json(res, 200, readJson('json/rates.json') || { latest: {} });
  if (url.pathname === '/api/holidays') return json(res, 200, readJson('json/market-holidays.json') || { holidays: [] });
  if (url.pathname.startsWith('/api/announcements/')) { const sym = decodeURIComponent(url.pathname.slice(19)).replace(/[^\w\-]/g, '_'); const combo = await fsRead(sym, () => ({ actions: readJson('announcements/actions/' + sym + '.json') || [], recent: readJson('announcements/recent-by-symbol/' + sym + '.json') || [] })); return json(res, 200, combo.recent || []); }
  if (url.pathname === '/api/stats52') { const d = readJson('json/stats52.json'); return d ? json(res, 200, d) : json(res, 404, { error: 'run node psx-data/build-52w.js' }); }
  if (url.pathname === '/api/sectors') return json(res, 200, readJson('json/sectors.json') || {});
  if (url.pathname === '/api/kse-weights') return json(res, 200, readJson('json/kse100-weights.json') || {}); // real PSX-published KSE-100 index weights (psx-data/build-kse100-weights.js), symbol -> weight %
  if (url.pathname === '/api/market-daily') { const d = readJson('json/market-daily.json'); if (!d) return json(res, 404, { error: 'run node psx-data/build-downloads.js' }); const e = eodNow(d); return json(res, 200, { tradingDate: e.date || d.tradingDate, companies: e.companies, sectorStats: d.sectorStats, kse100: d.kse100 }); } // `top`/`zeroVolume` dropped: nothing reads them, they're only as fresh as the manual build-downloads.js run (not auto-synced like the rest of this data), and the dashboard's own gainers/losers list is already computed live from real-time prices
  if (url.pathname.startsWith('/api/company/')) {
    const sym = decodeURIComponent(url.pathname.slice(13)).replace(/[^\w\-]/g, '_');
    const c = await companyData(sym); if (c) return json(res, 200, c); res.writeHead(204); return res.end(); // no page for this symbol (ETFs, suffix symbols)
  }
  if (url.pathname === '/api/page') { const k = (url.searchParams.get('name') || '').replace(/[^\w\-]/g, ''); const d = readJson('json/' + k + '.json'); return d ? json(res, 200, d) : json(res, 404, { error: 'unknown' }); }
  if (url.pathname === '/api/quotes') {
    const syms = [...new Set((url.searchParams.get('symbols') || '').toUpperCase().split(',').filter(s => /^[A-Z0-9]{1,12}$/.test(s)))].slice(0, 80);
    const data = await quotes(syms);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ fetchedAt: Date.now(), quotes: data }));
  }
  if (url.pathname === '/m') { res.writeHead(302, { Location: '/m/' + url.search }); return res.end(); } // the phone app, exported as a web page (native/zarfolio-app, ZARFOLIO_BASE=/m)
  let rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname); if (rel.endsWith('/')) rel += 'index.html';
  const f = path.join(__dirname, rel);
  if (!f.startsWith(__dirname)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'text/plain', 'Cache-Control': url.pathname.startsWith('/assets/') ? 'public, max-age=86400' : 'no-cache' }); res.end(d); // always revalidate so edits show up immediately
  });
}).listen(process.env.PORT || 8876, '127.0.0.1', () => console.log('Zarfolio server on port ' + (process.env.PORT || 8876)));

// price alerts while the phone app is closed: reads each user's small users/<uid>/state/push document and sends an Expo push notification when a level is reached (market hours only, Cloud Run only)
// Its own setInterval(tick, 60e3) inside push.js has the exact same problem as the other background syncs below —
// Cloud Run only grants CPU while a request is in flight, so that timer can go a long time without ever actually
// running on a lightly-trafficked instance (confirmed 2026-11-22: a user saw zero price-alert notifications for 25
// days). /api/cron/push lets an external scheduler drive it every minute instead, the same fix already applied to
// announcements/history/fund-nav/REIT syncs via /api/cron/sync.
const PUSH = FB_PROJECT ? require('./push.js').createPush(FB_PROJECT, async () => { const stocks = await cached('screener', async () => ETF.merge(P.parseScreener(await P.get('/screener'))), ttlScreener()), p = {}; stocks.forEach(x => { p[baseSym(x.symbol)] = [x.price, x.changePct]; }); return p; }, () => MARKET.open) : null;

