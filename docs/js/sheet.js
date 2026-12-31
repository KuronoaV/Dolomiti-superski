// One sheet of glass at a time: part of the screen for a place or a route, nearly all of it for lists and forms.
import { S, $, ios } from './core.js';
import { t } from './i18n.js';
import { h, svg, holding, after } from './ui.js';

/** Pages: name -> (arg) => { title, sub, part, body, foot, close, after } */
export const PAGES = {};
export const events = { change() {} };
let drawn = null, opener = null, keys = false, coming = false;
const left = new Map(); // page -> where its list and its rows of chips stood when another page was opened: back leads there again
/** On the way back to a page that was open before. */
export const back = () => coming;

for (const e of ['keydown', 'pointerdown']) addEventListener(e, () => { keys = e === 'keydown'; }, true);
/** For screen readers: the focus follows into a page, through its changes and back to the button that opened it. The ring is drawn for a keyboard only. */
function aim(el) { if (!el) return; if (!keys) { el.classList.add('aim'); el.addEventListener('blur', () => el.classList.remove('aim'), { once: true }); } el.focus({ preventScroll: true }); }
/** A page exchanged under the finger stops the scrolling and loses the tap: news from outside waits until the finger is off and the list stands still. */
let finger = 0, still = 0, later = false;
for (const e of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) addEventListener(e, touching, { capture: true, passive: true });
function touching(x) {
  finger = x.touches.length ? Date.now() : 0; still = Date.now();
  if (x.type === 'touchstart') for (const e of ['touchend', 'touchcancel']) x.target.addEventListener(e, touching, { once: true, passive: true }); // on the element itself: once it has left the page its touch ends nowhere else
}
for (const e of ['pointerdown', 'pointerup', 'pointercancel']) addEventListener(e, (x) => { if (x.pointerType !== 'touch') finger = e === 'pointerdown' ? Date.now() : 0; }, true); // a mouse or a pen
/** The button under the finger is gone: its end of the touch does not reach the page any more. */
export const letGo = () => { finger = 0; };
addEventListener('scroll', () => { still = Date.now(); }, { capture: true, passive: true });
const busy = () => (finger && Date.now() - finger < 8000) || Date.now() - still < 350;
function settle() { if (busy()) { setTimeout(settle, 200); return; } later = false; redraw(S.sheet?.name); }
const typing = (a) => a?.tagName === 'INPUT' && /^(search|text|time)$/.test(a.type);
const tapped = () => (window.event?.type === 'click' && window.event.target.closest?.('button')) || document.activeElement;
/** Said once by a screen reader: only what is added to a region that is already there is read reliably. */
export const announce = (text) => { const el = h('div', {}, text); $('live')?.append(el); setTimeout(() => el.remove(), 8000); };

export function open(name, arg) { if (!S.sheet) { opener = tapped()?.id || null; left.clear(); } else keepPlace(); S.sheet = { name, arg, big: false }; draw(true); trail(); events.change(); }
/** Android's back button and gesture close the open page first and never end the guidance by accident. Not on iPhones: something to go back to would switch on the swipe from the screen's edge, over the map. */
export function trail() { if (!ios && (S.sheet || S.nav) && history.state !== 'in') history.pushState('in', ''); }
addEventListener('popstate', () => { ($('btnBack') || $('btnClose'))?.click(); trail(); });
export function close() {
  if (!S.sheet) return;
  S.sheet = null; drawn = null; $('sheet')?.remove(); delete document.documentElement.dataset.sheet;
  S.map?.setPicked(null); document.activeElement?.blur?.(); setDock(); events.change();
  const back = opener && $(opener); opener = null; aim(back);
}
export const isOpen = (...names) => !!S.sheet && names.includes(S.sheet.name);
/** With names: news from outside (status, position). It waits while somebody types: a new field would close the keyboard in the middle of a word. */
export function redraw(...names) {
  if (!S.sheet || (names.length && !names.includes(S.sheet.name))) return;
  // The answer to a tap itself does not wait.
  if (names.length && window.event?.type !== 'click' && busy()) { if (!later) { later = true; setTimeout(settle, 200); } return; }
  const a = document.activeElement;
  if (!names.length || !typing(a) || !$('sheet')?.contains(a)) { draw(false); return; }
  if (!a.dataset.wait) { a.dataset.wait = 1; a.addEventListener('blur', () => setTimeout(() => { delete a.dataset.wait; redraw(S.sheet?.name); }, 400), { once: true }); } // after the tap that ended the typing
}

function keepPlace() { const el = $('sheet'); if (el && drawn === S.sheet.name) left.set(drawn, { top: el.querySelector('.body').scrollTop, chips: [...el.querySelectorAll('.chips, .wxhours')].map((c) => c.scrollLeft) }); }
/** Back, one page: what it shows stands where it stood. */
const returns = (go) => () => { coming = true; try { go(); } finally { coming = false; } };

/** The first row that is seen: when news changes what stands above it, it stays where it is, under the finger that is on its way. */
const rowName = (b) => b.querySelector('b')?.textContent || b.id || (b.tagName === 'A' ? b.textContent : '');
function firstRow(body) { if (!body?.scrollTop) return null; const y = body.getBoundingClientRect().top, l = [...body.querySelectorAll('button, a')], b = l.find((x) => x.getBoundingClientRect().top >= y && rowName(x)); return b && { name: rowName(b), nth: l.filter((x) => rowName(x) === rowName(b)).indexOf(b), top: b.getBoundingClientRect().top }; }
function draw(fresh) {
  if (!S.sheet) return;
  const { name, arg } = S.sheet, page = S.net || ['sos', 'intro', 'install', 'message'].includes(name) ? PAGES[name](arg) : { title: t('loading'), body: [] }, old = $('sheet'), same = !fresh && old && drawn === name;
  const was = fresh && coming && left.get(name), top = same ? old.querySelector('.body').scrollTop : was?.top || 0, chips = same ? [...old.querySelectorAll('.chips, .wxhours')].map((c) => c.scrollLeft) : was?.chips || [];
  const part = page.part && !S.sheet.big, done = page.close || close, kept = same ? [tapped(), document.activeElement].find((x) => old.contains(x) && x.matches('button, a, #sheetTitle')) : null;
  const head = h('header', {}, page.back && h('button', { class: 'round', id: 'btnBack', 'aria-label': t('back'), onclick: returns(page.back) }, svg('prev', 28)),
    h('h2', { id: 'sheetTitle', tabindex: '-1', class: String(page.title).length > 44 || /[^\s-]{13}/.test(String(page.title)) ? 'long' : null }, page.title, page.sub && h('small', {}, page.sub)), h('button', { class: 'round', id: 'btnClose', 'aria-label': t('close'), onclick: done }, svg('close', 26)));
  const el = h('section', { id: 'sheet', class: `glass sheet ${part ? 'part' : 'tall'}${same || old ? ' still' : ''}`, role: 'dialog', 'aria-labelledby': 'sheetTitle' }, head, h('div', { class: 'body' }, page.body), page.foot && h('footer', {}, page.foot));
  drag(head, el, { grow: page.part ? () => { S.sheet.big = true; draw(false); } : null, shrink: page.part && S.sheet.big ? () => { S.sheet.big = false; draw(false); } : done });
  // The keyboard covers the end of a list: it goes away with its own key and as soon as the list is moved.
  const away = () => { const a = document.activeElement; if (typing(a)) a.blur(); };
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter') away(); }); el.querySelector('.body').addEventListener('touchmove', away, { passive: true });
  const seen = same ? firstRow(old.querySelector('.body')) : null;
  const like = (r) => [...r.querySelectorAll(kept.tagName)].filter((x) => (kept.id ? x.id === kept.id : x.textContent === kept.textContent)), nth = kept ? like(old).indexOf(kept) : -1;
  if (old) old.replaceWith(el); else $('ui').append(el);
  if (top) { const b = el.querySelector('.body'); b.scrollTop = top; const now = seen && [...b.querySelectorAll('button, a')].filter((x) => rowName(x) === seen.name)[seen.nth]; if (now) b.scrollTop += now.getBoundingClientRect().top - seen.top; }
  el.querySelectorAll('.chips, .wxhours').forEach((c, i) => { if (chips[i]) c.scrollLeft = chips[i]; });
  document.documentElement.dataset.sheet = part ? 'part' : 'tall'; drawn = name; setDock();
  if (fresh) aim(el.querySelector('#sheetTitle')); else if (nth >= 0) aim(like(el)[nth]);
  if (page.after) page.after(el, fresh);
}

/** The header is the handle: down closes, up enlarges. */
function drag(head, el, { grow, shrink }) {
  let y0 = null, dy = 0;
  head.addEventListener('pointerdown', (e) => { if (e.target.closest('button') || e.button) return; y0 = e.clientY; dy = 0; el.classList.add('still'); head.setPointerCapture(e.pointerId); });
  head.addEventListener('pointermove', (e) => { if (y0 === null) return; dy = e.clientY - y0; el.style.transform = `translateY(${dy < 0 ? dy / (grow ? 3 : 8) : dy}px)`; });
  const end = () => { if (y0 === null) return; y0 = null; el.style.transform = ''; if (dy > 70) shrink(); else if (dy < -34 && grow) grow(); };
  head.addEventListener('pointerup', end); head.addEventListener('pointercancel', () => { y0 = null; el.style.transform = ''; });
}

/** Brings a row of a long page into view, `above` pixels below the top. */
export function showRow(el, row, above = 0) { const b = el.querySelector('.body'); if (row) b.scrollTop += row.getBoundingClientRect().top - b.getBoundingClientRect().top - above; }

let docking = 0;
/** Buttons at the side stand above whatever is at the bottom of the screen. */
after.filled = () => requestAnimationFrame(setDock);
export function setDock() {
  if (holding()) { clearTimeout(docking); docking = setTimeout(setDock, 120); return; } // no button moves away under a finger
  const el = S.sheet ? $('sheet') : $('navbar') || $('dock'), root = document.documentElement;
  if (el) place();
  if (!el || (S.sheet && root.dataset.sheet === 'tall')) return;
  // A passing message moves no button.
  const low = sideways(), at = (id) => { const e = $(id), b = e?.getBoundingClientRect(), msg = $('toast'); return b && b.height ? b.top + e.scrollHeight - (msg && e.contains(msg) ? msg.offsetHeight + 8 : 0) : 0; }, set = (k, on) => root.toggleAttribute(`data-${k}`, on);
  // Half a sheet ends below a warning, but always keeps two fifths of the height; while it slides in, it counts where it will stand.
  if (S.sheet) { el.style.maxHeight = ''; const most = low ? Infinity : Math.max(innerHeight * 0.4, innerHeight - 16 - (at('nav') || at('top'))); if (el.offsetHeight > most) el.style.maxHeight = `${Math.round(most)}px`; }
  const upper = S.sheet ? innerHeight - 8 - el.offsetHeight : el.getBoundingClientRect().top;
  const high = `${Math.round(innerHeight - upper)}px`; root.style.setProperty('--dock', low ? '0px' : high); if (!S.sheet) root.style.setProperty('--low', high);
  // Warnings are never covered: with little height left the buttons over the map give way, most useful last, then all but a warning's first sentence.
  const free = () => (low ? innerHeight : upper) - (low ? Math.max(at('navWarn'), at('notes')) : at('nav') || at('top'));
  set('least', false); set('short', false); set('tiny', false); set('tight', false); set('crowd', false);
  set('tight', free() < 220); set('short', !S.sheet && free() < 156); set('tiny', !S.sheet && free() < 82); set('least', !S.sheet && free() < 6); set('crowd', !!S.sheet && !low && free() < 76);
  // The guidance scrolls only when it has no room: a box that scrolls cuts the shadows off at its edges.
  const nav = $('nav'), last = $('navWarn'); if (nav) nav.classList.toggle('long', last.offsetTop + last.offsetHeight > nav.clientHeight + 1);
  S.map?.names();
}
const sideways = () => innerWidth >= 640 && innerHeight <= 540;
/** What the controls cover on each side of the map, so that routes and places are drawn where they can be seen. */
export function room() {
  const at = (id) => { const e = $(id), r = e && e.getBoundingClientRect(); return r && r.width && r.height ? r : null; };
  const sheet = $('sheet'), card = at('nav') || at('top'), low = at('navbar') || at('dock');
  if (sideways()) return { top: Math.max(26, (at('notes')?.bottom || 0) + 12, (at('navWarn')?.bottom || 0) + 26), bottom: 26, left: Math.max(sheet ? sheet.offsetWidth : 0, card ? card.width : 0) + 28, right: 90 };
  return { top: (card ? card.bottom : 0) + 26, bottom: (sheet ? sheet.offsetHeight + 8 : low ? innerHeight - low.top : 0) + 24, left: 34, right: 92 };
}
addEventListener('resize', () => setDock());

// ---------------------------------------------------------------- parts used on many pages
export const btn = (cls, label, onclick, icon, attrs) => h('button', { class: `btn ${cls}`, onclick, ...attrs }, icon && svg(icon, 26), h('span', {}, label));
export const link = (href, label, icon = 'out', attrs) => h('a', { class: 'btn', href, target: '_blank', rel: 'noopener noreferrer', ...attrs }, svg(icon, 24), h('span', {}, label));
/** A page outside the app, as a row of a list: what it is, and where it leads. */
export const linkRow = (href, title, sub, attrs) => h('a', { class: 'item', href, target: '_blank', rel: 'noopener noreferrer', ...attrs }, h('span', { class: 't' }, h('b', {}, title), sub && h('small', {}, sub)), svg('out', 22));
export const tile = (label, onclick, icon, attrs) => h('button', { class: 'tile', onclick, ...attrs }, svg(icon, 27), h('span', {}, label));
export const linkTile = (href, label, icon, attrs) => h('a', { class: 'tile', href, target: '_blank', rel: 'noopener noreferrer', ...attrs }, svg(icon, 27), h('span', {}, label));
/** kind: good, caution, late or '' */
export const box = (kind, icon, head, text, attrs) => h('div', { class: `box ${kind}`, role: kind === 'late' ? 'alert' : null, ...attrs }, icon && svg(icon, 26), h('div', {}, head && h('b', {}, head), text && h('span', {}, text)));
/** While somebody types, the field stands at the top and the hits right below it: further down they would lie under the keyboard. */
export const rise = (input) => { const b = input.closest('.body'); if (b) b.scrollTop += input.parentElement.getBoundingClientRect().top - b.getBoundingClientRect().top - 4; };
export const quiet = (...text) => h('p', { class: 'box quiet' }, h('span', {}, text));
export const head = (text) => h('h3', { class: 'h' }, text);
export const cells = (...rows) => h('ul', { class: 'cells' }, rows.flat(3).filter(Boolean).map((r) => (r.tagName === 'LI' ? r : h('li', {}, r))));
export const row = ({ sign, title, sub, right, rightSub, onclick, attrs, more = true, cls = '' }) => h('button', { class: `item ${cls}`, onclick, ...attrs }, sign, h('span', { class: 't' }, h('b', {}, title), sub && h('small', {}, sub)), (right || rightSub) && h('span', { class: 'r' }, right, rightSub && h('small', {}, rightSub)), more && svg('next', 22));
export const facts = (list) => h('dl', { class: 'facts' }, list.filter((x) => x && x[1]).map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, String(v).length < 13 ? String(v).replace(/ /g, '\u00a0') : v)))); // a number and its unit stay together
export const group = (label, ...kids) => h('div', { class: 'group', role: 'group', 'aria-label': label }, h('span', { class: 'lab', 'aria-hidden': 'true' }, label), kids);
export const seg = (id, options, now, pick, cls = '') => h('div', { class: `seg ${cls}`, id, role: 'group' }, options.map(([value, label, extra]) => h('button', { 'aria-pressed': String(now === value), 'data-value': value, onclick: () => pick(value) }, extra, h('span', {}, label))));
export const toggle = (id, on, label, sub, pick) => h('button', { class: 'switch', id, role: 'switch', 'aria-checked': String(!!on), onclick: () => pick(!on) }, h('span', { class: 't' }, label, sub && h('small', {}, sub)), h('i', {}));
export const chipRow = (id, options, now, pick) => h('div', { class: 'chips', id, role: 'group' }, options.map(([value, label, icon]) => h('button', { 'aria-pressed': String(Array.isArray(now) ? now.includes(value) : now === value), 'data-value': value, onclick: () => pick(value) }, icon && svg(icon, 22), label)));

/** A passing message stands below the guidance card or the search bar and the warnings, and moves with them: never on top of what has to be read. */
function place(fresh) {
  const el = $('toast'); if (!el) return;
  const low = sideways(), over = document.documentElement.dataset.sheet === 'tall' && (fresh || el.parentElement === $('ui')), foot = $('sheet')?.querySelector('footer'), home = low || over ? $('ui') : $('nav') || $('top');
  if (el.parentElement !== home) home.append(el);
  el.removeAttribute('style');
  if (low) { // between the card and the bar on the left; if there is no room, on the right below the warnings
    const box = (e) => e?.getBoundingClientRect(), bar = box($('navbar') || $('dock')), card = box($('navCard') || $('bar')), under = Math.max(2, ...[...document.querySelectorAll('#navWarn > *, #notes > *')].map((e) => box(e).bottom));
    el.style.maxWidth = 'min(430px, 52vw)';
    Object.assign(el.style, !S.sheet && bar.top - card.bottom > el.offsetHeight + 16 ? { left: `${bar.left}px`, right: 'auto', bottom: `${innerHeight - bar.top + 8}px` } : { left: `${room().left - 8}px`, right: '90px', top: `${under + 8}px`, maxWidth: '' });
  } else if (over) el.style.bottom = foot ? `${innerHeight - foot.getBoundingClientRect().top + 8}px` : 'calc(var(--b) + 24px)'; // never on top of the page's main button
}
export function toast(msg, ms = 5000) {
  $('toast')?.remove();
  const el = h('div', { id: 'toast', class: 'glass' }, msg); $('top').append(el); place(true);
  announce(msg); clearTimeout(toast.timer); toast.timer = setTimeout(() => el.remove(), ms);
}
