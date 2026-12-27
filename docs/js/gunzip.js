// Unpacks gzip data. The browser does it where it can; iOS before 16.4 cannot, so a small inflate is included.
const L_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const L_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const D_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const D_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function table(lengths) {
  const count = new Uint16Array(16), at = new Uint16Array(17), symbols = new Uint16Array(lengths.length);
  for (const l of lengths) count[l]++;
  count[0] = 0;
  for (let i = 1; i < 16; i++) at[i + 1] = at[i] + count[i];
  lengths.forEach((l, s) => { if (l) symbols[at[l]++] = s; });
  return { count, symbols };
}

export function inflateGzip(src) {
  if (src[0] !== 0x1f || src[1] !== 0x8b || src[2] !== 8) throw new Error('not gzip');
  let pos = 10, bits = 0, have = 0;
  const flags = src[3];
  if (flags & 4) pos += 2 + src[pos] + src[pos + 1] * 256;
  for (const f of [8, 16]) if (flags & f) { while (src[pos++]); }
  if (flags & 2) pos += 2;
  const out = new Uint8Array(new DataView(src.buffer, src.byteOffset, src.length).getUint32(src.length - 4, true));
  let n = 0;
  const take = (k) => {
    while (have < k) { bits |= src[pos++] << have; have += 8; }
    const v = bits & ((1 << k) - 1); bits >>>= k; have -= k; return v;
  };
  const read = ({ count, symbols }) => {
    let code = 0, first = 0, index = 0;
    for (let l = 1; l < 16; l++) {
      code |= take(1);
      const c = count[l];
      if (code - c < first) return symbols[index + (code - first)];
      index += c; first = (first + c) << 1; code <<= 1;
    }
    throw new Error('bad data');
  };
  for (let last = 0; !last;) {
    last = take(1);
    const type = take(2);
    if (type === 0) {
      bits = 0; have = 0;
      const len = src[pos] + src[pos + 1] * 256; pos += 4;
      out.set(src.subarray(pos, pos + len), n); n += len; pos += len;
      continue;
    }
    if (type === 3) throw new Error('bad data');
    let lit, far;
    if (type === 1) {
      lit = table(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)));
      far = table(new Array(30).fill(5));
    } else {
      const nl = take(5) + 257, nd = take(5) + 1, nc = take(4) + 4, small = new Array(19).fill(0), lengths = [];
      for (let i = 0; i < nc; i++) small[ORDER[i]] = take(3);
      const codes = table(small);
      while (lengths.length < nl + nd) {
        const s = read(codes);
        if (s < 16) lengths.push(s);
        else { const v = s === 16 ? lengths[lengths.length - 1] : 0, k = s === 16 ? 3 + take(2) : s === 17 ? 3 + take(3) : 11 + take(7); for (let i = 0; i < k; i++) lengths.push(v); }
      }
      lit = table(lengths.slice(0, nl)); far = table(lengths.slice(nl));
    }
    for (;;) {
      const s = read(lit);
      if (s < 256) { out[n++] = s; continue; }
      if (s === 256) break;
      const len = L_BASE[s - 257] + take(L_EXTRA[s - 257]), d = read(far), back = D_BASE[d] + take(D_EXTRA[d]);
      for (let i = 0; i < len; i++, n++) out[n] = out[n - back];
    }
  }
  return out;
}

export async function gunzip(buf) {
  if (typeof DecompressionStream === 'function') return new Response(new Response(buf).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return inflateGzip(new Uint8Array(buf)).buffer;
}
