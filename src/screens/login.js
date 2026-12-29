/** Sign in / create account. Same accounts as before. */
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { haptic } from '../ui/haptics.js';
import * as K from '../ui/kit.js';
import * as auth from '../core/auth.js';

export function render(onDone) {
  let mode = 'in';
  const root = h('div', { class: 'login' });
  const paint = () => {
    const u = K.Input({ placeholder: 'Username', autocomplete: 'username', maxlength: 21 });
    const p = K.Input({ type: 'password', placeholder: 'Password', autocomplete: mode === 'in' ? 'current-password' : 'new-password', maxlength: 200 });
    const n = mode === 'up' ? K.Input({ placeholder: 'Your name (optional)', autocomplete: 'name', maxlength: 30 }) : null;
    const err = h('div', { class: 'err', role: 'alert' });
    const btn = K.Button({ label: mode === 'in' ? 'Sign in' : 'Create account', variant: 'primary', block: true, type: 'submit' });
    const submit = async (e) => {
      e.preventDefault(); err.textContent = ''; btn.disabled = true; btn.lastChild.textContent = mode === 'in' ? 'Signing in…' : 'Creating…';
      try {
        if (mode === 'in') await auth.signIn(u.value, p.value); else await auth.signUp(u.value, p.value, n && n.value);
        haptic('success'); onDone();
      } catch (x) { err.textContent = x.message || 'Something went wrong.'; btn.disabled = false; btn.lastChild.textContent = mode === 'in' ? 'Sign in' : 'Create account'; haptic('error'); }
    };
    root.replaceChildren(
      h('div', { class: 'login__logo' }, icon('logo', 36)),
      h('h1', { class: 't-large-title m0' }, 'Logostics'),
      h('p', { class: 't-body c-2', style: { margin: '6px 0 0' } }, 'Your shifts, your paychecks, your next job.'),
      K.Segmented({ options: [{ value: 'in', label: 'Sign in' }, { value: 'up', label: 'New account' }], value: mode, label: 'Sign in or create account', onChange: (v) => { mode = v; paint(); } }),
      h('form', { onSubmit: submit }, u, h('div', { style: { height: '10px' } }), p, n ? h('div', { style: { height: '10px' } }) : null, n, err, h('div', { style: { marginTop: '18px' } }, btn)),
      h('p', { class: 't-caption c-3 center', style: { marginTop: '28px' } }, 'Your password never leaves this device — only a secure key made from it does.'));
  };
  paint();
  return root;
}
