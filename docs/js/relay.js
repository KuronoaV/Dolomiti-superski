// Sealed notes between the phones of one group, over free open relays (Nostr: NIP-01 messages, NIP-78 application data, NIP-40 expiry). No account, no server of our own.
// A relay sees a random room number that changes every day, a throwaway sender and unreadable bytes. Only who has the group's code can read or write a note.
export const RELAYS = ['wss://nos.lol', 'wss://relay.primal.net', 'wss://offchain.pub', 'wss://relay.nostr.net'];
const KIND = 30078, SIZE = 352, DOOR = 448, BOARD = 512, ROUNDS = 300000, MONTH = 30 * 86400, SEASON = 240 * 86400; // every note has the same size, whatever is in it; those about the group itself have a larger one
const enc = new TextEncoder(), hex = (a) => [...a].map((x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (s) => Uint8Array.from(s.match(/../g).map((x) => parseInt(x, 16)));
const b64 = (a) => btoa(String.fromCharCode(...a)), unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const random = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
let secp; const lib = async () => (secp ||= await import('../vendor/secp256k1.js')), pubOf = (secret) => hex(secp.schnorr.getPublicKey(secret)); // loaded when somebody shares, not before

// ---------------------------------------------------------------- the code: 11 random signs (55 bits) and a check sign against typing errors, without I, L, O and U
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const check = (v) => v.reduce((s, x, i) => s + (2 * i + 1) * x, 7) % 32;
export function spell(bytes) { const v = [...bytes.slice(0, 11)].map((x) => x % 32); return [...v, check(v)].map((x) => ABC[x]).join(''); }
/** The code in what somebody typed or pasted: the code itself, a link or a whole message. null if there is none. */
export function readCode(text) {
  const all = String(text || '').slice(0, 2000).toUpperCase(), tries = [/#G=([0-9A-Z-]{12,16})/.exec(all)?.[1], ...(all.match(/\b[0-9A-Z]{4}[\s-]?[0-9A-Z]{4}[\s-]?[0-9A-Z]{4}\b/g) || []), all];
  for (const x of [...tries, all.replace(/^[^]*#G=/, '').replace(/[^0-9A-Z]/g, '')]) { // written with dots, dashes or slashes: the last sign still finds a mistake
    const s = (x || '').replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0'), v = [...s].map((c) => ABC.indexOf(c));
    if (v.length === 12 && !v.includes(-1) && check(v.slice(0, 11)) === v[11]) return s;
  }
  return null;
}
export const showCode = (c) => c.match(/.{4}/g).join('-');

// ---------------------------------------------------------------- keys: everything comes from the code, slowly, so that trying out codes is hopeless
const roots = new Map(), raw = (bytes, name) => crypto.subtle.importKey('raw', bytes, name, false, ['deriveBits']);
const slow = async (bytes, salt) => crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: ROUNDS }, await raw(bytes, 'PBKDF2'), 256);
async function derive(root, info, n) { return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(info) }, root, n * 8)); }
/** What a group shares on one day, and this phone's own throwaway sender. me: random, made when joining. door: where the notes about the group itself lie, the same every day; box: where a letter for this phone lies; board: where the ranking and the meeting point of this day lie, from another throwaway sender; self: the key by which the administrator knows this phone, never seen by a relay; boss, chair: the administrator's key and the sender of their notes, if this phone has read one before. */
export async function openRoom(code, me, day, { boss = null, chair = null } = {}) {
  if (!roots.has(code)) {
    roots.set(code, await raw(await slow(enc.encode(code), 'dolomiti-ski-map group 1'), 'HKDF'));
  }
  await lib(); const root = roots.get(code), aes = async (info) => crypto.subtle.importKey('raw', await derive(root, info, 32), 'AES-GCM', false, ['encrypt', 'decrypt']), self = await derive(await raw(enc.encode(me), 'HKDF'), 'id', 32), id = pubOf(self);
  return { code, day, room: hex(await derive(root, `room ${day}`, 16)), key: await aes(`key ${day}`), size: SIZE, secret: await derive(root, `me ${me} ${day}`, 32), door: { room: hex(await derive(root, 'door', 16)), key: await aes('door key'), size: DOOR }, box: await boxOf(root, id), greeter: await derive(root, `hello ${me}`, 32), board: { room: hex(await derive(root, `board ${day}`, 16)), key: await aes(`board key ${day}`), size: BOARD }, scribe: await derive(root, `board ${me} ${day}`, 32), self, id, boss, chair };
}
const boxOf = async (root, id) => hex(await derive(root, `box ${id}`, 16));
const sha = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)));
const digest = (e) => sha(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content]));
const bound = (room, from) => enc.encode(`${room} ${from}`);
export async function seal({ room, key, size = SIZE }, from, note) {
  const plain = new Uint8Array(size), body = enc.encode(JSON.stringify(note)), iv = crypto.getRandomValues(new Uint8Array(12));
  if (body.length > size) throw new Error('note too long');
  plain.fill(32); plain.set(body);
  const shut = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bound(room, from) }, key, plain));
  return b64(new Uint8Array([...iv, ...shut]));
}
/** null for anything that was not written with the group's code by this sender in this room */
export async function unseal({ room, key }, from, text) {
  try { const a = unb64(text); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: a.slice(0, 12), additionalData: bound(room, from) }, key, a.slice(12)))); } catch { return null; }
}

let newest = 0; // the time of this phone's last note: always growing, also when sharing is switched off and on within a second
/** A note, sealed for one place (room or door) and signed by the sender with this key. The only way anything is made that leaves the phone. */
async function signed(place, secret, note, seconds) {
  newest = Math.max(newest + 1, Math.floor(Date.now() / 1000));
  const from = pubOf(secret), e = { pubkey: from, created_at: newest, kind: KIND, tags: [['d', place.room], ['expiration', String(newest + seconds)]], content: await seal(place, from, note) }, id = await digest(e);
  return { ...e, id: hex(id), sig: hex(await secp.schnorr.signAsync(id, secret)) };
}

// ---------------------------------------------------------------- a group with an administrator
// The code is a fingerprint of the administrator's key: whoever has the code can check who the administrator is, and nobody else can pass for one.
// Nobody can be shut out of a group whose code they know. So the administrator changes the code, and everybody who stays gets the new one in a letter that only their phone can open.
const codeOf = async (pub) => spell(new Uint8Array(await slow(unhex(pub), 'dolomiti-ski-map administrator 1')));
export async function newGroup() { await lib(); const secret = secp.utils.randomSecretKey(); return { code: await codeOf(pubOf(secret)), adm: hex(secret) }; }
/** Is this the administrator's key? Worked out once, slowly; after that the phone knows it, and forged ones cost nothing. */
const boss = async (pub, room) => { if (room.boss) return pub === room.boss; if (!/^[0-9a-f]{64}$/.test(pub) || await codeOf(pub) !== room.code) return false; room.boss = pub; return true; };
/** A sender is a throwaway key. With this signature inside the sealed note the phone behind it can be told, and nobody can pass for the phone of somebody else. */
const claim = (place, from) => sha(`dolomiti-ski-map phone 1 ${place.room} ${from}`);
export async function phoneIn(place, from, n) { try { return /^[0-9a-f]{64}$/.test(n.k) && await secp.schnorr.verifyAsync(unb64(n.s), await claim(place, from), unhex(n.k)) ? n.k : null; } catch { return null; } }
const proof = async (place, secret, room) => ({ k: room.id, s: b64(await secp.schnorr.signAsync(await claim(place, pubOf(secret)), room.self)) });
/** What goes into every position note of today, so that the others know which phone it is. */
export const mark = (room) => proof(room, room.secret, room);
const own = async (adm, what) => derive(await raw(unhex(adm), 'HKDF'), what, 32); // the relays never see the administrator's key: the code could be worked out from it
/** The last position is taken back: an empty note in its place. */
export const gone = (room, seconds) => signed(room, room.secret, { v: 1, off: 1 }, seconds);
/** Somebody is in the group (name), or has left it (null). */
/** joined: when this phone came into the group: of two with one name it tells whether one is the other's successor */
export const hello = async (room, name, joined) => signed(room.door, room.greeter, { v: 1, ...(name === null ? { h: 0 } : { h: 1, n: name, ...(joined && { j: joined }) }), ...await proof(room.door, room.greeter, room) }, MONTH);
/** What this phone adds to the day of the group: n (name), f (its figures, if its owner takes part in the ranking), m (the meeting point, if it was set here). Never where anybody is. */
export const notice = async (room, note, seconds) => signed(room.board, room.scribe, { v: 1, ...note, ...await proof(room.board, room.scribe, room) }, seconds);
const terms = (door, from, { r, g, k, x }) => sha(`dolomiti-ski-map charter 1 ${JSON.stringify([door.room, from, r, g, k, x])}`);
/** What the administrator says about the group. r: number that grows, g: name of the group, k: the administrator's phone, x: '' or 'moved' (there is a new code) or 'end' */
export async function charter(room, adm, { r, g = '', k, x = '' }) { await lib(); const chair = await own(adm, 'charter'); return signed(room.door, chair, { v: 1, a: pubOf(unhex(adm)), r, g, k, x, s: hex(await secp.schnorr.signAsync(await terms(room.door, pubOf(chair), { r, g, k, x }), unhex(adm))) }, x ? SEASON : MONTH); } // the word that the code has changed must still lie there for whoever comes back months later
export async function readCharter(room, from, n) { try { return Number.isInteger(n.r) && [n.g, n.k, n.x].every((x) => typeof x === 'string') && await boss(n.a, room) && await secp.schnorr.verifyAsync(unhex(n.s), await terms(room.door, from, n), unhex(n.a)) ? n : null; } catch { return null; } }
/** Between two phones only: each works out the same key from its own secret and the other's public key. */
async function between(secret, pub) { return crypto.subtle.importKey('raw', await derive(await raw(secp.getSharedSecret(secret, unhex(`02${pub}`)).slice(1), 'HKDF'), 'letter', 32), 'AES-GCM', false, ['encrypt', 'decrypt']); }
const letterFor = (room, to) => ({ room: `${room.door.room} letter`, size: 32, to });
/** Every letter lies in a box of its own, from the same sender as the charter: nobody can bury it under other notes. */
export async function letter(room, adm, to, code) { await lib(); const a = pubOf(unhex(adm)); return signed({ ...room.door, room: await boxOf(roots.get(room.code), to) }, await own(adm, 'charter'), { v: 1, to, a, c: await seal({ ...letterFor(room, to), key: await between(unhex(adm), to) }, to, { c: code }) }, SEASON); }
/** The new code, if this letter is for this phone and from the administrator. */
export async function readLetter(room, n) { try { if (n.to !== room.id || !(await boss(n.a, room))) return null; const x = await unseal({ ...letterFor(room, n.to), key: await between(room.self, n.a) }, n.to, n.c); return x && readCode(x.c); } catch { return null; } }

// ---------------------------------------------------------------- the lines to the relays
const FIRST = 3000, LONGEST = 60000, SILENT = 15000, PATIENCE = 2500;
const put = (ws, e) => ws.send(JSON.stringify(['EVENT', e]));
export class Lines {
  /** note(sender, content, made, door): from another phone, made: when it was signed, door: it is about the group itself (the place where it lay); state(): the number of open lines has changed; only: no positions, only the door and the board */
  constructor(room, { note, state = () => {}, only = false, relays = RELAYS, dial = (u) => new WebSocket(u) }) { Object.assign(this, { room, note, state, dial, only }); this.all = relays.map((url) => ({ url, ws: null, up: false, read: false, wait: FIRST, timer: null, asked: 0, since: 0, heard: false, failed: false })); this.clear = false; this.seen = new Set(); this.work = Promise.resolve(); this.newest = null; this.on = false; this.got = () => {}; this.took = () => {}; }
  get up() { return this.all.filter((l) => l.up).length; }
  async start() {
    this.on = true; await lib(); this.from = pubOf(this.room.secret); this.ready = true;
    if (this.on) this.all.forEach((l) => this.#open(l));
  }
  #open(l) {
    clearTimeout(l.timer); if (!this.on || l.ws) return;
    let ws; try { ws = l.ws = this.dial(l.url); } catch { l.ws = null; return; } l.failed = false;
    const lost = () => { if (l.ws !== ws) return; l.ws = null; const was = l.up; l.up = l.read = l.heard = false; if (was && !this.all.some((x) => x.heard)) this.#anew(); l.failed = true; this.#ready(); if (this.on) { if (was && Date.now() - l.since > LONGEST) l.wait = FIRST; l.timer = setTimeout(() => this.#open(l), l.wait * (0.8 + Math.random() * 0.4)); l.wait = Math.min(LONGEST, l.wait * 2); } if (was) this.state(); };
    l.timer = setTimeout(() => { if (!l.up) { try { ws.close(); } catch { /* never opened */ } lost(); } }, SILENT);
    ws.onclose = ws.onerror = lost;
    ws.onopen = () => {
      if (l.ws !== ws) { ws.close(); return; }
      clearTimeout(l.timer); l.up = true; l.since = Date.now(); l.asked = 0; // a relay that closes at once is not dialled every three seconds all day
      const { room, door, box, chair, board } = this.room, ask = (d, limit, from) => ({ kinds: [KIND], '#d': d, limit, ...(from && { authors: [from] }) }); // asked for one by one: many notes in one place do not hide those in another
      ws.send(JSON.stringify(['REQ', 'group', ...(this.only ? [] : [ask([room], 500)]), ask([door.room], 500), ask([board.room], 200), ask([box], 50), ...(chair ? [ask([door.room, box], 10, chair)] : [])]));
      this.#rest(l); this.state();
    };
    ws.onmessage = (m) => this.#read(l, m.data);
  }
  /** After a time in which no relay could be heard nothing from before counts any more: the group may have moved in the meantime. */
  #anew() { this.clear = false; clearTimeout(this.patience); this.patience = null; for (const l of this.all) l.failed = false; }
  /** A relay that never says that it is done: after fifteen seconds without another note it is taken for done. */
  #rest(l) { const ws = l.ws; clearTimeout(l.rest); if (!l.heard) l.rest = setTimeout(() => { if (l.ws === ws) this.#opened(l); }, SILENT); }
  #read(l, data) {
    let m; try { m = JSON.parse(data); } catch { return; }
    if (!Array.isArray(m)) return;
    if (m[0] === 'EOSE') { this.#opened(l); return; }
    if (m[0] === 'OK') { l.asked = 0; if (m[2] === true && m[1] === this.word?.id) this.known(); if (m[2] === true && m[1] === this.newest?.id) { this.took(l.url, m[1]); this.got(); } return; }
    const e = m[0] === 'EVENT' && m[2]; if (e) this.#rest(l); if (!e || typeof e.content !== 'string' || typeof e.pubkey !== 'string' || e.content.length > 1000 || e.pubkey === this.from || this.seen.has(e.id)) return;
    this.work = this.work.then(() => this.#check(e)).catch(() => { /* a note that cannot be read is no note */ });
  }
  /** A position goes out only after everything that lies on the relays has been read: the group may have a new code since yesterday, and whoever was taken out still has the old one. One relay may not know yet: so all of them are heard first, but a slow one is waited for only a few seconds. */
  #opened(l) { const ws = l.ws; this.work = this.work.then(() => { if (!this.on || l.ws !== ws || !l.up || l.heard) return; l.heard = true; l.failed = false; if (!this.clear && !this.patience) { this.patience = setTimeout(() => { this.clear = true; this.#ready(); }, PATIENCE); for (const x of this.all) if (!x.ws) { x.wait = FIRST; this.#open(x); } } this.#ready(); }); } // the signal is back: the others are dialled now, not at the end of their pause
  #ready() { if (!this.on) return; if (this.all.some((l) => l.heard) && this.all.every((l) => l.heard || l.failed)) this.clear = true; if (this.clear) for (const l of this.all) if (l.heard && !l.read) { l.read = true; if (this.newest && !this.held) this.#put(l, this.newest); if (this.word && !this.held) try { put(l.ws, this.word); } catch { /* with the next one */ } } }
  /** One after the other, so that the copies from the other relays are known. Only a note that is right hides its copies: otherwise one relay could keep a friend from everybody. */
  async #check(e) {
    if (!this.on || this.seen.has(e.id)) return;
    const d = Array.isArray(e.tags) && e.tags.find((x) => x?.[0] === 'd')?.[1], door = d === this.room.box ? { ...this.room.door, room: d } : d === this.room.door.room ? this.room.door : d === this.room.board.room && this.room.board, note = await unseal(door || this.room, e.pubkey, e.content); if (!note) return;
    const id = await digest(e); if (hex(id) !== e.id || !(await secp.schnorr.verifyAsync(unhex(e.sig), id, unhex(e.pubkey))) || !this.on) return;
    if (this.seen.size > 5000) this.seen.clear(); this.seen.add(e.id); await this.note(e.pubkey, note, e.created_at, door);
  }
  #put(l, e) {
    // A line that has gone dead in a pocket or a tunnel looks open: without an answer it is dialled again.
    if (l.asked && Date.now() - l.asked > SILENT) { const ws = l.ws; try { ws.close(); } catch { /* gone already */ } ws.onclose?.(); return; }
    try { put(l.ws, e); l.asked ||= Date.now(); } catch { /* the next one goes out */ }
  }
  /** Sends a note that replaces the one before. Resolves true as soon as one relay has it, false after `ms`. made(e): it is signed and about to go out. */
  async send(note, seconds, ms = 8000, made = () => {}) {
    if (!this.ready) return false;
    const no = this.no = (this.no || 0) + 1; this.newest = null; // from now on the note before must not go out any more, not even while this one is being signed
    const e = await signed(this.room, this.room.secret, note, seconds); if (no !== this.no) return false; this.newest = e; made(e);
    return new Promise((done) => { const t = setTimeout(() => done(false), ms); this.got = () => { clearTimeout(t); done(true); }; for (const l of this.all) if (l.read && !this.held) this.#put(l, e); });
  }
  /** Something for the board: like a position it goes out only where everything has been read, on the other lines later. known(): the first relay has it. */
  tell(e, known = () => {}) { this.word = e; this.known = known; for (const l of this.all) if (l.read && !this.held) try { put(l.ws, e); } catch { /* the next one goes out */ } }
  /** Back from the background or from a valley without signal: dial at once instead of waiting. fresh: also the lines that look open. */
  wake(fresh = false) { if (!this.on || !this.ready) return; if (fresh) this.#anew(); for (const l of this.all) { l.wait = FIRST; if (fresh && l.ws) { const ws = l.ws; l.ws = null; l.up = l.read = l.heard = false; ws.onclose = ws.onerror = null; try { ws.close(); } catch { /* gone already */ } } this.#open(l); } this.state(); }
  stop() { this.on = false; clearTimeout(this.patience); for (const l of this.all) { clearTimeout(l.timer); clearTimeout(l.rest); const ws = l.ws; l.ws = null; l.up = l.read = false; if (ws) { ws.onclose = ws.onerror = null; try { ws.close(); } catch { /* gone already */ } } } }
}

/** Notes about the group itself, and the empty ones that take back a position, wait here, sealed and signed, until every relay has them: also over a restart of the app. No position is ever among them. */
export class Post {
  /** items: what was still waiting; keep(items): write them down */
  constructor({ items, keep = () => {}, relays = RELAYS, dial = (u) => new WebSocket(u) } = {}) { Object.assign(this, { keep, relays, dial }); this.items = (Array.isArray(items) ? items : []).filter((x) => x?.e?.sig && Array.isArray(x.left)); this.lines = new Map(); this.pause = new Map(); if (this.items.length) this.#tidy(); }
  /** For some seconds no relay has taken some of them. */
  get waiting() { return this.items.some((x) => !x.ok && Date.now() - x.born > 4500); }
  /** later: only write them down, another line is sending them already */
  add(events, later = false) {
    const same = (a, b) => a.pubkey === b.pubkey && a.tags[0][1] === b.tags[0][1];
    for (const e of events) { this.items = this.items.filter((x) => !same(x.e, e)); this.items.push({ e, left: [...this.relays], ok: 0, no: 0, born: Date.now() }); }
    this.#tidy(); if (!later) this.go(true);
  }
  #tidy() { const now = Date.now(); this.items = this.items.filter((x) => x.left.length && x.e.tags[1]?.[1] * 1000 > now && now - x.born < (x.ok ? 2 : 30) * 864e5); this.keep(this.items); }
  /** Another line has brought this note to the relay. */
  took(url, id) { const x = this.items.find((y) => y.e.id === id); if (!x) return; x.ok++; x.left = x.left.filter((u) => u !== url); this.#tidy(); }
  /** Notes of this sender are not wanted any more: a newer one is on its way. */
  drop(from) { if (!this.items.some((x) => x.e.pubkey === from)) return; this.items = this.items.filter((x) => x.e.pubkey !== from); this.#tidy(); }
  /** now: do not wait for the end of a pause */
  go(now = false) { for (const url of this.relays) { if (now) { clearTimeout(this.pause.get(url)?.timer); this.pause.delete(url); } if (!this.pause.has(url)) this.#dial(url); } }
  #dial(url) {
    const mine = () => this.items.filter((x) => x.left.includes(url)); if (!mine().length) return;
    const open = this.lines.get(url), sent = open?.sent || new Set(), give = (ws) => { for (const x of mine()) if (!sent.has(x.e.id)) { sent.add(x.e.id); put(ws, x.e); } };
    if (open) { if (open.up) give(open.ws); return; }
    let ws; const l = { ws: null, up: false, sent }, end = (again) => {
      if (this.lines.get(url) !== l) return; clearTimeout(l.timer); this.lines.delete(url); ws.onclose = ws.onerror = ws.onmessage = null; try { ws.close(); } catch { /* gone already */ }
      if (!again) return; const wait = Math.min(300000, (this.pause.get(url)?.wait || 5000) * 2), p = { wait, timer: setTimeout(() => this.#dial(url), wait) }; this.pause.set(url, p);
    };
    try { ws = l.ws = this.dial(url); } catch { return; }
    this.lines.set(url, l); l.timer = setTimeout(() => end(true), SILENT); ws.onclose = ws.onerror = () => end(true);
    ws.onopen = () => { l.up = true; give(ws); };
    ws.onmessage = ({ data }) => {
      let m; try { m = JSON.parse(data); } catch { return; } if (m?.[0] !== 'OK') return;
      const x = this.items.find((y) => y.e.id === m[1]); if (x) { const has = m[2] === true || /^(replaced|duplicate):/.test(m[3]); if (has) x.ok++; if (has || (x.ok && ++x.no > 8)) x.left = x.left.filter((u) => u !== url); this.#tidy(); } // a relay that keeps refusing is given up only when another one has the note
      sent.delete(m[1]); if (!sent.size) { if (mine().length) end(true); else { clearTimeout(this.pause.get(url)?.timer); this.pause.delete(url); end(false); } }
    };
  }
}
