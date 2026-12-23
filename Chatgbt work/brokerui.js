// Broker calls: price targets and buy / hold / sell views on PSX stocks, reported in the press (collected by the price server, /api/calls).
// Shown on the stock page ("Broker views" tab) and on its own page (Market > Broker calls). Loaded before app.js; helpers are used at call time.
// A rating shown with "implied" is worked out here from the target against today's price (+15% or more Buy, -5% to +15% Hold, below -5% Sell); an explicit rating comes from the headline.

let callsData = null, callsAt = 0, callsP = null, callsFilter = 'ALL', callsSort = 'new';
const callsGet = force => {
  if (!force && callsData && Date.now() - callsAt < 10 * 60e3) return Promise.resolve(callsData);
  return callsP || (callsP = fetch('/api/calls').then(r => r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))).then(j => { callsData = j; callsAt = Date.now(); return j; })
    .catch(e => callsData || { items: [], error: e.message || 'unreachable' }).finally(() => { callsP = null; }));
};
const callPx = sym => { const s = stock(sym); return s && s.p > 0 ? s.p : null; };
const callUp = (i, px) => i.tp && px > 0 ? (i.tp / px - 1) * 100 : (i.up != null ? i.up : null);
const callRate = (i, px) => { if (i.r) return { r: i.r, explicit: true }; const u = callUp(i, px); return u == null ? { r: '', explicit: false } : { r: u >= 15 ? 'BUY' : u >= -5 ? 'HOLD' : 'SELL', explicit: false }; };
const callTone = r => r === 'BUY' ? 'up' : r === 'SELL' ? 'dn' : 'warn';
const callAgo = d => { const days = Math.floor((Date.now() - d) / 864e5); return days < 1 ? 'today' : days < 31 ? days + ' d ago' : days < 365 ? Math.round(days / 30) + ' mo ago' : (days / 365).toFixed(1) + ' y ago'; };
const callChip = (i, px) => { const c = callRate(i, px); return c.r ? `<span class="cl-r ${callTone(c.r)}" title="${c.explicit ? 'Rating stated in the headline' : 'Implied from the target price against today\'s price'}">${c.r}${c.explicit ? '' : '<i>implied</i>'}</span>` : '<span class="cl-r mut">—</span>'; };

function callRow(i, withSym) {
  const px = callPx(i.sym), u = callUp(i, px), stale = Date.now() - i.d > 200 * 864e5;
  return `<div class="cl-row${stale ? ' old' : ''}">${withSym ? `<a class="cl-sym" href="#/stock/${encodeURIComponent(i.sym)}">${avatar(i.sym)}<b>${esc(i.sym)}</b></a>` : ''}${callChip(i, px)}
    <div class="cl-tp">${i.tp ? `<b>Rs ${num(i.tp)}</b>` : '<b>—</b>'}<small class="${u == null ? '' : cls(u)}">${u == null ? 'no target' : (u >= 0 ? '+' : '−') + Math.abs(u).toFixed(1) + '% vs now'}</small></div>
    <a class="cl-t" href="${esc(i.u)}" target="_blank" rel="noopener noreferrer"><span>${esc(i.t)}</span><small>${i.b ? esc(i.b) + ' · ' : ''}${esc(i.s || 'News')} · ${callAgo(i.d)}</small></a></div>`;
}

const callsNote = d => `<div class="lbl note" style="margin-top:12px">Targets and ratings are the opinions of brokerages and analysts as reported in public news headlines (${d && d.updatedAt ? 'updated ' + callAgo(d.updatedAt) : 'not collected yet'}). The list is not complete, a target can be out of date, and a rating marked "implied" is only the target compared with today's price. Not investment advice.</div>`;

// consensus over the calls of the last 12 months for one stock
function callsSummary(items, sym) {
  const px = callPx(sym), cut = Date.now() - 365 * 864e5, rec = items.filter(i => i.d >= cut), withTp = rec.filter(i => i.tp);
  const cnt = { BUY: 0, HOLD: 0, SELL: 0 }; rec.forEach(i => { const c = callRate(i, px).r; if (c) cnt[c]++; });
  const avgTp = withTp.length ? withTp.reduce((a, i) => a + i.tp, 0) / withTp.length : null, up = avgTp && px ? (avgTp / px - 1) * 100 : null;
  return { n: rec.length, cnt, avgTp, up, last: rec.length ? Math.max(...rec.map(i => i.d)) : null, px };
}

// the stock page tab: the analyst consensus first, then the calls reported in the news
async function loadCalls(sym) {
  const box = $('#callsBox'); if (!box) return; box.innerHTML = '<div class="empty">Looking for broker views…</div>';
  const [d, cs] = await Promise.all([callsGet(), consGet(sym)]); if (!$('#callsBox')) return;
  const items = (d.items || []).filter(i => i.sym === sym).sort((a, b) => b.d - a.d), px = callPx(sym), tile = (l, v, sub, c = '') => `<div class="card"><div class="lbl">${l}</div><div class="val ${c}">${v}</div><small class="lbl">${sub}</small></div>`;
  const up = cs.n && cs.avg && px ? (cs.avg / px - 1) * 100 : null;
  const consHtml = cs.n ? `<div class="anhd" style="margin:4px 0 8px"><b>Analyst consensus</b><small>${cs.n} analyst${cs.n === 1 ? '' : 's'} · <a href="https://stockanalysis.com/quote/psx/${encodeURIComponent(sym.toLowerCase())}/forecast/" target="_blank" rel="noopener noreferrer">source</a></small></div>
    <div class="grid kpis wlsum">${tile('Consensus', `<span class="${consTone(cs.rating)}">${esc(cs.rating)}</span>`, 'rating of the analysts covering it')}${tile('Average target', 'Rs ' + num(cs.avg), up == null ? '' : (up >= 0 ? '+' : '−') + Math.abs(up).toFixed(1) + '% from Rs ' + num(px), up == null ? '' : cls(up))}${tile('Low – high target', num(cs.low) + ' – ' + num(cs.high), 'range of the analysts')}${tile('Buy · Hold · Sell', consSplit(cs), 'recommendations')}${cs.epsNow ? tile('EPS estimate', num(cs.epsNow) + ' → ' + (cs.epsNext ? num(cs.epsNext) : '—'), 'this year → next year') : ''}</div>${consCross(cs, px) ? `<div class="lbl" style="margin-top:8px">${consCross(cs, px)}</div>` : ''}` : `<div class="card"><div class="empty">No analyst consensus is published for ${esc(sym)}.</div></div>${cs.tv ? `<div class="lbl" style="margin-top:8px">${consCross(cs, px)}</div>` : ''}`;
  let rep = '';
  if (items.length) { const s = callsSummary(items, sym); rep = `<div class="anhd" style="margin:18px 0 8px"><b>Calls reported in the news</b><small>${s.n} in the last 12 months</small></div><div class="card cl-list">${items.map(i => callRow(i, false)).join('')}</div>`; }
  else rep = `<div class="lbl" style="margin-top:14px">No individual broker calls for ${esc(sym)} were found in the news lately.${d.error ? ' (The server could not collect headlines: ' + esc(d.error) + '.)' : ''}</div>`;
  const stance = ahlStance(sym), sPx = callPx(sym), sUp = stance && stance.tp && sPx ? (stance.tp / sPx - 1) * 100 : null, sBand = sUp == null ? '' : sUp > 10 ? 'BUY' : sUp >= -5 ? 'HOLD' : 'SELL', sNote = sBand && sBand !== stance.rating ? `<div class="lbl" style="margin-top:8px">At today's price the target is ${sUp >= 0 ? '+' : '−'}${Math.abs(sUp).toFixed(1)}% away. AHL's own bands (Buy above +10%, Hold −5% to +10%, Sell below −5%) would now give ${sBand}, so the note may be out of date.</div>` : '', stanceHtml = stance ? `<div class="grid kpis wlsum" style="margin-top:12px"><div class="card"><div class="lbl">Arif Habib stance</div><div class="val">${ahlStanceChip(stance)}</div><small class="lbl">${stance.tp ? 'Target Rs ' + num(stance.tp) + (stance.tpBy ? ' (' + esc(stance.tpBy) + ')' : '') + (callPx(sym) ? ' · ' + ((stance.tp / callPx(sym) - 1) * 100 >= 0 ? '+' : '−') + Math.abs((stance.tp / callPx(sym) - 1) * 100).toFixed(1) + '% vs now' : '') + ' · ' : ''}${ahlDate(stance.date)} · ${esc(stance.title)}</small></div></div>${sNote}` : '';
  const mine = ahlFor(sym), ahlHtml = mine.length ? `<div class="anhd" style="margin:18px 0 8px"><b>Your Arif Habib notes</b><small>${mine.length} mention${mine.length === 1 ? '' : 's'} of ${esc(sym)}</small></div><div class="card">${mine.slice(0, 6).map(n => ahlNoteHtml(n, sym)).join('')}</div>` : '';
  box.innerHTML = stanceHtml + consHtml + rep + ahlHtml + consNote;
}

// ---- analyst consensus (from the server: /api/consensus/SYM) ----
const consCache = new Map();
const consGet = sym => { if (!consCache.has(sym)) consCache.set(sym, fetch('/api/consensus/' + encodeURIComponent(sym)).then(r => r.ok ? r.json() : { n: 0 }).catch(() => ({ n: 0, error: 'unreachable' }))); return consCache.get(sym); };
setInterval(() => consCache.clear(), 3 * 3600e3); // the server keeps its own day-long copy
const consTone = r => /sell/i.test(r || '') ? 'dn' : /hold/i.test(r || '') ? 'warn' : /buy/i.test(r || '') ? 'up' : 'mut';
const consSplit = c => c && c.n ? `<span class="up">${(c.sb || 0) + (c.b || 0)}</span> · <span class="warn">${c.h || 0}</span> · <span class="dn">${(c.s || 0) + (c.ss || 0)}</span>` : '—';
const consCross = (c, px) => { // the second source (TradingView / FactSet): usually fewer analysts, so it is a cross-check, not a replacement
  if (!c || !c.tv || !c.tv.avg) return ''; const diff = c.n && c.avg ? (c.tv.avg / c.avg - 1) * 100 : null;
  return `TradingView: Rs ${num(c.tv.avg)} (${c.tv.n} analyst${c.tv.n === 1 ? '' : 's'})${diff == null ? '' : ` · ${diff >= 0 ? '+' : '−'}${Math.abs(diff).toFixed(0)}% vs the consensus${Math.abs(diff) > 12 ? ' — the sources disagree' : ''}`}`;
};
const consNote = '';

// Analytics tab: the consensus for every stock you hold, then the broker calls reported for them
function brokersTab(rep) {
  const cards = rep.cards.filter(c => c.price > 0);
  setTimeout(() => fillBrokers(cards));
  return ahlCardHtml(cards.map(c => c.sym)) + `<div class="card"><div class="anhd" style="margin:0 0 4px"><b>Analyst consensus on your holdings</b></div>
    <div class="grid kpis wlsum" id="bkSum" style="margin-top:12px"><div class="empty">Loading the latest targets…</div></div>
    <div class="scroll"><table class="bktbl"><tr><th>Stock</th><th class="r">Weight</th><th class="r">Analysts</th><th>Consensus</th><th>AHL stance</th><th class="r">Average target</th><th class="r">Upside</th><th class="hm r">Low – high</th><th class="hm">Buy · Hold · Sell</th><th class="hm r">TradingView</th></tr>
    ${cards.map(c => `<tr data-bks="${esc(c.sym)}"><td><a class="symcell" href="#/stock/${encodeURIComponent(c.sym)}">${avatar(c.sym)}<span><b>${esc(c.sym)}</b><small>${esc(c.name || '')}</small></span></a></td><td class="r">${c.weight.toFixed(1)}%</td><td class="r" data-f="n"><i class="lbl">…</i></td><td data-f="rating"></td><td data-f="ahl">${ahlStanceChip(ahlStance(c.sym))}${ahlStance(c.sym) && ahlStance(c.sym).tp ? ` <small class="lbl">TP ${num(ahlStance(c.sym).tp)}</small>` : ''}</td><td class="r" data-f="avg"></td><td class="r" data-f="up"></td><td class="hm r" data-f="range"></td><td class="hm" data-f="split"></td><td class="hm r" data-f="tv"></td></tr>`).join('')}</table></div></div>
    <div class="card" style="margin-top:12px"><div class="anhd"><b>Calls reported in the news</b></div><div id="bkCalls" class="cl-list" style="padding:0"><div class="empty">Looking for headlines…</div></div></div>${consNote}`;
}
async function fillBrokers(cards) {
  const syms = cards.map(c => c.sym), got = {};
  const sumHtml = () => { // equity-weighted view over the holdings that have analyst coverage
    const cov = cards.filter(c => got[c.sym] && got[c.sym].n > 0 && got[c.sym].avg), wTot = cards.reduce((a, c) => a + c.weight, 0) || 1, wCov = cov.reduce((a, c) => a + c.weight, 0);
    const up = wCov ? cov.reduce((a, c) => a + c.weight * (got[c.sym].avg / c.price - 1) * 100, 0) / wCov : null;
    const buy = cov.filter(c => /buy/i.test(got[c.sym].rating)), hold = cov.filter(c => /hold/i.test(got[c.sym].rating)), sell = cov.filter(c => /sell/i.test(got[c.sym].rating));
    const tile = (l, v, sub, c = '') => `<div class="card"><div class="lbl">${l}</div><div class="val ${c}">${v}</div><small class="lbl">${sub}</small></div>`;
    const best = cov.length ? [...cov].sort((x, y) => (got[y.sym].avg / y.price) - (got[x.sym].avg / x.price))[0] : null;
    return tile('Covered by analysts', `${cov.length} of ${cards.length}`, `${(wCov / wTot * 100).toFixed(0)}% of your equity`) + tile('Average upside to targets', up == null ? '—' : (up >= 0 ? '+' : '−') + Math.abs(up).toFixed(1) + '%', 'weighted by position size', up == null ? '' : cls(up))
      + tile('Consensus Buy · Hold · Sell', `<span class="up">${buy.length}</span> · <span class="warn">${hold.length}</span> · <span class="dn">${sell.length}</span>`, 'holdings by consensus rating') + tile('Most upside', best ? `${esc(best.sym)} +${((got[best.sym].avg / best.price - 1) * 100).toFixed(0)}%` : '—', 'highest average target vs price');
  };
  for (const c of cards) { // one stock at a time: the server reads each page politely and keeps it for a day
    const d = await consGet(c.sym); if (!document.getElementById('bkSum')) return; got[c.sym] = d;
    const tr = document.querySelector(`[data-bks="${CSS.escape(c.sym)}"]`);
    if (tr) { const f = k => tr.querySelector(`[data-f="${k}"]`), up = d.n && d.avg ? (d.avg / c.price - 1) * 100 : null;
      f('n').textContent = d.n ? d.n : '—'; f('rating').innerHTML = d.n ? `<span class="cl-r ${consTone(d.rating)}">${esc(d.rating)}</span>` : '<span class="lbl">not covered</span>'; f('avg').textContent = d.n && d.avg ? 'Rs ' + num(d.avg) : '—';
      f('up').innerHTML = up == null ? '—' : `<b class="${cls(up)}">${up >= 0 ? '+' : '−'}${Math.abs(up).toFixed(1)}%</b>`; f('range').textContent = d.n && d.low ? num(d.low) + ' – ' + num(d.high) : '—'; f('split').innerHTML = consSplit(d); const tvd = d.tv && d.tv.avg ? (d.n && d.avg ? (d.tv.avg / d.avg - 1) * 100 : null) : null; f('tv').innerHTML = d.tv && d.tv.avg ? `Rs ${num(d.tv.avg)} <small class="lbl">(${d.tv.n})</small>${tvd != null && Math.abs(tvd) > 12 ? ' <span title="The two sources differ by more than 12%">⚠</span>' : ''}` : '—'; }
    const box = document.getElementById('bkSum'); if (box) box.innerHTML = sumHtml();
  }
  const d = await callsGet(), held = new Set(syms), items = (d.items || []).filter(i => held.has(i.sym)).sort((a, b) => b.d - a.d).slice(0, 15), box = document.getElementById('bkCalls');
  if (box) box.innerHTML = items.length ? items.map(i => callRow(i, true)).join('') : '<div class="empty">No broker targets or ratings for your holdings were found in the news lately.</div>';
}

// ---- your Arif Habib (AHL) notes: the Morning News email (pasted) and research PDFs, read in your browser and kept in your own account only ----
const ahlList = () => (S.ahlNotes = S.ahlNotes || []);
const ahlDate = d => d ? new Date(d + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'undated';
function ahlSaveNotes(notes) {
  const list = ahlList(); notes.forEach(n => { const key = n.kind + '|' + (n.date || '') + '|' + n.title, i = list.findIndex(x => x.key === key); const rec = { ...n, key, at: Date.now() }; if (i >= 0) list[i] = rec; else list.push(rec); });
  list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.at - a.at); S.ahlNotes = list.slice(0, 150); save();
}
let pdfjsP = null;
const loadPdfJs = () => pdfjsP || (pdfjsP = new Promise((res, rej) => { if (window.pdfjsLib) return res(window.pdfjsLib); const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'; s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; res(window.pdfjsLib); }; s.onerror = () => rej(new Error('could not load the PDF reader')); document.head.appendChild(s); }));
async function pdfText(file) {
  const lib = await loadPdfJs(), doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; let out = '';
  for (let p = 1; p <= Math.min(doc.numPages, 14); p++) { const pg = await doc.getPage(p), tc = await pg.getTextContent(); let lastY = null, endX = null;
    for (const it of tc.items) { if (!it.str) continue; const x = it.transform ? it.transform[4] : 0, y = it.transform ? it.transform[5] : 0;
      if (lastY != null && lastY - y > 16) out += "\n\n"; else if (lastY != null && Math.abs(lastY - y) > 1) out += "\n"; else if (lastY != null && x - endX > 1.2) out += " ";
      out += it.str; lastY = y; endX = x + (it.width || 0); }
    out += "\n\n"; }
  return { text: out, pages: doc.numPages };
}
// ---- on-device text reading (OCR) for scanned PDFs and screenshots: Tesseract runs in your browser, nothing is uploaded ----
let tessP = null, tessWorker = null, tessProg = null;
const loadTess = () => tessP || (tessP = new Promise((res, rej) => { if (window.Tesseract) return res(window.Tesseract); const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'; s.onload = () => res(window.Tesseract); s.onerror = () => { tessP = null; rej(new Error('could not load the text reader: check your internet connection')); }; document.head.appendChild(s); }));
async function ocrCanvas(cv) {
  const T = await loadTess();
  if (!tessWorker) tessWorker = await T.createWorker('eng', 1, { logger: m => { if (m.status === 'recognizing text' && tessProg) tessProg(m.progress); else if (/loading|initializ/.test(m.status || '') && tessProg) tessProg(0, m.status); } });
  const { data } = await tessWorker.recognize(cv); return data.text || '';
}
async function ocrStop() { if (tessWorker) { try { await tessWorker.terminate(); } catch (e) { } tessWorker = null; } }
async function imageToCanvas(file) { const bmp = await createImageBitmap(file), k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); return cv; }
async function pdfOcr(file, onStep) { // draw each page (up to 6) and read it
  const lib = await loadPdfJs(), doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise, n = Math.min(doc.numPages, 6); let out = '';
  for (let p = 1; p <= n; p++) { onStep && onStep(p, n); const pg = await doc.getPage(p), vp = pg.getViewport({ scale: 2 }), cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; out += (await ocrCanvas(cv)) + '\n\n'; }
  return { text: out, pages: doc.numPages, read: n };
}

// the research note: pasted text (the Morning News email, or the text of any note) or files (PDFs and pictures), read here and kept in your own account
const ahlLooksNews = t => /Morning News/i.test(t) || ((t.match(/^https?:\/\//gm) || []).length >= 2 && /^(Positive|Negative|Neutral)\b/im.test(t));
function ahlImportSheet(after) {
  const sh = $('#sheet'); sh.oninput = null; sh.onchange = null; sh.className = 'sheet cpf ahlsheet'; delete sh.dataset.prof;
  sh.innerHTML = `<button type="button" class="cpf-x" id="ahlX" aria-label="Close">✕</button><h2>Import Arif Habib research</h2>
    <label class="cpf-l"><span>Paste the email or the text of a note <em>(you can also paste a screenshot)</em></span><textarea id="ahlText" rows="5" placeholder="Paste the Morning News email, or the text of a research note"></textarea></label>
    <label class="cpf-l"><span>Or choose PDFs or pictures <em>(scanned pages are read on this device)</em></span><input id="ahlFiles" type="file" accept="application/pdf,image/*" multiple></label>
    <div id="ahlPrev" class="lbl" style="min-height:1.4em"></div>
    <div class="lbl note">Everything is read here in your browser. Scanned pages and pictures are read with an on-device text reader (it downloads once, about 15 MB). Only the facts (date, tickers, tags, rating and target when the note states them, a short summary) are saved, and only in your own account. The file itself is not kept.</div>
    <div class="cpf-f"><button type="button" class="ghost" id="ahlCancel">Cancel</button><button type="button" id="ahlSave" disabled>Save</button></div>`;
  $('#modal').classList.remove('hidden'); let found = [], busy = false, note = '';
  const symSet = new Set(STOCKS.map(s => s.s));
  const show = extra => { const rows = found.map(n => n.kind === 'news' ? `<div>✔ <b>Morning News</b> ${ahlDate(n.date)}: ${n.items.length} stories, ${n.items.filter(i => i.syms.length).length} tagged to stocks, ${n.meetings.length} board meetings</div>` : n.empty ? `<div class="dn">✖ ${esc(n.title)}: ${esc(n.why || 'nothing readable was found')}</div>` : `<div>✔ <b>${esc(n.title)}</b> ${ahlDate(n.date)}: ${n.syms.length ? n.syms.join(', ') : 'no listed stock found'}${n.rating || n.tp ? ' · ' + (n.rating || '') + (n.tp ? ' Rs ' + n.tp : '') : ''}${n.ocr ? ' <small class="lbl">(read from the picture)</small>' : ''}</div>`); $('#ahlPrev').innerHTML = rows.join('') + (note ? `<div>${note}</div>` : '') + (extra || ''); $('#ahlSave').disabled = busy || !found.some(n => !n.empty); };
  const shut = () => { ocrStop(); closeForm(); sh.className = 'sheet'; };
  $('#ahlX').onclick = $('#ahlCancel').onclick = shut;
  const parseText = t => { found = found.filter(n => n.src !== 'text'); t = t.trim(); if (!t) return; if (ahlLooksNews(t)) { const r = AHLP.parseEmail(t); if (r.items.length || r.meetings.length) { r.src = 'text'; found.push(r); } } else if (t.length > 40) { const first = (t.split('\n').find(l => l.trim().length > 8) || 'Pasted note').trim().slice(0, 80), r = AHLP.parseReport(t, first, symSet); r.src = 'text'; if (r.syms.length || r.rating || r.date) found.push(r); } };
  $('#ahlText').oninput = e => { parseText(e.target.value); show(!found.some(n => n.src === 'text') && e.target.value.trim().length > 40 ? '<div class="dn">Nothing recognisable (no date, ticker or stance) was found in that text.</div>' : ''); };
  const progress = (what) => (p, st) => { note = `Reading ${what}${st ? ' (' + st + ')' : p ? ': ' + Math.round(p * 100) + '%' : '…'}`; show(); };
  const readOne = async (f, label) => { // text first; a scan or a picture goes through the on-device reader
    const isImg = /^image\//.test(f.type), title = f.name.replace(/\.[a-z0-9]+$/i, '');
    try {
      if (!isImg) { const { text } = await pdfText(f); if (text.replace(/\s+/g, '').length >= 200) return AHLP.parseReport(text, f.name, symSet); }
      let text = '';
      if (isImg) { tessProg = progress(label); text = await ocrCanvas(await imageToCanvas(f)); }
      else { const r = await pdfOcr(f, (p, n) => { tessProg = (q, st) => { note = `Reading ${label}: page ${p} of ${n}${st ? ' (' + st + ')' : q ? ', ' + Math.round(q * 100) + '%' : ''}`; show(); }; }); text = r.text; }
      if (text.replace(/\s+/g, '').length < 60) return { kind: 'report', title, empty: true, why: 'no text could be read from it' };
      const rep = AHLP.parseReport(text, f.name, symSet); rep.ocr = true; return rep;
    } catch (x) { return { kind: 'report', title, empty: true, why: x.message || 'could not be read' }; }
  };
  const addFiles = async files => { busy = true; found = found.filter(n => n.src !== 'file'); for (const f of files) { const r = await readOne(f, f.name); r.src = 'file'; found.push(r); note = ''; show(); } busy = false; note = ''; await ocrStop(); show(); };
  $('#ahlFiles').onchange = e => addFiles([...e.target.files]);
  $('#ahlText').addEventListener('paste', async e => { const img = [...(e.clipboardData ? e.clipboardData.items : [])].find(i => /^image\//.test(i.type)); if (!img) return; e.preventDefault(); const f = img.getAsFile(); if (f) { busy = true; tessProg = progress('the screenshot'); show(); try { const text = await ocrCanvas(await imageToCanvas(f)); const ta = $('#ahlText'); ta.value = (ta.value ? ta.value + '\n\n' : '') + text.trim(); parseText(ta.value); } catch (x) { note = 'The screenshot could not be read: ' + esc(x.message); } busy = false; note = note.startsWith('The screenshot') ? note : ''; await ocrStop(); show(); } });
  $('#ahlSave').onclick = () => { const good = found.filter(n => !n.empty); if (!good.length) return; ahlSaveNotes(good.map(n => { const { src, ...r } = n; return r.kind === 'news' ? { ...r, items: r.items.filter(i => i.syms.length || i.sec === 'company').slice(0, 30) } : r; })); shut(); if (after) after(); else render(); };
}

const ahlNoteHtml = (n, sym) => {
  const del = `<button type="button" class="ahl-x" data-ahldel="${esc(n.key)}" title="Remove this note" aria-label="Remove this note">✕</button>`;
  if (n.kind === 'news') { const rows = n.items.filter(i => sym ? i.syms.includes(sym) : i.syms.length); return `<div class="ahl-n"><div class="ahl-h"><b>Morning News</b><small>${ahlDate(n.date)}</small>${del}</div>${rows.map(i => `<div class="ahl-i"><span class="cl-r ${i.tone === 'positive' ? 'up' : i.tone === 'negative' ? 'dn' : 'mut'}">${esc(i.tone.toUpperCase())}</span><a href="${esc(i.u)}" target="_blank" rel="noopener noreferrer">${esc(i.t)}</a><small>${i.syms.map(s => '<a href="#/stock/' + encodeURIComponent(s) + '">' + esc(s) + '</a>').join(' ')}</small></div>`).join('') || '<div class="lbl">No stock-specific tags in this email.</div>'}${(n.meetings || []).filter(m => !sym || m.sym === sym).length && !sym ? `<div class="lbl" style="margin-top:6px">Board meetings: ${n.meetings.map(m => esc(m.sym) + ' ' + esc(m.time)).join(' · ')}</div>` : ''}</div>`; }
  return `<div class="ahl-n"><div class="ahl-h"><b>${esc(n.title)}</b><small>${ahlDate(n.date)}</small>${del}</div>${n.rating || n.tp ? `<div class="ahl-i">${n.rating ? '<span class="cl-r ' + callTone(n.rating) + '">' + n.rating + '</span>' : ''}${n.tp ? '<b>Target Rs ' + num(n.tp) + '</b>' : ''}</div>` : ''}${n.summary ? `<div class="lbl ahl-s">${esc(n.summary)}</div>` : ''}<div class="ahl-t">${(n.syms || []).map(s => '<a href="#/stock/' + encodeURIComponent(s) + '">' + esc(s) + '</a>').join(' ')}</div></div>`;
};
function ahlCardHtml(heldSyms) {
  const list = ahlList(), held = new Set(heldSyms || []), sorted = [...list].sort((a, b) => ((b.syms || []).some(s => held.has(s)) || (b.items || []).some(i => i.syms.some(s => held.has(s))) ? 1 : 0) - (((a.syms || []).some(s => held.has(s)) || (a.items || []).some(i => i.syms.some(s => held.has(s)))) ? 1 : 0) || (b.date || '').localeCompare(a.date || ''));
  return `<div class="card" style="margin-bottom:12px"><div class="row wrap"><div class="anhd" style="margin:0"><b>Your Arif Habib research</b></div><button type="button" class="sm" id="ahlImport">+ Import</button></div>${sorted.length ? sorted.slice(0, 10).map(n => ahlNoteHtml(n)).join('') : '<div class="empty">Nothing imported yet.</div>'}</div>`;
}
const ahlStance = sym => ahlList().filter(n => n.rating && n.kind === 'report' && (n.rsym === sym || (!n.rsym && (n.syms || []).length === 1 && n.syms[0] === sym))).sort((a, c) => (c.date || '').localeCompare(a.date || ''))[0] || null;
const ahlStanceChip = n => n ? `<span class="cl-r ${callTone(n.rating)}" title="${esc(n.title)} (${ahlDate(n.date)})">${n.rating}${n.action ? '<i>' + esc(n.action) + '</i>' : ''}</span>` : '<span class="lbl">—</span>';
const ahlFor = sym => ahlList().filter(n => (n.syms || []).includes(sym) || (n.items || []).some(i => i.syms.includes(sym)));
document.addEventListener('click', e => {
  if (e.target.closest('#ahlImport')) { e.preventDefault(); ahlImportSheet(); return; }
  const d = e.target.closest('[data-ahldel]'); if (d) { e.preventDefault(); S.ahlNotes = ahlList().filter(n => n.key !== d.dataset.ahldel); save(); render(); }
});
