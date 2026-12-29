/** Small shared helpers: dates, money, ids, text. No DOM, no storage. */
export const DAY = 864e5;
const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const today = () => ymd(new Date());
export const parseDay = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
export const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !!parseDay(s);
export const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const monday = (d) => { const x = startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
export const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);
export const at = (day, hm) => { const [h, m] = String(hm).split(':').map(Number); const x = new Date(day); x.setHours(h || 0, m || 0, 0, 0); return x; };
export const okTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t || ''));

export function money(n, { cents = true, sign = false } = {}) {
  const v = Number(n) || 0, a = Math.abs(v);
  const s = a.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  return (v < 0 ? '−' : sign && v > 0 ? '+' : '') + s;
}
export const money0 = (n) => money(n, { cents: Math.abs(n) < 100 && n % 1 !== 0 });
export const rate = (n, type) => type === 'salary' ? money(n, { cents: false }) + '/yr' : money(n) + '/hr';
export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const num = (v, lo = -1e12, hi = 1e12, d = 0) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : d; };

export const timeLabel = (d) => new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
export const hmLabel = (hm) => (okTime(hm) ? timeLabel(at(new Date(), hm)) : '');
export function dayLabel(d, long) {
  const n = daysBetween(new Date(), d);
  if (n === 0) return 'Today'; if (n === 1) return 'Tomorrow'; if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return new Date(d).toLocaleDateString('en-US', { weekday: 'long' });
  return new Date(d).toLocaleDateString('en-US', long ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric' });
}
export const longDate = (s) => { const d = parseDay(s); return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''; };
export const dur = (ms) => { const m = Math.max(0, Math.round(ms / 6e4)); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${pad(m % 60)}m`; };
export const inText = (ms) => { const m = Math.max(0, Math.round(ms / 6e4)); if (m < 60) return `${m} min`; const h = Math.floor(m / 60); if (h < 24) return `${h}h ${m % 60 ? pad(m % 60) + 'm' : ''}`.trim(); const d = Math.round(h / 24); return `${d} day${d === 1 ? '' : 's'}`; };

export const rid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
/** Numeric ids for synced documents (same scheme the server already has). */
let last = 0;
export const numId = () => { let n = Date.now() * 1000 + Math.floor(Math.random() * 1000); if (n <= last) n = last + 1; last = n; return n; };

/** Plain text, control characters and angle brackets removed, length-capped. */
export const txt = (s, n = 200) => [...String(s == null ? '' : s).replace(/[\u0000-\u0009\u000b-\u001f\u007f<>]/g, ' ')].slice(0, n).join('').trim();
export const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
export const plural = (n, w, p) => `${n} ${n === 1 ? w : p || w + 's'}`;
