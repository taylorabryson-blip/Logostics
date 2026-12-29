/** Job search through the app's own `jobs` function (Careerjet + Adzuna). Saved listings live in prefs.work.saved. */
import { edge } from '../core/api.js';
import * as auth from '../core/auth.js';
import * as D from '../core/data.js';
import * as Apps from './apps.js';
import { txt, today } from '../core/util.js';

export async function search({ q, loc, radius = 25, page = 1, sort = 'date', hours = '' }) {
  const r = await edge('jobs', { body: { tok: auth.token(), q, loc, radius, page, sort, hours }, timeout: 25000 });
  return r.data;
}
export function payText(j) {
  if (j.salary) {
    const { min, max, per } = j.salary, f = (n) => (n >= 1000 ? `$${Math.round(n / 1000)}k` : `$${n % 1 ? n.toFixed(2) : n}`);
    return `${f(min)}${max > min ? '–' + f(max) : ''}/${per || 'yr'}${j.salary.est ? ' (est.)' : ''}`;
  }
  return j.salaryText || '';
}
export function lastQuery() { const w = D.pref('work', {}) || {}, p = w.profile || {}; return Object.assign({ q: '', loc: txt(p.loc, 60), radius: Number(p.radius) || 25 }, D.pref('jobSearch', {}) || {}); }
export const rememberQuery = (x) => D.setPref('jobSearch', { q: txt(x.q, 60), loc: txt(x.loc, 60), radius: x.radius, hours: x.hours || '' });

export function saved() { const w = D.pref('work', {}) || {}; return (Array.isArray(w.saved) ? w.saved : []).filter((x) => x && x.id); }
export const isSaved = (j) => saved().some((x) => x.id === j.id);
export function toggleSave(j) {
  D.setPref('work', (w) => {
    w = w || {}; const L = Array.isArray(w.saved) ? w.saved : [];
    const has = L.some((x) => x && x.id === j.id);
    return Object.assign({}, w, { saved: has ? L.filter((x) => x && x.id !== j.id) : [{ id: j.id, title: j.title, company: j.company, location: j.location, url: j.url, pay: payText(j), at: Date.now() }, ...L].slice(0, 100) });
  });
}
/** Turn a listing into an application ("I applied"). */
export function applied(j) {
  return Apps.upsert({ company: j.company, position: j.title, address: j.location, url: j.url, pay: payText(j), status: 'applied', date: today(), method: 'Online', jv: j.id });
}
