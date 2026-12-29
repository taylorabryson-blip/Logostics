/** Jobs: the record of where you work. Pure functions over prefs.jobs = {items, primary}. */
import * as D from '../core/data.js';
import { today, txt, rid, num, isDay, daysBetween, parseDay } from '../core/util.js';

export const MAX_JOBS = 12;
export const COLORS = ['#0a84ff', '#30d158', '#ff9f0a', '#bf5af2', '#ff375f', '#64d2ff', '#ffd60a', '#ac8e68'];

function cleanRaise(r) {
  if (!r || typeof r !== 'object') return null;
  const pay = num(r.pay, 0, 1e7);
  if (!(pay > 0)) return null;
  return { id: txt(r.id, 20) || rid(), d: isDay(r.d) ? r.d : '', pay, note: txt(r.note, 120) };
}
export function cleanJob(j) {
  if (!j || typeof j !== 'object') return null;
  const lat = Number(j.lat), lng = Number(j.lng);
  return Object.assign({}, j, {
    id: txt(j.id, 30) || rid(),
    employer: txt(j.employer, 80), title: txt(j.title, 80),
    type: j.type === 'salary' ? 'salary' : 'hourly',
    startPay: num(j.startPay, 0, 1e7), hrs: num(j.hrs, 0, 120),
    start: isDay(j.start) ? j.start : '', end: isDay(j.end) ? j.end : '', hired: isDay(j.hired) ? j.hired : '',
    addr: txt(j.addr, 160), phone: txt(j.phone, 30), phoneBad: !!j.phoneBad, web: txt(j.web, 200),
    duties: txt(j.duties, 900), color: /^#[0-9a-f]{6}$/i.test(j.color || '') ? j.color : COLORS[0],
    lat: Number.isFinite(lat) && Math.abs(lat) <= 90 ? lat : null, lng: Number.isFinite(lng) && Math.abs(lng) <= 180 ? lng : null,
    raises: (Array.isArray(j.raises) ? j.raises : []).map(cleanRaise).filter(Boolean).slice(0, 60),
    hlog: Array.isArray(j.hlog) ? j.hlog.filter((x) => x && isDay(x.w)).slice(0, 120) : [],
  });
}

export function cfg() {
  const c = D.pref('jobs', {}) || {};
  const items = (Array.isArray(c.items) ? c.items : []).map(cleanJob).filter(Boolean);
  return { items, primary: c.primary && items.some((j) => j.id === c.primary) ? c.primary : (items.find(isActive) || items[0] || {}).id || '' , view: c.view };
}
function save(c) { D.setPref('jobs', { items: c.items.slice(0, MAX_JOBS), primary: c.primary, view: c.view }); }

export const isActive = (j) => !j.end || j.end > today();
export const all = () => cfg().items;
export const active = () => all().filter(isActive);
export const past = () => all().filter((j) => !isActive(j)).sort((a, b) => (b.end || '').localeCompare(a.end || ''));
export const find = (id) => all().find((j) => j.id === id) || null;
export function primary() { const c = cfg(); const p = c.items.find((j) => j.id === c.primary && isActive(j)); return p || active()[0] || null; }
export const name = (j) => (j ? j.employer || j.title || 'Job' : 'Job');

/** Pay steps in date order: the starting pay, then each raise. */
export function steps(j) {
  const out = [];
  if (j.startPay > 0) out.push({ id: 'start', d: j.start || j.hired || '', pay: j.startPay, start: true });
  [...j.raises].sort((a, b) => (a.d || '').localeCompare(b.d || '')).forEach((r) => out.push(Object.assign({}, r)));
  let prev = 0;
  for (const s of out) { s.pct = prev > 0 ? (s.pay / prev - 1) * 100 : 0; prev = s.pay; }
  return out;
}
/** Pay on a given day (raises take effect on their date). */
export function payOn(j, day = today()) {
  if (!j) return 0;
  let p = j.startPay || 0;
  for (const s of steps(j)) if (!s.d || s.d <= day) p = s.pay;
  return p;
}
export const currentPay = (j) => payOn(j, today());
/** Hourly equivalent (salary ÷ 2080 hours). */
export const hourly = (j, day) => { const p = payOn(j, day); return j && j.type === 'salary' ? p / 2080 : p; };

export function tenure(j) {
  const s = parseDay(j.start || j.hired); if (!s) return '';
  const e = j.end && j.end <= today() ? parseDay(j.end) : new Date();
  const d = daysBetween(s, e); if (d < 0) return 'Starts soon';
  if (d === 0) return 'Started today'; if (d < 14) return `${d} day${d === 1 ? '' : 's'}`;
  if (d < 60) return `${Math.round(d / 7)} weeks`;
  const m = Math.round(d / 30.44); if (m < 24) return `${m} months`;
  return `${(d / 365.25).toFixed(1)} years`;
}

export function upsert(job) {
  const c = cfg(), j = cleanJob(job);
  const i = c.items.findIndex((x) => x.id === j.id);
  if (i >= 0) c.items[i] = j; else { if (c.items.length >= MAX_JOBS) throw new Error(`You can keep up to ${MAX_JOBS} jobs.`); c.items.unshift(j); }
  if (!c.primary || !c.items.some((x) => x.id === c.primary && isActive(x))) c.primary = (c.items.find(isActive) || j).id;
  save(c); return j;
}
export function remove(id) { const c = cfg(); c.items = c.items.filter((j) => j.id !== id); if (c.primary === id) c.primary = (c.items.find(isActive) || c.items[0] || {}).id || ''; save(c); }
export function setPrimary(id) { const c = cfg(); c.primary = id; save(c); }
export function addRaise(id, r) { const j = find(id); if (!j) return; const x = cleanRaise(Object.assign({ id: rid() }, r)); if (!x) throw new Error('Enter the new pay.'); j.raises.push(x); upsert(j); }
export function removeRaise(id, rid_) { const j = find(id); if (!j) return; j.raises = j.raises.filter((r) => r.id !== rid_); upsert(j); }

/* Links only, no paid maps API. */
export const mapsGoogle = (j) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([j.employer, j.addr].filter(Boolean).join(', '))}`;
export const mapsApple = (j) => `https://maps.apple.com/?q=${encodeURIComponent(j.employer || j.addr)}&address=${encodeURIComponent(j.addr || '')}`;
export const telHref = (p) => { const d = String(p || '').replace(/[^\d+]/g, ''); return d.length >= 7 ? `tel:${d}` : ''; };
