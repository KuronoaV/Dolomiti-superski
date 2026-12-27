// Keeps every file of the app on the phone. files.json lists path -> [hash, bytes]; each file is checked after download.
export const CACHE = 'skimap-files';
const keyOf = (path, hash) => new URL(`${path}?v=${hash}`, document.baseURI).href;

async function digest(buf) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  return [...h.slice(0, 6)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class Offline {
  constructor(onChange) { this.onChange = onChange; this.supported = 'caches' in window && 'serviceWorker' in navigator; this.total = 0; this.have = 0; this.missing = []; this.state = 'unknown'; }
  get ready() { return this.state === 'ready'; }
  async check() {
    if (!this.supported) { this.state = 'unsupported'; this.onChange(); return; }
    try {
      this.files ||= await (await fetch('files.json')).json();
      const cache = await caches.open(CACHE), keys = new Set((await cache.keys()).map((r) => r.url));
      this.total = 0; this.have = 0; this.missing = [];
      for (const [path, [hash, bytes]] of Object.entries(this.files)) {
        this.total += bytes;
        if (keys.has(keyOf(path, hash))) this.have += bytes; else this.missing.push(path);
      }
      const reg = await navigator.serviceWorker.getRegistration();
      if (this.state !== 'loading') this.state = this.missing.length || !reg?.active ? 'partial' : 'ready';
    } catch { this.state = this.files ? 'partial' : 'unknown'; }
    this.onChange();
  }
  async download() {
    if (this.state === 'loading' || !this.supported) return;
    await this.check();
    this.state = 'loading'; this.error = null; this.onChange();
    let lock = null;
    try { lock = await navigator.wakeLock?.request('screen'); } catch { /* not essential */ }
    try { await navigator.storage?.persist?.(); } catch { /* not essential */ }
    try {
      await navigator.serviceWorker.ready;
      const cache = await caches.open(CACHE), queue = [...this.missing];
      const worker = async () => {
        for (let path; (path = queue.shift());) {
          const [hash, bytes] = this.files[path], key = keyOf(path, hash);
          for (let attempt = 0; ; attempt++) {
            try {
              const r = await fetch(key, { cache: attempt ? 'reload' : 'default' });
              if (!r.ok) throw new Error(`${r.status}`);
              const buf = await r.arrayBuffer();
              if (await digest(buf) !== hash) throw new Error('checksum');
              await cache.put(key, new Response(buf, { headers: { 'content-type': r.headers.get('content-type') || 'application/octet-stream' } }));
              break;
            } catch (e) { if (attempt >= 3 || e.name === 'QuotaExceededError') throw e; await new Promise((ok) => setTimeout(ok, 700 * 2 ** attempt)); }
          }
          this.have += bytes; this.onChange();
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
    } catch (e) { this.error = e.name === 'QuotaExceededError' ? 'full' : 'failed'; }
    lock?.release?.();
    this.state = 'partial';
    await this.check();
  }
}
