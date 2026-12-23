// Zarfolio portfolio health engine and Analytics page.
// Scores a portfolio 0-100 the way a fund / risk desk would: diversification, risk, performance, holdings quality, income, liquidity, cash buffer.
// Every holding gets its own 0-100 scorecard (valuation, earnings quality, momentum, risk, income, liquidity).
// Loaded before app.js, after scorelib.js (interp/mean/sdev/covar/medianOf/wavg/R0/clamp/gradeOf/toneOf/verdictOf/pn/sg — pulled out there so the
// pure math is unit-testable, see test/scorelib.test.js); everything here runs at call time, so it can use app.js helpers (stats, histFrom, idxOf, fmt, ...).
// Informational analytics from public data. Not investment advice.

const HEALTH = { RF: 0.11, DAYS: 245, PART: 0.10, VERSION: '1.1.0' }; // RF: assumed annual risk-free rate for Sharpe (edit here); DAYS: trading days a year; PART: share of daily volume you could sell without moving the price; VERSION: bump whenever a scoring rule, weight or threshold changes, so an old screenshot is never silently compared against new math
const GRADE_SCALE = GRADE_BOUNDARIES.filter(([, m]) => isFinite(m)).map(([g, m]) => `${g} ${m}+`).concat('F under 40').join(' · '); // spelled out from the one source of truth in scorelib.js, not retyped
// "Portfolio Health" is deliberately a CONSTRUCTION score — how well the portfolio is put together right now (spread out, risky,
// good-quality holdings, paying income, sellable, cash-cushioned) — not a performance score. Performance (['perf'] below) used to
// be a 20%-weight pillar blended into this same number, which meant a badly-built portfolio that got lucky over the last year
// could outscore a well-built one that had a rough year, and a well-built portfolio having a bad year would read as "less healthy"
// even though nothing about its construction changed. Past return also is not evidence the construction is good: it is backward-
// looking and, per this file's own standard, unverified as predictive until backtested without look-ahead bias. Performance is
// still fully computed and shown — just as its own tab/number (rep.risk.ret1y, rep.perf, the Performance tab), never blended in.
// Weights rescaled proportionally from the previous 20/25/20/5/5/5 (which summed to 80 once Performance's 20 moved out).
const PILLARS = [
  ['div', 'Diversification', 25, 'How spread out the money is: biggest position, top-5 share, effective number of stocks, sector count and biggest sector'],
  ['risk', 'Risk', 32, 'Volatility, worst drawdown and market beta of the portfolio, measured on today\'s holdings over the last year'],
  ['qual', 'Holdings quality', 25, 'Value-weighted average of the individual stock scorecards (valuation, earnings, momentum, risk, income)'],
  ['inc', 'Income', 6, 'Dividend yield of the whole portfolio'],
  ['liq', 'Liquidity', 6, 'How quickly the positions could be sold at 10% of normal daily volume'],
  ['cash', 'Cash buffer', 6, 'Cash as a share of the whole account']
];
// Liquidity ("days to sell at 10% of volume") depends on how many shares YOU hold — two people in the same stock get different
// numbers. That makes it a position fact, not a property of the stock, so it is kept out of this universal 0-100 score (it used
// to be a 10%-weight pillar here, which meant the "same" stock could score differently for different holders). It is still worked
// out and shown — just as its own, clearly separate line (scLiquidity in the scorecard UI), and still rolled into the Liquidity
// pillar of the PORTFOLIO score (PILLARS below), where "how liquid are MY actual positions" is exactly the right question to ask.
// Weights below were rescaled from the previous 20/25/15/20/10 (which summed to 90 once liquidity's 10 moved out) proportionally,
// so they still total 100 — not picked to hit a target score. Like every weight in this file, they are a stated heuristic, not a
// backtested parameter (see HEALTH.rfNote-style disclosure in freshText): until tested historically without look-ahead bias they
// should be read as "the stated methodology", not as a proven predictor of returns.
const STOCK_PILLARS = [
  ['val', 'Valuation', 22, 'P/E against the sector median and in absolute terms (on consolidated group earnings when they are clearly higher than the exchange P/E uses)'],
  ['qual', 'Earnings quality', 28, 'EPS growth (annual and latest quarter, only when the quarter is not already inside the latest annual figure), consistency, net margin'],
  ['mom', 'Momentum', 17, '1-year price change, how it did against KSE-100, position in the 52-week range, trend against 50 and 200-day averages'],
  ['risk', 'Risk', 22, 'Volatility, 1-year maximum drawdown and beta to KSE-100, plus the balance sheet (net debt against EBITDA and the current ratio) for companies that are not banks or funds'],
  ['inc', 'Income', 11, 'Dividend yield']
];

// ---------- maths: interp/mean/sdev/covar/medianOf/wavg/R0/clamp/gradeOf/toneOf/verdictOf/pn/sg/weightedScore all come from scorelib.js ----------

// ---------- data ----------
const companyCache = {};
// consolidated EPS and balance-sheet figures for every stock, from the price server (/api/forecast); {} when the server cannot be reached
async function fundExtra() { try { if (!FCALL.fund) { fcAllLoad(); await FCALL.p; } } catch (e) { } return FCALL.fund || {}; }
const FIN_SECTORS = /bank|insurance|modaraba|leasing|invest|securities|mutual|fund|reit|takaful/i; // balance-sheet leverage means something different for lenders and funds, so it is not scored there
function levScore(fx, sec) { // 0-100: net debt against EBITDA (70%) and the current ratio (30%)
  if (!fx || FIN_SECTORS.test(sec || '')) return null; const parts = [], w = [];
  if (fx.ebitda > 0 && fx.nd != null) { parts.push(interp(fx.nd / fx.ebitda, [[0, 95], [1, 80], [2, 62], [3.5, 35], [5, 12]])); w.push(0.7); } else if (fx.ebitda != null && fx.ebitda <= 0 && fx.nd > 0) { parts.push(8); w.push(0.7); } else if (fx.de != null) { parts.push(interp(fx.de, [[0, 95], [0.5, 80], [1, 62], [2, 38], [3, 15]])); w.push(0.7); }
  if (fx.cr != null && fx.cr > 0) { parts.push(interp(fx.cr, [[0.6, 25], [1, 55], [1.5, 80], [2.5, 95]])); w.push(0.3); }
  return parts.length ? parts.reduce((s, x, i) => s + x * w[i], 0) / w.reduce((a, b) => a + b, 0) : null;
}
const companyOf = sym => companyCache[sym] || (companyCache[sym] = fetch('/api/company/' + encodeURIComponent(sym)).then(r => r.status === 200 ? r.json() : null).catch(() => null));

function fundamentalsOf(c) {
  if (!c) return null;
  const fin = c.financialTables || [], rat = c.ratioTables || [], row = (t, re) => t && t.find(r => re.test(r[0]));
  const ann = fin[0], eps = row(ann, /^EPS/i); if (!eps) return null;
  const e = eps.slice(1).map(pn), years = ann[0].slice(1), out = { years, eps: e, last: e[0], lastYear: years[0] };
  out.growth = e[0] != null && e[1] != null ? (e[1] > 0 ? (e[0] / e[1] - 1) * 100 : e[0] > 0 ? 100 : null) : null;
  out.n = e.filter(x => x != null).length; out.profitYears = e.filter(x => x != null && x > 0).length; out.growYears = e.filter((x, i) => x != null && e[i + 1] != null && x > e[i + 1]).length;
  const m = row(rat[0], /Net Profit Margin/i); out.margin = m ? pn(m[1]) : null;
  // PSX's quarterly table (checked against MEBL/LUCK/FFC/PSO actual filings) holds discrete single-quarter EPS, not a 9-month
  // cumulative figure — summing the visible quarters of a completed year lands close to that year's annual EPS, not far short of
  // it. So there is no cumulative/"derive Q4 = annual − 9M" conversion to do here; the only real ordering question is whether the
  // "latest quarter" column is actually NEWER than the latest annual report, or is a period that annual figure already contains.
  const q = fin[1], qe = row(q, /^EPS/i);
  if (qe) { const hdr = q[0].slice(1), m0 = /^Q(\d) (\d{4})$/.exec(hdr[0] || ''); if (m0) { const j = hdr.indexOf(`Q${m0[1]} ${m0[2] - 1}`), a = pn(qe[1]), b = j >= 0 ? pn(qe[1 + j]) : null;
    out.qLabel = hdr[0]; out.qEps = a; out.qPrev = b; out.qYoY = a != null && b != null ? (b > 0 ? (a / b - 1) * 100 : a > 0 ? 100 : null) : null;
    const rel = quarterReliability(+m0[2], years[0] != null ? parseInt(years[0], 10) : null, out.qYoY, out.growth); // see scorelib.js — tested in test/scorelib.test.js
    out.qOverlapsAnnual = rel.overlapsAnnual; out.qExceptional = rel.exceptional; } }
  return out;
}

// close series on the KSE-100 trading calendar (carry-forward), as [day -> close]
function alignCloses(points, days) {
  const m = new Map(points.map(p => [pkDay(p[0]), p[1]])); let last = null, first = null; const out = [];
  days.forEach(d => { if (m.has(d)) { last = m.get(d); if (first == null) first = d; } out.push(last); }); return out;
}
const retsOf = c => c.map((v, i) => i && v != null && c[i - 1] != null ? v / c[i - 1] - 1 : null);
const maxDD = c => { let pk = -Infinity, dd = 0; const path = c.map(v => { if (v == null) return null; pk = Math.max(pk, v); const d = v / pk - 1; dd = Math.min(dd, d); return d; }); return { dd, path }; };
const smaOf = (c, n) => { const a = c.filter(v => v != null); return a.length >= n ? mean(a.slice(-n)) : null; };

// ---------- stock scorecard ----------
function scoreStock(h, ctx) {
  const st = h.st, sym = h.sym, hist = ctx.hist[sym], fu = ctx.fund[sym], m = { sym }, why = []; // why: [pillar, label, value text, tone]
  const add = (k, label, text, tone) => why.push({ k, label, text, tone });
  // valuation — REITs are excluded: their reported earnings routinely include unrealized fair-value gains on investment
  // property, which can make trailing P/E look deeply (and misleadingly) cheap without any change in actual rental income.
  const isREIT = /REAL ESTATE INVESTMENT TRUST/i.test(st.sec || '');
  const fx = ctx.ex && ctx.ex[sym], exEps = st.pe > 0 && st.p > 0 ? st.p / st.pe : null, consEps = fx && fx.eps > 0 && exEps ? fx.eps : null, useCons = consEps != null && consEps > exEps * 1.25; // the exchange P/E can be on the parent company's own (unconsolidated) profit; when the group earns clearly more, the group figure is used
  const pe = isREIT ? null : useCons ? st.p / consEps : st.pe > 0 && st.pe < 500 ? st.pe : null, med = ctx.secPE[st.sec];
  // A trailing P/E this low is rare for a genuinely cheap, functioning operating company in this market — far more often
  // it's a data-basis artifact (EPS not yet restated for a recent bonus issue or split, so it's computed on fewer shares
  // than the price now trades on). Score it as unverified rather than "very attractive" until that's been checked.
  const peSuspicious = pe != null && pe < 5;
  // for a REIT's valuation, the per-stock announcement-derived yield (dpsA/yA, computed below for the income pillar) is preferred
  // over the exchange screener's own dividendYieldPct, which has been seen stuck at 0 for REITs that are actually distributing.
  const dpsA0 = ctx.dps && ctx.dps[sym] != null && st.p > 0 ? ctx.dps[sym] : null, yA0 = dpsA0 != null ? dpsA0 / st.p * 100 : null, reitYield = yA0 ?? (st.dy != null ? st.dy : null);
  let val = null;
  if (isREIT) { if (reitYield != null) { val = interp(reitYield, [[2, 15], [5, 45], [8, 70], [12, 88], [16, 95]]); add('val', 'Distribution yield', reitYield.toFixed(2) + '% — used instead of P/E for REITs, since their reported earnings include unrealized property revaluation gains that make P/E unreliable', val >= 70 ? 'good' : val < 40 ? 'bad' : 'neutral'); }
    else add('val', 'Distribution yield', 'Not scored: no distribution yield on file, and P/E is not meaningful for REITs (reported earnings include unrealized property revaluation gains)', 'neutral'); }
  else if (peSuspicious) add('val', 'P/E (trailing)', pe.toFixed(1) + (med ? ` vs sector median ${med.toFixed(1)}` : '') + ' — unusually low to be scored as genuinely cheap; not counted until checked against a recent bonus issue or stock split', 'neutral'); // val stays null: not "attractive", not "stretched" — just not trusted
  else if (pe != null) { const abs = interp(pe, [[8, 80], [12, 66], [18, 48], [28, 28], [45, 10]]), rel = med ? interp(pe / med, [[0.5, 95], [1, 70], [1.5, 45], [2.5, 20], [4, 8]]) : null; val = rel != null ? 0.65 * rel + 0.35 * abs : abs;
    add('val', 'P/E (trailing)', pe.toFixed(1) + (useCons ? ` on group EPS Rs ${consEps.toFixed(2)} (the exchange shows ${st.pe.toFixed(1)} on the company's own profit)` : '') + (med ? ` vs sector median ${med.toFixed(1)} (${(pe / med).toFixed(1)}×)` : ''), med ? (pe / med <= 1 ? 'good' : pe / med >= 1.6 ? 'bad' : 'neutral') : (pe <= 12 ? 'good' : pe >= 25 ? 'bad' : 'neutral')); }
  else if (st.pe != null && st.pe <= 0 && fu && fu.last != null && fu.last <= 0) { val = 15; add('val', 'P/E (trailing)', 'Loss-making: no meaningful P/E', 'bad'); }
  else add('val', 'P/E (trailing)', 'Not available (fund / no earnings data)', 'neutral');
  // earnings quality — also not scored for REITs (same revaluation-gain problem as P/E above: reported EPS growth,
  // consistency and margin would really be measuring swings in a property valuation, not the business getting better or worse).
  let qual = null; const ttm = st.pe > 0 && st.p > 0 ? st.p / st.pe : null; m.epsTTM = ttm; // trailing-12-month EPS on the exchange's own P/E basis (it includes the quarters filed since the last annual report)
  if (isREIT) add('qual', 'Financials', 'Not scored for REITs: reported earnings usually include unrealized property revaluation gains, not comparable to an operating company\u2019s EPS growth or margin', 'neutral');
  else if (fu) { const parts = [], w = [];
    const g = fu.growth != null ? interp(fu.growth, [[-50, 5], [-15, 30], [0, 50], [15, 72], [40, 92]]) : null; if (g != null) { parts.push(g); w.push(25); add('qual', `EPS growth FY${fu.lastYear}`, `${sg(fu.growth)}% (EPS ${fu.last})`, fu.growth >= 8 ? 'good' : fu.growth <= -8 ? 'bad' : 'neutral'); }
    const qy = fu.qYoY != null ? interp(fu.qYoY, [[-50, 5], [-15, 30], [0, 50], [15, 72], [40, 92]]) : null;
    if (qy != null && fu.qOverlapsAnnual) add('qual', `Latest quarter EPS (${fu.qLabel})`, `${sg(fu.qYoY)}% vs a year earlier — already inside the FY${fu.lastYear} annual figure above, not counted a second time`, 'neutral');
    else if (qy != null && fu.qExceptional) add('qual', `Latest quarter EPS (${fu.qLabel})`, `${sg(fu.qYoY)}% vs a year earlier — far above the FY${fu.lastYear} annual growth rate (${sg(fu.growth)}%), likely a one-off item rather than repeatable; not counted as sustainable growth`, 'neutral');
    else if (qy != null) { parts.push(qy); w.push(25); add('qual', `Latest quarter EPS (${fu.qLabel})`, `${sg(fu.qYoY)}% vs a year earlier`, fu.qYoY >= 8 ? 'good' : fu.qYoY <= -8 ? 'bad' : 'neutral'); }
    if (fu.n >= 2) { const c = fu.profitYears / fu.n * 60 + fu.growYears / Math.max(1, fu.n - 1) * 40; parts.push(c); w.push(25); add('qual', 'Earnings consistency', `profitable ${fu.profitYears} of ${fu.n} years, EPS up in ${fu.growYears} of ${fu.n - 1}`, c >= 70 ? 'good' : c < 45 ? 'bad' : 'neutral'); }
    const mg = fu.margin != null ? interp(fu.margin, [[0, 10], [5, 35], [12, 60], [20, 80], [35, 95]]) : null; if (mg != null) { parts.push(mg); w.push(25); add('qual', 'Net profit margin', fu.margin.toFixed(1) + '%', fu.margin >= 15 ? 'good' : fu.margin < 5 ? 'bad' : 'neutral'); }
    if (parts.length) { qual = parts.reduce((s, x, i) => s + x * w[i], 0) / w.reduce((a, b) => a + b, 0); if ((ttm != null ? ttm : fu.last) != null && (ttm != null ? ttm : fu.last) <= 0) { qual = Math.min(qual, 25); add('qual', ttm != null ? 'EPS (trailing 12 months)' : 'Latest annual EPS', 'negative', 'bad'); }
    if (ttm != null) add('qual', 'EPS (trailing 12 months)', `Rs ${ttm.toFixed(2)} (price ÷ exchange P/E)` + (fu.last != null ? ` · FY${fu.lastYear} Rs ${fu.last}` : ''), fu.last > 0 ? (ttm >= fu.last * 1.05 ? 'good' : ttm <= fu.last * 0.9 ? 'bad' : 'neutral') : 'neutral'); } }
  if (qual == null && !isREIT) add('qual', 'Financials', 'Not available (fund or no filings)', 'neutral');
  // momentum
  let mom = null;
  if (hist) { const c = hist.c, first = c.find(v => v != null), px = st.p > 0 ? st.p : c.at(-1); m.ret1y = first ? (px / first - 1) * 100 : null; m.sma50 = smaOf(c, 50); m.sma200 = smaOf(c, 200);
    const b52 = STATS52[sym] || [Math.min(...c.filter(v => v != null)), Math.max(...c.filter(v => v != null))], lohi = [Math.min(b52[0], px), Math.max(b52[1], px)], pos = lohi[1] > lohi[0] ? clamp((px - lohi[0]) / (lohi[1] - lohi[0]) * 100) : 50; m.pos52 = pos; m.fromHigh = (px / lohi[1] - 1) * 100;
    const rs = interp(m.ret1y, [[-30, 10], [0, 40], [15, 65], [40, 85], [80, 95]]), trend = ((m.sma200 ? (px > m.sma200 ? 50 : 0) : 25) + (m.sma50 ? (px > m.sma50 ? 50 : 0) : 25));
    const rel = ctx.kseRet != null && m.ret1y != null ? m.ret1y - ctx.kseRet : null, relS = rel != null ? interp(rel, [[-40, 5], [-10, 30], [0, 52], [15, 75], [40, 95]]) : null; m.rel = rel;
    mom = relS != null ? 0.32 * rs + 0.25 * pos + 0.25 * trend + 0.18 * relS : 0.4 * rs + 0.3 * pos + 0.3 * trend;
    if (rel != null) add('mom', 'Against KSE-100 (1Y)', `${sg(rel)} pts (stock ${sg(m.ret1y)}%, index ${sg(ctx.kseRet)}%)`, rel >= 5 ? 'good' : rel <= -10 ? 'bad' : 'neutral');
    add('mom', '1-year price change', sg(m.ret1y) + '%', m.ret1y >= 15 ? 'good' : m.ret1y <= -10 ? 'bad' : 'neutral');
    add('mom', '52-week range', `${pos.toFixed(0)}% of the way up (${m.fromHigh.toFixed(0)}% from the high)`, pos >= 65 ? 'good' : pos <= 25 ? 'bad' : 'neutral');
    add('mom', 'Trend', `${m.sma200 ? (px > m.sma200 ? 'above' : 'below') + ' 200-day' : '200-day n/a'}, ${m.sma50 ? (px > m.sma50 ? 'above' : 'below') + ' 50-day average' : '50-day n/a'}`, trend >= 100 ? 'good' : trend === 0 ? 'bad' : 'neutral'); }
  else add('mom', 'Price history', 'Not enough history', 'neutral');
  // risk
  let risk = null;
  if (hist && hist.r.filter(x => x != null).length >= 100) { const r = hist.r.map(x => x ?? 0); m.vol = sdev(r) * Math.sqrt(HEALTH.DAYS) * 100; m.dd = maxDD(hist.c).dd * 100; m.beta = ctx.kVar ? covar(r, ctx.kr) / ctx.kVar : null;
    const sv = interp(m.vol, [[15, 95], [25, 80], [35, 60], [50, 35], [70, 15]]), sd = interp(m.dd, [[-60, 10], [-40, 30], [-25, 60], [-15, 80], [-8, 95]].map(([a, b]) => [a, b])), sb = m.beta != null ? interp(m.beta, [[0.4, 90], [0.8, 80], [1.0, 70], [1.3, 52], [1.8, 28], [2.5, 10]]) : null;
    risk = sb != null ? 0.4 * sv + 0.4 * sd + 0.2 * sb : 0.5 * sv + 0.5 * sd;
    const lv = levScore(fx, st.sec); if (lv != null) { risk = 0.65 * risk + 0.35 * lv; add('risk', 'Balance sheet', (fx.ebitda > 0 && fx.nd != null ? (fx.nd <= 0 ? 'net cash' : 'net debt ' + (fx.nd / fx.ebitda).toFixed(1) + '× EBITDA') : fx.de != null ? 'debt/equity ' + fx.de.toFixed(2) : 'n/a') + (fx.cr != null ? ', current ratio ' + fx.cr.toFixed(2) : ''), lv >= 75 ? 'good' : lv < 45 ? 'bad' : 'neutral'); }
    add('risk', 'Volatility (annualised)', m.vol.toFixed(0) + '%', m.vol <= 28 ? 'good' : m.vol >= 45 ? 'bad' : 'neutral');
    add('risk', 'Max drawdown (1Y)', m.dd.toFixed(0) + '%', m.dd >= -15 ? 'good' : m.dd <= -35 ? 'bad' : 'neutral');
    if (m.beta != null) add('risk', 'Beta to KSE-100', m.beta.toFixed(2), m.beta <= 0.9 ? 'good' : m.beta >= 1.4 ? 'bad' : 'neutral'); }
  else add('risk', 'Risk statistics', 'Not enough price history', 'neutral');
  // income
  const dy = st.dy != null ? st.dy : null, inc = dy != null ? interp(dy, [[0, 20], [2, 40], [5, 65], [8, 85], [12, 95]]) : null;
  const dpsA = dpsA0, yA = yA0, differ = yA != null && dy != null && Math.abs(yA - dy) > Math.max(1.5, dy * 0.3);
  add('inc', 'Dividend yield', dy != null ? dy.toFixed(2) + '% (exchange screener)' + (differ ? ` · announcements show Rs ${+dpsA.toFixed(2)} declared in 12 months (${yA.toFixed(1)}% at today's price)` : '') : 'n/a', dy >= 5 ? 'good' : dy != null && dy < 1 ? 'bad' : 'neutral');
  // liquidity — how many DAYS it would take depends on h.qty, which is a fact about this position, not this stock, so it is not
  // part of STOCK_PILLARS (the universal 0-100 score) below; it is still computed and shown (scLiquidity in the UI), and it still
  // feeds the PORTFOLIO's own Liquidity pillar via subs.liq (there, "how liquid are my actual holdings" is the right question).
  const exit = st.v > 0 ? h.qty / (HEALTH.PART * st.v) : null, liq = exit != null ? interp(exit, [[0.5, 100], [2, 80], [5, 55], [15, 25], [40, 5]]) : null;
  add('liq', h.nominal ? 'Days to sell a Rs 500K position' : 'Days to sell', exit != null ? (exit < 0.1 ? '<0.1' : exit.toFixed(exit < 10 ? 1 : 0)) + ` days (30-day avg volume ${st.v.toLocaleString()})` : 'n/a', exit != null && exit <= 2 ? 'good' : exit != null && exit >= 10 ? 'bad' : 'neutral');
  const subs = { val, qual, mom, risk, inc, liq }; let sw = 0, ss = 0, totalWt = 0; // liq deliberately excluded from STOCK_PILLARS, see comment above
  // earnings quality is structurally not applicable to REITs (same revaluation-gain problem as P/E above), not merely missing data,
  // so — like liq above — it is left out of the weight REITs are covered against (and out of totalWt, the possible weight for this
  // stock), rather than counting as uncovered.
  STOCK_PILLARS.forEach(([k, , wt]) => { if (isREIT && k === 'qual') return; totalWt += wt; if (subs[k] != null) { ss += subs[k] * wt; sw += wt; } });
  const score = sw ? R0(ss / sw) : null; m.coverage = totalWt ? sw / totalWt * 100 : 0;
  return { sym, name: st.n, sector: st.sec, shariah: !!st.shariah, isREIT, weight: h.weight, value: h.value, qty: h.qty, pnlPct: h.cost ? h.pnl / h.cost * 100 : 0, price: st.p,
    score, grade: score != null ? gradeOf(score) : '—', verdict: score != null ? verdictOf(score) : '—', subs: Object.fromEntries(Object.entries(subs).map(([k, v]) => [k, v == null ? null : R0(v)])), metrics: m, why, exitDays: exit, dy, pe, beta: m.beta };
}

// ---------- the report ----------
async function buildReport(pf) {
  await dataReady(); // live prices and 52-week stats must be loaded first, or the scores would use stale figures
  const st = stats(pf), hs = st.hs.filter(h => h.value > 0), eq = st.value, cash = Math.max(0, pf.cash), total = eq + cash;
  try { const rt = await (await fetch('/api/rates')).json(), y = rt.latest && rt.latest['3M']; if (y && y.cutoff > 0) { HEALTH.RF = y.cutoff / 100; HEALTH.rfNote = 'latest 3-month T-bill cut-off yield, ' + y.cutoff.toFixed(2) + '% on ' + y.date; } } catch (e) { } // risk-free rate from the SBP treasury-bill auctions
  const kse = liveTail([...((await idxOf('KSE100', '1Y')).points || [])], KSE100.value), kmi = liveTail([...((await idxOf('KMI30', '1Y')).points || [])], idxLevel('KMI30')); // today's live level is the last point, so the benchmark is current
  const days = kse.map(p => pkDay(p[0])), kc = kse.map(p => p[1]), kr = retsOf(kc).map(x => x ?? 0), kVar = sdev(kr) ** 2;
  const hist = {}, fund = {}, dps = {}, finDates = [], ex = await fundExtra();
  await Promise.all(hs.map(async h => { const [d, c] = await Promise.all([histFrom(h.sym, '1Y'), companyOf(h.sym)]); if (c && c.fetchedAt) finDates.push(c.fetchedAt);
    const pts = liveTail((d.points || []).map(p => [p[0], p[1]]), h.st.p); if (pts.length >= 60) { const cc = alignCloses(pts, days); hist[h.sym] = { c: cc, r: retsOf(cc) }; } fund[h.sym] = fundamentalsOf(c);
    try { const a = await (await fetch('/api/actions/' + encodeURIComponent(h.sym))).json(), cut = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10), rows = (Array.isArray(a) ? a : []).filter(r => (r.date || '') >= cut && r.dividends && r.perShareFV10 && r.perShareFV10.length); if (Array.isArray(a)) { let tot = 0; for (const r of rows) tot += (r.perShare || r.perShareFV10).reduce((x, y) => x + y, 0) * (typeof dqFactor === 'function' ? await dqFactor(h.sym, r.bookFrom || r.date, r) : 1); dps[h.sym] = tot; } } catch (e) { } })); // dqFactor: the face value after a split, so 250% of a Rs 2 share counts as Rs 5 // cash dividends declared in the last 12 months, from the exchange announcements, to cross-check the screener's yield
  const secPE = {}; const bySec = {}; STOCKS.forEach(s => { if (s.pe > 0 && s.pe < 200 && s.sec) (bySec[s.sec] = bySec[s.sec] || []).push(s.pe); }); Object.entries(bySec).forEach(([k, v]) => { if (v.length >= 4) secPE[k] = medianOf(v); });
  const ctx = { hist, fund, dps, ex, secPE, kr, kVar, kseRet: kc.length > 1 ? (kc.at(-1) / kc[0] - 1) * 100 : null }, finOldest = finDates.length ? finDates.sort()[0] : null;
  const items = hs.map(h => ({ ...h, weight: eq ? h.value / eq * 100 : 0 })).sort((a, b) => b.value - a.value);
  const cards = items.map(h => scoreStock(h, ctx));
  const W = i => i.weight / 100;

  // ----- risk model: today's weights applied to the last year's prices -----
  const cov = cards.filter(c => hist[c.sym]); const covW = cov.reduce((s, c) => s + c.weight, 0) || 1;
  const rr = cov.map(c => hist[c.sym].r.map(x => x ?? 0)), w = cov.map(c => c.weight / covW), n = days.length;
  const pr = Array.from({ length: n }, (_, t) => rr.reduce((s, r, i) => s + w[i] * r[t], 0)); pr[0] = 0;
  let v = 1; const path = pr.map((x, t) => t ? (v *= 1 + x) : 1), dd = maxDD(path);
  const vol = sdev(pr.slice(1)) * Math.sqrt(HEALTH.DAYS) * 100, beta = kVar ? covar(pr.slice(1), kr.slice(1)) / sdev(kr.slice(1)) ** 2 : null;
  const sorted = [...pr.slice(1)].sort((a, b) => a - b), k5 = Math.max(1, Math.floor(sorted.length * 0.05)), varH = -sorted[k5 - 1] * 100, es = -mean(sorted.slice(0, k5)) * 100, varP = 1.645 * sdev(pr.slice(1)) * 100;
  const ret1y = (path.at(-1) - 1) * 100, kseRet = kc.length ? (kc.at(-1) / kc[0] - 1) * 100 : null, kmiRet = kmi.length ? (kmi.at(-1)[1] / kmi[0][1] - 1) * 100 : null;
  const sharpe = vol ? (ret1y - HEALTH.RF * 100) / vol : null;
  // covariance based risk contribution and correlations
  const sigma = rr.map(a => rr.map(b => covar(a, b))), Sw = sigma.map(row => row.reduce((s, x, j) => s + x * w[j], 0)), pv = w.reduce((s, x, i) => s + x * Sw[i], 0) || 1;
  cov.forEach((c, i) => { c.riskShare = w[i] * Sw[i] / pv * 100; });
  const sd1 = rr.map(a => sdev(a)), pairs = []; let cw = 0, cs = 0;
  for (let i = 0; i < rr.length; i++) for (let j = i + 1; j < rr.length; j++) { const rho = sd1[i] && sd1[j] ? sigma[i][j] / (sd1[i] * sd1[j]) : 0; pairs.push([cov[i].sym, cov[j].sym, rho]); cs += rho * w[i] * w[j]; cw += w[i] * w[j]; }
  pairs.sort((a, b) => b[2] - a[2]); const avgCorr = cw ? cs / cw : null;
  const riskPlaceholder = 0; const risk = { vol, dd: dd.dd * 100, ddPath: dd.path, dates: days, beta, varH, varP, es, ret1y, kseRet, kmiRet, kseCmp: null, kmiCmp: null, cmpLabel: 'last 12 months', young: false, sharpe, avgCorr, pairs: pairs.slice(0, 3), coverage: covW / 100, covered: cov.length, total: cards.length, valueAtRisk: eq * varH / 100, valueAtRiskP: eq * varP / 100,
    stress: [-10, -20].map(s => ({ shock: s, pct: beta != null ? beta * s : null, loss: cards.reduce((a, c) => a + (c.beta != null ? c.value * c.beta * s / 100 : c.value * s / 100), 0) })) };

  // ----- concentration / sectors -----
  const sec = {}; cards.forEach(c => sec[c.sector] = (sec[c.sector] || 0) + c.weight); const secArr = Object.entries(sec).sort((a, b) => b[1] - a[1]);
  const top1 = cards[0]?.weight || 0, top5 = cards.slice(0, 5).reduce((s, c) => s + c.weight, 0), hhi = cards.reduce((s, c) => s + (c.weight / 100) ** 2, 0), effN = hhi ? 1 / hhi : 0;
  const nSec = secArr.length, topSec = secArr[0]?.[1] || 0;
  const yld = wavg(cards, c => c.dy, c => c.value), cashPct = total ? cash / total * 100 : 0;
  const qualAvg = wavg(cards, c => c.score, c => c.value), exitShare = cards.reduce((s, c) => s + (c.exitDays != null && c.exitDays <= 5 ? c.weight : 0), 0), liqAvg = wavg(cards, c => c.subs.liq, c => c.value);
  // user's own time-weighted return and monthly table
  let perf = null;
  try { const res = await analyse(pf.trades, '1Y'); const tw = res.twr || [];
    const monthly = pts => { const m = new Map(); pts.forEach(([t, v]) => m.set(pkDay(t).slice(0, 7), v)); const keys = [...m.keys()].sort(); return keys.map((k, i) => [k, i ? ((1 + m.get(k) / 100) / (1 + m.get(keys[i - 1]) / 100) - 1) * 100 : m.get(k)]); };
    const idxM = pts => { const m = new Map(); pts.forEach(([t, v]) => m.set(pkDay(t).slice(0, 7), v)); const keys = [...m.keys()].sort(); return Object.fromEntries(keys.map((k, i) => [k, i ? (m.get(k) / m.get(keys[i - 1]) - 1) * 100 : (m.get(k) / pts[0][1] - 1) * 100])); };
    perf = { start: tw.length ? tw[0][0] : null, twr: tw.length ? tw.at(-1)[1] : null, months: monthly(tw).slice(-6), kseM: idxM(kse), kmiM: idxM(kmi) };
    try { const r5 = await analyse(pf.trades, '5Y'); perf.all = monthly(r5.twr || []); const ki = await idxOf('KSE100', '5Y'); perf.kseAll = idxM((ki.points || []).map(x => [x[0], x[1]])); } catch (e) { } } catch (e) { }
  const mine = perf && perf.twr != null ? perf.twr : null, t0 = perf && perf.start != null ? perf.start : null;
  const sinceRet = pts => { if (t0 == null || !pts.length) return null; const i = pts.findIndex(p => p[0] >= t0); return i < 0 || !pts[i][1] ? null : (pts.at(-1)[1] / pts[i][1] - 1) * 100; };
  const young = mine != null && t0 != null && kse.length > 0 && t0 > kse[0][0] + 7 * 86400; // the portfolio is younger than the 12-month window
  const kseCmp = young ? (sinceRet(kse) ?? kseRet) : kseRet, kmiCmp = young ? (sinceRet(kmi) ?? kmiRet) : kmiRet, cmpLabel = young ? 'since ' + new Date(t0 * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'last 12 months';
  const excess = kseCmp != null ? (mine != null ? mine : ret1y) - kseCmp : null; // your own time-weighted return when available, otherwise today's holdings back-cast

  risk.kseCmp = kseCmp; risk.kmiCmp = kmiCmp; risk.cmpLabel = cmpLabel; risk.young = young;
  const P = {}; const row = (label, value, score, note) => ({ label, value, score: score == null ? null : R0(score), note });
  const mean2 = a => { const x = a.filter(v => v != null); return x.length ? mean(x) : null; };
  P.div = [row('Largest position', top1.toFixed(1) + '%', interp(top1, [[10, 100], [15, 85], [20, 65], [30, 40], [50, 10]]), cards[0] ? cards[0].sym : ''),
    row('Top 5 share', top5.toFixed(0) + '%', interp(top5, [[40, 100], [60, 80], [80, 50], [95, 20]])), row('Effective number of stocks', effN.toFixed(1), interp(effN, [[1, 5], [3, 35], [5, 60], [8, 85], [12, 100]])),
    row('Sectors held', String(nSec), interp(nSec, [[1, 5], [2, 30], [4, 60], [6, 85], [8, 100]])), row('Largest sector', topSec.toFixed(0) + '%', interp(topSec, [[25, 100], [35, 80], [50, 50], [70, 20]]), secArr[0] ? secArr[0][0] : '')];
  P.risk = [row('Volatility (annualised)', vol.toFixed(1) + '%', interp(vol, [[12, 95], [18, 80], [25, 60], [35, 35], [50, 10]])), row('Max drawdown (1Y)', risk.dd.toFixed(1) + '%', interp(risk.dd, [[-45, 5], [-30, 30], [-20, 55], [-12, 80], [-6, 95]])),
    row('Beta to KSE-100', beta != null ? beta.toFixed(2) : 'n/a', beta != null ? interp(beta, [[0.4, 90], [0.8, 80], [1.0, 72], [1.3, 52], [1.8, 28], [2.5, 10]]) : null), row('Average correlation', avgCorr != null ? avgCorr.toFixed(2) : 'n/a', avgCorr != null ? interp(avgCorr, [[0.1, 95], [0.3, 80], [0.5, 60], [0.7, 35], [0.9, 10]]) : null)];
  P.perf = [row(young ? 'Return vs KSE-100 (same period)' : '1Y return vs KSE-100', excess != null ? sg(excess) + ' pts' : 'n/a', excess != null ? interp(excess, [[-20, 10], [-5, 35], [0, 55], [5, 70], [15, 90]]) : null, `${mine != null ? 'yours' : 'back-cast'} ${sg(mine != null ? mine : ret1y)}% vs KSE-100 ${kseCmp != null ? sg(kseCmp) : 'n/a'}%${young ? ' ' + cmpLabel : ''}`),
    row('Sharpe ratio', sharpe != null ? sharpe.toFixed(2) : 'n/a', sharpe != null ? interp(sharpe, [[-1, 5], [0, 30], [0.5, 60], [1, 80], [2, 95]]) : null, `risk-free ${(HEALTH.RF * 100).toFixed(2)}%${HEALTH.rfNote ? ' (T-bill)' : ' assumed'}`),
    row('Return on cost (all time)', sg(st.pnlPct) + '%', interp(st.pnlPct, [[-30, 5], [-10, 25], [0, 45], [15, 68], [40, 90], [80, 98]]))];
  // The "Holdings quality" pillar score IS the value-weighted average of the individual stock scorecards — nothing else.
  // It used to also average in "% of stocks rated Sound+" and a bonus for having no stock under 40: both of those move in
  // the same direction as the average itself (they are restatements of the same score distribution, not new information),
  // so blending them in systematically pulled the pillar score up — an portfolio averaging 69 read as 90 purely because no
  // single holding happened to score under 40. They stay below as informational counts (score: null — shown, not scored).
  P.qual = [row('Value-weighted stock score', qualAvg != null ? qualAvg.toFixed(0) + '/100' : 'n/a', qualAvg), row('Stocks rated Sound or better (55+)', `${cards.filter(c => c.score >= 55).length} of ${cards.length}`, null), row('Stocks scoring under 40', String(cards.filter(c => c.score != null && c.score < 40).length), null)];
  P.inc = [row('Portfolio dividend yield', yld != null ? yld.toFixed(2) + '%' : 'n/a', yld != null ? interp(yld, [[0, 15], [2, 40], [4, 62], [6, 80], [9, 95]]) : null)];
  P.liq = [row('Sellable within 5 days', exitShare.toFixed(0) + '% of equity', interp(exitShare, [[40, 20], [70, 50], [90, 80], [100, 95]])), row('Average stock liquidity score', liqAvg != null ? liqAvg.toFixed(0) + '/100' : 'n/a', liqAvg)];
  // Zarfolio does not currently ask what this money is for (an emergency fund needs far more cash than a 20-year retirement
  // account), so this curve is a general-purpose 5-15%-of-account rule of thumb, not a judgement of what's right for YOUR goal.
  // Disclosed explicitly here rather than silently assumed, per this engine's "never present an assumption as a fact" rule.
  P.cash = [row('Cash share of account', cashPct.toFixed(1) + '%', interp(cashPct, [[0, 2], [1, 20], [3, 65], [5, 95], [15, 100], [30, 65], [50, 30]]), 'assumes a general 5–15% buffer — no investment goal is set for this portfolio, so this is not scored against your actual needs')];
  const pillars = PILLARS.map(([k, name, weight, what]) => { const sc = mean2(P[k].map(r => r.score)); return { key: k, name, weight, what, score: sc == null ? null : R0(sc), rows: P[k] }; });
  let sw = 0, ss = 0; pillars.forEach(p => { if (p.score != null) { ss += p.score * p.weight; sw += p.weight; } });
  const score = sw ? R0(ss / sw) : 0;
  // Performance stays out of the construction score above (see the comment on PILLARS) but is still scored on the same 0-100
  // scale and shown — on its own, in the Performance tab (performanceTab, perfScoreBadge) — never blended into "Health".
  const perfSc = mean2(P.perf.map(r => r.score)), perfScore = perfSc == null ? null : R0(perfSc);

  // ----- issues the way a risk manager would flag them -----
  const issues = [], flag = (sev, title, detail) => issues.push({ sev, title, detail });
  if (top1 > 20) flag(top1 > 30 ? 'high' : 'med', `${cards[0].sym} is ${top1.toFixed(0)}% of the portfolio`, 'A single stock above 20% makes the whole account depend on one company.');
  if (top5 > 75) flag('med', `Top 5 holdings are ${top5.toFixed(0)}% of equity`, 'Returns are driven by a handful of names.');
  if (nSec < 5) flag(nSec < 3 ? 'high' : 'med', `Only ${nSec} sector${nSec === 1 ? '' : 's'} held`, 'Sector shocks (for example oil prices or interest rates) hit most of the account at once.');
  if (topSec > 35) flag(topSec > 50 ? 'high' : 'med', `${secArr[0][0]} is ${topSec.toFixed(0)}% of equity`, 'The largest sector is above 35%.');
  cards.filter(c => c.riskShare != null && c.riskShare > 20 && c.riskShare > 1.6 * c.weight).forEach(c => flag('med', `${c.sym} drives ${c.riskShare.toFixed(0)}% of risk from ${c.weight.toFixed(0)}% of capital`, 'Its price swings and correlation with the rest add more risk than its size suggests.'));
  if (risk.dd < -25) flag('high', `Worst drawdown ${risk.dd.toFixed(0)}% in the last year`, 'Today\'s holdings would have fallen this far from a peak.');
  if (vol > 30) flag('med', `Volatility ${vol.toFixed(0)}% a year`, 'Above the roughly 25% typical for a diversified PSX portfolio.');
  if (beta != null && beta > 1.3) flag('med', `Beta ${beta.toFixed(2)}: the portfolio amplifies market moves`, 'A 10% KSE-100 fall would cost about ' + (beta * 10).toFixed(0) + '%.');
  if (avgCorr != null && avgCorr > 0.6) flag('med', `Holdings move together (average correlation ${avgCorr.toFixed(2)})`, 'Diversification across names is weaker than the stock count suggests.');
  cards.filter(c => c.score != null && c.score < 40).forEach(c => flag('med', `${c.sym} has a weak scorecard (${c.score}/100)`, 'Check the Holdings tab for what is dragging it down.'));
  cards.filter(c => c.exitDays != null && c.exitDays > 10 && c.weight > 3).forEach(c => flag('low', `${c.sym} would take about ${c.exitDays.toFixed(0)} days to sell`, 'Thin trading relative to your position size.'));
  if (excess != null && excess < -5) flag('med', `Trailing KSE-100 by ${Math.abs(excess).toFixed(1)} points ${young ? cmpLabel : 'over the year'}`, mine != null ? 'Your time-weighted return against the index over 12 months.' : 'Today\'s holdings back-cast over 12 months.');
  if (cashPct < 1 && total > 0) flag('low', 'Almost no cash buffer', 'No room to buy dips or meet withdrawals without selling.'); if (cashPct > 30) flag('low', `Cash is ${cashPct.toFixed(0)}% of the account`, 'A large idle balance drags returns.');
  const order = { high: 0, med: 1, low: 2 }; issues.sort((a, b) => order[a.sev] - order[b.sev]);

  const coverage = wavg(cards, c => c.metrics.coverage, c => c.value); // value-weighted share of the 100 possible scoring weight-points that actually had data, across all holdings
  return { id: pf.id, name: pf.name, asOf: new Date().toISOString(), version: HEALTH.VERSION, fresh: { prices: lastPriceAt, hist: days.at(-1) || null, fin: finOldest, fund: FCALL.at || null, rf: HEALTH.rfNote || null }, coverage, total, equity: eq, cash, cashPct, score, grade: gradeOf(score), perfScore, perfRows: P.perf, mine, pillars, issues, cards, risk, perf, secArr, concentration: { top1, top5, effN, nSec, topSec }, yld, st: { pnl: st.pnl, pnlPct: st.pnlPct, realized: st.realized, divs: st.divs, cost: st.cost, value: st.value } };
}

// ---------- page ----------
let anPf = null, healthCache = {}, anHashUsed = false;
const AN_TABS = [['overview', 'Overview'], ['holdings', 'Holdings'], ['risk', 'Risk'], ['performance', 'Performance'], ['periods', 'By period'], ['income', 'Income'], ['allocation', 'Allocation'], ['diversification', 'Diversification'], ['ideas', 'Suggestions'], ['brokers', 'Broker calls']];
const sigOf = pf => pkDay(Date.now() / 1000) + '|' + pf.id + '|' + pf.trades.length + '|' + pf.dividends.length + '|' + Math.round(pf.cash) + '|' + holdings(pf).map(h => h.sym + h.qty + Math.round(h.st.p * 10)).join(',');
const tone = s => `var(--${toneOf(s) === 'mut' ? 'mut' : toneOf(s)})`;
const scoreBar = (s, w = 100) => `<span class="sbar" style="width:${w}px"><i style="width:${s == null ? 0 : s}%;background:${tone(s)}"></i></span>`;
const chip = (s, label) => `<span class="schip ${toneOf(s)}">${s == null ? '—' : s}${label ? ' ' + label : ''}</span>`;

function pillarRows(rep) {
  return rep.pillars.map(p => `<div class="pillar"><div class="prow"><b>${p.name}</b><span class="lbl">${p.weight}% of score</span><span class="grow"></span>${scoreBar(p.score, 120)}<b class="pscore" style="color:${tone(p.score)}">${p.score ?? '—'}</b></div>
    <div class="pdet">${p.rows.map(r => `<div class="pm"><span>${r.label}</span><b>${esc(r.value)}</b>${r.score != null ? `<i class="pd" style="background:${tone(r.score)}" title="${r.score}/100"></i>` : ''}${r.note ? `<small>${esc(r.note)}</small>` : ''}</div>`).join('')}</div></div>`).join('');
}
const ddSvg = r => { const p = r.ddPath.filter(x => x != null), W = 600, H = 120, mn = Math.min(-0.05, ...p); if (p.length < 2) return '';
  const xy = p.map((v, i) => [i / (p.length - 1) * W, 8 + (v / mn) * (H - 16)]), d = smoothD(xy); return `<svg viewBox="0 0 ${W} ${H}" class="barsvg" preserveAspectRatio="none" role="img" aria-label="Drawdown of today's holdings over the last year"><line x1="0" x2="${W}" y1="8" y2="8" stroke="var(--line)"/><path d="M0 8L${d.slice(1)}L${W} 8Z" fill="var(--dn)" opacity=".18"/><path d="${d}" fill="none" stroke="var(--dn)" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`; };
// one tidy heading for every analytics card: title, then a quiet one-line explanation
const anHead = (t) => `<div class="anhd"><b>${t}</b></div>`;
const mnus = (v, d = 1, u = '%') => (v < 0 ? '−' : '') + Math.abs(v).toFixed(d) + u;                 // always the true minus sign
const rsBig = v => (v < 0 ? '−' : '') + 'Rs ' + big(Math.abs(v));
// plain-language reading of a risk number: [label, tone]
const riskRead = {
  vol: v => v < 15 ? ['Low', 'up'] : v < 25 ? ['Moderate', 'warn'] : ['High', 'dn'],
  dd: v => { const a = Math.abs(v); return a < 10 ? ['Mild', 'up'] : a < 20 ? ['Moderate', 'warn'] : ['Deep', 'dn']; },
  beta: v => v == null ? null : v < 0.85 ? ['Defensive', 'up'] : v <= 1.15 ? ['Market-like', 'mut'] : ['Aggressive', 'warn'],
  var: v => v < 2 ? ['Low', 'up'] : v < 3.5 ? ['Moderate', 'warn'] : ['High', 'dn'],
  es: v => v < 3 ? ['Low', 'up'] : v < 5 ? ['Moderate', 'warn'] : ['High', 'dn'],
  sharpe: v => v == null ? null : v < 0 ? ['Below risk-free', 'dn'] : v < 0.5 ? ['Modest', 'warn'] : v < 1 ? ['Good', 'up'] : ['Strong', 'up']
};
function riskTab(rep) {
  const r = rep.risk, hs = rep.cards.filter(c => c.riskShare != null);
  const m = (l, v, sub, rd) => `<div class="card mtile"><div class="mt-h"><span class="lbl">${l}</span>${rd ? `<span class="tb ${rd[1]}">${rd[0]}</span>` : ''}</div><div class="mt-v">${v}</div><small class="lbl">${sub}</small></div>`;
  return `<div class="grid g3 mtgrid">${m('Volatility', mnus(r.vol, 1).replace('−', ''), '', riskRead.vol(r.vol))}${m('Max drawdown', mnus(r.dd, 1), '', riskRead.dd(r.dd))}${m('Beta to KSE-100', r.beta != null ? r.beta.toFixed(2) : '—', '', riskRead.beta(r.beta))}
    ${m('Value at risk (95%, 1 day)', rsBig(r.valueAtRisk), `${r.varH.toFixed(2)}% of equity`, riskRead.var(r.varH))}${m('Expected shortfall', mnus(r.es, 2).replace('−', ''), '', riskRead.es(r.es))}${m('Sharpe ratio', r.sharpe != null ? (r.sharpe < 0 ? '−' : '') + Math.abs(r.sharpe).toFixed(2) : '—', '', riskRead.sharpe(r.sharpe))}</div>
    <div class="card" style="margin-top:12px">${anHead('Drawdown of today\'s holdings', 'how far below its running peak the portfolio sat over the last year')}${ddSvg(r)}</div>
    <div class="grid maingrid2" style="margin-top:12px"><div class="card">${anHead('Risk vs capital', 'each stock\'s share of total risk compared with its share of your money')}
      <div class="scroll"><table class="anrt"><tr><th>Stock</th><th>Capital</th><th>Risk</th><th></th></tr>${hs.map(c => `<tr><td><b>${esc(c.sym)}</b></td><td>${c.weight.toFixed(1)}%</td><td class="${c.riskShare > 1.4 * c.weight ? 'dn' : ''}">${c.riskShare.toFixed(1)}%</td><td><span class="sbar" style="width:90px"><i style="width:${clamp(c.riskShare * 2)}%;background:${c.riskShare > 1.4 * c.weight ? 'var(--dn)' : 'var(--ac)'}"></i></span></td></tr>`).join('')}</table></div></div>
      <div class="card">${anHead('Stress test', 'estimated portfolio move if the KSE-100 falls, using each stock\'s beta')}<div class="scroll"><table class="anrt"><tr><th>If KSE-100 falls</th><th>Portfolio</th><th>Loss</th></tr>${r.stress.map(s => `<tr><td>${mnus(s.shock, 0)}</td><td class="dn">${s.pct != null ? mnus(s.pct, 1) : '—'}</td><td class="dn">${rsBig(-Math.abs(s.loss))}</td></tr>`).join('')}</table></div>
      <div class="anhd" style="margin-top:16px"><b>Most correlated pairs</b></div>${r.pairs.length ? r.pairs.map(p => `<div class="pm"><span>${esc(p[0])} + ${esc(p[1])}</span><b>${p[2].toFixed(2)}</b></div>`).join('') : '<div class="empty">Needs two holdings.</div>'}
      <div class="lbl" style="margin-top:8px">Average correlation ${r.avgCorr != null ? r.avgCorr.toFixed(2) : '—'}</div></div></div>`;
}
// Performance's own score (0-100, same scale and rules as every other pillar) — shown ONLY here, never folded into the
// Portfolio Health ring/radar; see the comment on PILLARS for why. Past performance is also not verified as predictive here —
// this is a backward-looking read-out, not a forecast, until it has been backtested without look-ahead or survivorship bias.
const perfScoreBadge = rep => rep.perfScore == null ? '' : `<div class="card" style="margin-bottom:12px"><div class="row wrap" style="gap:10px"><b style="font-size:15px">Performance score</b><span class="schip ${toneOf(rep.perfScore)}">${rep.perfScore} <small>${gradeOf(rep.perfScore)}</small></span><span class="lbl">not part of the Health score above — a separate, backward-looking read-out</span></div>
  <div class="pdrows">${rep.perfRows.map(r => `<div class="pdr"><span class="pdr-l">${esc(r.label)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</span><b class="pdr-v">${esc(r.value)}</b><span class="pdr-b">${bar100(r.score)}</span><span class="pdr-s" style="color:${tone(r.score)}">${r.score ?? '—'}</span></div>`).join('')}</div></div>`;
function performanceTab(rep) {
  const r = rep.risk, p = rep.perf, bench = (l, v) => v == null ? '' : `<div style="margin:10px 0"><div class="row"><span>${l}</span><b class="${cls(v)}">${arrow(v)} ${pct(v)}</b></div><div class="bar"><i style="width:${Math.min(100, Math.abs(v) * 1.6)}%;background:${v >= 0 ? 'var(--up)' : 'var(--dn)'}"></i></div></div>`;
  const mine = p && p.twr != null ? p.twr : null, ref = mine != null ? mine : r.ret1y;
  return `${perfScoreBadge(rep)}<div class="grid maingrid2"><div class="card">${anHead('Benchmark comparison', r.cmpLabel || 'last 12 months')}${bench(mine != null ? 'Your return (time-weighted)' : 'Today\'s holdings, back-cast', ref)}${bench('KSE-100', r.kseCmp ?? r.kseRet)}${bench('KMI-30', r.kmiCmp ?? r.kmiRet)}
    ${(r.kseCmp ?? r.kseRet) != null ? `<p class="chip ${cls(ref - (r.kseCmp ?? r.kseRet))}" style="display:inline-block">You ${ref >= (r.kseCmp ?? r.kseRet) ? 'beat' : 'trail'} KSE-100 by ${Math.abs(ref - (r.kseCmp ?? r.kseRet)).toFixed(2)} pts</p>` : ''}</div>
    <div class="card">${anHead('Monthly returns', 'your return in each calendar month')}${p && p.months.length ? barsSvg(p.months.map(([k, v]) => [new Date(k + '-01T00:00').toLocaleDateString('en-GB', { month: 'short' }), +v.toFixed(1)])) : '<div class="empty">Not enough history yet.</div>'}</div></div>
    ${p && p.all && p.all.length ? mrHeat(p) : ''}
    ${p && p.months.length ? `<div class="card" style="margin-top:12px">${anHead('Month by month', 'you against the two indices')}<div class="scroll"><table><tr><th>Month</th><th>You</th><th>KSE-100</th><th>KMI-30</th><th>vs KSE-100</th></tr>${p.months.map(([k, v]) => { const ks = p.kseM[k], km = p.kmiM[k], f = x => x == null ? '—' : `<span class="${cls(x)}">${sg(x, 2)}%</span>`; return `<tr><td>${new Date(k + '-01T00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</td><td>${f(v)}</td><td>${f(ks)}</td><td>${f(km)}</td><td>${ks != null ? f(v - ks) : '—'}</td></tr>`; }).join('')}</table></div></div>` : ''}`;
}

// ---------- By period: the same time-weighted-return-vs-benchmark math as the Performance tab, but for a period you pick
// (3M/6M/1Y/2Y/3Y) instead of a fixed trailing 12 months. Reuses analyse()/compareSpec() (app.js) — the exact functions
// the Holdings page's own performance chart uses — so the numbers here can never disagree with that chart for the same range.
// Computed lazily per period (not part of the cached health report, which only ever looks at 1Y) and cached per pf+period
// for this session, since it needs its own price-history fetch each time the period changes.
const PERIOD_RANGES = ['3M', '6M', '1Y', '2Y', '3Y', 'ALL'];
let anPerfP = '1Y', anPerfCache = {};
// Saved daily price history only goes back 5 years, the same ceiling perfchart.js's own "ALL" button already uses for a
// stock portfolio (pfRg in perfchart.js) — so "All" here fetches 5Y of price/benchmark history under the hood. The trade
// activity table below is not limited by that: it is built straight from your own trade records, so "All" there really
// does mean every trade ever recorded, even on the rare portfolio older than 5 years.
const periodRgEff = rg => rg === 'ALL' ? '5Y' : rg;
// Every stock bought or sold within the period, with what happened to it since: invested/proceeds for THIS period's own
// trades, dividends received in THIS period, and — separately — how many of THIS period's own purchased shares are still
// held, at THIS period's own average cost, and their unrealized P&L. Zarfolio otherwise costs each stock on one running
// average (not per-lot), so there is no stored record of "which" shares a later sale came out of; to isolate just this
// period's purchases we assume the oldest shares (anything held before the period began) are sold first — standard
// FIFO lot order — so the period's own lot only shrinks once a period's sells exceed what was already held coming into
// it. See periodHeldQty below for the actual working-out.
function periodActivityRows(pf, rg) {
  const from = rg === 'ALL' ? '' : new Date(Date.now() - (RANGE_D[rg] || 366) * 864e5).toISOString().slice(0, 10);
  const trades = pf.trades.filter(t => !t.opening && t.date >= from), divs = (pf.dividends || []).filter(d => d.date && d.date >= from && d.amount > 0);
  const holds = Object.fromEntries(stats(pf).hs.map(h => [h.sym, h])), PMd = pnlMap(pf);
  const syms = [...new Set([...trades.map(t => t.sym), ...divs.map(d => d.sym)])];
  return syms.map(sym => {
    const buys = trades.filter(t => t.sym === sym && t.type === 'BUY'), sells = trades.filter(t => t.sym === sym && t.type === 'SELL');
    const boughtQty = buys.reduce((a, t) => a + t.qty, 0), invested = buys.reduce((a, t) => a + t.qty * t.price + (t.fee || 0), 0);
    const soldQty = sells.reduce((a, t) => a + t.qty, 0), proceeds = sells.reduce((a, t) => a + t.qty * t.price - (t.fee || 0), 0), realized = sells.reduce((a, t) => a + (PMd[t.id] || 0), 0);
    const div = divs.filter(d => d.sym === sym).reduce((a, d) => a + d.amount, 0), h = holds[sym], curQty = h ? h.qty : 0;
    // curQty = heldBeforePeriod + boughtQty - soldQty, so heldBeforePeriod backs out to this; FIFO then takes any
    // period sells out of that pre-period balance first, and only eats into this period's own buys once it runs out.
    const heldBefore = Math.max(0, curQty - boughtQty + soldQty), fromNew = Math.max(0, soldQty - Math.min(soldQty, heldBefore));
    const periodQty = Math.max(0, boughtQty - fromNew), avgCostPeriod = boughtQty ? invested / boughtQty : null;
    const price = periodQty > 0 ? h.st.p : null, periodValue = periodQty * (price || 0), periodPnl = periodQty > 0 ? periodValue - periodQty * avgCostPeriod : null;
    const periodPnlPct = periodQty > 0 && avgCostPeriod ? (price - avgCostPeriod) / avgCostPeriod * 100 : null;
    return { sym, boughtQty, invested, soldQty, proceeds, realized, div, periodQty, periodValue, periodPnl, periodPnlPct, avgCostPeriod, soldAllOfPeriod: boughtQty > 0 && periodQty === 0 };
  }).sort((a, b) => (b.invested + b.proceeds) - (a.invested + a.proceeds));
}
function periodActivityHtml(rows) {
  if (!rows.length) return `<div class="card" style="margin-top:12px">${anHead('Stocks bought or sold')}<div class="empty">No trades in this period.</div></div>`;
  const rs = v => fmt(v).replace('Rs ', ''), sgRs = v => (v >= 0 ? '+' : '−') + rs(Math.abs(v));
  const row = r => `<tr><td><span class="symcell">${avatar(r.sym)}<span><b>${esc(r.sym)}</b></span></span></td>
    <td>${r.boughtQty ? `${r.boughtQty.toLocaleString()} sh<br><small class="lbl">${rs(r.invested)}</small>` : '—'}</td>
    <td>${r.soldQty ? `${r.soldQty.toLocaleString()} sh<br><small class="lbl">${rs(r.proceeds)}</small>` : '—'}</td>
    <td class="${r.soldQty ? cls(r.realized) : ''}">${r.soldQty ? sgRs(r.realized) : '—'}</td>
    <td>${r.div ? rs(r.div) : '—'}</td>
    <td>${r.periodQty > 0 ? `${r.periodQty.toLocaleString()} sh<br><small class="lbl">avg ${rs(r.avgCostPeriod)}</small>` : r.soldAllOfPeriod ? '<span class="lbl">Sold within period</span>' : '—'}</td>
    <td class="${r.periodQty > 0 ? cls(r.periodPnl) : ''}">${r.periodQty > 0 ? `${sgRs(r.periodPnl)}${r.periodPnlPct != null ? ' (' + sgn(r.periodPnlPct) + ')' : ''}` : '—'}</td></tr>`;
  const totInv = rows.reduce((a, r) => a + r.invested, 0), totProc = rows.reduce((a, r) => a + r.proceeds, 0), totReal = rows.reduce((a, r) => a + r.realized, 0), totDiv = rows.reduce((a, r) => a + r.div, 0);
  const totBoughtQty = rows.reduce((a, r) => a + r.boughtQty, 0), totSoldQty = rows.reduce((a, r) => a + r.soldQty, 0);
  const totHeldQty = rows.reduce((a, r) => a + r.periodQty, 0), totHeldCost = rows.reduce((a, r) => a + (r.periodQty > 0 ? r.periodQty * r.avgCostPeriod : 0), 0);
  const totUPnl = rows.reduce((a, r) => a + (r.periodQty > 0 ? r.periodPnl : 0), 0), totUPnlPct = totHeldCost ? totUPnl / totHeldCost * 100 : null;
  const totalRow = `<tr class="holdtotal"><td><b>Total</b></td>
    <td>${totBoughtQty ? `${totBoughtQty.toLocaleString()} sh<br><small class="lbl">${rs(totInv)}</small>` : '—'}</td>
    <td>${totSoldQty ? `${totSoldQty.toLocaleString()} sh<br><small class="lbl">${rs(totProc)}</small>` : '—'}</td>
    <td class="${cls(totReal)}">${sgRs(totReal)}</td>
    <td>${rs(totDiv)}</td>
    <td>${totHeldQty ? `${totHeldQty.toLocaleString()} sh<br><small class="lbl">cost ${rs(totHeldCost)}</small>` : '—'}</td>
    <td class="${cls(totUPnl)}">${totHeldQty ? `${sgRs(totUPnl)}${totUPnlPct != null ? ' (' + sgn(totUPnlPct) + ')' : ''}` : '—'}</td></tr>`;
  return `<div class="card" style="margin-top:12px"><div class="row wrap">${anHead('Stocks bought or sold')}<span class="lbl">Invested ${fmt(totInv)} · Received from sales ${fmt(totProc)} · Realized ${fmt(totReal)} · Dividends ${fmt(totDiv)}</span></div>
    <div class="scroll"><table><tr><th>Stock</th><th>Bought (period)</th><th>Sold (period)</th><th>Realized (period)</th><th>Dividends (period)</th><th>Still held (period)</th><th>Unrealized P&amp;L (period)</th></tr>${rows.map(row).join('')}${totalRow}</table></div>
    <div class="lbl note" style="margin-top:8px">"Still held" and its P&amp;L cover only the shares bought in this period, at this period's own average cost — not the stock's full position. Zarfolio costs each stock on one running average, not per purchase lot, so when a sale in this period could have come from older shares or from this period's own buys, the older shares are assumed sold first (FIFO); the period's own shares only count as sold once a period's sales exceed what was already held coming into it.</div></div>`;
}
async function loadPeriodPerf(pf, rg) {
  const key = pf.id + '|' + rg, activity = periodActivityRows(pf, rg), rgEff = periodRgEff(rg);
  try {
    const res = await analyse(pf.trades, rgEff, null, pf.dividends); // unfiltered, same as the Holdings page's own performance chart (perfchart.js)
    if (!res.twr.length) { anPerfCache[key] = { empty: true, activity, rg }; }
    else {
      const c = await compareSpec(res, 'all', rgEff, null, 'Your return');
      const you = c.spec.series.find(s => s.name === 'Your return'); let note = c.note;
      if (you && res.twrD && res.twrD.length) {
        you.pts = res.twrD; // counts dividends received, same override pfSpec uses
        // compareSpec's own note was built off res.twr (price-only) before this override — regenerate it from the
        // dividend-inclusive series instead, so the headline number and the "ahead/behind by X pts" sentence below it
        // always agree (they used to quote two different returns for the same period).
        const p = you.pts.at(-1)[1], kse = c.spec.series.find(s => s.name === 'KSE-100'), kmi = c.spec.series.find(s => s.name === 'KMI-30');
        const a = kse && kse.pts.length ? kse.pts.at(-1)[1] : null, b = kmi && kmi.pts.length ? kmi.pts.at(-1)[1] : null;
        const vs = (n, v) => v == null ? '' : ` · ${p >= v ? 'ahead of' : 'behind'} ${n} by ${Math.abs(p - v).toFixed(2)} pts`;
        note = `<span class="chip ${cls(p)}">${arrow(p)} ${pct(p)}</span> <span class="lbl">time-weighted return since ${tfmt(you.pts[0][0], 'daily')}${vs('KSE-100', a)}${vs('KMI-30', b)}</span>`;
      }
      const monthly = pts => { const m = new Map(); pts.forEach(([t, v]) => m.set(pkDay(t).slice(0, 7), v)); const keys = [...m.keys()].sort(); return keys.map((k, i) => [k, i ? ((1 + m.get(k) / 100) / (1 + m.get(keys[i - 1]) / 100) - 1) * 100 : m.get(k)]); };
      const idxM = pts => { const m = new Map(); pts.forEach(([t, v]) => m.set(pkDay(t).slice(0, 7), v)); const keys = [...m.keys()].sort(); return Object.fromEntries(keys.map((k, i) => [k, i ? ((1 + m.get(k) / 100) / (1 + m.get(keys[i - 1]) / 100) - 1) * 100 : m.get(k)])); };
      const seriesOf = n => (c.spec.series.find(s => s.name === n) || {}).pts || [];
      // only worth mentioning the 5Y price-history ceiling when a trade actually predates it — a portfolio younger
      // than that already gets its true full history on "All", and saying otherwise would be misleading. Comparing
      // against the true 5Y cutoff date directly (rather than against where the chart happens to start) avoids a
      // false positive: the chart's first point can land a few days after the oldest trade for reasons that have
      // nothing to do with the 5Y ceiling (weekends, a stock's own price history starting a touch later), and that
      // small gap was wrongly read as "capped" before.
      const oldestTrade = pf.trades.reduce((m, t) => t.date && t.date < m ? t.date : m, '9999-12-31');
      const capped = rg === 'ALL' && oldestTrade < new Date(Date.now() - RANGE_D['5Y'] * 864e5).toISOString().slice(0, 10);
      anPerfCache[key] = { spec: c.spec, note, months: monthly(you ? you.pts : []), kseM: idxM(seriesOf('KSE-100')), kmiM: idxM(seriesOf('KMI-30')), activity, rg, capped };
    }
  } catch (e) { anPerfCache[key] = { error: e.message, activity, rg }; }
  const box = $('#anPeriodBox'); if (box) box.innerHTML = periodBodyHtml(anPerfCache[key]);
}
function periodBodyHtml(d) {
  if (!d) return '<div class="card"><div class="empty">Loading…</div></div>';
  const activityHtml = periodActivityHtml(d.activity || []);
  if (d.error) return `<div class="card"><div class="empty">Could not load this period: ${esc(d.error)}</div></div>${activityHtml}`;
  if (d.empty) return `<div class="card"><div class="empty">Not enough trade history in this period yet.</div></div>${activityHtml}`;
  const bench = (l, v) => v == null ? '' : `<div style="margin:10px 0"><div class="row"><span>${l}</span><b class="${cls(v)}">${arrow(v)} ${pct(v)}</b></div><div class="bar"><i style="width:${Math.min(100, Math.abs(v) * 1.6)}%;background:${v >= 0 ? 'var(--up)' : 'var(--dn)'}"></i></div></div>`;
  const final = s => s && s.pts.length ? s.pts.at(-1)[1] : null, you = d.spec.series.find(s => s.name === 'Your return'), kse = d.spec.series.find(s => s.name === 'KSE-100'), kmi = d.spec.series.find(s => s.name === 'KMI-30');
  const months = d.months || [];
  // barsSvg draws in a fixed-width box, so cramming 24-36 monthly bars into it overlaps both the value labels and the
  // month-axis text into an unreadable smear. Past a dozen bars, group into quarters instead — the "Month by month"
  // table below still has full monthly detail, so nothing is lost, just the chart stays legible at longer periods.
  const quarterly = ms => { const g = new Map(); ms.forEach(([k, v]) => { const [y, m] = k.split('-').map(Number), qk = `${y}-Q${Math.ceil(m / 3)}`; const prev = g.get(qk); g.set(qk, prev == null ? v : ((1 + prev / 100) * (1 + v / 100) - 1) * 100); }); return [...g.entries()]; };
  // 1Y can land on 13 calendar-month labels depending on where in the month it starts — still readable as monthly bars,
  // same as the original Performance tab's own chart. Only 2Y/3Y-length windows (24-36 months) need quarters.
  const tooMany = months.length > 15;
  let chartData;
  if (tooMany) {
    chartData = quarterly(months).map(([k, v]) => { const [y, q] = k.split('-'); return [`${q}'${y.slice(2)}`, +v.toFixed(1)]; });
    // 10-12 quarters still crowds barsSvg's fixed-width axis even with the short "Q1'26" labels — past 8, blank every
    // other one so the ones left don't touch; every bar and value still draws regardless. Counted backward from the
    // LAST bar (not forward from the first): counting forward and always forcing the last label on too would put two
    // shown labels side by side whenever the bar count is even (seen on "All" at 14 quarters — the last bar's forced
    // label landed right next to the regular alternating one before it). Anchoring the parity to the last index keeps
    // every shown label exactly two bars apart, so the newest quarter is always labelled and nothing ever collides.
    if (chartData.length > 8) { const lastIdx = chartData.length - 1; chartData = chartData.map(([l, v], i) => [(lastIdx - i) % 2 === 0 ? l : '', v]); }
  } else chartData = months.map(([k, v]) => [new Date(k + '-01T00:00').toLocaleDateString('en-GB', { month: 'short' }), +v.toFixed(1)]);
  return `<div class="grid maingrid2"><div class="card">${anHead('Benchmark comparison')}${bench('Your return (time-weighted, incl. dividends)', final(you))}${bench('KSE-100', final(kse))}${bench('KMI-30', final(kmi))}${d.note || ''}${d.capped ? '<div class="lbl" style="margin-top:6px">Saved price history only goes back 5 years, so "All" is capped there for this chart — the activity table below still lists every trade you\'ve ever made.</div>' : ''}</div>
    <div class="card">${anHead(tooMany ? 'Quarterly returns' : 'Monthly returns')}${months.length ? barsSvg(chartData) : '<div class="empty">Not enough history yet.</div>'}</div></div>${activityHtml}
    ${months.length ? `<div class="card" style="margin-top:12px">${anHead('Month by month')}<div class="scroll"><table><tr><th>Month</th><th>You</th><th>KSE-100</th><th>KMI-30</th><th>vs KSE-100</th></tr>${months.map(([k, v]) => { const ks = d.kseM[k], km = d.kmiM[k], f = x => x == null ? '—' : `<span class="${cls(x)}">${sg(x, 2)}%</span>`; return `<tr><td>${new Date(k + '-01T00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</td><td>${f(v)}</td><td>${f(ks)}</td><td>${f(km)}</td><td>${ks != null ? f(v - ks) : '—'}</td></tr>`; }).join('')}</table></div></div>` : ''}`;
}
function periodsTab(rep, pf) {
  const key = pf.id + '|' + anPerfP, cached = anPerfCache[key];
  setTimeout(() => { if (!cached) loadPeriodPerf(pf, anPerfP); });
  const picker = `<div class="pprange cr-range" role="group" aria-label="Period">${PERIOD_RANGES.map(p => `<button type="button" data-anpp="${p}" class="${p === anPerfP ? 'on' : ''}">${p}</button>`).join('')}</div>`;
  return `<div class="row wrap" style="margin-bottom:10px"><div><b style="font-size:15px">Performance by period</b><div class="lbl">your time-weighted return against KSE-100 and KMI-30, over whichever period you pick</div></div>${picker}</div>
  <div id="anPeriodBox">${cached ? periodBodyHtml(cached) : '<div class="card"><div class="empty">Loading…</div></div>'}</div>`;
}
function incomeTab(rep, pf) {
  const dv = Object.entries(pf.dividends.reduce((m, d) => (m[d.sym] = (m[d.sym] || 0) + d.amount, m), {})).sort((a, b) => b[1] - a[1]).map(([n, v]) => ({ n, v })), dvT = dv.reduce((a, p) => a + p.v, 0) || 1, st = rep.st;
  return `<div class="grid maingrid2"><div class="card">${anHead('Dividend income', 'everything recorded in this portfolio')}<div class="kval" style="font-size:26px;font-weight:700;margin:8px 0">${fmt(st.divs)}</div><div class="lbl">Yield on cost ${(st.divs / (st.cost || 1) * 100).toFixed(2)}% · forward yield of current holdings ${rep.yld != null ? rep.yld.toFixed(2) + '%' : '—'}</div></div>
    <div class="card">${anHead('By stock', 'share of dividends received')}${dv.length ? `<div class="allocwrap"><div class="donutbox">${donut(dv.slice(0, 8))}<div class="dcenter"><div class="lbl">Total</div><b>${big(dvT)}</b></div></div><div class="legend">${legendRows(dv.slice(0, 8), dvT)}</div></div>` : '<div class="empty">No dividends recorded for this portfolio.</div>'}</div></div>`;
}
function viewAnalytics() {
  const pf = getPf(anPf) || getPf(S.home) || S.portfolios[0]; if (!pf) return '<div class="empty">No data.</div>';
  const hashTab = location.hash.split('/')[2]; if (hashTab && !anHashUsed && AN_TABS.some(t => t[0] === hashTab)) { anTab = hashTab; anHashUsed = true; const hp = location.hash.split('/')[3]; if (hp && getPf(hp)) anPf = hp; } // #/analytics/risk opens a tab directly
  if (pf.kind === 'metals') { setTimeout(() => document.querySelectorAll('[data-apf]').forEach(a => a.onclick = e => { e.preventDefault(); anPf = a.dataset.apf; render(); })); return metalAnalytics(pf); } // the health score is built for company shares, so a gold & silver portfolio gets its own summary
  if (pf.kind === 'funds') { setTimeout(() => document.querySelectorAll('[data-apf]').forEach(a => a.onclick = e => { e.preventDefault(); anPf = a.dataset.apf; render(); })); return fundAnalytics(pf); } // same reason: a mutual fund has no P/E, EPS or beta to score
  const head = `<div class="row wrap" style="margin-bottom:10px"><div><h1>Analytics</h1><div class="sub">${esc(pf.name)}</div></div>
    <div class="pill" style="flex-wrap:wrap">${S.portfolios.map(p => `<a href="#" data-apf="${p.id}" class="pbtn ${p.id === pf.id ? 'on' : ''}">${esc(p.name)}</a>`).join('')}</div></div>`;
  setTimeout(() => document.querySelectorAll('[data-apf]').forEach(a => a.onclick = e => { e.preventDefault(); anPf = a.dataset.apf; render(); }));
  return head + analyticsInner(pf);
}
// the health report for one portfolio, used by the Analytics page and by the Analytics tab inside a portfolio
function analyticsInner(pf) {
  if (!AN_TABS.some(t => t[0] === anTab)) anTab = 'overview';
  if (pf.kind === 'metals') return metalAnalytics(pf, true);
  if (pf.kind === 'funds') return fundAnalytics(pf, true);
  const key = sigOf(pf), cached = healthCache[pf.id];
  setTimeout(() => {
    if (!cached || cached.key !== key) buildReport(pf).then(rep => { healthCache[pf.id] = { key, rep }; const box = $('#anHost'); if (box && box.dataset.pf === pf.id) { box.innerHTML = renderHealth(rep, pf); bindHealth(); } })
      .catch(e => { const box = $('#anHost'); if (box) box.innerHTML = '<div class="empty">Could not compute the health report: ' + esc(e.message) + '</div>'; });
    else bindHealth();
  });
  if (!st0(pf)) return '<div class="empty">This portfolio has no open holdings yet. Add a trade to see its health score.</div>';
  return `<div id="anHost" data-pf="${pf.id}">${cached && cached.key === key ? renderHealth(cached.rep, pf) : '<div class="card"><div class="empty">Analysing holdings: prices, financials and risk…</div></div>'}</div>`;
}
const st0 = pf => stats(pf).hs.length > 0;
function bindHealth() {
  const host = $('#anHost'); if (!host) return; const cur = () => healthCache[host.dataset.pf], redraw = () => { const c = cur(); if (c) { host.innerHTML = renderHealth(c.rep, getPf(host.dataset.pf)); bindHealth(); } };
  host.querySelectorAll('[data-at]').forEach(a => a.onclick = e => { e.preventDefault(); anTab = a.dataset.at; redraw(); });
  const d = host.querySelector('#divBy'); if (d) d.onchange = () => { divBy = d.value; redraw(); };
  host.querySelectorAll('[data-issues]').forEach(a => a.onclick = e => { e.preventDefault(); anTab = 'overview'; anPillar = null; redraw(); setTimeout(() => { const t = document.getElementById('anRisks'); if (t) { t.scrollIntoView({ behavior: 'smooth', block: 'start' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1800); } }, 80); });
  host.querySelectorAll('[data-pl]').forEach(el => el.onclick = () => { anPillar = el.dataset.pl; anTab = 'overview'; redraw(); });
  host.querySelectorAll('[data-anpp]').forEach(b => b.onclick = () => { anPerfP = b.dataset.anpp; redraw(); });
  { const c = cur(); if (c) animateHealth(host, c.rep); }
  if (typeof bindRings === 'function') bindRings(host); if (typeof anMotion === 'function') anMotion(host);
  host.querySelectorAll('[data-hs]').forEach(b => b.onclick = () => { const k = b.dataset.hs; anHSort = anHSort.k === k ? { k, d: -anHSort.d } : { k, d: k === 'sym' || k === 'pe' ? 1 : -1 }; redraw(); });
  host.querySelectorAll('[data-hrow]').forEach(tr => { const t = () => { const s = tr.dataset.hrow; anHOpen[s] = !anHOpen[s]; redraw(); }; tr.onclick = e => { if (e.target.closest('a')) return; t(); }; tr.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t(); } }; });
}

// ---------- latest data ----------
const idxLevel = n => { const r = (typeof INDICES !== 'undefined' ? INDICES : []).find(x => x[0] === n); return r ? parseFloat(String(r[3]).replace(/,/g, '')) : null; };
function liveTail(pts, v) { // today's live price or index level becomes the last point when the saved daily history stops before today
  if (v > 0 && pts.length && liveDayOpen()) { const today = pkDay(Date.now() / 1000); if (pkDay(pts.at(-1)[0]) < today) pts.push([tsOf(today), v]); } return pts;
}
const tmOf = t => new Date(t).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' });
const freshText = rep => { const f = rep.fresh || {}, bits = [`built ${tmOf(rep.asOf)}`]; if (f.prices) bits.push(`live prices ${tmOf(f.prices)}`); if (f.hist) bits.push(`price history through ${dstr(f.hist)}`); if (f.fin) bits.push(`financials fetched ${dstr(f.fin.slice(0, 10))}`); if (f.fund) bits.push(`group EPS/balance sheet ${tmOf(f.fund)}`); if (f.rf) bits.push(f.rf); bits.push(`formula v${HEALTH.VERSION}`); if (rep.coverage != null) bits.push(`${R0(rep.coverage)}% data coverage`); bits.push(GRADE_SCALE); return bits.join(' · '); };
let healthAt = 0;
function healthStale() { // prices moved since the report was built: build it again (at most every two minutes)
  const host = $('#anHost'); if (!host || Date.now() - healthAt < 120e3) return; const pf = getPf(host.dataset.pf), c = pf && healthCache[pf.id]; if (c && c.key !== sigOf(pf)) { healthAt = Date.now(); render(); }
}

// ---------- scorecards for stocks you do not hold (watchlist) ----------
let baseCtx = null;
async function dataReady() { for (let i = 0; i < 60 && !(lastPriceAt > 0 && typeof STATS52 !== 'undefined' && Object.keys(STATS52).length); i++) await new Promise(r => setTimeout(r, 200)); }
async function healthBase() {
  await dataReady();
  if (baseCtx && Date.now() - baseCtx.at < 10 * 60e3) return baseCtx.v;
  const kse = liveTail([...((await idxOf('KSE100', '1Y')).points || [])], KSE100.value), days = kse.map(p => pkDay(p[0])), kc = kse.map(p => p[1]), kr = retsOf(kc).map(x => x ?? 0), secPE = {}, bySec = {};
  STOCKS.forEach(s => { if (s.pe > 0 && s.pe < 200 && s.sec) (bySec[s.sec] = bySec[s.sec] || []).push(s.pe); }); Object.entries(bySec).forEach(([k, v]) => { if (v.length >= 4) secPE[k] = medianOf(v); });
  const v = { days, kr, kVar: sdev(kr) ** 2, secPE, kseRet: kc.length > 1 ? (kc.at(-1) / kc[0] - 1) * 100 : null }; baseCtx = { at: Date.now(), v }; return v;
}
const watchCards = {};
async function scoreWatch(syms) { // { SYM: scorecard | null }; liquidity is judged on a nominal Rs 500K position
  const base = await healthBase(), out = {}, ex = await fundExtra();
  await Promise.all(syms.map(async sym => {
    const hit = watchCards[sym]; if (hit && Date.now() - hit.at < 10 * 60e3) { out[sym] = hit.card; return; }
    const st = STOCKS.find(s => s.s === sym); if (!st || !(st.p > 0)) { out[sym] = null; return; }
    try { const [d, c] = await Promise.all([histFrom(sym, '1Y'), companyOf(sym)]), pts = liveTail((d.points || []).map(p => [p[0], p[1]]), st.p), hist = {}, fund = {};
      if (pts.length >= 60) { const cc = alignCloses(pts, base.days); hist[sym] = { c: cc, r: retsOf(cc) }; } fund[sym] = fundamentalsOf(c);
      const qty = Math.max(1, Math.round(500000 / st.p)), card = scoreStock({ sym, st, qty, value: qty * st.p, weight: 0, cost: 0, pnl: 0, nominal: true }, { hist, fund, ex, secPE: base.secPE, kr: base.kr, kVar: base.kVar, kseRet: base.kseRet });
      watchCards[sym] = { at: Date.now(), card }; out[sym] = card; } catch (e) { out[sym] = null; }
  }));
  return out;
}
const scoreChipHtml = c => c && c.score != null ? `<span class="schip ${toneOf(c.score)}">${c.score} <small>${c.grade}</small></span>` : '<span class="schip mut" title="Not enough data to score">—</span>';
async function fillWatchScores() {
  const els = [...document.querySelectorAll('[data-wscore]')]; if (!els.length) return; const sc = await scoreWatch([...new Set(els.map(e => e.dataset.wscore))]);
  els.forEach(el => { const c = sc[el.dataset.wscore]; el.innerHTML = scoreChipHtml(c); el.title = c ? `${c.verdict} · tap for the full scorecard` : 'Not enough data to score'; el.disabled = !c; });
}
document.addEventListener('click', e => { const b = e.target.closest('[data-wscore]'); if (!b) return; e.preventDefault(); const c = watchCards[b.dataset.wscore] && watchCards[b.dataset.wscore].card; if (!c) return;
  $('#sheet').className = 'sheet wide scsheet'; $('#sheet').innerHTML = scoreDetailHtml(c) + '<div class="row"><button id="ok">Close</button></div>'; $('#modal').classList.remove('hidden'); $('#ok').onclick = closeForm; animateScoreDetail($('#sheet')); });

// ---------- stock page: a small score chip beside the price (viewStockPage's header, #scoreBox) ----------
// Same small chip as the Watchlist (scoreChipHtml) — proven markup, so there's no ring/centering to get wrong. The button itself
// carries data-wscore, so the existing [data-wscore] click handler above opens the full scorecard sheet with no extra wiring.
async function fillStockScore(sym) {
  const box = $('#scoreBox'); if (!box) return;
  box.innerHTML = `<button type="button" class="schip mut" data-wscore="${esc(sym)}" disabled>…</button>`;
  const sc = await scoreWatch([sym]); if ($('#scoreBox') !== box) return;
  const c = sc[sym], btn = box.firstElementChild;
  btn.innerHTML = scoreChipHtml(c); btn.title = c ? `${c.verdict} · tap for the full scorecard` : 'Not enough data to score'; btn.disabled = !c;
}

let anPillar = null, anHSort = { k: 'weight', d: -1 }, anHOpen = {};
const bar100 = s => `<span class="sbar full"><i style="width:${s == null ? 0 : s}%;background:${tone(s)}"></i></span>`;
const gradeChip = s => `<i class="gr ${toneOf(s)}">${s != null ? gradeOf(s) : '—'}</i>`;

// Simply-Wall-St style "snowflake": one axis per pillar, distance from the centre is the 0-100 score. Points are clickable.
function radarSvg(ps, sel) {
  const n = ps.length, cx = 190, cy = 160, R = 108, ang = i => -Math.PI / 2 + i * 2 * Math.PI / n, pt = (i, r) => [cx + r * Math.cos(ang(i)), cy + r * Math.sin(ang(i))], f = v => v.toFixed(1);
  const ring = v => `<polygon class="rdgrid" points="${ps.map((_, i) => pt(i, R * v / 100).map(f).join(',')).join(' ')}"/>`;
  const poly = ps.map((p, i) => pt(i, R * (p.score ?? 0) / 100).map(f).join(',')).join(' ');
  const labels = ps.map((p, i) => { const [x, y] = pt(i, R + 20), c = Math.cos(ang(i)), a = Math.abs(c) < 0.3 ? 'middle' : c > 0 ? 'start' : 'end'; return `<text class="rdlab ${p.key === sel ? 'on' : ''}" x="${f(x)}" y="${f(y + 4)}" text-anchor="${a}" data-pl="${p.key}">${p.name.split(' ')[0]}</text>`; }).join('');
  const dots = ps.map((p, i) => { const [x, y] = pt(i, R * (p.score ?? 0) / 100); return `<circle class="rddot ${p.key === sel ? 'on' : ''}" cx="${f(x)}" cy="${f(y)}" r="${p.key === sel ? 7 : 5}" fill="${tone(p.score)}" data-pl="${p.key}"><title>${esc(p.name)}: ${p.score ?? '—'}/100 (${p.score != null ? gradeOf(p.score) : '—'})</title></circle>`; }).join('');
  return `<svg viewBox="0 0 380 330" class="radar" role="img" aria-label="Pillar scores">${[25, 50, 75, 100].map(ring).join('')}${ps.map((_, i) => { const [x, y] = pt(i, R); return `<line class="rdax" x1="${cx}" y1="${cy}" x2="${f(x)}" y2="${f(y)}"/>`; }).join('')}<polygon class="rdarea" points="${poly}"/>${labels}${dots}</svg>`;
}
function pillarDetail(rep, key) {
  const p = rep.pillars.find(x => x.key === key); if (!p) return '';
  return `<div class="card pdcard"><div class="row wrap" style="gap:10px;justify-content:flex-start"><b style="font-size:15px">${p.name}</b><span class="schip ${toneOf(p.score)}">${p.score ?? '—'} <small>${p.score != null ? gradeOf(p.score) : ''}</small></span><span class="lbl">${p.weight}% of the total score</span></div>
    <div class="lbl" style="margin:6px 0 10px">${esc(p.what)}</div><div class="pdrows">${p.rows.map(r => `<div class="pdr"><span class="pdr-l">${esc(r.label)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</span><b class="pdr-v">${esc(r.value)}</b><span class="pdr-b">${bar100(r.score)}</span><span class="pdr-s" style="color:${tone(r.score)}">${r.score ?? '—'}</span></div>`).join('')}</div></div>`;
}
function overviewTab(rep) {
  const ps = rep.pillars, ok = ps.filter(p => p.score != null), weakest = [...ok].sort((a, b) => a.score - b.score)[0], sel = ps.some(p => p.key === anPillar) ? anPillar : weakest && weakest.key;
  const tiles = ps.map(p => `<button type="button" class="anp ${p.key === sel ? 'on' : ''}" data-pl="${p.key}" aria-pressed="${p.key === sel}"><span class="anp-t"><b>${p.name}</b>${gradeChip(p.score)}</span><span class="anp-s" style="color:${tone(p.score)}">${p.score ?? '—'}</span>${bar100(p.score)}<small>${p.weight}% of score</small></button>`).join('');
  const strong = ps.flatMap(p => p.rows.filter(r => r.score != null && r.score >= 85).map(r => ({ p: p.name, r }))).slice(0, 6);
  const best = [...rep.cards].filter(c => c.score != null).sort((a, b) => b.score - a.score), worst = [...best].reverse();
  const mini = c => `<a class="uprow" href="#/stock/${encodeURIComponent(c.sym)}"><div class="uptop">${avatar(c.sym, 'lg')}<span class="upmain"><b>${c.sym}</b><small>${c.weight.toFixed(1)}% of equity · ${c.verdict}</small></span>${chip(c.score)}</div></a>`;
  const ico = { high: '▲', med: '!', low: '•' };
  return `<div class="anov"><div class="card anradar"><div class="row wrap"><b style="font-size:15px">Portfolio snowflake</b></div>${radarSvg(ps, sel)}</div>
    <div class="anrt"><div class="anptiles">${tiles}</div>${pillarDetail(rep, sel)}</div></div>
    <div class="grid g2" style="margin-top:12px"><div class="card"><b class="anh up"><i>★</i> Strengths</b>${strong.length ? `<div class="anlist">${strong.map(x => `<div class="anli"><i class="up">★</i><span><b>${esc(x.r.label)}</b> ${esc(x.r.value)}<small>${x.p}</small></span><em>${x.r.score}</em></div>`).join('')}</div>` : '<div class="empty">No standout strengths yet.</div>'}
      <div class="lbl" style="margin:12px 0 4px"><b>Strongest holdings</b></div><div class="upgrid one">${best.slice(0, 3).map(mini).join('') || '<div class="empty">—</div>'}</div></div>
      <div class="card" id="anRisks"><b class="anh dn"><i>▲</i> Risks &amp; issues</b>${rep.issues.length ? `<div class="anlist">${rep.issues.map(i => `<div class="anli ${i.sev}"><i>${ico[i.sev]}</i><span><b>${esc(i.title)}</b><small>${esc(i.detail)}</small></span><em>${i.sev === 'high' ? 'High' : i.sev === 'med' ? 'Medium' : 'Low'}</em></div>`).join('')}</div>` : '<div class="empty">No risks flagged.</div>'}
      <div class="lbl" style="margin:12px 0 4px"><b>Needs a look</b></div><div class="upgrid one">${worst.slice(0, 3).map(mini).join('') || '<div class="empty">—</div>'}</div></div></div>`;
}
function holdingsTab(rep) {
  if (!rep.cards.length) return '<div class="empty">No open holdings in this portfolio.</div>';
  const val = { sym: c => c.sym, score: c => c.score ?? -1, weight: c => c.weight, ret: c => c.metrics.ret1y ?? -1e9, pe: c => c.pe ?? 1e9, dy: c => c.dy ?? -1, risk: c => c.riskShare ?? -1 }, k = anHSort.k;
  const rows = [...rep.cards].sort((a, b) => k === 'sym' ? a.sym.localeCompare(b.sym) * anHSort.d : (val[k](a) - val[k](b)) * anHSort.d);
  const th = (key, label, cls = '') => `<th class="${cls}"><button type="button" class="thb ${k === key ? 'on' : ''}" data-hs="${key}">${label}${k === key ? (anHSort.d < 0 ? ' ↓' : ' ↑') : ''}</button></th>`;
  window.__anRep = rep; fcAllLoad(() => { if (anTab === 'holdings' && $('.anht')) render(); }); const fc = FCALL.map || {};
  return `<div class="anbar"><span class="lbl">${rows.length} holding${rows.length === 1 ? '' : 's'}</span><button type="button" class="ghost sm" data-hexp>Export CSV</button></div><div class="card tcard"><div class="scroll"><table class="anht"><tr>${th('sym', 'Stock')}${th('score', 'Score')}${th('weight', 'Weight')}${th('ret', '1Y return', 'hm')}${th('pe', 'P/E', 'hm')}${th('dy', 'Yield', 'hm')}${th('risk', 'Risk share', 'hm')}<th class="hm fcc">Analyst target</th><th></th></tr>
    ${rows.map(c => { const open = !!anHOpen[c.sym], r1 = c.metrics.ret1y;
      return `<tr class="hr ${open ? 'open' : ''}" data-hrow="${esc(c.sym)}" tabindex="0"><td><span class="symcell">${avatar(c.sym)}<span><b>${esc(c.sym)}${c.shariah ? shBadge({ shariah: true }) : ''}</b><small>${esc(c.name || '')}</small><span class="fcm">${fc[c.sym] ? 'Target ' + fcShort(fc[c.sym], stock(c.sym).p) : ''}</span></span></span></td>
        <td><span class="schip ${toneOf(c.score)}">${c.score ?? '—'} <small>${c.grade}</small></span></td><td><b>${c.weight.toFixed(1)}%</b><span class="sbar full thin"><i style="width:${Math.min(100, c.weight * 3)}%;background:var(--ac)"></i></span></td>
        <td class="hm ${r1 == null ? '' : cls(r1)}">${r1 == null ? '—' : sg(r1) + '%'}</td><td class="hm">${c.pe != null ? c.pe.toFixed(1) : '—'}</td><td class="hm">${c.dy != null ? c.dy.toFixed(2) + '%' : '—'}</td><td class="hm ${c.riskShare > 1.4 * c.weight ? 'dn' : ''}">${c.riskShare != null ? c.riskShare.toFixed(1) + '%' : '—'}</td><td class="hm fcc">${fcShort(fc[c.sym], stock(c.sym).p)}</td><td class="chv">${open ? '▾' : '▸'}</td></tr>
        ${open ? `<tr class="hd"><td colspan="9"><div class="hdin"><div class="row wrap" style="justify-content:flex-start;gap:10px"><b>${esc(c.sym)} scorecard</b><span class="lbl">${esc(c.sector || '')} · ${c.verdict} · <a href="#/stock/${encodeURIComponent(c.sym)}">open stock page ›</a></span></div>${scBody(c)}</div></td></tr>` : ''}`; }).join('')}</table></div></div>
    ${fcSummary(rows, fc)}`;
}
// Morningstar X-Ray style: your sector weights against the KSE-100. Uses PSX's own published index weights (free-float
// adjusted and capped, KSE_WT from /api/kse-weights — see psx-data/build-kse100-weights.js) when loaded; a plain
// market-cap share is only a fallback for the moment before that fetch resolves, since it disagrees with the real,
// capped weights by several points on names like HUBC and the big banks.
function kseStockWeights() {
  if (KSE_WT) return { ...KSE_WT };
  const by = {}; let tot = 0; STOCKS.forEach(s => { if (s.kse && s.mcap > 0) { by[s.s] = s.mcap; tot += s.mcap; } }); return tot ? Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v / tot * 100])) : {};
}
function kseSectorWeights() { const stock = kseStockWeights(), bySec = Object.fromEntries(STOCKS.map(s => [s.s, s.sec])); const by = {};
  Object.entries(stock).forEach(([sym, wt]) => { const sec = bySec[sym]; if (sec) by[sec] = (by[sec] || 0) + wt; }); return by;
}
// Every sector either side actually has weight in (not just the top 6 of the index), so "what KSE-100 holds" is complete,
// not a guess from a truncated list; a <0.3% speck on both sides is dropped as noise, not because of a row cap.
function allocationTab(rep) {
  const spFull = rep.secArr.map(([n, wt]) => ({ n, v: wt })), tot = spFull.reduce((a, p) => a + p.v, 0) || 1;
  // keep the chart and its legend always summing to 100%: beyond the 7 biggest sectors, lump the rest into one "Other" slice instead of silently dropping them
  const SEC_CAP = 7, sp = spFull.length > SEC_CAP + 1 ? [...spFull.slice(0, SEC_CAP), { n: 'Other', v: spFull.slice(SEC_CAP).reduce((a, p) => a + p.v, 0) }] : spFull;
  const ix = kseSectorWeights(), mine = Object.fromEntries(rep.secArr);
  const names = [...new Set([...Object.keys(mine), ...Object.keys(ix)])].filter(n => (mine[n] || 0) >= 0.3 || (ix[n] || 0) >= 0.3).sort((a, b) => Math.max(mine[b] || 0, ix[b] || 0) - Math.max(mine[a] || 0, ix[a] || 0));
  const top = Math.max(5, ...names.map(n => Math.max(mine[n] || 0, ix[n] || 0)));
  // Which stocks sit inside each sector, on both sides, so hovering/tapping a sector bar can reveal the actual tickers behind it
  // instead of needing a second card just for that.
  const kix = kseStockWeights(), mineStock = Object.fromEntries(rep.cards.map(c => [c.sym, c.weight]));
  const bySecMine = {}; rep.cards.forEach(c => { (bySecMine[c.sector] ||= new Set()).add(c.sym); });
  const bySecIdx = {}; STOCKS.forEach(s => { if (s.kse && s.mcap > 0 && s.sec) (bySecIdx[s.sec] ||= new Set()).add(s.s); });
  const rows = names.map((n, i) => { const m = mine[n] || 0, k = ix[n] || 0, d = m - k, tag = Math.abs(d) < 1 ? 'In line' : `${d > 0 ? 'Overweight' : 'Underweight'} ${Math.abs(d).toFixed(1)} pts`;
    const syms = [...new Set([...(bySecMine[n] || []), ...(bySecIdx[n] || [])])].map(s => ({ s, m: mineStock[s] || 0, k: kix[s] || 0 })).sort((a, b) => Math.max(b.m, b.k) - Math.max(a.m, a.k)).slice(0, 8);
    const detail = syms.map(x => `<div class="svxd-row"><span class="svxd-av">${avatar(x.s)}${esc(x.s)}</span><span class="svxd-v">${x.m.toFixed(1)}%<i>vs</i>${x.k.toFixed(1)}%</span></div>`).join('') || '<div class="lbl" style="padding:4px 0">No individual stocks found for this sector.</div>';
    return `<div class="svxr" style="animation-delay:${Math.min(i, 12) * 40}ms"><div class="row"><span class="svxr-n">${esc(n)}</span><span class="row" style="gap:10px"><em class="${Math.abs(d) < 1 ? '' : d > 0 ? 'up' : 'dn'}">${tag}</em><button type="button" class="svxr-tog" data-svx-toggle aria-label="Show the stocks in ${esc(n)}" aria-expanded="false"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex:none;width:14px;height:14px"><path d="M6 9l6 6 6-6"/></svg></button></span></div>
      <div class="svxr-b you"><span class="svxr-track"><i style="--w:${(m / top * 100).toFixed(1)}%;background:${COL.port};animation-delay:${Math.min(i, 12) * 40 + 80}ms"></i></span><b>${m.toFixed(1)}%</b></div>
      <div class="svxr-b idx"><span class="svxr-track"><i style="--w:${(k / top * 100).toFixed(1)}%;background:${COL.kse};animation-delay:${Math.min(i, 12) * 40 + 80}ms"></i></span><b>${k.toFixed(1)}%</b></div>
      <div class="svxr-detail"><div class="svxr-detail-in"><span class="lbl">Stocks in this sector · you vs KSE-100</span>${detail}</div></div></div>`; }).join('')
    || '<div class="lbl" style="padding:10px 0">Not enough holdings yet to compare against the index.</div>';
  return `<div class="grid maingrid2"><div class="card"><b style="font-size:15px">Sector allocation</b><div class="allocwrap"><div class="donutbox">${donut(sp)}<div class="dcenter"><div class="lbl">Value</div><b>${big(rep.equity)}</b></div></div><div class="legend">${legendRows(sp, tot)}</div></div></div>
    <div class="card"><b style="font-size:15px">Top holdings</b>${rep.cards.slice(0, 6).map(c => `<div class="hrow"><div class="row"><span>${avatar(c.sym)} ${c.sym}</span><b>${c.weight.toFixed(1)}%</b></div><div class="bar"><i style="width:${Math.min(100, c.weight * 2.5)}%"></i></div></div>`).join('')}</div></div>
    <div class="card svxcard" style="margin-top:12px"><div class="row wrap"><b style="font-size:15px">Sector weight vs KSE-100</b><span class="lbl">${KSE_WT ? "PSX's own published index weights" : 'Market-cap weighted (approximate — official weights still loading)'} · tap ▾ for a sector's stocks</span></div>
      <div class="row svxlegend"><span><i class="svx-key" style="background:${COL.port}"></i>You</span><span><i class="svx-key" style="background:${COL.kse}"></i>KSE-100</span></div>
      <div class="svxs2">${rows}</div></div>`;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-svx-toggle]'); if (!b) return; e.preventDefault(); const r = b.closest('.svxr'); if (!r) return;
  const open = r.classList.toggle('open'); b.setAttribute('aria-expanded', open ? 'true' : 'false'); });
// ---- top card: the score as a ring of seven segments (width = the pillar's weight, filled part = its score), counting up from zero ----
const anSeen = {}, seenKey = rep => rep.id + '|' + rep.score; // the ring replays only when the score changes
const pillarPts = p => (p.score ?? 0) * p.weight / 100;
// Health score as a sunburst: slice width = how much the pillar counts, how far it reaches = its score (grey = points not earned). Colour follows the score: gain / warning / loss tokens of the active theme.
const HS = { RI: 66, RO: 134, GAP: 2.4, C: 170 };
const hsPol = (r, deg) => { const t = (deg - 90) * Math.PI / 180; return [HS.C + r * Math.cos(t), HS.C + r * Math.sin(t)]; };
const hsPath = (ra, rb, s, e) => { // a non-finite arg (e.g. a dataset attribute re-parsed mid-animation) must never reach the d attribute below: the browser logs it to console on every frame instead of just dropping the slice
  if (!Number.isFinite(ra)) ra = HS.RI; if (!Number.isFinite(rb)) rb = ra; if (!Number.isFinite(s)) s = 0; if (!Number.isFinite(e)) e = s;
  const [x0, y0] = hsPol(rb, s), [x1, y1] = hsPol(rb, e), [x2, y2] = hsPol(ra, e), [x3, y3] = hsPol(ra, s), lg = e - s > 180 ? 1 : 0; return `M${x0.toFixed(2)},${y0.toFixed(2)}A${rb},${rb} 0 ${lg} 1 ${x1.toFixed(2)},${y1.toFixed(2)}L${x2.toFixed(2)},${y2.toFixed(2)}A${ra},${ra} 0 ${lg} 0 ${x3.toFixed(2)},${y3.toFixed(2)}Z`; };
const HS_SHORT = { div: 'Diversif.', risk: 'Risk', perf: 'Perform.', qual: 'Quality', inc: 'Income', liq: 'Liquidity', cash: 'Cash' };
function healthDonut(rep) {
  const ps = rep.pillars, seen = !!anSeen[seenKey(rep)]; let a0 = 0, defs = '', segs = '', labs = '';
  ps.forEach((p, i) => { const sw = p.weight / 100 * 360, s = a0 + HS.GAP / 2, e = a0 + sw - HS.GAP / 2, mid = a0 + sw / 2, tg = HS.RI + (HS.RO - HS.RI) * (p.score ?? 0) / 100, col = tone(p.score); a0 += sw;
    const dx = Math.cos((mid - 90) * Math.PI / 180) * 5, dy = Math.sin((mid - 90) * Math.PI / 180) * 5;
    segs += `<g class="hs-sl" data-pk="${p.key}" data-i="${i}" data-s="${s.toFixed(2)}" data-e="${e.toFixed(2)}" data-tgt="${tg.toFixed(2)}" data-dx="${dx.toFixed(2)}" data-dy="${dy.toFixed(2)}" tabindex="0" role="img" aria-label="${esc(p.name)}: score ${p.score ?? 'not available'}, ${pillarPts(p).toFixed(1)} of ${p.weight} points"><path class="hs-trk" style="fill:color-mix(in srgb,${col} 16%,var(--card))" d="${hsPath(HS.RI, HS.RO, s, e)}"/><path class="hs-fill" d="${hsPath(HS.RI, seen ? tg : HS.RI + 1, s, e)}" fill="${col}"/></g>`;
    const [lx, ly] = hsPol(HS.RO + 13, mid); labs += `<text class="hs-lab" data-i="${i}" x="${lx.toFixed(1)}" y="${(ly + 3.5).toFixed(1)}" text-anchor="${lx < HS.C - 6 ? 'end' : lx > HS.C + 6 ? 'start' : 'middle'}">${esc(HS_SHORT[p.key] || p.name)}<tspan class="sc" style="fill:${col}"> ${p.score ?? "—"}</tspan></text>`; });
  return `<div class="hdcol"><div class="hdwrap" data-key="${esc(seenKey(rep))}"><svg viewBox="0 0 340 340" class="hdsvg" role="group" aria-label="Health score ${rep.score} out of 100, by pillar"><defs>${defs}</defs>${segs}${labs}</svg><div class="hdc" id="hdc" data-score="${rep.score}" data-grade="${rep.grade}" data-tone="${toneOf(rep.score)}"><b id="hdNum">${seen ? rep.score : 0}</b><span class="hdg ${toneOf(rep.score)}">${rep.grade}</span><small>of 100 points</small></div></div></div>`;
}
function renderHealth(rep, pf) {
  const body = { overview: overviewTab, ideas: suggestionsTab, brokers: brokersTab, holdings: holdingsTab, risk: riskTab, performance: performanceTab, periods: periodsTab, income: incomeTab, allocation: allocationTab, diversification: diversificationTab }[anTab];
  const ps = rep.pillars, ok = ps.filter(p => p.score != null), best = [...ok].sort((a, b) => b.score - a.score)[0], weak = [...ok].sort((a, b) => a.score - b.score)[0], high = rep.issues.filter(i => i.sev === 'high').length;
  const summary = best && weak ? `${best.name} is your strongest area (${best.score}); ${weak.name} needs the most attention (${weak.score}).` : '';
  return `<div class="card healthcard anhead ${toneOf(rep.score)}">${healthDonut(rep)}<div class="anmid"><div><b style="font-size:16px">Portfolio Health</b> <span class="badge">${rep.cards.length} holdings analysed</span></div>
      <div class="anverdict ${toneOf(rep.score)}">${verdictOf(rep.score)} · <span id="hdPts">${anSeen[seenKey(rep)] ? rep.score : 0}</span> points</div><div class="hsum" id="hdSum" data-base="${esc(summary)}">${esc(summary)}</div>
      <div class="anpts" role="group" aria-label="Points by pillar">${ps.map(p => `<button type="button" class="anpt" data-pl="${p.key}" title="${esc(p.name)}: ${p.score ?? '—'}/100"><i style="background:${tone(p.score)}"></i><span>${p.name}</span><b>${pillarPts(p).toFixed(1)}<small>/${p.weight}</small></b></button>`).join('')}</div>
      ${rep.issues.length ? `<a href="#anRisks" class="hissue ${high ? 'dn' : 'warn'}" data-issues title="Open Risks &amp; issues"><b>${rep.issues.length} issue${rep.issues.length === 1 ? '' : 's'} found</b>${high ? ` · ${high} high` : ''}<span>›</span></a>` : '<div class="hissue up static"><b>No issues found</b></div>'}</div>
      <div class="hkpis">${[[rep.risk.young ? 'Your return' : 'Your 1Y return', (rep.mine ?? rep.risk.ret1y), `${arrow(rep.mine ?? rep.risk.ret1y)} ${pct(rep.mine ?? rep.risk.ret1y)}`], [rep.risk.young ? 'KSE-100 (same period)' : 'KSE-100 (1Y)', rep.risk.kseCmp ?? rep.risk.kseRet ?? 0, (rep.risk.kseCmp ?? rep.risk.kseRet) != null ? `${arrow(rep.risk.kseCmp ?? rep.risk.kseRet)} ${pct(rep.risk.kseCmp ?? rep.risk.kseRet)}` : '—'], ['Unrealized', rep.st.pnl, fmt(rep.st.pnl)], ['Realized', rep.st.realized, fmt(rep.st.realized)]].map(([l, v, t]) => `<div class="hk"><span>${l}</span><b class="${cls(v)}">${t}</b></div>`).join('')}</div><div class="hfoot hfresh">${freshText(rep)}</div></div>
    <div class="tabs anTabs">${AN_TABS.map(([k, l]) => `<a href="#" data-at="${k}" class="${k === anTab ? 'on' : ''}">${l}</a>`).join('')}</div><div id="anBody">${body(rep, pf)}</div><div class="lbl note" style="margin-top:14px">Informational only, not investment advice. The weights and thresholds behind every score are a stated methodology (see each pillar's breakdown), not a backtested or proven predictor of future returns.</div>`;
}
// draw the slices out from the centre and count the score up (once per report); hovering a slice or a pillar row shows that pillar in the centre
function animateHealth(host, rep) {
  const wrap = host.querySelector('.hdwrap'), num = host.querySelector('#hdNum'), pts = host.querySelector('#hdPts'), hdc = host.querySelector('#hdc'); if (!wrap || !num) return;
  const svg = wrap.querySelector('svg'), sls = [...svg.querySelectorAll('.hs-sl')], labs = [...svg.querySelectorAll('.hs-lab')], rows = [...host.querySelectorAll('.anpt')];
  const sum = host.querySelector('#hdSum'), popC = () => { hdc.classList.remove('pop'); void hdc.offsetWidth; hdc.classList.add('pop'); };
  const rest = () => { hdc.innerHTML = `<b id="hdNum">${rep.score}</b><span class="hdg ${toneOf(rep.score)}">${rep.grade}</span><small>of 100 points</small>`; if (sum) sum.textContent = sum.dataset.base; popC(); };
  const pick = i => { const p = rep.pillars[i]; if (!p) return; svg.classList.add('dim'); sls.forEach((s, k) => { const on = k === i; s.classList.toggle('on', on); s.style.transform = on ? `translate(${s.dataset.dx}px,${s.dataset.dy}px)` : ''; }); labs.forEach((l, k) => l.classList.toggle('on', k === i)); rows.forEach(r => r.classList.toggle('on', r.dataset.pl === p.key));
    hdc.innerHTML = `<b style="color:${tone(p.score)}">${p.score ?? '—'}</b><span class="hdg ${toneOf(p.score)}">${p.score != null ? gradeOf(p.score) : '—'}</span><small>${esc(p.name)}</small>`; popC(); if (sum) sum.innerHTML = `<b style="color:${tone(p.score)}">${esc(p.name)} ${p.score ?? '—'}</b> · <span class="hsp">${pillarPts(p).toFixed(1)} of ${p.weight} points</span><span class="hsd">${esc(p.what || '')}</span>`; };
  const clear = () => { svg.classList.remove('dim'); sls.forEach(s => { s.classList.remove('on'); s.style.transform = ''; }); labs.forEach(l => l.classList.remove('on')); rows.forEach(r => r.classList.remove('on')); rest(); };
  sls.forEach((s, i) => { s.addEventListener('mousedown', e => e.preventDefault()); s.addEventListener('mouseenter', () => pick(i)); s.addEventListener('mouseleave', clear); s.addEventListener('focus', () => pick(i)); s.addEventListener('blur', clear);
    s.addEventListener('click', e => { e.stopPropagation(); if (s.classList.contains('on') || !matchMedia('(hover: none)').matches) { const r = rows.find(x => x.dataset.pl === s.dataset.pk); if (r) r.click(); } else pick(i); }); }); // touch: first tap reads the slice, second tap opens it
  rows.forEach(r => { const i = rep.pillars.findIndex(p => p.key === r.dataset.pl); r.addEventListener('mouseenter', () => pick(i)); r.addEventListener('mouseleave', clear); });
  document.addEventListener('pointerdown', function off(e) { if (!svg.isConnected) return document.removeEventListener('pointerdown', off); if (!e.target.closest('.hdwrap, .anpt')) clear(); });
  if (anSeen[wrap.dataset.key]) return; anSeen[wrap.dataset.key] = true;
  const target = rep.score, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, draw = k => sls.forEach((s, j) => { const kk = Math.min(1, Math.max(0, k * 1.25 - j * 0.05)), e = 1 - Math.pow(1 - kk, 3), ri = HS.RI, r = ri + (+s.dataset.tgt - ri) * e; s.querySelector('.hs-fill').setAttribute('d', hsPath(ri, Math.max(ri + 1, r), +s.dataset.s, +s.dataset.e)); });
  if (reduce) { draw(1); num.textContent = target; if (pts) pts.textContent = target; return; }
  const t0 = performance.now(), tick = now => { const k = Math.min(1, (now - t0) / 1100), v = Math.round(target * (1 - Math.pow(1 - k, 3))), n = $('#hdNum'), q = $('#hdPts'); draw(k); if (n && n.closest('.hdwrap')) n.textContent = v; if (q) q.textContent = v; if (k < 1) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
}

// ---------- Suggestions tab: what would raise the score, and a plain read on every holding ----------
// Point gains are estimates: the pillar row is re-scored on the same scale as the engine, then weighted like the real score.
function ideasOf(rep) {
  const P = Object.fromEntries(rep.pillars.map(p => [p.key, p])), c0 = rep.concentration, cards = rep.cards, eq = rep.equity, out = [], money = v => 'Rs ' + Math.round(v).toLocaleString('en-US');
  const gain = (pk, label, ns) => { const p = P[pk], r = p && p.rows.find(x => x.label === label); if (!r || r.score == null || p.score == null || ns == null) return 0; const n = p.rows.filter(x => x.score != null).length; return Math.max(0, (ns - r.score) / n * p.weight / 100); };
  const add = (sev, title, detail, pts, pk, picks) => out.push({ sev, title, detail, pts: +pts.toFixed(1), pk, picks: picks || [] });
  const held = new Set(cards.map(c => c.sym)), sectorsHeld = new Set(cards.map(c => c.sector));
  const pool = STOCKS.filter(s => s.p > 0 && !s.metal && s.kse && !held.has(s.s) && s.sec);
  const best = (f, n = 3) => { const seen = new Set(); return pool.filter(f).sort((a, b) => (b.mcap || 0) - (a.mcap || 0)).filter(s => !seen.has(s.sec) && seen.add(s.sec)).slice(0, n).map(s => s.s); };
  if (c0.top1 > 15 && cards[0]) { const c = cards[0], px = c.value / (c.qty || 1), amt = (c.weight - 15) / 100 * eq;
    add(c0.top1 > 25 ? 'high' : 'med', `Trim ${c.sym} toward 15%`, `${c.sym} is ${c.weight.toFixed(1)}% of equity. Bringing it to about 15% means selling roughly ${Math.max(1, Math.round(amt / px)).toLocaleString('en-US')} shares (${money(amt)}). Selling may trigger capital gains tax.`, gain('div', 'Largest position', interp(15, [[10, 100], [15, 85], [20, 65], [30, 40], [50, 10]])), 'div'); }
  if (c0.topSec > 35) add(c0.topSec > 50 ? 'high' : 'med', `Lower ${rep.secArr[0][0]} exposure`, `${rep.secArr[0][0]} is ${c0.topSec.toFixed(0)}% of equity. Moving it toward 35%, or growing the rest of the portfolio around it, lifts diversification.`, gain('div', 'Largest sector', interp(35, [[25, 100], [35, 80], [50, 50], [70, 20]])), 'div');
  const kseIx = kseSectorWeights();
  if (c0.nSec < 6) { const sorted = [...new Set(pool.filter(s => !sectorsHeld.has(s.sec)).map(s => s.sec))].sort((a, b) => (kseIx[b] || 0) - (kseIx[a] || 0)).slice(0, 3);
    add(c0.nSec < 3 ? 'high' : 'med', 'Add a stock from a sector you do not hold', `You hold ${c0.nSec} sector${c0.nSec === 1 ? '' : 's'}. Large KSE-100 sectors you have none of: ${sorted.join(', ') || 'none'}. The largest company in each is shown below with its score.`, gain('div', 'Sectors held', interp(c0.nSec + 1, [[1, 5], [2, 30], [4, 60], [6, 85], [8, 100]])), 'div', best(s => sorted.includes(s.sec), 3)); }
  // A sector you already hold can still be a big gap against the index — this is separate from "sectors you have none of" above,
  // and from the Allocation tab's own overweight/underweight bars: those list every sector, this surfaces the single biggest
  // underweight as an actual suggestion (worth doing something about), capped to the three largest in case several qualify.
  { const mineSec = Object.fromEntries(rep.secArr), under = [...new Set([...sectorsHeld])].map(sec => ({ sec, gap: (kseIx[sec] || 0) - (mineSec[sec] || 0) })).filter(x => x.gap > 10).sort((a, b) => b.gap - a.gap).slice(0, 2);
    under.forEach(({ sec, gap }) => add(gap > 20 ? 'med' : 'low', `${sec.charAt(0) + sec.slice(1).toLowerCase()} is a big gap against the KSE-100`, `You hold ${(mineSec[sec] || 0).toFixed(1)}% here against ${(kseIx[sec] || 0).toFixed(1)}% of the index — ${gap.toFixed(0)} points underweight. Not necessarily wrong, but worth a deliberate decision rather than an accident of which stocks you happened to buy.`, 0.3, 'div', best(s => s.sec === sec, 3))); }
  if (c0.effN < 6 && cards.length < 8) add('low', 'Spread across more names', `Your money behaves like ${c0.effN.toFixed(1)} equal-sized stocks. Eight or more reasonably sized positions score fully.`, gain('div', 'Effective number of stocks', interp(c0.effN + 1.5, [[1, 5], [3, 35], [5, 60], [8, 85], [12, 100]])), 'div');
  const pr = rep.risk.pairs && rep.risk.pairs[0]; if (pr && pr[2] > 0.75) add('low', `${pr[0]} and ${pr[1]} move almost together`, `Their daily returns correlate at ${pr[2].toFixed(2)}, so holding both adds less protection than it seems. Consider keeping the stronger one or pairing with a different sector.`, gain('risk', 'Average correlation', rep.risk.avgCorr != null ? interp(Math.max(0.1, rep.risk.avgCorr - 0.1), [[0.1, 95], [0.3, 80], [0.5, 60], [0.7, 35], [0.9, 10]]) : null), 'risk');
  cards.filter(c => c.riskShare != null && c.riskShare > 20 && c.riskShare > 1.6 * c.weight).slice(0, 2).forEach(c => add('med', `${c.sym} carries more risk than its size`, `${c.weight.toFixed(0)}% of capital but ${c.riskShare.toFixed(0)}% of the portfolio's risk. Trimming it, or adding steadier names, lowers volatility.`, 0.5, 'risk'));
  const nq = P.qual.rows.filter(r => r.score != null).length || 1;
  cards.filter(c => c.score != null && c.score < 45).sort((a, b) => a.score - b.score).slice(0, 3).forEach(c => add(c.score < 40 ? 'med' : 'low', `Review ${c.sym} (score ${c.score})`, `${c.verdict}. Weakest areas: ${STOCK_PILLARS.filter(([k]) => c.subs[k] != null).sort((a, b) => c.subs[a[0]] - c.subs[b[0]]).slice(0, 2).map(([k, n]) => `${n.toLowerCase()} ${c.subs[k]}`).join(', ')}. Decide whether to hold, trim or swap it for a higher-scoring stock in the same sector.`, Math.max(0, (55 - c.score) * c.weight / 100 / nq * P.qual.weight / 100), 'qual', best(s => s.sec === c.sector, 2)));
  if (rep.yld != null && rep.yld < 4) add('low', 'Raise dividend income', `Portfolio yield is ${rep.yld.toFixed(2)}%. Reaching about 5.5% scores 80 or more. Large KSE-100 dividend payers you do not hold are shown below.`, gain('inc', 'Portfolio dividend yield', interp(rep.yld + 1.5, [[0, 15], [2, 40], [4, 62], [6, 80], [9, 95]])), 'inc', pool.filter(s => s.dy >= 6).sort((a, b) => (b.mcap || 0) - (a.mcap || 0)).slice(0, 3).map(s => s.s));
  cards.filter(c => c.exitDays != null && c.exitDays > 10 && c.weight > 3).slice(0, 2).forEach(c => add('low', `${c.sym} is slow to sell`, `About ${c.exitDays.toFixed(0)} days at 10% of normal volume. A smaller position, or selling in steps, keeps you flexible.`, 0.4, 'liq'));
  if (rep.cashPct < 2 && rep.total > 0) { const need = 0.05 * rep.total - rep.cash; add('low', 'Keep a cash buffer of about 5%', `Cash is ${rep.cashPct.toFixed(1)}% of the account. Holding roughly ${money(need)} back leaves room to buy dips or cover withdrawals.`, gain('cash', 'Cash share of account', 90), 'cash'); }
  if (rep.cashPct > 30) add('low', 'Put idle cash to work', `Cash is ${rep.cashPct.toFixed(0)}% of the account. Spreading part of it across new positions, or keeping it as a deliberate reserve, both raise the score.`, gain('cash', 'Cash share of account', 90), 'cash');
  if (rep.risk.beta != null && rep.risk.beta > 1.3) add('med', 'Reduce market sensitivity', `Beta is ${rep.risk.beta.toFixed(2)}: a 10% KSE-100 fall would cost about ${(rep.risk.beta * 10).toFixed(0)}%. Lower-beta, defensive names bring it toward 1.`, gain('risk', 'Beta to KSE-100', interp(1.1, [[0.4, 90], [0.8, 80], [1.0, 72], [1.3, 52], [1.8, 28], [2.5, 10]])), 'risk');
  const rank = { high: 0, med: 1, low: 2 }; out.sort((a, b) => b.pts - a.pts || rank[a.sev] - rank[b.sev]); return out;
}
function holdingCalls(rep) {
  const rank = { trim: 0, review: 1, add: 2, hold: 3 };
  const mine = Object.fromEntries(rep.secArr), ix = kseSectorWeights(); // so "Room to add" never fights the Allocation tab: a stock can score well and still not be a good place to add more money if its whole sector is already a big overweight
  return rep.cards.map(c => { const s = c.subs, why = [], r1 = c.metrics.ret1y; let tag = 'hold', label = 'Hold';
    const secGap = (mine[c.sector] || 0) - (ix[c.sector] || 0), secOverweight = secGap > 10;
    const trim = c.weight > 20 || (c.riskShare != null && c.riskShare > 15 && c.riskShare > 1.6 * c.weight), review = c.score != null && (c.score < 40 || (r1 != null && r1 < -25 && c.score < 50)), add = c.score != null && c.score >= 70 && c.weight < 8 && !(c.riskShare != null && c.riskShare > 1.3 * c.weight) && !secOverweight;
    if (trim) { tag = 'trim'; label = 'Consider trimming'; } else if (review) { tag = 'review'; label = 'Review'; } else if (add) { tag = 'add'; label = 'Room to add'; }
    if (c.weight > 20) why.push(`${c.weight.toFixed(0)}% of equity is a lot in one stock`); if (c.riskShare != null && c.riskShare > 1.6 * c.weight && c.riskShare > 15) why.push(`drives ${c.riskShare.toFixed(0)}% of risk from ${c.weight.toFixed(0)}% of capital`);
    if (s.val != null && s.val < 35) why.push(`valuation looks stretched${c.pe != null ? ' (P/E ' + c.pe.toFixed(1) + ')' : ''}`); if (s.val != null && s.val >= 75) why.push('valuation is attractive against its sector');
    if (s.qual != null && s.qual < 35) why.push('earnings are weak or inconsistent'); if (s.qual != null && s.qual >= 75) why.push('earnings are strong and steady');
    if (s.mom != null && s.mom < 35) why.push('price trend is weak'); if (s.mom != null && s.mom >= 75) why.push('price trend is strong');
    if (s.inc != null && s.inc >= 75 && c.dy != null) why.push(`pays a good dividend (${c.dy.toFixed(1)}%)`); if (s.liq != null && s.liq < 35) why.push('thinly traded, slow to sell');
    if (secOverweight && tag !== 'trim') why.push(`${c.sector.charAt(0) + c.sector.slice(1).toLowerCase()} is already ${secGap.toFixed(0)} pts overweight vs the KSE-100`);
    if (!why.length) why.push('nothing stands out either way');
    return { c, tag, label, why: why.slice(0, 3) }; }).sort((a, b) => rank[a.tag] - rank[b.tag] || b.c.weight - a.c.weight);
}
function suggestionsTab(rep) {
  const ideas = ideasOf(rep), calls = holdingCalls(rep), top = ideas.slice(0, 4), tot = Math.min(100 - rep.score, top.reduce((a, i) => a + i.pts, 0)), ico = { high: '▲', med: '!', low: '•' };
  setTimeout(() => { if (typeof fillWatchScores === 'function') fillWatchScores(); });
  const pick = i => i.picks.length ? `<div class="idpicks">${i.picks.map(sym => { const s = STOCKS.find(x => x.s === sym); return `<span class="idpick"><a href="#/stock/${encodeURIComponent(sym)}">${avatar(sym)}<b>${esc(sym)}</b><small>${esc(s && s.sec || '')}</small></a><button type="button" class="wsc" data-wscore="${esc(sym)}"><span class="schip mut">…</span></button></span>`; }).join('')}</div>` : '';
  const dim = k => { const p = rep.pillars.find(x => x.key === k); return p ? p.name : ''; };
  return `<div class="card idhead"><div><b style="font-size:15px">How to raise your ${rep.score} points</b><div class="lbl">${top.length ? `Doing the top ${top.length} below could add roughly <b class="up">+${tot.toFixed(1)} points</b> (to about ${Math.round(rep.score + tot)}).` : 'Nothing material to fix. Your score is already close to the ceiling for this set of holdings.'}</div></div></div>
    ${ideas.length ? `<div class="idlist">${ideas.map(i => `<div class="card idcard ${i.sev}"><div class="idtop"><i class="idsev ${i.sev}">${ico[i.sev]}</i><b>${esc(i.title)}</b><span class="idpts">${i.pts > 0 ? '+' + i.pts.toFixed(1) + ' pts' : (i.pk === 'risk' ? 'lower risk' : 'worth a look')}</span></div><p>${esc(i.detail)}</p><div class="idfoot"><span class="badge">${esc(dim(i.pk))}</span></div>${pick(i)}</div>`).join('')}</div>` : ''}
    <div class="card tcard" style="margin-top:12px"><div class="row wrap" style="padding:14px 16px 4px"><b style="font-size:15px">Your holdings at a glance</b></div>
      <div class="hcalls">${calls.map(x => `<a class="hcall ${x.tag}" href="#/stock/${encodeURIComponent(x.c.sym)}"><span class="symcell">${avatar(x.c.sym)}<span><b>${esc(x.c.sym)}</b><small>${x.c.weight.toFixed(1)}% · score ${x.c.score ?? '—'}</small></span></span><span class="hc-w">${x.why.map(w => `<span>${esc(w)}</span>`).join('')}</span><em class="hc-t ${x.tag}">${x.label}</em></a>`).join('')}</div></div>`;
}

// ---------- stock scorecard: header with an animated score ring, then one modern card per pillar (icon, bar, every evidence row shown) ----------
const scTone = s => s == null ? 'mut' : s >= 70 ? 'up' : s >= 50 ? 'warn' : 'dn', scDot = t => t === 'good' ? 'up' : t === 'bad' ? 'dn' : 'mut';
// small stroke icons, one per pillar — same stroke-width/rounding as the rest of the app's iconography
const SCP_ICO = {
  val: '<path d="M12 2 2 12l10 10 10-10Z"/><circle cx="12" cy="12" r="2.4"/>',
  qual: '<path d="M12 2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 14.4 7.2 16.9l.9-5.4L4.2 7.7l5.4-.8Z"/>',
  mom: '<path d="M3 17l6-6 4 4 8-9"/><path d="M15 6h6v6"/>',
  risk: '<path d="M12 3l7 3v6c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6Z"/>',
  inc: '<circle cx="12" cy="12" r="9"/><path d="M9.5 8.5h2.2a1.8 1.8 0 1 1 0 3.6H9.8m0 0H12m-2.2 0a1.8 1.8 0 1 0 0 3.6h2.2M10.6 7v10"/>',
};
const scIco = k => `<svg class="scpc-ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SCP_ICO[k] || ''}</svg>`;
function scPillarCards(c) {
  return STOCK_PILLARS.map(([k, name, w, what], i) => { const sc = c.subs[k], rows = c.why.filter(x => x.k === k); if (sc == null && !rows.length) return '';
    return `<div class="scpc ${scTone(sc)}" style="--d:${i * 70}ms"><div class="scpc-top"><span class="scpc-icwrap">${scIco(k)}</span><div class="scpc-id"><b>${esc(name)}</b><small>${w}% of the score</small></div><b class="scpc-s">${sc ?? '—'}</b></div>
      <div class="scpc-bar"><i data-w="${sc ?? 0}" style="width:0%"></i></div>
      <div class="scpc-what">${esc(what)}</div>
      ${rows.length ? `<div class="scpc-rows">${rows.map(x => `<div class="scr"><i class="scr-d ${scDot(x.tone)}"></i><span>${esc(x.label)}</span><b>${esc(x.text)}</b></div>`).join('')}</div>` : ''}</div>`; }).join('');
}
// Liquidity is shown here, separately from the STOCK_PILLARS cards above, because it is a fact about the SIZE of this
// position (h.qty), not about the stock — the same stock would show a different number for a bigger or smaller holding, so it
// is deliberately kept out of the 0-100 score that is meant to describe the stock itself.
const scLiquidity = c => { const r = c.why.find(w => w.k === 'liq'); if (!r) return '';
  return `<div class="scliq" style="--d:${STOCK_PILLARS.length * 70}ms"><div class="scliq-h"><span class="scpc-icwrap mut"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8"/></svg></span><div class="scpc-id"><b>${esc(r.label)}</b><small>depends on the size of this position — not part of the score above</small></div>${c.subs.liq != null ? `<b class="scpc-s ${scTone(c.subs.liq)}">${c.subs.liq}</b>` : ''}</div><div class="scr"><i class="scr-d ${scDot(r.tone)}"></i><b>${esc(r.text)}</b></div></div>`; };
// Disclosure of what this score is actually built on: a stock with a missing pillar (no balance sheet, no price history, ...) has that
// pillar's weight dropped and the rest renormalised — never filled in as 0 or as a favourable guess. m.coverage (scoreStock) is the
// share of the 100 possible weight-points that had real data; the missing pillar names are named here so it isn't just a bare number.
const scCoverage = c => { const missing = STOCK_PILLARS.filter(([k]) => !(c.isREIT && k === 'qual') && c.subs[k] == null).map(([, name]) => name), cov = c.metrics && c.metrics.coverage;
  return cov == null ? '' : `<div class="lbl scd-cov">Scored on ${Math.round(cov)}% of the usual inputs${missing.length ? ` — missing: ${missing.join(', ')}` : ''}.</div>`; };
const scBody = c => `<div class="scpl">${scPillarCards(c)}</div>${scLiquidity(c)}${scCoverage(c)}`;
function scoreDetailHtml(c) {
  return `<div class="scd ${scTone(c.score)}"><div class="scd-h">${avatar(c.sym, 'lg')}<div class="scd-id"><b>${esc(c.sym)}${c.shariah ? shBadge({ shariah: true }) : ''}</b><span>${esc(c.name || '')}</span><small>${esc(c.sector || '')}</small></div>
    <div class="scring ${scTone(c.score)}" style="--p:0" data-target="${c.score ?? 0}" role="img" aria-label="Score ${c.score ?? 'not available'} out of 100"><b data-num="0">0</b></div></div>
    <div class="scd-v"><span class="scd-g ${scTone(c.score)}">${c.grade}</span><span>${esc(c.verdict)}</span></div>
    <div class="scpl">${scPillarCards(c)}</div>${scLiquidity(c)}${scCoverage(c)}
    <a class="scd-link" href="#/stock/${encodeURIComponent(c.sym)}">Open ${esc(c.sym)} page ›</a></div>`;
}
// Draws the ring from 0 to its score and grows each pillar bar from 0 to its width, once, right after the sheet is inserted —
// same easing/RAF approach as the Portfolio Health sunburst (animateHealth) so the two scorecards feel like one design language.
function animateScoreDetail(root) {
  const ring = root.querySelector('.scring'), num = ring && ring.querySelector('b'); const bars = [...root.querySelectorAll('.scpc-bar i')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (ring) { const target = +ring.dataset.target || 0;
    if (reduce) { ring.style.setProperty('--p', target); if (num) num.textContent = target; }
    else { const t0 = performance.now(); const tick = now => { const k = Math.min(1, (now - t0) / 900), e = 1 - Math.pow(1 - k, 3), v = Math.round(target * e); ring.style.setProperty('--p', (target * e).toFixed(1)); if (num) num.textContent = v; if (k < 1) requestAnimationFrame(tick); }; requestAnimationFrame(tick); } }
  bars.forEach(b => { const w = +b.dataset.w || 0; requestAnimationFrame(() => requestAnimationFrame(() => { b.style.width = w + '%'; })); });
}

// Holdings tab > Export CSV: the table as a spreadsheet file
document.addEventListener('click', e => { if (!e.target.closest('[data-hexp]')) return; e.preventDefault(); const rp = window.__anRep; if (!rp || !rp.cards) return;
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"', head = ['Symbol', 'Company', 'Sector', 'Score', 'Grade', 'Weight %', '1Y return %', 'P/E', 'Dividend yield %', 'Risk share %'];
  const lines = [head.map(q).join(',')].concat(rp.cards.map(c => [c.sym, c.name, c.sector, c.score, c.grade, c.weight != null ? c.weight.toFixed(2) : '', c.metrics && c.metrics.ret1y != null ? c.metrics.ret1y.toFixed(2) : '', c.pe != null ? c.pe.toFixed(2) : '', c.dy != null ? c.dy.toFixed(2) : '', c.riskShare != null ? c.riskShare.toFixed(2) : ''].map(q).join(',')));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })); a.download = 'zarfolio-holdings-analysis-' + new Date().toISOString().slice(0, 10) + '.csv'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); });

// ---------- Monthly returns: highlights, a bar chart with the KSE-100 marked on every month, and a read-out that follows hover / tap ----------
const mrName = (k, long) => new Date(k + '-01T00:00').toLocaleDateString('en-GB', long ? { month: 'long', year: 'numeric' } : { month: 'short' });
const mrSg = (v, d = 1) => (v < 0 ? '−' : '+') + Math.abs(v).toFixed(d) + '%';
// ---------- Yearly heat map: one row per year, one column per month, a full-year column, cells coloured from loss (red) through zero to gain (green) ----------
let hmMode = 'you';
const HM_M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function hmGrid(p, mode) {
  const you = new Map(p.all), ks = p.kseAll || {}, val = k => mode === 'kse' ? ks[k] : mode === 'diff' ? (you.has(k) && ks[k] != null ? you.get(k) - ks[k] : null) : you.get(k);
  const keys = [...you.keys()].sort(), y0 = +keys[0].slice(0, 4), y1 = +keys.at(-1).slice(0, 4), now = new Date(), cur = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  const cell = (v, title) => { if (v == null) return '<td class="hmc none">—</td>'; const a = Math.min(1, Math.abs(v) / 8), t = Math.abs(v) < 0.15 ? '' : `background:color-mix(in srgb,var(--${v > 0 ? 'up' : 'dn'}) ${Math.round(10 + 50 * a)}%,var(--card))`; return `<td class="hmc" style="${t}" title="${title}">${mrSg(v)}</td>`; };
  let rows = '';
  for (let y = y1; y >= y0; y--) { let comp = 1, cy = 1, ck = 1, any = false, tds = '';
    for (let m = 1; m <= 12; m++) { const k = y + '-' + String(m).padStart(2, '0'), v = k > cur ? null : val(k); if (v != null) { comp *= 1 + v / 100; any = true; } if (mode === 'diff' && k <= cur) { const a = you.get(k), b = ks[k]; if (a != null && b != null) { cy *= 1 + a / 100; ck *= 1 + b / 100; } } tds += cell(v, HM_M[m - 1] + ' ' + y + ': ' + (v == null ? 'no data' : mrSg(v, 2))); }
    const yr = !any ? null : mode === 'diff' ? (cy - ck) * 100 : (comp - 1) * 100; rows += `<tr><th scope="row">${y}</th>${yr == null ? '<td class="hmc none yr">—</td>' : `<td class="hmc yr ${yr >= 0 ? 'up' : 'dn'}">${mrSg(yr)}</td>`}${tds}</tr>`; }
  return `<table class="hmt"><thead><tr><th></th><th class="yr">Year</th>${HM_M.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
}
function mrHeat(p) {
  const chips = [['you', 'You'], ['kse', 'KSE-100'], ['diff', 'You vs KSE-100']].filter(c => c[0] === 'you' || p.kseAll).map(([k, l]) => `<button type="button" data-hm="${k}" class="${k === hmMode ? 'on' : ''}">${l}</button>`).join('');
  window.__hmData = p;
  return `<div class="card hmcard"><div class="hmhead">${anHead('Yearly heat map', 'every month of every year at a glance: green gained, red lost, darker is bigger')}<div class="seg hmseg" role="group" aria-label="Show">${chips}</div></div><div class="hmscroll" id="hmBox">${hmGrid(p, hmMode)}</div><div class="hmkey"><span>−8% or worse</span><i class="k1"></i><i class="k2"></i><i class="k3"></i><i class="k4"></i><i class="k5"></i><span>+8% or better</span><em>Year = months compounded. A dash means no data.</em></div></div>`;
}
document.addEventListener('click', e => { const b = e.target.closest('.hmseg [data-hm]'); if (!b) return; const p = window.__hmData; if (!p) return; hmMode = b.dataset.hm; document.querySelectorAll('.hmseg [data-hm]').forEach(x => x.classList.toggle('on', x === b)); const box = document.getElementById('hmBox'); if (box) box.innerHTML = hmGrid(p, hmMode); });
