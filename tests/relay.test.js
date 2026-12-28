// The sealed notes between friends: codes, keys and what a stranger can do with them (nothing).
import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import * as secp from '../docs/vendor/secp256k1.js';
import { spell, readCode, showCode, openRoom, seal, unseal, random, Lines, Post, newGroup, hello, mark, phoneIn, charter, readCharter, letter, readLetter } from '../docs/js/relay.js';
const newCode = () => spell(webcrypto.getRandomValues(new Uint8Array(11))), wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

test('codes: random, readable, and typing errors are noticed', () => {
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    const c = newCode(); seen.add(c); assert.match(c, /^[0-9A-HJKMNP-TV-Z]{12}$/);
    for (const x of [showCode(c), showCode(c).toLowerCase(), ` ${c.slice(0, 4)} ${c.slice(4, 8)} ${c.slice(8)} `, `Vediamoci! Codice del gruppo: ${showCode(c)}\nhttps://example.org/map/#g=${c}`, `#g=${c}`, c.replace(/1/g, 'l').replace(/0/g, 'o')]) assert.equal(readCode(x), c, x);
    const k = i % 12, wrong = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[(('0123456789ABCDEFGHJKMNPQRSTVWXYZ'.indexOf(c[k])) + 1 + i % 31) % 32]; assert.equal(readCode(c.slice(0, k) + wrong + c.slice(k + 1)), null, 'one wrong sign');
  }
  assert.equal(seen.size, 400); for (const x of ['', null, 'hello', 'ABCD-EFGH', '<script>'.repeat(500)]) assert.equal(readCode(x), null);
});
test('only the group reads a note: not another code, another day, another sender, or a changed one', async () => {
  const code = newCode(), a = await openRoom(code, random(16), '2026-12-28'), b = await openRoom(code, random(16), '2026-12-28'), note = { v: 1, n: 'Anna', t: 1, p: [11.75, 46.53, 8, 2190] };
  assert.equal(a.room, b.room); assert.notDeepEqual(a.secret, b.secret);
  const s = await seal(a, 'ab'.repeat(32), note); assert.deepEqual(await unseal(b, 'ab'.repeat(32), s), note); assert.equal(await unseal(b, 'cd'.repeat(32), s), null, 'copied under another sender');
  assert.equal((await seal(a, 'x', { v: 1, off: 1 })).length, s.length, 'same size for every note'); assert.notEqual(await seal(a, 'x', note), await seal(a, 'x', note)); assert.ok(!atob(s).includes('Anna'));
  const next = await openRoom(code, 'me', '2026-12-29'), other = await openRoom(newCode(), 'me', '2026-12-28'); assert.notEqual(next.room, a.room, 'nobody can link the days'); assert.equal(await unseal({ ...next, room: a.room }, 'ab'.repeat(32), s), null); assert.equal(await unseal({ ...other, room: a.room }, 'ab'.repeat(32), s), null);
  const bytes = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); bytes[40] ^= 1; assert.equal(await unseal(b, 'ab'.repeat(32), btoa(String.fromCharCode(...bytes))), null); for (const x of ['', 'x', '!!!!', null]) assert.equal(await unseal(b, 'ab', x), null);
  await assert.rejects(seal(a, 'x', { n: 'x'.repeat(400) }));
});
test('one bad relay can neither hide a friend nor write in a friend\'s name; a relay that closes at once is not dialled all the time', async () => {
  const code = newCode(), lines = []; class Ws { constructor(u) { this.u = u; this.sent = []; lines.push(this); setTimeout(() => this.onopen?.(), 1); } send(x) { const m = JSON.parse(x); this.sent.push(m); if (m[0] === 'REQ') setTimeout(() => this.onmessage?.({ data: '["EOSE","group"]' }), 1); } close() { this.onclose?.(); } say(e) { this.onmessage({ data: JSON.stringify(['EVENT', 'group', e]) }); } }
  const room = await openRoom(code, random(16), '2026-12-28'), heard = [];
  const a = new Lines(room, { note: () => {}, relays: ['a'], dial: (u) => new Ws(u) }), b = new Lines(await openRoom(code, random(16), '2026-12-28'), { note: (from, n, made) => heard.push([from, n.n, made]), relays: ['bad', 'good'], dial: (u) => new Ws(u) });
  await Promise.all([a.start(), b.start()]); await wait(20); a.send({ v: 1, n: 'Anna', t: 1 }, 60); await wait(60);
  const [from, bad, good] = lines, e = from.sent.find((m) => m[0] === 'EVENT')[1];
  bad.say({ ...e, content: e.content.slice(0, -8) + 'AAAAAAA=' }); bad.say({ ...e, sig: '0'.repeat(128) }); bad.say({ ...e, created_at: e.created_at + 50 }); await wait(120); assert.deepEqual(heard, [], 'spoilt, unsigned or redated notes count for nothing');
  good.say(e); good.say(e); bad.say(e); await wait(120); assert.deepEqual(heard, [[e.pubkey, 'Anna', e.created_at]], 'the right one is heard, once');
  a.send({ v: 1, off: 1 }, 60); await wait(60); const last = from.sent.at(-1)[1]; assert.ok(last.created_at > e.created_at, 'a stop in the same second is still newer');
  const pause = b.all[0].wait; bad.onclose(); assert.ok(b.all[0].wait > pause, 'the pause grows although the line had been open'); assert.equal(b.up, 1);
  a.stop(); b.stop();
});

// ---------------------------------------------------------------- the administrator
const DAY = '2026-12-28', open = async (space, e) => unseal(space.door, e.pubkey, e.content), phone = (code) => openRoom(code, random(16), DAY);
test('only whoever created the group speaks for it: another member cannot pass for the administrator, change what was said, or bring it to another group', async () => {
  const { code, adm } = await newGroup(), [anna, bruno] = await Promise.all([phone(code), phone(code)]); assert.equal(readCode(code), code);
  const e = await charter(anna, adm, { r: 7, g: 'Sci 2026 "Ä" 日本', k: anna.id }), n = await open(bruno, e), from = e.pubkey; assert.equal(await readCharter(bruno, 'ab'.repeat(32), n), null, 'the right words from another sender'); assert.equal((await readCharter(bruno, from, n)).g, 'Sci 2026 "Ä" 日本');
  for (const x of [{ g: 'Other' }, { r: 8 }, { x: 'end' }, { k: bruno.id }, { a: bruno.id }, { s: 'ab'.repeat(64) }, { r: '7' }, { g: null }]) assert.equal(await readCharter(bruno, from, { ...n, ...x }), null, JSON.stringify(x));
  const eve = await newGroup(), dora = await phone(code), mine = await charter(bruno, eve.adm, { r: 9, g: 'Mine', k: bruno.id }); for (const x of [bruno, dora]) assert.equal(await readCharter(x, mine.pubkey, await open(x, mine)), null, 'a key of one\'s own does not belong to the code');
  const other = await phone(eve.code); assert.equal(await readCharter(other, from, n), null); assert.equal(await unseal(other.door, e.pubkey, e.content), null);
  // The code could be worked out from the administrator's key: it must never lie open on a relay.
  assert.ok(!JSON.stringify(e).includes(n.a)); assert.notEqual(e.pubkey, n.a); assert.ok(!e.content.includes(code));
});
test('a new code reaches only those who stay: whoever was taken out reads the old notes, but not the letters', async () => {
  const { code, adm } = await newGroup(), next = await newGroup(), [anna, bruno, carla] = await Promise.all([phone(code), phone(code), phone(code)]);
  const boxed = async (x, y) => unseal({ ...x.door, room: y.tags[0][1] }, y.pubkey, y.content), e = await letter(anna, adm, bruno.id, next.code), n = await boxed(carla, e); assert.equal(e.tags[0][1], bruno.box); assert.notEqual(bruno.box, carla.box); assert.equal(n.to, bruno.id); assert.ok(!JSON.stringify(n).includes(next.code));
  assert.equal(await readLetter(bruno, n), next.code); assert.equal(await readLetter(carla, n), null); assert.equal(await readLetter(carla, { ...n, to: carla.id }), null, 'readdressed');
  const eve = await newGroup(), forged = await boxed(bruno, await letter(carla, eve.adm, bruno.id, eve.code)); assert.equal(await readLetter(bruno, forged), null, 'from somebody who is not the administrator'); assert.equal(await readLetter(bruno, { ...forged, a: n.a }), null);
  for (const x of [{}, { to: bruno.id }, { ...n, c: 'x' }, { ...n, a: 'zz' }]) assert.equal(await readLetter(bruno, x), null);
  await assert.rejects(letter(anna, adm, 'f'.repeat(64), next.code)); // no key at all
  // all notes at the door have the same size, those with a position another one; the phone is known by the same key every day and in the next group
  const h = await hello(bruno, 'Bruno'), gone = await hello(bruno, null), c = await charter(anna, adm, { r: 1, g: '\u65e5'.repeat(24), k: anna.id }); assert.equal(new Set([e, h, gone, c].map((x) => x.content.length)).size, 1); assert.ok(e.content.length < 1000);
  const hi = await open(carla, h); assert.equal(hi.n, 'Bruno'); assert.equal(await phoneIn(carla.door, h.pubkey, hi), bruno.id); assert.ok(![h, c].some((x) => x.tags[0][1] !== anna.door.room)); assert.equal(e.pubkey, c.pubkey, 'letters and the word about the group have one sender');
  // the phone behind a sender is proven, and no relay can follow it from one code to the next
  const pub = (s) => Buffer.from(secp.schnorr.getPublicKey(s)).toString('hex'); assert.equal(await phoneIn(carla.door, 'ab'.repeat(32), hi), null, 'copied under another sender'); const k = await mark(bruno); assert.equal(await phoneIn(carla, pub(bruno.secret), k), bruno.id);
  assert.equal(await phoneIn(carla, pub(carla.secret), { ...await mark(carla), k: bruno.id }), null, 'in the name of another phone'); for (const x of [{}, { k: bruno.id }, { k: bruno.id, s: 'x' }, { ...k, k: 7 }]) assert.equal(await phoneIn(carla, pub(bruno.secret), x), null);
  const same = await openRoom(next.code, 'me', DAY), old = await openRoom(code, 'me', DAY); assert.equal(same.id, old.id); assert.notEqual((await hello(same, 'X')).pubkey, (await hello(old, 'X')).pubkey); assert.ok(!JSON.stringify(h).includes(bruno.id));
  // the word that the code has changed lies there for the whole season, a name for a month
  const life = (x) => +x.tags[1][1] - x.created_at; assert.deepEqual([e, await charter(anna, adm, { r: 2, k: anna.id, x: 'moved' }), await charter(anna, adm, { r: 2, k: anna.id, x: 'end' }), c, h].map((x) => life(x) / 86400), [240, 240, 240, 30, 30]); assert.notEqual(anna.door.room, anna.room); assert.equal((await seal(anna, 'x', { v: 1, n: '日'.repeat(16), t: 1798361700, u: 1798361700, p: [-179.12345, -89.12345, 500, -500], ...await mark(anna) })).length, (await seal(anna, 'x', {})).length, 'the longest position fits');
});
class Ws { constructor(u, all, how = {}) { Object.assign(this, { u, how, sent: [] }); all.push(this); setTimeout(() => (how.dead ? this.onclose?.() : this.onopen?.()), 1); } send(x) { const m = JSON.parse(x); this.sent.push(m); if (m[0] === 'EVENT' && !this.how.mute) setTimeout(() => this.onmessage?.({ data: JSON.stringify(['OK', m[1].id, !this.how.no, this.how.no ? 'rate-limited:' : '']) }), 1); if (m[0] === 'REQ') setTimeout(() => { for (const e of this.how.has || []) this.onmessage?.({ data: JSON.stringify(['EVENT', 'group', e]) }); this.onmessage?.({ data: '["EOSE","group"]' }); }, 1); } close() { this.closed = true; this.onclose?.(); } }
test('what the administrator decides waits for the relays, also over a restart, in the right order, and the newer word replaces the older', async () => {
  const { code, adm } = await newGroup(), room = await phone(code), all = [], how = { a: {}, b: { dead: true } }, dial = (u) => new Ws(u, all, how[u]); let kept = null; const keep = (x) => { kept = JSON.parse(JSON.stringify(x)); };
  const p = new Post({ keep, relays: ['a', 'b'], dial }), one = await letter(room, adm, room.id, code), two = await charter(room, adm, { r: 1, g: 'One', k: room.id }), three = await charter(room, adm, { r: 2, g: 'Two', k: room.id });
  p.add([one, two]); await wait(40); assert.deepEqual(all.filter((w) => w.u === 'a').flatMap((w) => w.sent.map((m) => m[1].id)), [one.id, two.id], 'letters first'); assert.ok(all.find((w) => w.u === 'a').closed, 'no line stays open'); assert.equal(p.waiting, false); assert.deepEqual(kept.map((x) => [x.left, x.ok]), [[['b'], 1], [['b'], 1]]);
  p.add([three]); await wait(40); assert.deepEqual(kept.map((x) => x.e.id), [one.id, three.id], 'an older word is not sent any more');
  const again = []; let left = null; const q = new Post({ items: kept, keep: (x) => { left = x; }, relays: ['a', 'b'], dial: (u) => new Ws(u, again, {}) }); q.go(); await wait(40); assert.deepEqual(again.map((w) => [w.u, w.sent.map((m) => m[1].id)]), [['b', [one.id, three.id]]]); assert.deepEqual(left, []);
  const no = []; const r = new Post({ relays: ['a'], dial: (u) => new Ws(u, no, { no: true }) }); r.add([one]); await wait(40); assert.equal(no.length, 1, 'a refusal is not answered at once'); assert.equal(r.items.length, 1); r.go(true); await wait(40); assert.equal(no.length, 2); for (let i = 0; i < 12; i++) { r.go(true); await wait(8); } assert.equal(r.items.length, 1, 'refused by all, again and again: it stays until one relay has it'); for (const x of ['x', [1], [{ e: null }], [{ left: [] }]]) assert.deepEqual(new Post({ items: x }).items, []);
  for (const x of [p, q, r]) for (const w of x.pause.values()) clearTimeout(w.timer);
});
test('the note that takes a place back is written down before it goes out, and stays so until every relay has it', async () => {
  const all = [], room = await phone(newCode()), dial = (u) => new Ws(u, all, { mute: u === 'b' }), l = new Lines(room, { relays: ['a', 'b'], dial, note: () => {} }); let kept = null, order = [];
  const again = [], p = new Post({ keep: (x) => { kept = JSON.parse(JSON.stringify(x)); order.push(kept.length ? kept[0].left.join() : 'empty'); }, relays: ['a', 'b'], dial: (u) => { order.push(`dial ${u}`); return new Ws(u, again); } }); await l.start(); await wait(20); l.took = (url, id) => p.took(url, id);
  assert.equal(await l.send({ v: 1, off: 1 }, 60, 200, (e) => { p.add([e], true); order.push(all.some((w) => w.sent.some((m) => m[0] === 'EVENT')) ? 'too late' : 'first'); }), true); assert.deepEqual(order, ['a,b', 'first', 'b'], 'written down first, and no second line for it'); assert.equal(p.waiting, false); assert.equal(again.length, 0); l.stop();
  p.go(); await wait(30); assert.deepEqual(again.map((w) => [w.u, w.sent.map((m) => m[1].id)]), [['b', [l.newest.id]]], 'only the relay that has not got it'); assert.deepEqual(kept, []);
  p.add([await hello(room, 'Anna'), l.newest], true); p.drop(l.from); assert.deepEqual(p.items.map((x) => x.e.pubkey === l.from), [false], 'on again: only the old word about the place is dropped'); p.drop('x'); assert.equal(p.items.length, 1);
});
test('while the next note is being signed, the one before does not go out any more', async () => {
  const all = [], room = await phone(newCode()), l = new Lines(room, { relays: ['a'], dial: (u) => new Ws(u, all), note: () => {} }); await l.start(); const said = async () => Promise.all(all.flatMap((w) => w.sent).filter((m) => m[0] === 'EVENT').map((m) => unseal(room, m[1].pubkey, m[1].content)));
  l.send({ v: 1, n: 'Anna', t: 1 }, 60); const off = l.send({ v: 1, off: 1 }, 60); assert.equal(await off, true); await wait(60); assert.deepEqual(await said(), [{ v: 1, off: 1 }]); l.stop();
});
test('no position goes out on a line before everything that lies there has been read', async () => {
  const { code, adm } = await newGroup(), anna = await phone(code), next = await newGroup(), all = [], got = [], bruno = await phone(code), e = await letter(anna, adm, bruno.id, next.code), order = [];
  const l = new Lines(bruno, { relays: ['a'], dial: (u) => { const w = new Ws(u, all, { has: [e] }), send = w.send.bind(w); w.send = (x) => { order.push(JSON.parse(x)[0]); send(x); }; return w; }, note: async (from, n, made, door) => { const c = door && await readLetter(bruno, n); got.push(c); order.push('letter'); l.held = true; } });
  await l.start(); l.send({ v: 1, n: 'Bruno', t: 1 }, 60); await wait(300); assert.deepEqual(got, [next.code]); assert.deepEqual(order, ['REQ', 'letter'], 'the position stays on the phone: the group has moved'); l.stop();
  const only = new Lines(bruno, { only: true, relays: ['a'], dial: (u) => new Ws(u, all), note: () => {} }); await only.start(); await wait(20); assert.deepEqual(all.at(-1).sent[0].slice(2).map((q) => q['#d']), [[bruno.door.room], [bruno.board.room], [bruno.box]], 'a look at the door does not ask for positions'); only.stop();
});
test('one relay that does not know yet that the code has changed does not get a position: all are heard first, a slow one for a few seconds', async () => {
  const { code, adm } = await newGroup(), anna = await phone(code), bruno = await openRoom(code, 'b', DAY), moved = await charter(anna, adm, { r: 5, k: anna.id, x: 'moved' }), all = [], places = () => all.flatMap((w) => w.sent).filter((m) => m[0] === 'EVENT').length;
  class Slow extends Ws { send(x) { const m = JSON.parse(x); if (m[0] !== 'REQ' || !this.how.late) { super.send(x); return; } this.sent.push(m); setTimeout(() => { for (const e of this.how.has || []) this.onmessage?.({ data: JSON.stringify(['EVENT', 'group', e]) }); this.onmessage?.({ data: '["EOSE","group"]' }); }, this.how.late); } }
  const run = (h) => new Lines(bruno, { relays: Object.keys(h), dial: (u) => new Slow(u, all, h[u]), note: async function note(from, n) { if (await readCharter(bruno, from, n)) l.held = true; } });
  let l = run({ quick: {}, slow: { late: 300, has: [moved] }, dead: { dead: true } }); await l.start(); l.send({ v: 1, n: 'Bruno', t: 1 }, 60); await wait(150); assert.equal(places(), 0, 'the quick one has to wait'); await wait(900); assert.ok(l.held); assert.equal(places(), 0); l.stop();
  l = run({ quick: {}, slow: { late: 60000 } }); await l.start(); const got = l.send({ v: 1, n: 'Bruno', t: 1 }, 60); await wait(1000); assert.equal(places(), 0); assert.equal(await got, true, 'but not for ever'); assert.equal(places(), 1); l.stop();
  // the same after the phone has slept, and after a start without signal; and the word that comes while a position is being signed
  const how = { quick: {}, slow: { late: 300 } }; all.length = 0; l = run(how); await l.start(); await l.send({ v: 1, n: 'Bruno', t: 1 }, 60); await wait(50); const n = places(); assert.equal(n, 2); how.slow.has = [moved]; l.wake(true); await wait(150); assert.equal(places(), n, 'heard once is not heard for ever'); await wait(500); assert.ok(l.held); assert.equal(places(), n); l.stop();
  const none = { quick: { dead: true }, slow: { late: 300, has: [moved], dead: true } }; all.length = 0; l = run(none); await l.start(); l.send({ v: 1, n: 'Bruno', t: 1 }, 60); await wait(60); none.quick.dead = none.slow.dead = false; l.wake(); await wait(150); assert.ok(l.all[0].heard); assert.equal(places(), 0, 'a relay out of reach before is asked now'); await wait(500); assert.ok(l.held); assert.equal(places(), 0); l.stop();
  all.length = 0; l = run({ quick: {} }); await l.start(); await wait(60); const last = l.send({ v: 1, n: 'Bruno', t: 1 }, 60, 100); l.held = true; assert.equal(await last, false); assert.equal(places(), 0); l.stop();
});
test('forged notes cannot make a phone deaf to the administrator it knows', async () => {
  const { code, adm } = await newGroup(), anna = await phone(code), e = await charter(anna, adm, { r: 5, g: 'Ski', k: anna.id }), first = await phone(code), n = await open(first, e); assert.ok(await readCharter(first, e.pubkey, n)); assert.equal(first.boss, n.a);
  const later = await openRoom(code, 'x', DAY, { boss: n.a, chair: e.pubkey }), t = Date.now(); for (let i = 0; i < 200; i++) assert.equal(await readCharter(later, 'ab'.repeat(32), { v: 1, a: random(32), r: 1, g: '', k: '', x: '', s: '' }), null); assert.ok(Date.now() - t < 500, `${Date.now() - t} ms`); assert.ok(await readCharter(later, e.pubkey, n));
  const all = [], l = new Lines(later, { relays: ['a'], dial: (u) => new Ws(u, all), note: () => {} }); await l.start(); await wait(30); assert.deepEqual(all[0].sent[0].slice(2).map((q) => q.authors || null), [null, null, null, null, [e.pubkey]], 'asked for by sender: nobody can bury it'); l.stop();
});
