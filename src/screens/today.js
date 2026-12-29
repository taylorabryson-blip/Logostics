/** Today: the shift clock first, then what needs you, the next paycheck, this week, and what's coming up. */
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { haptic } from '../ui/haptics.js';
import * as K from '../ui/kit.js';
import * as D from '../core/data.js';
import * as Jobs from '../logic/jobs.js';
import * as Shifts from '../logic/shifts.js';
import * as Pay from '../logic/pay.js';
import * as Apps from '../logic/apps.js';
import * as Cal from '../logic/cal.js';
import { $, avatar, formSheet, openOut } from './shared.js';
import { money, dur, timeLabel, dayLabel, hmLabel, ymd, at, parseDay, inText, plural } from '../core/util.js';
import { jobForm } from './work.js';
import { appSheet } from './apps.js';

/* ---------- the clock card ---------- */
export function clockCard() {
  const v = Shifts.clock(), jobs = Jobs.active();
  if (!jobs.length && !v) {
    return h('div', { class: 'hero' },
      h('div', { class: 'hero__label' }, icon('briefcase', 18), h('span', {}, 'Your shifts')),
      h('div', { class: 't-title-3', style: { marginTop: '14px' } }, 'Add where you work'),
      h('p', { class: 't-subhead c-2', style: { margin: '6px 0 0' } }, 'Then clock in and watch your pay add up.'),
      h('div', { class: 'btn-row' }, K.Button({ label: 'Add your job', variant: 'primary', iconName: 'plus', onClick: () => jobForm() })));
  }
  if (v) {
    const j = Jobs.find(v.job) || Jobs.primary(), onBreak = !!v.bs, f = Shifts.forgot();
    return h('div', { class: `hero ${onBreak ? 'hero--break' : 'hero--live'}` },
      h('div', { class: 'hero__top' },
        h('div', { class: 'hero__label' }, h('i', { class: `dot ${onBreak ? 'dot--break' : ''}` }), h('span', {}, `${onBreak ? 'On break' : 'On the clock'} · ${Jobs.name(j)}`)),
        h('span', { class: 't-footnote c-2' }, `since ${timeLabel(v.s)}`)),
      h('div', { class: 'hero__money amt', dataset: { live: 'money' } }, money(Shifts.liveEarned(v))),
      h('div', { class: 'hero__sub', dataset: { live: 'time' } }, `${dur(Shifts.worked(v))} worked${v.brk || v.bs ? ` · ${dur((v.brk || 0) + (v.bs ? Date.now() - v.bs : 0))} break` : ''}`),
      f && h('div', { class: 'decide decide--cancel', style: { marginTop: '16px', background: 'rgba(0,0,0,.25)' } },
        h('div', { class: 'decide__title' }, 'Forgot to clock out?'),
        h('div', { class: 'decide__body' }, `The clock has been running ${inText(Date.now() - f.since)}.`),
        h('div', { class: 'btn-row' }, K.Button({ label: `Ended at ${timeLabel(f.suggestEnd)}`, size: 'small', onClick: () => finish({ endMs: Math.min(Date.now(), f.suggestEnd) }) }), K.Button({ label: 'Other time', size: 'small', onClick: () => outAt(v) }))),
      h('div', { class: 'btn-row' },
        K.Button({ label: onBreak ? 'End break' : 'Break', iconName: onBreak ? 'play' : 'coffee', onClick: () => { Shifts.toggleBreak(); K.toast(onBreak ? 'Back from break' : 'Break started'); } }),
        K.Button({ label: 'Clock out', variant: 'primary', iconName: 'stop', onClick: () => finish() })));
  }
  const nx = Shifts.next(), j = (nx && Jobs.find(nx.job)) || Jobs.primary();
  const est = nx ? Shifts.scheduledHours(nx) * Jobs.hourly(j, ymd(nx.start)) : 0;
  return h('div', { class: 'hero' },
    h('div', { class: 'hero__top' }, h('div', { class: 'hero__label' }, icon('clock', 18), h('span', {}, 'Next shift')), nx && est > 0 ? h('span', { class: 't-footnote c-2' }, h('span', { class: 'amt' }, `≈ ${money(est)}`)) : null),
    h('div', { class: 't-title-2', style: { marginTop: '12px' } }, nx ? `${dayLabel(nx.start)}, ${timeLabel(nx.start)} – ${timeLabel(nx.end)}` : 'Nothing scheduled'),
    h('div', { class: 'hero__sub', style: { marginTop: '4px' } }, nx ? `${Jobs.name(j)} · ${+nx.start > Date.now() ? 'in ' + inText(nx.start - Date.now()) : 'started ' + inText(Date.now() - nx.start) + ' ago'}` : 'Add your hours in Work → Schedule.'),
    h('div', { class: 'btn-row' },
      K.Button({ label: 'Clock in', variant: 'primary', iconName: 'play', onClick: () => clockIn(nx) }),
      K.Button({ label: 'Log a shift', iconName: 'plus', onClick: () => shiftForm() })));
}

function clockIn(nx) {
  const jobs = Jobs.active();
  const go = (id) => { Shifts.clockIn(id); haptic('success'); K.toast('Clocked in — have a good shift'); };
  if (nx && nx.job && jobs.some((j) => j.id === nx.job)) return go(nx.job);
  if (jobs.length === 1) return go(jobs[0].id);
  const s = K.openSheet({ title: 'Clock in to…', content: K.List(...jobs.map((j) => K.Row({ title: Jobs.name(j), subtitle: j.title, iconNode: avatar(Jobs.name(j), j.color), onClick: () => { s.close(); go(j.id); } }))) });
}

function finish(opt) {
  const v = Shifts.clock(); if (!v) return;
  let tips = 0;
  const done = (sh) => {
    if (!sh) { K.toast('Shift under a minute — not saved'); return; }
    haptic('success');
    K.toast(`Saved ${dur((sh.e - sh.s) - sh.brk * 6e4)} · ${money(sh.pay)}`, { action: 'Add tips', onAction: () => tipsSheet(sh) });
  };
  done(Shifts.clockOut(Object.assign({ tips }, opt)));
}
function tipsSheet(sh) {
  formSheet({ title: 'Tips from this shift', fields: [{ k: 'tips', label: 'Tips', type: 'number', placeholder: '0.00', value: sh.tips || '' }], onSave: (v) => { Shifts.updateShift(sh.id, { tips: Number(v.tips) || 0 }); K.toast('Tips added'); } });
}
function outAt(v) {
  const d = new Date(Math.min(Date.now(), v.s + 8 * 36e5));
  formSheet({ title: 'When did you clock out?', fields: [{ k: 'd', label: 'Date', type: 'date', value: ymd(d), half: true }, { k: 't', label: 'Time', type: 'time', value: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, half: true }],
    onSave: (x) => { const e = at(parseDay(x.d), x.t); if (!(+e > v.s) || +e > Date.now()) throw new Error('Pick a time after you clocked in and not in the future.'); finish({ endMs: +e }); } });
}

/** Add or edit a shift by hand. */
export function shiftForm(sh, preset) {
  const jobs = Jobs.all(), j0 = (sh && sh.job) || (preset && preset.job) || (Jobs.primary() || {}).id;
  const s0 = sh ? new Date(sh.s) : preset ? preset.start : at(new Date(), '09:00'), e0 = sh ? new Date(sh.e) : preset ? preset.end : at(new Date(), '17:00');
  const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (!jobs.length) return jobForm();
  formSheet({
    title: sh ? 'Edit shift' : 'Log a shift',
    fields: [
      jobs.length > 1 ? { k: 'job', label: 'Job', type: 'select', value: j0, options: jobs.map((j) => ({ value: j.id, label: Jobs.name(j) })) } : { type: 'heading', label: Jobs.name(jobs[0]) },
      { k: 'd', label: 'Day', type: 'date', value: ymd(s0) },
      { k: 's', label: 'Start', type: 'time', value: hm(s0), half: true }, { k: 'e', label: 'End', type: 'time', value: hm(e0), half: true },
      { k: 'brk', label: 'Unpaid break (min)', type: 'number', value: sh ? sh.brk || '' : preset ? preset.b || '' : '', placeholder: '0', half: true, inputmode: 'numeric' },
      { k: 'tips', label: 'Tips', type: 'number', value: sh ? sh.tips || '' : '', placeholder: '0.00', half: true },
    ],
    save: sh ? 'Save' : 'Add shift',
    onSave: (x) => {
      const day = parseDay(x.d); if (!day) throw new Error('Pick the day.');
      const s = at(day, x.s); let e = at(day, x.e); if (+e <= +s) e = new Date(+e + 864e5);
      if (+s > Date.now()) throw new Error('That shift hasn’t happened yet — add it to your schedule instead.');
      const job = x.job || jobs[0].id;
      if (sh) Shifts.updateShift(sh.id, { job, s: +s, e: +e, brk: Number(x.brk) || 0, tips: Number(x.tips) || 0 });
      else Shifts.addShift({ job, s: +s, e: +e, brk: Number(x.brk) || 0, tips: Number(x.tips) || 0, m: true });
      K.toast(sh ? 'Shift updated' : 'Shift added');
    },
    danger: sh ? { label: 'Delete shift', onClick: async () => { if (await K.confirm({ title: 'Delete this shift?' })) { Shifts.removeShift(sh.id); return true; } } } : null,
  });
}

/* ---------- things that need you ---------- */
export function decisionCards() {
  const out = [];
  for (const m of Shifts.missed(5).slice(0, 2)) {
    const j = Jobs.find(m.job) || Jobs.primary();
    out.push(h('div', { class: 'decide' },
      h('div', { class: 'decide__title' }, `Did you work ${/^(Today|Yesterday)$/.test(dayLabel(m.start)) ? dayLabel(m.start).toLowerCase() : dayLabel(m.start)}?`),
      h('div', { class: 'decide__body' }, `${timeLabel(m.start)} – ${timeLabel(m.end)} at ${Jobs.name(j)} was scheduled, but no shift was logged.`),
      h('div', { class: 'btn-row' },
        K.Button({ label: 'Worked it', size: 'small', variant: 'primary', onClick: () => { Shifts.addShift({ job: m.job, s: +m.start, e: +m.end, brk: m.b, m: true }); K.toast('Shift added'); } }),
        K.Button({ label: 'Edit', size: 'small', onClick: () => shiftForm(null, m) }),
        K.Button({ label: 'No', size: 'small', onClick: () => Shifts.skipMissed(m.key) }))));
  }
  for (const d of Apps.decisions().slice(0, 4)) out.push(decisionCard(d));
  return out;
}

export function decisionCard(d) {
  const a = d.a, cls = d.kind === 'cancel' ? 'decide--cancel' : d.kind === 'hired' ? 'decide--hired' : '';
  const btns = [];
  if (d.kind === 'cancel') {
    btns.push(K.Button({ label: 'Cancel it', size: 'small', variant: 'primary', onClick: () => cancelFlow(a) }));
    btns.push(K.Button({ label: 'Keep it', size: 'small', onClick: () => { Apps.keepInterview(a.id); K.toast('Kept — good luck!'); } }));
  } else if (d.kind === 'how') {
    btns.push(K.Button({ label: 'It went fine', size: 'small', variant: 'primary', onClick: () => { Apps.setStatus(a.id, 'interviewed'); Apps.followTomorrow(a.id); K.toast('Marked done — follow up tomorrow at 10'); } }));
    btns.push(K.Button({ label: 'Didn’t happen', size: 'small', onClick: () => reschedule(a) }));
  } else if (d.kind === 'quiet') {
    btns.push(K.Button({ label: 'Follow up tomorrow', size: 'small', variant: 'primary', onClick: () => { Apps.followTomorrow(a.id); K.toast('Reminder set for tomorrow at 10'); } }));
    btns.push(K.Button({ label: 'Not now', size: 'small', onClick: () => Apps.dismissQuiet(a.id) }));
  } else if (d.kind === 'follow') {
    if (a.contact && /\d{7,}/.test(a.contact.replace(/\D/g, ''))) btns.push(K.Button({ label: 'Call', size: 'small', iconName: 'phone', onClick: () => openOut('tel:' + a.contact.replace(/[^\d+]/g, '')) }));
    btns.push(K.Button({ label: 'Done', size: 'small', variant: 'primary', onClick: () => { Apps.followDone(a.id); K.toast('Nice — logged'); } }));
    btns.push(K.Button({ label: 'In 2 days', size: 'small', onClick: () => Apps.later(a.id) }));
  } else if (d.kind === 'hired') {
    btns.push(K.Button({ label: `Withdraw ${d.n}`, size: 'small', variant: 'primary', onClick: () => { const n = Apps.withdrawOthers(a.id); K.toast(`${plural(n, 'application')} withdrawn`, { action: 'Undo', onAction: () => Apps.withdrawn().forEach((x) => Apps.undoWithdraw(x.id)) }); } }));
    btns.push(K.Button({ label: 'Keep them', size: 'small', onClick: () => Apps.later(a.id) }));
  }
  return h('div', { class: `decide ${cls}` },
    h('button', { type: 'button', style: { display: 'block', width: '100%', textAlign: 'left' }, onClick: () => appSheet(a.id) },
      h('div', { class: 'decide__title' }, d.title), h('div', { class: 'decide__body' }, d.body)),
    h('div', { class: 'btn-row' }, ...btns));
}

function cancelFlow(a) {
  const msg = Apps.cancelMessage(a);
  const s = K.openSheet({ title: `Cancel with ${a.company || 'them'}`, content: h('div', { class: 'stack' },
    h('p', { class: 't-subhead c-2 m0' }, 'Let them know — it keeps the door open. Copy this, or call them.'),
    h('div', { class: 'card selectable t-subhead' }, msg),
    K.Button({ label: 'Copy message', iconName: 'copy', block: true, onClick: async () => { try { await navigator.clipboard.writeText(msg); K.toast('Copied'); } catch { K.toast('Couldn’t copy — press and hold the text'); } } }),
    K.Button({ label: 'Remind me to call them', iconName: 'phone', block: true, onClick: () => { Cal.saveKeyDate({ title: `Call ${a.company || 'them'} to cancel the interview`, d: ymd(new Date()), t: '', n: a.contact || '' }); K.toast('Added to Coming up'); } }),
    K.Button({ label: 'Mark as withdrawn', variant: 'primary', block: true, onClick: () => { Apps.setStatus(a.id, 'withdrawn', 'Cancelled interview (pays less)'); s.close(); K.toast('Withdrawn', { action: 'Undo', onAction: () => Apps.undoWithdraw(a.id) }); } })) });
}
function reschedule(a) {
  formSheet({ title: 'New interview time', fields: [{ k: 'd', label: 'Date', type: 'date', value: '', half: true }, { k: 't', label: 'Time', type: 'time', value: a.interviewT || '', half: true }],
    save: 'Reschedule', onSave: (x) => { Apps.scheduleInterview(a.id, x.d, x.t); K.toast('Interview moved'); } });
}

/* ---------- paycheck + week ---------- */
export function paycheckCard() {
  const n = Pay.nextCheck();
  if (!n) {
    return K.Card({ label: 'Next paycheck', iconName: 'dollar', onClick: () => K.go('#/pay') },
      h('div', { class: 't-headline' }, 'Set your payday'), h('div', { class: 't-subhead c-2' }, 'Tell the app when you get paid and it will estimate every check.'));
  }
  return K.Card({ label: 'Next paycheck', iconName: 'dollar', badge: h('span', { class: `prov prov--estimated` }, 'Estimate'), onClick: () => K.go('#/pay') },
    h('div', { class: 'pay__amt amt' }, money(n.full.net)),
    h('div', { class: 'pay__range' }, `${n.days === 0 ? 'Today' : n.days === 1 ? 'Tomorrow' : dayLabel(n.payday, true)} · `, h('span', { class: 'amt' }, `${money(n.low, { cents: false })}–${money(n.high, { cents: false })}`)),
    h('div', { style: { marginTop: '12px' } }, K.Bar({ ratio: n.full.net ? n.sofar.net / n.full.net : 0, color: '#30d158' })),
    h('div', { class: 'row row--between t-footnote c-2', style: { marginTop: '8px' } }, h('span', {}, 'Earned so far ', $(n.sofar.net)), h('span', {}, `${n.hours.hours}h worked${n.hours.planned ? ` · ${n.hours.planned}h to go` : ''}`)));
}

export function weekCard() {
  const w = Shifts.weekTotals();
  return K.Card({ label: 'This week', iconName: 'clock', onClick: () => K.go('#/work/schedule') },
    h('div', { class: 'pay__amt amt' }, money(w.pay)),
    h('div', { class: 'pay__range' }, 'Earned before taxes'),
    h('div', { class: 'row row--between', style: { marginTop: '14px' } }, K.Stat({ value: `${w.h}h`, label: w.overtime ? `${w.overtime}h overtime` : 'Worked' }), K.Stat({ value: String(w.count), label: 'Shifts' }), K.Stat({ value: h('span', { class: 'amt' }, money(w.tips, { cents: false })), label: 'Tips' })));
}
export function weekTiles() {
  const w = Shifts.weekTotals();
  return h('div', { class: 'tiles' },
    K.Tile({ value: `${w.h}h`, label: 'This week', delta: w.overtime ? `${w.overtime}h overtime` : null, deltaClass: 'up' }),
    K.Tile({ value: h('span', { class: 'amt' }, money(w.pay, { cents: false })), label: 'Earned (gross)' }),
    K.Tile({ value: String(w.count), label: w.tips ? `Shifts · ${money(w.tips, { cents: false })} tips` : 'Shifts' }));
}

/* ---------- coming up ---------- */
export function comingUp(limit = 8) {
  const items = [];
  const now = Date.now(), until = new Date(now + 14 * 864e5);
  for (const x of Shifts.scheduled(new Date(now), until).slice(0, 5)) {
    const j = Jobs.find(x.job) || Jobs.primary(), est = Shifts.scheduledHours(x) * Jobs.hourly(j, ymd(x.start));
    items.push({ at: +x.start, el: K.Mini({ top: dayLabel(x.start), topRight: est > 0 ? h('span', { class: 'amt' }, `≈ ${money(est, { cents: false })}`) : null, title: `${timeLabel(x.start)} – ${timeLabel(x.end)}`, sub: `Shift · ${Jobs.name(j)}`, onClick: () => K.go('#/work/schedule') }) });
  }
  for (const { a, at: t } of Apps.upcomingInterviews(21)) {
    const w = Apps.weigh(a);
    items.push({ at: +t, el: K.Mini({ top: dayLabel(t), topRight: h('span', { class: `tag ${tagCls(w.k)}`, style: { margin: 0 } }, Apps.WEIGH_LABEL[w.k]), title: `Interview · ${a.company || a.position}`, sub: a.interviewT ? hmLabel(a.interviewT) : 'Time not set', onClick: () => appSheet(a.id) }) });
  }
  for (const k of Cal.upcomingKeyDates(21)) {
    const d = k.t ? at(parseDay(k.d), k.t) : parseDay(k.d);
    items.push({ at: +d, el: K.Mini({ top: dayLabel(d), title: k.title, sub: k.t ? hmLabel(k.t) : 'All day', onClick: () => keyDateSheet(k) }) });
  }
  const pd = Pay.paydays(1)[0];
  if (pd && +pd < +until) { const n = Pay.nextCheck(); items.push({ at: +pd + 8 * 36e5, el: K.Mini({ top: dayLabel(pd), title: 'Payday', big: n ? h('span', { class: 'amt' }, money(n.full.net, { cents: false })) : null, sub: 'Estimated take-home', onClick: () => K.go('#/pay') }) }); }
  items.sort((a, b) => a.at - b.at);
  return items.slice(0, limit).map((x) => x.el);
}
export const tagCls = (k) => (k === 'go' ? 'tag--go' : k === 'maybe' ? 'tag--go' : k === 'less' ? 'tag--warn' : '');

export function keyDateSheet(k) {
  const isNew = !k;
  k = k || { title: '', d: ymd(new Date()), t: '', l: '', n: '' };
  const links = !isNew ? Cal.links(Cal.keyDateEvent(k)) : null;
  formSheet({
    title: isNew ? 'Add a date' : 'Date',
    fields: [
      { k: 'title', label: 'What', value: k.title, placeholder: 'Orientation, drug test, schedule due…' },
      { k: 'd', label: 'Day', type: 'date', value: k.d, half: true }, { k: 't', label: 'Time (optional)', type: 'time', value: k.t, half: true },
      { k: 'l', label: 'Where (optional)', value: k.l }, { k: 'n', label: 'Notes', type: 'area', value: k.n, rows: 2 },
    ],
    extra: links ? h('div', { class: 'fld' }, h('span', { class: 'fld__label' }, 'Add to your calendar'), calendarRowLocal(links)) : null,
    onSave: (x) => { Cal.saveKeyDate(Object.assign({}, k, x)); K.toast(isNew ? 'Added' : 'Saved'); },
    danger: !isNew ? { label: 'Delete', onClick: async () => { Cal.removeKeyDate(k.id); return true; } } : null,
  });
}
function calendarRowLocal(links) {
  return h('div', { class: 'btn-row' },
    K.Button({ label: 'Apple', size: 'small', onClick: () => openOut(links.apple) }),
    K.Button({ label: 'Google', size: 'small', onClick: () => openOut(links.google) }),
    K.Button({ label: 'Outlook', size: 'small', onClick: () => openOut(links.outlook) }));
}

/* ---------- the screen ---------- */
export function render() {
  const now = new Date(), hr = now.getHours();
  const hi = hr < 5 ? 'Late night' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const decide = decisionCards(), up = comingUp();
  return h('div', { class: 'screen' },
    K.Header({ eyebrow: now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }), title: hi }),
    clockCard(),
    decide.length ? K.Section({ title: decide.length > 1 ? `Needs you · ${decide.length}` : 'Needs you' }, K.Carousel(decide)) : null,
    K.Section({ title: 'Money' }, K.Carousel([paycheckCard(), weekCard()])),
    K.Section({ title: 'Coming up', action: K.SectionAction('Add date', () => keyDateSheet()) },
      up.length ? K.Carousel(up, { size: 'mid' }) : K.Empty({ iconName: 'calendar', title: 'Nothing in the next two weeks', body: 'Shifts, interviews and dates you add show up here.' })));
}

/** Called every second while Today is on screen: update the live numbers without rebuilding anything. */
export function tick(root) {
  const v = Shifts.clock(); if (!v) return;
  const m = root.querySelector('[data-live=money]'), t = root.querySelector('[data-live=time]');
  if (m) m.textContent = money(Shifts.liveEarned(v));
  if (t) t.textContent = `${dur(Shifts.worked(v))} worked${v.brk || v.bs ? ` · ${dur((v.brk || 0) + (v.bs ? Date.now() - v.bs : 0))} break` : ''}`;
}
export { D };
