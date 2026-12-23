// Checks a Firebase sign-in token (ID token) without any extra package: verifies the RS256 signature against Google's published certificates,
// then the issuer, audience (your project id), expiry and subject. Used by serve.js to keep the price API for signed-in Zarfolio users only.
const crypto = require('crypto');
const CERT_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let cache = { at: 0, ttl: 0, certs: {} };

async function googleCert(kid) {
  if (!cache.certs[kid] || Date.now() > cache.at + cache.ttl) {
    const r = await fetch(CERT_URL); if (!r.ok) throw new Error('cert fetch ' + r.status);
    const m = (r.headers.get('cache-control') || '').match(/max-age=(\d+)/);
    cache = { at: Date.now(), ttl: (m ? +m[1] : 3600) * 1000, certs: await r.json() };
  }
  return cache.certs[kid];
}

// returns the token's claims (uid is claims.sub) or null when anything is wrong
async function verifyToken(token, project, getCert = googleCert) {
  if (!token || !project) return null;
  const parts = token.split('.'); if (parts.length !== 3) return null;
  let head, claims; try { head = JSON.parse(Buffer.from(parts[0], 'base64url')); claims = JSON.parse(Buffer.from(parts[1], 'base64url')); } catch (e) { return null; }
  if (head.alg !== 'RS256' || !head.kid) return null;
  const cert = await getCert(head.kid); if (!cert) return null;
  let ok = false; try { ok = crypto.createVerify('RSA-SHA256').update(parts[0] + '.' + parts[1]).verify(crypto.createPublicKey(cert), Buffer.from(parts[2], 'base64url')); } catch (e) { return null; }
  const now = Date.now() / 1000;
  if (!ok || claims.aud !== project || claims.iss !== 'https://securetoken.google.com/' + project || !(claims.exp > now) || claims.iat > now + 300 || !claims.sub) return null;
  return claims;
}

module.exports = { verifyToken };
