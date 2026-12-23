// Phone layout: stock pages, Market and Watchlist. Loaded after mobile.js. Same ids and data-attributes as the desktop markup, so the
// existing click handlers (Buy, Sell, filters, targets, chart ranges) work unchanged.
const mBack = (href, label, extra = '') => `<div class="m-nav"><a class="m-back" href="${href}">‹ ${label}</a><div class="m-navr">${extra}</div></div>`;
const mStar = sym => `<button class="m-star" data-w="${esc(sym)}" aria-label="${S.watch.includes(sym) ? 'Remove from' : 'Add to'} watchlist">${S.watch.includes(sym) ? '★' : '☆'}</button>`;

// public stock page (#/stock/SYM) — no Buy/Sell/Dividend here any more (removed on request); the score is a small chip right after the Shariah badge (fillStockScore, health.js)
function mStockHead(sym, s, d) {
  const p = s.pc ? d / s.pc * 100 : 0;
  return `${mBack('#/market', 'Market', mStar(sym))}
  <div class="m-stkhead">${avatar(sym, 'lg')}<div class="m-stkname"><h1>${esc(sym)}${shBadge(s)}<span id="scoreBox"></span>${xdBadge(s)}${etfBadge(s)}</h1><div class="m-stksub">${esc(s.n)}</div></div></div>
  <div class="m-price"><span class="m-px">Rs ${num(s.p)}</span><span class="m-delta ${cls(d)}">${arrow(d)} ${Math.abs(d).toFixed(2)}<i>${pct(p)}</i></span><span class="m-quote ${liveState().k}" title="${esc(liveState().tip)}">${esc(liveState().label)}</span></div>
  ${mSeg(etfTabs(sym), coTab, 'data-ct')}`;
}

// holding page (#/portfolio/ID/stock/SYM)
function mStockHoldingHtml(c) {
  const { pf, sym, st, h, d, qty, divTotal, trades, divs, lots, rows, dayPct, pnlPct } = c;
  const p = st.pc ? d / st.pc * 100 : 0, kv = (l, v) => `<div class="m-kv"><span>${l}</span><b>${v}</b></div>`;
  const ranges = [['1M', '1M'], ['3M', '3M'], ['6M', '6M'], ['YTD', 'YTD'], ['1Y', '1Y'], ['2Y', '2Y'], ['3Y', '3Y'], ['5Y', '5Y'], ['SINCE', 'Since buy']];
  const lotRows = lots.map(l => { const cost = l.qty * (l.price + l.perShareFee), val = l.qty * st.p, pl = val - cost; return mRow(`<span class="m-ico">${l.opening ? 'O' : '↓'}</span>`, `${l.qty.toLocaleString()} sh @ ${num(l.price)}`, l.opening ? 'Opening position' : dstr(l.date), fmt(val).replace('Rs ', ''), `<span class="${cls(pl)}">${pl < 0 ? '−' : '+'}${big(Math.abs(pl))} · ${sgn(cost ? pl / cost * 100 : 0)}</span>`, ''); }).join('');
  const histRows = rows.map(r => `<div class="m-trade"><button class="m-row m-tap" data-open><span class="m-ico ${r.type === 'SELL' ? 'dn' : 'up'}">${r.type === 'SELL' ? '↑' : r.type === 'DIVIDEND' ? '＄' : '↓'}</span><span class="m-main"><b>${esc(r.action || r.type[0] + r.type.slice(1).toLowerCase())}</b><small>${esc(r.text)} · ${r.opening ? 'Opening' : r.date ? dstr(r.date) : '—'}</small></span><span class="m-end"><b>${fmt(r.amount).replace('Rs ', '')}</b>${r.pnl != null ? `<small class="${cls(r.pnl)}">P&amp;L ${fmt(r.pnl).replace('Rs ', '')}</small>` : ''}</span></button>
    <div class="m-acts"><button class="ghost" data-hedit="${r.id}">Edit</button><button class="ghost dn" data-hdel="${r.id}">Delete</button></div></div>`).join('');
  return `${mBack('#/portfolio/' + pf.id, esc(pf.name), `<a class="m-link" href="#/stock/${encodeURIComponent(sym)}">Chart &amp; company</a>`)}
  <div class="m-stkhead">${avatar(sym, 'lg')}<div class="m-stkname"><h1>${esc(sym)}${shBadge(st)}${xdBadge(st)}</h1><div class="m-stksub">${esc(st.n)}</div></div></div>
  <div class="m-price"><span class="m-px">Rs ${num(st.p)}</span><span class="m-delta ${cls(d)}">${arrow(d)} ${Math.abs(d).toFixed(2)}<i>${pct(p)}</i></span><span class="m-quote ${liveState().k}" title="${esc(liveState().tip)}">${esc(liveState().label)}</span></div>
  <section class="m-hero"><div class="m-herolbl">Your position</div><div class="m-heronum">${heroNum(h ? h.value : 0)}</div><div class="m-herodelta">${h && qty ? mDelta(h.day, dayPct, 'today') : ''}</div>
    <div class="m-stats"><div><small>Total P&amp;L</small><b class="${h && qty ? cls(h.pnl) : ''}">${h && qty ? (h.pnl < 0 ? '−' : '+') + big(Math.abs(h.pnl)) : '—'}</b><i class="${h && qty ? cls(h.pnl) : ''}">${h && qty ? arrow(h.pnl) + ' ' + sgn(pnlPct) : ''}</i></div><div><small>Shares</small><b>${qty.toLocaleString()}</b><i>${qty ? 'avg ' + num(h.avg) : ''}</i></div><div><small>Dividends</small><b>${divTotal ? big(divTotal) : '—'}</b><i>received</i></div></div></section>
  <div class="m-list m-kvlist">${kv('Total cost', fmt(h && qty ? h.cost : 0))}${kv('Realized P&amp;L (sales)', `<span class="${h && h.realized ? cls(h.realized) : ''}">${fmt(h ? h.realized : 0)}</span>`)}</div>
  ${pieCutCard(pf, sym)}
  ${holdingPerfHtml(pf, sym)}
  ${mSeg([['holding', `Holding (${lots.length})`], ['history', `History (${trades.length + divs.length})`]], hlTab, 'data-hl')}
  ${hlTab === 'holding' ? (lots.length ? `<div class="m-list">${lotRows}</div>` : '<div class="empty m-empty">No open shares of this stock.</div>')
    : `<div class="m-filters">${mSeg(['ALL', 'BUY', 'SELL', 'DIVIDEND'].map(k => [k, k === 'ALL' ? 'All' : k[0] + k.slice(1).toLowerCase()]), hlType, 'data-hf')}<label class="m-from">From <input id="hlFrom" type="date" value="${hlFrom}"></label></div>${rows.length ? `<div class="m-list">${histRows}</div>` : '<div class="empty m-empty">No matching entries.</div>'}`}
  <button class="m-dangerbtn" id="delHolding">Delete holding</button>
  <div class="m-actbar"><button id="hlTrade" class="m-buy">Trade</button><button id="hlAct" class="m-ghostbtn">Bonus / split</button></div>`;
}

// ---------------- Market ----------------
function mMarketHtml(c) {
  const { idx, list, total, active } = c;
  const mini = r => { const v = parseFloat(r[4].replace(/,/g, '')); return `<div class="m-idx"><small>${r[0]}</small><b>${r[3]}</b><span class="${cls(v)}">${arrow(v)} ${r[5].replace('-', '')}</span></div>`; };
  const rows = list.map(s => { const d = s.p - s.pc; return `<a class="m-row" href="#/stock/${encodeURIComponent(s.s)}">${avatar(s.s)}<span class="m-main"><b>${esc(s.s)}${shBadge(s)}${xdBadge(s)}${etfBadge(s)}</b><small>${esc(s.n)}</small></span><span class="m-end"><b>${num(s.p)}</b>${mPct(s.pc ? d / s.pc * 100 : 0)}</span></a>`; }).join('');
  const pages = Math.max(1, Math.ceil(total / mkPer));
  return `<h1 class="m-title">Market</h1><div class="m-subline">Pakistan Stock Exchange · ${liveAt ? 'live prices' : 'saved prices'}</div>
  ${idx.length ? `<div class="m-hscroll m-idxrow">${idx.map(mini).join('')}</div>` : ''}
  <div class="m-segs m-mtabs">${[['all', 'All'], ['watch', 'Watchlist'], ['div', 'Dividends'], ['kse', 'KSE 100'], ['sector', 'Sector'], ['funds', 'Mutual Funds']].map(([k, l]) => `<button data-mt="${k}" class="${k === mkTab ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="m-search2"><input id="q" type="search" placeholder="Search symbol or name" value="${esc(q)}" aria-label="Search symbol or name"><button class="m-filt" id="fToggle">Filters${active.length ? ` · ${active.length}` : ''}</button></div>
  <div class="m-sortrow"><span class="lbl"><b>${total}</b> stock${total === 1 ? '' : 's'}</span><select id="mkSort" aria-label="Sort stocks" ${mkTab === 'sector' ? 'disabled' : ''}>${[['sym', 'Symbol'], ['chgd', 'Top gainers'], ['chga', 'Top losers'], ['mcap', 'Market cap'], ['dy', 'Dividend yield'], ['vol', 'Volume']].map(([k, l]) => `<option value="${k}" ${k === mkSort ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
  ${active.length ? `<div class="fchips">${active.map(f => `<button class="fchip" data-fx="${f.k}">${esc(optLabel(f, mkF[f.k]))} ✕</button>`).join('')}</div>` : ''}
  ${mkFiltOpen ? '<div class="m-sheetback" id="fBack"></div>' : ''}${filterPanel()}${mkFiltOpen ? '<button class="m-done" id="fDone">Show results</button>' : ''}
  <div class="m-list">${rows || '<div class="empty m-empty">No stocks match. Try clearing a filter.</div>'}</div>
  ${total ? `<div class="m-pager"><button data-pg="${mkPage - 1}" ${mkPage <= 1 ? 'disabled' : ''}>‹ Prev</button><span>Page ${mkPage} of ${pages}</span><button data-pg="${mkPage + 1}" ${mkPage >= pages ? 'disabled' : ''}>Next ›</button></div><label class="m-per">Per page <select id="mkPer" aria-label="Stocks per page">${[15, 20, 30, 50].map(n => `<option value="${n}" ${n === mkPer ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}`;
}

// ---------------- Watchlist ----------------
function mWatchHtml(c) {
  const { all, shown, chips, suggestions } = c;
  const card = r => `<div class="m-wl ${r.zone ? 'zone' : ''}" data-wr="${esc(r.sym)}"><a class="m-row" href="#/stock/${encodeURIComponent(r.sym)}">${avatar(r.sym)}<span class="m-main"><b>${esc(r.sym)}${shBadge(r.st)}${xdBadge(r.st)}</b><small>${esc(r.st.n || '')}${r.held > 0 ? ' · holding ' + r.held.toLocaleString() : ''}</small></span><span class="m-end"><b>${r.st.p > 0 ? num(r.st.p) : '—'}</b>${r.day == null ? '' : mPct(r.day)}</span></a>
    <div class="m-wlsc"><span class="lbl">Zarfolio score</span><button type="button" class="schip mut" data-wscore="${esc(r.sym)}">…</button></div>
    <div class="m-wlrow"><span class="lbl">Since added</span><b class="${r.since == null ? '' : cls(r.since)}">${r.since == null ? '—' : (r.since >= 0 ? '+' : '−') + Math.abs(r.since).toFixed(1) + '%'}</b><span class="lbl">P/E · yield</span><b>${r.st.pe > 0 ? r.st.pe.toFixed(1) : '—'} · ${r.st.dy ? r.st.dy.toFixed(2) + '%' : '—'}</b></div>
    ${(FCALL.map || {})[r.sym] ? `<div class="m-wlrow"><span class="lbl">Analyst target</span><b>${fcShort(FCALL.map[r.sym], r.st.p)}</b></div>` : ''}
    <input class="wln" data-wln="${esc(r.sym)}" type="text" maxlength="120" placeholder="Add a note…" value="${esc(r.m.note || '')}" aria-label="Note for ${esc(r.sym)}">
    <div class="m-acts2"><button class="m-buy2" data-wlbuy="${esc(r.sym)}">Buy</button><button class="ghost" data-wlrm="${esc(r.sym)}">Remove</button></div></div>`;
  return `${wlHeadHtml(all)}${all.length ? '' : wlEmptyHtml()}
  ${all.length ? `<div class="m-segs m-wlchips" role="group" aria-label="Filter watchlist">${chips.filter(x => x[0] === 'all' || x[2]).map(([k, l, n]) => `<button data-wlf="${k}" class="${k === wlFilter ? 'on' : ''}">${l} ${n}</button>`).join('')}</div>
  <div class="m-sortrow"><span></span><select id="wlsort" aria-label="Sort watchlist">${[['added', 'Order added'], ['day', 'Today’s change'], ['since', 'Change since added'], ['pe', 'Lowest P/E'], ['yield', 'Highest yield'], ['ticker', 'Ticker A–Z']].map(([k, l]) => `<option value="${k}" ${k === wlSort ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
  <div class="m-wls">${shown.map(card).join('') || '<div class="empty m-empty">Nothing matches this filter.</div>'}</div><div class="lbl note" style="margin:12px 4px">Not investment advice.</div>` : ''}`;
}

document.addEventListener('click', e => { if (e.target.closest('#fDone,#fBack')) { const t = $('#fToggle'); if (t) t.click(); } });
