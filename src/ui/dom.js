/**
 * Minimal DOM builder. h('div', { class: 'card', onClick }, child, [children])
 * Strings become text nodes (never innerHTML) so user data can't inject markup.
 */
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'xlink:href', 'poster']);
/** Only http(s), relative, in-app (#) and image data URLs are allowed in links/sources. */
export function safeUrl(v) {
  const s = String(v).trim();
  if (/^(https?:|#|\/|\.\/|assets\/|mailto:|tel:|blob:)/i.test(s)) return s;
  if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(s)) return s;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) return s; // relative path
  return '#';
}

export function h(tag, props = {}, ...children) {
  if (/^(script|iframe|object|embed|base|meta|link)$/i.test(tag)) throw new Error(`h(): <${tag}> is not allowed`);
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; }
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value' || k === 'checked') el[k] = v;
    else if (/^on/i.test(k) || k === 'srcdoc') continue; // never string event handlers
    else if (URL_ATTRS.has(k.toLowerCase())) el.setAttribute(k, safeUrl(v));
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of [children].flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

/** Parse a TRUSTED static SVG string (icons/charts we generate) into a node. */
export function svg(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  scrub(t.content);
  return t.content.firstElementChild;
}

/** Belt and braces for svg(): drop scripts, event handlers and script URLs. */
export function scrub(root) {
  root.querySelectorAll('script, foreignObject, iframe, object, embed').forEach((n) => n.remove());
  root.querySelectorAll('*').forEach((n) => {
    for (const a of [...n.attributes]) {
      if (/^on/i.test(a.name) || (/(^|:)href$|^src$/i.test(a.name) && /^\s*(javascript|data:text|vbscript)/i.test(a.value))) n.removeAttribute(a.name);
    }
  });
  return root;
}
