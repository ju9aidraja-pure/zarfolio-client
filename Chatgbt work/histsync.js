// Keeps the daily price history (psx-data/history/SYM.json) up to date from the exchange's own daily "market summary" files.
// Used by psx-data/update-history.js (run by hand) and by serve.js (automatically after each session), so charts, risk figures and health scores
// always include the latest trading days. The files are small ZIP archives; Node's built-in zlib reads them, so no extra tool is needed.
const fs = require('fs'), path = require('path');
const MON = { JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06', JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12' };
const n = s => { const v = parseFloat(String(s).replace(/,/g, '')); return isNaN(v) ? null : v; };

function unz(buf) { // the daily files are single-file ZIP archives (deflate); read the first entry
  if (buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error('not a zip file');
  const start = 30 + buf.readUInt16LE(26) + buf.readUInt16LE(28); return require('zlib').inflateRawSync(buf.subarray(start), { finishFlush: require('zlib').constants.Z_SYNC_FLUSH });
}

const pkToday = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
const addDay = (iso, k) => new Date(Date.parse(iso + 'T00:00:00Z') + k * 86400e3).toISOString().slice(0, 10);

// last day present in the history folder (the most recent last date among a few busy symbols)
function lastDay(dir) {
  let best = '';
  for (const s of ['HUBC', 'OGDC', 'MEBL', 'FFC', 'UBL', 'ENGRO']) { try { const j = JSON.parse(fs.readFileSync(path.join(dir, s + '.json'), 'utf8')); const d = j.daily.at(-1)[0]; if (d > best) best = d; } catch (e) { } }
  return best;
}

function parseSummary(text) { // -> { 'YYYY-MM-DD': { SYM: [open, high, low, close, volume, ldcp] } }
  const days = {};
  for (const l of text.replace(/\r/g, '').split('\n')) { const x = l.split('|'), m = (x[0] || '').match(/^(\d{2})([A-Z]{3})(\d{4})$/); if (!m || x.length < 10 || !MON[m[2]]) continue; const d = `${m[3]}-${MON[m[2]]}-${m[1]}`; (days[d] = days[d] || {})[x[1]] = [n(x[4]), n(x[5]), n(x[6]), n(x[7]), n(x[8]), n(x[9])]; }
  return days;
}

// download every published trading day after the last one on disk and append it to each symbol's file
async function catchUp(dataDir, log = () => { }) {
  const hist = path.join(dataDir, 'history'), added = []; let last = lastDay(hist); if (!last) return { added, last: null };
  const today = pkToday(), UA = { headers: { 'User-Agent': 'Mozilla/5.0 (personal portfolio tracker)' } };
  for (let d = addDay(last, 1); d <= today; d = addDay(d, 1)) {
    const dow = new Date(d + 'T00:00:00Z').getUTCDay(); if (dow === 0 || dow === 6) continue;
    let r; try { r = await fetch(`https://dps.psx.com.pk/download/mkt_summary/${d}.Z`, UA); } catch (e) { log('network error ' + d + ' ' + e.message); break; }
    if (!r.ok) { log('no file for ' + d + ' (' + r.status + ')'); continue; } // holiday, or today's file is not published yet
    const days = parseSummary(unz(Buffer.from(await r.arrayBuffer())).toString('latin1')), rows = days[d]; if (!rows) { log('file for ' + d + ' had no rows'); continue; }
    let touched = 0;
    for (const [sym, row] of Object.entries(rows)) {
      const f = path.join(hist, sym.replace(/[^\w\-]/g, '_') + '.json'); let j; try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { j = { symbol: sym, fields: ['date', 'open', 'high', 'low', 'close', 'volume', 'ldcp'], daily: [] }; }
      if (j.daily.length && j.daily.at(-1)[0] >= d) continue; if (row[3] == null) continue; j.daily.push([d, ...row]); fs.writeFileSync(f, JSON.stringify(j)); touched++;
    }
    added.push(d); log(`added ${d}: ${touched} symbols`);
  }
  return { added, last: added.at(-1) || last };
}
module.exports = { catchUp, unz, parseSummary, lastDay };
