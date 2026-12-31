// "Something is wrong here": a short form that becomes a normal message, sent by hand to whoever looks after the map. The link at its end shows the report on their map.
import { S, standalone, plainSign, pisteSign, kindIcon, itemName, itemSub, areaName, mine } from './core.js';
import { t, cap } from './i18n.js';
import { metres } from './net.js';
import { h, svg, dist } from './ui.js';
import { PAGES, open, close, redraw, isOpen, toast, btn, box, quiet, cells, group, row, seg, toggle, room } from './sheet.js';
import { WHAT, write, read, tail } from './report.js';
import { wayDone } from './day.js';
import { AREAS } from './tour.js';
import { onSnow } from './card.js';
import { app, showItem } from './pages.js';
import { pass, base, links, onMap } from './friends.js';

let form = null; // { of, what, right, more, here, way }
const kindOf = (i) => (i && WHAT[i.type] ? i.type : 'none'), choices = (i) => WHAT[kindOf(i) === 'poi' && !['hut', 'food', 'bar', 'tickets', 'pharmacy', 'doctor', 'clinic'].includes(i.kind) ? 'thing' : kindOf(i)], fresh = (i) => ({ of: i, what: null, right: null, more: '', here: null, way: null });
const metresOf = () => wayDone().reduce((s, l) => s + l.reduce((q, p, i) => (i ? q + Math.hypot((p[0] - l[i - 1][0]) * 76500, (p[1] - l[i - 1][1]) * 111195) : 0), 0), 0);
/** For what is not on the map, or drawn wrong, the place and the way done say more than words: offered as switched on. */
const wants = (what) => ['link', 'piste', 'lift', 'poi', 'line', 'join', 'place'].includes(what);
/** The place that the switch was drawn with goes out, also when the position is a minute old by the time the message is written. */
const place = () => { const p = mine(); if (p) form.at = [...p, S.pos.accuracy]; return form.at || null; };
const here = () => place() && (form.here ?? wants(form.what)), way = () => (wayDone().length ? form.way ?? (['link', 'piste', 'line', 'join'].includes(form.what) && (mine() || ended()) ? 1000 : 0) : 0);
/** Did the way end on a piste or at a lift? In the evening it may end at the door of the hotel: then it is not offered as switched on. */
const ended = () => { const l = wayDone(), p = l.length && l[l.length - 1][l[l.length - 1].length - 1]; return !!p && onSnow(S.net)(p); };

const round = (m) => (m % 1000 ? dist(m) : `${m / 1000} km`);
function message() {
  const i = form.of, k = kindOf(i), r = { what: form.what, k: k === 'none' ? undefined : k, name: i ? itemName(i) : undefined, area: i?.area, at: i?.p, right: form.what === 'colour' ? form.right : undefined, more: form.more, here: here() ? place() : undefined, way: way() ? tail(wayDone(), way()) : undefined, map: S.net.osm,
    route: form.what === 'route' && S.route ? `${itemName(S.routeFrom)} → ${S.route.tour ? t('sellaronda') : itemName(S.routeTo)}` : undefined };
  const lines = [`${t('reportT')}: ${i ? `${itemName(i)}${i.area && i.area !== 'other' ? ` (${areaName(i.area)})` : ''}, ` : ''}${t(`wr_${form.what}`).toLowerCase()}${r.right ? ` → ${t(`d${r.right}c`).toLowerCase()}` : ''}.`, r.route && `${r.route}.`, form.more.trim() && `${form.more.trim()}`, form.what === 'app' && `${navigator.userAgent}${standalone ? ' (Home Screen)' : ''}`];
  return `${lines.filter(Boolean).join('\n')}\n${base()}#r=${write(r)}`;
}
async function send(back) { if (await pass(message(), t('wrongT')) !== 'shared') return; form = null; if (back) back(); else close(); toast(t('wrongDone')); }
PAGES.wrong = (arg = {}) => {
  const i = arg.i || null; if (!form || form.of !== i) form = fresh(i);
  const pick = (w) => { form.what = w; form.right = null; redraw(); document.getElementById('wrongRight')?.scrollIntoView({ block: 'nearest' }); }, far = metresOf(), done = form.what && (form.what !== 'colour' || form.right);
  return { title: t('wrongT'), sub: i ? itemName(i) : t('wrongS'), back: arg.back || null, body: [
    h('ul', { class: 'cells', id: 'wrongWhat', role: 'group', 'aria-label': t('wrongWhat') }, choices(i).map((w) => h('li', {}, h('button', { class: 'item key', 'aria-pressed': String(form.what === w), 'data-what': w, onclick: () => pick(w) }, h('span', { class: 't' }, t(`wr_${w}`)), form.what === w && svg('check', 26))))),
    form.what === 'colour' && group(t('wrongRight'), seg('wrongRight', [1, 2, 3].map((d) => [d, t(`d${d}c`), pisteSign(d, '', 's')]), form.right, (d) => { form.right = d; redraw(); })),
    form.what && h('label', { class: 'find' }, svg('edit', 24), h('input', { type: 'text', id: 'wrongMore', value: form.more, placeholder: t('wrongMore'), 'aria-label': t('wrongMore'), maxlength: 300, enterkeyhint: 'done', onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); }, oninput: (e) => { form.more = e.target.value; } })),
    form.what && (place() || far > 60) && h('div', { class: 'cells' }, place() && toggle('wrongHere', here(), t('wrongHere'), t('wrongHereS'), (v) => { form.here = v; redraw(); }),
      far > 60 && toggle('wrongWay', way() > 0, t('wrongWay'), t('wrongWayS', { m: round(Math.min(far, way() || 1000)) }), (v) => { form.way = v ? 1000 : 0; redraw(); })),
    way() > 0 && far > 1300 && seg('wrongFar', [[1000, '1 km'], [3000, '3 km'], [1e6, t('wrongAll')]], way(), (v) => { form.way = v; redraw(); }),
    form.what && quiet(t('wrongTo'))],
  foot: done && btn('main', t('sendNow'), () => send(arg.back), 'send', { id: 'wrongSend' }) };
};
/** On the page of a lift, run or place, and in the menu. */
export const wrongRow = (i, back) => h('button', { class: 'mini', id: 'wrong', onclick: () => { form = null; open('wrong', { i, back }); } }, svg('mistake', 20), h('span', {}, t('wrongT')));

// ---------------------------------------------------------------- a report that came with a link
PAGES.report = ({ r }) => {
  // Many things share a name (every defibrillator is one), so of those the one at the place that was reported.
  const off = (i) => (r.at ? metres(...r.at.slice(0, 2), ...i.p) : 0), known = r.name && r.k ? S.index.filter((i) => i.type === r.k && i.area === r.area && itemName(i) === r.name).sort((p, q) => off(p) - off(q))[0] || null : null, sign = known ? kindIcon(known) : plainSign('mistake');
  return { title: t('reportT'), sub: known ? null : [r.name, AREAS.includes(r.area) && areaName(r.area)].filter(Boolean).join(', ') || null, part: true, body: [ // always headed as a report: anybody can write such a link
    h('div', { class: 'box' }, sign, h('div', {}, h('b', {}, `${t(`wr_${r.what}`)}${r.right ? ` → ${t(`d${r.right}c`).toLowerCase()}` : ''}`), r.more && h('span', { id: 'reportText' }, r.more), r.route && h('span', {}, r.route))),
    known && cells(row({ sign: sign.cloneNode(true), title: itemName(known), sub: itemSub(known), attrs: { id: 'reportItem' }, onclick: () => showItem(known, { back: () => open('report', { r }) }) })),
    (r.here || r.way.length > 0) && quiet(cap([r.here && t('reportHere', { c: `${r.here[1].toFixed(5)}, ${r.here[0].toFixed(5)}` }), r.way.length > 0 && t('reportWay')].filter(Boolean).join(', '))), !r.name && !r.more && !r.here && !r.way.length && box('', 'info', '', t('reportBare'))], after: (el, fresh) => { if (fresh) onMap(() => { if (isOpen('report')) mark(S.sheet.arg.r); }); } };
};
/** Its place and way on the map. Nothing that lies outside is flown to. */
function mark(r) {
  const inside = (p) => S.map.inArea(p), at = [r.here, r.at].find((p) => p && inside(p))?.slice(0, 2) || null, lines = r.way.filter((l) => l.every(inside)); S.map.setPicked(lines, at); if (!lines.length && !at) return;
  if (lines.length) S.map.fit([...lines.flat(), ...(at ? [at] : [])], room()); else S.map.fly(at, 15.5, room());
}
links.r = (x) => {
  const r = read(x); if (!r) return false; S.follow = false; open('report', { r }); app.changed();
  return true;
};
