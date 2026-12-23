// Phone layout. Below 800px wide Zarfolio is not a squeezed desktop page: it is laid out as an app (large numbers, list rows, one column,
// bottom tabs, bottom sheets). The data and chart code is shared with the desktop views; only the markup differs.
// Loaded before app.js; uses app.js helpers at call time.
// .98 closes the gap with styles.css's '@media(min-width:800px)' sidebar rules: a fractional CSS width (common after
// a browser-zoom round trip, e.g. 799.4px) must always match exactly one of the two, never neither — a real width
// landing between a plain 799 here and 800 there left the nav menu with no markup AND no sidebar CSS, i.e. missing.
const MQ = matchMedia('(max-width:799.98px)'), isM = () => MQ.matches;
const syncMob = () => document.documentElement.classList.toggle('mob', isM());
syncMob(); MQ.addEventListener('change', () => { syncMob(); if (typeof render === 'function') { render(); if (typeof renderTicker === 'function') renderTicker(true); } });

const userName = () => { try { const u = typeof CLOUD !== 'undefined' && CLOUD.user; return String(S.name || '').trim() || (u && (u.displayName || (u.email || '').split('@')[0])) || 'Junaid'; } catch (e) { return 'Junaid'; } };
const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
// big money figure: "Rs" and the decimals are small, the integer part is large
const heroNum = v => { const [i, d] = Math.abs(v).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split('.'); return `<span class="hn-c">${v < 0 ? '−' : ''}Rs</span><span class="hn-i">${i}</span><span class="hn-d">.${d}</span>`; };
const mDelta = (a, p, tail = '') => `<span class="m-delta ${cls(a)}">${arrow(a)} ${fmt(Math.abs(a)).replace('Rs ', '')}<i>${sgn(p)}</i></span>${tail ? `<span class="lbl"> ${tail}</span>` : ''}`;
const mPct = p => `<span class="m-pct ${cls(p)}">${arrow(p)} ${pct(p)}</span>`;
const mSec = (title, link, href) => `<div class="m-sec"><h2>${title}</h2>${link ? `<a href="${href}">${link}</a>` : ''}</div>`;
const mRow = (lead, title, sub, right, rsub, href, cl = '') => `<${href ? `a href="${href}"` : 'div'} class="m-row ${cl}">${lead || ''}<span class="m-main"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="m-end"><b>${right}</b>${rsub ? `<small>${rsub}</small>` : ''}</span></${href ? 'a' : 'div'}>`;
const dayPctOf = s => s.pc ? (s.p - s.pc) / s.pc * 100 : 0;
const stockHref = (pf, sym, isAll) => isAll ? `#/stock/${encodeURIComponent(sym)}` : `#/portfolio/${pf.id}/stock/${encodeURIComponent(sym)}`;
const holdRow = (h, pf, isAll, showShare) => { const dp = dayPctOf(h.st); return mRow(avatar(h.sym), `${esc(h.sym)}${shBadge(h.st)}${xdBadge(h.st)}`, `${qtyShort(h.sym, h.qty)}${showShare ? ' · ' + showShare : ''}`, fmt(h.value).replace('Rs ', ''), `<span class="${cls(dp)}">${arrow(dp)} ${pct(dp)}</span>`, stockHref(pf, h.sym, isAll)); };

// ---------------- Home ----------------
// one card per portfolio on the phone dashboard: picture, value, today, return, cash and its share of the total
function mPfCards(pfs) {
  const rows = pfs.map(p => ({ p, s: stats(p) })), total = rows.reduce((n, r) => n + r.s.value + (r.p.cash || 0), 0) || 1;
  return `<div class="m-pfcards">${rows.map(({ p, s }) => { const tot = s.value + (p.cash || 0), share = tot / total * 100, sg = v => v < 0 ? '−' : '+';
    return `<a class="m-pfcard" href="#/portfolio/${p.id}"><div class="mpc-top">${avSpan(p, p.name, 'mpc-av')}<span class="mpc-id"><b>${esc(p.name)}</b><small>${s.hs.length} holding${s.hs.length === 1 ? '' : 's'} ${pfKind(p)}</small></span><span class="mpc-val"><b>${big(tot)}</b><i class="${cls(s.day)}">${arrow(s.day)} ${pct(s.dayPct)}</i></span></div>
      <div class="mpc-stats"><div><small>Today</small><b class="${cls(s.day)}">${sg(s.day)}${big(Math.abs(s.day))}</b></div><div><small>Total return</small><b class="${cls(s.pnl)}">${sg(s.pnl)}${Math.abs(s.pnlPct).toFixed(1)}%</b></div><div><small>Cash</small><b>${big(p.cash || 0)}</b></div></div>
      <div class="mpc-share"><span class="mpc-bar"><i style="width:${Math.max(2, share).toFixed(1)}%"></i></span><small>${share.toFixed(0)}% of net worth</small></div></a>`; }).join('')}</div>`;
}
function mHomeHtml(c) {
  const { pf, st, hs, led, isAll, watch, gain, lose, shPct } = c, hold = hs.slice(0, 6), pfs = S.portfolios;
  const oaActiveList = typeof oaActive === 'function' ? oaActive() : [], oaTot = typeof oaActiveTotal === 'function' ? oaActiveTotal() : 0, nwTot = st.value + pf.cash + oaTot;
  const ranges = (homeMode !== 'value' ? RANGE_LIST.filter(r => !['1D', '1W'].includes(r)) : RANGE_LIST);
  const movers = [...hs].map(h => ({ h, d: dayPctOf(h.st) })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 8);
  const holdSec = topHoldingsCard(hs, pf, isAll), actSec = `${mSec('Recent activity', isAll ? '' : 'View all', '#/cash/' + pf.id)}<div class="m-list">${led.map(r => mRow(r[1] ? avatar(r[1]) : `<span class="m-ico ${r[3] >= 0 ? 'up' : 'dn'}">${({ 'Capital Gains Tax': '%', 'CGT Refund': '%', Deposit: '↓', Withdrawal: '↑', Reconciliation: '≈' })[r[0]] || r[0][0]}</span>`, `${esc(r[0])}${r[1] ? ' · ' + esc(r[1]) : ''}`, `${dstr(r[2])}${r.pfn ? ' · ' + esc(r.pfn) : ''}`, `<span class="${cls(r[3])}">${r[3] > 0 ? '+' : ''}${fmt(r[3]).replace('Rs ', '')}</span>`, '', '')).join('') || '<div class="empty">No transactions yet.</div>'}</div>`, upSec = `${mSec('Upcoming events')}<div id="upList" class="m-list upgrid"><div class="empty">Loading…</div></div>`, anSec = `${mSec('Announcements')}<div id="homeAnnList" class="m-list">${hs.length ? '<div class="empty">Loading…</div>' : '<div class="empty">No holdings.</div>'}</div>`;
  if (homeTab !== 'overview') return `<div class="m-home"><div class="m-top"><div><div class="m-hi">${greeting()}, ${esc(userName())}</div><div class="m-sub2">${isAll ? 'All portfolios' : esc(pf.name)}</div></div></div>${homeTabsHtml()}${homeTab === 'holdings' ? holdSec : homeTab === 'activity' ? actSec : homeTab === 'ann' ? anSec : homeTab === 'assets' ? otherAssetsTab() : upSec}</div>`;
  return `<div class="m-home">
  <div class="m-top"><div><div class="m-hi">${greeting()}, ${esc(userName())}</div><div class="m-sub2">${isAll ? 'All portfolios' : esc(pf.name)}</div></div>
    </div>
  ${pfs.length > 1 ? homeChips(S.portfolios.length ? homeSel() : []) : ''}
  ${homeTabsHtml()}
  <section class="m-hero"><div class="m-herolbl">Total net worth</div><div class="m-heronum">${heroNum(nwTot)}</div><div class="m-herodelta">${mDelta(st.day, st.dayPct, 'today')}</div>
    <div class="m-stats"><div title="On what you currently hold — not realized gains or dividends already received"><small>Unrealized P&amp;L</small><b class="${cls(st.pnl)}">${st.pnl < 0 ? '−' : '+'}${big(Math.abs(st.pnl))}</b><i class="${cls(st.pnl)}">${arrow(st.pnl)} ${sgn(st.pnlPct)}</i></div>
      <div title="Deposits minus withdrawals"><small>Net invested</small><b>${big(pf.deposits)}</b><i>income ${big(st.divs)}</i></div><div><small>Available cash</small><b>${big(pf.cash)}</b><i>${nwTot ? (pf.cash / nwTot * 100).toFixed(1) : '0.0'}% of total</i></div></div></section>
  ${perfCardHtml(pf)}
  ${(isAll && pfs.length > 1) || oaActiveList.length ? `${mSec('Portfolios', '+ New', '#/create')}${isAll && pfs.length > 1 ? mPfCards(pfs) : ''}${oaActiveList.length ? `<div class="m-pfcards">${oaActiveList.map(otherAssetMCardHtml).join('')}</div>` : ''}` : ''}
  ${movers.length ? `${mSec('Your movers today')}<div class="m-hscroll">${movers.map(({ h, d }) => `<a class="m-mini" href="${stockHref(pf, h.sym, isAll)}">${avatar(h.sym)}<b>${esc(h.sym)}</b><span class="${cls(d)}">${arrow(d)} ${pct(d)}</span><small>${fmt(h.day).replace('Rs ', '')}</small></a>`).join('')}</div>` : ''}
  <div class="m-alloc">${mSec('Allocation')}${assetClassCard(pf, shPct, true)}</div>
  ${mSec('Top gainers and losers')}${moversCards(gainLoss(hs), pf, isAll)}
  </div>`;
}

// ---------------- Search (opened from the top bar) ----------------
function viewSearch() {
  setTimeout(() => {
    const q = $('#mq'), out = $('#mqOut'); if (!q) return;
    const show = () => { const t = q.value.trim().toUpperCase(); const list = !t ? (S.recent || []).map(stock).filter(s => s.p > 0) : STOCKS.filter(s => s.p > 0 && !s.metal && (s.s.startsWith(t) || s.n.toUpperCase().includes(t))).sort((a, b) => (b.s.startsWith(t) - a.s.startsWith(t)) || (b.mcap || 0) - (a.mcap || 0)).slice(0, 40);
      out.innerHTML = (t ? '' : '<div class="m-sec"><h2>Recent</h2></div>') + (list.length ? `<div class="m-list">${list.map(s => mRow(avatar(s.s), esc(s.s) + shBadge(s), esc(s.n), num(s.p), mPct(dayPctOf(s)), '#/stock/' + encodeURIComponent(s.s))).join('')}</div>` : `<div class="empty">${t ? 'No match.' : 'Type a ticker or company name.'}</div>`);
      out.querySelectorAll('a.m-row').forEach(a => a.onclick = () => { const sym = decodeURIComponent(a.getAttribute('href').split('/').pop()); S.recent = [sym, ...(S.recent || []).filter(x => x !== sym)].slice(0, 8); save(); }); };
    q.oninput = show; show(); q.focus();
  });
  return `<div class="m-searchbar"><input id="mq" type="search" placeholder="Search ticker or company" autocomplete="off" autocapitalize="characters" aria-label="Search stocks"><a href="#/home" class="m-cancel">Cancel</a></div><div id="mqOut"></div>`;
}

document.addEventListener('click', e => { const b = e.target.closest('#legMore'); if (!b) return; const c = $('#allocCard'); if (!c) return; c.classList.toggle('legopen'); b.textContent = c.classList.contains('legopen') ? 'Show less' : 'Show all'; });
