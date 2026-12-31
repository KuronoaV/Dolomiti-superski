// A hotel or hut as the finish of the day for its guests: the link that the house gives them, on paper as a QR code, and the page where the house makes it.
// The link holds the name and the place of the house and nothing about who opens it. What a guest chooses stays on that phone.
import { S, $, saved, ios, standalone, plainSign, itemName, homeItem, houseItem, houseOf, lies, setHome, stale } from './core.js';
import { metres } from './net.js';
import { reachable } from './tour.js';
import { t } from './i18n.js';
import { h, svg } from './ui.js';
import { PAGES, open, close, redraw, isOpen, box, cells, row, btn, tile, toast, room } from './sheet.js';
import { app, offline, takeMe, openSearch } from './pages.js';
import { links, base, pass, clean, onMap } from './friends.js';
import { startGps, needPosition } from './gps.js';

const LONG = 40; // letters in a name
const packed = (n) => `~${btoa(String.fromCharCode(...new TextEncoder().encode(n))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`, unpacked = (x) => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(x.slice(1).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
const reached = (p) => reachable(S.net, S.adj, { type: 'spot', kind: 'house', id: 'house', p, ...lies(p) });
/** "11.7606,46.5558,Hotel%20Example" as { n, p }; null: not a house that one gets to from the pistes */
export function read(x) {
  const [lon, lat, ...rest] = x.split(','), p = [Number(lon || NaN), Number(lat || NaN)], name = rest.join(','); let n = ''; try { n = clean(name.startsWith('~') ? unpacked(name) : decodeURIComponent(name), LONG); } catch { /* cut off by a messenger */ }
  return n && p.every(Number.isFinite) && Math.abs(p[0]) < 180 && Math.abs(p[1]) < 90 && reached(p) ? { n, p: p.map((c) => +c.toFixed(5)) } : null;
}
/** Other alphabets take six signs a letter in a link: packed they still fit the code. */
export const write = ({ n, p }) => { const a = encodeURIComponent(n), b = packed(n); return `${base()}#h=${p.map((c) => +c.toFixed(5)).join(',')},${a.length > 90 && b.length < a.length ? b : a}`; };
const village = (p) => { let best = null, m = 4000; for (const i of S.index) if (i.kind === 'town') { const d = metres(...p, ...i.p); if (d < m) { m = d; best = i; } } return best ? itemName(best) : ''; };
const same = (a, b) => !!a && !!b && a.n === b.n && metres(...a.p, ...b.p) < 30, mine = (x) => { const i = homeItem(); return i?.id === 'house' && same({ n: i.name, p: i.p }, x); };
/** Known to this phone from now on. seen: the question was answered, or closed. */
function know(house, seen) { if (!same(saved.get('house'), house) && saved.get('dest')?.type === 'spot') { S.resume = null; saved.set('dest', null); } saved.set('house', { n: house.n, p: house.p, ...(seen && { seen: 1 }) }); }

let starting = true;
links.h = (x) => {
  const house = read(x), again = starting && ['reload', 'back_forward'].includes(performance.getEntriesByType('navigation')[0]?.type); if (!house) { toast(t('houseBad'), 7000); return true; }
  const known = saved.get('house'), been = same(known, house); if (starting && been && (known.seen || mine(house)) && ((ios && standalone) || again)) return false; // the app on the Home Screen begins with the link every time, and a page can be loaded again: it asks once
  know(house, been && known.seen); open('house', { house }); S.follow = false; app.changed(); onMap(() => { if (!isOpen('house', 'install')) return; S.map.setPicked(null, house.p); S.map.fly(house.p, 14, room()); }); return true;
};
let manifest = null;
/**
 * An iPhone keeps what Safari knows apart from the app on the Home Screen. Without the manifest that begins with the address it was put there from: with the house in it as long as the day ends there. An address somebody typed for themselves is not put into the link.
 * Called when the app has started, and whenever the finish of the day changes.
 */
export function carry() {
  starting = false; if (!ios || standalone) return; const i = homeItem(), link = document.querySelector('link[rel=manifest]');
  if (i?.id === 'house' && !S.home.own) { if (link) { manifest = link; link.remove(); } history.replaceState(history.state, '', write({ n: i.name, p: i.p })); } else if (manifest) { document.head.append(manifest); manifest = null; history.replaceState(history.state, '', base()); }
}
PAGES.house = ({ house, back = null } = {}) => {
  const on = mine(house), place = village(house.p), done = () => { know(house, true); close(); }, set = () => { know(house, true); setHome(houseOf(house)); app.changed(); app.homeChanged(); if (ios && !standalone) { offline.offer = false; open('install', { house: 1 }); } else { close(); toast(t('houseSet', { n: house.n }), 6000); } };
  return { title: house.n, sub: place, part: true, back, close: done, body: [
    on ? box('good', 'home', t('houseIs')) : box('', 'home', t('houseAsk'), t('homeHint')),
    on ? h('div', { class: 'tiles' }, tile(t('toHere'), () => takeMe(homeItem()), 'go', { id: 'goHere' }), tile(t('homeUnset'), () => { setHome(null); app.changed(); app.homeChanged(); redraw(); }, 'close', { id: 'houseNo' })) : null],
  foot: !on && btn('main', t('houseYes'), set, 'check', { id: 'houseYes' }) };
};
/** The house in a list of places: as the finish of the day, or found by its name. */
export const houseRow = (onclick, attrs) => { const i = houseItem(); return i && row({ sign: plainSign('home'), title: i.name, sub: homeItem() === i ? t('houseIs') : village(i.p), more: false, right: homeItem() === i && attrs ? svg('check', 26) : null, onclick: () => onclick(i), attrs: { id: 'homeHouse', ...attrs } }); };

// ---------------------------------------------------------------- for the house: its link and its sign
let form = { n: '', p: null, at: '', ok: false }, sign = null, cameFrom = { menu: true }; // ok: one gets there from the pistes; sign: { key, url, file }
const FOOT = () => (location.host + location.pathname).replace(/\/(index\.html)?$/, '');
function put(p, at) { form.p = p.map((c) => +c.toFixed(5)); form.at = at; form.ok = reached(form.p); }
/** Where the phone is, and only a fresh position: an old one would make the sign of another place. */
async function here() {
  const page = S.sheet, still = () => S.sheet === page; if (!S.pos || stale()) { startGps(); toast(t('waitGps'), 16000); await needPosition(); $('toast')?.remove(); }
  if (!S.pos || stale()) { if (still()) toast(t('gpsFail'), 6000); return; } if (!still()) return; // whoever has gone on meanwhile is not pulled back
  put([S.pos.lon, S.pos.lat], t('myPos')); toast(t('houseGot', { m: Math.round(S.pos.accuracy) }), 5000); open('houses');
}
/** Of a name in several languages one that fits, and never cut in the middle of a word. */
const called = (s) => clean([s, ...s.split(/ [-/–] /)].find((x) => x.trim() && x.length <= LONG) || s.slice(0, LONG + 1).replace(/\s+\S*$/, ''), LONG);
const where = () => openSearch({ title: t('houseWhere'), home: true, first: ['hut', 'food', 'bar', 'town'], back: () => open('houses'), rows: () => [row({ sign: plainSign('locate'), title: t('houseHere'), sub: t('houseHereS'), more: false, attrs: { id: 'houseHere' }, onclick: here })],
  choose: (i) => { put(i.p, itemName(i)); if (!form.n && !['town', 'hamlet', 'lift'].includes(i.kind) && (i.kind !== 'house' || i.hotel)) form.n = called(itemName(i)); open('houses'); } });
async function make(link, n, key) {
  const { qr } = await import('./qr.js'), { paintSign } = await import('./sign.js'), code = qr(link), c = document.createElement('canvas'); if (!code) { toast(t('houseLong'), 7000); return; } paintSign(c, { name: n, code, app: t('app'), foot: FOOT() });
  c.toBlob((b) => { c.width = c.height = 0; if (sign) URL.revokeObjectURL(sign.url); sign = b && { key, url: URL.createObjectURL(b), file: new File([b], 'ski-home.png', { type: 'image/png' }) }; redraw('houses'); }, 'image/png');
}
const canShare = () => { try { return !!navigator.canShare?.({ files: [new File(['x'], 'x.png', { type: 'image/png' })] }); } catch { return false; } };
async function give() { if (!sign) return; if (canShare()) { try { await navigator.share({ files: [sign.file] }); } catch { /* given up, or tapped twice */ } return; } h('a', { href: sign.url, download: sign.file.name }).click(); }
let due = 0;
PAGES.houses = (arg = {}) => {
  if (arg.from) cameFrom = arg.from; const n = clean(form.n, LONG), link = n && form.p && form.ok && write({ n, p: form.p }), key = link || '', ready = !!link && sign?.key === key; if (link && !ready) { clearTimeout(due); due = setTimeout(() => make(link, n, key).catch(() => toast(t('notLoaded'), 7000)), 350); }
  const name = h('label', { class: 'find' }, svg('home', 24), h('input', { type: 'text', id: 'houseName', value: form.n, maxlength: LONG, 'aria-label': t('houseName'), placeholder: t('houseName'), autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); }, oninput: (e) => { form.n = e.target.value; }, onchange: () => redraw('houses') }));
  return { title: t('housesT'), sub: t('housesS'), back: () => open('about', cameFrom), body: [name, cells(row({ sign: plainSign('pin'), title: form.p ? form.at : t('houseWhere'), sub: form.p ? `${form.p[1].toFixed(5)}, ${form.p[0].toFixed(5)}` : null, attrs: { id: 'houseWhere' }, onclick: where })), form.p && !form.ok && box('caution', 'warn', '', t('houseFar'), { id: 'houseFar' }),
    link && (ready ? h('img', { id: 'houseSign', class: 'cardpic paper', src: sign.url, width: 1240, height: 1748, alt: `${t('houseCode')}: ${link}` }) : h('div', { class: 'cardpic paper wait' }, svg('photo', 40))),
    link && btn('', t('houseSend'), () => pass(link, t('housesT')), 'send', { id: 'houseSend' })],
  foot: ready && btn('main', t(canShare() ? 'shareIt' : 'cardSave'), give, canShare() ? 'share' : 'save', { id: 'houseGo' }) };
};
