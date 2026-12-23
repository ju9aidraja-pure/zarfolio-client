// Headlines about one listed company for the Zarfolio stock page (News tab).
// Public news feeds (Google News RSS searches, Pakistani edition) are searched when somebody opens the tab; the answer is kept for 45 minutes per stock.
// Only the headline, the source, the date and the link are kept; every item links to the publisher's own page. One search at a time, so the feed is never hammered.
const SENT = require('./sentiment.js');
const FRESH = 45 * 60e3, KEEP = 24, MAX_AGE = 45 * 864e5;
const decode = t => String(t || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const tagText = (b, tag) => { const m = b.match(new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)</' + tag + '>')); return m ? m[1] : ''; };
const GENERIC = new Set(['united', 'national', 'pakistan', 'oil', 'first', 'international', 'general', 'standard', 'allied', 'systems', 'power', 'industries', 'habib', 'bank', 'security', 'sui', 'service', 'engineering', 'steel', 'textile', 'sugar', 'cement', 'foods', 'oxygen']);
const SPORT = /cricket|hockey|football|trophy|tournament|squash|\bleague\b|fixture|batsman|innings|wicket|kabaddi|academy/i;
// a same-name company listed on another country's exchange (Nestle India on the NSE, a Sri Lankan "Luck" headline, etc.)
// slips past the ticker/name match since Google's search is case- and country-insensitive; these are never about a PSX stock
const OTHER_MKT = /\bindia\b|\bnse\b|\bbse\b|\bsensex\b|\bnifty\b|\bsri lanka\b|\bcolombo\b|\bbangladesh\b|\bdhaka\b|\bnepal\b|\bbombay\b|\bmumbai\b|\bdelhi\b/i;
const STOP = new Set(['limited', 'ltd', 'company', 'corporation', 'corp', 'pakistan', 'pvt', 'the', 'and', 'of', 'co', 'private', 'public']);

function createStockNews() {
  const map = new Map(), busy = new Map(); let queue = Promise.resolve();
  async function pull(sym, name) {
    const words = String(name || '').replace(/[^A-Za-z0-9& .-]/g, ' ').split(/\s+/).filter(Boolean), kept = words.filter(w => !STOP.has(w.toLowerCase())), core = (kept.length > 1 ? kept : words.filter(w => !['limited', 'ltd', 'company', 'corporation', 'corp', 'pvt', 'private', 'public'].includes(w.toLowerCase()))).filter(w => /[A-Za-z0-9]/.test(w)).slice(0, 3).join(' '), phrase = kept.length > 1 ? kept.slice(0, core.split(' ').length + (kept.slice(0, 3).includes('&') ? 1 : 0)).join(' ') : core;
    const names = [core ? '"' + phrase + '"' : '', '"' + sym + '"', sym.length > 3 ? '"' + sym + 'L"' : ''].filter(Boolean), q = '(' + names.join(' OR ') + ') (PSX OR KSE OR KASE OR Pakistan OR Karachi OR "Rs.") -cricket -hockey -football -trophy when:30d';
    const r = await fetch('https://news.google.com/rss/search?q=' + encodeURIComponent(q) + '&hl=en-PK&gl=PK&ceid=PK:en', { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ZarfolioNews/1.0)', 'Accept': 'application/rss+xml, application/xml;q=0.9, */*;q=0.8' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const xml = await r.text(), seen = new Set(), out = [], low = (core || sym).toLowerCase(), first = low.split(' ')[0];
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const b = m[1], src = decode(tagText(b, 'source')), link = decode(tagText(b, 'link')), when = Date.parse(decode(tagText(b, 'pubDate')));
      let title = decode(tagText(b, 'title')); if (src && title.endsWith(' - ' + src)) title = title.slice(0, -(src.length + 3));
      if (!title || !/^https?:\/\//i.test(link) || !isFinite(when) || Date.now() - when > MAX_AGE) continue;
      const t = title.toLowerCase(), tick = new RegExp('\\b' + sym + 'L?\\b').test(title); // the ticker counts only in capitals ("LUCK" the company, not "luck" the word) // the headline itself must be about the company; a one-word name ("Systems", "Oxygen") also needs a Pakistan market word, or the ticker
      const all = low.split(' ').every(w => new RegExp('\\b' + w.replace(/[^a-z0-9]/g, '') + '\\b').test(t)), mkt = /pakistan|psx|kse|karachi|rs\.? ?\d/.test(t); // every word of the name must be in the headline; common first words ("United", "Oil", "Systems") also need a Pakistan market word, or a name of three words
      if (SPORT.test(t) || OTHER_MKT.test(t)) continue;
      const tickL = sym.length > 3 && new RegExp('\\b' + sym + 'L\\b').test(title), anyWord = low.split(' ').some(w => w.length > 3 && !GENERIC.has(w) && t.includes(w)) && /\b(limited|ltd)\b/.test(t);
      const pk = /pakistan|psx|kse|karachi|kase/.test(t), shortOk = sym.length > 3 || pk || anyWord; // a three-letter ticker ("ILP", "SYS") shows up in foreign headlines: it also needs a Pakistan word or a word of the name
      if (!(tickL || (tick && shortOk) || (all && (!GENERIC.has(first) || pk || low.split(' ').length >= 3)))) continue;
      const key = t.replace(/[^a-z0-9]+/g, ' ').slice(0, 90); if (seen.has(key)) continue; seen.add(key);
      out.push({ t: title.slice(0, 220), u: link, s: src.slice(0, 60), d: when, m: SENT.tone(title) });
    }
    return out.sort((a, b) => b.d - a.d).slice(0, KEEP);
  }
  function reply(sym, name) {
    sym = String(sym || '').toUpperCase().replace(/[^A-Z0-9-]/g, ''); if (!sym) return Promise.resolve({ items: [] });
    const hit = map.get(sym); if (hit && Date.now() - hit.at < FRESH) return Promise.resolve({ sym, updatedAt: hit.at, items: hit.items });
    if (busy.has(sym)) return busy.get(sym);
    const p = queue = queue.then(async () => {
      try { const items = await pull(sym, name); map.set(sym, { at: Date.now(), items }); if (map.size > 300) map.delete(map.keys().next().value); await new Promise(r => setTimeout(r, 300)); return { sym, updatedAt: Date.now(), items }; }
      catch (e) { return hit ? { sym, updatedAt: hit.at, items: hit.items, stale: true } : { sym, items: [], error: e.message }; }
      finally { busy.delete(sym); } });
    busy.set(sym, p); return p;
  }
  return { reply };
}
module.exports = { createStockNews };
