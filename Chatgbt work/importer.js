// Import from broker PDFs, screenshots and CSV files.
// Three kinds of file are understood:
//   1. contract notes / trade confirmations (PDF or picture)  -> dated Buy and Sell trades with commission, taxes and CGT
//   2. holdings snapshots (screenshot of a broker app, PDF statement or CSV with symbol, shares and average cost) -> opening positions
//   3. trade-list CSV (date, symbol, type, shares, price, fees; the same layout Zarfolio exports)
// PDF text is read in the browser with pdf.js; pictures and scanned PDFs are read with Tesseract OCR (also in the browser).
// Both libraries are loaded from cdnjs the first time they are needed, so nothing is uploaded: the files never leave this device.
// The result is a preview the user can edit, delete from and add to; only "Add to portfolio" changes any data.
// Loaded before app.js; uses app.js helpers (STOCKS, S, getPf, save, render, uid, fmt, num, esc, today, cashEffect, tradeCmp) at call time.

const IMP = { cb: null, rows: [], hrows: [], drows: [], want: '', mode: null, asOf: '', files: [], pfId: null, busy: false, text: '', msg: '', done: '', conflict: 'add' };
const IMP_LIBS = { pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', pdfWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js', ocr: 'https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/5.1.0/tesseract.min.js' };
const loadScript = src => new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = () => rej(new Error('Could not load ' + src.split('/').slice(-1)[0] + '. Check your internet connection.')); document.head.appendChild(el); });
const ensurePdf = async () => { if (!window.pdfjsLib) await loadScript(IMP_LIBS.pdf); pdfjsLib.GlobalWorkerOptions.workerSrc = IMP_LIBS.pdfWorker; return pdfjsLib; };
let ocrWorker = null;
const ensureOcr = async (setMsg) => { if (!window.Tesseract) await loadScript(IMP_LIBS.ocr); if (!ocrWorker) { setMsg('Starting the text reader (first use downloads about 4 MB of language data)…'); ocrWorker = await Tesseract.createWorker('eng'); try { await ocrWorker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' }); } catch (e) { } } return ocrWorker; };

// ---------- reading files into lines of cells ----------
async function pdfLines(file, setMsg) {
  const lib = await ensurePdf(), doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise, lines = []; let chars = 0;
  for (let p = 1; p <= doc.numPages; p++) {
    setMsg(`Reading PDF page ${p} of ${doc.numPages}…`);
    const tc = await (await doc.getPage(p)).getTextContent(), rows = [];
    tc.items.filter(i => i.str.trim()).forEach(i => { const y = i.transform[5], x = i.transform[4]; let r = rows.find(r => Math.abs(r.y - y) < 3); if (!r) rows.push(r = { y, items: [] }); r.items.push({ x, w: i.width, s: i.str.trim() }); });
    rows.sort((a, b) => b.y - a.y).forEach(r => { r.items.sort((a, b) => a.x - b.x); const cells = []; let last = null;
      r.items.forEach(it => { if (last && it.x - (last.x + last.w) < 3) { last.s += ' ' + it.s; last.w = it.x + it.w - last.x; } else cells.push(last = { ...it }); }); const c = cells.map(x => x.s); chars += c.join('').length; lines.push({ cells: c, xs: cells.map(x => x.x), text: c.join('  '), page: p }); });
  }
  if (chars >= 40) return lines;
  // scanned PDF: draw each page and read it like a screenshot
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) { setMsg(`Scanning PDF page ${p} of ${doc.numPages}…`); const page = await doc.getPage(p), vp = page.getViewport({ scale: 2.2 }), cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
    await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; out.push(...await ocrLines(cv, setMsg)); }
  return out;
}
// Prepare a picture for the text reader: dark-mode screenshots are inverted, then table borders (long dark runs) are painted white and the picture goes black and white.
function cleanCanvas(cv) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, img = g.getImageData(0, 0, W, H), d = img.data, lum = new Uint8Array(W * H); let sum = 0;
  for (let i = 0; i < W * H; i++) { const v = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11; lum[i] = v; sum += v; }
  const inv = sum / (W * H) < 125, dark = new Uint8Array(W * H); // a dark background means light text: flip so that the text is the dark part
  for (let i = 0; i < W * H; i++) dark[i] = (inv ? 255 - lum[i] : lum[i]) < (inv ? 150 : 200) ? 1 : 0;
  const wipe = new Uint8Array(W * H), minRun = Math.max(60, Math.round(W / 22));
  for (let y = 0; y < H; y++) { let s = -1; for (let x = 0; x <= W; x++) { const on = x < W && dark[y * W + x]; if (on && s < 0) s = x; if (!on && s >= 0) { if (x - s >= minRun) for (let k = s; k < x; k++) wipe[y * W + k] = 1; s = -1; } } }
  const minV = Math.max(40, Math.round(H / 30));
  for (let x = 0; x < W; x++) { let s = -1; for (let y = 0; y <= H; y++) { const on = y < H && dark[y * W + x]; if (on && s < 0) s = y; if (!on && s >= 0) { if (y - s >= minV) for (let k = s; k < y; k++) wipe[k * W + x] = 1; s = -1; } } }
  for (let i = 0; i < W * H; i++) { const v = wipe[i] ? 255 : (inv ? 255 - lum[i] : lum[i]); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0); return cv;
}
async function ocrLines(source, setMsg) {
  const w = await ensureOcr(setMsg); setMsg('Reading the text from the image…'); let { data } = await w.recognize(source, {}, { blocks: true }); const lines = [];
  if (source instanceof HTMLCanvasElement && true) { // a dark-mode or bordered screenshot: clean it up (invert, remove table lines) and keep whichever reading is more certain
    setMsg('Cleaning up the picture and reading it again…'); const c = document.createElement('canvas'); c.width = source.width; c.height = source.height; c.getContext('2d').drawImage(source, 0, 0); const d2 = (await w.recognize(cleanCanvas(c), {}, { blocks: true })).data; if ((d2.confidence || 0) >= (data.confidence || 0) - 3) data = d2; }
  const rawLines = data.lines || (data.blocks || []).flatMap(b => (b.paragraphs || []).flatMap(p => p.lines || []));
  rawLines.forEach(l => { const words = (l.words || []).filter(x => x.text.trim()); if (!words.length) return; const cells = []; let cur = null, hs = words.map(x => x.bbox.y1 - x.bbox.y0), h = hs.reduce((a, b) => a + b, 0) / hs.length || 12;
    words.forEach(x => { if (cur && x.bbox.x0 - cur.x1 < h * 1.1) { cur.s += ' ' + x.text; cur.x1 = x.bbox.x1; } else cells.push(cur = { s: x.text, x0: x.bbox.x0, x1: x.bbox.x1 }); }); const c = cells.map(x => x.s);
    lines.push({ cells: c, xs: cells.map(x => x.x0), x1s: cells.map(x => x.x1), y: (l.bbox.y0 + l.bbox.y1) / 2, h, text: c.join('  ') }); });
  return lines;
}
const imageCanvas = file => new Promise((res, rej) => { const url = URL.createObjectURL(file), im = new Image(); im.onload = () => { const k = im.width < 700 ? 4 : im.width < 1400 ? 2.5 : im.width < 2800 ? 1.6 : 1, cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k); const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); res(cv); }; im.onerror = () => rej(new Error('Could not open the image ' + file.name)); im.src = url; });

// CSV: quotes, BOM and comma / semicolon / tab separators
function csvRows(text) {
  text = text.replace(/^﻿/, ''); const first = text.split(/\r?\n/, 1)[0], sep = [',', ';', '\t'].map(c => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0], rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === sep) { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); if (row.some(x => x.trim())) rows.push(row); row = []; cur = ''; } else cur += c; }
  row.push(cur); if (row.some(x => x.trim())) rows.push(row); return rows;
}
const csvLines = text => { const l = csvRows(text).map(r => { const cells = r.map(x => x.trim()); return { cells, text: cells.join('  '), csv: true }; }); l.kind = 'csv'; return l; };
function sheetLines(xml) { // SpreadsheetML: every <Row> becomes a line of cells (ss:Index skips blank cells)
  const dec = x => x.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'"), out = [];
  for (const m of xml.matchAll(/<Row[^>]*>([\s\S]*?)<\/Row>/g)) { const cells = []; let i = 0; for (const c of m[1].matchAll(/<Cell([^>]*?)(?:\/>|>([\s\S]*?)<\/Cell>)/g)) { const ix = /ss:Index="(\d+)"/.exec(c[1]); if (ix) i = +ix[1] - 1; const d = /<Data[^>]*>([\s\S]*?)<\/Data>/.exec(c[2] || ''); cells[i++] = d ? dec(d[1]).trim() : ''; }
    while (cells.length && cells.at(-1) === '') cells.pop(); const cs = Array.from(cells, x => x ?? ''); if (cs.some(x => x !== '')) out.push({ cells: cs, text: cs.filter(x => x !== '').join('  ') }); }
  out.kind = 'xls'; return out;
}
async function readFile(file, setMsg) {
  if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) { const l = await pdfLines(file, setMsg); l.kind = 'pdf'; return l; }
  if (/^image\//.test(file.type) || /\.(png|jpe?g|webp|bmp|gif)$/i.test(file.name)) { const l = await ocrLines(await imageCanvas(file), setMsg); l.kind = 'img'; return l; }
  if (/^pasted text/i.test(file.name)) return textLines(await file.text());
  if (/\.(xls|xml)$/i.test(file.name) || /excel|xml/i.test(file.type)) { const t = await file.text(); if (/<Workbook[\s>]/.test(t)) return sheetLines(t); if (/\.(xls|xml)$/i.test(file.name)) throw new Error(file.name + ' is an Excel file this reader cannot open: save it as CSV or PDF.'); }
  if (/csv|text\/plain|excel/i.test(file.type) || /\.(csv|txt|tsv)$/i.test(file.name)) { const t = await file.text(); return /\.csv$|\.tsv$/i.test(file.name) || /[,\t;]/.test(t.split('\n').slice(0, 5).join('\n')) ? csvLines(t) : textLines(t); }
  throw new Error(file.name + ' is not a PDF, a picture, an Excel file or a CSV file.');
}

// ---------- parsing ----------
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const monthNo = w => MONTHS[w.slice(0, 4).toLowerCase()] || MONTHS[w.slice(0, 3).toLowerCase()] || 0;
const iso = (y, m, d) => { if (y < 100) y += 2000; if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null; return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; };
function findDate(text) {
  let m = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/); if (m) return { d: iso(+m[1], +m[2], +m[3]), s: m[0] };
  m = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*[\s\-,\/.]\s*([A-Za-z]{3,9})\.?\s*[\s\-,\/.]\s*(\d{2,4})\b/); if (m && monthNo(m[2])) { const r = iso(+m[3], monthNo(m[2]), +m[1]); if (r) return { d: r, s: m[0] }; }
  m = text.match(/\b(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{2,4})\b/); if (m) { let d = +m[1], mo = +m[2]; if (mo > 12 && d <= 12) [d, mo] = [mo, d]; const r = iso(+m[3], mo, d); if (r) return { d: r, s: m[0] }; }
  m = text.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/); if (m && monthNo(m[1])) { const r = iso(+m[3], monthNo(m[1]), +m[2]); if (r) return { d: r, s: m[0] }; }
  return null;
}
const numTokens = s => [...s.matchAll(/\(?-?\d{1,3}(?:,\d{3})+(?:\.\d+)?\)?|\(?-?\d+(?:\.\d+)?\)?/g)].map(m => { const t = m[0], neg = /^\(.*\)$/.test(t) || /^-/.test(t.replace('(', '')); const v = parseFloat(t.replace(/[(),\-]/g, '')); return { v: neg ? -v : v, raw: t, int: !/\./.test(t) }; }).filter(n => !isNaN(n.v));
const numOf = s => { const n = numTokens(String(s ?? ''))[0]; return n ? n.v : null; };
const STOP = new Set(['BUY', 'SELL', 'SOLD', 'BOUGHT', 'CDC', 'CGT', 'SST', 'NET', 'FED', 'CVT', 'WHT', 'TAX', 'PSX', 'SECP', 'NCCPL', 'ALL', 'TOTAL', 'DATE', 'RATE', 'QTY', 'LTD', 'PKR', 'RS', 'NO', 'ID', 'FEE', 'FEES', 'ACCOUNT', 'SALE', 'PURCHASE', 'BOT', 'THE', 'AND', 'OF', 'ON', 'IN', 'TO', 'A', 'B', 'S', 'PRICE', 'SHARES', 'COST', 'AVG', 'VALUE', 'MARKET']);
let impNames = null;
const knownSyms = () => new Set(STOCKS.map(s => s.s));
const lev = (a, b) => { if (a === b) return 0; if (Math.abs(a.length - b.length) > 2) return 9; const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
const symbolIn = (cells, text) => {
  const known = knownSyms();
  for (const c of cells) { const t = c.toUpperCase().replace(/[^A-Z0-9\-& ]/g, ' ').trim(); if (known.has(t) && !STOP.has(t)) return t; }
  let tokHit = null; for (const tok of text.toUpperCase().split(/[^A-Z0-9\-&]+/)) if (tok.length >= 2 && known.has(tok) && !STOP.has(tok)) { tokHit = tok; break; }
  if (!impNames) impNames = STOCKS.map(s => [s.s, String(s.n || '').toLowerCase().replace(/&amp;/g, '&').replace(/\b(limited|ltd|company|co|corporation|corp|pakistan)\b/g, ' ').replace(/[^a-z0-9& ]/g, ' ').replace(/\s+/g, ' ').trim()]).filter(x => x[1].length >= 6).sort((a, b) => b[1].length - a[1].length);
  const low = ' ' + text.toLowerCase().replace(/[^a-z0-9& ]/g, ' ').replace(/\s+/g, ' ') + ' '; const hit = impNames.find(x => low.includes(' ' + x[1] + ' '));
  if (hit) return tokHit && tokHit !== hit[0] && hit[1].split(' ').length < 2 ? tokHit : hit[0];
  if (tokHit) return tokHit;
  const words = low.trim().split(' ').filter(w => !/^[\d,.]+$/.test(w)); const fz = impNames.find(x => { const nw = x[1].split(' '); if (nw.length < 2 && nw[0].length < 7) return false; for (let i = 0; i + nw.length <= words.length; i++) if (nw.every((w, k) => w === words[i + k] || (w.length >= 6 && lev(w, words[i + k]) <= (w.length >= 9 ? 2 : 1)))) return true; return false; }); return fz ? fz[0] : null;
};
const sideIn = (cells, text) => { for (const c of cells) { const t = c.trim().toUpperCase(); if (/^(B|BUY|BOUGHT|BOT|PURCHASE|PURCHASED)$/.test(t)) return 'BUY'; if (/^(S|SELL|SOLD|SALE)$/.test(t)) return 'SELL'; }
  const b = /\b(BUY|BOUGHT|PURCHASE[D]?|BOT)\b/i.test(text), s = /\b(SELL|SOLD|SALE)\b/i.test(text); return b && !s ? 'BUY' : s && !b ? 'SELL' : null; };
const HEAD = [['date', /^(trade\s*|txn\s*|transaction\s*)?date$/i], ['settle', /settle/i], ['qty', /\bqty\b|quantity|volume|shares|no\.?\s*of/i], ['skip', /brok\w*\.?\s*rate|comm\w*\s*(rate|%)|^rate\s*%|^brokerage?$|^broker$/i], ['comm', /brok\w*\.?\s*(amount|amt|comm|total)|commis|brokerage|^broker\b|^comm\b/i], ['rate', /\brate\b|price|avg|average/i], ['amount', /^(gross\s*)?(amount|value|consideration)|gross/i],
  ['cgt', /cgt|capital\s*gain/i], ['net', /\bnet\b/i], ['other', /s\.?s\.?t\b|sales\s*tax|\bfed\b|cvt|wht|withhold|cdc|regulat|secp|psx|ncc|levy|charges|\bfees?\b|\btax/i], ['symbol', /symbol|scrip|security|stock|company|ticker|instrument/i], ['side', /^(buy|sell|b\s*\/\s*s|type|side|trans|transaction|action|buy\/sell|b\/s)/i]];
const headerMap = cells => { const m = {}; let hits = 0; cells.forEach((c, i) => { for (const [k, re] of HEAD) if (re.test(c.trim())) { if (k === 'skip') break; if (!(k in m)) { m[k] = i; hits++; } else if (k === 'other') (m.others = m.others || []).push(i); else if (k === 'amount') m.net2 = i; break; } }); if (m.other != null) (m.others = m.others || []).unshift(m.other); return hits >= 3 && m.qty != null && (m.rate != null || m.amount != null) ? m : null; };
const CHARGE_RE = [['cgt', /\bcgt\b|capital\s*gains?/i], ['other', /s\.?s\.?t\b|sales\s*tax|\bfed\b|\bcvt\b|\bwht\b|withholding|\bcdc\b|regulatory|\bsecp\b|\bpsx\b|ncc?pl|levy|laga|service\s*charge|other\s*charges?|misc/i], ['comm', /commission|brokerage|broker\s*fee/i]]; // order matters: "Sales Tax on Commission" is a tax, not commission
const NOISE = /\breg\b|reg\.|registration|reg\s*no|\boffice\b|e-?mail|\bfax\b|\buan\b|\baddress\b|\bphone\b|\btel\b|www\.|cdc\s*id|cdc\s*inv|inv\s*\/\s*sub\s*a\s*\/\s*c|contract\s*#/i; // letterhead and account details are never trades or charges — "CDC INV/SUB A/C: 34579" is an account number, not a fee, despite containing "CDC"

function solveTriple(nums) { // find qty, rate, amount with qty * rate = amount
  let best = null;
  nums.forEach((q, qi) => { if (!q.int || q.v < 1 || q.v > 1e9) return; nums.forEach((p, pi) => { if (pi === qi || p.v <= 0 || p.v > 100000) return; nums.forEach((a, ai) => { if (ai === qi || ai === pi || a.v <= 0) return;
    const err = Math.abs(q.v * p.v - a.v); if (err <= Math.max(1.0, a.v * 0.0015) && (!best || err < best.err)) best = { err, qi, pi, ai }; }); }); });
  return best;
}
function subsetSum(vals, target, tol) { const n = Math.min(vals.length, 10); for (let mask = 1; mask < 1 << n; mask++) { let s = 0; for (let i = 0; i < n; i++) if (mask & (1 << i)) s += vals[i]; if (Math.abs(s - target) <= tol) return mask; } return 0; }

// Headings that wrap onto two or three printed lines ("Trade" over "Date", "Net" over "Amount") are put back together by their horizontal position.
function mergeHeader(lines) {
  let best = -1, bestHits = 0;
  lines.forEach((l, i) => { const hm = headerMap(l.cells); if (hm) { const hits = Object.keys(hm).filter(k => k !== 'others').length; if (hits > bestHits) { best = i; bestHits = hits; } } });
  if (best < 0) return null;
  const main = lines[best]; if (!main.xs) return { cells: main.cells, skip: new Set([best]) };
  const gaps = main.xs.slice(1).map((x, i) => x - main.xs[i]).filter(g => g > 0), thr = Math.max(12, Math.min(...gaps, 200) * 0.45), cols = main.cells.map((c, i) => ({ x: main.xs[i], parts: [[0, c]] })), skip = new Set([best]);
  for (let d = -2; d <= 2; d++) { if (!d) continue; const l = lines[best + d]; if (!l || !l.xs || !l.cells.every(c => c.length <= 18 && !/\d/.test(c))) continue; skip.add(best + d);
    l.cells.forEach((c, i) => { const x = l.xs[i]; let col = cols.filter(k => Math.abs(k.x - x) < thr).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0]; if (!col) cols.push(col = { x, parts: [] }); col.parts.push([d, c]); }); }
  cols.sort((a, b) => a.x - b.x);
  return { cells: cols.map(k => k.parts.sort((a, b) => a[0] - b[0]).map(p => p[1]).join(' ')), skip };
}
// A PDF can hold several contract notes one after another: each starts with its own heading and has its own date, charges and net amount.
const NOTE_HEAD = /memo\s+of\s+confirmation|contract\s+note|trade\s+confirmation|confirmation\s+of\s+(trade|execution)|purchase\s+memo|sale\s+memo|bill\s+of\s+(sale|purchase)/i;
function splitNotes(lines) { const at = []; lines.forEach((l, i) => { if (l.text.length < 90 && NOTE_HEAD.test(l.text)) at.push(i); }); return at.length < 2 ? [lines] : at.map((s, k) => lines.slice(s, at[k + 1] ?? lines.length)); }
function noteDate(lines) {
  for (let i = 0; i < lines.length; i++) if (/trade\s*date|date\s*of\s*(trade|execution)|executed\s*on|transaction\s*date/i.test(lines[i].text) && !/settle/i.test(lines[i].text.replace(/trade\s*date/ig, ''))) { const d = findDate(lines[i].text) || (lines[i + 1] && findDate(lines[i + 1].text)); if (d) return d.d; }
  for (const l of lines) if (!/settle|due|value\s*date|print|generated/i.test(l.text)) { const d = findDate(l.text); if (d) return d.d; }
  return null;
}
function parseNote(lines, docDate) {
  const trades = [], charges = { comm: 0, cgt: 0, other: 0 }; let net = null, perRow = { comm: 0, cgt: 0, other: 0 }, curDate = null;
  const mh = mergeHeader(lines), hdr = mh ? headerMap(mh.cells) : null, tdate = noteDate(lines) || docDate, whole = lines.map(l => l.text).join(' ');
  const pur = /\b(purchase|purchased|buy|bought)\s+(?:(order|trade|contract|transaction)s?\b|for\s+you\b)/i.test(whole), sal = /\b(sale|sold|sell|selling)\s+(?:(order|trade|contract|transaction)s?\b|for\s+you\b)/i.test(whole), sideDefault = pur && !sal ? 'BUY' : sal && !pur ? 'SELL' : null;
  // some PSX brokers print "Memo of Confirmation" with a fixed Gross Rate / Brokerage Rate / Net Rate / Brk / FED / CVT / WHT / Net column set whose three-line
  // wrapped heading is too irregular for the generic column-merge above to line up with the data row; each data row is read directly instead (qty, then the 8 figures in that fixed order)
  const isPsxMemo = /\bBrk\b[\s\S]{0,80}\bFED\b[\s\S]{0,80}\bCVT\b[\s\S]{0,80}\bWHT\b/i.test(whole);
  let secSide = null;
  lines.forEach((l, li) => {
    const text = l.text, cells = l.cells; { const w = text.replace(/\s+/g, '').toUpperCase(); if (text.length < 40 && /^(?:[A-Za-z]\s){3,}[A-Za-z]$/.test(text.trim())) secSide = /^(PURCHASE|BUY|BOUGHT)/.test(w) ? 'BUY' : /^(SALE|SELL|SOLD)/.test(w) ? 'SELL' : secSide; } if (mh && mh.skip.has(li)) return; if (NOISE.test(text.replace(/\bT\s*\+\s*\d+\s*reg(ular)?(\s+reg)?\b/ig, ' '))) return;
    const dt = findDate(text); if (dt) curDate = dt.d;
    let sym = symbolIn(cells, text), unlisted = false; let side = sideIn(cells, text);
    if (!sym && hdr && hdr.symbol != null && cells.length >= mh.cells.length - 1) { const c0 = String(cells[hdr.symbol] || '').trim().toUpperCase(); if (/^[A-Z][A-Z0-9]{1,9}$/.test(c0) && !STOP.has(c0)) { sym = c0; unlisted = true; } } // a ticker in the table's Security column that the market list does not carry (an ETF, for example)
    if (!sym && hdr && hdr.symbol != null && cells.length === mh.cells.length && /^[A-Za-z]{2,6}$/.test(cells[hdr.symbol] || '') && trades.length && trades.every(t => t.sym === trades[0].sym)) sym = trades[0].sym; // a symbol the reader misspelt ("EEE" for TELE) in a table that so far holds only one company
    const stripped = (dt ? text.replace(dt.s, ' ') : text).replace(/(\d{1,3}(?:,\d{3})+) (\d{2})\s*$/, '$1.$2').replace(/\bT\s*\+\s*\d+(?:\s*-\s*[A-Z]+)*\s*-?/ig, ' '), nums = numTokens(stripped); // OCR sometimes prints the last decimal point as a space; a settlement/clearing code like "T+1-NCSS-" is not trade data but its digit would otherwise be read as one
    if (sym && hdr) { // a Buy at a rate of zero for zero value, with no settlement date, is a bonus share issue (the Finqalab report lists them this way)
      const ti = cells.findIndex(c => /^(BUY|SELL)$/i.test(String(c).trim())); const nv = k => { const v = parseFloat(String(cells[ti + k] ?? '').replace(/,/g, '')); return isNaN(v) ? null : v; };
      if (ti >= 0 && /^BUY$/i.test(String(cells[ti]).trim()) && nv(1) === 0 && nv(3) === 0 && nv(2) > 0) { trades.push({ date: dt ? dt.d : tdate || curDate, type: 'BUY', sym, qty: nv(2), price: 0, comm: 0, other: 0, cgt: 0, action: 'BONUS', src: text, mapped: true, unlisted, alloc: false, merged: false }); return; }
    }
    if (sym && isPsxMemo && nums.length === 9 && nums[0].int) { // qty, Gross Rate, Brokerage Rate, Net Rate, Brk Amount, FED Amount, CVT Amount, WHT Amount, Net Amount
      const [q, grossRate, , , brkAmt, fedAmt, cvtAmt, whtAmt, netAmt] = nums.map(n => n.v), gross = q * grossRate, comm = +brkAmt.toFixed(2), other = +(fedAmt + cvtAmt + whtAmt).toFixed(2);
      const side = sideIn(cells, text) || secSide || sideDefault || (netAmt > gross ? 'BUY' : 'SELL');
      trades.push({ date: dt ? dt.d : tdate || curDate, type: side, sym, qty: q, price: +grossRate.toFixed(4), comm, other, cgt: 0, src: text, mapped: true, unlisted, alloc: false, merged: false, noteNet: netAmt, noteCalc: Math.abs(gross + (side === 'SELL' ? -1 : 1) * (comm + other)) });
      return;
    }
    if (sym && nums.length >= 2) {
      let q = null, p = null, a = null, comm = 0, other = 0, cgt = 0, rnet = null, mapped = false;
      let rc = cells; if (hdr && cells.length === mh.cells.length - 1) { const bi = mh.cells.findIndex(c => /house|a\/c|account|bill/i.test(c)); if (bi >= 0) rc = [...cells.slice(0, bi), '', ...cells.slice(bi)]; } // a blank column (House A/c.) is not printed on the row
      if (hdr && rc.length === mh.cells.length) { // use the printed column headings
        const n = i => i == null || rc[i] == null ? null : (numTokens(rc[i])[0] || {}).v ?? null;
        q = n(hdr.qty); p = n(hdr.rate); a = n(hdr.amount); if (q != null && p == null && a != null && q) p = a / q;
        const chg = (hdr.comm != null ? n(hdr.comm) || 0 : 0) + (hdr.others || []).reduce((t, i) => t + (n(i) || 0), 0) + (hdr.cgt != null ? n(hdr.cgt) || 0 : 0); // the amount column is the net, so the printed charges explain the difference
        if (q && p && (a == null || Math.abs(q * p - a) <= Math.max(1, a * 0.002) || Math.abs(q * p + chg - a) <= Math.max(0.06, a * 0.0005) || Math.abs(q * p - chg - a) <= Math.max(0.06, a * 0.0005))) { mapped = true; comm = hdr.comm != null ? n(hdr.comm) || 0 : 0; cgt = hdr.cgt != null ? n(hdr.cgt) || 0 : 0; other = (hdr.others || []).reduce((s, i) => s + (n(i) || 0), 0); rnet = hdr.net != null ? n(hdr.net) : null; } else q = p = a = null; }
      if (!mapped) { const t = solveTriple(nums); if (t) { q = nums[t.qi].v; p = nums[t.pi].v; a = nums[t.ai].v; const rest = nums.filter((_, i) => ![t.qi, t.pi, t.ai].includes(i)).map(x => x.int && !/,/.test(x.raw) && x.raw.replace(/\D/g, '').length >= 2 ? x.v / 100 : x.v).filter(v => v > 0); // money always prints two decimals, so a bare integer here is a decimal point the OCR lost
          const gross = q * p; // net = gross +/- charges: find the number that equals gross plus (or minus) a subset of the others
          for (let j = 0; j < rest.length && !rnet; j++) { const others = rest.filter((_, i) => i !== j), tgt = Math.abs(rest[j] - gross); if (tgt > 0.5 && tgt < gross * 0.08) { const mask = subsetSum(others, tgt, 0.06); if (mask) { rnet = rest[j]; other = others.reduce((s, v, i) => s + (mask & (1 << i) ? v : 0), 0); perRow.other += other; if (!side) side = rest[j] > gross ? 'BUY' : 'SELL'; } } } }
        else { const ints = nums.filter(n => n.int && n.v >= 1), dec = nums.filter(n => !n.int && n.v > 0); if (ints.length && dec.length) { q = ints[0].v; p = dec[0].v; } } }
      if (q && p) { const gross = q * p; side = side || secSide || sideDefault; if (!side && rnet) side = rnet > gross ? 'BUY' : 'SELL'; perRow.comm += comm; perRow.cgt += cgt; if (mapped) perRow.other += other;
        let derived = false; if (mapped && rnet && !comm && !other && !cgt) { const g0 = q * p, fee = side === 'SELL' ? g0 - rnet : side === 'BUY' ? rnet - g0 : 0; if (fee > 0.005 && fee < g0 * 0.08) { comm = +fee.toFixed(2); derived = true; } else if (!side && rnet) { side = rnet > g0 ? 'BUY' : 'SELL'; } }
        trades.push({ date: dt ? dt.d : tdate || curDate, type: side, sym, qty: q, price: p, comm, other, cgt, src: text, mapped, unlisted, alloc: false, merged: derived || (!mapped && !!rnet && comm + cgt === 0 && other > 0) }); }
    } else if (!sym) {
      const nm = text.match(/net\s*(amount|payable|receivable|value|settlement)[^\d]*([\d,]+\.\d+|[\d,]+)/i); if (nm) { net = parseFloat(nm[2].replace(/,/g, '')); return; }
      const label = CHARGE_RE.find(([, re]) => re.test(text)); if (label && !/^\s*total\b|total\s*(buy|sell|amount|value)/i.test(text)) { const n = numTokens(stripped).filter(x => x.v > 0); if (n.length) charges[label[0]] += n.at(-1).v; } }
  });
  // charges printed once for the whole note are shared out by trade value (commission and taxes over all trades, CGT over sales only); a category the rows already carry is left alone
  const gross = t => t.qty * t.price, all = trades.reduce((s, t) => s + gross(t), 0), sells = trades.filter(t => t.type === 'SELL').reduce((s, t) => s + gross(t), 0);
  ['comm', 'other', 'cgt'].forEach(k => { if (!(charges[k] > 0) || perRow[k] > 0 || !trades.length) return;
    trades.forEach(t => { const base = k === 'cgt' ? (t.type === 'SELL' ? sells : 0) : all; if (!base) return; t[k] = +(t[k] + charges[k] * (k === 'cgt' ? (t.type === 'SELL' ? gross(t) : 0) : gross(t)) / base).toFixed(2); t.alloc = true; }); });
  if (net != null && trades.length) { const calc = trades.reduce((s, t) => s + (t.type === 'SELL' ? -1 : 1) * (gross(t) + (t.type === 'SELL' ? -1 : 1) * (t.comm + t.other + t.cgt)), 0); trades.forEach(t => { t.noteNet = net; t.noteCalc = Math.abs(calc); }); }
  return trades;
}
function parseDocument(lines) {
  let docDate = null; lines.forEach(l => { if (!docDate && !/settle/i.test(l.text)) { const d = findDate(l.text); if (d) docDate = d.d; } });
  const trades = splitNotes(lines).flatMap(n => parseNote(n, docDate)); trades.forEach(t => { if (!t.date) t.date = docDate; });
  return { trades, docDate };
}

// ---------- holdings snapshots (screenshots, statements, CSV) ----------
const HH = [['cost', /total\s*cost|cost\s*(value|amount|basis)|invested|book\s*value|buy\s*value|purchase\s*(value|amount)/i], ['value', /market\s*value|mkt\s*value|current\s*value|present\s*value/i], ['avg', /avg|average|buy\s*(price|rate)|cost\s*(price|rate)|purchase\s*(price|rate)|^cost$/i], ['price', /current|last|ltp|market\s*(price|rate)|^price|close/i],
  ['qty', /^(quantity|qty|shares|units|holding|balance|no\.?\s*of\s*shares)|\bqty\b|quantity|\bshares\b/i], ['sym', /^(symbol|scrip|ticker|security|stock|instrument|code)\b|^company\s*(symbol|code)/i], ['name', /company|name/i]];
function holdHeader(cells) { const m = {}; cells.forEach((c, i) => { const t = c.trim(); for (const [k, re] of HH) if (re.test(t)) { if (!(k in m)) m[k] = i; break; } }); return m.qty != null && (m.avg != null || m.cost != null) && (m.sym != null || m.name != null) ? m : null; }
function tableHoldings(lines) {
  const hi = lines.findIndex(l => holdHeader(l.cells)); if (hi < 0) return []; const hm = holdHeader(lines[hi].cells), out = [];
  lines.slice(hi + 1).forEach(l => { const cells = l.cells; if (l.cells.length < 3) return; const sym = symbolIn(hm.sym != null && cells[hm.sym] ? [cells[hm.sym]] : cells, hm.sym != null && cells[hm.sym] ? cells[hm.sym] : l.text), exact = cells.length === lines[hi].cells.length; if (!sym) return;
    let q = null, p = null, c = null, live = null;
    if (exact) { q = numOf(cells[hm.qty]); p = hm.avg != null ? numOf(cells[hm.avg]) : null; c = hm.cost != null ? numOf(cells[hm.cost]) : null; live = hm.price != null ? numOf(cells[hm.price]) : null; if (q && !p && c) p = c / q; if (q && p && !c) c = q * p; }
    else { const t = solveTriple(numTokens(l.text.replace(/\b\d{4}\b(?=\s|$)/g, ''))); if (t) { const nums = numTokens(l.text); q = nums[t.qi].v; p = nums[t.pi].v; c = nums[t.ai].v; } }
    if (q > 0 && p > 0) out.push({ sym, qty: q, price: +p.toFixed(4), cost: c || q * p, live, verified: !!c && Math.abs(q * p - c) <= Math.max(1, c * 0.005), src: l.text }); });
  return out;
}
// Card layout (a broker app screenshot): every figure sits under its caption, so figures are matched to captions by position, one block per symbol.
function cardHoldings(lines) {
  const cells = []; lines.forEach(l => { if (l.y == null) return; l.cells.forEach((c, i) => cells.push({ s: c, x0: l.xs[i], x1: (l.x1s || [])[i] ?? l.xs[i] + c.length * (l.h || 12) * 0.6, y: l.y, h: l.h || 14 })); });
  if (!cells.length) return []; const known = knownSyms();
  let syms = cells.filter(c => { const t = c.s.trim().split(/\s+/)[0].toUpperCase().replace(/[^A-Z0-9\-&]/g, ''); return t.length >= 2 && known.has(t) && !STOP.has(t) && /^[A-Z0-9\-&]+$/.test(c.s.trim().split(/\s+/)[0]); }).map(c => ({ ...c, sym: c.s.trim().split(/\s+/)[0].toUpperCase().replace(/[^A-Z0-9\-&]/g, '') }));
  if (!syms.length) return []; const minX = Math.min(...syms.map(c => c.x0)), span = Math.max(...cells.map(c => c.x1)) - minX; syms = syms.filter(c => c.x0 < minX + span * 0.18).sort((a, b) => a.y - b.y);
  const LAB = { cost: /total\s*cost|^cost|invest/i, avg: /avg|average/i, qty: /hares|shar|qty|quant|units/i, value: /market\s*value|mkt/i, price: /^price|ltp|last/i };
  const isNum = c => /\d/.test(c.s) && /^[\sRs.,\d+\-%▲▼△▽()]*$/.test(c.s.replace(/rs\.?/ig, ''));
  return syms.map((sc, i) => { const lo = i ? (syms[i - 1].y + sc.y) / 2 : -Infinity, hi = i + 1 < syms.length ? (sc.y + syms[i + 1].y) / 2 : Infinity, blk = cells.filter(c => c.y >= lo && c.y < hi), got = {};
    Object.entries(LAB).forEach(([k, re]) => { const lab = blk.filter(c => re.test(c.s) && !isNum(c) && c.x0 > sc.x1 * 0.9 - 5 || (k === 'price' && re.test(c.s) && !isNum(c))).sort((a, b) => a.y - b.y)[0]; if (!lab) return;
      const tol = Math.max(40, lab.h * 3.5), v = blk.filter(c => isNum(c) && c.y > lab.y && c.y - lab.y < lab.h * 3.6 && Math.abs(c.x0 - lab.x0) < tol).sort((a, b) => a.y - b.y)[0]; if (v) got[k] = numOf(v.s); });
    let q = got.qty, p = got.avg, c = got.cost; if (q && !p && c) p = c / q; if (q && p && !c) c = q * p;
    return q > 0 && p > 0 ? { sym: sc.sym, qty: q, price: +p.toFixed(4), cost: c, live: got.price ?? null, verified: !!got.cost && Math.abs(q * p - got.cost) <= Math.max(2, got.cost * 0.005), src: blk.map(x => x.s).join(' ') } : null; }).filter(Boolean);
}
// trade-list CSV (the layout Zarfolio exports): date,symbol,type,shares,price,fees,action
function csvTrades(lines) {
  const hi = lines.findIndex(l => l.csv && l.cells.length >= 5 && /date/i.test(l.text) && /(type|side|b\/s)/i.test(l.text) && /(symbol|scrip|ticker)/i.test(l.text)); if (hi < 0) return null; const h = lines[hi].cells.map(c => c.toLowerCase()), ix = re => h.findIndex(c => re.test(c)), c = { date: ix(/date/), sym: ix(/symbol|scrip|ticker/), type: ix(/^(type|side|b\/s|buy\/sell)/), qty: ix(/shares|quantity|qty|units/), price: ix(/price|rate/), fee: ix(/fee|commission|brokerage/), cgt: ix(/cgt/), action: ix(/^action$/) };
  if (c.date < 0 || c.sym < 0 || c.qty < 0 || c.price < 0) return null;
  return lines.slice(hi + 1).filter(l => l.cells.length >= 4).map(l => { const x = l.cells, d = findDate(x[c.date] || ''); return { date: d ? d.d : '', type: c.type >= 0 ? sideIn([x[c.type] || ''], x[c.type] || '') : null, sym: String(x[c.sym] || '').toUpperCase().trim(), qty: numOf(x[c.qty]) || 0, price: numOf(x[c.price]) || 0, comm: c.fee >= 0 ? numOf(x[c.fee]) || 0 : 0, other: 0, cgt: c.cgt >= 0 ? numOf(x[c.cgt]) || 0 : 0, action: c.action >= 0 ? String(x[c.action] || '').trim().toUpperCase() : '', src: l.text, isDiv: c.type >= 0 && /div/i.test(x[c.type] || '') }; }).filter(t => !t.isDiv && t.sym && t.qty);
}
function csvDivs(lines) {
  const hi = lines.findIndex(l => l.csv && l.cells.length >= 5 && /date/i.test(l.text) && /(type|side|b\/s)/i.test(l.text) && /(symbol|scrip|ticker)/i.test(l.text)); if (hi < 0) return []; const h = lines[hi].cells.map(c => c.toLowerCase()), ix = re => h.findIndex(c => re.test(c)), c = { date: ix(/date/), sym: ix(/symbol|scrip|ticker/), type: ix(/^(type|side|b\/s|buy\/sell)/), qty: ix(/shares|quantity|qty|units/), price: ix(/price|rate/), fee: ix(/fee|commission|tax/), amount: ix(/^(amount|net amount|net)$/) };
  if (c.date < 0 || c.sym < 0 || c.type < 0) return [];
  return lines.slice(hi + 1).filter(l => l.cells.length >= 4 && /div/i.test(l.cells[c.type] || '')).map(l => { const x = l.cells, d = findDate(x[c.date] || ''), qty = c.qty >= 0 ? numOf(x[c.qty]) || '' : '', tax = c.fee >= 0 ? numOf(x[c.fee]) || 0 : 0, net = (c.amount >= 0 ? numOf(x[c.amount]) : null) || ((qty && c.price >= 0 ? (numOf(x[c.price]) || 0) * qty : 0)) || 0; return { date: d ? d.d : '', sym: String(x[c.sym] || '').toUpperCase().trim(), qty, rate: '', gross: net ? +(net + tax).toFixed(2) : '', tax: tax || '', net: net ? +net.toFixed(2) : '' }; }).filter(r => r.sym);
}

// ---------- dividends: a dividend statement, a payment advice, a screenshot of the dividend history, or pasted text ----------
function textLines(text) { const l = String(text || '').replace(/\r/g, '').split('\n').map(x => x.trim()).filter(Boolean).map(x => { const cells = x.split(/\t+|\s{2,}|\s\|\s/).map(c => c.trim()).filter(Boolean); return { cells, text: cells.join('  ') }; }); l.kind = 'txt'; return l; }
// lines that belong to a dividend section (or mention a dividend) are kept apart, so that dividend rows are not read as trades
function splitDiv(lines) {
  const rest = [], div = []; let sec = false;
  for (const l of lines) {
    if (l.text.length < 70 && /^dividend|dividend\s*(history|details|statement|income|payments?|received)/i.test(l.text)) { sec = true; div.push(l); continue; }
    if (sec && l.text.length < 70 && /contract|trade\s*confirmation|memo|holdings?|portfolio\s*summary|transactions?\b|commission|net\s*amount/i.test(l.text)) sec = false;
    if (sec || (/\bdividend\b/i.test(l.text) && /\d/.test(l.text))) div.push(l); else rest.push(l);
  }
  return { rest, div };
}
// CDC "Dividend / Zakat & Tax Deduction Summary": payment date | issue date | SYM - name | folio | warrant | filer | shares | gross | tax | JH tax | zakat | net
function cdcRow(l) {
  const c = (l.cells || []).map(x => String(x).trim()); if (c.length < 9) return null;
  const si = c.findIndex(x => /^[A-Z][A-Z0-9]{1,9}\s*-(\s|$)/.test(x)); if (si < 1) return null; const m = c[si].match(/^([A-Z][A-Z0-9]{1,9})\s*-/), dt = /^\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}$/.test(c[0]) ? findDate(c[0]) : null; if (!dt) return null;
  const nn = x => /^-?[\d,]*\.?\d+$/.test(String(x).trim()) ? parseFloat(String(x).replace(/,/g, '')) : null, t = c.slice(-6).map(nn); if (t.some(v => v == null)) return null;
  const [qty, gross, tax, jh, zakat, net] = t; if (!(gross > 0) || !(net > 0)) return null;
  return { date: dt.d, sym: m[1], qty: qty || '', rate: qty > 0 ? +(gross / qty).toFixed(4) : '', gross, tax: +(tax + jh).toFixed(2), zakat: +(+zakat).toFixed(2) || '', net, cdc: true };
}
function parseDividends(lines, strict) {
  const text = lines.map(l => l.text).join('\n');
  if (!/dividend/i.test(text) || /memo\s+of\s+confirmation|contract\s+note|trade\s+confirmation/i.test(text)) return [];
  let docDate = null; for (const l of lines) if (/payment\s*date|paid\s*on|date\s*of\s*payment|credit\s*date|value\s*date|payable\s*on/i.test(l.text)) { const d = findDate(l.text); if (d) { docDate = d.d; break; } }
  const out = []; let sec = false;
  for (const l of lines) {
    if (NOISE.test(l.text)) continue;
    if (l.text.length < 70 && /^dividend|dividend\s*(history|details|statement|income|payments?|received)/i.test(l.text)) { sec = true; continue; } if (l.text.length < 70 && /contract|trade\s*confirmation|memo|holdings?|portfolio\s*summary|transactions?\b/i.test(l.text)) sec = false;
    const cdc = cdcRow(l); if (cdc) { out.push(cdc); continue; }
    if (strict && !sec && !/\bdiv(idend)?\b/i.test(l.text)) continue;
    const sym = symbolIn(l.cells, l.text); if (!sym) continue;
    const dt = findDate(l.text); let body = dt ? l.text.replace(dt.s, ' ') : l.text; body = body.replace(new RegExp('\\b' + sym + '\\b', 'gi'), ' ');
    const nums = numTokens(body).filter(n => n.v > 0); if (!nums.length) continue;
    let qty = '', rate = '', gross = '', tax = '', net = '';
    const tri = solveTriple(nums);
    if (tri) { qty = nums[tri.qi].v; rate = nums[tri.pi].v; gross = nums[tri.ai].v; const rest = nums.filter((_, i) => ![tri.qi, tri.pi, tri.ai].includes(i)); let ok = false;
      for (const a of rest) for (const b of rest) if (!ok && a !== b && a.v <= gross * 0.5 && Math.abs(gross - a.v - b.v) <= Math.max(1, gross * 0.003)) { tax = a.v; net = b.v; ok = true; }
      if (!ok && rest.length) { const c = rest.filter(x => x.v < gross && x.v > gross * 0.4).sort((x, y) => y.v - x.v)[0]; if (c) { net = c.v; tax = +(gross - net).toFixed(2); } else { const t = rest.find(x => x.v < gross * 0.5); if (t) { tax = t.v; net = +(gross - tax).toFixed(2); } } }
      if (net === '') net = gross; }
    else {
      const lab = k => { const m = body.match(new RegExp('\\b' + k + '\\b[^\\d]{0,12}([\\d][\\d,]*\\.?\\d*)', 'i')); return m ? +m[1].replace(/,/g, '') : 0; };
      const lg = lab('gross'), lt = lab('(?:tax|wht|withholding)'), ln = lab('net');
      if (ln) { net = ln; gross = lg || (lt ? +(ln + lt).toFixed(2) : ''); tax = lt || (lg ? +(lg - ln).toFixed(2) : ''); }
      else if (lg) { gross = lg; tax = lt || ''; net = +(lg - (lt || 0)).toFixed(2); }
      else { const dec = nums.filter(n => !n.int && n.v > 0); // a table row with long ids and IBANs: the last two money amounts are gross and net dividend
        if (dec.length >= 2 && dec.at(-2).v >= dec.at(-1).v) { gross = dec.at(-2).v; net = dec.at(-1).v; tax = +(gross - net).toFixed(2); }
        else if (dec.length) net = dec.at(-1).v;
        else { const m = Math.max(...nums.map(n => n.v)); if (m < 10 || m > 1e8) continue; net = m; } }
    }
    out.push({ date: dt ? dt.d : docDate || '', sym, qty, rate, gross, tax, net });
  }
  const seen = new Set(); return out.filter(r => { const k = [r.sym, r.date, r.net].join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
}
const dRow = d => ({ id: uid(), include: true, date: d.date || '', sym: d.sym || '', qty: d.qty || '', rate: d.rate || '', gross: d.gross || '', tax: d.tax || '', zakat: d.zakat || '', net: d.net || '', cdc: !!d.cdc, manual: !!d.manual });
function divRecalc(r, f) { // keep shares x rate = gross, and gross - tax = net, while the user edits
  if (f === 'qty' || f === 'rate') { if (+r.qty > 0 && +r.rate > 0) r.gross = +(r.qty * r.rate).toFixed(2); }
  if (f === 'qty' || f === 'rate' || f === 'gross' || f === 'tax' || f === 'zakat') { if (+r.gross > 0) r.net = +(r.gross - (+r.tax || 0) - (+r.zakat || 0)).toFixed(2); const g = document.querySelector('tr[data-r="' + r.id + '"]'); if (g) { const set = (k, v) => { const i = g.querySelector('[data-f="' + k + '"]'); if (i && document.activeElement !== i) i.value = v; }; set('gross', r.gross); set('net', r.net); } }
}
// the shares a dividend is paid on are the ones held on the record date, weeks before the payment: accept the statement's share count if the portfolio held that many on the payment date or on any day around its trades in the 60 days before
function divQtyOk(pf, sym, date, qty) { const day = d => new Date(Date.parse(d + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10), win = new Date(Date.parse(date + 'T12:00:00Z') - 60 * 864e5).toISOString().slice(0, 10), days = new Set([date]);
  pf.trades.filter(t => t.sym === sym && t.date >= win && t.date <= date).forEach(t => { days.add(t.date); days.add(day(t.date)); }); return [...days].some(d => Math.abs(heldOn(pf, sym, d) - qty) <= 0.5); }
function dCheck(pf) { const out = {}, eff = { trades: [...pf.trades, ...IMP.rows.filter(t => t.include && t.sym && t.date && +t.qty > 0).map(t => ({ sym: t.sym, type: t.type, qty: +t.qty, date: t.date, id: t.id }))] }; // the shares held on a date include the trades being imported in the same go
  IMP.drows.forEach(r => { const m = [];
    if (!r.sym || !knownSyms().has(r.sym)) m.push(['err', 'Choose a listed company symbol.']);
    if (!r.date) m.push(['err', 'Pick the payment date.']); else if (r.date > today()) m.push(['err', 'The date is in the future.']);
    if (!(+r.net > 0)) m.push(['err', 'Enter the amount received (above zero).']);
    if (r.sym && +r.net > 0 && r.date && pf.dividends.some(d => d.sym === r.sym && d.date === r.date && Math.abs(d.amount - r.net) < 1)) m.push(['warn', 'Looks like a dividend already recorded.']);
    if (r.sym && r.date && !(+r.qty && divQtyOk(eff, r.sym, r.date, +r.qty))) { const extra = IMP.rows.filter(t => t.include && t.sym === r.sym && t.date && t.date <= r.date).reduce((a, t) => a + (t.type === 'BUY' ? +t.qty || 0 : -(+t.qty || 0)), 0), q = heldOn(eff, r.sym, r.date); if (q <= 0) m.push(['warn', 'No shares of ' + r.sym + ' are recorded in ' + pf.name + ' on that date. Add the trades first, or check the date.']); else if (+r.qty && Math.abs(q - r.qty) > 0.5) m.push(['warn', 'The statement shows ' + r.qty + ' shares; the portfolio had ' + q + ' on that date.']); }
    out[r.id] = m; });
  return out; }
const divTable = () => `<table class="imptbl impd"><thead><tr><th></th><th>Payment date</th><th>Symbol</th><th>Shares</th><th>Per share</th><th>Gross</th><th>Tax withheld</th><th>Zakat</th><th>Net received</th><th></th></tr></thead><tbody>${IMP.drows.map(dRowHtml).join('')}</tbody></table>`;
const divCashBox = () => `<label class="impdep"><input type="checkbox" id="impDivCash" ${IMP.drows.some(r => r.cdc) && IMP.divCash !== true ? '' : 'checked'}><span>Add these dividends to the portfolio's cash. Leave it off when the money went to your bank account, as CDC dividends do.</span></label>`;
const divsSection = () => `<div class="impsec"><b>Dividends</b><small>${IMP.drows.length} found</small></div><div class="impscroll">${divTable()}</div>${divCashBox()}`;
const dRowHtml = r => `<tr data-r="${r.id}" class="imptr ${r.include ? '' : 'off'}"><td class="imp-ck"><input type="checkbox" data-f="include" ${r.include ? 'checked' : ''} aria-label="Include this dividend"></td>
  ${tdl('Date', `<input type="date" data-f="date" value="${esc(r.date)}" aria-label="Payment date">`)}
  ${tdl('Symbol', `<input data-f="sym" list="symList" value="${esc(r.sym)}" aria-label="Symbol" autocapitalize="characters">`)}
  ${tdl('Shares', `<input type="number" inputmode="decimal" data-f="qty" value="${r.qty}" min="0" step="1" aria-label="Shares">`)}
  ${tdl('Per share', `<input type="number" inputmode="decimal" data-f="rate" value="${r.rate}" min="0" step="0.01" aria-label="Dividend per share">`)}
  ${tdl('Gross', `<input type="number" inputmode="decimal" data-f="gross" value="${r.gross}" min="0" step="0.01" aria-label="Gross dividend">`)}
  ${tdl('Tax withheld', `<input type="number" inputmode="decimal" data-f="tax" value="${r.tax}" min="0" step="0.01" aria-label="Tax withheld">`)}
  ${tdl('Zakat', `<input type="number" inputmode="decimal" data-f="zakat" value="${r.zakat}" min="0" step="0.01" aria-label="Zakat deducted">`)}
  ${tdl('Net received', `<input type="number" inputmode="decimal" data-f="net" value="${r.net}" min="0" step="0.01" aria-label="Amount received">`)}
  <td class="imp-x"><button type="button" class="sm ghost" data-del="${r.id}" title="Delete this row" aria-label="Delete row">✕</button></td></tr><tr class="impnote" data-n="${r.id}"><td></td><td colspan="9" class="imp-msg"></td></tr>`;
function drawDivs(box) {
  box.innerHTML = impFilesHtml() + `<div class="impscroll">${divTable()}</div>${divCashBox()}
    <div class="row wrap impacts"><button type="button" class="sm ghost" id="impAdd">+ Add a row</button><button type="button" class="sm ghost" id="impSrc">Show the text that was read</button></div><pre id="impText" class="imptext hidden"></pre>
    <div id="impSum" class="impsum"></div><div class="row wrap impfoot"><button type="button" id="impOk">Add dividends to portfolio</button><button type="button" class="ghost" id="impClear">Cancel</button><span id="impErr" class="dn" role="alert"></span></div>`;
  $('#impText').textContent = IMP.text; refreshDivs();
}
function divMsgs() {
  const pf = getPf(IMP.pfId), msgs = dCheck(pf), inc = IMP.drows.filter(r => r.include);
  IMP.drows.forEach(r => { const nt = document.querySelector('tr[data-n="' + r.id + '"]'), tr = document.querySelector('tr[data-r="' + r.id + '"]'); if (!nt || !tr) return; tr.classList.toggle('off', !r.include); nt.classList.toggle('off', !r.include); nt.querySelector('.imp-msg').innerHTML = r.include ? ((msgs[r.id] || []).map(([l, m]) => '<span class="impm ' + l + '">' + esc(m) + '</span>').join('') || '<span class="impm ok">Looks good</span>') : '<span class="impm info">Skipped</span>'; });
  return { n: inc.length, bad: inc.filter(r => (msgs[r.id] || []).some(m => m[0] === 'err')).length, warns: inc.filter(r => (msgs[r.id] || []).some(m => m[0] === 'warn')).length, total: inc.reduce((a, r) => a + (+r.net || 0), 0), tax: inc.reduce((a, r) => a + (+r.tax || 0), 0) };
}
function refreshDivs() {
  const pf = getPf(IMP.pfId); if (!pf || !$('#impSum')) return; const msgs = dCheck(pf), inc = IMP.drows.filter(r => r.include), bad = inc.filter(r => (msgs[r.id] || []).some(m => m[0] === 'err')).length, warns = inc.filter(r => (msgs[r.id] || []).some(m => m[0] === 'warn')).length, total = inc.reduce((a, r) => a + (+r.net || 0), 0), tax = inc.reduce((a, r) => a + (+r.tax || 0), 0);
  IMP.drows.forEach(r => { const tr = document.querySelector('tr[data-r="' + r.id + '"]'); if (!tr) return; tr.classList.toggle('off', !r.include); const nt = document.querySelector('tr[data-n="' + r.id + '"]'); nt.classList.toggle('off', !r.include);
    nt.querySelector('.imp-msg').innerHTML = r.include ? ((msgs[r.id] || []).map(([l, m]) => '<span class="impm ' + l + '">' + esc(m) + '</span>').join('') || '<span class="impm ok">Looks good</span>') : '<span class="impm info">Skipped</span>'; });
  $('#impSum').innerHTML = '<div class="impkpis"><div class="impk"><span>Dividends to add</span><b>' + inc.length + '</b><small>' + (bad ? bad + ' need fixing' : warns ? warns + ' to double-check, then ready' : 'ready') + '</small></div><div class="impk"><span>Net received</span><b>' + fmt(total) + '</b><small>tax withheld ' + fmt(tax) + '</small></div><div class="impk"><span>Cash after (' + esc(pf.name) + ')</span><b>' + fmt(pf.cash + total) + '</b><small>now ' + fmt(pf.cash) + '</small></div></div>';
  const ok = $('#impOk'); if (ok) ok.disabled = !inc.length || bad > 0;
}
function addDivRows(pf) { const rows = IMP.drows.filter(r => r.include), box = document.getElementById('impDivCash'), toCash = box ? box.checked : !rows.some(r => r.cdc); rows.forEach(r => { const amount = +(+r.net).toFixed(2); pf.dividends.push({ id: uid(), sym: r.sym, amount, date: r.date, own: true, src: 'import', ...(+r.gross > 0 ? { gross: +r.gross } : {}), ...(+r.tax > 0 ? { tax: +r.tax } : {}), ...(+r.zakat > 0 ? { zakat: +r.zakat } : {}), ...(+r.qty > 0 ? { qty: +r.qty } : {}), ...(toCash ? {} : { bank: true }) }); if (toCash) pf.cash += amount; }); return rows.length; }
async function approveDivs(pf, err) {
  const rows = IMP.drows.filter(r => r.include); if (!rows.length) return; const msgs = dCheck(pf);
  if (rows.some(r => (msgs[r.id] || []).some(m => m[0] === 'err'))) { err.textContent = 'Fix the rows marked in red first.'; return; }
  const warned = rows.filter(r => (msgs[r.id] || []).some(m => m[0] === 'warn')).length; if (warned && !(await askConfirm({ title: 'Some rows need a look', text: warned + ' row(s) have a yellow warning (already recorded, or no matching shares on that date). Add them anyway?', ok: 'Add anyway', danger: false, icon: CFM_WARN }))) return;
  addDivRows(pf);
  save(); finishImport(pf, 'Added ' + rows.length + ' dividend' + (rows.length === 1 ? '' : 's') + ' to ' + pf.name + (rows.every(r => pf.dividends.some(d => d.bank && d.sym === r.sym && d.date === r.date && d.amount === +(+r.net).toFixed(2))) ? '. They were paid to your bank, so cash is unchanged at ' : '. Cash is now ') + fmt(pf.cash) + '.');
}
// decide what a file is
function interpret(lines) {
  { const cb = typeof cbParse === 'function' ? cbParse(lines) : null; if (cb) return { mode: 'cashbook', cb, label: 'Cash book' }; }
  const kind = lines.kind, text = lines.map(l => l.text).join('\n');
  if (kind === 'csv') { const t = csvTrades(lines), dv = csvDivs(lines); if ((t && t.length) || dv.length) return { mode: t && t.length ? 'trades' : 'dividends', trades: t || [], divs: dv, label: dv.length && t && t.length ? 'Trades and dividends (CSV)' : dv.length ? 'Dividend list (CSV)' : 'Trade list (CSV)' }; const h = tableHoldings(lines); return h.length ? { mode: 'holdings', holdings: h, label: 'Holdings snapshot (CSV)' } : { mode: null, label: 'CSV' }; }
  const note = /memo\s+of\s+confirmation|contract\s+note|trade\s+confirmation|brok(erage|\.)|commission/i.test(text), snap = /avg\.?\s*(buy|cost|price)|average\s*(buy|cost|price)|total\s*cost/i.test(text);
  if (snap && !note) { let h = lines.some(l => l.y != null) ? cardHoldings(lines) : []; if (!h.length) h = tableHoldings(lines); if (!h.length && lines.some(l => l.y != null)) h = []; if (h.length) return { mode: 'holdings', holdings: h, label: 'Holdings snapshot' }; }
  const tradeEv = note || /\b(buy|sell|bought|sold|purchase[d]?)\b/i.test(text);
  if (!tradeEv && /dividend/i.test(text)) { const d0 = parseDividends(lines); if (d0.length) return { mode: 'dividends', divs: d0, label: 'Dividend statement' }; }
  const sp = splitDiv(lines), base = sp.div.length && sp.rest.length ? sp.rest : lines, dvm = sp.div.length ? parseDividends(sp.div) : [];
  const doc = parseDocument(base); if (doc.trades.length) return { mode: 'trades', trades: doc.trades, divs: dvm, label: dvm.length ? 'Trades and dividends' : note ? 'Contract note' : 'Trades' };
  if (dvm.length) return { mode: 'dividends', divs: dvm, label: 'Dividend statement' };
  const dv = parseDividends(lines); if (dv.length) return { mode: 'dividends', divs: dv, label: 'Dividend statement' };
  const h = tableHoldings(lines); if (h.length) return { mode: 'holdings', holdings: h, label: 'Holdings statement' };
  return { mode: null, label: kind === 'img' ? 'Picture' : 'Document' };
}

// ---------- preview: trades ----------
const impRow = t => ({ id: uid(), include: true, unlisted: !!t.unlisted, date: t.date || '', type: t.type || '', sym: t.sym || '', qty: t.qty || '', price: t.price || '', comm: +(t.comm || 0).toFixed(2), other: +(t.other || 0).toFixed(2), cgt: +(t.cgt || 0).toFixed(2), reinvest: !!t.reinvest, src: t.src || '', alloc: !!t.alloc, merged: !!t.merged, manual: !!t.manual, action: t.action || '', noteNet: t.noteNet ?? null, noteCalc: t.noteCalc ?? null });
const hRow = h => ({ id: uid(), include: true, sym: h.sym || '', qty: h.qty || '', price: h.price || '', cost: h.cost || 0, live: h.live || null, verified: h.verified !== false, src: h.src || '', manual: !!h.manual });
const liveOf = sym => { const s = STOCKS.find(x => x.s === sym); return s && s.p > 0 ? s.p : null; };
const stockName = sym => { const s = STOCKS.find(x => x.s === sym); return s ? String(s.n || '').replace(/&amp;/g, '&') : ''; };
function impCheck(pf) { // per-row messages for trades, using the existing trades plus the included rows
  const known = knownSyms(), msgs = {}, add = (r, m, lvl = 'err') => (msgs[r.id] = msgs[r.id] || []).push([lvl, m]);
  const held = {}; pf.trades.forEach(t => { (held[t.sym] = held[t.sym] || []).push({ ...t }); });
  const rows = IMP.rows, seenNote = new Set();
  rows.forEach(r => { if (!r.include) return;
    if (!r.date || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) add(r, 'Needs a date'); else if (r.date > today()) add(r, 'Date is in the future');
    if (r.type !== 'BUY' && r.type !== 'SELL') add(r, 'Choose Buy or Sell'); if (!known.has(r.sym)) { if (r.sym && r.unlisted) add(r, 'Not in the market list, so it has no live price here. Check the symbol is right.', 'warn'); else add(r, r.sym ? 'Symbol not found on PSX' : 'Needs a symbol'); }
    if (!(+r.qty > 0)) add(r, 'Needs shares'); if (!(+r.price > 0) && !r.action) add(r, 'Needs a price'); if (+r.comm < 0 || +r.other < 0 || +r.cgt < 0) add(r, 'Fees cannot be negative');
    const live = liveOf(r.sym); if (live && +r.price > 0 && (+r.price < live * 0.35 || +r.price > live * 2.8)) add(r, 'Price is far from the current Rs ' + live + ': check for a misread digit or decimal point', 'warn');
    if (r.type === 'BUY' && +r.cgt > 0) add(r, 'CGT only applies to sales', 'warn');
    if (pf.trades.some(t => t.sym === r.sym && t.type === r.type && t.date === r.date && t.qty === +r.qty && Math.abs(t.price - +r.price) < 0.011)) add(r, 'Looks like a trade already in this portfolio', 'warn');
    if (rows.some(o => o !== r && o.include && o.sym === r.sym && o.type === r.type && o.date === r.date && +o.qty === +r.qty && Math.abs(+o.price - +r.price) < 0.011 && o.id < r.id)) add(r, 'Appears twice in this import', 'warn');
    if (r.noteNet != null && r.noteCalc != null) { const key = r.noteNet + '|' + r.noteCalc; if (Math.abs(r.noteCalc - r.noteNet) <= 1.01) add(r, `Adds up to the net amount on the note (${fmt(r.noteNet)})`, 'ok'); else add(r, `Does not add up to the note's net amount: row charges give ${fmt(r.noteCalc)}, the note says ${fmt(r.noteNet)}`, 'warn'); }
    if (r.merged) add(r, 'All charges read together from the net amount: split commission and CGT if you want them separate', 'info'); if (r.alloc) add(r, 'Taxes shared out from the totals on the note', 'info');
    if (!(+r.comm || +r.other) && r.type && !r.action) add(r, 'No fees found: add them if the note shows any', 'info'); });
  const bySym = {}; rows.filter(r => r.include && known.has(r.sym) && (r.type === 'BUY' || r.type === 'SELL') && +r.qty > 0 && /^\d{4}/.test(r.date)).forEach(r => (bySym[r.sym] = bySym[r.sym] || []).push({ id: r.id, type: r.type, qty: +r.qty, date: r.date, isNew: true }));
  Object.entries(bySym).forEach(([sym, list]) => { let q = 0; [...(held[sym] || []).map(t => ({ ...t, isNew: false })), ...list].sort(tradeCmp).forEach(t => { q += t.type === 'BUY' ? t.qty : -t.qty; if (t.isNew && q < -1e-9) { const r = rows.find(x => x.id === t.id); add(r, `Sells more ${sym} than held (${(q + t.qty).toLocaleString()} on ${t.date})`); } }); });
  return msgs;
}
const impEff = r => (r.type === 'BUY' ? -1 : 1) * (+r.qty || 0) * (+r.price || 0) - (+r.comm || 0) - (+r.other || 0) - (+r.cgt || 0);
function impTotals(pf) { const inc = IMP.rows.filter(r => r.include), sum = f => inc.reduce((s, r) => s + f(r), 0), dInc = IMP.drows.filter(r => r.include), dBox = document.getElementById('impDivCash'), dCash = dBox ? dBox.checked : !dInc.some(r => r.cdc); // dividends paid to the bank do not touch cash
  return { n: inc.length, buys: sum(r => r.type === 'BUY' ? r.qty * r.price : 0), sells: sum(r => r.type === 'SELL' ? r.qty * r.price : 0), fees: sum(r => (+r.comm || 0) + (+r.other || 0)), cgt: sum(r => +r.cgt || 0), cash: sum(impEff), after: pf.cash + sum(impEff) + (dCash ? dInc.reduce((x, r) => x + (+r.net || 0), 0) : 0) }; }
// ---------- preview: holdings snapshot ----------
function hCheck(pf) {
  const known = knownSyms(), msgs = {}, add = (r, m, lvl = 'err') => (msgs[r.id] = msgs[r.id] || []).push([lvl, m]), seen = {};
  IMP.hrows.forEach(r => { if (!r.include) return; if (!known.has(r.sym)) add(r, r.sym ? 'Symbol not found on PSX' : 'Needs a symbol'); if (!(+r.qty > 0)) add(r, 'Needs shares'); if (!(+r.price > 0)) add(r, 'Needs an average price');
    if (r.sym) { if (seen[r.sym]) add(r, 'Listed twice in this import', 'warn'); seen[r.sym] = 1; }
    const own = pf.trades.filter(t => t.sym === r.sym).reduce((q, t) => q + (t.type === 'BUY' ? t.qty : -t.qty), 0); if (own > 0) add(r, `This portfolio already holds ${own.toLocaleString()} ${r.sym}: ${IMP.conflict === 'skip' ? 'this row will be skipped' : 'this row will be added on top'}`, IMP.conflict === 'skip' ? 'info' : 'warn');
    const live = liveOf(r.sym); if (live && +r.price > 0 && (+r.price < live * 0.1 || +r.price > live * 6)) add(r, 'Average price is very far from the current Rs ' + live + ': check for a misread digit', 'warn');
    if (!r.verified && +r.cost > 0 && +r.qty > 0 && +r.price > 0) add(r, `Shares × average (${fmt(r.qty * r.price)}) does not match the total cost shown (${fmt(r.cost)}): check the numbers`, 'warn');
    else if (r.verified && +r.cost > 0 && !r.manual) add(r, 'Shares × average matches the total cost shown', 'ok'); });
  return msgs;
}
function hTotals() { const inc = IMP.hrows.filter(r => r.include && +r.qty > 0 && +r.price > 0), cost = inc.reduce((s, r) => s + r.qty * r.price, 0), val = inc.reduce((s, r) => s + r.qty * (liveOf(r.sym) || r.price), 0); return { n: inc.length, cost, val, pnl: val - cost, pct: cost ? (val - cost) / cost * 100 : 0 }; }

const tdl = (l, inner, cl = '') => `<td data-l="${l}" class="${cl}">${inner}</td>`;
const rowHtml = r => `<tr data-r="${r.id}" class="imptr ${r.include ? '' : 'off'}"><td class="imp-ck"><input type="checkbox" data-f="include" ${r.include ? 'checked' : ''} aria-label="Include this trade"></td>
  ${tdl('Date', `<input type="date" data-f="date" value="${esc(r.date)}" aria-label="Date">`)}
  ${tdl('Type', `<select data-f="type" aria-label="Buy or sell"><option value=""></option><option ${r.type === 'BUY' ? 'selected' : ''} value="BUY">Buy</option><option ${r.type === 'SELL' ? 'selected' : ''} value="SELL">Sell</option></select>`)}
  ${tdl('Symbol', `<input data-f="sym" list="symList" value="${esc(r.sym)}" aria-label="Symbol" autocapitalize="characters">`)}
  ${tdl('Shares', `<input type="number" inputmode="decimal" data-f="qty" value="${r.qty}" min="0" step="1" aria-label="Shares">`)}
  ${tdl('Price', `<input type="number" inputmode="decimal" data-f="price" value="${r.price}" min="0" step="0.01" aria-label="Price">`)}
  ${tdl('Commission', `<input type="number" inputmode="decimal" data-f="comm" value="${r.comm}" min="0" step="0.01" aria-label="Broker commission">`)}
  ${tdl('Taxes & charges', `<input type="number" inputmode="decimal" data-f="other" value="${r.other}" min="0" step="0.01" aria-label="Taxes and other charges">`)}
  ${tdl('CGT', `<input type="number" inputmode="decimal" data-f="cgt" value="${r.cgt}" min="0" step="0.01" aria-label="Capital gains tax">`)}
  ${tdl('Reinvested', `<input type="checkbox" data-f="reinvest" ${r.reinvest ? 'checked' : ''} ${r.type === 'SELL' ? 'disabled' : ''} aria-label="Bought with dividend money" title="Bought with dividend money (only applies to a Buy)">`, 'imp-rein')}
  <td data-l="Net cash" class="imp-amt"></td><td class="imp-x"><button type="button" class="sm ghost" data-del="${r.id}" title="Delete this row" aria-label="Delete row">✕</button></td></tr><tr class="impnote" data-n="${r.id}"><td></td><td colspan="11" class="imp-msg"></td></tr>`;
const hRowHtml = r => `<tr data-r="${r.id}" class="imptr ${r.include ? '' : 'off'}"><td class="imp-ck"><input type="checkbox" data-f="include" ${r.include ? 'checked' : ''} aria-label="Include this position"></td>
  ${tdl('Stock', `<div class="imp-sym">${typeof avatar === 'function' && r.sym ? avatar(r.sym) : ''}<span><input data-f="sym" list="symList" value="${esc(r.sym)}" aria-label="Symbol" autocapitalize="characters"><small class="imp-nm">${esc(stockName(r.sym))}</small></span></div>`, 'imp-stock')}
  ${tdl('Shares', `<input type="number" inputmode="decimal" data-f="qty" value="${r.qty}" min="0" step="1" aria-label="Shares">`)}
  ${tdl('Avg buy price', `<input type="number" inputmode="decimal" data-f="price" value="${r.price}" min="0" step="0.0001" aria-label="Average buy price">`)}
  <td data-l="Cost" class="imp-cost"></td><td data-l="Now" class="imp-now"></td><td data-l="Gain" class="imp-gain"></td>
  <td class="imp-x"><button type="button" class="sm ghost" data-del="${r.id}" title="Delete this row" aria-label="Delete row">✕</button></td></tr><tr class="impnote" data-n="${r.id}"><td></td><td colspan="7" class="imp-msg"></td></tr>`;

function importCard(preId) {
  const pfs = S.portfolios.filter(p => p.kind !== 'metals'); if (preId && getPf(preId)) IMP.pfId = preId; if (!getPf(IMP.pfId) || getPf(IMP.pfId).kind === 'metals') IMP.pfId = (pfs.find(p => p.id === S.home) || pfs[0] || {}).id;
  const ico = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M5 20h14"/></svg>';
  return `<div class="card impcard" id="impCard"><div class="imphead"><b>Import from a file</b><div class="lbl">Read trades, holdings or dividends from a broker contract note, a dividend statement, a screenshot, a PDF statement or a CSV. Check and edit everything in the preview: nothing is added until you press the button. Files are read on this device and never uploaded.</div></div>
    <label class="lbl imppf">Add to portfolio<select id="impPf" aria-label="Portfolio to add to">${pfs.map(p => `<option value="${p.id}" ${p.id === IMP.pfId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    <div class="impgrid"><div id="impDrop" class="impdrop" tabindex="0" role="button" aria-label="Choose files to import"><span class="impdrop-i">${ico}</span><b>Drop files here or tap to choose</b><small>PDF contract note · screenshot of trades or holdings · CSV</small><button type="button" class="sm" id="impPick">Choose files</button><small class="imppaste">You can also paste a screenshot (Ctrl+V)</small>
      <input type="file" id="impFile" accept="application/pdf,image/*,.csv,.txt,.xlsx,text/csv" multiple hidden></div>
    <div class="imppaste"><label class="lbl">Or paste text<textarea id="impTxt" rows="3" placeholder="Paste the text of a contract note, a dividend statement or a holdings list"></textarea></label><button type="button" class="sm" id="impRead">Read this text</button></div></div>
    <div class="imptypes"><div><b>Buy and sell trades</b><small>Contract note, screenshot or CSV: dated, with commission, taxes and CGT</small></div><div><b>Dividends</b><small>Statement, payment advice or CSV: tax withheld and amount received</small></div><div><b>Holdings</b><small>Screenshot, PDF or CSV: shares and average price become opening positions</small></div><div><b>Mixed files</b><small>Trades and dividends in one file are sorted into their own tables</small></div></div>
    <div id="impMsg" class="impmsg ${IMP.busy ? 'busy' : ''}" role="status" aria-live="polite">${esc(IMP.msg)}</div><div id="impBox"></div></div>`;
}
const impFilesHtml = () => IMP.files.length ? `<div class="impfiles">${IMP.files.map(f => `<div class="impfile ${f.count ? '' : 'bad'}"><span class="impfk">${f.kind === 'img' ? 'IMG' : f.kind === 'csv' ? 'CSV' : f.kind === 'xlsx' || f.kind === 'xls' ? 'XLS' : 'PDF'}</span><span class="impfn"><b>${esc(f.name)}</b><small>${esc(f.label)}${f.count ? ' · ' + (f.parts || f.count + ' items') + ' found' : ' · nothing recognised'}</small></span></div>`).join('')}</div>` : '';
function drawPreview() {
  const box = $('#impBox'); if (!box) return; if (IMP.mode === 'cashbook' && IMP.cb) return drawCashbook(box); const pf = getPf(IMP.pfId), n = IMP.mode === 'holdings' ? IMP.hrows.length : IMP.mode === 'dividends' ? IMP.drows.length : IMP.rows.length;
  if (!n) { box.innerHTML = (IMP.done ? `<div class="impdone"><b>${esc(IMP.done)}</b></div>` : '') + impFilesHtml(); return; }
  if (IMP.mode === 'dividends') return drawDivs(box);
  const hold = IMP.mode === 'holdings';
  const table = hold ? `<table class="imptbl imph"><thead><tr><th></th><th>Stock</th><th>Shares</th><th>Avg buy price</th><th>Cost</th><th>Now</th><th>Gain</th><th></th></tr></thead><tbody>${IMP.hrows.map(hRowHtml).join('')}</tbody></table>`
    : `<table class="imptbl"><thead><tr><th></th><th>Date</th><th>Type</th><th>Symbol</th><th>Shares</th><th>Price</th><th>Commission</th><th>Taxes &amp; charges</th><th>CGT</th><th>Reinvested</th><th>Net cash</th><th></th></tr></thead><tbody>${IMP.rows.map(rowHtml).join('')}</tbody></table>`;
  const asof = hold ? `<div class="impasof"><label class="lbl">Positions as of<input type="date" id="impAsOf" value="${esc(IMP.asOf || today())}" max="${today()}"></label><label class="lbl">Stocks already in this portfolio<select id="impConf"><option value="add" ${IMP.conflict === 'add' ? 'selected' : ''}>Add on top</option><option value="skip" ${IMP.conflict === 'skip' ? 'selected' : ''}>Skip them</option></select></label><div class="lbl impnote2">Saved as opening positions at your average price. Your cash balance does not change, and the chart starts from this date. Import trades from contract notes instead if you want the full history.</div></div>` : '';
  box.innerHTML = impFilesHtml() + asof + `<div class="impscroll">${table}</div>${IMP.drows.length && !hold ? divsSection() : ''}
    <div class="row wrap impacts"><button type="button" class="sm ghost" id="impAdd">+ Add a row</button><button type="button" class="sm ghost" id="impSrc">Show the text that was read</button></div><pre id="impText" class="imptext hidden"></pre>
    <div id="impSum" class="impsum"></div>${hold ? '' : '<label class="impdep" id="impDepBox" hidden><input type="checkbox" id="impDep" checked><span id="impDepTx"></span></label>'}<div class="row wrap impfoot"><button type="button" id="impOk">${hold ? 'Add positions to portfolio' : 'Add to portfolio'}</button><button type="button" class="ghost" id="impClear">Cancel</button><span id="impErr" class="dn" role="alert"></span></div>`;
  $('#impText').textContent = IMP.text; if (IMP.mode === 'trades') { const a = box.querySelector('.impacts'); if (a) a.insertAdjacentHTML('beforeend', '<button type="button" class="sm ghost" id="impAddDiv">+ Add a dividend row</button>'); } refreshPreview();
}
function refreshPreview() {
  if (IMP.mode === 'dividends') return refreshDivs();
  const pf = getPf(IMP.pfId); if (!pf || !$('#impBox') || !$('#impSum')) return; const hold = IMP.mode === 'holdings', rows = hold ? IMP.hrows : IMP.rows, msgs = hold ? hCheck(pf) : impCheck(pf), bad = rows.filter(r => r.include && (msgs[r.id] || []).some(m => m[0] === 'err')).length, warns = rows.filter(r => r.include && (msgs[r.id] || []).some(m => m[0] === 'warn')).length;
  rows.forEach(r => { const tr = document.querySelector(`tr[data-r="${r.id}"]`); if (!tr) return; tr.classList.toggle('off', !r.include);
    if (hold) { const live = liveOf(r.sym), cost = r.qty * r.price, val = live ? r.qty * live : null; tr.querySelector('.imp-cost').innerHTML = +r.qty && +r.price ? fmt(cost) : '—'; tr.querySelector('.imp-now').innerHTML = live ? num(live) : '—';
      tr.querySelector('.imp-gain').innerHTML = val != null && cost ? `<span class="${val - cost >= 0 ? 'up' : 'dn'}">${val - cost >= 0 ? '+' : '−'}${Math.abs((val - cost) / cost * 100).toFixed(1)}%</span>` : '—'; const nm = tr.querySelector('.imp-nm'); if (nm) nm.textContent = stockName(r.sym); }
    else tr.querySelector('.imp-amt').innerHTML = r.type && +r.qty && +r.price ? `<span class="${impEff(r) >= 0 ? 'up' : 'dn'}">${fmt(impEff(r))}</span>` : '—';
    const nt = document.querySelector(`tr[data-n="${r.id}"]`); nt.classList.toggle('off', !r.include); nt.querySelector('.imp-msg').innerHTML = r.include ? ((msgs[r.id] || []).map(([l, m]) => `<span class="impm ${l}">${esc(m)}</span>`).join('') || '<span class="impm ok">Looks good</span>') : '<span class="impm info">Skipped</span>'; });
  if (hold) { const t = hTotals(); $('#impSum').innerHTML = `<div class="impkpis"><div class="impk"><span>Positions to add</span><b>${t.n}</b><small>${bad ? bad + ' need fixing' : warns ? warns + ' to double-check, then ready' : 'ready'}</small></div><div class="impk"><span>Cost</span><b>${fmt(t.cost)}</b><small>shares × average price</small></div><div class="impk"><span>Value now</span><b>${fmt(t.val)}</b><small class="${t.pnl >= 0 ? 'up' : 'dn'}">${t.pnl >= 0 ? '+' : '−'}${fmt(Math.abs(t.pnl)).replace('Rs ', 'Rs ')} · ${t.pct >= 0 ? '+' : '−'}${Math.abs(t.pct).toFixed(2)}%</small></div></div>`; const ok = $('#impOk'); if (ok) ok.disabled = !t.n || bad > 0; return; }
  const t = impTotals(pf); $('#impSum').innerHTML = `<div class="impkpis"><div class="impk"><span>Trades to add</span><b>${t.n}</b><small>${bad ? bad + ' need fixing' : warns ? warns + ' to double-check, then ready' : 'ready'}</small></div>
    <div class="impk"><span>Bought / sold</span><b>${fmt(t.buys)} / ${fmt(t.sells)}</b><small>fees ${fmt(t.fees)} · CGT ${fmt(t.cgt)}</small></div><div class="impk"><span>Cash after (${esc(pf.name)})</span><b class="${t.after < 0 ? 'dn' : ''}">${fmt(t.after)}</b><small>now ${fmt(pf.cash)} · change ${fmt(t.cash)}</small></div></div>`;
  const dep = $('#impDepBox'); if (dep) { const need = Math.max(0, -t.after); dep.hidden = !(need > 0.005); if (need > 0.005) $('#impDepTx').textContent = `Also record a deposit of ${fmt(Math.round(need * 100) / 100)} so cash does not go negative (dated ${[...IMP.rows].filter(r => r.include && r.date).map(r => r.date).sort()[0] || today()})`; }
  const dd = IMP.drows.length ? divMsgs() : null;
  if (dd && dd.n && $('#impSum .impkpis')) $('#impSum .impkpis').insertAdjacentHTML('beforeend', '<div class="impk"><span>Dividends to add</span><b>' + dd.n + '</b><small>' + (dd.bad ? dd.bad + ' need fixing' : dd.warns ? dd.warns + ' to double-check' : 'ready') + ' · net ' + fmt(dd.total) + '</small></div>');
  const ok = $('#impOk'); if (ok) ok.disabled = (!t.n && !(dd && dd.n)) || bad > 0 || !!(dd && dd.bad);
}
function bindPreview() {
  const box = $('#impBox'); if (!box) return; const rowsOf = () => IMP.mode === 'holdings' ? IMP.hrows : IMP.mode === 'dividends' ? IMP.drows : IMP.rows;
  box.oninput = box.onchange = e => { const el = e.target;
    if (el.id === 'impDivCash') { IMP.divCash = el.checked; refreshPreview(); return; }
    if (el.id === 'impAsOf') { IMP.asOf = el.value; return; } if (el.id === 'impConf') { IMP.conflict = el.value; refreshPreview(); return; }
    const tr = el.closest('tr[data-r]'); if (!tr || !el.dataset.f) return; const r = rowsOf().find(x => x.id === tr.dataset.r) || IMP.drows.find(x => x.id === tr.dataset.r), f = el.dataset.f, isDiv = IMP.drows.includes(r);
    r[f] = el.type === 'checkbox' ? el.checked : (el.type === 'number' ? (el.value === '' ? '' : +el.value) : f === 'sym' ? el.value.trim().toUpperCase() : el.value); if (isDiv) divRecalc(r, f); if (IMP.mode === 'holdings' && (f === 'qty' || f === 'price')) r.verified = r.cost ? Math.abs(r.qty * r.price - r.cost) <= Math.max(1, r.cost * 0.005) : true;
    if (f === 'type') { const rc = tr.querySelector('[data-f="reinvest"]'); if (rc) { rc.disabled = r.type === 'SELL'; if (rc.disabled && rc.checked) { rc.checked = false; r.reinvest = false; } } } refreshPreview(); };
  box.onclick = e => { const b = e.target.closest('button'); if (!b) return; const hold = IMP.mode === 'holdings';
    if (b.id === 'impAddDiv') { IMP.drows.push(dRow({ date: today(), manual: true })); drawPreview(); return; }
    if (b.dataset.del && IMP.mode !== 'dividends' && IMP.drows.some(r => r.id === b.dataset.del)) { IMP.drows = IMP.drows.filter(r => r.id !== b.dataset.del); drawPreview(); bindPreview(); return; }
    if (IMP.mode === 'dividends') { if (b.dataset.del) { IMP.drows = IMP.drows.filter(r => r.id !== b.dataset.del); if (!IMP.drows.length) IMP.mode = null; drawPreview(); bindPreview(); return; } if (b.id === 'impAdd') { IMP.drows.push(dRow({ date: today(), manual: true })); drawPreview(); return; } if (b.id === 'impOk') { approveImport(); return; } }
    if (b.dataset.del) { if (hold) IMP.hrows = IMP.hrows.filter(r => r.id !== b.dataset.del); else IMP.rows = IMP.rows.filter(r => r.id !== b.dataset.del); if (!rowsOf().length) IMP.mode = null; drawPreview(); bindPreview(); }
    else if (b.id === 'impAdd') { if (hold) IMP.hrows.push(hRow({ manual: true, verified: true })); else IMP.rows.push(impRow({ date: today(), type: 'BUY', manual: true })); drawPreview(); }
    else if (b.id === 'impSrc') $('#impText').classList.toggle('hidden');
    else if (b.id === 'impClear') { IMP.cb = null; IMP.drows = []; IMP.rows = []; IMP.hrows = []; IMP.mode = null; IMP.files = []; IMP.text = ''; IMP.msg = ''; IMP.done = ''; if ($('#impMsg')) $('#impMsg').textContent = ''; drawPreview(); }
    else if (b.id === 'impOk') approveImport(); };
}
async function approveImport() {
  const pf = getPf(IMP.pfId), err = $('#impErr'); if (!pf) return; if (IMP.mode === 'cashbook') return approveCashbook(pf, err); if (IMP.mode === 'holdings') return approveHoldings(pf, err); if (IMP.mode === 'dividends') return approveDivs(pf, err);
  const rows = IMP.rows.filter(r => r.include); if (!rows.length) { if (IMP.drows.some(r => r.include)) approveDivs(pf, err); return; }
  { const dm = IMP.drows.length ? dCheck(pf) : {}; if (IMP.drows.some(r => r.include && (dm[r.id] || []).some(m => m[0] === 'err'))) { err.textContent = 'Fix the dividend rows marked in red first.'; return; } }
  const msgs = impCheck(pf); if (rows.some(r => (msgs[r.id] || []).some(m => m[0] === 'err'))) { err.textContent = 'Fix the rows marked in red first.'; return; }
  const dups = rows.filter(r => (msgs[r.id] || []).some(m => m[1].startsWith('Looks like a trade already'))).length;
  if (dups && !(await askConfirm({ title: 'Possible duplicates', text: `${dups} row(s) look like trades already in ${pf.name}. Add them anyway?`, ok: 'Add anyway', danger: false, icon: CFM_WARN }))) return;
  const warned = rows.filter(r => (msgs[r.id] || []).some(m => m[0] === 'warn' && !m[1].startsWith('Looks like a trade already'))).length;
  if (warned && !(await askConfirm({ title: 'Some rows need a look', text: `${warned} row(s) have a yellow warning (for example a price far from today's, or a total that does not match the note). Add them anyway?`, ok: 'Add anyway', danger: false, icon: CFM_WARN }))) return;
  let t = impTotals(pf); const depBox = $('#impDep'), wantDep = t.after < -0.005 && depBox && depBox.checked;
  if (t.after < -0.005 && !wantDep && !(await askConfirm({ title: 'Cash will go negative', text: `Cash in ${pf.name} will drop to ${fmt(t.after)}. Add the trades anyway?`, ok: 'Add anyway', danger: false, icon: CFM_WARN }))) return;
  if (wantDep) { const amount = Math.round(-t.after * 100) / 100, date = rows.map(r => r.date).sort()[0]; (pf.cashLog = pf.cashLog || []).push({ id: uid(), kind: 'DEPOSIT', amount, date, note: 'Deposit recorded with the imported trades' }); pf.cash += amount; pf.deposits = (pf.deposits || 0) + amount; }
  rows.forEach(r => { const tr = { id: uid(), type: r.type, sym: r.sym, qty: +r.qty, price: +r.price || 0, fee: +((+r.comm || 0) + (+r.other || 0)).toFixed(2), comm: +(+r.comm || 0).toFixed(2), tax: +(+r.other || 0).toFixed(2), date: r.date, own: true, src: 'import', ...(r.action ? { action: r.action } : {}), ...(r.type === 'SELL' && +r.cgt > 0 ? { cgt: +r.cgt } : {}), ...(r.type === 'BUY' && r.reinvest ? { reinvest: true } : {}) }; pf.trades.push(tr); pf.cash += cashEffect(tr); });
  const nd = addDivRows(pf);
  save(); finishImport(pf, `Added ${rows.length} trade${rows.length === 1 ? '' : 's'}${nd ? ` and ${nd} dividend${nd === 1 ? '' : 's'}` : ''} to ${pf.name}${wantDep ? ' with a deposit to cover them' : ''}. Cash is now ${fmt(pf.cash)}.`);
}
async function approveHoldings(pf, err) {
  let rows = IMP.hrows.filter(r => r.include); const held = sym => pf.trades.some(t => t.sym === sym); if (IMP.conflict === 'skip') rows = rows.filter(r => !held(r.sym)); if (!rows.length) { err.textContent = 'Nothing to add: every selected stock is already in this portfolio.'; return; }
  const msgs = hCheck(pf); if (rows.some(r => (msgs[r.id] || []).some(m => m[0] === 'err'))) { err.textContent = 'Fix the rows marked in red first.'; return; }
  const asOf = IMP.asOf || today(); if (asOf > today()) { err.textContent = 'The date cannot be in the future.'; return; }
  const warned = rows.filter(r => (msgs[r.id] || []).some(m => m[0] === 'warn')).length; if (warned && !(await askConfirm({ title: 'Some rows need a look', text: `${warned} row(s) have a yellow warning (already held, listed twice or a total that does not match). Add them anyway?`, ok: 'Add anyway', danger: false, icon: CFM_WARN }))) return;
  rows.forEach(r => pf.trades.push({ id: uid(), type: 'BUY', sym: r.sym, qty: +r.qty, price: +r.price, fee: 0, date: asOf, opening: true, src: 'import' }));
  save(); finishImport(pf, `Added ${rows.length} opening position${rows.length === 1 ? '' : 's'} to ${pf.name}. Cash is unchanged at ${fmt(pf.cash)}.`);
}
function finishImport(pf, msg) {
  IMP.done = msg; IMP.rows = []; IMP.hrows = []; IMP.drows = []; IMP.mode = null; IMP.files = []; IMP.text = ''; IMP.msg = ''; pfTab = 'holdings'; drawPreview(); if ($('#impMsg')) $('#impMsg').textContent = '';
  const box = $('#impBox'); if (box) box.insertAdjacentHTML('beforeend', `<div class="impfoot"><a class="btn sm" href="#/portfolio/${pf.id}">Open ${esc(pf.name)}</a>${$('#impSheetX') ? '<button type="button" class="ghost sm" id="impDone">Done</button>' : ''}</div>`); const dn = $('#impDone'); if (dn) dn.onclick = () => { closeForm(); render(); };
}
async function impHandleFiles(files) {
  files = [...files].filter(f => f); if (!files.length || IMP.busy) return; IMP.busy = true; IMP.done = ''; const setMsg = m => { IMP.msg = m; const e = $('#impMsg'); if (e) { e.textContent = m; e.classList.toggle('busy', IMP.busy); } };
  const trades = [], holds = [], divs = [], feeRows = []; IMP.files = []; IMP.cb = null; let text = '', cbRes = null;
  for (const f of files) { setMsg('Opening ' + f.name + '…');
    try { const lines = await readFile(f, setMsg); text += `── ${f.name} ──\n` + lines.map(l => l.cells.join('  |  ')).join('\n') + '\n\n'; const res = interpret(lines), nT = res.mode === 'trades' ? res.trades.length : 0, nD = res.divs ? res.divs.length : 0, nH = res.mode === 'holdings' ? res.holdings.length : 0, nC = res.mode === 'cashbook' ? res.cb.n : 0, nF = res.mode === 'fees' ? res.fees.length : 0, cnt = nT + nD + nH + nC + nF, parts = [nF ? nF + ' fee row' + (nF === 1 ? '' : 's') : '', nC ? nC + ' cash book line' + (nC === 1 ? '' : 's') : '', nT ? nT + ' trade' + (nT === 1 ? '' : 's') : '', nD ? nD + ' dividend' + (nD === 1 ? '' : 's') : '', nH ? nH + ' position' + (nH === 1 ? '' : 's') : ''].filter(Boolean).join(' and ');
      IMP.files.push({ name: f.name, kind: lines.kind, label: res.label, mode: res.mode, count: cnt, parts }); if (res.mode === 'cashbook') cbRes = res.cb; else if (res.mode === 'fees') feeRows.push(...res.fees); else if (res.mode === 'trades') trades.push(...res.trades); else if (res.mode === 'holdings') holds.push(...res.holdings); if (res.divs && res.divs.length) divs.push(...res.divs);
    } catch (e) { IMP.files.push({ name: f.name, kind: 'pdf', label: 'Could not read: ' + e.message, mode: null, count: 0 }); } }
  IMP.busy = false; IMP.text = text; IMP.rows = []; IMP.hrows = []; IMP.drows = divs.map(dRow); IMP.mode = null;
  if (feeRows.length && typeof feeApply === 'function') { if (trades.length) { const k = feeApply(trades, feeRows); IMP.feeNote = k ? ` Commission and sales tax were split for ${k} trade${k === 1 ? '' : 's'} using the fees file.` : ''; } else if (!holds.length && !divs.length && !cbRes) { IMP.mode = 'fees'; IMP.fees = feeRows; setMsg('Read the fees file: check what it updates below.'); drawPreview(); bindPreview(); return; } }
  if (cbRes && !trades.length && !holds.length && !divs.length) { IMP.mode = 'cashbook'; IMP.cb = cbRes; setMsg(`Read the cash book: ${cbRes.n} lines from ${cbRes.from} to ${cbRes.to}. Trades are not added again; check what it adds below.`); drawPreview(); bindPreview(); return; }
  if (divs.length && !trades.length && !holds.length) { IMP.mode = 'dividends'; IMP.drows = divs.map(dRow); const miss = IMP.drows.filter(r => !r.date || !r.sym).length; setMsg('Found ' + divs.length + ' dividend' + (divs.length === 1 ? '' : 's') + (miss ? ': ' + miss + ' need a date or symbol' : '') + '. Check every row, fix anything that is wrong, then add them.'); }
  else if (trades.length && holds.length) { setMsg('Those files hold both trades and a holdings snapshot. Importing the trades first; import the snapshot on its own afterwards.'); IMP.mode = 'trades'; IMP.rows = trades.map(impRow); }
  else if (holds.length) { IMP.mode = 'holdings'; IMP.hrows = holds.map(hRow); IMP.asOf = IMP.asOf || today(); setMsg(`Found ${holds.length} position${holds.length === 1 ? '' : 's'}. Check every row, then add them.`); }
  else if (trades.length) { IMP.mode = 'trades'; IMP.rows = trades.map(impRow); const miss = IMP.rows.filter(r => !r.date || !r.type).length; setMsg(`Found ${trades.length} trade${trades.length === 1 ? '' : 's'}${miss ? `: ${miss} need a date or Buy / Sell` : ''}. Check every row, fix anything that is wrong, then add them.`); }
  else if (IMP.want === 'dividends') { IMP.mode = 'dividends'; IMP.drows = [dRow({ date: today(), manual: true })]; setMsg('Nothing could be recognised in that file. You can type the dividend in below, or open "Show the text that was read" to see what the reader saw.'); }
  else { IMP.mode = 'trades'; IMP.rows = [impRow({ date: today(), type: 'BUY', manual: true })]; setMsg('Nothing could be recognised in that file. You can type the trade in below, or open "Show the text that was read" to see what the reader saw.'); }
  if (IMP.mode === 'trades' && IMP.feeNote) { setMsg(IMP.msg + IMP.feeNote); IMP.feeNote = ''; }
  if (IMP.mode === 'trades' && divs.length) setMsg(IMP.msg + ' Also found ' + divs.length + ' dividend' + (divs.length === 1 ? '' : 's') + ', listed below the trades.');
  drawPreview(); bindPreview();
}
function bindImport() {
  bindBackup();
  const f = $('#impFile'); if (!f) return; const drop = $('#impDrop');
  f.onchange = () => { impHandleFiles(f.files); f.value = ''; };
  const rd = $('#impRead'); if (rd) rd.onclick = () => { const t = ($('#impTxt').value || '').trim(); if (t) impHandleFiles([new File([t], 'pasted text.txt', { type: 'text/plain' })]); };
  $('#impPf').onchange = e => { IMP.pfId = e.target.value; refreshPreview(); };
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); })); ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => impHandleFiles(e.dataTransfer.files)); drop.onclick = e => { if (!e.target.closest('input')) f.click(); }; drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f.click(); } };
  if (!window.__impPaste) { window.__impPaste = true; document.addEventListener('paste', e => { if (!$('#impDrop')) return; if (e.target && e.target.id === 'impTxt') return; const files = [...(e.clipboardData?.files || [])]; if (files.length) { e.preventDefault(); impHandleFiles(files); } }); }
  drawPreview(); bindPreview();
  const auto = new URLSearchParams(location.search).get('importFile'); // ?importFile=/path/to/file loads a file straight into the preview (used for testing and screenshots)
  if (auto && !IMP.auto && auto.startsWith('/')) { IMP.auto = true; fetch(auto).then(r => r.blob()).then(b => impHandleFiles([new File([b], auto.split('/').pop(), { type: /\.pdf$/i.test(auto) ? 'application/pdf' : /\.csv$/i.test(auto) ? 'text/csv' : 'image/png' })])).catch(() => { }); }
}

// ---------- backup and restore (the portfolios live in this browser's storage only) ----------
const backupCard = () => `<div class="card" style="margin-top:12px"><b>Backup &amp; restore</b><div class="lbl">Your portfolios are saved in your Zarfolio account when you are signed in (otherwise only in this browser). Download a backup file now and then and keep it somewhere safe; you can restore it here, or on another device.</div>
  <div class="row wrap" style="gap:8px;margin-top:8px"><button class="sm" id="bkDown">Download backup</button><label class="btn ghost sm" style="cursor:pointer">Restore from backup<input type="file" id="bkFile" accept="application/json,.json" hidden></label><span id="bkMsg" class="lbl" role="status"></span></div>${(() => { try { return localStorage.getItem('zarfolio-v1-before-restore') ? '<div class="row wrap" style="gap:8px;margin-top:8px"><button class="sm ghost" id="bkUndo">Undo the last restore</button><span class="lbl">Brings back everything as it was just before you last restored a backup.</span></div>' : ''; } catch (e) { return ''; } })()}</div>`;
function bindBackup() {
  const d = $('#bkDown'); if (!d) return; const msg = t => { const m = $('#bkMsg'); if (m) m.textContent = t; };
  const un = $('#bkUndo'); if (un) un.onclick = async () => { try { const prev = JSON.parse(localStorage.getItem('zarfolio-v1-before-restore')); if (!prev || !Array.isArray(prev.portfolios)) throw new Error('nothing to undo'); if (!(await askConfirm({ title: 'Undo the last restore?', text: 'Bring back the ' + prev.portfolios.length + ' portfolios you had before the last restore? What is in the app now is replaced.', ok: 'Bring them back', danger: false, icon: CFM_LIST }))) return; localStorage.setItem('zarfolio-v1-before-undo', JSON.stringify(S)); S = prev; save(); msg('Restored: you are back to ' + prev.portfolios.length + ' portfolios.'); location.hash = '#/home'; render(); } catch (err) { msg('Could not undo: ' + err.message); } };
  d.onclick = () => { const blob = new Blob([JSON.stringify({ app: 'zarfolio', version: 1, savedAt: new Date().toISOString(), data: S }, null, 1)], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `zarfolio-backup-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); msg(`Backup saved (${S.portfolios.length} portfolios).`); };
  $('#bkFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const o = JSON.parse(await f.text()), pfs = o && o.app === 'zarfolio' && o.data && o.data.portfolios;
      if (!Array.isArray(pfs) || pfs.some(p => !p || !p.id || !p.name || !Array.isArray(p.trades) || !Array.isArray(p.dividends))) throw new Error('This is not a Zarfolio backup file.');
      { const have = new Set(S.portfolios.map(p => p.id)), names = new Set(S.portfolios.map(p => p.name.toLowerCase())); // a file that holds only portfolios you do not have yet is added next to yours instead of replacing them
        if (pfs.every(p => !have.has(p.id) && !names.has(String(p.name).toLowerCase()))) { if (!(await askConfirm({ title: 'Add from this file?', text: `Add ${pfs.length === 1 ? 'the portfolio "' + pfs[0].name + '"' : pfs.length + ' portfolios'} from this file? Everything you already have stays as it is.`, ok: 'Add', danger: false, icon: CFM_LIST }))) return;
          try { localStorage.setItem('zarfolio-v1-before-restore', JSON.stringify(S)); } catch (err) { } pfs.forEach(p => S.portfolios.push(p)); save(); msg(`Added ${pfs.length} portfolio${pfs.length === 1 ? '' : 's'}.`); location.hash = '#/portfolio'; render(); return; } }
      if (!(await askConfirm({ title: 'Replace everything?', text: `Replace everything in this browser (${S.portfolios.length} portfolios) with the backup from ${String(o.savedAt || '').slice(0, 10) || 'an unknown date'} (${pfs.length} portfolios)? A copy of the current data is kept as a safety net.`, ok: 'Replace everything' }))) return;
      try { localStorage.setItem('zarfolio-v1-before-restore', JSON.stringify(S)); } catch (err) { }
      S = o.data; save(); msg('Backup restored.'); location.hash = '#/home'; render();
    } catch (err) { msg('Could not restore: ' + err.message); } };
}

// ---------- the same importer inside a sheet, opened from the New trade and New dividend forms ----------
function openImportSheet(pfId, want) {
  IMP.want = want || ''; IMP.pfId = pfId; IMP.done = ''; const sh = $('#sheet'); sh.oninput = null; sh.onchange = null; sh.className = 'sheet wide impsheet'; delete sh.dataset.prof;
  sh.innerHTML = '<button type="button" class="cpf-x" id="impSheetX" aria-label="Close">✕</button>' + importCard(pfId); $('#modal').classList.remove('hidden');
  $('#impSheetX').onclick = () => { closeForm(); render(); }; bindImport();
}
function impFormHook() { // called by openForm: a "Read from a file" button at the top of New trade and New dividend
  const sh = $('#sheet'), h = sh && sh.querySelector('h2'); if (!h || $('#f_import')) return; const t = h.textContent || '', trade = /^New trade/.test(t), div = /^New dividend/.test(t); if (!trade && !div) return;
  const name = (h.querySelector('span') || {}).textContent || '', pf = S.portfolios.find(p => '· ' + p.name === name.trim() || p.name === name.replace('·', '').trim()); if (!pf || pf.kind === 'metals') return;
  const b = document.createElement('button'); b.type = 'button'; b.id = 'f_import'; b.className = 'sm ghost fimp'; b.textContent = trade ? 'Read trades from a PDF, photo or text' : 'Read dividends from a PDF, photo or text'; b.onclick = () => openImportSheet(pf.id, trade ? 'trades' : 'dividends'); h.insertAdjacentElement('afterend', b);
}
