// The sealed notes between friends: codes, keys and what a stranger can do with them (nothing).
import test from 'node:test';
import assert from 'node:assert/strict';
import { newCode, readCode, showCode, openRoom, seal, unseal, random, Lines } from '../docs/js/relay.js';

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
  await assert.rejects(seal(a, 'x', { n: 'x'.repeat(300) }));
});
test('one bad relay can neither hide a friend nor write in a friend\'s name; a relay that closes at once is not dialled all the time', async () => {
  const code = newCode(), lines = []; class Ws { constructor(u) { this.u = u; this.sent = []; lines.push(this); setTimeout(() => this.onopen?.(), 1); } send(x) { this.sent.push(JSON.parse(x)); } close() { this.onclose?.(); } say(e) { this.onmessage({ data: JSON.stringify(['EVENT', 'group', e]) }); } }
  const room = await openRoom(code, random(16), '2026-12-28'), heard = [], wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const a = new Lines(room, { note: () => {}, relays: ['a'], dial: (u) => new Ws(u) }), b = new Lines(await openRoom(code, random(16), '2026-12-28'), { note: (from, n, made) => heard.push([from, n.n, made]), relays: ['bad', 'good'], dial: (u) => new Ws(u) });
  await Promise.all([a.start(), b.start()]); await wait(20); a.send({ v: 1, n: 'Anna', t: 1 }, 60); await wait(60);
  const [from, bad, good] = lines, e = from.sent.find((m) => m[0] === 'EVENT')[1];
  bad.say({ ...e, content: e.content.slice(0, -8) + 'AAAAAAA=' }); bad.say({ ...e, sig: '0'.repeat(128) }); bad.say({ ...e, created_at: e.created_at + 50 }); await wait(120); assert.deepEqual(heard, [], 'spoilt, unsigned or redated notes count for nothing');
  good.say(e); good.say(e); bad.say(e); await wait(120); assert.deepEqual(heard, [[e.pubkey, 'Anna', e.created_at]], 'the right one is heard, once');
  a.send({ v: 1, off: 1 }, 60); await wait(60); const last = from.sent.at(-1)[1]; assert.ok(last.created_at > e.created_at, 'a stop in the same second is still newer');
  const pause = b.all[0].wait; bad.onclose(); assert.ok(b.all[0].wait > pause, 'the pause grows although the line had been open'); assert.equal(b.up, 1);
  a.stop(); b.stop();
});
