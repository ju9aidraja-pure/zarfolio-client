// Sign-in (Firebase Auth) and cloud sync (Firestore) for Zarfolio. Loaded after app.js.
// Inactive until firebase-config.js holds a config: then the app is locked behind a login screen and every change is saved to
// users/{uid}/state/main (one JSON document per user), so the same account shows the same portfolios on every device.
// The browser copy (localStorage) stays as an offline cache and is wiped on sign-out.
const CLOUD = { user: null, auth: null, db: null, ref: null, unsub: null, timer: null, retry: null, applying: false, status: '' };
const cloudOn = () => !!(window.ZARFOLIO_FIREBASE && window.ZARFOLIO_FIREBASE.apiKey);
window.zfToken = async () => CLOUD.user ? CLOUD.user.getIdToken() : null; // sign-in token for the price server (refreshed automatically)
const UID_KEY = 'zarfolio-uid', FB_VER = '10.12.2', MAX_JSON = 900000; // a Firestore document holds up to 1 MiB

function fbLoadScript(src) { return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('Could not load ' + src)); document.head.appendChild(s); }); }
async function loadFirebase() { for (const p of ['app', 'auth', 'firestore']) await fbLoadScript(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-${p}-compat.js`); }

// ---- account card (Settings) ----
function accountCard() {
  if (!cloudOn()) return '<div class="card"><b>Junaid</b><div class="lbl">Your portfolios are stored in this browser on this device. Cloud sync is off (add your Firebase settings in firebase-config.js to turn on sign-in and sync).</div></div>';
  const u = CLOUD.user; if (!u) return '<div class="card"><b>Not signed in</b></div>';
  return `<div class="card row wrap"><div><b>${esc((typeof avName === 'function' && avName()) || u.displayName || u.email || 'Your account')}</b><div class="lbl">${esc(u.email || '')} · <span id="syncState">${esc(CLOUD.status || 'Synced')}</span></div></div><button class="sm ghost" id="signOutBtn">Sign out</button></div>`;
}
const DIRTY_KEY = 'zarfolio-dirty'; // time of a local change that has not reached the account yet: such a change must never be replaced by older data from the account
function setStatus(t) { CLOUD.status = t; const el = $('#syncState'); if (el) el.textContent = t; }

// ---- login screen ----
const keepSaved = () => { try { return localStorage.getItem('zarfolio-keep') !== '0'; } catch (e) { return true; } }; // default: stay signed in
let authMode = 'in'; // 'in' | 'up' | 'reset'
const IN_APP = !!window.Capacitor || /; wv\)|Capacitor/.test(navigator.userAgent); // Google blocks its sign-in page inside an app's web view, so the app uses email and password
const AUTH_ERR = { 'auth/invalid-credential': 'The email or password is not correct.', 'auth/wrong-password': 'The email or password is not correct.', 'auth/user-not-found': 'No account uses that email address.', 'auth/email-already-in-use': 'An account with that email already exists. Try signing in instead.',
  'auth/weak-password': 'Choose a stronger password (at least 8 characters).', 'auth/invalid-email': 'Enter a valid email address.', 'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.', 'auth/network-request-failed': 'No internet connection. Check your network and try again.',
  'auth/popup-closed-by-user': '', 'auth/cancelled-popup-request': '', 'auth/popup-blocked': 'Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.', 'auth/unauthorized-domain': 'This website address is not authorised for sign-in yet. Add it under Authentication, Settings, Authorized domains in Firebase.' };
const A_ICON = { eye: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.9 17.9A10.4 10.4 0 0 1 12 19C5.6 19 2 12 2 12a18 18 0 0 1 4.1-5"/><path d="M9.9 5.2A9.6 9.6 0 0 1 12 5c6.4 0 10 7 10 7a18 18 0 0 1-2.2 3.2"/><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2"/><path d="M2 2l20 20"/></svg>',
  mail: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
  user: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 5-5 8-5s6.5 1 8 5"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  warn: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.01"/></svg>',
  ok: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/></svg>',
  google: '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.1 1.4-4.9 2.3-8.2 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>' };
const A_MARK = '<svg viewBox="0 0 1000 1000" width="40" height="40" aria-hidden="true"><rect width="1000" height="1000" rx="225" fill="#111827"/><g transform="translate(500 500) scale(1.1) translate(-500 -500)"><path d="M478 332V216A26 26 0 0 1 530 216V332ZM582 332V150A26 26 0 0 1 634 150V332ZM687 332V255A26 26 0 0 1 739 255V332Z" fill="#f2bd4a"/><path d="M244 416H730L360 826H756" fill="none" stroke="#ffffff" stroke-width="100" stroke-linecap="round" stroke-linejoin="round"/></g></svg>';
const aField = (id, label, icon, input, hint = '') => `<div class="afld" id="${id}Box"><label for="${id}">${label}</label><div class="afw"><span class="aico">${icon}</span>${input}</div>${hint}<div class="aerr" id="${id}Err" role="alert"></div></div>`;
const aPass = (id, label, ac, hint = '', ph = '') => aField(id, label, A_ICON.lock, `<input id="${id}" type="password" autocomplete="${ac}" autocapitalize="none" spellcheck="false" placeholder="${ph || (ac === 'new-password' ? 'At least 8 characters' : 'Your password')}"><button type="button" class="eye" data-eye="${id}" aria-label="Show password" aria-pressed="false">${A_ICON.eye}</button>`, hint);
const PW_LABELS = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];
const pwScore = p => { if (p.length < 8) return p.length ? 0 : -1; let s = 1; if (p.length >= 12) s++; if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++; if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) s++; else if (/\d/.test(p) || /[^A-Za-z0-9]/.test(p)) s += 0.5; return Math.min(4, Math.floor(s)); };

function showGate(msg, kind) {
  let g = $('#authGate'); if (!g) { g = document.createElement('div'); g.id = 'authGate'; document.body.appendChild(g); }
  const up = authMode === 'up', reset = authMode === 'reset';
  const title = reset ? 'Reset your password' : up ? 'Create your account' : 'Welcome back';
  const sub = reset ? 'Enter the email you signed up with and we will send you a link to choose a new password.' : up ? 'Setting up an account takes less than one minute.' : 'Sign in to see your portfolios, performance and portfolio health.';
  const form = reset ? `${aField('gEmail', 'Email address', A_ICON.mail, '<input id="gEmail" type="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" placeholder="you@example.com">')}`
    : `${up ? aField('gName', 'Full name', A_ICON.user, '<input id="gName" type="text" autocomplete="name" placeholder="Your name">') : ''}${aField('gEmail', 'Email address', A_ICON.mail, '<input id="gEmail" type="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" placeholder="you@example.com">')}
    ${aPass('gPass', 'Password', up ? 'new-password' : 'current-password', up ? '<div class="pwm" id="gMeter" hidden><div class="pwbar"><i></i><i></i><i></i><i></i></div><span id="gMeterT"></span></div>' : '')}
    ${up ? aPass('gPass2', 'Confirm password', 'new-password', '', 'Re-enter your password') : ''}
    ${up ? '' : '<div class="arow2"><label class="chk"><input type="checkbox" id="gKeep"' + (keepSaved() ? ' checked' : '') + '> <span>Keep me signed in</span></label><a href="#" id="gForgot">Forgot password?</a></div>'}`;
  g.innerHTML = `<div class="auth"><aside class="auth-brand"><div class="ab-mid"><h2>All your investments in one clear view.</h2><p class="ab-lead">Follow PSX shares and commodities such as gold and silver side by side, with live prices, profit and loss, zakat and portfolio health.</p>
        <div class="ab-chips"><span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l5-6 4 4 8-9"/><path d="M15 6h5v5"/></svg>PSX portfolios</span><span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 18l2.5-6h13L21 18z"/><path d="M8 12l1.5-5h5L16 12"/></svg>Gold &amp; silver</span><span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2.2 2.2L15.5 10"/></svg>Zakat &amp; tax</span></div>
        <div class="lc" aria-hidden="true"><img class="lc-a" src="assets/login/shot-dark.png" alt="" loading="eager" decoding="async"><img class="lc-b" src="assets/login/shot-light.png" alt="" decoding="async"><img class="lc-c" src="assets/login/shot-score.png" alt="" decoding="async"></div></div>
      <div class="ab-foot">${up ? '<p>By creating an account you agree that Zarfolio is a tracking tool: its numbers are estimates for information, not financial, tax or religious advice.</p>' : ''}<p>Market data is for information only and is not investment advice.</p></div></aside>
    <main class="auth-main"><div class="auth-card"><div class="ac-brand"><span class="ab-mark">${A_MARK}</span><b>Zarfolio</b></div><div class="ac-chips"><span>Stocks</span><span>Commodities</span></div>
      ${reset ? '' : `<div class="atabs" role="tablist" aria-label="Account"><button type="button" role="tab" data-am="in" aria-selected="${!up}" class="${up ? '' : 'on'}">Sign in</button><button type="button" role="tab" data-am="up" aria-selected="${up}" class="${up ? 'on' : ''}">Sign up</button></div>`}
      <h1>${title}</h1><p class="ac-sub">${sub}</p>
      <div class="gmsg ${kind === 'ok' ? 'ok' : 'bad'}" id="gMsg" role="alert" ${msg ? '' : 'hidden'}>${kind === 'ok' ? A_ICON.ok : A_ICON.warn}<span>${esc(msg || '')}</span></div>
      <form id="gateForm" class="${reset ? 'is-reset' : up ? 'is-up' : 'is-in'}" novalidate>${form}<button type="submit" class="abtn" id="gGo"><span class="abtn-t">${reset ? 'Send reset link' : up ? 'Create account' : 'Sign in'}</span><span class="abtn-go" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span><span class="spin" aria-hidden="true"></span></button></form>
      ${reset ? '' : `${IN_APP ? '' : `<div class="adiv"><span>Or continue with</span></div><button type="button" class="gbtn" id="gGoogle" aria-label="Continue with Google" title="Continue with Google">${A_ICON.google}<span>Continue with Google</span></button>`}`}
      ${up ? '<p class="aterms am">By creating an account you agree that Zarfolio is a tracking tool: its numbers are estimates for information, not financial, tax or religious advice.</p>' : ''}
      ${reset ? '<div class="aswap"><a href="#" id="gBack">‹ Back to sign in</a></div>' : ''}</div>
      <div class="auth-foot am">© Zarfolio · Secured sign-in by Google Firebase</div></main></div>`;
  const q = s => g.querySelector(s), setMsg = (t, k) => { const m = q('#gMsg'); m.hidden = !t; m.className = 'gmsg ' + (k === 'ok' ? 'ok' : 'bad'); m.innerHTML = (k === 'ok' ? A_ICON.ok : A_ICON.warn) + '<span></span>'; m.lastChild.textContent = t || ''; };
  const fieldErr = (id, t) => { const b = q('#' + id + 'Box'); if (!b) return; b.classList.toggle('bad', !!t); q('#' + id + 'Err').textContent = t || ''; };
  const go = q('#gGo'), busy = on => { go.disabled = on; go.classList.toggle('busy', on); };
  const swap = to => e => { e.preventDefault(); authMode = to; showGate(); };
  g.querySelectorAll('[data-am]').forEach(b => b.onclick = e => { if (b.dataset.am !== (up ? 'up' : 'in')) swap(b.dataset.am)(e); else e.preventDefault(); });
  const sw = q('#gSwap'); if (sw) sw.onclick = swap(up ? 'in' : 'up'); const fg = q('#gForgot'); if (fg) fg.onclick = swap('reset'); const bk = q('#gBack'); if (bk) bk.onclick = swap('in');
  g.querySelectorAll('[data-eye]').forEach(b => b.onclick = () => { const i = q('#' + b.dataset.eye), show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.innerHTML = show ? A_ICON.eyeOff : A_ICON.eye; b.setAttribute('aria-pressed', show); b.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); i.focus(); });
  // "Keep me signed in": ticked = the session survives closing the browser; unticked = it ends when the tab or browser is closed
  const persist = async () => { const k = q('#gKeep'), keep = k ? k.checked : keepSaved(); try { localStorage.setItem('zarfolio-keep', keep ? '1' : '0'); } catch (e) { } await CLOUD.auth.setPersistence(keep ? firebase.auth.Auth.Persistence.LOCAL : firebase.auth.Auth.Persistence.SESSION); };
  const email = q('#gEmail'), pass = q('#gPass'), pass2 = q('#gPass2'), nameI = q('#gName'), okEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  if (up && pass) { const bars = [...g.querySelectorAll('.pwbar i')], mt = q('#gMeter'), mtt = q('#gMeterT');
    pass.oninput = () => { const s = pwScore(pass.value); mt.hidden = s < 0; bars.forEach((b, i) => b.className = i < Math.max(s, 0) ? 'on s' + s : ''); mtt.textContent = s < 0 ? '' : PW_LABELS[s]; mtt.className = 's' + s; if (pass2 && pass2.value) pass2.oninput(); };
    pass2.oninput = () => fieldErr('gPass2', pass2.value && pass2.value !== pass.value ? 'The passwords do not match.' : ''); }
  if (email) email.onblur = () => fieldErr('gEmail', email.value.trim() && !okEmail(email.value.trim()) ? 'Enter a valid email address.' : '');
  if (pass) pass.addEventListener('keyup', e => { const on = e.getModifierState && e.getModifierState('CapsLock'); if (!up || !pass.value) fieldErr('gPass', on ? 'Caps Lock is on.' : ''); });
  const run = async fn => { busy(true); setMsg(''); try { await fn(); } catch (e) { const t = AUTH_ERR[e.code] !== undefined ? AUTH_ERR[e.code] : (e.message || 'Something went wrong. Please try again.'); setMsg(t); } busy(false); };
  q('#gateForm').onsubmit = e => { e.preventDefault(); let bad = false; const m = email.value.trim();
    if (!okEmail(m)) { fieldErr('gEmail', m ? 'Enter a valid email address.' : 'Enter your email address.'); bad = true; } else fieldErr('gEmail', '');
    if (reset) { if (bad) return; return run(async () => { await CLOUD.auth.sendPasswordResetEmail(m); authMode = 'in'; showGate('If an account uses ' + m + ', a reset link is on its way. Check your inbox and spam folder.', 'ok'); }); }
    if (!pass.value) { fieldErr('gPass', 'Enter your password.'); bad = true; } else if (up && pwScore(pass.value) < 1) { fieldErr('gPass', 'Use at least 8 characters.'); bad = true; } else fieldErr('gPass', '');
    if (up) { if (!nameI.value.trim()) { fieldErr('gName', 'Enter your name.'); bad = true; } else fieldErr('gName', ''); if (pass2.value !== pass.value) { fieldErr('gPass2', pass2.value ? 'The passwords do not match.' : 'Confirm your password.'); bad = true; } else fieldErr('gPass2', ''); }
    if (bad) { const f = g.querySelector('.afld.bad input'); if (f) f.focus(); return; }
    run(async () => { await persist(); if (up) { const cr = await CLOUD.auth.createUserWithEmailAndPassword(m, pass.value); try { await cr.user.updateProfile({ displayName: nameI.value.trim() }); } catch (x) { } } else await CLOUD.auth.signInWithEmailAndPassword(m, pass.value); }); };
  const gg = q('#gGoogle'); if (gg) gg.onclick = () => run(async () => { await persist(); return CLOUD.auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()); });
  document.documentElement.classList.add('locked'); g.hidden = false;
  if (!msg) { const first = q('#gName') || q('#gEmail'); if (first && innerWidth > 800) first.focus(); }
}
const hideGate = () => { const g = $('#authGate'); if (g) g.hidden = true; document.documentElement.classList.remove('locked'); };

// ---- state <-> document ----
// older data kept the imported ledger in data.js; copy it into the account so the public site needs no personal data file
function embedStatic() {
  if (typeof LEDGER_OLD === 'undefined') return;
  S.portfolios.forEach(p => { if (p.id === 'ahl-main-old' && !p.ledger && LEDGER_OLD.length) { p.ledger = JSON.parse(JSON.stringify(LEDGER_OLD)); if (!p.deductionsOld && typeof DEDUCTIONS_OLD !== 'undefined') p.deductionsOld = DEDUCTIONS_OLD; } });
}
function applyRemote(d) {
  let r; try { r = JSON.parse(d.json); } catch (e) { return setStatus('Could not read the saved data'); }
  CLOUD.applying = true; Object.keys(S).forEach(k => delete S[k]); Object.assign(S, r); S._rev = d.rev; if (!S.portfolios) S.portfolios = [];
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } CLOUD.applying = false; setStatus('Synced'); render(); if (typeof renderTicker === 'function') renderTicker();
}
async function push() {
  if (!CLOUD.user || !CLOUD.ref) return;
  embedStatic(); const rev = Date.now(); S._rev = rev; const json = JSON.stringify(S);
  if (json.length > MAX_JSON) return setStatus('Too large to sync');
  setStatus('Saving…');
  try { await CLOUD.ref.set({ json, rev, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }); try { if ((+localStorage.getItem(DIRTY_KEY) || 0) <= rev) localStorage.removeItem(DIRTY_KEY); } catch (e) { } setStatus('Synced'); } catch (e) { setStatus(e.code === 'unavailable' ? 'Offline: will sync when back online' : 'Not saved: ' + (e.message || e.code)); }
}
function cloudQueue() { if (!CLOUD.user || CLOUD.applying) return; S._rev = Date.now(); try { localStorage.setItem(DIRTY_KEY, String(S._rev)); } catch (e) { } setStatus('Saving…'); clearTimeout(CLOUD.timer); CLOUD.timer = setTimeout(push, 900); }
function applyWhenIdle(d) { clearTimeout(CLOUD.retry); const open = $('#modal') && !$('#modal').classList.contains('hidden'); if (open) CLOUD.retry = setTimeout(() => applyWhenIdle(d), 4000); else applyRemote(d); } // never replace the data under an open form

async function signedIn(u) {
  CLOUD.user = u; CLOUD.ref = CLOUD.db.doc(`users/${u.uid}/state/main`); if (window.zfSignedInDone) window.zfSignedInDone();
  let snap; try { snap = await CLOUD.ref.get(); } catch (e) { showGate('Could not load your data: ' + (e.message || e.code) + ' (check the Firestore rules and your connection).'); CLOUD.user = null; return; }
  let known = null; try { known = localStorage.getItem(UID_KEY); } catch (e) { }
  const dirty = (() => { try { return +localStorage.getItem(DIRTY_KEY) || 0; } catch (e) { return 0; } })();
  if (snap.exists && dirty && dirty > (snap.data().rev || 0) && known === u.uid) { await push(); } // changes made here that never reached the account (offline, or the page closed first) win over the older copy in the account
  else if (snap.exists) applyRemote(snap.data());
  else { if (known && known !== u.uid) { Object.keys(S).forEach(k => delete S[k]); Object.assign(S, { home: 'all', watch: [], theme: S.theme || 'teal', portfolios: [] }); } await push(); render(); } // first sign-in: upload what is in this browser (your existing data), unless it belongs to someone else
  try { localStorage.setItem(UID_KEY, u.uid); } catch (e) { }
  if (CLOUD.unsub) CLOUD.unsub();
  CLOUD.unsub = CLOUD.ref.onSnapshot(s => { if (!s.exists || s.metadata.hasPendingWrites) return; const d = s.data(); if (d.rev > (S._rev || 0)) applyWhenIdle(d); }, () => setStatus('Offline'));
  hideGate(); render(); if (typeof zfAfterLogin === 'function') zfAfterLogin(); // the price server needs the token, so fetch prices and logos again now that we are signed in
}
function signedOut() { CLOUD.user = null; CLOUD.ref = null; if (CLOUD.unsub) { CLOUD.unsub(); CLOUD.unsub = null; } showGate(); }

document.addEventListener('click', async e => {
  if (!e.target.closest('#signOutBtn, .js-signout')) return;
  if (!(await askConfirm({ title: 'Sign out?', text: "Your data stays safe in your account. This browser's copy is removed.", ok: 'Sign out', cancel: 'Stay signed in', danger: false, icon: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>' }))) return;
  if (CLOUD.timer) { clearTimeout(CLOUD.timer); await push(); }
  try { localStorage.removeItem(KEY); localStorage.removeItem(UID_KEY); } catch (x) { }
  await CLOUD.auth.signOut(); location.hash = '#/home'; location.reload();
});

(async function cloudInit() {
  if (!cloudOn()) return;
  document.documentElement.classList.add('locked');
  try { await loadFirebase(); firebase.initializeApp(window.ZARFOLIO_FIREBASE); CLOUD.auth = firebase.auth(); CLOUD.db = firebase.firestore(); }
  catch (e) { const g = document.createElement('div'); g.id = 'authGate'; g.innerHTML = `<div class="gatecard"><h1>Cannot sign in</h1><div class="sub">${esc(e.message)}. Check your internet connection and reload.</div></div>`; document.body.appendChild(g); return; }
  showGate(); CLOUD.auth.onAuthStateChanged(u => u ? signedIn(u) : signedOut());
})();

// ---------- chart colours follow the theme ----------
// Dark theme keeps the lively set; the light theme uses deeper versions of the same hues so lines, rings and legend dots keep at least 3:1 contrast on white cards.
const CHART_THEMES = {
  dark: { COL: { port: '#1fbf8a', inv: '#8592a0', kse: '#4c8dff', kmi: '#f5b942', gold: '#f5b942', silver: '#94a3b8' },
    pal: ['#1fbf8a', '#4c8dff', '#a78bfa', '#f5b942', '#ff7a59', '#2dd4bf', '#f472b6', '#94a3b8', '#38bdf8', '#818cf8', '#c99a6b', '#86b99a', '#fb7185', '#7b8fc7'] },
  teal: { COL: { port: '#014a4f', inv: '#6b7580', kse: '#2f7f9a', kmi: '#b97800', gold: '#b97800', silver: '#6b7a90' },
    pal: ['#014a4f', '#2f7f9a', '#7a6ad0', '#b97800', '#d9553a', '#0e9f98', '#d04f9a', '#6b7580', '#3a8fb5', '#5f9a6b', '#a8723f', '#8f86d0', '#c42a2a', '#5f7aa8'] },
  tealdark: { COL: { port: '#33bfb0', inv: '#8ea3a4', kse: '#58a6ff', kmi: '#e8b04a', gold: '#e8b04a', silver: '#9db0b8' },
    pal: ['#33bfb0', '#58a6ff', '#a78bfa', '#e8b04a', '#ff8a6a', '#4fd0d8', '#f472b6', '#8ea3a4', '#7cc4ff', '#6fcf97', '#c99a6b', '#b29cff', '#ff8f8f', '#7b8fc7'] },
  azure: { COL: { port: '#2f9f86', inv: '#7a8192', kse: '#3b6ef5', kmi: '#d98a00', gold: '#d98a00', silver: '#6b7a90' },
    pal: ['#3b6ef5', '#2f9f86', '#8b6cf0', '#d98a00', '#ef5d38', '#2da4d6', '#e04f9a', '#7a8192', '#5b7df0', '#5f9a6b', '#a8723f', '#9a8be0', '#d9475f', '#6b7fb8'] },
  periwinkle: { COL: { port: '#5f7de8', inv: '#7c8196', kse: '#2c9a86', kmi: '#c98300', gold: '#c98300', silver: '#6b7a90' },
    pal: ['#5f7de8', '#2c9a86', '#8b6cf0', '#c98300', '#ef5d38', '#3b9fd0', '#e04f9a', '#7c8196', '#4f63c9', '#5f9a6b', '#a8723f', '#9a8be0', '#d9435f', '#6b7fb8'] },
  midnight: { COL: { port: '#2bc48a', inv: '#8c95ad', kse: '#3f9d9a', kmi: '#e0a93b', gold: '#e0a93b', silver: '#9aa5bd' },
    pal: ['#3f9d9a', '#2bc48a', '#8b8cf0', '#e0a93b', '#f0715a', '#46b9c9', '#e0679f', '#8c95ad', '#7aa8f0', '#6fcf97', '#c99a6b', '#a78bfa', '#f0525a', '#7b8fc7'] },
  light: { COL: { port: '#0f9d6e', inv: '#6b7280', kse: '#3b7df0', kmi: '#c98300', gold: '#c98300', silver: '#6b7a90' },
    pal: ['#0f9d6e', '#3b7df0', '#8b6cf0', '#c98300', '#ef5d38', '#0e9f98', '#e04f9a', '#64748b', '#1e90d6', '#5b5fe0', '#a8723f', '#5f9a6b', '#d9435f', '#5b6fb3'] }
};
function applyChartTheme() {
  const sk = document.documentElement.dataset.skin, t = CHART_THEMES[sk && CHART_THEMES[sk] ? sk : document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'];
  Object.assign(COL, t.COL);
  [typeof PALETTE !== 'undefined' && PALETTE, typeof ALLOC_COLORS !== 'undefined' && ALLOC_COLORS, typeof DIVPAL !== 'undefined' && DIVPAL].filter(Boolean).forEach(arr => arr.forEach((_, i) => { arr[i] = t.pal[i % t.pal.length]; }));
}
{ let last = ''; const sync = () => { const th = document.documentElement.dataset.theme + '|' + (document.documentElement.dataset.skin || ''); if (th === last) return; last = th; applyChartTheme(); if (typeof render === 'function' && typeof S !== 'undefined' && S && S.portfolios) { try { render(); } catch (e) { } } };
  applyChartTheme(); last = document.documentElement.dataset.theme + '|' + (document.documentElement.dataset.skin || ''); new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-skin'] }); }

// ---------- tap a short amount (13.8K, 2.14M) to see the full number for a few seconds ----------
(function () {
  const TAG = /\u2063([\u200b\u200c]+)\u2064/g, TOKEN = /([−+-]?(?:Rs\s)?[\d.,]+[KMBT]?)$/;
  const idOf = bits => parseInt([...bits].map(c => c === '\u200c' ? 1 : 0).join(''), 2);
  const revert = el => { clearTimeout(el._t); if (el.dataset.compact) el.textContent = el.dataset.compact; el.classList.remove('open'); };
  function decorate(root) {
    const w = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeValue.indexOf('\u2063') >= 0 ? 1 : 2 }), list = []; while (w.nextNode()) list.push(w.currentNode);
    list.forEach(n => { const p = n.parentNode; if (!p || (p.closest && p.closest('script,style,textarea,input,select,option,title,[data-nobigx]'))) return;
      if (p.closest && p.closest('svg')) { n.nodeValue = n.nodeValue.replace(TAG, ''); return; } // chart axis labels are SVG text: HTML spans cannot live there, so only the invisible tag is dropped
      const s = n.nodeValue, frag = document.createDocumentFragment(); let last = 0, m; TAG.lastIndex = 0;
      while ((m = TAG.exec(s))) { const before = s.slice(last, m.index), t = before.match(TOKEN), full = BIGREG.get(idOf(m[1]));
        if (t && full) { if (before.length > t[0].length) frag.appendChild(document.createTextNode(before.slice(0, before.length - t[0].length))); const sp = document.createElement('span'); sp.className = 'bigx'; sp.dataset.full = ((t[0][0] === '+' || (t[0][0] === '−' && full[0] !== '−')) ? t[0][0] : '') + (/^[+−-]?Rs\s/.test(t[0]) && full.indexOf('Rs') < 0 ? 'Rs ' : '') + full; sp.title = 'Tap for the full amount'; sp.setAttribute('role', 'button'); sp.tabIndex = 0; sp.textContent = t[0]; frag.appendChild(sp); }
        else frag.appendChild(document.createTextNode(before)); last = m.index + m[0].length; }
      frag.appendChild(document.createTextNode(s.slice(last))); p.replaceChild(frag, n); }); }
  function toggle(el) { if (el.classList.contains('open')) return revert(el); if (typeof S !== 'undefined' && S && S.privacy) return; el.dataset.compact = el.textContent; el.textContent = el.dataset.full; el.classList.add('open'); clearTimeout(el._t); el._t = setTimeout(() => revert(el), 4500); }
  document.addEventListener('click', e => { const el = e.target.closest && e.target.closest('.bigx'); if (!el) return; e.preventDefault(); e.stopPropagation(); toggle(el); }, true);
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('bigx')) { e.preventDefault(); toggle(e.target); } });
  let timer = null; const queue = () => { clearTimeout(timer); timer = setTimeout(() => decorate(), 80); };
  new MutationObserver(queue).observe(document.body, { childList: true, subtree: true, characterData: true }); queue();
})();

// ---------- eye button: hide personal money amounts on the dashboard and portfolio pages ----------
// Amounts (Rs figures, comma-grouped numbers, 12.34-style prices, 2.14M-style short amounts) are replaced by dots while it is on; percentages, dates and scores stay.
(function () {
  const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A16.6 16.6 0 0 0 2 12s3.6 7 10 7c1.7 0 3.2-.4 4.5-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  const PAGES = new Set(['home', 'portfolio', 'cash', 'deductions', 'edit', 'zakat', 'analytics']);
  const RE = /(?:Rs\s?)?[+−-]?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\.\d{2}|(?!(?:19|20)\d\d\b)\d{4,})[KMBT]?(?!\d*[%×])|[+−-]?\d+\.\d+[KMBT]\b/g; // short amounts always carry a decimal (2.14M, 13.8K), so range buttons like 3M stay readable
  const masked = new Map(); let busy = false;
  const on = () => !!(typeof S !== 'undefined' && S && S.privacy);
  const personal = () => PAGES.has((location.hash || '').split('/')[1] || 'home');
  function restore() { busy = true; masked.forEach((orig, n) => { if (n.isConnected) n.nodeValue = orig; }); masked.clear(); busy = false; }
  function mask() {
    const root = document.getElementById('view'); if (!root) return; busy = true;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => /\d/.test(n.nodeValue) ? 1 : 2 }), list = []; while (w.nextNode()) list.push(w.currentNode);
    list.forEach(n => { const p = n.parentNode; if (!p || (p.closest && p.closest('script,style,textarea,input,select,option,[data-nopriv]'))) return; const src = masked.has(n) ? masked.get(n) : n.nodeValue; RE.lastIndex = 0;
      const out = src.replace(RE, m => (/^Rs/.test(m) ? 'Rs ' : '') + '••••'); if (out !== n.nodeValue) { if (!masked.has(n)) masked.set(n, src); n.nodeValue = out; } });
    busy = false;
  }
  function paint() { const b = document.getElementById('privTop'); if (!b) return; const o = on(); const want = o ? EYE_OFF : EYE; if (b.dataset.st !== (o ? '1' : '0')) { b.innerHTML = want; b.dataset.st = o ? '1' : '0'; } b.setAttribute('aria-pressed', o); b.title = o ? 'Show amounts' : 'Hide amounts'; b.setAttribute('aria-label', o ? 'Show personal amounts' : 'Hide personal amounts'); document.documentElement.classList.toggle('priv', o); }
  function apply() { paint(); if (on() && personal()) mask(); else if (masked.size) restore(); }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#privTop'); if (!b) return; S.privacy = !on(); save(); if (!S.privacy) { restore(); } apply(); });
  let timer = null; const queue = () => { if (busy) return; clearTimeout(timer); timer = setTimeout(apply, 60); };
  new MutationObserver(queue).observe(document.body, { childList: true, subtree: true, characterData: true });
  window.addEventListener('hashchange', queue); queue();
})();
