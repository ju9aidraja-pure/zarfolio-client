// Excel (.xlsx) files for the importer: a trade report, a dividend history and a fees-and-taxes sheet.
// Loaded after importer.js: it wraps readFile / interpret / drawPreview / approveImport and reuses the importer's own preview and checks.
// Only the first worksheet is read (the other sheets of such reports are summaries). Dates stored as Excel serial numbers become YYYY-MM-DD.

const SYM_ALIAS = { ENGRO: 'ENGROH' }; // Engro Corporation became Engro Holdings (ENGROH): old rows land on the new ticker
const SYM_SWAP = { ENGRO: { to: 'ENGROH', ratio: 2.243, date: '2025-01-06' } }; // the share swap that goes with the rename: 1 ENGRO became 2.243 ENGROH
const xlsxAlias = s => { s = String(s || '').toUpperCase().trim(); return SYM_ALIAS[s] || s; };

async function xlsxInflate(u8) { const ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter(); w.write(u8); w.close(); return new Uint8Array(await new Response(ds.readable).arrayBuffer()); }
async function xlsxUnzip(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), td = new TextDecoder(); let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('not a zip file');
  const n = dv.getUint16(e + 10, true), files = {}; let p = dv.getUint32(e + 16, true);
  for (let i = 0; i < n; i++) { const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true), name = td.decode(u8.subarray(p + 46, p + 46 + nl));
    const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true), data = u8.subarray(start, start + csize); files[name] = method === 0 ? data : await xlsxInflate(data); p += 46 + nl + xl + cl; }
  return files;
}
const xlsxDec = x => x.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, '&');
const xlsxCol = ref => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const xlsxIso = v => { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(+v) * 864e5); return d.toISOString().slice(0, 10); };
async function xlsxLines(file) {
  const files = await xlsxUnzip(await file.arrayBuffer()), td = new TextDecoder(), get = n => files[n] ? td.decode(files[n]) : '';
  const shared = [...get('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => xlsxDec([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')));
  const wb = get('xl/workbook.xml'), rid = (/<sheet [^>]*r:id="([^"]+)"/.exec(wb) || [])[1], rels = get('xl/_rels/workbook.xml.rels'); let target = 'worksheets/sheet1.xml';
  if (rid) { const m = new RegExp('<Relationship [^>]*Id="' + rid + '"[^>]*>').exec(rels); const t = m && /Target="([^"]+)"/.exec(m[0]); if (t) target = t[1].replace(/^\/?(xl\/)?/, ''); }
  const xml = get('xl/' + target); if (!xml) throw new Error('empty workbook');
  const rows = [...xml.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map(r => { const cells = []; for (const c of r[1].matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) { const t = /t="(\w+)"/.exec(c[2]), v = /<v>([\s\S]*?)<\/v>/.exec(c[3] || ''); let val = v ? v[1] : (/<t[^>]*>([\s\S]*?)<\/t>/.exec(c[3] || '') || [])[1] || ''; if (t && t[1] === 's' && v) val = shared[+val] ?? ''; else val = xlsxDec(String(val)); cells[xlsxCol(c[1])] = String(val).trim(); } return Array.from(cells, x => x ?? ''); });
  const hi = rows.findIndex(r => r.filter(Boolean).length >= 3), head = hi >= 0 ? rows[hi] : [], dateCols = head.map((h, i) => /date/i.test(h) ? i : -1).filter(i => i >= 0);
  const lines = rows.filter(r => r.some(Boolean)).map((r, k) => { const cells = r.map((x, i) => dateCols.includes(i) && /^\d{5}(\.\d+)?$/.test(x) && +x > 20000 && +x < 80000 ? xlsxIso(x) : x); while (cells.length && cells.at(-1) === '') cells.pop(); return { cells, text: cells.filter(Boolean).join('  ') }; });
  lines.kind = 'xlsx'; return lines;
}

const xlsxNum = s => { const v = parseFloat(String(s ?? '').replace(/,/g, '')); return isNaN(v) ? null : v; };
function xlsxInterpret(lines) {
  const hi = lines.findIndex(l => l.cells.filter(Boolean).length >= 3); if (hi < 0) return null; const h = lines[hi].cells.map(c => c.toLowerCase()), ix = re => h.findIndex(c => re.test(c)), body = lines.slice(hi + 1).filter(l => !/^total\b/i.test(l.cells[0] || '') && !/^source:/i.test(l.cells[0] || ''));
  const c = { sym: ix(/^(scrip|symbol|security|ticker)/), type: ix(/^(type|side|buy\/sell)/), qty: ix(/^(quantity|qty)/), rate: ix(/gross rate|^rate|^price/), net: ix(/net amount/), date: ix(/execution date|trade date|^date$/), clear: ix(/clearing date|settlement date/) };
  if (c.sym >= 0 && c.type >= 0 && c.qty >= 0 && c.rate >= 0 && c.date >= 0) {
    const trades = []; body.forEach(l => { const x = l.cells, side = sideIn([x[c.type] || ''], x[c.type] || ''), q = xlsxNum(x[c.qty]), p = xlsxNum(x[c.rate]), d = /^\d{4}-\d{2}-\d{2}$/.test(x[c.date] || '') ? x[c.date] : ''; if (!side || !(q > 0) || !(p > 0) || !x[c.sym]) return;
      const g = q * p, net = c.net >= 0 ? xlsxNum(x[c.net]) : null, fee = net != null ? Math.round(Math.abs(net - g) * 100) / 100 : 0;
      trades.push({ date: d, type: side, fromSym: String(x[c.sym]).toUpperCase().trim(), sym: xlsxAlias(x[c.sym]), qty: q, price: p, comm: fee < g * 0.08 ? fee : 0, other: 0, cgt: 0, src: l.text, mapped: true, merged: fee > 0 && fee < g * 0.08, clear: c.clear >= 0 ? x[c.clear] : '' }); });
    Object.entries(SYM_SWAP).forEach(([old, sw]) => { const q = trades.filter(t => t.fromSym === old && t.date < sw.date).reduce((a, t) => a + (t.type === 'BUY' ? t.qty : -t.qty), 0); if (q > 0) { const extra = Math.round(q * sw.ratio) - q; if (extra > 0) trades.push({ date: sw.date, type: 'BUY', sym: sw.to, qty: extra, price: 0, comm: 0, other: 0, cgt: 0, action: 'BONUS', src: `Share swap ${old} to ${sw.to}: ${q} ${old} became ${Math.round(q * sw.ratio)} ${sw.to} (${sw.ratio} for 1), added as free shares so the cost stays the same`, mapped: true }); } });
    if (trades.length) return { mode: 'trades', trades, label: 'Trade report (Excel)' };
  }
  const d = { date: ix(/payment date|^date$/), sym: ix(/^(symbol|scrip|security)/), qty: ix(/no\.? of shares|shares|quantity/), gross: ix(/gross/), tax: ix(/^tax/), zakat: ix(/zakat/), net: ix(/^net/), warrant: ix(/warrant|issue #/) };
  if (d.date >= 0 && d.sym >= 0 && d.gross >= 0 && d.net >= 0) {
    const divs = []; body.forEach(l => { const x = l.cells, dt = /^\d{4}-\d{2}-\d{2}$/.test(x[d.date] || '') ? x[d.date] : '', gross = xlsxNum(x[d.gross]), net = xlsxNum(x[d.net]); if (!dt || !(gross > 0) || !(net > 0)) return; const q = d.qty >= 0 ? xlsxNum(x[d.qty]) : null;
      divs.push({ date: dt, sym: xlsxAlias(x[d.sym]), qty: q || '', rate: q > 0 ? +(gross / q).toFixed(4) : '', gross, tax: d.tax >= 0 ? xlsxNum(x[d.tax]) || 0 : 0, zakat: d.zakat >= 0 ? xlsxNum(x[d.zakat]) || '' : '', net, cdc: d.warrant >= 0 }); });
    if (divs.length) return { mode: 'dividends', divs, label: 'Dividend history (Excel)' };
  }
  const f = { desc: ix(/^description/), comm: ix(/^commission/), sst: ix(/sst|sales tax/), date: ix(/^date$/) };
  if (f.desc >= 0 && f.comm >= 0 && f.sst >= 0 && f.date >= 0) {
    const fees = []; body.forEach(l => { const x = l.cells, m = /^(Buy|Sell)\s+(\S+)\s+([\d,.]+)\s*@/i.exec(x[f.desc] || ''); if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(x[f.date] || '')) return; fees.push({ type: m[1].toUpperCase(), sym: xlsxAlias(m[2]), qty: xlsxNum(m[3]), date: x[f.date], comm: xlsxNum(x[f.comm]) || 0, sst: xlsxNum(x[f.sst]) || 0 }); });
    if (fees.length) return { mode: 'fees', fees, label: 'Fees and taxes (Excel)' };
  }
  return null;
}

// Fees file: commission and sales tax per order. Orders are matched to trades by company, side and clearing date, and each trade's total fee is shared as commission and sales tax in the file's own ratio.
const feeGroups = fees => { const g = {}; fees.forEach(f => { const k = f.sym + '|' + f.type + '|' + f.date, o = g[k] || (g[k] = { c: 0, s: 0 }); o.c += f.comm; o.s += f.sst; }); return g; };
function feeSplit(total, g) { if (!g || !(g.c > 0)) return null; const r = g.s / g.c, tax = Math.round(total * r / (1 + r) * 100) / 100; return { comm: Math.round((total - tax) * 100) / 100, tax }; }
function feeApply(rows, fees) { // import rows (trades file + fees file dropped together)
  const g = feeGroups(fees); let n = 0; rows.forEach(t => { if (!t.clear) return; const s = feeSplit((+t.comm || 0) + (+t.other || 0), g[t.sym + '|' + t.type + '|' + t.clear]); if (s) { t.comm = s.comm; t.other = s.tax; t.merged = false; n++; } }); return n;
}
const feeShift = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const feeBiz = (d, n) => { const x = new Date(Date.parse(d + 'T12:00:00Z')); while (n > 0) { x.setUTCDate(x.getUTCDate() + 1); if (x.getUTCDay() !== 0 && x.getUTCDay() !== 6) n--; } return x.toISOString().slice(0, 10); };
function feePlan(pf, fees) { // each existing trade belongs to the order whose clearing date is T+2 (or T+1) business days after it, else the nearest one within a week
  const g = feeGroups(fees), by = {}, used = new Set(), plan = []; Object.entries(g).forEach(([k, v]) => { const [sym, type, date] = k.split('|'); (by[sym + '|' + type] = by[sym + '|' + type] || []).push({ k, date, v }); });
  pf.trades.forEach(t => { if (t.action || +t.tax > 0 || !((+t.fee || 0) > 0)) return; const l = by[t.sym + '|' + t.type]; if (!l) return; const hi = feeShift(t.date, 7), c = l.find(x => x.date === feeBiz(t.date, 2)) || l.find(x => x.date === feeBiz(t.date, 1)) || l.filter(x => x.date > t.date && x.date <= hi).sort((p, q) => p.date.localeCompare(q.date))[0]; if (!c) return; const sp = feeSplit(+t.fee, c.v); if (sp) { plan.push({ t, ...sp }); used.add(c.k); } });
  return { plan, miss: Object.keys(g).length - used.size, groups: Object.keys(g).length };
}
function drawFees(box) {
  const pf = getPf(IMP.pfId), p = feePlan(pf, IMP.fees), comm = p.plan.reduce((a, x) => a + x.comm, 0), tax = p.plan.reduce((a, x) => a + x.tax, 0);
  box.innerHTML = impFilesHtml() + `<div class="impkpis"><div class="impk"><span>Trades to update</span><b>${p.plan.length}</b><small>of ${pf.trades.length} in ${esc(pf.name)}</small></div><div class="impk"><span>Commission</span><b>${fmt(comm)}</b></div><div class="impk"><span>Sales tax</span><b>${fmt(tax)}</b></div><div class="impk"><span>Orders in the file</span><b>${p.groups}</b><small>${p.miss ? p.miss + ' not found in this portfolio' : 'all matched'}</small></div></div>
    <div class="lbl" style="margin:8px 0">Each trade keeps its total fee; it is only split into commission and sales tax, so cash and profit do not change.</div>
    <div class="row wrap impfoot"><button type="button" id="impOk"${p.plan.length ? '' : ' disabled'}>Update the trades</button><button type="button" class="ghost" id="impClear">Cancel</button><span id="impErr" class="dn" role="alert"></span></div>`;
}
function approveFees(pf) { const p = feePlan(pf, IMP.fees); p.plan.forEach(x => { x.t.comm = x.comm; x.t.tax = x.tax; x.t.fee = Math.round((x.comm + x.tax) * 100) / 100; }); IMP.fees = []; save(); finishImport(pf, `Split the fees of ${p.plan.length} trade${p.plan.length === 1 ? '' : 's'} into commission and sales tax in ${pf.name}. Cash is unchanged at ${fmt(pf.cash)}.`); }

{ const _read = readFile, _interp = interpret, _draw = drawPreview, _approve = approveImport;
  readFile = (file, setMsg) => /\.xlsx$/i.test(file.name) ? xlsxLines(file) : _read(file, setMsg);
  interpret = lines => { if (lines.kind === 'xlsx') { const r = xlsxInterpret(lines); if (r) return r; lines.kind = 'csv'; lines.forEach(l => { l.csv = true; }); } return _interp(lines); };
  drawPreview = () => { if (IMP.mode === 'fees' && IMP.fees && IMP.fees.length) { const box = $('#impBox'); if (box) return drawFees(box); } return _draw(); };
  approveImport = () => { if (IMP.mode === 'fees') { const pf = getPf(IMP.pfId); return pf && approveFees(pf); } return _approve(); }; }
