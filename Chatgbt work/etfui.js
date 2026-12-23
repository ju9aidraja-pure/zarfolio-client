// Exchange traded funds in the app: a badge, NAV and premium / discount figures, and the daily NAV history (the price server's /api/etf). Loaded before app.js; helpers are used at call time.
const etfBadge = s => s && s.etf ? '<span class="etfb" title="Exchange traded fund">ETF</span>' : '';
const etfPrem = s => s && s.etf && s.nav > 0 && s.p > 0 ? (s.p / s.nav - 1) * 100 : null; // price against the day-end NAV: positive = trading above its NAV
const etfTabs = sym => { const s = typeof stock === 'function' ? stock(sym) : null; return s && s.etf ? STOCK_TABS.filter(t => ['overview', 'announcements', 'news', 'profile'].includes(t[0])) : STOCK_TABS; };
function etfFundHtml(s, shares) { // the key figures of an ETF instead of the P/E, EPS and dividend figures of a company
  const pr = etfPrem(s), card = (l, v, c = '') => `<div class="card"><div class="lbl">${l}</div><div class="val ${c}">${v}</div></div>`, ip = s.inav > 0 && s.p > 0 ? (s.p / s.inav - 1) * 100 : null;
  return [card('NAV per unit', s.nav > 0 ? 'Rs ' + num(s.nav) : '—'), card('Premium / discount to NAV', pr == null ? '—' : (pr >= 0 ? '+' : '−') + Math.abs(pr).toFixed(2) + '%', pr == null ? '' : pr > 0.5 ? 'warn' : pr < -0.5 ? 'up' : ''),
    card('iNAV (live estimate)', s.inav > 0 ? 'Rs ' + num(s.inav) : '—'), card('Price vs iNAV', ip == null ? '—' : (ip >= 0 ? '+' : '−') + Math.abs(ip).toFixed(2) + '%'),
    card('Market Cap', s.mcap ? 'Rs ' + big(s.mcap) : '—'), card('Units Out.', shares ? big(shares) : '—'), card('1-Year Change', s.y1 != null ? s.y1.toFixed(1) + '%' : '—'), card('Lot Size', (MARKET && MARKET.companies && MARKET.companies[s.s] && MARKET.companies[s.s].lotSize) ?? '—')].join('');
}
async function etfNav(sym) { // the daily NAV history under the key figures
  const box = document.getElementById('navBox'); if (!box) return;
  try { const d = await (await fetch('/api/etf/' + encodeURIComponent(sym))).json(), h = (d.navHistory || []).slice().reverse(); if (!document.getElementById('navBox')) return;
    if (!h.length) { box.innerHTML = '<div class="empty">The day-end NAV is reported by the fund manager after each session. It will appear here once the server has read it.</div>'; return; }
    box.innerHTML = `<h2>Daily NAV</h2><div class="card tcard"><div class="scroll"><table><tr><th>Date</th><th>NAV per unit</th><th>Change</th></tr>${h.slice(0, 15).map((r, i) => { const p = h[i + 1], ch = p ? (r[1] / p[1] - 1) * 100 : null; return `<tr><td>${dstr(r[0])}</td><td><b>Rs ${num(r[1])}</b></td><td class="${ch == null ? '' : cls(ch)}">${ch == null ? '—' : (ch >= 0 ? '+' : '−') + Math.abs(ch).toFixed(2) + '%'}</td></tr>`; }).join('')}</table></div></div>`;
  } catch (e) { box.innerHTML = ''; }
}
