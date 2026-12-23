// Readers for Arif Habib (AHL) research that you receive by email: the "Morning News" email (pasted text) and research PDFs (text read in the browser).
// Plain functions with no page dependencies, so they can also be tested in Node. Only facts are kept (title, date, tickers, tone, rating and target when the note states them, a short summary), never the document itself.
(function (root) {
  const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const iso = (y, m, d) => y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  const STOP = new Set(['POWER', 'TOTAL', 'LOCAL', 'NORTH', 'SOUTH', 'EXPORTS', 'SOURCE', 'SOURCES', 'TONS', 'PSX', 'KSE', 'USD', 'PKR', 'FY', 'YOY', 'MOM', 'QOQ', 'EPS', 'ROE', 'ROA', 'GDP', 'CPI', 'IMF', 'SBP', 'FBR', 'AHL', 'NEPRA', 'OGRA', 'SECP', 'APCMA', 'NTDC', 'CSA', 'COD', 'MTPA', 'LNG', 'SPLY', 'THE', 'AND', 'FOR', 'BUY', 'SELL', 'HOLD', 'REP', 'PAGE', 'ROE', 'NM', 'EXHIBIT', 'WTI', 'MW', 'TEL', 'US', 'UK', 'AI', 'IT', 'SOTP', 'RBV', 'DCF']);

  // ---- the "Morning News" email ----
  function parseEmail(raw) {
    const lines = String(raw || '').replace(/\r/g, '').split('\n').map(l => l.replace(/[*_]/g, '').trim());
    let date = null;
    for (const l of lines.slice(0, 15)) { const m = /(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\s*[’'`]?\s*(\d{2,4})/.exec(l); if (m && MONTHS[m[2].slice(0, 3).toLowerCase()] != null) { let y = +m[3]; if (y < 100) y += 2000; date = iso(y, MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]); break; } }
    const out = { kind: 'news', date, title: 'Morning News', items: [], meetings: [], fx: {}, syms: [] }; let sec = '', cur = null;
    const push = () => { if (cur && cur.t) out.items.push(cur); cur = null; };
    for (const l of lines) {
      if (!l) continue;
      if (/^Regards/i.test(l)) { push(); break; }
      if (/^(Politics|Economy)/i.test(l)) { push(); sec = 'macro'; continue; }
      if (/^(Sector|Company)/i.test(l)) { push(); sec = 'company'; continue; }
      if (/^Board Meetings?/i.test(l)) { push(); sec = 'board'; continue; }
      if (/^Currency|^Commodit/i.test(l)) { push(); sec = 'fx'; continue; }
      if (sec === 'board') { const m = /^([A-Z0-9][A-Z0-9\-]*)\s+(\d{1,2}:\d{2}\s*[AP]M)/i.exec(l); if (m) out.meetings.push({ sym: m[1].toUpperCase(), time: m[2].toUpperCase() }); continue; }
      if (sec === 'fx') { const m = /^(.*?)\s+([\d,]+(?:\.\d+)?)$/.exec(l); if (m) out.fx[m[1].trim()] = parseFloat(m[2].replace(/,/g, '')); continue; }
      if (/^https?:\/\//i.test(l)) { if (cur && !cur.u) cur.u = l; continue; }
      const tg = /^(Positive|Negative|Neutral)(?:\s+for\s+(.+))?$/i.exec(l);
      if (tg && cur) { cur.tone = tg[1].toLowerCase(); cur.syms = tg[2] ? tg[2].split(/[,&\/]|\band\b/i).map(x => x.trim().toUpperCase()).filter(x => /^[A-Z0-9\-]{2,10}$/.test(x)) : []; cur.sec = sec; push(); continue; }
      if (!sec) continue; // the title line above the first section
      push(); cur = { t: l, u: '', sec, tone: 'neutral', syms: [] };
    }
    push();
    out.syms = [...new Set([...out.items.flatMap(i => i.syms), ...out.meetings.map(m => m.sym)])];
    return out;
  }

  // ---- a research PDF (text already extracted) ----
  function parseReport(text, fileName, symSet) {
    const full = String(text || '').replace(/\r/g, ''), cut = full.search(/Analyst Certification|Equity Research Ratings/i), body = cut > 0 ? full.slice(0, cut) : full;
    const out = { kind: 'report', date: null, title: String(fileName || 'Research note').replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim(), syms: [], rating: '', tp: null, summary: '', stated: false };
    const d = /(\d{1,2})\s*[-\s]\s*([A-Za-z]{3})[a-z]*\s*[-\s,]+\s*(\d{4})/.exec(body.slice(0, 2500)); if (d && MONTHS[d[2].toLowerCase()] != null) out.date = iso(+d[3], MONTHS[d[2].toLowerCase()], +d[1]);
    // tickers: named in the title, or mentioned at least twice in the text
    const counts = {}; for (const m of body.matchAll(/(^|[^A-Za-z0-9])([A-Z][A-Z0-9]{1,7})(?![A-Za-z0-9])/g)) { const t = m[2]; if (!STOP.has(t) && (!symSet || symSet.has(t))) counts[t] = (counts[t] || 0) + 1; }
    const inTitle = new Set([...out.title.matchAll(/[A-Z][A-Z0-9]{1,7}/g)].map(m => m[0]).filter(t => !STOP.has(t) && (!symSet || symSet.has(t))));
    out.syms = Object.entries(counts).filter(([t, n]) => inTitle.has(t) || n >= 2).sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, 12);
    inTitle.forEach(t => { if (!out.syms.includes(t)) out.syms.unshift(t); });
    // a rating and a target price, when the note states them for a single stock
    const one = out.syms.length === 1 || inTitle.size === 1;
    const tp = /(?:Target\s*Price|\bTP\b|\bPT\b)[^\n\d]{0,40}(?:Rs\.?|PKR)?\s?([\d,]+(?:\.\d+)?)/i.exec(body), rt = /\b(?:Rating|Recommendation|Call)\s*[:\-]?\s*(BUY|HOLD|SELL)\b/i.exec(body);
    if (one && tp) { const v = parseFloat(tp[1].replace(/,/g, '')); if (v > 0 && v < 100000) { out.tp = v; out.stated = true; } }
    if (one && rt) { out.rating = rt[1].toUpperCase(); out.stated = true; }
    // an explicit stance sentence, as in AHL's result alerts: "We maintain our BUY stance on AIRLINK. The stock is trading at a forward P/E of 7.4x ..."
    const flat = body.replace(/\uFFFD/g, ' ').replace(/\s+/g, ' '), isSym = t => t && t === t.toUpperCase() && !STOP.has(t) && (!symSet || symSet.has(t));
    const pats = [
      [/\b(maintain|reiterate|retain|reaffirm)\w*\s+(?:our\s+|an?\s+|the\s+)?(BUY|HOLD|SELL)\b(?:\s+(?:stance|rating|call|recommendation))?\s+(?:on|for)\s+([A-Za-z][A-Za-z0-9]{1,7})\b/i, 2, 3, 1],
      [/\b(BUY|HOLD|SELL)\s+(?:stance|rating|call|recommendation)\s+(?:on|for)\s+([A-Za-z][A-Za-z0-9]{1,7})\b/i, 1, 2, 0],
      [/\b(upgrad|downgrad|initiat|assign)\w*\s+(?:our\s+(?:stance|rating|recommendation)\s+)?(?:on\s+)?(?:coverage\s+)?([A-Za-z][A-Za-z0-9]{1,7})\s+(?:with\s+a\s+|at\s+|to\s+)(BUY|HOLD|SELL)\b/i, 3, 2, 1],
      [/\b(upgrad|downgrad|initiat|assign)\w*\s+(?:our\s+(?:stance|rating|recommendation)\s+)?(?:to|with\s+a|at)\s+(BUY|HOLD|SELL)\b(?:\s+(?:stance|rating|call))?\s+(?:on|for)\s+([A-Za-z][A-Za-z0-9]{1,7})\b/i, 2, 3, 1]
    ];
    for (const [re, ri, si, ai] of pats) { const m = re.exec(flat); if (!m) continue; const sym = m[si]; if (sym !== sym.toUpperCase() || !isSym(sym)) continue;
      out.rating = m[ri].toUpperCase(); out.rsym = sym; out.action = ai ? ({ maintain: 'maintained', reiterat: 'reiterated', retain: 'retained', reaffirm: 'reaffirmed', upgrad: 'upgraded', downgrad: 'downgraded', initiat: 'initiated', assign: 'assigned' }[Object.keys({ maintain: 1, reiterat: 1, retain: 1, reaffirm: 1, upgrad: 1, downgrad: 1, initiat: 1, assign: 1 }).find(k => m[ai].toLowerCase().startsWith(k))] || '') : ''; out.stated = true;
      const sentStart = Math.max(0, flat.lastIndexOf('. ', m.index) + 2), snippet = flat.slice(sentStart, sentStart + 300); const ends = [...snippet.matchAll(/(?<![\d])\.(?!\d)\s/g)].map(x => x.index + 1); out.stanceText = (ends.length > 1 ? snippet.slice(0, ends[1]) : ends.length ? snippet.slice(0, ends[0]) : snippet.replace(/\s+\S*$/, '')).trim().slice(0, 280);
      const win = flat.slice(m.index, m.index + 320), tpm = /(?:target\s*price|\bTP\b)[^.\d]{0,40}(?:PKR|Rs\.?)\s?([\d,]+(?:\.\d+)?)/i.exec(win), by = /\b(Dec|Jun)['’`]?\s?(\d{2})\b/i.exec(win);
      if (tpm) { const v = parseFloat(tpm[1].replace(/,/g, '')); if (v > 0 && v < 100000) out.tp = v; } if (by) out.tpBy = by[1][0].toUpperCase() + by[1].slice(1).toLowerCase() + "'" + by[2];
      if (!out.syms.includes(sym)) out.syms.unshift(sym); break; }
    // a short summary: the first real paragraph of prose
    const paras = body.replace(/\uFFFD/g, ' ').split(/\n\s*\n/).map(p => p.replace(/^[\s•·▪\-–]+/gm, '').replace(/\s+/g, ' ').trim()).filter(p => p.length >= 110 && /[a-z]{3,}.*\./.test(p) && !/Best (Broker|Bank|Corporate|Investment|Brokerage|Economic|for|Gender|Securities|Equity)/.test(p) && !/@|UAN:|Research Analyst|^Page d/i.test(p));
    if (paras[0]) paras[0] = paras[0].replace(/^Page\s*\d+\s*(\d{1,2}\s+)?/i, '');
    out.summary = out.stanceText ? out.stanceText : paras[0] ? paras[0].slice(0, 280).replace(/\s+\S*$/, '') + (paras[0].length > 280 ? '…' : '') : '';
    return out;
  }
  const api = { parseEmail, parseReport };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AHLP = api;
})(typeof window !== 'undefined' ? window : globalThis);
