// Gold and silver news for the Zarfolio price server.
// Public news feeds (Google News RSS searches) are collected into one list. Only the headline, the source, the date and the link are kept, and every
// item links to the publisher's own page. The list refreshes on a timer (every 3 hours) and also when a request finds it stale, so it keeps working
// on a host that pauses timers between requests.
const fs = require('fs'), path = require('path'), SENT = require('./sentiment.js');

const EVERY = 3 * 3600e3, KEEP = 60, MAX_AGE = 14 * 864e5;
// [kind, search, region]: Pakistan searches use the Pakistani edition, the others the international one
const QUERIES = [['gold', 'gold price Pakistan', 'pk'], ['gold', 'gold rate tola Karachi', 'pk'], ['silver', 'silver rate Pakistan', 'pk'], ['both', 'gold silver rates Pakistan today', 'pk'],
  ['gold', 'gold price XAUUSD forecast', 'us'], ['gold', 'gold prices Federal Reserve rate cut', 'us'], ['gold', 'central banks gold buying demand', 'us'], ['silver', 'silver price XAGUSD', 'us'], ['silver', 'silver industrial demand supply deficit', 'us'], ['both', 'gold silver ratio outlook', 'us']];

function createNews(dataDir) {
  const file = path.join(dataDir, 'json', 'metals-news.json'), st = { items: [], at: 0, busy: null, error: null };
  try { const f = JSON.parse(fs.readFileSync(file, 'utf8')); st.items = Array.isArray(f.items) ? f.items : []; st.at = f.at || 0; } catch (e) { }

  const decode = t => String(t || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const kindOf = t => { const g = /\b(gold|bullion|tola|sarafa|xau|xauusd|xau\/usd)\b/i.test(t), v = /\b(silver|xag|xagusd|xag\/usd)\b/i.test(t); return g && v ? 'both' : v ? 'silver' : g ? 'gold' : null; };
  const tagText = (block, tag) => { const m = block.match(new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)</' + tag + '>')); return m ? m[1] : ''; };

  async function pull([kind, q, region]) {
    const url = 'https://news.google.com/rss/search?q=' + encodeURIComponent(q + ' when:7d') + (region === 'pk' ? '&hl=en-PK&gl=PK&ceid=PK:en' : '&hl=en-US&gl=US&ceid=US:en');
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ZarfolioNews/1.0)', 'Accept': 'application/rss+xml, application/xml;q=0.9, */*;q=0.8' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const xml = await r.text(), out = [];
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const b = m[1], src = decode(tagText(b, 'source')), link = decode(tagText(b, 'link')), when = Date.parse(decode(tagText(b, 'pubDate')));
      let title = decode(tagText(b, 'title')); if (src && title.endsWith(' - ' + src)) title = title.slice(0, -(src.length + 3));
      if (!title || !/^https?:\/\//i.test(link) || !isFinite(when)) continue;
      if (!kindOf(title)) continue; // the search matched the story loosely; the headline itself must be about gold or silver
      if (/\b(rates?|prices?)\s+today\s+in\s+[A-Z]/.test(title)) continue; // local price pages for Indian cities add nothing here
      out.push({ t: title.slice(0, 220), u: link, s: src.slice(0, 60), d: when, k: kindOf(title), m: SENT.tone(title), p: /pakistan|karachi|lahore|islamabad|pkr|tola|sarafa|psx|state bank/i.test(title) || (region === 'pk' && /pakistan|karachi/i.test(q)) ? 1 : 0 });
    }
    return out;
  }

  function refresh() {
    if (st.busy) return st.busy;
    return st.busy = (async () => {
      try {
        const got = await Promise.allSettled(QUERIES.map(pull)), ok = got.filter(g => g.status === 'fulfilled');
        if (!ok.length) throw new Error(got[0] && got[0].reason ? got[0].reason.message : 'no feed answered');
        const seen = new Set(), all = [];
        ok.flatMap(g => g.value).sort((a, b) => b.d - a.d).forEach(i => {
          const key = i.t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').slice(0, 90);
          if (seen.has(key) || Date.now() - i.d > MAX_AGE) return; seen.add(key); all.push(i);
        });
        st.items = [...all.filter(i => i.p).slice(0, KEEP), ...all.filter(i => !i.p).slice(0, KEEP)].sort((a, b) => b.d - a.d); st.at = Date.now(); st.error = null;
        try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ at: st.at, items: st.items })); } catch (e) { }
        console.log('[news] ' + st.items.length + ' items');
      } catch (e) { st.error = e.message; console.log('[news] failed:', e.message); }
      finally { st.busy = null; }
    })();
  }

  // the reply for /api/news/metals; a stale or empty list is refreshed (the first load waits for it, later ones answer at once)
  async function reply() {
    // never make the caller wait for the crawl on a cold server: start it and answer with what is saved
    if (!st.at || Date.now() - st.at > EVERY + 5 * 60e3) refresh();
    return { updatedAt: st.at, everyHours: EVERY / 3600e3, error: st.error, loading: !!st.busy && !st.items.length, count: st.items.length, sentiment: SENT.summarize(st.items), items: st.items };
  }

  setTimeout(refresh, 20e3); setInterval(refresh, EVERY);
  return { refresh, reply, state: st };
}
module.exports = { createNews };
