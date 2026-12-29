/** Find: search real local listings (Careerjet + Adzuna through the app's server), save them, or log that you applied. */
import { h } from '../ui/dom.js';
import { haptic } from '../ui/haptics.js';
import * as K from '../ui/kit.js';
import * as Search from '../logic/search.js';
import * as Apps from '../logic/apps.js';
import { openOut } from './shared.js';
import { appSheet } from './apps.js';
import { tagCls } from './today.js';
import { dayLabel, money } from '../core/util.js';

let state = { q: null, results: null, busy: false, err: '', page: 1, hours: '', view: 'search', editing: false };

function ago(iso) { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : dayLabel(d); }
function weighJob(j) {
  if (!j.salary) return null;
  const per = j.salary.per === 'yr' ? 'yr' : j.salary.per === 'mo' ? 'mo' : j.salary.per === 'wk' ? 'wk' : 'hr';
  return Apps.weigh({ payLo: j.salary.min, payHi: j.salary.max, payPer: per });
}

function jobCard(j) {
  const w = weighJob(j), saved = Search.isSaved(j);
  return h('div', { class: 'card job' },
    h('div', { class: 'job__title' }, j.title, w && w.k !== 'ask' ? h('span', { class: `tag ${tagCls(w.k)}` }, Apps.WEIGH_LABEL[w.k]) : null),
    h('div', { class: 'job__meta' }, [j.company, j.location, ago(j.posted)].filter(Boolean).join(' · ')),
    Search.payText(j) ? h('div', { class: 'job__pay' }, Search.payText(j)) : null,
    j.snippet ? h('div', { class: 'job__snip' }, j.snippet) : null,
    h('div', { class: 'btn-row', style: { marginTop: '12px' } },
      K.Button({ label: 'Open', size: 'small', variant: 'primary', onClick: () => openOut(j.url) }),
      K.Button({ label: saved ? 'Saved' : 'Save', size: 'small', iconName: saved ? 'starFill' : 'star', onClick: () => { Search.toggleSave(j); haptic(); K.go(location.hash); } }),
      K.Button({ label: 'I applied', size: 'small', onClick: () => { const a = Search.applied(j); K.toast('Added to Applying', { action: 'View', onAction: () => appSheet(a.id) }); } })));
}

async function run(page = 1) {
  const q = state.q;
  if (!q.loc || q.loc.trim().length < 2) { state.err = 'Enter your city and state, or ZIP code.'; K.go(location.hash); return; }
  state.busy = true; state.err = ''; state.page = page; K.go(location.hash);
  try {
    Search.rememberQuery(Object.assign({}, q, { hours: state.hours }));
    const r = await Search.search(Object.assign({}, q, { page, hours: state.hours }));
    state.results = page > 1 && state.results ? Object.assign({}, r, { jobs: [...state.results.jobs, ...r.jobs] }) : r;
  } catch (e) { state.err = e.message; }
  state.busy = false; if (state.results && page === 1) state.editing = false; K.go(location.hash);
}

export function render() {
  if (!state.q) state.q = Search.lastQuery();
  const q = state.q;
  const saved = Search.saved();
  const qIn = K.Input({ value: q.q, placeholder: 'Job (leave empty for everything)', onInput: (v) => { q.q = v; } });
  const lIn = K.Input({ value: q.loc, placeholder: 'City, ST or ZIP', onInput: (v) => { q.loc = v; } });
  const form = h('form', { onSubmit: (e) => { e.preventDefault(); document.activeElement && document.activeElement.blur(); run(1); } },
    K.Field({ label: 'What' }, qIn), h('div', { class: 'row', style: { marginTop: '12px' } }, K.Field({ label: 'Where' }, lIn),
      h('div', { style: { width: '112px' } }, K.Field({ label: 'Within' }, K.Select({ value: q.radius, options: [5, 10, 25, 50].map((n) => ({ value: n, label: `${n} mi` })), onChange: (v) => { q.radius = Number(v); } })))),
    h('div', { class: 'chips', style: { marginTop: '12px' } },
      ...[['', 'Any hours'], ['part', 'Part-time'], ['full', 'Full-time']].map(([v, l]) => K.Chip({ label: l, pressed: state.hours === v, onClick: () => { state.hours = v; if (state.results) run(1); else K.go(location.hash); } }))),
    h('div', { style: { marginTop: '14px' } }, K.Button({ label: state.busy ? 'Searching…' : 'Search jobs near you', variant: 'primary', block: true, type: 'submit', disabled: state.busy || null, iconName: 'search' })));
  const r = state.results;
  return h('div', {},
    saved.length ? h('div', { class: 'chips', style: { marginBottom: '16px' } }, K.Chip({ label: 'Search', pressed: state.view === 'search', onClick: () => { state.view = 'search'; K.go(location.hash); } }), K.Chip({ label: `Saved ${saved.length}`, pressed: state.view === 'saved', onClick: () => { state.view = 'saved'; K.go(location.hash); } })) : null,
    state.view === 'saved' && saved.length ? K.List(...saved.map((s) => K.Row({ title: s.title, subtitle: [s.company, s.location, s.pay].filter(Boolean).join(' · '), onClick: () => openOut(s.url), trailing: K.Button({ label: 'Remove', size: 'small', onClick: (e) => { e.stopPropagation(); Search.toggleSave(s); K.go(location.hash); } }) }))) :
      h('div', {}, r && !state.editing && !state.err ? h('div', { class: 'card row row--between' }, h('div', { class: 'grow' }, h('div', { class: 't-headline' }, q.q || 'All jobs'), h('div', { class: 't-footnote c-2' }, `${q.loc} · ${q.radius} mi${state.hours ? ' · ' + (state.hours === 'part' ? 'Part-time' : 'Full-time') : ''}`)), K.Button({ label: 'Change', size: 'small', iconName: 'search', onClick: () => { state.editing = true; K.go(location.hash); } })) : form,
        state.err ? h('p', { class: 'err' }, state.err) : null,
        r ? K.Section({ title: `${r.total > r.jobs.length ? r.total.toLocaleString() + ' jobs' : r.jobs.length + ' jobs'} near ${r.place}`, footer: `Listings from ${(r.sources || []).join(' and ') || 'job boards'}. Pay shown is what the listing says; (est.) is the board’s estimate.` },
          r.note ? h('p', { class: 't-subhead c-2' }, r.note) : null,
          r.jobs.length ? K.Carousel([...r.jobs.map(jobCard), r.jobs.length < r.total && state.page < 10 ? h('div', { class: 'card', style: { display: 'grid', placeItems: 'center' } }, K.Button({ label: state.busy ? 'Loading…' : 'More jobs', variant: 'primary', disabled: state.busy || null, onClick: () => run(state.page + 1) })) : null]) : K.Empty({ title: 'No jobs found', body: 'Try a wider distance or a different word.' })) :
          K.Empty({ iconName: 'search', title: 'Jobs near you', body: 'Real listings from across the big job boards, closest and newest first.' })));
}
export const reset = () => { state = { q: null, results: null, busy: false, err: '', page: 1, hours: '', view: 'search', editing: false }; };
export { money };
