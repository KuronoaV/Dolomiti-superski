// The figures of one day on skis, from the positions of the phone: only numbers come out, no place is kept.
import { metres } from './net.js';

const LIMIT = 36, CLEAR = 20, HOLD = 25000; // m/s (130 km/h); metres; how long a top speed waits for the news that it was a lift
export const kmh = (v) => Math.round(v * 3.6);
const fresh = () => ({ top: 0, topAt: 0, dist: 0, down: 0, ski: 0, lifts: 0 });

export class Tally {
  /** old: figures of the same day from before the app was closed */
  constructor(old) { Object.assign(this, fresh()); for (const k of Object.keys(fresh())) if (Number.isFinite(old?.[k]) && old[k] >= 0) this[k] = old[k]; this.now = null; this.few = []; this.wait = []; this.at = null; this.high = null; this.ride = null; this.road = -Infinity; }
  figures() { return Object.fromEntries(Object.keys(fresh()).map((k) => [k, Math.round(this[k] * 10) / 10])); }
  /**
   * f: { p: [lon, lat], time, acc, speed (m/s or null) }; ride: the lift somebody sits on, or null; piste(): { ele } of the piste one is on, or null.
   * The highest speed counts only when it is held over at least two seconds, agrees with the way covered, was reached on a piste and not on a lift.
   */
  add(f, ride, piste) {
    const said = Number.isFinite(f.speed) && f.speed >= 0 ? f.speed : null, last = this.few[this.few.length - 1];
    if (last && (f.time <= last.time || f.time - last.time > 16000)) this.few = []; // with Low Power Mode there are 5 to 15 s between two positions
    if (f.acc <= CLEAR) this.few.push({ ...f, speed: said }); else this.few = [];
    while (this.few.length > 2 && f.time - this.few[1].time >= 2900) this.few.shift();
    if (ride) {
      if (this.ride?.id !== ride.lift.id || ride.seen - this.ride.seen > 600000) this.ride = { id: ride.lift.id, from: ride.since, seen: ride.seen, told: false };
      this.ride.seen = ride.seen; if (!this.ride.told && ride.seen - this.ride.from > 30000) { this.ride.told = true; this.lifts++; }
      this.wait = this.wait.filter((w) => w.time < ride.since - 60000); this.now = null; this.at = null; this.high = null; this.#settle(f.time); return;
    }
    const v = this.#held(); this.now = said ?? v;
    const on = f.acc <= 40 && (this.now === null || this.now > 0.6 || !this.at) ? piste() : null;
    const a = this.few[0], b = this.few[this.few.length - 1]; if (b) b.ele = on ? on.ele : null;
    if (v > 8 && b && !on) { this.road = f.time; this.wait = []; } // fast where there is no piste: a car, a bus or a train
    if (on) {
      const falls = b && a.ele !== null && b.ele !== null && a.ele - b.ele > 0.03 * metres(...a.p, ...b.p); // up, or level beside the piste: the last metres of a lift, a road
      if (falls && f.time - this.road > 60000 && v !== null && v > 2 && v <= LIMIT && v > this.top) { this.wait = this.wait.filter((w) => w.v >= v); if (this.wait[this.wait.length - 1]?.v !== v) this.wait.push({ v, time: f.time }); }
      if (!this.at || f.time - this.at.time > 60000) { this.at = f; this.high = on.ele; }
      const m = metres(...this.at.p, ...f.p), secs = (f.time - this.at.time) / 1000;
      if (m >= Math.max(15, f.acc * 2)) { if (m / secs <= LIMIT && m / secs > 0.8) { this.dist += m; this.ski += secs; } this.at = f; } // a weak position wanders that far by itself while one stands in the queue
      if (on.ele > this.high + 5) this.high = on.ele; else if (this.high - on.ele >= 5) { if (this.high - on.ele < 150) this.down += this.high - on.ele; this.high = on.ele; }
    }
    this.#settle(f.time);
  }
  /** The speed held over the last positions, or null: the lowest that was reported, never more than the way covered allows. */
  #held() {
    const q = this.few, a = q[0], b = q[q.length - 1]; if (q.length < 2) return null;
    const secs = (b.time - a.time) / 1000; if (secs < 1.8) return null;
    const way = metres(...a.p, ...b.p) / secs;
    if (q.some((x) => x.speed === null)) return q.every((x) => x.acc <= 10) && secs >= 2.9 ? Math.min(way, ...q.flatMap((x, i) => { const y = q.slice(i + 1).find((z) => z.time - x.time >= 900); return y ? [metres(...x.p, ...y.p) / (y.time - x.time) * 1000] : []; })) : null; // a single jump is no speed
    for (let i = 1; i < q.length; i++) if (Math.abs(q[i].speed - q[i - 1].speed) / ((q[i].time - q[i - 1].time) / 1000) > 7) return null; // nobody speeds up or stops like that
    const low = Math.min(...q.map((x) => x.speed)); return way > low * 0.6 - 1.5 ? low : null; // turns make the way between two points shorter, never that much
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
