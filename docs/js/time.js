// All times are Europe/Rome wall-clock minutes after midnight, whatever the phone is set to.
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function rome(d = new Date()) {
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
export const hm = (m) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
export function nextDay(date) { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); }

/** When a plan made now would start: at once during the ski day, otherwise the next morning at 09:00. */
export function plannedStart(now) {
  if (now.min < 8 * 60) return { date: now.date, min: 9 * 60, now: false, tomorrow: false };
  if (now.min > 16 * 60 + 45) return { date: nextDay(now.date), min: 9 * 60, now: false, tomorrow: true };
  return { date: now.date, min: now.min, now: true, tomorrow: false };
}
