// Where the sun stands, and which pistes and huts it reaches: the mountains around them are in data/sun.gz, worked out from the terrain. Whether there are clouds is another matter.
const RAD = Math.PI / 180;
/** Direction (degrees from north) and height of the sun over the horizon at a moment, as seen from a place. Good to a twentieth of a degree. */
export function sunAt(ms, lon, lat) {
  const n = ms / 86400000 - 10957.5, L = (280.46 + 0.9856474 * n) % 360, g = ((357.528 + 0.9856003 * n) % 360) * RAD, l = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = (23.439 - 4e-7 * n) * RAD; // days since noon of 1 January 2000
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l)), ha = ((280.46061837 + 360.98564736629 * n + lon) % 360) * RAD - ra, la = lat * RAD;
  const up = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha)) / RAD, az = Math.atan2(-Math.sin(ha) * Math.cos(dec), Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.sin(la) * Math.cos(ha)) / RAD;
  return { az: (az + 360) % 360, up: up > -1 ? up + 0.017 / Math.tan((up + 10.3 / (up + 5.11)) * RAD) : up }; // the air lifts it a little
}
/** Midnight in Rome on a date, in milliseconds. */
export function midnight(date) { const noon = Date.parse(`${date}T12:00:00Z`), h = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' }).format(noon); return noon - h * 3600000; }

export class Sun {
  /** buf: the unpacked file; edges: how many the map has, places: how many places. Throws when the file belongs to another map. */
  constructor(buf, edges) {
    const n = new DataView(buf).getUint32(0, true), x = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), all = x.edges.reduce((a, b) => a + b, 0) + x.places.length; if (x.edges.length !== edges || buf.byteLength !== 4 + n + all * x.count) throw new Error('sun');
    Object.assign(this, { from: x.from, turn: x.turn, count: x.count, unit: x.unit }); this.wall = new Uint8Array(buf, 4 + n).slice(); for (let i = 0; i < all; i++) for (let k = 1, o = i * x.count; k < x.count; k++) this.wall[o + k] += this.wall[o + k - 1];
    this.start = new Uint32Array(edges + 1); x.edges.forEach((c, i) => { this.start[i + 1] = this.start[i] + c; }); this.place = new Map(x.places.map((id, i) => [id, this.start[edges] + i]));
  }
  /** Does the sun stand over the mountains at this point? */
  reaches(i, { az, up }) { const k = (az - this.from) / this.turn; if (up <= 0 || k < 0 || k > this.count - 1) return up > 30; const a = Math.floor(k), o = i * this.count, w = this.wall, h = a + 1 < this.count ? w[o + a] * (1 - k + a) + w[o + a + 1] * (k - a) : w[o + a]; return up > h * this.unit; }
  /** The points of an edge, first to last. */
  points(edge) { return [this.start[edge], this.start[edge + 1]]; }
  /** When at least half of these points lie in the sun on a day: [[from, to], ...] in minutes, between 7 and 18 o'clock. A gap or a glimpse of less than a quarter of an hour does not count. at: a place near them */
  hours(points, date, at) {
    if (!points.length) return null; const zero = midnight(date), out = []; let on = null;
    for (let m = 420; m <= 1080; m += 5) { const s = sunAt(zero + m * 60000, ...at); let n = 0; for (const i of points) if (this.reaches(i, s)) n++; const lit = n * 2 >= points.length && m < 1080; if (lit && on === null) on = m; if (!lit && on !== null) { const last = out[out.length - 1]; if (last && on - last[1] < 15) last[1] = m; else out.push([on, m]); on = null; } }
    return out.filter(([a, b]) => b - a >= 15);
  }
  ofEdges(ids, date, at) { return this.hours(ids.flatMap((e) => { const [a, b] = this.points(e); return Array.from({ length: b - a }, (_, i) => a + i); }), date, at); }
  /** null: not known for this place */
  ofPlace(id, date, at) { const i = this.place.get(id); return i === undefined ? null : this.hours([i], date, at); }
}
