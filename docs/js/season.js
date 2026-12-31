// The season on skis: the figures of each day, kept on this phone only. A date and numbers, never a place.
const KEYS = ['top', 'dist', 'down', 'ski', 'lifts', 'runs'];
/** The winter a day belongs to: '2026/27'. From August on it is the next one. */
export const winterOf = (date) => { const y = +date.slice(0, 4) - (+date.slice(5, 7) < 8 ? 1 : 0); return `${y}/${String(y + 1).slice(2)}`; };
const fits = (f) => !!f && KEYS.every((k) => Number.isFinite(f[k]) && f[k] >= 0), only = (f) => Object.fromEntries(KEYS.map((k) => [k, f[k]]));
/** What was kept, without anything that cannot be a day. */
export const readDays = (x) => Object.fromEntries(Object.entries(x && typeof x === 'object' ? x : {}).filter(([d, f]) => /^\d{4}-\d\d-\d\d$/.test(d) && fits(f)).map(([d, f]) => [d, only(f)]));
/** The days with one more. A few metres beside a hut make no day on skis; of two records of one day (the installed app and a tab of the browser) the fuller one stays. */
export const withDay = (days, date, f) => (fits(f) && f.dist >= 300 && !(days[date]?.dist >= f.dist) ? { ...days, [date]: only(f) } : days);
/** The winters with days in them, the newest first. */
export const winters = (days) => [...new Set(Object.keys(days).map(winterOf))].sort().reverse();
/** One winter: its days, the newest first, and all of them together. */
export function sum(days, winter) {
  const list = Object.entries(days).filter(([d]) => winterOf(d) === winter).sort(([a], [b]) => (a < b ? 1 : -1)), all = (k) => list.reduce((s, [, f]) => s + f[k], 0);
  return { list, days: list.length, top: Math.max(0, ...list.map(([, f]) => f.top)), dist: all('dist'), down: all('down'), ski: all('ski'), lifts: all('lifts'), runs: all('runs') };
}
