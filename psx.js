// Parsers for public pages of dps.psx.com.pk (personal use). Shared by serve.js and psx-data/crawl.js.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', HEADERS = { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' };
const strip = s => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const num = s => { if (s == null) return null; const neg = /\(.*\)/.test(s); const n = parseFloat(String(s).replace(/[^\d.\-]/g, '')); return isNaN(n) ? null : neg ? -Math.abs(n) : n; };

async function get(path) {
  const r = await fetch('https://dps.psx.com.pk' + path, { headers: HEADERS });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + path + ' ' + (await r.text().catch(() => '')).replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220));
  return r.text();
}
const tableRows = html => [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m => [...m[1].matchAll(/<t[dh]([^>]*)>([\s\S]*?)<\/t[dh]>/g)]
  .map(c => ({ t: strip(c[2]), o: (c[1].match(/data-order="([^"]*)"/) || [])[1], title: ((c[2].match(/data-title="([^"]*)"/) || [])[1] || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'") || undefined, href: (c[2].match(/href="([^"]*)"/) || [])[1] })));

// The screener leaves the sector empty for ~50 old listings (rights letters, modarabas, delisted or suspended names). Fill what can be told for sure, mark it sectorInferred, leave the rest empty.
const SECTOR_BY_NAME = [[/modaraba|\bmod$/i, '0819'], [/stock fund|mutual fund/i, '0806'], [/international air|airlines/i, '0833'], [/akzo|chemical/i, '0805'], [/engro foods|foods?\b/i, '0810'],
  [/capital limited|discount|guarantee/i, '0813'], [/power generation/i, '0824'], [/technolog|network systems/i, '0828'], [/steel/i, '0808'], [/particle board|packag/i, '0822'], [/textile/i, '0829']];
function fillSectors(rows) {
  const base = s => String(s).replace(/(\s+(?:NC|X[DBR]))+$/, ''), by = new Map(rows.map(r => [base(r.symbol), r]));
  rows.forEach(r => {
    if (r.sectorCode) return;
    const sym = base(r.symbol), isRight = /\(R\)|\bright\b/i.test(r.name || '') || /R\d$/.test(sym);
    let code = '';
    if (isRight) { const par = by.get(sym.replace(/R\d*$/, '')); if (par && par.sectorCode) code = par.sectorCode; }
    if (!code) { const hit = SECTOR_BY_NAME.find(([re]) => re.test(r.name || '')); if (hit && !isRight) code = hit[1]; }
    if (code) { r.sectorCode = code; r.sectorInferred = true; }
  });
  return rows;
}

function parseScreener(html) {
  return fillSectors(tableRows(html).filter(r => r.length >= 11 && r[0].o).map(r => ({ symbol: r[0].t, name: r[0].title, sectorCode: r[1].t, listedIn: r[2].t.split(','),
    marketCap: +r[3].o, price: +r[4].o, changePct: +r[5].o, oneYearChangePct: +r[6].o, peTTM: +r[7].o, dividendYieldPct: +r[8].o, freeFloat: +r[9].o, avgVolume30d: +r[10].o })));
}

function section(html, id) { // html between id="x" and the next section id
  const i = html.indexOf('id="' + id + '"'); if (i < 0) return '';
  const ids = ['profile', 'equity', 'announcements', 'financials', 'ratios', 'payouts', 'reports', 'disclaimer-modal'].filter(x => x !== id);
  let end = html.length; ids.forEach(x => { const j = html.indexOf('id="' + x + '"', i + 10); if (j > 0 && j < end) end = j; });
  return html.slice(i, end);
}
const tablesOf = seg => [...seg.matchAll(/<table[\s\S]*?<\/table>/g)].map(t => tableRows(t[0]).map(r => r.map(c => c.t)).filter(r => r.length));

function parseCompany(html, symbol) {
  const stat = label => { const m = html.match(new RegExp('stats_label">\\s*' + label + '[^<]*<\\/div>\\s*<div class="stats_value">([^<]+)<', 'i')); return m ? m[1].trim() : null; };
  const price = num((html.match(/quote__close">Rs\.?([\d,\.]+)/) || [])[1]);
  const prof = strip(section(html, 'profile'));
  const field = (label, next) => { const m = prof.match(new RegExp(label + ' (.*?)(?: ' + next + ' |$)')); return m ? m[1].trim() : null; };
  const desc = (prof.match(/BUSINESS DESCRIPTION (.*?) KEY PEOPLE/) || [])[1] || null;
  const people = (prof.match(/KEY PEOPLE (.*?) ADDRESS/) || [])[1] || null;
  const eq = strip(section(html, 'equity'));
  const fin = tablesOf(section(html, 'financials')), rat = tablesOf(section(html, 'ratios')), ann = tablesOf(section(html, 'announcements'));
  return { symbol, name: (html.match(/quote__name">([^<]+)</) || [])[1]?.trim() || null, sector: strip((html.match(/quote__sector"><span>([^<]+)</) || [])[1] || '') || null,
    price, change: num((html.match(/change__value">([^<]+)</) || [])[1]), changePct: num((html.match(/change__percent">\s*\(?([^<)]+)/) || [])[1]),
    stats: { open: num(stat('Open')), high: num(stat('High')), low: num(stat('Low')), volume: num(stat('Volume')), ldcp: num(stat('LDCP')), circuitBreaker: stat('CIRCUIT BREAKER'),
      dayRange: stat('DAY RANGE'), range52w: stat('52-WEEK RANGE'), askPrice: num(stat('Ask Price')), bidPrice: num(stat('Bid Price')), var: stat('VAR'), haircut: stat('HAIRCUT'), peRatio: stat('P/E Ratio'), ytd: stat('YTD Change'), oneYear: stat('1-Year Change') },
    profile: { description: desc, keyPeople: people, address: field('ADDRESS', 'WEBSITE'), website: field('WEBSITE', 'REGISTRAR'), registrar: field('REGISTRAR', 'AUDITOR'), auditor: field('AUDITOR', 'Fiscal Year End|FISCAL YEAR END|INCORPORATION|$x'), raw: prof.slice(0, 2500) },
    equity: { marketCapThousands: num((eq.match(/Market Cap \(000' s \) ([\d,\.]+)/) || [])[1]), shares: num((eq.match(/Shares ([\d,]+)/) || [])[1]), freeFloatShares: num((eq.match(/Free Float ([\d,]+)/) || [])[1]), freeFloatPct: num((eq.match(/Free Float ([\d.]+)%/) || [])[1]) },
    financialTables: fin, ratioTables: rat, announcementTables: ann, fetchedAt: new Date().toISOString() };
}
module.exports = { get, tableRows, parseScreener, parseCompany, tablesOf, strip, num };
