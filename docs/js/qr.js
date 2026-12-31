// A QR code for a link: bytes, error correction M, sizes 1 to 10 (up to 213 bytes). After ISO/IEC 18004.
const EC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5], ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const EXP = new Uint8Array(512), LOG = new Uint8Array(256); for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = (x << 1) ^ (x & 128 ? 0x11d : 0); }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
/** All codewords of a size, those of the error correction included. */
export const codewords = (v) => { let n = (16 * v + 128) * v + 64; if (v > 1) { const a = ALIGN[v].length; n -= (25 * a - 10) * a - 55; if (v > 6) n -= 36; } return n >> 3; };
const room = (v) => codewords(v) - EC[v] * BLOCKS[v]; // for data
/** The remainder of a division: the codewords that let a reader mend what it cannot see. */
function mend(data, n) {
  let g = [1]; for (let i = 0; i < n; i++) { const h = [...g, 0]; for (let k = 0; k < g.length; k++) h[k + 1] ^= mul(g[k], EXP[i]); g = h; }
  const r = [...data, ...new Array(n).fill(0)]; for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) for (let k = 0; k < g.length; k++) r[i + k] ^= mul(g[k], f); } return r.slice(data.length);
}
const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => ((x / 3 | 0) + (y / 2 | 0)) % 2, (x, y) => (x * y) % 2 + (x * y) % 3, (x, y) => ((x * y) % 2 + (x * y) % 3) % 2, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2];
/** How hard a pattern is to read: long bars, blocks, false corners, too much of one colour. */
function price(m) {
  const n = m.length; let p = 0, dark = 0;
  for (const at of [(i, k) => m[i][k], (i, k) => m[k][i]]) for (let i = 0; i < n; i++) { let run = 0, was = -1, bits = 0; for (let k = 0; k < n; k++) { const b = at(i, k); if (b === was) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else { was = b; run = 1; } bits = ((bits << 1) | b) & 0x7ff; if (k > 9 && (bits === 0x5d0 || bits === 0x05d)) p += 40; } }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { dark += m[y][x]; if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3; }
  return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
}
/** Rows of 0 and 1 (dark), without the white edge of four squares that a code needs around it. null: the text is too long */
export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)]; let v = 1; while (v <= 10 && bytes.length + (v < 10 ? 2 : 3) > room(v)) v++; if (v > 10) return null;
  // the bits: what follows, how much of it, the bytes, and filling
  const bits = [], put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push((x >> i) & 1); }, all = room(v) * 8; put(4, 4); put(bytes.length, v < 10 ? 8 : 16); for (const b of bytes) put(b, 8); put(0, Math.min(4, all - bits.length)); while (bits.length % 8) bits.push(0); for (let k = 0; bits.length < all; k++) put(k % 2 ? 0x11 : 0xec, 8);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  const short = Math.floor(room(v) / BLOCKS[v]), long = room(v) % BLOCKS[v], blocks = []; for (let i = 0, o = 0; i < BLOCKS[v]; i++) { const l = short + (i >= BLOCKS[v] - long ? 1 : 0), d = data.slice(o, o + l); o += l; blocks.push([d, mend(d, EC[v])]); }
  const words = []; for (let i = 0; i <= short; i++) for (const [d] of blocks) if (i < d.length) words.push(d[i]); for (let i = 0; i < EC[v]; i++) for (const [, e] of blocks) words.push(e[i]);
  // the squares that are always the same
  const n = 17 + 4 * v, m = Array.from({ length: n }, () => new Array(n).fill(0)), kept = Array.from({ length: n }, () => new Array(n).fill(0)), set = (x, y, b) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = b ? 1 : 0; kept[y][x] = 1; } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, d !== 2 && d !== 4); }
  const A = ALIGN[v], last = A.length - 1; A.forEach((cx, i) => A.forEach((cy, k) => { if ((i === 0 && k === 0) || (i === 0 && k === last) || (i === last && k === 0)) return; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1); }));
  const format = (mask) => { let r = mask; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 0x537); const f = ((mask << 10) | r) ^ 0x5412, b = (i) => (f >> i) & 1; for (let i = 0; i <= 5; i++) set(8, i, b(i)); set(8, 7, b(6)); set(8, 8, b(7)); set(7, 8, b(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, b(i)); for (let i = 0; i < 8; i++) set(n - 1 - i, 8, b(i)); for (let i = 8; i < 15; i++) set(8, n - 15 + i, b(i)); set(8, n - 8, 1); }; // level M is 00
  if (v > 6) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >> 11) * 0x1f25); const f = (v << 12) | r; for (let i = 0; i < 18; i++) { const a = n - 11 + (i % 3), b = Math.floor(i / 3); set(a, b, (f >> i) & 1); set(b, a, (f >> i) & 1); } }
  format(0);
  let k = 0; for (let right = n - 1; right > 0; right -= 2) { if (right === 6) right = 5; for (let s = 0; s < n; s++) for (let j = 0; j < 2; j++) { const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - s : s; if (!kept[y][x] && k < words.length * 8) { m[y][x] = (words[k >> 3] >> (7 - (k & 7))) & 1; k++; } } }
  // of the eight ways to break up patterns, the one that is easiest to read
  let best = null, least = Infinity; for (let mask = 0; mask < 8; mask++) { format(mask); const c = m.map((row, y) => row.map((b, x) => (kept[y][x] ? b : b ^ (MASKS[mask](x, y) === 0 ? 1 : 0)))), p = price(c); if (p < least) { least = p; best = c; } } return best;
}
