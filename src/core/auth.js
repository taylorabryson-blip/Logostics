/**
 * Accounts — the same accounts and passwords as before (nothing to set up again).
 * Sign-in: the device derives a secret from the password (PBKDF2, the password itself never leaves the device),
 * the server checks it and hands back a random per-device token. Every data call carries that token.
 */
import { rpc, ApiError } from './api.js';

const SK = 'lg2:session';
const enc = new TextEncoder();
const hex = (b) => Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
export const normUser = (s) => String(s || '').trim().replace(/^@/, '').toLowerCase();
const okUser = (u) => /^[a-z0-9_]{3,20}$/.test(u);

let session = null;
try { session = JSON.parse(localStorage.getItem(SK) || 'null'); } catch { session = null; }
if (session && !(session.uid && session.tok)) session = null;

/* Signed in on this phone with the old app? Carry that sign-in over instead of asking for the password again. */
if (!session) {
  try {
    const uid = localStorage.getItem('lg_last_uid'), tok = uid && localStorage.getItem('lg_vt_' + uid);
    if (uid && tok && /^u_[A-Za-z0-9_]{4,40}$/.test(uid) && /^[a-f0-9]{64}$/.test(tok)) {
      let username = '';
      try { const c = JSON.parse(localStorage.getItem('logostics_cloud_cache') || 'null'); username = c?.tree?.users?.[uid]?.username || ''; } catch { /* no cache */ }
      session = { uid, tok, username, adopted: true };
      save();
    }
  } catch { /* storage blocked */ }
}

function save() { try { session ? localStorage.setItem(SK, JSON.stringify(session)) : localStorage.removeItem(SK); } catch { /* private mode */ } }
export const current = () => session;
export const token = () => session?.tok || null;

const secretFor = async (username, pw) => {
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode('logostics-vault:' + username), iterations: 100000, hash: 'SHA-256' }, k, 256));
};
async function hashPw(pw, salt, alg) {
  if (alg === 'pbkdf2') {
    const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
    return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 120000, hash: 'SHA-256' }, k, 256));
  }
  if (alg !== 'djb2') return hex(await crypto.subtle.digest('SHA-256', enc.encode(salt + ':' + pw)));
  let h = 5381; const s = salt + ':' + pw; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return 'f' + h;
}

function needSecure() { if (!(window.crypto && crypto.subtle)) throw new ApiError('Signing in needs a secure (https) connection.'); }

async function openVault(username, pw) {
  const r = await rpc('vault_open', { u: username, secret: await secretFor(username, pw) }, { timeout: 20000 });
  if (r && r.ok && r.token) return r;
  if (r && r.err === 'locked') throw new ApiError('Too many wrong tries. Wait 10 minutes and try again.');
  if (r && r.err === 'unavailable') throw new ApiError('This account has been turned off.');
  throw new ApiError('Wrong username or password.', { code: 'bad' });
}

export async function signIn(user, pw) {
  needSecure();
  const username = normUser(user);
  if (!okUser(username) || !pw) throw new ApiError('Enter your username and password.');
  const rec = await rpc('kv_get_auth', { n: username });
  if (!rec || !rec.uid) throw new ApiError('No account called “' + username + '”.');
  /* older accounts still carry a hash: check it first, so a wrong password can't claim the account */
  if (rec.hash && (await hashPw(pw, rec.salt, rec.alg)) !== rec.hash) throw new ApiError('Wrong username or password.');
  if (!rec.hash && !rec.claimed) throw new ApiError('Wrong username or password.');
  const r = await openVault(username, pw);
  session = { uid: r.uid || rec.uid, tok: r.token, username };
  save();
  await rpc('fin_enable', { tok: session.tok, on_: true }).catch(() => {});
  return session;
}

export async function signUp(user, pw, name) {
  needSecure();
  const username = normUser(user);
  if (!okUser(username)) throw new ApiError('Username: 3–20 letters, numbers or _ (no spaces).');
  if (String(pw || '').length < 8) throw new ApiError('Use a password of at least 8 characters.');
  const ex = await rpc('kv_get_auth', { n: username });
  if (ex) throw new ApiError('That username is taken.');
  const rnd = (p) => p + crypto.getRandomValues(new Uint32Array(3)).join('').slice(0, 14);
  const uid = rnd('u_'), salt = rnd('s_');
  const hash = await hashPw(pw, salt, 'pbkdf2');
  const res = await rpc('kv_apply', { ops: [{ k: 'add', p: 'auth/' + username, v: { uid, salt, hash, alg: 'pbkdf2' } }] });
  if (!(Array.isArray(res) && res[0] === true)) throw new ApiError('That username is taken.');
  const now = new Date().toISOString(), display = String(name || username).trim().slice(0, 30) || username;
  await rpc('kv_apply', { ops: [
    { k: 'set', p: `s/users/${uid}/username`, v: username },
    { k: 'set', p: `s/users/${uid}/displayName`, v: display },
    { k: 'set', p: `s/users/${uid}/createdAt`, v: now },
  ] }).catch(() => {});
  const r = await openVault(username, pw);       // first open claims the account; the stored hash stops being served
  session = { uid: r.uid || uid, tok: r.token, username, isNew: true };
  save();
  await rpc('fin_enable', { tok: session.tok, on_: true }).catch(() => {});
  return session;
}

export async function signOut() {
  const t = token();
  session = null; save();
  try { localStorage.removeItem('lg_last_uid'); } catch { /* ok */ }
  if (t) rpc('vault_close', { tok: t }, { timeout: 4000 }).catch(() => {});
}
export function expire() { session = null; save(); }
export function setUsername(u) { if (session && u) { session.username = u; save(); } }
