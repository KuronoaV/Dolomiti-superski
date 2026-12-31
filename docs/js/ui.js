// Small DOM helpers and icons. Map data is only ever inserted as text, never as HTML.
import { getLang } from './i18n.js';

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(4).filter((k) => k !== null && k !== undefined && k !== false && k !== ''));
  return el;
}

// One family: 24 px grid, one stroke, round ends.
const P = {
  search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>', edit: '<path d="M4.6 19.4l1-4.3L16.2 4.5a1.9 1.9 0 0 1 2.7 0l.6.6a1.9 1.9 0 0 1 0 2.7L8.9 18.4z"/><path d="m14.2 6.6 3.2 3.2"/>', shield: '<path d="M12 3.4 4.9 6v5.2c0 4.4 2.9 7.8 7.1 9.4 4.2-1.6 7.1-5 7.1-9.4V6z"/><path d="m9 11.9 2.2 2.2 3.9-4.2"/>',
  play: '<path d="M8.2 5.6v12.8a.8.8 0 0 0 1.2.7l10-6.4a.8.8 0 0 0 0-1.4l-10-6.4a.8.8 0 0 0-1.2.7z" fill="currentColor"/>', stop: '<rect x="6.6" y="6.6" width="10.8" height="10.8" rx="2.4" fill="currentColor"/>',
  prev: '<path d="m14.5 5-7 7 7 7"/>',
  next: '<path d="m9.5 5 7 7-7 7"/>',
  open: '<path d="m6 9.5 6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  check: '<path d="m5 12.8 4.6 4.7L19 7.5"/>',
  locate: '<path d="M19.9 4.1 13.5 19.7a.55.55 0 0 1-1 0l-2.2-6-6-2.2a.55.55 0 0 1 0-1z"/>',
  located: '<path d="M19.9 4.1 13.5 19.7a.55.55 0 0 1-1 0l-2.2-6-6-2.2a.55.55 0 0 1 0-1z" fill="currentColor"/>',
  go: '<path d="M5.5 20v-6.5a5 5 0 0 1 5-5H19"/><path d="m14.5 4 4.5 4.5-4.5 4.5"/>',
  loop: '<path d="M20.2 9.3A8.9 8.9 0 1 0 20.9 12"/><path d="M20.8 4.2v5.2h-5.2"/><path d="m7.5 15.3 3.1-5.3 2.1 3.1 1.1-1.5 2.7 3.7z" fill="currentColor" stroke-width="1"/>',
  cw: '<path d="M19.5 9A8.2 8.2 0 1 0 20.2 12"/><path d="M20.3 3.8V9h-5.2"/>',
  ccw: '<path d="M4.5 9A8.2 8.2 0 1 1 3.8 12"/><path d="M3.7 3.8V9h5.2"/>',
  gondola: '<path d="M3 6.2 21 3.2M12 4.7V9"/><rect x="5" y="9" width="14" height="11.5" rx="3.2"/><path d="M5 14.7h14M12 9v5.7"/>',
  cablecar: '<path d="M2.5 5 21.5 2.6M12 3.8 8 8.5h8z"/><rect x="2.8" y="8.5" width="18.4" height="11.5" rx="2.8"/><path d="M2.8 14.5h18.4M9 8.5v6M15 8.5v6"/>',
  chair: '<path d="M3 5.2 21 2.6M12 4v4"/><path d="M5.5 16V10.5A2.5 2.5 0 0 1 8 8h8a2.5 2.5 0 0 1 2.5 2.5V16M3.5 16h17M8 16v4.5M16 16v4.5"/>',
  drag: '<path d="M3 5.4 21 2.8M14.5 3.8 9.5 17"/><ellipse cx="9" cy="18.7" rx="5.2" ry="1.9"/>',
  carpet: '<path d="M2.5 20 21.5 11.5"/><circle cx="10" cy="5" r="1.9" fill="currentColor"/><path d="M10 8.5 11 14M7.5 11l5-.5"/>',
  train: '<path d="M2.5 21 21.5 12.5"/><path d="m4.3 9.8 11.6-5.2a2.5 2.5 0 0 1 3.3 1.3l1.9 4.3L5.7 17 3 11.9a1.6 1.6 0 0 1 1.3-2.1z"/><path d="m9 8.5 2 4.6M14 6.3l2 4.6"/>',
  piste: '<path d="M8 2.8c0 4.6 8.2 4.2 8.2 8.8 0 3.9-4.7 4.9-5.7 9.2"/><path d="m6.9 15.7 3.6 5.1 6.5-1.3"/>',
  walk: '<circle cx="13" cy="4" r="1.8" fill="currentColor"/><path d="m9 21 3-6-3-3 1.5-5 3.5 2.5 3 1M12 15l3 6M10.5 7 7 9.5V13"/>',
  cup: '<path d="M7.4 4h9.2v5.2a4.6 4.6 0 0 1-9.2 0z"/><path d="M7.4 5.8H4c0 3 1.3 4.9 3.8 5.2M16.6 5.8H20c0 3-1.3 4.9-3.8 5.2M12 13.8v3.4M8.4 20.3h7.2"/>',
  flag: '<path d="M6 21V3.8h12.5L15.5 8.3l3 4.5H6"/>',
  pass: '<path d="M2.5 18.5 8.3 6.5 12 13l3.7-6.5 5.8 12"/>',
  warn: '<path d="M10.2 3.9a2.1 2.1 0 0 1 3.6 0l7.8 13.5a2.1 2.1 0 0 1-1.8 3.1H4.2a2.1 2.1 0 0 1-1.8-3.1z"/><path d="M12 9.2v4.4M12 16.9v.1"/>',
  list: '<path d="M9.5 6.5H20M9.5 12H20M9.5 17.5H20M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01"/>',
  phone: '<path d="M7 3.8h2.2a1 1 0 0 1 .95.7l1.2 3.7a1 1 0 0 1-.3 1.05L9.3 10.8a12.5 12.5 0 0 0 4 4l1.55-1.75a1 1 0 0 1 1.05-.3l3.7 1.2a1 1 0 0 1 .7.95V17a3.2 3.2 0 0 1-3.3 3.2C10.2 20 4 13.8 3.8 7.1A3.2 3.2 0 0 1 7 3.8z"/>',
  ticket: '<path d="M3.5 8.5a2.3 2.3 0 0 1 2.3-2.3h12.4a2.3 2.3 0 0 1 2.3 2.3v1.2a2.3 2.3 0 0 0 0 4.6v1.2a2.3 2.3 0 0 1-2.3 2.3H5.8a2.3 2.3 0 0 1-2.3-2.3v-1.2a2.3 2.3 0 0 0 0-4.6z"/><path d="M14 9.7v.01M14 12v.01M14 14.3v.01"/>',
  save: '<path d="M12 4v11.5M7.2 10.8 12 15.5l4.8-4.7M5 20h14"/>',
  home: '<path d="M3.5 11.5 12 4l8.5 7.5"/><path d="M5.8 9.8V19.5h12.4V9.8"/>',
  globe: '<circle cx="12" cy="12" r="8.8"/><path d="M3.2 12h17.6M12 3.2c5 5 5 12.6 0 17.6-5-5-5-12.6 0-17.6z"/>',
  key: '<path d="M12 3.8 3.3 8.5 12 13.2l8.7-4.7z"/><path d="M3.3 13.5 12 18.2l8.7-4.7"/>',
  photo: '<rect x="3.5" y="4" width="17" height="16" rx="3.8"/><path d="m4 16.5 4.8-5.3 4 4.3 2.4-2.3 5 4.8"/><circle cx="15.5" cy="8.7" r="1.3" fill="currentColor" stroke="none"/>',
  peaks: '<path d="M2.5 19 9 7.2l4.2 7.6L15.5 11 21.5 19z"/>',
  camera: '<rect x="2.8" y="6.2" width="12.7" height="11.6" rx="3.2"/><path d="m15.5 10.6 4.4-2.7a.9.9 0 0 1 1.4.8v6.6a.9.9 0 0 1-1.4.8l-4.4-2.7"/>',
  info: '<circle cx="12" cy="12" r="8.8"/><path d="M12 11.5v5M12 7.8v.01"/>',
  phone2: '<rect x="6.5" y="2.8" width="11" height="18.4" rx="2.8"/><path d="M12 9.2v5.6M9.2 12h5.6"/>',
  copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="3"/><path d="M15.5 5.3A2.3 2.3 0 0 0 13.2 3.5H6.5a3 3 0 0 0-3 3v6.7a2.3 2.3 0 0 0 1.8 2.3"/>',
  out: '<path d="M10 5H7a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h9a3 3 0 0 0 3-3v-3"/><path d="M14.5 4H20v5.5M19.7 4.3 11.5 12.5"/>',
  avoid: '<circle cx="12" cy="12" r="8.8"/><path d="m5.8 5.8 12.4 12.4"/>',
  undo: '<path d="M8.5 5 4 9.5l4.5 4.5"/><path d="M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3"/>',
  friends: '<circle cx="9" cy="8.2" r="3.4"/><path d="M2.8 19.5c.3-3.7 2.8-6 6.2-6s5.9 2.3 6.2 6"/><path d="M15.6 5.2a3.2 3.2 0 0 1 0 6M17.6 14c2.1.7 3.4 2.6 3.6 5.5"/>',
  share: '<path d="M12 14.8V3.6M7.8 7.6 12 3.4l4.2 4.2"/><path d="M8 10.8H7a2 2 0 0 0-2 2v5.7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5.7a2 2 0 0 0-2-2h-1"/>',
  send: '<path d="M20.5 3.5 3.5 10.3l6.8 3.4 3.4 6.8z"/><path d="m10.3 13.7 4.7-4.7"/>',
  speed: '<path d="M4.3 18.5a9 9 0 1 1 15.4 0"/><path d="m12 14 4.2-5.2"/><circle cx="12" cy="14" r="1.3" fill="currentColor"/>',
  swap: '<path d="M8 4.5v15M4 15.5l4 4 4-4"/><path d="M16 19.5v-15M12 8.5l4-4 4 4"/>',
  start: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v1.7M12 19.5v1.7M2.8 12h1.7M19.5 12h1.7M5.5 5.5l1.2 1.2M17.3 17.3l1.2 1.2M5.5 18.5l1.2-1.2M17.3 6.7l1.2-1.2"/>',
  moon: '<path d="M19.8 14.6A8.2 8.2 0 0 1 9.4 4.2a8.2 8.2 0 1 0 10.4 10.4z"/>',
  suncloud: '<g class="s"><circle cx="8.6" cy="8.8" r="3.1"/><path d="M8.6 2.6v1.3M2.4 8.8h1.3M4.2 4.4l.95.95M13 4.4l-.95.95"/></g><path class="c" d="M9.2 20h8a3.7 3.7 0 0 0 .5-7.37 5 5 0 0 0-9.5-.93A4.2 4.2 0 0 0 9.2 20z"/>',
  mooncloud: '<path class="s" d="M12.6 7.4A5 5 0 0 1 7.2 2.9a5 5 0 1 0 1.6 8.5"/><path class="c" d="M9.2 20h8a3.7 3.7 0 0 0 .5-7.37 5 5 0 0 0-9.5-.93A4.2 4.2 0 0 0 9.2 20z"/>',
  cloud: '<path class="c" d="M7.2 18.6h9.9a4.3 4.3 0 0 0 .6-8.56 6 6 0 0 0-11.4-1.1A4.9 4.9 0 0 0 7.2 18.6z"/>',
  fog: '<path class="c" d="M5 14.4a4.4 4.4 0 0 1 1.4-7.9 5.5 5.5 0 0 1 10.5 1 4 4 0 0 1 2 6.9"/><path d="M4 17.6h16M7 20.8h10"/>',
  rain: '<path class="c" d="M7 14.6a4.4 4.4 0 0 1-.4-8.76 5.5 5.5 0 0 1 10.4 1A3.95 3.95 0 0 1 17 14.6z"/><path class="w" d="m8.4 17.6-.9 2.6M12.6 17.6l-.9 2.6M16.8 17.6l-.9 2.6"/>',
  sleet: '<path class="c" d="M7 14.6a4.4 4.4 0 0 1-.4-8.76 5.5 5.5 0 0 1 10.4 1A3.95 3.95 0 0 1 17 14.6z"/><path class="w" d="m8.4 17.6-.9 2.6M16.8 17.6l-.9 2.6M12.1 17.8v.01M12.1 20.6v.01"/>',
  snow: '<path class="c" d="M7 14.6a4.4 4.4 0 0 1-.4-8.76 5.5 5.5 0 0 1 10.4 1A3.95 3.95 0 0 1 17 14.6z"/><path class="w" d="M8 17.8v.01M12 19.4v.01M16 17.8v.01M8 21v.01M16 21v.01" stroke-width="2.9"/>',
  thunder: '<path class="c" d="M7 14.6a4.4 4.4 0 0 1-.4-8.76 5.5 5.5 0 0 1 10.4 1A3.95 3.95 0 0 1 17 14.6"/><path class="s" d="m12.8 12-3 4.6h3.8l-2.4 4.6"/>',
  mistake: '<path d="M4.6 5.2h14.8a1.8 1.8 0 0 1 1.8 1.8v8.6a1.8 1.8 0 0 1-1.8 1.8h-7L8 21v-3.6H4.6a1.8 1.8 0 0 1-1.8-1.8V7a1.8 1.8 0 0 1 1.8-1.8z"/><path d="M12 8.4v3.3M12 14.3v.01"/>',
  food: '<path d="M5 3.5v4.7a3 3 0 0 0 6 0V3.5M8 3.5V21"/><path d="M18.5 21V3.5c-2.5 1-3.8 4-3.8 8.3h3.8"/>',
  star: '<path d="m12 3.6 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.8l5.9-.8z"/>',
  pin: '<path d="M12 21.2c-4.4-4.3-6.9-8-6.9-11.4a6.9 6.9 0 0 1 13.8 0c0 3.4-2.5 7.1-6.9 11.4z"/><circle cx="12" cy="9.8" r="2.5"/>',
  town: '<path d="M4.5 20.5V10.5L7.8 3.8l3.2 6.7v10M11 14.2l5-3.9 5 3.9v6.3M2.8 20.5h18.7"/>',
  clock: '<circle cx="12" cy="12" r="8.8"/><path d="M12 7v5.2l3.4 2"/>',
  voice: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9.2a4 4 0 0 1 0 5.6M18.2 6.5a7.8 7.8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="m16 9.7 4.6 4.6M20.6 9.7 16 14.3"/>',
  pocket: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2.8"/><path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.6 0v2.7"/>',
  refresh: '<path d="M19.5 9A8.2 8.2 0 1 0 20.2 12"/><path d="M20.3 3.8V9h-5.2"/>',
  north: '<path d="M12 3 7 13.5h10z" fill="#d90f26" stroke="none"/><path d="M12 21 7 10.5h10z" fill="currentColor" stroke="none" opacity=".45"/>',
  // turns
  left: '<path d="M18 20.5v-7a5 5 0 0 0-5-5H4.5"/><path d="M9.5 3.5 4.5 8.5l5 5"/>',
  right: '<path d="M6 20.5v-7a5 5 0 0 1 5-5h8.5"/><path d="m14.5 3.5 5 5-5 5"/>',
  halfleft: '<path d="M15.5 21v-5.5a5 5 0 0 0-1.5-3.5L6.5 4.5"/><path d="M6.3 11.3V4.3h7"/>',
  halfright: '<path d="M8.5 21v-5.5A5 5 0 0 1 10 12l7.5-7.5"/><path d="M17.7 11.3V4.3h-7"/>',
  straight: '<path d="M12 21V4"/><path d="m6.5 9.5 5.5-6 5.5 6"/>',
  uturn: '<path d="M18.5 20.5V9.5a5 5 0 0 0-10 0v8"/><path d="m4 13.5 4.5 4.5 4.5-4.5"/>',
};
/** How far the middle of a drawing lies beside the middle of its grid, measured on its pixels: taken back below, so that every symbol stands in the middle of its circle or button. Chevrons keep their own place: the eye centres them by their point. */
const OFF = { loop: [0, 0.85], peaks: [0, 1.1], key: [0, -1], cablecar: [0, -0.7], train: [0, 0.7], chair: [0, -0.45], carpet: [0, -0.45], drag: [0, -0.3], walk: [0, -0.4], flag: [0.25, 0.4], pass: [0, 0.5], check: [0, 0.5], undo: [-0.25, 0.75], food: [-0.25, 0.25], left: [-0.75, 0], right: [0.75, 0], halfleft: [-1.1, 0.65], halfright: [1.1, 0.65], straight: [0, 0.25], uturn: [-0.75, 0.5] };
export const LIFT_ICON = { gondola: 'gondola', mixed_lift: 'gondola', cable_car: 'cablecar', chair_lift: 'chair', platter: 'drag', drag_lift: 'drag', 't-bar': 'drag', 'j-bar': 'drag', rope_tow: 'drag', magic_carpet: 'carpet', funicular: 'train' };
export const TURN_ICON = { left: 'left', right: 'right', straight: 'straight', back: 'uturn' };

export function svg(name, size = 28, stroke = 2.2) {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="${(OFF[name] || [0, 0]).join(' ')} 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.info}</svg>`;
  return t.content.firstChild;
}
const comma = (s) => (getLang() === 'en' ? s : s.replace('.', ','));
export const dist = (m) => (m < 995 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${comma((m / 1000).toFixed(m < 9950 ? 1 : 0))} km`);
export const mb = (n) => `${Math.max(1, Math.round(n / 1e6))}\u00a0MB`;

/**
 * While a finger is on a button nothing is built anew, anywhere: a button that is exchanged, or another one that appears, can cost the tap on an iPhone.
 * News waits for the click that follows the touch, a moment when none comes, and never longer than a second and a half. A finger that moves the map holds nothing back.
 */
let held = null, since = 0; const news = new Map(), LONGEST = 1500;
export const after = { filled() {} };
export const holding = () => !!held && Date.now() - since < LONGEST;
function release() { held = null; if (!news.size) return; for (const [el, [key, build]] of [...news]) { news.delete(el); fill(el, key, build); } after.filled(); }
if (globalThis.addEventListener) {
  addEventListener('touchstart', (e) => {
    const on = e.target; if (!on.closest?.('#ui button, #ui a, #map button')) return;
    held = on; since = Date.now(); setTimeout(() => { if (held === on && !holding()) release(); }, LONGEST + 20);
    const up = () => { const due = Date.now() + 350; let owed = true; const wait = () => { if (held !== on) return; if (owed && Date.now() - due > 100) { owed = false; setTimeout(wait, 200); } else release(); }; setTimeout(wait, 350); }; // a phone that was busy gets time for the click it still owes
    for (const k of ['touchend', 'touchcancel']) on.addEventListener(k, up, { once: true, passive: true }); // on the element itself: once it has left the page its events reach nobody else
  }, { capture: true, passive: true });
  addEventListener('click', () => { held = null; if (news.size) setTimeout(release, 0); }, true); // what the tap itself changes is drawn at once
}
/** Replaces the children of an element only when `key` changed, and never under a finger. */
export function fill(el, key, build) {
  if (!el) return;
  if (el.dataset.key === key) { news.delete(el); return; }
  if (el.firstChild && holding()) { news.set(el, [key, build]); return; }
  news.delete(el); el.dataset.key = key; el.replaceChildren(...[build()].flat(3).filter(Boolean));
}
