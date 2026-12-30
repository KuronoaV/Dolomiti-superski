// One rule for every button: the finger decides, not the browser. An iPhone drops a click when another button appears anywhere on the page during the
// touch (WebKit bugs 271790 and 324286), when a second finger or the palm rests on the glass, when the finger is down longer than 0.75 s, or slides.
// So the end of the touch itself presses the button it began on. The keyboard, the mouse and screen readers go on using the browser's click.
import { $ } from './core.js';

const BESIDE = 24, LIST = 10, AGAIN = 400, BOUNCE = 100, NEAR = 40;
let last = { at: -1e9, x: 0, y: 0, name: '' }, moved = -1e9;
addEventListener('scroll', () => { moved = performance.now(); }, { capture: true, passive: true });
const name = (b) => b.id || b.getAttribute('aria-label') || b.textContent, bare = (s) => s.replace(/[\d.,:–]+/g, '');
/** A list or a row of chips that can move under the finger; the map does so under the marks of the friends. */
function moves(b) {
  for (let e = b.parentElement; e && e.id !== 'ui'; e = e.parentElement) {
    if (e.id === 'map') return true;
    const s = getComputedStyle(e); if ((/auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1) || (/auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1)) return true;
  }
  return false;
}
/** Drawn anew under the finger: the one that stands there now and is the same. */
function alive(f) { if (f.b.isConnected) return f.b; const b = (f.b.id && $(f.b.id)) || document.elementFromPoint(f.x, f.y)?.closest('button'); return b && bare(name(b)) === bare(f.name) ? b : null; }
function press(f, at) {
  const b = alive(f); if (!b || b.disabled) return;
  last = { at, x: f.x, y: f.y, name: f.name };
  const a = document.activeElement; if (a !== b && a?.matches?.('input, textarea')) a.blur(); // as the browser's own tap does
  b.click();
}
const light = (b, on) => { if (!b) return; if (on) b.classList.add('down'); else setTimeout(() => b.classList.remove('down'), 140); }; // seen also when the touch was short, or the glove covers the button
addEventListener('touchstart', (e) => {
  const now = e.timeStamp, seen = performance.now(); // when the finger did it, not when the page came round to it; the two clocks can differ after the phone has slept, so they are never compared with each other
  for (const c of e.changedTouches || []) {
    const on = c.target, b = on.closest?.('button'); if (!on.closest || on.closest('#pocket')) continue; // the dark screen has its own way of holding
    // The second contact of one tap is not meant for what has just opened or closed under the finger.
    const again = Math.hypot(c.clientX - last.x, c.clientY - last.y) < NEAR ? now - last.at : 1e9, ghost = (again < AGAIN && (!b || name(b) !== last.name)) || again < BOUNCE;
    if (!ghost && (!b || b.disabled)) continue;
    const r = b?.getBoundingClientRect(), f = { b, name: b ? name(b) : '', x: c.clientX, y: c.clientY, at: now, seen, list: !!b && moves(b), still: seen - moved > 80, far: 0 }, stop = new AbortController(); if (!ghost) light(b, true);
    const mine = (x) => [...x.changedTouches].find((t) => t.identifier === c.identifier), slide = (x) => { const t = mine(x); if (t) f.far = Math.max(f.far, Math.hypot(t.clientX - f.x, t.clientY - f.y)); return t; }, over = () => { stop.abort(); light(b, false); };
    const up = (x) => {
      const t = slide(x); if (!t) return; over(); if (ghost) { if (x.cancelable) x.preventDefault(); return; }
      // Where the button stood when the finger came down: a warning that pushes it aside meanwhile changes nothing.
      const beside = t.clientX > r.left - BESIDE && t.clientX < r.right + BESIDE && t.clientY > r.top - BESIDE && t.clientY < r.bottom + BESIDE;
      if (f.list ? f.still && moved < f.seen && f.far <= LIST && (!on.closest('#map') || !x.touches.length) : beside) { if (x.cancelable) x.preventDefault(); press(f, x.timeStamp); }
    };
    const cancel = (x) => { if (!mine(x)) return; over(); if (!ghost && !f.list && f.far <= LIST && x.timeStamp - f.at > 500) press(f, x.timeStamp); }; // an iPhone ends a long touch by itself while the finger is still down
    // On the element itself: once it has left the page, its touch ends nowhere else.
    for (const [k, g] of [['touchmove', slide], ['touchend', up], ['touchcancel', cancel]]) on.addEventListener(k, g, { passive: k !== 'touchend', signal: stop.signal });
  }
}, { capture: true, passive: true });

/** After the keyboard, or on coming back, an iPhone can leave the page shifted: the buttons are then not where the finger meets them (WebKit bugs 329518 and 323322). */
function straight() { const v = window.visualViewport; if (!v || v.scale > 1.01 || document.activeElement?.matches?.('input, select, textarea')) return; if (window.scrollX || window.scrollY || v.offsetTop) window.scrollTo(0, 0); }
window.visualViewport?.addEventListener('resize', () => requestAnimationFrame(straight));
addEventListener('focusout', () => setTimeout(straight, 400));
document.addEventListener('visibilitychange', () => { if (document.hidden) { for (const b of document.querySelectorAll('.down')) b.classList.remove('down'); return; } straight(); setTimeout(straight, 1000); });
