// A hotel or hut as the finish of the day for its guests: the link that the house gives them, on paper as a QR code, and the page where the house makes it.
// The link holds the name and the place of the house and nothing about who opens it. What a guest chooses stays on that phone.
import { S, saved, ios, standalone, plainSign, itemName, homeItem, homePlaces, setHome, stale } from './core.js';
import { metres } from './net.js';
import { t } from './i18n.js';
import { h, svg } from './ui.js';
import { PAGES, open, close, redraw, isOpen, box, cells, row, btn, tile, toast, room } from './sheet.js';
import { app, takeMe, openSearch } from './pages.js';
import { links, base, pass, clean, onMap } from './friends.js';
import { startGps, needPosition } from './gps.js';

const LONG = 40, FAR = 15000;
/** "11.7606,46.5558,Hotel%20Example" as { n, p }; null: not a house near the pistes */
export function read(x) {
  const [lon, lat, ...rest] = x.split(','), p = [Number(lon || NaN), Number(lat || NaN)]; let n = ''; try { n = clean(decodeURIComponent(rest.join(',')), LONG); } catch { /* cut off by a messenger */ }
  return n && p.every(Number.isFinite) && Math.abs(p[1]) < 90 && S.net.lifts.some((l) => metres(...p, ...l.line[0]) < FAR) ? { n, p: p.map((c) => +c.toFixed(5)) } : null;
}
export const write = ({ n, p }) => `${base()}#h=${p.map((c) => +c.toFixed(5)).join(',')},${encodeURIComponent(n)}`;
const village = (p) => { let best = null, m = Infinity; for (const { i } of homePlaces()) { const d = metres(...p, ...i.p); if (d < m) { m = d; best = i; } } return m < 6000 ? itemName(best) : ''; };
const mine = (x) => { const i = homeItem(); return i?.id === 'house' && i.name === x.n && metres(...i.p, ...x.p) < 30; };

links.h = (x) => {
  const house = read(x); if (!house) { toast(t('houseBad'), 7000); return true; }
  if (ios && standalone) { const been = saved.get('house') === house.n; saved.set('house', house.n); if (been) return false; } // the app on the Home Screen begins with the link every time: it asks once
  else if (mine(house) && performance.getEntriesByType('navigation')[0]?.type === 'reload') return false; // the page was only loaded again
  open('house', { house }); S.follow = false; app.changed(); onMap(() => { if (!isOpen('house', 'install')) return; S.map.setPicked(null, house.p); S.map.fly(house.p, 14, room()); }); return true;
};
/** An iPhone keeps what Safari knows apart from the app on the Home Screen. Without the manifest it begins there with the address it was put there from, and so with the house. */
function carry(house) { if (!ios || standalone) return; document.querySelector('link[rel=manifest]')?.remove(); history.replaceState(history.state, '', write(house)); }
PAGES.house = ({ house, back = null } = {}) => {
  const on = mine(house), place = village(house.p), set = () => { setHome({ house }); carry(house); app.changed(); app.homeChanged(); if (ios && !standalone) open('install', { house: 1 }); else { close(); toast(t('houseSet', { n: house.n }), 6000); } };
  return { title: house.n, sub: place, part: true, back, body: [
    on ? box('good', 'home', t('houseIs')) : box('', 'home', t('houseAsk'), t('homeHint')),
    on ? h('div', { class: 'tiles' }, tile(t('toHere'), () => takeMe(homeItem()), 'go', { id: 'goHere' }), tile(t('homeUnset'), () => { setHome(null); app.changed(); app.homeChanged(); redraw(); }, 'close', { id: 'houseNo' })) : null],
  foot: !on && btn('main', t('houseYes'), set, 'check', { id: 'houseYes' }) };
};

// ---------------------------------------------------------------- for the house: its link and its sign
let form = { n: '', p: null, at: '' }, sign = null; // sign: { key, url, file }
const FOOT = () => (location.host + location.pathname).replace(/\/(index\.html)?$/, '');
async function here() { if (!S.pos || stale()) { startGps(); toast(t('waitGps'), 16000); await needPosition(); } if (!S.pos) { toast(t('gpsFail'), 6000); return; } form.p = [S.pos.lon, S.pos.lat].map((c) => +c.toFixed(5)); form.at = t('myPos'); toast(t('houseGot', { m: Math.round(S.pos.accuracy) }), 5000); open('houses'); }
const where = () => openSearch({ title: t('houseWhere'), home: true, first: ['hut', 'food', 'bar', 'town'], back: () => open('houses'), rows: () => [row({ sign: plainSign('locate'), title: t('houseHere'), sub: t('houseHereS'), more: false, attrs: { id: 'houseHere' }, onclick: here })],
  choose: (i) => { form.p = i.p.map((c) => +c.toFixed(5)); form.at = itemName(i); if (!form.n && !['town', 'hamlet', 'lift'].includes(i.kind)) form.n = clean(itemName(i), LONG); open('houses'); } });
async function make(link, n, key) {
  const { qr } = await import('./qr.js'), { paintSign } = await import('./sign.js'), code = qr(link), c = document.createElement('canvas'); paintSign(c, { name: n, code, app: t('app'), foot: FOOT() });
  c.toBlob((b) => { c.width = c.height = 0; if (sign) URL.revokeObjectURL(sign.url); sign = b && { key, url: URL.createObjectURL(b), file: new File([b], 'ski-home.png', { type: 'image/png' }) }; redraw('houses'); }, 'image/png');
}
const canShare = () => { try { return !!navigator.canShare?.({ files: [new File(['x'], 'x.png', { type: 'image/png' })] }); } catch { return false; } };
async function give() { if (!sign) return; if (canShare()) { try { await navigator.share({ files: [sign.file] }); } catch { /* given up, or tapped twice */ } return; } h('a', { href: sign.url, download: sign.file.name }).click(); }
let due = 0;
PAGES.houses = () => {
  const n = clean(form.n, LONG), link = n && form.p && write({ n, p: form.p }), key = link || '', ready = !!link && sign?.key === key; if (link && !ready) { clearTimeout(due); due = setTimeout(() => make(link, n, key).catch(() => toast(t('loadFail'), 7000)), 350); }
  const name = h('label', { class: 'find' }, svg('home', 24), h('input', { type: 'text', id: 'houseName', value: form.n, maxlength: LONG, 'aria-label': t('houseName'), placeholder: t('houseName'), autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); }, oninput: (e) => { form.n = e.target.value; }, onchange: () => redraw('houses') }));
  return { title: t('housesT'), sub: t('housesS'), back: () => open('about', { menu: true }), body: [name, cells(row({ sign: plainSign('pin'), title: form.p ? form.at : t('houseWhere'), sub: form.p ? `${form.p[1].toFixed(5)}, ${form.p[0].toFixed(5)}` : null, attrs: { id: 'houseWhere' }, onclick: where })),
    link && (ready ? h('img', { id: 'houseSign', class: 'cardpic paper', src: sign.url, width: 1240, height: 1748, alt: `${t('houseCode')}: ${link}` }) : h('div', { class: 'cardpic paper wait' }, svg('photo', 40))),
    link && btn('', t('houseSend'), () => pass(link, t('housesT')), 'send', { id: 'houseSend' })],
  foot: ready && btn('main', t(canShare() ? 'shareIt' : 'cardSave'), give, canShare() ? 'share' : 'save', { id: 'houseGo' }) };
};
