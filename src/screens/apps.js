/** Applications: the list, each application's Overview / Edit sheet, interviews with prep + calendar, and undo for every withdrawal. */
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { haptic } from '../ui/haptics.js';
import * as K from '../ui/kit.js';
import * as Apps from '../logic/apps.js';
import * as Cal from '../logic/cal.js';
import { formSheet, openOut, avatar } from './shared.js';
import { decisionCard, tagCls } from './today.js';
import { dayLabel, hmLabel, longDate, today, money, plural } from '../core/util.js';

let filter = 'open';
const statusOptions = () => Apps.STATUS.map(([value, label]) => ({ value, label }));

function appRow(a) {
  const w = Apps.weigh(a), at = Apps.interviewAt(a);
  const sub = a.status === 'interview' && at ? `Interview ${dayLabel(at)}${a.interviewT ? ' at ' + hmLabel(a.interviewT) : ''}` : `${Apps.LABEL[a.status]}${a.date ? ' · ' + longDate(a.date) : ''}`;
  return K.Row({ title: a.company || a.position || 'Application', subtitle: [a.position && a.company ? a.position : '', sub].filter(Boolean).join(' · '), iconNode: avatar(a.company || a.position, a.status === 'interview' ? '#0a84ff' : a.status === 'offer' || a.status === 'accepted' ? '#30d158' : '#98989f'), tag: !Apps.isClosed(a) && w.k !== 'ask' ? h('span', { class: `tag ${tagCls(w.k)}` }, Apps.WEIGH_LABEL[w.k]) : null, onClick: () => appSheet(a.id) });
}

export function list() {
  const all = Apps.all(), c = Apps.counts(), withdrawn = Apps.withdrawn();
  const shown = filter === 'interviews' ? all.filter((a) => a.status === 'interview' || a.status === 'interviewed') : filter === 'closed' ? all.filter((a) => Apps.isClosed(a) && a.status !== 'withdrawn') : all.filter((a) => !Apps.isClosed(a));
  const decide = Apps.decisions();
  if (!all.length) return K.Empty({ iconName: 'inbox', title: 'Track where you applied', body: 'Every application, interview and offer in one place — with reminders to follow up.', action: K.Button({ label: 'Add application', variant: 'primary', onClick: () => appForm() }) });
  return h('div', {},
    h('div', { class: 'tiles' }, K.Tile({ value: String(c.open), label: 'Open' }), K.Tile({ value: String(c.interviews), label: 'Interviews' }), K.Tile({ value: String(c.offers), label: 'Offers' })),
    decide.length ? K.Section({ title: 'Needs you' }, K.Carousel(decide.slice(0, 6).map(decisionCard))) : null,
    K.Section({ title: 'Applications' },
      K.Chips(K.Chip({ label: `Open ${c.open}`, pressed: filter === 'open', onClick: () => { filter = 'open'; K.go(location.hash); } }),
        K.Chip({ label: 'Interviews', pressed: filter === 'interviews', onClick: () => { filter = 'interviews'; K.go(location.hash); } }),
        K.Chip({ label: 'Closed', pressed: filter === 'closed', onClick: () => { filter = 'closed'; K.go(location.hash); } })),
      shown.length ? K.List(...shown.map(appRow)) : K.Empty({ title: filter === 'interviews' ? 'No interviews yet' : filter === 'closed' ? 'Nothing closed' : 'No open applications', body: filter === 'open' ? 'Find jobs near you in Find, or add one you applied to.' : null })),
    withdrawn.length ? K.Section({ title: `Withdrawn · ${withdrawn.length}`, footer: 'Lost the new job, or hate it? Bring any of these back.' },
      K.List(...withdrawn.map((a) => K.Row({ title: a.company || a.position, subtitle: `Back to “${Apps.LABEL[Apps.wasStatus(a)]}”`, iconName: 'undo', trailing: K.Button({ label: 'Undo', size: 'small', variant: 'primary', onClick: (e) => { e.stopPropagation(); Apps.undoWithdraw(a.id); haptic('success'); K.toast(`${a.company || 'Application'} is back`); } }), onClick: () => appSheet(a.id) }))),
      withdrawn.length > 1 ? K.Button({ label: `Undo all ${withdrawn.length} withdrawals`, block: true, iconName: 'undo', onClick: () => { withdrawn.forEach((a) => Apps.undoWithdraw(a.id)); K.toast(`${plural(withdrawn.length, 'application')} back`); } }) : null) : null);
}

/* ---------- add / edit ---------- */
export function appForm(a, onDone) {
  const isNew = !a;
  a = a || { status: 'applied', date: today(), method: 'Online' };
  formSheet({
    title: isNew ? 'Add application' : 'Edit application',
    fields: appFields(a),
    save: isNew ? 'Add' : 'Save',
    onSave: (v) => { const s = saveApp(a, v); K.toast(isNew ? 'Added' : 'Saved'); onDone && onDone(s); },
  });
}
function appFields(a) {
  return [
    { k: 'company', label: 'Company', value: a.company, placeholder: 'Where you applied' },
    { k: 'position', label: 'Position', value: a.position, placeholder: 'Cashier, server…' },
    { k: 'status', label: 'Status', type: 'select', value: a.status, options: statusOptions(), half: true },
    { k: 'date', label: 'Applied on', type: 'date', value: a.date, half: true },
    { k: 'interview', label: 'Interview date', type: 'date', value: a.interview, half: true }, { k: 'interviewT', label: 'Time', type: 'time', value: a.interviewT, half: true },
    { k: 'pay', label: 'Pay', value: a.pay, placeholder: '$15–17/hr', half: true, max: 40 },
    { k: 'method', label: 'How', type: 'select', value: a.method || 'Online', options: Apps.METHODS.map((m) => ({ value: m, label: m })), half: true },
    { k: 'address', label: 'Address', value: a.address, placeholder: 'Where the interview is', max: 160 },
    { k: 'contact', label: 'Contact', value: a.contact, placeholder: 'Name, phone or email', max: 120 },
    { k: 'url', label: 'Listing link', value: a.url, placeholder: 'https://', max: 300 },
    { k: 'notes', label: 'Notes', type: 'area', value: a.notes, rows: 3, max: 1500 },
  ];
}
function saveApp(a, v) {
  if (!String(v.company || '').trim() && !String(v.position || '').trim()) throw new Error('Enter the company or position.');
  if (v.url && !/^https:\/\//i.test(v.url)) v.url = /^http:\/\//i.test(v.url) ? v.url.replace(/^http:/i, 'https:') : 'https://' + v.url;
  const n = Object.assign({}, a, v, { payLo: v.pay !== a.pay ? 0 : a.payLo, payHi: v.pay !== a.pay ? 0 : a.payHi });
  if (v.interview && n.status !== 'interview' && !Apps.isClosed(n) && v.interview >= today() && a.status !== 'interviewed') n.status = 'interview';
  if (a.id && a.status !== n.status) { n.log = [...(a.log || []), { at: Date.now(), s: n.status, n: '' }]; if (n.status === 'withdrawn') n.pw = a.status; }
  if (v.interview !== a.interview) n.dk = '';
  return Apps.upsert(n);
}

/* ---------- one application: Overview / Edit ---------- */
export function appSheet(id) {
  let tab = 'overview';
  const s = K.openSheet({ title: 'Application', tall: true, content: h('div') });
  const paint = () => {
    const a = Apps.find(id);
    if (!a) { s.close(); return; }
    s.set(h('div', {},
      h('div', { class: 'profile' }, avatar(a.company || a.position, '#fff', true), h('div', { class: 'grow' },
        h('div', { class: 'profile__name' }, a.company || a.position), h('div', { class: 'profile__sub' }, [a.position && a.company ? a.position : '', Apps.LABEL[a.status]].filter(Boolean).join(' · ')))),
      h('div', { style: { marginTop: '18px' } }, K.Segmented({ options: [{ value: 'overview', label: 'Overview' }, { value: 'edit', label: 'Edit' }], value: tab, onChange: (v) => { tab = v; paint(); } })),
      h('div', { style: { marginTop: '18px' } }, tab === 'edit' ? editForm(a, () => { tab = 'overview'; paint(); }) : overview(a, paint, s))), a.company || 'Application');
  };
  paint();
}

function overview(a, repaint, sheet) {
  const w = Apps.weigh(a), at = Apps.interviewAt(a), hr = Apps.hourlyRange(a);
  const next = Apps.NEXT[a.status] || [];
  const step = (st) => K.Button({ label: Apps.LABEL[st], size: 'small', variant: st === next[0] ? 'primary' : null, onClick: () => {
    if (st === 'interview') return interviewForm(a, repaint);
    Apps.setStatus(a.id, st); haptic('success');
    if (st === 'withdrawn') K.toast('Withdrawn', { action: 'Undo', onAction: () => { Apps.undoWithdraw(a.id); repaint(); } });
    if (st === 'accepted') { sheet.close(); K.go('#/today'); K.toast('Congrats! Add it as your job from Work → Jobs.'); return; }
    repaint();
  } });
  return h('div', {},
    a.status === 'withdrawn' ? h('div', { class: 'decide decide--hired' }, h('div', { class: 'decide__title' }, 'You withdrew this one'), h('div', { class: 'decide__body' }, `Bring it back to “${Apps.LABEL[Apps.wasStatus(a)]}”.`),
      h('div', { class: 'btn-row' }, K.Button({ label: 'Undo withdrawal', variant: 'primary', iconName: 'undo', onClick: () => { Apps.undoWithdraw(a.id); haptic('success'); repaint(); } }))) : null,
    next.length ? K.Section({ title: 'Move to', class: 'section--first' }, h('div', { class: 'chips' }, ...next.map(step))) : null,
    K.Section({ title: 'Pay check' }, h('div', { class: 'card' },
      h('div', { class: 'row row--between' }, h('span', { class: 't-headline' }, Apps.WEIGH_LABEL[w.k]), hr.lo ? h('span', { class: 'amt t-subhead' }, `${money(hr.lo)}${hr.hi > hr.lo ? '–' + money(hr.hi) : ''}/hr`) : null),
      h('div', { class: 't-subhead c-2', style: { marginTop: '4px' } }, w.text, w.cur ? ` You make ${money(w.cur)}/hr now.` : ''))),
    a.status === 'interview' || a.interview ? K.Section({ title: 'Interview' },
      K.List(K.Row({ title: at ? `${dayLabel(at, true)}${a.interviewT ? ' at ' + hmLabel(a.interviewT) : ''}` : 'Not set', subtitle: a.address || 'Add the address in Edit', iconName: 'calendar', onClick: () => interviewForm(a, repaint) })),
      at ? calRow(a, at) : null,
      a.status === 'interview' ? K.List(...Apps.PREP.map(([k, label]) => h('button', { type: 'button', class: `list-row check ${a.prep[k] ? 'is-on' : ''}`, onClick: () => { haptic(); Apps.togglePrep(a.id, k); repaint(); } },
        h('span', { class: 'check__box' }, a.prep[k] ? icon('check', 14) : null), h('div', { class: 'list-row__main' }, h('div', { class: 'list-row__title' }, label))))) : null) : null,
    K.Section({ title: 'Details' }, K.List(
      a.date ? K.Row({ title: 'Applied', value: longDate(a.date) }) : null,
      a.method ? K.Row({ title: 'How', value: a.method }) : null,
      a.contact ? K.Row({ title: a.contact, subtitle: 'Contact', iconName: 'user', onClick: /\d{7,}/.test(a.contact.replace(/\D/g, '')) ? () => openOut('tel:' + a.contact.replace(/[^\d+]/g, '')) : /@/.test(a.contact) ? () => openOut('mailto:' + a.contact.match(/[^\s,]+@[^\s,]+/)[0]) : null }) : null,
      a.address ? K.Row({ title: a.address, subtitle: 'Address', iconName: 'pin', onClick: () => openOut(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.address)}`) }) : null,
      a.url ? K.Row({ title: 'Open listing', iconName: 'link', onClick: () => openOut(a.url) }) : null,
      a.follow ? K.Row({ title: 'Follow up', value: `${dayLabel(new Date(a.follow + 'T12:00'))}${a.followT ? ' ' + hmLabel(a.followT) : ''}` }) : K.Row({ title: 'Remind me to follow up', iconName: 'clock', onClick: () => { Apps.followTomorrow(a.id); K.toast('Tomorrow at 10'); repaint(); } }))),
    a.notes ? K.Section({ title: 'Notes' }, h('div', { class: 'card t-subhead selectable', style: { whiteSpace: 'pre-line' } }, a.notes)) : null,
    a.log.length ? K.Section({ title: 'History' }, K.List(...[...a.log].reverse().slice(0, 8).map((x) => K.Row({ title: Apps.LABEL[x.s], subtitle: [x.n, new Date(x.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })].filter(Boolean).join(' · ') })))) : null);
}
function calRow(a, at) {
  const L = Cal.links({ title: `Interview · ${a.company || a.position}`, start: at, end: new Date(+at + 45 * 6e4), where: a.address, notes: [a.position, a.contact, a.notes].filter(Boolean).join('\n'), alarm: 120 });
  return h('div', { class: 'btn-row' }, K.Button({ label: 'Apple', size: 'small', iconName: 'calendar', onClick: () => openOut(L.apple) }), K.Button({ label: 'Google', size: 'small', onClick: () => openOut(L.google) }), K.Button({ label: 'Outlook', size: 'small', onClick: () => openOut(L.outlook) }));
}
function interviewForm(a, done) {
  formSheet({ title: 'Interview', fields: [{ k: 'd', label: 'Date', type: 'date', value: a.interview, half: true }, { k: 't', label: 'Time', type: 'time', value: a.interviewT, half: true }, { k: 'addr', label: 'Where', value: a.address, max: 160 }],
    save: 'Save interview', onSave: (v) => { Apps.scheduleInterview(a.id, v.d, v.t); if (v.addr !== a.address) Apps.upsert(Object.assign({}, Apps.find(a.id), { address: v.addr })); K.toast('Interview saved — add it to your calendar below'); done && done(); } });
}
function editForm(a, done) {
  const vals = {}, err = h('div', { class: 'err' }), nodes = [];
  let row = null;
  for (const f of appFields(a)) {
    vals[f.k] = f.value ?? '';
    const ctl = f.type === 'select' ? K.Select({ value: vals[f.k], options: f.options, onChange: (v) => { vals[f.k] = v; } }) : f.type === 'area' ? K.TextArea({ value: vals[f.k], rows: 3, onInput: (v) => { vals[f.k] = v; } }) : K.Input({ type: f.type || 'text', value: vals[f.k], placeholder: f.placeholder, maxlength: f.max || 120, onInput: (v) => { vals[f.k] = v; } });
    const fl = K.Field({ label: f.label }, ctl);
    if (f.half) { if (row && row.childNodes.length < 2) { row.append(fl); row = null; } else { row = h('div', { class: 'row' }, fl); nodes.push(row); } } else { row = null; nodes.push(fl); }
  }
  return h('form', { onSubmit: (e) => { e.preventDefault(); try { saveApp(a, vals); haptic('success'); K.toast('Saved'); done(); } catch (x) { err.textContent = x.message; } } },
    ...nodes, err, h('div', { class: 'form-actions' }, K.Button({ label: 'Save changes', variant: 'primary', block: true, type: 'submit' })),
    h('div', { style: { marginTop: '10px' } }, K.Button({ label: 'Delete application', variant: 'danger', block: true, onClick: async () => { if (await K.confirm({ title: 'Delete this application?' })) { Apps.remove(a.id); K.closeAllSheets(); } } })));
}
