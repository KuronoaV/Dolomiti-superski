// Keeps every file of the app on the phone. files.json lists path -> [hash, bytes]; each file is checked after download.
// Two parts: the map (everything needed on the slopes) and the satellite pictures (extra, optional).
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
const part = () => ({ total: 0, have: 0, missing: [], state: 'unknown', error: null, waiting: false }); // waiting: no signal at the moment, it goes on by itself

export class Offline {
  constructor(onChange) { this.onChange = onChange; this.supported = 'caches' in window && 'serviceWorker' in navigator; this.map = part(); this.photo = part(); }
  get ready() { return this.map.state === 'ready'; }
  async check() {
    const both = [this.map, this.photo];
    if (!this.supported) { for (const p of both) p.state = 'unsupported'; this.onChange(); return; }
    try {
      this.files ||= await (await fetch('files.json')).json();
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
  /** which: 'map' or 'photo' */
  async download(which = 'map') {
    const p = this[which];
    if (p.state === 'loading' || !this.supported) return;
    p.state = 'loading'; p.error = null; await this.check(); this.onChange(); // from the first moment, so that a second start does not run beside it
    let lock = null; // the phone gives the lock back whenever the app goes to the background
    const awake = async () => { if (!document.hidden) try { lock = await navigator.wakeLock?.request('screen'); } catch { /* not essential */ } };
    await awake(); document.addEventListener('visibilitychange', awake);
    try { await navigator.storage?.persist?.(); } catch { /* not essential */ }
    try {
      await worker();
      const cache = await caches.open(CACHE), queue = [...p.missing];
      const run = async () => {
        for (let path; (path = queue.shift());) {
          const [hash, bytes] = this.files[path], key = keyOf(path, hash);
          for (let attempt = 0; ; attempt++) {
            let saving = false;
            try {
              const r = await fetch(key, { cache: attempt ? 'reload' : 'default' });
              if (!r.ok) throw new Error(`${r.status}`);
              const buf = await r.arrayBuffer();
              if (await digest(buf) !== hash) throw new Error('checksum');
              saving = true; await cache.put(key, new Response(buf, { headers: { 'content-type': r.headers.get('content-type') || 'application/octet-stream' } }));
              break;
            } catch (e) {
              // Safari reports a phone without free space as a TypeError. After sleep or a tunnel the net needs longer than a few seconds: a lost connection is tried again for about five minutes.
              if (saving || attempt >= (e.name === 'TypeError' ? 24 : 3)) { queue.length = 0; throw saving ? new Error('full') : e; }
              if (attempt && !p.waiting) { p.waiting = true; this.onChange(); }
              await new Promise((ok) => { const go = () => { clearTimeout(timer); removeEventListener('online', go); ok(); }, timer = setTimeout(go, Math.min(15000, 700 * 2 ** attempt)); addEventListener('online', go); });
            }
          }
          p.waiting = false; p.have += bytes; this.onChange();
        }
      };
      const bad = (await Promise.allSettled([run(), run(), run(), run()])).find((x) => x.reason); if (bad) throw bad.reason;
    } catch (e) { p.error = e.message === 'full' ? 'full' : 'failed'; if (e.message === 'checksum') navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {}); } // the server has a newer version: it is offered
    p.waiting = false;
    document.removeEventListener('visibilitychange', awake); lock?.release?.();
    p.state = 'partial';
    await this.check();
  }
}
