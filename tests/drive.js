// A simulated skier with a simulated GPS: carves down pistes, queues at lifts, rides them, loses the signal now and then.
import { metres } from '../docs/js/net.js';

/** Repeatable random numbers. */
export function dice(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const along = (line) => { const at = [0]; for (let i = 1; i < line.length; i++) at.push(at[i - 1] + metres(...line[i - 1], ...line[i])); return at; };
function place(line, at, m, side) { // point m metres along a line, `side` metres to the right of it
  let i = 1; while (i < line.length - 1 && at[i] < m) i++;
  const [a, b] = [line[i - 1], line[i]], f = (m - at[i - 1]) / (at[i] - at[i - 1] || 1), k = 111320 * Math.cos(a[1] * Math.PI / 180);
  const dx = (b[0] - a[0]) * k, dy = (b[1] - a[1]) * 111195, L = Math.hypot(dx, dy) || 1;
  return [a[0] + (b[0] - a[0]) * f + side * dy / L / k, a[1] + (b[1] - a[1]) * f - side * dx / L / 111195];
}

/**
 * [{ time (ms), lon, lat, accuracy, step, from, to }] for a list of steps ({ k, line, ride?, lift? }).
 * opts: seed, noise (metres), carve (metres), loss: share of gondola rides without any signal
 */
export function drive(steps, { seed = 1, noise = 5, carve = 14, loss = 0.3, start = Date.UTC(2026, 11, 28, 9), rate = 1, end = null } = {}) {
  const rnd = dice(seed), gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()), out = [];
  let time = start, ex = 0, ey = 0;
  let from = 0, to = 0; // metres since the start and to the end of the step: what a follower should know
  const fix = (p, step, blur = 1, silent = false) => {
    ex = ex * 0.93 + gauss() * noise * blur * 0.36; ey = ey * 0.93 + gauss() * noise * blur * 0.36; time += 1000 / rate;
    if (!silent) out.push({ time, step, from, to, lon: p[0] + ex / (111320 * Math.cos(p[1] * Math.PI / 180)), lat: p[1] + ey / 111195, accuracy: Math.max(4, noise * blur * (0.9 + rnd() * 0.6)) });
  };
  steps.forEach((s, i) => {
    let line = s.line;
    if (!line || line.length < 2) { const a = steps[i - 1]?.line?.at(-1), b = steps[i + 1]?.line?.[0] || end; if (!a || !b) return; line = [a, b]; }
    const at = along(line), len = at[at.length - 1];
    if (s.k === 'lift') {
      const v = Math.min(6, Math.max(2, len / ((s.ride || 6) * 60))), wait = 20 + rnd() * 90, cabin = s.cabin, dark = cabin && rnd() < loss;
      from = 0; to = len;
      for (let t = 0; t < wait; t += 1 / rate) fix(line[0], i);
      for (let m = 0; m < len; m += v / rate) from = m, to = len - m, fix(place(line, at, m, 0), i, cabin ? 2.2 : 1, dark && m > 60 && m < len - 30);
    } else {
      const walk = s.k !== 'piste' || s.foot; let v = 4, m = 0, ph = rnd() * 6;
      while (m < len) { from = m; to = len - m; // speeds up, slows down, stops for a breather
        if (!walk && rnd() < 0.004) { const n = 10 + rnd() * 40; for (let t = 0; t < n; t += 1 / rate) fix(place(line, at, m, Math.sin(ph) * carve), i); }
        v = walk ? 1.1 : Math.max(3, Math.min(15, v + gauss() * 0.8)); ph += v / rate / 11;
        fix(place(line, at, m, walk ? 0 : Math.sin(ph) * carve * Math.min(1, m / 30, (len - m) / 30)), i); m += v / rate;
      }
    }
  });
  return out;
}
