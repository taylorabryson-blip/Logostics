/**
 * Logostics UI kit — pure view functions (props in, element out). No component reads storage.
 * Interactive elements are <button>s (never <a href>) so iOS doesn't show link previews.
 */
import { h, svg } from './dom.js';
import { icon } from './icons.js';
import { haptic } from './haptics.js';

export const go = (hash) => { try { document.activeElement && document.activeElement.blur && document.activeElement.blur(); } catch { /* ok */ } if (location.hash !== hash) location.hash = hash; else window.dispatchEvent(new HashChangeEvent('hashchange')); };

export function Header({ title, eyebrow, trailing, back }) {
  return h('header', { class: 'hdr' },
    back && h('button', { class: 'nav-back', type: 'button', onClick: () => { haptic(); back.onClick ? back.onClick() : history.back(); } }, icon('chevronLeft', 22), back.label || 'Back'),
    h('div', { class: 'nav-header' },
      h('div', { class: 'grow' },
        eyebrow && h('div', { class: 'nav-header__eyebrow' }, eyebrow),
        h('h1', { class: 't-large-title nav-header__title' }, title)),
      trailing));
}

export function IconButton({ iconName, label, onClick }) {
  return h('button', { class: 'icon-btn', type: 'button', 'aria-label': label, onClick: (e) => { haptic(); onClick?.(e); } }, icon(iconName, 20));
}

export function Section({ title, action, footer }, ...children) {
  return h('section', { class: 'section' },
    (title || action) && h('div', { class: 'section__header' }, title && h('h2', { class: 'section__title' }, title), action),
    ...children,
    footer && h('p', { class: 'section__footer' }, footer));
}
export const SectionAction = (label, onClick) => h('button', { class: 'section__action', type: 'button', onClick: () => { haptic(); onClick(); } }, label);

export function Card({ label, iconName, badge, onClick, class: cls = '', style }, ...children) {
  return h(onClick ? 'button' : 'div', {
    class: `card ${onClick ? 'card--tap' : ''} ${cls}`, type: onClick ? 'button' : null, style,
    onClick: onClick ? (e) => { haptic(); onClick(e); } : null,
  },
  (label || badge) && h('div', { class: 'card__head' }, h('div', { class: 'card__label' }, iconName && icon(iconName, 18), label), badge),
  ...children);
}

export function Stat({ value, unit, label, large }) {
  return h('div', { class: 'stat' },
    h('div', { class: `stat__value ${large ? 'stat__value--lg' : ''}` }, value, unit && h('span', { class: 'stat__unit' }, unit)),
    label && h('div', { class: 'stat__label' }, label));
}

export function Tile({ value, label, delta, deltaClass, onClick }) {
  return h(onClick ? 'button' : 'div', { class: 'tile', type: onClick ? 'button' : null, onClick: onClick ? () => { haptic(); onClick(); } : null },
    h('div', { class: 'tile__value' }, value), h('div', { class: 'tile__label' }, label),
    delta && h('div', { class: `tile__delta ${deltaClass || ''}` }, delta));
}

export const List = (...rows) => h('div', { class: 'list' }, ...rows);

export function Row({ title, subtitle, value, iconName, iconNode, onClick, chevron = !!onClick, trailing, danger, tag }) {
  return h(onClick ? 'button' : 'div', {
    class: `list-row ${iconName || iconNode ? 'list-row--leading-icon' : ''}`, type: onClick ? 'button' : null,
    onClick: onClick ? (e) => { haptic(); onClick(e); } : null,
  },
  (iconName || iconNode) && h('span', { class: 'list-row__icon' }, iconNode ?? icon(iconName, 17)),
  h('div', { class: 'list-row__main' },
    h('div', { class: 'list-row__title', style: danger ? { color: 'var(--c-danger)' } : null }, title, tag),
    subtitle && h('div', { class: 'list-row__subtitle' }, subtitle)),
  value != null && h('span', { class: 'list-row__value' }, value),
  trailing,
  chevron && h('span', { class: 'list-row__chevron' }, icon('chevronRight', 16)));
}

export function Button({ label, variant, size, block, onClick, iconName, disabled, type = 'button' }) {
  const cls = ['btn', variant && `btn--${variant}`, size && `btn--${size}`, block && 'btn--block'].filter(Boolean).join(' ');
  return h('button', { class: cls, type, disabled, onClick: (e) => { haptic(variant === 'primary' ? 'medium' : 'light'); onClick?.(e); } }, iconName && icon(iconName, 18), label);
}
export const BtnRow = (...b) => h('div', { class: 'btn-row' }, ...b);

export function Chip({ label, pressed, onClick }) {
  return h('button', { class: 'chip', type: 'button', 'aria-pressed': pressed == null ? null : String(!!pressed), onClick: () => { haptic(); onClick?.(); } }, label);
}
export const Chips = (...c) => h('div', { class: 'chips' }, ...c);

export function Empty({ iconName, title, body, action }) {
  return h('div', { class: 'empty' },
    iconName && h('div', { class: 'empty__icon' }, icon(iconName, 26)),
    h('div', { class: 'empty__title' }, title),
    body && h('p', { class: 'empty__body' }, body),
    action);
}

/** Segmented control with a sliding thumb. */
export function Segmented({ options, value, onChange, label }) {
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  const thumb = h('div', { class: 'segmented__thumb', style: { width: `calc((100% - 4px) / ${options.length})`, transform: `translateX(${idx * 100}%)` } });
  const root = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label }, thumb);
  options.forEach((opt, i) => root.append(h('button', {
    class: 'segmented__item', role: 'radio', type: 'button', 'aria-checked': String(opt.value === value),
    onClick: () => {
      if (opt.value === value) return;
      haptic(); thumb.style.transform = `translateX(${i * 100}%)`;
      root.querySelectorAll('.segmented__item').forEach((b, j) => b.setAttribute('aria-checked', String(j === i)));
      setTimeout(() => onChange(opt.value), 140);
    },
  }, opt.label)));
  return root;
}

export function Switch({ checked, onChange, label }) {
  return h('span', { class: 'switch' },
    h('input', { type: 'checkbox', checked: !!checked, 'aria-label': label, onChange: (e) => { haptic(); onChange(e.target.checked); } }),
    h('span', { class: 'switch__track' }), h('span', { class: 'switch__knob' }));
}

export function Bar({ ratio, color }) {
  return h('div', { class: 'bar' }, h('div', { class: 'bar__fill', style: { width: `${Math.max(0, Math.min(1, ratio || 0)) * 100}%`, '--bar-color': color || null } }));
}

/* ---- Form fields: a label above a plain input (stacked, Apple Settings style) ---- */
export function Field({ label, hint, error, children: kids }, ...children) {
  return h('label', { class: 'fld' }, label && h('span', { class: 'fld__label' }, label), ...[kids, children].flat(), hint && h('span', { class: 'fld__hint' }, hint));
}
export function Input({ value, placeholder, type = 'text', onInput, onChange, inputmode, maxlength = 120, id, autocomplete = 'off', min, max, step, list, onKeydown }) {
  return h('input', { class: 'in', type, value: value ?? '', placeholder, inputmode, maxlength: type === 'date' || type === 'time' || type === 'number' ? null : maxlength, id, autocomplete, min, max, step, list,
    onInput: onInput ? (e) => onInput(e.target.value, e) : null, onChange: onChange ? (e) => onChange(e.target.value, e) : null, onKeydown });
}
export function TextArea({ value, placeholder, onInput, rows = 3, maxlength = 900 }) {
  return h('textarea', { class: 'in in--area', rows, placeholder, maxlength, onInput: onInput ? (e) => onInput(e.target.value) : null }, value || '');
}
export function Select({ value, options, onChange }) {
  return h('select', { class: 'in', onChange: (e) => { haptic(); onChange(e.target.value); } },
    options.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value) ? true : null }, o.label)));
}

/* ---- Sheets (iOS card presentation, drag-to-dismiss) ---- */
let openCount = 0;
export function openSheet({ title, content, onClose, tall }) {
  const backdrop = h('div', { class: 'sheet-backdrop' });
  const head = h('div', { class: 'sheet__head' },
    h('div', { class: 'sheet__title' }, title),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onClick: () => close() }, icon('close', 18)));
  const grabber = h('div', { class: 'sheet__grabber' });
  const body = h('div', { class: 'sheet__body' }, content);
  const panel = h('div', { class: `sheet ${tall ? 'sheet--tall' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, grabber, head, body);
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  let closed = false;
  function close() {
    if (closed) return; closed = true;
    backdrop.classList.remove('is-open'); panel.classList.remove('is-open'); panel.style.removeProperty('--drag');
    document.removeEventListener('keydown', onKey);
    if (--openCount === 0) document.body.classList.remove('sheet-open');
    setTimeout(() => { backdrop.remove(); panel.remove(); onClose?.(); }, 420);
  }
  function set(node, newTitle) { body.replaceChildren(node); if (newTitle) head.firstChild.textContent = newTitle; }
  let y0 = null, ly = 0, lt = 0, v = 0;
  const down = (e) => { y0 = e.clientY; ly = e.clientY; lt = e.timeStamp; panel.classList.add('is-dragging'); e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (y0 == null) return; v = (e.clientY - ly) / Math.max(1, e.timeStamp - lt); ly = e.clientY; lt = e.timeStamp; panel.style.setProperty('--drag', `${Math.max(0, e.clientY - y0)}px`); };
  const up = (e) => { if (y0 == null) return; const dy = e.clientY - y0; y0 = null; panel.classList.remove('is-dragging'); if (dy > 120 || v > 0.6) close(); else panel.style.setProperty('--drag', '0px'); };
  for (const t of [grabber, head]) {
    t.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) down(e); });
    t.addEventListener('pointermove', move); t.addEventListener('pointerup', up); t.addEventListener('pointercancel', up);
  }
  backdrop.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  document.body.append(backdrop, panel); openCount++;
  requestAnimationFrame(() => requestAnimationFrame(() => { backdrop.classList.add('is-open'); panel.classList.add('is-open'); document.body.classList.add('sheet-open'); }));
  return { close, set, panel };
}
export const closeAllSheets = () => document.querySelectorAll('.sheet').forEach((s) => s.querySelector('.sheet__head .icon-btn')?.click());

export function confirm({ title, message, ok = 'Delete', danger = true }) {
  return new Promise((resolve) => {
    let answered = false;
    const s = openSheet({ title, onClose: () => { if (!answered) resolve(false); },
      content: h('div', { class: 'stack' },
        message && h('p', { class: 't-subhead c-2 m0' }, message),
        Button({ label: ok, variant: danger ? 'danger' : 'primary', block: true, onClick: () => { answered = true; resolve(true); s.close(); } }),
        Button({ label: 'Cancel', block: true, onClick: () => s.close() })) });
  });
}

/* ---- Toast: a small capsule under the status bar ---- */
let toastT = 0;
export function toast(msg, { action, onAction, ms = 3200 } = {}) {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: 'toast', role: 'status' }, h('span', {}, msg),
    action && h('button', { class: 'toast__act', type: 'button', onClick: () => { el.remove(); onAction?.(); } }, action));
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('is-in'));
  clearTimeout(toastT); toastT = setTimeout(() => { el.classList.remove('is-in'); setTimeout(() => el.remove(), 300); }, ms);
}

/** Small line/bar chart, monochrome. points: [{label, value}] */
export function BarChart({ points, height = 120, fmt = String, highlightLast = true }) {
  const n = points.length || 1, max = Math.max(1, ...points.map((p) => p.value)), w = 100 / n;
  const bars = points.map((p, i) => {
    const bh = Math.max(p.value > 0 ? 3 : 0, (p.value / max) * (height - 34));
    const x = i * w + w * 0.18, bw = w * 0.64, y = height - 18 - bh, last = highlightLast && i === n - 1;
    return `<rect class="chart__bar ${last ? 'chart__bar--today' : ''}" x="${x}%" y="${y}" width="${bw}%" height="${bh}" rx="3"/>
      <text class="chart__label ${last ? 'chart__label--today' : ''}" x="${i * w + w / 2}%" y="${height - 4}" text-anchor="middle">${esc(p.label)}</text>
      ${p.value > 0 ? `<text class="chart__value" x="${i * w + w / 2}%" y="${y - 5}" text-anchor="middle">${esc(fmt(p.value))}</text>` : ''}`;
  }).join('');
  return svg(`<svg class="chart" width="100%" height="${height}" role="img" aria-label="Chart">${bars}</svg>`);
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** A side-to-side row of cards that snaps, with page dots. size: 'small' | 'mid' | undefined (one card + peek). */
export function Carousel(items, { size } = {}) {
  items = items.filter(Boolean);
  const track = h('div', { class: 'hs__track' }, ...items);
  const per = size === 'small' ? 2 : size === 'mid' ? 1.5 : 1;
  const pages = Math.max(1, Math.ceil(items.length / Math.floor(per)) - (per > 1 ? Math.floor(per) - 1 : 0));
  const dots = items.length > per ? h('div', { class: 'hs__dots', 'aria-hidden': 'true' }, ...Array.from({ length: Math.min(pages, 12) }, (_, i) => h('i', { class: i === 0 ? 'on' : '' }))) : null;
  if (dots) track.addEventListener('scroll', () => {
    const max = track.scrollWidth - track.clientWidth, n = dots.children.length;
    const i = max > 0 ? Math.round((track.scrollLeft / max) * (n - 1)) : 0;
    [...dots.children].forEach((d, j) => d.classList.toggle('on', j === i));
  }, { passive: true });
  return h('div', { class: `hs ${size ? 'hs--' + size : ''}` }, track, dots);
}
/** A compact card for side-to-side rows. */
export function Mini({ top, topRight, title, sub, big, onClick }) {
  return h(onClick ? 'button' : 'div', { class: 'mini', type: onClick ? 'button' : null, onClick: onClick ? () => { haptic(); onClick(); } : null },
    (top || topRight) && h('div', { class: 'mini__top' }, h('span', {}, top), topRight),
    big != null && h('div', { class: 'mini__big' }, big),
    title && h('div', { class: 'mini__title' }, title),
    sub && h('div', { class: 'mini__sub' }, sub));
}
