// A tiny Firestore REST client used purely as a shared, persistent cache for the background syncs' results
// (psx-data/json/*.json, announcements/actions/*.json, announcements/recent-by-symbol/*.json).
//
// Why this exists: Cloud Run instances are stateless and ephemeral — when there's no traffic for a while the
// instance is torn down entirely (scale-to-zero, the default, to stay free), and the next request cold-starts a
// BRAND NEW instance whose local disk only has whatever was committed into the Docker image at build time. A
// background sync that successfully wrote fresh data to one instance's disk is invisible to every other instance,
// including the very next cold start — so real visitors kept seeing stale (sometimes weeks-old) data even though
// the sync itself was running and "succeeding" the whole time. Firestore is the one piece of storage every
// instance already shares, so writing sync results there instead of (or in addition to) local disk makes freshness
// survive cold starts without needing an always-on instance (--min-instances, which has a real recurring cost).
//
// Same technique push.js already uses in production: the Cloud Run service account's own metadata-server token,
// talking to the plain Firestore REST API. No npm dependency, no separate credentials to manage.
const META = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';
let tok = { v: '', exp: 0 };
async function token() {
  if (Date.now() < tok.exp) return tok.v;
  const r = await fetch(META, { headers: { 'Metadata-Flavor': 'Google' } }); if (!r.ok) throw new Error('token ' + r.status);
  const j = await r.json(); tok = { v: j.access_token, exp: Date.now() + (j.expires_in - 120) * 1000 }; return tok.v;
}

// Each document holds one field, `j`, whose value is a JSON string of whatever you pass in — keeps this generic
// (works for a single blob like upcoming-events.json or a per-symbol {actions, recent} pair) without needing a
// real schema. Docs are small (well under Firestore's 1 MiB limit) even for a symbol with a long history.
function createFsCache(project, collection) {
  const docsBase = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
  const name = id => `projects/${project}/databases/(default)/documents/${collection}/${id}`;
  const call = async (url, init = {}) => {
    const r = await fetch(url, { ...init, headers: { ...(init.headers || {}), Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' } });
    if (!r.ok) { const e = new Error('firestore ' + r.status); e.status = r.status; throw e; }
    return r.json();
  };
  async function get(id) {
    try { const d = await call(`${docsBase}/${collection}/${encodeURIComponent(id)}`); return JSON.parse(d.fields.j.stringValue); }
    catch (e) { if (e.status === 404) return null; throw e; }
  }
  async function set(id, data) { await call(`${docsBase}/${collection}/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ fields: { j: { stringValue: JSON.stringify(data) } } }) }); }
  // entries: [{id, data}] — chunked to stay under Firestore's 500-write-per-commit limit
  async function batchSet(entries) {
    for (let i = 0; i < entries.length; i += 450) {
      const writes = entries.slice(i, i + 450).map(({ id, data }) => ({ update: { name: name(id), fields: { j: { stringValue: JSON.stringify(data) } } } }));
      await call(`${docsBase}:commit`, { method: 'POST', body: JSON.stringify({ writes }) });
    }
  }
  return { get, set, batchSet };
}
module.exports = { createFsCache };
