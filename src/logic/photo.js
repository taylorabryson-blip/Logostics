/**
 * Read a photo or screenshot of a work schedule into shifts.
 *  1. Puter AI vision (free; signs in with your own Puter account the first time) — best for messy or handwritten schedules
 *  2. Text recognition (Tesseract, loaded the first time it's needed) — no sign-in; works for printed schedules and screenshots
 * Nothing is saved until you check the result and tap Save.
 */
const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const PUTER = 'https://js.puter.com/v2/';
const VISION = ['gpt-4o-mini', null];
const DN = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAYRE = /\b(mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b\.?/i;
const TRE = /(\d{1,2})(?:[:.](\d{2}))?\s*(a|p|am|pm|a\.m\.|p\.m\.)?\s*(?:-|–|—|to|until|til)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(a|p|am|pm|a\.m\.|p\.m\.)?/i;

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
function loadScript(src, test) {
  if (test()) return Promise.resolve(true);
  return new Promise((res) => {
    const s = document.createElement('script'); s.src = src; s.async = true; if (src.includes('jsdelivr')) s.crossOrigin = 'anonymous';
    s.onload = () => res(test()); s.onerror = () => res(false);
    document.head.appendChild(s); setTimeout(() => res(test()), 30000);
  });
}

/** Shrink to ≤1800px JPEG (phones send 12MP photos). */
export function shrink(file, max = 1800) {
  return new Promise((res, rej) => {
    if (!file || !/^image\//.test(file.type || 'image/')) return rej(new Error('Pick a photo or screenshot.'));
    const im = new Image(), u = URL.createObjectURL(file);
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u);
      c.toBlob((b) => (b ? res({ canvas: c, blob: b, file: new File([b], 'schedule.jpg', { type: 'image/jpeg' }), url: c.toDataURL('image/jpeg', 0.85) }) : rej(new Error('Couldn’t open that photo.'))), 'image/jpeg', 0.85);
    };
    im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Couldn’t open that photo. Try a screenshot.')); };
    im.src = u;
  });
}

function hm(h, m, ap, ref) {
  h = +h; m = +(m || 0); if (h > 24 || m > 59) return null;
  ap = String(ap || '').toLowerCase().replace(/\./g, '');
  if (ap.startsWith('p') && h < 12) h += 12; if (ap.startsWith('a') && h === 12) h = 0;
  if (!ap && ref === undefined && h >= 1 && h <= 6) h += 12;
  return h * 60 + m;
}
export function parseTimes(s) {
  const x = TRE.exec(s); if (!x) return null;
  const a = hm(x[1], x[2], x[3] || (x[6] && !x[3] && +x[1] <= +x[4] ? x[6] : '')); let b = hm(x[4], x[5], x[6]);
  if (a === null || b === null) return null;
  if (!x[6] && b <= a) b += 12 * 60; if (b <= a) b += 24 * 60;
  if (b - a > 16 * 60 || b - a < 30) return null;
  const f = (n) => `${String(Math.floor(n / 60) % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  return { s: f(a), e: f(b) };
}
function dayFromDate(s, weekStart) {
  const m = /\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/.exec(s); if (!m || !weekStart) return -1;
  const d = new Date(weekStart.getFullYear(), +m[1] - 1, +m[2], 12), diff = Math.round((d - weekStart) / 864e5);
  return diff >= 0 && diff < 7 ? diff : -1;
}
export function scheduleFromText(text, weekStart) {
  const lines = String(text || '').split(/\n+/).map((l) => l.replace(/[|]/g, ' ').trim()).filter(Boolean), out = [];
  let cur = -1;
  for (const l of lines) {
    const dm = DAYRE.exec(l); let d = dm ? DN.indexOf(dm[1].slice(0, 3).toLowerCase()) : -1;
    if (d < 0) d = dayFromDate(l, weekStart);
    if (d >= 0) cur = d;
    if (/\b(off|day off|no shift|closed)\b/i.test(l) && !TRE.test(l)) { if (d >= 0) cur = -1; continue; }
    const t = parseTimes(l);
    if (t && cur >= 0) { if (!out.some((o) => o.d === cur && o.s === t.s)) out.push({ d: cur, s: t.s, e: t.e, b: 0 }); if (d < 0) cur = -1; }
  }
  return out;
}
const jsonOf = (t) => { try { const m = String(t).match(/\{[\s\S]*\}/); return m ? JSON.parse(m[0]) : null; } catch { return null; } };
const textOf = (r) => (typeof r === 'string' ? r : r?.message?.content?.[0]?.text ?? r?.message?.content ?? r?.text ?? String(r ?? ''));

async function vision(prompt, img) {
  if (!(await loadScript(PUTER, () => !!(window.puter && window.puter.ai)))) throw new Error('load');
  let last = null;
  for (const m of VISION) {
    for (const media of [img.url, img.file]) {
      try { const r = await withTimeout(window.puter.ai.chat(prompt, media, m ? { model: m } : {}), 60000); const t = String(textOf(r)).trim(); if (jsonOf(t)) return t; last = new Error('empty'); }
      catch (e) { last = e; if (/auth|sign|cancel|closed|login/i.test(String(e && (e.message || e.error || e)))) throw e; }
    }
  }
  throw last || new Error('none');
}
async function ocr(img, onP) {
  if (!navigator.onLine && !window.Tesseract) throw new Error('offline');
  if (!(await loadScript(TESS, () => !!window.Tesseract))) throw new Error('ocr-load');
  const r = await withTimeout(window.Tesseract.recognize(img.canvas || img.file, 'eng', { logger: (m) => { try { if (onP && m.status === 'recognizing text') onP(Math.round(m.progress * 100)); } catch { /* ok */ } } }), 120000);
  return (r && r.data && r.data.text) || '';
}

/** file → {list:[{d,s,e,b}], how:'ai'|'ocr'} */
export async function readSchedule(file, weekStart, { useAI = true, status } = {}) {
  const say = (m) => { try { status && status(m); } catch { /* ok */ } };
  say('Opening the photo…');
  const img = await shrink(file);
  if (useAI) {
    const prompt = `This is a photo of a work schedule. List every shift for the week starting Monday ${weekStart.toDateString()}. Reply with JSON only: {"shifts":[{"day":"Mon","start":"HH:MM","end":"HH:MM","break":0}]} using 24-hour times and day names Mon Tue Wed Thu Fri Sat Sun. Skip days off. If a break is not shown use 0. If you cannot read it reply {"shifts":[]}.`;
    try {
      say('Reading it with AI…');
      const j = jsonOf(await vision(prompt, img));
      const L = ((j && j.shifts) || []).map((x) => {
        const d = DN.indexOf(String(x.day || '').slice(0, 3).toLowerCase());
        const tt = parseTimes(`${x.start || ''}-${x.end || ''}`) || { s: String(x.start || '').padStart(5, '0'), e: String(x.end || '').padStart(5, '0') };
        return { d, s: tt.s, e: tt.e, b: Math.max(0, Math.min(240, +x.break || 0)) };
      }).filter((x) => x.d >= 0 && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.s) && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.e));
      if (L.length) return { list: L, how: 'ai' };
    } catch { /* fall through to text recognition */ }
  }
  say('Reading the text on the photo…');
  try { const text = await ocr(img, (p) => say(`Reading the text on the photo… ${p}%`)); return { list: scheduleFromText(text, weekStart), how: 'ocr' }; }
  catch (e) { throw new Error(/offline/.test(e.message) ? 'You’re offline. Reading a photo needs a connection.' : 'Couldn’t read that photo. Try a closer, straighter photo or a screenshot.'); }
}
