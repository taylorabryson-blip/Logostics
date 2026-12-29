/** Pieces several screens share: avatars, money display, a form builder for sheets, external links. */
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import * as K from '../ui/kit.js';
import * as D from '../core/data.js';
import { money } from '../core/util.js';

export const hidden = () => !!D.pref('privacyOn', false);
/** Money that hides when "Hide amounts" is on. */
export const $ = (n, o) => h('span', { class: 'amt num' }, money(n, o));

export function avatar(name, color, lg) {
  const ch = String(name || '?').trim().charAt(0).toUpperCase() || '?';
  return h('span', { class: `av ${lg ? 'av--lg' : ''}`, style: { background: color || '#fff' } }, ch);
}

/** Open a link outside the app (new tab / Maps / phone). Only http(s), tel and maps links. */
export function openOut(url) {
  if (!/^(https:\/\/|tel:|mailto:)/i.test(String(url || ''))) return;
  if (/^(tel:|mailto:)/i.test(url)) { location.href = url; return; }
  const w = window.open(url, '_blank', 'noopener'); if (w) w.opener = null;
}

/**
 * A form in a sheet. fields: [{k, label, type:'text'|'number'|'date'|'time'|'select'|'area'|'switch', value, options, placeholder, hint, inputmode, half}]
 * Consecutive `half` fields share a row. onSave(values) may throw an Error to show its message.
 */
export function formSheet({ title, fields, save = 'Save', onSave, extra, danger }) {
  const vals = {}, err = h('div', { class: 'err', role: 'alert' });
  const nodes = [];
  let row = null;
  for (const f of fields) {
    if (f.type === 'heading') { nodes.push(h('div', { class: 'fld__label', style: { margin: '18px 0 0 4px' } }, f.label)); row = null; continue; }
    vals[f.k] = f.value ?? (f.type === 'switch' ? false : '');
    let ctl;
    if (f.type === 'select') ctl = K.Select({ value: vals[f.k], options: f.options, onChange: (v) => { vals[f.k] = v; } });
    else if (f.type === 'area') ctl = K.TextArea({ value: vals[f.k], placeholder: f.placeholder, rows: f.rows || 3, onInput: (v) => { vals[f.k] = v; } });
    else if (f.type === 'switch') ctl = h('div', { class: 'list' }, K.Row({ title: f.text || f.label, subtitle: f.hint, trailing: K.Switch({ checked: vals[f.k], label: f.label, onChange: (v) => { vals[f.k] = v; } }) }));
    else ctl = K.Input({ type: f.type || 'text', value: vals[f.k], placeholder: f.placeholder, inputmode: f.inputmode || (f.type === 'number' ? 'decimal' : null), step: f.type === 'number' ? 'any' : null, maxlength: f.max || 120, onInput: (v) => { vals[f.k] = v; }, id: f.id });
    const fl = f.type === 'switch' ? h('div', { class: 'fld' }, ctl) : K.Field({ label: f.label, hint: f.hint }, ctl);
    if (f.half) { if (row && row.childNodes.length < 2) { row.append(fl); row = null; } else { row = h('div', { class: 'row' }, fl); nodes.push(row); } }
    else { row = null; nodes.push(fl); }
  }
  let s;
  const go = async () => {
    err.textContent = '';
    try { await onSave(vals, s); s.close(); } catch (e) { err.textContent = e.message || 'Something went wrong.'; }
  };
  const form = h('form', { class: 'stack-form', onSubmit: (e) => { e.preventDefault(); go(); } }, ...nodes, extra || null, err,
    h('div', { class: 'form-actions' }, K.Button({ label: save, variant: 'primary', block: true, type: 'submit' })),
    danger ? h('div', { style: { marginTop: '10px' } }, K.Button({ label: danger.label, variant: 'danger', block: true, onClick: async () => { if (await danger.onClick()) s.close(); } })) : null);
  s = K.openSheet({ title, content: form, tall: fields.length > 5 });
  setTimeout(() => { const first = form.querySelector('input:not([type=checkbox]),textarea'); if (first && !first.value && window.matchMedia('(pointer:fine)').matches) first.focus(); }, 420);
  return s;
}

/** Calendar buttons (Apple / Google / Outlook) for one event. */
export function calendarRow(links) {
  return h('div', { class: 'btn-row' },
    K.Button({ label: 'Apple', size: 'small', iconName: 'calendar', onClick: () => openOut(links.apple) }),
    K.Button({ label: 'Google', size: 'small', onClick: () => openOut(links.google) }),
    K.Button({ label: 'Outlook', size: 'small', onClick: () => openOut(links.outlook) }));
}

export const sep = () => h('div', { style: { height: '1px' } });
export { icon };
