// Phone layout: Portfolio page. Loaded after mobile.js.
// a handful of items reads as a segmented control (equal-width, no scrolling); too many for that (the stock page's 8 tabs) scrolls
// instead, with a faded edge so there's a visible hint that more tabs sit off-screen rather than them just silently not being there.
const mSeg = (items, cur, attr) => `<div class="m-seg${items.length > 4 ? ' m-seg-scroll' : ''}" role="tablist">${items.map(([k, l]) => `<button ${attr}="${k}" role="tab" aria-selected="${k === cur}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
function mPortfolioHtml(pf, st) {
  const pfs = S.portfolios, hsAll = holdOrdered(pf, st.hs);
  const metals = pf.kind === 'metals', qa = (id, ico, label) => `<button class="m-qa" id="${id}"${metals ? ' hidden' : ''}><span>${ico}</span>${label}</button>`;
  if (pfTab === 'reinvest') { pfTab = 'dividends'; dvTab = 'rein'; }
  let body = '';
  if (pfTab === 'realized' && !metals) body = viewRealized(pf);
    else if (pfTab === 'rebalance' && (pf.kind || 'stocks') === 'stocks') body = rebalanceBody(pf, st);
    else if (pfTab === 'cash') body = viewCash(pf.id, true);
  else if (pfTab === 'deductions') body = viewDeductions(pf.id, true);
  else if (pfTab === 'settings') body = viewEdit(pf.id, true);
  else if (pfTab === 'zakat') body = pf.kind === 'metals' ? metalZakat(pf) : viewZakat(true, pf.id);
  else if (pfTab === 'news' && pf.kind === 'metals') body = metalNewsTab(pf);
  else if (pfTab === 'analytics') body = analyticsInner(pf);
  else if (pfTab === 'holdings') { const rvBySym = pf.reinView && typeof rvRows === 'function' ? Object.fromEntries(rvRows(pf).map(r => [r.h.sym, r])) : {};
  body = (typeof rvCard === 'function' ? rvCard(pf) : '') + (hsAll.length ? `<div class="mh-bar"><button type="button" class="mh-rbtn${mhRe ? ' on' : ''}" id="mhReorder" aria-pressed="${mhRe}">${mhRe ? 'Done' : '⇅ Reorder'}</button></div><div class="mh-list${mhRe ? ' reorder' : ''}">${hsAll.map(h => holdCard3(h, `#/portfolio/${pf.id}/stock/${h.sym}`, rvBySym[h.sym])).join('')}</div>` : '<div class="empty m-empty">No holdings yet. Tap + Trade to add one.</div>'); }
  else if (pfTab === 'history') {
    const tr = pf.trades.filter(t => hType === 'ALL' || t.type === hType);
    const ctl = `<div class="m-filters">${mSeg([['stock', metals ? 'By commodity' : 'By stock'], ['date', 'By date']], hMode, 'data-hm')}${mSeg([['ALL', 'All'], ['BUY', 'Buy'], ['SELL', 'Sell']], hType, 'data-ht')}</div>`;
    if (hMode === 'stock') body = ctl + `<div class="m-list">${st.all.filter(h => tr.some(t => t.sym === h.sym)).map(h => { const ts = tr.filter(t => t.sym === h.sym).sort(tradeCmp);
      return mRow(avatar(h.sym), esc(h.sym), `${ts.length} trade${ts.length > 1 ? 's' : ''} · ${dstr(ts[0].date)} → ${dstr(ts.at(-1).date)}`, h.qty ? h.qty.toLocaleString() + ' sh' : 'Closed', !h.qty && h.realized ? `<span class="${cls(h.realized)}">${fmt(h.realized).replace('Rs ', '')}</span>` : '', `#/portfolio/${pf.id}/stock/${h.sym}`); }).join('')}</div>`;
    else body = ctl + (tr.length ? `<div class="m-list">${[...tr].sort((a, b) => b.date.localeCompare(a.date)).map(t => { const net = t.type === 'BUY' ? t.qty * t.price + t.fee : t.qty * t.price - t.fee - (t.cgt || 0);
      return `<div class="m-trade"><button class="m-row m-tap" data-open><span class="m-ico ${t.type === 'BUY' ? 'up' : 'dn'}">${t.type === 'BUY' ? '↓' : '↑'}</span><span class="m-main"><b>${actTag(t)} ${esc(t.sym)}</b><small>${t.qty.toLocaleString()} @ ${t.price} · ${t.opening ? 'Opening' : dstr(t.date)}</small></span><span class="m-end"><b>${fmt(net).replace('Rs ', '')}</b>${t.pnl != null ? `<small class="${cls(t.pnl)}">P&amp;L ${fmt(t.pnl).replace('Rs ', '')}</small>` : `<small>fees ${num(t.fee)}</small>`}</span></button>
        <div class="m-acts"><button class="ghost" data-edit="${t.id}">Edit</button><button class="ghost dn" data-del="t:${t.id}">Delete</button></div></div>`; }).join('')}</div>` : '<div class="empty m-empty">No transactions.</div>');
  } else body = (pf.kind !== 'metals' ? payoutsBody(pf) : '') + (pf.kind !== 'metals' ? '' : pf.dividends.length ? `<div class="m-list">${[...pf.dividends].sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(d => `<div class="m-trade"><button class="m-row m-tap" data-open>${avatar(d.sym)}<span class="m-main"><b>${esc(d.sym)}</b><small>${d.date ? dstr(d.date) : esc(d.note || '—')}</small></span><span class="m-end"><b class="up">+${fmt(d.amount).replace('Rs ', '')}</b></span></button>
      <div class="m-acts"><button class="ghost" data-dedit="${d.id}">Edit</button><button class="ghost dn" data-del="d:${d.id}">Delete</button></div></div>`).join('')}</div>` : '<div class="empty m-empty">No dividends recorded yet.</div>');
  return `<div class="m-top"><div><div class="m-hi">Portfolio</div><div class="m-sub2">${esc(pf.name)}</div></div>
    <select id="pfSel" class="m-pfsel" aria-label="Choose portfolio">${pfs.map(p => `<option value="${p.id}" ${p.id === pf.id ? 'selected' : ''}>${esc(p.name)}${p.kind === 'metals' ? ' · Commodities' : p.kind === 'funds' ? ' · Mutual Funds' : ''}</option>`).join('')}<option value="__new">+ New portfolio</option></select></div>
  ${metals ? spotStripHtml() : ''}
  ${mSeg([['holdings', 'Holdings'], ['analytics', 'Analytics'], ...(metals ? [] : [['realized', 'Realized']]), ...(metals ? [['news', 'News']] : []), ['history', 'History'], ...(metals ? [] : [['dividends', 'Payouts']]), ['zakat', 'Zakat'], ...(metals ? [] : [['cash', 'Cash'], ['deductions', 'Deductions']]), ...((pf.kind || 'stocks') === 'stocks' ? [['rebalance', 'Rebalance']] : []), ['settings', 'Settings']], pfTab, 'data-pt')}
  <div id="mHolds"${pfTab === 'holdings' ? '' : ' hidden'}>
  <section class="m-hero"><div class="m-herolbl">Market value</div><div class="m-heronum">${heroNum(st.value)}</div><div class="m-herodelta">${mDelta(st.day, st.dayPct, 'today')}</div>
    <div class="m-stats"><div title="On what you currently hold — not realized gains or dividends already received"><small>Unrealized P&amp;L</small><b class="${cls(st.pnl)}">${st.pnl < 0 ? '−' : '+'}${big(Math.abs(st.pnl))}</b><i class="${cls(st.pnl)}">${arrow(st.pnl)} ${sgn(st.pnlPct)}</i></div>
      <div data-realdet style="cursor:pointer"><small>Realized ›</small><b class="${cls(st.realized)}">${st.realized < 0 ? '−' : ''}${big(Math.abs(st.realized))}</b><i>${pf.id === 'ahl-main-old' || pf.kind === 'metals' ? 'cost ' + big(st.cost) : 'after est. CGT'}</i></div><div><small>Cash</small><b>${big(pf.cash)}</b><i>of ${big(pf.deposits)} in</i></div></div></section>
  ${pfTab === 'holdings' ? perfCardHtml(pf) + (metals ? metalSplitCard(pf) : pf.kind === 'funds' ? fundSplitCard(pf) : sunburstCard(pf)) : ''}
  </div>
  <div class="m-tabbody">${body}</div>  ${pfAddMenu(pf)}`;
}
document.addEventListener('change', e => { const s = e.target.closest('#pfSel'); if (!s) return; location.hash = s.value === '__new' ? '#/create' : '#/portfolio/' + s.value; });
document.addEventListener('click', e => {
  const m = e.target.closest('#mMore'); if (m) { const l = $('#mManage'); if (l) l.hidden = !l.hidden; return; }
  const o = e.target.closest('[data-open]'); if (o) o.closest('.m-trade').classList.toggle('open');
});
