/** You: resume builder, account and sync. */
import { h } from '../ui/dom.js';
import { haptic, setHapticsEnabled, hapticsEnabled } from '../ui/haptics.js';
import * as K from '../ui/kit.js';
import * as D from '../core/data.js';
import * as auth from '../core/auth.js';
import * as Resume from '../logic/resume.js';
import { formSheet, avatar } from './shared.js';
import { VERSION } from '../app/version.js';

function syncLine() {
  const s = D.syncState();
  const map = { ok: ['ok', 'Synced'], syncing: ['busy', 'Syncing…'], restoring: ['busy', 'Downloading your data…'], offline: ['bad', 'Offline — changes are saved here and sent later'], auth: ['bad', 'Sign in again to sync'], error: ['bad', s.message || 'Sync problem — retrying'], idle: ['', 'Waiting'] };
  const [c, t] = map[s.status] || map.idle;
  return h('span', {}, h('i', { class: `sync-dot ${c ? 'sync-dot--' + c : ''}` }), t);
}

export function render() {
  const me = auth.current() || {}, R = Resume.get();
  const name = R.name || me.username || 'You';
  return h('div', { class: 'screen' },
    K.Header({ title: 'You' }),
    h('div', { class: 'profile' }, avatar(name, '#fff', true), h('div', { class: 'grow' }, h('div', { class: 'profile__name' }, name), h('div', { class: 'profile__sub' }, '@' + (me.username || '')))),
    K.Section({ title: 'Resume' }, K.List(
      K.Row({ title: 'Resume builder', subtitle: Resume.hasContent() ? `${R.exp.length} jobs · ${R.skills.length} skills` : 'Built from your jobs — print or save as PDF', iconName: 'doc', onClick: () => K.go('#/you/resume') }))),
    K.Section({ title: 'Account' }, K.List(
      K.Row({ title: 'Sync', subtitle: syncLine(), iconName: 'rotate', onClick: () => { D.sync(); K.toast('Syncing…'); } }),
      K.Row({ title: 'Haptics', trailing: K.Switch({ checked: hapticsEnabled(), label: 'Haptics', onChange: (v) => setHapticsEnabled(v) }) }),
      K.Row({ title: 'Sign out', iconName: 'out', danger: true, onClick: async () => { if (await K.confirm({ title: 'Sign out?', message: 'Your data stays in your account.', ok: 'Sign out' })) { await auth.signOut(); D.unload(); location.hash = '#/'; location.reload(); } } }))),
    h('p', { class: 't-caption c-3 center', style: { marginTop: '28px' } }, `Logostics ${VERSION}`));
}

/* ================= Resume builder ================= */
const SEC_ICON = { exp: 'briefcase', edu: 'doc', cert: 'star', vol: 'heart', proj: 'list', ach: 'trophy' };
export function resume() {
  const R = Resume.get(), miss = Resume.missingJobs(), sug = Resume.suggestSkills();
  const itemTitle = (k, x) => (k === 'exp' || k === 'vol' ? [x.title, x.org].filter(Boolean).join(' · ') : k === 'edu' ? x.school : x.name);
  const mon = (v) => { if (!v) return ''; const [y, m] = v.split('-'); return new Date(+y, +m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }); };
  const itemSub = (k, x) => (k === 'edu' ? x.what : [mon(x.start), x.cur ? 'Present' : mon(x.end)].filter(Boolean).join(' – ') || x.org || '');
  const sectionList = (k, label) => K.Section({ title: label, action: K.SectionAction('Add', () => itemSheet(k)) },
    R[k].length ? K.List(...R[k].map((x) => K.Row({ title: itemTitle(k, x) || label, subtitle: itemSub(k, x), iconName: SEC_ICON[k], onClick: () => itemSheet(k, x) }))) : K.Empty({ title: `No ${label.toLowerCase()} yet` }));
  return h('div', { class: 'screen' },
    K.Header({ title: 'Resume', back: { label: 'You', onClick: () => K.go('#/you') }, trailing: K.IconButton({ iconName: 'print', label: 'Print or save PDF', onClick: printResume }) }),
    K.Card({ label: 'Contact', iconName: 'user', onClick: contactSheet },
      h('div', { class: 't-headline' }, R.name || 'Add your name'),
      h('div', { class: 't-subhead c-2' }, [R.email, R.phone, R.loc].filter(Boolean).join(' · ') || 'Email, phone, city')),
    K.Card({ label: 'Summary', iconName: 'edit', onClick: () => formSheet({ title: 'Summary', fields: [{ k: 'summary', label: 'Two or three sentences about you', type: 'area', value: R.summary, rows: 5, max: 900, placeholder: 'Reliable team member with 2 years in fast food and retail…' }], onSave: (v) => Resume.set({ summary: v.summary }) }) },
      h('div', { class: 't-subhead c-2' }, R.summary || 'Tap to write a short summary.')),
    miss.length ? K.Section({ title: 'From your jobs', footer: 'Tap to add a job you track to your resume.' }, K.List(...miss.map((j) => K.Row({ title: j.employer || j.title, subtitle: j.title, iconName: 'plus', onClick: () => { Resume.addJob(j); haptic('success'); K.toast('Added to Experience'); } })))) : null,
    sectionList('exp', 'Experience'),
    sectionList('edu', 'Education'),
    K.Section({ title: 'Skills', footer: sug.length ? 'Suggested from your jobs — tap to add.' : null },
      R.skills.length ? h('div', { class: 'chips' }, ...R.skills.map((s) => K.Chip({ label: `${s}  ×`, pressed: true, onClick: () => Resume.set({ skills: R.skills.filter((x) => x !== s) }) }))) : null,
      sug.length ? h('div', { class: 'chips' }, ...sug.map((s) => K.Chip({ label: `+ ${s}`, onClick: () => { Resume.set({ skills: [...R.skills, s].slice(0, 40) }); haptic(); } }))) : null,
      K.Button({ label: 'Add a skill', size: 'small', iconName: 'plus', onClick: () => formSheet({ title: 'Add skills', fields: [{ k: 's', label: 'Skills (comma separated)', value: '', placeholder: 'Forklift, Spanish, ServSafe' }], save: 'Add', onSave: (v) => { const add = String(v.s || '').split(',').map((x) => x.trim().slice(0, 40)).filter(Boolean); Resume.set({ skills: [...new Set([...R.skills, ...add])].slice(0, 40) }); } }) })),
    ...['cert', 'vol', 'proj', 'ach'].filter((k) => !R.hidden.includes(k)).map((k) => sectionList(k, Resume.SECTIONS.find((s) => s[0] === k)[1])),
    K.Section({ title: 'More sections' }, K.List(...['cert', 'vol', 'proj', 'ach'].map((k) => K.Row({ title: Resume.SECTIONS.find((s) => s[0] === k)[1], trailing: K.Switch({ checked: !R.hidden.includes(k), label: k, onChange: () => Resume.toggleHidden(k) }) })))),
    h('div', { style: { marginTop: '24px' } }, K.Button({ label: 'Preview & print', variant: 'primary', block: true, iconName: 'print', onClick: printResume })));
}

function contactSheet() {
  const R = Resume.get();
  formSheet({ title: 'Contact', fields: [
    { k: 'name', label: 'Full name', value: R.name }, { k: 'email', label: 'Email', type: 'email', value: R.email, max: 100 },
    { k: 'phone', label: 'Phone', type: 'tel', value: R.phone, inputmode: 'tel', max: 30 }, { k: 'loc', label: 'City, State', value: R.loc, max: 80 }, { k: 'link', label: 'Link (optional)', value: R.link, max: 200 }],
  onSave: (v) => { if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) throw new Error('That email doesn’t look right.'); Resume.set(v); } });
}

function itemSheet(k, x) {
  const isNew = !x; x = x || {};
  const F = k === 'exp' || k === 'vol' ? [
    { k: 'title', label: k === 'vol' ? 'Role' : 'Job title', value: x.title }, { k: 'org', label: k === 'vol' ? 'Organization' : 'Company', value: x.org },
    { k: 'where', label: 'City, State', value: x.where },
    { k: 'start', label: 'Start (YYYY-MM)', value: x.start, placeholder: '2025-06', half: true, max: 7 }, { k: 'end', label: 'End (YYYY-MM)', value: x.end, placeholder: '2026-01', half: true, max: 7 },
    { k: 'cur', label: 'I still work here', type: 'switch', value: !!x.cur, text: k === 'vol' ? 'I still do this' : 'I still work here' },
    { k: 'bullets', label: 'What you did (one per line)', type: 'area', value: (x.bullets || []).join('\n'), rows: 5, max: 1500 },
  ] : k === 'edu' ? [
    { k: 'school', label: 'School', value: x.school }, { k: 'what', label: 'Diploma / degree / program', value: x.what },
    { k: 'start', label: 'Start (YYYY-MM)', value: x.start, half: true, max: 7 }, { k: 'end', label: 'End (YYYY-MM)', value: x.end, half: true, max: 7 },
    { k: 'cur', label: 'Still in school', type: 'switch', value: !!x.cur, text: 'Still in school' }, { k: 'notes', label: 'Notes (honors, GPA…)', value: x.notes, max: 300 },
  ] : [{ k: 'name', label: 'Name', value: x.name }, { k: 'org', label: 'From / where', value: x.org }, { k: 'd', label: 'When (YYYY-MM)', value: x.d, max: 7 }, { k: 'notes', label: 'Notes', value: x.notes, max: 300 }];
  formSheet({ title: isNew ? 'Add' : 'Edit', fields: F, onSave: (v) => { Resume.saveItem(k, Object.assign({}, x, v)); K.toast('Saved'); },
    danger: !isNew ? { label: 'Remove', onClick: async () => { Resume.removeItem(k, x.id); return true; } } : null });
}

function printResume() {
  const url = URL.createObjectURL(new Blob([Resume.html()], { type: 'text/html' }));
  const w = window.open(url, '_blank');
  if (!w) { location.href = url; return; }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
