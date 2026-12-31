// The map's behaviour: tiles from the phone, 2D/3D, taps, position, navigation camera. Its look is in style.js.
import * as ml from '../vendor/maplibre-gl.js';
import { baseTile, terrainTile, photoTile, font } from './store.js';
import { BOUNDS, COLORS, mapStyle, addImages, skiFeatures, placeFeatures, stayFeatures, setPhoto, fc, line, point, WAY, WAY_THIN } from './style.js';

const COARSER = 'only coarser tiles here';
ml.setWorkerUrl(new URL('../vendor/maplibre-gl-worker.js', import.meta.url).href);
ml.addProtocol('pack', async ({ url }) => {
  const [kind, ...p] = url.slice(7).split('/');
  const tile = { base: baseTile, dem: terrainTile, sat: photoTile }[kind];
  if (tile) {
    const data = await tile(...p);
    if (!data) throw new Error(COARSER); // the map then keeps showing the coarser tile
    return { data };
  }
  if (kind === 'font') {
    const file = `${p[0]}/${p[1]}`;
    if (!/^medium\/(0-255|256-511|8192-8447)\.pbf$/.test(file)) return { data: new ArrayBuffer(0) };
    return { data: await font(file) };
  }
  throw new Error('unknown resource');
});

const WORLD = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
const LINES = ['lift', 'piste', 'conn', 'free'], NAMES = ['towns', 'hamlets', 'passes-main', 'passes', 'peaks'];
const LABELS = ['lift-name', 'lift-no', 'piste-no', 'stars', 'tickets', 'huts', 'food', 'food-far', 'toilets', 'care', 'care-more', 'stays', 'station-type', 'station', 'lift', 'piste-name', 'piste', 'conn-name', 'conn', 'free', 'towns', 'hamlets', 'passes-main', 'passes', 'peaks'];

/** One of the two skis that show where I am, seen from above; between the bindings stands the measured point. */
const SKI = '<g transform="translate(X 0)"><path d="M0 2C2.6 4.8 4.6 9 4.5 13.5 4.3 19.5 3.3 24 3.3 29.5S4 42.5 4.2 49C4.2 52.2 2.6 53.5 0 53.5S-4.2 52.2-4.2 49C-4 42.5-3.3 35-3.3 29.5S-4.3 19.5-4.5 13.5C-4.6 9-2.6 4.8 0 2Z"/><rect x="-2.3" y="24" width="4.6" height="10.5" rx="1.5"/></g>';

// Where the mark of a friend may stand, the nearest first: beside, below and above the place.
export class SkiMap {
  /** regions: [{ id, at, polygons, label, rank }], towns: Map of place id -> rank, photo: finest zoom of the satellite pictures or 0 */
  constructor(el, { net, pois, loops, lang, regions, towns, photo = 0, start = null, light = false, onPick, onMode, onMoveByUser, onStyle = () => {}, onReady, onLost = () => {}, onGap = () => {} }) {
    Object.assign(this, { net, pois, regions, towns, lang, onMode, is3d: false, photo: false, pass: null, off: null, home: null });
    const map = this.map = new ml.Map({
      container: el, style: mapStyle({ net, places: placeFeatures(pois, lang, towns), loops, regions, lang, satellite: photo }),
      bounds: start || [[11.45, 46.22], [12.46, 46.84]], fitBoundsOptions: { padding: { top: 96, bottom: 120, left: 26, right: 92 } },
      minZoom: 7.4, maxZoom: 18, maxPitch: 72, maxBounds: [[10.7, 45.75], [13.2, 47.35]], attributionControl: false, pixelRatio: light ? 1 : Math.min(window.devicePixelRatio || 1, 2),
      touchPitch: true, cooperativeGestures: false, dragRotate: true, fadeDuration: 150, maxTileCacheZoomLevels: light ? 1 : 3, localIdeographFontFamily: false, renderWorldCopies: false,
    });
    map.touchZoomRotate.enable();
    addImages(map);
    map.on('styleimagemissing', () => addImages(map));
    // Closed lifts, the ski pass and the route are shown as soon as there is a style, not only when the last tile has come.
    map.once('style.load', () => { this.ready = true; onStyle(); });
    map.on('load', () => onReady && onReady());
    map.on('error', (e) => { if (e.error?.message === COARSER) return; console.warn(e.error?.message || e); if (e.sourceId) onGap(e.sourceId === 'photo' || e.sourceId === 'sat' ? 'sat' : e.sourceId); });
    // Phones take the graphics memory away from apps in the background. In 3D the map comes back damaged: start flat again.
    let gone = null;
    map.on('webglcontextlost', () => { clearTimeout(gone); const wait = () => { gone = setTimeout(() => (document.hidden ? wait() : onLost(true)), 4000); }; wait(); });
    map.on('webglcontextrestored', () => {
      clearTimeout(gone); onLost(false);
      const again = () => { if (!map.isStyleLoaded()) { setTimeout(again, 250); return; } addImages(map); this.#terrain(true); this.flat(0); this.dirty = true; this.#refresh(); if (this.stays) this.setStays(this.stays); onStyle(); }; // and whatever has changed since it was gone
      setTimeout(again, 250);
    });
    // Tilting starts the terrain; back near flat it is switched off again to save battery and memory.
    map.on('pitchstart', () => { if (!this.is3d && !this.flattening) this.#terrain(true); });
    map.on('pitch', (e) => { if (!e.originalEvent) return; const up = map.getPitch() > 8; if (up !== this.is3d && !this.flattening) { this.is3d = up; onMode(up); } });
    map.on('pitchend', (e) => { if (e.originalEvent && !this.flattening && !this.tracking && map.getPitch() < 15) this.flat(); });
    map.on('click', (e) => onPick(this.pick(e.point), [e.lngLat.lng, e.lngLat.lat]));
    for (const ev of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart']) map.on(ev, (e) => { if (e.originalEvent) { this.tracking = false; onMoveByUser(ev); } });
    const resize = () => map.resize();
    addEventListener('resize', resize); document.addEventListener('visibilitychange', () => { if (!document.hidden) resize(); });
  }

  #set(source, data) { this.map.getSource(source)?.setData(data); }
  /** sources: the ones that have changed. All of them together cost a slow phone a third of a second, during which no button answers. */
  #refresh(sources = ['pistes', 'numbers', 'lifts', 'liftNames', 'stations']) {
    if (!this.ready || (!this.pass && !this.off && !this.dirty)) return;
    this.dirty = !!(this.pass || this.off);
    const f = skiFeatures(this.net, { covered: this.pass?.covered, usable: this.pass?.pistes, off: this.off, lang: this.lang });
    for (const k of sources) this.#set(k, f[k]);
  }

  #terrain(on) {
    const has = !!this.map.getTerrain();
    if (on !== has) this.map.setTerrain(on ? { source: 'terrain', exaggeration: 1.15 } : null);
  }
  flat(ms = 500) {
    const map = this.map; this.flattening = false; map.stop(); this.flattening = true; this.is3d = false; this.onMode(false);
    map.once('moveend', () => { this.#terrain(false); this.flattening = false; });
    map.easeTo({ pitch: 0, duration: map.getPitch() < 1 ? 0 : ms });
  }
  toggle3d() {
    if (this.is3d) return this.flat();
    this.map.stop(); this.is3d = true; this.onMode(true); // the button first: the first picture with the terrain takes long
    requestAnimationFrame(() => setTimeout(() => { if (!this.is3d) return; this.#terrain(true); this.map.easeTo({ pitch: 62, zoom: Math.max(this.map.getZoom(), 12.2), duration: 1100 }); }, 0));
  }
  setPhoto(on) { this.photo = on; setPhoto(this.map, on); }

  /** Ski pass: { covered: Set of lifts, pistes: Set of pistes, shape: polygons } or null for the whole Dolomiti Superski. */
  setPass(pass) {
    this.pass = pass;
    const p = pass ? pass.shape : [];
    this.#set('veil', fc(p.length ? [{ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: [[WORLD, ...p.map((x) => x[0])], ...p.flatMap((x) => x.slice(1).map((h) => [h]))] } }] : []));
    this.#set('veilLine', fc(p.flatMap((x) => x.map((r) => line(r)))));
    this.#refresh();
  }
  /** With the signal back: the tiles that could not be loaded are asked for again. */
  retry() {
    // By their numbers: without them the library leaves tiles that have failed once waiting for ever.
    const map = this.map, b = map.getBounds(), ids = [], at = (lon, lat, z) => { const n = 2 ** z, s = Math.sin(lat * Math.PI / 180); return [Math.floor((lon + 180) / 360 * n), Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n)]; };
    for (let z = 7; z <= Math.min(14, Math.ceil(map.getZoom()) + 1); z++) { const [x0, y0] = at(b.getWest(), b.getNorth(), z), [x1, y1] = at(b.getEast(), b.getSouth(), z); for (let x = x0 - 1; x <= x1 + 1; x++) for (let y = y0 - 1; y <= y1 + 1; y++) ids.push({ z, x, y }); }
    for (const id of ['base', 'hill', 'terrain', 'sat']) if (map.getSource(id)) try { map.refreshTiles(id, ids); } catch { /* not in use now */ }
  }
  /** Lifts not to use: reported closed or avoided by the skier. */
  setOff(set) {
    const key = set ? [...set].sort((a, b) => a - b).join() : ''; if (this.ready && key === this.offIs) return; if (this.ready) this.offIs = key;
    this.off = key ? set : null; this.#refresh(['lifts', 'liftNames', 'stations']); // a closed lift changes no run
  }
  /** A finger is on a button: the camera stands still until the button has answered. null: it answers now, and what it wants to show moves at once. */
  hold(on) { clearTimeout(this.letting); if (on === null) { this.held = false; return; } if (on) { this.held = true; if (this.tracking && !this.flattening && this.map.isMoving()) this.map.stop(); } this.letting = setTimeout(() => { this.held = false; }, on ? 1500 : 250); }

  pick(pt) {
    const r = 15, box = [[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]], far = this.map.getZoom() < 10.5;
    if (far) { const name = (where) => this.map.queryRenderedFeatures(where, { layers: ['region-name'] })[0], a = name([pt.x, pt.y]) || name(box); // the name under the finger, before one beside it
      if (a) return { type: 'area', id: a.properties.id }; }
    const all = this.map.queryRenderedFeatures(box, { layers: LABELS.filter((l) => this.map.getLayer(l)) }), f = far ? all.filter((x) => !LINES.includes(x.layer.id)) : all;
    if (!f.length) return all.length ? { type: 'closer' } : null; // seen from so far a whole ski area lies under the finger
    const exact = new Set(this.map.queryRenderedFeatures([pt.x, pt.y], { layers: ['lift-name', 'lift-no', 'piste-no', 'stars', 'tickets', 'huts', 'food', 'food-far', 'care', 'care-more', 'toilets', 'stays', 'station-type', ...NAMES].filter((l) => this.map.getLayer(l)) }).map((x) => x.layer.id + x.properties.id));
    // Of several lines the one under the finger, otherwise the nearest one.
    const away = (x) => { if (!LINES.includes(x.layer.id)) return 0; let m = r * 2; const g = x.geometry, all = g.type === 'MultiLineString' ? g.coordinates : g.type === 'LineString' ? [g.coordinates] : []; for (const l of all) for (let i = 1, a = l.length && this.map.project(l[0]); i < l.length; i++) { const b = this.map.project(l[i]), dx = b.x - a.x, dy = b.y - a.y, q = dx * dx + dy * dy, k = q ? Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / q)) : 0; m = Math.min(m, Math.hypot(pt.x - a.x - k * dx, pt.y - a.y - k * dy)); a = b; } return Math.max(0, m - 3); };
    const order = (x) => (exact.has(x.layer.id + x.properties.id) ? 0 : NAMES.includes(x.layer.id) ? 3000 : 100) + LABELS.indexOf(x.layer.id) + away(x) * 100; // the name of a village beside the finger counts less than a lift or run beside it
    f.sort((a, b) => order(a) - order(b));
    return { type: f[0].properties.t, id: f[0].properties.id };
  }

  /** done: number of steps already behind; walks: the lines on foot, straight as the crow flies */
  setRoute(route, done = 0, walks = []) {
    this.setWalk(route ? walks : []);
    this.#set('route', fc(route ? route.steps.map((s, i) => [s, i]).filter(([s]) => s.line && s.line.length > 1).map(([s, i]) => line(s.line, { done: i < done })).reverse() : []));
    this.way = route ? route.steps.map((s, i) => [s, i < done]).filter(([s]) => s.k === 'lift') : [];
    this.routed = !!route; this.#loops();
    if (!route) this.setCurrent(null); else this.#edges();
  }
  /** Lifts have a white edge. On the route the edge takes the colour of the line below it, so that the way stays one band. */
  #edges(now = this.now) {
    this.now = now; const to = new Map((this.way || []).map(([s, done]) => [s.lift, done ? COLORS.done : this.sunny ? COLORS.dark : COLORS.route])); if (now?.k === 'lift') to.set(now.lift, COLORS.now);
    this.map.setPaintProperty('lift-case', 'line-color', to.size ? ['match', ['get', 'id'], ...[...to].flat(), '#fff'] : '#fff');
  }
  /** On foot to the first lift, or from the last piste to the door: dots, because nobody has drawn that way. */
  setWalk(lines) { this.#set('walk', fc(lines.map((l) => line(l)))); }
  setCurrent(step, next) {
    this.#edges(step || null);
    this.#set('current', fc(step && step.line && step.line.length > 1 ? [line(step.line)] : []));
    this.#set('turn', fc(next && next.line && next.line.length ? [point(next.line[0], { icon: next.icon })] : []));
  }
  /** Hotels and guest houses: read when somebody looks at a village from close by. */
  setStays(stays) { this.stays = stays; this.#set('stays', stayFeatures(stays)); }
  /** The way done today: drawn only, never kept. */
  setTrace(lines) { this.#set('trace', fc(lines.filter((l) => l.length > 1).map((l) => line(l)))); }
  /** Stretches of piste in the sun. The way is as yellow as they are: over them it is a thin dark line, so that one sees where it lies in the sun. */
  setSun(lines) { if (this.sunny !== !!lines) { this.sunny = !!lines; this.#edges(); } this.#set('sun', fc((lines || []).map((l) => line(l)))); this.#loops(); for (const [l, paint] of Object.entries(lines ? WAY_THIN : WAY)) for (const [k, v] of Object.entries(paint)) this.map.setPaintProperty(l, k, v); }
  /** The two Sellaronda bands step back for what counts now: the way, or the sun. */
  #loops() { const o = this.routed ? 0.35 : this.sunny ? 0.25 : null; for (const [l, k, full] of [['loop-case', 'line-opacity', 0.95], ['loop', 'line-opacity', 1], ['loop-way', 'icon-opacity', 1]]) this.map.setPaintProperty(l, k, o ?? full); }
  /** What was chosen: the lines of a lift or run, or a ring around a place among its neighbours. */
  setPicked(lines, at = null) { this.#set('picked', fc([...(lines || []).map((l) => line(l)), ...(at ? [point(at)] : [])])); }
  setLang(lang, regions) {
    if (lang !== this.lang) { this.lang = lang; this.dirty = true; this.#refresh(); }
    this.#set('places', placeFeatures(this.pois, lang, this.towns));
    if (regions) this.#set('regionNames', fc(regions.map((r) => point(r.at, { id: r.id, label: r.label, r: r.rank }))));
  }

  /** room: pixels covered by controls on each side { top, bottom, left, right } */
  fit(coords, room = {}, maxZoom = 15) {
    if (!coords.length) return;
    const b = new ml.LngLatBounds(); coords.forEach((c) => b.extend(c)); this.tracking = false;
    const { clientHeight: h, clientWidth: w } = this.map.getContainer(), { top = 90, bottom = 110, left = 30, right = 76 } = room;
    const v = Math.min(1, (h * 0.86) / (top + bottom)), u = Math.min(1, (w * 0.8) / (left + right)); // always leave some room for the picture itself
    this.map.fitBounds(b, { padding: { top: top * v, bottom: bottom * v, left: left * u, right: right * u }, maxZoom, duration: 700, pitch: this.map.getPitch(), bearing: this.map.getBearing() });
  }
  /** exactly: also farther away than the map stands now, so that a village shows itself with its lifts */
  fly(p, zoom = 14.5, { top = 0, bottom = 0, left = 0, right = 0 } = {}, exactly = false) { const map = this.map; this.tracking = false; this.#ease(p, { bearing: map.getBearing(), pitch: map.getPitch(), zoom: exactly ? zoom : Math.max(map.getZoom(), zoom), offset: [(left - right) / 2, (top - bottom) / 2] }, { duration: 700 }); }
  /** Both in one picture: where the skier is and where to walk to. */
  frame(points, room = {}, maxZoom = 16.5, ms = 950) {
    const map = this.map, b = new ml.LngLatBounds(); points.forEach((c) => b.extend(c)); const { top = 0, bottom = 0, left = 0, right = 0 } = room, { clientHeight: h, clientWidth: w } = map.getContainer(), v = Math.min(1, (h * 0.8) / (top + bottom)), u = Math.min(1, (w * 0.8) / (left + right));
    const cam = map.cameraForBounds(b, { padding: { top: top * v, bottom: bottom * v, left: left * u, right: right * u }, maxZoom, bearing: map.getBearing() }); if (!cam) return;
    this.tracking = true; const c = ml.LngLat.convert(cam.center); this.#ease([c.lng, c.lat], { bearing: map.getBearing(), pitch: this.is3d ? map.getPitch() : 0, zoom: cam.zoom, offset: [0, 0] }, { duration: ms, essential: true });
  }
  /** Standing still, in a queue for example: when nothing would visibly move, nothing is drawn and the battery is left alone. */
  #ease(p, to, how) {
    if (this.held && this.tracking) return; // the next position moves it on
    const map = this.map, q = map.project(p), { clientWidth: w, clientHeight: h } = map.getContainer(), turn = Math.abs((to.bearing - map.getBearing() + 540) % 360 - 180);
    if (Math.hypot(q.x - w / 2 - to.offset[0], q.y - h / 2 - to.offset[1]) < 6 && turn < 2 && Math.abs(to.zoom - map.getZoom()) < 0.02 && Math.abs(to.pitch - map.getPitch()) < 1) return;
    map.easeTo({ center: p, ...to, ...how });
  }
  /** What was tapped stays in sight when a sheet comes up over it. */
  reveal(p, { bottom = 0, left = 0 }) { const q = this.map.project(p), x = left > 90 ? Math.min(0, q.x - left) : 0, y = Math.max(0, q.y - (this.map.getContainer().clientHeight - bottom - 24)); if (x || y) this.map.panBy([x, y], { duration: 350 }); }
  center() { const c = this.map.getCenter(); return [c.lng, c.lat]; }
  /** Tapped quickly several times: each tap counts from where the last one leads, not from where the map is on its way there. */
  zoomBy(d, at) { const map = this.map, now = performance.now(), z = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), (this.goal && now < this.goal.until ? this.goal.z : map.getZoom()) + d)); this.goal = { z, until: now + 300 }; map.easeTo({ zoom: z, duration: at ? 500 : 250, ...(at && { center: at }) }); }
  north() { this.map.easeTo({ bearing: 0, duration: 400 }); }

  /** Navigation camera: keeps the skier in the lower part of the free space, the way ahead pointing up. */
  track(p, { bearing = null, zoom = null, top = 0, bottom = 0, left = 0, right = 0, ms = 950 } = {}) {
    const map = this.map, h = map.getContainer().clientHeight; this.tracking = true;
    if (this.is3d) this.#terrain(true);
    const free = h - top - bottom, y = top + free * (bearing === null ? 0.5 : 0.68) - h / 2;
    this.#ease(p, { bearing: bearing ?? map.getBearing(), pitch: this.is3d ? 58 : 0, zoom: zoom ?? map.getZoom(), offset: [(left - right) / 2, y] }, { duration: ms, easing: (t) => t, essential: true });
  }

  /** pos: { lon, lat, accuracy, heading, stale } or null. Drawn only, never kept. */
  setPosition(pos) {
    if (!pos) { this.marker?.remove(); this.marker = null; this.ring = ''; this.#set('accuracy', fc()); return; }
    if (!this.marker) {
      const el = document.createElement('div'); el.className = 'me'; el.innerHTML = `<div><b></b><svg viewBox="0 0 40 58">${SKI.replace('X', '13')}${SKI.replace('X', '27')}</svg></div>`; this.turn = 0;
      this.marker = new ml.Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'viewport' }).setLngLat([pos.lon, pos.lat]).addTo(this.map);
    }
    const el = this.marker.getElement();
    this.marker.setLngLat([pos.lon, pos.lat]);
    el.classList.toggle('stale', !!pos.stale);
    const turned = pos.heading !== null && pos.heading !== undefined;
    el.classList.toggle('heading', turned);
    if (turned) { this.turn += (pos.heading - this.turn % 360 + 540) % 360 - 180; el.firstChild.style.transform = `rotate(${this.turn.toFixed(1)}deg)`; } // the short way round, also across north
    // The arrow turns several times a second: the ring goes to the map only when it has changed.
    const key = pos.accuracy > 12 ? [pos.lon, pos.lat, pos.accuracy].join() : ''; if (key === this.ring || document.documentElement.dataset.pocket !== undefined) return; this.ring = key; // nothing is drawn behind the dark screen
    const ring = [], kx = 111320 * Math.cos(pos.lat * Math.PI / 180), r = Math.min(pos.accuracy, 2000);
    for (let i = 0; i <= 48; i++) { const a = i / 48 * 2 * Math.PI; ring.push([pos.lon + Math.cos(a) * r / kx, pos.lat + Math.sin(a) * r / 111195]); }
    this.#set('accuracy', fc(r > 12 ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }] : []));
  }
  /** Friends who share their position: { id, name, p, old, text, color }. Drawn only, never kept. onTap(ids): one, or several who stand too close together to be told apart at this zoom. */
  setFriends(list, onTap) {
    if (!this.crew) { this.crew = new Map(); this.map.on('zoom', () => this.#gather()); this.map.on('moveend', () => this.#gather(true)); }
    this.friends = list; this.onFriend = onTap; this.#gather(true);
  }
  /** The tip of every mark stands exactly on the place, at every zoom: nothing is moved aside. Friends whose marks would cover each other share one, with all their names. */
  #gather(sides = false) {
    const packs = [], at = (p) => this.map.project(p);
    for (const f of this.friends) { const q = at(f.p), pack = packs.find((x) => Math.abs(x.q.x - q.x) < 40 && Math.abs(x.q.y - q.y) < 40); if (pack) pack.all.push(f); else packs.push({ q, all: [f] }); }
    const now = new Set(packs.map((x) => x.all[0].id)); let fresh = sides;
    for (const [k, m] of this.crew) if (!now.has(k)) { m.remove(); this.crew.delete(k); fresh = true; }
    for (const { all } of packs) {
      const f = all[0]; let m = this.crew.get(f.id);
      if (!m) {
        const el = document.createElement('button'); el.className = 'pal'; el.append(document.createElement('b'), document.createElement('span'));
        el.addEventListener('click', (e) => { e.stopPropagation(); this.onFriend(m.ids); });
        m = new ml.Marker({ element: el, anchor: 'bottom', opacityWhenCovered: 1 }).setLngLat(f.p).addTo(this.map); this.crew.set(f.id, m);
      }
      m.setLngLat(f.p); m.ids = all.map((x) => x.id); const key = all.map((x) => [x.id, x.name, x.text, x.old].join('|')).join('||'); if (m.key === key) continue; m.key = key; fresh = true;
      const el = m.getElement(), [dot, tag] = el.children, many = all.length > 1, made = (n, text) => { const e = document.createElement(n); e.textContent = text; return e; };
      el.classList.toggle('many', many); el.classList.toggle('old', all.every((x) => x.old)); el.setAttribute('aria-label', all.map((x) => `${x.name}, ${x.text}`).join('; ')); el.style.setProperty('--pal', many ? '#0b2f6b' : f.color);
      dot.replaceChildren(many ? String(all.length) : f.icon ? f.icon() : [...f.name][0].toUpperCase()); const most = all.length > 4 ? 3 : 4, rows = all.slice(0, most).map((x) => { const r = document.createElement('i'); r.append(made('strong', x.name), made('small', x.text)); return r; }); if (all.length > most) rows.push(made('small', `+${all.length - most}`)); tag.replaceChildren(...rows);
    }
    if (fresh) this.#names(packs);
  }
  /** The buttons over the map have moved: the names are put beside the marks once more when they have come to rest. */
  names() { if (!this.crew?.size) return; clearTimeout(this.tidy); this.tidy = setTimeout(() => this.#gather(true), 350); }
  /** The name stands beside the mark: on the right, on the left if there is no room, and nowhere if it would cover another mark. Rather on the side where no button lies over it. */
  #names(packs) {
    const wide = this.map.getContainer().clientWidth, taken = packs.map(({ q }) => ({ l: q.x - 19, r: q.x + 19, t: q.y - 48, b: q.y })); if (this.marker) { const q = this.map.project(this.marker.getLngLat()); taken.push({ l: q.x - 15, r: q.x + 15, t: q.y - 15, b: q.y + 15 }); }
    const keys = [...document.querySelectorAll('#bar, #navCard, #side > *, #left > *, #mid > *')].map((e) => e.getBoundingClientRect()).filter((o) => o.width).map((o) => ({ l: o.left, r: o.right, t: o.top, b: o.bottom })), hits = (o, x) => o.l < x.r && o.r > x.l && o.t < x.b && o.b > x.t;
    const found = packs.map(({ q, all }, i) => {
      const el = this.crew.get(all[0].id).getElement(), { offsetWidth: w, offsetHeight: h } = el.lastChild, box = (left) => ({ l: left ? q.x - 22 - w : q.x + 22, r: left ? q.x - 22 : q.x + 22 + w, t: q.y - 29 - h / 2, b: q.y - 29 + h / 2 });
      const sides = [false, true].filter((left) => { const o = box(left); return o.l > 4 && o.r < wide - 4 && !taken.some((x, k) => k !== i && hits(o, x)); }), side = sides.find((left) => !keys.some((x) => hits(box(left), x))) ?? sides[0];
      if (side !== undefined) taken.push(box(side)); return [el, side];
    });
    for (const [el, side] of found) { el.classList.toggle('left', side === true); el.classList.toggle('bare', side === undefined); }
  }
  inArea(p) { return p[0] > BOUNDS[0] && p[0] < BOUNDS[2] && p[1] > BOUNDS[1] && p[1] < BOUNDS[3]; }
}
