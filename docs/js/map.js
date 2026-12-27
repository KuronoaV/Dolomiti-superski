// The map: sources, styling by zoom, 2D/3D, position marker, taps.
import * as ml from '../vendor/maplibre-gl.js';
import { baseTile, terrainTile, loadBuffer } from './store.js';
import { fold } from './search.js';

export const COLORS = { 1: '#0057b8', 2: '#d5001c', 3: '#111111', 0: '#5f6670', lift: '#6a1b9a', cw: '#ff7a00', ccw: '#00963f', route: '#ffd400' };
const BOUNDS = [11.36, 46.18, 12.54, 46.90];
const Z_ALL = 11.7, Z_NAMES = 13.6, Z_EVERYTHING = 15.2;

const COARSER = 'only coarser tiles here';
ml.setWorkerUrl(new URL('../vendor/maplibre-gl-worker.js', import.meta.url).href);
ml.addProtocol('pack', async ({ url }) => {
  const [kind, ...p] = url.slice(7).split('/');
  if (kind === 'base' || kind === 'dem') {
    const data = await (kind === 'base' ? baseTile : terrainTile)(...p);
    if (!data) throw new Error(COARSER); // the map then keeps showing the coarser tile
    return { data };
  }
  if (kind === 'font') {
    const file = `${p[0]}/${p[1]}`;
    if (!/^(regular|medium)\/(0-255|256-511|8192-8447)\.pbf$/.test(file)) return { data: new ArrayBuffer(0) };
    return { data: await loadBuffer(`fonts/${file}`) };
  }
  throw new Error('unknown resource');
});

const fc = (features = []) => ({ type: 'FeatureCollection', features });
const line = (coordinates, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
const point = (coordinates, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates } });
const byD = ['match', ['get', 'd'], 1, COLORS[1], 2, COLORS[2], 3, COLORS[3], COLORS[0]];
const zoomed = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];

// ---------------------------------------------------------------- icons, drawn here so that nothing is loaded
function draw(size, fn) {
  const c = document.createElement('canvas'), r = 2; c.width = c.height = size * r;
  const g = c.getContext('2d'); g.scale(r, r); fn(g, size);
  return g.getImageData(0, 0, size * r, size * r);
}
function arrow(color) {
  return draw(18, (g) => { g.beginPath(); g.moveTo(3.5, 3); g.lineTo(15, 9); g.lineTo(3.5, 15); g.lineTo(6.5, 9); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = color; g.fill(); });
}
function badge(bg, glyph, round = 6) {
  return draw(28, (g) => {
    g.beginPath(); g.roundRect(2, 2, 24, 24, round); g.fillStyle = bg; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
    g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round'; glyph(g);
  });
}
const text = (s, size = 11) => (g) => { g.font = `800 ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, 14, 14.5); };
const cross = (g) => { g.fillRect(11.5, 7, 5, 14); g.fillRect(7, 11.5, 14, 5); };
export const ICONS = {
  hut: () => badge('#7a3b00', (g) => { g.beginPath(); g.moveTo(6.5, 14.5); g.lineTo(14, 7.5); g.lineTo(21.5, 14.5); g.stroke(); g.fillRect(9, 13.5, 10, 7); g.fillStyle = '#7a3b00'; g.fillRect(12.5, 16, 3, 4.5); }),
  bivouac: () => badge('#5f6670', (g) => { g.beginPath(); g.moveTo(6.5, 20); g.lineTo(14, 8); g.lineTo(21.5, 20); g.closePath(); g.stroke(); }),
  food: () => badge('#7a3b00', (g) => { g.beginPath(); g.moveTo(10, 7.5); g.lineTo(10, 20.5); g.moveTo(7.5, 7.5); g.lineTo(7.5, 11); g.quadraticCurveTo(10, 14, 12.5, 11); g.lineTo(12.5, 7.5); g.moveTo(18, 20.5); g.lineTo(18, 7.5); g.quadraticCurveTo(15, 11, 16, 14); g.lineTo(18, 14); g.stroke(); }, 12),
  bar: () => badge('#7a3b00', (g) => { g.beginPath(); g.moveTo(7.5, 8.5); g.lineTo(20.5, 8.5); g.lineTo(14, 15); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(14, 15); g.lineTo(14, 20.5); g.moveTo(10.5, 20.5); g.lineTo(17.5, 20.5); g.stroke(); }, 12),
  toilets: () => badge('#004a80', text('WC', 11)),
  medical: () => badge('#00702e', cross),
  aed: () => badge('#00702e', (g) => { g.beginPath(); g.moveTo(14, 21); g.bezierCurveTo(3, 13, 8, 5.5, 14, 10.5); g.bezierCurveTo(20, 5.5, 25, 13, 14, 21); g.fill(); g.fillStyle = '#00702e'; g.beginPath(); g.moveTo(15, 10.5); g.lineTo(11.3, 15); g.lineTo(13.8, 15); g.lineTo(12.8, 18.7); g.lineTo(16.8, 13.8); g.lineTo(14.2, 13.8); g.closePath(); g.fill(); }),
  rescue: () => badge('#00702e', text('SOS', 9)),
  pharmacy: () => badge('#00702e', text('Rx', 12)),
  station: () => draw(12, (g) => { g.beginPath(); g.arc(6, 6, 4, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = COLORS.lift; g.stroke(); }),
  peak: () => draw(14, (g) => { g.beginPath(); g.moveTo(7, 2.5); g.lineTo(12, 11.5); g.lineTo(2, 11.5); g.closePath(); g.fillStyle = '#5b4a36'; g.fill(); }),
  pass: () => draw(16, (g) => { g.lineWidth = 2; g.strokeStyle = '#5b4a36'; g.beginPath(); g.moveTo(2, 4); g.quadraticCurveTo(8, 16, 14, 4); g.stroke(); }),
};
export const POI_ICON = { hut: 'hut', bivouac: 'bivouac', food: 'food', bar: 'bar', toilets: 'toilets', clinic: 'medical', doctor: 'medical', firstaid: 'medical', pharmacy: 'pharmacy', rescue: 'rescue', aed: 'aed', peak: 'peak', pass: 'pass' };
export function iconUrl(name) {
  const d = ICONS[name](), c = document.createElement('canvas'); c.width = d.width; c.height = d.height; c.getContext('2d').putImageData(d, 0, 0);
  return c.toDataURL();
}

// ---------------------------------------------------------------- features
function networkFeatures(net) {
  const pistes = [], arrows = [], areas = [], lifts = [], stations = [];
  for (const e of net.edges) {
    const p = net.pistes[e.piste], kind = e.freeride ? 'free' : e.foot ? 'foot' : p.connection ? 'conn' : 'piste';
    pistes.push(line(e.line, { t: 'piste', id: p.id, d: p.d, kind, label: [p.ref, p.name].filter(Boolean).join(' ') }));
    if (!e.both && kind !== 'foot') arrows.push(line(e.line, { d: p.d, kind }));
  }
  for (const a of net.areas) areas.push({ type: 'Feature', properties: { d: a.d }, geometry: { type: 'Polygon', coordinates: [a.ring] } });
  for (const l of net.lifts) {
    const minor = l.type === 'magic_carpet' || l.type === 'rope_tow';
    lifts.push(line(l.line, { t: 'lift', id: l.id, minor, two: l.two, label: [l.ref, l.name].filter(Boolean).join(' ') }));
    for (const n of [l.a, l.b]) stations.push(point([net.nodes[n].lon, net.nodes[n].lat], { t: 'lift', id: l.id, minor }));
  }
  return { pistes: fc(pistes), arrows: fc(arrows), areas: fc(areas), lifts: fc(lifts), stations: fc(stations) };
}
// Towns on the ring come first when names compete for space.
const MAIN = /Selva di Val|Corvara in|^Arabba|^Canazei|Ortisei/;
const short = (o, lang) => (o.nm && (o.nm[lang] || o.nm.it)) || o.n;
function poiFeatures(pois, lang) {
  return fc(pois.map((o, id) => point(o.p, { t: 'poi', id, k: o.k, icon: POI_ICON[o.k] || '', label: short(o, lang === 'en' ? 'it' : lang) + (o.k === 'peak' || (o.k === 'pass' && o.road) ? `\n${o.z} m` : ''), r: MAIN.test(o.n) ? 0 : o.r || 3, z: o.z, road: o.road || 0 })));
}

function style(net, pois, loops, lang) {
  const f = networkFeatures(net), geo = (data) => ({ type: 'geojson', data, tolerance: 0.2 });
  const dem = () => ({ type: 'raster-dem', tiles: ['pack://dem/{z}/{x}/{y}'], tileSize: 512, encoding: 'terrarium', minzoom: 7, maxzoom: 12, bounds: BOUNDS });
  const kinds = (...k) => ['match', ['get', 'k'], k, true, false];
  const label = (size, color, halo = 1.8) => ({ paint: { 'text-color': color, 'text-halo-color': 'rgba(255,255,255,.95)', 'text-halo-width': halo }, size });
  const symbolText = (id, source, opt) => ({ id, type: 'symbol', source, ...(opt.filter ? { filter: opt.filter } : {}), ...(opt.minzoom ? { minzoom: opt.minzoom } : {}), ...(opt.maxzoom ? { maxzoom: opt.maxzoom } : {}), layout: { 'text-field': ['get', 'label'], 'text-font': [opt.font || 'medium'], 'text-size': opt.size, ...opt.layout }, paint: label(0, opt.color).paint });
  const poi = (id, k, minzoom, extra = {}) => ({
    id, type: 'symbol', source: 'pois', minzoom, filter: kinds(...k),
    layout: { 'icon-image': ['get', 'icon'], 'icon-size': zoomed(minzoom, 0.8, 16, 1.15), 'icon-allow-overlap': ['step', ['zoom'], false, Z_EVERYTHING, true], 'text-field': ['step', ['zoom'], '', Math.max(14, minzoom), ['get', 'label']], 'text-font': ['medium'], 'text-size': 13, 'text-offset': [0, 1.25], 'text-anchor': 'top', 'text-optional': true, 'text-max-width': 9, ...extra },
    paint: label(13, '#3d2100').paint,
  });
  return {
    version: 8, glyphs: 'pack://font/{fontstack}/{range}.pbf',
    sources: {
      base: { type: 'vector', tiles: ['pack://base/{z}/{x}/{y}'], minzoom: 7, maxzoom: 14, bounds: BOUNDS },
      hill: dem(), terrain: dem(),
      pistes: geo(f.pistes), arrows: geo(f.arrows), areas: geo(f.areas), lifts: geo(f.lifts), stations: geo(f.stations),
      loops: geo(fc([line(loops.cw, { dir: 'cw' }), line(loops.ccw, { dir: 'ccw' })])),
      pois: geo(poiFeatures(pois, lang)), route: geo(fc()), current: geo(fc()), accuracy: geo(fc()), picked: geo(fc()),
    },
    sky: { 'sky-color': '#7fb4e6', 'horizon-color': '#dbe9f5', 'fog-color': '#e8eff5', 'fog-ground-blend': 0.7, 'horizon-fog-blend': 0.6, 'sky-horizon-blend': 0.8, 'atmosphere-blend': 0 },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#f3f6f8' } },
      { id: 'forest', type: 'fill', source: 'base', 'source-layer': 'landuse', filter: ['==', ['get', 'k'], 'forest'], paint: { 'fill-color': '#cfe0cc', 'fill-opacity': 0.85 } },
      { id: 'rock', type: 'fill', source: 'base', 'source-layer': 'landuse', filter: ['==', ['get', 'k'], 'rock'], paint: { 'fill-color': '#dcd9d3', 'fill-opacity': 0.8 } },
      { id: 'glacier', type: 'fill', source: 'base', 'source-layer': 'landuse', filter: ['==', ['get', 'k'], 'glacier'], paint: { 'fill-color': '#d6ecf8' } },
      { id: 'built', type: 'fill', source: 'base', 'source-layer': 'landuse', filter: ['==', ['get', 'k'], 'residential'], paint: { 'fill-color': '#e2d9cd' } },
      { id: 'hillshade', type: 'hillshade', source: 'hill', paint: { 'hillshade-exaggeration': 0.42, 'hillshade-shadow-color': '#42586e', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#5d7185' } },
      { id: 'water', type: 'fill', source: 'base', 'source-layer': 'water', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#8cc0e6' } },
      { id: 'stream', type: 'line', source: 'base', 'source-layer': 'water', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#8cc0e6', 'line-width': zoomed(11, 0.6, 16, 3) } },
      { id: 'cliff', type: 'line', source: 'base', 'source-layer': 'earth', minzoom: 13, paint: { 'line-color': '#8d857a', 'line-width': 1.5, 'line-dasharray': [1, 1] } },
      { id: 'buildings', type: 'fill', source: 'base', 'source-layer': 'buildings', minzoom: 13, paint: { 'fill-color': '#b9ab99' } },
      { id: 'road-case', type: 'line', source: 'base', 'source-layer': 'roads', filter: ['!=', ['get', 'k'], 'minor_road'], paint: { 'line-color': '#a39a8b', 'line-width': zoomed(9, 1.6, 14, 6, 17, 13) } },
      { id: 'road-minor', type: 'line', source: 'base', 'source-layer': 'roads', minzoom: 12.5, filter: ['==', ['get', 'k'], 'minor_road'], paint: { 'line-color': '#c9c0b2', 'line-width': zoomed(12.5, 0.8, 17, 6) } },
      { id: 'road', type: 'line', source: 'base', 'source-layer': 'roads', filter: ['!=', ['get', 'k'], 'minor_road'], paint: { 'line-color': '#fffdf6', 'line-width': zoomed(9, 0.8, 14, 4, 17, 10) } },

      { id: 'loop-case', type: 'line', source: 'loops', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': zoomed(9, 6, 12, 9, 15, 17), 'line-offset': zoomed(9, 1.8, 12, 3, 15, 7) } },
      { id: 'loop', type: 'line', source: 'loops', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'dir'], 'cw', COLORS.cw, COLORS.ccw], 'line-width': zoomed(9, 3.5, 12, 6, 15, 12), 'line-offset': zoomed(9, 1.8, 12, 3, 15, 7), 'line-opacity': zoomed(12, 1, 14.5, 0.75) } },
      { id: 'area', type: 'fill', source: 'areas', minzoom: Z_ALL, paint: { 'fill-color': byD, 'fill-opacity': 0.12 } },
      { id: 'route-case', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1a1a1a', 'line-width': zoomed(9, 9, 13, 15, 16, 24) } },
      { id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': COLORS.route, 'line-width': zoomed(9, 6, 13, 11, 16, 19) } },
      { id: 'current', type: 'line', source: 'current', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#00e5ff', 'line-width': zoomed(9, 7, 13, 12, 16, 20) } },
      { id: 'picked', type: 'line', source: 'picked', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#00e5ff', 'line-width': zoomed(9, 8, 13, 13, 16, 20), 'line-opacity': 0.8 } },
      { id: 'conn', type: 'line', source: 'pistes', minzoom: 12.5, filter: ['match', ['get', 'kind'], ['conn', 'foot'], true, false], paint: { 'line-color': ['case', ['>', ['get', 'd'], 0], byD, COLORS[0]], 'line-width': zoomed(12.5, 1.5, 16, 4), 'line-dasharray': [1.5, 1.2] } },
      { id: 'free', type: 'line', source: 'pistes', minzoom: 12.5, filter: ['==', ['get', 'kind'], 'free'], paint: { 'line-color': '#a65300', 'line-width': 2, 'line-dasharray': [0.6, 2] }, layout: { 'line-cap': 'round' } },
      { id: 'piste-case', type: 'line', source: 'pistes', minzoom: Z_ALL - 0.4, filter: ['==', ['get', 'kind'], 'piste'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': zoomed(11, 2.6, 13, 5, 16, 11), 'line-opacity': zoomed(Z_ALL - 0.4, 0, Z_ALL, 1) } },
      { id: 'piste', type: 'line', source: 'pistes', minzoom: Z_ALL - 0.4, filter: ['==', ['get', 'kind'], 'piste'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': byD, 'line-width': zoomed(11, 1.4, 13, 3.2, 16, 7), 'line-opacity': zoomed(Z_ALL - 0.4, 0, Z_ALL, 1) } },
      { id: 'lift-case', type: 'line', source: 'lifts', filter: ['any', ['!', ['get', 'minor']], ['>=', ['zoom'], 14]], paint: { 'line-color': '#fff', 'line-width': zoomed(9, 2.2, 13, 5, 16, 7) } },
      { id: 'lift', type: 'line', source: 'lifts', filter: ['any', ['!', ['get', 'minor']], ['>=', ['zoom'], 14]], paint: { 'line-color': COLORS.lift, 'line-width': zoomed(9, 1.1, 13, 2.6, 16, 4) } },
      { id: 'lift-tick', type: 'line', source: 'lifts', minzoom: 13, filter: ['!', ['get', 'minor']], paint: { 'line-color': COLORS.lift, 'line-width': zoomed(13, 7, 16, 12), 'line-dasharray': [0.25, 2.5] } },
      { id: 'station', type: 'symbol', source: 'stations', minzoom: 12.3, filter: ['any', ['!', ['get', 'minor']], ['>=', ['zoom'], 14.5]], layout: { 'icon-image': 'station', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': zoomed(12.3, 0.8, 16, 1.4) } },
      { id: 'loop-arrow', type: 'symbol', source: 'loops', maxzoom: 14, layout: { 'symbol-placement': 'line', 'symbol-spacing': 90, 'icon-image': ['match', ['get', 'dir'], 'cw', 'arrow-cw', 'arrow-ccw'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map', 'icon-size': zoomed(10, 0.9, 13, 1.1), 'icon-offset': zoomed(9, ['literal', [0, 2]], 13, ['literal', [0, 4]]) } },
      { id: 'piste-arrow', type: 'symbol', source: 'arrows', minzoom: 12.8, filter: ['!=', ['get', 'kind'], 'free'], layout: { 'symbol-placement': 'line', 'symbol-spacing': zoomed(12.8, 70, 16, 130), 'icon-image': ['concat', 'arrow-', ['to-string', ['get', 'd']]], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map', 'icon-size': zoomed(12.8, 0.65, 16, 1.1) } },
      { id: 'lift-arrow', type: 'symbol', source: 'lifts', minzoom: 12.8, filter: ['!', ['get', 'minor']], layout: { 'symbol-placement': 'line', 'symbol-spacing': 160, 'icon-image': ['case', ['get', 'two'], 'arrow-two', 'arrow-lift'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map', 'icon-size': zoomed(12.8, 0.7, 16, 1.1) } },
      { id: 'accuracy', type: 'fill', source: 'accuracy', paint: { 'fill-color': '#0a6cff', 'fill-opacity': 0.16, 'fill-outline-color': '#0a6cff' } },

      poi('peaks', ['peak'], 12.4, { 'text-field': ['step', ['zoom'], '', 12.8, ['get', 'label']], 'text-size': 12, 'text-offset': [0, 0.6], 'icon-allow-overlap': false, 'symbol-sort-key': ['-', 0, ['get', 'z']] }),
      symbolText('piste-name', 'pistes', { minzoom: Z_NAMES, filter: ['match', ['get', 'kind'], ['piste', 'free'], true, false], size: zoomed(13, 12, 17, 16), color: ['case', ['==', ['get', 'kind'], 'free'], '#7a3b00', byD], layout: { 'symbol-placement': 'line', 'text-offset': [0, 1], 'symbol-spacing': 260, 'text-max-angle': 38 } }),
      symbolText('lift-name', 'lifts', { minzoom: 13, filter: ['any', ['!', ['get', 'minor']], ['>=', ['zoom'], 15]], size: zoomed(13, 12, 17, 16), color: '#4a0f70', layout: { 'symbol-placement': 'line', 'text-offset': [0, -1], 'symbol-spacing': 280, 'text-max-angle': 38 } }),
      poi('services', ['toilets', 'aed', 'pharmacy', 'doctor'], 13.8),
      poi('huts-small', ['bar', 'food', 'bivouac'], 13.8),
      poi('huts', ['hut'], 13),
      poi('medical', ['clinic', 'firstaid', 'rescue'], 11.7),
      symbolText('passes', 'pois', { minzoom: 13, filter: ['all', kinds('pass'), ['==', ['get', 'road'], 0]], font: 'regular', size: 12, color: '#5b4a36', layout: {} }),
      symbolText('passes-main', 'pois', { minzoom: 10.6, filter: ['all', kinds('pass'), ['==', ['get', 'road'], 1]], size: zoomed(10, 12, 15, 15), color: '#5b2d00', layout: { 'symbol-sort-key': 1 } }),
      symbolText('hamlets', 'pois', { minzoom: 13, filter: kinds('hamlet'), size: 13, color: '#333', layout: {} }),
      symbolText('towns', 'pois', { filter: kinds('town'), size: zoomed(9, 13, 12, 16, 15, 20), color: '#111', layout: { 'symbol-sort-key': ['get', 'r'], 'text-padding': 3, 'text-max-width': 8, 'text-variable-anchor': ['center', 'bottom', 'top', 'left', 'right'], 'text-radial-offset': 0.6 } }),
    ],
  };
}

const DARK = { cw: '#b34d00', ccw: '#006b2c' };
function addImages(map) {
  const add = (n, d) => { if (!map.hasImage(n)) map.addImage(n, d, { pixelRatio: 2 }); };
  for (const d of [0, 1, 2, 3]) add(`arrow-${d}`, arrow(COLORS[d]));
  add('arrow-lift', arrow(COLORS.lift));
  add('arrow-cw', arrow(DARK.cw)); add('arrow-ccw', arrow(DARK.ccw));
  add('arrow-two', draw(22, (g) => { g.lineJoin = 'round'; for (const pass of [0, 1]) for (const s of [1, -1]) { g.save(); g.translate(11, 11); g.scale(s, 1); g.beginPath(); g.moveTo(3, -5); g.lineTo(9.5, 0); g.lineTo(3, 5); g.closePath(); if (!pass) { g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); } else { g.fillStyle = COLORS.lift; g.fill(); } g.restore(); } }));
  for (const n of Object.keys(ICONS)) add(n, ICONS[n]());
}

export class SkiMap {
  constructor(el, { net, pois, loops, lang, onPick, onMode, onMoveByUser, onReady }) {
    this.net = net; this.pois = pois; this.is3d = false; this.onMode = onMode;
    const map = this.map = new ml.Map({
      container: el, style: style(net, pois, loops, lang), bounds: [[11.705, 46.462], [11.905, 46.572]], fitBoundsOptions: { padding: { top: 90, bottom: 110, left: 14, right: 14 } },
      minZoom: 7.6, maxZoom: 18, maxPitch: 70, maxBounds: [[11.0, 45.9], [12.9, 47.2]], attributionControl: false, pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      touchPitch: true, cooperativeGestures: false, dragRotate: true, fadeDuration: 150, maxTileCacheZoomLevels: 3, localIdeographFontFamily: false, renderWorldCopies: false,
    });
    map.touchZoomRotate.enable();
    addImages(map);
    map.on('styleimagemissing', () => addImages(map));
    map.on('load', () => onReady && onReady());
    map.on('error', (e) => { if (e.error?.message !== COARSER) console.warn(e.error?.message || e); });
    // Tilting starts the terrain; back near flat it is switched off again to save battery and memory.
    map.on('pitchstart', () => { if (!this.is3d && !this.flattening) this.#terrain(true); });
    map.on('pitch', () => { const up = map.getPitch() > 8; if (up !== this.is3d && !this.flattening) { this.is3d = up; onMode(up); } });
    map.on('pitchend', (e) => {
      if (this.flattening) return;
      if (map.getPitch() < 15) this.flat(!!e.originalEvent);
    });
    map.on('click', (e) => onPick(this.pick(e.point), [e.lngLat.lng, e.lngLat.lat]));
    for (const ev of ['dragstart', 'zoomstart', 'rotatestart']) map.on(ev, (e) => { if (e.originalEvent) onMoveByUser(ev); });
    const resize = () => map.resize();
    addEventListener('resize', resize); document.addEventListener('visibilitychange', () => { if (!document.hidden) resize(); });
  }

  #terrain(on) {
    const has = !!this.map.getTerrain();
    if (on !== has) this.map.setTerrain(on ? { source: 'terrain', exaggeration: 1.15 } : null);
  }

  flat() {
    const map = this.map; this.flattening = true; this.is3d = false; this.onMode(false);
    map.once('moveend', () => { this.#terrain(false); this.flattening = false; });
    map.easeTo({ pitch: 0, duration: map.getPitch() < 1 ? 0 : 500 });
  }

  toggle3d() {
    if (this.is3d) return this.flat();
    this.#terrain(true); this.is3d = true; this.onMode(true);
    const z = Math.max(this.map.getZoom(), 12.2);
    this.map.easeTo({ pitch: 62, zoom: z, duration: 1100 });
  }

  pick(pt) {
    const r = 16, box = [[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]];
    const layers = ['huts', 'huts-small', 'services', 'medical', 'station', 'lift', 'lift-name', 'piste', 'piste-name', 'conn', 'free', 'peaks', 'towns', 'passes-main', 'passes'].filter((l) => this.map.getLayer(l));
    const f = this.map.queryRenderedFeatures(box, { layers });
    if (!f.length) return null;
    const rank = (x) => (x.properties.t === 'poi' ? (['peak', 'pass', 'town'].includes(x.properties.k) ? 3 : 0) : x.layer.id.startsWith('lift') || x.layer.id === 'station' ? 1 : 2);
    f.sort((a, b) => rank(a) - rank(b));
    return { type: f[0].properties.t, id: f[0].properties.id };
  }

  setRoute(route) {
    const m = this.map;
    m.getSource('route').setData(fc(route ? route.steps.filter((s) => s.line && s.line.length > 1).map((s) => line(s.line)) : []));
    if (!route) this.setCurrent(null);
  }
  setCurrent(step) { this.map.getSource('current').setData(fc(step && step.line && step.line.length > 1 ? [line(step.line)] : [])); }
  setPicked(lines) { this.map.getSource('picked').setData(fc((lines || []).map((l) => line(l)))); }
  setLang(lang) { this.map.getSource('pois').setData(poiFeatures(this.pois, lang)); }

  fit(coords, bottom = 320) {
    if (!coords.length) return;
    const b = new ml.LngLatBounds(); coords.forEach((c) => b.extend(c));
    const h = this.map.getContainer().clientHeight;
    this.map.fitBounds(b, { padding: { top: 120, bottom: Math.min(bottom, h * 0.55), left: 40, right: 76 }, maxZoom: 15, duration: 700, pitch: this.map.getPitch() });
  }
  fly(p, zoom = 14.5, bottom = 0) { this.map.easeTo({ center: p, zoom: Math.max(this.map.getZoom(), zoom), offset: [0, -bottom / 2], duration: 700 }); }
  center() { const c = this.map.getCenter(); return [c.lng, c.lat]; }
  zoomBy(d) { this.map.easeTo({ zoom: this.map.getZoom() + d, duration: 250 }); }

  /** pos: { lon, lat, accuracy, heading, stale } or null. Drawn only, never kept. */
  setPosition(pos) {
    if (!pos) { this.marker?.remove(); this.marker = null; this.map.getSource('accuracy')?.setData(fc()); return; }
    if (!this.marker) {
      const el = document.createElement('div'); el.className = 'me'; el.innerHTML = '<i></i><b></b>';
      this.marker = new ml.Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat([pos.lon, pos.lat]).addTo(this.map);
    }
    const el = this.marker.getElement();
    this.marker.setLngLat([pos.lon, pos.lat]);
    el.classList.toggle('stale', !!pos.stale);
    el.classList.toggle('heading', pos.heading !== null && pos.heading !== undefined);
    if (pos.heading !== null && pos.heading !== undefined) this.marker.setRotation(pos.heading);
    const src = this.map.getSource('accuracy');
    if (src) {
      const ring = [], kx = 111320 * Math.cos(pos.lat * Math.PI / 180), r = Math.min(pos.accuracy, 2000);
      for (let i = 0; i <= 48; i++) { const a = i / 48 * 2 * Math.PI; ring.push([pos.lon + Math.cos(a) * r / kx, pos.lat + Math.sin(a) * r / 111195]); }
      src.setData(fc(r > 12 ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }] : []));
    }
  }
  inArea(p) { return p[0] > BOUNDS[0] && p[0] < BOUNDS[2] && p[1] > BOUNDS[1] && p[1] < BOUNDS[3]; }
}
export { fold };
