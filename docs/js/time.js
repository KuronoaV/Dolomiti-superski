// All times are Europe/Rome wall-clock minutes after midnight, whatever the phone is set to.
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

let last = null; // asked for hundreds of times when a list is drawn: worked out once a minute
export function rome(d = new Date()) {
  const minute = Math.floor(+d / 60000);
  if (last?.minute !== minute) {
    const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
    last = { minute, date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
  }
  return { date: last.date, min: last.min };
}
export const hm = (m) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
export function nextDay(date) { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); }

/**
 * Published opening times: rows of [first day, last day, weekdays (1 Monday; empty: every day), from, to]; a day left empty is not known.
 * Returns those of one day in minutes: [] when shut, null when nothing is published.
 */
export function openSpans(rows, date) {
  if (!rows || !rows.length) return null;
  const day = new Date(`${date}T12:00:00Z`).getUTCDay() || 7, m = (s) => +s.slice(0, 2) * 60 + +s.slice(3), out = [];
  const all = rows.filter(([a, b, days]) => (!a || date >= a) && (!b || date <= b) && (!days.length || days.includes(day))).map((r) => [m(r[3]), m(r[4])]).sort((x, y) => x[0] - y[0]);
  for (const s of all) { const last = out[out.length - 1]; if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]); else out.push(s); }
  return out;
}
/** { open: true, until } or { open: false, next: { date, min } or null (not within a week) }; null when nothing is published. */
export function openNow(rows, date, min) {
  const now = openSpans(rows, date); if (!now) return null;
  const on = now.find(([a, b]) => min >= a && min < b); if (on) return { open: true, until: on[1] };
  for (let d = date, i = 0; i < 8; i++, d = nextDay(d)) { const s = openSpans(rows, d).find(([a]) => i || a > min); if (s) return { open: false, next: { date: d, min: s[0] } }; }
  return { open: false, next: null };
}

/** When a plan made now would start: at once during the ski day, otherwise the next morning at 09:00. */
export function plannedStart(now) {
  if (now.min < 8 * 60) return { date: now.date, min: 9 * 60, now: false, tomorrow: false };
  if (now.min > 16 * 60 + 45) return { date: nextDay(now.date), min: 9 * 60, now: false, tomorrow: true };
  return { date: now.date, min: now.min, now: true, tomorrow: false };
}
