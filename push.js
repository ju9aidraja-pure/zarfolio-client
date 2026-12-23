// Price alerts while the phone app is closed.
// The app keeps a small document users/<uid>/state/push = { p: JSON string { tokens: [Expo push tokens], alerts: [{ id, sym, dir, px }] } } (written by the app whenever alerts change).
// Once a minute while the market is open this reads those documents with the server's own Google identity (no extra package), and for every alert whose level has been
// reached sends a notification through Expo's push service, marks the alert as hit in the user's saved data (so the app does not announce it again) and drops it from the push document.
const EXPO = 'https://exp.host/--/api/v2/push/send';
const META = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';

// alerts whose price level has been reached (pure, also used by the tests)
function due(alerts, prices) {
  return (alerts || []).filter(a => { const p = prices[a.sym] && prices[a.sym][0]; return p > 0 && !a.hit && !a.paused && ((a.dir === 'above' && p >= a.px) || (a.dir === 'below' && p <= a.px)); });
}

function createPush(project, getPrices, marketOpen, opts = {}) {
  const base = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
  const doFetch = opts.fetch || fetch;
  let tok = { v: '', exp: 0 }, busy = false;
  const token = async () => {
    if (opts.token) return opts.token();
    if (Date.now() < tok.exp) return tok.v;
    const r = await doFetch(META, { headers: { 'Metadata-Flavor': 'Google' } }); if (!r.ok) throw new Error('token ' + r.status);
    const j = await r.json(); tok = { v: j.access_token, exp: Date.now() + (j.expires_in - 120) * 1000 }; return tok.v;
  };
  const call = async (path, init = {}) => {
    const r = await doFetch(base + path, { ...init, headers: { ...(init.headers || {}), Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' } });
    if (!r.ok) { const e = new Error('firestore ' + r.status); e.status = r.status; throw e; }
    return r.json();
  };
  const strOf = d => (d && d.fields && d.fields.p && d.fields.p.stringValue) || '';

  async function listPushDocs() { // every "state" document with only the field p returned: the saved-data documents have none, so they come back empty
    const out = await call(':runQuery', { method: 'POST', body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'state', allDescendants: true }], select: { fields: [{ fieldPath: 'p' }] } } }) });
    return out.filter(x => x.document && /\/users\/[^/]+\/state\/push$/.test(x.document.name) && strOf(x.document)).map(x => ({ name: x.document.name, uid: x.document.name.split('/users/')[1].split('/')[0], data: JSON.parse(strOf(x.document)) }));
  }
  async function markHit(uid, ids, hit) { // set hit on the alerts inside the user's saved JSON (retry once if the app saved at the same moment)
    for (let k = 0; k < 2; k++) {
      try {
        const d = await call(`/users/${uid}/state/main`), all = JSON.parse(d.fields.json.stringValue); let n = 0;
        (all.alerts || []).forEach(a => { if (ids.includes(a.id) && !a.hit) { a.hit = hit[a.id]; n++; } }); if (!n) return;
        const rev = Date.now(); all._rev = rev;
        await call(`/users/${uid}/state/main?updateMask.fieldPaths=json&updateMask.fieldPaths=rev&currentDocument.updateTime=${encodeURIComponent(d.updateTime)}`, { method: 'PATCH', body: JSON.stringify({ fields: { json: { stringValue: JSON.stringify(all) }, rev: { integerValue: String(rev) } } }) });
        return;
      } catch (e) { if (e.status !== 409 && e.status !== 400) return; }
    }
  }
  async function savePush(name, data) { await call('/' + name.split('/documents/')[1] + '?updateMask.fieldPaths=p', { method: 'PATCH', body: JSON.stringify({ fields: { p: { stringValue: JSON.stringify(data) } } }) }); }
  async function send(msgs) {
    if (!msgs.length) return [];
    const r = await doFetch(EXPO, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(msgs) });
    const j = await r.json().catch(() => ({})); return Array.isArray(j.data) ? j.data : [];
  }

  async function tick() {
    if (busy || (marketOpen && !marketOpen())) return; busy = true;
    try {
      const docs = await listPushDocs(); if (!docs.length) return;
      const prices = await getPrices();
      for (const d of docs) {
        const hits = due(d.data.alerts, prices), tokens = d.data.tokens || []; if (!hits.length) continue;
        const msgs = [], owner = []; hits.forEach(a => tokens.forEach(t => { msgs.push({ to: t, sound: 'default', channelId: 'alerts', title: 'Price alert: ' + a.sym, body: `${a.sym} ${a.dir === 'above' ? 'rose to' : 'fell to'} ${prices[a.sym][0].toFixed(2)} (your level ${a.px}).`, data: { sym: a.sym } }); owner.push(t); }));
        const tickets = await send(msgs), dead = new Set(); tickets.forEach((tk, i) => { if (tk && tk.status === 'error' && tk.details && tk.details.error === 'DeviceNotRegistered') dead.add(owner[i]); });
        const hit = {}; hits.forEach(a => { hit[a.id] = { at: Date.now(), px: prices[a.sym][0] }; });
        await markHit(d.uid, hits.map(a => a.id), hit);
        await savePush(d.name, { tokens: tokens.filter(t => !dead.has(t)), alerts: (d.data.alerts || []).filter(a => !hit[a.id]) });
      }
    } catch (e) { console.log('push tick failed:', e.message); } finally { busy = false; }
  }
  const timer = setInterval(tick, 60e3); if (timer.unref) timer.unref();
  return { tick };
}

module.exports = { createPush, due };
