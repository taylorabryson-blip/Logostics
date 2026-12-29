/**
 * App shell: sign-in gate, hash router, floating tab bar, and one render loop.
 * Screens are pure functions of the store; any change re-renders the current screen (batched per frame).
 * Live numbers (the shift counter) update in place once a second without re-rendering.
 */
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { haptic } from '../ui/haptics.js';
import * as K from '../ui/kit.js';
import * as auth from '../core/auth.js';
import * as D from '../core/data.js';
import * as Login from '../screens/login.js';
import * as Today from '../screens/today.js';
import * as Work from '../screens/work.js';
import * as Pay from '../screens/pay.js';
import * as You from '../screens/you.js';
import { VERSION } from './version.js';

const TABS = [
  { id: 'today', label: 'Today', icon: 'home' },
  { id: 'work', label: 'Work', icon: 'briefcase' },
  { id: 'pay', label: 'Pay', icon: 'dollar' },
  { id: 'you', label: 'You', icon: 'user' },
];
const app = document.getElementById('app');
let retryTimer = 0;
let view = null, tabbar = null, lastRoute = '', pending = false, renders = [], slideDir = '';

/* Swipe left/right anywhere on a screen to move between sections, in this order. */
const PAGES = ['#/today', '#/work/jobs', '#/work/schedule', '#/work/apps', '#/work/find', '#/pay/next', '#/pay/history', '#/pay/income', '#/you'];
function pageIndex() {
  const r = route(), key = '#/' + r.parts.join('/');
  if (r.tab === 'work') return PAGES.indexOf('#/work/' + (['jobs', 'schedule', 'apps', 'find'].includes(r.parts[1]) ? r.parts[1] : r.parts[1] === 'job' ? 'jobs' : 'jobs'));
  if (r.tab === 'pay') return PAGES.indexOf('#/pay/' + (['next', 'history', 'income'].includes(r.parts[1]) ? r.parts[1] : 'next'));
  if (r.tab === 'you') return PAGES.indexOf('#/you');
  return PAGES.indexOf(key) >= 0 ? PAGES.indexOf(key) : 0;
}
function wireSwipe(el) {
  let x0 = null, y0 = 0, t0 = 0, blocked = false;
  el.addEventListener('touchstart', (e) => {
    const t = e.target;
    blocked = e.touches.length > 1 || document.body.classList.contains('sheet-open') || !!(t.closest && t.closest('.hs__track, input, textarea, select, .segmented, .week'));
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null || blocked) { x0 = null; return; }
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0, dt = Date.now() - t0; x0 = null;
    if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6 || dt > 700) return;
    const r = route(); if (r.parts[0] === 'work' && r.parts[1] === 'job') return;   // job pages use Back
    if (r.parts[0] === 'you' && r.parts[1] === 'resume') return;
    const i = pageIndex(), n = dx < 0 ? i + 1 : i - 1;
    if (n < 0 || n >= PAGES.length) return;
    haptic(); slideDir = dx < 0 ? 'l' : 'r'; location.hash = PAGES[n];
  }, { passive: true });
}

/* ---------- tab bar ---------- */
function createTabBar() {
  const items = new Map();
  const indicator = h('div', { class: 'tabbar__indicator', style: { width: `calc((100% - 8px) / ${TABS.length})` } });
  const inner = h('div', { class: 'tabbar__inner' }, indicator);
  TABS.forEach((t, i) => {
    const b = h('button', { class: 'tabbar__item', type: 'button', 'aria-label': t.label, dataset: { index: String(i) },
      onClick: () => { haptic(); if (route().tab === t.id && route().parts.length <= 1) window.scrollTo({ top: 0, behavior: 'smooth' }); else location.hash = `#/${t.id}`; } },
    icon(t.icon, 24), h('span', {}, t.label));
    items.set(t.id, b); inner.append(b);
  });
  return {
    el: h('nav', { class: 'tabbar', 'aria-label': 'Main' }, inner),
    setActive(id) {
      for (const [k, b] of items) {
        if (k !== id) { b.removeAttribute('aria-current'); continue; }
        b.setAttribute('aria-current', 'page');
        const next = `translateX(${Number(b.dataset.index) * 100}%)`;
        if (indicator.style.transform && indicator.style.transform !== next) { indicator.style.setProperty('--from', indicator.style.transform); indicator.classList.remove('is-moving'); void indicator.offsetWidth; indicator.classList.add('is-moving'); }
        indicator.style.transform = next;
      }
    },
  };
}

/* ---------- routing ---------- */
function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return ''; } });
  const tab = TABS.some((t) => t.id === parts[0]) ? parts[0] : 'today';
  return { tab, parts: parts.length ? parts : ['today'] };
}
function screenFor(r) {
  const [a, b, c] = r.parts;
  if (a === 'work' && b === 'job' && c) return Work.profile(c);
  if (a === 'work') return Work.render(b || 'jobs');
  if (a === 'pay') return Pay.render(b);
  if (a === 'you' && b === 'resume') return You.resume();
  if (a === 'you') return You.render();
  return Today.render();
}

function render() {
  pending = false;
  if (!view) return;
  if (!D.ready()) { waiting(); return; }
  /* never rebuild under someone typing in the page */
  const ae = document.activeElement;
  if (ae && view.contains(ae) && route().parts.join('/') === lastRoute && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) { ae.addEventListener('blur', schedule, { once: true }); return; }
  const now = Date.now(); renders = renders.filter((t) => now - t < 3000); renders.push(now);
  if (renders.length > 120) { console.warn('render loop stopped'); return; }
  const r = route(), key = r.parts.join('/'), same = key === lastRoute, y = window.scrollY;
  let node;
  try { node = screenFor(r); }
  catch (e) {
    console.error(e);
    node = h('div', { class: 'screen' }, K.Header({ title: 'Something went wrong' }), K.Empty({ iconName: 'info', title: 'This screen hit a snag', body: String(e && e.message || e).slice(0, 160), action: K.Button({ label: 'Go to Today', variant: 'primary', onClick: () => { location.hash = '#/today'; } }) }));
  }
  const keep = same ? [...view.querySelectorAll('.hs__track')].map((t) => t.scrollLeft) : [];
  view.replaceChildren(node);
  if (same) node.querySelectorAll('.hs__track').forEach((t, i) => { if (keep[i]) t.scrollLeft = keep[i]; });
  if (!same) { node.classList.add(slideDir ? `slide-${slideDir}` : 'screen-in'); slideDir = ''; window.scrollTo(0, 0); } else window.scrollTo(0, y);
  lastRoute = key;
  tabbar.setActive(r.tab);
  document.body.classList.toggle('hide-amounts', !!D.pref('privacyOn', false));
}
const schedule = () => { if (!pending) { pending = true; requestAnimationFrame(render); } };

/* ---------- one-time carry-over from the old app on this device ---------- */
function migrate(uid) {
  try {
    if (!D.pref('clock', null)) {
      const v = JSON.parse(localStorage.getItem('lg_clock_' + uid) || 'null');
      if (v && Number(v.s) > 0 && Date.now() - v.s < 36 * 36e5) D.setPref('clock', { s: v.s, job: v.job, brk: v.brk || 0, ...(v.bs ? { bs: v.bs } : {}) });
    }
    localStorage.removeItem('lg_clock_' + uid);
  } catch { /* nothing to carry */ }
}

function waiting() {
  if (!view || D.ready()) return;
  const st = D.syncState(), busy = st.status === 'restoring' || st.status === 'syncing';
  view.replaceChildren(h('div', { class: 'screen' }, K.Header({ title: 'Logostics' }),
    K.Empty({ iconName: busy ? 'rotate' : 'info', title: busy ? 'Getting your data…' : 'Can’t reach your data right now',
      body: busy ? 'Downloading your jobs, shifts, paychecks and resume.' : 'Your jobs, shifts and resume are safe on the server — it’s just not answering yet. This keeps trying on its own.',
      action: busy ? null : K.Button({ label: 'Try again', variant: 'primary', onClick: () => { D.sync().then(() => { if (D.ready()) render(); else waiting(); }); waiting(); } }) })));
}

/* ---------- start ---------- */
function startApp() {
  const s = auth.current();
  D.load(s.uid);
  view = h('main', { class: 'view' });
  tabbar = createTabBar();
  app.replaceChildren(view, tabbar.el);
  wireSwipe(view);
  D.subscribe(() => { if (D.ready()) schedule(); });
  D.onSync(() => { if (!D.ready()) waiting(); else if (route().tab === 'you') schedule(); });
  /* Nothing is shown (or editable) until your data has come down at least once — an empty screen must
     never be mistaken for "my stuff is gone", and nothing typed into it may overwrite what's on the server. */
  const first = () => D.sync().then(() => { if (D.ready()) { migrate(s.uid); render(); } else waiting(); }).catch(() => waiting());
  if (D.ready()) render(); else waiting();
  first();
  retryTimer = setInterval(() => { if (!D.ready()) first(); else clearInterval(retryTimer); }, 20000);
  window.addEventListener('hashchange', render);
  setInterval(() => { if (document.visibilityState === 'visible' && view && route().tab === 'today') Today.tick(view); }, 1000);
  /* the clock card changes state at whole minutes (next shift → "started") — refresh Today once a minute */
  setInterval(() => { if (document.visibilityState === 'visible' && route().tab === 'today') schedule(); }, 60000);
}

function showLogin() {
  document.body.classList.remove('sheet-open');
  app.replaceChildren(Login.render(() => location.reload()));
}

window.addEventListener('lg:auth-expired', () => { K.toast('Your sign-in expired — sign in again', { ms: 6000 }); auth.expire(); setTimeout(() => location.reload(), 2500); });
window.addEventListener('error', (e) => console.error('app error', e.message));
window.addEventListener('unhandledrejection', (e) => console.error('app rejection', e.reason));
document.documentElement.dataset.version = VERSION;

if (auth.current()) startApp(); else showLogin();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
