// Firebase web app settings for sign-in and cloud sync. Set to null to run Zarfolio locally without a login (data stays in this browser).
// These values are not secrets (they identify the project); access is protected by the sign-in and by firestore.rules.
window.ZARFOLIO_FIREBASE = {
  apiKey: 'AIzaSyCE36BXnzEAAia13poRHAyFH7uQAWk__XM',
  authDomain: 'zarfolio-27be2.firebaseapp.com',
  projectId: 'zarfolio-27be2',
  storageBucket: 'zarfolio-27be2.firebasestorage.app',
  messagingSenderId: '709385004981',
  appId: '1:709385004981:web:c533d1083e4c5e92669bfc'
};
// Development only: http://localhost:8765/?nocloud=1 skips the login and uses this browser's saved data.
if (/^(localhost|127.0.0.1|10.0.2.2)$/.test(location.hostname) && /[?&]nocloud=1/.test(location.search)) window.ZARFOLIO_FIREBASE = null;
// Address of the price server when the website is hosted separately from it (Firebase Spark plan cannot forward /api to Cloud Run).
// Leave '' when the website and the server are the same address (running locally).
window.ZARFOLIO_API = '';
if (window.ZARFOLIO_API) { // send price/market-data requests to the separate server
  const f = window.fetch.bind(window), base = window.ZARFOLIO_API.replace(/\/$/, '');
  // /api/ calls carry the signed-in user's token (window.zfToken is set by cloud.js); logos are public images
  window.zfSignedIn = new Promise(res => { window.zfSignedInDone = res; }); // resolved by cloud.js once the user is signed in
  window.fetch = async (u, o) => {
    if (typeof u !== 'string') return f(u, o);
    if (/^\/api\//.test(u)) { if (window.ZARFOLIO_FIREBASE) await window.zfSignedIn; /* hold price/chart requests until sign-in, instead of sending them without a token and getting 401 */ let t = null; try { t = window.zfToken ? await window.zfToken() : null; } catch (e) { } return f(base + u, t ? { ...(o || {}), headers: { ...((o && o.headers) || {}), Authorization: 'Bearer ' + t } } : o); }
    return /^\/logos\//.test(u) ? f(base + u, o) : f(u, o);
  };
}
