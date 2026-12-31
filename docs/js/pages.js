// The pages of the app: search, places, directions, Sellaronda, ski pass, lifts, emergency, menu.
import { S, saved, standalone, ios, today, saveShut, liftOf, pisteOf, liftName, pisteName, placeName, areaName, areaShort, niceDate, niceStamp, stale, pisteSign, liftSign, plainSign, kindIcon, itemName, itemSub, item, eatOf, homePlaces, homeItem, houseItem, stayItem, homeName, setHome, passOf, passName, covered, hoursText, when, rome, hm, nextDay, mine, around, sameItem } from './core.js';
import { metres } from './net.js';
import { liftWindow, locate, project, ridesDown, level } from './router.js';
import { search, fold, partsOf, WHERE } from './search.js';
import { AREAS, RING, DEADLINE, CAUTION, tourLifts } from './tour.js';
import { t, setLang, getLang, LANGS, cap, both, pisteKind } from './i18n.js';
import { h, svg, dist, mb, LIFT_ICON } from './ui.js';
import { iconUrl } from './style.js';
import { OFFICIAL_PAGES } from './status.js';
import { PAGES, open, close, redraw, isOpen, btn, link, linkRow, tile, linkTile, box, quiet, head, cells, row, facts, group, seg, toggle, chipRow, room, rise, showRow, back as returning } from './sheet.js';
import { startGps, stopGps } from './gps.js';
import { status, plan, drawRoute, closedNow, inDoubt, runInDoubt, runReport, ringHome, inRing } from './plans.js';
import { apart } from './plan.js';
import { stepText } from './words.js';
import { startNav } from './nav.js';
import { eatDetails, eatLinks, reviewsUrl } from './eat.js';
import { officeDetails, officeLinks, officeSub, officeOf, officesRow } from './offices.js';
import { weatherRow, wxName, wxSign, camOf, areaHere } from './weather.js';
import { sunFact } from './sunny.js';
import { Offline } from './offline.js';
import { loadBuffer } from './store.js';
import { gunzip } from './gunzip.js';

/** set by app.js */
export const app = { changed() {}, homeChanged() {}, noMap() {}, track() {}, passChanged() {}, shutChanged() {}, langChanged() {}, photo() {}, routeShown() {}, sendSpot() {}, gpsOff() {}, readLink: () => false, grouped: () => false, meetAt() {}, wrong: () => null, houseRow: () => null };
export const offline = new Offline(() => offline.changed());
offline.changed = () => {};
const official = (cls) => (cls === 'tile' ? linkTile : link)(OFFICIAL_PAGES[getLang()], t('official'), 'out');

// ---------------------------------------------------------------- search and choosing a place
const CHIPS = [['chLift', ['lift']], ['chPiste', ['piste']], ['chHut', ['hut']], ['chStay', ['house']], ['chFood', ['food']], ['chBar', ['bar']], ['chWc', ['toilets']], ['chPass', ['tickets']], ['chMed', ['clinic', 'firstaid', 'doctor', 'rescue', 'aed', 'pharmacy']], ['chTown', ['town', 'hamlet']]];
let query = '', chip = -1, from = null; // from: where the list begins; it stays the same while results are being looked at, although the map flies to them
/** Which day the stored lift hours are from: said only where one of these lifts has not got the ones of today. */
const oldHours = (lifts) => (S.net.hoursDate !== today() && lifts.some((l) => l.hours.length && l.day !== today()) ? t('publishedHours', { d: niceDate(S.net.hoursDate) }) : '');
export function openSearch(arg) { query = ''; chip = -1; from = around(); open('search', arg); }
/** One of the twelve areas on the map: where most of its lifts are. A lone practice lift three valleys away does not make the picture small. */
export function showArea(a) {
  const own = S.net.lifts.filter((l) => l.area === a), mid = (k) => own.map((l) => l.line[0][k]).sort((x, y) => x - y)[own.length >> 1], c = own.length ? [mid(0), mid(1)] : null, far = (l) => metres(...l.line[0], ...c), half = c && own.map(far).sort((x, y) => x - y)[own.length >> 1];
  close(); S.follow = false; S.map?.fit(c ? own.filter((l) => far(l) <= Math.max(5000, half * 2.2)).flatMap((l) => l.line) : S.net.regions.filter((x) => x.id === a).flatMap((x) => x.polygons.flat(2)), room()); app.changed();
}
let stays = null, refill = () => {};
export const readStays = () => { if (!stays) loadStays(); return Promise.resolve(stays); };
/** Hotels and house numbers: read when somebody looks for one. They come after what is on the ski map, or first when an address was typed. */
function loadStays() { stays ||= Promise.all([import('./stays.js'), loadBuffer('data/stays.gz').then(gunzip)]).then(([{ Stays }, b]) => { stays = new Stays(JSON.parse(new TextDecoder().decode(b))); setTimeout(() => { if (isOpen('search')) refill(); }); return stays; }).catch(() => { stays = null; }); }
const townOf = (x) => { const v = S.index.find((i) => i.kind === 'town' && i.name === x.town) || S.index.find((i) => i.name === x.town); return v ? itemName(v) : x.town; };
export const stayAt = (x) => stayItem({ name: x.name, town: townOf(x), p: x.p, hotel: true });
function stayRows(near, pick, all, ski) { // ski: the search of the whole map, where a street is only meant with a number
  if (query.trim().length < 3 && !all) return []; if (!stays?.find) { loadStays(); return []; }
  return (all && !query.trim() ? stays.near(near) : stays.find(query, { near }).filter((x) => x.hotel || (!all && (!ski || /\d/.test(query))))).map((x) => { const town = townOf(x); return row({ sign: x.hotel ? h('span', { class: 'sign pic' }, h('img', { src: iconUrl('stay'), alt: '' })) : plainSign('home'), title: x.name, sub: x.wish ? `${town}. ${t('stayNear', { n: x.wish })}` : town, more: false, attrs: { 'data-stay': x.name }, onclick: () => pick(stayItem({ ...x, town })) }); });
}
PAGES.search = (arg) => {
  const choose = arg && arg.choose, me = mine(), near = me || from, list = h('ul', { class: 'cells', id: 'results' });
  const pick = (i) => { document.activeElement.blur(); if (choose) choose(i); else showItem(i, { back: () => open('search', arg) }); };
  const fill = () => {
    const kinds = chip < 0 ? null : CHIPS[chip][1], idle = !query.trim() && !kinds, first = idle && near && arg?.first;
    let found = idle && !first ? homePlaces().map((x) => ({ ...x.i, dist: null })) : search(S.index, query, { near, kinds: kinds || first || undefined, limit: 50 });
    if (arg?.home && !arg.pistes) found = found.filter((i) => i.kind !== 'piste');
    if (arg?.first && !idle) { const like = found.like; found = [...found.filter((i) => arg.first.includes(i.kind)), ...found.filter((i) => !arg.first.includes(i.kind))]; found.like = like; } // one meets at a hut rather than at a lift of the same name
    const rows = found.map((i) => row({ sign: kindIcon(i), title: itemName(i), sub: itemSub(i), right: i.dist !== null && me ? dist(i.dist) : null, more: false, onclick: () => pick(i) }));
    if (choose && idle && arg.gps) rows.unshift(row({ sign: plainSign('locate'), title: t('myPos'), more: false, attrs: { id: 'pickGps' }, onclick: () => { startGps(); choose({ type: 'gps' }); } }));
    if (!choose && !kinds && /^(sella ?ronda|sella ?r|giro|tour|ronda|runde|sellarunde)/.test(fold(query))) rows.unshift(row({ sign: plainSign('loop'), title: t('sellaronda'), sub: t('showRoute'), attrs: { id: 'toSr' }, onclick: () => open('sellaronda') }));
    if (choose && idle && arg.rows) rows.unshift(...arg.rows());
    const said = fold(query); if (!choose && !kinds && said.length > 2) for (const a of AREAS.filter((x) => [...both(x), ...both(`s_${x}`), WHERE[x]].some((n) => ` ${fold(n)}`.includes(` ${said}`))).reverse()) rows.splice(found[0]?.kind === 'town' ? 1 : 0, 0, row({ sign: plainSign('peaks'), title: areaName(a), sub: cap(t('areaT')), more: false, attrs: { 'data-area': a }, onclick: () => showArea(a) }));
    const own = houseItem(); if (own && !kinds && said.length > 1 && (!choose || arg.home || arg.gps) && ` ${fold(own.name)}`.includes(` ${said}`)) { rows.unshift(app.houseRow((i) => (choose ? choose(i) : open('house', { house: { n: i.name, p: i.p }, back: () => open('search', arg) })))); found.like = false; } // the one whose link was opened here
    const all = kinds?.[0] === 'house'; if ((!kinds || all) && (!choose || arg.home || arg.to)) { const more = stayRows(near, pick, all, !choose); if (more.length) { if (found.like || /\d/.test(query)) rows.splice(found.like ? 0 : rows.length, found.like ? rows.length : 0, ...more); else rows.splice(/\b(hotels?|garni|albergh?[oi]|residence|apartments?|appartament[oi]|pension)/i.test(query) ? 0 : choose ? Math.min(rows.length, 5) : rows.length, 0, ...more); found.like = false; } }
    list.replaceChildren(...(found.like && rows.length === found.length ? [h('li', { class: 'pad mute', id: 'similar' }, t('similar'))] : []), ...(rows.length ? rows.map((r) => h('li', {}, r)) : [h('li', { class: 'pad mute' }, t('nothing'))]));
  };
  const input = h('input', { type: 'search', id: 'q', placeholder: t(arg?.home && !arg.pistes ? 'searchStay' : 'search'), 'aria-label': t(arg?.home && !arg.pistes ? 'searchStay' : 'search'), autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search', value: query, oninput: (e) => { query = e.target.value; fill(); } });
  const chips = chipRow('kinds', CHIPS.map(([k], i) => [i, t(k)]).filter(([i]) => (!arg?.home || arg.pistes || CHIPS[i][0] !== 'chPiste') && (!choose || arg.home || arg.to || CHIPS[i][0] !== 'chStay')), chip, (i) => { chip = chip === i ? -1 : i; [...chips.children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === String(chip)))); fill(); });
  refill = fill; fill();
  return { title: (arg && arg.title) || t('searchShort'), back: arg && arg.back, body: [h('label', { class: 'find' }, svg('search', 24), input, h('button', { class: 'round', 'aria-label': t('clear'), onclick: () => { query = ''; input.value = ''; fill(); input.focus(); } }, svg('close', 20))), chips, list], after: (el, fresh) => { if (fresh && chip < 0 && !returning()) input.focus(); } };
};
const choosePlace = (title, back, gps, done, extra) => openSearch({ title, gps, back: () => open(back), choose: (i) => { done(i); open(back); }, ...extra });

/** A run can be mapped in several parts with one name: all of them are the run, the highest one first. */
const wholeRun = (id) => partsOf(S.net, pisteOf(id)).sort((a, b) => topOf(b) - topOf(a)), topOf = (p) => Math.max(...p.edges.map((e) => S.net.nodes[S.net.edges[e].a].ele));
function linesOf(i) { return i.type === 'lift' ? [liftOf(i.id).line] : i.type === 'piste' ? wholeRun(i.id).flatMap((p) => p.edges.map((e) => S.net.edges[e].line)) : null; }
export function showItem(i, { fly = true, back = null } = {}) {
  open('place', { i, back }); S.follow = false; app.changed();
  if (!S.map) return;
  const lines = linesOf(i), village = i.kind === 'town' || i.kind === 'hamlet'; S.map.setPicked(lines, lines || village ? null : i.p);
  if (!fly) return;
  if (lines) S.map.fit(lines.flat(), room()); else S.map.fly(i.p, village ? 13.4 : 15.7, room(), village);
}

// ---------------------------------------------------------------- one place
export function statusOf(l) {
  const w = liftWindow(l, today()), now = rome().min, r = status.of(l.official);
  if (r && !r.open) return inDoubt(l, r) ? { k: 'doubt', label: t('repDoubt'), r } : { k: 'closed', label: t('repClosed'), r };
  if (r && (w.known ? w.open && (now < w.from || now > w.to) : now < 480 || now > 1005)) return { k: 'outside', label: t('outside'), r };
  if (r) return { k: 'open', label: t('repOpen'), r };
  return { k: 'unknown', label: t(status.state === 'loading' ? 'statusLoad' : 'repUnknown') };
}
/** The route on the screen is given up, on the map too. The one of a running guidance stays. */
export function dropRoute() { S.fail = null; if (S.nav) return; S.route = null; S.map?.setRoute(null); }
/** From a place straight to the way there. The form comes first while something is open: the difficulty was never chosen, or a later start is planned. From the way it is one step back. */
export function takeMe(i) {
  S.to = i; dropRoute(); if (S.from.type === 'gps') startGps();
  if (saved.get('max') && when().now && S.from.type === 'gps') find('route', 'directions', { from: S.from, to: i });
  open('directions'); // at once, and it says that the way is being worked out: with a weak signal that takes seconds
}
const goTiles = (i, extra) => h('div', { class: 'tiles' }, h('button', { class: 'tile main', id: 'goHere', onclick: () => takeMe(i) }, svg('go', 27), h('span', {}, t('toHere'))), tile(t('fromHere'), () => { S.from = i; dropRoute(); open('directions'); }, 'start', { id: 'fromHere' }), extra);
const passLine = (l) => { const p = passOf(), c = covered(); if (!p) return null; if (c.has(l.id)) return box('good', 'ticket', t('passYes'), passName()); return (p.ask || []).includes(l.id) ? box('caution', 'ticket', t('passAsk'), passName()) : box('caution', 'ticket', t('passNo'), passName()); };
function avoidTile(kind, id) {
  const set = S.shut[kind], shut = set.has(id), lift = kind === 'lifts', all = lift ? [id] : wholeRun(id).map((p) => p.id);
  return tile(t(shut ? 'avoidUndo' : lift ? 'avoidLift' : 'avoidPiste'), () => { for (const x of all) set[shut ? 'delete' : 'add'](x); saveShut(); app.shutChanged(); redraw(); }, shut ? 'undo' : 'avoid', { id: 'avoid' });
}
/** The other names of a lift or run, without those that are there for the search only (s1, s2, ...). */
const spoken = (x) => Object.entries(x.names).filter(([k]) => !/^s\d$/.test(k)).map(([, n]) => n.replace(/^(seggiovia|cabinovia|funivia|funicolare|skilift) /i, ''));
PAGES.place = ({ i, back }) => {
  const body = [];
  let names = [], sub = itemSub(i);
  if (i.type === 'lift') {
    const l = liftOf(i.id), st = statusOf(l); names = [l.name, ...spoken(l)];
    if (S.shut.lifts.has(l.id)) body.push(box('late', 'avoid', t('avoidingLift')));
    body.push(goTiles(i, avoidTile('lifts', l.id)),
      box({ closed: 'late', doubt: 'caution', open: 'good' }[st.k] || '', { closed: 'warn', doubt: 'warn', open: 'check' }[st.k] || 'info', st.label, st.r ? h('span', { class: 'small' }, st.k === 'doubt' ? t('repDoubtS', { t: niceStamp(st.r.changed) }) : st.r.open ? t('statusChecked', { t: niceStamp(status.current.at) }) : cap(t('changed', { t: niceStamp(st.r.changed) }))) : '', { id: 'liftStatus' }),
      l.otherRef && quiet(t('otherRef', { n: l.otherRef })), passLine(l), cells(officeOf(l), camOf(l)), facts([[oldHours([l]) ? t('hoursOf', { d: niceDate(S.net.hoursDate) }) : t('hours'), hoursText(l)], [t('rideTime'), `${l.estimated ? '~' : ''}${Math.round(l.min)} ${t('min')}`], [t('length'), dist(l.len)], [t('vertical'), `${Math.abs(Math.round(l.dz))} m`], [t('whichWay'), t(l.two ? 'bothWays' : 'upOnly')]]), official());
  } else if (i.type === 'piste') {
    const p = pisteOf(i.id), run = wholeRun(p.id), all = run.map((x) => [x, runReport(x)]).filter(([, q]) => q), [rp, r] = all.find(([, q]) => !q.open) || all.find(([x]) => x === p) || all[0] || [p, null], es = run.flatMap((x) => x.edges.map((e) => S.net.edges[e])); names = [p.name, ...run.flatMap(spoken)];
    sub = itemSub({ ...i, d: p.d, area: p.area });
    if (S.shut.pistes.has(p.id)) body.push(box('late', 'avoid', t('avoidingPiste')));
    if (p.freeride) body.push(box('late', 'warn', t('freerideNote'))); else if (p.drawn) body.push(box('', 'info', '', t('drawnNote'), { id: 'drawnOnly' })); else body.push(goTiles(run[0].id === p.id ? i : item('piste', run[0].id), avoidTile('pistes', p.id))); // the way there leads to its top
    if (!p.d) body.push(box('caution', 'warn', t('diffUnknown')));
    if (p.otherRef) body.push(quiet(t('otherRef', { n: p.otherRef })));
    if (run.some((x) => x.uncontrolled)) body.push(box('caution', 'warn', '', t('uncontrolledS'), { id: 'uncontrolled' }));
    if (run.some((x) => x.onlyOpen && !runReport(x)?.open)) body.push(box('caution', 'info', '', t('onlyOpenNote'), { id: 'onlyOpen' }));
    const old = r && runInDoubt(rp, r); // of several parts the closed one counts
    const hour = rome().min; if (r?.open && (hour < 480 || hour > 1020)) body.push(box('', 'info', t('repOpenDay'), null, { id: 'pisteStatus' })); // no green tick when the groomers are out
    else body.push(r ? box(r.open ? 'good' : old ? 'caution' : 'late', r.open ? 'check' : 'warn', t(r.open ? 'repOpenP' : old ? 'repDoubtP' : 'repClosedP'), h('span', { class: 'small' }, old ? t('repDoubtPS', { t: niceStamp(r.changed) }) : r.open ? t('statusChecked', { t: niceStamp(status.current.at) }) : cap(t('changed', { t: niceStamp(r.changed) }))), { id: 'pisteStatus' }) : box('', 'info', t(status.state === 'loading' ? 'statusLoad' : 'repUnknown')),
      facts([[t('length'), dist(run.reduce((s, x) => s + x.len, 0))], [t('vertical'), `${Math.max(0, Math.round(Math.max(...es.map((e) => S.net.nodes[e.a].ele)) - Math.min(...es.map((e) => S.net.nodes[e.b].ele))))} m`], !p.freeride && sunFact({ edges: run.flatMap((x) => x.edges), p: i.p })]), official());
  } else if (i.type === 'spot') {
    body.push(goTiles(i, tile(t('homeTown'), () => { setHome(sameItem(homeItem(), i) || homeItem()?.p.join() === i.p.join() ? null : i); app.changed(); redraw(); app.homeChanged(); }, homeItem()?.p.join() === i.p.join() ? 'check' : 'home')));
    if (i.hotel) body.push(link(reviewsUrl({ n: i.name, p: i.p, k: 'food' }), t('hoursOnMaps'), 'clock', { id: 'reviews' }));
  } else {
    const o = S.pois[i.id], food = eatOf(o), sells = o.k === 'tickets'; names = Object.values(o.nm || {}).flatMap((x) => x.split(/\s*;\s*/));
    const plain = ['clinic', 'doctor', 'pharmacy', 'aed', 'rescue', 'firstaid', 'toilets', 'tickets'].includes(o.k); // nobody asks how high these are
    const where = [o.z && !plain ? t('height', { m: `${o.z} m` }) : '', o.d !== undefined && !['town', 'hamlet', 'tickets'].includes(o.k) && !(plain && o.d > 1000) && !food?.f?.includes('piste') ? (o.d < 40 ? t('onPiste') : t('fromPiste', { m: dist(o.d) })) : ''].filter(Boolean).join(', ');
    const said = [where && `${cap(where)}.`, o.k === 'toilets' && o.c && `${t('wcCustomers')}.`].filter(Boolean).join(' ');
    if (sells) { sub = officeSub(o); names = []; }
    body.push(goTiles(i, sells ? tile(t('passT'), () => open('pass', { back: { ...S.sheet } }), 'ticket') : ['town', 'hamlet', 'hut', 'food'].includes(o.k) && tile(t('homeTown'), () => { setHome(sameItem(homeItem(), i) ? null : i); app.changed(); redraw(); app.homeChanged(); }, sameItem(homeItem(), i) ? 'check' : 'home')));
    if (['pharmacy', 'doctor', 'clinic'].includes(o.k) && placeName(o)) body.push(link(reviewsUrl(o), t('hoursOnMaps'), 'clock', { id: 'reviews' }));
    if (['hut', 'food', 'bar'].includes(o.k)) { const x = sunFact({ id: i.id, p: i.p }); if (x) body.push(facts([x])); }
    if (food) body.push(eatDetails(o)); else if (sells) body.push(officeDetails(o));
    if (said) body.push(quiet(said));
    if (food) body.push(eatLinks(o)); else if (sells) body.push(officeLinks(o));
  }
  if (['lift', 'town', 'hamlet', 'hut', 'food', 'bar'].includes(i.kind) && app.grouped()) body.push(btn('', t('meetHere'), () => app.meetAt(i, () => open('place', { i, back })), 'flag', { id: 'meetHere' }));
  body.push(app.wrong(i, () => open('place', { i, back })));
  // Only names that say something new: not the same with the number in front, with I for 1 or ue for ü.
  const title = itemName(i), like = (n) => fold(n).replace(/\b(iii|ii|i)\b/g, (x) => x.length).replace(/([aou])e/g, '$1').split(' ').sort().join(' '), own = like(title).split(' '), other = names.filter((n, k) => n && !like(n).split(' ').every((w) => own.includes(w)) && names.findIndex((x) => like(x) === like(n)) === k);
  return { title, sub: [sub, other.join(', ')].filter(Boolean).join(' · '), part: true, back, body, after: (el, fresh) => { if (fresh && ['lift', 'piste'].includes(i.type) && !status.current) status.refresh(); } };
};

// ---------------------------------------------------------------- directions
const maxPicker = () => group(t('maxDiff'), seg('maxDiff', [1, 2, 3].map((d) => [d, t(`d${d}c`), pisteSign(d, '', 's')]), S.max, (d) => { S.max = d; saved.set('max', d); S.fail = null; redraw(); }));
const passRow = () => row({ sign: plainSign('ticket'), title: passName(), sub: t('passT'), attrs: { id: 'passRow' }, onclick: () => open('pass', { back: S.sheet && { ...S.sheet } }) });
function whenPicker() {
  const w = when(), now = rome(), tm = nextDay(now.date);
  return group(t('leave'), h('div', { class: 'two' },
    h('select', { id: 'day', 'aria-label': t('leave'), onchange: (e) => { const d = e.target.value, set = S.when?.set ?? null, m = rome().min; S.when = d === 'now' ? { ...rome(), now: true, set } : { date: d, min: d === now.date ? Math.max(m, set ?? m) : set ?? 540, now: false, set }; redraw(); } }, // the time set by hand is kept for another day
      h('option', { value: 'now', selected: !!w.now }, t('now')), h('option', { value: now.date, selected: !w.now && w.date === now.date }, t('today')), h('option', { value: tm, selected: !w.now && w.date === tm }, t('tomorrow'))),
    h('input', { type: 'time', id: 'time', 'aria-label': t('time'), value: hm(w.now ? now.min : w.min), onchange: (e) => { const m = /^(\d\d):(\d\d)/.exec(e.target.value); if (m) { S.when = { date: w.date, min: +m[1] * 60 + +m[2], now: false, set: +m[1] * 60 + +m[2] }; document.getElementById('day').value = w.date; } } })));
}
/** Why there is no route, in words: { title, text }. now: for this moment, not for a chosen time. */
export function failText(f, now = false) {
  const l = f.at !== null && f.at !== undefined ? liftName(liftOf(f.at)) : '', n = (f.lifts || []).slice(0, 4).map((i) => liftName(liftOf(i))).join(', ');
  const text = { none: t('nrNone'), difficulty: t('nrDifficulty', { c: f.needs ? t(`d${f.needs}`) : '' }), pass: t('nrPass', { n }), season: t('nrSeason'), hours: t(now ? 'nrHoursNow' : 'nrHours'), closed: t('nrClosed'), far: t('nrFar', { m: f.distance && Number.isFinite(f.distance) ? dist(f.distance) : '' }).replace(' ()', ''), same: t('nrSame'), offnet: t('nrOff'), unsafe: t('nrUnsafe'), needGps: t(S.gps === 'wait' ? 'noFix' : 'needGps'), near: t('nrNear', { m: dist(f.distance || 0) }),
    tour: `${t('nrTour')} ${f.detail === 'closed' && l ? t('nrTourAt', { l, t: hm(f.time) }) : l ? t('nrTourLift', { l }) : ''}`.trim() }[f.reason] || t('nrNone');
  return { title: ['needGps', 'near', 'same'].includes(f.reason) ? '' : t('noRoute'), text };
}
/** Asked from home, far from the pistes: nothing is wrong, only the start has to be chosen. */
const farHere = () => S.fail?.reason === 'far' && S.fail.from === 'gps';
const failBox = (f) => { if (farHere()) return box('caution', 'start', '', t('farFrom'), { id: 'noRoute' }); const x = failText(f, !!when().now); if (f.reason === 'hours' && sameItem(S.to, homeItem())) x.text += ` ${t('homeNoText')}`; return box(f.reason === 'near' ? 'good' : f.reason === 'needGps' || f.reason === 'same' ? 'caution' : 'late', f.reason === 'near' ? 'walk' : 'warn', x.title, x.text, { id: 'noRoute' }); };
/** The search whose answer is awaited: { page }. The newest question counts, never an older one that nobody waits for any more. */
let asked = null; const busy = (page) => asked?.page === page;
export async function find(kind, page, job) {
  const mine = asked = { page }; S.fail = null; if (S.sheet?.name === page) redraw();
  // Give the screen a moment to show that something is happening.
  await new Promise((r) => setTimeout(r, 30));
  if (mine !== asked) return; const at = S.sheet, here = () => (S.sheet === at || S.sheet?.name === page) && (kind === 'tour' || S.to === job.to); // whoever has left the page, or chosen something else on it, is not pulled back
  const r = await plan(kind, { ...job, wanted: here }).catch(() => (S.fail = { ok: false, reason: 'unsafe' }));
  if (mine !== asked) return; asked = null; if (S.fail) S.fail.from = job.from.type;
  if (kind === 'tour' && r.reason === 'far' && job.from.type === 'gps') { await find(kind, page, { ...job, from: job.to }); return; } // at home: the circuit from where the day ends
  if (r.ok) { showRoute(); if (job.go) startNav(); return; }
  if (r.reason === 'old') { redraw(page); return; }
  open(page); document.getElementById('noRoute')?.scrollIntoView({ block: 'center' });
}
export function showRoute() {
  const r = S.route; if (!r) return;
  if (!S.nav) { S.resume = null; saved.set('dest', null); } // another way is the answer to "continue to ...?"
  S.follow = false; S.startFail = null; S.map?.setPicked(null); S.map?.setCurrent(null); drawRoute(r); open('route'); app.routeShown();
  fitRoute();
}
const fitRoute = () => S.map?.fit(S.route.legs.flatMap((l) => l.line || []), room());
const chooseFrom = () => choosePlace(t('fromQ'), 'directions', true, (i) => { S.from = i; S.fail = null; }, { to: true });
const chooseTo = () => choosePlace(t('toQ'), 'directions', false, (i) => { S.to = i; S.fail = null; }, { to: true });
/** The way home is offered as the destination, but not to somebody who is there, nor in the morning when nobody knows where they are. */
const homeward = () => { const i = homeItem(); return i && (S.pos ? metres(S.pos.lon, S.pos.lat, ...i.p) > 1500 : rome().min > 12 * 60) ? i : null; };
PAGES.directions = () => (S.to ||= homeward(), {
  title: t('directions'), body: [
    cells(row({ sign: plainSign('start'), title: itemName(S.from), sub: t('from'), attrs: { id: 'from' }, onclick: chooseFrom }),
      row({ sign: plainSign('flag'), title: itemName(S.to), sub: t('to'), attrs: { id: 'to' }, onclick: chooseTo }),
      S.to && S.from.type !== 'gps' && row({ sign: plainSign('swap'), title: t('swap'), more: false, attrs: { id: 'swap' }, onclick: () => { [S.from, S.to] = [S.to, S.from]; S.fail = null; redraw(); } })),
    S.fail && failBox(S.fail), maxPicker(), whenPicker(), cells(passRow())],
  foot: btn('main', t(busy('directions') ? 'finding' : farHere() ? 'startPick' : S.to ? 'find' : 'toFirst'), () => { if (!S.to) { chooseTo(); return; } if (farHere()) { chooseFrom(); return; } saved.set('max', S.max); find('route', 'directions', { from: S.from, to: S.to }); }, S.to ? 'go' : 'flag', { id: 'find', disabled: busy('directions') }), // never a dead button: it always does the next thing
});

// ---------------------------------------------------------------- the route found
function passBox(p, label = 'lastPass') {
  if (!p) return null;
  const v = { p: t(`over_${p.pass}`), t: hm(p.time) };
  if (p.time > DEADLINE) return box('late', 'warn', t('passLate'), t(S.route && (S.route.date !== today() || S.route.depart > rome().min + 20) ? 'passLatePlan' : S.route && !S.route.tour && sameItem(S.routeTo, homeItem()) ? 'passLateHome' : 'passLateText', v), { id: 'passLate' });
  if (p.time > CAUTION) return box('caution', 'warn', t('passCaution', v));
  return box('good', 'pass', `${t(label)}: ${v.p}, ${v.t}`, t('before1530'));
}
const downLifts = (r) => [...new Set(r.legs.filter((l) => ridesDown(S.net, l)).map((l) => l.l))];
/** One step of the way on the map; a way on foot, and the last one to the door, from end to end. */
function see(r, i) {
  const s = r.steps[i], a = i ? r.steps[i - 1].line.at(-1) : S.routeAt, b = r.steps[i + 1]?.line[0] || S.routeTo.p, line = s?.line.length > 1 ? s.line : [a, b].filter(Boolean);
  S.sheet.big = false; redraw(); if (!S.map) { app.noMap(); return; } S.map.setCurrent(s || null); S.map.fit(line, room(), 16.5);
}
PAGES.route = () => {
  const r = S.route; if (!r) return { title: '', body: [] };
  const c = closedNow(r.date), avoided = S.shut.lifts.size + new Set([...S.shut.pistes].map((id) => wholeRun(id)[0].id)).size, a = S.homeAfter, doubts = [...new Set(r.legs.filter((l) => (l.k === 'lift' && c.doubt.has(l.l.id)) || (l.k === 'piste' && c.doubtPistes.has(l.piste) && (l.len > 100 || r.steps.some((s) => s.piste === l.piste)))).map((l) => (l.k === 'lift' ? liftName(l.l) : pisteName(pisteOf(l.piste)))))], worst = Math.max(0, ...r.steps.filter((s) => s.k === 'piste' && !s.legs.every((l) => l.e && level(l.e))).map((s) => s.d));
  const mins = Math.round(r.arrive - r.depart), long = mins >= 60 ? `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')}` : `${mins} ${t('min')}`;
  return {
    title: r.tour ? `${t('sellaronda')} ${t(r.tour)}` : itemName(S.routeTo), sub: t('planFor', { d: niceDate(r.date), t: hm(r.depart) }), part: true, back: () => open(r.tour ? 'sellaronda' : 'directions'), close: () => { close(); if (S.route === r && !S.nav) requestAnimationFrame(() => requestAnimationFrame(() => { if (S.route === r && !S.sheet) fitRoute(); })); }, body: [ // whoever closes the page wants to see the way on the map
      S.startFail && (S.startFail.early ? box('', 'clock', '', S.startFail.head, { id: 'startFail' }) : box('late', 'warn', S.startFail.head, S.startFail.text, { id: 'startFail' })),
      S.routeRide && r.depart > rome().min - 10 && box('', LIFT_ICON[S.routeRide.lift.type] || 'chair', '', t('fromLift', { l: liftName(S.routeRide.lift) }), { id: 'fromLift' }),
      facts([[t('timeT'), long], [t('arriveT'), hm(r.arrive)], [t('liftsT'), r.lifts], [t('skiT'), dist(r.ski)], [t('downT'), `${Math.round(r.down)} m`]]),
      r.legs.some((l) => l.over) && box('caution', 'warn', '', t('overLimitS'), { id: 'overLimit' }),
      S.pass && !S.passes && box('caution', 'ticket', '', t('passLost'), { id: 'passLost' }),
      passBox(r.pass),
      doubts.length ? box('caution', 'warn', '', t('doubtRoute', { n: doubts.join(', ') }), { id: 'doubt' }) : null,
      r.byLift && box(r.byLift.why === 'time' ? 'caution' : '', LIFT_ICON[downLifts(r)[0].type] || 'chair', '', t({ time: 'downTime', harder: 'downHarder', none: 'downNone' }[r.byLift.why], { n: downLifts(r).map(liftName).join(', '), c: r.byLift.needs && t(`d${r.byLift.needs}`) }), { id: 'byLift' }),
      r.straight && box('', 'home', t('straightT'), t('straightS'), { id: 'straight' }),
      r.direct && btn('', t('directBtn', { t: hm(r.direct.arrive) }), () => { S.route = r.direct; showRoute(); }, 'home', { id: 'directHome' }),
      worst ? h('div', { class: 'box' }, pisteSign(worst, '', 's'), h('div', {}, h('b', {}, t('hardest', { c: t(`d${worst}`) })), r.unknown && h('span', {}, t('hardestUnknown')))) : null,
      a && (a.ok ? (a.pass && a.pass.time > CAUTION ? passBox(a.pass, 'lastPassHome') : a.latest && box('good', 'home', t('homeAfterOk', { h: homeName(), t: hm(a.latest) }))) : apart(a) ? box('', 'home', '', t('homeApart', { h: homeName() })) : box('late', 'warn', t('homeAfterNo', { h: homeName() }))),
      !homeItem() && cells(row({ sign: plainSign('home'), title: t('setHome'), sub: t('homeHint'), onclick: () => open('homepick', { back: 'route' }) })),
      avoided ? box('', 'avoid', '', t('avoidedN', { n: avoided })) : null,
      r.skipped && r.skipped.length ? box('caution', 'warn', '', t('skippedLifts', { n: r.skipped.map((i) => liftName(liftOf(i))).join(', ') })) : null,
      h('h3', { class: 'h', id: 'stepsHead' }, t('steps')),
      h('div', { id: 'steps' }, cells(r.steps.map((s, i) => { const x = stepText(s); return row({ sign: x.sign, title: x.title, sub: x.sub, right: hm(s.t0), more: false, onclick: () => see(r, i) }); }), row({ sign: h('span', { class: 'sign goal' }, svg('flag', 24)), title: itemName(S.routeTo), right: hm(r.arrive), more: false, onclick: () => see(r, r.steps.length) }))),
      quiet([`${t('signsShort')}.`, S.routeBlind && t('notChecked'), t('timesSlow'), r.useHours ? oldHours(r.legs.filter((l) => l.k === 'lift').map((l) => l.l)) : t('offSeason'), r.useHours && r.noHours.length > 0 && t('someHoursUnknown', { n: r.noHours.map((i) => liftName(liftOf(i))).join(', ') })].filter(Boolean).join(' '))],
    foot: [btn('', t(S.sheet?.big ? 'mapT' : 'preview'), () => { const big = S.sheet.big = !S.sheet.big; redraw(); const el = document.getElementById('sheet'), s = document.getElementById('stepsHead'); if (!big) el.querySelector('.body').scrollTop = 0; else if (s.getBoundingClientRect().top > el.querySelector('.body').getBoundingClientRect().top) showRow(el, s, 6); }, S.sheet?.big ? 'peaks' : 'list', { id: 'allSteps', style: 'width:auto;flex:none' }), btn('main', t('start'), startNav, 'located', { id: 'startNav' })],
  };
};

// ---------------------------------------------------------------- Sellaronda
const chooseEnd = () => open('homepick', { back: 'sellaronda', ring: true });
PAGES.sellaronda = () => {
  const home = homeItem(), ok = ringHome(), local = passOf(), late = S.fail?.reason === 'tour' && ok;
  const rest = (cls, text) => btn(cls, text, () => find('tour', 'sellaronda', { from: S.srFrom, to: ok, dir: S.dir, rest: true }), late ? 'home' : 'undo', { id: 'findRest', disabled: !ok || busy('sellaronda') });
  return {
    title: t('sellaronda'), sub: t('srRule'), body: [
      group(t('whichWay'), seg('dir', [['cw', h('span', {}, t('orange'), h('small', {}, t('cw'))), h('span', { style: 'color:#c04e00' }, svg('cw', 32, 2.6))], ['ccw', h('span', {}, t('green'), h('small', {}, t('ccw'))), h('span', { style: 'color:#006b2c' }, svg('ccw', 32, 2.6))]], S.dir, (d) => { S.dir = d; S.fail = null; redraw(); }, 'dir')),
      cells(row({ sign: plainSign('home'), title: home ? itemName(home) : t('choose'), sub: t('homeTown'), attrs: { id: 'home' }, onclick: chooseEnd }),
        row({ sign: plainSign('start'), title: itemName(S.srFrom), sub: t('startFrom'), attrs: { id: 'srFrom' }, onclick: () => choosePlace(t('startFrom'), 'sellaronda', true, (i) => { S.srFrom = i; S.fail = null; }) })),
      home && !ok ? box('caution', 'info', '', t('homeRing')) : null,
      local ? cells(row({ sign: plainSign('ticket'), title: t('passSr'), sub: passName(), onclick: () => open('pass', { back: { ...S.sheet } }) })) : null,
      S.fail && failBox(S.fail), late && rest('main', t('takeHome', { h: itemName(ok) })), maxPicker(), whenPicker(), box('', 'info', '', t('srIntro')),
      !late && [rest('', t('wayHome')), quiet(t('wayHomeHint'))]],
    foot: btn('main', t(busy('sellaronda') ? 'finding' : ok ? 'showRoute' : 'homeFirst'), () => (ok ? find('tour', 'sellaronda', { from: S.srFrom, to: ok, dir: S.dir }) : chooseEnd()), ok ? 'loop' : 'home', { id: 'find', disabled: busy('sellaronda') }),
  };
};
PAGES.homepick = (arg = {}) => {
  const back = arg.back ? () => open(arg.back, arg.arg) : null, now = homeItem(), done = (i) => { setHome(i); app.changed(); app.homeChanged(); if (back) back(); else close(); };
  const areas = arg.ring ? RING : AREAS, fits = (i) => !arg.ring || (RING.includes(i.area) && inRing(i)), all = homePlaces().filter((x) => fits(x.i)), own = houseItem();
  return { title: t('homeTown'), sub: t('homeHint'), back, body: [
    cells(own && fits(own) && app.houseRow((i) => (i === now ? open('house', { house: { n: i.name, p: i.p }, back }) : done(i)), { 'aria-current': now?.id === 'house' ? 'true' : null }), row({ sign: plainSign('search'), title: t('homeOther'), attrs: { id: 'homeOther' }, onclick: () => openSearch({ title: t('homeTown'), home: true, back: () => open('homepick', arg), choose: done }) }), now && row({ sign: plainSign('close'), title: t('homeNone'), more: false, onclick: () => done(null) })),
    areas.map((a) => [head(areaName(a)), cells(all.filter((x) => x.a === a).map((x) => row({ sign: plainSign('town'), title: itemName(x.i), more: false, right: now === x.i ? svg('check', 26) : null, attrs: { 'data-home': x.n, 'aria-current': now === x.i ? 'true' : null }, onclick: () => done(x.i) })))])] };
};

// ---------------------------------------------------------------- ski pass
PAGES.pass = (arg = {}) => {
  const back = arg.back ? () => open(arg.back.name, arg.back.arg) : null, now = S.pass, list = S.passes ? S.passes.passes : [];
  const pick = (id) => { S.pass = id; saved.set('pass', id); S.fail = null; app.passChanged(); if (back) back(); else close(); };
  const line = (id, name, sub) => row({ sign: plainSign('ticket'), title: name, sub, more: false, right: now === id ? svg('check', 26) : null, attrs: { 'data-pass': id || 'dss', 'aria-current': now === id ? 'true' : null }, onclick: () => pick(id) });
  const of = (p) => line(p.id, passName(p), `${t('liftsN', { n: p.lifts.length })}, ${Math.round(p.pistes.reduce((s, i) => { const x = pisteOf(i); return s + (x.freeride || x.foot ? 0 : x.len); }, 0) / 1000)} km`);
  return { title: t('passT'), sub: S.passes ? S.passes.season : '', back, body: [cells(officesRow({ ...S.sheet })), head(t('passMine')), cells(line(null, 'Dolomiti Superski', t('passAll'))), head(t('passLocal')), cells(list.filter((p) => !p.day).map(of)), list.some((p) => p.day) && [head(t('passDay')), cells(list.filter((p) => p.day).map(of))], quiet(t('passInfo')), passOf() && link(passOf().url, t('passSource'))] };
};

// ---------------------------------------------------------------- lifts
const L = { area: 'near', state: 'all', text: '', limit: 60 };
PAGES.lifts = () => {
  const cur = status.current, at = around(), body = [], night = !!cur && !S.net.lifts.some((l) => statusOf(l).k === 'open'); // night: not one runs any more, or not yet
  const again = h('button', { class: 'round', id: 'statusRefresh', 'aria-label': t('refresh'), onclick: () => status.refresh(true) }, svg('refresh', 24));
  if (status.state === 'loading') body.push(box('', 'refresh', t('statusLoad')));
  else if (cur) { const known = S.net.lifts.filter((l) => status.of(l.official)), openN = known.filter((l) => statusOf(l).k === 'open').length; body.push(h('div', { class: 'box', id: 'statusTimes' }, h('div', {}, night ? h('b', {}, t('statusShut', { m: known.filter((l) => status.of(l.official).open).length, n: known.length })) : h('b', {}, h('span', { class: 'big' }, String(openN)), ` ${t('statusOpen', { n: known.length })}`), h('span', { class: 'small' }, `${t('statusChecked', { t: niceStamp(cur.at) })}. ${t('statusFrom')}`)), again)); } else { const none = box('caution', 'warn', t({ stale: 'statusStale', silent: 'statusSilent' }[status.state] || 'statusNo'), S.net.lifts.some((l) => l.day === today()) ? '' : oldHours(S.net.lifts), { id: 'statusNone' }); none.append(again); body.push(none); }
  const sr = L.area === 'sr' ? new Set(['cw', 'ccw'].flatMap((d) => tourLifts(S.net, d).map((x) => x.l.id))) : null, order = { closed: 0, doubt: 0, unknown: 1, outside: 2, open: 2 }, colour = { closed: 'color:var(--sos)', open: 'color:var(--ok)' };
  const list = h('ul', { class: 'cells', id: 'liftList' }), more = h('div', {});
  const draw = () => {
    let all = S.net.lifts.filter((l) => (l.name || l.ref) && (L.area === 'near' || (sr ? sr.has(l.id) : l.area === L.area))).map((l) => ({ l, st: statusOf(l), m: metres(...at, ...l.line[0]) }));
    if (L.text) { const w = fold(L.text); all = all.filter(({ l }) => fold(`${l.name} ${l.ref} ${Object.values(l.names).join(' ')}`).includes(w)); }
    if (cur && L.state !== 'all') all = all.filter(({ st }) => (L.state === 'open' ? st.k === 'open' || (night && st.k === 'outside') : st.k === L.state || (L.state === 'closed' && st.k === 'doubt')));
    all.sort((a, b) => (L.area === 'near' ? a.m - b.m : order[a.st.k] - order[b.st.k] || a.l.name.localeCompare(b.l.name)));
    list.replaceChildren(...all.slice(0, L.limit).map(({ l, st }) => h('li', {}, row({ sign: liftSign(l.type), title: liftName(l), sub: st.k === 'unknown' && !cur ? hoursText(l) : [h('b', { style: colour[st.k] || null }, st.label), ` · ${hoursText(l)}`], more: false, attrs: { 'aria-label': [liftName(l), t(l.type), st.label, hoursText(l)].join(', ') }, onclick: () => showItem(item('lift', l.id), { back: () => open('lifts') }) }))));
    if (!all.length) list.append(h('li', { class: 'pad mute' }, t(cur && L.state === 'closed' && !L.text ? 'allRun' : 'nothing')));
    more.style.minHeight = L.text ? '60vh' : ''; // room to keep the field at the top with one hit
    more.replaceChildren(...(all.length > L.limit ? [btn('', `${t('showAll')} (${all.length - L.limit})`, () => { L.limit += 80; draw(); }, 'plus')] : []));
  };
  draw();
  const input = h('input', { type: 'search', id: 'liftQ', onfocus: () => rise(input), placeholder: t('findLift'), 'aria-label': t('findLift'), autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search', value: L.text, oninput: (e) => { L.text = e.target.value; draw(); rise(input); } });
  body.push(cells(weatherRow(L.area === 'near' || L.area === 'sr' ? areaHere() : L.area, { name: 'lifts' })));
  body.push(chipRow('liftArea', [['near', t('nearMe')], ['sr', t('sellaronda')], ...AREAS.map((a) => [a, areaShort(a)])], L.area, (v) => { L.area = v; L.limit = 60; redraw(); }), cur && seg('liftState', [['all', t('allS')], ['open', t('openS')], ['closed', t('closedS')], ['unknown', t('unknownS')]], L.state, (v) => { L.state = v; redraw(); }), h('label', { class: 'find' }, svg('search', 24), input), list, more, official());
  return { title: t('status'), body, after: (el, fresh) => { if (fresh && (status.state === 'idle' || (status.state !== 'loading' && !status.current && navigator.onLine))) status.refresh(); } };
};

// ---------------------------------------------------------------- emergency
/** The nearest piste and lift of a place, in words. */
export function nearText(lon, lat) {
  if (!S.net) return '';
  const { edges, stations } = locate(S.net, lon, lat, { reach: 400, liftReach: 600 }), e = edges.find((x) => pisteName(pisteOf(x.e.piste))), out = [];
  if (e) { const p = pisteOf(e.e.piste); out.push(`${pisteKind(p.d)} ${pisteName(p)} (${dist(e.d)})`); }
  const st = stations.find((x) => x.l.name || x.l.ref); if (st) out.push(`${t(st.l.type)} ${liftName(st.l)} (${dist(st.d)})`); // a nameless lift helps nobody who has to find the place
  return out.join(', ');
}
/** Where somebody is, in a few words for a list: the lift they sit on, the hut they stand at, the piste under the skis, else what is near. */
export function placeWords(lon, lat, lift = null) {
  if (!S.net) return ''; const l = lift === null ? null : S.net.lifts[lift]; if (l && project(l.line, lon, lat).d < 150) return t('ridingOn', { l: `${t(l.type)} ${l.name ? liftName(l) : ''}`.trim() });
  let hut = null, best = 45; for (const o of S.pois) if (/^(hut|food|bar)$/.test(o.k) && Math.abs(o.p[1] - lat) < 0.001) { const d = metres(...o.p, lon, lat); if (d < best) { best = d; hut = o; } } if (hut) return placeName(hut);
  const e = locate(S.net, lon, lat, { reach: 60, liftReach: 0 }).edges.find((x) => pisteName(pisteOf(x.e.piste))), p = e && pisteOf(e.e.piste); return p ? `${pisteKind(p.d)} ${pisteName(p)}` : nearText(lon, lat).split(', ')[0];
}
const where = () => `${S.pos.lat.toFixed(5)}, ${S.pos.lon.toFixed(5)}`;
/** The parts of the emergency page that change with every step. The buttons to call never move or change. */
function sosPlace() {
  const near = S.pos ? nearText(S.pos.lon, S.pos.lat) : '';
  return S.pos ? h('div', { class: `box ${stale() ? 'late' : ''}` }, h('div', {}, h('b', {}, t('sosWhere')), h('span', { class: 'coords', id: 'coords' }, where()), h('span', { class: 'small' }, [t('accuracy', { m: `${Math.round(S.pos.accuracy)} m` }), S.pos.ele ? t('elevation', { m: `${Math.round(S.pos.ele)} m` }) : '', stale() ? t('gpsStale', { n: Math.max(1, Math.round((Date.now() - S.posAt) / 60000)) }) : ''].filter(Boolean).join(', ')), near && h('span', {}, `${t('sosNear')}: ${near}`)), h('button', { class: 'round', 'aria-label': t('copy'), onclick: (e) => { const b = e.currentTarget; navigator.clipboard?.writeText(where()).then(() => b.replaceChildren(svg('check', 26))); } }, svg('copy', 26)))
    : [box('', 'locate', t('sosWhere'), t('sosNoPos')), btn('main', S.gps === 'wait' ? t('waitGps') : t('gpsUse'), () => { startGps(true); redraw(); }, 'locate', { id: 'sosGps' })];
}
function sosMed() {
  const near = S.pos && [S.pos.lon, S.pos.lat], of = (kinds, limit) => search(S.index, '', { near, kinds, limit }), med = []; // those who treat people first; at most one ambulance station, a defibrillator only within reach, and nobody twice
  if (near && S.index) for (const [list, most] of [[of(['clinic', 'firstaid'], 12), 2], [of(['rescue'], 30).filter((i) => i.poi.s === 'ambulance_station'), 1], [of(['aed'], 3).filter((i) => i.dist < 1000), 1]]) { let n = 0; for (const i of list) if (n < most && !med.some((x) => metres(...x.p, ...i.p) < 60 || (i.name && x.name === i.name))) { med.push(i); n++; } }
  med.sort((a, b) => a.dist - b.dist);
  return med.length ? [head(t('nearestMed')), cells(med.map((i) => row({ sign: kindIcon(i), title: itemName(i), sub: itemSub(i), right: dist(i.dist), onclick: () => showItem(i, { back: () => open('sos') }) }))), quiet(t('firstAidNote'))] : [];
}
let sosAt = 0;
export function sosMoved() {
  const at = document.getElementById('sosPlace'), med = document.getElementById('sosMed');
  if (!at || (S.pos && document.getElementById('coords') && Date.now() - sosAt < 4000)) return;
  sosAt = Date.now(); at.replaceChildren(...[sosPlace()].flat()); med.replaceChildren(...sosMed());
}
PAGES.sos = () => ({ title: t('sosTitle'), body: [
  h('a', { class: 'btn sosbtn', id: 'call112', href: 'tel:112' }, svg('phone', 34), t('sosCall')), h('a', { class: 'btn', href: 'tel:118' }, svg('phone', 26), t('sosCall2')), quiet(t('sosNote')),
  h('div', { id: 'sosPlace', class: 'part' }, sosPlace()), btn('', t('sosSend'), () => app.sendSpot(), 'send', { id: 'sosSend' }),
  head(t('sosSay')), h('ol', { class: 'rows p' }, [t('sosSay1'), t('sosSay2'), t('sosSay3')].map((x) => h('li', {}, x))),
  box('caution', 'warn', '', t('sosMark')), h('div', { id: 'sosMed', class: 'part' }, sosMed())],
});

// ---------------------------------------------------------------- menu, offline, key, sources
const progress = (o, id) => { const p = Math.floor(o.have / Math.max(o.total, 1) * 100); return h('div', { class: 'box', id }, h('div', {}, h('b', {}, t('offlineBusy', { p })), h('div', { class: 'progress', style: 'margin:7px 0 4px' }, h('i', { style: `width:${p}%` })), h('span', { class: 'small' }, t(o.waiting ? 'offlineWait' : 'offlineKeep')))); };
function offlineBox() {
  const m = offline.map, p = offline.photo, out = [];
  if (m.state === 'unsupported') return box('caution', 'warn', t('offlineNo'));
  if (inSafari) out.push(quiet(t('safariWeek')));
  if (m.state === 'ready') out.push(box('good', 'check', t('offlineHave'), t('offlineHaveS'), { id: 'offlineReady' }));
  else if (m.state === 'loading') out.push(progress(m, 'offlineBusy'));
  else {
    if (m.error) out.push(box('late', 'warn', t(m.error === 'full' ? 'offlineFull' : 'offlineFail')));
    out.push(btn(inSafari ? '' : 'main', `${t('offlineGet')} (${mb(Math.max(m.total - m.have, 1e6))})`, () => offline.download('map'), 'save', { id: 'download' }));
  }
  if (p.state === 'ready') out.push(box('good', 'photo', t('offlinePhotoHave')));
  else if (p.state === 'loading') out.push(progress(p, 'photoBusy'));
  else if (p.total) { if (p.error) out.push(box('late', 'warn', t(p.error === 'full' ? 'offlineFull' : 'offlineFail'))); out.push(btn('', `${t('offlinePhoto')} (${mb(Math.max(p.total - p.have, 1e6))})`, () => offline.download('photo'), 'photo', { id: 'downloadPhoto' })); }
  return out;
}
/** On an iPhone the app on the Home Screen has a storage of its own: installing comes first, the download after that and inside it. */
const inSafari = ios && !standalone;
let installPrompt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; redraw('menu', 'install'); });
const install = () => [installPrompt ? btn('', t('installNow'), () => { installPrompt.prompt(); installPrompt = null; redraw(); }, 'save') : h('div', { class: 'cells pad' }, h('ol', { class: 'rows' }, (ios ? t('installIos') : t('installAndroid')).map((x) => h('li', {}, x))))];
PAGES.menu = () => ({
  title: t('menu'), body: [
    !standalone && cells(row({ sign: plainSign('phone2'), title: t('install'), sub: t('installWhy'), attrs: { id: 'toInstall' }, onclick: () => open('install', { menu: true }) })), cells(row({ sign: plainSign('friends'), title: t('friends'), sub: t('friendsS'), attrs: { id: 'menuFriends' }, onclick: () => open('friends', { menu: true }) }), row({ sign: plainSign('speed'), title: t('day'), sub: t('dayS'), attrs: { id: 'menuDay' }, onclick: () => open('day', { menu: true }) }), row({ sign: wxSign(), title: wxName(), sub: t('wxS'), attrs: { id: 'menuWeather' }, onclick: () => open('weather', { back: { name: 'menu' } }) })), head(t('offline')), offlineBox(),
    cells(row({ sign: plainSign('ticket'), title: passName(), sub: t('passT'), attrs: { id: 'menuPass' }, onclick: () => open('pass', { back: { name: 'menu' } }) }), officesRow({ name: 'menu' }), row({ sign: plainSign('home'), title: homeName() || t('homeNone'), sub: t('homeTown'), attrs: { id: 'menuHome' }, onclick: () => open('homepick', { back: 'menu' }) })),
    group(t('language'), seg('lang', LANGS, getLang(), (l) => { setLang(l); saved.set('lang', l); app.langChanged(); redraw(); })),
    cells(toggle('gpsUse', S.gps !== 'off', t('gpsUse'), t('gpsPrivate'), (v) => { if (v) startGps(); else { stopGps(); app.gpsOff(); } redraw(); }), toggle('solid', saved.get('solid'), t('solid'), t('solidS'), (v) => { saved.set('solid', v || null); app.changed(); redraw(); }), row({ sign: plainSign('key'), title: t('legend'), attrs: { id: 'btnLegend' }, onclick: () => open('legend') }), row({ sign: plainSign('peaks'), title: t('areas'), attrs: { id: 'btnAreas' }, onclick: () => open('areas') }), row({ sign: plainSign('mistake'), title: t('wrongT'), sub: t('wrongS'), attrs: { id: 'menuWrong' }, onclick: () => open('wrong', { back: () => open('menu') }) }), row({ sign: plainSign('info'), title: t('aboutT'), attrs: { id: 'btnAbout' }, onclick: () => open('about', { menu: true }) }))],
});
PAGES.areas = () => {
  const sum = new Map(AREAS.map((a) => [a, { l: 0, m: 0 }]));
  for (const l of S.net.lifts) if (sum.has(l.area)) sum.get(l.area).l++;
  for (const p of S.net.pistes) if (sum.has(p.area) && !p.freeride && !p.foot) sum.get(p.area).m += p.len;
  return { title: t('areas'), back: () => open('menu'), body: [cells(AREAS.map((a) => row({ sign: plainSign('peaks'), title: areaName(a), sub: t('areaFacts', { l: sum.get(a).l, k: Math.round(sum.get(a).m / 1000) }), onclick: () => showArea(a) }))), quiet(t('areasNote'))] };
};
PAGES.legend = () => {
  const ln = (css) => h('span', { style: `display:block;width:54px;border-top:${css}` }), im = (n) => h('span', { class: 'sign pic' }, h('img', { src: iconUrl(n), alt: '' })), line = (icon, text) => h('li', { class: 'key-l' }, h('span', {}, icon), h('span', {}, text));
  return { title: t('legend'), back: () => open('menu'), body: [h('ul', { class: 'cells' }, [1, 2, 3].map((d) => line(pisteSign(d), `${t(`d${d}c`)}: ${t({ 1: 'easy', 2: 'medium', 3: 'hard' }[d])}`)), line(pisteSign(0), t('diffUnknown')), line(ln('8px solid #ff7a00'), t('lgSr')), line(ln('8px solid #00963f'), t('lgSrc')), line(ln('5px solid #6a1b9a'), t('lgLift')), line(h('span', { style: 'display:block;width:54px;height:8px;border-radius:4px;box-sizing:border-box;background:#ffe9a3;border:2px solid #0d2347' }), t('lgTrace')), line(ln('4px dashed #5f6670'), t('lgConn')), line(ln('4px dotted #a65300'), t('lgFree')), line(ln('5px solid #a9b1bb'), t('lgOff'))),
    h('ul', { class: 'cells' }, line(im('hut'), t('lgHut')), line(im('food'), t('lgFood')), line(im('stay'), t('lgStay')), line(im('star'), t('lgStar')), line(im('bar'), t('lgBar')), line(im('toilets'), t('lgWc')), line(im('tickets'), t('lgPass')), line(im('medical'), t('lgMed')), line(im('aed'), t('lgAed')), line(im('rescue'), t('lgRescue')), line(im('pharmacy'), t('lgPharm')))] };
};
/** What has to be read once, in one place. Where the data come from, with the full credits, has a page of its own. */
PAGES.about = (arg = {}) => ({ title: t('aboutT'), back: arg.menu && (() => open('menu')), body: [
  h('ul', { class: 'cells', id: 'safety' }, [t('signsFirst'), t('closing'), t('introLaw')].map((x) => h('li', { class: 'pad' }, x)), h('li', {}, linkRow('https://bollettini.aineva.it/', t('avalancheLink'), 'AINEVA'))),
  cells(row({ sign: plainSign('info'), title: t('licences'), sub: '© OpenStreetMap, Dolomiti Superski, Copernicus', attrs: { id: 'btnLicences' }, onclick: () => open('licences', { from: arg }) }), row({ sign: plainSign('home'), title: t('housesT'), sub: t('housesS'), attrs: { id: 'btnHouses' }, onclick: () => open('houses', { from: arg }) })), quiet(t('notOfficial'))] });
PAGES.licences = (arg = {}) => {
  const a = (u, n) => h('a', { class: 'link', href: u, target: '_blank', rel: 'noopener noreferrer' }, n), osm = () => ['© ', a('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors'), ' (ODbL)'], hub = () => [' / ', a('https://opendatahub.com', 'Open Data Hub'), ' (CC0)'], from = (what, ...x) => h('li', { class: 'pad' }, h('b', {}, what), h('span', { class: 'mute src' }, x));
  return { title: t('licences'), back: arg.from && (() => open('about', arg.from)), body: [h('ul', { class: 'cells', id: 'sources' }, from(t('srcMap'), osm(), `, ${niceDate(S.net.osm)}`), from(t('srcLifts'), 'Dolomiti Superski', hub()), from(t('weather'), 'Landeswetterdienst Südtirol / Ufficio Meteorologia Alto Adige', hub()), from(t('camsT'), 'Dolomiti Superski', hub()), from(t('chStay'), osm(), ', LTS, ', a('https://overturemaps.org', 'Overture Maps Foundation'), hub()), from(t('eatT'), osm(), ', Overture Maps', ', LTS (Landesverband der Tourismusorganisationen Südtirols)', hub()),
    from(t('srcPhoto'), 'Contains modified Copernicus Sentinel data 2026', `. ${t('photoNote')}. `, 'Provincia Autonoma di Bolzano 2023 (CC0), Provincia Autonoma di Trento 2015 (CC BY 4.0)'),
    from(t('srcRelief'), a('https://mapterhorn.com/attribution', 'Mapterhorn'), ': Autonome Provinz Bozen – Südtirol (CC0); © Provincia Autonoma di Trento (CC BY 2.5 IT); TINITALY 1.1, INGV (CC BY 4.0, doi:10.13127/tinitaly/1.1); BEV, Land Kärnten, Land Salzburg, Regione Lombardia (CC BY 4.0); produced using Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA; all rights reserved'),
    from(t('srcCode'), a('https://maplibre.org', 'MapLibre GL JS'), ' (BSD-3-Clause), ', a('https://github.com/paulmillr/noble-secp256k1', 'noble-secp256k1'), ' (MIT), Noto Sans (SIL OFL 1.1)'))] };
};
const introDone = () => { saved.set('intro', 1); close(); offline.offer = inSafari || ['partial', 'unknown'].includes(offline.map.state); if (!S.net || !app.readLink()) offline.changed(); }; // next: put it on the Home Screen, or download. Tapped before the list of files was there, or with the page of a link first, it comes a moment later
PAGES.install = (arg = {}) => ({ title: t(standalone ? 'offline' : 'install'), sub: standalone ? null : t('installWhy'), back: arg.menu && (() => open('menu')), body: [!standalone && install(), !inSafari && !arg.menu && [!standalone && head(t('offline')), offlineBox()]], foot: !arg.menu && btn('main', t('toTheMap'), close, 'peaks') });
PAGES.intro = () => ({ title: t('introT'), close: introDone, body: [box('', 'warn', t('signsFirst'), t('introPlan')), cells(row({ sign: plainSign('ticket'), title: passName(), sub: t('passT'), onclick: () => open('pass', { back: { name: 'intro' } }) })), group(t('language'), seg('introLang', LANGS, getLang(), (l) => { setLang(l); saved.set('lang', l); app.langChanged(); redraw(); }))], foot: btn('main', t('introOk'), introDone, 'check', { id: 'introOk' }) });
