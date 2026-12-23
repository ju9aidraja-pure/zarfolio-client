// Headline sentiment for the gold and silver news.
// How it works (the same idea news-analytics tools use, in a simple, open form):
//   1. every headline gets a tone: bullish (+1), bearish (-1) or neutral (0) for the metal's PRICE, from a word list of price moves
//      (rises, rallies, surges ... / falls, slips, plunges ...), with negation ("fails to rise") and market context handled;
//      what moves the US dollar and bond yields works the other way round for gold (a stronger dollar is bearish, a weaker one bullish).
//   2. the headlines are combined into one score from -100 (all bearish) to +100 (all bullish); newer headlines count more (half weight every 24 hours).
//   3. the stories are also grouped by theme (dollar, interest rates, yields, central banks, safe haven ...) to show what is behind the mood.
// It reads the tone of the news, not the price, so it often follows a move rather than predicting it. Not investment advice.

const PHRASES = [ // [pattern, weight]; matched first and removed from the text
  [/\brate cuts?\b|\bcuts? (?:interest )?rates?\b|\bdovish\b/g, 1.5], [/\brate hikes?\b|\bhikes? (?:interest )?rates?\b|\bhawkish\b/g, -1.5],
  [/\bsafe haven( demand| bid| buying)?\b|\bhaven demand\b/g, 1], [/\bcentral banks? (?:buy|buys|buying|purchases?|demand|accumulat\w+)\b/g, 1], [/\bprofit taking\b|\bprofit booking\b|\bsell ?off\b|\bsold off\b/g, -1.5],
  [/\b(?:edges?|edged|ticks?|ticked|inches|inched) (?:up|higher)\b/g, 1], [/\b(?:edges?|edged|ticks?|ticked|inches|inched) (?:down|lower)\b/g, -1],
  [/\brecord high\b|\ball time high\b|\bfresh high\b|\bhits? (?:a )?high\b/g, 2], [/\bunder pressure\b|\bcame under pressure\b|\bpressures?\b/g, -1], [/\bsupport holds?\b|\bholds? support\b|\bfinds? support\b/g, 0.5],
  [/\bfalls? short\b|\bfails? to hold\b|\bbreaks? below\b|\bbreaks? support\b/g, -1]
];
const UP = { surge: 2, surges: 2, surged: 2, soar: 2, soars: 2, soared: 2, rally: 2, rallies: 2, rallied: 2, jump: 1.5, jumps: 1.5, jumped: 1.5, spike: 1.5, spikes: 1.5, spiked: 1.5, skyrocket: 2, skyrockets: 2,
  rise: 1, rises: 1, rose: 1, rising: 1, gain: 1, gains: 1, gained: 1, gaining: 1, climb: 1, climbs: 1, climbed: 1, advance: 1, advances: 1, advanced: 1, higher: 1, firm: 0.8, firmer: 0.8, firms: 0.8,
  rebound: 1, rebounds: 1, rebounded: 1, recover: 1, recovers: 1, recovered: 1, recovery: 0.8, bullish: 1.5, boost: 1, boosts: 1, lifts: 1, lift: 1, increase: 1, increases: 1, increased: 1, steady: 0.6, steadies: 0.6, steadied: 0.6, stabilise: 0.6, stabilises: 0.6, stabilize: 0.6, stabilizes: 0.6, surging: 1.6, soaring: 1.6, rallying: 1.6, rising: 1, climbing: 1, gaining: 1, jumping: 1.2, up: 0.6, strengthens: 1, strengthen: 1, upside: 0.8, optimism: 0.8, demand: 0.3 };
const DOWN = { plunge: -2, plunges: -2, plunged: -2, crash: -2, crashes: -2, crashed: -2, tumble: -2, tumbles: -2, tumbled: -2, slump: -2, slumps: -2, slumped: -2, collapse: -2, collapses: -2, sink: -1.5, sinks: -1.5, sank: -1.5,
  fall: -1, falls: -1, fell: -1, falling: -1, drop: -1, drops: -1, dropped: -1, slip: -1, slips: -1, slipped: -1, slide: -1, slides: -1, slid: -1, decline: -1, declines: -1, declined: -1, dip: -0.8, dips: -0.8, dipped: -0.8,
  lower: -1, loses: -1, lost: -1, losses: -1, lose: -1, retreat: -1, retreats: -1, retreated: -1, weaken: -1, weakens: -1, weakened: -1, bearish: -1.5, down: -0.6, decrease: -1, decreases: -1, decreased: -1, falters: -1, faltered: -1, falter: -1, stalls: -0.8, stalled: -0.8, struggles: -0.8, struggle: -0.8, sliding: -1.2, slumping: -1.6, dropping: -1, falling: -1, slipping: -1, declining: -1, cheaper: -0.8, downside: -0.8, fears: -0.5, worries: -0.5, caps: -0.8, cap: -0.8, capped: -0.8, tumbling: -2 };
const NEG = new Set(['not', 'no', 'fails', 'fail', 'failed', 'unable', 'without', 'stalls', 'stalled', 'struggles', 'struggle', 'doesnt', 'wont', 'cant', 'never']);
const OTHER = new Set(['oil', 'crude', 'brent', 'stocks', 'stock', 'equities', 'bitcoin', 'btc', 'crypto', 'wall', 'nasdaq', 'dow', 'msft', 'shares', 'sensex', 'nifty', 'kse']); // moves of other markets are not about gold or silver
const MACRO = new Set(['dollar', 'usd', 'dxy', 'greenback', 'yields', 'yield', 'treasury', 'treasuries']); // when these rise, gold usually falls
const UPISH = new Set(['firm', 'firms', 'firmer', 'strong', 'stronger', 'strengthens', 'strength', 'high', 'higher', 'highs', 'rise', 'rises', 'rising', 'rose', 'climb', 'climbs', 'jump', 'jumps', 'surge', 'surges', 'rally', 'rallies', 'gains', 'gain', 'up', 'elevated']);
const DOWNISH = new Set(['weak', 'weaker', 'weakens', 'weakness', 'low', 'lower', 'lows', 'fall', 'falls', 'fell', 'drop', 'drops', 'slip', 'slips', 'slide', 'slides', 'decline', 'declines', 'retreat', 'retreats', 'down', 'eases', 'ease']);

function tone(title) {
  let t = ' ' + String(title || '').toLowerCase().replace(/[-–—\/]/g, ' ').replace(/['’]/g, '').replace(/[^a-z0-9% ]/g, ' ').replace(/\s+/g, ' ') + ' ', sc = 0;
  t = t.replace(/\bx(au|ag) usd\b/g, ' x$1 '); // XAU/USD and XAG/USD are the metals' tickers, not the dollar
  for (const [re, w] of PHRASES) t = t.replace(re, () => { sc += w; return ' '; });
  const tok = t.trim().split(' ').filter(Boolean), used = new Set(), aft = tok.indexOf('after');
  tok.forEach((w, i) => { // macro words: a stronger dollar or higher yields is bearish for gold, a weaker one bullish
    if (!MACRO.has(w)) return; let hit = 0;
    for (const j of [i - 1, i + 1, i + 2]) { if (j < 0 || j >= tok.length || used.has(j)) continue; const x = tok[j]; if (UPISH.has(x)) { hit -= 1; used.add(j); } else if (DOWNISH.has(x)) { hit += 1; used.add(j); } }
    sc += Math.max(-1.5, Math.min(1.5, hit)) * 1.2; used.add(i); });
  tok.forEach((w, i) => { if (used.has(i)) return; let v = UP[w] || DOWN[w] || 0; if (!v) return; if (tok.slice(Math.max(0, i - 3), i).some(x => OTHER.has(x))) return; if (aft >= 0 && i > aft) v *= 0.4; for (let j = Math.max(0, i - 3); j < i; j++) if (NEG.has(tok[j])) { v = -v * 0.9; break; } sc += v; });
  sc = Math.max(-3, Math.min(3, sc)); return sc >= 0.9 ? 1 : sc <= -0.9 ? -1 : 0;
}

const THEMES = [
  ['US dollar', /\b(dollar|usd|dxy|greenback)\b/i], ['Interest rates and the Fed', /\b(fed|federal reserve|interest rates?|rate cuts?|rate hikes?|fomc|powell|inflation|cpi)\b/i], ['Bond yields', /\b(yields?|treasury|treasuries|bonds?)\b/i],
  ['Central bank buying', /\bcentral banks?\b|\bpboc\b/i], ['Safe-haven and geopolitics', /\b(safe[- ]haven|war|conflict|tensions?|geopolitical|ceasefire|sanctions|tariffs?)\b/i], ['Profit-taking', /profit[- ]?taking|profit booking|sell[- ]?off/i],
  ['ETF and investor flows', /\b(etfs?|spdr|inflows?|outflows?)\b/i], ['Industrial demand and supply', /\b(industrial|solar|deficit|supply|mining|mine output)\b/i], ['Rupee and local rates', /\b(rupee|pkr|sarafa|tola|karachi|lahore)\b/i]
];

const reading = s => s >= 30 ? ['Bullish', 'up'] : s >= 10 ? ['Leaning bullish', 'up'] : s > -10 ? ['Neutral', 'mut'] : s > -30 ? ['Leaning bearish', 'dn'] : ['Bearish', 'dn'];
const day = ms => new Date(ms + 5 * 3600e3).toISOString().slice(0, 10); // Pakistan calendar day

function agg(items, now = Date.now()) {
  let bull = 0, bear = 0, neu = 0, w = 0, ws = 0;
  items.forEach(i => { const s = i.m || 0, a = Math.max(0, (now - i.d) / 3600e3), wt = Math.pow(0.5, a / 24); if (s > 0) bull++; else if (s < 0) bear++; else neu++; w += wt; ws += wt * s; });
  const n = items.length, score = w ? Math.round(ws / w * 100) : 0, r = reading(score);
  return { n, bull, bear, neutral: neu, score, label: n ? r[0] : 'No stories', tone: n ? r[1] : 'mut', low: n < 8 };
}

function summarize(items, now = Date.now()) {
  items.forEach(i => { if (i.m === undefined) i.m = tone(i.t); });
  const sub = f => agg(items.filter(f), now), byDay = new Map();
  items.forEach(i => { const k = day(i.d), o = byDay.get(k) || { bull: 0, bear: 0, n: 0 }; o.n++; if (i.m > 0) o.bull++; else if (i.m < 0) o.bear++; byDay.set(k, o); });
  const days = []; for (let k = 6; k >= 0; k--) { const d = day(now - k * 864e5), o = byDay.get(d) || { bull: 0, bear: 0, n: 0 }; days.push({ day: d, n: o.n, score: o.n ? Math.round((o.bull - o.bear) / o.n * 100) : null }); }
  const drivers = THEMES.map(([name, re]) => { const hit = items.filter(i => re.test(i.t)); return { name, n: hit.length, bull: hit.filter(i => i.m > 0).length, bear: hit.filter(i => i.m < 0).length }; }).filter(d => d.n >= 2).sort((a, b) => b.n - a.n).slice(0, 6);
  return { overall: agg(items, now), gold: sub(i => i.k === 'gold' || i.k === 'both'), silver: sub(i => i.k === 'silver' || i.k === 'both'), pk: sub(i => i.p), world: sub(i => !i.p), days, drivers, method: 'headline word scoring, newer stories weigh more' };
}
module.exports = { tone, summarize, reading };
