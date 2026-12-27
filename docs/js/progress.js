// Follows a GPS position along the steps of a route. Pure functions; positions are never stored or sent.
import { metres } from './net.js';
import { project } from './router.js';

export const OFF_ROUTE = 60, MAX_ACCURACY = 50, FIXES = 3;

/** state: { step, off } -> new state with distance left in the step. */
export function follow(steps, state, pos) {
  if (pos.accuracy > MAX_ACCURACY) return { ...state, weak: true };
  const d = (s) => (s.line && s.line.length > 1 ? project(s.line, pos.lon, pos.lat) : null);
  let i = state.step;
  const cur = steps[i], pc = cur && d(cur);
  let best = pc ? { i, p: pc } : null;
  // Look a little ahead: gaps in reception (tunnels, gondolas) may hide one or two steps.
  for (let j = i + 1; j < Math.min(steps.length, i + 4); j++) {
    const p = d(steps[j]);
    if (!p || p.d > OFF_ROUTE) continue;
    const endNear = pc && cur.line.length && metres(...cur.line[cur.line.length - 1], pos.lon, pos.lat) < 40;
    const started = p.t * steps[j].len > 25;
    if (!best || best.p.d > OFF_ROUTE + pos.accuracy || (endNear && started) || (started && p.d + 15 < best.p.d && best.p.t > 0.85)) { best = { i: j, p }; break; }
  }
  if (!best) return { ...state, weak: false };
  const off = best.p.d > OFF_ROUTE + pos.accuracy;
  const count = off ? (state.off || 0) + 1 : 0;
  const s = steps[best.i];
  return { step: off ? i : best.i, off: count, lost: count >= FIXES, weak: false, left: Math.max(0, s.len * (1 - best.p.t)), away: best.p.d, arrived: !off && best.i === steps.length - 1 && s.len * (1 - best.p.t) < 40 };
}
