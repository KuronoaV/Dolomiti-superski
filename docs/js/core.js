// What all screens share: state, preferences, names. Positions live in memory only and are never written to storage; only friends.js sends one, when the skier shares it.
import { metres } from './net.js';
import { liftWindow } from './router.js';
import { fold } from './search.js';
import { findHomes } from './tour.js';
import { rome, hm, nextDay, plannedStart } from './time.js';
import { t, getLang, locale, cap, pisteKind } from './i18n.js';
import { h, svg, LIFT_ICON } from './ui.js';
import { iconUrl, POI_ICON, BOUNDS } from './style.js';

export const $ = (id) => document.getElementById(id);
const spare = new Map(); // where the browser refuses to store anything, or is full: kept until the app is closed
export const saved = {
  get(k) { if (spare.has(k)) return JSON.parse(spare.get(k)); try { return JSON.parse(localStorage.getItem(`ski.${k}`)); } catch { return null; } },
  /** false: only remembered until the app is closed */
  set(k, v) { try { if (v === null) localStorage.removeItem(`ski.${k}`); else localStorage.setItem(`ski.${k}`, JSON.stringify(v)); spare.delete(k); return true; } catch { spare.set(k, JSON.stringify(v)); return false; } },
};
export const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const today = () => rome().date;
/** The day on skis: a night out belongs to the day before. */
export const skiDay = () => rome(new Date(Date.now() - 4 * 3600000)).date;

export const S = {
  net: null, adj: null, pois: null, index: null, eat: null, passes: null, map: null, mapState: 'loading', photo: false,
  max: saved.get('max') || 2, home: saved.get('home'), pass: saved.get('pass'), voice: saved.get('voice') ?? true, shut: { lifts: new Set(), pistes: new Set() },
  gps: 'off', follow: false, compass: null, pos: null, posAt: 0, watch: null,
  from: { type: 'gps' }, to: null, when: null, route: null, routeTo: null, routeFrom: null, routeAt: null, routeRest: false, routeRide: null, trail: [], ride: null, track: null, nav: null, homeInfo: null, homeAfter: null, fail: null,
  dir: 'cw', srFrom: { type: 'gps' }, sheet: null, resume: null, update: null, sun: null,
};
{ // what was chosen earlier today
  const c = saved.get('shut');
  if (c && c.date === today()) S.shut = { lifts: new Set(c.lifts), pistes: new Set(c.pistes) }; else saved.set('shut', null);
  const r = saved.get('dest');
  if (r && r.date === today()) S.resume = r; else saved.set('dest', null);
}
/** Runs, lifts and places are remembered by their number in the map data: after a new map these numbers mean something else. */
export function sameMap() {
  const now = [S.net.lifts.length, S.net.pistes.length, S.net.edges.length, S.pois.length].join();
  if (saved.get('mapIs') !== now) { S.shut.lifts.clear(); S.shut.pistes.clear(); saved.set('shut', null); if (!S.resume?.tour) { S.resume = null; saved.set('dest', null); } saved.set('mapIs', now); } // the Sellaronda has no number
}
export const saveShut = () => saved.set('shut', S.shut.lifts.size + S.shut.pistes.size ? { date: today(), lifts: [...S.shut.lifts], pistes: [...S.shut.pistes] } : null);

// ---------------------------------------------------------------- names
export const liftOf = (id) => S.net.lifts[id], pisteOf = (id) => S.net.pistes[id];
const withNo = (name, ref) => (!ref ? name : !name ? t('liftNo', { n: ref }) : ` ${fold(name)} `.includes(` ${fold(ref)} `) ? name : `${name} (${ref})`);
/** The name of a lift or run in the language of the app: Italian where the operator or the map has one. */
export const ownName = (x) => (getLang() === 'it' && x.it) || x.name;
export const liftName = (l) => withNo(ownName(l), l.ref) || cap(t(l.type));
export const pisteName = (p) => withNo(ownName(p), p.ref);
export const placeName = (o) => (o.nm && (o.nm[getLang()] || o.nm.it)) || o.n;
export const areaName = (a) => t(a), areaShort = (a) => t(`s_${a}`);
export const niceDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const niceStamp = (ms) => { const r = rome(new Date(ms)); return r.date === today() ? hm(r.min) : `${niceDate(r.date)}, ${hm(r.min)}`; };
export const stale = () => Date.now() - S.posAt > 60000;
export const onMap = (p) => p[0] > BOUNDS[0] && p[0] < BOUNDS[2] && p[1] > BOUNDS[1] && p[1] < BOUNDS[3];
/** Where the skier is, for lists and distances. Null without a fresh position, or at home, 200 km from the pistes. */
export const mine = () => (S.pos && !stale() && onMap([S.pos.lon, S.pos.lat]) ? [S.pos.lon, S.pos.lat] : null);
/** Where lists begin: there, otherwise in the middle of the map. */
export const around = () => mine() || (S.map ? S.map.center() : homeItem()?.p || [11.8, 46.55]);
export const sameItem = (a, b) => !!a && !!b && a.type === b.type && a.id === b.id;

/** Round sign as on the slopes: the colour, and the number where there is one. The word is always written beside it. */
export const pisteSign = (d, ref = '', cls = '') => h('span', { class: `sign p${d} ${cls}`, role: 'img', 'aria-label': t(`d${d}`) }, ref && String(ref).length < 4 ? h('b', {}, String(ref)) : svg('piste', 24, 2.6));
export const liftSign = (type, cls = '') => h('span', { class: `sign lift ${cls}` }, svg(LIFT_ICON[type] || 'chair', 26));
export const plainSign = (icon, cls = '') => h('span', { class: `sign plain ${cls}` }, svg(icon, 24));
export function kindIcon(i, cls = '') {
  if (i.type === 'spot') return i.hotel ? h('span', { class: `sign pic ${cls}` }, h('img', { src: iconUrl('stay'), alt: '' })) : plainSign({ meet: 'flag', house: 'home' }[i.id] || (i.kind === 'house' ? 'home' : 'friends'), cls);
  if (i.kind === 'lift') return liftSign(i.sub, cls);
  if (i.kind === 'piste') return pisteSign(i.d, i.ref, cls);
  const o = i.type === 'poi' ? S.pois[i.id] : null, n = o && o.star ? 'star' : POI_ICON[i.kind];
  if (n && n !== 'peak') return h('span', { class: `sign pic ${cls}` }, h('img', { src: iconUrl(n), alt: '' }));
  return plainSign({ town: 'town', hamlet: 'town', pass: 'pass', peak: 'peaks' }[i.kind] || 'flag', cls);
}
export function itemName(i) {
  if (!i) return t('choose');
  if (i.type === 'gps') return t('myPos');
  if (i.type === 'spot') return i.time ? `${i.name}, ${niceStamp(i.time)}` : i.name;
  if (i.type === 'lift') return liftName(liftOf(i.id));
  if (i.type === 'piste') return pisteName(pisteOf(i.id));
  return placeName(S.pois[i.id]) || cap(t(i.kind));
}
/** For a place without a name of its own (toilets, defibrillators): the closest thing that has one. */
function beside(i) {
  if (i.by !== undefined) return i.by;
  let d = 400; i.by = null;
  for (const x of S.index) {
    if (!x.name || !['lift', 'hut', 'food', 'bar', 'town', 'hamlet'].includes(x.kind)) continue;
    const top = x.kind === 'lift' ? S.net.nodes[liftOf(x.id).b] : null, m = Math.min(metres(...i.p, ...x.p), top ? metres(...i.p, top.lon, top.lat) : Infinity);
    if (m < d) { d = m; i.by = x; }
  }
  return i.by;
}
export function itemSub(i) {
  if (i.type === 'spot') return i.town || t({ meet: 'meetT', house: 'homeTown' }[i.id] || 'spotT');
  if (i.type === 'poi' && !placeName(S.pois[i.id])) { // the title already says what it is
    const by = beside(S.index.find((x) => x.type === 'poi' && x.id === i.id) || i);
    if (by) return cap(t('beside', { n: itemName(by) }));
    if (i.area && i.area !== 'other') return areaName(i.area);
  }
  if (i.kind === 'tickets') return areaShort(i.area); // the name says what it is
  const e = i.type === 'poi' && eatOf(S.pois[i.id]), bits = [i.kind === 'lift' ? t(i.sub) : i.kind === 'piste' ? pisteKind(i.d) : e && e.t ? t(`ty_${e.t}`) : t(i.type === 'poi' && i.kind === 'hut' && !e ? 'lodging' : i.kind)];
  if (cap(bits[0]) === itemName(i)) bits.pop(); // a place without a name is called by its kind already
  if (i.area && i.area !== 'other') bits.push(areaShort(i.area));
  return cap(bits.join(', '));
}
export const item = (type, id) => (type === 'spot' ? houseItem() : S.index.find((i) => i.type === type && i.id === id)) || (type === 'lift' ? { type, kind: 'lift', id, sub: liftOf(id).type, area: liftOf(id).area, p: [S.net.nodes[liftOf(id).a].lon, S.net.nodes[liftOf(id).a].lat] } : type === 'piste' ? { type, kind: 'piste', id, d: pisteOf(id).d, area: pisteOf(id).area, p: S.net.edges[pisteOf(id).edges[0]].line[0] } : null);

/** What is known about a place to eat, or null. */
export const eatOf = (o) => (o && o.e !== undefined && S.eat && S.eat.places[o.e]) || null;

// ---------------------------------------------------------------- the finish of the day: kept as a name, never as a position; a hotel that gave its link comes with the place that stands in it
let places = null, placesOf = null; export const homePlaces = () => { if (placesOf !== S.index) { placesOf = S.index; places = findHomes(S.index); } return places; };
let homeKey = null, homeHit = null, houseKey = null, houseHit = null;
/** The house whose link was opened on this phone, if there was one: it stays in the lists also while the day ends somewhere else. */
export const houseItem = () => { const w = S.home?.t === 'house' ? S.home : saved.get('house'); return w?.p && w.n && S.index ? houseOf(w) : null; };
export function houseOf({ n, p }) { const key = JSON.stringify([n, p]); if (key !== houseKey) { houseKey = key; houseHit = { type: 'spot', kind: 'house', id: 'house', name: n, p, ...lies(p) }; } return houseHit; }
export function homeItem() {
  const w = S.home; if (!w || !S.index) return null; if (w.t === 'house') return houseItem();
  const key = JSON.stringify(w);
  if (key !== homeKey) { homeKey = key; homeHit = S.index.find((i) => i.type === w.t && i.kind === w.k && i.area === w.a && i.name === w.n && (i.ref || '') === (w.r || '')) || null; }
  return homeHit;
}
/** The area of a house, about how high it stands (like the closest place, station or junction of runs, farther out like the next village), and whether it stands in a village. */
export function lies(p) {
  let z, m = 500, area = '', near = Infinity, village, v = 2500; const by = (d, h) => { if (Number.isFinite(h) && d < m) { m = d; z = h; } };
  for (const i of S.index) { const d = metres(...p, ...i.p); if (i.type === 'lift' && d < near) { near = d; area = i.area; } if (i.type === 'poi' && !['peak', 'pass'].includes(i.kind)) { by(d, i.z); if (['town', 'hamlet'].includes(i.kind) && Number.isFinite(i.z) && d < v) { v = d; village = i.z; } } }
  for (const n of S.net.nodes) by(metres(...p, n.lon, n.lat), n.ele); return { z: z ?? village, area, village: v < 1000 && Math.abs((z ?? village) - village) < 100 };
}
/** An address or a hotel from the list on the phone, as a place to go to. */
export const stayItem = ({ name, town, p, hotel }) => ({ type: 'spot', kind: 'house', id: `stay ${p}`, name, town, p, hotel, ...lies(p) });
export const homeName = () => { const i = homeItem(); return i ? itemName(i) : ''; };
export function setHome(i) { S.home = i?.kind === 'house' ? { t: 'house', n: i.name, p: i.p, ...(i.town !== undefined && { own: 1 }) } : i ? { t: i.type, k: i.kind, a: i.area, n: i.name, ...(i.ref ? { r: i.ref } : {}) } : null; saved.set('home', S.home); }

// ---------------------------------------------------------------- ski pass
export const passOf = () => (S.pass && S.passes ? S.passes.passes.find((p) => p.id === S.pass) || null : null);
export const passName = (p = passOf()) => (p ? p[getLang()] || p.en : S.pass && !S.passes ? t('passWait') : 'Dolomiti Superski');
let coverKey, cover = null;
/** The lifts of a pass by its short name; null: all of them, or a pass that is not known. */
export const liftsOf = (id) => { const p = id && S.passes?.passes.find((x) => x.id === id); return p ? new Set(p.lifts) : null; };
/** Set of lifts the chosen pass covers, or null for all of them. */
export function covered() { const p = passOf(), k = p ? p.id : ''; if (k !== coverKey) { coverKey = k; cover = p ? new Set(p.lifts) : null; } return cover; }

// ---------------------------------------------------------------- lift status and times
export function hoursText(l, date = today()) {
  const w = liftWindow(l, date);
  if (!w.known) return t('hoursUnknown');
  if (!w.open) return t('notToday');
  return w.spans.map(([a, b]) => `${hm(a)}–\u2060${hm(b)}`).join(', ');
}
/** A time that was chosen counts until it is over; "now" is always now. */
export function when() {
  const w = S.when, now = rome(); if (w && !w.now && (w.date < now.date || (w.date === now.date && w.min < now.min - 10))) S.when = null;
  return S.when ? (S.when.now ? { ...now, now: true } : S.when) : plannedStart(now);
}
export const startTime = () => { const w = when(); return w.now ? { ...rome(), now: true } : w; };
export { rome, hm, nextDay };
