// Keeps the exchange-announcement archive, the corporate actions (dividends, bonus / right issues, book closures, AGMs) and the upcoming-events list current.
// The exchange publishes the whole archive (1998 to today) as one zipped file (about 2 MB); it is downloaded after each session and again on start, then
// psx-data/announcements/*, psx-data/announcements/actions/* and psx-data/json/upcoming-events.json are rebuilt from it (same rules as psx-data/organize.js and build-corporate-actions.js).
// The disk of the cloud server starts over with every restart, so the whole thing runs on start as well: nothing has to be saved anywhere else.
const fs = require('fs'), path = require('path'), cp = require('child_process'), util = require('util');
const wf = (f, d) => { const t = f + '.tmp'; fs.writeFileSync(t, d); fs.renameSync(t, f); }; // write beside, then rename: a request never reads half a file
const URL_Z = 'https://dps.psx.com.pk/download/text/announceWithSymbol.lis.Z';
const MON = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };

// the file is called .Z but is a single-file ZIP archive (deflate), read with Node's own zlib
function unz(buf) {
  if (buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error('not a zip file');
  const start = 30 + buf.readUInt16LE(26) + buf.readUInt16LE(28); return require('zlib').inflateRawSync(buf.subarray(start), { finishFlush: require('zlib').constants.Z_SYNC_FLUSH });
}

function parse(text) {
  const recs = []; let cur = null;
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const f = line.split('|'); if (f.length < 5) continue; const [symbol, name, d, time] = f, t = f.slice(4).join('|').trim(), m = d.match(/^(\d{2})([A-Za-z]{3})(\d{4})$/); if (!m) continue;
    const date = `${m[3]}-${MON[m[2]] || '01'}-${m[1]}`, key = symbol + date + time;
    if (!cur || cur.key !== key) { cur = { key, symbol, name, date, time, lines: [] }; recs.push(cur); }
    if (t) cur.lines.push(t);
  }
  return recs.filter(r => r.lines.length).map(({ key, ...r }) => r);
}

function write(DATA, recs) {
  const A = path.join(DATA, 'announcements'), byYear = {}, bySym = {}; fs.mkdirSync(path.join(A, 'recent-by-symbol'), { recursive: true });
  recs.forEach(r => { const y = r.date.slice(0, 4); (byYear[y] = byYear[y] || []).push(r); (bySym[r.symbol] = bySym[r.symbol] || []).push(r); });
  Object.entries(byYear).forEach(([y, a]) => wf(path.join(A, y + '.jsonl'), a.map(r => JSON.stringify(r)).join('\n')));
  Object.entries(bySym).forEach(([s, a]) => wf(path.join(A, 'recent-by-symbol', s.replace(/[^\w\-]/g, '_') + '.json'), JSON.stringify(a.sort((x, y) => (y.date + y.time).localeCompare(x.date + x.time)).slice(0, 60))));
  wf(path.join(A, 'index.json'), JSON.stringify({ total: recs.length, years: Object.fromEntries(Object.entries(byYear).map(([y, a]) => [y, a.length])), symbols: Object.keys(bySym).length, format: 'JSONL: {symbol,name,date,time,lines[]}', syncedAt: new Date().toISOString() }));
}

// returns { records, last } ; throws on any trouble so the saved copy stays in use
async function sync(DATA, log = () => { }) {
  const r = await fetch(URL_Z, { headers: { 'User-Agent': 'Mozilla/5.0 (personal portfolio tracker)' }, signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const text = unz(Buffer.from(await r.arrayBuffer())).toString('latin1'), recs = parse(text);
  if (recs.length < 30000) throw new Error('archive looks incomplete (' + recs.length + ' records)'); // the real one has 43 000+; never replace the saved copy with a broken download
  write(DATA, recs);
  const script = path.join(DATA, 'build-corporate-actions.js'); if (fs.existsSync(script)) await util.promisify(cp.execFile)(process.execPath, [script], { timeout: 120000, maxBuffer: 1 << 24 });
  const last = recs.reduce((m, x) => (x.date > m ? x.date : m), ''); log('announcements ' + recs.length + ' records, newest ' + last); return { records: recs.length, last };
}
module.exports = { sync, unz, parse };
