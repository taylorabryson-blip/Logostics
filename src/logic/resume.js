/**
 * Resume (prefs.resume). Sections: summary, exp, edu, skills, cert, vol, proj, ach. Printable as a clean page.
 * The skill finder reads your jobs and resume text and suggests skills you can tap to add.
 */
import * as D from '../core/data.js';
import * as Jobs from './jobs.js';
import { txt, rid, isDay } from '../core/util.js';

export const SECTIONS = [
  ['summary', 'Summary'], ['exp', 'Experience'], ['edu', 'Education'], ['skills', 'Skills'],
  ['cert', 'Certifications'], ['vol', 'Volunteering'], ['proj', 'Projects'], ['ach', 'Achievements'],
];
const ym = (v) => (/^\d{4}-\d{2}(-\d{2})?$/.test(String(v || '')) ? String(v).slice(0, 7) : '');
const bullets = (b) => (Array.isArray(b) ? b : String(b || '').split(/\n+/)).map((x) => txt(String(x).replace(/^[•\-–*]\s*/, ''), 220)).filter(Boolean).slice(0, 10);

function cleanItem(sec, x) {
  if (!x || typeof x !== 'object') return null;
  const id = txt(x.id, 30) || rid();
  if (sec === 'exp' || sec === 'vol') { const o = { id, title: txt(x.title, 80), org: txt(x.org, 80), where: txt(x.where, 80), start: ym(x.start), end: ym(x.end), cur: !!x.cur, bullets: bullets(x.bullets), job: txt(x.job, 30) }; return o.title || o.org ? o : null; }
  if (sec === 'edu') { const o = { id, school: txt(x.school, 100), what: txt(x.what, 100), start: ym(x.start), end: ym(x.end), cur: !!x.cur, notes: txt(x.notes, 300) }; return o.school ? o : null; }
  const o = { id, name: txt(x.name || x.title || x.text, 120), org: txt(x.org, 80), d: ym(x.d), notes: txt(x.notes, 300) };
  return o.name ? o : null;
}
export function get() {
  const r = D.pref('resume', {}) || {};
  const out = {
    name: txt(r.name, 60), email: txt(r.email, 100), phone: txt(r.phone, 30), loc: txt(r.loc, 80), link: txt(r.link, 200), summary: txt(r.summary, 900),
    skills: (Array.isArray(r.skills) ? r.skills : []).map((s) => txt(s, 40)).filter(Boolean).slice(0, 40),
    order: Array.isArray(r.order) && r.order.length ? r.order.filter((k) => SECTIONS.some((s) => s[0] === k)) : SECTIONS.map((s) => s[0]),
    hidden: Array.isArray(r.hidden) ? r.hidden : ['cert', 'vol', 'proj', 'ach'], tpl: r.tpl || 'modern',
  };
  for (const k of ['exp', 'edu', 'cert', 'vol', 'proj', 'ach']) out[k] = (Array.isArray(r[k]) ? r[k] : []).map((x) => cleanItem(k, x)).filter(Boolean).slice(0, 20);
  for (const [k] of SECTIONS) if (!out.order.includes(k)) out.order.push(k);
  return out;
}
export function set(patch) { D.setPref('resume', (r) => Object.assign({}, r || {}, patch)); }
export function saveItem(sec, item) { const x = cleanItem(sec, item); if (!x) throw new Error('Fill in the first box.'); const R = get(); const L = R[sec].filter((y) => y.id !== x.id); const i = R[sec].findIndex((y) => y.id === x.id); i >= 0 ? L.splice(i, 0, x) : L.unshift(x); set({ [sec]: L }); return x; }
export function removeItem(sec, id) { set({ [sec]: get()[sec].filter((y) => y.id !== id) }); }
export function toggleHidden(sec) { const R = get(); set({ hidden: R.hidden.includes(sec) ? R.hidden.filter((k) => k !== sec) : [...R.hidden, sec] }); }

/** Jobs you've logged that aren't on the resume yet. */
export function missingJobs() { const R = get(); return Jobs.all().filter((j) => !R.exp.some((e) => e.job === j.id || (e.org && e.org.toLowerCase() === (j.employer || '').toLowerCase()))); }
export function addJob(j) {
  return saveItem('exp', { title: j.title || 'Team Member', org: j.employer, where: (j.addr || '').split(',').slice(-2).join(',').trim(), start: j.start, end: j.end, cur: Jobs.isActive(j), bullets: j.duties, job: j.id });
}

/* ---------- skill finder ---------- */
const BANK = {
  'Customer service': /customer|guest|client|cashier|front desk|host|server|retail|call/i, 'Cash handling': /cash|register|pos|till|money|payment/i,
  'Food preparation': /food|cook|kitchen|prep|line|restaurant|chef|bak/i, 'Food safety': /food|kitchen|servsafe|sanit/i,
  'Stocking & inventory': /stock|inventory|shelv|warehouse|receiv|merchand/i, 'Teamwork': /team|crew|staff|associate|.+/i,
  'Time management': /shift|schedule|deadline|fast|rush|busy/i, 'Cleaning & sanitation': /clean|janitor|custod|sanit|housekeep/i,
  'Forklift operation': /forklift|pallet jack/i, 'Order picking & packing': /pick|pack|ship|fulfil|warehouse|amazon/i,
  'Point of sale (POS)': /pos|register|cashier|square|toast/i, 'Upselling': /sales|upsell|server|retail/i,
  'Phone etiquette': /phone|call|reception|front desk/i, 'Microsoft Office': /excel|word|office|powerpoint|data entry/i,
  'Data entry': /data|entry|typing|clerical|admin/i, 'Heavy lifting (50 lb)': /lift|load|unload|move|warehouse|mover/i,
  'Delivery & driving': /driv|deliver|courier|doordash|uber/i, 'Childcare': /child|kid|nanny|babysit|daycare/i,
  'Problem solving': /solv|resolve|troubleshoot|fix|repair/i, 'Attention to detail': /detail|accura|quality|inspect/i,
  'Training new staff': /train|lead|supervis|manag|mentor/i, 'Opening & closing': /open|clos|lock/i,
};
export function suggestSkills() {
  const R = get(), have = new Set(R.skills.map((s) => s.toLowerCase()));
  const text = [R.summary, ...R.exp.flatMap((e) => [e.title, e.org, ...e.bullets]), ...Jobs.all().flatMap((j) => [j.title, j.employer, j.duties])].join(' ');
  if (!text.trim()) return [];
  return Object.entries(BANK).filter(([k, re]) => !have.has(k.toLowerCase()) && re.test(text)).map(([k]) => k).slice(0, 14);
}

/* ---------- printable page (all text escaped) ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mon = (v) => { if (!v) return ''; const [y, m] = v.split('-'); return new Date(+y, +m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }); };
const span = (x) => [mon(x.start), x.cur ? 'Present' : mon(x.end)].filter(Boolean).join(' – ');
export function html() {
  const R = get(), show = (k) => !R.hidden.includes(k);
  const sec = {
    summary: () => R.summary && `<h2>Summary</h2><p>${esc(R.summary)}</p>`,
    exp: () => R.exp.length && `<h2>Experience</h2>${R.exp.map((e) => `<div class="it"><div class="row"><b>${esc(e.title)}</b><span>${esc(span(e))}</span></div><div class="sub">${esc([e.org, e.where].filter(Boolean).join(' · '))}</div>${e.bullets.length ? `<ul>${e.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}</div>`).join('')}`,
    edu: () => R.edu.length && `<h2>Education</h2>${R.edu.map((e) => `<div class="it"><div class="row"><b>${esc(e.school)}</b><span>${esc(span(e))}</span></div><div class="sub">${esc(e.what)}</div>${e.notes ? `<p>${esc(e.notes)}</p>` : ''}</div>`).join('')}`,
    skills: () => R.skills.length && `<h2>Skills</h2><p>${R.skills.map(esc).join(' · ')}</p>`,
  };
  for (const [k, label] of [['cert', 'Certifications'], ['vol', 'Volunteering'], ['proj', 'Projects'], ['ach', 'Achievements']]) {
    sec[k] = () => R[k].length && `<h2>${label}</h2>${R[k].map((x) => k === 'vol' ? `<div class="it"><div class="row"><b>${esc(x.title || x.org)}</b><span>${esc(span(x))}</span></div><div class="sub">${esc(x.org)}</div></div>` : `<div class="it"><div class="row"><b>${esc(x.name)}</b><span>${esc(mon(x.d))}</span></div>${x.org || x.notes ? `<div class="sub">${esc([x.org, x.notes].filter(Boolean).join(' · '))}</div>` : ''}</div>`).join('')}`;
  }
  const contact = [R.email, R.phone, R.loc, R.link].filter(Boolean).map(esc).join('  ·  ');
  const body = R.order.filter(show).map((k) => (sec[k] ? sec[k]() : '')).filter(Boolean).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(R.name || 'Resume')}</title>
<style>@page{margin:.6in}body{font:11pt/1.45 -apple-system,"Helvetica Neue",Arial,sans-serif;color:#111;max-width:7.3in;margin:24px auto;padding:0 18px}
h1{font-size:24pt;margin:0;letter-spacing:-.02em}.c{color:#555;margin:4px 0 14px}h2{font-size:10pt;text-transform:uppercase;letter-spacing:.08em;color:#333;border-bottom:1px solid #ddd;padding-bottom:4px;margin:18px 0 8px}
.it{margin:0 0 10px}.row{display:flex;justify-content:space-between;gap:12px}.row span{color:#555;white-space:nowrap}.sub{color:#444}ul{margin:4px 0 0 18px;padding:0}li{margin:2px 0}p{margin:4px 0}
@media print{body{margin:0}}</style></head><body><h1>${esc(R.name || 'Your Name')}</h1><div class="c">${contact}</div>${body}</body></html>`;
}
export function hasContent() { const R = get(); return !!(R.name || R.summary || R.exp.length || R.edu.length || R.skills.length); }
export { isDay };
