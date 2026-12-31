// The sign of a hotel or hut, to print or to show: its name under the Sassolungo and the code to scan. A6 at 300 dots per inch.
import { rocks, FONT, INK, SOFT, BLUE } from './card.js';

const W = 1240, H = 1748, M = 96;
/** In the three languages of the valleys and in English, whatever the phone speaks: the guests come from everywhere. */
const LINES = ['Dalle piste a casa', 'Von der Piste nach Hause', 'From the pistes back home'], HOW = 'Inquadra il codice · Code scannen · Scan the code';
/** x: { name, code: rows of 0 and 1, app, foot } */
export function paintSign(canvas, x) {
  canvas.width = W; canvas.height = H; const c = canvas.getContext('2d'), snow = 560;
  const down = (y0, y1, ...stops) => { const g = c.createLinearGradient(0, y0, 0, y1); stops.forEach(([o, k]) => g.addColorStop(o, k)); return g; };
  const text = (s, px, py, size, { weight = 700, color = '#fff', align = 'left', most = W - 2 * M } = {}) => { c.textAlign = align; c.fillStyle = color; c.textBaseline = 'alphabetic'; for (let z = size; ; z -= 2) { c.font = `${weight} ${z}px ${FONT}`; if (c.measureText(s).width <= most || z < 24) { c.fillText(s, px, py); return z; } } };
  /** A long name goes on two lines before it becomes small. */
  const title = (s) => { c.font = `800 92px ${FONT}`; const words = s.split(' '); if (c.measureText(s).width <= 700 || words.length < 2) return [s]; let best = [s], least = Infinity; for (let i = 1; i < words.length; i++) { const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')], w = Math.max(...two.map((q) => c.measureText(q).width)); if (w < least) { least = w; best = two; } } return best; };
  c.fillStyle = down(0, snow + 40, [0, '#003f86'], [0.45, '#0a66c2'], [0.8, '#6fb1ec'], [1, '#d6eafd']); c.fillRect(0, 0, W, H); const k = 0.5; rocks(c, W - 1000 * k, snow - 800 * k, k, snow);
  const drift = (dy, lift, color) => { c.fillStyle = color; c.beginPath(); c.moveTo(0, snow + dy); c.bezierCurveTo(W * 0.28, snow + dy - lift, W * 0.62, snow + dy + lift, W, snow + dy - lift * 0.4); c.lineTo(W, H); c.lineTo(0, H); c.closePath(); c.fill(); };
  drift(-28, 36, '#c4ddf5'); drift(0, 22, '#ffffff');
  text(x.app, M, 128, 40, { weight: 700, color: 'rgb(255 255 255 / .92)' }); const lines = title(x.name); let size = 92; for (const l of lines) for (; size > 40; size -= 2) { c.font = `800 ${size}px ${FONT}`; if (c.measureText(l).width <= 760) break; } lines.forEach((l, i) => text(l, M - 4, 250 + i * size * 1.1, size, { weight: 800, most: 780 }));
  // the code: whole squares of dots, with the white edge that readers need
  const n = x.code.length, q = Math.floor(760 / (n + 8)), all = q * (n + 8), ox = Math.round((W - all) / 2), oy = snow + 70; c.fillStyle = '#fff'; c.fillRect(ox, oy, all, all); c.fillStyle = '#000'; for (let y = 0; y < n; y++) for (let i = 0; i < n; i++) if (x.code[y][i]) { let e = i; while (e + 1 < n && x.code[y][e + 1]) e++; c.fillRect(ox + (i + 4) * q, oy + (y + 4) * q, (e - i + 1) * q, q); i = e; }
  let y = oy + all + 54; LINES.forEach((l, i) => { text(l, W / 2, y + i * 62, 50, { weight: 780, color: INK, align: 'center' }); }); y += LINES.length * 62 + 6; text(HOW, W / 2, y, 32, { weight: 560, color: SOFT, align: 'center' });
  text(x.foot, W / 2, H - 50, 32, { weight: 640, color: BLUE, align: 'center' });
}
