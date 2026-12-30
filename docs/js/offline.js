// Keeps every file of the app on the phone. files.json lists path -> [hash, bytes]; each file is checked after download.
// Two parts: the map (everything needed on the slopes) and the satellite pictures (extra, optional).
import { read, loadJson } from './store.js';
export const CACHE = 'skimap-files';
const keyOf = (path, hash) => new URL(`${path}?v=${hash}`, document.baseURI).href;
const PHOTO = /^data\/photo\/\d/;

async function digest(buf) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  return [...h.slice(0, 6)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/** The part that serves the app without signal. A failed start (one lost file is enough) is begun again; never wait for it without end. */
function worker() {
  const sw = navigator.serviceWorker;
  return new Promise((ok, no) => {
    const timer = setTimeout(() => no(new Error('slow')), 90000), end = (f, x) => { clearTimeout(timer); f(x); };
    sw.ready.then((r) => end(ok, r));
    sw.register('sw.js').then((r) => {
      if (r.active) { end(ok, r); return; }
      const watch = (w) => w?.addEventListener('statechange', () => { if (w.state === 'activated') end(ok, r); if (w.state === 'redundant' && !r.active) end(no, new Error('start')); });
      watch(r.installing || r.waiting); r.addEventListener('updatefound', () => watch(r.installing));
    }, (e) => end(no, e));
  });
}
/** state: unknown | unsupported | partial | loading | ready */
const part = () => ({ total: 0, have: 0, missing: [], state: 'unknown', error: null, waiting: false, auto: false }); // waiting: no signal at the moment, it goes on by itself; auto: nobody has asked for it now

export class Offline {
  constructor(onChange) { this.onChange = onChange; this.busy = () => false; this.supported = 'caches' in window && 'serviceWorker' in navigator; this.map = part(); this.photo = part(); }
  get ready() { return this.map.state === 'ready'; }
  async check() {
    const both = [this.map, this.photo];
    if (!this.supported) { for (const p of both) p.state = 'unsupported'; this.onChange(); return; }
    try {
      this.files ||= await loadJson('files.json', 1);
      const cache = await caches.open(CACHE), keys = new Set((await cache.keys()).map((r) => r.url)), active = !!(await navigator.serviceWorker.getRegistration())?.active;
      const sum = { map: part(), photo: part() };
      for (const [path, [hash, bytes]] of Object.entries(this.files)) {
        const p = sum[PHOTO.test(path) ? 'photo' : 'map']; p.total += bytes;
        if (keys.has(keyOf(path, hash))) p.have += bytes; else p.missing.push(path);
      }
      for (const k of ['map', 'photo']) { const p = this[k], s = sum[k]; Object.assign(p, { total: s.total, have: s.have, missing: s.missing }); if (p.state !== 'loading') p.state = s.missing.length || !active ? 'partial' : 'ready'; }
    } catch { for (const p of both) if (p.state !== 'loading') p.state = this.files ? 'partial' : 'unknown'; }
    this.onChange();
  }
  /** which: 'map' or 'photo'. auto: it goes on by itself: one file after the other, never while the map (busy) is loading, and the phone may lock itself. A tap makes a full one of it. */
  async download(which = 'map', { auto = false } = {}) {
    const p = this[which];
    if (p.state === 'loading') { if (!auto && p.auto) { p.auto = false; p.more?.(); this.onChange(); } return; }
    if (!this.supported) return;
    p.state = 'loading'; p.error = null; p.auto = auto; await this.check(); this.onChange(); // from the first moment, so that a second start does not run beside it
    let lock = null, over = false; const sleep = () => { lock?.release?.(); lock = null; };
    const awake = async () => { if (lock || document.hidden || p.auto || p.waiting || over) return; try { lock = await navigator.wakeLock?.request('screen'); } catch { /* not essential */ } if (over || p.waiting) sleep(); };
    const back = () => { if (!document.hidden) { lock = null; awake(); } }; // the phone takes the lock back whenever the app goes to the background
    await awake(); document.addEventListener('visibilitychange', back);
    try { await navigator.storage?.persist?.(); } catch { /* not essential */ }
    try {
      await worker();
      const cache = await caches.open(CACHE), queue = [...p.missing];
      const run = async () => {
        for (;;) {
          for (let i = 0; i < 40 && p.auto && this.busy(); i++) await new Promise((ok) => { setTimeout(ok, 700); });
          const path = queue.shift(); if (!path) break;
          const [hash, bytes] = this.files[path], key = keyOf(path, hash);
          for (let attempt = 0; ; attempt++) {
            let saving = false;
            try {
              const { buf, type } = await read(key, { cache: attempt ? 'reload' : 'default' });
              if (await digest(buf) !== hash) throw new Error('checksum');
              saving = true; await cache.put(key, new Response(buf, { headers: { 'content-type': type || 'application/octet-stream' } }));
              break;
            } catch (e) {
              // Safari reports a phone without free space as a TypeError. After sleep or a tunnel the net needs longer than a few seconds: a lost connection is tried again for about five minutes.
              if (saving || attempt >= (e.name === 'TypeError' || / slow$/.test(e.message) ? 24 : 3)) { queue.length = 0; throw saving ? new Error('full') : e; }
              if (attempt && !p.waiting) { p.waiting = true; sleep(); this.onChange(); }
              await new Promise((ok) => { const go = () => { clearTimeout(timer); removeEventListener('online', go); ok(); }, timer = setTimeout(go, Math.min(15000, 700 * 2 ** attempt)); addEventListener('online', go); });
            }
          }
          if (p.waiting) { p.waiting = false; awake(); } p.have += bytes; this.onChange();
        }
      };
      const runs = []; let bad = null; const add = (n) => { for (; n; n--) runs.push(run().catch((e) => { bad ||= e; })); };
      p.more = () => { awake(); add(3); }; awake(); add(p.auto ? 1 : 4); for (let i = 0; i < runs.length; i++) await runs[i]; if (bad) throw bad;
    } catch (e) { p.error = e.message === 'full' ? 'full' : 'failed'; if (e.message === 'checksum') navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {}); } // the server has a newer version: it is offered
    p.waiting = p.auto = false; p.more = null; over = true;
    document.removeEventListener('visibilitychange', back); sleep();
    p.state = 'partial';
    await this.check();
  }
}
