/**
 * Job applications (prefs.work.apps) and the decisions that come with them:
 *  - an interview for a job that pays less than you make now → reminder to cancel (or keep it on purpose)
 *  - an interview that has passed but is still "scheduled" → how did it go?
 *  - no update for two weeks → follow up
 *  - just got hired → withdraw the rest (and every withdrawal can be undone)
 */
import * as D from '../core/data.js';
import * as Jobs from './jobs.js';
import { today, txt, rid, isDay, okTime, daysBetween, parseDay, addDays, ymd, num, r2 } from '../core/util.js';

export const STATUS = [
  ['interested', 'Interested'], ['saved', 'Saved'], ['planning', 'Planning to apply'], ['applied', 'Applied'],
  ['interview', 'Interview scheduled'], ['interviewed', 'Interview done'], ['waiting', 'Waiting to hear'],
  ['offer', 'Offer'], ['accepted', 'Accepted'], ['rejected', 'Rejected'], ['withdrawn', 'Withdrawn'],
];
export const LABEL = Object.fromEntries(STATUS);
export const CLOSED = ['accepted', 'rejected', 'withdrawn'];
export const NEXT = {
  interested: ['applied', 'planning'], saved: ['applied', 'planning'], planning: ['applied', 'withdrawn'],
  applied: ['interview', 'waiting', 'rejected'], interview: ['interviewed', 'withdrawn'], interviewed: ['offer', 'waiting', 'rejected'],
  waiting: ['interview', 'offer', 'rejected'], offer: ['accepted', 'withdrawn'], accepted: [], rejected: ['interested'], withdrawn: [],
};
export const METHODS = ['Online', 'In person', 'Email', 'Phone', 'Referral', 'Job fair', 'Other'];
export const PREP = [
  ['research', 'Look up the company'], ['resume', 'Print or send your resume'], ['answers', 'Practice “Tell me about yourself”'],
  ['questions', 'Two questions to ask them'], ['outfit', 'Outfit ready'], ['route', 'Know how you’re getting there'],
];
const MAX = 300;

function work() { const w = D.pref('work', {}) || {}; return Object.assign({}, w, { apps: Array.isArray(w.apps) ? w.apps : [] }); }
function saveApps(apps) { D.setPref('work', (w) => Object.assign({}, w || {}, { apps: apps.slice(0, MAX) })); }

/** "11$-13$", "$16/hr", "40k" → {lo, hi, per} */
export function parsePay(s, per = 'hr') {
  const t = String(s || '').toLowerCase().replace(/,/g, '');
  const nums = [...t.matchAll(/(\d+(?:\.\d+)?)\s*(k)?/g)].map((m) => Number(m[1]) * (m[2] ? 1000 : 1)).filter((n) => n > 0 && n < 1e7);
  if (!nums.length) return { lo: 0, hi: 0, per };
  const p = /yr|year|annual|salary/.test(t) || nums[0] >= 1000 ? 'yr' : /wk|week/.test(t) ? 'wk' : /mo|month/.test(t) ? 'mo' : per;
  return { lo: Math.min(...nums.slice(0, 2)), hi: Math.max(...nums.slice(0, 2)), per: p };
}
const toHourly = (v, per) => (per === 'yr' ? v / 2080 : per === 'mo' ? v / 173.3 : per === 'wk' ? v / 40 : v);

export function clean(a) {
  if (!a || typeof a !== 'object') return null;
  const out = Object.assign({}, a, {
    id: txt(a.id, 30) || rid(), company: txt(a.company, 80), position: txt(a.position, 80),
    status: LABEL[a.status] ? a.status : 'applied', date: isDay(a.date) ? a.date : '', method: txt(a.method, 20),
    interview: isDay(a.interview) ? a.interview : '', interviewT: okTime(a.interviewT) ? a.interviewT : '',
    follow: isDay(a.follow) ? a.follow : '', followT: okTime(a.followT) ? a.followT : '',
    address: txt(a.address, 160), contact: txt(a.contact, 120), url: txt(a.url, 300), notes: txt(a.notes, 1500),
    pay: txt(a.pay, 40), payPer: ['hr', 'yr', 'wk', 'mo'].includes(a.payPer) ? a.payPer : 'hr',
    payLo: num(a.payLo, 0, 1e7, 0), payHi: num(a.payHi, 0, 1e7, 0),
    log: (Array.isArray(a.log) ? a.log : []).filter((x) => x && LABEL[x.s]).slice(-60),
    prep: a.prep && typeof a.prep === 'object' ? a.prep : {}, snz: isDay(a.snz) ? a.snz : '', dk: txt(a.dk, 40), pw: LABEL[a.pw] ? a.pw : '',
    nudged: isDay(a.nudged) ? a.nudged : '', created: Number(a.created) || Date.now(),
  });
  if (!out.payLo && out.pay) { const p = parsePay(out.pay, out.payPer); out.payLo = p.lo; out.payHi = p.hi; out.payPer = p.per; }
  return out;
}

export const all = () => work().apps.map(clean).filter(Boolean).sort((a, b) => (b.created || 0) - (a.created || 0));
export const find = (id) => all().find((a) => a.id === id) || null;
export const open = () => all().filter((a) => !CLOSED.includes(a.status));
export const isClosed = (a) => CLOSED.includes(a.status);

export function upsert(a) {
  const c = clean(a), L = work().apps.map(clean).filter(Boolean), i = L.findIndex((x) => x.id === c.id);
  if (i >= 0) L[i] = c; else { if (!c.log.length) c.log = [{ at: Date.now(), s: c.status, n: 'Added' }]; L.unshift(c); }
  saveApps(L); return c;
}
export function remove(id) { saveApps(work().apps.filter((a) => a && a.id !== id)); }
export function setStatus(id, s, note) {
  const a = find(id); if (!a || !LABEL[s]) return;
  if (s === 'withdrawn' && a.status !== 'withdrawn') a.pw = a.status;
  a.status = s; a.log.push({ at: Date.now(), s, n: txt(note, 120) });
  if (s !== 'interview' && s !== 'interviewed') a.dk = '';
  return upsert(a);
}

/* ---------- withdraw + undo (every withdrawn app can come back) ---------- */
export function wasStatus(a) {
  if (a.pw && !CLOSED.includes(a.pw)) return a.pw;
  for (let i = a.log.length - 1; i >= 0; i--) if (!CLOSED.includes(a.log[i].s)) return a.log[i].s;
  return a.interview ? 'interview' : 'applied';
}
export function undoWithdraw(id) { const a = find(id); if (!a || a.status !== 'withdrawn') return; const s = wasStatus(a); a.pw = ''; a.status = s; a.log.push({ at: Date.now(), s, n: 'Withdrawal undone' }); return upsert(a); }
export function withdrawOthers(keepId) {
  const L = work().apps.map(clean).filter(Boolean); let n = 0;
  for (const a of L) if (a.id !== keepId && !CLOSED.includes(a.status)) { a.pw = a.status; a.status = 'withdrawn'; a.log.push({ at: Date.now(), s: 'withdrawn', n: 'Got another job' }); n++; }
  saveApps(L); return n;
}
export const withdrawn = () => all().filter((a) => a.status === 'withdrawn');

/* ---------- weighing an opportunity against what you make now ---------- */
export function bestHourly() { return Math.max(0, ...Jobs.active().map((j) => Jobs.hourly(j))); }
export function weigh(a) {
  const cur = bestHourly(), lo = toHourly(a.payLo, a.payPer), hi = toHourly(a.payHi || a.payLo, a.payPer);
  if (!(lo > 0)) return { k: 'ask', cur, lo: 0, hi: 0, text: 'Pay not known — ask about it.' };
  if (!(cur > 0)) return { k: 'go', cur, lo, hi, text: 'You’re not working right now, so any pay is more.' };
  const d = (lo / cur - 1) * 100, dh = (hi / cur - 1) * 100;
  if (d >= 5) return { k: 'go', cur, lo, hi, pct: d, text: `Pays about ${Math.round(d)}% more than you make now.` };
  if (dh >= 8) return { k: 'maybe', cur, lo, hi, pct: dh, text: `Could pay up to ${Math.round(dh)}% more — depends where they start you.` };
  if (d >= -3) return { k: 'same', cur, lo, hi, pct: d, text: 'Pays about the same as now.' };
  return { k: 'less', cur, lo, hi, pct: d, text: `Pays about ${Math.round(-d)}% less than you make now.` };
}
export const WEIGH_LABEL = { go: 'Pays more', maybe: 'Might pay more', same: 'About the same', less: 'Pays less', ask: 'Pay unknown' };
export const hourlyRange = (a) => ({ lo: r2(toHourly(a.payLo, a.payPer)), hi: r2(toHourly(a.payHi || a.payLo, a.payPer)) });

/* ---------- interviews ---------- */
export function interviewAt(a) { const d = parseDay(a.interview); if (!d) return null; if (a.interviewT) { const [h, m] = a.interviewT.split(':'); d.setHours(+h, +m); } else d.setHours(9, 0); return d; }
export function upcomingInterviews(days = 30) {
  const now = Date.now(), end = +addDays(new Date(), days);
  return all().filter((a) => a.status === 'interview' && a.interview).map((a) => ({ a, at: interviewAt(a) }))
    .filter((x) => x.at && +x.at > now - 2 * 36e5 && +x.at < end).sort((x, y) => x.at - y.at);
}
export function scheduleInterview(id, date, time) {
  const a = find(id); if (!a) return;
  if (!isDay(date)) throw new Error('Pick the interview date.');
  a.interview = date; a.interviewT = okTime(time) ? time : ''; a.dk = '';
  if (a.status !== 'interview') { a.status = 'interview'; a.log.push({ at: Date.now(), s: 'interview', n: `Interview ${date}` }); }
  return upsert(a);
}

/* ---------- decisions that need you ---------- */
export function decisions() {
  const out = [], t = today(), A = all();
  for (const a of A) {
    if (a.snz && a.snz > t) continue;
    if (a.status === 'interview' && a.interview) {
      const at_ = interviewAt(a);
      if (at_ && +at_ < Date.now() - 2 * 36e5) { out.push({ kind: 'how', a, title: `How did the ${a.company || 'interview'} interview go?`, body: 'It’s marked as still coming up.' }); continue; }
      const w = weigh(a);
      if (w.k === 'less' && a.dk !== 'keep:' + a.interview && at_ && +at_ > Date.now()) out.push({ kind: 'cancel', a, w, title: `Cancel ${a.company || 'this'} interview?`, body: `${w.text} You can keep it anyway.` });
      continue;
    }
    if ((a.status === 'applied' || a.status === 'waiting') && !a.follow) {
      const last = Math.max(a.created || 0, ...a.log.map((x) => x.at || 0));
      const days = daysBetween(new Date(last), new Date());
      if (days >= 14 && a.nudged !== t) out.push({ kind: 'quiet', a, title: `No word from ${a.company || 'them'} in ${days} days`, body: 'A short follow-up call or email often gets an answer.' });
    }
    if (a.follow && a.follow <= t && !isClosed(a)) out.push({ kind: 'follow', a, title: `Follow up with ${a.company || 'them'}`, body: a.followT ? `Planned for ${a.follow === t ? 'today' : a.follow}` : 'Planned for today' });
  }
  const hired = A.find((a) => a.status === 'accepted' && a.log.some((x) => x.s === 'accepted' && Date.now() - x.at < 21 * 864e5));
  const others = A.filter((a) => !isClosed(a) && a.id !== (hired || {}).id);
  if (hired && others.length) out.unshift({ kind: 'hired', a: hired, n: others.length, title: `You got the job at ${hired.company || 'your new place'}!`, body: `Withdraw the ${others.length} other application${others.length === 1 ? '' : 's'}? You can undo any of them later.` });
  const order = { hired: 0, cancel: 1, how: 2, follow: 3, quiet: 4 };
  return out.sort((x, y) => order[x.kind] - order[y.kind]);
}
export function keepInterview(id) { const a = find(id); if (a) { a.dk = 'keep:' + a.interview; upsert(a); } }
export function later(id) { const a = find(id); if (a) { a.snz = ymd(addDays(new Date(), 2)); upsert(a); } }
export function followTomorrow(id) { const a = find(id); if (a) { a.follow = ymd(addDays(new Date(), 1)); a.followT = '10:00'; a.nudged = today(); upsert(a); } }
export function followDone(id) { const a = find(id); if (a) { a.follow = ''; a.followT = ''; a.nudged = today(); a.log.push({ at: Date.now(), s: a.status, n: 'Followed up' }); upsert(a); } }
export function dismissQuiet(id) { const a = find(id); if (a) { a.nudged = today(); upsert(a); } }
export function cancelMessage(a) {
  return `Hi${a.contact ? ' ' + a.contact.split(/[ ,@]/)[0] : ''}, thank you for the interview invitation for the ${a.position || 'open'} position. I’ve decided to go another direction, so I’d like to cancel my interview${a.interview ? ' on ' + new Date(parseDay(a.interview)).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }) : ''}. I appreciate your time and wish you the best.`;
}
export function togglePrep(id, k) { const a = find(id); if (!a) return; a.prep = Object.assign({}, a.prep, { [k]: !a.prep[k] }); upsert(a); }

export function counts() {
  const A = all(), c = { open: 0, interviews: 0, offers: 0, total: A.length };
  for (const a of A) { if (!isClosed(a)) c.open++; if (a.status === 'interview') c.interviews++; if (a.status === 'offer') c.offers++; }
  return c;
}
