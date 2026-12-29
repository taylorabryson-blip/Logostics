/** Work: Jobs · Schedule · Applications · Find, plus each job's profile (Overview / Edit). */
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { haptic } from '../ui/haptics.js';
import * as K from '../ui/kit.js';
import * as D from '../core/data.js';
import * as Jobs from '../logic/jobs.js';
import * as Shifts from '../logic/shifts.js';
import * as Cal from '../logic/cal.js';
import * as Apps from '../logic/apps.js';
import { $, avatar, formSheet, openOut } from './shared.js';
import { money, rate, timeLabel, dayLabel, ymd, monday, addDays, at, parseDay, okTime, hmLabel, r2, txt, today, longDate, num } from '../core/util.js';
import { shiftForm, clockCard } from './today.js';
import * as AppsUI from './apps.js';
import * as Find from './find.js';
import * as Photo from '../logic/photo.js';

const SEGS = [{ value: 'jobs', label: 'Jobs' }, { value: 'schedule', label: 'Schedule' }, { value: 'apps', label: 'Applying' }, { value: 'find', label: 'Find' }];
let weekOffset = 0;

export function render(seg = 'jobs') {
  if (!SEGS.some((s) => s.value === seg)) seg = 'jobs';
  const body = seg === 'schedule' ? schedule() : seg === 'apps' ? AppsUI.list() : seg === 'find' ? Find.render() : jobsList();
  return h('div', { class: 'screen' },
    K.Header({ title: 'Work', trailing: seg === 'jobs' ? K.IconButton({ iconName: 'plus', label: 'Add job', onClick: () => jobForm() }) : seg === 'apps' ? K.IconButton({ iconName: 'plus', label: 'Add application', onClick: () => AppsUI.appForm() }) : null }),
    K.Segmented({ options: SEGS, value: seg, label: 'Work sections', onChange: (v) => K.go('#/work/' + v) }),
    h('div', { style: { marginTop: '20px' } }, body));
}

/* ================= Jobs ================= */
function jobRow(j) {
  const p = Jobs.currentPay(j);
  return K.Row({
    title: Jobs.name(j), subtitle: [j.title, Jobs.tenure(j)].filter(Boolean).join(' · '),
    iconNode: avatar(Jobs.name(j), j.color), value: p ? h('span', { class: 'amt' }, rate(p, j.type)) : null,
    onClick: () => K.go('#/work/job/' + encodeURIComponent(j.id)),
  });
}
function jobsList() {
  const act = Jobs.active(), past = Jobs.past(), recent = Shifts.list().slice(0, 6);
  if (!act.length && !past.length) {
    return K.Empty({ iconName: 'briefcase', title: 'Add where you work', body: 'Your job, pay and address. Then clock in, track hours and see each paycheck coming.', action: K.Button({ label: 'Add your job', variant: 'primary', onClick: () => jobForm() }) });
  }
  return h('div', {},
    K.Section({ title: 'Current', class: 'section--first' }, act.length ? K.List(...act.map(jobRow)) : K.Empty({ title: 'Not working right now', body: 'Your past jobs are below. Find your next one in Find.' })),
    K.Section({ title: 'Recent shifts', action: K.SectionAction('Log shift', () => shiftForm()) },
      recent.length ? K.Carousel(recent.map(shiftMini), { size: 'mid' }) : K.Empty({ iconName: 'clock', title: 'No shifts yet', body: 'Clock in on Today, or log one here.' })),
    past.length ? K.Section({ title: 'Past jobs' }, K.List(...past.map(jobRow))) : null);
}
export function shiftMini(s) {
  const j = Jobs.find(s.job);
  return K.Mini({ top: dayLabel(s.s), topRight: `${s.h}h`, big: h('span', { class: 'amt' }, money(s.pay + (s.tips || 0))), sub: `${timeLabel(s.s)} – ${timeLabel(s.e)} · ${Jobs.name(j)}`, onClick: () => shiftForm(s) });
}
export function shiftRow(s) {
  const j = Jobs.find(s.job);
  return K.Row({
    title: `${dayLabel(s.s)} · ${timeLabel(s.s)} – ${timeLabel(s.e)}`,
    subtitle: `${Jobs.name(j)} · ${s.h}h${s.brk ? ` · ${s.brk}m break` : ''}${s.tips ? ` · ${money(s.tips)} tips` : ''}`,
    value: h('span', { class: 'amt' }, money(s.pay)), onClick: () => shiftForm(s),
  });
}

/* ---------- add / edit a job ---------- */
export function jobForm(j) {
  const isNew = !j;
  j = j || { type: 'hourly', color: Jobs.COLORS[Jobs.all().length % Jobs.COLORS.length], start: today() };
  formSheet({
    title: isNew ? 'Add a job' : 'Edit job',
    fields: jobFields(j),
    save: isNew ? 'Add job' : 'Save',
    onSave: (v) => { const saved = saveJob(j, v); if (isNew) { K.toast('Job added'); K.go('#/work/job/' + encodeURIComponent(saved.id)); } },
  });
}
function jobFields(j) {
  return [
    { k: 'employer', label: 'Where', value: j.employer, placeholder: 'Company or store' },
    { k: 'title', label: 'Your role', value: j.title, placeholder: 'Cashier, line cook…' },
    { k: 'startPay', label: j.raises && j.raises.length ? 'Starting pay' : 'Pay', type: 'number', value: j.startPay || '', placeholder: '15.00', half: true },
    { k: 'type', label: 'Paid', type: 'select', value: j.type, half: true, options: [{ value: 'hourly', label: 'By the hour' }, { value: 'salary', label: 'Yearly salary' }] },
    { k: 'addr', label: 'Address', value: j.addr, placeholder: 'Street, city, state', max: 160, hint: 'Required — use “Find address” on the job page to look it up.' },
    { k: 'phone', label: 'Phone', type: 'tel', value: j.phone, placeholder: '(555) 555-5555', half: true, inputmode: 'tel', max: 30 },
    { k: 'hrs', label: 'Usual hours / week', type: 'number', value: j.hrs || '', placeholder: '25', half: true, inputmode: 'numeric' },
    { k: 'start', label: 'Started', type: 'date', value: j.start, half: true }, { k: 'end', label: 'Ended (if you left)', type: 'date', value: j.end, half: true },
    { k: 'web', label: 'Website (optional)', value: j.web, placeholder: 'https://', max: 200 },
    { k: 'duties', label: 'What you do (for your resume)', type: 'area', value: j.duties, placeholder: 'One thing per line', rows: 3, max: 900 },
  ];
}
function saveJob(j, v) {
  if (!txt(v.employer) && !txt(v.title)) throw new Error('Enter where you work.');
  if (!txt(v.addr, 160)) throw new Error('Add the address (you can look it up on the job page).');
  if (v.end && v.start && v.end < v.start) throw new Error('The end date is before the start date.');
  const web = txt(v.web, 200); if (web && !/^https:\/\/[^\s]+\.[^\s]+/i.test(web.startsWith('http') ? web : 'https://' + web)) throw new Error('That website doesn’t look right.');
  const pay = num(v.startPay, 0, 1e7, 0);
  const old = j.id ? Jobs.find(j.id) : null;
  const saved = Jobs.upsert(Object.assign({}, j, {
    employer: v.employer, title: v.title, startPay: pay, type: v.type, addr: v.addr, phone: v.phone, phoneBad: old && old.phone === v.phone ? j.phoneBad : false,
    hrs: Number(v.hrs) || 0, start: v.start, end: v.end, web: web && !web.startsWith('http') ? 'https://' + web : web, duties: v.duties,
    lat: old && old.addr === v.addr ? j.lat : null, lng: old && old.addr === v.addr ? j.lng : null,
  }));
  if (old && old.startPay !== pay) Shifts.reprice(saved.id);
  return saved;
}

/* ---------- job profile: Overview / Edit ---------- */
let profileTab = 'overview';
export function profile(id) {
  const j = Jobs.find(id);
  if (!j) return h('div', { class: 'screen' }, K.Header({ title: 'Job', back: { label: 'Work', onClick: () => K.go('#/work/jobs') } }), K.Empty({ title: 'This job was removed' }));
  return h('div', { class: 'screen' },
    K.Header({ title: '', back: { label: 'Work', onClick: () => K.go('#/work/jobs') } }),
    h('div', { class: 'profile' }, avatar(Jobs.name(j), j.color, true), h('div', { class: 'grow' },
      h('div', { class: 'profile__name' }, Jobs.name(j)),
      h('div', { class: 'profile__sub' }, [j.title, Jobs.isActive(j) ? Jobs.tenure(j) : `Left ${longDate(j.end)}`, j.hrs ? `${j.hrs}h/wk` : ''].filter(Boolean).join(' · ')))),
    h('div', { style: { marginTop: '20px' } }, K.Segmented({ options: [{ value: 'overview', label: 'Overview' }, { value: 'edit', label: 'Edit' }], value: profileTab, onChange: (v) => { profileTab = v; K.go(location.hash); } })),
    h('div', { style: { marginTop: '20px' } }, profileTab === 'edit' ? editTab(j) : overview(j)));
}

function overview(j) {
  const tel = Jobs.telHref(j.phone), pay = Jobs.currentPay(j), st = Jobs.steps(j);
  const mine = Shifts.list().filter((s) => s.job === j.id);
  const wk = mine.filter((s) => s.s >= +monday(new Date())), hrsWk = r2(wk.reduce((a, s) => a + s.h, 0));
  const tot = r2(mine.reduce((a, s) => a + s.h, 0)), earned = r2(mine.reduce((a, s) => a + s.pay + (s.tips || 0), 0));
  return h('div', {},
    h('div', { class: 'quick' },
      h('button', { class: 'quick__btn', type: 'button', disabled: !tel || j.phoneBad ? true : null, onClick: () => { haptic(); openOut(tel); } }, icon('phone', 20), j.phoneBad ? 'Number off' : 'Call'),
      h('button', { class: 'quick__btn', type: 'button', disabled: !j.addr ? true : null, onClick: () => mapsSheet(j) }, icon('pin', 20), 'Directions'),
      h('button', { class: 'quick__btn', type: 'button', disabled: Jobs.isActive(j) && !Shifts.clock() ? null : true, onClick: () => { Shifts.clockIn(j.id); haptic('success'); K.toast('Clocked in'); K.go('#/today'); } }, icon('play', 20), Shifts.clock() ? 'On the clock' : 'Clock in')),
    K.Section({ title: 'Contact' }, K.List(
      K.Row({ title: j.addr || 'No address yet', subtitle: j.addr ? 'Address' : 'Required — tap to look it up', iconName: 'pin', onClick: () => (j.addr ? mapsSheet(j) : findAddress(j)) }),
      K.Row({ title: j.phone || 'No phone number', subtitle: j.phoneBad ? 'Marked as not working' : 'Phone', iconName: 'phone', tag: j.phoneBad ? h('span', { class: 'tag tag--bad' }, 'Doesn’t work') : null, onClick: () => phoneSheet(j) }),
      j.web ? K.Row({ title: j.web.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40), subtitle: 'Website', iconName: 'globe', onClick: () => openOut(j.web) }) : null)),
    K.Section({ title: 'Pay', action: K.SectionAction('Add raise', () => raiseForm(j)) },
      h('div', { class: 'tiles' },
        K.Tile({ value: h('span', { class: 'amt' }, pay ? rate(pay, j.type).replace('/hr', '') : '—'), label: j.type === 'salary' ? 'Salary' : 'Per hour' }),
        K.Tile({ value: `${hrsWk}h`, label: 'This week' }),
        K.Tile({ value: h('span', { class: 'amt' }, money(earned, { cents: false })), label: `${tot}h all time` })),
      st.length > 1 ? K.Carousel([...st].reverse().map((s) => K.Mini({ top: s.start ? 'Started at' : (s.d ? longDate(s.d).replace(/, \d{4}$/, '') : 'Raise'), topRight: s.pct ? h('span', { class: 'tag tag--go', style: { margin: 0 } }, `+${s.pct.toFixed(1)}%`) : null, big: h('span', { class: 'amt' }, rate(s.pay, j.type)), sub: s.note || (s.start && s.d ? longDate(s.d) : ' '), onClick: s.start ? null : () => raiseForm(j, s) })), { size: 'small' }) : null),
    K.Section({ title: 'Shifts here', action: K.SectionAction('Log shift', () => shiftForm(null, { job: j.id, start: at(new Date(), '09:00'), end: at(new Date(), '17:00') })) },
      mine.length ? K.Carousel(mine.slice(0, 12).map(shiftMini), { size: 'mid' }) : K.Empty({ iconName: 'clock', title: 'No shifts logged here yet' })),
    j.duties ? K.Section({ title: 'What you do' }, h('div', { class: 'card t-subhead selectable', style: { whiteSpace: 'pre-line' } }, j.duties)) : null);

}
function shiftRowLite(s) { return K.Row({ title: `${dayLabel(s.s)} · ${timeLabel(s.s)} – ${timeLabel(s.e)}`, subtitle: `${s.h}h${s.tips ? ` · ${money(s.tips)} tips` : ''}`, value: h('span', { class: 'amt' }, money(s.pay)), onClick: () => shiftForm(s) }); }

function editTab(j) {
  const vals = {};
  const fields = jobFields(j);
  const nodes = [];
  let row = null;
  for (const f of fields) {
    vals[f.k] = f.value ?? '';
    const ctl = f.type === 'select' ? K.Select({ value: vals[f.k], options: f.options, onChange: (v) => { vals[f.k] = v; } })
      : f.type === 'area' ? K.TextArea({ value: vals[f.k], placeholder: f.placeholder, rows: 4, onInput: (v) => { vals[f.k] = v; } })
        : K.Input({ type: f.type || 'text', value: vals[f.k], placeholder: f.placeholder, inputmode: f.inputmode || (f.type === 'number' ? 'decimal' : null), step: f.type === 'number' ? 'any' : null, maxlength: f.max || 120, onInput: (v) => { vals[f.k] = v; } });
    const fl = K.Field({ label: f.label, hint: f.k === 'addr' ? null : f.hint }, ctl);
    if (f.k === 'addr') fl.append(h('div', { style: { marginTop: '8px' } }, K.Button({ label: 'Find address', size: 'small', iconName: 'search', onClick: () => findAddress(Object.assign({}, j, vals), (addr, ll) => { vals.addr = addr; ctl.value = addr; Object.assign(j, ll); }) })));
    if (f.half) { if (row && row.childNodes.length < 2) { row.append(fl); row = null; } else { row = h('div', { class: 'row' }, fl); nodes.push(row); } } else { row = null; nodes.push(fl); }
  }
  const err = h('div', { class: 'err', role: 'alert' });
  return h('form', { onSubmit: (e) => { e.preventDefault(); try { saveJob(j, vals); haptic('success'); K.toast('Saved'); profileTab = 'overview'; K.go(location.hash); } catch (x) { err.textContent = x.message; } } },
    ...nodes, err,
    h('div', { class: 'form-actions' }, K.Button({ label: 'Save changes', variant: 'primary', block: true, type: 'submit' })),
    K.Section({ title: 'More' }, K.List(
      Jobs.isActive(j) && Jobs.active().length > 1 ? K.Row({ title: 'Make this my main job', iconName: 'star', onClick: () => { Jobs.setPrimary(j.id); K.toast('Main job set'); } }) : null,
      Jobs.isActive(j) ? K.Row({ title: 'I left this job', iconName: 'out', onClick: () => formSheet({ title: 'Last day', fields: [{ k: 'end', label: 'Last day', type: 'date', value: today() }], save: 'Mark as left', onSave: (v) => { if (!v.end) throw new Error('Pick the day.'); Jobs.upsert(Object.assign({}, Jobs.find(j.id), { end: v.end })); K.toast('Moved to past jobs'); } }) }) : K.Row({ title: 'I work here again', iconName: 'undo', onClick: () => { Jobs.upsert(Object.assign({}, Jobs.find(j.id), { end: '' })); K.toast('Back in current jobs'); } }),
      K.Row({ title: 'Delete job', iconName: 'trash', danger: true, onClick: async () => { if (await K.confirm({ title: `Delete ${Jobs.name(j)}?`, message: 'Its shifts stay in your history.' })) { Jobs.remove(j.id); profileTab = 'overview'; K.go('#/work/jobs'); } } }))));
}

function raiseForm(j, r) {
  formSheet({
    title: r ? 'Edit raise' : 'New pay', fields: [
      { k: 'pay', label: j.type === 'salary' ? 'New salary' : 'New hourly pay', type: 'number', value: r ? r.pay : '', placeholder: String(Jobs.currentPay(j) || '') },
      { k: 'd', label: 'Starting', type: 'date', value: r ? r.d : today() }, { k: 'note', label: 'Note (optional)', value: r ? r.note : '', placeholder: 'Review, promotion…' }],
    onSave: (v) => { if (r) Jobs.removeRaise(j.id, r.id); Jobs.addRaise(j.id, { pay: Number(v.pay), d: v.d, note: v.note }); Shifts.reprice(j.id); K.toast('Pay updated'); },
    danger: r ? { label: 'Delete raise', onClick: async () => { Jobs.removeRaise(j.id, r.id); Shifts.reprice(j.id); return true; } } : null,
  });
}
function mapsSheet(j) {
  const s = K.openSheet({ title: 'Directions', content: h('div', { class: 'stack' },
    h('p', { class: 't-subhead c-2 m0 selectable' }, j.addr),
    K.Button({ label: 'Apple Maps', block: true, iconName: 'pin', onClick: () => { openOut(Jobs.mapsApple(j)); s.close(); } }),
    K.Button({ label: 'Google Maps', block: true, iconName: 'pin', onClick: () => { openOut(Jobs.mapsGoogle(j)); s.close(); } }),
    K.Button({ label: 'Copy address', block: true, iconName: 'copy', onClick: async () => { try { await navigator.clipboard.writeText(j.addr); K.toast('Copied'); } catch { K.toast('Couldn’t copy'); } } })) });
}
function phoneSheet(j) {
  const tel = Jobs.telHref(j.phone);
  const s = K.openSheet({ title: j.phone || 'Phone', content: h('div', { class: 'stack' },
    tel && !j.phoneBad ? K.Button({ label: 'Call', variant: 'primary', block: true, iconName: 'phone', onClick: () => openOut(tel) }) : null,
    j.phone ? K.Button({ label: j.phoneBad ? 'The number works again' : 'This number doesn’t work', block: true, onClick: () => { Jobs.upsert(Object.assign({}, j, { phoneBad: !j.phoneBad })); s.close(); K.toast(j.phoneBad ? 'Marked as working' : 'Marked — call the store another way'); } }) : null,
    j.phoneBad || !j.phone ? K.Button({ label: 'Look it up on Google Maps', block: true, iconName: 'search', onClick: () => openOut(Jobs.mapsGoogle(j)) }) : null,
    K.Button({ label: j.phone ? 'Change number' : 'Add number', block: true, onClick: () => { s.close(); formSheet({ title: 'Phone', fields: [{ k: 'phone', label: 'Phone', type: 'tel', value: j.phone, inputmode: 'tel', max: 30 }], onSave: (v) => { Jobs.upsert(Object.assign({}, j, { phone: v.phone, phoneBad: false })); } }); } })) });
}

/** Address lookup with OpenStreetMap (free, no key). Pick one of the matches. */
export function findAddress(j, onPick) {
  const q0 = [j.employer, (D.pref('work', {}).profile || {}).loc].filter(Boolean).join(' ');
  const input = K.Input({ value: q0, placeholder: 'Store name and city' });
  const out = h('div', { style: { marginTop: '12px' } });
  const run = async () => {
    const q = txt(input.value, 120); if (q.length < 3) return;
    out.replaceChildren(h('p', { class: 't-subhead c-2' }, 'Looking…'));
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&countrycodes=us&q=${encodeURIComponent(q)}`, { headers: { accept: 'application/json' } });
      const L = r.ok ? await r.json() : [];
      if (!Array.isArray(L) || !L.length) { out.replaceChildren(h('p', { class: 't-subhead c-2' }, 'No matches. Try adding the city, or the street.'), K.Button({ label: 'Search Google Maps', size: 'small', onClick: () => openOut(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`) })); return; }
      out.replaceChildren(K.List(...L.map((x) => {
        const a = x.address || {}, line = [[a.house_number, a.road].filter(Boolean).join(' '), a.city || a.town || a.village || a.hamlet, [a.state, a.postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ') || txt(x.display_name, 160);
        return K.Row({ title: txt(x.name || line, 80), subtitle: line, iconName: 'pin', onClick: () => {
          const ll = { lat: Number(x.lat), lng: Number(x.lon) };
          if (onPick) onPick(line, ll); else Jobs.upsert(Object.assign({}, Jobs.find(j.id) || j, { addr: line }, ll));
          s.close(); K.toast('Address set');
        } });
      })));
    } catch { out.replaceChildren(h('p', { class: 't-subhead c-2' }, 'Couldn’t search right now. Type the address in instead.')); }
  };
  const s = K.openSheet({ title: 'Find address', content: h('form', { onSubmit: (e) => { e.preventDefault(); run(); } }, input, h('div', { style: { marginTop: '10px' } }, K.Button({ label: 'Search', variant: 'primary', block: true, type: 'submit' })), out, h('p', { class: 't-caption c-3', style: { marginTop: '12px' } }, 'Address search © OpenStreetMap contributors')) });
  if (q0.length >= 3) run();
}

/* ================= Schedule ================= */
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
function schedule() {
  const m = addDays(monday(new Date()), weekOffset * 7), slots = Shifts.weekSlots(m), own = Shifts.weekIsOwn(m);
  const logged = Shifts.inRange(m, addDays(m, 7));
  const jobs = Jobs.active();
  const totalH = r2(slots.reduce((a, x) => { const s = at(new Date(), x.s), e = at(new Date(), x.e); return a + Math.max(0, ((+e <= +s ? +e + 864e5 : +e) - s) / 36e5 - (x.b || 0) / 60); }, 0));
  const estPay = r2(slots.reduce((a, x) => { const j = Jobs.find(x.j) || Jobs.primary(); const s = at(new Date(), x.s), e = at(new Date(), x.e); return a + Math.max(0, ((+e <= +s ? +e + 864e5 : +e) - s) / 36e5 - (x.b || 0) / 60) * Jobs.hourly(j); }, 0));
  const label = weekOffset === 0 ? 'This week' : weekOffset === 1 ? 'Next week' : weekOffset === -1 ? 'Last week' : `Week of ${m.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  const strip = h('div', { class: 'week' }, ...DOW.map((d, i) => {
    const day = addDays(m, i), isT = ymd(day) === today();
    const ss = slots.filter((x) => x.d === i), lg = logged.filter((x) => ymd(x.s) === ymd(day));
    return h('button', { type: 'button', class: `week__day ${isT ? 'is-today' : ''}`, 'aria-label': `${d} ${day.getDate()}`, onClick: () => (ss.length ? slotForm(m, ss[0], false) : slotForm(m, { d: i, s: (slots[0] || {}).s || '09:00', e: (slots[0] || {}).e || '17:00', b: (slots[0] || {}).b || 0 }, true)) },
      h('span', { class: 'week__dow' }, d), h('span', { class: 'week__num' }, String(day.getDate())),
      ...lg.map((x) => h('span', { class: 'week__slot week__slot--done' }, `${x.h}h`)),
      ...(lg.length ? [] : ss.map((x) => h('span', { class: 'week__slot' }, hmLabel(x.s).replace(/ ?[AP]M/, (s) => s.trim()[0].toLowerCase())))));
  }));
  return h('div', {},
    h('div', { class: 'row row--between' },
      K.IconButton({ iconName: 'chevronLeft', label: 'Previous week', onClick: () => { weekOffset--; K.go(location.hash); } }),
      h('div', { class: 'center' }, h('div', { class: 't-headline' }, label), h('div', { class: 't-footnote c-2' }, `${totalH}h scheduled · `, h('span', { class: 'amt' }, `≈ ${money(estPay, { cents: false })}`))),
      K.IconButton({ iconName: 'chevronRight', label: 'Next week', onClick: () => { weekOffset++; K.go(location.hash); } })),
    h('div', { style: { marginTop: '14px' } }, strip),
    !jobs.length ? K.Empty({ title: 'Add a job first', action: K.Button({ label: 'Add job', variant: 'primary', onClick: () => jobForm() }) }) :
      K.Section({ title: 'This week’s shifts', action: K.SectionAction('Add', () => slotForm(m, { d: Math.max(0, (new Date().getDay() + 6) % 7), s: '09:00', e: '17:00', b: 0 }, true)) },
        !slots.length ? h('p', { class: 't-subhead c-2 m0' }, 'Tap a day to add your hours.') : h('p', { class: 't-footnote c-3 m0' }, 'Tap a day to change or remove its shift.'),
        K.Button({ label: 'Read a photo of my schedule', variant: 'primary', block: true, iconName: 'camera', onClick: () => pickPhoto(m) }),
        h('div', { class: 'btn-row' },
          K.Button({ label: 'Copy last week', size: 'small', iconName: 'copy', onClick: () => { const prev = Shifts.weekSlots(addDays(m, -7)); if (!prev.length) return K.toast('Last week is empty'); Shifts.setWeek(m, prev); K.toast('Copied'); } }),
          slots.length ? K.Button({ label: 'Add to calendar', size: 'small', iconName: 'calendar', onClick: () => weekToCalendar(m, slots) }) : null)),
    K.Section({ title: 'Every week' }, K.List(
      K.Row({ title: 'Use this as my usual week', subtitle: 'Weeks you haven’t set fill in with these shifts.', trailing: K.Switch({ checked: Shifts.repeatSlots().length > 0 && D.pref('schedule', {}).use !== false, label: 'Usual week', onChange: (on) => { if (on) Shifts.setRepeat(slots.length ? slots : Shifts.repeatSlots(), true); else Shifts.setRepeat(Shifts.repeatSlots(), false); K.toast(on ? 'Saved as your usual week' : 'Usual week off'); } }) }),
      own && Shifts.repeatSlots().length ? K.Row({ title: 'Reset this week to usual', iconName: 'undo', onClick: () => { const S = D.pref('schedule', {}); const w = Object.assign({}, S.weeks); delete w[ymd(m)]; D.setPref('schedule', Object.assign({}, S, { weeks: w })); } }) : null)));
}

/* ---------- schedule from a photo ---------- */
function pickPhoto(m) {
  const inp = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
  inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; inp.remove(); if (f) readPhoto(m, f); });
  document.body.append(inp); inp.click();
}
function readPhoto(m, file) {
  const status = h('p', { class: 't-subhead c-2 center', style: { margin: '24px 0' } }, 'Opening the photo…');
  const s = K.openSheet({ title: 'Reading your schedule', content: h('div', {}, status, h('p', { class: 't-footnote c-3 center' }, 'The first time, AI reading asks you to sign in to Puter (free). If you skip that, the photo’s text is read instead.')) });
  Photo.readSchedule(file, m, { status: (t) => { status.textContent = t; } })
    .then((r) => review(m, r.list, s, r.how))
    .catch((e) => s.set(h('div', { class: 'stack' }, h('p', { class: 't-subhead m0' }, e.message), K.Button({ label: 'Pick another photo', variant: 'primary', block: true, onClick: () => { s.close(); pickPhoto(m); } }), K.Button({ label: 'Type it in instead', block: true, onClick: () => s.close() }))));
}
function review(m, list, s, how) {
  const jobs = Jobs.active();
  let job = (Jobs.primary() || {}).id || '', L = list.map((x) => Object.assign({}, x));
  const paint = () => {
    if (!L.length) {
      s.set(h('div', { class: 'stack' }, h('p', { class: 't-subhead m0' }, 'No shifts found on that photo. Make sure the days and times are in the picture, or try a screenshot.'), K.Button({ label: 'Pick another photo', variant: 'primary', block: true, onClick: () => { s.close(); pickPhoto(m); } })), 'Nothing found');
      return;
    }
    const total = L.reduce((a, x) => { const st = at(new Date(), x.s), e = at(new Date(), x.e); return a + Math.max(0, ((+e <= +st ? +e + 864e5 : +e) - st) / 36e5 - (x.b || 0) / 60); }, 0);
    s.set(h('div', {},
      h('p', { class: 't-subhead c-2', style: { margin: '0 0 14px' } }, `Found ${L.length} shift${L.length === 1 ? '' : 's'} · ${r2(total)}h for the week of ${m.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}. Check them, then save.`),
      K.List(...L.map((x, i) => K.Row({ title: `${DOW[x.d]} ${addDays(m, x.d).getDate()} · ${hmLabel(x.s)} – ${hmLabel(x.e)}`, subtitle: x.b ? `${x.b}m break` : null,
        trailing: K.Button({ label: 'Remove', size: 'small', onClick: (e) => { e.stopPropagation(); L.splice(i, 1); paint(); } }),
        onClick: () => formSheet({ title: 'Fix this shift', fields: [{ k: 'd', label: 'Day', type: 'select', value: String(x.d), options: DOW.map((d, j) => ({ value: String(j), label: d })) }, { k: 's', label: 'Start', type: 'time', value: x.s, half: true }, { k: 'e', label: 'End', type: 'time', value: x.e, half: true }, { k: 'b', label: 'Break (min)', type: 'number', value: x.b || '' }],
          onSave: (v) => { if (!okTime(v.s) || !okTime(v.e)) throw new Error('Pick both times.'); L[i] = { d: Number(v.d), s: v.s, e: v.e, b: Number(v.b) || 0 }; paint(); } }) }))),
      jobs.length > 1 ? K.Field({ label: 'Job' }, K.Select({ value: job, options: jobs.map((j) => ({ value: j.id, label: Jobs.name(j) })), onChange: (v) => { job = v; } })) : null,
      h('div', { class: 'btn-row', style: { marginTop: '18px' } },
        K.Button({ label: 'Replace this week', variant: 'primary', onClick: () => { Shifts.setWeek(m, L.map((x) => Object.assign({ j: job }, x))); s.close(); K.toast(`Saved ${L.length} shifts`); } }),
        K.Button({ label: 'Add to week', onClick: () => { const have = Shifts.weekSlots(m), sig = (x) => `${x.d}|${x.s}|${x.e}`, seen = new Set(have.map(sig)); Shifts.setWeek(m, [...have, ...L.filter((x) => !seen.has(sig(x))).map((x) => Object.assign({ j: job }, x))]); s.close(); K.toast('Added to your week'); } })),
      h('p', { class: 't-caption c-3', style: { marginTop: '12px' } }, how === 'ai' ? 'Read with AI.' : 'Read from the text on the photo.')), 'Check your shifts');
  };
  paint();
}

function slotForm(m, x, isNew) {
  const jobs = Jobs.active();
  formSheet({
    title: isNew ? 'Add to schedule' : 'Scheduled shift',
    fields: [
      { k: 'd', label: 'Day', type: 'select', value: String(x.d), options: DOW.map((d, i) => ({ value: String(i), label: `${addDays(m, i).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}` })) },
      jobs.length > 1 ? { k: 'j', label: 'Job', type: 'select', value: x.j || (Jobs.primary() || {}).id, options: jobs.map((j) => ({ value: j.id, label: Jobs.name(j) })) } : { type: 'heading', label: '' },
      { k: 's', label: 'Start', type: 'time', value: x.s, half: true }, { k: 'e', label: 'End', type: 'time', value: x.e, half: true },
      { k: 'b', label: 'Unpaid break (min)', type: 'number', value: x.b || '', placeholder: '0', inputmode: 'numeric' },
    ],
    save: isNew ? 'Add shift' : 'Save',
    onSave: (v) => {
      if (!okTime(v.s) || !okTime(v.e)) throw new Error('Pick a start and end time.');
      const slots = Shifts.weekSlots(m).filter((y) => isNew || !(y.d === x.d && y.s === x.s && y.e === x.e));
      slots.push({ d: Number(v.d), s: v.s, e: v.e, b: Number(v.b) || 0, j: v.j || (jobs[0] || {}).id });
      Shifts.setWeek(m, slots);
      K.toast(isNew ? 'Added to your schedule' : 'Saved');
    },
    extra: !isNew ? h('div', { class: 'fld' }, h('span', { class: 'fld__label' }, 'Add to your calendar'), calendarFor(m, x)) : null,
    danger: !isNew ? { label: 'Remove from schedule', onClick: async () => { Shifts.setWeek(m, Shifts.weekSlots(m).filter((y) => !(y.d === x.d && y.s === x.s && y.e === x.e))); return true; } } : null,
  });
}
function slotEvent(m, x) {
  const day = addDays(m, x.d), s = at(day, x.s); let e = at(day, x.e); if (+e <= +s) e = new Date(+e + 864e5);
  const j = Jobs.find(x.j) || Jobs.primary();
  return { title: `Work · ${Jobs.name(j)}`, start: s, end: e, where: j ? j.addr : '', alarm: 60 };
}
function calendarFor(m, x) {
  const L = Cal.links(slotEvent(m, x));
  return h('div', { class: 'btn-row' }, K.Button({ label: 'Apple', size: 'small', onClick: () => openOut(L.apple) }), K.Button({ label: 'Google', size: 'small', onClick: () => openOut(L.google) }), K.Button({ label: 'Outlook', size: 'small', onClick: () => openOut(L.outlook) }));
}
function weekToCalendar(m, slots) {
  /* Apple Calendar can take the whole week in one file; Google/Outlook take one event per link */
  const evs = slots.slice(0, 20).map((x) => slotEvent(m, x));
  const z = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const payload = { ev: evs.map((e) => ({ t: e.title, s: z(e.start), e: z(e.end), l: e.where || '', a: 60 })) };
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const apple = Cal.links(evs[0]).apple.replace(/\?e=.*/, '?e=' + b64);
  const s = K.openSheet({ title: 'Add this week to your calendar', content: h('div', { class: 'stack' },
    K.Button({ label: `Apple Calendar — all ${evs.length}`, variant: 'primary', block: true, iconName: 'calendar', onClick: () => { openOut(apple); s.close(); } }),
    h('p', { class: 't-footnote c-2 m0' }, 'Google and Outlook add one shift at a time:'),
    K.List(...evs.map((e) => { const L = Cal.links(e); return K.Row({ title: `${dayLabel(e.start)} · ${timeLabel(e.start)} – ${timeLabel(e.end)}`, trailing: h('div', { class: 'row', style: { gap: '6px' } }, K.Button({ label: 'Google', size: 'small', onClick: () => openOut(L.google) }), K.Button({ label: 'Outlook', size: 'small', onClick: () => openOut(L.outlook) })) }); }))) });
}

export const resetWeek = () => { weekOffset = 0; };
export { clockCard };
