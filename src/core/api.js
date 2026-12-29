/**
 * Server access. The app talks to its own Supabase project only through database functions (RPC) and two
 * edge functions. Every call has a timeout; errors carry a plain-language message.
 */
export const SERVER = 'https://pwsrrxtugjvnvstzbnps.supabase.co';
export const KEY = 'sb_publishable_tyaz3Ynes8AFu7YimRw7xQ_BbCSajC_';

export class ApiError extends Error {
  constructor(message, { status, code, info } = {}) { super(message); this.status = status; this.code = code; this.info = info; }
}

function headers() { return { apikey: KEY, 'content-type': 'application/json' }; }

export async function rpc(fn, args = {}, { timeout = 15000 } = {}) {
  if (!/^[a-z_]{3,40}$/.test(fn)) throw new ApiError('bad function');
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
  let r;
  try { r = await fetch(`${SERVER}/rest/v1/rpc/${fn}`, { method: 'POST', headers: headers(), body: JSON.stringify(args), signal: ctl.signal }); }
  catch (e) { throw new ApiError(e.name === 'AbortError' ? 'The server took too long. Try again.' : 'Can’t reach the server. Check your connection.', { code: 'network' }); }
  finally { clearTimeout(t); }
  const text = await r.text();
  let body = null; try { body = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!r.ok) {
    const m = String((body && body.message) || `HTTP ${r.status}`);
    throw new ApiError(explain(m, r.status), { status: r.status, code: m, info: body });
  }
  return body;
}

export async function edge(name, { method = 'POST', body, query, timeout = 20000 } = {}) {
  if (!/^[a-z0-9-]{2,40}$/.test(name)) throw new ApiError('bad function');
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
  const qs = query ? '?' + new URLSearchParams(query) : '';
  let r;
  try { r = await fetch(`${SERVER}/functions/v1/${name}${qs}`, { method, headers: headers(), body: body ? JSON.stringify(body) : undefined, signal: ctl.signal }); }
  catch (e) { throw new ApiError(e.name === 'AbortError' ? 'That took too long. Try again.' : 'Can’t reach the server. Check your connection.', { code: 'network' }); }
  finally { clearTimeout(t); }
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.ok === false) throw new ApiError((j && j.error) || `The server answered ${r.status}.`, { status: r.status, code: j && j.code });
  return j;
}

const FRIENDLY = {
  auth: 'Your sign-in expired. Sign in again.', 'rate limit': 'Too many requests — wait a minute and try again.',
  'reset required': 'Your password needs to be set again. Sign in again.', 'sync off': 'Sync is off for this account.',
  'unknown account': 'That account wasn’t found.', 'not configured': 'That service isn’t set up yet.',
};
function explain(m, status) {
  for (const k of Object.keys(FRIENDLY)) if (m === k || m.startsWith(k)) return FRIENDLY[k];
  if (/schema cache|PGRST202|42883/.test(m)) return 'The server needs an update before this works.';
  if (status >= 500) return 'The server had a problem. Try again in a moment.';
  return m.length < 160 ? m : 'Something went wrong. Try again.';
}
export const isAuthError = (e) => e && (e.code === 'auth' || e.code === 'reset required');
