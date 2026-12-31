// The day or the season as a picture to share, drawn on the phone: the figures in the sky, the Sassolungo, and on the snow the way done or the days as bars.
import { project } from './router.js';
import { metres } from './net.js';

export const W = 1080, H = 1350;
export const INK = '#0a1d36', SOFT = '#3a5273', BLUE = '#005eb8', FONT = 'system-ui, -apple-system, "SF Pro Display", "Segoe UI", Roboto, sans-serif';
// The mountain of the app's icon, 1024 units wide.
const ROCK = ['64,830 116,752 146,700 160,600 184,470 214,356 252,276 292,236 314,252 342,206 384,232 404,300 430,270 452,290 464,360 484,410 506,444 520,398 536,392 548,428 564,404 580,408 594,452 616,486 636,440 662,416 690,424 716,474 738,520 764,470 800,430 832,424 872,492 910,590 938,690 962,764 990,830'],
  DARK = ['342,206 384,232 404,300 430,270 452,290 464,360 484,410 506,444 492,530 512,640 504,830 342,830 380,664 344,556 386,440 356,310', '520,398 536,392 548,428 564,404 580,408 594,452 616,486 604,570 622,680 614,830 540,830 560,670 532,556 548,470', '662,416 690,424 716,474 738,520 728,610 744,710 736,830 648,830 676,690 646,590 672,500', '832,424 872,492 910,590 938,690 962,764 990,830 842,830 880,700 838,610 862,520'];
const points = (s) => s.split(' ').map((p) => p.split(',').map(Number));
/** The mountain in the evening sun: its corner, its size (1 is 1024 wide) and where the snow begins. */
export function rocks(c, ox, oy, k, snow) {
  const down = (...stops) => { const g = c.createLinearGradient(0, oy + 200 * k, 0, snow); stops.forEach(([o, color]) => g.addColorStop(o, color)); return g; }, shape = (p) => { c.beginPath(); points(p).forEach(([a, b], i) => c[i ? 'lineTo' : 'moveTo'](ox + a * k, oy + b * k)); c.closePath(); c.fill(); };
  c.fillStyle = down([0, '#fffaf0'], [0.5, '#ffe6b8'], [1, '#f3c587']); ROCK.forEach(shape); c.fillStyle = down([0, '#7f95c0'], [0.5, '#4d69a2'], [1, '#34508c']); DARK.forEach(shape);
}

/** Lines of [lon, lat] into a box, true to scale and in its middle: a function from a place to a point. */
export function fit(lines, { x, y, w, h }) {
  const all = lines.flat(), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]), min = (l) => l.reduce((a, b) => Math.min(a, b)), max = (l) => l.reduce((a, b) => Math.max(a, b)), [x0, x1, y0, y1] = [min(xs), max(xs), min(ys), max(ys)], k = Math.cos((y0 + y1) / 2 * Math.PI / 180);
  const s = Math.min(w / Math.max((x1 - x0) * k, 0.004), h / Math.max(y1 - y0, 0.004)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const at = ([a, b]) => [x + w / 2 + (a - cx) * k * s, y + h / 2 - (b - cy) * s]; at.scale = s; return at;
}

const boxed = (line) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y] of line) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } return b; };
/** Every piste and lift as { line, box, snow }. Footpaths are left out: in a village they are its streets. */
const drawn = new WeakMap(), linesOf = (net) => { if (!drawn.has(net)) drawn.set(net, [...net.edges.filter((e) => !e.foot).map((e) => ({ line: e.line, box: boxed(e.line), snow: true })), ...net.lifts.map((l) => ({ line: l.line, box: boxed(l.line) }))]); return drawn.get(net); };
/** Is a place within so many metres of one of these lines? */
function beside(all, reach) {
  const dy = reach / 111000, dx = dy / 0.68; let last = null;
  return ([x, y]) => { const hit = (e) => x > e.box[0] - dx && x < e.box[2] + dx && y > e.box[1] - dy && y < e.box[3] + dy && project(e.line, x, y).d <= reach; if (last && hit(last)) return true; last = all.find(hit) || null; return !!last; };
}
/** Where a way on skis begins and ends: at a station, or with a piste under the skis. */
export function onSnow(net) { const st = net.lifts.flatMap((l) => [l.line[0], l.line[l.line.length - 1]]), piste = beside(linesOf(net).filter((e) => e.snow), 45); return (p) => st.some((s) => metres(...s, ...p) < 60) || piste(p); }
/** Only what was done on pistes and lifts: the way from the hotel, a road or a bus are nobody's business. A street may run beside a lift, so the way begins and ends where skiing does. */
export function onPistes(net, lines, reach = 90) {
  const all = lines.flat(), snow = onSnow(net), out = []; let a = 0, b = all.length - 1, n = 0; while (a <= b && !snow(all[a])) a++; while (b > a && !snow(all[b])) b--;
  const near = beside(linesOf(net), reach);
  for (const line of lines) { let part = []; const end = () => { if (part.length > 2) out.push(part); part = []; }; for (const p of line) { if (n >= a && n <= b && near(p)) part.push(p); else end(); n++; } end(); }
  return out;
}
/** The pistes and lifts that can be seen around it. */
export function around(net, lines) { const b = boxed(lines.flat()), mx = Math.max(0.02, (b[2] - b[0]) * 0.6), my = Math.max(0.012, (b[3] - b[1]) * 0.4); return linesOf(net).filter((e) => e.box[2] > b[0] - mx && e.box[0] < b[2] + mx && e.box[3] > b[1] - my && e.box[1] < b[3] + my).map((e) => e.line); }

/**
 * x: { date, name, hero: [label, number, unit], under: [lines of text], facts: [[label, value]], way: { lines, around }, bars: { title, label, days: [value], best, from, to }, foot, credit }
 * Everything is measured before it is written: a long word makes its line smaller, never cut off.
 */
export function paint(canvas, x) {
  canvas.width = W; canvas.height = H; const c = canvas.getContext('2d'), M = 72, figure = !!(x.way || x.bars), snow = figure ? 640 : 830;
  const text = (s, px, py, size, { weight = 700, color = '#fff', align = 'left', most = W - 2 * M } = {}) => { c.textAlign = align; c.fillStyle = color; c.textBaseline = 'alphabetic'; for (let z = size; ; z -= 2) { c.font = `${weight} ${z}px ${FONT}`; const w = c.measureText(s).width; if (w <= most || z < 16) { c.fillText(s, px, py); return w; } } };
  const down = (y0, y1, ...stops) => { const g = c.createLinearGradient(0, y0, 0, y1); stops.forEach(([o, k]) => g.addColorStop(o, k)); return g; };
  // sky, mountain, snow
  c.fillStyle = down(0, snow + 40, [0, '#003f86'], [figure ? 0.66 : 0.45, '#0a66c2'], [figure ? 0.86 : 0.8, '#6fb1ec'], [1, '#d6eafd']); c.fillRect(0, 0, W, H);
  const k = figure ? 0.53 : 0.72, ox = W - 1010 * k, oy = snow - 800 * k; // on the right, so that the words have the sky to themselves
  rocks(c, ox, oy, k, snow);
  const drift = (dy, lift, color) => { c.fillStyle = color; c.beginPath(); c.moveTo(0, snow + dy); c.bezierCurveTo(W * 0.28, snow + dy - lift, W * 0.62, snow + dy + lift, W, snow + dy - lift * 0.4); c.lineTo(W, H); c.lineTo(0, H); c.closePath(); c.fill(); };
  drift(-26, 34, '#c4ddf5'); drift(0, 20, down(snow, H, [0, '#ffffff'], [0.7, '#f7fbff'], [1, '#e3eefa']));
  // above: whose app, which day, the great number
  text(x.name, M, 104, 34, { weight: 720 }); text(x.date, W - M, 104, 34, { weight: 560, align: 'right', most: 520 });
  text(x.hero[0], M, 206, 36, { weight: 560, color: 'rgb(255 255 255 / .92)' }); const wide = text(x.hero[1], M - 6, 352, 168, { weight: 800, most: 430 }); if (x.hero[2]) text(x.hero[2], M + wide + 12, 352, 68, { weight: 700 });
  (x.under || []).forEach((s, i) => text(s, M, 412 + i * 42, 33, { weight: 560, most: 500 }));
  // on the snow: the other figures in one row, or in two where there is nothing else; all of one size, with even gaps
  const cols = figure ? x.facts.length : 2, full = W - 2 * M, measure = (s, w, z) => { c.font = `${w} ${z}px ${FONT}`; return c.measureText(s).width; };
  let z = figure ? 46 : 62, widths; for (; ; z -= 2) { widths = Array.from({ length: cols }, (_, i) => Math.max(...x.facts.filter((f, j) => j % cols === i).map(([label, value]) => Math.max(measure(label, 560, Math.min(28, z)), measure(value, 780, z))))); if (widths.reduce((p, q) => p + q, 0) + 30 * (cols - 1) <= full || z < 20) break; }
  const gap = figure ? (full - widths.reduce((p, q) => p + q, 0)) / Math.max(1, cols - 1) : full / 2 - widths[0]; let px = M;
  widths.forEach((w, i) => { x.facts.filter((f, j) => j % cols === i).forEach(([label, value], row) => { const py = snow + (figure ? 92 : 124) + row * 156; text(label, px, py, Math.min(28, z), { weight: 560, color: SOFT }); text(value, px, py + (figure ? 52 : 66), z, { weight: 780, color: INK }); }); px += w + gap; });
  const box = { x: M, y: snow + 184, w: W - 2 * M, h: H - snow - 184 - 112 };
  if (x.way) {
    const at = fit(x.way.lines, { x: box.x + 10, y: box.y + 14, w: box.w - 20, h: box.h - 28 }), back = document.createElement('canvas'), b = back.getContext('2d'); back.width = W; back.height = Math.ceil(box.h + 16); b.translate(0, 8 - box.y);
    const line = (g, l) => { g.beginPath(); l.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...at(p))); g.stroke(); }, pen = (g, color, width) => { g.lineCap = g.lineJoin = 'round'; g.strokeStyle = color; g.lineWidth = width; };
    pen(b, '#c9dbef', 3); (x.way.around || []).forEach((l) => line(b, l)); // the map around it fades out above and below
    b.globalCompositeOperation = 'destination-in'; const g = b.createLinearGradient(0, box.y - 8, 0, box.y + box.h + 8); [[0, 0], [0.12, 1], [0.88, 1], [1, 0]].forEach(([o, v]) => g.addColorStop(o, `rgb(0 0 0 / ${v})`)); b.fillStyle = g; b.fillRect(0, box.y - 8, W, box.h + 16);
    c.drawImage(back, 0, box.y - 8); back.width = back.height = 0; pen(c, '#fff', 15); x.way.lines.forEach((l) => line(c, l)); pen(c, BLUE, 7); x.way.lines.forEach((l) => line(c, l));
  } else if (x.bars) {
    const { days, best, label, title } = x.bars, base = box.y + box.h - 40, room = box.h - 40 - 46, top = Math.max(...days, 1), slot = Math.min(box.w / days.length, 96), bw = Math.min(56, Math.max(3, slot - Math.max(2, slot * 0.3))), x0 = box.x + (box.w - slot * days.length) / 2;
    days.forEach((v, i) => { const bh = Math.max(4, v / top * room), px = x0 + i * slot + (slot - bw) / 2, r = Math.min(8, bw / 2, bh); c.fillStyle = i === best ? BLUE : '#9cc3ea'; c.beginPath(); c.moveTo(px, base); c.lineTo(px, base - bh + r); c.quadraticCurveTo(px, base - bh, px + r, base - bh); c.lineTo(px + bw - r, base - bh); c.quadraticCurveTo(px + bw, base - bh, px + bw, base - bh + r); c.lineTo(px + bw, base); c.closePath(); c.fill(); });
    c.fillStyle = '#c3d3e6'; c.fillRect(box.x, base, box.w, 2);
    const mid = x0 + (best + 0.5) * slot, side = mid < box.x + 170 ? 'left' : mid > box.x + box.w - 170 ? 'right' : 'center'; text(label, side === 'center' ? mid : side === 'left' ? Math.max(box.x, mid - bw / 2) : Math.min(box.x + box.w, mid + bw / 2), base - room - 16, 29, { weight: 700, color: INK, align: side, most: 420 });
    const left = mid > W / 2; text(title, left ? box.x : box.x + box.w, base - room - 16, 26, { weight: 560, color: SOFT, align: left ? 'left' : 'right', most: 330 }); // what the bars are: on the side where the best day is not
    text(x.bars.from, x0, base + 36, 25, { weight: 560, color: SOFT, most: 200 }); if (days.length > 1) text(x.bars.to, x0 + slot * days.length, base + 36, 25, { weight: 560, color: SOFT, align: 'right', most: 200 });
  }
  text(x.foot, M, H - 48, 28, { weight: 620, color: BLUE, most: 700 }); if (x.credit) text(x.credit, W - M, H - 48, 22, { weight: 500, color: SOFT, align: 'right', most: 230 });
}
