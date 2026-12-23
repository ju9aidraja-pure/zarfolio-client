// A confirmation popup in the app's own style, used before anything is deleted. askConfirm({ title, text, ok, danger }) resolves true or false.
const CFM_WARN = '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.3h.01"/>', CFM_INFO = '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', CFM_LIST = '<path d="M4 6h16M4 12h16M4 18h10"/>';
// askConfirm({ title, text, ok, cancel, danger, icon, single, choices }) -> true / false; with choices -> the index picked, or -1. The app's own popup, used instead of the browser's confirm / alert / prompt.
function askConfirm(o = {}) {
  return new Promise(res => {
    document.getElementById('cfm')?.remove();
    const el = document.createElement('div'); el.id = 'cfm'; el.className = 'cfm'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'cfmT');
    const esc_ = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), choices = Array.isArray(o.choices) ? o.choices : null, none = choices ? -1 : false;
    const no = `<button type="button" class="ghost" id="cfmNo">${esc_(o.cancel || 'Cancel')}</button>`, yes = `<button type="button" id="cfmYes" class="${o.danger === false ? '' : 'cfm-danger'}">${esc_(o.ok || 'Delete')}</button>`;
    el.innerHTML = `<div class="cfm-card"><div class="cfm-ico ${o.danger === false ? '' : 'dn'}" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${o.icon || '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>'}</svg></div>
      <b id="cfmT">${esc_(o.title || 'Are you sure?')}</b>${o.text ? `<p>${esc_(o.text)}</p>` : ''}
      ${choices ? `<div class="cfm-choices">${choices.map((x, i) => `<button type="button" class="cfm-choice" data-ci="${i}"><b>${esc_(x.label)}</b>${x.sub ? `<small>${esc_(x.sub)}</small>` : ''}</button>`).join('')}</div>` : ''}
      <div class="cfm-btns">${choices ? no : o.single ? yes : no + yes}</div></div>`;
    const done = v => { document.removeEventListener('keydown', key, true); el.remove(); res(v); };
    const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(none); } else if (e.key === 'Tab') { const b = [...el.querySelectorAll('button')], i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length].focus(); } };
    el.addEventListener('click', e => { if (e.target === el) done(none); });
    document.body.appendChild(el); const n = el.querySelector('#cfmNo'), y = el.querySelector('#cfmYes'); if (n) n.onclick = () => done(none); if (y) y.onclick = () => done(true);
    el.querySelectorAll('[data-ci]').forEach(b => b.onclick = () => done(+b.dataset.ci));
    document.addEventListener('keydown', key, true); (el.querySelector('[data-ci]') || n || y).focus();
  });
}
const askInfo = o => askConfirm({ danger: false, single: true, ok: 'OK', icon: CFM_INFO, ...o });   // a message with one OK button
const askChoice = o => askConfirm({ danger: false, icon: CFM_LIST, ...o });                          // pick one of o.choices: [{ label, sub }]
// the wording for deleting one trade or one dividend of a portfolio (id = the stored id)
function delText(pf, kind, id) {
  if (kind === 't') { const t = pf.trades.find(x => x.id === id); if (!t) return { title: 'Delete this trade?' }; const e = typeof cashEffect === 'function' ? -cashEffect(t) : 0;
    return { title: 'Delete this trade?', text: `${t.opening ? 'Opening position: ' : ''}${t.action || t.type} ${t.qty.toLocaleString()} ${t.sym}${t.date ? ' on ' + t.date : ''}.${e && !t.opening ? ` Your cash will change by ${e > 0 ? '+' : '−'}Rs ${Math.abs(e).toLocaleString('en-PK', { maximumFractionDigits: 2 })}.` : ''}` }; }
  const d = pf.dividends.find(x => x.id === id); return { title: 'Delete this dividend?', text: d ? `${d.sym}${d.date ? ' on ' + d.date : ''}: Rs ${Number(d.amount).toLocaleString('en-PK', { maximumFractionDigits: 2 })}.` : '' };
}
