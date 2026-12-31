// The link of a hotel, and its QR code: read back here square by square, the way a camera does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { qr, codewords } from '../docs/js/qr.js';

const FIELD = 0x11d, EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= FIELD; } const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
const MASK = [(y, x) => (y + x) % 2 === 0, (y) => y % 2 === 0, (y, x) => x % 3 === 0, (y, x) => (y + x) % 3 === 0, (y, x) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (y, x) => ((y * x) % 2) + ((y * x) % 3) === 0, (y, x) => (((y * x) % 2) + ((y * x) % 3)) % 2 === 0, (y, x) => (((y + x) % 2) + ((y * x) % 3)) % 2 === 0];
/** Blocks for level M: [how many, all codewords, those with data], from table 9 of ISO/IEC 18004. */
const M = [, [[1, 26, 16]], [[1, 44, 28]], [[1, 70, 44]], [[2, 50, 32]], [[2, 67, 43]], [[4, 43, 27]], [[4, 49, 31]], [[2, 60, 38], [2, 61, 39]], [[3, 58, 36], [2, 59, 37]], [[4, 69, 43], [1, 70, 44]]], AT = [, [], [18], [22], [26], [30], [34], [22, 38], [24, 42], [26, 46], [28, 50]];
function scan(m) {
  const n = m.length, v = (n - 17) / 4, own = (y, x) => (x < 9 && y < 9) || (x > n - 9 && y < 9) || (x < 9 && y > n - 9) || x === 6 || y === 6 || (v > 6 && ((y < 6 && x > n - 12) || (x < 6 && y > n - 12))) || [6, ...AT[v]].some((cy) => [6, ...AT[v]].some((cx) => v > 1 && !(cx === 6 && cy === 6) && !(cx === 6 && cy === n - 7) && !(cy === 6 && cx === n - 7) && Math.abs(cx - x) < 3 && Math.abs(cy - y) < 3));
  for (const [y0, x0] of [[0, 0], [0, n - 7], [n - 7, 0]]) for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) assert.equal(m[y0 + y][x0 + x], y === 0 || y === 6 || x === 0 || x === 6 || (y > 1 && y < 5 && x > 1 && x < 5) ? 1 : 0, 'corner');
  let f = 0; for (const [y, x] of [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]]) f = (f << 1) | m[y][x]; f ^= 0x5412; assert.equal(f >> 13, 0, 'level M'); const mask = (f >> 10) & 7; let r = f; for (let i = 14; i >= 10; i--) if ((r >> i) & 1) r ^= 0x537 << (i - 10); assert.equal(r, 0, 'format is sound');
  const bits = []; for (let x = n - 1, up = true; x > 0; x -= 2, up = !up) { if (x === 6) x--; for (let k = 0; k < n; k++) for (const c of [x, x - 1]) { const y = up ? n - 1 - k : k; if (!own(y, c)) bits.push(m[y][c] ^ (MASK[mask](y, c) ? 1 : 0)); } }
  const words = Array.from({ length: codewords(v) }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2)), blocks = M[v].flatMap(([k, all, data]) => Array.from({ length: k }, () => ({ all, data, d: [], e: [] }))); assert.equal(blocks.reduce((s, b) => s + b.all, 0), words.length);
  let i = 0; for (let k = 0; k < Math.max(...blocks.map((b) => b.data)); k++) for (const b of blocks) if (k < b.data) b.d.push(words[i++]); for (let k = 0; k < blocks[0].all - blocks[0].data; k++) for (const b of blocks) b.e.push(words[i++]);
  for (const b of blocks) for (let s = 0; s < b.e.length; s++) assert.equal([...b.d, ...b.e].reduce((a, w) => mul(a, EXP[s]) ^ w, 0), 0, 'a sound block');
  const all = blocks.flatMap((b) => b.d).map((w) => w.toString(2).padStart(8, '0')).join(''), wide = v < 10 ? 8 : 16, len = parseInt(all.slice(4, 4 + wide), 2); assert.equal(all.slice(0, 4), '0100'); return new TextDecoder().decode(Uint8Array.from({ length: len }, (_, k) => parseInt(all.slice(4 + wide + k * 8, 12 + wide + k * 8), 2)));
}
test('every length that fits is read back as it was written', () => { for (let n = 1; n <= 213; n++) { const s = Array.from({ length: n }, (_, i) => 'https://a.b/#h=1.2,Gasthof%20Gr%C3%BCner%20Baum'[(i * 7 + n) % 46]).join(''); assert.equal(scan(qr(s)), s); } assert.equal(qr('x'.repeat(214)), null); assert.equal(scan(qr('Hütte – Rifugio')), 'Hütte – Rifugio'); });
