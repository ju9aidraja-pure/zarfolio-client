// ---------- Other Assets: things you own that aren't a PSX stock, fund or metal — property, crypto, bank accounts, anything else — tracked by hand.
// Not tied to any portfolio (S.otherAssets, account-wide). The one checkbox per asset ("on the dashboard") is a single on/off switch: checked, it counts
// everywhere at once — its own card next to your portfolio cards (homeFilterCards, pfpages.js), its own class in the Asset Allocation donut (Property /
// Crypto / Other Assets, or folded into the existing Cash class for a bank account — see AC_CLASSES in fund-ui.js), and in the Total Net Worth tile.
// Unchecked, it's just parked in this list — invisible everywhere else. Loaded after pfpages.js; uses its openForm/save/render helpers.
const OA_CATS = [['property', 'Property', 're'], ['crypto', 'Crypto', 'cr'], ['cash', 'Bank Account / Cash', 'cash'], ['other', 'Other', 'other']];
const oaBucket = cat => (OA_CATS.find(c => c[0] === cat) || OA_CATS[3])[2];
const oaLabel = cat => (OA_CATS.find(c => c[0] === cat) || OA_CATS[3])[1];
const oaList = () => S.otherAssets || [];
const oaActive = () => oaList().filter(a => a.showCard);
const oaTotal = () => oaList().reduce((a, x) => a + (+x.value || 0), 0);
const oaActiveTotal = () => oaActive().reduce((a, x) => a + (+x.value || 0), 0);

function otherAssetForm(edit) {
  const e = edit || null;
  openForm(`<h2>${e ? 'Edit asset' : 'Add an asset'}</h2>
    <label class="lbl">Name<input id="f_oaname" maxlength="60" placeholder="e.g. DHA Plot, Binance Wallet, Meezan Savings" value="${e ? esc(e.name) : ''}"></label>
    <label class="lbl">Category<select id="f_oacat">${OA_CATS.map(([k, l]) => `<option value="${k}" ${e && e.category === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="lbl">Current value (Rs)<input id="f_oaval" type="number" min="0" step="0.01" placeholder="0.00" value="${e ? e.value : ''}"></label>
    <label class="fcheck"><input type="checkbox" id="f_oacard" ${!e || e.showCard ? 'checked' : ''}> On the dashboard <small class="lbl">(its own card, counted in Asset Allocation and Total Net Worth)</small></label>
    <div id="f_err" class="dn" role="alert" style="font-size:13px;min-height:1em"></div>`, f => {
    const err = m => { const el = $('#f_err'); if (el) el.textContent = m; return false; };
    const name = f('oaname').trim(), category = f('oacat'), value = +f('oaval');
    if (!name) return err('Give this asset a name.');
    if (!(value >= 0)) return err('Enter a value, zero or above.');
    S.otherAssets = S.otherAssets || [];
    const showCard = $('#f_oacard').checked;
    if (e) { const was = S.otherAssets.find(x => x.id === e.id); if (was) Object.assign(was, { name, category, value, showCard }); }
    else S.otherAssets.push({ id: uid(), name, category, value, showCard });
  }, e ? 'Save changes' : 'Add asset');
}

function otherAssetsTab() {
  const list = oaList(), total = oaTotal();
  const row = a => `<div class="oarow" data-id="${esc(a.id)}">
    <span class="dot" style="background:var(--ac-${oaBucket(a.category)})"></span>
    <span class="rbr-n"><b>${esc(a.name)}</b><small>${esc(oaLabel(a.category))}</small></span>
    <b>${fmt(a.value)}</b>
    <label class="fcheck sm" title="Counts on the dashboard: its own card, Asset Allocation, and Total Net Worth"><input type="checkbox" class="oa-showcard" data-id="${esc(a.id)}" ${a.showCard ? 'checked' : ''}> On dashboard</label>
    <span class="row" style="gap:4px;justify-content:flex-end"><button type="button" class="iconbtn oa-edit" data-id="${esc(a.id)}" title="Edit">✎</button><button type="button" class="iconbtn oa-del" data-id="${esc(a.id)}" title="Delete">✕</button></span></div>`;
  return `<div class="card">
    <div class="row wrap"><div><b>Other Assets</b><div class="lbl">Property, crypto, bank accounts or anything else you want counted — tracked by hand. Tick "On dashboard" to give it a card next to your portfolios, add it to your Asset Allocation, and count it in Total Net Worth.</div></div>
    <button type="button" class="sm" id="oaAddBtn">+ Add asset</button></div>
    ${list.length ? `<div class="oalist">${list.map(row).join('')}</div><div class="row" style="justify-content:flex-end;margin-top:10px"><span class="lbl">Total&nbsp;</span><b>${fmt(total)}</b></div>` : '<div class="empty" style="margin-top:14px">No other assets added yet. Property, crypto, a bank account — add anything you want counted in your allocation.</div>'}
  </div>`;
}
function bindOtherAssets() {
  const btn = $('#oaAddBtn'); if (btn) btn.onclick = () => otherAssetForm();
  document.querySelectorAll('.oa-edit').forEach(b => b.onclick = () => otherAssetForm(oaList().find(x => x.id === b.dataset.id)));
  document.querySelectorAll('.oa-del').forEach(b => b.onclick = async () => {
    if (!await askConfirm({ title: 'Delete this asset?', text: 'This removes it from your net worth and Asset Allocation.', ok: 'Delete' })) return;
    S.otherAssets = oaList().filter(x => x.id !== b.dataset.id); save(); render(); });
  document.querySelectorAll('.oa-showcard').forEach(c => c.onchange = () => { const a = oaList().find(x => x.id === c.dataset.id); if (a) { a.showCard = c.checked; save(); } });
}

// one card for an "on the dashboard" asset, styled to sit right alongside the portfolio cards in homeFilterCards (pfpages.js) — not selectable/clickable
// like those are (there's nothing to filter by), just a plain read-only card with the same look.
function otherAssetCardHtml(a) {
  return `<div class="card hfcard oa-hfcard"><span class="row" style="justify-content:flex-start;gap:10px"><span class="dot" style="background:var(--ac-${oaBucket(a.category)})"></span><b>${esc(a.name)}</b><span class="lbl">${esc(oaLabel(a.category))}</span></span>
    <span class="hfnum">${fmt(a.value)}</span></div>`;
}
// the same, in mobile's simpler m-pfcard style, alongside mPfCards (mobile.js)
function otherAssetMCardHtml(a) {
  return `<div class="m-pfcard oa-mcard"><div class="mpc-top"><span class="dot" style="background:var(--ac-${oaBucket(a.category)})"></span><span class="mpc-id"><b>${esc(a.name)}</b><small>${esc(oaLabel(a.category))}</small></span><span class="mpc-val"><b>${big(a.value)}</b></span></div></div>`;
}
