// How the map looks: colours, symbols, and which layer shows at which zoom. Behaviour is in map.js.
import { metres } from './net.js';

export const COLORS = { 1: '#0a58ca', 2: '#d90f26', 3: '#15171b', 0: '#667085', lift: '#6a1b9a', cw: '#ff7a00', ccw: '#00963f', route: '#ffd60a', dark: '#0d2347', now: '#19d3ff', done: '#c3ccd6' };
export const BOUNDS = [11.36, 46.18, 12.54, 46.90];
const AROUND = [10.6, 45.65, 13.3, 47.45]; // coarse surroundings for the far view
const FONT = ['medium'];

// ---------------------------------------------------------------- symbols, drawn here so that nothing has to be loaded
// Flat signs without rims: a coloured shape, a white symbol exactly in its middle, and a soft shadow that sets it off from the map.
const PX = 3;
function canvas(w, h, px) {
  const c = document.createElement('canvas'); c.width = w * px; c.height = h * px;
  const g = c.getContext('2d', { willReadFrequently: true }); g.scale(px, px); g.lineCap = g.lineJoin = 'round';
  return g;
}
function paint(w, h, fn, px = PX) { const g = canvas(w, h, px); fn(g, px); return g; }
function draw(w, h, fn, px = PX) { return paint(w, h, fn, px).getImageData(0, 0, w * px, h * px); }
const path = (g, ...p) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
/** Takes a shape out of what is drawn: the colour of the sign shows through. */
const cut = (g, fn) => { g.save(); g.globalCompositeOperation = 'destination-out'; fn(); g.restore(); };
const shadow = (g, px) => { g.shadowColor = 'rgb(10 29 54 / .38)'; g.shadowBlur = 2.6 * px; g.shadowOffsetY = 0.9 * px; };

/** The middle of what a symbol really covers, measured on its own pixels: right for every shape and for the letters of every phone. A phone short of memory can refuse to hand over a drawing: then the middle of its box has to do. */
const middles = new Map();
function middle(glyph) {
  if (!middles.has(glyph)) {
    const n = 32, k = 4, g = canvas(n, n, k); g.translate(4, 4); inked(g); glyph(g);
    let d; try { d = g.getImageData(0, 0, n * k, n * k).data; } catch { return glyph.mid || [14, 14]; }
    const box = [1e9, 1e9, -1, -1];
    for (let y = 0; y < n * k; y++) for (let x = 0; x < n * k; x++) if (d[(y * n * k + x) * 4 + 3] > 127) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x + 1); box[3] = Math.max(box[3], y + 1); }
    middles.set(glyph, [(box[0] + box[2]) / 2 / k - 4, (box[1] + box[3]) / 2 / k - 4]);
  }
  return middles.get(glyph);
}
const inked = (g, color = '#fff') => { g.fillStyle = g.strokeStyle = color; g.lineWidth = 1.8; };
/** A symbol with its middle at x, y. On a layer of its own, because some have parts taken out. */
function place(g, glyph, x, y, color, scale, px) {
  const [mx, my] = middle(glyph), l = canvas(28, 28, px); l.translate(x, y); l.scale(scale, scale); l.translate(-mx, -my); inked(l, color); glyph(l);
  g.drawImage(l.canvas, 0, 0, 28, 28);
}
const sign = (bg, glyph, { ink = '#fff', square = false, scale = 1 } = {}) => (px, flat, make = draw) => make(28, 28, (g) => {
  g.save(); if (!flat) shadow(g, px); g.beginPath(); if (square) g.roundRect(3, 3, 22, 22, 7); else g.arc(14, 14, 11, 0, 7); g.fillStyle = bg; g.fill(); g.restore();
  place(g, glyph, 14, 14, ink, scale, px);
}, px);

/** Shows which way: white inside a piste, in the colour of its own line elsewhere. */
const arrow = (color) => draw(14, 14, (g) => { path(g, [3.4, 2.9], [11.2, 7], [3.4, 11.1], [5.2, 7]); g.closePath(); g.lineWidth = 1.4; inked(g, color); g.lineWidth = 1.4; g.stroke(); g.fill(); });

/** A stretchable label background: grows with the text inside. */
function pill(fill) {
  const w = 30, h = 26, m = 3, r = 7;
  return [draw(w, h, (g, px) => { shadow(g, px); g.beginPath(); g.roundRect(m, m, w - 2 * m, h - 2 * m, r); g.fillStyle = fill; g.fill(); }),
    { pixelRatio: PX, stretchX: [[(m + r) * PX, (w - m - r) * PX]], stretchY: [[(m + r) * PX, (h - m - r) * PX]], content: [(m + 4) * PX, (m + 2) * PX, (w - m - 4) * PX, (h - m - 2) * PX] }];
}

// Lift types: small pictures used inside the lift labels and at the bottom stations. Drawn in a 16 x 16 box.
const LIFT = {
  gondola: (g) => { path(g, [2, 2.4], [14, 1.2]); g.stroke(); path(g, [8, 2], [8, 5]); g.stroke(); g.beginPath(); g.roundRect(3.4, 5, 9.2, 9, 2.6); g.fill(); cut(g, () => { g.fillRect(5, 7, 2.6, 2.8); g.fillRect(8.4, 7, 2.6, 2.8); }); },
  cable_car: (g) => { path(g, [1, 2.2], [15, 1]); g.stroke(); path(g, [8, 1.8], [5, 5], [11, 5], [8, 1.8]); g.stroke(); g.beginPath(); g.roundRect(1.8, 5.4, 12.4, 8.4, 1.8); g.fill(); cut(g, () => { for (const x of [3.4, 6.8, 10.2]) g.fillRect(x, 7.2, 2.4, 2.8); }); },
  chair_lift: (g) => { path(g, [2, 2.4], [14, 1.2]); g.stroke(); path(g, [8, 2], [8, 6.4], [4, 6.4], [4, 11], [12, 11]); g.stroke(); path(g, [12, 11], [12, 14]); g.stroke(); path(g, [4.4, 10.8], [11.8, 10.8]); g.lineWidth = 2.6; g.stroke(); },
  platter: (g) => { path(g, [2, 2.4], [14, 1.2]); g.stroke(); path(g, [9.5, 1.8], [6.4, 11.6]); g.stroke(); g.beginPath(); g.ellipse(6, 12.6, 4, 1.7, 0, 0, 7); g.fill(); },
  carpet: (g) => { path(g, [1.6, 12.6], [14.4, 6]); g.lineWidth = 3; g.stroke(); g.lineWidth = 1.6; g.beginPath(); g.arc(6.4, 4.4, 1.7, 0, 7); g.fill(); path(g, [6.4, 6.4], [7, 9]); g.stroke(); },
  funicular: (g) => { path(g, [1.4, 14.4], [14.6, 7.6]); g.stroke(); g.save(); g.translate(8, 7); g.rotate(-0.47); g.beginPath(); g.roundRect(-6, -4.4, 12, 7.6, 1.8); g.fill(); cut(g, () => { for (const x of [-4.4, -1.2, 2]) g.fillRect(x, -2.8, 2.4, 2.8); }); g.restore(); },
};
for (const g of Object.values(LIFT)) g.mid = [8, 7.6];
const LIFT_KIND = { gondola: 'gondola', cable_car: 'cable_car', chair_lift: 'chair_lift', mixed_lift: 'gondola', platter: 'platter', drag_lift: 'platter', 't-bar': 'platter', 'j-bar': 'platter', rope_tow: 'platter', magic_carpet: 'carpet', funicular: 'funicular' };
export const liftKind = (type) => LIFT_KIND[type] || 'chair_lift';
/** Beside the number and name of a lift: as high as the letters, so that both stand on one line. */
const liftGlyph = (k, color) => draw(15, 15, (g, px) => { const l = canvas(28, 28, px), [x, y] = middle(LIFT[k]); l.translate(7.5 - x * 0.92, 6.7 - y * 0.92); l.scale(0.92, 0.92); inked(l, color); l.lineWidth = 1.7; LIFT[k](l); g.drawImage(l.canvas, 0, 0, 28, 28); });
const liftSign = (k) => sign(COLORS.lift, LIFT[k], { square: true, scale: 0.92 });

const word = (s, size) => Object.assign((g) => { g.font = `800 ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, 12, 12); }, { mid: [12, 12] });
const FOOD = '#9a4a00', CARE = '#04773b', PLAIN = '#3b5270';
const fork = (g) => { path(g, [10.6, 8], [10.6, 20.4]); g.stroke(); g.beginPath(); g.moveTo(8.2, 8); g.lineTo(8.2, 11); g.quadraticCurveTo(10.6, 14.4, 13, 11); g.lineTo(13, 8); g.stroke(); g.beginPath(); g.moveTo(17.6, 20.4); g.lineTo(17.6, 8); g.quadraticCurveTo(14.8, 11, 15.6, 14.4); g.lineTo(17.6, 14.4); g.stroke(); };
const ICONS = {
  hut: sign(FOOD, (g) => { path(g, [7, 14], [14, 8], [21, 14]); g.lineWidth = 2; g.stroke(); g.fillRect(9.2, 13.4, 9.6, 6.6); cut(g, () => g.fillRect(12.6, 16, 2.8, 4)); }),
  food: sign(FOOD, fork),
  stay: sign('#5b4a9e', (g) => { path(g, [7, 9], [7, 19.6]); g.lineWidth = 2; g.stroke(); path(g, [7, 16.6], [21, 16.6], [21, 19.6]); g.stroke(); g.beginPath(); g.arc(10.2, 12.8, 1.7, 0, 7); g.fill(); g.beginPath(); g.roundRect(12.8, 11.2, 8.2, 4.4, 1.6); g.fill(); }),
  star: sign('#ffc62e', fork, { ink: '#3f2300' }),
  bar: sign(FOOD, (g) => { path(g, [8.6, 9], [19.4, 9], [14, 14.8]); g.closePath(); g.stroke(); path(g, [14, 14.8], [14, 19.6]); g.stroke(); path(g, [11, 19.8], [17, 19.8]); g.stroke(); }),
  bivouac: sign(PLAIN, (g) => { path(g, [7.6, 19], [14, 8.4], [20.4, 19]); g.closePath(); g.stroke(); }, { scale: 0.9 }),
  toilets: sign(PLAIN, word('WC', 9.5)),
  medical: sign(CARE, (g) => { g.fillRect(11.8, 8, 4.4, 12); g.fillRect(8, 11.8, 12, 4.4); }),
  rescue: sign('#c40d22', word('SOS', 8)),
  tickets: sign('#005eb8', (g) => { g.translate(14, 14); g.rotate(-0.35); g.beginPath(); g.roundRect(-7, -4.4, 14, 8.8, 1.8); g.fill(); cut(g, () => { for (const y of [-4.4, 4.4]) { g.beginPath(); g.arc(2.4, y, 1.5, 0, 7); g.fill(); } g.fillRect(1.9, -1.9, 1, 1.5); g.fillRect(1.9, 0.5, 1, 1.5); }); }),
  pharmacy: sign(CARE, (g) => { g.translate(14, 14); g.rotate(-0.78); g.beginPath(); g.roundRect(-6.8, -3.1, 13.6, 6.2, 3.1); g.fill(); cut(g, () => { g.beginPath(); g.roundRect(0.8, -1.7, 4.6, 3.4, 1.7); g.fill(); }); }),
  aed: sign(CARE, (g) => { g.beginPath(); g.moveTo(14, 20.6); g.bezierCurveTo(4, 13.2, 8.4, 6.4, 14, 10.8); g.bezierCurveTo(19.6, 6.4, 24, 13.2, 14, 20.6); g.fill(); cut(g, () => { path(g, [14.8, 10.8], [11.6, 14.8], [13.8, 14.8], [12.9, 18], [16.4, 13.6], [14.2, 13.6]); g.closePath(); g.fill(); }); }),
  peak: (px) => draw(12, 11, (g) => { path(g, [6, 1.6], [10.8, 9.6], [1.2, 9.6]); g.closePath(); g.fillStyle = '#54483a'; g.fill(); }, px),
};
export const POI_ICON = { hut: 'hut', bivouac: 'bivouac', food: 'food', bar: 'bar', toilets: 'toilets', clinic: 'medical', doctor: 'medical', firstaid: 'medical', pharmacy: 'pharmacy', rescue: 'rescue', aed: 'aed', tickets: 'tickets', peak: 'peak' };

/** The same pictures for lists, as data URLs, without the shadow that sets them off from the map. Names: the icons above, `lift-<type>`. */
const urls = new Map();
export function iconUrl(name) {
  if (urls.has(name)) return urls.get(name);
  const url = (name.startsWith('lift-') ? liftSign(liftKind(name.slice(5))) : ICONS[name])(6, true, paint).canvas.toDataURL(); // sharp at every size used on a page
  if (url.length > 200) urls.set(name, url); // an empty picture is tried again
  return url;
}

let later = 0, pause = 1500;
/** Every picture of the map that is not there yet. What the phone could not draw now is tried again. */
export function addImages(map) {
  let missing = false;
  const add = (n, make) => { if (!map.hasImage(n)) try { const [d, o = { pixelRatio: PX }] = [make()].flat(); map.addImage(n, d, o); } catch { missing = true; } };
  for (const d of [0, 1, 2, 3]) { add(`arrow-${d}`, () => arrow(COLORS[d])); add(`pill-${d}`, () => pill(COLORS[d])); }
  for (const [n, c] of [['lift', COLORS.lift], ['off', '#7b8794']]) { add(`pill-${n}`, () => pill(c)); add(`arrow-${n}`, () => arrow(c)); }
  add('arrow-cw', () => arrow('#b34d00')); add('arrow-ccw', () => arrow('#006b2c')); add('arrow-in', () => arrow('#fff'));
  add('both', () => draw(24, 14, (g) => { for (const [x, d] of [[10, -1], [14, 1]]) { path(g, [x, 3.4], [x + 7 * d, 7], [x, 10.6]); g.closePath(); inked(g, COLORS.lift); g.lineWidth = 1.4; g.stroke(); g.fill(); } }));
  add('turn', () => draw(26, 26, (g, px) => { g.save(); shadow(g, px); g.beginPath(); g.arc(13, 13, 8.5, 0, 7); g.fillStyle = '#fff'; g.fill(); g.restore(); }));
  add('shut', () => draw(24, 24, (g, px) => { g.save(); shadow(g, px); g.beginPath(); g.arc(12, 12, 9, 0, 7); g.fillStyle = '#c40d22'; g.fill(); g.restore(); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(7, 10.5, 10, 3, 1); g.fill(); }));
  for (const k of Object.keys(LIFT)) { add(`g-${k}`, () => liftGlyph(k, '#fff')); add(`s-${k}`, () => liftSign(k)(PX)); }
  for (const n of Object.keys(ICONS)) add(n, () => ICONS[n](PX));
  if (missing && !later) { later = setTimeout(() => { later = 0; if (map.style) addImages(map); }, pause); pause = Math.min(60000, pause * 2); }
}

// ---------------------------------------------------------------- features
export const fc = (features = []) => ({ type: 'FeatureCollection', features });
export const line = (coordinates, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
export const point = (coordinates, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates } });
const area = (coordinates, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates } });

/** Label points along a line: the middle, then every `step` metres on both sides. Gives [point, distance from the middle]. */
export function spots(coords, step = 300) {
  const at = [0];
  for (let i = 1; i < coords.length; i++) at.push(at[i - 1] + metres(...coords[i - 1], ...coords[i]));
  const total = at[at.length - 1], out = [];
  const put = (m) => { let i = 1; while (i < at.length - 1 && at[i] < m) i++; const f = (m - at[i - 1]) / (at[i] - at[i - 1] || 1), a = coords[i - 1], b = coords[i]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
  out.push([put(total / 2), 0]);
  for (let d = step; d < total / 2 - step / 3; d += step) out.push([put(total / 2 - d), d], [put(total / 2 + d), d]);
  return out;
}

const MINOR = new Set(['magic_carpet', 'rope_tow']);
/** view: { covered: Set of lift ids of the chosen ski pass or null, usable: Set of the pistes one can reach with it, off: Set of lifts not to use } */
export function skiFeatures(net, { covered = null, usable = null, off = null, lang = 'en' } = {}) {
  const own = (x) => (lang === 'it' && x.it) || x.name || ''; // the name on the map is the one on the page
  const pistes = [], numbers = [], fields = [], lifts = [], liftNames = [], stations = [];
  for (const p of net.pistes) {
    if (!p.edges.length) continue;
    const out = !!usable && !usable.has(p.id), longest = p.edges.reduce((a, b) => (net.edges[b].len > net.edges[a].len ? b : a));
    // a run without a number (most of Val Gardena) has its name on the sign instead
    const called = own(p), nr = p.ref || (p.len >= 500 && called && called.length < 17 ? called : ''), later = p.ref || p.len >= 1500 ? 0 : 1;
    for (const i of p.edges) {
      const e = net.edges[i], kind = e.freeride ? 'free' : e.foot ? 'foot' : p.connection ? 'conn' : 'piste';
      pistes.push(line(e.line, { t: 'piste', id: p.id, d: p.d, kind, both: e.both, name: called, nr, s: p.len < 250 ? 1 : 0, out }));
      if (!nr || kind !== 'piste' || out) continue;
      for (const [at, d] of spots(e.line)) numbers.push(point(at, { t: 'piste', id: p.id, d: p.d, nr, r: later + (i === longest && !d ? (p.len < 250 ? 1 : 0) : !d && e.len > 450 ? 1 : d % 900 === 0 && d ? 2 : 3), k: Math.round(1e4 - Math.min(p.len, 9999)) + (p.ref ? 0 : 9999) }));
    }
  }
  for (const a of net.areas) fields.push(area([a.ring], { d: a.d, free: a.freeride }));
  for (const l of net.lifts) {
    const o = { t: 'lift', id: l.id, minor: MINOR.has(l.type), two: !!l.two, off: !!off && off.has(l.id), out: !!covered && !covered.has(l.id) };
    lifts.push(line(l.line, o));
    const name = own(l);
    for (const [at, d] of spots(l.line, 350)) liftNames.push(point(at, { ...o, name, nr: l.ref || '', g: `g-${liftKind(l.type)}`, r: d ? (d % 700 === 0 ? 2 : 3) : o.minor || l.len < 500 ? 2 : l.len < 1100 ? 1 : 0, k: Math.round(1e4 - Math.min(l.len, 9999)) }));
    const [a, b] = [l.a, l.b].map((n) => [net.nodes[n].lon, net.nodes[n].lat]);
    stations.push(point(a, { ...o, s: `s-${liftKind(l.type)}`, low: 1 }), point(b, { ...o, s: `s-${liftKind(l.type)}`, low: l.two ? 1 : 0 }));
  }
  return { pistes: fc(pistes), numbers: fc(numbers), fields: fc(fields), lifts: fc(lifts), liftNames: fc(liftNames), stations: fc(stations) };
}

const nameOf = (o, lang) => (o.nm && (o.nm[lang === 'en' ? 'it' : lang] || o.nm.it)) || o.n;
/** towns: Map of place id -> rank (0 first). */
export function placeFeatures(pois, lang, towns = new Map()) {
  return fc(pois.map((o, id) => {
    const r = o.k === 'town' || o.k === 'hamlet' ? towns.get(id) ?? (o.k === 'hamlet' ? 4 : o.r === 1 ? 1 : o.d < 2500 ? 2 : 3) : o.r || 3;
    const high = o.k === 'peak' || (o.k === 'pass' && o.road);
    return point(o.p, { t: 'poi', id, k: o.k, icon: o.star ? 'star' : POI_ICON[o.k] || '', label: nameOf(o, lang) + (high && o.z ? `\n${o.z} m` : ''), r, z: o.z || 0, road: o.road || 0, at: o.o?.at || 0, far: (o.d ?? 0) > 250 ? 1 : 0, s: (o.star ? 0 : 1000) + Math.min(o.d ?? 0, 999) });
  }));
}

export const stayFeatures = (stays) => fc(stays.map((x, id) => point(x.p, { t: 'stay', id, k: 'house', icon: 'stay', label: x.name, s: 2000 })));

// ---------------------------------------------------------------- layers
const byD = ['match', ['get', 'd'], 1, COLORS[1], 2, COLORS[2], 3, COLORS[3], COLORS[0]];
const zoomed = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];
const grown = (...stops) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];
const ROUND = { 'line-cap': 'round', 'line-join': 'round' };
const kinds = (...k) => ['match', ['get', 'k'], k, true, false];
/** Labels by rank, decided per tile: what is far away in the 3D view gets fewer names. */
const rank = (...steps) => ['<=', ['get', 'r'], ['step', ['zoom'], ...steps]];
const HALO = 'rgba(255,255,255,.94)';
const dull = ['any', ['get', 'off'], ['get', 'out']];
const liftColor = ['case', dull, '#8b95a1', COLORS.lift];
const pisteColor = ['case', ['get', 'out'], '#a3acb7', byD];
const PISTE_W = grown(8, 1, 10, 1.5, 11, 2, 12, 3, 13, 4.8, 14, 7, 15, 9.5, 16, 12, 18, 20);
const CASE_W = grown(10.6, 1.4, 11, 2.8, 12, 4.8, 13, 7.2, 14, 9.8, 15, 12.6, 16, 15.4, 18, 24);

const NO_STAR = ['!=', ['get', 'icon'], 'star'];
/** The two directions of the Sellaronda run beside the slope or lift, each on its own right hand side. */
const LOOP_SIDE = zoomed(8, 1, 10, 1.7, 12, 3.2, 13.2, 7.3, 14, 8.6, 16, 12.7, 18, 18.5);

/** The way to somewhere, and the same over the sunny pistes. */
export const WAY = { 'route-case': { 'line-color': ['case', ['get', 'done'], '#8a95a2', '#8f6400'], 'line-width': zoomed(8, 5.4, 11, 8, 13, 13.8, 16, 23, 18, 30.4) }, route: { 'line-color': ['case', ['get', 'done'], COLORS.done, COLORS.route], 'line-width': zoomed(8, 4, 11, 6.4, 13, 12, 16, 21, 18, 28) } };
export const WAY_THIN = { 'route-case': { 'line-color': COLORS.dark, 'line-width': 0 }, route: { 'line-color': COLORS.dark, 'line-width': zoomed(8, 3.2, 11, 5.4, 13, 9, 16, 15, 18, 20) } }; // a dark edge around the run, narrower than the sun
export function mapStyle({ net, places, loops, regions, lang, satellite = 0 }) {
  const f = skiFeatures(net, { lang }), geo = (data, o = {}) => ({ type: 'geojson', data, tolerance: 0.2, ...o });
  const dem = () => ({ type: 'raster-dem', tiles: ['pack://dem/{z}/{x}/{y}'], tileSize: 512, encoding: 'terrarium', minzoom: 7, maxzoom: 12, bounds: AROUND });
  const land = (id, k, paint) => ({ id, type: 'fill', source: 'base', 'source-layer': 'landuse', filter: ['==', ['get', 'k'], k], paint });
  const text = (id, source, { size, color, halo = 1.8, layout = {}, paint = {}, ...rest }) => ({ id, type: 'symbol', source, ...rest, layout: { 'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': size, ...layout }, paint: { 'text-color': color, 'text-halo-color': HALO, 'text-halo-width': halo, ...paint } });
  const badgeLayer = (id, k, minzoom, names, extra = {}) => ({
    id, type: 'symbol', source: 'places', minzoom, filter: Array.isArray(k[0]) || k[0] === 'all' ? k : kinds(...k),
    layout: { 'symbol-sort-key': ['get', 's'], 'icon-image': ['get', 'icon'], 'icon-size': zoomed(minzoom, 0.78, 16, 1.1), 'icon-allow-overlap': ['step', ['zoom'], false, 15.6, true], 'icon-padding': 1, 'text-field': ['step', ['zoom'], '', names, ['get', 'label']], 'text-font': FONT, 'text-size': 12.5, 'text-offset': [0, 1.15], 'text-anchor': 'top', 'text-optional': true, 'text-max-width': 8.5, 'text-line-height': 1.1, ...extra },
    paint: { 'text-color': '#4a2600', 'text-halo-color': HALO, 'text-halo-width': 1.6 },
  });
  return {
    version: 8, glyphs: 'pack://font/{fontstack}/{range}.pbf',
    sources: {
      base: { type: 'vector', tiles: ['pack://base/{z}/{x}/{y}'], minzoom: 7, maxzoom: 14, bounds: AROUND },
      hill: dem(), terrain: dem(),
      ...(satellite ? { sat: { type: 'raster', tiles: ['pack://sat/{z}/{x}/{y}'], tileSize: 512, minzoom: 7, maxzoom: satellite, bounds: BOUNDS } } : {}),
      pistes: geo(f.pistes), numbers: geo(f.numbers), fields: geo(f.fields), lifts: geo(f.lifts), liftNames: geo(f.liftNames), stations: geo(f.stations),
      loops: geo(fc([line(loops.cw, { dir: 'cw' }), line(loops.ccw, { dir: 'ccw' })])),
      regions: geo(fc(regions.flatMap((r) => r.polygons.map((p) => area(p, { id: r.id }))))), regionNames: geo(fc(regions.map((r) => point(r.at, { id: r.id, label: r.label, r: r.rank })))),
      places: geo(places), stays: geo(fc()), veil: geo(fc()), veilLine: geo(fc()), route: geo(fc()), current: geo(fc()), walk: geo(fc()), turn: geo(fc()), accuracy: geo(fc()), picked: geo(fc()), trace: geo(fc()), sun: geo(fc()),
    },
    sky: { 'sky-color': '#6fa8e2', 'horizon-color': '#e4eefa', 'fog-color': '#eaf1f8', 'fog-ground-blend': 0.75, 'horizon-fog-blend': 0.6, 'sky-horizon-blend': 0.8, 'atmosphere-blend': 0 },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#ffffff' } },
      ...(satellite ? [{ id: 'sat', type: 'raster', source: 'sat', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 150 } }] : []),
      land('forest', 'forest', { 'fill-color': '#c9dfd1', 'fill-opacity': 0.85 }),
      land('rock', 'rock', { 'fill-color': '#efece7', 'fill-opacity': 0.8 }),
      land('glacier', 'glacier', { 'fill-color': '#dff0fb' }),
      land('built', 'residential', { 'fill-color': '#ebe5dc' }),
      { id: 'hillshade', type: 'hillshade', source: 'hill', paint: { 'hillshade-method': 'igor', 'hillshade-exaggeration': zoomed(8, 0.09, 10, 0.18, 11.5, 0.28), 'hillshade-shadow-color': '#5d86b4', 'hillshade-highlight-color': '#ffffff' } },
      { id: 'hillshade2', type: 'hillshade', source: 'hill', paint: { 'hillshade-method': 'basic', 'hillshade-exaggeration': zoomed(8, 0.09, 10, 0.19, 11.5, 0.3), 'hillshade-illumination-altitude': 48, 'hillshade-shadow-color': 'rgba(70,112,160,0.42)', 'hillshade-highlight-color': 'rgba(255,255,255,0.35)' } },
      { id: 'water', type: 'fill', source: 'base', 'source-layer': 'water', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#9ccdf0' } },
      { id: 'stream', type: 'line', source: 'base', 'source-layer': 'water', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#9ccdf0', 'line-width': zoomed(11, 0.5, 16, 3) } },
      { id: 'cliff', type: 'line', source: 'base', 'source-layer': 'earth', minzoom: 13, paint: { 'line-color': '#9a9186', 'line-width': 1.3, 'line-dasharray': [1, 1] } },
      { id: 'buildings', type: 'fill', source: 'base', 'source-layer': 'buildings', minzoom: 13, paint: { 'fill-color': '#cbbfae' } },
      { id: 'road-minor', type: 'line', source: 'base', 'source-layer': 'roads', minzoom: 12.8, filter: ['==', ['get', 'k'], 'minor_road'], paint: { 'line-color': '#d5cdc1', 'line-width': zoomed(12.8, 0.7, 17, 6) } },
      { id: 'road-case', type: 'line', source: 'base', 'source-layer': 'roads', filter: ['!=', ['get', 'k'], 'minor_road'], paint: { 'line-color': '#b7ad9e', 'line-width': zoomed(8, 1.1, 11, 2.2, 14, 5.6, 17, 12), 'line-opacity': zoomed(8, 0.7, 11, 1) } },
      { id: 'road', type: 'line', source: 'base', 'source-layer': 'roads', filter: ['!=', ['get', 'k'], 'minor_road'], paint: { 'line-color': '#fffdf8', 'line-width': zoomed(8, 0.4, 11, 1.2, 14, 3.8, 17, 9.4) } },

      { id: 'region', type: 'fill', source: 'regions', maxzoom: 11, paint: { 'fill-color': '#1d6fe0', 'fill-opacity': zoomed(9.4, 0.075, 10.8, 0) } },
      { id: 'region-line', type: 'line', source: 'regions', maxzoom: 11, layout: ROUND, paint: { 'line-color': '#1f5fb8', 'line-width': 1.1, 'line-opacity': zoomed(9.4, 0.4, 10.8, 0) } },
      { id: 'loop-case', type: 'line', source: 'loops', layout: ROUND, paint: { 'line-color': '#ffffff', 'line-opacity': 0.95, 'line-width': zoomed(8, 3.4, 10, 5.4, 12, 9.4, 14, 10.5, 16, 13, 18, 16), 'line-offset': LOOP_SIDE } },
      { id: 'loop', type: 'line', source: 'loops', layout: ROUND, paint: { 'line-color': ['match', ['get', 'dir'], 'cw', COLORS.cw, COLORS.ccw], 'line-width': zoomed(8, 2, 10, 3.4, 12, 6.4, 14, 7.5, 16, 10, 18, 13), 'line-offset': LOOP_SIDE } },
      { id: 'field', type: 'fill', source: 'fields', minzoom: 11.4, filter: ['!', ['get', 'free']], paint: { 'fill-color': byD, 'fill-opacity': 0.13 } },

      { id: 'piste-case', type: 'line', source: 'pistes', minzoom: 10.6, filter: ['==', ['get', 'kind'], 'piste'], layout: ROUND, paint: { 'line-color': '#fff', 'line-width': CASE_W, 'line-opacity': zoomed(10.6, 0, 11.2, 0.96) } },
      { id: 'sun-glow', type: 'line', source: 'sun', layout: ROUND, paint: { 'line-color': '#ffb300', 'line-width': zoomed(8, 7, 11, 13, 13, 24, 16, 44), 'line-blur': zoomed(8, 3, 11, 6, 13, 11, 16, 20), 'line-opacity': 0.8 } },
      { id: 'sun', type: 'line', source: 'sun', layout: ROUND, paint: { 'line-color': '#ffd84d', 'line-width': zoomed(8, 4, 11, 7, 13, 12.5, 16, 22) } },
      { id: 'route-case', type: 'line', source: 'route', layout: ROUND, paint: WAY['route-case'] },
      { id: 'route', type: 'line', source: 'route', layout: ROUND, paint: WAY.route },
      { id: 'current', type: 'line', source: 'current', layout: ROUND, paint: { 'line-color': COLORS.now, 'line-width': zoomed(8, 5, 11, 7, 13, 12.6, 16, 22, 18, 29) } },
      { id: 'picked', type: 'line', source: 'picked', layout: ROUND, paint: { 'line-color': COLORS.now, 'line-width': zoomed(8, 6, 11, 8, 13, 13.5, 16, 23, 18, 30), 'line-opacity': 0.85 } },
      { id: 'conn', type: 'line', source: 'pistes', minzoom: 12.2, filter: ['match', ['get', 'kind'], ['conn', 'foot'], true, false], paint: { 'line-color': ['case', ['get', 'out'], '#a3acb7', ['>', ['get', 'd'], 0], byD, COLORS[0]], 'line-width': zoomed(12.2, 1.4, 16, 4.4), 'line-dasharray': [1.6, 1.1] } },
      { id: 'free', type: 'line', source: 'pistes', minzoom: 12.6, filter: ['==', ['get', 'kind'], 'free'], layout: { 'line-cap': 'round' }, paint: { 'line-color': '#9a5a1c', 'line-width': 1.8, 'line-dasharray': [0.4, 2.2] } },
      { id: 'piste', type: 'line', source: 'pistes', filter: ['all', ['==', ['get', 'kind'], 'piste'], ['any', ['==', ['get', 's'], 0], ['>=', ['zoom'], 11]]], layout: ROUND, paint: { 'line-color': pisteColor, 'line-width': PISTE_W } },
      { id: 'piste-way', type: 'symbol', source: 'pistes', minzoom: 12.5, filter: ['all', ['==', ['get', 'kind'], 'piste'], ['!', ['get', 'both']]], layout: { 'symbol-placement': 'line', 'symbol-spacing': zoomed(12.5, 46, 16, 90), 'icon-image': 'arrow-in', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-padding': 0, 'icon-rotation-alignment': 'map', 'icon-size': zoomed(12.5, 0.34, 13, 0.42, 14, 0.58, 15, 0.78, 16, 0.98, 18, 1.6) } },
      { id: 'conn-way', type: 'symbol', source: 'pistes', minzoom: 13, filter: ['all', ['==', ['get', 'kind'], 'conn'], ['!', ['get', 'both']]], layout: { 'symbol-placement': 'line', 'symbol-spacing': 110, 'icon-image': ['concat', 'arrow-', ['to-string', ['get', 'd']]], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map', 'icon-size': zoomed(13, 0.62, 16, 1) } },

      { id: 'lift-case', type: 'line', source: 'lifts', minzoom: 11, filter: ['any', ['!', ['get', 'minor']], ['>=', ['zoom'], 13]], paint: { 'line-color': '#fff', 'line-opacity': 0.9, 'line-width': zoomed(11, 2.4, 13, 4.8, 16, 7.4) } },
      { id: 'lift', type: 'line', source: 'lifts', filter: ['any', ['!', ['get', 'minor']], ['>=', ['zoom'], 13]], paint: { 'line-color': liftColor, 'line-width': zoomed(8, 0.7, 10, 1.1, 12, 1.9, 13, 2.5, 16, 4.2) } },
      { id: 'lift-way', type: 'symbol', source: 'lifts', minzoom: 13.2, filter: ['!', ['get', 'minor']], layout: { 'symbol-placement': 'line', 'symbol-spacing': 170, 'icon-image': ['case', dull, 'arrow-off', ['get', 'two'], 'both', 'arrow-lift'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map', 'icon-size': zoomed(13.2, 0.8, 16, 1.2) } },
      { id: 'station', type: 'circle', source: 'stations', minzoom: 12, filter: ['any', ['!', ['get', 'minor']], ['>=', ['zoom'], 14]], paint: { 'circle-radius': zoomed(12, 2.4, 14, 4, 17, 6.6), 'circle-color': liftColor } },

      { id: 'trace-case', type: 'line', source: 'trace', layout: ROUND, paint: { 'line-color': '#0d2347', 'line-width': zoomed(8, 2.6, 11, 4, 13, 5.6, 16, 8) } },
      { id: 'trace', type: 'line', source: 'trace', layout: ROUND, paint: { 'line-color': '#ffe9a3', 'line-width': zoomed(8, 1.2, 11, 2, 13, 3, 16, 4.6) } },

      { id: 'walk-case', type: 'line', source: 'walk', layout: ROUND, paint: { 'line-color': '#ffffff', 'line-width': zoomed(11, 6, 16, 10), 'line-dasharray': [0, 1.6] } },
      { id: 'walk', type: 'line', source: 'walk', layout: ROUND, paint: { 'line-color': '#005eb8', 'line-width': zoomed(11, 3.6, 16, 6), 'line-dasharray': [0, 2.667] } },

      { id: 'veil', type: 'fill', source: 'veil', paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.6 } },
      { id: 'veil-line', type: 'line', source: 'veilLine', layout: ROUND, paint: { 'line-color': '#1d6fe0', 'line-width': zoomed(8, 1.6, 13, 2.6), 'line-dasharray': [2.4, 1.8] } },
      { id: 'loop-way', type: 'symbol', source: 'loops', minzoom: 9.4, layout: { 'symbol-placement': 'line', 'symbol-spacing': zoomed(12, 84, 15, 130), 'icon-image': ['match', ['get', 'dir'], 'cw', 'arrow-cw', 'arrow-ccw'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map', 'icon-size': zoomed(9.4, 0.62, 12, 0.9, 14, 1.1, 18, 1.5), 'icon-offset': zoomed(9, ['literal', [0, 2.4]], 12, ['literal', [0, 4]], 13.2, ['literal', [0, 7]], 14, ['literal', [0, 7.8]], 16, ['literal', [0, 9.8]], 18, ['literal', [0, 12.3]]) } },
      { id: 'picked-at', type: 'circle', source: 'picked', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': zoomed(12, 17, 16, 22), 'circle-color': COLORS.now, 'circle-opacity': 0.45, 'circle-stroke-color': COLORS.now, 'circle-stroke-width': 3.5 } },
      { id: 'accuracy', type: 'fill', source: 'accuracy', paint: { 'fill-color': '#0a6cff', 'fill-opacity': 0.14, 'fill-outline-color': '#0a6cff' } },

      { ...text('peaks', 'places', { minzoom: 10, filter: ['all', kinds('peak'), rank(0, 10, 1, 11, 2, 12, 3, 14, 4)], size: zoomed(10, 11, 15, 13), color: '#4a3f33', halo: 1.5, layout: { 'icon-image': 'peak', 'icon-anchor': 'bottom', 'text-anchor': 'top', 'text-offset': [0, 0.15], 'text-max-width': 8, 'text-line-height': 1.05, 'symbol-sort-key': ['-', 0, ['get', 'z']], 'text-padding': 4 } }) },
      text('conn-name', 'pistes', { minzoom: 14.6, filter: ['all', ['match', ['get', 'kind'], ['conn', 'free'], true, false], ['!=', ['get', 'name'], '']], size: zoomed(14.6, 11.5, 17, 14), color: ['case', ['==', ['get', 'kind'], 'free'], '#7a4310', byD], layout: { 'text-field': ['get', 'name'], 'symbol-placement': 'line', 'text-offset': [0, 0.95], 'symbol-spacing': 320, 'text-max-angle': 38 } }),
      text('piste-name', 'pistes', { minzoom: 13.4, filter: ['all', ['==', ['get', 'kind'], 'piste'], ['!', ['get', 'out']], ['!=', ['get', 'name'], ''], ['!=', ['get', 'name'], ['get', 'nr']]], size: zoomed(13.4, 11.5, 15, 13.5, 17, 16), color: byD, layout: { 'text-field': ['get', 'name'], 'symbol-placement': 'line', 'text-offset': zoomed(13.4, ['literal', [0, 0.95]], 17, ['literal', [0, 1.35]]), 'symbol-spacing': 300, 'text-max-angle': 20 } }),
      { ...badgeLayer('stays', ['house'], 14.4, 15.4), source: 'stays' }, // what everything else leaves room for
      badgeLayer('care-more', ['aed', 'pharmacy', 'doctor'], 14, 15.2),
      badgeLayer('food-far', ['all', kinds('food', 'bar'), ['==', ['get', 'far'], 1], NO_STAR], 14.4, 15.2),
      text('hamlets', 'places', { minzoom: 13, filter: ['all', kinds('hamlet'), ['>', ['get', 'r'], 1]], size: 12.5, color: '#3b4654', layout: { 'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right'], 'text-radial-offset': 1.1 } }),
      text('passes', 'places', { minzoom: 13, filter: ['all', kinds('pass'), ['==', ['get', 'road'], 0]], size: 11.5, color: '#54483a' }),
      badgeLayer('food', ['all', kinds('food', 'bar'), ['==', ['get', 'far'], 0], NO_STAR], 13.2, 14.2),
      badgeLayer('huts', ['all', kinds('hut'), NO_STAR], 12.3, 13.4),
      badgeLayer('stars', ['all', ['==', ['get', 'icon'], 'star']], 12.8, 14.2, { 'icon-allow-overlap': true }), // places with an award always show
      badgeLayer('toilets', ['toilets', 'bivouac'], 13.6, 15.4, { 'icon-overlap': ['step', ['zoom'], 'never', 14, 'cooperative'], 'icon-offset': ['step', ['zoom'], ['literal', [0, 0]], 14, ['literal', [20, -16]], 15.6, ['literal', [0, 0]]] }),
      // beside the sign of the lift station, on the other side than the toilets
      badgeLayer('tickets', ['tickets'], 13.2, 15.2, { 'icon-overlap': ['step', ['zoom'], 'never', 14, 'cooperative'], 'icon-offset': ['step', ['zoom'], ['literal', [0, 0]], 13.8, ['literal', [-21, -16]], 16.4, ['case', ['==', ['get', 'at'], 1], ['literal', [-21, -16]], ['literal', [0, 0]]]] }),
      // only the number where the name of the lift has no room: a label at the same point hides it
      { id: 'lift-no', type: 'symbol', source: 'liftNames', minzoom: 12, filter: ['all', ['!', ['get', 'out']], ['!=', ['get', 'nr'], ''], rank(0, 13, 1, 14, 2, 15, 3)], layout: { 'symbol-sort-key': ['+', ['*', ['get', 'r'], 1e4], ['get', 'k']], 'icon-image': ['case', ['get', 'off'], 'pill-off', 'pill-lift'], 'icon-text-fit': 'both', 'icon-text-fit-padding': [0, 1, 3, 0], 'text-field': ['format', ['image', ['get', 'g']], { 'vertical-align': 'center' }, ['concat', ' ', ['get', 'nr']], { 'vertical-align': 'center' }], 'text-font': FONT, 'text-size': zoomed(12, 11, 15, 12.5, 17, 14.5), 'text-max-width': 9, 'text-line-height': 1.1, 'text-padding': 2, 'text-variable-anchor': ['center', 'left', 'right', 'bottom', 'top'], 'text-radial-offset': 0.9 }, paint: { 'text-color': '#fff' } },
      { id: 'lift-name', type: 'symbol', source: 'liftNames', minzoom: 12, filter: ['all', ['!', ['get', 'out']], rank(0, 13, 1, 14, 2, 15, 3)], layout: { 'symbol-sort-key': ['+', ['*', ['get', 'r'], 1e4], ['get', 'k']], 'icon-image': ['case', ['get', 'off'], 'pill-off', 'pill-lift'], 'icon-text-fit': 'both', 'icon-text-fit-padding': [0, 1, 3, 0], 'text-field': ['format', ['image', ['get', 'g']], { 'vertical-align': 'center' }, ['concat', ' ', ['case', ['==', ['get', 'nr'], ''], '', ['concat', ['get', 'nr'], ' ']], ['get', 'name']], { 'vertical-align': 'center' }], 'text-font': FONT, 'text-size': zoomed(12, 11, 15, 12.5, 17, 14.5), 'text-max-width': 9, 'text-line-height': 1.1, 'text-padding': 3 }, paint: { 'text-color': '#fff' } },
      { id: 'piste-no', type: 'symbol', source: 'numbers', minzoom: 12, filter: rank(0, 13, 1, 14, 2, 15, 3), layout: { 'symbol-sort-key': ['+', ['*', ['get', 'r'], 1e4], ['get', 'k']], 'icon-image': ['concat', 'pill-', ['to-string', ['get', 'd']]], 'icon-text-fit': 'both', 'icon-text-fit-padding': [1, 1, 0, 1], 'text-field': ['get', 'nr'], 'text-font': FONT, 'text-size': zoomed(12, 10.5, 14, 12.5, 17, 15), 'text-padding': 4 }, paint: { 'text-color': '#fff' } },
      { id: 'station-type', type: 'symbol', source: 'stations', minzoom: 13.8, filter: ['all', ['==', ['get', 'low'], 1], ['any', ['!', ['get', 'minor']], ['>=', ['zoom'], 14]]], layout: { 'icon-image': ['get', 's'], 'icon-size': zoomed(13.8, 0.72, 16, 1.05), 'icon-allow-overlap': true, 'icon-ignore-placement': false }, paint: { 'icon-opacity': ['case', dull, 0.45, 1] } },
      { id: 'lift-shut', type: 'symbol', source: 'liftNames', minzoom: 11.5, filter: ['all', ['get', 'off'], ['<=', ['get', 'r'], 2]], layout: { 'icon-image': 'shut', 'icon-allow-overlap': true, 'icon-offset': [0, -20], 'icon-size': zoomed(11.5, 0.7, 15, 1) } },
      text('passes-main', 'places', { minzoom: 10, filter: ['all', kinds('pass'), ['==', ['get', 'road'], 1]], size: zoomed(10, 11.5, 15, 15), color: '#6b3200', layout: { 'text-max-width': 8, 'text-line-height': 1.05, 'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.9 } }),
      text('towns', 'places', { minzoom: 9.3, filter: ['all', kinds('town', 'hamlet'), rank(0, 10, 1, 11, 2, 12, 3), ['any', ['==', ['get', 'k'], 'town'], ['<=', ['get', 'r'], 1]]], size: ['interpolate', ['linear'], ['zoom'], 9, ['match', ['get', 'r'], 0, 13, 11.5], 12, ['match', ['get', 'r'], 0, 16.5, 1, 15, 13], 15, ['match', ['get', 'r'], [0, 1], 20, 16]], color: '#101a28', halo: 2, layout: { 'symbol-sort-key': ['get', 'r'], 'text-padding': 4, 'text-max-width': 8, 'text-line-height': 1.05, 'text-variable-anchor': ['center', 'bottom', 'top', 'left', 'right'], 'text-radial-offset': 1.1 } }),
      badgeLayer('care', ['clinic', 'firstaid', 'rescue'], 12, 14.4),
      { id: 'turn', type: 'symbol', source: 'turn', layout: { 'icon-image': ['get', 'icon'], 'icon-size': 1.35, 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
      text('region-name', 'regionNames', { maxzoom: 9.8, size: zoomed(8, 12, 9.8, 15.5), color: '#123f86', halo: 2.2, paint: { 'text-opacity': zoomed(9.4, 1, 9.8, 0) }, layout: { 'symbol-sort-key': ['get', 'r'], 'text-max-width': 7, 'text-line-height': 1.05, 'text-padding': 2, 'text-allow-overlap': false, 'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.4 } }),
    ],
  };
}

// ---------------------------------------------------------------- satellite look: which drawings step back and how labels stay readable on a photo
const DRAWN = ['forest', 'rock', 'glacier', 'built', 'hillshade', 'hillshade2', 'water', 'stream', 'cliff', 'buildings', 'road-minor', 'road-case', 'road'];
const DARK = 'rgba(8,18,32,.86)';
const ON_PHOTO = {
  peaks: { 'text-color': '#ffffff', 'text-halo-color': DARK }, passes: { 'text-color': '#ffffff', 'text-halo-color': DARK }, 'passes-main': { 'text-color': '#ffe9c7', 'text-halo-color': DARK },
  hamlets: { 'text-color': '#ffffff', 'text-halo-color': DARK }, towns: { 'text-color': '#ffffff', 'text-halo-color': DARK }, 'region-name': { 'text-color': '#ffffff', 'text-halo-color': 'rgba(10,40,90,.9)' },
  stays: { 'text-color': '#ffffff', 'text-halo-color': DARK }, huts: { 'text-color': '#ffffff', 'text-halo-color': DARK }, stars: { 'text-color': '#ffffff', 'text-halo-color': DARK }, food: { 'text-color': '#ffffff', 'text-halo-color': DARK }, 'food-far': { 'text-color': '#ffffff', 'text-halo-color': DARK }, toilets: { 'text-color': '#ffffff', 'text-halo-color': DARK }, tickets: { 'text-color': '#ffffff', 'text-halo-color': DARK }, care: { 'text-color': '#ffffff', 'text-halo-color': DARK }, 'care-more': { 'text-color': '#ffffff', 'text-halo-color': DARK },
  'piste-name': { 'text-color': '#ffffff', 'text-halo-color': byD }, 'conn-name': { 'text-color': '#ffffff', 'text-halo-color': DARK }, veil: { 'fill-color': '#0b1a2e', 'fill-opacity': 0.5 },
};
let plain = null;
/** Switches between the drawn map and the photo. */
export function setPhoto(map, on) {
  if (!map.getLayer('sat')) return;
  if (!plain) plain = Object.fromEntries(Object.entries(ON_PHOTO).map(([id, p]) => [id, Object.fromEntries(Object.keys(p).map((k) => [k, map.getPaintProperty(id, k)]))]));
  map.setLayoutProperty('sat', 'visibility', on ? 'visible' : 'none');
  for (const id of DRAWN) map.setLayoutProperty(id, 'visibility', on ? 'none' : 'visible');
  for (const [id, p] of Object.entries(on ? ON_PHOTO : plain)) for (const [k, v] of Object.entries(p)) map.setPaintProperty(id, k, v);
}
