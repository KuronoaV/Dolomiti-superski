// The figures of one day on skis, from the positions of the phone: only numbers come out, no place is kept.
import { metres } from './net.js';
import { locate } from './router.js';
import { fold } from './search.js';

const LIMIT = 36, CLEAR = 20, HOLD = 25000; // m/s (130 km/h); metres; how long a top speed waits for the news that it was a lift
export const kmh = (v) => Math.round(v * 3.6);
/** A run can be mapped in several parts, some without the number or with another accent: by its name it is one, as long as all of them together. */
const lengths = new WeakMap(), runKey = (r) => (!r.connection && !r.foot && (r.name || r.ref) ? `${fold(r.name) || r.ref}|${r.area}` : null);
function wholeRun(net, key) { let all = lengths.get(net); if (!all) { all = new Map(); for (const r of net.pistes) { const k = runKey(r); if (k) all.set(k, (all.get(k) || 0) + r.len); } lengths.set(net, all); } return all.get(key) || 0; }
/** The piste under the skis: the height there, and which run it is. Where two runs lie side by side or share the snow, one stays on the run one came on. was: that run. */
export function under(net, p, was) {
  const all = locate(net, ...p, { reach: 45, liftReach: 0 }).edges; if (!all.length) return null;
  const run = (x) => runKey(net.pistes[x.e.piste]), x = (was && all.find((y) => y.d <= all[0].d + 15 && run(y) === was)) || all[0], a = net.nodes[x.e.a].ele, b = net.nodes[x.e.b].ele;
  return { ele: a + (b - a) * x.t, run: run(x), len: wholeRun(net, run(x)) };
}
const fresh = () => ({ top: 0, topAt: 0, dist: 0, down: 0, ski: 0, lifts: 0, runs: 0 });

export class Tally {
  /** old: figures of the same day from before the app was closed */
  constructor(old) { Object.assign(this, fresh()); for (const k of Object.keys(fresh())) if (Number.isFinite(old?.[k]) && old[k] >= 0) this[k] = old[k]; for (const k of ['rode', 'part', 'partAt']) this[k] = Number.isFinite(old?.[k]) ? old[k] : 0; this.now = null; this.few = []; this.wait = []; this.at = null; this.high = null; this.ride = this.sat = this.seen = null; this.slow = false; this.road = -Infinity; this.done = new Map(); this.low = Infinity; this.last = null; }
  /** The figures and what is needed to count neither the present lift nor the present run twice after a restart: when it was last ridden, the metres done on the run and when. No place. */
  kept() { const m = this.done.get(this.last); return { ...this.figures(), rode: this.sat?.seen || 0, part: m === Infinity ? 1e9 : Math.round(m || 0), partAt: m ? this.at?.time || 0 : 0 }; }
  figures() { return Object.fromEntries(Object.keys(fresh()).map((k) => [k, Math.round(this[k] * 100) / 100])); }
  /**
   * f: { p: [lon, lat], time, acc, speed (m/s or null) }; ride: the lift somebody sits on, or null; piste(was): what `under` says, was: the run one was on.
   * The highest speed counts only when two readings in a row have it, the three seconds around them agree with the way covered, and it was reached on a piste and not on a lift.
   */
  add(f, ride, piste) {
    const said = Number.isFinite(f.speed) && f.speed >= 0 ? f.speed : null, last = this.few[this.few.length - 1];
    if (last && (f.time <= last.time || f.time - last.time > 16000)) this.few = []; // with Low Power Mode there are 5 to 15 s between two positions
    if (f.acc <= CLEAR) this.few.push({ ...f, speed: said }); else this.few = [];
    while (this.few.length > 2 && f.time - this.few[1].time >= 2900) this.few.shift();
    if (ride) {
      if (this.ride?.id !== ride.lift.id || ride.seen - this.ride.seen > 600000) this.ride = { id: ride.lift.id, from: ride.since, seen: ride.seen };
      if (this.sat && this.sat.id !== ride.lift.id && !this.sat.fell && ride.since - this.sat.seen < 15000) this.sat.id = ride.lift.id; // two cables side by side: nobody changes lifts within seconds
      this.ride.seen = ride.seen; if (this.sat && ride.seen - this.sat.seen > 600000) this.sat = null;
      if (this.sat?.id === ride.lift.id) { this.sat.seen = ride.seen; this.low = Infinity; } else if (!this.sat && this.rode && Math.abs(ride.since - this.rode) < 120000) { this.sat = { id: ride.lift.id, seen: ride.seen, fell: 0 }; this.rode = 0; } else if (ride.seen - this.ride.from > 30000) { this.sat = { id: ride.lift.id, seen: ride.seen, fell: 0 }; this.lifts++; this.#again(); }
      this.wait = this.wait.filter((w) => w.time < ride.since - 60000); this.now = null; this.at = null; this.high = null; this.#settle(f.time); return;
    }
    const v = this.#held(); this.now = said ?? v;
    const on = f.acc <= 40 && (this.now === null || this.now > 0.6 || !this.at) ? piste(this.last) : null; if (on) this.last = on.run;
    const a = this.few[0], b = this.few[this.few.length - 1]; if (b) b.ele = on ? on.ele : null;
    if (on) this.seen = f.time; if (v > 8 && b && !on && f.time - (this.seen || 0) > 6000) { this.road = f.time; this.wait = []; } // fast where there is no piste, and not only for a moment at the edge of a wide one: a car, a bus or a train
    if (on) {
      const falls = b && a.ele !== null && b.ele !== null && a.ele - b.ele > 0.03 * metres(...a.p, ...b.p); // up, or level beside the piste: the last metres of a lift, a road
      if (falls && f.time - this.road > 60000 && v !== null && v > 2 && v <= LIMIT && v > this.top) { this.wait = this.wait.filter((w) => w.v >= v); if (this.wait[this.wait.length - 1]?.v !== v) this.wait.push({ v, time: f.time }); }
      if (!this.at || f.time - this.at.time > 60000) { this.at = { ...f, ele: on.ele }; this.high = on.ele; }
      const m = metres(...this.at.p, ...f.p), secs = (f.time - this.at.time) / 1000;
      if (m >= Math.max(15, f.acc * 2)) { this.slow = m / secs <= 1.5; if (m / secs <= LIMIT && m / secs > 1.5 && on.ele - this.at.ele < m * 0.06) { this.dist += m; this.ski += secs; this.#run(on, m); } this.at = { ...f, ele: on.ele }; } // a weak position wanders that far by itself while one stands in the queue; slower than somebody on foot, or uphill, is not skiing
      if (on.ele > this.high + 5) this.high = on.ele; else if (this.high - on.ele >= 5) { if (this.high - on.ele < 150 && !this.slow) { this.down += this.high - on.ele; if (this.sat && (this.sat.fell += this.high - on.ele) > 30) this.sat = this.ride = null; } this.high = on.ele; } // skied down again: the same lift is a new ride
    }
    this.#settle(f.time);
  }
  /** A run is done when a good part of it was skied: 400 m, or less on a short one. Once between two lifts, so that a position that wanders to the run beside and back counts nothing twice. */
  #run(on, m) {
    if (on.ele > this.low + 60) { this.lifts++; this.#again(); } this.low = Math.min(this.low, on.ele); if (!on.run) return; // higher again: a lift that was not noticed
    if (this.part) { if (Math.abs(this.at.time - this.partAt) < 180000) this.done.set(on.run, this.part >= 1e9 ? Infinity : this.part); this.part = 0; }
    const was = this.done.get(on.run) || 0, need = Math.max(120, Math.min(400, (on.len || 0) * 0.4)); if (was + m < need) this.done.set(on.run, was + m); else if (was !== Infinity) { this.done.set(on.run, Infinity); this.runs++; }
  }
  #again() { this.done.clear(); this.low = Infinity; this.last = null; }
  /** The speed that two readings in a row had, or null: never more than the way covered over the last three seconds allows. A single reading may be a mistake of the phone. */
  #held() {
    const q = this.few, a = q[0], b = q[q.length - 1]; if (q.length < 2) return null;
    const secs = (b.time - a.time) / 1000; if (secs < 1.8) return null;
    const way = metres(...a.p, ...b.p) / secs;
    if (q.some((x) => x.speed === null)) return q.every((x) => x.acc <= 10) && secs >= 2.9 ? Math.min(way, ...q.flatMap((x, i) => { const y = q.slice(i + 1).find((z) => z.time - x.time >= 900); return y ? [metres(...x.p, ...y.p) / (y.time - x.time) * 1000] : []; })) : null; // a single jump is no speed
    for (let i = 1; i < q.length; i++) if (Math.abs(q[i].speed - q[i - 1].speed) / ((q[i].time - q[i - 1].time) / 1000) > 7) return null; // nobody speeds up or stops like that
    const [lo, hi] = q.slice(-2).map((x) => x.speed).sort((x, y) => x - y), low = q.length === 2 && secs > 4 ? Math.max(lo, Math.min(hi, 2 * way - lo)) : lo; // seconds apart, in Low Power Mode, the way between them tells how fast it was
    return way > low * 0.6 - 1.5 ? low : null; // turns make the way between two points shorter, never that much
  }
  #settle(time) { for (const w of this.wait) if (time - w.time >= HOLD && w.v > this.top) { this.top = w.v; this.topAt = w.time; } this.wait = this.wait.filter((w) => time - w.time < HOLD); }
}

/** The way done, for the map: only in memory, gone when the app is closed. Lines of [lon, lat]; a new line begins where the phone knew nothing for a while, so that no straight line is drawn across a mountain. */
export class Trace {
  constructor() { this.lines = []; this.last = null; this.odd = null; this.open = false; }
  cut() { this.open = false; this.last = this.odd = null; }
  clear() { this.lines = []; this.cut(); }
  /** Returns true when the line has changed. */
  add({ p, time, acc }) {
    if (acc > 40) return false;
    if (this.last && time > this.last.time) {
      const m = metres(...this.last.p, ...p), secs = (time - this.last.time) / 1000;
      if (m < Math.max(8, acc * 2)) { if (secs > 20) this.last = { ...this.last, time: time - 5000 }; return false; } // standing: no scribble
      if (m / secs > 45) { // a jump: believed only when the next position agrees with it
        if (!this.odd || metres(...this.odd.p, ...p) / Math.max(1, (time - this.odd.time) / 1000) > 45) { this.odd = { p, time }; return false; }
        this.cut();
      } else if (secs > 40 && m > 150) this.cut();
    } else if (this.last) return false;
    this.odd = null; this.last = { p, time };
    if (!this.open) { this.lines.push([]); this.open = true; }
    const l = this.lines[this.lines.length - 1]; l.push(p);
    if (l.length > 6000) this.lines[this.lines.length - 1] = l.filter((x, i) => i % 2 === 0 || i > l.length - 200); // a very long day: the older part a little coarser
    return true;
  }
}
