/**
 * Data store + sync, in one place.
 *
 * What's kept: two settings documents (prefs, income) and a few record collections, the same ones the server
 * has always held for this account. Changes are applied here at once, saved on the device, and queued; the queue
 * is sent in batches. Settings merge key by key (the newer edit of each setting wins), so two devices can't undo
 * each other. Keys this app doesn't use are kept exactly as they are.
 */
import { rpc, isAuthError } from './api.js';
import * as auth from './auth.js';
import { clone } from './util.js';

export const COLLS = ['transactions', 'goals', 'paychecks', 'accounts', 'moves', 'allocs', 'payfb', 'imports'];
const LK = (u) => `lg2:data:${u}`, MK = (u) => `lg2:sync:${u}`;

let uid = null, prefs = {}, income = {}, colls = {}, meta = null;
let status = 'idle', statusMsg = '', busy = null, timer = 0, saveT = 0;
const subs = new Set(), ssubs = new Set();

const empty = () => Object.fromEntries(COLLS.map((c) => [c, {}]));
function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }
function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }

export function load(u) {
  uid = u;
  const d = readJSON(LK(u)) || {};
  prefs = d.prefs && typeof d.prefs === 'object' ? d.prefs : {};
  income = d.income && typeof d.income === 'object' ? d.income : {};
  colls = empty();
  for (const c of COLLS) if (d.colls && d.colls[c] && typeof d.colls[c] === 'object') colls[c] = d.colls[c];
  meta = Object.assign({ rev: 0, pend: {}, restored: false, ok: 0 }, readJSON(MK(u)) || {});
  if (!meta.pend || typeof meta.pend !== 'object') meta.pend = {};
  /* Never downloaded yet on this device: anything here was typed into an empty app and must not be sent
     over the real data on the server. Start clean and wait for the download. */
  if (!meta.restored) { meta.pend = {}; meta.rev = 0; prefs = {}; income = {}; colls = empty(); persist(true); }
}
export function unload() { clearTimeout(timer); uid = null; prefs = {}; income = {}; colls = empty(); meta = null; status = 'idle'; }
export const ready = () => !!(meta && meta.restored);
export const hasLocal = () => !!(uid && (Object.keys(prefs).length || Object.values(colls).some((o) => Object.keys(o).length)));

function persist(now) {
  if (!uid) return;
  const go = () => { writeJSON(LK(uid), { prefs, income, colls }); writeJSON(MK(uid), meta); };
  clearTimeout(saveT); now ? go() : (saveT = setTimeout(go, 250));
}
function changed() { persist(); for (const f of subs) { try { f(); } catch (e) { console.error(e); } } }
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }

/* ---------- settings ---------- */
export const pref = (k, d) => (prefs[k] === undefined ? d : prefs[k]);
/** Replace one setting. Pass a function to edit a copy of the current value. */
const locked = () => { if (meta && meta.restored) return false; console.warn('edit ignored until your data has downloaded'); return true; };
export function setPref(k, v) {
  if (k === '_kt' || locked()) return;
  const next = typeof v === 'function' ? v(clone(prefs[k])) : v;
  prefs[k] = next;
  prefs._kt = Object.assign({}, prefs._kt, { [k]: Date.now() });
  queue('prefs/main'); changed();
}
export const incomeSettings = () => income;
export function setIncome(patch) {
  if (locked()) return; income = Object.assign({}, income, patch); queue('income/main'); changed(); }

/* ---------- records ---------- */
export const list = (c) => Object.values(colls[c] || {});
export const get = (c, id) => (colls[c] || {})[String(id)] || null;
export function put(c, rec) {
  if (!COLLS.includes(c) || rec == null || rec.id == null || locked()) return;
  const r = Object.assign({}, rec, { ownerId: uid, updatedAt: new Date().toISOString() });
  colls[c][String(r.id)] = r; queue(`${c}/${r.id}`); changed(); return r;
}
export function del(c, id) {
  if (!colls[c] || !colls[c][String(id)] || locked()) return;
  delete colls[c][String(id)]; queue(`${c}/${id}`, true); changed();
}

/* ---------- sync ---------- */
function queue(key, x) { if (!meta) return; meta.pend[key] = x ? { u: Date.now(), x: 1 } : { u: Date.now() }; persist(); schedule(1200); }
function schedule(ms) { clearTimeout(timer); timer = setTimeout(() => { sync().catch(() => {}); }, ms); }
function setStatus(s, m = '') { if (s === status && m === statusMsg) return; status = s; statusMsg = m; for (const f of ssubs) { try { f(syncState()); } catch { /* ignore */ } } }
export const syncState = () => ({ status, message: statusMsg, pending: meta ? Object.keys(meta.pend).length : 0, last: meta ? meta.ok : 0 });
export function onSync(fn) { ssubs.add(fn); return () => ssubs.delete(fn); }

const call = (fn, args) => rpc(fn, Object.assign({ tok: auth.token() }, args), { timeout: 25000 });

/** Merge a settings document from the server with ours: per setting, the newer edit wins. */
function mergePrefs(remote) {
  const L = prefs || {}, lk = L._kt || {}, rk = remote._kt || {}, q = clone(remote), kt = Object.assign({}, rk);
  let mine = false;
  for (const k of Object.keys(lk)) {
    if (k === '_kt') continue;
    if ((lk[k] || 0) > (rk[k] || 0) && L[k] !== undefined) { q[k] = clone(L[k]); kt[k] = lk[k]; mine = true; }
  }
  q._kt = kt; prefs = q; return mine;
}

function applyRows(rows) {
  let n = 0;
  for (const r of rows || []) {
    if (!r || typeof r.c !== 'string' || r.id == null) continue;
    const k = `${r.c}/${r.id}`, p = meta.pend[k];
    if (r.c === 'prefs') {
      if (!r.x && r.d && typeof r.d === 'object') { if (mergePrefs(r.d)) meta.pend[k] = { u: Date.now() }; else delete meta.pend[k]; }
      n++; continue;
    }
    if (p && p.u > (+r.u || 0)) continue;           // our newer edit is still on its way up
    if (p) delete meta.pend[k];
    if (r.c === 'income') { if (!r.x && r.d && typeof r.d === 'object') income = r.d; n++; continue; }
    if (!COLLS.includes(r.c)) continue;
    if (r.x) delete colls[r.c][String(r.id)];
    else if (r.d && typeof r.d === 'object') colls[r.c][String(r.id)] = Object.assign({}, r.d, { id: r.d.id ?? r.id, ownerId: uid });
    n++;
  }
  return n;
}

async function pull() {
  let more = true, total = 0;
  for (let g = 0; more && g < 400; g++) {
    const r = await call('fin_pull', { since: meta.rev || 0, lim: 400 });
    if (r && r.disabled) { await call('fin_enable', { on_: true }).catch(() => {}); continue; }
    const rows = Array.isArray(r && r.rows) ? r.rows : [];
    total += applyRows(rows);
    if (r && typeof r.rev === 'number') meta.rev = Math.max(meta.rev || 0, r.rev);
    more = !!(r && r.more) && rows.length > 0;
  }
  return total;
}

function docFor(c, id) { if (c === 'prefs') return prefs; if (c === 'income') return income; return (colls[c] || {})[String(id)] || null; }

export function sync() {
  if (busy) return busy;
  if (!uid || !auth.token()) return Promise.resolve();
  if (navigator.onLine === false) { setStatus('offline'); schedule(30000); return Promise.resolve(); }
  setStatus(meta.restored ? 'syncing' : 'restoring');
  busy = (async () => {
    try {
      if (!meta.restored) { const n = await pull(); meta.restored = true; persist(true); if (n) changed(); }
      for (let g = 0; g < 100; g++) {
        const keys = Object.keys(meta.pend); if (!keys.length) break;
        const ops = [], sent = [];
        for (const k of keys.slice(0, 100)) {
          const e = meta.pend[k], i = k.indexOf('/'), c = k.slice(0, i), id = k.slice(i + 1);
          if (e.x) { ops.push({ c, id, u: e.u, x: true }); sent.push([k, e.u]); continue; }
          const d = docFor(c, id); if (d == null) { delete meta.pend[k]; continue; }
          ops.push({ c, id, u: e.u, d }); sent.push([k, e.u]);
        }
        if (!ops.length) continue;
        const r = await call('fin_push', { ops });
        for (const [k, u] of sent) if (meta.pend[k] && meta.pend[k].u === u) delete meta.pend[k];
        if (r && Array.isArray(r.conflicts) && r.conflicts.length) { applyRows(r.conflicts); changed(); }
        persist(true);
      }
      const n = await pull(); if (n) changed();
      meta.ok = Date.now(); persist(true); setStatus('ok');
    } catch (e) {
      if (isAuthError(e)) { setStatus('auth', 'Sign in again to keep syncing.'); window.dispatchEvent(new CustomEvent('lg:auth-expired')); }
      else if (e.code === 'network') { setStatus('offline'); schedule(30000); }
      else { setStatus('error', e.message); schedule(60000); }
    } finally { busy = null; if (meta && Object.keys(meta.pend).length && status === 'ok') schedule(2000); }
  })();
  return busy;
}

/* Sync when the app comes back to the front, and every few minutes while open. */
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && uid) schedule(300); else if (uid) persist(true); });
window.addEventListener('online', () => uid && schedule(500));
setInterval(() => { if (uid && document.visibilityState === 'visible') sync().catch(() => {}); }, 4 * 60e3);
