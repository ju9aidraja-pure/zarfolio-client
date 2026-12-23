'use strict';
const KEY = 'zarfolio-v1', OLD_KEY = 'psx-tracker-v2'; // OLD_KEY: data saved before the rename is migrated on first load
const $ = (s, r = document) => r.querySelector(s);
const fmt = n => (n < 0 ? '−' : '') + 'Rs ' + Math.abs(Number(n)).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = n => Number(n).toLocaleString('en-PK', { maximumFractionDigits: 2 });
const pct = n => Math.abs(n).toFixed(2) + '%';
const cls = n => n >= 0 ? 'up' : 'dn';
const arrow = n => n >= 0 ? '▲' : '▼';
const chg = (a, p) => `<span class="${cls(a)}">${arrow(a)} ${fmt(Math.abs(a))} (${pct(p)})</span>`;
const uid = () => Math.random().toString(36).slice(2, 10);
const dstr = d => d ? new Date(d + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
const today = () => new Date().toISOString().slice(0, 10);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---- state ----
const STOCKS = STOCKS_DATA.map(([s, n, p, pc, sec, v]) => ({ s, n, p, pc, sec, v, kse: KSE100_SYMS.includes(s) }));
addMetalStocks(); // GOLD and SILVER, priced per gram of pure metal (metal-ui.js)
const seed = () => ({ home: 'ahl-main-old', watch: [], theme: 'teal', zakat: { ...ZAKAT },
  portfolios: JSON.parse(JSON.stringify(PORTFOLIOS_DATA)).map(p => ({ ...p, trades: p.trades.map(t => ({ id: uid(), ...t })), dividends: p.dividends.map(d => ({ id: uid(), ...d })) })) });
let S; try { S = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY) || 'null'); } catch (e) { S = null; }
S = S || seed();
if (typeof wlEnsure === 'function') wlEnsure();
if (!S.themeV2) { S.themeV2 = 1; if (!S.theme || S.theme === 'dark') S.theme = 'midnight'; }
if (!S.themeV3) { S.themeV3 = 1; if (!S.theme || S.theme === 'light' || S.theme === 'periwinkle') S.theme = 'teal'; else if (S.theme === 'dark') S.theme = 'tealdark'; } // the new Light and Dark are the defaults; the old plain light look is now called Classic
{ const t = new URLSearchParams(location.search).get('theme'); if (['classic', 'azure', 'midnight', 'teal', 'tealdark', 'auto'].includes(t)) S.theme = t; else if (t === 'light') S.theme = 'teal'; else if (t === 'dark') S.theme = 'tealdark'; } // ?theme=light opens that page in the chosen theme (handy for sharing links)
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } if (typeof cloudQueue === 'function') cloudQueue(); }; // cloudQueue (cloud.js) uploads the change when signed in
try { if (!localStorage.getItem(KEY)) save(); } catch (e) { } // first run under the Zarfolio name: copy migrated data to the new key
// Asset classes: only equities today. Gold and silver (tola / gram / ounce, PKR) will be added as their own classes with their own price source.
const ASSET_CLASSES = { EQUITY: { label: 'Stocks', unit: 'shares' } };
const assetOf = sym => isMetal(sym) ? 'METAL' : 'EQUITY';
const stock = sym => { const f = S.funds && S.funds[sym]; return STOCKS.find(x => x.s === sym) || (f ? { s: sym, n: f.name || sym, p: +f.nav || 0, pc: +f.nav || 0, sec: f.category || 'Other', fund: true, cashPct: +f.cashPct || 0, amc: f.amc || '' } : { s: sym, n: sym, p: 0, pc: 0, sec: 'Other' }); };
const getPf = id => S.portfolios.find(p => p.id === id);

// ---- calculations ----
const tradeCmp = (a, b) => a.date.localeCompare(b.date) || (a.type === b.type ? 0 : a.type === 'BUY' ? -1 : 1); // same day: buys before sells
const cashEffect = t => (t.type === 'BUY' ? -1 : 1) * t.qty * t.price - (t.fee || 0) - (t.cgt || 0); // cgt: capital gains tax withheld on a sale
// "All portfolios": a virtual portfolio that adds up the real ones (pf.parts). Never saved.
function combinedPf(ps = S.portfolios) {
  const sum = f => ps.reduce((a, p) => a + (f(p) || 0), 0);
  return { id: 'all', name: 'All portfolios', parts: ps, trades: ps.flatMap(p => p.trades), dividends: ps.flatMap(p => p.dividends), cashLog: ps.flatMap(p => p.cashLog || []),
    cash: sum(p => p.cash), deposits: sum(p => p.deposits), dayAdj: sum(p => p.dayAdj), fixed: {} };
}
// pf.costMethod: 'fifo' sells the oldest shares first (what NCCPL uses for capital gains tax); anything else is average cost. Gold and silver always use average cost.
const isFifo = pf => !!pf && pf.costMethod === 'fifo' && pf.kind !== 'metals';
const fifoTake = (lots, qty) => { let cost = 0, need = qty; while (need > 1e-9 && lots.length) { const l = lots[0], take = Math.min(l.qty, need), part = l.cost * (take / l.qty); cost += part; l.cost -= part; l.qty -= take; need -= take; if (l.qty <= 1e-9) lots.shift(); } return cost; };
// what the next `qty` shares of `sym` cost under the portfolio's method (for the profit shown on the sell receipt)
const saleCost = (pf, sym, qty) => { const fifo = isFifo(pf), lots = [], h = { qty: 0, cost: 0 }; [...pf.trades].sort(tradeCmp).filter(t => t.sym === sym).forEach(t => { if (t.type === 'BUY') { h.qty += t.qty; h.cost += t.qty * t.price + t.fee; if (fifo) lots.push({ qty: t.qty, cost: t.qty * t.price + t.fee }); } else { const avg = h.qty ? h.cost / h.qty : 0; if (fifo) fifoTake(lots, t.qty); h.cost -= avg * t.qty; h.qty -= t.qty; } }); return fifo ? fifoTake(lots, qty) : (h.qty ? h.cost / h.qty : 0) * qty; };
function holdings(pf) {
  const m = {}, fifo = isFifo(pf), lots = {};
  if (pf.parts) { pf.parts.forEach(p => holdings(p).forEach(h => { const x = m[h.sym] || (m[h.sym] = { sym: h.sym, qty: 0, cost: 0, realized: 0, trades: 0 }); x.qty += h.qty; x.cost += h.cost; x.realized += h.realized; x.trades += h.trades; }));
    return Object.values(m).map(h => { const st = stock(h.sym), value = h.qty * st.p; return { ...h, asset: assetOf(h.sym), st, avg: h.qty ? h.cost / h.qty : 0, value, day: h.qty * (st.p - st.pc), pnl: value - h.cost }; }); }
  [...pf.trades].sort(tradeCmp).forEach(t => {
    const h = m[t.sym] || (m[t.sym] = { sym: t.sym, qty: 0, cost: 0, realized: 0, trades: 0 });
    h.trades++;
    if (t.type === 'BUY') { h.qty += t.qty; h.cost += t.qty * t.price + t.fee; if (fifo) (lots[t.sym] = lots[t.sym] || []).push({ qty: t.qty, cost: t.qty * t.price + t.fee }); }
    else { const avg = h.qty ? h.cost / h.qty : 0, out = fifo ? fifoTake(lots[t.sym] || [], t.qty) : avg * t.qty; h.realized += t.pnl != null ? t.pnl : t.qty * t.price - t.fee - out; h.cost -= out; h.qty -= t.qty; }
  });
  return Object.values(m).map(h => {
    const st = stock(h.sym), value = h.qty * st.p;
    return { ...h, asset: assetOf(h.sym), st, avg: h.qty ? h.cost / h.qty : 0, value, day: h.qty * (st.p - st.pc), pnl: value - h.cost };
  });
}
function stats(pf) {
  if (pf.parts) { const subs = pf.parts.map(stats), sm = k => subs.reduce((a, s) => a + s[k], 0), all = holdings(pf), hs = all.filter(h => h.qty > 0), value = sm('value'), day = sm('day');
    return { hs, all, value, cost: sm('cost'), day, dayPct: value ? day / (value - day) * 100 : 0, pnl: sm('pnl'), pnlPct: sm('cost') ? sm('pnl') / sm('cost') * 100 : 0, realized: sm('realized'), divs: sm('divs'), fees: sm('fees'), taxes: sm('taxes') }; }
  const all = holdings(pf), hs = all.filter(h => h.qty > 0);
  const sum = k => hs.reduce((a, h) => a + h[k], 0);
  const value = sum('value'), cost = sum('cost'), day = sum('day') + (liveAt ? 0 : pf.dayAdj || 0), f = pf.fixed || {};
  return { hs, all, value, cost, day, dayPct: value ? day / (value - day) * 100 : 0, pnl: value - cost, pnlPct: cost ? (value - cost) / cost * 100 : 0,
    realized: all.reduce((a, h) => a + h.realized, 0) + (f.realized || 0), divs: pf.dividends.reduce((a, d) => a + d.amount, 0),
    fees: (f.fees != null ? f.fees : pf.trades.reduce((a, t) => a + t.fee, 0)) + cashSum(pf, 'FEE'), taxes: (f.taxes || 0) + pf.trades.reduce((a, t) => a + (t.cgt || 0), 0) + cashSum(pf, 'TAX') };
}
function series(total, days) {
  let v = total, out = [v], x = 7; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  for (let i = 1; i < days; i++) { v = v / (1 + (rnd() - 0.46) * 0.012); out.unshift(v); }
  return out;
}
function chart(data) {
  const w = 600, h = 200, mn = Math.min(...data), mx = Math.max(...data);
  const pts = data.map((v, i) => `${(i / (data.length - 1) * w).toFixed(1)},${(h - 10 - (v - mn) / (mx - mn || 1) * (h - 20)).toFixed(1)}`);
  const up = data.at(-1) >= data[0];
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline fill="none" stroke="${up ? '#2ecc71' : '#ff5d5d'}" stroke-width="2" points="${pts.join(' ')}"/></svg>`;
}
// cash ledger: rows are [type, symbol, date, amount, balance, note, id]. Entries made in the app are derived from live records; the imported ledger stays as it was.
// Changes to imported trades/dividends are recorded as Reconciliation rows so the ledger still adds up.
// Money in before money out, for same-day entries: a sale that funds a same-day purchase must credit cash before the
// purchase debits it, or the running balance shows a spurious dip that was never really there (Buy used to sort before Sell).
const LEDGER_ORDER = { 'CDC charges': 5, 'IPO refund': 5, 'Broker charge': 5, 'Capital Gains Tax': 5, 'CGT Refund': 5, Deposit: 0, Dividend: 1, Sell: 2, Bonus: 3, Split: 3, Buy: 4, 'Past deposit': 0, Withdrawal: 5, Reconciliation: 6 };
const isImported = pf => !!(pf.ledger || pf.id === 'ahl-main-old');
const cashDelta = c => c.kind === 'PAST' ? 0 : c.kind === 'WITHDRAW' || c.kind === 'FEE' || c.kind === 'TAX' ? -c.amount : c.amount; // effect on cash balance
const investedDelta = c => c.kind === 'FEE' || c.kind === 'TAX' ? 0 : c.kind === 'WITHDRAW' ? -c.amount : c.amount; // effect on the Invested total
const cashEntries = pf => (pf.cashLog || []).map(c => [c.label || (c.kind === 'PAST' ? 'Past deposit' : c.kind === 'WITHDRAW' ? 'Withdrawal' : c.kind === 'FEE' ? 'Broker charge' : c.kind === 'TAX' ? (c.amount < 0 ? 'CGT Refund' : 'Capital Gains Tax') : 'Deposit'), '', c.date, cashDelta(c), null, (c.kind === 'PAST' ? `Rs ${num(c.amount)} put in earlier and already in your cash balance: only raises Invested. ` : '') + (c.div ? 'Dividend money put back. ' : '') + (c.note || ''), 'c:' + c.id]);
const adjEntries = pf => (pf.adjLog || []).map(a => ['Reconciliation', '', a.date, a.amount, null, a.note || '', 'a:' + a.id]);
const logAdj = (pf, delta, note) => { if (isImported(pf) && Math.abs(delta) > 0.005) (pf.adjLog = pf.adjLog || []).push({ id: uid(), date: today(), amount: delta, note }); };
const tradeRow = t => [t.action === 'BONUS' ? 'Bonus' : t.action === 'SPLIT' ? 'Split' : t.ipo ? 'IPO' : t.type === 'BUY' ? 'Buy' : 'Sell', t.sym, t.date, cashEffect(t), null, t.reinvest ? 'Reinvested dividend money' : '', 't:' + t.id];
const divRow = d => ['Dividend', d.sym, d.date || '', d.amount, null, d.note || '', 'd:' + d.id];
function ledgerOf(pf) {
  const imported = isImported(pf), own = x => !imported || x.own;
  const all = [...pf.trades.filter(t => !t.opening && own(t)).map(tradeRow), ...pf.dividends.filter(d => own(d) && !d.bank).map(divRow), ...cashEntries(pf), ...adjEntries(pf)]
    .sort((x, y) => x[2].localeCompare(y[2]) || LEDGER_ORDER[x[0]] - LEDGER_ORDER[y[0]]);
  if (imported) { let bal = pf.cash; const top = all.reverse(); top.forEach(r => { r[4] = bal; bal -= r[3]; }); return [...top, ...importedRows(pf)]; }
  let bal = pf.cash - all.reduce((c, r) => c + r[3], 0); const opening = bal;
  all.forEach(r => { bal += r[3]; r[4] = bal; });
  if (Math.abs(opening) > 0.005) all.unshift(['Opening balance', '', all[0] ? all[0][2] : today(), opening, opening, '', null]);
  return all.reverse();
}

// ---- modal ----
function openForm(html, onSubmit, okLabel = 'Save') {
  $('#sheet').oninput = null; $('#sheet').onchange = null; // a previous form (the gold form sets these) must never keep reacting inside the next one
  $('#sheet').className = 'sheet';
  $('#sheet').innerHTML = html + `<div class="row"><button class="ghost" id="fcancel">Cancel</button><button id="ok">${okLabel}</button></div>`;
  $('#modal').classList.remove('hidden'); $("#fcancel").onclick = closeForm; if (typeof impFormHook === 'function') { try { impFormHook(); } catch (e) { } }
  $('#ok').onclick = async () => { const ok = $('#ok'); if (ok.dataset.busy) return; ok.dataset.busy = '1'; try { const f = n => $('#f_' + n)?.value; if ((await onSubmit(f)) !== false) { closeForm(); save(); render(); } } finally { delete ok.dataset.busy; } }; // onSubmit may be async: a confirmation popup can open in the middle of saving
}
const closeForm = () => { $('#modal').classList.add('hidden'); const sh = $('#sheet'); if (sh) { sh.oninput = null; sh.onchange = null; } };
const symOpts = () => STOCKS.filter(s => !s.metal).map(s => `<option>${s.s}</option>`).join('');
const withPreset = (sym, type) => { if (sym && $('#f_sym')) { if (![...$('#f_sym').options].some(o => o.value === sym)) $('#f_sym').add(new Option(sym, sym)); $('#f_sym').value = sym; } if (type && $('#f_type')) $('#f_type').value = type; if (sym && $('#f_price')) $('#f_price').value = stock(sym).p || ''; };
// ---- fees, tax estimate, trade / corporate-action forms ----
const FEE_DEFAULT = { comm: 0.15, minShare: 0.03, sst: 15, cdc: 0.005, cgt: 15 }; // broker commission % of value, sales tax % on commission, CDC Rs/share, CGT % (filer)
// profit on every sale before tax, replayed in date order at the running average cost (the same maths as the holdings); sales entered by hand or imported carry no stored profit
const pnlMap = pf => { const m = {}, h = {}, fifo = isFifo(pf), lots = {}; [...pf.trades].sort(tradeCmp).forEach(t => { const x = h[t.sym] || (h[t.sym] = { qty: 0, cost: 0 }); if (t.type === 'BUY') { x.qty += t.qty; x.cost += t.qty * t.price + t.fee; if (fifo) (lots[t.sym] = lots[t.sym] || []).push({ qty: t.qty, cost: t.qty * t.price + t.fee }); } else { const avg = x.qty ? x.cost / x.qty : 0, out = fifo ? fifoTake(lots[t.sym] || [], t.qty) : avg * t.qty; m[t.id] = t.pnl != null ? t.pnl : t.qty * t.price - t.fee - out; x.cost -= out; x.qty -= t.qty; } }); return m; };
const feeCfg = pf => ({ ...FEE_DEFAULT, ...(pf.feeCfg || {}) });
const estFee = (pf, qty, price) => { const c = feeCfg(pf), comm = Math.max(qty * price * c.comm / 100, qty * (c.minShare || 0)); return +(comm + comm * c.sst / 100 + qty * c.cdc).toFixed(2); };
const cashSum = (pf, kind) => (pf.cashLog || []).filter(c => c.kind === kind).reduce((a, c) => a + c.amount, 0); // charges (FEE) or capital gains tax (TAX) taken from cash
const cgtEst = pf => Math.max(0, Math.max(0, stats(pf).realized) * feeCfg(pf).cgt / 100 - cashSum(pf, 'TAX'));
const actTag = t => t.action === 'BONUS' ? 'BONUS' : t.action === 'SPLIT' ? 'SPLIT' : t.ipo ? 'IPO' : t.type;
const heldOn = (pf, sym, date, skipId) => [...pf.trades.filter(x => x.sym === sym && x.id !== skipId && x.date <= date)].sort(tradeCmp).reduce((q, x) => q + (x.type === 'BUY' ? x.qty : -x.qty), 0);

const feeForm = pf => { const c = feeCfg(pf);
  openForm(`<h2>Fee &amp; tax rates · ${esc(pf.name)}</h2><label class="lbl">Broker commission (% of trade value)<input id="f_comm" type="number" step="0.01" value="${c.comm}"></label>
  <label class="lbl">Minimum commission (Rs per share)<input id="f_min" type="number" step="0.001" value="${c.minShare ?? 0}"></label>
  <label class="lbl">Sales tax on commission (%)<input id="f_sst" type="number" step="0.01" value="${c.sst}"></label>
  <label class="lbl">CDC charge (Rs per share)<input id="f_cdc" type="number" step="0.001" value="${c.cdc}"></label>
  <label class="lbl">Capital gains tax on profit (%, used for the estimate)<input id="f_cgt" type="number" step="0.01" value="${c.cgt}"></label>
  <div class="lbl">Defaults are typical Pakistani broker rates, not your broker's exact ones. Check your contract note and adjust.</div>`,
  f => { const v = k => +f(k); if ([v('comm'), v('min'), v('sst'), v('cdc'), v('cgt')].some(x => !(x >= 0))) return false; pf.feeCfg = { comm: v('comm'), minShare: v('min'), sst: v('sst'), cdc: v('cdc'), cgt: v('cgt') }; }); };

const actionForm = (pf, sym) => { openForm(`<h2>Corporate action</h2><select id="f_kind"><option value="BONUS">Bonus shares (% of holding)</option><option value="SPLIT">Stock split (new shares per 1 old)</option></select><select id="f_sym">${symOpts()}</select>
  <input id="f_val" type="number" step="0.01" placeholder="Bonus % (e.g. 20) or split ratio (e.g. 2)"><input id="f_date" type="date" value="${today()}">
  <div id="f_hint" class="lbl"></div><div id="f_err" class="dn" role="alert" style="font-size:13px;min-height:1em"></div>
  <div class="lbl">Shares are added at zero cost, so your average cost falls. A rights issue is a normal Buy at the right price. Bonus is calculated on shares held on the date you pick (use the ex-date).</div>`, f => {
    const err = m => { const el = $('#f_err'); if (el) el.textContent = m; return false; }, calc = () => { const held = heldOn(pf, f('sym'), f('date')), v = +f('val');
      return { held, qty: f('kind') === 'SPLIT' ? Math.round(held * (v - 1)) : Math.floor(held * v / 100) }; };
    const { held, qty } = calc(); if (!f('date')) return err('Pick a date.'); if (!(+f('val') > 0)) return err('Enter a value above zero.');
    if (f('kind') === 'SPLIT' && !(+f('val') > 1)) return err('Split ratio must be above 1 (reverse splits are not supported yet).');
    if (!(held > 0)) return err(`You held no ${f('sym')} on ${f('date')}.`); if (!(qty > 0)) return err('That gives zero extra shares.');
    pf.trades.push({ id: uid(), type: 'BUY', sym: f('sym'), qty, price: 0, fee: 0, date: f('date'), action: f('kind'), own: true }); }, 'Add shares');
  const upd = () => { const f = id => $('#f_' + id).value;
    if (f('kind') === 'SPLIT') { const s = f('sym'); closeForm(); splitWizard(pf, s); return; } // a real split needs the per-purchase wizard below, not this single-field form
    const held = heldOn(pf, f('sym'), f('date')), v = +f('val');
    const q = Math.floor(held * v / 100); $('#f_hint').textContent = held && v > 0 && q > 0 ? `You hold ${held.toLocaleString()} → adds ${q.toLocaleString()} shares (total ${(held + q).toLocaleString()}).` : ''; };
  ['f_kind', 'f_sym', 'f_val', 'f_date'].forEach(id => $('#' + id).addEventListener('input', upd)); withPreset(sym); upd(); };
// A real split, applied lot by lot: pick a ratio and a split/book-closure date, tick which of this stock's own BUYs
// it actually applies to (so a purchase your broker statement handled differently can be left out), then preview the
// exact before/after before committing. Each selected BUY keeps its own id/date/total cost; only qty (×ratio) and
// price & fee (÷ratio) change — no separate zero-cost "bonus" row, so Total cost, avg buy and any later FIFO/realized
// math on these same rows all come out right without special-casing a synthetic entry.
function splitWizard(pf, presetSym) {
  let sym = presetSym || '', ratio = 5, date = today(), step = 0; const sel = {};
  const lotsOf = () => sym ? [...pf.trades].filter(t => t.sym === sym && t.type === 'BUY' && !t.action).sort(tradeCmp) : [];
  const isSel = l => sel[l.id] ?? (l.date <= date);
  const selected = () => lotsOf().filter(isSel);
  const steps = (n) => `<div class="row" style="gap:4px;margin-bottom:14px">${['Setup', 'Purchases', 'Preview'].map((name, i) => `<div style="flex:1"><div style="height:3px;border-radius:2px;background:${i <= n ? 'var(--ac)' : 'var(--line)'};margin-bottom:4px"></div><div class="lbl" style="color:${i === n ? 'var(--ac)' : 'var(--mut)'};font-weight:${i === n ? 700 : 500}">${i + 1}&nbsp;${name}</div></div>`).join('')}</div>`;
  function setupHtml() {
    const h = sym ? holdings(pf).find(x => x.sym === sym) : null, elig = lotsOf().filter(isSel).reduce((s, l) => s + l.qty, 0);
    return `<h2>Add stock split</h2>${steps(0)}
      <label class="lbl">Stock<select id="sw_sym"><option value="">Choose a stock…</option>${symOpts()}</select></label>
      <label class="lbl">Split / book-closure date<input id="sw_date" type="date" value="${date}"></label>
      <div class="lbl">Split ratio</div>
      <div class="pill" id="sw_ratios">${[2, 3, 5, 10].map(r => `<button type="button" data-r="${r}" class="${ratio === r ? 'on' : ''}">${r}-for-1</button>`).join('')}</div>
      <label class="lbl">New shares for every 1 held<input id="sw_ratio" type="number" step="0.01" min="1.01" value="${ratio}"></label>
      <div class="lbl">Each share becomes ${ratio}: ${Math.max(0, ratio - 1)} more for every 1 held.</div>
      ${sym ? `<div class="card" style="margin-top:10px">
        <div class="row"><span class="lbl">Eligible shares</span><b>${elig.toLocaleString()}</b></div>
        <div class="row"><span class="lbl">After the ${ratio}-for-1 split</span><b>${(elig * ratio).toLocaleString()}</b></div>
        <div class="row"><span class="lbl">Shares added</span><b class="up">${(elig * (ratio - 1)).toLocaleString()}</b></div>
        <div class="row"><span class="lbl">Avg buy price</span><b class="up">${fmt(h?.avg || 0)} → ${fmt((h?.avg || 0) / ratio)}</b></div>
      </div>` : ''}
      <div id="sw_err" class="dn" role="alert" style="font-size:13px;min-height:1em"></div>`;
  }
  function purchasesHtml() {
    const lots = lotsOf(), before = lots.filter(l => l.date <= date), after = lots.filter(l => l.date > date);
    const row = l => { const net = l.qty ? l.price + l.fee / l.qty : l.price;
      return `<label class="fcheck" data-id="${l.id}"><input type="checkbox" ${isSel(l) ? 'checked' : ''}><span style="flex:1"><b>${l.date}</b><br><span class="lbl">Price ${l.price.toFixed(2)} · fees ${l.fee.toFixed(2)}</span></span><span>${l.qty.toLocaleString()}</span><b style="margin-left:10px">${net.toFixed(4)}</b></label>`; };
    return `<h2>${esc(sym)} purchases</h2>${steps(1)}<div class="lbl">Purchases before the split date usually get split. Tick or untick any to match your broker statement.</div>
      ${before.length ? `<div class="lbl up" style="font-weight:700;margin-top:10px">BEFORE THE SPLIT DATE · USUALLY ELIGIBLE</div><div class="card">${before.map(row).join('')}</div>` : ''}
      ${after.length ? `<div class="lbl" style="font-weight:700;margin-top:10px">ON OR AFTER THE SPLIT DATE · USUALLY NOT ELIGIBLE</div><div class="card">${after.map(row).join('')}</div>` : ''}
      ${!lots.length ? `<div class="lbl dn">No purchases found for ${esc(sym)}.</div>` : ''}`;
  }
  function previewHtml() {
    return `<h2>Preview</h2>${steps(2)}<div class="card"><b>What changes</b><div class="lbl">Each selected purchase keeps its date and total cost; its share count is multiplied by the ratio and its price and fees divided by it.</div></div>
      <div class="lbl" style="font-weight:700;margin:10px 0 4px">PURCHASE ADJUSTMENTS</div>
      <div class="card">${selected().map(l => { const net = l.qty ? l.price + l.fee / l.qty : l.price;
        return `<div class="row"><span><b>${l.date}</b><br><span class="lbl">${l.qty.toLocaleString()} → <b class="up">${(l.qty * ratio).toLocaleString()}</b> · was ${net.toFixed(4)}</span></span><b>${(net / ratio).toFixed(4)}</b></div>`; }).join('')}</div>
      <div id="sw_err" class="dn" role="alert" style="font-size:13px;min-height:1em"></div>`;
  }
  const footer = () => step === 0 ? `<div class="row"><button class="ghost" id="sw_cancel">Cancel</button><button id="sw_next">Next · purchases</button></div>`
    : step === 1 ? `<div class="row"><button class="ghost" id="sw_back">Back</button><button id="sw_next" ${selected().length ? '' : 'disabled'}>Next · preview</button></div>`
      : `<div class="row"><button class="ghost" id="sw_back">Back</button><button id="sw_apply">Review &amp; apply</button></div>`;
  function renderStep() {
    $('#sheet').oninput = null; $('#sheet').onchange = null; $('#sheet').className = 'sheet';
    $('#sheet').innerHTML = (step === 0 ? setupHtml() : step === 1 ? purchasesHtml() : previewHtml()) + footer();
    $('#modal').classList.remove('hidden'); wire();
  }
  function wire() {
    if (step === 0) {
      $('#sw_sym').value = sym;
      $('#sw_sym').onchange = () => { sym = $('#sw_sym').value; renderStep(); };
      $('#sw_date').onchange = () => { date = $('#sw_date').value; renderStep(); };
      $('#sw_ratio').oninput = () => { const v = +$('#sw_ratio').value; if (v > 1) { ratio = v; renderStep(); } };
      [...document.querySelectorAll('#sw_ratios button')].forEach(b => b.onclick = () => { ratio = +b.dataset.r; renderStep(); });
      $('#sw_cancel').onclick = closeForm;
      $('#sw_next').onclick = () => { const err = $('#sw_err');
        if (!sym) return err.textContent = 'Choose a stock.'; if (!(ratio > 1)) return err.textContent = 'Split ratio must be above 1.';
        if (!lotsOf().length) return err.textContent = `You have no purchases of ${sym} to split.`;
        step = 1; renderStep(); };
    } else if (step === 1) {
      [...document.querySelectorAll('#sheet .fcheck')].forEach(lab => lab.querySelector('input').onchange = e => { sel[lab.dataset.id] = e.target.checked; });
      $('#sw_back').onclick = () => { step = 0; renderStep(); };
      $('#sw_next').onclick = () => { if (selected().length) { step = 2; renderStep(); } };
    } else {
      $('#sw_back').onclick = () => { step = 1; renderStep(); };
      $('#sw_apply').onclick = () => { const btn = $('#sw_apply'); if (btn.dataset.busy) return; btn.dataset.busy = '1';
        selected().forEach(l => { const t = pf.trades.find(x => x.id === l.id); if (t) { t.qty = Math.round(t.qty * ratio); t.price = t.price / ratio; if (t.fee) t.fee = t.fee / ratio; } });
        closeForm(); save(); render(); };
    }
  }
  renderStep();
}
const removeTrade = (pf, id) => { const x = pf.trades.find(y => y.id === id); if (!x) return; if (isMetal(x.sym)) { metalUnfund(pf, x); pf.trades = pf.trades.filter(y => y.id !== id); return; } pf.cash -= cashEffect(x); if (!x.own) logAdj(pf, -cashEffect(x), `Removed ${actTag(x)} ${x.sym}`); pf.trades = pf.trades.filter(y => y.id !== id); };
const removeDividend = (pf, id) => { const x = pf.dividends.find(y => y.id === id); if (!x) return; if (!x.bank) pf.cash -= x.amount; if (!x.own) logAdj(pf, -x.amount, `Removed dividend ${x.sym}`); pf.dividends = pf.dividends.filter(y => y.id !== id); };
const cashForm = (pf, kind = 'DEPOSIT', edit) => { const e = edit || null;
  openForm(`<h2>${e ? 'Edit cash entry' : 'Cash'} · available ${fmt(pf.cash)}</h2><select id="f_k"><option value="DEPOSIT">Deposit (adds cash and Invested)</option><option value="WITHDRAW">Withdraw</option><option value="PAST">Past deposit (already in my cash; only raises Invested)</option></select><input id="f_amt" type="number" step="0.01" min="0" placeholder="Amount (Rs)">
  <input id="f_date" type="date" value="${today()}"><input id="f_note" type="text" maxlength="80" placeholder="Note (optional)"><label class="fcheck" id="f_divl"><input type="checkbox" id="f_divm"> This is dividend money I am putting back (so I can see later what I reinvested)</label><div id="f_hint" class="lbl"></div><div id="f_err" class="dn" role="alert" style="font-size:13px;min-height:1em"></div>`, async f => {
    const err = m => { const el = $('#f_err'); if (el) el.textContent = m; return false; }, amount = +f('amt'), k = f('k'), nc = { kind: k, amount };
    if (!(amount > 0)) return err('Enter an amount above zero.'); if (!f('date')) return err('Pick a date.');
    const base = pf.cash - (e ? cashDelta(e) : 0), baseInv = pf.deposits - (e ? investedDelta(e) : 0);
    if (k === 'WITHDRAW' && amount > base + 0.005) return err(`You only have ${fmt(base)} available to withdraw.`);
    if (base + cashDelta(nc) < 0 && !(await askConfirm({ title: 'Cash will go negative', text: `Cash will drop to ${fmt(base + cashDelta(nc))}. Save anyway?`, ok: 'Save anyway', danger: false, icon: CFM_WARN }))) return false;
    if (e) { const was = pf.cashLog.find(x => x.id === e.id); Object.assign(was, { kind: k, amount, date: f('date'), note: f('note').trim() }); if (k === 'DEPOSIT' && $('#f_divm').checked) was.div = true; else delete was.div; }
    else (pf.cashLog = pf.cashLog || []).push({ id: uid(), kind: k, amount, date: f('date'), note: f('note').trim(), ...(k === 'DEPOSIT' && $('#f_divm').checked ? { div: true } : {}) });
    pf.deposits = baseInv + investedDelta(nc); pf.cash = base + cashDelta(nc); }, e ? 'Save changes' : 'Save');
  const hint = () => { const h = $('#f_hint'); if (h) h.textContent = { DEPOSIT: 'New money you are putting in now: cash and Invested both go up.', WITHDRAW: 'Money you take out: cash and Invested both go down.', PAST: 'Use this to record money you deposited earlier that is missing from Invested. Pick the date it was deposited. Your cash balance does not change.' }[$('#f_k').value]; };
  const divShow = () => { const l = $('#f_divl'); if (l) l.classList.toggle('hidden', $('#f_k').value !== 'DEPOSIT'); }; $('#f_k').onchange = () => { hint(); divShow(); };
  if (e) { $('#f_k').value = e.kind; $('#f_amt').value = e.amount; $('#f_date').value = e.date; $('#f_note').value = e.note || ''; $('#f_divm').checked = !!e.div; } else $('#f_k').value = kind; hint(); divShow(); };
// Imported ledger rows are fixed lists; edits and deletions are stored as overrides (pf.ledgerEdits[index]) so the original is never lost.
const importedRows = pf => { const src = pf.ledger || LEDGER_OLD, ed = pf.ledgerEdits || {}, out = [];
  src.forEach((r, i) => { const e = ed[i], adj = Object.entries(ed).reduce((s, [k, v]) => s + (+k >= i ? (v.d || 0) : 0), 0), row = [r[0], r[1], r[2], r[3], r[4], r[5], 'i:' + i];
    if (e && e.deleted) { row[0] = 'Deleted · ' + r[0]; row[3] = 0; row[5] = 'Removed from the ledger (was ' + fmt(r[3]) + '). Restore it with the ↺ button.'; }
    else if (e) { if (e.sym != null) row[1] = e.sym; if (e.date) row[2] = e.date; if (e.amount != null) row[3] = e.amount; if (e.note != null) row[5] = e.note; }
    row[4] = r[4] == null ? null : r[4] + adj; out.push(row); }); return out; };
const isMoney = t => /^(Deposit|Withdrawal)$/.test(t);
function setImportedEdit(pf, i, edit) { // edit = null restores the original; returns nothing, moves cash (and Invested for deposits / withdrawals) by the change
  const src = (pf.ledger || LEDGER_OLD)[i], old = (pf.ledgerEdits || {})[i], move = (edit ? edit.d : 0) - (old ? old.d || 0 : 0);
  pf.cash += move; if (isMoney(src[0])) pf.deposits += move; pf.ledgerEdits = pf.ledgerEdits || {}; if (edit) pf.ledgerEdits[i] = edit; else delete pf.ledgerEdits[i]; }
function editImportedRow(pf, i) { const src = (pf.ledger || LEDGER_OLD)[i], ed = (pf.ledgerEdits || {})[i] || {}; if (!src) return;
  const cur = { sym: ed.sym ?? src[1] ?? '', date: ed.date || src[2], amount: ed.amount ?? src[3], note: ed.note ?? src[5] ?? '' };
  openForm(`<h2>Edit ledger entry · ${esc(src[0])}</h2><div class="lbl">This changes the cash record only. To change the trade or dividend itself, use the History or Dividends tab. Cash${isMoney(src[0]) ? ' and Invested' : ''} move by the difference.</div>
    <input id="f_sym" value="${esc(cur.sym)}" placeholder="Symbol (optional)"><input id="f_date" type="date" value="${esc(cur.date)}"><input id="f_amt" type="number" step="0.01" value="${cur.amount}" placeholder="Amount (negative = money out)"><input id="f_note" type="text" maxlength="100" value="${esc(cur.note)}" placeholder="Note">
    <div class="lbl">Original: ${esc(dstr(src[2]))} · ${fmt(src[3])}${ed.d ? ' · <button type="button" class="sm ghost" id="f_reset">Reset to original</button>' : ''}</div><div id="f_err" class="dn" role="alert" style="font-size:13px;min-height:1em"></div>`, f => {
    const err = m => { const el = $('#f_err'); if (el) el.textContent = m; return false; }, amount = +f('amt');
    if (f('amt') === '' || isNaN(amount)) return err('Enter the amount (negative for money out).'); if (!f('date')) return err('Pick a date.');
    setImportedEdit(pf, i, { sym: f('sym').trim().toUpperCase(), date: f('date'), amount, note: f('note').trim(), d: amount - src[3] }); }, 'Save changes');
  const rs = $('#f_reset'); if (rs) rs.onclick = () => { setImportedEdit(pf, i, null); closeForm(); save(); render(); }; }
async function deleteImportedRow(pf, i) { const src = (pf.ledger || LEDGER_OLD)[i]; if (!src || !(await askConfirm({ title: 'Remove this ledger entry?', text: `Remove this ledger entry (${src[0]}, ${fmt(src[3])})? Cash${isMoney(src[0]) ? ' and Invested' : ''} will move by ${fmt(-src[3])}. You can restore it later.`, ok: 'Remove' }))) return false; setImportedEdit(pf, i, { deleted: true, d: -src[3] }); return true; }
const actionEditForm = (pf, t) => { openForm(`<h2>Edit corporate action</h2><select id="f_kind"><option value="BONUS">Bonus shares</option><option value="SPLIT">Stock split</option></select><select id="f_sym">${symOpts()}</select>
  <input id="f_qty" type="number" min="1" step="1" placeholder="Extra shares received"><input id="f_date" type="date" value="${esc(t.date)}">
  <div class="lbl">Shares are added at no cost, so average cost falls. Cash does not change.</div><div id="f_err" class="dn" role="alert" style="font-size:13px;min-height:1em"></div>`, f => {
    const err = m => { const el = $('#f_err'); if (el) el.textContent = m; return false; }, qty = Math.round(+f('qty'));
    if (!(qty > 0)) return err('Enter the extra shares received (above zero).'); if (!f('date')) return err('Pick a date.');
    Object.assign(pf.trades.find(x => x.id === t.id), { action: f('kind'), sym: f('sym'), qty, date: f('date') }); }, 'Save changes');
  if (![...$('#f_sym').options].some(o => o.value === t.sym)) $('#f_sym').add(new Option(t.sym, t.sym)); $('#f_kind').value = t.action; $('#f_sym').value = t.sym; $('#f_qty').value = t.qty; };
const deleteCash = async (pf, id) => { const c = (pf.cashLog || []).find(x => x.id === id); if (!c) return false;
  if (pf.cash - cashDelta(c) < 0 && !(await askConfirm({ title: 'Cash will go negative', text: `Removing this entry leaves cash at ${fmt(pf.cash - cashDelta(c))}. Remove it anyway?`, ok: 'Remove anyway', icon: CFM_WARN }))) return false;
  pf.cash -= cashDelta(c); pf.deposits -= investedDelta(c); pf.cashLog = pf.cashLog.filter(x => x.id !== id); return true; };

// ---- views ----
let range = 'ALL', pfTab = 'holdings', hMode = 'date', hType = 'ALL', anTab = 'overview', mkTab = 'all', q = '', ledType = 'All', dedTab = 'cgt';
const RANGES = { '1W': 7, '1M': 30, '3M': 90, '1Y': 365, '3Y': 700, '5Y': 900, 'ALL': 900 };
const statCards = (st, pf) => [['Total Cost', fmt(st.cost)], ['Realized P&L', `<span class="${cls(st.realized)}">${arrow(st.realized)} ${fmt(Math.abs(st.realized))}</span>`],
  ['Dividends', fmt(st.divs)], ['Taxes', fmt(st.taxes)], ['Broker Fees', fmt(st.fees)]].map(([l, v]) => `<div class="card"><div class="lbl">${l}</div><div class="val">${v}</div></div>`).join('');

// ---- Home dashboard: KPI cards, performance chart, allocation donut, market watch, transactions, top holdings, movers, announcements ----
let homeRange = '1Y';
const PALETTE = ['#1fbf8a', '#4c8dff', '#a78bfa', '#f5b942', '#ff7a59', '#2dd4bf', '#f472b6', '#94a3b8'];
const svgi = p => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const ICON = { wallet: svgi('<path d="M3 7h15a3 3 0 0 1 3 3v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 7l12-3v3"/><circle cx="17" cy="14" r="1.2"/>'), trend: svgi('<path d="M3 17l6-6 4 4 8-9"/><path d="M15 6h6v6"/>'),
  coins: svgi('<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>'), bank: svgi('<path d="M3 10l9-6 9 6"/><path d="M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18"/>') };
const kpi = (label, value, chip, icon, tone) => `<div class="card kpi"><div class="row"><div class="lbl">${label}</div><div class="kico ${tone}">${ICON[icon]}</div></div><div class="kval">${value}</div><div class="kchip">${chip}</div></div>`;
const dchipD = (a, p, tail) => `<span class="chip ${cls(a)}">${arrow(a)} ${fmt(Math.abs(a))} · ${pct(p)}</span> <span class="lbl">${tail}</span>`; // amount and percentage
const dchip = (a, p, tail) => `<span class="chip ${cls(a)}">${arrow(a)} ${pct(p)}</span> <span class="lbl">${tail}</span>`;

const chartCache = {};
const memoJson = (cache, key, url) => cache[key] || (cache[key] = fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(() => { delete cache[key]; return { points: [] }; })); // a failed request is not remembered, so the next draw asks again
const histOf = (sym, rg) => memoJson(chartCache, sym + '|' + rg, '/api/chart/' + encodeURIComponent(sym) + '?range=' + rg);
const qtyAt = (pf, sym, day) => pf.trades.reduce((q, t) => t.sym === sym && t.date <= day ? q + (t.type === 'BUY' ? t.qty : -t.qty) : q, 0);
async function portfolioSeries(pf, rg) { // value over time = sum of (shares held that day x that day's close)
  const syms = [...new Set(pf.trades.map(t => t.sym))], data = await Promise.all(syms.map(s => histOf(s, rg))), hist = {};
  syms.forEach((s, i) => hist[s] = data[i].points || []);
  const have = syms.filter(s => hist[s].length), ts = [...new Set(have.flatMap(s => hist[s].map(p => p[0])))].sort((a, b) => a - b), idx = {}, last = {}; have.forEach(s => idx[s] = 0);
  const out = ts.map(t => { const day = new Date(t * 1000 + 5 * 3600e3).toISOString().slice(0, 10); let v = 0;
    have.forEach(s => { const a = hist[s]; while (idx[s] < a.length && a[idx[s]][0] <= t) { last[s] = a[idx[s]][1]; idx[s]++; } v += qtyAt(pf, s, day) * (last[s] ?? a[0][1]); }); return [t, v]; }).filter(p => p[1] > 0);
  return { points: out, missing: syms.filter(s => !hist[s].length && qtyAt(pf, s, '9999') > 0) };
}
function donut(parts) {
  const total = parts.reduce((a, p) => a + p.v, 0) || 1, R = 52, C = 2 * Math.PI * R; let off = 0;
  return `<svg viewBox="0 0 140 140" class="donut">${parts.map((p, i) => { const len = p.v / total * C, el = `<circle cx="70" cy="70" r="${R}" fill="none" stroke="${PALETTE[i % PALETTE.length]}" stroke-width="18" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 70 70)"/>`; off += len; return el; }).join('')}</svg>`;
}
// Soft, wavy lines: Catmull-Rom curves whose control points stay within the two neighbouring points on both axes (so peaks don't overshoot and unevenly-spaced points, e.g. sparse fund NAV history, don't loop outside the line).
// Dense series (more than ~120 points) are also lightly averaged for display only; tooltips still use the real values.
function smoothD(pts) {
  let p = pts; if (p.length > 120) p = p.map((q, i) => (i === 0 || i === p.length - 1) ? q : [q[0], 0.25 * p[i - 1][1] + 0.5 * q[1] + 0.25 * p[i + 1][1]]);
  const f = v => v.toFixed(1); if (p.length < 3) return p.map((q, i) => (i ? 'L' : 'M') + f(q[0]) + ' ' + f(q[1])).join('');
  let d = 'M' + f(p[0][0]) + ' ' + f(p[0][1]); const k = 0.14; // lower = closer to the real shape of the data, higher = smoother but rounds sharp reversals into uniform "hills"
  for (let i = 0; i < p.length - 1; i++) { const p0 = p[i - 1] || p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] || p2, lo = Math.min(p1[1], p2[1]), hi = Math.max(p1[1], p2[1]), loX = Math.min(p1[0], p2[0]), hiX = Math.max(p1[0], p2[0]);
    const y1 = Math.max(lo, Math.min(hi, p1[1] + (p2[1] - p0[1]) * k)), y2 = Math.max(lo, Math.min(hi, p2[1] - (p3[1] - p1[1]) * k));
    const x1 = Math.max(loX, Math.min(hiX, p1[0] + (p2[0] - p0[0]) * k)), x2 = Math.max(loX, Math.min(hiX, p2[0] - (p3[0] - p1[0]) * k));
    d += `C${f(x1)} ${f(y1)} ${f(x2)} ${f(y2)} ${f(p2[0])} ${f(p2[1])}`; }
  return d;
}
function spark(points, up) {
  if (!points || points.length < 2) return '';
  const w = 90, h = 28, ys = points.map(p => p[1]), mn = Math.min(...ys), mx = Math.max(...ys), X = i => i / (points.length - 1) * w, Y = v => h - 2 - (v - mn) / ((mx - mn) || 1) * (h - 4);
  return `<svg viewBox="0 0 ${w} ${h}" class="spark" preserveAspectRatio="none"><path vector-effect="non-scaling-stroke" d="${smoothD(points.map((p, i) => [X(i), Y(p[1])]))}" fill="none" stroke="${up ? 'var(--up)' : 'var(--dn)'}" stroke-width="1.5"/></svg>`;
}

// ---- comparison charts: value vs invested, and performance vs KSE-100 / KMI-30 (dashboard + holding page) ----
let homeMode = 'all', hlMode = 'all', hlRange = '6M';
const MODES = [['all', 'All together'], ['value', 'vs Invested'], ['kse', 'vs KSE-100'], ['kmi', 'vs KMI-30']];
const idxCache = {}, COL = { port: '#1fbf8a', inv: '#8592a0', kse: '#4c8dff', kmi: '#f5b942' };
const histFrom = (sym, rg, from, raw) => { const k = sym + '|' + (from || rg) + (raw ? '|raw' : ''); return memoJson(chartCache, k, '/api/chart/' + encodeURIComponent(sym) + '?range=' + rg + (from ? '&from=' + from : '') + (raw ? '&adj=0' : '')); };
const idxOf = (name, rg, from) => { const k = name + '|' + (from || rg); return memoJson(idxCache, k, '/api/index-history?name=' + name + (from ? '&from=' + from : '&range=' + rg)); };
const pkDay = t => new Date(t * 1000 + 5 * 3600e3).toISOString().slice(0, 10);
const tsOf = d => Math.floor(Date.parse(d + 'T12:00:00+05:00') / 1000);
const liveDayOpen = () => !!liveAt && !!MKT.tradedToday; // today is a trading day that has started: live prices become the chart's last point

// value, invested (average-cost basis) and time-weighted return for any list of trades, over the price history in range
async function analyse(trades, rg, from, divs) { // divs (optional): the dividends received; they are kept in the portfolio and add to out.twrD, a return that counts them
  const syms = [...new Set(trades.map(t => t.sym))], hist = {};
  const tday = pkDay(Date.now() / 1000), nowT = tsOf(tday), liveDay = liveDayOpen();
  await Promise.all(syms.map(async s => { const pts = [...((await histFrom(s, rg, from, trades.some(t => t.sym === s && t.action))).points || [])], st = STOCKS.find(x => x.s === s);
    if (liveDay && pts.length && st && st.p > 0 && pkDay(pts.at(-1)[0]) < tday) pts.push([nowT, st.p]); // today's live price becomes the last point (daily files only run to the last close)
    hist[s] = pts; }));
  const have = syms.filter(s => hist[s].length), skipped = syms.filter(s => !hist[s].length);
  const ts = [...new Set(have.flatMap(s => hist[s].map(p => p[0])))].sort((a, b) => a - b), evs = [...trades].filter(t => have.includes(t.sym)).sort(tradeCmp);
  const pos = {}, idx = {}, last = {}, out = { value: [], invested: [], twr: [], twrD: [], roi: [], skipped }, dv = (divs || []).filter(d => d.date && d.amount > 0).sort((a, b) => a.date.localeCompare(b.date)); let di = 0, cumD = 0, baseD = 0, prevW = 0, gD = 1; have.forEach(s => { idx[s] = 0; pos[s] = { q: 0, c: 0 }; });
  let ei = 0, prevV = 0, g = 1;
  ts.forEach((t, k) => {
    const day = pkDay(t); let flow = 0;
    while (ei < evs.length && evs[ei].date <= day) { const e = evs[ei++], p = pos[e.sym];
      if (e.type === 'BUY') { const cash = e.qty * e.price + e.fee; p.q += e.qty; p.c += cash; flow += cash; } else { const avg = p.q ? p.c / p.q : 0, cash = e.qty * e.price - e.fee; p.c -= avg * e.qty; p.q -= e.qty; flow -= cash; } }
    if (k === 0) flow = 0; // trades up to the first day make up the starting balance
    let V = 0, inv = 0; have.forEach(s => { const a = hist[s]; while (idx[s] < a.length && a[idx[s]][0] <= t) { last[s] = a[idx[s]][1]; idx[s]++; } if (pos[s].q > 0) { V += pos[s].q * (last[s] ?? a[0][1]); inv += pos[s].c; } });
    while (di < dv.length && dv[di].date <= day) cumD += dv[di++].amount; if (k === 0) baseD = cumD; const Wd = V + cumD - baseD;
    if (V > 0) { if (prevW > 0) gD *= (Wd - flow) / prevW; out.twrD.push([t, (gD - 1) * 100]); }
    prevW = V > 0 ? Wd : 0;
    if (V > 0) { if (prevV > 0) g *= (V - flow) / prevV; out.value.push([t, V]); out.invested.push([t, inv]); out.twr.push([t, (g - 1) * 100]); out.roi.push([t, inv ? (V / inv - 1) * 100 : 0]); }
    prevV = V; });
  return out;
}
// index levels -> % change measured from the date the portfolio series starts
function rebase(points, t0, t1) {
  const within = points.filter(p => p[0] >= t0 - 4 * 86400 && p[0] <= t1 + 86400); if (within.length < 2) return [];
  const base = (within.filter(p => p[0] <= t0).at(-1) || within[0])[1]; return within.filter(p => p[0] >= t0 && p[0] <= t1).map(p => [p[0], (p[1] / base - 1) * 100]);
}
const sgn = (v, d = 2) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d) + '%';

// generic multi-line chart: spec = { series:[{name,color,pts,dash,fill,step}], fmt:'rs'|'pct', markers:[{t,v,kind,label}] }
function drawLines(box, spec) {
  const S0 = spec.series.filter(s => s.pts.length); if (!S0.length || S0[0].pts.length < 2) { box.innerHTML = '<div class="empty">Not enough price history in this range yet.</div>'; return; }
  const dual = !!spec.dual, isA = s => dual && s.axis === 'rs'; // dual: amounts (axis 'rs') on the left scale, percentages on the right scale
  const W = Math.max(280, Math.round(box.clientWidth || 640)), fillH = box.dataset.fill && box.clientHeight > 260 ? box.clientHeight - 52 : 0, H = fillH ? Math.min(520, fillH) : W < 480 ? Math.max(236, Math.min(300, Math.round(W * 0.74))) : Math.max(220, Math.min(320, Math.round(W * 0.42))), L = dual ? 46 : 4, R = spec.fmt === 'pct' ? 44 : 46, T = 10, B = 26;
  const all = S0.flatMap(s => s.pts), t0 = Math.min(...all.map(p => p[0])), t1 = Math.max(...all.map(p => p[0]));
  const nice4 = (mn, mx) => { const raw = (mx - mn) / 4 || 1, p = Math.pow(10, Math.floor(Math.log10(raw))); for (const m of [1, 2, 2.5, 5, 10]) { const step = m * p, lo = Math.floor(mn / step + 1e-9) * step; if (lo + 4 * step >= mx - 1e-9) return { mn: lo, mx: lo + 4 * step }; } return { mn, mx }; };
  const mk = (list, pc) => { const vs = list.flatMap(s => s.pts.map(p => p[1])); let mn = Math.min(...vs), mx = Math.max(...vs); const floor0 = !pc && mn >= 0; if (pc) { mn = Math.min(mn, 0); mx = Math.max(mx, 0); } const pad = ((mx - mn) || Math.abs(mx) * 0.02 || 1) * 0.05; return nice4(floor0 ? Math.max(0, mn - pad) : mn - pad, mx + pad); };
  const GA = dual ? mk(S0.filter(isA), false) : null, GP = mk(S0.filter(s => !isA(s)), spec.fmt === 'pct'), gOf = s => isA(s) ? GA : GP;
  const X = t => L + (t - t0) / ((t1 - t0) || 1) * (W - L - R), Yg = (v, g) => T + (1 - (v - g.mn) / (g.mx - g.mn)) * (H - T - B), Y = (v, s) => Yg(v, s ? gOf(s) : GP), base = H - B;
  const fyA = v => { const a = Math.abs(v), sg = v < 0 ? '−' : ''; return a === 0 ? '0' : a >= 1e6 ? sg + +(a / 1e6).toFixed(2) + 'M' : a >= 1e3 ? sg + +(a / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K' : sg + +a.toFixed(1); }; // 0, 250K, 1.5M: no stray decimals on the amount axis
  const fy = v => spec.fmt === 'pct' ? (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(Math.abs(GP.mx - GP.mn) < 8 ? 1 : 0) + '%' : fyA(v);
  const ticks = g => Array.from({ length: 5 }, (_, i) => g.mn + (g.mx - g.mn) * i / 4), yt = ticks(GP), ya = dual ? ticks(GA) : [], nx = W < 480 ? 4 : 6, xt = Array.from({ length: nx }, (_, i) => t0 + (t1 - t0) * i / (nx - 1));
  const path = s => !s.step ? smoothD(s.pts.map(p => [X(p[0]), Y(p[1], s)])) : s.pts.map((p, i) => i ? `H${X(p[0]).toFixed(1)}V${Y(p[1], s).toFixed(1)}` : `M${X(p[0]).toFixed(1)} ${Y(p[1], s).toFixed(1)}`).join('');
  const val = (s, v) => spec.fmt === 'num' ? v.toFixed(1) : isA(s) || spec.fmt !== 'pct' ? (v < 0 ? '−Rs ' : 'Rs ') + big(Math.abs(v)) : sgn(v);
  const lg = S0.map(s => `<span class="lgi"><i style="background:${s.color}"></i>${esc(s.name)} <b>${val(s, s.pts.at(-1)[1])}</b></span>`).join('');
  box.innerHTML = `<div class="lgd">${lg}</div><div class="chartwrap"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="chart2">
    ${yt.map((v, i) => `<line x1="${L}" x2="${W - R}" y1="${Yg(v, GP).toFixed(1)}" y2="${Yg(v, GP).toFixed(1)}" class="grid"/><text x="${W - R + 4}" y="${(Yg(v, GP) + 3).toFixed(1)}" class="ax">${fy(v)}</text>${dual ? `<text x="${L - 5}" y="${(Yg(v, GP) + 3).toFixed(1)}" text-anchor="end" class="ax">${fyA(ya[i])}</text>` : ''}`).join('')}
    ${xt.map(t => `<text x="${Math.min(W - R - 18, Math.max(L + 14, X(t))).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="ax">${tfmt(t, 'daily')}</text>`).join('')}
    ${spec.fmt === 'pct' ? `<line x1="${L}" x2="${W - R}" y1="${Yg(0, GP).toFixed(1)}" y2="${Yg(0, GP).toFixed(1)}" class="ref"/>` : ''}
    ${S0.filter(s => s.fill).map(s => `<path d="${path(s)}L${X(s.pts.at(-1)[0]).toFixed(1)} ${base}L${X(s.pts[0][0]).toFixed(1)} ${base}Z" fill="${s.color}" opacity=".12"/>`).join('')}
    ${S0.map(s => `<path d="${path(s)}" fill="none" stroke="${s.color}" stroke-width="${s.fill ? 2 : 1.6}" ${s.dash ? 'stroke-dasharray="5 4"' : ''} vector-effect="non-scaling-stroke"/>`).join('')}
    ${(spec.markers || []).filter(m => m.t >= t0 - 7 * 86400 && m.t <= t1).map(m0 => { const m = { ...m0, t: Math.max(m0.t, t0) }, y = Y(m.v); return `<g><title>${esc(m.label)}</title>${m.kind === 'SELL' ? `<path d="M${X(m.t) - 5} ${y - 9}h10l-5 9z" fill="var(--dn)"/>` : `<path d="M${X(m.t) - 5} ${y + 9}h10l-5 -9z" fill="var(--up)"/>`}</g>`; }).join('')}
    <line id="cx" y1="${T}" y2="${base}" class="cross" style="display:none"/>${S0.map((s, i) => `<circle class="cd" r="3.5" fill="${s.color}" style="display:none"/>`).join('')}</svg><div id="tip" class="tip" style="display:none"></div></div>`;
  const svg = box.querySelector('svg'), tip = box.querySelector('#tip'), cx = box.querySelector('#cx'), dots = [...box.querySelectorAll('.cd')];
  svg.onpointermove = svg.onpointerdown = e => { const r = svg.getBoundingClientRect(), t = t0 + ((e.clientX - r.left) / r.width * W - L) / (W - L - R) * (t1 - t0); let rows = '', px = 0;
    S0.forEach((s, i) => { let k = 0, best = 1e18; s.pts.forEach((p, j) => { const d = Math.abs(p[0] - t); if (d < best) { best = d; k = j; } }); const p = s.pts[k]; dots[i].setAttribute('cx', X(p[0])); dots[i].setAttribute('cy', Y(p[1], s)); dots[i].style.display = ''; if (!i) px = X(p[0]);
      rows += `<div><i class="lgdot" style="background:${s.color}"></i>${esc(s.name)}: <b>${spec.fmt === 'num' ? p[1].toFixed(1) : isA(s) || spec.fmt !== 'pct' ? 'Rs ' + num(p[1]) : sgn(p[1])}</b></div>`; });
    cx.setAttribute('x1', px); cx.setAttribute('x2', px); cx.style.display = ''; tip.style.display = 'block'; tip.style.left = Math.min(r.width - 190, Math.max(0, px / W * r.width - 70)) + 'px';
    tip.innerHTML = `<div class="lbl">${tfmt(t, 'daily')}</div>${rows}`; };
  svg.onpointerleave = e => { if (e.pointerType === 'touch') return; cx.style.display = 'none'; dots.forEach(d => d.style.display = 'none'); tip.style.display = 'none'; };
}

// builds the two chart modes from an analysis result; returns the chart spec and a summary line
const RANGE_D = { '1W': 7, '1M': 31, '3M': 92, '6M': 183, '1Y': 366, '2Y': 731, '3Y': 1096, '5Y': 1827 };
// when a long range is picked but the portfolio has less history, say so instead of silently showing a shorter period
const shortHistory = (rg, t0, from) => { if (from || !RANGE_D[rg]) return ''; return t0 > Date.now() / 1000 - RANGE_D[rg] * 86400 + 14 * 86400 ? ` <span class="lbl">(${rg} selected, but this portfolio only has history from ${tfmt(t0, 'daily')})</span>` : ''; };
async function compareSpec(res, mode, rg, from, label, markers) {
  if (res.value.length < 2) return { spec: { series: [] }, note: '' };
  const t0 = res.value[0][0], t1 = res.value.at(-1)[0];
  if (mode === 'value') {
    const a = res.value.at(-1)[1], inv = res.invested.at(-1)[1], pl = a - inv;
    return { spec: { fmt: 'rs', markers: (markers || []).map(m => ({ ...m, v: (res.value.find(p => p[0] >= m.t) || res.value.at(-1))[1] })), series: [{ name: label, color: COL.port, pts: res.value, fill: true }, { name: 'Invested', color: COL.inv, pts: res.invested, dash: true, step: true }] },
      note: `<span class="chip ${cls(pl)}">${arrow(pl)} ${fmt(Math.abs(pl))} (${pct(inv ? pl / inv * 100 : 0)})</span> <span class="lbl">value vs invested · ${tfmt(t0, 'daily')} to ${tfmt(t1, 'daily')}</span>${shortHistory(rg, t0, from)}` };
  }
  const none = { points: [] }, [kse, kmi] = await Promise.all([mode === 'kmi' ? none : idxOf('KSE100', rg, from), mode === 'kse' ? none : idxOf('KMI30', rg, from)]);
  const withLive = (ix, lvl) => { const pts = [...(ix.points || [])], tday = pkDay(Date.now() / 1000); if (liveDayOpen() && lvl && pts.length && pkDay(pts.at(-1)[0]) < tday) pts.push([tsOf(tday), lvl]); return pts; };
  const kmiRow = INDICES.find(r => r[0] === 'KMI30'), kmiLvl = kmiRow ? parseFloat(String(kmiRow[3]).replace(/,/g, '')) : null;
  const k1 = rebase(withLive(kse, KSE100.value), t0, t1), k2 = rebase(withLive(kmi, kmiLvl), t0, t1), p = res.twr.at(-1)[1], a = k1.length ? k1.at(-1)[1] : null, b = k2.length ? k2.at(-1)[1] : null;
  const vs = (n, v) => v == null ? '' : ` · ${p >= v ? 'ahead of' : 'behind'} ${n} by ${Math.abs(p - v).toFixed(2)} pts`;
  return { spec: { fmt: 'pct', series: [{ name: label, color: COL.port, pts: res.twr, fill: true }, ...(mode === 'all' ? [{ name: 'Return on invested', color: COL.inv, pts: res.roi, dash: true }] : []), ...(k1.length ? [{ name: 'KSE-100', color: COL.kse, pts: k1 }] : []), ...(k2.length ? [{ name: 'KMI-30', color: COL.kmi, pts: k2 }] : [])] },
    note: `<span class="chip ${cls(p)}">${arrow(p)} ${pct(p)}</span> <span class="lbl">time-weighted return since ${tfmt(t0, 'daily')}${vs('KSE-100', a)}${vs('KMI-30', b)}</span>${shortHistory(rg, t0, from)}` };
}
const CMP_NOTE = 'Index lines are reconstructed from each index\'s constituents and daily prices (free-float weighted) and anchored to today\'s official level, so they are an approximation of the official history.';


function viewHome() {
  if (!S.portfolios.length) return '<div class="empty">No portfolios yet. <a href="#/create">Create one</a></div>';
  const sel = homeTab === 'overview' ? homeSel() : S.portfolios, isAll = sel.length > 1, pf = isAll ? combinedPf(sel) : sel[0]; // the dashboard covers the ticked portfolios (all of them by default)
  const st = stats(pf), hs = [...st.hs].sort((a, b) => b.value - a.value),
    led = (isAll ? sel.flatMap(p => ledgerOf(p).slice(0, 6).map(r => Object.assign([...r], { pfn: p.name }))).sort((a, b) => b[2].localeCompare(a[2])) : ledgerOf(pf)).slice(0, 6);
  // allocation by sector (+ cash)
  const bySec = {}; hs.forEach(h => bySec[h.st.sec || 'Other'] = (bySec[h.st.sec || 'Other'] || 0) + h.value);
  let parts = Object.entries(bySec).sort((a, b) => b[1] - a[1]).map(([n, v]) => ({ n, v })); if (parts.length > 6) { const rest = parts.slice(6).reduce((a, p) => a + p.v, 0); parts = [...parts.slice(0, 6), { n: 'Other sectors', v: rest }]; }
  if (pf.cash > 0) parts.push({ n: 'Cash', v: pf.cash }); const allocTotal = parts.reduce((a, p) => a + p.v, 0) || 1;
  // market watch: your watchlist, else your biggest holdings
  const watch = (S.watch.length ? S.watch.map(stock) : hs.slice(0, 5).map(h => h.st)).slice(0, 5);
  const kse = STOCKS.filter(s => s.kse && s.pc > 0).map(s => ({ s, c: (s.p - s.pc) / s.pc * 100 })).sort((a, b) => b.c - a.c), gain = kse.filter(m => m.c > 0).slice(0, 4), lose = kse.filter(m => m.c < 0).slice(-4).reverse(); // only real gainers / losers: on a down day the "gainers" list may be short or empty
  const hdr = S.watch.length ? 'Market Watch' : 'Market Watch · your top holdings';
  const shPct = st.value ? hs.filter(h => h.st.shariah || h.st.metal).reduce((x, h) => x + h.value, 0) / st.value * 100 : 0; // gold and silver count as permissible
  setTimeout(() => { // async parts
    loadUpcoming(hs);
    bindAlloc(pf); bindAssetClass(pf); bindTopHoldings(pf); if (typeof bindOtherAssets === 'function') bindOtherAssets(); const he = $('#homeExp'); if (he) he.onclick = () => { const csv = 'symbol,shares,avg_buy,cost,price,value,total_pl\n' + hs.map(h => [h.sym, h.qty, h.avg.toFixed(2), h.cost.toFixed(2), h.st.p, h.value.toFixed(2), h.pnl.toFixed(2)].join(',')).join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = (isAll ? 'all-portfolios' : pf.name) + '-holdings.csv'; a.click(); };
    bindPerfCard(pf);
    watch.forEach(s => histOf(s.s, '1M').then(d => { const el = document.querySelector(`[data-spark="${s.s}"]`); if (el) el.innerHTML = spark(d.points, d.points.length ? d.points.at(-1)[1] >= d.points[0][1] : true); }));
    // One row per symbol, not per holding — "All portfolios" can hold the same stock in more than one portfolio, which
    // used to fetch and show the same announcement twice. Rows no longer fill in place as each fetch happens to resolve
    // (holding order, not announcement date); they're collected and the whole list is sorted newest-first once ready.
    const annSyms = [...new Set(hs.slice(0, 12).map(h => h.sym))];
    Promise.all(annSyms.map(sym => Promise.all([announcementsOf(sym), actionsOf(sym)]).then(([raw, acts]) => {
      // skip a bare "FINANCIAL RESULT FOR THE ... ENDED ..." placeholder line PSX sometimes posts with no actual figures — it reads like a glitch on its own
      const real = (raw || []).find(r => !(r.lines.length === 1 && /ENDED/i.test(r.lines[0] || '')));
      if (!real) return null;
      // the same announcement's own parsed record (notif.js's kind label + colour chips), when it was specific enough to parse
      const act = (acts || []).find(a => a.date === real.date);
      return { sym, real, act }; }).catch(() => null))).then(results => {
      const box = $('#homeAnnList'); if (!box) return;
      const rows = results.filter(Boolean).sort((a, b) => b.real.date.localeCompare(a.real.date));
      box.innerHTML = rows.map(({ sym, real, act }) => `<a class="arow" href="#/stock/${encodeURIComponent(sym)}">
        <div class="artop">${avatar(sym, 'lg')}<div class="arid"><b>${esc(sym)}</b>${act ? `<small>${esc(notifKindLabel(act))}</small>` : ''}</div><span class="ardate">${dstr(real.date)}</span></div>
        ${act ? notifFactsHtml(act) : ''}
        <div class="artext">${esc(annText(real.lines[0]))}</div>
      </a>`).join('') || '<div class="empty">No recent announcements.</div>';
    });
  });
  if (isM()) return mHomeHtml({ pf, st, hs, led, isAll, watch, gain, lose, shPct });
  const nw = st.value + pf.cash + (typeof oaActiveTotal === 'function' ? oaActiveTotal() : 0), gl = gainLoss(hs);
  return `<div class="dhead">${homeTabsHtml()}${homeTab === 'overview' ? '<button class="ghost sm" id="homeExp">Export</button>' : ''}</div>
  ${homeTab === 'overview' ? `${homeHeroTiles(pf, st, nw)}
  <div class="grid maingrid">
    <div class="maincol">${perfCardHtml(pf)}
    </div>
    ${assetClassCard(pf, shPct, true)}</div>
  ${homeFilterCards(sel)}
  ${moversCards(gl, pf, isAll)}` : `<div style="margin-top:12px">${homeTab === 'holdings' ? topHoldingsCard(hs, pf, isAll) : homeTab === 'activity' ? `<div class="card"><div class="row"><b>Recent Transactions</b>${isAll ? '' : `<a class="sm-link" href="#/cash/${pf.id}">View all ›</a>`}</div>${led.map(r => `<div class="trow">${r[1] ? avatar(r[1]) : `<div class="tico ${r[3] >= 0 ? 'up' : 'dn'}">${({ 'Capital Gains Tax': '%', 'CGT Refund': '%', Deposit: '↓', Withdrawal: '↑', Reconciliation: '≈' })[r[0]] || r[0][0]}</div>`}<div class="tmain"><div>${esc(r[0])}${r[1] ? ' · ' + esc(r[1]) : ''}</div><div class="lbl">${dstr(r[2])}${r.pfn ? ' · ' + esc(r.pfn) : ''}</div></div><b class="${cls(r[3])}">${r[3] > 0 ? '+' : ''}${fmt(r[3])}</b></div>`).join('') || '<div class="empty">No transactions yet.</div>'}</div>` : homeTab === 'ann' ? `<div class="card"><div class="row"><b>Latest Announcements · your holdings</b></div><div id="homeAnnList">${hs.length ? '<div class="empty">Loading…</div>' : '<div class="empty">No holdings.</div>'}</div></div>` : homeTab === 'assets' ? otherAssetsTab() : `<div class="card"><div class="row wrap"><b>Upcoming events · your holdings</b><span class="lbl">book closures and meetings in the next 120 days, from exchange announcements</span></div><div id="upList" class="upgrid"><div class="empty">Loading…</div></div></div>`}</div>`}`;
}

function viewPortfolio(id, sym) {
  const pf = getPf(id) || getPf(S.home) || S.portfolios[0]; if (!pf) return '<div class="empty">No portfolios yet.</div>';
  if (sym) return viewStockHistory(pf, sym);
  if (pf.kind === 'metals' && ['cash', 'deductions', 'dividends', 'reinvest'].includes(pfTab)) pfTab = 'holdings';
  if (pfTab === 'reinvest') { pfTab = 'dividends'; dvTab = 'rein'; }
  const st = stats(pf), mh = pf.kind === 'metals' ? ' hidden' : '';
  if (isM()) { setTimeout(() => { bindPerfCard(pf); bindSunburst(pf); if (typeof bindRebalance === 'function') bindRebalance(pf); { const b = $('#trade'); if (b) b.onclick = () => tradeForm(pf); } { const b = $('#ipo'); if (b) b.onclick = () => { TRADE_IPO = true; tradeForm(pf); }; } { const b = $('#div'); if (b) b.onclick = () => divForm(pf); } { const b = $('#act'); if (b) b.onclick = () => actionForm(pf); } { const b = $('#cashAdd'); if (b) b.onclick = () => cashForm(pf); }
    document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => tradeForm(pf, null, null, pf.trades.find(x => x.id === b.dataset.edit)));
    document.querySelectorAll('[data-dedit]').forEach(b => b.onclick = () => divForm(pf, null, pf.dividends.find(x => x.id === b.dataset.dedit)));
    { const b = $('#exp'); if (b) b.onclick = () => { const csv = 'date,symbol,type,shares,price,fees,action,amount\n' + pf.trades.map(t => [t.date, t.sym, t.type, t.qty, t.price, t.fee, t.action || '', ''].join(',')).join('\n') + (pf.dividends.length ? '\n' + pf.dividends.map(d => [d.date || '', d.sym, 'DIVIDEND', d.qty || '', '', d.tax || '', '', d.amount].join(',')).join('\n') : ''); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = pf.name + '.csv'; a.click(); }; }
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const [k, i] = b.dataset.del.split(':'); if (!await askConfirm(delText(pf, k, i))) return; if (k === 't') removeTrade(pf, i); else removeDividend(pf, i); save(); render(); }); });
    return mPortfolioHtml(pf, st); }
  const head = `<div class="row pfbar" style="justify-content:space-between;align-items:center"><a href="#/portfolio" class="sub">← All portfolios</a>${pfAddMenu(pf)}</div>
    ${pfTabsHtml(pf)}`;
  const kpis = `${pfHeroTiles(pf, st)}
    <div class="pfsplit">${perfCardHtml(pf)}${pf.kind === 'metals' ? metalSplitCard(pf) : pf.kind === 'funds' ? fundSplitCard(pf) : sunburstCard(pf)}</div>`;
  let body;
  if (pfTab === 'realized' && pf.kind !== 'metals') body = viewRealized(pf);
  else if (pfTab === 'rebalance' && (pf.kind || 'stocks') === 'stocks') body = rebalanceBody(pf, st);
  else if (pfTab === 'cash') body = viewCash(pf.id, true);
  else if (pfTab === 'deductions') body = viewDeductions(pf.id, true);
  else if (pfTab === 'settings') body = viewEdit(pf.id, true);
  else if (pfTab === 'zakat') body = pf.kind === 'metals' ? metalZakat(pf) : viewZakat(true, pf.id);
  else if (pfTab === 'news' && pf.kind === 'metals') body = metalNewsTab(pf);
  else if (pfTab === 'analytics') body = analyticsInner(pf);
  else if (pfTab === 'holdings') { const rvBySym = pf.reinView && typeof rvRows === 'function' ? Object.fromEntries(rvRows(pf).map(r => [r.h.sym, r])) : {};
  // One denominator everywhere a holding's weight is shown — value plus cash, same as Rebalance and the stock page's
  // own "Share of portfolio" widget — so the same stock never reads two different percentages on two different pages.
  const wtot = (st.value + pf.cash) || 1;
  body = kpis + (typeof rvCard === 'function' ? rvCard(pf) : '') + (st.hs.length ? `<div class="card tcard"><div class="scroll"><table class="holdtbl"><tr><th>${pf.kind === 'metals' ? 'Commodities' : pf.kind === 'funds' ? 'Fund' : 'Company'}</th><th>${pf.kind === 'metals' ? 'Weight' : pf.kind === 'funds' ? 'Units' : 'Shares'}</th><th>${pf.kind === 'funds' ? 'NAV' : 'Price'}</th><th>Value</th><th class="hw" title="% of portfolio value including cash">% of portfolio</th><th>P&amp;L</th></tr>
    ${holdOrdered(pf, st.hs).map(h => { const w = h.value / wtot * 100, dpct = h.st.pc ? h.day / (h.qty * h.st.pc) * 100 : 0, tpct = h.cost ? h.pnl / h.cost * 100 : 0, plr = (label, a, p) => `<div class="plr ${cls(a)}"><small>${label}</small><b>${arrow(a)} ${fmt(Math.abs(a))}</b><span>(${sgn(p)})</span></div>`;
      const rv = rvBySym[h.sym], avgShown = rv ? rv.free : h.avg, costShown = rv ? rv.own : h.cost;
      return `<tr data-sym="${h.sym}"><td><span class="hgrip" data-grip role="button" tabindex="-1" aria-label="Drag to change the order" title="Drag to change the order"><i></i><i></i><i></i></span><a class="symcell" href="#/portfolio/${pf.id}/stock/${h.sym}">${avatar(h.sym)}<span><b>${h.sym}${shBadge(h.st)}${xdBadge(h.st)}</b><small>${esc(h.st.n)}</small></span></a></td>
    <td><b>${qtyTxt(h.sym, h.qty)}</b><small class="sub2${rv ? ' rvfree' : ''}"${rv ? ' title="Dividend-bought shares counted as free"' : ''}>${avgTxt(h.sym, avgShown)}</small></td><td><b>${num(h.st.p)}</b><small class="sub2 ${cls(h.st.p - h.st.pc)}">${h.st.pc ? (h.st.p >= h.st.pc ? '+' : '−') + Math.abs((h.st.p - h.st.pc) / h.st.pc * 100).toFixed(2) + '%' : '—'}</small></td>
    <td><b>${fmt(h.value)}</b><small class="sub2">cost ${fmt(costShown)}</small></td><td class="hw"><div class="wt"><span>${w.toFixed(1)}%</span><div class="bar"><i style="width:${Math.min(100, w * 3)}%"></i></div></div></td><td>${plr('Daily', h.day, dpct)}${plr('Total', h.pnl, tpct)}</td></tr>`; }).join('')}
    ${pf.kind !== 'metals' && pf.cash > 0.005 ? `<tr class="holdcash"><td><span class="av" aria-hidden="true" style="display:inline-flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--mut) 15%,transparent);border-radius:50%;width:28px;height:28px;font-size:12px">Rs</span> <b>Cash</b></td><td>—</td><td>—</td><td><b>${fmt(pf.cash)}</b></td><td class="hw"><div class="wt"><span>${(pf.cash / wtot * 100).toFixed(1)}%</span><div class="bar"><i style="width:${Math.min(100, pf.cash / wtot * 300)}%"></i></div></div></td><td>—</td></tr>
    <tr class="holdtotal"><td><b>Total</b></td><td>—</td><td>—</td><td><b>${fmt(wtot)}</b></td><td class="hw">100.0%</td><td>—</td></tr>` : ''}</table></div></div>` : '<div class="empty">No holdings. Add a trade.</div>'); }
  else if (pfTab === 'history') {
    const tr = pf.trades.filter(t => hType === 'ALL' || t.type === hType);
    const ctl = `<div class="row wrap ptwrap"><div class="pill ptabs bare">${[['stock', pf.kind === 'metals' ? 'By Commodity' : pf.kind === 'funds' ? 'By Fund' : 'By Stock'], ['date', 'By Date']].map(([k, l]) => `<button data-hm="${k}" class="${k === hMode ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="pill ptabs bare">${['ALL', 'BUY', 'SELL'].map(k => `<button data-ht="${k}" class="${k === hType ? 'on' : ''}">${k[0] + k.slice(1).toLowerCase()}</button>`).join('')}</div></div>`;
    if (hMode === 'stock') body = ctl + `<div class="grid">${st.all.filter(h => tr.some(t => t.sym === h.sym)).map(h => { const ts = tr.filter(t => t.sym === h.sym).sort(tradeCmp);
      return `<a class="card" href="#/portfolio/${pf.id}/stock/${h.sym}"><div class="row"><b>${h.sym}</b><span class="lbl">${h.qty ? 'Held: ' + h.qty.toLocaleString() : 'Closed'}</span></div>
      <div class="lbl">${ts.length} trade${ts.length > 1 ? 's' : ''} · ${ts.filter(t => t.type === 'BUY').length} buy · ${ts.filter(t => t.type === 'SELL').length} sell · ${dstr(ts[0].date)} → ${dstr(ts.at(-1).date)}</div>
      ${!h.qty && h.realized ? `<div class="${cls(h.realized)}">REALIZED ${fmt(h.realized)}</div>` : ''}</a>`; }).join('')}</div>`;
    else { const PM = pnlMap(pf); body = ctl + (tr.length ? `<div class="card tcard"><div class="scroll"><table><tr><th>Date</th><th>Symbol</th><th>Type</th><th>${pf.kind === 'metals' ? 'Weight' : pf.kind === 'funds' ? 'Units' : 'Shares'}</th><th>${pf.kind === 'metals' ? 'Rate / g' : pf.kind === 'funds' ? 'NAV' : 'Price'}</th><th>${pf.kind === 'metals' ? 'Making charges' : 'Broker Fees & Taxes'}</th><th>Net Amount</th><th>P&L</th><th></th></tr>
      ${[...tr].sort((a, b) => b.date.localeCompare(a.date)).map(t => `<tr><td>${t.opening ? 'Opening' : dstr(t.date)}</td><td>${t.sym}</td><td class="${t.type === 'BUY' ? 'up' : 'dn'}">${actTag(t)}</td><td>${isMetal(t.sym) ? qtyTxt(t.sym, t.qty) : t.qty.toLocaleString()}</td><td>${num(t.price)}</td>
      <td>${num(t.fee)}</td><td>${fmt(t.type === 'BUY' ? t.qty * t.price + t.fee : t.qty * t.price - t.fee - (t.cgt || 0))}</td><td class="${(t.pnl ?? PM[t.id]) != null ? cls(t.pnl ?? PM[t.id]) : ''}">${(t.pnl ?? PM[t.id]) != null ? fmt(t.pnl ?? PM[t.id]) : '—'}</td>
      <td style="white-space:nowrap"><button class="sm ghost" data-edit="${t.id}" title="Edit this trade" aria-label="Edit trade">✎</button><button class="sm ghost" data-del="t:${t.id}" title="Delete" aria-label="Delete trade">✕</button></td></tr>`).join('')}</table></div></div>` : '<div class="empty">No transactions.</div>'); }
  } else body = (pf.kind !== 'metals' ? payoutsBody(pf) : '') + (pf.kind !== 'metals' ? '' : pf.dividends.length ? `<div class="card tcard" style="margin-top:12px"><div class="scroll"><table><tr><th>Symbol</th><th>Date</th><th>Gross</th><th>Tax &amp; zakat</th><th>Received</th><th></th></tr>
    ${[...pf.dividends].sort((x, y) => (y.date || '').localeCompare(x.date || '')).map(d => `<tr><td>${d.sym}</td><td>${d.date ? dstr(d.date) : esc(d.note || '—')}${d.auto && d.date && d.note ? `<small class="sub2">${esc(d.note)}</small>` : ''}${d.qty ? `<small class="sub2">${d.qty.toLocaleString()} shares${d.bank ? ' · paid to your bank' : ''}</small>` : ''}</td><td>${d.gross ? fmt(d.gross) : '—'}</td><td>${d.tax || d.zakat ? `−${fmt((d.tax || 0) + (d.zakat || 0)).replace('Rs ', '')}<small class="sub2">${d.tax ? 'tax ' + num(d.tax) : ''}${d.tax && d.zakat ? ' · ' : ''}${d.zakat ? 'zakat ' + num(d.zakat) : ''}</small>` : '—'}</td><td><b>${fmt(d.amount)}</b></td><td style="white-space:nowrap"><button class="sm ghost" data-dedit="${d.id}" title="Edit this dividend" aria-label="Edit dividend">✎</button> <button class="sm ghost" data-del="d:${d.id}" title="Delete" aria-label="Delete dividend">✕</button></td></tr>`).join('')}</table></div></div>` : '<div class="empty">No dividends recorded yet.</div>');
  setTimeout(() => {
    bindPerfCard(pf); bindSunburst(pf); if (typeof bindRebalance === 'function') bindRebalance(pf); { const b = $('#trade'); if (b) b.onclick = () => tradeForm(pf); } { const b = $('#ipo'); if (b) b.onclick = () => { TRADE_IPO = true; tradeForm(pf); }; } { const b = $('#div'); if (b) b.onclick = () => divForm(pf); } { const b = $('#act'); if (b) b.onclick = () => actionForm(pf); } { const b = $('#cashAdd'); if (b) b.onclick = () => cashForm(pf); }
    document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => tradeForm(pf, null, null, pf.trades.find(x => x.id === b.dataset.edit)));
    document.querySelectorAll('[data-dedit]').forEach(b => b.onclick = () => divForm(pf, null, pf.dividends.find(x => x.id === b.dataset.dedit)));
    { const b = $('#exp'); if (b) b.onclick = () => { const csv = 'date,symbol,type,shares,price,fees,action,amount\n' + pf.trades.map(t => [t.date, t.sym, t.type, t.qty, t.price, t.fee, t.action || '', ''].join(',')).join('\n') + (pf.dividends.length ? '\n' + pf.dividends.map(d => [d.date || '', d.sym, 'DIVIDEND', d.qty || '', '', d.tax || '', '', d.amount].join(',')).join('\n') : '');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = pf.name + '.csv'; a.click(); }; }
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const [k, i] = b.dataset.del.split(':');
      if (!await askConfirm(delText(pf, k, i))) return; if (k === 't') removeTrade(pf, i); else removeDividend(pf, i); save(); render(); });
  });
  return head + body;
}
// per-holding page (SmartPSX "holding/SYM"): position summary, open lots, filtered history, delete holding
let hlTab = 'holding', hlType = 'ALL', hlFrom = '';
function openLots(pf, sym) { // FIFO: sells consume the oldest buys first
  const lots = [];
  [...pf.trades].filter(t => t.sym === sym).sort(tradeCmp).forEach(t => {
    if (t.type === 'BUY') lots.push({ date: t.date, opening: t.opening, qty: t.qty, price: t.price, fee: t.fee, perShareFee: t.fee / t.qty });
    else { let q = t.qty; while (q > 0 && lots.length) { const l = lots[0], u = Math.min(q, l.qty); l.qty -= u; q -= u; if (!l.qty) lots.shift(); } }
  });
  return lots;
}
function holdingChart(pf, sym) {
  const box = $('#hlChartBox'); if (!box) return; const trades = pf.trades.filter(t => t.sym === sym);
  if (!trades.length) { box.innerHTML = '<div class="empty">No trades for this stock.</div>'; return; }
  const first = [...trades].sort((x, y) => x.date.localeCompare(y.date))[0].date, since = hlRange === 'SINCE', rg = since ? '5Y' : hlRange, from = since ? first : null;
  const markers = trades.map(t => ({ t: tsOf(t.date), kind: t.type, label: t.opening ? 'Opening position: ' + t.qty.toLocaleString() + ' shares @ ' + t.price : t.action ? actTag(t) + ' +' + t.qty.toLocaleString() + ' shares · ' + dstr(t.date) : t.type + ' ' + t.qty.toLocaleString() + ' @ ' + t.price + ' · ' + dstr(t.date) }));
  analyse(trades, rg, from).then(async res => { if ($('#hlChartBox') !== box) return; const { spec, note } = await compareSpec(res, hlMode, rg, from, sym, markers);
    const ch = $('#hlChip'); if (ch) ch.innerHTML = note; const nt = $('#hlNote'); if (nt) nt.textContent = hlMode !== 'value' ? CMP_NOTE : 'Triangles mark your buys (green) and sells (red).'; drawLines(box, spec); });
}

// ---- holding page: performance panel in the same style as the portfolio chart (range control, independent legend switches) ----
let hlSel = ['mv', 'inv'], hlRg = '1Y';
const HL_RANGES = [['1M', '1M'], ['3M', '3M'], ['6M', '6M'], ['YTD', 'YTD'], ['1Y', '1Y'], ['3Y', '3Y'], ['5Y', '5Y'], ['SINCE', 'Since buy']];
const hlRangeLabel = (k, l) => k === 'SINCE' && isM() ? 'Buy' : l;
const HL_ITEMS = [['mv', 'Market Value', COL.port], ['inv', 'Invested', COL.inv], ['pt', 'Return', COL.port], ['kse', 'KSE-100', COL.kse], ['kmi', 'KMI-30', COL.kmi]];
function holdingPerfHtml(pf, sym) {
  const h = holdings(pf).find(x => x.sym === sym), tot = h && h.qty ? fmt(h.value).replace('Rs ', '') : '0';
  return `<div class="card pfperf hlperf" id="hlPerf"><div class="pphead"><div class="ppt"><b>Performance</b><span class="pptot">${tot}</span></div><div class="pprange" role="group" aria-label="Chart range">${HL_RANGES.map(([k, l]) => `<button type="button" data-hr="${k}" class="${k === hlRg ? 'on' : ''}">${hlRangeLabel(k, l)}</button>`).join('')}</div></div>
    <div id="hlChartBox" data-fill="1"><div class="empty">Loading chart…</div></div>
    <div class="pplegend" role="group" aria-label="Chart lines">${HL_ITEMS.map(([k, l, c]) => `<button type="button" data-hsel="${k}" class="${hlSel.includes(k) ? 'on' : ''}" aria-pressed="${hlSel.includes(k)}"><i style="background:${c}"></i>${l}</button>`).join('')}</div>
    <div id="hlChip" class="kchip" style="text-align:center"></div><div id="hlNote" class="lbl note"></div></div>`;
}
function holdingPerf(pf, sym) {
  const card = $('#hlPerf'); if (!card) return; const again = () => { const c = $('#hlPerf'); if (c) { c.outerHTML = holdingPerfHtml(pf, sym); holdingPerf(pf, sym); } };
  card.querySelectorAll('[data-hsel]').forEach(b => b.onclick = () => { const k = b.dataset.hsel; hlSel = hlSel.includes(k) ? (hlSel.length > 1 ? hlSel.filter(x => x !== k) : hlSel) : [...hlSel, k]; again(); });
  card.querySelectorAll('[data-hr]').forEach(b => b.onclick = () => { hlRg = b.dataset.hr; again(); });
  const box = $('#hlChartBox'), trades = pf.trades.filter(t => t.sym === sym); if (!trades.length) { box.innerHTML = '<div class="empty">No trades for this stock.</div>'; return; }
  const first = [...trades].sort((x, y) => x.date.localeCompare(y.date))[0].date, since = hlRg === 'SINCE', rg = since ? '5Y' : hlRg, from = since ? first : null, sel = hlSel;
  const markers = trades.map(t => ({ t: tsOf(t.date), kind: t.type, label: t.opening ? 'Opening position: ' + t.qty.toLocaleString() + ' shares @ ' + t.price : t.action ? actTag(t) + ' +' + t.qty.toLocaleString() + ' shares · ' + dstr(t.date) : t.type + ' ' + t.qty.toLocaleString() + ' @ ' + t.price + ' · ' + dstr(t.date) }));
  analyse(trades, rg, from).then(async res => { if ($('#hlChartBox') !== box) return;
    const pc = sel.some(k => ['pt', 'kse', 'kmi'].includes(k)), keep = [sel.includes('mv'), sel.includes('inv')], v = await compareSpec(res, 'value', rg, from, sym, markers); let spec = v.spec, note = v.note;
    if (!pc) spec = { ...v.spec, series: v.spec.series.filter((x, i) => keep[i]) };
    else { const c = await compareSpec(res, 'all', rg, from, 'Return', markers), want = { Return: 'pt', 'KSE-100': 'kse', 'KMI-30': 'kmi' }, amt = v.spec.series.filter((x, i) => keep[i]).map(x => ({ ...x, axis: 'rs', fill: false }));
      spec = { ...c.spec, dual: amt.length > 0, markers: amt.length ? [] : c.spec.markers, series: [...amt, ...c.spec.series.filter(x => sel.includes(want[x.name]))] }; note = c.note; }
    if ($('#hlChartBox') !== box) return; const ch = $('#hlChip'); if (ch) ch.innerHTML = note || ''; const nt = $('#hlNote'); if (nt) nt.textContent = pc ? CMP_NOTE : 'Triangles mark your buys (green) and sells (red).'; drawLines(box, spec); });
}
function viewStockHistory(pf, sym) {
  const st = stock(sym), h = holdings(pf).find(x => x.sym === sym), d = st.p - st.pc, PM = pnlMap(pf);
  const trades = pf.trades.filter(t => t.sym === sym), divs = pf.dividends.filter(x => x.sym === sym), divTotal = divs.reduce((a, x) => a + x.amount, 0);
  const lots = openLots(pf, sym);
  const rows = [...trades.map(t => ({ date: t.date, type: t.type, opening: t.opening, text: t.action ? `${t.action === 'BONUS' ? 'Bonus' : 'Split'}: +${t.qty.toLocaleString()} shares at no cost` : `${t.type} ${t.qty.toLocaleString()} @ Rs ${t.price}`, action: t.action, amount: t.qty * t.price, pnl: t.type === 'SELL' ? (t.pnl != null ? t.pnl : PM[t.id] ?? null) : null, id: 't:' + t.id })),
    ...divs.map(x => ({ date: x.date || '', type: 'DIVIDEND', text: x.note || 'Dividend', amount: x.amount, pnl: null, id: 'd:' + x.id }))]
    .filter(r => (hlType === 'ALL' || r.type === hlType) && (!hlFrom || (r.date && r.date >= hlFrom))).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const qty = h ? h.qty : 0, dayPct = h && st.pc && qty ? h.day / (qty * st.pc) * 100 : 0, pnlPct = h && h.cost ? h.pnl / h.cost * 100 : 0;
  const cell = (l, v, extra = '') => `<div class="card"><div class="lbl">${l}</div><div class="val ${extra}">${v}</div></div>`;
  setTimeout(() => {
    document.querySelectorAll('[data-hl]').forEach(a => a.onclick = e => { e.preventDefault(); hlTab = a.dataset.hl; render(); });
    document.querySelectorAll('[data-hf]').forEach(b => b.onclick = () => { hlType = b.dataset.hf; render(); });
    const df = $('#hlFrom'); if (df) df.onchange = () => { hlFrom = df.value; render(); };
    document.querySelectorAll('[data-hdel]').forEach(b => b.onclick = async () => { const [k, i] = b.dataset.hdel.split(':'); if (!await askConfirm(delText(pf, k, i))) return; if (k === 't') removeTrade(pf, i); else removeDividend(pf, i); save(); render(); });
    const dh = $('#delHolding'); if (dh) dh.onclick = async () => { if (await askConfirm({ title: `Delete ${sym}?`, text: `All ${trades.length} trade${trades.length === 1 ? '' : 's'} and ${divs.length} dividend${divs.length === 1 ? '' : 's'} of ${sym} are removed from ${pf.name}, and your cash is adjusted.`, ok: 'Delete holding' })) { pf.trades.filter(x => x.sym === sym).forEach(x => removeTrade(pf, x.id)); pf.dividends.filter(x => x.sym === sym).forEach(x => removeDividend(pf, x.id)); save(); location.hash = '#/portfolio/' + pf.id; } };
    const tb = $('#hlTrade'); if (tb) tb.onclick = () => tradeForm(pf, sym, 'BUY'); const ab = $('#hlAct'); if (ab) ab.onclick = () => actionForm(pf, sym);
    document.querySelectorAll('[data-hedit]').forEach(b => b.onclick = () => { const [k, i] = b.dataset.hedit.split(':'); if (k === 't') tradeForm(pf, null, null, pf.trades.find(x => x.id === i)); else divForm(pf, null, pf.dividends.find(x => x.id === i)); });
    document.querySelectorAll('[data-hlm]').forEach(b => b.onclick = () => { hlMode = b.dataset.hlm; render(); });
    document.querySelectorAll('[data-hlr]').forEach(b => b.onclick = () => { hlRange = b.dataset.hlr; render(); });
    holdingPerf(pf, sym);
  });
  if (isM()) return mStockHoldingHtml({ pf, sym, st, h, d, qty, divTotal, trades, divs, lots, rows, dayPct, pnlPct });
  const rs0 = v => fmt(v).replace('Rs ', ''), sgn = v => (v < 0 ? '−' : v > 0 ? '+' : '') + rs0(Math.abs(v)).replace('−', ''), pcc = p => `<span class="hpct ${cls(p)}">${pct(p)}</span>`;
  const tile = (l, v, side, c) => `<div class="htile"><small>${l}</small><div class="htrow"><b class="${c || ''}">${v}</b>${side || ''}</div></div>`, own = h && qty;
  const sh = stats(pf), wt = own && sh.value + pf.cash ? h.value / (sh.value + pf.cash) * 100 : 0;
  const tiles = [tile('Market Value', own ? rs0(h.value) : '0'), tile("Day's P&L", own ? sgn(h.day) : '—', own ? pcc(dayPct) : '', own ? cls(h.day) : ''), tile('Total P&L', own ? sgn(h.pnl) : '—', own ? pcc(pnlPct) : '', own ? cls(h.pnl) : ''),
    tile('Realized P&L', h ? sgn(h.realized) : '0', '', h && h.realized ? cls(h.realized) : ''), tile('Dividends Received', divTotal ? rs0(divTotal) : '—'),
    tile('Shares', qty.toLocaleString()), tile('Avg Buy', own ? num(h.avg) : '—'), tile('Total Cost', own ? rs0(h.cost) : '0'), tile('Current Price', num(st.p)), tile('Share of portfolio', own ? wt.toFixed(1) + '%' : '—')];
  return `<a href="#/portfolio/${pf.id}" class="sub">← ${esc(pf.name)}</a>
  <div class="row wrap hlhead"><div class="row" style="gap:12px;justify-content:flex-start;min-width:0">${avatar(sym, 'lg')}<div style="min-width:0"><h1 style="margin:0">${esc(sym)}${shBadge(st)}${xdBadge(st)}</h1><div class="sub" style="margin:0">${esc(st.n)}${shPill(st)}</div></div></div>
    <div class="row wrap" style="gap:10px"><div class="hlpx"><b>Rs ${num(st.p)}</b> ${chg(d, st.pc ? d / st.pc * 100 : 0)} <span class="badge">${liveAt ? 'Live Quote' : 'Saved Quote'}</span></div>
    <a class="btn sm ghost" href="#/stock/${encodeURIComponent(sym)}">Chart &amp; company ›</a><button class="sm ghost" id="hlAct" title="Bonus shares or stock split">Bonus / split</button><button class="sm" id="hlTrade">Trade</button></div></div>
  <div class="htilebox"><div class="htiles">${tiles.join('')}</div></div>
  <div class="pfsplit hlsplit">${holdingPerfHtml(pf, sym)}${pieCutCard(pf, sym) || ''}</div>
  <div class="tabs">${[['holding', `Holding (${lots.length})`], ['history', `History (${trades.length + divs.length})`]].map(([k, l]) => `<a href="#" data-hl="${k}" class="${k === hlTab ? 'on' : ''}">${l}</a>`).join('')}</div>
  ${hlTab === 'holding' ? (lots.length ? `<div class="scroll"><table><tr><th>Bought</th><th>Shares</th><th>Buy Price</th><th>Cost</th><th>Value</th><th>P&L</th></tr>${lots.map(l => { const cost = l.qty * (l.price + l.perShareFee), val = l.qty * st.p;
      return `<tr><td>${l.opening ? 'Opening' : dstr(l.date)}</td><td>${l.qty.toLocaleString()}</td><td>${num(l.price)}</td><td>${fmt(cost)}</td><td>${fmt(val)}</td><td>${chg(val - cost, cost ? (val - cost) / cost * 100 : 0)}</td></tr>`; }).join('')}</table></div>` : '<div class="empty">No open shares of this stock.</div>')
  : `<div class="row wrap" style="margin-bottom:8px"><div class="pill ptabs">${['ALL', 'BUY', 'SELL', 'DIVIDEND'].map(k => `<button data-hf="${k}" class="${k === hlType ? 'on' : ''}">${k === 'ALL' ? 'All' : k[0] + k.slice(1).toLowerCase()}</button>`).join('')}</div>
      <label class="lbl">From <input id="hlFrom" type="date" value="${hlFrom}" style="width:auto;margin:0"></label></div>
    ${rows.length ? `<div class="scroll"><table><tr><th>Date</th><th>Type</th><th>Details</th><th>Amount</th><th>Realized P&L</th><th></th></tr>${rows.map(r => `<tr><td>${r.opening ? 'Opening' : r.date ? dstr(r.date) : '—'}</td>
      <td class="${r.type === 'SELL' ? 'dn' : 'up'}">${r.action || r.type}</td><td>${esc(r.text)}</td><td>${fmt(r.amount)}</td><td class="${r.pnl != null ? cls(r.pnl) : ''}">${r.pnl != null ? fmt(r.pnl) : '—'}</td>
      <td style="white-space:nowrap"><button class="sm ghost" data-hedit="${r.id}" title="Edit this entry" aria-label="Edit entry">✎</button><button class="sm ghost" data-hdel="${r.id}" title="Delete this entry" aria-label="Delete entry">✕</button></td></tr>`).join('')}</table></div>` : '<div class="empty">No matching entries.</div>'}`}
  <button class="ghost dn" id="delHolding" style="width:100%;margin-top:16px">Delete Holding</button>`;
}

function viewCashFull(id) {
  const pf = getPf(id) || S.portfolios[0]; if (!pf) return '';
  const map = { Deposits: ['Deposit', 'Past deposit'], Withdrawals: ['Withdrawal', 'IPO refund'], Buys: ['Buy'], Sells: ['Sell'], Dividends: ['Dividend'], Deductions: ['Capital Gains Tax', 'CGT Refund', 'Broker charge', 'CDC charges'], Adjustments: ['Reconciliation'] };
  const rows = ledgerOf(pf).filter(r => ledType === 'All' || map[ledType].includes(r[0]));
  if (isM()) return mCashHtml(pf, rows, ledgerOf(pf).length, map);
  return `<a href="#/portfolio/${pf.id}" class="sub">← ${esc(pf.name)}</a><h1>Cash Ledger</h1><div class="sub">${S.portfolios.map(p => p.id === pf.id ? `<b>${esc(p.name)}</b>` : `<a href="#/cash/${p.id}">${esc(p.name)}</a>`).join(' · ')}</div>
  <div class="cashbar"><button class="sm ghost" id="cashPast" title="Record money you deposited earlier that is missing from Invested">Add earlier deposit</button><button class="sm" id="cashAdd2">Deposit / withdraw</button></div>${typeof cashCards === 'function' ? cashCards(pf) : ''}
  <div class="pill ptabs">${['All', ...Object.keys(map)].map(k => `<button data-lt="${k}" class="${k === ledType ? 'on' : ''}">${k}</button>`).join('')}</div>
  <div class="scroll"><table><tr><th>Type</th><th>Date</th><th>Amount</th><th>Balance</th><th></th></tr>${rows.map(r => `<tr><td><div class="ledtype">${r[1] ? avatar(r[1]) : ''}<div>${r[0]}${r[1] ? ' · ' + r[1] : ''}${r[5] ? `<small>${esc(r[5])}</small>` : ''}</div></div></td><td>${dstr(r[2])}</td>
  <td class="${cls(r[3])}">${r[3] > 0 ? '+' : ''}${fmt(r[3])}</td><td${r[4] != null && r[4] < -0.5 ? ` class="dn" title="Negative cash balance — this usually means a purchase (often a reinvested dividend) has no matching money-in entry recorded for it"` : ''}>${r[4] == null ? '—' : fmt(r[4])}${r[4] != null && r[4] < -0.5 ? ' ⚠' : ''}</td><td>${r[6] && r[6][0] === 'c' ? `${/^(Broker charge|CDC charges|Capital Gains Tax|CGT Refund)$/.test(r[0]) ? '' : `<button class="sm ghost" data-cedit="${r[6].slice(2)}" title="Edit this cash entry" aria-label="Edit cash entry">✎</button> `}<button class="sm ghost" data-cdel="${r[6].slice(2)}" title="Delete this cash entry" aria-label="Delete cash entry">✕</button>` : r[6] && r[6][0] === 'i' ? (/^Deleted/.test(r[0]) ? `<button class="sm ghost" data-irestore="${r[6].slice(2)}" title="Restore this entry" aria-label="Restore ledger entry">↺</button>` : `<button class="sm ghost" data-iedit="${r[6].slice(2)}" title="Edit this ledger entry" aria-label="Edit ledger entry">✎</button> <button class="sm ghost" data-idel="${r[6].slice(2)}" title="Remove this ledger entry" aria-label="Remove ledger entry">✕</button>`) : ''}</td></tr>`).join('') || '<tr><td colspan=5 class="empty">No entries</td></tr>'}</table></div>
  <div class="lbl" style="margin-top:8px">Showing ${rows.length} of ${ledgerOf(pf).length}${pf.id === 'ahl-main-old' ? ' (latest 50 of 80 entries imported)' : ''}</div>`;
}

function viewDeductionsFull(id) {
  const pf = getPf(id) || getPf(S.home) || S.portfolios[0]; if (!pf) return '';
  const legacy = pf.deductionsOld || (pf.id === 'ahl-main-old' ? DEDUCTIONS_OLD : null), PMd = pnlMap(pf), byFee = {}, byCgt = {}, byDiv = {}; let comm = 0, tax = 0, split = 0;
  if (!legacy) { pf.trades.forEach(t => { if (t.fee) byFee[t.sym] = (byFee[t.sym] || 0) + t.fee; if (t.type === 'SELL' && PMd[t.id] > 0) byCgt[t.sym] = (byCgt[t.sym] || 0) + PMd[t.id] * feeCfg(pf).cgt / 100; if (t.comm != null || t.tax != null) { comm += t.comm || 0; tax += t.tax || 0; split += t.fee || 0; } }); (pf.dividends || []).forEach(x => { const dd = (x.tax || 0) + (x.zakat || 0); if (dd) byDiv[x.sym] = (byDiv[x.sym] || 0) + dd; }); }
  // CGT paid (actual, already deducted) and CGT estimated-but-not-yet-paid are two different things that used to be
  // added together into one "cgt" figure shown under a label that only ever said one or the other — so "CGT paid" could
  // silently include money that hadn't actually been taken yet. Kept apart here: only cgtPaid (and divTax/fees, both
  // already-withheld) count toward "Total Deductions"; cgtEstAmt gets its own card, explicitly marked not yet deducted.
  const cgtPaid = legacy ? legacy.cgt : cashSum(pf, 'TAX'), cgtEstAmt = legacy ? 0 : cgtEst(pf);
  const rank = o => Object.entries(o).sort((a, b) => b[1] - a[1]), d = legacy || { total: 0, cgt: cgtPaid, divTax: Object.values(byDiv).reduce((a, b) => a + b, 0), fees: stats(pf).fees, byStock: rank(dedTab === 'fees' ? { ...byFee, ...(cashSum(pf, 'FEE') ? { 'Other charges (CDC, SMS, KYC, UIN)': cashSum(pf, 'FEE') } : {}) } : dedTab === 'div' ? byDiv : ((pf.cashLog || []).some(c => c.kind === 'TAX') ? Object.fromEntries((pf.cashLog || []).filter(c => c.kind === 'TAX').sort((a, b) => b.date.localeCompare(a.date)).map(c => [String(c.note || 'Capital gains tax').replace(/^CGT FOR THE MONTH OF\s*/i, 'CGT ') + ' · ' + c.date, c.amount])) : byCgt)) };
  const tabs = [['cgt', 'CGT paid', cgtPaid], ['div', 'Dividend Tax & Zakat', d.divTax], ['fees', 'Broker Fees & Taxes', d.fees]];
  return `<a href="#/home" class="sub">← Home</a><h1>Deductions</h1><div class="sub">Taxes and broker fees breakdown · ${esc(pf.name)}</div>
  <div class="card"><div class="lbl" title="Only money actually taken: CGT already paid, dividend tax &amp; zakat withheld, and broker/CDC fees">Total Deductions</div><div class="big">${fmt(cgtPaid + d.divTax + d.fees)}</div></div>
  ${cgtEstAmt > 0.005 ? `<div class="card" style="margin-top:10px"><div class="lbl">Estimated CGT payable <span class="lbl">(not yet deducted)</span></div><div class="big">${fmt(cgtEstAmt)}</div><div class="lbl" style="margin-top:4px">What you'd owe in capital gains tax if you sold everything you currently hold at today's price — not included in Total Deductions above, since none of it has actually been taken yet.</div></div>` : ''}
  <div class="grid g3" style="margin-top:10px">${tabs.map(([k, l, v]) => `<a href="#" data-dt="${k}" class="card ${k === dedTab ? 'sel' : ''}"><div class="lbl">${l}</div><div class="val">${fmt(v)}</div></a>`).join('')}</div>
  ${!legacy && dedTab === 'fees' && split > 0 ? `<div class="card" style="margin-top:10px"><div class="row"><span>Commission</span><b>${fmt(comm)}</b></div><div class="row" style="padding-top:6px"><span>Sales tax &amp; other charges</span><b>${fmt(tax)}</b></div></div>` : ''}
  <h2>By Stock</h2><div class="card">${d.byStock.map(([s, v]) => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><span>${s}</span><b>${fmt(v)}</b></div>`).join('') || '<div class="empty">No data</div>'}</div>
  <div class="lbl note" style="margin-top:10px">The Holdings page's own "Deductions" tile only shows broker &amp; CDC fees (Rs ${fmt(d.fees).replace('Rs ', '')}) — this page's Total Deductions above also includes CGT already paid and dividend tax/zakat withheld, which is why the two numbers differ.</div>`;
}

let LOGOS = {};
const avatar = (sym, size = '') => { if (isMetal(sym)) return `<span class="av ${size} metal ${sym === 'GOLD' ? 'au' : 'ag'}" aria-hidden="true"><i>${sym === 'GOLD' ? 'Au' : 'Ag'}</i></span>`; let h = 0; for (const c of sym) h = (h * 31 + c.charCodeAt(0)) % 360; const file = LOGOS[String(sym).toUpperCase()] || LOGOS[String(sym).toUpperCase().replace(/(\s+(NC|X[DBR]))+$/, '')] || LOGOS[String(sym).toUpperCase().replace(/Rd+$/, '')]; // (rights issues too: "PRLR1" -> PRL) // a suffixed listing ("ABSON NC") uses its company's logo
  return `<span class="av ${size} ${file ? 'has-logo' : ''}" style="--h:${h}">${file ? `<img src="${window.ZARFOLIO_API || ''}/logos/${encodeURIComponent(file)}" alt="" loading="lazy" onerror="this.parentNode.classList.remove('has-logo');this.remove()">` : ''}<i>${esc(String(sym).slice(0, 2))}</i></span>`; };
const ring = (score, grade) => { const R = 38, C = 2 * Math.PI * R, d = Math.max(0, Math.min(100, score)) / 100 * C, col = score >= 70 ? 'var(--up)' : score >= 50 ? 'var(--warn)' : 'var(--dn)';
  return `<div class="ringbox"><svg viewBox="0 0 96 96"><circle cx="48" cy="48" r="${R}" fill="none" stroke="var(--line)" stroke-width="9"/><circle cx="48" cy="48" r="${R}" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${d.toFixed(1)} ${(C - d).toFixed(1)}" transform="rotate(-90 48 48)"/></svg><div class="rc"><b style="font-size:22px;color:${col}">${grade}</b><span class="lbl">${score}/100</span></div></div>`; };
function barsSvg(items) { // vertical +/- bars: [[label, value]]
  const W = 320, H = 168, mid = 84, mx = Math.max(1, ...items.map(i => Math.abs(i[1]))), bw = W / items.length * 0.5;
  return `<svg viewBox="0 0 ${W} ${H}" class="barsvg"><line x1="0" x2="${W}" y1="${mid}" y2="${mid}" stroke="var(--line)"/>${items.map(([l, v], i) => { const x = W / items.length * (i + 0.5), h = Math.abs(v) / mx * 56, up = v >= 0;
    return `<rect x="${(x - bw / 2).toFixed(1)}" y="${(up ? mid - h : mid).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${up ? 'var(--up)' : 'var(--dn)'}" opacity=".85"/><text x="${x.toFixed(1)}" y="${up ? (mid - h - 5).toFixed(1) : (mid + h + 13).toFixed(1)}" text-anchor="middle" class="ax" style="fill:var(--tx)">${v > 0 ? '+' : ''}${v}%</text><text x="${x.toFixed(1)}" y="${H - 4}" text-anchor="middle" class="ax">${l}</text>`; }).join('')}</svg>`;
}
const legendRows = (parts, total) => parts.map((p, i) => `<div class="lrow"><span class="dot" style="background:${PALETTE[i % PALETTE.length]}"></span><span class="lname">${esc(p.n)}</span><b>${(p.v / total * 100).toFixed(1)}%</b></div>`).join('');
// ---- Shariah badge: a stock counts as Shariah-compliant when it is a member of the KMI All Shares index (index membership, not a fatwa) ----
const xdBadge = s => s && s.xd ? '<span class="xd" title="Ex-dividend / ex-bonus / ex-right today (“' + s.xd + '”)">' + s.xd + '</span>' : '';
// Badge artwork: the eight-pointed star with crescent supplied by the user (assets/shariah-badge.svg), drawn as a CSS mask so it follows the theme colour. It scales with the surrounding text (em units).
const shBadge = s => s && s.shariah ? '<span class="shb" role="img" aria-label="Shariah-compliant" title="Shariah-compliant: member of the KMI All Shares index"></span>' : '';
const shPill = s => s && s.shariah ? `<span class="shpill" title="Member of the KMI All Shares index">${shBadge(s)} Shariah-compliant</span>` : '';
let STATS52 = {};
fetch('/api/stats52').then(r => r.ok ? r.json() : null).then(j => { if (j) { STATS52 = j.stats || {}; if (location.hash.split('/')[1] === 'market') render(); } }).catch(() => { });

// ---- screener filters (Market page) ----
let mkF = {}, mkFiltOpen = false, mkAll = false;
const FILTERS = [
  { k: 'shariah', label: 'Shariah only', type: 'check', test: s => !!s.shariah },
  { k: 'index', label: 'Index', opts: [['KSE100', 'KSE-100'], ['KSE30', 'KSE-30'], ['KMI30', 'KMI-30'], ['ALLSHR', 'All Share']], test: (s, v) => (s.listed || []).includes(v) || (v === 'KSE100' && s.kse) },
  { k: 'sector', label: 'Sector', opts: () => [...new Set(STOCKS.filter(s => !s.metal).map(s => s.sec).filter(x => x && x !== 'Other'))].sort().map(x => [x, x]), test: (s, v) => s.sec === v },
  { k: 'cap', label: 'Market cap', opts: [['large', 'Large 100B+'], ['mid', 'Mid 20–100B'], ['small', 'Small <20B']], test: (s, v) => !!s.mcap && (v === 'large' ? s.mcap >= 100e9 : v === 'mid' ? s.mcap >= 20e9 && s.mcap < 100e9 : s.mcap < 20e9) },
  { k: 'pe', label: 'P/E ratio', opts: [['8', '< 8'], ['12', '< 12'], ['20', '< 20'], ['20+', '> 20']], test: (s, v) => s.pe > 0 && (v === '20+' ? s.pe > 20 : s.pe < +v) },
  { k: 'dy', label: 'Dividend yield', opts: [['3', '3%+'], ['5', '5%+'], ['8', '8%+']], test: (s, v) => (s.dy || 0) >= +v },
  { k: 'today', label: 'Today', opts: [['up', 'Gainers'], ['down', 'Losers']], test: (s, v) => !!s.pc && (v === 'up' ? s.p > s.pc : s.p < s.pc) },
  { k: 'y1', label: '1-year change', opts: [['u25', 'Up 25%+'], ['u0', 'Up'], ['d0', 'Down'], ['d10', 'Down 10%+']], test: (s, v) => s.y1 != null && (v === 'u25' ? s.y1 >= 25 : v === 'u0' ? s.y1 > 0 : v === 'd0' ? s.y1 < 0 : s.y1 <= -10) },
  { k: 'w52', label: '52-week', opts: [['high', 'Near high'], ['low', 'Near low']], test: (s, v) => { const w = STATS52[s.s]; return !!w && (v === 'high' ? s.p >= w[1] * 0.97 : s.p <= w[0] * 1.03); } },
  { k: 'vol', label: 'Avg volume', opts: [['100000', '100K+'], ['500000', '500K+'], ['1000000', '1M+']], test: (s, v) => (s.v || 0) >= +v }
];
const FGROUPS = [['Compliance', ['shariah']], ['Index and sector', ['index', 'sector']], ['Valuation', ['cap', 'pe', 'dy']], ['Performance', ['today', 'y1', 'w52']], ['Liquidity', ['vol']]];
const passFilters = s => FILTERS.every(f => !mkF[f.k] || f.test(s, mkF[f.k]));
const optLabel = (f, v) => { if (f.type === 'check') return f.label; const o = (typeof f.opts === 'function' ? f.opts() : f.opts).find(x => x[0] === v); return f.label + ': ' + (o ? o[1] : v); };
const FORDER = ['index', 'sector', 'cap', 'pe', 'dy', 'today', 'y1', 'w52', 'vol'];
const filterPanel = () => { const n = FILTERS.filter(f => mkF[f.k]).length, sh = FILTERS.find(x => x.k === 'shariah');
  return `<aside class="card filters ${mkFiltOpen ? 'open' : ''}"><div class="fhead"><b>Filters</b>${n ? `<span class="fcount">${n} on</span>` : ''}<label class="fcheck fsh"><input type="checkbox" data-f="shariah" ${mkF.shariah ? 'checked' : ''}> ${shBadge({ shariah: true })} ${sh.label}</label><span class="grow"></span><button type="button" class="sm ghost" id="fClear">Clear all</button><button type="button" class="sm ghost fclose" data-fclose aria-label="Hide filters">✕</button></div>
  <div class="fgrid">${FORDER.map(k => { const f = FILTERS.find(x => x.k === k), o = typeof f.opts === 'function' ? f.opts() : f.opts;
    if (o.length > 6) return `<label class="fpl"><span class="fpt">${f.label}</span><select data-f="${k}"><option value="">Any</option>${o.map(([v, l]) => `<option value="${esc(v)}" ${mkF[k] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    return `<div class="fpl"><span class="fpt">${f.label}</span><div class="fpills">${o.map(([v, l]) => `<button type="button" class="fpill ${mkF[k] === v ? 'on' : ''}" data-fo="${k}" data-v="${esc(v)}" aria-pressed="${mkF[k] === v}">${esc(l)}</button>`).join('')}</div></div>`; }).join('')}</div></aside>`; };

let mkSort = 'sym';
let mkPage = 1, mkPer = (S && S.mkPer) || 20, mkSig = '';
function pagerHtml(total, page, per) {
  const pages = Math.max(1, Math.ceil(total / per)), from = total ? (page - 1) * per + 1 : 0, to = Math.min(total, page * per), nums = [];
  for (let p = 1; p <= pages; p++) if (p === 1 || p === pages || Math.abs(p - page) <= 1) nums.push(p); else if (nums.at(-1) !== '…') nums.push('…');
  return `<nav class="pager" aria-label="Pages"><span class="lbl pg-info">Showing <b>${from}–${to}</b> of <b>${total}</b></span><div class="pill pg-btns"><button data-pg="${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="Previous page">‹ Prev</button>${nums.map(n => n === '…' ? '<span class="pg-gap">…</span>' : `<button data-pg="${n}" class="${n === page ? 'on' : ''}" ${n === page ? 'aria-current="page"' : ''} aria-label="Page ${n}">${n}</button>`).join('')}<button data-pg="${page + 1}" ${page >= pages ? 'disabled' : ''} aria-label="Next page">Next ›</button></div><label class="lbl pg-per">Per page <select id="mkPer" aria-label="Stocks per page">${[15, 20, 30, 50].map(n => `<option ${n === per ? 'selected' : ''}>${n}</option>`).join('')}</select></label></nav>`;
}
const MKT_TABS = [['all', 'All Stocks'], ['watch', 'Watchlist'], ['div', 'Dividends'], ['kse', 'KSE 100'], ['sector', 'Sector'], ['funds', 'Mutual Funds']];
function viewMarket() {
  if (mkTab === 'funds') { // a directory of MUFAP's catalog, not a live price table — see market-funds.js
    const idx = ['KSE100', 'KSE30', 'KMI30', 'ALLSHR'].map(n => INDICES.find(r => r[0] === n)).filter(Boolean);
    return `<h1>Market</h1><div class="sub">Pakistan Stock Exchange · ${liveAt ? 'live prices' : 'saved prices'}</div>
      ${idx.length ? `<div class="grid kpis" style="margin-bottom:12px">${idx.map(r => { const c = parseFloat(r[4].replace(/,/g, '')); return `<div class="card idx"><div class="lbl">${r[0]}</div><div class="kval">${r[3]}</div><span class="${cls(c)}">${arrow(c)} ${r[4].replace('-', '')} (${r[5].replace('-', '')})</span></div>`; }).join('')}</div>` : ''}
      <div class="row wrap"><div class="tabs pftabs mktabs" style="flex:1">${MKT_TABS.map(([k, l]) => `<a href="#" data-mt="${k}" class="${k === mkTab ? 'on' : ''}">${l}</a>`).join('')}</div></div>
      <div class="mkgrid"><div class="mkmain">${marketFundsHtml()}</div></div>`;
  }
  let list = STOCKS.filter(s => s.p > 0 && !s.metal); // symbols without a price are not trading (gold and silver have their own portfolio, not a place in the market list)
  if (mkTab === 'watch') list = list.filter(s => S.watch.includes(s.s));
  if (mkTab === 'kse') list = list.filter(s => s.kse);
  if (mkTab === 'div') { const ds = new Set(S.portfolios.flatMap(p => p.dividends.map(d => d.sym))); list = list.filter(s => ds.has(s.s)); }
  if (q) list = list.filter(s => (s.s + s.n).toLowerCase().includes(q.toLowerCase())); else list = list.filter(s => s.p > 0 || S.watch.includes(s.s));
  list = list.filter(passFilters);
  const chgPct = s => s.pc ? (s.p - s.pc) / s.pc : 0, sorters = { sym: (a, b) => a.s.localeCompare(b.s), chgd: (a, b) => chgPct(b) - chgPct(a), chga: (a, b) => chgPct(a) - chgPct(b), mcap: (a, b) => (b.mcap || 0) - (a.mcap || 0), dy: (a, b) => (b.dy || 0) - (a.dy || 0), vol: (a, b) => (b.v || 0) - (a.v || 0) };
  list = [...list].sort(mkTab === 'sector' ? (a, b) => a.sec.localeCompare(b.sec) || a.s.localeCompare(b.s) : sorters[mkSort]);
  const active = FILTERS.filter(f => mkF[f.k]);
  const sig = [mkTab, q, mkSort, JSON.stringify(mkF)].join('|'); if (sig !== mkSig) { mkSig = sig; mkPage = 1; } // a new search, filter, sort or tab starts again at page 1
  const total = list.length, pages = Math.max(1, Math.ceil(total / mkPer)); mkPage = Math.min(Math.max(1, mkPage), pages); list = list.slice((mkPage - 1) * mkPer, mkPage * mkPer);
  setTimeout(() => {
    const i = $('#q'); if (i && q) { i.focus(); i.setSelectionRange(q.length, q.length); }
    const ms = $('#mkSort'); if (ms) ms.onchange = () => { mkSort = ms.value; render(); };
    document.querySelectorAll('[data-f]').forEach(el => el.onchange = () => { mkF[el.dataset.f] = el.type === 'checkbox' ? (el.checked ? '1' : '') : el.value; mkAll = false; render(); });
    document.querySelectorAll('[data-fx]').forEach(b => b.onclick = () => { delete mkF[b.dataset.fx]; render(); });
    const fc = $('#fClear'); if (fc) fc.onclick = () => { mkF = {}; render(); };
    const ft = $('#fToggle'); if (ft) ft.onclick = () => { mkFiltOpen = !mkFiltOpen; render(); };
    document.querySelectorAll('[data-fo]').forEach(b => b.onclick = () => { const k = b.dataset.fo; mkF[k] = mkF[k] === b.dataset.v ? '' : b.dataset.v; mkAll = false; render(); });
    document.querySelectorAll('[data-fclose]').forEach(b => b.onclick = () => { mkFiltOpen = false; render(); });
    document.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => { mkPage = +b.dataset.pg; render(); const t = $('.mkmain'); if (t) t.scrollIntoView({ block: 'start' }); });
    const mp = $('#mkPer'); if (mp) mp.onchange = () => { mkPer = +mp.value; S.mkPer = mkPer; save(); mkPage = 1; render(); };
  });
  const row = s => { const d = s.p - s.pc; return `<tr><td><a class="symcell" href="#/stock/${encodeURIComponent(s.s)}">${avatar(s.s)}<span><b>${s.s}${shBadge(s)}${xdBadge(s)}${etfBadge(s)}</b><small>${esc(s.n)}</small></span></a></td><td><b>Rs ${num(s.p)}</b><small class="sub2">${chg(d, s.pc ? d / s.pc * 100 : 0)}</small></td><td>${s.mcap ? big(s.mcap) : '—'}</td><td>${s.v ? s.v.toLocaleString() : '—'}</td>
    <td>${s.etf ? `NAV ${s.nav > 0 ? num(s.nav) : '—'}${etfPrem(s) != null ? ` <span class="lbl">${etfPrem(s) >= 0 ? '+' : '−'}${Math.abs(etfPrem(s)).toFixed(1)}%</span>` : ''}` : `${s.pe ? s.pe.toFixed(1) : '—'} <span class="lbl">·</span> ${s.dy ? s.dy.toFixed(2) + '%' : '—'}`}</td><td><button class="sm ghost" data-w="${s.s}">${S.watch.includes(s.s) ? '★' : '☆'}</button></td></tr>`; };
    let rows = list.map(row).join('');
  if (mkTab === 'sector') { let last = ''; rows = list.map(s => (s.sec !== last ? (last = s.sec, `<tr><td colspan=6 class="secrow">${esc(s.sec)}</td></tr>`) : '') + row(s)).join(''); }
  const idx = ['KSE100', 'KSE30', 'KMI30', 'ALLSHR'].map(n => INDICES.find(r => r[0] === n)).filter(Boolean);
  if (isM()) return mMarketHtml({ idx, list, total, active });
  return `<h1>Market</h1><div class="sub">Pakistan Stock Exchange · ${liveAt ? 'live prices' : 'saved prices'}</div>
  ${idx.length ? `<div class="grid kpis" style="margin-bottom:12px">${idx.map(r => { const c = parseFloat(r[4].replace(/,/g, '')); return `<div class="card idx"><div class="lbl">${r[0]}</div><div class="kval">${r[3]}</div><span class="${cls(c)}">${arrow(c)} ${r[4].replace('-', '')} (${r[5].replace('-', '')})</span></div>`; }).join('')}</div>` : ''}
  <div class="row wrap"><div class="tabs pftabs mktabs" style="flex:1">${MKT_TABS.map(([k, l]) => `<a href="#" data-mt="${k}" class="${k === mkTab ? 'on' : ''}">${l}</a>`).join('')}</div></div>
  <div class="mkgrid"><div class="mkmain">
    <div class="row wrap" style="gap:8px;margin:0 0 10px"><button class="ghost filtbtn ${mkFiltOpen || active.length ? 'on' : ''}" id="fToggle" aria-expanded="${mkFiltOpen}"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>Filters${active.length ? ` <i class="fbadge">${active.length}</i>` : ''}</button><input id="q" placeholder="Search symbol or name" value="${esc(q)}" style="flex:1;min-width:150px;margin:0"><select id="mkSort" style="width:auto;margin:0" ${mkTab === 'sector' ? 'disabled' : ''}>${[['sym', 'Sort: Symbol'], ['chgd', 'Top gainers'], ['chga', 'Top losers'], ['mcap', 'Market cap'], ['dy', 'Dividend yield'], ['vol', 'Volume']].map(([k, l]) => `<option value="${k}" ${k === mkSort ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    ${filterPanel()}
    ${active.length ? `<div class="fchips">${active.map(f => `<button class="fchip" data-fx="${f.k}">${esc(optLabel(f, mkF[f.k]))} ✕</button>`).join('')}</div>` : ''}
    <div class="lbl" style="margin:0 0 8px"><b>${total}</b> stock${total === 1 ? '' : 's'} match${total === 1 ? 'es' : ''}${active.length ? ' your filters' : ''}</div>
    <div class="card tcard"><div class="scroll"><table class="mktbl"><tr><th>Symbol</th><th>Price · change</th><th>Mkt Cap</th><th>Avg Vol (30d)</th><th>P/E · yield</th><th></th></tr>${rows || '<tr><td colspan=6 class="empty">No stocks match these filters. Try clearing one.</td></tr>'}</table></div></div>
    ${total ? pagerHtml(total, mkPage, mkPer) : ''}
  </div></div>`;
}

// ---- market pulse panel (under the header): still cards that flip to the next set every few seconds, flash when a price moves ----
// Lists: top movers (default), KSE-100, KMI-30, KSE-30, your holdings, your watchlist. Hover or the pause button stops the rotation; reduced-motion users get manual arrows only.
const TICK_SETS = [['MOVERS', 'Top movers'], ['KSE100', 'KSE-100'], ['KMI30', 'KMI-30'], ['KSE30', 'KSE-30'], ['HOLD', 'My holdings'], ['WATCH', 'Watchlist']];
const TK_MS = 6000, lastPx = {}; let tkPage = 0, tkTimer = null, tkHover = false, tkUserPause = false;
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function tickerStocks() {
  const sel = S.tickerSet || 'MOVERS', chg = s => s.pc ? (s.p - s.pc) / s.pc : 0; let list;
  if (sel === 'HOLD') { const val = {}; S.portfolios.forEach(p => holdings(p).filter(h => h.qty > 0).forEach(h => val[h.sym] = (val[h.sym] || 0) + h.value)); list = STOCKS.filter(s => val[s.s]).sort((a, b) => val[b.s] - val[a.s]); }
  else if (sel === 'WATCH') list = STOCKS.filter(s => S.watch.includes(s.s)).sort((a, b) => a.s.localeCompare(b.s));
  else if (sel === 'MOVERS') list = STOCKS.filter(s => (s.listed || []).includes('KSE100') || s.kse).filter(s => s.p > 0 && s.pc).sort((a, b) => Math.abs(chg(b)) - Math.abs(chg(a))).slice(0, 24);
  else list = STOCKS.filter(s => (s.listed || []).includes(sel) || (sel === 'KSE100' && s.kse)).sort((a, b) => (b.mcap || 0) - (a.mcap || 0));
  return list.filter(s => s.p > 0);
}
function tkPerPage() { const w = ($('#pcGrid') || $('#tickerbar'))?.clientWidth || innerWidth; return Math.max(2, Math.min(6, Math.floor(w / 190))); }
const pcCard = (s, i) => { const d = s.p - s.pc, p = s.pc ? d / s.pc * 100 : 0;
  return `<a class="pc ${d >= 0 ? 'up' : 'dn'}" style="--i:${i}" data-sym="${esc(s.s)}" href="#/stock/${encodeURIComponent(s.s)}"><div class="pc-top">${avatar(s.s)}<div class="pc-id"><b><span class="pc-t">${esc(s.s)}</span>${shBadge(s)}${xdBadge(s)}</b></div><div class="pc-right"><span class="pc-px">Rs ${num(s.p)}</span><span class="pc-chg">${arrow(d)} ${pct(p)}</span></div></div></a>`; };
function tkProgress(run) { const bar = $('#pcProg'); if (!bar) return; bar.style.animation = 'none'; void bar.offsetWidth; if (run && !reduceMotion() && !tkUserPause) bar.style.animation = `pcprog ${TK_MS}ms linear forwards`; else bar.style.width = '0'; }
function showPage(p, animate) {
  const grid = $('#pcGrid'); if (!grid) return; const items = tickerStocks(), n = tkPerPage(), pages = Math.max(1, Math.ceil(items.length / n)); tkPage = ((p % pages) + pages) % pages;
  const slice = items.slice(tkPage * n, tkPage * n + n), cnt = $('#pcCount'); if (cnt) cnt.textContent = items.length ? `${tkPage + 1} / ${pages}` : '';
  const apply = () => {
    grid.style.setProperty('--n', n); grid.innerHTML = slice.map(pcCard).join('') || '<div class="lbl pc-empty">Nothing to show in this list yet. Star a stock in Market, or pick another list.</div>';
    grid.classList.toggle('anim', !!animate && !reduceMotion());
    slice.forEach(s => { const el = grid.querySelector(`[data-sym="${CSS.escape(s.s)}"]`), prev = lastPx[s.s]; if (el && prev != null && prev !== s.p) el.classList.add(s.p > prev ? 'flash-up' : 'flash-dn'); });
    items.forEach(s => lastPx[s.s] = s.p);
    tkProgress(pages > 1);
  };
  if (animate && !reduceMotion() && grid.children.length) { grid.classList.add('out'); setTimeout(() => { grid.classList.remove('out'); apply(); }, 220); } else apply();
}
function tkStart() { clearInterval(tkTimer); if (reduceMotion()) return; tkTimer = setInterval(() => { if (!tkHover && !tkUserPause && !document.hidden) showPage(tkPage + 1, true); }, TK_MS); }
function renderTicker(force) {
  const bar = $('#tickerbar'); if (!bar) return; const sel = S.tickerSet || 'MOVERS';
  if (force || !$('#pulse')) {
    bar.innerHTML = `<div class="pulse" id="pulse"><div class="pulse-side"><select id="tkSel" aria-label="Choose list">${TICK_SETS.map(([k, l]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div>
      <div class="pulse-main"><div class="pc-grid" id="pcGrid"></div></div></div>`;
    $('#tkSel').onchange = e => { S.tickerSet = e.target.value; tkPage = 0; save(); renderTicker(true); };
    const pl = $('#pulse'); pl.onmouseenter = () => { tkHover = true; const b = $('#pcProg'); if (b) b.style.animationPlayState = 'paused'; }; pl.onmouseleave = () => { tkHover = false; const b = $('#pcProg'); if (b) b.style.animationPlayState = 'running'; };
  } else paintLive();
  showPage(tkPage, false); tkStart();
}

// ---- peers comparison (company page): same-sector stocks by market cap, plus any you add ----
const peerExtra = {};
const median = a => { const v = a.filter(x => x != null && isFinite(x)).sort((x, y) => x - y); return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null; };
function renderPeers(sym) {
  const box = $('#peersBox'); if (!box) return; const s = stock(sym);
  const base = STOCKS.filter(x => s.sc && x.sc === s.sc && x.s !== sym && x.p > 0 && x.mcap).sort((a, b) => b.mcap - a.mcap).slice(0, 7);
  const extra = (peerExtra[sym] || []).map(stock).filter(x => x.p > 0 && !base.includes(x) && x.s !== sym), rows = [s, ...base, ...extra], others = rows.slice(1);
  const mpe = median(others.filter(x => x.pe > 0).map(x => x.pe)), mdy = median(others.map(x => x.dy || 0)), mcap = median(others.map(x => x.mcap));
  const cmp = (label, v, m, f) => v == null || !v || m == null ? '' : `<span class="chip">${label} <b>${f(v)}</b> <span class="lbl">vs peers' median</span> <b>${f(m)}</b></span>`;
  box.innerHTML = `<div class="row wrap" style="margin-top:22px"><h2 style="margin:0">Peers comparison</h2><div class="row" style="gap:6px"><input id="peerIn" list="symList" placeholder="Add a peer, e.g. UBL" style="width:170px;margin:0"><button class="sm ghost" id="peerAdd">Add</button></div></div>
    <div class="lbl" style="margin:4px 0 10px">${esc(s.sec || 'Sector unknown')} · ${base.length} of the largest companies in the same sector${extra.length ? ' + ' + extra.length + ' you added' : ''}</div>
    ${others.length ? `<div class="chips" style="margin:0 0 10px;display:flex;flex-wrap:wrap;gap:8px">${cmp('P/E', s.pe > 0 ? s.pe : null, mpe, v => v.toFixed(1))}${cmp('Dividend yield', s.dy, mdy, v => v.toFixed(2) + '%')}${cmp('Market cap', s.mcap, mcap, v => big(v))}</div>
    <div class="card tcard"><div class="scroll"><table><tr><th>Symbol</th><th>Price</th><th>Change</th><th>Mkt Cap</th><th>P/E</th><th>Div Yield</th><th>1Y</th><th></th></tr>${rows.map((x, i) => { const d = x.p - x.pc; return `<tr class="${i ? '' : 'me'}"><td><a class="symcell" href="#/stock/${encodeURIComponent(x.s)}">${avatar(x.s)}<span><b>${esc(x.s)}${shBadge(x)}</b><small>${esc(x.n)}</small></span></a></td><td>Rs ${num(x.p)}</td><td>${chg(d, x.pc ? d / x.pc * 100 : 0)}</td><td>${x.mcap ? big(x.mcap) : '—'}</td><td>${x.pe > 0 ? x.pe.toFixed(1) : '—'}</td><td>${x.dy ? x.dy.toFixed(2) + '%' : '—'}</td><td class="${x.y1 != null ? cls(x.y1) : ''}">${x.y1 != null ? sgn(x.y1, 1) : '—'}</td><td>${extra.includes(x) ? `<button class="sm ghost" data-rmpeer="${esc(x.s)}" title="Remove">✕</button>` : i ? '' : '<span class="lbl">this stock</span>'}</td></tr>`; }).join('')}</table></div></div>`
      : `<div class="empty">${s.sc ? 'No other listed companies with market data in this sector.' : 'No sector data for this symbol (ETFs and some instruments are not in the exchange screener). You can still add peers by symbol.'}</div>`}
    <div class="lbl note">Comparison of market data only, not a recommendation.</div>`;
  const add = () => { const v = ($('#peerIn').value || '').trim().toUpperCase(); if (v && v !== sym && STOCKS.some(x => x.s === v)) { (peerExtra[sym] = peerExtra[sym] || []).push(v); renderPeers(sym); } };
  $('#peerAdd').onclick = add; $('#peerIn').onkeydown = e => { if (e.key === 'Enter') add(); };
  box.querySelectorAll('[data-rmpeer]').forEach(b => b.onclick = () => { peerExtra[sym] = (peerExtra[sym] || []).filter(x => x !== b.dataset.rmpeer); renderPeers(sym); });
}

// company detail: profile, key stats, financials, ratios, announcements saved by psx-data/crawl.js
const tbl = (rows, head = true) => rows && rows.length ? `<div class="scroll"><table>${rows.map((r, i) => `<tr>${r.map(c => i === 0 && head ? `<th>${esc(c)}</th>` : `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>` : '';
// company detail: SmartPSX-style layout (header, chart + ranges, Today, range sliders, fundamentals, announcements)
let chartRange = '1D', coTab = 'overview', autoRange = false, annScrollTo = null; // annScrollTo: a date 'YYYY-MM-DD' to scroll to and flash once the announcements tab finishes loading (set by the notification bell)
const RANGE_LIST = ['1D', '1W', '1M', '3M', '6M', 'YTD', '1Y', '2Y', '3Y', '5Y'];
// Short amounts (13.8K, 2.14M) carry an invisible tag with their full value; bigxDecorate (cloud.js) turns each into a tap-to-expand span.
const BIGREG = new Map(); let bigN = 0;
const bigMark = (txt, full) => { if (BIGREG.size > 4000) { let k = 0; for (const key of BIGREG.keys()) { BIGREG.delete(key); if (++k >= 2000) break; } } const id = ++bigN; BIGREG.set(id, full); return txt + '\u2063' + id.toString(2).replace(/0/g, '\u200b').replace(/1/g, '\u200c') + '\u2064'; };
const big = n => { if (n == null || !isFinite(n)) return '-'; const a = Math.abs(n), sg = n < 0 ? '−' : '', full = sg + a.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); const t = a >= 1e12 ? (a / 1e12).toFixed(2) + 'T' : a >= 1e9 ? (a / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (a / 1e6).toFixed(2) + 'M' : a >= 1e3 ? (a / 1e3).toFixed(1) + 'K' : null; return t ? bigMark(sg + t, full) : sg + (Math.round(a * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }); };
const rs = n => n == null || isNaN(n) ? '-' : 'Rs ' + num(n);
const slider = (label, lo, cur, hi, note = '') => { const ok = lo != null && hi != null && hi > lo, p = ok ? Math.max(0, Math.min(100, (cur - lo) / (hi - lo) * 100)) : 50;
  return `<div class="card"><div class="lbl">${label}${note}</div>${ok ? `<div class="rng"><span>${num(lo)}</span><div class="rngbar"><i style="left:${p}%"><b>${num(cur)}</b></i></div><span>${num(hi)}</span></div>` : '<div class="val">-</div>'}</div>`; };
const tfmt = (t, kind) => kind === 'intraday' ? new Date(t * 1000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' }).toLowerCase()
  : new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'Asia/Karachi' });

function drawChart(box, data, ref) {
  const pts = data.points, W = Math.max(280, Math.round(box.clientWidth || 640)), H = W < 480 ? Math.max(230, Math.min(300, Math.round(W * 0.72))) : Math.max(210, Math.min(300, Math.round(W * 0.4))), L = 4, R = 42, T = 10, B = 26;
  if (pts.length < 2) {
    box.innerHTML = `<div class="empty">${pts.length ? `Only ${pts.length} day of history is saved (${tfmt(pts[0][0], 'daily')}: close ${num(pts[0][1])}).` : 'No data for this range yet.'}<br><span class="lbl">${data.kind === 'intraday'
      ? 'Intraday prices are recorded every 5 minutes while the server runs during market hours (Mon–Fri, 09:00–15:45 PKT).' : 'Run <code>node psx-data/fetch-history.js 250</code> then <code>node psx-data/build-history.js</code> to load daily history.'}</span></div>`; return;
  }
  const vh = data.kind === 'daily' && pts.some(p => p[2]) ? 38 : 0, ys = pts.map(p => p[1]); let mn = Math.min(...ys), mx = Math.max(...ys);
  if (ref != null && data.kind === 'intraday') { mn = Math.min(mn, ref); mx = Math.max(mx, ref); }
  const pad = ((mx - mn) || mx * 0.01 || 1) * 0.08; mn -= pad; mx += pad;
  const t0 = pts[0][0], t1 = pts.at(-1)[0], X = t => L + (t - t0) / ((t1 - t0) || 1) * (W - L - R), Y = v => T + (1 - (v - mn) / (mx - mn)) * (H - T - B - vh), base = H - B - vh;
  const up = (data.kind === 'intraday' && ref != null ? ys.at(-1) >= ref : ys.at(-1) >= ys[0]), col = up ? '#2ecc71' : 'var(--dn)';
  // Break the line (and its fill) wherever two consecutive ticks are further apart than a quiet stretch could explain — an overnight
  // gap, a data outage, or ticks left over from an earlier day — instead of smoothly bridging it as if the price moved continuously.
  const INTRADAY_GAP_SEC = 40 * 60; // comfortably longer than a flat period with no recorded price change, far shorter than an overnight gap
  const segs = data.kind === 'intraday' ? splitByGap(pts, INTRADAY_GAP_SEC) : [pts];
  const segD = seg => smoothD(seg.map(p => [X(p[0]), Y(p[1])]));
  const d = segs.map(segD).join(' '), fillD = segs.map(seg => `${segD(seg)}L${X(seg.at(-1)[0]).toFixed(1)} ${base}L${X(seg[0][0]).toFixed(1)} ${base}Z`).join(' ');
  const yt = Array.from({ length: 5 }, (_, i) => mn + (mx - mn) * i / 4);
  const nx = Math.max(3, Math.min(7, Math.floor((W - L - R) / 64))), xt = Array.from({ length: nx }, (_, i) => pts[Math.round((pts.length - 1) * i / (nx - 1))]);
  const vmax = Math.max(...pts.map(p => p[2] || 0)) || 1, bw = Math.max(1, (W - L - R) / pts.length * 0.7);
  box.innerHTML = `<div class="chartwrap"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="chart2"><defs><linearGradient id="g${data.symbol}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".25"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    ${yt.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="grid"/><text x="${W - R + 4}" y="${(Y(v) + 3).toFixed(1)}" class="ax">${v >= 1e5 ? big(v) : v >= 100 ? v.toFixed(1) : v.toFixed(2)}</text>`).join('')}
    ${xt.map(p => `<text x="${Math.min(W - R - 24, Math.max(L + 20, X(p[0]))).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="ax">${tfmt(p[0], data.kind)}</text>`).join('')}
    ${ref != null && data.kind === 'intraday' ? `<line x1="${L}" x2="${W - R}" y1="${Y(ref).toFixed(1)}" y2="${Y(ref).toFixed(1)}" class="ref"/>` : ''}
    ${vh ? pts.map(p => `<rect x="${(X(p[0]) - bw / 2).toFixed(1)}" y="${(H - B - (p[2] || 0) / vmax * vh).toFixed(1)}" width="${bw.toFixed(1)}" height="${((p[2] || 0) / vmax * vh).toFixed(1)}" fill="${col}" opacity=".25"/>`).join('') : ''}
    <path d="${fillD}" fill="url(#g${data.symbol})"/><path d="${d}" fill="none" stroke="${col}" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
    <line id="cx" y1="${T}" y2="${base}" class="cross" style="display:none"/><circle id="cd" r="3.5" fill="${col}" style="display:none"/></svg><div id="tip" class="tip" style="display:none"></div></div>`;
  const svg = box.querySelector('svg'), tip = box.querySelector('#tip'), cx = box.querySelector('#cx'), cd = box.querySelector('#cd');
  svg.onpointermove = svg.onpointerdown = e => { const r = svg.getBoundingClientRect(), t = t0 + ((e.clientX - r.left) / r.width * W - L) / (W - L - R) * (t1 - t0); let k = 0, best = 1e18;
    pts.forEach((p, i) => { const dd = Math.abs(p[0] - t); if (dd < best) { best = dd; k = i; } }); const p = pts[k], px = X(p[0]), py = Y(p[1]);
    cx.setAttribute('x1', px); cx.setAttribute('x2', px); cd.setAttribute('cx', px); cd.setAttribute('cy', py); [cx, cd].forEach(el => el.style.display = '');
    tip.style.display = 'block'; tip.style.left = Math.min(r.width - 150, Math.max(0, px / W * r.width - 60)) + 'px';
    tip.innerHTML = `<b>Rs ${num(p[1])}</b><br>${tfmt(p[0], data.kind)}${p[2] ? '<br>Vol ' + p[2].toLocaleString() : ''}${p[3] != null ? `<br>O ${num(p[3])} H ${num(p[4])} L ${num(p[5])}` : ''}`; };
  svg.onpointerleave = e => { if (e.pointerType === 'touch') return; [cx, cd].forEach(el => el.style.display = 'none'); tip.style.display = 'none'; };
}
function loadChart(sym) {
  const box = $('#chartBox'); if (!box) return; box.innerHTML = '<div class="empty">Loading chart…</div>';
  fetch('/api/chart/' + encodeURIComponent(sym) + '?range=' + chartRange).then(r => r.json()).then(d => { if ($('#chartBox') !== box) return;
      if (chartRange === '1D' && d.points.length < 2 && !autoRange) { autoRange = true; chartRange = '1M'; document.querySelectorAll('[data-cr]').forEach(x => x.classList.toggle('on', x.dataset.cr === '1M')); loadChart(sym); return; }
      drawChart(box, d, chartRange === '1D' ? stock(sym).pc : null); const adj = (d.adjustments || []).map(e => `${Math.abs(e.ratio - Math.round(e.ratio)) < 0.06 ? '1:' + Math.round(e.ratio) : '×' + e.ratio.toFixed(2)} on ${annShort(e.date)}`); if (adj.length) box.insertAdjacentHTML('beforeend', `<div class="lbl note" style="margin-top:6px">Earlier prices are adjusted for a split or bonus (${adj.join(', ')}) so the chart has no artificial drop.</div>`);
      if (chartRange === '1D' && d.kind === 'intraday' && d.points.length) box.insertAdjacentHTML('beforeend', '<div class="lbl note" style="margin-top:6px">This line is sampled every few seconds whenever the price changes, not a continuous feed — its high and low can sit slightly inside the exchange\'s own published Day Range.</div>'); })
    .catch(() => { box.innerHTML = '<div class="empty">Chart needs <code>node serve.js</code> running.</div>'; });
}
function fillCompany(sym, c) {
  const s = stock(sym), m = MARKET?.companies?.[sym] || {}, e = m.eod || {}, st = c?.stats || {}, p = c?.profile || {};
  const open = st.open ?? e.open, high = st.high ?? e.high, low = st.low ?? e.low, vol = st.volume ?? e.volume;
  // m.lastClose/upperLimit/lowerLimit come from a static snapshot (psx-data/build-downloads.js, a manual one-off download, not daily), so a
  // bonus issue or share split since that snapshot leaves them on the old share-count/price basis — miles from today's live price (e.g. NATF's
  // 5-for-1 split on 2026-12-12 left this file still showing an LDCP around Rs 333 while the stock trades around Rs 70). Treat a snapshot value
  // more than 50% off the live price as stale and fall back to the daily-synced sources instead of showing it as if it were today's numbers.
  const stale = v => v != null && s.p > 0 && (v <= 0 || Math.abs(v / s.p - 1) > 0.5);
  const freshRef = s.pc || st.ldcp || e.ldcp; // daily-synced previous close; the snapshot's own lastClose should all but match this when it's current
  // A smaller, day-to-day drift (a snapshot that just hasn't been re-downloaded in a while) won't trip the 50% split check above but is just as
  // real — it quietly showed HUBC's LDCP as Rs 198.64 while the live feed's own change% and the daily-synced close both agreed on Rs 208.05,
  // making the day's change and the circuit band both contradict the displayed LDCP. Compare the snapshot to that fresher reference directly.
  const snapshotStale = v => stale(v) || (freshRef > 0 && v != null && v > 0 && Math.abs(v / freshRef - 1) > 0.03);
  const useSnapshot = !snapshotStale(m.lastClose);
  const ldcp = (useSnapshot ? m.lastClose : null) ?? freshRef; // one reference previous-close, used for both the displayed LDCP and the circuit band below, so the two always reconcile
  const rng = (st.range52w || '').match(/([\d.]+)\D+([\d.]+)/), w52 = rng ? [+rng[1], +rng[2]] : [null, null], cb = (st.circuitBreaker || '').match(/([\d.]+)\D+([\d.]+)/);
  // The snapshot's own lower/upperLimit are only trustworthy alongside its own lastClose — once that's judged stale, its circuit band is stale too.
  const lo = (useSnapshot && !stale(m.lowerLimit) ? m.lowerLimit : null) ?? (cb && +cb[1]), hi = (useSnapshot && !stale(m.upperLimit) ? m.upperLimit : null) ?? (cb && +cb[2]), refc = ldcp, dd = hi && refc ? hi - refc : null, cbLabel = dd == null ? '' : Math.abs(dd / refc - 0.1) < 0.003 ? ' (±10%)' : ` (±Rs ${+dd.toFixed(2)})`;
  const eps = (() => { const t = (c?.financialTables || [])[0]; const r = t && t.find(x => /^EPS/i.test(x[0])); const v = r && r.slice(1).map(x => parseFloat(String(x).replace(/[(),]/g, ''))).find(x => !isNaN(x)); return v ?? null; })();
  const shares = c?.equity?.shares ?? m.shares, ff = c?.equity?.freeFloatShares ?? m.freeFloat, ffp = c?.equity?.freeFloatPct ?? (ff && shares ? ff / shares * 100 : null);
  const kv = (l, v, cl = '') => `<div class="kv"><span class="lbl">${l}</span><b class="${cl}">${v}</b></div>`;
  const side = $('#todayBox'); if (side) side.innerHTML = `<div class="lbl" style="margin-bottom:6px">TODAY</div>${kv('Open', rs(open))}${kv('LDCP', rs(ldcp))}${kv('Volume', vol != null ? vol.toLocaleString() : '-')}
    <div class="lbl" style="margin-top:10px">Sector</div><b>${esc(s.sec || '-')}</b>${s.listed ? `<div class="chips">${s.listed.filter(x => ['KSE100', 'KSE30', 'KMI30', 'ALLSHR'].includes(x)).map(x => `<span class="badge">${x}</span>`).join(' ')}</div>` : ''}`;
  const sl = $('#sliderBox'); if (sl) sl.innerHTML = shareMini(sym) + slider('Day Range', low, s.p, high) + slider('52-Week Range', w52[0], s.p, w52[1]) + slider('Circuit Breaker', lo, s.p, hi, cbLabel);
  const fu = $('#fundBox'); if (fu && s.etf) fu.innerHTML = etfFundHtml(s, shares); else if (fu) fu.innerHTML = [['Market Cap', s.mcap ? 'Rs ' + big(s.mcap) : '-'], ['P/E Ratio', s.pe ? s.pe.toFixed(2) : '-'], [s.pe > 0 && s.p > 0 ? 'EPS (TTM)' : 'EPS (latest year)', s.pe > 0 && s.p > 0 ? +(s.p / s.pe).toFixed(2) : eps != null ? eps : '-'], ['Shares Out.', shares ? big(shares) : '-'],
    ['Free Float', ff ? `${big(ff)}${ffp ? ' (' + ffp.toFixed(1) + '%)' : ''}` : '-'], ['Bid / Ask', st.bidPrice > 0 || st.askPrice > 0 ? `${st.bidPrice || '-'} / ${st.askPrice || '-'}` : '-'],
    ['Dividend Yield', s.dy ? s.dy.toFixed(2) + '%' : '-'], ['1-Year Change', s.y1 != null ? s.y1.toFixed(1) + '%' : '-'], ['Lot Size', m.lotSize ?? '-'], ['VaR / Haircut', m.var != null ? `${m.var} / ${m.haircut}` : '-']]
    .map(([l, v]) => `<div class="card"><div class="lbl">${l}</div><div class="val">${v}</div></div>`).join('');
  const noData = '<div class="empty">Company details appear here once this company has been crawled (<code>node psx-data/crawl.js</code>).</div>';
  const pr = $('#profBox'); if (pr) pr.innerHTML = !c ? noData :
    `<h2>Company profile</h2><div class="card"><p>${esc(p.description || '—')}</p><div class="lbl">Key people</div><div>${esc(p.keyPeople || '—')}</div><div class="lbl" style="margin-top:8px">Address</div><div>${esc(p.address || '—')}</div>
    <div class="lbl" style="margin-top:8px">Website</div><div>${esc(p.website || '—')}</div><div class="lbl" style="margin-top:8px">Registrar · Auditor</div><div>${esc(p.registrar || '—')} · ${esc(p.auditor || '—')}</div></div>
    <p class="lbl">Source: PSX data portal (public pages). Saved ${new Date(c.fetchedAt).toLocaleDateString()}.</p>`;
  const fi = $('#finBox'); if (fi) fi.innerHTML = !c ? noData :
    `${(c.financialTables || []).map((t, i) => `<h2>Financials — ${i ? 'quarterly' : 'annual'} <span class="lbl">(000's except EPS)</span></h2>${tbl(t)}`).join('')}${(c.ratioTables || []).map(t => `<h2>Ratios</h2>${tbl(t)}`).join('')}
    <p class="lbl">Source: PSX data portal (public pages); financials credited there to Capital Stake. Saved ${new Date(c.fetchedAt).toLocaleDateString()}.</p>`;
  const an = $('#annTables'); if (an) an.innerHTML = (c?.announcementTables || []).map((t, i) => `<h2>Portal announcements ${['· financial results', '· board meetings', '· others'][i] || ''}</h2>${tbl(t)}`).join('');
}
function viewStockPage(sym) {
  autoRange = false; chartRange = '1D';
  if (isMetal(sym)) return metalPage(sym);
  const s = stock(sym), d = s.p - s.pc;
  if (s.etf && !etfTabs(sym).some(t => t[0] === coTab)) coTab = 'overview'; // an ETF has no financials, forecast or broker views
  setTimeout(() => {
    if (s.etf && coTab === 'overview') etfNav(sym);
    fillCompany(sym, null); loadChart(sym); renderPeers(sym); loadActions(sym); if (coTab === 'overview') stockSnapshot(sym); if (typeof fillStockScore === 'function') fillStockScore(sym); document.querySelectorAll('.stktabs a.on, .m-price~.m-seg button.on').forEach(e => e.scrollIntoView({ inline: 'center', block: 'nearest' }));
    fetch('/api/company/' + encodeURIComponent(sym)).then(r => r.ok ? r.json() : null).then(c => { if ($('#todayBox') || $('#annTables') || $('#finBox') || $('#profBox')) fillCompany(sym, c); }).catch(() => { });
    document.querySelectorAll('[data-cr]').forEach(b => b.onclick = () => { chartRange = b.dataset.cr; document.querySelectorAll('[data-cr]').forEach(x => x.classList.toggle('on', x === b)); loadChart(sym); });
    document.querySelectorAll('[data-ct]').forEach(a => a.onclick = e => { e.preventDefault(); coTab = a.dataset.ct; render(); });
  });
  // the score is a small chip right after the Shariah badge (filled by fillStockScore, health.js); Buy/Sell/Dividend are not on this page any more
  const head = isM() ? mStockHead(sym, s, d) : `<a href="#/market" class="sub">← Market</a><div class="row wrap" style="margin:6px 0 10px"><div class="row" style="gap:12px;justify-content:flex-start">${avatar(sym, 'lg')}<div><h1 style="margin:0">${esc(sym)}${shBadge(s)}<span id="scoreBox"></span>${xdBadge(s)}${etfBadge(s)}</h1><div class="sub" style="margin:0">${esc(s.n)}${shPill(s)}</div></div></div>
    <div class="row wrap" style="gap:10px"><div><b style="font-size:22px">Rs ${num(s.p)}</b> <span class="${cls(d)}">${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}</span> <span class="chip ${cls(d)}">${arrow(d)} ${pct(s.pc ? d / s.pc * 100 : 0)}</span></div>
    <button class="sm ghost" data-w="${esc(sym)}">${S.watch.includes(sym) ? '★' : '☆'}</button></div></div>
    ${stockTabsHtml(sym)}`;
  if (coTab === 'announcements') { setTimeout(() => loadAnnouncements(sym)); return head + '<div id="anBox"></div><div id="annTables"></div>'; }
  if (coTab === 'calls') { setTimeout(() => loadCalls(sym)); return head + '<div id="callsBox"></div>'; }
  if (coTab === 'forecast') { setTimeout(() => loadForecast(sym)); return head + '<div id="fcBox"></div>'; }
  if (coTab === 'news') { setTimeout(() => loadStockNews(sym)); return head + '<div id="newsBox"></div>'; }
  if (coTab === 'financials') return head + '<div id="finBox"></div><div id="actBox"></div>';
  if (coTab === 'peers') return head + '<div id="peersBox"></div>';
  if (coTab === 'profile') return head + '<div id="profBox"></div>';
  return head + `<div class="stockgrid"><div class="card"><div class="pprange cr-range" role="group" aria-label="Chart range">${RANGE_LIST.map(r => `<button type="button" data-cr="${r}" class="${r === chartRange ? 'on' : ''}">${r}</button>`).join('')}</div><div id="chartBox"></div></div><div class="card" id="todayBox"></div></div>
    <div class="statrow" id="sliderBox"></div><div id="snapBox"></div><h2>Key figures</h2><div class="grid g3" id="fundBox"></div><div id="navBox"></div>`;
}

// dividends and other corporate actions mined from the exchange announcements (psx-data/build-corporate-actions.js)
// faceOf: the real face value in force "now" for a symbol (most are Rs 10, a handful of companies are not) — /api/facevalue computes
// it from the company's recorded splits (psx-data), so every %-of-face-value figure on the page can convert to Rs correctly instead
// of assuming Rs 10 for everyone.
const faceCache = {};
const faceOf = sym => faceCache[sym] || (faceCache[sym] = fetch('/api/facevalue/' + encodeURIComponent(sym)).then(r => r.json()).then(d => d.faceValue > 0 ? d.faceValue : 10).catch(() => 10));
function loadActions(sym) {
  fetch('/api/actions/' + encodeURIComponent(sym)).then(r => r.json()).then(list => { const box = $('#actBox'); if (!box || !Array.isArray(list)) return;
    const divs = list.filter(e => e.dividends && e.dividends.some(d => d.pct > 0)).slice(0, 12); if (!divs.length) { box.innerHTML = ''; return; }
    const yr = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10), last12List = list.filter(e => e.dividends && e.date >= yr);
    const last12 = last12List.reduce((a, e) => a + e.dividends.reduce((x, d) => x + d.pct, 0), 0);
    const last12Rs = last12List.reduce((a, e) => a + (e.perShare || e.perShareFV10 || []).reduce((x, y) => x + y, 0), 0); // sums each event's own face-value-adjusted Rs/share, not last12/10
    box.innerHTML = `<div class="row wrap" style="margin-top:22px"><h2 style="margin:0">Dividends and corporate actions</h2><span class="lbl">from exchange announcements · % of face value</span></div>
      ${last12 ? `<div style="margin:8px 0"><span class="chip">Announced in the last 12 months: <b>${last12}%</b> <span class="lbl">≈ Rs ${last12Rs.toFixed(2)} per share</span></span></div>` : ''}
      <div class="card tcard"><div class="scroll"><table><tr><th>Announced</th><th>Type</th><th>Dividend</th><th>≈ Rs / share*</th><th>Book closure</th><th>For period</th></tr>${divs.map(e => `<tr><td>${dstr(e.date)}</td><td>${esc(e.dividends.map(d => d.tag || '—').join(' + '))}</td><td>${e.dividends.map(d => d.pct + '%').join(' + ')}</td><td>${(e.perShare || e.perShareFV10).reduce((a, b) => a + b, 0).toFixed(2)}</td><td>${e.bookFrom ? dstr(e.bookFrom) + (e.bookTo && e.bookTo !== e.bookFrom ? ' – ' + dstr(e.bookTo) : '') : '—'}</td><td>${esc(e.period || '—')}</td></tr>`).join('')}</table></div></div>
      <div class="lbl note">*Converted using the face value actually in force at each book closure (usually Rs 10, a few companies differ). Dates are taken as written in the exchange announcements, which can contain typos.</div>`; }).catch(() => { });
}
const shortDay = d => new Date(d + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); // "13 Oct"
const daysAway = iso => { const d = Math.round((Date.parse(iso + 'T00:00') - Date.parse(today() + 'T00:00')) / 864e5); return d <= 0 ? 'Today' : d === 1 ? 'Tomorrow' : `in ${d} days`; };
// 30-minute per-symbol cache for /api/announcements/:sym, same pattern as actionsOf (pfpages.js) for /api/actions/:sym —
// needed here because the Dashboard's Announcements tab now fetches once per held symbol on every render (see below).
const ANNC = {};
async function announcementsOf(sym) { const c = ANNC[sym]; if (c && Date.now() - c.at < 30 * 60e3) return c.list; let list = []; try { const r = await fetch('/api/announcements/' + encodeURIComponent(sym)); list = r.ok ? await r.json() : []; } catch (e) { } ANNC[sym] = { at: Date.now(), list: Array.isArray(list) ? list : [] }; return ANNC[sym].list; }
function loadUpcoming(hs) {
  const held = [...new Set(hs.map(h => h.sym))];
  // Computed live from /api/actions/:sym — the exact same per-symbol feed the Notifications bell reads (notif.js) — instead
  // of the separately pre-built upcoming-events.json snapshot. That snapshot only reflects whatever was upcoming the last
  // time its build script ran, so a stale run both leaves already-past dates showing here and misses real ones the bell
  // already knows about from a fresher announcement. Querying live keeps the two permanently in the same scope.
  const today = new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10), horizon = new Date(Date.now() + 5 * 3600e3 + 120 * 864e5).toISOString().slice(0, 10);
  // actionsOf (pfpages.js) caches each symbol for 30 minutes — reused here rather than a raw fetch, since viewHome's
  // setTimeout calling this on every Dashboard render would otherwise refire one request per held symbol every single
  // time, fast enough to trip the server's per-user rate limit (hit in production 2026-12-22: ~600/min, almost all 429s).
  Promise.all([Promise.all(held.map(sym => actionsOf(sym).then(list => (list || []).slice(0, 12).map(e => ({ ...e, symbol: sym }))))),
    fetch('/api/dividend-watch').then(r => r.json()).catch(() => ({ entries: [] }))]).then(([lists, w]) => {
    const el = $('#upList'); if (!el) return;
    const heldSet = new Set(held), ev = [];
    lists.flat().forEach(e => {
      if (e.dateIssue) return; // flagged by the server build as an implausible parse — never shown as if it were real
      const fromOk = e.bookFrom && e.bookFrom >= today && e.bookFrom <= horizon, toOk = e.bookTo && e.bookTo >= today && e.bookTo <= horizon;
      if (fromOk || toOk) ev.push({ symbol: e.symbol, kind: 'book-closure', date: fromOk ? e.bookFrom : e.bookTo, to: e.bookTo || null, dividends: e.dividends || null, bonusPct: e.bonusPct || null });
      if (e.agm && e.agm >= today && e.agm <= horizon) ev.push({ symbol: e.symbol, kind: e.agmKind || 'AGM', date: e.agm });
    });
    ev.sort((a, b) => a.date.localeCompare(b.date) || a.symbol.localeCompare(b.symbol));
    ev.splice(9);
    // a held symbol whose next dividend already looks overdue against its OWN announcement history — our data may
    // just be missing it (the exchange's own bulk feed can skip one for days even though it's already public
    // elsewhere), so this is a "worth checking manually" nudge, not a confirmed event.
    const overdue = (w.entries || []).filter(e => heldSet.has(e.symbol));
    // when a REIT's own management company has openly confirmed the actual announcement (psx-data/fetch-reit-announcements.js),
    // this says so plainly instead of hedging with "may be" — same alert, now a fact instead of a cadence guess.
    const rows = overdue.map(e => e.confirmed
      ? `<a class="uprow overdue" href="https://www.arifhabibdolmenreit.com/announcements/" target="_blank" rel="noopener"><div class="uptop">${avatar(e.symbol, 'lg')}<span class="upmain"><b>${esc(e.symbol)}</b><span class="upkind">Dividend confirmed, not yet in your records</span></span><span class="updates"><b>✓</b></span></div><div class="upnote">${esc(e.confirmed.title)} · ${shortDay(e.confirmed.date)}</div></a>`
      : `<a class="uprow overdue" href="https://dps.psx.com.pk/announcements/companies" target="_blank" rel="noopener"><div class="uptop">${avatar(e.symbol, 'lg')}<span class="upmain"><b>${esc(e.symbol)}</b><span class="upkind">Dividend may be overdue</span></span><span class="updates"><b>+${e.overdueByDays}d</b></span></div><div class="upnote">Usually every ~${e.typicalIntervalDays}d · last ${shortDay(e.lastDividend)} · check PSX manually</div></a>`)
      .concat(ev.map(e => `<a class="uprow" href="#/stock/${encodeURIComponent(e.symbol)}"><div class="uptop">${avatar(e.symbol, 'lg')}<span class="upmain"><b>${esc(e.symbol)}</b><span class="upkind">${e.kind === 'book-closure' ? 'Book closure' : e.kind === 'AGM' ? 'Annual general meeting' : e.kind}</span></span><span class="updates"><b>${shortDay(e.date)}${e.to && e.to !== e.date ? ' – ' + shortDay(e.to) : ''}</b><small>${esc(daysAway(e.date))}</small></span></div>${e.dividends ? `<span class="notiffacts"><span class="nf nf-div">${esc(e.dividends.map(x => x.pct + '%' + (x.tag ? ' ' + x.tag : '')).join(' + '))} dividend</span></span>` : ''}</a>`));
    el.innerHTML = rows.length ? rows.join('') : '<div class="empty">No book closures or meetings announced for your holdings in the next 120 days.</div>';
  }).catch(() => { const el = $('#upList'); if (el) el.innerHTML = '<div class="empty">Events need the server (node serve.js).</div>'; });
}
// ---- stock page: exchange announcements, grouped by day and turned into labelled cards ----
// PSX announcement text arrives ALL-CAPS with a trailing '|' — readable in the full Announcements tab's own grouped/labelled
// layout, but harder to read as one bare line on the Dashboard. Sentence-cases it there, keeping short real acronyms shouty.
const ANN_KEEP_CAPS = new Set(['AGM', 'EGM', 'EOGM', 'EPS', 'CDC', 'NIL', 'PSX', 'KSE', 'BOD', 'KYC', 'SMS', 'UIN']);
const annText = raw => { const line = String(raw || '').replace(/\|$/, '').trim().replace(/\s*=\s*/g, ': ');
  const out = line.split(/(\s+)/).map(w => /^\s+$/.test(w) || /\d/.test(w) || ANN_KEEP_CAPS.has(w.toUpperCase().replace(/[^A-Z]/g, '')) ? w : w.toLowerCase()).join('');
  return out.replace(/^(\s*)([a-z])/, (_, s, c) => s + c.toUpperCase()); };
let annFilter = 'all', ANN = { sym: null, items: [], fv: 10 };
const annDay = s => { const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
// PSX's own feed occasionally typos the thousands separator as '.' instead of ',' (e.g. "74.654.533" meaning 74,654.533)
// — when more than one '.' shows up, every one but the last is really a grouping mark, same as how ',' is handled below.
const annNum = s => { const m = String(s).match(/\(?-?[\d.,]+\)?/); if (!m) return null; let raw = m[0].replace(/[()]/g, '').replace(/^-/, ''); const dots = (raw.match(/\./g) || []).length;
  if (dots > 1) { const p = raw.split('.'); raw = p.slice(0, -1).join('') + '.' + p.at(-1); } const v = parseFloat(raw.replace(/,/g, '')); return isNaN(v) ? null : (/\(/.test(m[0]) || /^-/.test(m[0]) ? -Math.abs(v) : v); };
const annShort = d => d ? new Date(d + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const ANN_PERIOD = [[/NINE\s*MONTHS?/i, 'Nine months'], [/FIRST\s*QUARTER/i, 'First quarter'], [/SECOND\s*QUARTER/i, 'Second quarter'], [/THIRD\s*QUARTER/i, 'Third quarter'], [/HALF/i, 'Half year'], [/QUARTER/i, 'Quarter'], [/YEAR|YER/i, 'Full year']];
function parseAnnouncements(list) {
  const byDate = {}; list.forEach(r => (byDate[r.date] = byDate[r.date] || []).push(r));
  return Object.entries(byDate).sort((a, b) => b[0].localeCompare(a[0])).map(([date, recs]) => {
    const c = { date, time: recs.map(r => r.time).sort().at(-1), period: null, periodEnd: null, bases: {}, divs: [], bonus: null, right: null, closure: null, agm: null, egm: null, other: [] };
    recs.forEach(r => { const lines = r.lines.map(l => l.replace(/\|/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
      const basis = lines.some(l => /\(UNCONSOLIDATED\)/i.test(l)) ? 'Unconsolidated' : lines.some(l => /\(CONSOLIDATED\)/i.test(l)) ? 'Consolidated' : 'Reported', b = c.bases[basis] = c.bases[basis] || {};
      lines.forEach(l => { let m;
        if (/FINANCIAL RESULT|^FOR THE (YEAR|HALF)/i.test(l) && /ENDED/i.test(l)) { const p = ANN_PERIOD.find(([re]) => re.test(l)); c.period = c.period || (p ? p[1] : 'Result'); c.periodEnd = c.periodEnd || annDay((l.match(/\d{1,2}\/\d{1,2}\/\d{4}/) || [])[0]); }
        else if (/^EPS/i.test(l)) { if (b.eps == null) b.eps = annNum(l.replace(/^EPS\s*=?/i, '')); }
        else if (/AFTER\s*TAXATION/i.test(l)) { const v = annNum(l.split(/MILLION/i).pop()); b.pat = /^LOSS/i.test(l.replace(/^\(\w+\)\s*/, '')) && v > 0 ? -v : v; }
        else if (/BEFORE\s*TAXATION/i.test(l)) { const v = annNum(l.split(/MILLION/i).pop()); b.pbt = /^LOSS/i.test(l.replace(/^\(\w+\)\s*/, '')) && v > 0 ? -v : v; }
        else if (/^DIVIDEND/i.test(l)) { if (/NIL/i.test(l)) c.divs.push({ nil: true }); else if (m = l.match(/=\s*([\d.]+)\s*%?\s*\(?\s*([A-Za-z]+)?\s*\)?/)) c.divs.push({ pct: +m[1], tag: (m[2] || '').toLowerCase() }); }
        else if (m = l.match(/BONUS ISSUE\s*=\s*([\d.]+)/i)) c.bonus = +m[1];
        else if (m = l.match(/RIGHT ISSUE\s*=\s*([\d.]+)/i)) c.right = +m[1];
        else if (m = l.match(/BOOK CLOSURE (FROM|TO)\s*(\d{1,2}\/\d{1,2}\/\d{4})/i)) { c.closure = c.closure || {}; c.closure[m[1].toLowerCase()] = annDay(m[2]); }
        else if (m = l.match(/ANNUAL GENERAL MEETING (WILL BE )?HELD ON\s*(\d{1,2}\/\d{1,2}\/\d{4})/i)) c.agm = { date: annDay(m[2]), held: !m[1] };
        else if (m = l.match(/SCHEDULED FOR\s*(\d{1,2}\/\d{1,2}\/\d{4})/i)) c.egm = { date: annDay(m[1]), text: l };
        else c.other.push(l); }); });
    // PSX's own feed occasionally posts a bare "FINANCIAL RESULT FOR THE YEAR ENDED ..." line with no EPS/profit figures
    // at all (seen for many unrelated companies at the same batch time) — a placeholder, not an actual filed result.
    // Showing it under "Financial result" with an empty table looks like a glitch, so it only counts as a real result
    // once a figure backs it up; otherwise it falls through to "notice" and gets a plain-text line instead.
    const hasRes = Object.values(c.bases).some(b => b.eps != null || b.pat != null || b.pbt != null);
    if (c.period && !hasRes) c.other.push(`${c.period} result for the period ended ${annShort(c.periodEnd)} — announced, figures not yet published.`);
    c.cats = [hasRes && 'result', c.divs.length && 'div', (c.bonus != null || c.right != null) && 'action', c.closure && 'closure', (c.agm || c.egm) && 'meeting'].filter(Boolean); if (!c.cats.length) c.cats = ['notice'];
    const t = today(), last = [c.closure && c.closure.from, c.closure && c.closure.to, c.agm && c.agm.date, c.egm && c.egm.date].filter(Boolean); c.upcoming = last.some(d => d >= t); return c; });
}
const ANN_LABEL = { result: ['Financial result', 'res'], div: ['Dividend', 'div'], action: ['Corporate action', 'act'], closure: ['Book closure', 'clo'], meeting: ['Meeting', 'mtg'], notice: ['Notice', 'oth'] };
const divTag = t => ({ f: 'Final', i: 'Interim (1st)', ii: 'Interim (2nd)', iii: 'Interim (3rd)', iv: 'Interim (4th)' }[t] || (t ? t.toUpperCase() : 'Dividend'));
const annFact = (label, value, sub) => `<div class="af"><span>${label}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
function annCard(c) {
  const rows = Object.entries(c.bases).filter(([, b]) => b.eps != null || b.pat != null || b.pbt != null), mil = v => v == null ? '—' : `<span class="${v < 0 ? 'dn' : ''}">${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 1 })}</span>`;
  const wd = new Date(c.date + 'T00:00').toLocaleDateString('en-GB', { weekday: 'long' });
  const badges = c.cats.map(k => `<span class="abdg ${ANN_LABEL[k][1]}">${ANN_LABEL[k][0]}${k === 'result' && c.period ? ' · ' + c.period : ''}</span>`).join('') + (c.upcoming ? '<span class="abdg up">Upcoming</span>' : '');
  const fv = ANN.fv || 10, facts = [];
  c.divs.forEach(d => facts.push(d.nil ? annFact('Dividend', 'None declared') : annFact('Dividend', `${d.pct}%`, `${divTag(d.tag)} · about Rs ${(d.pct / 100 * fv).toFixed(2)} a share${fv !== 10 ? ` (Rs ${fv} face value)` : ' on a Rs 10 face value'}`)));
  if (c.bonus != null) facts.push(annFact('Bonus shares', `${c.bonus}%`, `${(c.bonus / 10).toFixed(2)} new share for each 10 held`));
  if (c.right != null) facts.push(annFact('Right shares', `${c.right}%`));
  if (c.closure) facts.push(annFact('Book closure', c.closure.from && c.closure.to ? `${annShort(c.closure.from)} to ${annShort(c.closure.to)}` : annShort(c.closure.from || c.closure.to), 'shares bought after this period do not get the payout'));
  if (c.agm) facts.push(annFact('Annual general meeting', annShort(c.agm.date), c.agm.date < today() ? 'held' : 'scheduled'));
  if (c.egm) facts.push(annFact('Extraordinary meeting', annShort(c.egm.date)));
  return `<article class="annc ${c.upcoming ? 'soon' : ''}" id="ann-${c.date}"><header><div class="annc-date"><b>${annShort(c.date)}</b><small>${wd} · ${esc(c.time || '')}</small></div><div class="annc-badges">${badges}</div></header>
    ${rows.length ? `<div class="annc-res"><div class="annc-sub">${c.period ? c.period + ' result' : 'Result'}${c.periodEnd ? ' · period ended ' + annShort(c.periodEnd) : ''}</div><div class="scroll"><table><tr><th>Basis</th><th>EPS (Rs)</th><th>Profit after tax (Rs million)</th><th>Profit before tax (Rs million)</th></tr>${rows.map(([k, b]) => `<tr><td>${k}</td><td><b>${b.eps == null ? '—' : b.eps.toFixed(2)}</b></td><td>${mil(b.pat)}</td><td>${mil(b.pbt)}</td></tr>`).join('')}</table></div></div>` : ''}
    ${facts.length ? `<div class="annc-facts">${facts.join('')}</div>` : ''}${c.other.length ? `<ul class="annc-other">${c.other.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}</article>`;
}
function annSummary(items) {
  const res = items.find(c => c.cats.includes('result')), eps = res && Object.values(res.bases).map(b => b.eps).find(v => v != null), pat = res && Object.values(res.bases).map(b => b.pat).find(v => v != null),
    div = items.find(c => c.divs.some(d => !d.nil)), d = div && div.divs.find(x => !x.nil), next = [...items].reverse().find(c => c.upcoming);
  const tile = (l, v, s) => `<div class="card"><div class="lbl">${l}</div><div class="val">${v}</div><small class="lbl">${s}</small></div>`;
  return `<div class="grid g3 annsum">${tile('Latest result', res ? `${res.period || 'Result'}${eps != null ? ' · EPS ' + eps.toFixed(2) : ''}` : '—', res ? `announced ${annShort(res.date)}${pat != null ? ' · profit after tax Rs ' + Math.abs(pat).toLocaleString('en-US', { maximumFractionDigits: 0 }) + ' million' : ''}` : 'no result in the saved archive')}
    ${tile('Latest dividend', d ? `${d.pct}% ${divTag(d.tag).toLowerCase()}` : '—', d ? `announced ${annShort(div.date)}` : 'none in the saved archive')}
    ${tile('Next event', next ? (next.closure && next.closure.from >= today() ? 'Book closure ' + annShort(next.closure.from) : next.agm && next.agm.date >= today() ? 'AGM ' + annShort(next.agm.date) : next.egm && next.egm.date >= today() ? 'Meeting ' + annShort(next.egm.date) : 'Upcoming') : '—', next ? `from the ${annShort(next.date)} announcement` : 'nothing scheduled')}</div>`;
}
function drawAnnouncements() {
  const box = $('#anBox'); if (!box) return; const all = ANN.items, f = {
    all: () => true, result: c => c.cats.includes('result'), div: c => c.cats.includes('div'), action: c => c.cats.some(k => ['action', 'closure'].includes(k)), meeting: c => c.cats.includes('meeting'), notice: c => c.cats.includes('notice') };
  const chips = [['all', 'All'], ['result', 'Financial results'], ['div', 'Dividends'], ['action', 'Bonus, rights and book closures'], ['meeting', 'Meetings'], ['notice', 'Other notices']].map(([k, l]) => [k, l, all.filter(f[k]).length]).filter(([k, , n]) => k === 'all' || n);
  if (!chips.some(c => c[0] === annFilter)) annFilter = 'all'; const shown = all.filter(f[annFilter]);
  box.innerHTML = `${annSummary(all)}<div class="pill annchips" role="group" aria-label="Filter announcements" style="flex-wrap:wrap;margin:14px 0 10px">${chips.map(([k, l, n]) => `<button data-annf="${k}" class="${k === annFilter ? 'on' : ''}">${l} <span class="lbl">${n}</span></button>`).join('')}</div>
    <div class="annlist">${shown.slice(0, 40).map(annCard).join('') || '<div class="empty">No announcements in this category.</div>'}</div>${shown.length > 40 ? `<div class="lbl" style="margin-top:8px">Showing the latest 40 of ${shown.length}.</div>` : ''}
    <div class="lbl note" style="margin-top:10px">Source: Pakistan Stock Exchange announcements, grouped by day. Dividend rates are percentages of the face value (Rs ${ANN.fv || 10} for this company). Not investment advice.</div>`;
  box.querySelectorAll('[data-annf]').forEach(b => b.onclick = () => { annFilter = b.dataset.annf; drawAnnouncements(); });
  if (annScrollTo) { const want = annScrollTo; annScrollTo = null; setTimeout(() => { const el = document.getElementById('ann-' + want); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.add('annc-flash'); setTimeout(() => el.classList.remove('annc-flash'), 2200); } }, 50); }
}
function loadAnnouncements(sym) {
  fetch('/api/announcements/' + encodeURIComponent(sym)).then(r => r.json()).then(a => { const box = $('#anBox'); if (!box) return;
    if (!a.length) { box.innerHTML = '<div class="empty">No announcements saved for this company.</div>'; return; }
    ANN = { sym, items: parseAnnouncements(a), fv: 10 }; drawAnnouncements();
    faceOf(sym).then(fv => { if (ANN.sym === sym) { ANN.fv = fv; drawAnnouncements(); } }); }).catch(() => { });
}

const link = (href, t, d) => `<a class="card row" href="${href}"><div><b>${t}</b><div class="lbl">${d}</div></div><span>›</span></a>`;
const SI = {
  theme: '<path d="M12 3a9 9 0 1 0 9 9c0-.5 0-1-.1-1.4A5.5 5.5 0 0 1 12.4 3.1 9 9 0 0 0 12 3z"/>', eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>', plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>', briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>', backup: '<path d="M4 7a8 3 0 0 1 16 0v10a8 3 0 0 1-16 0z"/><path d="M4 7a8 3 0 0 0 16 0M4 12a8 3 0 0 0 16 0"/>',
  bell: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8z"/><path d="M10 20a2 2 0 0 0 4 0"/>', out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>', help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>', reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>', cloud: '<path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10a4 4 0 0 1-.5 8z"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>' };
const sIco = (k, tone = '') => `<span class="sico ${tone}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SI[k]}</svg></span>`;
const sRow = (k, title, sub, o = {}) => { const tag = o.href ? 'a' : 'button', at = (o.href ? `href="${o.href}"` : 'type="button"') + (o.id ? ` id="${o.id}"` : '') + (o.cls ? ` class="srow ${o.cls}"` : ' class="srow"') + (o.data ? ' ' + o.data : '');
  return `<${tag} ${at}>${sIco(k, o.tone)}<span class="stx"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>${o.right || '<span class="schev">›</span>'}</${tag}>`; };
const sSwitch = on => `<span class="sw${on ? ' on' : ''}" role="switch" aria-checked="${!!on}"><i></i></span>`;
const sGroup = (title, rows) => `<section class="sgrp"><h2>${title}</h2><div class="card slist">${rows.join('')}</div></section>`;
// ---- Reset account: choose "trades only" or "whole account", then confirm with the account password ----
function resetSheet() {
  const u = typeof CLOUD !== 'undefined' && CLOUD.user, pw = !!(u && (u.providerData || []).some(p => p.providerId === 'password')), google = !!(u && !pw && (u.providerData || []).some(p => p.providerId === 'google.com'));
  const st = { mode: 'trades' };
  const sh = $('#sheet'); sh.oninput = null; sh.onchange = null; sh.className = 'sheet pfsheet'; delete sh.dataset.prof;
  const nTr = S.portfolios.reduce((n, p) => n + (p.trades || []).length, 0), nPf = S.portfolios.length;
  const opt = (k, t, d) => `<button type="button" class="rsopt" data-rs="${k}" aria-pressed="false"><span class="rsdot"></span><span class="stx"><b>${t}</b><small>${d}</small></span></button>`;
  sh.innerHTML = `<div class="rs-head"><span class="sico dn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SI.reset}</svg></span><b>Reset account</b><small>This cannot be undone. Take a backup first if you might want your data back.</small></div>
    <div class="rsopts">${opt('trades', 'Trades only', `Deletes all ${nTr} trades, dividends and cash entries in your ${nPf} portfolio${nPf === 1 ? '' : 's'}. The portfolios, their pictures and settings stay.`)}${opt('all', 'Whole account', 'Deletes every portfolio with all its trades, dividends and cash, plus your watchlist and alerts. Your profile and theme stay.')}</div>
    <div class="rsconf" id="rsConf" hidden>
      ${pw ? '<label class="pf-field"><span>Enter your password to confirm</span><input id="rsPw" type="password" autocomplete="current-password" placeholder="Password"></label>'
        : google ? '<div class="lbl rs-note">Your account signs in with Google. You will be asked to confirm with Google.</div>'
        : '<label class="pf-field"><span>Type RESET to confirm</span><input id="rsPw" autocomplete="off" placeholder="RESET"></label>'}
      <div class="rs-err" id="rsErr" role="alert"></div>
    </div>
    <button type="button" class="pf-main rs-go" id="rsGo" disabled>Choose what to reset</button>
    <div class="pf-foot"><button type="button" class="pf-link" id="rsCancel">Cancel</button></div>`;
  $('#modal').classList.remove('hidden'); $('#rsCancel').onclick = closeForm;
  const go = $('#rsGo'), err = $('#rsErr'), inp = $('#rsPw'), ready = () => { go.disabled = !st.mode || (!!inp && !(pw ? inp.value : inp.value.trim().toUpperCase() === 'RESET')); };
  sh.querySelectorAll('[data-rs]').forEach(b => b.onclick = () => { st.mode = b.dataset.rs; sh.querySelectorAll('[data-rs]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); $('#rsConf').hidden = false; go.textContent = st.mode === 'all' ? 'Reset whole account' : 'Reset trades'; err.textContent = ''; ready(); if (inp) inp.focus(); });
  if (inp) inp.oninput = () => { err.textContent = ''; ready(); };
  const run = async () => {
    go.disabled = true; err.textContent = '';
    try {
      if (pw) { const cred = firebase.auth.EmailAuthProvider.credential(u.email, inp.value); await u.reauthenticateWithCredential(cred); }
      else if (google) await u.reauthenticateWithPopup(new firebase.auth.GoogleAuthProvider());
    } catch (e) { err.textContent = (typeof AUTH_ERR !== 'undefined' && AUTH_ERR[e.code]) || (e.code === 'auth/wrong-password' || e.code === 'auth/invalid-credential' ? 'That password is not correct.' : e.code === 'auth/popup-closed-by-user' ? '' : 'Could not confirm your identity. Please try again.'); ready(); return; }
    if (st.mode === 'all') { const keep = { name: S.name, avatar: S.avatar, theme: S.theme, privacy: S.privacy }; Object.keys(S).forEach(k => delete S[k]); Object.assign(S, { home: 'all', watch: [], zakat: { ...ZAKAT }, portfolios: [] }, Object.fromEntries(Object.entries(keep).filter(([, v]) => v != null))); }
    else S.portfolios.forEach(p => { p.trades = []; p.dividends = []; p.cashLog = []; p.cash = 0; p.deposits = 0; p.fixed = {}; });
    save(); closeForm(); location.hash = '#/home'; render();
  };
  go.onclick = run; if (inp) inp.onkeydown = e => { if (e.key === 'Enter' && !go.disabled) run(); };
}
function viewSettings() {
  const u = typeof CLOUD !== 'undefined' && CLOUD.user, cloud = typeof cloudOn === 'function' && cloudOn(), th = THEMES.find(t => t.id === themeId());
  const sw = '<span class="thdots">' + th.sw.map(c => '<i style="background:' + c + '"></i>').join('') + '</span>';
  const groups = [
    sGroup('Appearance', [sRow('theme', 'Theme', themeLabel(), { id: 'themeBtn', right: sw + '<span class="schev">›</span>' })]),
    sGroup('Data', [sRow('backup', 'Backup & restore', 'Save or bring back all your portfolios', { href: '#/backup' }),
      sRow('cloud', 'Sync', u ? 'Signed in as ' + esc(u.email || '') + ' · ' + esc((CLOUD && CLOUD.status) || 'Synced') : cloud ? 'Not signed in' : 'Saved on this device only', { cls: 'static', right: '' }),
      sRow('reset', 'Reset account', 'Clear your trades only, or the whole account', { id: 'resetData', tone: 'dn', cls: 'srow dn' })]),
    sGroup('Tools', [sRow('calc', 'CAGR calculator', 'Average yearly growth between two values', { href: '#/cagr' }), sRow('calc', 'SIP calculator', 'Monthly SIP, lump sum, or both', { href: '#/sip' }), sRow('calc', 'X-rate calculator', 'Price after a dividend or bonus', { href: '#/xrate' })]),
    sGroup('Alerts', [sRow('bell', 'Alerts', alActiveCount() ? alActiveCount() + ' active price alert' + (alActiveCount() === 1 ? '' : 's') : 'Get told when a stock reaches your price', { href: '#/alerts' })]),
    sGroup('Help', [sRow('help', 'About & feedback', 'Roadmap, bug reports and feature requests', { href: '#/support' }), sRow('chat', 'Community', 'Channels for Zarfolio users (coming soon)', { href: '#/community' })])
  ];
  if (u) groups.push(sGroup('Account', [sRow('out', 'Sign out', 'Your data stays safe in your account', { cls: 'srow dn js-signout', tone: 'dn', right: '' })]));
  return `<h1 class="${isM() ? 'm-title' : ''}">Settings</h1>${profileRow()}<div class="setgrid">${groups.join('')}</div>`;
}
const viewImport = pre => `<a href="#/settings" class="sub">← Settings</a><h1>Import</h1>${importCard(pre)}`;
const viewBackup = () => `<a href="#/settings" class="sub">← Settings</a><h1>Backup & restore</h1>${backupCard()}`;
const viewAlerts = () => alertsView();
const viewPrefs = () => `<a href="#/settings" class="sub">← Settings</a><h1>Portfolio Preferences</h1><div class="card"><div class="lbl">Home portfolio</div><select id="homeSel">${S.portfolios.length > 1 ? `<option value="all" ${S.home === 'all' ? 'selected' : ''}>All portfolios (combined)</option>` : ''}${S.portfolios.map(p => `<option value="${p.id}" ${p.id === S.home ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
  <div class="lbl">Default benchmark</div><select><option>KSE-100</option></select></div>`;
const viewCommunity = () => `<h1>Community</h1><div class="sub">Zarfolio community channels are not set up yet.</div><div class="card"><b>Coming soon</b><p class="lbl">Tutorials, market updates and a chat group for Zarfolio users will be listed here once they exist. Until then, feedback and bug reports are welcome on the <a href="#/support">Support</a> page.</p></div>`;
const viewSupport = () => `<h1>Support Zarfolio</h1><div class="card"><p>Zarfolio is a personal portfolio tracker for the Pakistan Stock Exchange. Gold and silver tracking is planned next.</p><p class="lbl">Feature requests and bug reports are welcome.</p></div>`;
const viewCreate = () => { setTimeout(createPfSheet); return typeof viewPortfolios === 'function' ? viewPortfolios() : ''; }; // creating a portfolio is a popup now (createPfSheet, pfpages.js)
function viewEditOld(id) { const pf = getPf(id); if (!pf) return viewCreate();
  return `<a href="#/portfolio/${pf.id}" class="sub">← ${esc(pf.name)}</a><h1>Edit portfolio</h1><div class="card"><input id="ep_name" value="${esc(pf.name)}"><div class="row"><button class="ghost dn" id="ep_del">Delete portfolio</button><button id="ep_ok">Save</button></div></div>`; }

// ---- router ----
// ---- themes: dark, light, periwinkle (light base + data-skin) and auto (follows the device) ----
const THEMES = [
  { id: 'teal', name: 'Light', sw: ['#ffffff', '#e5e9eb', '#014a4f'] },
  { id: 'tealdark', name: 'Dark', sw: ['#091214', '#0e1b1e', '#33bfb0'] },
  { id: 'classic', name: 'Classic', sw: ['#f3f4f6', '#ffffff', '#111827'] },
  { id: 'midnight', name: 'Midnight', sw: ['#071019', '#0c1726', '#3f9d9a'] },
  { id: 'azure', name: 'Azure', sw: ['#f5f7fb', '#ffffff', '#3b6ef5'] },
  { id: 'auto', name: 'Match my device', sw: ['#091214', '#ffffff', '#33bfb0'] }
];
const themeMq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
const themeId = () => THEMES.some(t => t.id === S.theme) ? S.theme : S.theme === 'dark' ? 'tealdark' : 'teal', // a new visitor gets Light; an earlier Dark or Periwinkle choice moves to the new Dark or Light
   themeInfo = () => THEMES.find(t => t.id === themeId());
const themeLabel = () => themeId() === 'auto' ? 'Match my device (' + (themeMq && themeMq.matches ? 'dark' : 'light') + ' now)' : themeInfo().name;
// the little accent mark on the side menu slides to the page you are on
function moveNavInd() {
  const side = document.querySelector('.side'); if (!side) return; let ind = side.querySelector('.side-ind'); if (!ind) { ind = document.createElement('i'); ind.className = 'side-ind'; ind.setAttribute('aria-hidden', 'true'); side.appendChild(ind); }
  // .side's own CSS now always sets position:relative (desktop's @media overrides it to fixed) — an inline style set
  // here used to beat that @media override permanently once set at a mobile width, leaving the sidebar unpinned for good
  const on = side.querySelector('a.on'); if (!on || getComputedStyle(side).display === 'none') { ind.style.opacity = 0; return; }
  ind.style.opacity = 1; ind.style.height = on.offsetHeight + 'px'; ind.style.transform = 'translateY(' + on.offsetTop + 'px)';
}
addEventListener('resize', () => { try { moveNavInd(); } catch (e) { } });
function themeApply() {
  const id = themeId(), root = document.documentElement, dark = id === 'dark' || id === 'midnight' || id === 'tealdark' || (id === 'auto' && !!(themeMq && themeMq.matches));
  root.dataset.theme = dark ? 'dark' : 'light'; if (id === 'periwinkle' || id === 'azure' || id === 'midnight' || id === 'teal' || id === 'tealdark') root.dataset.skin = id; else if (id === 'auto' && dark) root.dataset.skin = 'tealdark'; else delete root.dataset.skin;
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = id === 'periwinkle' ? '#e2e5f3' : id === 'azure' ? '#f5f7fb' : id === 'midnight' ? '#071019' : id === 'teal' ? '#ffffff' : id === 'tealdark' ? '#091214' : dark ? '#090c11' : '#f3f4f6';
}
if (themeMq && themeMq.addEventListener) themeMq.addEventListener('change', () => { if (themeId() === 'auto') { themeApply(); render(); } });
function themeCycle() { const ids = ['teal', 'tealdark', 'classic', 'midnight', 'azure'], cur = themeId() === 'auto' ? (themeMq && themeMq.matches ? 'dark' : 'light') : themeId(); S.theme = ids[(ids.indexOf(cur) + 1) % ids.length]; save(); render(); }
const TH_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>', TH_DEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>';
// the ◐ button in the top bar: a small popup with one round icon per theme
function themePop(btn) {
  const old = document.getElementById('thPop'); if (old) { old.remove(); return; }
  const cur = themeId(), pop = document.createElement('div'); pop.id = 'thPop'; pop.setAttribute('role', 'radiogroup'); pop.setAttribute('aria-label', 'Theme');
  pop.innerHTML = THEMES.map(t => '<button type="button" class="thdot' + (t.id === cur ? ' on' : '') + '" data-th="' + t.id + '" role="radio" aria-checked="' + (t.id === cur) + '" aria-label="' + t.name + '" title="' + t.name + '" style="background:' + (t.id === 'auto' ? 'linear-gradient(135deg,' + t.sw[0] + ' 50%,' + t.sw[1] + ' 50%)' : 'linear-gradient(135deg,' + t.sw[0] + ' 0 50%,' + t.sw[2] + ' 50% 100%)') + '">' + (t.id === cur ? TH_CHECK : '') + '</button>').join('');
  document.body.appendChild(pop);
  const r = btn.getBoundingClientRect(); pop.style.top = Math.round(r.bottom + 8) + 'px'; pop.style.right = Math.max(8, Math.round(innerWidth - r.right)) + 'px';
  const close = () => { pop.remove(); document.removeEventListener('click', away, true); document.removeEventListener('keydown', esc, true); };
  const away = e => { if (!pop.contains(e.target) && e.target !== btn) close(); }, esc = e => { if (e.key === 'Escape') close(); };
  pop.onclick = e => { const b = e.target.closest('[data-th]'); if (!b) return; S.theme = b.dataset.th; save(); close(); render(); };
  setTimeout(() => { document.addEventListener('click', away, true); document.addEventListener('keydown', esc, true); });
}
function themeSheet() {
  const cur = themeId();
  $('#sheet').oninput = null; $('#sheet').onchange = null; $('#sheet').className = 'sheet'; delete $('#sheet').dataset.prof;
  $('#sheet').innerHTML = '<div class="thgrid" role="radiogroup" aria-label="Theme">' + THEMES.map(t => '<button type="button" class="thtile' + (t.id === cur ? ' on' : '') + '" data-th="' + t.id + '" role="radio" aria-checked="' + (t.id === cur) + '" aria-label="' + t.name + '" title="' + t.name + '" style="background:' + (t.id === 'auto' ? 'linear-gradient(135deg,' + t.sw[0] + ' 50%,' + t.sw[1] + ' 50%)' : t.sw[0]) + '">'
    + (t.id === 'auto' ? '<span class="tdev">' + TH_DEV + '</span>' : '<span class="tp"><i style="background:' + t.sw[1] + '"></i><i style="background:' + t.sw[2] + '"></i><i style="background:' + t.sw[2] + ';opacity:.5"></i></span>') + (t.id === cur ? '<span class="tck">' + TH_CHECK + '</span>' : '') + '</button>').join('') + '</div><div class="row" style="margin-top:10px"><button class="ghost" id="fcancel" aria-label="Close">✕</button></div>';
  $('#modal').classList.remove('hidden'); $('#fcancel').onclick = closeForm;
  $('#sheet').querySelectorAll('[data-th]').forEach(b => b.onclick = () => { S.theme = b.dataset.th; save(); closeForm(); render(); });
}
function render() {
  { const q = (location.hash || '').split('/'); if (['cash', 'deductions', 'edit'].includes(q[1])) { const pf = getPf(q[2]) || getPf(S.home) || S.portfolios[0]; if (pf) { pfTab = q[1] === 'edit' ? 'settings' : q[1]; location.replace('#/portfolio/' + pf.id); return; } } } // these pages are tabs of the portfolio now
  if ((location.hash || '').split('/')[1] === 'analytics') { const q = location.hash.split('/'); if (q[2] && AN_TABS.some(t => t[0] === q[2])) anTab = q[2]; pfTab = 'analytics'; const pf = getPf(q[3]) || getPf(anPf) || getPf(S.home) || S.portfolios[0]; location.replace('#/portfolio/' + (pf ? pf.id : '')); return; } // analytics lives inside each portfolio now
  const parts = (location.hash || '#/home').split('/'), page = parts[1] || 'home', a = parts[2], b = parts[3], c = parts[4];
  document.querySelectorAll('[data-nav]').forEach(x => x.classList.toggle('on', x.dataset.nav === (['cash', 'deductions', 'create', 'edit'].includes(page) ? 'portfolio' : ['zakat', 'cagr', 'sip', 'xrate', 'import', 'backup', 'pictures', 'profile', 'alerts', 'prefs', 'community'].includes(page) ? 'settings' : page)));
  themeApply(); moveNavInd();
  const views = { search: viewSearch, watchlist: viewWatchlist, stock: () => viewStockPage(decodeURIComponent(a || '')), home: viewHome, portfolio: () => a ? viewPortfolio(a, b === 'stock' ? c : null) : viewPortfolios(), analytics: viewAnalytics, market: viewMarket, cash: () => viewCash(a), deductions: () => viewDeductions(a),
    zakat: viewZakat, cagr: viewCagr, sip: viewSip, xrate: viewXrate, settings: viewSettings, import: () => viewImport(a), backup: viewBackup, profile: viewProfile, pictures: viewProfile, alerts: viewAlerts, prefs: viewPrefs, community: viewCommunity, support: viewSupport, create: viewCreate, edit: () => viewEdit(a) };
  const v = $('#view'); v.innerHTML = (views[page] || viewHome)(); paintTopPf(page, a); paintPfSel(); paintProfile(); try { showIndex(); } catch (e) { } try { updateMPfIdx(); } catch (e) { } centerActiveTab(); { const tb = $('#tickerbar'); if (tb) tb.hidden = page !== 'home'; }
  if (page === 'stock') loadAnnouncements(decodeURIComponent(a || ''));
  const on = (sel, fn) => v.querySelectorAll(sel).forEach(el => el.onclick = e => { e.preventDefault(); fn(el); });
  on('[data-r]', el => { range = el.dataset.r; render(); }); on('[data-pt]', el => { pfTab = el.dataset.pt; render(); }); on('[data-hm]', el => { hMode = el.dataset.hm; render(); });
  on('[data-ht]', el => { hType = el.dataset.ht; render(); }); on('[data-at]', el => { anTab = el.dataset.at; render(); }); on('[data-mt]', el => { if (el.dataset.mt === 'watch') { location.hash = '#/watchlist'; return; } mkTab = el.dataset.mt; render(); });
  on('[data-lt]', el => { ledType = el.dataset.lt; render(); }); const cashPf = () => getPf(location.hash.split('/')[2]) || S.portfolios[0]; on('#cashAdd2', () => cashForm(cashPf())); on('#cashPast', () => cashForm(cashPf(), 'PAST')); on('[data-cedit]', el => cashForm(cashPf(), 'DEPOSIT', cashPf().cashLog.find(x => x.id === el.dataset.cedit))); on('[data-iedit]', el => editImportedRow(cashPf(), +el.dataset.iedit)); on('[data-idel]', async el => { if (await deleteImportedRow(cashPf(), +el.dataset.idel)) { save(); render(); } }); on('[data-irestore]', el => { setImportedEdit(cashPf(), +el.dataset.irestore, null); save(); render(); }); on('[data-cdel]', async el => { if (await deleteCash(cashPf(), el.dataset.cdel)) { save(); render(); } }); on('[data-dt]', el => { dedTab = el.dataset.dt; render(); });
  on('[data-w]', el => { const s = el.dataset.w; if (S.watch.includes(s)) watchRemove(s); else watchAdd(s); render(); });
  const qi = $('#q'); if (qi) qi.oninput = () => { q = qi.value; render(); };
  const t = $('#themeBtn'); if (t) t.onclick = e => { e.preventDefault(); themeSheet(); };
  const rd = $('#resetData'); if (rd) rd.onclick = e => { e.preventDefault(); resetSheet(); };
  const hs = $('#homeSel'); if (hs) hs.onchange = () => { S.home = hs.value; save(); };
  document.querySelectorAll('#np_kind [data-k]').forEach(b => b.onclick = () => { document.querySelectorAll('#np_kind button').forEach(x => x.classList.toggle('on', x === b)); const m = b.dataset.k === 'metals'; $('#np_cash').classList.toggle('hidden', m); $('#np_name').placeholder = m ? 'Portfolio name, e.g. Gold' : 'Portfolio name'; });
  const np = $('#np_ok'); if (np) np.onclick = () => { const n = $('#np_name').value.trim(); if (!n) { $('#np_err').textContent = 'Give the portfolio a name.'; return; } if (S.portfolios.some(p => p.name.toLowerCase() === n.toLowerCase())) { $('#np_err').textContent = 'You already have a portfolio with that name.'; return; } const id = uid(); const kind = ($('#np_kind .on') || {}).dataset?.k === 'metals' ? 'metals' : 'stocks', c0 = kind === 'metals' ? 0 : (+$('#np_cash').value || 0); S.portfolios.push({ id, name: n, kind, cash: c0, deposits: c0, trades: [], dividends: [], fixed: {} }); save(); location.hash = '#/portfolio/' + id; };
  const ep = $('#ep_ok'); if (ep) ep.onclick = () => { getPf(a).name = $('#ep_name').value.trim() || getPf(a).name; save(); render(); };
  const ed = $('#ep_del'); if (ed) ed.onclick = async () => { const dp = getPf(a); if (await askConfirm({ title: `Delete ${dp ? dp.name : 'this portfolio'}?`, text: dp ? `${dp.trades.length} trade${dp.trades.length === 1 ? '' : 's'}, ${(dp.dividends || []).length} dividend${(dp.dividends || []).length === 1 ? '' : 's'} and its cash entries will be removed for good. This cannot be undone.` : 'This cannot be undone.', ok: 'Delete portfolio' })) { S.portfolios = S.portfolios.filter(p => p.id !== a); if (S.home === a) S.home = S.portfolios[0]?.id; save(); location.hash = '#/home'; } };
  bindImport();
}
// ---- live prices (needs `node serve.js`; falls back to the saved prices if the proxy or PSX is unreachable) ----
let liveAt = null, SECT = null, INDICES = [], MARKET = null, KSE_WT = null;
fetch('/api/market-daily').then(r => r.ok ? r.json() : null).then(m => { MARKET = m; }).catch(() => { });
fetch('/api/kse-weights').then(r => r.ok ? r.json() : null).then(m => { if (m && Object.keys(m).length) KSE_WT = m; }).catch(() => { }); // real PSX-published index weights, symbol -> weight %; falls back to the market-cap estimate in health.js if this hasn't loaded
const kseHtml = () => { const pts = Number.isFinite(KSE100.points) ? KSE100.points : KSE100.value - KSE100.value / (1 + KSE100.change / 100), up = KSE100.change >= 0, v = KSE100.volume > 0 ? KSE100.volume : null,
    ico = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${up ? '<path d="M2 11l4-4 3 3 5-6M10 4h4v4"/>' : '<path d="M2 5l4 4 3-3 5 6M10 12h4V8"/>'}</svg>`;
  return `<span class="kx-n">KSE100</span><b class="kx-v">${KSE100.value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b><span class="kx-c ${cls(KSE100.change)}">${ico}${pts >= 0 ? '+' : '−'}${Math.abs(pts).toLocaleString(undefined, { maximumFractionDigits: 2 })}(${Math.abs(KSE100.change).toFixed(2)}%)</span>${v ? `<span class="kx-vol" title="KSE-100 shares traded today">· Vol ${(v / 1e6).toFixed(2)}M</span>` : ''}<button type="button" id="kxMore" class="kx-more" aria-label="Other indices" aria-expanded="false">⌄</button>`; };
const showIndex = () => { const t = $('#indexTicker'); if (!t) return; const spot = typeof mpIsMetalsCtx === 'function' && mpIsMetalsCtx(); t.innerHTML = spot ? spotHtml() : kseHtml(); t.setAttribute('role', 'button'); t.setAttribute('tabindex', '0'); t.setAttribute('aria-label', spot ? 'Gold and silver spot prices' : 'KSE-100 and other indices'); const p = $('#kxPanel'); if (p && !p.hidden && typeof kxFill === 'function') kxFill(); };
// ---- live status: market sessions (from /api/market-status) + feed freshness decide what the badge says ----
let MKT = { state: 'unknown' }, offline = false, feedLive = true, lastPriceAt = 0, lastSig = '';
const dayName = n => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][(new Date(Date.now() + 5 * 3600e3).getUTCDay() + n) % 7];
function liveState() {
  if (offline) return { k: 'offline', label: 'Offline', tip: 'Cannot reach the Zarfolio server, so saved prices are shown. Start it with node serve.js.' };
  const upd = liveAt ? new Date(liveAt).toLocaleTimeString() : 'not yet', ageMin = liveAt ? (Date.now() - liveAt) / 60000 : null, nx = MKT.next ? (MKT.next.day === 0 ? '' : dayName(MKT.next.day) + ' ') + MKT.next.at : '';
  const sess = (MKT.sessionsToday || []).join(', ');
  if (MKT.state === 'open') {
    if (!feedLive) return { k: 'delayed', label: 'Delayed', tip: 'Market is open but the exchange feed could not be reached; showing the last saved data.' };
    if (ageMin != null && ageMin > 3) return { k: 'delayed', label: 'Delayed', tip: `Market is open but prices were last refreshed ${Math.round(ageMin)} min ago (${upd}).` };
    return { k: 'open', label: 'Live', tip: `Market open (prices are moving). Prices updated ${upd} and refresh every minute. Today's sessions: ${sess} PKT.` };
  }
  if (MKT.state === 'break') return { k: 'break', label: 'Break', tip: `Between sessions. Trading resumes ${nx} PKT. Prices as of ${upd}.` };
  if (MKT.state === 'preopen') return { k: 'preopen', label: 'Pre-open', tip: `The market opens ${nx} PKT. Showing the last close (updated ${upd}).` };
  if (MKT.state === 'closed') return { k: 'closed', label: MKT.holiday ? 'Holiday' : 'Closed', tip: `${MKT.holiday ? 'Market closed today: ' + MKT.holiday.name + (MKT.holiday.tentative ? ' (follows the moon sighting)' : '') + '.' : 'Market closed.'} Next session ${nx} PKT. Prices as of ${upd}.` };
  return { k: 'closed', label: liveAt ? 'Updated' : 'Connecting…', tip: 'Checking the market status…' };
}
function paintLive() {
  if (typeof showIndex === 'function' && KSE100 && KSE100.value) showIndex(); const s = liveState(), tag = $('#liveTag'); if (tag) { tag.className = 'lv ' + s.k; tag.innerHTML = `<i class="lvdot"></i>${s.label}`; tag.title = s.tip; }
  const c = $('#pcLive'); if (c) { c.textContent = s.label; c.parentElement.className = 'livechip ' + s.k; c.parentElement.title = s.tip; }
  updateMPfIdx();
}
// Small KSE-100 + open/closed badge for mobile, top bar — shown only inside a stocks portfolio page (requested: "on top beside
// settings button" there), not on every page like the desktop .index.kx widget. Same liveState()/KSE100 the rest of the app uses.
function mPfIdxHtml() { const s = liveState(), up = KSE100.change >= 0;
  return `<span class="lv ${s.k}" title="${esc(s.tip)}"><i class="lvdot"></i>${s.label}</span><b>KSE100</b> ${KSE100.value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span class="${cls(KSE100.change)}">${up ? '+' : '−'}${Math.abs(KSE100.change).toFixed(2)}%</span>`; }
function updateMPfIdx() {
  const el = $('#mPfIdx'); if (!el) return;
  const q = (location.hash || '').split('/'), pf = typeof isM === 'function' && isM() && q[1] === 'portfolio' && q[2] ? getPf(q[2]) : null;
  const show = !!(pf && (pf.kind || 'stocks') === 'stocks' && KSE100 && KSE100.value);
  el.hidden = !show; if (show) el.innerHTML = mPfIdxHtml();
}
async function refreshMarket() { try { const r = await fetch('/api/market-status'); if (!r.ok) throw new Error(r.status); MKT = await r.json(); offline = false; } catch (e) { offline = true; } paintLive(); }
async function liveTick(force) {
  const was = MKT.state; await refreshMarket(); if (offline) return;
  const due = MKT.state === 'open' ? 14e3 : 10 * 60e3; // prices every minute while trading, every 10 minutes otherwise
  if (force || (was !== 'open' && MKT.state === 'open') || (was === 'open' && MKT.state !== 'open') || Date.now() - lastPriceAt >= due) { await refreshPrices(force); if (typeof healthStale === 'function') healthStale(); }
  paintLive();
}
function startLive() { // fetches live data as soon as the site opens, then follows the market sessions
  liveTick(true); setInterval(() => liveTick(false), 15e3); refreshIndex(); setInterval(() => { if (!document.hidden && (MKT.state === 'open' || Date.now() - lastIdxAt > 120e3)) refreshIndex(); }, 10e3); refreshMetals().then(() => { if (!document.querySelector('#modal:not(.hidden)')) render(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (Date.now() - lastPriceAt > 20e3) liveTick(true); refreshIndex(); } });
  addEventListener('online', () => liveTick(true));
}
let lastIdxAt = 0;
async function refreshIndex() { // the index and its volume straight from the exchange's Trading Panel, every 10 s while the market is open
  try { const r = await fetch('/api/index'); if (!r.ok) return; const j = await r.json(), k = j.indices.find(i => i.name === 'KSE100'); if (!k) return;
    Object.assign(KSE100, { value: k.value, points: k.change, change: k.pct, volume: k.volume, high: k.high, low: k.low }); lastIdxAt = Date.now();
    const f = n => n == null ? '' : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    INDICES = j.indices.map(i => [i.name, f(i.high), f(i.low), f(i.value), f(i.change), i.pct == null ? '' : i.pct + '%']); showIndex(); } catch (e) { } }
// Between full refreshes only the prices are fetched (a few KB, a few bytes when nothing changed); the full screener (market cap, P/E, yield, lists) is reloaded every 5 minutes.
let lastFullAt = 0, quickAt = 0;
async function quickPrices() {
  const r = await fetch('/api/prices?since=' + quickAt); if (!r.ok) throw new Error(r.status); const j = await r.json(); if (j.error) throw new Error(j.error);
  liveAt = lastPriceAt = Date.now(); feedLive = j.live !== false; offline = false;
  if (j.unchanged) { paintLive(); return; }
  quickAt = j.at; const by = new Map(STOCKS.map(s => [s.s, s]));
  Object.entries(j.p).forEach(([sym, [price, pct]]) => { const s = by.get(sym.replace(/(\s+(?:NC|X[DBR]))+$/, '')); if (s) { s.p = price; s.pc = +(price / (1 + pct / 100)).toFixed(2); } });
  paintLive(); renderTicker(); if (typeof checkAlerts === 'function') checkAlerts();
  const sig = Object.keys(j.p).length + '|' + Object.values(j.p).reduce((a, x) => a + x[0], 0).toFixed(2) + '|' + KSE100.value, typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName);
  if (sig !== lastSig && !typing && !document.querySelector('#modal:not(.hidden)')) { lastSig = sig; render(); }
}
async function refreshPrices(full) {
  if (!full && lastFullAt && Date.now() - lastFullAt < 300e3) { try { return await quickPrices(); } catch (e) { lastFullAt = 0; } } // any trouble: fall back to the full refresh below
  try {
    if (!SECT) { try { const raw = await (await fetch('/api/sectors')).json(); SECT = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v.toLowerCase().replace(/(^|[\s\/(-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(And|Of)\b/g, w => w.toLowerCase())])); } catch (e) { SECT = {}; } }
    const r = await fetch('/api/screener'); if (!r.ok) throw new Error(r.status);
    const { stocks, live } = await r.json(); let n = 0; const fetchedAt = Date.now();
    stocks.forEach(x => { const base = x.symbol.replace(/(\s+(?:NC|X[DBR]))+$/, ''), xd = x.symbol.slice(base.length).trim(); let s = STOCKS.find(y => y.s === base);
      if (!s) STOCKS.push(s = { s: base, n: x.name, p: 0, pc: 0, sec: 'Other', v: null, kse: false }); s.xd = /^X[DBR]/.test(xd) ? xd : '';
      s.p = x.price; s.pc = +(x.price / (1 + x.changePct / 100)).toFixed(2); s.n = (x.name || s.n || '').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'"); s.sec = SECT[x.sectorCode] || s.sec; s.kse = x.listedIn.includes('KSE100'); s.v = Math.round(x.avgVolume30d); s.vLabel = '30d avg'; // names from the exchange can arrive HTML-encoded
      s.mcap = x.marketCap; s.pe = x.peTTM; s.dy = x.dividendYieldPct; s.y1 = x.oneYearChangePct; s.listed = x.listedIn; s.shariah = x.listedIn.includes('KMIALLSHR'); s.sc = x.sectorCode; s.etf = !!x.etf; if (x.etf) { s.nav = x.nav; s.inav = x.inav; s.navDate = x.navDate; } n++; });
    if (stocks.length > 300) { const live = new Set(stocks.map(x => x.symbol.replace(/(\s+(?:NC|X[DBR]))+$/, ''))), keep = new Set(S.portfolios.flatMap(p => [...p.trades.map(t => t.sym), ...p.dividends.map(d => d.sym)])); // drop old built-in symbols that the exchange no longer lists (unless you hold them)
      for (let i = STOCKS.length - 1; i >= 0; i--) if (!live.has(STOCKS[i].s) && !keep.has(STOCKS[i].s) && !STOCKS[i].metal) STOCKS.splice(i, 1); }
    try { const ix = await (await fetch('/api/indices')).json(); const k = ix.rows.find(r => r[0] === 'KSE100'); if (k) { KSE100.value = parseFloat(k[3].replace(/,/g, '')); KSE100.points = parseFloat(k[4].replace(/,/g, '')); KSE100.change = parseFloat(k[5]); showIndex(); } INDICES = ix.rows.slice(1); } catch (e) { }
    const dl = $('#symList'); if (dl) dl.innerHTML = STOCKS.filter(s => !s.metal).map(s => `<option value="${s.s}">${esc(s.n)}</option>`).join('');
    if (n) { liveAt = fetchedAt; lastPriceAt = fetchedAt; feedLive = live !== false; lastFullAt = fetchedAt; quickAt = 0; }
    offline = false; paintLive(); renderTicker(); if (typeof checkAlerts === 'function') checkAlerts();
    // redraw the page only when prices actually changed and nobody is typing or choosing something
    const sig = stocks.length + '|' + stocks.reduce((a, x) => a + x.price, 0).toFixed(2) + '|' + KSE100.value, typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName);
    if (n && sig !== lastSig && !typing && !document.querySelector('#modal:not(.hidden)')) { lastSig = sig; render(); }
  } catch (e) { offline = true; paintLive(); }
}
showIndex();
$('#modal').onclick = e => { if (e.target.id === 'modal') closeForm(); };
const tt = $('#themeTop'); if (tt) tt.onclick = e => { e.stopPropagation(); themePop(tt); };
const gs = $('#gs'); if (gs) gs.onkeydown = e => { if (e.key === 'Enter') { const v = gs.value.trim().toUpperCase(); if (v) { location.hash = '#/stock/' + encodeURIComponent(v); gs.value = ''; } } };
const loadLogos = () => fetch('/api/logos').then(r => r.ok ? r.json() : {}).then(m => { if (Object.keys(m).length) { LOGOS = m; render(); } }).catch(() => { });
loadLogos();
// Live NAV for UBL Fund Managers' own funds (AAIC, UBLAA, etc. — see /api/fund-nav): only updates a symbol already
// registered in S.funds (added via a trade), never adds new ones. Other AMCs have no live source and stay manual.
const loadFundNav = () => fetch('/api/fund-nav').then(r => r.ok ? r.json() : null).then(d => {
  let changed = typeof fundBackfillRegistry === 'function' ? !!fundBackfillRegistry() : false; // fill in any fund a trade references but the registry never learned about, first
  if (d && d.bySymbol && S.funds) for (const [sym, f] of Object.entries(d.bySymbol)) { const cur = S.funds[sym]; if (!cur || !(f.nav > 0) || !f.navDate) continue; if (cur.navDate === f.navDate && +cur.nav === +f.nav) continue;
    cur.nav = f.nav; cur.navDate = f.navDate; if (typeof fundRecordNav === 'function') fundRecordNav(sym, f.navDate, f.nav); changed = true; }
  if (changed) { save(); render(); } }).catch(() => { });
loadFundNav();
function zfAfterLogin() { loadLogos(); loadFundNav(); if (typeof liveTick === 'function') liveTick(true); } // called by cloud.js once signed in
let lastW = innerWidth, rzT; addEventListener('resize', () => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(rzT); rzT = setTimeout(() => { if (['home', 'stock'].includes(location.hash.split('/')[1] || 'home')) render(); renderTicker(); }, 300); });
addEventListener('hashchange', render);
render(); renderTicker();
// every form field gets an accessible name (screen readers, voice control); runs now and whenever the page changes
const FIELD_LABELS = { gs: 'Search stocks', homePf: 'Choose portfolio', mkSort: 'Sort stocks', q: 'Search symbol or name', f_type: 'Trade type', f_sym: 'Stock symbol', f_k: 'Deposit or withdraw', homeSel: 'Home portfolio', csvPf: 'Portfolio to import into', al_sym: 'Stock symbol', al_px: 'Alert price', peerIn: 'Add a peer symbol', hlFrom: 'Show entries from date' };
function labelFields() { document.querySelectorAll('input:not([type=hidden]),select,textarea').forEach(el => { if (el.getAttribute('aria-label') || el.closest('label') || (el.id && document.querySelector(`label[for="${el.id}"]`))) return;
  el.setAttribute('aria-label', FIELD_LABELS[el.id] || el.placeholder || el.title || (el.id || el.name || 'Field').replace(/^(f|np|ep)_/, '').replace(/[_-]+/g, ' ')); }); }
let lfT; new MutationObserver(() => { cancelAnimationFrame(lfT); lfT = requestAnimationFrame(labelFields); }).observe(document.body, { childList: true, subtree: true }); labelFields();
startLive();
