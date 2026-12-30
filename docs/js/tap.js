// One rule for every button: the finger decides, not the browser. An iPhone drops a click when another button appears anywhere on the page during the
// touch (WebKit bugs 271790 and 324286), when a second finger or the palm rests on the glass, when the finger is down longer than 0.75 s, or slides.
// So the end of the touch itself presses the button it began on. The keyboard, the mouse and screen readers go on using the browser's click.
import { $ } from './core.js';

const BESIDE = 24, LIST = 10, SHORT = 20, AGAIN = 400, BOUNCE = 100, NEAR = 40, OTHER = 15;
const down = new Set(), scrolled = new WeakMap(); let last = { at: -1e9, seen: -1e9, x: 0, y: 0, name: '', near: new Set() }, away = 0; // away: how often the app has left the screen; a touch from before that means nothing any more
addEventListener('scroll', (e) => { scrolled.set(e.target, performance.now()); }, { capture: true, passive: true });
const name = (b) => b.id || b.getAttribute('aria-label') || b.textContent, bare = (s) => s.replace(/[\d.,:–]+/g, ''), far = (a, b) => Math.hypot(a.clientX - b.x, a.clientY - b.y);
/** The part around a button that can move under the finger: a page, a row of chips, the card when it is long, the map under the marks of the friends. */
function rolls(b) {
  for (let e = b.parentElement; e && e.id !== 'ui'; e = e.parentElement) { if (e.id === 'map') return e; const s = getComputedStyle(e); if (/auto|scroll/.test(s.overflowY + s.overflowX)) return e; }
  return null;
}
const moving = (e) => e.id === 'map' || e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1;
/** Drawn anew under the finger: the one that stands there now and is the same. */
function alive(f) { if (f.b.isConnected) return f.b; const b = (f.b.id && $(f.b.id)) || document.elementFromPoint(f.x, f.y)?.closest('button'); return b && bare(name(b)) === bare(f.name) ? b : null; }
/** The buttons that stand around a point now. */
function around(x, y) { const out = new Set(); for (let i = 0; i < 9; i++) { const a = i * Math.PI / 4, r = i < 8 ? NEAR * 0.7 : 0, b = document.elementFromPoint(x + r * Math.cos(a), y + r * Math.sin(a))?.closest('button'); if (b) out.add(name(b)); } return out; }
function press(f, at) {
  const b = alive(f); if (!b || b.disabled) return;
  last = { at, seen: performance.now(), x: f.x, y: f.y, name: f.name, near: around(f.x, f.y) };
  const a = document.activeElement; if (a !== b && a?.matches?.('input, textarea')) a.blur(); // as the browser's own tap does
  b.click();
}
const light = (b, on) => { if (!b) return; if (on) b.classList.add('down'); else setTimeout(() => b.classList.remove('down'), 140); }; // seen also when the touch was short, or the glove covers the button
// An iPhone asks a page whether it wants a touch for itself only where such a listener stands from the beginning; otherwise its own click would come on top.
addEventListener('touchend', () => {}, { capture: true, passive: false });
addEventListener('click', (e) => { if (e.isTrusted && performance.now() - last.seen < 500 && far(e, last) < 50 && e.detail) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
addEventListener('touchstart', (e) => {
  const now = e.timeStamp, seen = performance.now(); // when the finger did it, not when the page came round to it; the two clocks can differ after the phone has slept, so they are never compared with each other
  for (const c of e.changedTouches || []) {
    const on = c.target, b = on.closest?.('button'); if (!on.closest) continue;
    const f = { b, x: c.clientX, y: c.clientY, at: now, seen, far: 0, busy: false, away }, stop = new AbortController(); for (const g of down) if (g.far > OTHER) f.busy = true; down.add(f); // every finger is watched: one that moves the map means none of the others is a tap
    const mine = (x) => [...x.changedTouches].find((t) => t.identifier === c.identifier), slide = (x) => { const t = mine(x); if (t) { f.far = Math.max(f.far, far(t, f)); if (f.far > OTHER) for (const g of down) if (g !== f) g.busy = true; } return t; };
    const again = far(c, last) < NEAR ? now - last.at : 1e9;
    // The second contact of one tap is not meant for what has just opened or closed under the finger; a button that was there before is.
    const ghost = !on.closest('#pocket') && ((again < AGAIN && !(b && (name(b) === last.name || last.near.has(name(b))))) || again < BOUNCE), able = b && !b.disabled && !b.closest('#pocket'); // the dark screen has its own way of holding
    f.name = b ? name(b) : ''; const list = able ? rolls(b) : null, r = b?.getBoundingClientRect(), still = !list || seen - (scrolled.get(list) ?? -1e9) > 80; if (able && !ghost) light(b, true);
    const over = () => { stop.abort(); down.delete(f); light(b, false); };
    const up = (x) => {
      const t = slide(x); if (!t) return; over(); if (f.away !== away) return; if (ghost) { if (x.cancelable) x.preventDefault(); return; } if (!able) return;
      if (f.busy && (f.far > LIST || x.timeStamp - now > 1000)) { if (x.cancelable) x.preventDefault(); return; } // part of a gesture with two fingers, or a thumb that rests
      // Where the button stood when the finger came down: a warning that pushes it aside meanwhile changes nothing.
      const beside = t.clientX > r.left - BESIDE && t.clientX < r.right + BESIDE && t.clientY > r.top - BESIDE && t.clientY < r.bottom + BESIDE;
      // A list that moved without the finger (news above it) was not scrolled.
      const fits = !list ? beside : still && ((scrolled.get(list) ?? -1e9) < seen || f.far <= 4) && f.far <= (moving(list) ? LIST : SHORT) && (list.id !== 'map' || !x.touches.length);
      if (fits) { if (x.cancelable) x.preventDefault(); press(f, x.timeStamp); }
    };
    // An iPhone ends a long touch by itself while the finger is still down. It does so too when the phone is locked or a call comes: then nothing was meant.
    const cancel = (x) => { if (!mine(x)) return; over(); if (able && !ghost && !list && !f.busy && f.far <= LIST && x.timeStamp - now > 500 && x.timeStamp - now < 3000 && !/^(trkStop|navEnd|navNext)$/.test(b.id)) setTimeout(() => { if (f.away === away && !document.hidden) press(f, x.timeStamp); }, 350); };
    // On the element itself: once it has left the page, its touch ends nowhere else.
    for (const [k, g] of [['touchmove', slide], ['touchend', up], ['touchcancel', cancel]]) on.addEventListener(k, g, { passive: k !== 'touchend', signal: stop.signal });
  }
}, { capture: true, passive: true });
const leave = () => { away++; down.clear(); for (const b of document.querySelectorAll('.down')) b.classList.remove('down'); };
for (const k of ['blur', 'pagehide']) addEventListener(k, leave);

/** After the keyboard, or on coming back, an iPhone can leave the page shifted: the buttons are then not where the finger meets them (WebKit bugs 329518 and 323322). */
function straight() { const v = window.visualViewport; if (!v || v.scale > 1.01 || document.activeElement?.matches?.('input, select, textarea')) return; if (window.scrollX || window.scrollY || v.offsetTop) window.scrollTo(0, 0); }
window.visualViewport?.addEventListener('resize', () => requestAnimationFrame(straight));
addEventListener('focusout', () => setTimeout(straight, 400));
document.addEventListener('visibilitychange', () => { if (document.hidden) { leave(); return; } straight(); setTimeout(straight, 1000); });
