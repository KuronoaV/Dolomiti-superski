// Sealed notes between the phones of one group, over free open relays (Nostr: NIP-01 messages, NIP-78 application data, NIP-40 expiry). No account, no server of our own.
// A relay sees a random room number that changes every day, a throwaway sender and unreadable bytes. Only who has the group's code can read or write a note.
export const RELAYS = ['wss://nos.lol', 'wss://relay.primal.net', 'wss://offchain.pub', 'wss://relay.nostr.net'];
const KIND = 30078, SIZE = 224, ROUNDS = 300000; // every note has the same size, whatever is in it
const enc = new TextEncoder(), hex = (a) => [...a].map((x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (s) => Uint8Array.from(s.match(/../g).map((x) => parseInt(x, 16)));
const b64 = (a) => btoa(String.fromCharCode(...a)), unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const random = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));

// ---------------------------------------------------------------- the code: 11 random signs (55 bits) and a check sign against typing errors, without I, L, O and U
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const check = (v) => v.reduce((s, x, i) => s + (2 * i + 1) * x, 7) % 32;
export function newCode() { const v = [...crypto.getRandomValues(new Uint8Array(11))].map((x) => x % 32); return [...v, check(v)].map((x) => ABC[x]).join(''); }
/** The code in what somebody typed or pasted: the code itself, a link or a whole message. null if there is none. */
export function readCode(text) {
  const all = String(text || '').slice(0, 2000).toUpperCase(), tries = [/#G=([0-9A-Z-]{12,16})/.exec(all)?.[1], ...(all.match(/\b[0-9A-Z]{4}[\s-]?[0-9A-Z]{4}[\s-]?[0-9A-Z]{4}\b/g) || []), all];
  for (const x of tries) {
    const s = (x || '').replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0'), v = [...s].map((c) => ABC.indexOf(c));
    if (v.length === 12 && !v.includes(-1) && check(v.slice(0, 11)) === v[11]) return s;
  }
  return null;
}
export const showCode = (c) => c.match(/.{4}/g).join('-');

// ---------------------------------------------------------------- keys: everything comes from the code, slowly, so that trying out codes is hopeless
const roots = new Map();
async function derive(root, info, n) { return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(info) }, root, n * 8)); }
/** What a group shares on one day, and this phone's own throwaway sender. me: random, made when joining. */
export async function openRoom(code, me, day) {
  if (!roots.has(code)) {
    const raw = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('dolomiti-ski-map group 1'), iterations: ROUNDS }, raw, 256);
    roots.set(code, await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveBits']));
  }
  const root = roots.get(code), key = await crypto.subtle.importKey('raw', await derive(root, `key ${day}`, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { room: hex(await derive(root, `room ${day}`, 16)), key, secret: await derive(root, `me ${me} ${day}`, 32) };
}
const digest = async (e) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content]))));
const bound = (room, from) => enc.encode(`${room} ${from}`);
export async function seal({ room, key }, from, note) {
  const plain = new Uint8Array(SIZE), body = enc.encode(JSON.stringify(note)), iv = crypto.getRandomValues(new Uint8Array(12));
  if (body.length > SIZE) throw new Error('note too long');
  plain.fill(32); plain.set(body);
  const shut = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bound(room, from) }, key, plain));
  return b64(new Uint8Array([...iv, ...shut]));
}
/** null for anything that was not written with the group's code by this sender in this room */
export async function unseal({ room, key }, from, text) {
  try { const a = unb64(text); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: a.slice(0, 12), additionalData: bound(room, from) }, key, a.slice(12)))); } catch { return null; }
}

// ---------------------------------------------------------------- the lines to the relays
const FIRST = 3000, LONGEST = 60000, SILENT = 15000;
let newest = 0; // the time of this phone's last note: always growing, also when sharing is switched off and on within a second
export class Lines {
  /** note(sender, content, made): from another phone, made: when it was signed; state(): the number of open lines has changed */
  constructor(room, { note, state = () => {}, relays = RELAYS, dial = (u) => new WebSocket(u) }) { Object.assign(this, { room, note, state, dial }); this.all = relays.map((url) => ({ url, ws: null, up: false, wait: FIRST, timer: null, asked: 0, since: 0 })); this.seen = new Set(); this.work = Promise.resolve(); this.newest = null; this.on = false; this.got = () => {}; }
  get up() { return this.all.filter((l) => l.up).length; }
  async start() {
    this.on = true; this.secp ||= await import('../vendor/secp256k1.js'); this.from = hex(this.secp.schnorr.getPublicKey(this.room.secret));
    if (this.on) this.all.forEach((l) => this.#open(l));
  }
  #open(l) {
    clearTimeout(l.timer); if (!this.on || l.ws) return;
    let ws; try { ws = l.ws = this.dial(l.url); } catch { l.ws = null; return; }
    const lost = () => { if (l.ws !== ws) return; l.ws = null; const was = l.up; l.up = false; if (this.on) { if (was && Date.now() - l.since > LONGEST) l.wait = FIRST; l.timer = setTimeout(() => this.#open(l), l.wait * (0.8 + Math.random() * 0.4)); l.wait = Math.min(LONGEST, l.wait * 2); } if (was) this.state(); };
    l.timer = setTimeout(() => { if (!l.up) { try { ws.close(); } catch { /* never opened */ } lost(); } }, SILENT);
    ws.onclose = ws.onerror = lost;
    ws.onopen = () => {
      if (l.ws !== ws) { ws.close(); return; }
      clearTimeout(l.timer); l.up = true; l.since = Date.now(); l.asked = 0; // a relay that closes at once is not dialled every three seconds all day
      ws.send(JSON.stringify(['REQ', 'group', { kinds: [KIND], '#d': [this.room.room], limit: 500 }]));
      if (this.newest) this.#put(l, this.newest); this.state();
    };
    ws.onmessage = (m) => this.#read(l, m.data);
  }
  #read(l, data) {
    let m; try { m = JSON.parse(data); } catch { return; }
    if (!Array.isArray(m)) return;
    if (m[0] === 'OK') { l.asked = 0; if (m[2] === true && m[1] === this.newest?.id) this.got(); return; }
    const e = m[0] === 'EVENT' && m[2]; if (!e || typeof e.content !== 'string' || typeof e.pubkey !== 'string' || e.content.length > 1000 || e.pubkey === this.from || this.seen.has(e.id)) return;
    this.work = this.work.then(() => this.#check(e)).catch(() => { /* a note that cannot be read is no note */ });
  }
  /** One after the other, so that the copies from the other relays are known. Only a note that is right hides its copies: otherwise one relay could keep a friend from everybody. */
  async #check(e) {
    if (!this.on || this.seen.has(e.id)) return;
    const note = await unseal(this.room, e.pubkey, e.content); if (!note) return;
    const id = await digest(e); if (hex(id) !== e.id || !(await this.secp.schnorr.verifyAsync(unhex(e.sig), id, unhex(e.pubkey))) || !this.on) return;
    if (this.seen.size > 5000) this.seen.clear(); this.seen.add(e.id); this.note(e.pubkey, note, e.created_at);
  }
  #put(l, e) {
    // A line that has gone dead in a pocket or a tunnel looks open: without an answer it is dialled again.
    if (l.asked && Date.now() - l.asked > SILENT) { const ws = l.ws; try { ws.close(); } catch { /* gone already */ } ws.onclose?.(); return; }
    try { l.ws.send(JSON.stringify(['EVENT', e])); l.asked ||= Date.now(); } catch { /* the next one goes out */ }
  }
  /** Sends a note that replaces the one before. Resolves true as soon as one relay has it, false after `ms`. */
  async send(note, seconds, ms = 4000) {
    if (!this.secp) return false;
    newest = Math.max(newest + 1, Math.floor(Date.now() / 1000));
    const e = { pubkey: this.from, created_at: newest, kind: KIND, tags: [['d', this.room.room], ['expiration', String(newest + seconds)]], content: await seal(this.room, this.from, note) };
    const id = await digest(e);
    e.id = hex(id); e.sig = hex(await this.secp.schnorr.signAsync(id, this.room.secret)); this.newest = e;
    return new Promise((done) => { const t = setTimeout(() => done(false), ms); this.got = () => { clearTimeout(t); done(true); }; for (const l of this.all) if (l.up) this.#put(l, e); });
  }
  /** Back from the background or from a valley without signal: dial at once instead of waiting. fresh: also the lines that look open. */
  wake(fresh = false) { if (!this.on || !this.secp) return; for (const l of this.all) { l.wait = FIRST; if (fresh && l.ws) { const ws = l.ws; l.ws = null; l.up = false; ws.onclose = ws.onerror = null; try { ws.close(); } catch { /* gone already */ } } this.#open(l); } this.state(); }
  stop() { this.on = false; for (const l of this.all) { clearTimeout(l.timer); const ws = l.ws; l.ws = null; l.up = false; if (ws) { ws.onclose = ws.onerror = null; try { ws.close(); } catch { /* gone already */ } } } }
}
