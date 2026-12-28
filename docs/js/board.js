// What the phones of a group tell each other apart from positions: the figures of the day for the ranking, and where and when to meet. Nothing here knows where anybody is.
const num = (x, lo, hi) => (typeof x === 'number' && x >= lo && x <= hi ? x : null), text = (s, most) => String(s ?? '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim().slice(0, most).trim();
/** What is ranked: [key, highest value that can be true, unit]. In this order they stand in a note. */
export const RANKS = [['top', 130, 'km/h'], ['runs', 300, ''], ['dist', 400000, 'm'], ['down', 60000, 'm']];
/** The figures of the day (metres per second and metres) as whole numbers for a note; null if nothing was skied yet. */
export const pack = (x) => { const f = [Math.round((x.top || 0) * 3.6), x.runs || 0, Math.round(x.dist || 0), Math.round(x.down || 0)]; return f.some(Boolean) ? f : null; };
/** Figures from a note: null if they are none. */
export function readFigures(f) { if (!Array.isArray(f)) return null; const all = RANKS.map(([, most], i) => num(f[i], 0, most)); return all.includes(null) || !all.some(Boolean) ? null : Object.fromEntries(RANKS.map(([k], i) => [k, Math.round(all[i])])); }
/** The best first; the same value has the same place, and whoever has nothing yet stands last without one. rows: { n, f } */
export function ranked(rows, key) {
  const v = (r) => r.f?.[key] || 0, all = [...rows].sort((a, b) => v(b) - v(a) || a.n.localeCompare(b.n)); let place = 0;
  return all.map((r, i) => { if (!i || v(r) !== v(all[i - 1])) place = i + 1; return { ...r, v: v(r), place: v(r) ? place : null }; });
}
/** Where to meet, from a note: the name of a place on the map, its position, the time in minutes of the day or null, and when that was decided. x: it was called off. */
export function readMeet(m, made) {
  const at = num(m?.a, 1.6e9, made); if (at === null) return null; if (m.x) return { x: 1, at };
  const lon = num(m.p?.[0], -180, 180), lat = num(m.p?.[1], -90, 90), n = text(m.n, 40); if (lon === null || lat === null || !n) return null;
  return { at, n, p: [lon, lat], z: num(m.z, -500, 9000), t: Number.isInteger(m.t) ? num(m.t, 0, 1439) : null };
}
/** It holds until an hour after its time, or until the end of the day. min: minutes of the day now */
export const holds = (m, day, min) => { const late = (x) => (x + 1200) % 1440; return !!m && !m.x && m.day === day && (m.t === null || late(min) <= late(m.t) + 60); }; // the day begins at four in the morning
/** Of two words about it the later one counts; said in the same second, every phone takes the same one. */
export const newer = (a, b) => { const all = (m) => JSON.stringify([m.x, m.n, m.p, m.t]); return !b || a.at > b.at || (a.at === b.at && all(a) > all(b)); };
