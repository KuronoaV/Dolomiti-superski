// Where ski passes are sold next to the lifts: opening hours, what is sold, and the nearest ones. What is not published is said to be unknown.
import { S, placeName, areaShort, stale, kindIcon, homeItem, today, niceDate, rome, hm, nextDay } from './core.js';
import { metres } from './net.js';
import { openNow, openSpans } from './time.js';
import { t, cap } from './i18n.js';
import { fold } from './search.js';
import { h, dist } from './ui.js';
import { PAGES, open, row, box, cells, quiet, btn, linkRow } from './sheet.js';
import { showItem } from './pages.js';

const SHOP = 'https://shop.dolomitisuperski.com/';
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const always = (s) => s.length === 1 && s[0][0] === 0 && s[0][1] >= 1439;
const spans = (s) => (!s.length ? t('shutDay') : always(s) ? t('dayNight') : s.map(([a, b]) => `${hm(a)}–\u2060${hm(b)}`).join(', '));
/** Open now? In words, or null when no hours are published. */
export function officeState(o) {
  const now = rome(), rows = o.o.h, x = openNow(rows, now.date, now.min); if (!x) return null;
  if (x.open) return { open: true, text: always(openSpans(rows, now.date)) ? t('dayNight') : t('openTill', { t: hm(x.until) }) };
  const n = x.next, day = n && (n.date === now.date ? t('today') : n.date === nextDay(now.date) ? t('tomorrow') : niceDate(n.date)).toLowerCase();
  return { open: false, text: t('shutNow'), next: n ? t('opensAt', { d: day, t: hm(n.min) }) : t('opensNot') };
}
/** What kind of place it is, unless its name says so already, and the area. */
export const officeSub = (o) => { const kind = t(`tk_${o.o.t}`), first = fold(kind).split(' ')[0]; return cap([fold(placeName(o)).startsWith(first) ? '' : kind, areaShort(o.a)].filter(Boolean).join(', ')); };
/** What the card of a sales point shows. */
export function officeDetails(o) {
  const st = officeState(o), d = today(), notes = [st && t('officeHoliday'), o.o.q && t('officeOnce'), o.o.at && t('officeAt')].filter(Boolean).join(' '), line = (day) => h('div', { class: 'pad' }, h('span', { class: 'mute' }, `${t(day === d ? 'today' : 'tomorrow')}: `), spans(openSpans(o.o.h, day)));
  return [st ? box(st.open ? 'good' : 'caution', st.open ? 'check' : 'info', st.text, st.open ? '' : cap(st.next), { id: 'officeNow' }) : box('', 'info', t('officeHoursNo'), t('officeAsk'), { id: 'officeNow' }),
    h('div', { class: 'cells' }, st && line(d), st && line(nextDay(d)), h('div', { class: 'pad', id: 'officeSells' }, o.o.s ? t(`sells_${o.o.s}`) : h('span', { class: 'mute' }, t('sellsNo')), o.o.n && `. ${t(o.o.n === 1 ? 'sellsDay' : 'sellsDays', { n: o.o.n })}`),
      o.o.m && h('div', { class: 'pad' }, t(o.o.m === 24 ? 'machine24' : 'machineToo'))),
    notes && quiet(notes)];
}
export const officeLinks = (o) => cells(linkRow(o.o.u, t('source'), host(o.o.u)), linkRow(SHOP, t('buyOnline'), host(SHOP), { id: 'buyOnline' }));

const all = () => S.index.filter((i) => i.kind === 'tickets');
/** The closest sales points to a place: [{ i, o, m }] */
export const officesNear = (p, reach = Infinity) => all().map((i) => ({ i, o: S.pois[i.id], m: metres(...p, ...i.p) })).filter((x) => x.m <= reach).sort((a, b) => a.m - b.m);
/** For the page of a lift: the sales point at one of its stations. */
export function officeOf(l) {
  const ends = [l.a, l.b].map((n) => S.net.nodes[n]), at = ends.map((n) => officesNear([n.lon, n.lat], 200)[0]).filter(Boolean).sort((a, b) => a.m - b.m)[0];
  return at && row({ sign: kindIcon(at.i), title: placeName(at.o), sub: [officeState(at.o)?.text, t('fromStation', { m: dist(at.m) })].filter(Boolean).join(', '), attrs: { id: 'liftOffice' }, onclick: () => showItem(at.i, { back: () => open('place', { i: S.index.find((x) => x.type === 'lift' && x.id === l.id) || { type: 'lift', kind: 'lift', id: l.id, sub: l.type, area: l.area, p: [ends[0].lon, ends[0].lat] } }) }) });
}
let limit = 20;
PAGES.offices = (arg = {}) => {
  const gps = S.pos && !stale(), at = gps ? [S.pos.lon, S.pos.lat] : S.map ? S.map.center() : homeItem()?.p || [11.8, 46.55], list = h('ul', { class: 'cells', id: 'officeList' }), more = h('div', {});
  const draw = () => {
    const near = officesNear(at);
    list.replaceChildren(...near.slice(0, limit).map(({ i, o, m }) => { const st = officeState(o); return h('li', {}, row({ sign: kindIcon(i), title: placeName(o), sub: [st ? h('span', { class: st.open ? 'prize' : 'shut' }, st.open ? st.text : `${st.text}, ${st.next}`) : t('officeHoursNo'), h('span', { class: 'clip' }, officeSub(o))], right: dist(m), more: false, cls: 'tallrow', onclick: () => showItem(i, { back: () => open('offices', arg) }) })); }));
    more.replaceChildren(...(near.length > limit ? [btn('', `${t('showAll')} (${near.length - limit})`, () => { limit = Infinity; draw(); }, 'plus')] : []));
  };
  limit = 20; draw();
  return { title: t('officesT'), sub: t('officesS'), back: arg.back ? () => open(arg.back.name, arg.back.arg) : null, body: [quiet(t(gps ? 'eatFromYou' : 'eatFromMap')), list, more, cells(linkRow(SHOP, t('buyOnline'), host(SHOP))), quiet(t('officesNote'))] };
};
export const officesRow = (back) => row({ sign: h('span', { class: 'sign plain' }, kindIcon({ kind: 'tickets' })), title: t('officesT'), sub: t('officesS'), attrs: { id: 'toOffices' }, onclick: () => open('offices', { back }) });
