/**
 * Paychecks. Income settings (synced as one document): payFrequency, nextPayday, payLag (days between the end of
 * a work period and its payday), withholdingPct, preTaxPct, retirementPct, preTaxAmt, deductions, postTaxAmt,
 * hourlyRate/hoursPerWeek (fallback when there are no shifts). Logged paychecks are `payfb` records.
 */
import * as D from '../core/data.js';
import * as Jobs from './jobs.js';
import * as Shifts from './shifts.js';
import { parseDay, startOfDay, addDays, ymd, r2, num, numId, txt, isDay, today, daysBetween } from '../core/util.js';

export const FREQ = [['weekly', 'Every week'], ['biweekly', 'Every 2 weeks'], ['semimonthly', 'Twice a month'], ['monthly', 'Every month']];
const PER_WEEK = { weekly: 1, biweekly: 2, semimonthly: 52 / 24, monthly: 52 / 12 };

export function settings() {
  const i = D.incomeSettings() || {};
  const f = PER_WEEK[i.payFrequency] ? i.payFrequency : 'weekly';
  return {
    freq: f, anchor: isDay(i.nextPayday) ? i.nextPayday : '', lag: num(i.payLag, 0, 31, 5),
    withholding: num(i.withholdingPct, 0, 100, 0), preTaxPct: num(i.preTaxPct, 0, 100, 0) + num(i.retirementPct, 0, 100, 0),
    preTaxAmt: num(i.preTaxAmt, 0, 1e6, 0), deductions: num(i.deductions, 0, 1e6, 0) + num(i.postTaxAmt, 0, 1e6, 0),
    rate: num(i.hourlyRate, 0, 1e5, 0), hours: num(i.hoursPerWeek, 0, 120, 0), other: num(i.otherIncome, 0, 1e7, 0),
  };
}

/** Paydays on or after `from` (up to n). */
export function paydays(n = 6, from = new Date()) {
  const S = settings(), a = parseDay(S.anchor); if (!a) return [];
  const t0 = startOfDay(from), out = [];
  if (S.freq === 'weekly' || S.freq === 'biweekly') {
    const step = S.freq === 'weekly' ? 7 : 14;
    let d = new Date(a); const k = Math.ceil(daysBetween(d, t0) / step); d = addDays(d, k * step);
    while (+d < +t0) d = addDays(d, step);
    for (let i = 0; i < n; i++) out.push(addDays(d, i * step));
    return out;
  }
  const dd = a.getDate(), days = S.freq === 'monthly' ? [dd] : [dd, dd <= 15 ? dd + 15 : dd - 15].sort((x, y) => x - y);
  for (let y = t0.getFullYear(), m = t0.getMonth(); out.length < n; m++) {
    for (const day of days) {
      const last = new Date(y, m + 1, 0).getDate(), d = new Date(y, m, Math.min(day, last));
      if (+d >= +t0 && out.length < n) out.push(d);
    }
  }
  return out;
}
export function lastPayday(before = new Date()) {
  const S = settings(); if (!S.anchor) return null;
  const back = S.freq === 'monthly' ? 32 : S.freq === 'semimonthly' ? 17 : S.freq === 'biweekly' ? 15 : 8;
  const L = paydays(4, addDays(before, -back)).filter((d) => +d < +startOfDay(before));
  return L.length ? L[L.length - 1] : null;
}

/** The work period a payday pays for: [start, end) */
export function periodFor(payday) {
  const S = settings(), end = addDays(startOfDay(payday), -S.lag + 1);   // the period includes the day `lag` days before payday
  let start;
  if (S.freq === 'weekly') start = addDays(end, -7);
  else if (S.freq === 'biweekly') start = addDays(end, -14);
  else { const prev = paydays(1, addDays(payday, S.freq === 'monthly' ? -33 : -18))[0]; start = prev ? addDays(startOfDay(prev), -S.lag + 1) : addDays(end, S.freq === 'monthly' ? -30 : -15); }
  return { start, end };
}

/** Hours and gross pay for a period: logged shifts plus scheduled shifts still to come. */
export function grossFor(period) {
  const now = new Date();
  const logged = Shifts.inRange(period.start, period.end);
  let hours = 0, gross = 0, tips = 0;
  for (const s of logged) { hours += s.h || 0; gross += s.pay || 0; tips += s.tips || 0; }
  const clk = Shifts.clock();
  if (clk && clk.s >= +period.start && clk.s < +period.end) { const h = Shifts.worked(clk) / 36e5; hours += h; gross += Shifts.liveEarned(clk); }
  let planned = 0, plannedPay = 0;
  for (const x of Shifts.scheduled(new Date(Math.max(+period.start, +now)), period.end)) {
    if (clk && Math.abs(x.start - clk.s) < 6 * 36e5) continue;
    const h = Shifts.scheduledHours(x), j = Jobs.find(x.job) || Jobs.primary();
    planned += h; plannedPay += h * Jobs.hourly(j, ymd(x.start));
  }
  /* overtime: hours past 40 in a week earn half again on top */
  let ot = 0;
  for (let m = new Date(period.start); +m < +period.end; m = addDays(m, 7)) {
    const wk = Shifts.inRange(m, addDays(m, 7)).reduce((s, x) => s + (x.h || 0), 0);
    if (wk > 40) { const j = Jobs.primary(); ot += (wk - 40) * Jobs.hourly(j) * 0.5; }
  }
  const salaried = Jobs.active().filter((j) => j.type === 'salary');
  let salary = 0;
  if (salaried.length) { const days = daysBetween(period.start, period.end); salary = salaried.reduce((s, j) => s + (Jobs.currentPay(j) / 365) * days, 0); }
  return { hours: r2(hours), gross: r2(gross + ot + salary), planned: r2(planned), plannedPay: r2(plannedPay), tips: r2(tips), overtime: r2(ot), salary: r2(salary), shifts: logged.length };
}

export function net(gross) {
  const S = settings(), g = Math.max(0, gross);
  const pre = Math.min(g, (g * Math.min(100, S.preTaxPct)) / 100 + S.preTaxAmt);
  const taxes = ((g - pre) * Math.min(100, S.withholding)) / 100;
  const net_ = Math.max(0, g - pre - taxes - S.deductions);
  return { gross: r2(g), pre: r2(pre), taxes: r2(taxes), deductions: r2(Math.min(S.deductions, g - pre - taxes)), net: r2(net_) };
}

/** The next paycheck: when, which days it covers, and what it should be (now, and once the schedule is worked). */
export function nextCheck() {
  const pd = paydays(1)[0]; if (!pd) return null;
  const period = periodFor(pd), g = grossFor(period);
  let expected = g.gross + g.plannedPay;
  let basis = 'shifts';
  if (!(expected > 0) && !g.shifts) {
    const S = settings(), weeks = daysBetween(period.start, period.end) / 7, j = Jobs.primary();
    const r = (j && Jobs.hourly(j)) || S.rate, h = S.hours || (j && j.hrs) || 0;
    if (r > 0 && h > 0) { expected = r * h * weeks; basis = 'usual'; }
  }
  const sofar = net(g.gross), full = net(expected);
  const fb = history().slice(0, 6).filter((x) => x.estimate > 0 && x.actual > 0);
  const err = fb.length ? fb.reduce((s, x) => s + Math.abs(x.actual / x.estimate - 1), 0) / fb.length : 0.08;
  const band = Math.max(0.04, Math.min(0.3, err));
  return { payday: pd, period, hours: g, sofar, full, basis, low: r2(full.net * (1 - band)), high: r2(full.net * (1 + band)), days: daysBetween(new Date(), pd) };
}

/* ---------- logged paychecks ---------- */
export function history() {
  return D.list('payfb').filter((x) => x && num(x.actual, 0, 1e8, 0) > 0).map((x) => Object.assign({}, x, { actual: Number(x.actual), estimate: Number(x.estimate) || 0 }))
    .sort((a, b) => String(b.payday || b.createdAt || '').localeCompare(String(a.payday || a.createdAt || '')));
}
export function logCheck({ payday, actual, note, hours }) {
  const a = num(actual, 0.01, 1e8, 0); if (!a) throw new Error('Enter the amount you were paid.');
  const pd = isDay(payday) ? payday : today();
  const n = nextCheck(), est = n && ymd(n.payday) === pd ? n.full.net : estimateFor(pd);
  const id = numId();
  const rec = {
    id, payday: pd, actual: r2(a), estimate: r2(est), base: r2(est), low: n ? n.low : 0, high: n ? n.high : 0,
    error: r2(a - est), pctError: est > 0 ? r2(((a - est) / est) * 100) : 0, withinRange: n ? a >= n.low && a <= n.high : false,
    note: txt(note, 140), hours: num(hours, 0, 500, 0) || undefined, createdAt: new Date().toISOString(),
  };
  D.put('payfb', rec);
  D.put('transactions', { id: numId(), type: 'income', amount: r2(a), category: 'Paycheck', description: txt(note, 80) || `Paycheck${(Jobs.primary() || {}).employer ? ' · ' + Jobs.primary().employer : ''}`, date: pd + 'T12:00:00', hasTime: false, createdAt: new Date().toISOString(), payfb: id });
  return rec;
}
export function removeCheck(id) {
  const t = D.list('transactions').find((x) => String(x.payfb) === String(id));
  if (t) D.del('transactions', t.id);
  D.del('payfb', id);
}
function estimateFor(pd) { const d = parseDay(pd); if (!d) return 0; return net(grossFor(periodFor(d)).gross).net; }

/* ---------- money flow: where the money comes from ---------- */
export function sources(days = 90) {
  const cut = Date.now() - days * 864e5, by = new Map();
  for (const t of D.list('transactions')) {
    if (t.type !== 'income') continue;
    const at_ = new Date(t.date).getTime(); if (!(at_ >= cut)) continue;
    const k = txt(t.category || 'Other', 40) || 'Other';
    by.set(k, (by.get(k) || 0) + (Number(t.amount) || 0));
  }
  const total = [...by.values()].reduce((s, v) => s + v, 0);
  return { total: r2(total), list: [...by.entries()].map(([name, v]) => ({ name, value: r2(v), share: total ? v / total : 0 })).sort((a, b) => b.value - a.value) };
}
export function monthly(months = 6) {
  const now = new Date(), out = [];
  for (let i = months - 1; i >= 0; i--) {
    const a = new Date(now.getFullYear(), now.getMonth() - i, 1), b = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    let inc = 0, exp = 0;
    for (const t of D.list('transactions')) {
      const d = new Date(t.date); if (!(d >= a && d < b)) continue;
      if (t.type === 'income') inc += Number(t.amount) || 0; else exp += Number(t.amount) || 0;
    }
    out.push({ label: a.toLocaleDateString('en-US', { month: 'short' }), income: r2(inc), spent: r2(exp) });
  }
  return out;
}
export function addIncome({ amount, source, date, note }) {
  const a = num(amount, 0.01, 1e8, 0); if (!a) throw new Error('Enter an amount.');
  return D.put('transactions', { id: numId(), type: 'income', amount: r2(a), category: txt(source, 40) || 'Other', description: txt(note, 80), date: (isDay(date) ? date : today()) + 'T12:00:00', hasTime: false, createdAt: new Date().toISOString() });
}
export const incomeList = (n = 40) => D.list('transactions').filter((t) => t.type === 'income').sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, n);
