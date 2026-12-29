/**
 * One-tap "add to calendar" links (no sign-in needed): Google and Outlook web links, and an Apple Calendar link
 * served by the app's own `cal` function (an .ics file Calendar opens straight away).
 * Key dates (prefs.keyDates) are your own reminders: [{id, title, d, t, l, n, at}].
 */
import { SERVER } from '../core/api.js';
import * as D from '../core/data.js';
import { txt, rid, isDay, okTime, parseDay, at as atTime, today } from '../core/util.js';

const z = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
const dayStr = (d) => { const x = new Date(d); return `${x.getFullYear()}${String(x.getMonth() + 1).padStart(2, '0')}${String(x.getDate()).padStart(2, '0')}`; };

/** ev: {title, start: Date, end?: Date, allDay?, where?, notes?, alarm? (minutes before)} */
export function links(ev) {
  const end = ev.end || new Date(+ev.start + 60 * 6e4);
  const t = txt(ev.title, 120), where = txt(ev.where, 160), notes = txt(ev.notes, 600);
  const g = new URLSearchParams({ action: 'TEMPLATE', text: t, dates: ev.allDay ? `${dayStr(ev.start)}/${dayStr(+ev.start + 864e5)}` : `${z(ev.start)}/${z(end)}`, details: notes, location: where });
  const o = new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: t, body: notes, location: where, startdt: new Date(ev.start).toISOString(), enddt: new Date(end).toISOString(), allday: ev.allDay ? 'true' : 'false' });
  const payload = ev.allDay ? { t, ad: dayStr(ev.start), l: where, n: notes } : { t, s: z(ev.start), e: z(end), l: where, n: notes, a: ev.alarm ?? 60 };
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return {
    google: `https://calendar.google.com/calendar/render?${g}`,
    outlook: `https://outlook.live.com/calendar/0/deeplink/compose?${o}`,
    apple: `${SERVER}/functions/v1/cal?e=${b64}`,
  };
}

/* ---------- key dates ---------- */
export function keyDates() {
  const L = D.pref('keyDates', []);
  return (Array.isArray(L) ? L : []).filter((x) => x && isDay(x.d) && x.title).sort((a, b) => (a.d + (a.t || '')).localeCompare(b.d + (b.t || '')));
}
export const upcomingKeyDates = (days = 30) => { const t = today(); return keyDates().filter((x) => x.d >= t).filter((x) => (parseDay(x.d) - new Date()) / 864e5 < days); };
export function saveKeyDate(k) {
  const x = { id: txt(k.id, 30) || rid(), title: txt(k.title, 80), d: k.d, t: okTime(k.t) ? k.t : '', l: txt(k.l, 160), n: txt(k.n, 400), at: k.at || Date.now() };
  if (!x.title) throw new Error('Give it a name.');
  if (!isDay(x.d)) throw new Error('Pick a date.');
  D.setPref('keyDates', (L) => { const a = (Array.isArray(L) ? L : []).filter((y) => y && y.id !== x.id); a.push(x); return a.slice(-200); });
  return x;
}
export const removeKeyDate = (id) => D.setPref('keyDates', (L) => (Array.isArray(L) ? L : []).filter((y) => y && y.id !== id));
export const keyDateEvent = (k) => ({ title: k.title, start: k.t ? atTime(parseDay(k.d), k.t) : parseDay(k.d), allDay: !k.t, where: k.l, notes: k.n });
