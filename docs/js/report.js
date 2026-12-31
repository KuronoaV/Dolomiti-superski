// What a report about a mistake says, as the end of a link: written and read here, without any page. Nothing in it is trusted when it is read.
const KINDS = ['lift', 'piste', 'poi'];
/** What can be wrong, by what it is about. 'none': something that is not on the map, or the app itself. */
export const WHAT = { piste: ['gone', 'colour', 'line', 'join', 'dir', 'name', 'poi', 'other'], lift: ['gone', 'line', 'hours', 'dir', 'name', 'poi', 'other'], poi: ['shut', 'place', 'hours', 'name', 'other'], thing: ['gone', 'place', 'name', 'other'], none: ['link', 'piste', 'lift', 'poi', 'route', 'app', 'other'] }; // thing: a peak, a town, toilets, a defibrillator
const ALL = [...new Set(Object.values(WHAT).flat())], round = (v) => Math.round(v * 1e5) / 1e5;

/** Lines the way Google does it: differences of hundred-thousandths of a degree as letters. A point takes four to six of them. */
export function pack(line) {
  let out = '', x = 0, y = 0; const put = (v) => { let n = v < 0 ? ~(v << 1) : v << 1; while (n >= 32) { out += String.fromCharCode((32 | (n & 31)) + 63); n >>= 5; } out += String.fromCharCode(n + 63); };
  for (const [lon, lat] of line) { const a = Math.round(lat * 1e5), b = Math.round(lon * 1e5); put(a - y); put(b - x); y = a; x = b; } return out;
}
export function unpack(s) {
  const out = []; let i = 0, x = 0, y = 0; const get = () => { let n = 0, k = 0, c; do { c = s.charCodeAt(i++) - 63; if (!(c >= 0 && c < 64) || k > 30) throw new Error('line'); n |= (c & 31) << k; k += 5; } while (c >= 32); return n & 1 ? ~(n >> 1) : n >> 1; };
  while (i < s.length && out.length < 2000) { y += get(); x += get(); out.push([round(x / 1e5), round(y / 1e5)]); } return out;
}
/** Fewer points for the same line, never more than `off` metres beside it. */
export function thin(line, off = 4) {
  if (line.length < 3) return line; const ky = 111195, kx = ky * Math.cos(line[0][1] * Math.PI / 180), keep = new Set([0, line.length - 1]), todo = [[0, line.length - 1]];
  while (todo.length) { const [a, b] = todo.pop(), [ax, ay] = line[a], dx = (line[b][0] - ax) * kx, dy = (line[b][1] - ay) * ky, L = dx * dx + dy * dy; let far = off, at = -1; for (let i = a + 1; i < b; i++) { const px = (line[i][0] - ax) * kx, py = (line[i][1] - ay) * ky, s = L ? Math.max(0, Math.min(1, (px * dx + py * dy) / L)) : 0, d = Math.hypot(px - s * dx, py - s * dy); if (d > far) { far = d; at = i; } } if (at > 0) { keep.add(at); todo.push([a, at], [at, b]); } }
  return line.filter((p, i) => keep.has(i));
}
/** The last metres of the way done, across its pieces: [lines], the newest last. */
export function tail(lines, most) {
  const out = []; let left = most; for (let k = lines.length - 1; k >= 0 && left > 0; k--) { const l = lines[k], part = [l[l.length - 1]]; for (let i = l.length - 2; i >= 0 && left > 0; i--) { const m = Math.hypot((l[i][0] - l[i + 1][0]) * 76500, (l[i][1] - l[i + 1][1]) * 111195); part.unshift(l[i]); left -= m; } if (part.length > 1) out.unshift(part); } return out;
}

const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), text = (s, n) => String(s ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, n);
/** r: { what, k, name, area, at: [lon, lat], right, more, here: [lon, lat, accuracy], way: [lines], route, map } */
export function write(r) {
  const p = (x) => x && [round(x[1]), round(x[0]), ...(x[2] ? [Math.round(x[2])] : [])]; return b64(JSON.stringify({ v: 1, w: r.what, k: r.k, n: r.name && text(r.name, 80), a: r.area, at: p(r.at), x: r.right, t: r.more ? text(r.more, 300) : undefined, p: p(r.here), l: r.way?.length ? r.way.map((l) => pack(thin(l))) : undefined, r: r.route && text(r.route, 160), d: r.map }));
}
/** Read again, or null if it is none. */
export function read(s) {
  try {
    const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(String(s).slice(0, 20000).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))); if (j?.v !== 1 || !ALL.includes(j.w)) return null;
    const p = (x) => (Array.isArray(x) && Number.isFinite(x[0]) && Number.isFinite(x[1]) && Math.abs(x[0]) <= 90 && Math.abs(x[1]) <= 180 ? [x[1], x[0], Number.isFinite(x[2]) ? x[2] : null] : null);
    const way = (Array.isArray(j.l) ? j.l.slice(-200) : []).map((l) => unpack(String(l).slice(0, 12000))).filter((l) => l.length > 1 && l.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90));
    return { what: j.w, k: KINDS.includes(j.k) ? j.k : null, name: text(j.n, 80), area: /^[a-z]{3,14}$/.test(j.a) ? j.a : null, at: p(j.at), right: [1, 2, 3].includes(j.x) ? j.x : null, more: text(j.t, 300), here: p(j.p), way, route: text(j.r, 160), map: /^\d{4}-\d\d-\d\d$/.test(j.d) ? j.d : null };
  } catch { return null; }
}
