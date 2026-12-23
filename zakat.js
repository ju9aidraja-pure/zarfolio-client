// Zakat & purification page with a calculator. An estimate to help you work out the figure; scholars differ on shares, so check with yours.
// Loaded before app.js; uses app.js helpers (S, stats, holdings, fmt, dstr, esc, save, today, getPf) at call time.

const NISAB_SILVER_G = 612.36, NISAB_GOLD_G = 87.48; // 52.5 tola of silver, 7.5 tola of gold
const ZK_DEFAULT = { sel: null, method: 'trading', pct: 30, cash: true, bank: 0, gold: 0, silver: 0, recv: 0, other: 0, debts: 0, paid: 0, basis: 'silver', pxSilver: 0, pxGold: 0, pur: 5 };
// There's no "archived"/"test" flag on a portfolio anywhere in this app's data model — only a name. Scratch portfolios people
// use for trying things out are typically named exactly "test" (case-insensitive), so that's the one heuristic applied here;
// it deliberately does not match a real portfolio that merely contains "test" in a longer name.
const zkPortfolios = () => S.portfolios.filter(p => p.name.trim().toLowerCase() !== 'test');
// ctx is the portfolio id when this calculator is opened as a portfolio's own Zakat tab, or undefined for the standalone,
// portfolio-agnostic page under Settings. The selection is one shared, saved list (so edits here are what the calculation
// reads), but opening it from a DIFFERENT portfolio than last time must re-point that selection at the new one, or it
// silently keeps showing whichever portfolio(s) were last ticked — not the one you just navigated from.
let zkLastCtx;
const zk = ctx => { const c = S.zakatCalc = S.zakatCalc || {}; for (const k in ZK_DEFAULT) if (!(k in c)) c[k] = ZK_DEFAULT[k];
  const okIds = new Set(zkPortfolios().map(p => p.id));
  // re-filter every time, not just when sel is first created — a selection saved before this fix (or a since-deleted
  // portfolio) can otherwise keep a "test"-named or gone portfolio's id around indefinitely.
  c.sel = Array.isArray(c.sel) ? c.sel.filter(id => okIds.has(id)) : [...okIds];
  if (ctx !== undefined && ctx !== zkLastCtx) { c.sel = okIds.has(ctx) ? [ctx] : [...okIds]; zkLastCtx = ctx; }
  return c; };
const zkNum = v => { const n = parseFloat(v); return isNaN(n) || n < 0 ? 0 : n; };

const zkLiveHint = k => { const x = STOCKS.find(y => y.s === k); return x && x.p > 0 ? 'Leave blank to use today\'s live rate: Rs ' + num(Math.round(x.p)) + ' per gram. Type a price to override it.' : 'Live rates are not available right now: enter today\'s price'; };
function zakatEstimate() {
  const c = zk(), pfs = S.portfolios.filter(p => c.sel.includes(p.id)), rows = pfs.map(p => { const st = stats(p), metals = st.hs.filter(h => h.st.metal).reduce((a, h) => a + h.value, 0); return { name: p.name, equity: st.value - metals, metals, cash: Math.max(0, p.cash) }; }); // gold and silver held in a portfolio are counted at full value, never at the share-treatment percentage
  const metalsVal = rows.reduce((s, r) => s + r.metals, 0), live = k => { const x = STOCKS.find(y => y.s === k); return x && x.p > 0 ? x.p : 0; };
  const equity = rows.reduce((s, r) => s + r.equity, 0), cashPf = c.cash ? rows.reduce((s, r) => s + r.cash, 0) : 0, shares = c.method === 'trading' ? equity : equity * zkNum(c.pct) / 100;
  const items = [['Shares (' + (c.method === 'trading' ? 'full market value' : zkNum(c.pct) + '% of ' + fmt(equity)) + ')', shares], ['Cash in your portfolios', cashPf], ['Gold and silver in your portfolios', metalsVal], ['Bank and cash elsewhere', zkNum(c.bank)], ['Gold', zkNum(c.gold)], ['Silver', zkNum(c.silver)], ['Money owed to you', zkNum(c.recv)], ['Other zakatable assets', zkNum(c.other)]];
  const gross = items.reduce((s, i) => s + i[1], 0), debts = zkNum(c.debts), net = Math.max(0, gross - debts), px = c.basis === 'silver' ? (zkNum(c.pxSilver) || live('SILVER')) : (zkNum(c.pxGold) || live('GOLD')), nisab = px > 0 ? px * (c.basis === 'silver' ? NISAB_SILVER_G : NISAB_GOLD_G) : null;
  const applies = nisab == null ? null : net >= nisab, due = applies === false ? 0 : net * 0.025, left = Math.max(0, due - zkNum(c.paid));
  // the same gold/silver can get counted twice: once automatically from a selected portfolio's own holdings (metalsVal), and
  // again if its value is ALSO typed into the manual Gold/Silver fields below (meant for metal held outside any portfolio).
  const metalDouble = metalsVal > 0 && (zkNum(c.gold) > 0 || zkNum(c.silver) > 0);
  return { c, rows, equity, shares, cashPf, items, gross, debts, net, nisab, applies, due, left, metalDouble };
}

function zkResult(e) {
  const status = e.applies == null ? ['mut', 'Enter a silver or gold price to check the nisab. Until then this shows 2.5% of everything counted.'] : e.applies ? ['up', 'Your zakatable wealth is above the nisab, so zakat is due on your zakat date.'] : ['dn', 'Your zakatable wealth is below the nisab, so no zakat is due.'];
  return `<div class="zkres"><div class="lbl">Zakat due (2.5%)</div><div class="zkbig">${fmt(e.due)}</div>${e.c.paid > 0 ? `<div class="lbl">after ${fmt(zkNum(e.c.paid))} already paid or deducted: <b>${fmt(e.left)}</b> still to pay</div>` : ''}
    <div class="zkstat ${status[0]}">${status[1]}</div>
    ${e.metalDouble ? '<div class="zkstat mut">A selected portfolio already holds gold or silver, and the manual Gold/Silver fields below are also filled in — if that\'s the same metal, it is being counted twice. Use the manual fields only for gold or silver held outside any portfolio.</div>' : ''}
    <div class="zkbrk">${e.items.filter(i => i[1] > 0).map(i => `<div class="rcl"><span>${esc(i[0])}</span><i></i><b>${fmt(i[1])}</b></div>`).join('') || '<div class="lbl">Nothing counted yet.</div>'}
      ${e.debts > 0 ? `<div class="rcl"><span>Less debts due now</span><i></i><b>−${fmt(e.debts)}</b></div>` : ''}
      <div class="rcl tot"><span>Zakatable wealth</span><i></i><b>${fmt(e.net)}</b></div>
      <div class="rcl"><span>Nisab (${e.c.basis === 'silver' ? '52.5 tola of silver' : '7.5 tola of gold'})</span><i></i><b>${e.nisab == null ? 'enter a price' : fmt(e.nisab)}</b></div></div></div>`;
}

function purification() {
  const c = zk(), lastDate = S.zakat.lastDate, by = {};
  // a dividend belongs to this zakat year when it is dated after the last zakat date; imported ones carry only a note such as "Since 18 Feb 2026"
  const thisYear = d => d.date ? d.date >= lastDate : /^since/i.test(String(d.note || ""));
  S.portfolios.filter(p => c.sel.includes(p.id)).forEach(p => p.dividends.forEach(d => { if (d.amount > 0 && thisYear(d)) by[d.sym] = (by[d.sym] || 0) + d.amount; }));
  const rows = Object.entries(by).sort((x, y) => y[1] - x[1]), gross = rows.reduce((s, r) => s + r[1], 0), rate = zkNum(c.pur) / 100;
  return { rows, gross, rate, amount: gross * rate };
}
const zkPurHtml = p => `<div class="grid g3"><div class="card"><div class="lbl">Dividends this zakat year</div><div class="val">${fmt(p.gross)}</div></div><div class="card"><div class="lbl">Purification (${(p.rate * 100).toFixed(1)}%)</div><div class="val">${fmt(p.amount)}</div></div></div>
  ${p.rows.length ? `<div class="scroll" style="margin-top:8px"><table><tr><th>Stock</th><th>Dividends</th><th>To give away</th></tr>${p.rows.map(r => `<tr><td>${esc(r[0])}</td><td>${fmt(r[1])}</td><td>${fmt(r[1] * p.rate)}</td></tr>`).join('')}</table></div>` : '<div class="empty">No dividends recorded since your last zakat date.</div>'}`;

function viewZakat(bare, pfId) {
  const c = zk(pfId), z = S.zakat, e = zakatEstimate(), days = Math.round((Date.parse(z.nextDate + 'T00:00') - Date.parse(today() + 'T00:00')) / 864e5);
  setTimeout(bindZakat);
  const field = (k, label, hint) => `<label class="lbl">${label}<input type="number" min="0" step="any" inputmode="decimal" data-zk="${k}" value="${c[k] || ''}" placeholder="0">${hint ? `<small>${hint}</small>` : ''}</label>`;
  return `${bare ? '' : '<a href="#/settings" class="sub">← Settings</a><h1>Zakat &amp; Purification</h1>'}<div class="sub">Work out your zakat on shares, cash, gold and other wealth. This is an estimate to help you; scholars differ on shares, so confirm with yours.</div>
  <div class="grid g3" style="margin-top:12px"><div class="card"><div class="lbl">Next zakat date</div><div class="val">${esc(z.next)}</div><div class="lbl">${dstr(z.nextDate)} · ${days > 0 ? 'in ' + days + ' days' : days === 0 ? 'today' : Math.abs(days) + ' days ago'}</div></div>
    <div class="card"><div class="lbl">Last zakat date</div><div class="val">${esc(z.last)}</div><div class="lbl">${dstr(z.lastDate)}</div></div>
    <div class="card"><div class="lbl">Last year (imported)</div><div class="val">${fmt(z.value * 0.025).replace('.00', '')}</div><div class="lbl">on shares worth ${fmt(z.value).replace('.00', '')}</div></div></div>
  <div class="card" style="margin-top:12px"><b>Zakat calculator</b> <span class="lbl">· uses today's prices; check again on your zakat date</span>
    <div class="zkgrid"><div class="zkin">
      <div class="lbl" style="margin-top:10px">Portfolios to include</div><div class="pill" role="group" aria-label="Portfolios to include">${zkPortfolios().map(p => `<button type="button" data-zksel="${p.id}" class="${c.sel.includes(p.id) ? 'on' : ''}" aria-pressed="${c.sel.includes(p.id)}">${esc(p.name)} <span class="lbl">${fmt(stats(p).value).replace('.00', '')}</span></button>`).join('')}</div>
      <div class="lbl" style="margin-top:12px">How are your shares treated?</div><div class="pill" role="group" aria-label="Share treatment"><button type="button" data-zkm="trading" class="${c.method === 'trading' ? 'on' : ''}">Trading: full market value</button><button type="button" data-zkm="longterm" class="${c.method === 'longterm' ? 'on' : ''}">Long-term: share of company assets</button></div>
      <div id="zkpct" class="${c.method === 'longterm' ? '' : 'hidden'}">${field('pct', 'Zakatable portion of share value (%)', 'Many scholars use about 25 to 35% of the share price, the part backed by liquid assets. Use the figure your scholar gives you.')}</div>
      <label class="zkchk"><input type="checkbox" data-zkc="cash" ${c.cash ? 'checked' : ''}> Count the cash balance of these portfolios</label>
      <div class="zkfields">${field('bank', 'Bank and cash elsewhere (Rs)')}${field('gold', 'Gold, current value (Rs)')}${field('silver', 'Silver, current value (Rs)')}${field('recv', 'Money owed to you (Rs)')}${field('other', 'Other zakatable assets (Rs)')}${field('debts', 'Debts due now (Rs)', 'Subtracted from the total')}${field('paid', 'Zakat already paid or deducted (Rs)', 'For example deducted by a bank')}</div>
      <div class="lbl" style="margin-top:12px">Nisab (the minimum wealth for zakat)</div><div class="pill" role="group" aria-label="Nisab basis"><button type="button" data-zkb="silver" class="${c.basis === 'silver' ? 'on' : ''}">Silver: 52.5 tola (612.36 g)</button><button type="button" data-zkb="gold" class="${c.basis === 'gold' ? 'on' : ''}">Gold: 7.5 tola (87.48 g)</button></div>
      <div class="zkfields">${c.basis === 'silver' ? field('pxSilver', 'Silver price per gram (Rs)', zkLiveHint('SILVER')) : field('pxGold', 'Gold (24k) price per gram (Rs)', zkLiveHint('GOLD'))}</div>
    </div><div id="zkOut">${zkResult(e)}</div></div>
    <div class="row wrap" style="gap:8px;margin-top:12px"><button class="sm ghost" id="zkPrint">Print or save as PDF</button><button class="sm ghost" id="zkReset">Reset the calculator</button></div></div>
  <h2>Dividend purification</h2><div class="lbl">Dividends received since ${dstr(z.lastDate)} from the portfolios selected above. Give away the share that came from non-halal income.</div>
  <div class="card" style="margin-top:8px"><label class="lbl" style="display:block;max-width:260px">Purification rate (%)<input type="number" min="0" max="100" step="0.1" data-zk="pur" value="${c.pur}"><small>5% is the commonly used maximum. Use the company's exact ratio if you know it.</small></label><div id="zkPur" style="margin-top:10px">${zkPurHtml(purification())}</div></div>
  <p class="lbl note" style="margin-top:12px">Zakat is 2.5% of wealth you have held for a lunar year that stays above the nisab. This calculator is not a religious ruling. Values depend on the trades, dividends and cash recorded in Zarfolio, so they are only as accurate as those records.</p>`;
}
function bindZakat() {
  const c = zk(), upd = () => { save(); const o = $('#zkOut'); if (o) o.innerHTML = zkResult(zakatEstimate()); const p = $('#zkPur'); if (p) p.innerHTML = zkPurHtml(purification()); };
  document.querySelectorAll('[data-zk]').forEach(i => i.oninput = () => { c[i.dataset.zk] = zkNum(i.value); upd(); });
  document.querySelectorAll('[data-zkc]').forEach(i => i.onchange = () => { c[i.dataset.zkc] = i.checked; upd(); });
  document.querySelectorAll('[data-zksel]').forEach(b => b.onclick = () => { const id = b.dataset.zksel; c.sel = c.sel.includes(id) ? c.sel.filter(x => x !== id) : [...c.sel, id]; save(); render(); });
  document.querySelectorAll('[data-zkm]').forEach(b => b.onclick = () => { c.method = b.dataset.zkm; save(); render(); });
  document.querySelectorAll('[data-zkb]').forEach(b => b.onclick = () => { c.basis = b.dataset.zkb; save(); render(); });
  const pr = $('#zkPrint'); if (pr) pr.onclick = () => window.print();
  const rs = $('#zkReset'); if (rs) rs.onclick = () => { S.zakatCalc = null; save(); render(); };
}
