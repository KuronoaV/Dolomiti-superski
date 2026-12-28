// Loads the app's own files. In the browser the service worker answers these from the phone when offline.
import { gunzip } from './gunzip.js';

const packs = new Map();
export async function loadBuffer(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.arrayBuffer();
}
export async function loadJson(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}

/** One pack of the base map: uint32 index length, JSON index, tiles. Read whole, never by byte ranges. */
function pack(name) {
  if (!packs.has(name)) {
    const p = loadBuffer(`data/basemap/${name}.gz`).then(gunzip).then((buf) => {
      const n = new DataView(buf).getUint32(0, true);
      return { buf, at: 4 + n, index: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) };
    });
    p.catch(() => packs.delete(name));
    packs.set(name, p);
  }
  return packs.get(name);
}
/** The squares of zoom 10 that have closer tiles: west, east, north, south. */
const SQUARES = [544, 547, 360, 363];
/**
 * A map tile, or null where only coarser tiles exist (far from the pistes). Small files make the first map fast:
 * one for every tile of the far zooms, one per square for zoom 10 and 11, one per square for everything closer.
 */
export async function baseTile(z, x, y) {
  [z, x, y] = [+z, +x, +y];
  const X = x >> Math.max(z - 10, 0), Y = y >> Math.max(z - 10, 0);
  if (z > 9 && (X < SQUARES[0] || X > SQUARES[1] || Y < SQUARES[2] || Y > SQUARES[3])) return null;
  const b = await pack(z <= 9 ? `far-${z}-${x}-${y}` : `${z <= 11 ? 'mid-' : ''}${X}-${Y}`), e = b.index[`${z}/${x}/${y}`];
  return e ? b.buf.slice(b.at + e[0], b.at + e[0] + e[1]) : z > 9 ? null : new ArrayBuffer(0);
}

let detail = null;
const fine = () => { detail ||= loadJson('data/terrain/index.json').then((l) => new Set(l)); detail.catch(() => { detail = null; }); return detail; };
/** What the first map needs besides the data: asked for early. On the very first start that includes the script of the map's two helpers, which would each fetch it for themselves. */
export const warm = () => { fine().catch(() => {}); if (!navigator.serviceWorker?.controller) loadBuffer('vendor/maplibre-gl-worker.js').catch(() => {}); };
/** On the very first start the names go before the relief, which is ten times as big: it waits for them, five seconds at most. */
let named = () => {};
const names = navigator.serviceWorker?.controller ? null : new Promise((done) => { named = done; });
export const font = (file) => loadBuffer(`fonts/${file}`).finally(named);
/** Terrain: fine zooms exist only around the pistes; elsewhere the map keeps using the next coarser tile. */
export async function terrainTile(z, x, y) {
  if (+z > 9) {
    if (!(await fine()).has(`${z}/${x}/${y}`)) return null;
  }
  if (names) await Promise.race([names, new Promise((r) => { setTimeout(r, 5000); })]);
  return loadBuffer(`data/terrain/${z}/${x}/${y}.webp`);
}

let photo = null;
/** Satellite pictures (optional download): the index lists the tiles that exist, everything else stays with the coarser one. */
export const photoIndex = () => { photo ||= loadJson('data/photo/index.json').then((i) => ({ ...i, set: new Set(i.fine) })); photo.catch(() => { photo = null; }); return photo; };
export async function photoTile(z, x, y) {
  const i = await photoIndex();
  if (+z > i.full && !i.set.has(`${z}/${x}/${y}`)) return null;
  return loadBuffer(`data/photo/${z}/${x}/${y}.webp`);
}
