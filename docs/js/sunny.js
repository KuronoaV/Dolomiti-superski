// The sun on the pistes: a line on the page of a run or a hut, and the map with an hour to slide along.
import { S, $, today, rome, hm, nextDay } from './core.js';
import { Sun, sunAt, midnight } from './sun.js';
import { loadBuffer } from './store.js';
import { gunzip } from './gunzip.js';
import { metres } from './net.js';
import { t } from './i18n.js';
import { h, svg } from './ui.js';
import { close, redraw, toast } from './sheet.js';

let sun = null, asked = null;
/** Read once, when the first page needs it. */
export function loadSun() { asked ||= loadBuffer('data/sun.gz').then(gunzip).then((b) => { sun = new Sun(b, S.net.edges.length); redraw('place'); return sun; }).catch(() => { asked = null; return null; }); return asked; }

const EARLY = 420, LATE = 1080;
function words(list) {
  if (!list.length) return t('sunNone'); if (list.length === 1 && list[0][0] <= EARLY && list[0][1] >= LATE) return t('sunAll');
  return list.map(([a, b]) => (a <= EARLY ? t('sunTill', { t: hm(b) }) : b >= LATE ? t('sunFrom', { t: hm(a) }) : `${hm(a)}–\u2060${hm(b)}`)).join(', ');
}
/** For the facts of a page: [name, hours], or null while it is not known. edges: of the whole run; id: a place to eat */
export function sunFact({ edges = null, id = null, p }) { if (!sun) { loadSun(); return null; } const x = edges ? sun.ofEdges(edges, today(), p) : sun.ofPlace(id, today(), p); return x && [t('sunT'), words(x)]; }

// ---------------------------------------------------------------- on the map
const FROM = 480, TO = 1020, cuts = new WeakMap();
/** An edge in as many pieces as it has points. */
function pieces(e, n) {
  let c = cuts.get(e); if (c) return c; const L = [0], l = e.line; for (let i = 1; i < l.length; i++) L.push(L[i - 1] + metres(...l[i - 1], ...l[i])); const all = L[L.length - 1], at = (s) => { let i = 1; while (i < L.length - 1 && L[i] < s) i++; const f = L[i] === L[i - 1] ? 0 : (s - L[i - 1]) / (L[i] - L[i - 1]); return [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * f, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * f]; };
  c = Array.from({ length: n }, (_, k) => { const a = k / n * all, b = (k + 1) / n * all; return [at(a), ...l.filter((_, i) => L[i] > a && L[i] < b), at(b)]; }); cuts.set(e, c); return c;
}
/** The stretches of piste that lie in the sun at a minute of the day. */
export function litLines(min, date) {
  const out = [], zero = midnight(date) + min * 60000, here = sunAt(zero, 11.9, 46.5); if (here.up <= 0) return out;
  for (const e of S.net.edges) { const [a, b] = sun.points(e.id); if (a === b || S.net.pistes[e.piste].freeride) continue; const s = { az: here.az + (e.line[0][0] - 11.9) * 1.1, up: here.up }, cut = pieces(e, b - a); let part = null; for (let i = a; i < b; i++) if (sun.reaches(i, s)) { if (part) part.push(...cut[i - a].slice(1)); else out.push(part = [...cut[i - a]]); } else part = null; } // the sun stands a little further on in the east of the map
  return out;
}
let due = 0;
export function paint() { cancelAnimationFrame(due); due = requestAnimationFrame(() => { if (S.sun && sun) S.map?.setSun(litLines(S.sun.min, S.sun.date)); }); }
const day = () => (rome().min > TO - 30 ? nextDay(today()) : today());
/** The map with the sun: from now on, or from the next morning when the day is over. */
export async function showSun(changed) {
  if (!S.map) return false; const date = day(), min = date === today() ? Math.min(TO, Math.max(FROM, Math.round(rome().min / 10) * 10)) : 600; S.sun = { date, min }; close(); changed(); const ok = await loadSun(); if (!S.sun) return false; if (!ok) { S.sun = null; toast(t('notLoaded'), 6000); } changed(); paint(); return ok;
}
/** What the bar shows besides the hour. A day that is over is followed by the new one. */
export function sunKey() { if (S.sun.date < today()) { S.sun.date = today(); paint(); } return `${S.sun.date} ${today()} ${!!sun}`; }
export function hideSun(changed) { S.sun = null; cancelAnimationFrame(due); S.map?.setSun(null); changed(); }
/** In place of the row of pages at the foot of the map. */
export function sunBar(changed) {
  const word = () => `${S.sun.date === today() ? t('today') : t('tomorrow')}, ${hm(S.sun.min)}`, slide = h('input', { type: 'range', id: 'sunTime', min: FROM, max: TO, step: 10, value: S.sun.min, 'aria-label': t('sunMap'), 'aria-valuetext': word(), oninput: (e) => { S.sun.min = +e.target.value; $('sunAt').textContent = word(); e.target.setAttribute('aria-valuetext', word()); paint(); } });
  return h('div', { class: 'glass sunbar' }, h('div', {}, svg('sun', 26), h('span', {}, h('b', { id: 'sunAt' }, word()), h('small', {}, t(sun ? 'sunMapS' : 'oneMoment'))), h('button', { class: 'round', id: 'sunOff', 'aria-label': t('close'), onclick: () => hideSun(changed) }, svg('close', 26))), slide);
}
