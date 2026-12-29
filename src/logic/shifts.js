/**
 * Shifts: the clock, logged shifts, and the weekly schedule.
 *  prefs.clock    = {s, job, brk(ms), bs(break start ms)} — the running shift, synced so every device sees it
 *  prefs.shifts   = [{id, job, s(ms), e(ms), brk(min), h, pay, tips?, m?(1 = typed in)}]
 *  prefs.schedule = {weeks:{'YYYY-MM-DD'(Monday):[{d:0-6 Mon..Sun, s:'HH:MM', e, b(min), j}]}, tpl:[…], use}
 */
import * as D from '../core/data.js';
import * as Jobs from './jobs.js';
import { ymd, monday, addDays, at, okTime, r2, num, txt, today, DAY } from '../core/util.js';

const MAX = 400;

/* ---------- the clock ---------- */
export function clock() {
  const v = D.pref('clock', null);
  return v && Number(v.s) > 0 ? v : null;
}
export function worked(v, now = Date.now()) { if (!v) return 0; const br = (v.brk || 0) + (v.bs ? now - v.bs : 0); return Math.max(0, now - v.s - br); }
export function liveEarned(v, now) { const j = Jobs.find(v.job) || Jobs.primary(); return (worked(v, now) / 36e5) * Jobs.hourly(j); }

export function clockIn(jobId, startMs) {
  if (clock()) return;
  const s = Number(startMs) > 0 && startMs <= Date.now() ? startMs : Date.now();
  D.setPref('clock', { s, job: jobId, brk: 0 });
}
export function toggleBreak() {
  const v = clock(); if (!v) return;
  const n = Object.assign({}, v);
  if (n.bs) { n.brk = (n.brk || 0) + Date.now() - n.bs; delete n.bs; } else n.bs = Date.now();
  D.setPref('clock', n);
}
export function cancelClock() { D.setPref('clock', null); }
/** Clock out (optionally at an earlier time, for "I forgot to clock out"). Returns the saved shift or null. */
export function clockOut({ endMs, tips } = {}) {
  const v = clock(); if (!v) return null;
  const e = Number(endMs) > v.s && endMs <= Date.now() ? endMs : Date.now();
  const ms = worked(Object.assign({}, v, v.bs ? { bs: Math.min(v.bs, e) } : {}), e);
  D.setPref('clock', null);
  if (ms < 60e3) return null;
  const brk = Math.round(((v.brk || 0) + (v.bs ? Math.max(0, e - v.bs) : 0)) / 6e4);
  return addShift({ job: v.job, s: v.s, e, brk, tips });
}

/* ---------- logged shifts ---------- */
export function list() {
  const L = D.pref('shifts', []);
  return (Array.isArray(L) ? L : []).filter((x) => x && Number(x.s) > 0 && Number(x.e) > Number(x.s)).sort((a, b) => b.s - a.s);
}
function calc(sh) {
  const j = Jobs.find(sh.job) || Jobs.primary();
  const h = r2(Math.max(0, (sh.e - sh.s) / 36e5 - (sh.brk || 0) / 60));
  return Object.assign(sh, { h, pay: r2(h * Jobs.hourly(j, ymd(sh.s))) });
}
export function addShift({ job, s, e, brk = 0, tips = 0, m }) {
  if (!(e > s)) throw new Error('The end time has to be after the start.');
  if (e - s > 24 * 36e5) throw new Error('A shift can’t be longer than 24 hours.');
  const sh = calc({ id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), job: txt(job, 30), s, e, brk: num(brk, 0, 600), tips: r2(num(tips, 0, 1e5)) || undefined, m: m ? 1 : undefined });
  D.setPref('shifts', (L) => [...(Array.isArray(L) ? L : []), sh].slice(-MAX));
  return sh;
}
export function updateShift(id, patch) {
  D.setPref('shifts', (L) => (Array.isArray(L) ? L : []).map((x) => {
    if (x.id !== id) return x;
    const n = calc(Object.assign({}, x, patch));
    if (!(n.e > n.s)) throw new Error('The end time has to be after the start.');
    return n;
  }));
}
export function removeShift(id) { D.setPref('shifts', (L) => (Array.isArray(L) ? L : []).filter((x) => x.id !== id)); }
/** Re-price shifts after a pay change (keeps hours, updates pay). */
export function reprice(jobId) { D.setPref('shifts', (L) => (Array.isArray(L) ? L : []).map((x) => (x.job === jobId ? calc(Object.assign({}, x)) : x))); }

export function inRange(a, b) { const A = +a, B = +b; return list().filter((x) => x.s >= A && x.s < B); }
export function weekTotals(d = new Date()) {
  const m = monday(d), L = inRange(m, addDays(m, 7));
  const h = L.reduce((s, x) => s + (x.h || 0), 0), pay = L.reduce((s, x) => s + (x.pay || 0), 0), tips = L.reduce((s, x) => s + (x.tips || 0), 0);
  return { h: r2(h), pay: r2(pay), tips: r2(tips), count: L.length, overtime: r2(Math.max(0, h - 40)) };
}

/* ---------- the schedule ---------- */
function sched() { const s = D.pref('schedule', {}) || {}; return { weeks: s.weeks && typeof s.weeks === 'object' ? s.weeks : {}, tpl: Array.isArray(s.tpl) ? s.tpl : [], use: s.use !== false }; }
const cleanSlot = (x) => (x && okTime(x.s) && okTime(x.e) && x.d >= 0 && x.d <= 6 ? { d: x.d | 0, s: x.s, e: x.e, b: num(x.b, 0, 600), j: txt(x.j, 30) || undefined } : null);

/** The slots for the week starting on Monday `m` (its own, else the repeating week if on). */
export function weekSlots(m) {
  const S = sched(), k = ymd(monday(m)), own = S.weeks[k];
  const L = Array.isArray(own) ? own : S.use ? S.tpl : [];
  return L.map(cleanSlot).filter(Boolean).sort((a, b) => a.d - b.d || a.s.localeCompare(b.s));
}
export const weekIsOwn = (m) => Array.isArray(sched().weeks[ymd(monday(m))]);
export function setWeek(m, slots) {
  const S = sched(), k = ymd(monday(m));
  const weeks = Object.assign({}, S.weeks, { [k]: slots.map(cleanSlot).filter(Boolean) });
  const cut = ymd(addDays(monday(new Date()), -7 * 16));              // keep 16 weeks of history
  for (const w of Object.keys(weeks)) if (w < cut) delete weeks[w];
  D.setPref('schedule', { weeks, tpl: S.tpl, use: S.use });
}
export function setRepeat(slots, use = true) { const S = sched(); D.setPref('schedule', { weeks: S.weeks, tpl: slots.map(cleanSlot).filter(Boolean), use }); }
export const repeatSlots = () => sched().tpl.map(cleanSlot).filter(Boolean);

/** Concrete scheduled shifts between two dates: [{start, end, b, job, key}] */
export function scheduled(from, to) {
  const out = [], A = +from, B = +to;
  for (let m = monday(from); +m < B; m = addDays(m, 7)) {
    for (const x of weekSlots(m)) {
      const day = addDays(m, x.d), start = at(day, x.s); let end = at(day, x.e);
      if (end <= start) end = new Date(+end + DAY);                     // overnight
      if (+start >= A && +start < B) out.push({ start, end, b: x.b || 0, job: x.j || (Jobs.primary() || {}).id, key: `${ymd(day)}|${x.s}` });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
export const scheduledHours = (x) => Math.max(0, (x.end - x.start) / 36e5 - (x.b || 0) / 60);

/** A scheduled shift that was missed: its time has passed and nothing was logged that day for it. */
export function missed(daysBack = 7) {
  const now = new Date(), skip = new Set(D.pref('skipShifts', []) || []);
  const L = scheduled(addDays(now, -daysBack), new Date(Date.now() - 30 * 6e4)), logged = list();
  return L.filter((x) => x.end < now && !skip.has(x.key) && !logged.some((s) => Math.abs(s.s - x.start) < 6 * 36e5));
}
export function skipMissed(key) { D.setPref('skipShifts', (L) => [...(Array.isArray(L) ? L : []).slice(-60), key]); }
export const next = () => scheduled(new Date(Date.now() - 30 * 6e4), addDays(new Date(), 15)).find((x) => x.end > new Date()) || null;

/** The clock has been running a long time — probably forgot to clock out. */
export function forgot() {
  const v = clock(); if (!v) return null;
  const ms = Date.now() - v.s;
  if (ms < 12 * 36e5) return null;
  const sch = scheduled(new Date(v.s - 36e5), new Date(v.s + 6 * 36e5))[0];
  return { since: v.s, suggestEnd: sch ? +sch.end : v.s + 8 * 36e5 };
}

export const todayKey = today;
