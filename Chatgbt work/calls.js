// Broker calls for the Zarfolio price server: price targets and buy / hold / sell views on PSX stocks, collected from public news headlines.
// Pakistani brokerages (Topline, AHL, BMA, JS Global, KTrade ...) publish research that the business press reports ("LUCK eyes Rs602/share", "Topline upgrades ... to Buy").
// Only the headline, the source, the date and the link are kept (every item links to the publisher). A headline is kept only when it names a listed stock and gives a
// target price, a stated upside or an explicit rating. The list refreshes on a timer (every 6 hours) and also when a request finds it stale.
// These are reported opinions of third parties, not Zarfolio advice, and the list is not complete.
const fs = require('fs'), path = require('path');

const EVERY = 6 * 3600e3, MAX_AGE = 400 * 864e5, KEEP = 500;
const BROKERS = [['Topline', /topline/i], ['AHL', /\bAHL\b|arif habib/i], ['BMA Capital', /\bBMA\b/i], ['JS Global', /\bJS Global\b|JS Research/i], ['KTrade', /k-?trade/i], ['Intermarket', /intermarket|\bIMS\b/i],
  ['Taurus', /taurus/i], ['Foundation', /foundation securities/i], ['Insight', /insight securities/i], ['Optimus', /optimus/i], ['Pearl', /pearl securities/i], ['Next Capital', /next capital/i],
  ['AKD', /\bAKD\b/i], ['Chase', /chase securities/i], ['Spectrum', /spectrum securities/i], ['Alfalah Securities', /alfalah securities/i], ['Aba Ali Habib', /aba ali habib|\bAAH\b/i],
  ['Sherman', /sherman securities/i], ['Ismail Iqbal', /ismail iqbal/i], ['Fortune', /fortune securities/i], ['Zafar', /zafar securities/i], ['Elixir', /elixir securities/i], ['Shajar', /shajar/i],
  ['HSBC', /\bHSBC\b/], ['Citi', /\bCiti(group)?\b/], ['Standard Chartered', /standard chartered/i], ['Morgan Stanley', /morgan stanley/i], ['Jefferies', /jefferies/i]];
const QUERIES = ['PSX target price per share brokerage', 'Mettis Global per share target price PSX', 'Topline Securities target price', 'Arif Habib AHL target price share', 'BMA Capital target price',
  'JS Global target price PSX', 'KTrade tips share PSX', 'Intermarket Securities target price', 'Taurus Securities target price', 'Foundation Securities target price PSX', 'Insight Securities target price',
  'Optimus Capital target price', 'AKD Securities target price', 'brokerage upgrades downgrades PSX stock Buy', 'brokerage recommends Buy PSX stock', 'analysts Buy rating Pakistan stock target'];
const SKIP_TICKERS = new Set(['PSX', 'KSE', 'FY', 'TP', 'PT', 'PKR', 'USD', 'CEO', 'IMF', 'SBP', 'FBR', 'ETF', 'IPO', 'AGM', 'EPS', 'GDP', 'CPI', 'PAT', 'DPS', 'YOY', 'QOQ', 'NEPRA', 'OGRA', 'SECP', 'MSCI', 'AI', 'US', 'UK', 'IT', 'THE', 'AND', 'FOR', 'BUY', 'SELL', 'HOLD', 'NEW', 'ALL', 'ONE', 'TOP', 'PEAK', 'MAX', 'PRE', 'FFC2']);

function createCalls(dataDir, forecastOf) {
  const file = path.join(dataDir, 'json', 'broker-calls.json'), st = { items: [], at: 0, busy: null, error: null, mettisDone: false };
  try { const f = JSON.parse(fs.readFileSync(file, 'utf8')); st.items = Array.isArray(f.items) ? f.items : []; st.at = f.at || 0; st.mettisDone = !!f.mettisDone; } catch (e) { }

  const decode = t => String(t || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const tagText = (b, tag) => { const m = b.match(new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)</' + tag + '>')); return m ? m[1] : ''; };
  const norm = t => String(t || '').toLowerCase().replace(/&amp;/g, '&').replace(/[’‘`]s?\b/g, '').replace(/[^a-z0-9& ]+/g, ' ').replace(/\s+/g, ' ').trim();

  // symbol and company-name lookup from the saved screener
  let names = null;
  const lookup = () => {
    if (names && Date.now() - names.at < 6 * 3600e3) return names;
    let rows = []; try { rows = JSON.parse(fs.readFileSync(path.join(dataDir, 'json', 'screener.json'), 'utf8')).stocks || []; } catch (e) { }
    const syms = new Set(), alias = [], bigNames = [];
    rows.forEach(r => { const sym = String(r.symbol || '').replace(/(\s+(?:NC|X[DBR]))+$/, ''); if (!sym || syms.has(sym)) return; syms.add(sym);
      const full = norm(r.name).replace(/\b(limited|ltd|company|corporation|corp|co|pvt|private|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
      if (full.length >= 8) alias.push([full, sym]); if ((r.listedIn || []).includes('KSE100') && r.name) bigNames.push(String(r.name).replace(/&amp;/g, '&').replace(/s+(Limited|Ltd.?)$/i, '')); });
    alias.sort((a, b) => b[0].length - a[0].length); // longest names first
    return names = { at: Date.now(), syms, alias, bigNames };
  };
  const symOf = (title, L) => {
    const n = ' ' + norm(title) + ' '; for (const [a, s] of L.alias) if (n.includes(' ' + a + ' ') || n.includes(' ' + a + 's ')) return s;
    for (const m of title.matchAll(/(^|[^A-Za-z0-9])([A-Z]{3,8})(?![A-Za-z0-9])/g)) { const t = m[2]; if (L.syms.has(t) && !SKIP_TICKERS.has(t)) return t; }
    return null;
  };

  const money = s => parseFloat(String(s).replace(/,/g, ''));
  // a research call: a price target (stated with a target word), a stated upside, or an explicit rating in a research context. Dividends, stake sales, share issues and policy-rate stories are not calls.
  const NOT_RESEARCH = /\b(dividend|payout|bonus|right shares?|stake|acquir\w*|acquisition|offer to|sukuk|policy rate|profit (?:down|up|jump|falls?|rises?)|posts?|declares?|announces?|strike price|floor price|offer price|issue price|buy-?back|tender)\b/i;
  const TARGET_WORD = /(?:target(?:\s+price)?|\bTP\b|\bPT\b|fair\s+value|price\s+target|projected\s+to\s+reach|likely\s+to\s+(?:hit|reach)|\bto\s+(?:hit|reach|near|touch)\b|\beyes?\b|poised\s+for|seen\s+(?:at|rising\s+to|reaching)|rising\s+to|set\s+to\s+(?:hit|near)|tips?)/i;
  function parseCall(title) {
    const research = TARGET_WORD.test(title) || /\b(recommend\w*|rating|upgrades?|downgrades?|initiat\w+\s+coverage|reiterates?|maintains?)\b/i.test(title);
    if (!research) return { tp: null, up: null, r: '', b: '' };
    let tp = null; const m = /(?:target(?:\s+price)?|\bTP\b|\bPT\b|fair\s+value|price\s+target|projected\s+to\s+reach|likely\s+to\s+(?:hit|reach)|\bto\s+(?:hit|reach|near|touch)\b|\beyes?|poised\s+for|seen\s+(?:at|rising\s+to|reaching)|rising\s+to|upside\s+to|set\s+to\s+(?:hit|near))[^0-9]{0,40}Rs\.?\s?([\d,]+(?:\.\d+)?)(?!\d|\.\d|\s*(?:m|mn|bn|b|million|billion|crore)\b)/i.exec(title) || /Rs\.?\s?([\d,]+(?:\.\d+)?)(?!\d|\.\d|\s*(?:m|mn|bn|b|million|billion|crore)\b)\s*(?:\/|per\s+)\s*share/i.exec(title);
    if (m && !(NOT_RESEARCH.test(title) && !/target|\bTP\b|fair value|eyes?|poised|to (?:hit|reach|near)/i.test(title))) { const v = money(m[1]); if (v > 0 && v < 100000) tp = v; }
    const u = /(\d{1,3}(?:\.\d+)?)\s?%\s*(?:upside|gain|potential|appreciation)/i.exec(title), up = u ? parseFloat(u[1]) : null;
    let r = '';
    if (!/\b(stake|acquir\w*|offer to|sell[- ]?off|selling|buy-?back|policy rate)\b/i.test(title)) {
      if (/\b(buy|overweight|outperform|accumulate)\b/i.test(title)) r = 'BUY';
      else if (/\b(sell|underweight|underperform|reduce)\b/i.test(title)) r = 'SELL';
      else if (/\b(hold|neutral|market perform|equal[- ]?weight)\b/i.test(title)) r = 'HOLD';
      if (/downgrades?\s+to\s+(?:hold|neutral)/i.test(title)) r = 'HOLD';
    }
    let br = ''; for (const [name, re] of BROKERS) if (re.test(title)) { br = name; break; }
    return { tp, up, r, b: br };
  }

  async function pull(q) {
    const url = 'https://news.google.com/rss/search?q=' + encodeURIComponent(q + ' when:400d') + '&hl=en-PK&gl=PK&ceid=PK:en';
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ZarfolioCalls/1.0)', 'Accept': 'application/rss+xml, application/xml;q=0.9, */*;q=0.8' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const xml = await r.text(), out = [], L = lookup();
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const b = m[1], src = decode(tagText(b, 'source')), link = decode(tagText(b, 'link')), when = Date.parse(decode(tagText(b, 'pubDate')));
      let title = decode(tagText(b, 'title')); if (src && title.endsWith(' - ' + src)) title = title.slice(0, -(src.length + 3));
      if (!title || !/^https?:\/\//i.test(link) || !isFinite(when) || Date.now() - when > MAX_AGE) continue;
      const sym = symOf(title, L); if (!sym) continue;
      const c = parseCall(title); if (c.tp == null && c.up == null && !c.r) continue; // a call needs a target, an upside or a rating
      out.push({ t: title.slice(0, 220), u: link, s: src.slice(0, 60), d: when, sym, b: c.b, tp: c.tp, up: c.up, r: c.r });
    }
    return out;
  }

  async function pullMettis(pages) {
    const UA = 'Mozilla/5.0 (compatible; ZarfolioCalls/1.0)', out = [];
    const first = await fetch('https://mettisglobal.news/Equity', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
    if (!first.ok) throw new Error('HTTP ' + first.status);
    const m = /data-lastnewsid="(\d+)" data-category="([^"]*)"/.exec(await first.text()); if (!m) return out;
    let last = +m[1]; const L = lookup();
    for (let p = 0; p < pages; p++) {
      const r = await fetch('https://mettisglobal.news/Home/LoadMore?lastNewsID=' + last + '&lastNewsCategory=' + encodeURIComponent(m[2]), { headers: { 'User-Agent': UA, 'X-Requested-With': 'XMLHttpRequest' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) break; const j = await r.json(); if (!Array.isArray(j) || !j.length) break;
      for (const it of j) {
        last = Math.min(last, it.rowid || last);
        const title = ((it.headings && it.headings.heading) || []).join(' ').trim(), desc = ((it.descriptions && it.descriptions.description) || []).join(' '), when = Date.parse(String(it.publishedTime || '') + '+05:00');
        if (!title || !it.link || !isFinite(when) || Date.now() - when > MAX_AGE) continue;
        const c = parseCall(title); if (c.tp == null && c.up == null && !c.r) continue;
        const tag = /\(PSX:\s*([A-Z0-9]+)\)/.exec(title + ' ' + desc), sym = tag && L.syms.has(tag[1]) ? tag[1] : symOf(title, L); if (!sym) continue;
        out.push({ t: title.slice(0, 220), u: 'https://mettisglobal.news/' + it.link, s: 'Mettis Global', d: when, sym, b: c.b, tp: c.tp, up: c.up, r: c.r });
      }
      await new Promise(r => setTimeout(r, 150));
    }
    return out;
  }

  function refresh() {
    if (st.busy) return st.busy;
    return st.busy = (async () => {
      try {
        // the general searches, then one search per large stock (the press names the company in the headline); six at a time
        const L = lookup(), big = L.bigNames.slice(0, 70).map(n => '"' + n + '" target price per share'), qs = [...QUERIES, ...big], got = [];
        for (let i = 0; i < qs.length; i += 6) got.push(...await Promise.allSettled(qs.slice(i, i + 6).map(pull)));
        const ok = got.filter(g => g.status === 'fulfilled');
        try { const mt = await pullMettis(st.mettisDone ? 8 : 80); ok.push({ status: 'fulfilled', value: mt }); st.mettisDone = true; } catch (e) { console.log('[calls] mettis:', e.message); }
        if (!ok.length) throw new Error(got[0] && got[0].reason ? got[0].reason.message : 'no feed answered');
        const seen = new Set(), all = [];
        [...ok.flatMap(g => g.value), ...st.items].filter(i => Date.now() - i.d <= MAX_AGE).sort((a, b) => b.d - a.d).forEach(i => { const key = i.sym + '|' + (i.tp || '') + '|' + norm(i.t).slice(0, 70); if (seen.has(key)) return; seen.add(key); all.push(i); });
        st.items = all.slice(0, KEEP); st.at = Date.now(); st.error = null;
        try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ at: st.at, mettisDone: st.mettisDone, items: st.items })); } catch (e) { }
        console.log('[calls] ' + st.items.length + ' items');
      } catch (e) { st.error = e.message; console.log('[calls] failed:', e.message); }
      finally { st.busy = null; }
    })();
  }

  async function reply(sym) {
    // never make the caller wait for the crawl (70+ searches and up to 80 Mettis pages take minutes on a cold server): start it and answer with what is saved
    if (!st.at || Date.now() - st.at > EVERY + 5 * 60e3) refresh();
    const items = sym ? st.items.filter(i => i.sym === sym) : st.items;
    return { updatedAt: st.at, everyHours: EVERY / 3600e3, error: st.error, loading: !!st.busy && !st.items.length, count: items.length, items };
  }

  // ---- analyst consensus per stock: how many analysts cover it, the consensus rating, the average / low / high target and the recommendation split ----
  // Read from the public forecast page of stockanalysis.com (the figures there come from S&P Global; individual brokers are not named). Cached for a day per stock.
  const cfile = path.join(dataDir, 'json', 'analyst-consensus.json'), cons = { map: {}, busy: new Map(), q: Promise.resolve() };
  try { cons.map = JSON.parse(fs.readFileSync(cfile, 'utf8')) || {}; } catch (e) { }
  const num = x => { const v = parseFloat(String(x).replace(/,/g, '')); return isFinite(v) ? v : null; };
  function parseConsensus(html) {
    const t = decode(html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' '));
    const m = /According to (\d+) analysts? polled by S&P Global, .*? has a consensus rating of "([^"]+)" and an average price target of Rs ([\d,.]+)\.[^]*?lowest is Rs ([\d,.]+)[^]*?highest is Rs ([\d,.]+)/i.exec(t);
    if (!m) return { n: 0 };
    const out = { n: +m[1], rating: m[2], avg: num(m[3]), low: num(m[4]), high: num(m[5]) };
    const tr = /Strong Buy ((?:\d+ ?)+)Buy ((?:\d+ ?)+)Hold ((?:\d+ ?)+)Sell ((?:\d+ ?)+)Strong Sell ((?:\d+ ?)+)Total/.exec(t);
    if (tr) { const last = g => +g.trim().split(/\s+/).pop(); out.sb = last(tr[1]); out.b = last(tr[2]); out.h = last(tr[3]); out.s = last(tr[4]); out.ss = last(tr[5]); }
    const e1 = /EPS This Year ([\d.,-]+) from/.exec(t), e2 = /EPS Next Year ([\d.,-]+) from/.exec(t); if (e1) out.epsNow = num(e1[1]); if (e2) out.epsNext = num(e2[1]);
    const px = /Rs\s*[\d,.]+\s*\(\+?-?[\d.]+%\)/.exec(t); out.page = true;
    return out;
  }
  const MARK = ['', 'Strong Buy', 'Buy', 'Hold', 'Sell', 'Strong Sell'];
  function parseTV(html) {
    const g = k => { const m = new RegExp('"' + k + '"\\s*:\\s*"?(-?[\\d.]+)"?').exec(html); return m ? parseFloat(m[1]) : null; };
    const n = g('price_target_estimates_num'), avg = g('price_target_average'), mark = g('recommendation_mark'), tot = g('recommendation_total');
    if (!avg || !n) return null;
    const t = decode(html.replace(/<script[\s\S]*?<\/script>/g, ' ')), rg = /max estimate of ([\d,.]+|—) and a min estimate of ([\d,.]+|—)/.exec(t);
    return { n, avg, high: rg && rg[1] !== '—' ? num(rg[1]) : null, low: rg && rg[2] !== '—' ? num(rg[2]) : null, rating: mark ? MARK[Math.max(1, Math.min(5, Math.round(mark)))] : null, ratings: tot || null };
  }
  async function fetchTV(sym) {
    const f = forecastOf && forecastOf(sym); if (f && f.target) return { n: f.target.n, avg: f.target.avg, high: f.target.high, low: f.target.low, rating: f.rating ? f.rating.label : null, ratings: f.rating ? f.rating.total : null }; // already fetched for every stock today
    try {
      const r = await fetch('https://www.tradingview.com/symbols/PSX-' + encodeURIComponent(sym.toUpperCase()) + '/forecast/', { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept': 'text/html', 'Accept-Language': 'en-US,en;q=0.9' }, signal: AbortSignal.timeout(20000) });
      return r.ok ? parseTV(await r.text()) : null;
    } catch (e) { return null; }
  }
  async function fetchConsensus(sym) {
    const r = await fetch('https://stockanalysis.com/quote/psx/' + encodeURIComponent(sym.toLowerCase()) + '/forecast/', { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept': 'text/html' }, signal: AbortSignal.timeout(20000) });
    if (r.status === 404) { const tv = await fetchTV(sym); return tv ? { n: 0, tv } : { n: 0 }; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const out = parseConsensus(await r.text()), tv = await fetchTV(sym); if (tv) out.tv = tv; return out;
  }
  function consensus(sym) {
    sym = String(sym || '').toUpperCase().replace(/[^A-Z0-9-]/g, ''); if (!sym) return Promise.resolve({ n: 0 });
    const hit = cons.map[sym], fresh = hit && Date.now() - hit.at < (hit.data.n ? 24 : 6) * 3600e3;
    if (fresh) return Promise.resolve({ ...hit.data, at: hit.at, sym });
    if (cons.busy.has(sym)) return cons.busy.get(sym);
    const p = cons.q = cons.q.then(async () => { // one request at a time, politely
      try { const data = await fetchConsensus(sym); cons.map[sym] = { at: Date.now(), data }; try { fs.mkdirSync(path.dirname(cfile), { recursive: true }); fs.writeFileSync(cfile, JSON.stringify(cons.map)); } catch (e) { } await new Promise(r => setTimeout(r, 400)); return { ...data, at: cons.map[sym].at, sym }; }
      catch (e) { return hit ? { ...hit.data, at: hit.at, sym, stale: true } : { n: 0, error: e.message, sym }; }
      finally { cons.busy.delete(sym); } });
    cons.busy.set(sym, p); return p;
  }

  setTimeout(refresh, 40e3); setInterval(refresh, EVERY);
  return { refresh, reply, consensus, state: st, parseCall, parseConsensus, pull };
}
module.exports = { createCalls };
