/** Pay: the next paycheck in detail, paychecks you've logged, where your money comes from, and pay settings. */
import { h } from '../ui/dom.js';
import { haptic } from '../ui/haptics.js';
import * as K from '../ui/kit.js';
import * as Pay from '../logic/pay.js';
import * as Jobs from '../logic/jobs.js';
import * as D from '../core/data.js';
import { $, formSheet } from './shared.js';
import { money, dayLabel, longDate, ymd, today, r2, addDays } from '../core/util.js';

const SHADES = ['#ffffff', '#b6b6bc', '#7a7a80', '#46464b', '#30d158', '#0a84ff'];

const SEGS = [{ value: 'next', label: 'Next check' }, { value: 'history', label: 'Paychecks' }, { value: 'income', label: 'Income' }];
export function render(seg = 'next') {
  if (!SEGS.some((x) => x.value === seg)) seg = 'next';
  const n = Pay.nextCheck(), S = Pay.settings();
  const body = seg === 'history' ? history() : seg === 'income' ? flow() : h('div', {},
    n ? nextCard(n) : setup(),
    n ? K.Section({ title: 'Coming paydays' }, K.Carousel(Pay.paydays(5).map((d, i) => {
      const p = Pay.periodFor(d), g = Pay.grossFor(p), val = i === 0 ? n.full.net : Pay.net(g.gross + g.plannedPay).net;
      return K.Mini({ top: dayLabel(d, true), big: val > 0 ? h('span', { class: 'amt' }, money(val, { cents: false })) : '—', sub: `Work ${p.start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${addDays(p.end, -1).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` });
    }), { size: 'small' })) : null);
  return h('div', { class: 'screen' },
    K.Header({ title: 'Pay', trailing: K.IconButton({ iconName: 'settings', label: 'Pay settings', onClick: settingsSheet }) }),
    K.Segmented({ options: SEGS, value: seg, label: 'Pay sections', onChange: (v) => K.go('#/pay/' + v) }),
    h('div', { style: { marginTop: '20px' } }, body));
}
function settingsList() {
  const S = Pay.settings();
  return K.Section({ title: 'Settings' }, K.List(
      K.Row({ title: 'Paid', value: (Pay.FREQ.find((f) => f[0] === S.freq) || [])[1], onClick: settingsSheet }),
      K.Row({ title: 'Taxes held', value: `${S.withholding}%`, onClick: settingsSheet }),
      K.Row({ title: 'Hide amounts', subtitle: 'Blurs money on screen, on every device', trailing: K.Switch({ checked: !!D.pref('privacyOn', false), label: 'Hide amounts', onChange: (v) => D.setPref('privacyOn', v) }) })));
}

function setup() {
  return h('div', { class: 'hero' },
    h('div', { class: 't-title-3' }, 'When do you get paid?'),
    h('p', { class: 't-subhead c-2', style: { margin: '6px 0 0' } }, 'Pick your next payday and how often. Every paycheck is estimated from your shifts and schedule.'),
    h('div', { class: 'btn-row' }, K.Button({ label: 'Set up pay', variant: 'primary', onClick: settingsSheet })));
}

function nextCard(n) {
  const f = n.full, so = n.sofar, j = Jobs.primary();
  const fmtD = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return h('div', { class: 'hero' },
    h('div', { class: 'hero__top' }, h('div', { class: 'hero__label' }, h('span', {}, `Next paycheck · ${n.days === 0 ? 'today' : n.days === 1 ? 'tomorrow' : dayLabel(n.payday, true)}`)), h('span', { class: 'prov prov--estimated' }, 'Estimate')),
    h('div', { class: 'hero__money amt' }, money(f.net)),
    h('div', { class: 'hero__sub' }, 'Likely ', h('span', { class: 'amt' }, `${money(n.low, { cents: false })}–${money(n.high, { cents: false })}`), ` · work from ${fmtD(n.period.start)} to ${fmtD(addDays(n.period.end, -1))}`),
    h('div', { style: { marginTop: '18px' } }, K.Bar({ ratio: f.net ? so.net / f.net : 0, color: '#30d158' })),
    h('div', { class: 'row row--between t-footnote c-2', style: { marginTop: '8px' } }, h('span', {}, 'Earned so far ', $(so.net)), h('span', {}, `${n.hours.hours}h done${n.hours.planned ? ` · ${n.hours.planned}h scheduled` : ''}`)),
    h('div', { style: { marginTop: '16px' } },
      kv('Gross pay', f.gross), f.pre ? kv('Before-tax (401k, insurance)', -f.pre) : null, kv('Taxes held', -f.taxes), f.deductions ? kv('Other deductions', -f.deductions) : null,
      h('div', { class: 'kv kv--total' }, h('span', {}, 'Take-home'), $(f.net)),
      n.hours.tips ? h('div', { class: 'kv' }, h('span', {}, 'Tips (not on the check)'), $(n.hours.tips)) : null,
      n.basis === 'usual' ? h('p', { class: 't-footnote c-3', style: { margin: '8px 0 0' } }, `No shifts yet for this period — based on your usual ${(j && j.hrs) || Pay.settings().hours}h a week.`) : null),
    h('div', { class: 'btn-row' }, K.Button({ label: 'I got paid', variant: 'primary', iconName: 'dollar', onClick: () => logSheet(n) })));
}
const kv = (k, v) => h('div', { class: 'kv' }, h('span', {}, k), $(v));

function logSheet(n) {
  const last = Pay.lastPayday(addDays(new Date(), 1));
  formSheet({
    title: 'Log a paycheck',
    fields: [
      { k: 'actual', label: 'Take-home amount', type: 'number', value: '', placeholder: n ? String(n.full.net) : '0.00' },
      { k: 'payday', label: 'Payday', type: 'date', value: n && n.days <= 1 ? ymd(n.payday) : last ? ymd(last) : today() },
      { k: 'note', label: 'Note (optional)', value: '', placeholder: 'Bonus, short week…' },
    ],
    save: 'Save paycheck',
    onSave: (v) => {
      const rec = Pay.logCheck(v); haptic('success');
      const diff = rec.estimate > 0 ? rec.actual - rec.estimate : 0;
      K.toast(rec.estimate > 0 ? `Saved · ${Math.abs(diff) < 1 ? 'right on the estimate' : `${money(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than estimated`}` : 'Paycheck saved');
    },
  });
}

function history() {
  const L = Pay.history();
  const pts = L.slice(0, 8).reverse().map((x) => ({ label: x.payday ? new Date(x.payday + 'T12:00').toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' }) : '', value: x.actual }));
  const avg = L.length ? r2(L.slice(0, 6).reduce((a, x) => a + x.actual, 0) / Math.min(6, L.length)) : 0;
  return h('div', {}, K.Section({ title: 'Paychecks', class: 'section--first', action: K.SectionAction('Log one', () => logSheet(Pay.nextCheck())) },
    L.length ? h('div', { class: 'card' },
      h('div', { class: 'row row--between' }, K.Stat({ value: h('span', { class: 'amt' }, money(avg, { cents: false })), label: 'Average check' }), K.Stat({ value: String(L.length), label: 'Logged' })),
      h('div', { style: { marginTop: '14px' }, class: D.pref('privacyOn', false) ? 'amt' : '' }, K.BarChart({ points: pts, fmt: (v) => '$' + Math.round(v) }))) : null,
    L.length ? K.Carousel(L.slice(0, 16).map((x) => K.Mini({
      top: x.payday ? new Date(x.payday + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Paycheck',
      topRight: x.estimate > 0 && Math.abs(x.actual - x.estimate) >= 1 ? h('span', { class: `tag ${x.actual >= x.estimate ? 'tag--go' : 'tag--warn'}`, style: { margin: 0 } }, `${x.actual >= x.estimate ? '+' : '−'}${money(Math.abs(x.actual - x.estimate), { cents: false })}`) : null,
      big: h('span', { class: 'amt' }, money(x.actual)), sub: x.estimate > 0 ? `Est. ${money(x.estimate)}` : x.note || ' ',
      onClick: async () => { if (await K.confirm({ title: 'Delete this paycheck?', message: `${money(x.actual)} on ${longDate(x.payday)}` })) Pay.removeCheck(x.id); },
    })), { size: 'small' }) : K.Empty({ iconName: 'dollar', title: 'No paychecks logged yet', body: 'Log each one when it lands — the estimate learns how close it is.' })), settingsList());
}

function flow() {
  const src = Pay.sources(90), m = Pay.monthly(6);
  return K.Section({ title: 'Where it comes from', action: K.SectionAction('Add', incomeSheet), footer: 'Last 90 days of income.' },
    src.list.length ? h('div', { class: 'card' },
      h('div', { class: 'row row--between' }, K.Stat({ value: h('span', { class: 'amt' }, money(src.total, { cents: false })), label: 'Came in' }), K.Stat({ value: h('span', { class: 'amt' }, money(r2(src.total / 3), { cents: false })), label: 'Per month' })),
      h('div', { class: 'split', style: { marginTop: '16px' } }, ...src.list.slice(0, 6).map((s, i) => h('i', { style: { width: `${Math.max(2, s.share * 100)}%`, background: SHADES[i] } }))),
      h('div', { style: { marginTop: '14px' } }, ...src.list.slice(0, 6).map((s, i) => h('div', { class: 'kv' }, h('span', { class: 'legend' }, h('i', { class: 'legend__sw', style: { background: SHADES[i] } }), s.name), h('span', {}, $(s.value), h('span', { class: 'c-3' }, `  ${Math.round(s.share * 100)}%`))))),
      h('div', { style: { marginTop: '14px' }, class: D.pref('privacyOn', false) ? 'amt' : '' }, K.BarChart({ points: m.map((x) => ({ label: x.label, value: x.income })), fmt: (v) => '$' + (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v)) }))) :
      K.Empty({ iconName: 'wallet', title: 'No income logged yet', body: 'Paychecks you log land here, plus anything else (tips, side jobs).' }),
    Pay.incomeList(12).length ? K.Carousel(Pay.incomeList(12).map((t) => K.Mini({ top: longDate(String(t.date).slice(0, 10)).replace(/, \d{4}$/, ''), title: t.category || 'Income', big: h('span', { class: 'amt' }, money(t.amount, { cents: false })), sub: t.description || ' ', onClick: async () => { if (await K.confirm({ title: 'Delete this income?', message: `${money(t.amount)} · ${t.category}` })) { D.del('transactions', t.id); } } })), { size: 'small' }) : null);
}
function incomeSheet() {
  const names = [...new Set(Pay.incomeList(80).map((t) => t.category).filter(Boolean))].slice(0, 6);
  formSheet({ title: 'Add income', fields: [
    { k: 'amount', label: 'Amount', type: 'number', placeholder: '0.00' },
    { k: 'source', label: 'From', value: names[0] || 'Paycheck', placeholder: 'Paycheck, tips, side job…', hint: names.length ? `Used before: ${names.join(', ')}` : null },
    { k: 'date', label: 'Date', type: 'date', value: today() }, { k: 'note', label: 'Note', value: '' }],
  save: 'Add', onSave: (v) => { Pay.addIncome(v); K.toast('Added'); } });
}

export function settingsSheet() {
  const i = D.incomeSettings() || {}, S = Pay.settings();
  formSheet({
    title: 'Pay settings',
    fields: [
      { k: 'payFrequency', label: 'How often you’re paid', type: 'select', value: S.freq, options: Pay.FREQ.map(([value, label]) => ({ value, label })) },
      { k: 'nextPayday', label: 'Next payday (or any recent one)', type: 'date', value: S.anchor || '' },
      { k: 'payLag', label: 'Days from end of the work week to payday', type: 'number', value: S.lag, inputmode: 'numeric', hint: 'Week ends Sunday, paid Friday = 5.' },
      { k: 'withholdingPct', label: 'Taxes held (%)', type: 'number', value: i.withholdingPct ?? 12, half: true },
      { k: 'preTaxPct', label: '401k etc. (%)', type: 'number', value: (Number(i.preTaxPct) || 0) + (Number(i.retirementPct) || 0) || '', half: true, placeholder: '0' },
      { k: 'deductions', label: 'Other deductions per check ($)', type: 'number', value: i.deductions || '', placeholder: '0' },
      { k: 'hoursPerWeek', label: 'Usual hours a week (when no shifts are logged)', type: 'number', value: i.hoursPerWeek || '', placeholder: '25', inputmode: 'numeric' },
    ],
    onSave: (v) => {
      if (v.nextPayday && !/^\d{4}-\d{2}-\d{2}$/.test(v.nextPayday)) throw new Error('Pick a payday.');
      const pct = (x) => Math.max(0, Math.min(100, Number(x) || 0));
      D.setIncome({ payFrequency: v.payFrequency, nextPayday: v.nextPayday || '', payLag: Math.max(0, Math.min(31, Math.round(Number(v.payLag) || 0))), withholdingPct: pct(v.withholdingPct), preTaxPct: pct(v.preTaxPct), retirementPct: 0, deductions: Math.max(0, Number(v.deductions) || 0), postTaxAmt: 0, hoursPerWeek: Math.max(0, Math.min(120, Number(v.hoursPerWeek) || 0)), hourlyRate: Jobs.primary() ? Jobs.hourly(Jobs.primary()) : i.hourlyRate || 0 });
      K.toast('Pay settings saved');
    },
  });
}
