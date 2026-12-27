// The interface. Positions live in memory only: they are never written to storage and never sent.
import { buildNet, metres } from './net.js';
import { buildAdjacency, liftWindow, locate, project } from './router.js';
import { planRoute, planSellaronda, wayHome, inSeason } from './plan.js';
import { buildIndex, search, fold } from './search.js';
import { crossings, missedLift, planTour, tourLifts, findHomes, DEADLINE, CAUTION } from './tour.js';
import { follow } from './progress.js';
import { rome, hm, nextDay, plannedStart } from './time.js';
import { loadJson } from './store.js';
import { t, setLang, getLang, liftNoun } from './i18n.js';
import { Status, OFFICIAL_PAGE, OFFICIAL_PAGE_IT } from './status.js';
import { Offline } from './offline.js';
import { h, svg, dist, mb } from './ui.js';

const $ = (id) => document.getElementById(id);
const saved = { get(k) { try { return JSON.parse(localStorage.getItem(`ski.${k}`)); } catch { return null; } }, set(k, v) { try { if (v === null) localStorage.removeItem(`ski.${k}`); else localStorage.setItem(`ski.${k}`, JSON.stringify(v)); } catch { /* private mode */ } } };
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

setLang(saved.get('lang') || ((navigator.language || 'en').toLowerCase().startsWith('it') ? 'it' : 'en'));

// ---------------------------------------------------------------- state
const today = () => rome().date;
const S = {
  net: null, adj: null, pois: null, index: null, map: null, mapState: 'loading',
  max: saved.get('max') || 2, home: saved.get('home'), shut: { lifts: new Set(), pistes: new Set() },
  gps: 'off', follow: false, compass: null, pos: null, posAt: 0, gpsError: null, watch: null,
  from: { type: 'gps' }, to: null, when: null, route: null, routeTo: null, nav: null, homeInfo: null, homeAfter: null,
  dir: 'cw', srFrom: { type: 'gps' }, sheet: null, resume: null, homeHint: true, update: null,
};
{
  const c = saved.get('shut');
  if (c && c.date === today()) S.shut = { lifts: new Set(c.lifts), pistes: new Set(c.pistes) }; else saved.set('shut', null);
  const r = saved.get('dest');
  if (r && r.date === today()) S.resume = r; else saved.set('dest', null);
}
const saveShut = () => saved.set('shut', S.shut.lifts.size + S.shut.pistes.size ? { date: today(), lifts: [...S.shut.lifts], pistes: [...S.shut.pistes] } : null);
const status = new Status(() => { refreshSheet('status', 'place'); });
const offline = new Offline(() => { renderTop(); refreshSheet('menu', 'offline'); });

// ---------------------------------------------------------------- names
const liftOf = (id) => S.net.lifts[id], pisteOf = (id) => S.net.pistes[id];
const withNo = (name, ref) => (!ref ? name : !name ? t('liftNo', { n: ref }) : ` ${fold(name)} `.includes(` ${fold(ref)} `) ? name : `${name} (${ref})`);
const liftName = (l) => withNo(l.name, l.ref) || t(l.type);
const pisteName = (p) => withNo(p.name, p.ref);
const placeName = (o) => (o.nm && (o.nm.it || o.nm[getLang()])) || o.n;
const niceDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString(getLang() === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const niceStamp = (ms) => { const r = rome(new Date(ms)); return r.date === today() ? hm(r.min) : `${niceDate(r.date)}, ${hm(r.min)}`; };
const diffIcon = (d) => h('span', { class: `diff d${d}`, role: 'img', 'aria-label': t(`d${d}`) }, h('i', {}, { 1: '', 2: '', 3: '', 0: '?' }[d]));
const ICON_FOR = { hut: 'hut', bivouac: 'bivouac', food: 'food', bar: 'bar', toilets: 'toilets', clinic: 'medical', doctor: 'medical', firstaid: 'medical', pharmacy: 'pharmacy', rescue: 'rescue', aed: 'aed' };
const iconCache = {};
function kindIcon(item) {
  if (item.kind === 'lift') return h('span', { class: 'liftic' }, svg('lift', 26));
  if (item.kind === 'piste') return h('span', { class: 'ic' }, diffIcon(item.d));
  const n = ICON_FOR[item.kind];
  if (n && S.mapModule) return h('span', { class: 'ic' }, h('img', { src: iconCache[n] ||= S.mapModule.iconUrl(n), alt: '' }));
  return h('span', { class: 'ic' }, svg('flag', 26));
}
function itemName(i) {
  if (!i) return t('choose');
  if (i.type === 'gps') return t('myPos');
  if (i.type === 'home') return i.name;
  if (i.type === 'lift') return liftName(liftOf(i.id));
  if (i.type === 'piste') return pisteName(pisteOf(i.id));
  return placeName(S.pois[i.id]) || t(i.kind);
}
function itemSub(i) {
  const bits = [i.kind === 'lift' ? t(i.sub) : i.kind === 'piste' ? t('pisteOf', { c: t(`d${i.d}`) }) : t(i.kind)];
  if (i.area && i.area !== 'other') bits.push(t(i.area));
  return bits.join(' · ');
}
const item = (type, id) => S.index.find((i) => i.type === type && i.id === id) || (type === 'lift' ? { type, kind: 'lift', id, sub: liftOf(id).type, p: [S.net.nodes[liftOf(id).a].lon, S.net.nodes[liftOf(id).a].lat] } : { type, kind: 'piste', id, d: pisteOf(id).d, p: S.net.edges[pisteOf(id).edges[0]].line[0] });
const homePlaces = () => findHomes(S.index);
const homeItem = () => { const e = S.home && homePlaces().find((x) => x.n === S.home); return e ? e.i : null; };
const homeName = () => { const i = homeItem(); return i ? itemName(i) : ''; };

// ---------------------------------------------------------------- skeleton
const ui = $('ui');
ui.append(h('div', { id: 'top' }), h('div', { id: 'side' }), h('div', { id: 'bar' }));
function setDock() { // side buttons sit above whatever is at the bottom
  const el = $('nav') || $('bar');
  if (el) document.documentElement.style.setProperty('--dock', `${innerWidth >= 700 ? 70 : el.offsetHeight}px`);
}
addEventListener('resize', setDock);

function toast(msg, ms = 5000) {
  $('toast')?.remove();
  const el = h('div', { id: 'toast', role: 'status' }, msg); ui.append(el);
  clearTimeout(toast.timer); toast.timer = setTimeout(() => el.remove(), ms);
}

function renderSide() {
  const three = S.map && S.map.is3d, gps = S.gps;
  $('side').replaceChildren(...[
    S.nav && h('button', { class: 'round sos', id: 'navSos', 'aria-label': t('sosTitle'), onclick: () => openSheet('sos') }, svg('phone', 30)),
    h('button', { class: `round${three ? ' on' : ''}`, id: 'btn3d', 'aria-label': t(three ? 'view2d' : 'view3d'), onclick: () => S.map?.toggle3d() }, three ? '2D' : '3D'),
    h('button', { class: `round${S.follow ? ' on' : ''}${gps === 'wait' ? ' wait' : ''}`, id: 'btnGps', 'aria-label': t('locate'), 'aria-pressed': String(gps !== 'off'), onclick: tapLocate }, svg('locate', 32)),
    h('button', { class: 'round zoom', id: 'zoomIn', 'aria-label': t('zoomIn'), onclick: () => S.map?.zoomBy(1) }, svg('plus')),
    h('button', { class: 'round zoom', id: 'zoomOut', 'aria-label': t('zoomOut'), onclick: () => S.map?.zoomBy(-1) }, svg('minus')),
  ].filter(Boolean));
  $('side').classList.toggle('nav', !!S.nav);
}
function renderBar() {
  $('bar').classList.toggle('hidden', !!S.nav);
  $('bar').replaceChildren(
    h('div', { class: 'tabs' },
      h('button', { id: 'tabRoute', onclick: () => openSheet('directions') }, svg('route'), t('directions')),
      h('button', { id: 'tabSr', onclick: () => openSheet('sellaronda') }, svg('loop'), t('sellaronda')),
      h('button', { id: 'tabLifts', onclick: () => openSheet('status') }, svg('lift'), t('lifts')),
      h('button', { id: 'tabSos', class: 'sos', onclick: () => openSheet('sos') }, svg('phone'), t('sos'))),
    h('div', { class: 'note' }, h('span', {}, t('signsFirst')), h('button', { onclick: () => openSheet('about') }, '© OpenStreetMap')));
  requestAnimationFrame(setDock);
}

function banner(cls, icon, text, onclick) {
  const kids = [svg(icon, 30), h('span', { class: 'grow' }, text)];
  return onclick ? h('button', { class: `banner ${cls}`, onclick }, kids) : h('div', { class: `banner ${cls}`, role: cls === 'late' ? 'alert' : 'status' }, kids);
}
function passBanner(p, home) {
  if (!p) return null;
  if (!p.ok) return banner('late', 'warn', t('homeNo', { h: home }), () => openSheet('directions'));
  if (!p.pass) return null;
  const v = { p: p.pass.name, t: hm(p.pass.time) };
  if (p.pass.time > DEADLINE) return banner('late', 'warn', t('passLate', v));
  if (p.pass.time > CAUTION) return banner('caution', 'warn', t('passCaution', v));
  return banner('ok', 'ok', t('passOk', v));
}
function renderTop() {
  const top = $('top'), kids = [];
  if (!S.nav) kids.push(h('div', { class: 'searchbar' },
    h('button', { class: 'find', id: 'btnSearch', onclick: () => openSheet('search') }, svg('search'), h('span', {}, t('search'))),
    h('button', { class: 'menu', id: 'btnMenu', 'aria-label': t('menu'), onclick: () => openSheet('menu') }, svg('menu'))));
  if (S.mapState === 'loading') kids.push(banner('info', 'info', t('loading')));
  if (S.mapState === 'nowebgl') kids.push(banner('caution', 'warn', t('noWebgl')));
  if (S.mapState === 'fail') kids.push(banner('late', 'warn', t('loadFail'), () => location.reload()));
  if (S.update && !S.nav) kids.push(banner('info', 'down', `${t('update')}. ${t('updateNow')}`, () => { S.update.postMessage('update'); }));
  const miss = S.nav && S.nav.route.useHours && missedLift(S.nav.route.legs, S.nav.route.date, navDelta(), navAt());
  if (miss) kids.push(banner('late', 'warn', t('missLift', { l: liftName(miss.lift), t: hm(miss.time) })));
  const worst = worstPass();
  if (worst) kids.push(passBanner(worst, homeName()));
  else if (S.gps === 'on' && !S.home && S.homeHint && !S.nav) kids.push(banner('info', 'home', t('setHome'), () => { S.homeHint = false; openSheet('homepick'); }));
  if (S.gps === 'on' && S.pos && stale()) kids.push(banner('caution', 'locate', t('gpsStale', { n: Math.max(1, Math.round((Date.now() - S.posAt) / 60000)) })));
  if (S.resume && !S.nav && S.net) {
    const r = S.resume;
    kids.push(h('div', { class: 'banner info' }, h('span', { class: 'grow' }, t('resume', { n: r.tour ? t('sellaronda') : itemName(item(r.type, r.id)) })),
      h('button', { class: 'btn small main', style: 'width:auto', onclick: resumeRoute }, t('yes')), h('button', { class: 'btn small', style: 'width:auto', onclick: () => { S.resume = null; saved.set('dest', null); renderTop(); } }, t('no'))));
  }
  top.replaceChildren(...kids.filter(Boolean));
}
const stale = () => Date.now() - S.posAt > 60000;

/** The most urgent of: last pass on the route being followed, and last pass on the way home. */
function worstPass() {
  const c = [];
  const min = rome().min;
  if (S.nav) {
    const p = navPass();
    if (p) c.push({ ok: true, pass: p });
    if (S.homeAfter && S.home) c.push(S.homeAfter.ok ? { ok: true, pass: S.homeAfter.pass && { ...S.homeAfter.pass, time: S.homeAfter.pass.time + navDelta() } } : S.homeAfter);
  } else if (S.gps === 'on' && S.homeInfo && min > 7 * 60 && min < 18 * 60) c.push(S.homeInfo);
  const w = (x) => (!x.ok ? 1e6 : x.pass ? x.pass.time : -1);
  c.sort((a, b) => w(b) - w(a));
  return c[0] && (c[0].pass || !c[0].ok) ? c[0] : null;
}

// ---------------------------------------------------------------- sheets
const SHEETS = {};
function openSheet(name, arg) {
  S.sheet = { name, arg, prev: S.sheet && S.sheet.name !== name ? S.sheet : null };
  drawSheet(true);
}
function closeSheet() { S.sheet = null; $('sheet')?.remove(); S.map?.setPicked(null); document.activeElement?.blur?.(); }
function refreshSheet(...names) { if (S.sheet && names.includes(S.sheet.name)) drawSheet(false); }
function drawSheet(fresh) {
  if (!S.sheet || !S.net) return;
  const { name, arg } = S.sheet, def = SHEETS[name](arg), old = $('sheet'), top = !fresh && old ? old.querySelector('.body').scrollTop : 0;
  const el = h('section', { id: 'sheet', class: def.full ? 'full' : '', role: 'dialog', 'aria-label': def.title },
    h('header', {}, h('h2', {}, def.title), h('button', { class: 'icon', id: 'btnClose', 'aria-label': t('close'), onclick: def.onclose || closeSheet }, svg('close'))),
    h('div', { class: 'body' }, def.body));
  if (old) old.replaceWith(el); else ui.append(el);
  if (top) el.querySelector('.body').scrollTop = top;
  if (def.after) def.after(el);
}
const btn = (cls, label, onclick, icon, attrs) => h('button', { class: `btn ${cls}`, onclick, ...attrs }, icon && svg(icon), h('span', {}, label));
const link = (href, label) => h('a', { class: 'btn small', href, target: '_blank', rel: 'noopener noreferrer' }, label);
const officialLink = () => link(getLang() === 'it' ? OFFICIAL_PAGE_IT : OFFICIAL_PAGE, t('statusOpenPage'));

// ----- search and choosing a place
const CHIPS = [['chHut', ['hut']], ['chLift', ['lift']], ['chWc', ['toilets']], ['chMed', ['clinic', 'firstaid', 'doctor', 'rescue', 'aed', 'pharmacy']], ['chFood', ['food']], ['chBar', ['bar']], ['chTown', ['town']]];
let query = '', chip = null;
SHEETS.search = (arg) => {
  const choose = arg && arg.choose, near = S.pos && !stale() ? [S.pos.lon, S.pos.lat] : S.map ? S.map.center() : null;
  const list = h('ul', { class: 'list', id: 'results' });
  const fill = () => {
    const kinds = chip === null ? null : CHIPS[chip][1];
    const items = query.trim() || kinds ? search(S.index, query, { near, kinds: kinds || undefined, limit: 40 }) : homePlaces().map((x) => ({ ...x.i, dist: null }));
    const rows = items.map((i) => h('li', {}, h('button', { class: 'item', onclick: () => { document.activeElement.blur(); if (choose) choose(i); else showItem(i); } }, kindIcon(i), h('span', { class: 't' }, h('b', {}, itemName(i)), h('span', {}, itemSub(i))), i.dist !== null && near ? h('span', { class: 'r' }, dist(i.dist)) : null)));
    if (choose && !query && chip === null && arg.gps) rows.unshift(h('li', {}, h('button', { class: 'item', id: 'pickGps', onclick: () => { startGps(); choose({ type: 'gps' }); } }, h('span', { class: 'ic' }, svg('locate')), h('span', { class: 't' }, h('b', {}, t('myPos')), h('span', {}, t('gpsPrivate'))))));
    list.replaceChildren(...(rows.length ? rows : [h('li', { class: 'mute', style: 'padding:16px 0' }, t('nothing'))]));
  };
  const input = h('input', { type: 'search', id: 'q', placeholder: t('search'), 'aria-label': t('search'), autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search', value: query, oninput: (e) => { query = e.target.value; fill(); } });
  const chips = h('div', { class: 'chips' }, CHIPS.map(([k], i) => h('button', { 'aria-pressed': String(chip === i), onclick: (e) => { chip = chip === i ? null : i; [...e.currentTarget.parentNode.children].forEach((b, j) => b.setAttribute('aria-pressed', String(j === chip))); fill(); } }, t(k))));
  fill();
  return { title: arg && arg.title ? arg.title : t('search'), full: true, body: [input, chips, list], onclose: () => { query = ''; chip = null; if (arg && arg.back) openSheet(arg.back); else closeSheet(); }, after: () => { if (!chip && !ios) input.focus(); } };
};
function choosePlace(title, back, gps, done) { query = ''; chip = null; openSheet('search', { title, back, gps, choose: (i) => { done(i); query = ''; chip = null; openSheet(back); } }); }

function linesOf(i) {
  if (i.type === 'lift') return [liftOf(i.id).line];
  if (i.type === 'piste') return pisteOf(i.id).edges.map((e) => S.net.edges[e].line);
  return null;
}
function showItem(i, fly = true) {
  openSheet('place', i);
  const lines = linesOf(i);
  S.follow = false; renderSide();
  if (!S.map) return;
  S.map.setPicked(lines);
  if (!fly) return;
  if (lines) S.map.fit(lines.flat(), 380); else S.map.fly(i.p, i.kind === 'town' ? 13.4 : 15.3, 260);
}

// ----- lift status wording
function statusOf(l) {
  const w = liftWindow(l, today()), now = rome().min, r = status.of(l.official);
  if (r && !r.open) return { k: 'closed', label: t('repClosed'), cls: 'badbox', r };
  if (r && r.open && w.known && w.open && (now < w.from || now > w.to)) return { k: 'outside', label: t('outside'), cls: '', r };
  if (r && r.open) return { k: 'open', label: t('repOpen'), cls: 'okbox', r };
  return { k: 'unknown', label: t('repUnknown'), cls: '' };
}
function hoursText(l, date = today()) {
  const w = liftWindow(l, date);
  if (!w.known) return t('hoursUnknown');
  if (!w.open) return t('notToday');
  return w.spans.map(([a, b]) => `${hm(a)}–${hm(b)}`).join(', ');
}

// ----- place details
SHEETS.place = (i) => {
  const rows = [], add = (k, v) => { if (v !== null && v !== undefined && v !== '') rows.push(h('dt', {}, k), h('dd', {}, v)); };
  const body = [];
  let names = [];
  if (i.type === 'lift') {
    const l = liftOf(i.id), st = statusOf(l), shut = S.shut.lifts.has(l.id);
    names = Object.values(l.names);
    body.push(h('div', { class: 'row' }, h('span', { class: 'liftic', style: 'flex:none' }, svg('lift', 26)), h('b', { style: 'align-self:center' }, itemSub(i))));
    if (shut) body.push(h('div', { class: 'badbox' }, t('avoiding')));
    body.push(h('div', { class: st.cls || 'warnbox' }, st.label, st.r ? ` (${t('changed', { t: niceStamp(st.r.changed) })})` : '', h('div', { class: 'small', style: 'font-weight:500' }, st.k === 'unknown' ? t('openInfo') : t('statusFrom'))));
    add(t('hours'), `${hoursText(l)}${l.hours.length ? ` (${t('asOf', { d: niceDate(S.net.hoursDate) })})` : ''}`);
    add(t('rideTime'), `${Math.round(l.min)} ${t('min')}${l.estimated ? ` (${t('estimated')})` : ''}`);
    add(t('length'), dist(l.len)); add(t('vertical'), `${Math.abs(Math.round(l.dz))} m`);
    add(t('whichWay'), t(l.two ? 'bothWays' : 'upOnly'));
    body.push(h('dl', {}, rows), goButtons(i), btn('small', t(shut ? 'avoiding' : 'avoidLift'), () => { S.shut.lifts[shut ? 'delete' : 'add'](l.id); saveShut(); drawSheet(false); }, shut ? 'back' : 'warn'), officialLink());
  } else if (i.type === 'piste') {
    const p = pisteOf(i.id), shut = S.shut.pistes.has(p.id), r = status.of(p.official);
    names = Object.values(p.names);
    body.push(h('div', { class: 'row' }, h('span', { style: 'flex:none' }, diffIcon(p.d)), h('b', { style: 'align-self:center' }, itemSub({ ...i, area: p.area }))));
    if (p.freeride) body.push(h('div', { class: 'badbox' }, t('freerideNote')));
    if (p.dOfficial && p.dOsm && p.dOfficial !== p.dOsm) body.push(h('div', { class: 'warnbox' }, t('diffConflict', { a: t(`d${p.dOsm}`), b: t(`d${p.dOfficial}`), c: t(`d${p.d}`) })));
    if (!p.d) body.push(h('div', { class: 'warnbox' }, t('diffUnknown')));
    if (shut) body.push(h('div', { class: 'badbox' }, t('avoidingPiste')));
    if (r) body.push(h('div', { class: r.open ? 'okbox' : 'badbox' }, t(r.open ? 'repOpen' : 'repClosed'), ` (${t('changed', { t: niceStamp(r.changed) })})`, h('div', { class: 'small', style: 'font-weight:500' }, t('statusFrom'))));
    else body.push(h('div', { class: 'warnbox' }, `${t('repUnknown')}. `, t('openInfo')));
    const es = p.edges.map((e) => S.net.edges[e]);
    add(t('length'), dist(p.len)); add(t('vertical'), `${Math.round(Math.max(...es.map((e) => S.net.nodes[e.a].ele)) - Math.min(...es.map((e) => S.net.nodes[e.b].ele)))} m`);
    body.push(h('dl', {}, rows));
    if (!p.freeride) body.push(goButtons(i), btn('small', t(shut ? 'avoidingPiste' : 'avoidPiste'), () => { S.shut.pistes[shut ? 'delete' : 'add'](p.id); saveShut(); drawSheet(false); }, shut ? 'back' : 'warn'));
    body.push(officialLink());
  } else {
    const o = S.pois[i.id];
    names = Object.values(o.nm || {});
    body.push(h('div', { class: 'row' }, h('span', { style: 'flex:none' }, kindIcon(i)), h('b', { style: 'align-self:center' }, itemSub(i))));
    if (['hut', 'food', 'bar', 'pharmacy', 'doctor', 'clinic'].includes(o.k)) body.push(h('p', { class: 'mute' }, t('openUnknown')));
    if (o.k === 'toilets') body.push(h('p', { class: 'mute' }, o.c ? t('wcCustomers') : t('wcUnknown')));
    if (['clinic', 'doctor', 'rescue', 'firstaid', 'aed'].includes(o.k)) body.push(h('div', { class: 'warnbox' }, t('firstAidNote')));
    if (o.z) add('', t('height', { m: `${o.z} m` }));
    if (o.d !== undefined && !['town', 'hamlet'].includes(o.k)) add('', t('fromPiste', { m: dist(o.d) }));
    body.push(h('div', {}, rows.filter((x) => x.tagName === 'DD')), goButtons(i));
  }
  const title = itemName(i), other = [...new Set(names)].filter((n) => n && !fold(title).includes(fold(n)));
  if (other.length) body.unshift(h('p', { class: 'mute' }, other.join(' · ')));
  return { title, body };
};
function goButtons(i) {
  return h('div', { class: 'row' },
    btn('main', t('toHere'), () => { S.to = i; S.route = null; if (S.from.type === 'gps') startGps(); openSheet('directions'); }, 'route', { id: 'goHere' }),
    btn('', t('fromHere'), () => { S.from = i; S.route = null; openSheet('directions'); }, 'flag'));
}

// ----- directions form
const field = (label, ...kids) => h('div', { class: 'field' }, h('span', {}, label), kids);
const pickBtn = (id, i, onclick) => h('button', { class: 'pickbtn', id, onclick }, itemName(i));
function maxPicker() {
  return field(t('maxDiff'), h('div', { class: 'seg', id: 'maxDiff' }, [1, 2, 3].map((d) => h('button', { 'aria-pressed': String(S.max === d), onclick: () => { S.max = d; saved.set('max', d); drawSheet(false); } }, diffIcon(d), t(`d${d}c`)))));
}
function when() { return S.when || plannedStart(rome()); }
function whenPicker() {
  const w = when(), now = rome(), tm = nextDay(now.date);
  return field(t('leave'), h('div', { class: 'row' },
    h('select', { id: 'day', 'aria-label': t('leave'), onchange: (e) => { S.when = { date: e.target.value, min: w.min, now: false }; if (e.target.value === 'now') S.when = { ...rome(), now: true, fixed: true }; drawSheet(false); } },
      h('option', { value: 'now', selected: !!w.now }, t('now')), h('option', { value: now.date, selected: !w.now && w.date === now.date }, t('today')), h('option', { value: tm, selected: w.date === tm }, t('tomorrow'))),
    h('input', { type: 'time', id: 'time', 'aria-label': t('leave'), value: hm(w.min), onchange: (e) => { const m = /^(\d\d):(\d\d)/.exec(e.target.value); if (m) { S.when = { date: w.date, min: +m[1] * 60 + +m[2], now: false }; drawSheet(false); } } })));
}
const startTime = () => { const w = when(); return w.now ? { ...rome(), now: true } : w; };
function closedNow(date) { // reported closures count for today only; closures marked by the user always count
  const lifts = new Set(S.shut.lifts), pistes = new Set(S.shut.pistes);
  if (date === today() && status.current) {
    for (const l of S.net.lifts) { const r = status.of(l.official); if (r && !r.open) lifts.add(l.id); }
    for (const p of S.net.pistes) { const r = status.of(p.official); if (r && !r.open) pistes.add(p.id); }
  }
  return { closed: lifts, closedPistes: pistes };
}
const placeOf = (i) => (i.type === 'gps' ? (S.pos ? { type: 'gps', p: [S.pos.lon, S.pos.lat] } : null) : i);

SHEETS.directions = () => ({
  title: t('directions'), full: true, body: [
    field(t('from'), pickBtn('from', S.from, () => choosePlace(t('from'), 'directions', true, (i) => { S.from = i; }))),
    field(t('to'), pickBtn('to', S.to, () => choosePlace(t('to'), 'directions', false, (i) => { S.to = i; }))),
    S.to && S.from.type !== 'gps' ? btn('small', t('swap'), () => { [S.from, S.to] = [S.to, S.from]; drawSheet(false); }, 'swap') : null,
    maxPicker(), whenPicker(),
    S.fail ? failBox(S.fail) : null,
    btn('go', t('find'), findRouteNow, 'route', { id: 'find', disabled: !S.to }),
    h('div', { class: 'warnbox small' }, t('checkOpen')),
  ],
});
function failBox(f) {
  const c = f.needs ? t(`d${f.needs}`) : '', at = f.at !== null && f.at !== undefined ? liftName(liftOf(f.at)) : '';
  const text = { none: t('nrNone'), difficulty: t('nrDifficulty', { c }), hours: t('nrHours'), closed: t('nrClosed'), far: t('nrFar'), offnet: t('nrOff'), unsafe: t('nrUnsafe'), needGps: t('needGps'), tour: t('nrTour') }[f.reason];
  const more = f.reason !== 'tour' ? '' : f.detail === 'closed' ? t('nrTourAt', { l: at, t: hm(f.time) }) : at ? t('nrTourLift', { l: at }) : '';
  if (f.reason === 'near') return h('div', { class: 'okbox', id: 'noRoute' }, t('nrNear', { m: dist(f.distance) }));
  return h('div', { class: 'badbox', id: 'noRoute', role: 'alert' }, f.reason === 'needGps' ? '' : `${t('noRoute')}. `, text, ' ', more);
}
async function needPosition() {
  if (S.pos && !stale()) return true;
  startGps();
  for (let i = 0; i < 60 && !S.pos && S.gps !== 'off'; i++) await new Promise((r) => setTimeout(r, 250));
  return !!S.pos;
}
async function run(kind, plan, from) {
  S.fail = null;
  const button = $('find') || $('findRest'); if (button) { button.disabled = true; }
  if (from.type === 'gps' && !(await needPosition())) S.fail = { reason: 'needGps' };
  else {
    if (navigator.onLine && startTime().date === today()) await Promise.race([status.refresh(), new Promise((r) => setTimeout(r, 3000))]);
    const w = startTime();
    const r = plan(placeOf(from), { max: S.max, date: w.date, min: w.min, ...closedNow(w.date) });
    if (r.ok) { S.route = r; S.routeFrom = from; afterHome(); S.map?.setRoute(r); S.map?.setPicked(null); openSheet('route'); S.map?.fit(r.legs.flatMap((l) => l.line || []), 380); return; }
    S.fail = r;
  }
  openSheet(kind);
  document.querySelector('#noRoute')?.scrollIntoView({ block: 'center' });
}
function findRouteNow() { S.routeTo = S.to; return run('directions', (from, o) => planRoute(S.net, S.adj, from, S.to, o), S.from); }
/** Reaching a place is only half the day: check the way home from there as well. */
function afterHome() {
  const home = homeItem(), r = S.route;
  S.homeAfter = null;
  if (!home || r.tour || !S.routeTo || (S.routeTo.type === home.type && S.routeTo.id === home.id)) return;
  if (S.routeTo.kind === 'town' && metres(...S.routeTo.p, ...home.p) < 1500) return;
  S.homeAfter = wayHome(S.net, S.adj, S.routeTo, home, { max: S.max, date: r.date, min: r.arrive, ...closedNow(r.date) });
}

// ----- Sellaronda
SHEETS.sellaronda = () => ({
  title: t('sellaronda'), full: true, body: [
    h('p', {}, t('srIntro')), h('div', { class: 'warnbox' }, t('srRule')),
    field(t('whichWay'), h('div', { class: 'seg dir', id: 'dir' }, [['cw', 'orange', '#c04e00'], ['ccw', 'green', '#006b2c']].map(([d, c, col]) => h('button', { 'aria-pressed': String(S.dir === d), onclick: () => { S.dir = d; drawSheet(false); } }, h('span', { style: `color:${col};display:flex;transform:scaleX(${d === 'cw' ? 1 : -1})` }, svg('loop', 32)), h('span', {}, `${t(c)}: ${t(d).toLowerCase()}`))))),
    field(t('homeTown'), homeSelect()),
    field(t('startFrom'), pickBtn('srFrom', S.srFrom, () => choosePlace(t('startFrom'), 'sellaronda', true, (i) => { S.srFrom = i; }))),
    maxPicker(), whenPicker(),
    S.fail ? failBox(S.fail) : null,
    btn('go', t('showRoute'), () => findTour(false), 'loop', { id: 'find', disabled: !S.home }),
    S.home ? btn('', t('wayHome', { h: homeName() }), () => findTour(true), 'home', { id: 'findRest' }) : h('p', { class: 'mute' }, t('setHome')),
    S.home ? h('p', { class: 'mute small' }, t('wayHomeHint')) : null,
    h('div', { class: 'warnbox small' }, t('checkOpen')),
  ],
});
function homeSelect() {
  return h('select', { id: 'home', 'aria-label': t('homeTown'), onchange: (e) => { S.home = e.target.value || null; saved.set('home', S.home); S.homeInfo = null; checkHome(true); drawSheet(false); } },
    h('option', { value: '' }, S.home ? t('notSet') : t('choose')), homePlaces().map((x) => h('option', { value: x.n, selected: S.home === x.n }, itemName(x.i))));
}
SHEETS.homepick = () => ({ title: t('homeTown'), body: [h('p', {}, t('setHome')), homeSelect(), h('div', { class: 'warnbox' }, t('srRule')), btn('main', t('close'), closeSheet)] });
function findTour(rest, sequence) {
  S.routeTo = homeItem();
  return run('sellaronda', (from, o) => planSellaronda(S.net, S.adj, S.dir, from, S.routeTo, { ...o, rest, sequence }), S.srFrom);
}

// ----- route overview
function stepText(s) {
  if (s.k === 'lift') {
    const l = liftOf(s.lift);
    return { icon: h('span', { class: 'liftic' }, svg(s.rev ? 'liftdown' : 'lift', 28)), title: `${t(s.rev ? 'rideDown' : 'takeUp')} ${liftNoun(l.type)} ${withNo(l.name, l.ref)}`.trim(), sub: `${Math.round(s.t1 - s.t0)} ${t('min')} ${t('wait')}${s.rev ? ` · ${t('askDown')}` : ''}` };
  }
  if (s.k === 'piste') {
    const p = pisteOf(s.piste), nm = pisteName(p), len = `${dist(s.len)}${s.down > 5 ? ` · ↓ ${Math.round(s.down)} m` : ''}`;
    if (s.foot) return { icon: h('span', { class: 'walkic' }, svg('walk')), title: `${t('walk')}: ${nm || t('footpath')}`, sub: `${dist(s.len)} · ${t('footpathHint')}` };
    // Show the hardest part of the step, so that a merged piece can never look easier than it is.
    const d = !p.d ? 0 : Math.max(s.d, s.legs.reduce((m, l) => Math.max(m, l.e && !l.e.unknown ? l.e.limit : 0), 0));
    const what = s.connection && !nm ? `${t('ski')} ${getLang() === 'it' ? 'pista di collegamento' : t('connection')}` : `${t('ski')} ${t('pisteOf', { c: t(`d${d}`) })}`;
    return { icon: diffIcon(d), title: `${what} ${nm}`.trim(), sub: `${len}${nm || s.connection ? '' : ` · ${t('noName')}`}${s.connection || s.down < s.len * 0.03 ? ` · ${t('connectionHint')}` : ''}` };
  }
  const m = dist(s.len);
  return { icon: h('span', { class: 'walkic' }, svg('walk')), title: s.k === 'walk' ? t('walkGap', { m }) : t(s.start ? 'walkTo' : 'walkEnd', { m }), sub: s.k === 'walk' ? '' : t('walkStraight') };
}
function stepRow(s, i, onclick) {
  const x = stepText(s);
  return h('li', {}, h('button', { class: 'item', onclick, 'aria-current': S.nav && S.nav.state.step === i ? 'step' : null, style: S.nav && S.nav.state.step === i ? 'background:#e3eefa' : null }, x.icon, h('span', { class: 't' }, h('b', {}, x.title), h('span', {}, x.sub)), h('span', { class: 'r' }, hm(s.t0))));
}
function passBox(p, home) {
  if (p === undefined) return null;
  if (!p) return h('p', { class: 'mute' }, t('passNone'));
  const v = { p: p.name, t: hm(p.time) };
  if (p.time > DEADLINE) return h('div', { class: 'badbox', role: 'alert' }, t('passLate', v));
  if (p.time > CAUTION) return h('div', { class: 'warnbox' }, t('passCaution', v));
  return h('div', { class: 'okbox' }, t('passOk', v));
}
SHEETS.route = () => {
  const r = S.route, w = startTime(), n = S.shut.lifts.size + S.shut.pistes.size, c = closedNow(r.date), avoided = c.closed.size + c.closedPistes.size;
  void n; void w;
  return {
    title: r.tour ? `${t('sellaronda')}: ${t(r.tour).toLowerCase()}` : itemName(S.routeTo), full: true, body: [
      h('p', { style: 'font-size:21px;font-weight:800' }, t('arrive', { t: hm(r.arrive) })),
      h('p', { class: 'mute' }, t('summary', { l: r.lifts, s: dist(r.ski), v: `${Math.round(r.down)} m` }), h('br'), t('planFor', { d: niceDate(r.date), t: hm(r.depart) })),
      passBox(r.pass),
      S.homeAfter ? h('div', {}, h('b', {}, t('homeAfter', { h: homeName() })), S.homeAfter.ok ? passBox(S.homeAfter.pass) : h('div', { class: 'badbox', role: 'alert' }, t('homeAfterNo', { h: homeName() }))) : null,
      !S.home ? btn('small', t('setHome'), () => openSheet('homepick'), 'home') : null,
      btn('go', t('startNav'), startNav, 'next', { id: 'startNav' }),
      avoided ? h('p', { class: 'warnbox small' }, t('avoidedN', { n: avoided })) : null,
      r.skipped && r.skipped.length ? h('p', { class: 'warnbox small' }, t('skippedLifts', { n: r.skipped.map((i) => liftName(liftOf(i))).join(', ') })) : null,
      h('ul', { class: 'list', id: 'steps' }, r.steps.map((s, i) => stepRow(s, i, () => { if (s.line.length > 1) { S.map?.setCurrent(s); closeSheet(); S.map?.fit(s.line, 260); renderBack(); } })), h('li', {}, h('div', { class: 'item' }, h('span', { class: 'walkic', style: 'background:var(--ok)' }, svg('flag')), h('span', { class: 't' }, h('b', {}, itemName(S.routeTo))), h('span', { class: 'r' }, hm(r.arrive))))),
      h('div', { class: 'warnbox small' }, t('checkOpen'), ' ', t('signsFirst')),
      h('p', { class: 'mute small' }, t('timesSlow'), ' ', r.useHours ? t('publishedHours', { d: niceDate(S.net.hoursDate) }) : t('offSeason'), r.useHours && r.noHours.length ? ` ${t('someHoursUnknown', { n: r.noHours.map((i) => liftName(liftOf(i))).join(', ') })}` : ''),
      btn('', t('back'), () => { S.map?.setRoute(null); S.route = null; openSheet(r.tour ? 'sellaronda' : 'directions'); }, 'back'),
    ],
    onclose: () => { closeSheet(); renderBack(); },
  };
};
function renderBack() { // while a planned route is on the map: one button brings the list back
  $('backroute')?.remove();
  if (S.route && !S.nav && !S.sheet) $('top').append(h('button', { class: 'banner info', id: 'backroute', onclick: () => openSheet('route') }, svg('list'), h('span', { class: 'grow' }, `${t('stepList')}: ${S.route.tour ? t('sellaronda') : itemName(S.routeTo)}`), svg('next')));
}

// ---------------------------------------------------------------- following a route
let lock = null;
async function keepAwake(on) {
  try { if (on && !lock) { lock = await navigator.wakeLock?.request('screen'); lock?.addEventListener('release', () => { lock = null; }); } else if (!on) { await lock?.release(); lock = null; } } catch { lock = null; }
}
function startNav() {
  if (!S.route) return;
  S.nav = { route: S.route, to: S.routeTo, state: { step: 0, off: 0 }, since: rome().min };
  S.resume = null;
  saved.set('dest', S.route.tour ? { date: today(), tour: S.route.tour } : { date: today(), type: S.routeTo.type, id: S.routeTo.id });
  keepAwake(true); closeSheet(); startGps(); S.follow = true;
  S.map?.setRoute(S.route); goStep(0, true); renderAll();
  if (S.pos) centre();
}
function endNav() { S.nav = null; S.route = null; S.homeAfter = null; saved.set('dest', null); S.map?.setRoute(null); keepAwake(false); $('nav')?.remove(); closeSheet(); renderAll(); checkHome(true); }
function goStep(i, byHand) {
  const n = S.nav, steps = n.route.steps;
  i = Math.max(0, Math.min(steps.length - 1, i));
  if (byHand) n.since = rome().min;
  n.state = { step: i, off: 0, left: steps[i].len };
  S.map?.setCurrent(steps[i]);
  if (byHand && steps[i].line.length > 1 && !(S.follow && S.pos)) S.map?.fit(steps[i].line, 340);
  renderNav(); renderTop();
}
/** Minutes behind (+) or ahead (-) of the plan. A plan for another time is shown as planned. */
function navDelta() {
  const n = S.nav, s = n.route.steps[n.state.step], now = rome();
  if (now.date !== n.route.date || now.min < n.route.depart - 90) return 0;
  if (S.gps === 'on' && S.pos && !stale() && n.state.left !== undefined && s.k !== 'reach') {
    const done = Math.max(0, Math.min(1, 1 - n.state.left / Math.max(s.len, 1)));
    // Waiting for a lift: time already spent in the queue counts once it exceeds the plan.
    const at = s.k === 'lift' ? (done > 0.03 ? s.t1 - s.legs[0].ride * (1 - done) : Math.min(now.min - n.since + s.t0, s.t1 - s.legs[0].ride)) : s.t0 + (s.t1 - s.t0) * done;
    return now.min - at;
  }
  const spent = Math.min(now.min - n.since, s.t1 - s.t0);
  return now.min - (s.t0 + Math.max(0, spent));
}
/** Where the plan's own clock stands now. */
function navAt() { const n = S.nav, now = rome(), d = navDelta(); return now.date === n.route.date && now.min >= n.route.depart - 90 ? now.min - d : n.route.steps[n.state.step].t0; }
function navPass() {
  const n = S.nav, d = navDelta(), at = navAt();
  const c = crossings(n.route.legs).filter((x) => x.time >= at - 1);
  return c.length ? { ...c[c.length - 1], time: c[c.length - 1].time + d } : null;
}
function renderNav() {
  $('nav')?.remove();
  if (!S.nav) return;
  const n = S.nav, st = n.state, steps = n.route.steps, s = steps[st.step], x = stepText(s), nx = steps[st.step + 1], live = S.gps === 'on' && S.pos && !stale();
  const left = live && st.left !== undefined && s.k !== 'reach' ? t('left', { m: dist(st.left) }) : '';
  const kids = [];
  if (st.arrived) kids.push(h('div', { class: 'okbox' }, t('arrived')));
  if (st.lost) kids.push(h('div', { class: 'badbox', role: 'alert' }, t('offRoute'), btn('danger small', t('recalc'), recalc, 'route', { id: 'recalc', style: 'margin-top:8px' })));
  kids.push(h('div', { class: 'now', 'aria-live': 'polite' }, x.icon, h('div', { class: 'big' }, h('b', { id: 'navText' }, x.title), h('span', { class: 'sub' }, [left, x.sub].filter(Boolean).join(' · ')))));
  kids.push(h('div', { class: 'nextline' }, nx ? `${t('upNext')} ${stepText(nx).title}` : `${t('upNext')} ${itemName(n.to)}`));
  kids.push(h('div', { class: 'meta' }, h('span', {}, t('step', { i: st.step + 1, n: steps.length }), ' · ', t('arrive', { t: hm(n.route.arrive + navDelta()) }))));
  if (S.gps === 'off' || st.weak) kids.push(h('div', { class: 'meta' }, S.gps === 'off' ? t('noGpsNav') : t('weakGps')));
  kids.push(h('div', { class: 'ctrl' },
    h('button', { class: 'icon', style: 'width:100%;height:64px', id: 'navPrev', 'aria-label': t('prev'), onclick: () => goStep(st.step - 1, true) }, svg('back')),
    h('button', { class: 'icon', style: 'width:100%;height:64px', id: 'navList', 'aria-label': t('steps'), onclick: () => openSheet('navlist') }, svg('list')),
    st.step === steps.length - 1 ? btn('go', t('end'), endNav, 'flag', { id: 'navNext' }) : btn('main', t('next'), () => goStep(st.step + 1, true), 'next', { id: 'navNext' })));
  kids.push(h('div', { class: 'meta' }, h('span', {}, t('signsFirst')), h('span', { style: 'white-space:nowrap' }, '© OpenStreetMap')));
  ui.insertBefore(h('div', { id: 'nav' }, kids), $('sheet') || $('toast') || null);
  requestAnimationFrame(setDock);
}
SHEETS.navlist = () => ({
  title: t('steps'), full: true, body: [
    h('div', { class: 'row' }, btn('small danger', t('end'), endNav, 'close', { id: 'navEnd' }), h('a', { class: 'btn small danger', href: 'tel:112' }, svg('phone'), 'SOS 112')),
    btn('small', t('recalc'), recalc, 'route'),
    h('ul', { class: 'list' }, S.nav.route.steps.map((s, i) => stepRow(s, i, () => { closeSheet(); goStep(i, true); }))),
    h('p', { class: 'mute small' }, t('timesSlow')),
  ],
});
async function recalc() {
  const n = S.nav; if (!n) return;
  if (!(await needPosition())) { toast(t('needGps')); return; }
  const now = rome(), from = placeOf({ type: 'gps' }), o = { max: S.max, date: now.date, min: now.min, ...closedNow(now.date) };
  let r;
  if (n.route.tour) { // keep the lifts of the circuit that are still ahead
    const ahead = new Set(n.route.steps.slice(n.state.step).filter((s) => s.k === 'lift').map((s) => s.lift));
    const all = tourLifts(S.net, n.route.tour), order = n.route.steps.slice(n.state.step).filter((s) => s.k === 'lift' && all.some((x) => x.l.id === s.lift)).map((s) => all.find((x) => x.l.id === s.lift));
    r = planSellaronda(S.net, S.adj, n.route.tour, from, n.to, { ...o, sequence: order.filter((x) => ahead.has(x.l.id)) });
  }
  if (!r || !r.ok) r = planRoute(S.net, S.adj, from, n.to, o);
  closeSheet();
  if (!r.ok) { S.fail = r; openSheet('nofix'); return; }
  S.route = r; S.nav = { route: r, to: n.to, state: { step: 0, off: 0 }, since: now.min }; afterHome();
  S.map?.setRoute(r); goStep(0, false); if (S.pos) onStep();
}
SHEETS.nofix = () => ({ title: t('noRoute'), body: [failBox(S.fail), h('p', {}, t('homeNo', { h: itemName(S.nav ? S.nav.to : S.routeTo) })), h('a', { class: 'btn danger', href: 'tel:112' }, svg('phone'), t('sosCall'))] });
async function resumeRoute() {
  const r = S.resume; S.resume = null;
  if (r.tour) { S.dir = r.tour; S.srFrom = { type: 'gps' }; startGps(); openSheet('sellaronda'); } else { S.to = item(r.type, r.id); S.from = { type: 'gps' }; S.when = null; startGps(); openSheet('directions'); }
  renderTop();
}

// ---------------------------------------------------------------- position
function tapLocate() {
  if (S.gps === 'off') { startGps(true); return; }
  if (!S.pos) { stopGps(); return; }
  if (!S.follow) { S.follow = true; centre(); renderSide(); return; }
  if (S.compass === null) { startCompass(); return; }
  if (S.nav) { centre(); return; }
  stopGps(); toast(t('gpsOff'), 2500);
}
function startGps(center) {
  if (center) S.follow = true;
  if (S.watch !== null) return;
  if (!navigator.geolocation) { toast(t('gpsFail')); return; }
  S.gps = 'wait'; S.first = true; renderSide();
  S.watch = navigator.geolocation.watchPosition(gotPosition, (e) => {
    if (e.code === 1) { stopGps(); toast(t('gpsDenied'), 9000); refreshSheet('sos'); } else if (!S.pos) toast(t('gpsFail'));
  }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 30000 });
}
function stopGps() {
  if (S.watch !== null) navigator.geolocation.clearWatch(S.watch);
  S.watch = null; S.gps = 'off'; S.follow = false; S.pos = null; S.homeInfo = null;
  if (S.compass) removeEventListener(S.compass.ev, S.compass.fn); S.compass = null;
  S.map?.setPosition(null); renderSide(); renderTop(); renderNav();
}
function gotPosition(p) {
  const c = p.coords;
  S.pos = { lon: c.longitude, lat: c.latitude, accuracy: c.accuracy || 999, ele: c.altitude, course: c.speed > 1.2 && Number.isFinite(c.heading) ? c.heading : null };
  S.posAt = Date.now(); S.gps = 'on';
  drawPosition();
  if (S.first) {
    S.first = false; renderSide();
    if (S.map && !S.map.inArea([S.pos.lon, S.pos.lat])) { S.follow = false; toast(t('gpsOutside'), 6000); renderSide(); }
    checkHome(true); refreshSheet('sos');
  }
  if (S.follow) centre();
  if (S.nav) onStep(); else checkHome(false);
  if (S.sheet?.name === 'sos' && Date.now() - (S.sosAt || 0) > 4000) { S.sosAt = Date.now(); drawSheet(false); }
}
function drawPosition() { if (S.map && S.pos) S.map.setPosition({ ...S.pos, heading: S.compass?.value ?? S.pos.course, stale: stale() }); }
function centre() { if (S.pos && S.map?.inArea([S.pos.lon, S.pos.lat])) S.map.fly([S.pos.lon, S.pos.lat], 14.2, S.nav ? 160 : 0); }
function startCompass() {
  const go = () => {
    const ev = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    let last = 0;
    const fn = (e) => {
      const v = Number.isFinite(e.webkitCompassHeading) ? e.webkitCompassHeading : e.absolute && e.alpha !== null ? 360 - e.alpha : null;
      if (v === null || Date.now() - last < 120) return;
      last = Date.now(); S.compass.value = (v + (screen.orientation?.angle || 0)) % 360; drawPosition();
    };
    S.compass = { ev, fn, value: null }; addEventListener(ev, fn); toast(t('compass'), 2000);
  };
  const ask = window.DeviceOrientationEvent?.requestPermission;
  if (!ask) { go(); return; }
  ask.call(window.DeviceOrientationEvent).then((r) => { if (r === 'granted') go(); else S.compass = { value: null }; }).catch(() => { S.compass = { value: null }; });
}
function onStep() {
  const n = S.nav, before = n.state.step;
  const st = follow(n.route.steps, n.state, S.pos);
  if (st.step !== before) { n.since = rome().min; S.map?.setCurrent(n.route.steps[st.step]); navigator.vibrate?.(120); }
  n.state = st; renderNav(); renderTop();
}
let homeAt = 0;
function checkHome(force) {
  if (!force && Date.now() - homeAt < 45000) return;
  homeAt = Date.now();
  const home = homeItem(), now = rome();
  S.homeInfo = null;
  if (home && S.pos && !S.nav && S.map?.inArea([S.pos.lon, S.pos.lat]) !== false && inSeason(S.net, now.date)) {
    const here = { type: 'gps', p: [S.pos.lon, S.pos.lat] };
    if (metres(...here.p, ...home.p) > 1200) {
      const r = wayHome(S.net, S.adj, here, home, { max: S.max, date: now.date, min: now.min, ...closedNow(now.date) });
      if (r.ok || r.reason !== 'far') S.homeInfo = r;
    }
  }
  renderTop(); renderBack();
}

// ----- lifts
let area = 'sr';
SHEETS.status = () => {
  const cur = status.current, body = [];
  const sr = new Set(['cw', 'ccw'].flatMap((d) => tourLifts(S.net, d).map((x) => x.l.id)));
  if (status.state === 'loading') body.push(h('p', { class: 'mute' }, t('statusLoad')));
  else if (cur) body.push(h('div', { class: 'warnbox', id: 'statusTimes' }, `${t('statusChecked', { t: niceStamp(cur.at) })}. ${t('statusNewest', { t: niceStamp(cur.newest) })}.`, h('div', { class: 'small', style: 'font-weight:500' }, t('statusFrom'))));
  else body.push(h('div', { class: 'badbox', id: 'statusNone' }, t(status.state === 'stale' ? 'statusStale' : 'statusNo')));
  body.push(officialLink(), btn('small', t('refresh'), () => status.refresh(true), 'loop', { id: 'statusRefresh' }));
  body.push(h('div', { class: 'chips' }, ['sr', 'gardena', 'badia', 'arabba', 'fassa'].map((a) => h('button', { 'aria-pressed': String(area === a), onclick: () => { area = a; drawSheet(false); } }, a === 'sr' ? t('srLifts') : t(a)))));
  const list = S.net.lifts.filter((l) => (l.name || l.ref) && (area === 'sr' ? sr.has(l.id) : l.area === area) && l.type !== 'magic_carpet').map((l) => ({ l, st: statusOf(l) }));
  const order = { closed: 0, unknown: 1, outside: 1, open: 1 };
  list.sort((a, b) => order[a.st.k] - order[b.st.k] || a.l.name.localeCompare(b.l.name));
  if (cur && !list.some((x) => x.st.k === 'closed')) body.push(h('p', {}, t('allOpen')));
  const color = { closed: 'var(--bad)', open: 'var(--ok)', outside: 'var(--mute)', unknown: 'var(--mute)' };
  body.push(h('ul', { class: 'list' }, list.map(({ l, st }) => h('li', {}, h('button', { class: 'item', onclick: () => showItem(item('lift', l.id)) }, h('span', { class: 'liftic' }, svg('lift', 26)), h('span', { class: 't' }, h('b', {}, liftName(l)), h('span', {}, `${t(l.type)} · ${hoursText(l)}`)), h('span', { class: 'r', style: `color:${color[st.k]};white-space:normal;max-width:96px;text-align:right` }, st.label))))));
  body.push(h('p', { class: 'mute small' }, `${t('hours')}: ${t('asOf', { d: niceDate(S.net.hoursDate) })}.`));
  return { title: t('status'), full: true, body, after: () => { if (status.state === 'idle' || (status.state === 'ok' && !cur)) status.refresh(); } };
};

// ----- emergency
function nearText() {
  if (!S.pos) return '';
  const { edges, stations } = locate(S.net, S.pos.lon, S.pos.lat, { reach: 400, liftReach: 600 });
  const e = edges.find((x) => pisteName(pisteOf(x.e.piste))), out = [];
  if (e) { const p = pisteOf(e.e.piste); out.push(`${t('pisteOf', { c: t(`d${p.d}`) })} ${pisteName(p)} (${dist(e.d)})`); }
  if (stations[0]) out.push(`${t(stations[0].l.type)} ${liftName(stations[0].l)} (${dist(stations[0].d)})`);
  return out.join(', ');
}
SHEETS.sos = () => {
  const near = nearText(), med = S.pos ? search(S.index, '', { near: [S.pos.lon, S.pos.lat], kinds: ['clinic', 'aed', 'rescue', 'firstaid'], limit: 4 }) : [];
  return { title: t('sosTitle'), full: true, body: [
    h('a', { class: 'btn danger', id: 'call112', style: 'min-height:84px;font-size:28px', href: 'tel:112' }, svg('phone', 36), t('sosCall')),
    h('p', {}, t('sosNote')), h('a', { class: 'btn small', href: 'tel:118' }, svg('phone'), t('sosCall2')),
    h('h3', {}, t('sosWhere')),
    S.pos ? h('div', { class: stale() ? 'badbox' : 'okbox' }, h('div', { class: 'coords', id: 'coords' }, `${S.pos.lat.toFixed(5)}, ${S.pos.lon.toFixed(5)}`), h('div', { class: 'small' }, t('accuracy', { m: `${Math.round(S.pos.accuracy)} m` }), stale() ? ` · ${t('gpsStale', { n: Math.max(1, Math.round((Date.now() - S.posAt) / 60000)) })}` : ''), near ? h('div', {}, t('sosNear', { n: near })) : null)
      : [h('p', {}, t('sosNoPos')), btn('main', S.gps === 'wait' ? '…' : t('locate'), () => { startGps(true); drawSheet(false); }, 'locate', { id: 'sosGps' })],
    h('div', { class: 'warnbox' }, t('sosMark')), h('p', {}, t('firstAidNote')),
    med.length ? [h('h3', {}, t('nearestMed')), h('ul', { class: 'list' }, med.map((i) => h('li', {}, h('button', { class: 'item', onclick: () => showItem(i) }, kindIcon(i), h('span', { class: 't' }, h('b', {}, itemName(i)), h('span', {}, itemSub(i))), h('span', { class: 'r' }, dist(i.dist))))))] : null,
    h('p', { class: 'mute small' }, t('gpsPrivate')),
  ] };
};

// ----- menu, offline, legend, credits
function offlineBox() {
  const o = offline, kids = [];
  if (o.state === 'unsupported') return h('div', { class: 'warnbox' }, t('offlineNo'));
  if (o.state === 'ready') return h('div', { class: 'okbox', id: 'offlineReady' }, t('offlineHave'), h('div', { class: 'small', style: 'font-weight:500' }, t('offlineOnlyStatus')));
  if (o.state === 'loading') { const p = Math.floor(o.have / Math.max(o.total, 1) * 100); return h('div', { id: 'offlineBusy' }, h('b', {}, t('offlineBusy', { p })), h('div', { class: 'progress' }, h('i', { style: `width:${p}%` })), h('p', { class: 'mute small' }, t('offlineKeep'))); }
  if (ios && !standalone) kids.push(h('div', { class: 'warnbox small' }, t('installIos')[2]));
  if (o.error) kids.push(h('div', { class: 'badbox' }, t(o.error === 'full' ? 'offlineFull' : 'offlineFail')));
  kids.push(btn('go', t('offlineGet', { m: mb(Math.max(o.total - o.have, 1e6)) }), () => o.download(), 'down', { id: 'download' }));
  return kids;
}
let installPrompt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; refreshSheet('menu'); });
SHEETS.menu = () => ({
  title: t('menu'), full: true, body: [
    h('h3', {}, t('offline')), offlineBox(),
    !standalone ? [h('h3', {}, t('install')), installPrompt ? btn('main', t('installNow'), () => { installPrompt.prompt(); installPrompt = null; }, 'down') : h('ol', { style: 'padding-left:26px;display:grid;gap:8px' }, (ios ? t('installIos') : t('installAndroid')).map((x) => h('li', {}, x)))] : null,
    field(t('homeTown'), homeSelect()),
    field(t('language'), h('div', { class: 'seg', id: 'lang' }, [['en', 'English'], ['it', 'Italiano']].map(([l, n]) => h('button', { 'aria-pressed': String(getLang() === l), lang: l, onclick: () => { setLang(l); saved.set('lang', l); document.documentElement.lang = l; S.map?.setLang(l); renderAll(); drawSheet(false); } }, n)))),
    btn('', t('legend'), () => openSheet('legend'), 'list', { id: 'btnLegend' }), btn('', t('aboutT'), () => openSheet('about'), 'info'),
    h('div', { class: 'badbox' }, t('closing')), h('div', { class: 'warnbox' }, t('avalanche')), link('https://bollettini.aineva.it/', t('avalancheLink')),
    h('p', { class: 'mute small' }, t('dataDates', { o: niceDate(S.net.osm), h: niceDate(S.net.hoursDate) })),
  ],
});
SHEETS.legend = () => {
  const row = (icon, text) => h('li', { style: 'display:flex;gap:14px;align-items:center;min-height:48px' }, h('span', { style: 'width:56px;flex:none;display:grid;place-items:center' }, icon), h('span', {}, text));
  const ln = (css) => h('span', { style: `display:block;width:52px;border-top:${css}` }), im = (n) => S.mapModule && h('img', { src: iconCache[n] ||= S.mapModule.iconUrl(n), width: 34, height: 34, alt: '' });
  return { title: t('legend'), full: true, body: [h('ul', { class: 'list' },
    [1, 2, 3].map((d) => row(diffIcon(d), `${t(`d${d}c`)}: ${t({ 1: 'easy', 2: 'medium', 3: 'hard' }[d])}`)), row(diffIcon(0), t('diffUnknown')),
    row(ln('8px solid #ff7a00'), t('lgSr')), row(ln('8px solid #00963f'), t('lgSrc')), row(ln('5px solid #6a1b9a'), t('lgLift')), row(ln('4px dashed #5f6670'), t('lgConn')), row(ln('4px dotted #a65300'), t('lgFree')),
    row(im('hut'), t('lgHut')), row(im('food'), t('lgFood')), row(im('bar'), t('lgBar')), row(im('toilets'), t('lgWc')), row(im('medical'), t('lgMed')), row(im('aed'), t('lgAed')), row(im('rescue'), t('lgRescue')), row(im('pharmacy'), t('lgPharm'))),
  h('div', { class: 'warnbox' }, t('firstAidNote'))] };
};
SHEETS.about = () => {
  const a = (u, n) => h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, n);
  return { title: t('aboutT'), full: true, body: [
    h('p', { style: 'font-weight:700' }, t('notOfficial')), h('p', {}, t('introPlan'), ' ', t('signsFirst')), h('p', {}, t('gpsPrivate')),
    h('p', {}, t('dataDates', { o: niceDate(S.net.osm), h: niceDate(S.net.hoursDate) })),
    h('h3', {}, t('credits')), h('ul', { style: 'padding-left:22px;display:grid;gap:10px;font-size:16px' },
      h('li', {}, '© ', a('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors'), ' (ODbL)'),
      h('li', {}, 'Dolomiti Superski / ', a('https://opendatahub.com', 'Open Data Hub'), ' (CC0)'),
      h('li', {}, a('https://mapterhorn.com/attribution', 'Mapterhorn'), ': © Autonome Provinz Bozen – Südtirol (CC0); © Provincia Autonoma di Trento (CC BY 2.5 IT); TINITALY 1.1, INGV (CC BY 4.0); Copernicus DEM © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA; all rights reserved'),
      h('li', {}, a('https://maplibre.org', 'MapLibre GL JS'), ' (BSD-3-Clause)'), h('li', {}, 'Noto Sans (SIL OFL 1.1)')),
  ] };
};
SHEETS.intro = () => ({ title: t('introT'), full: true, onclose: introDone, body: [h('p', { style: 'font-weight:800;font-size:20px' }, t('signsFirst')), h('p', {}, t('introPlan')), h('p', {}, t('introLaw')), h('p', {}, t('avalanche')), h('div', { class: 'badbox' }, t('closing')), h('p', {}, t('gpsPrivate')), btn('go', t('introOk'), introDone, 'ok', { id: 'introOk' })] });
function introDone() { saved.set('intro', 1); closeSheet(); if (offline.state === 'partial') openSheet('menu'); }

// ---------------------------------------------------------------- start
function renderAll() { document.title = t('app'); document.documentElement.lang = getLang(); renderTop(); renderSide(); renderBar(); renderNav(); renderBack(); }

async function start() {
  renderAll();
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); else offline.check(); });
    navigator.serviceWorker.register('sw.js').then((reg) => {
      const ready = () => { if (reg.waiting && navigator.serviceWorker.controller) { S.update = reg.waiting; renderTop(); } };
      ready();
      reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { ready(); if (w.state === 'activated') offline.check(); }); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden && navigator.onLine) reg.update().catch(() => {}); });
    }).catch(() => {});
  }
  try {
    const [raw, pois] = await Promise.all([loadJson('data/ski.json'), loadJson('data/pois.json')]);
    S.net = buildNet(raw); S.adj = buildAdjacency(S.net); S.pois = pois; S.index = buildIndex(S.net, pois);
  } catch { S.mapState = 'fail'; renderTop(); return; }
  if (!saved.get('intro')) openSheet('intro');
  offline.check();
  try {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('webgl');
    S.mapModule = await import('./map.js');
    const loop = (dir) => {
      const first = tourLifts(S.net, dir)[0], n = { kind: 'node', n: first.rev ? first.l.b : first.l.a };
      const r = planTour(S.net, S.adj, dir, [n], [n], { max: 2 });
      return r.ok ? r.legs.flatMap((l) => l.line || []) : [];
    };
    const map = new S.mapModule.SkiMap($('map'), {
      net: S.net, pois: S.pois, loops: { cw: loop('cw'), ccw: loop('ccw') }, lang: getLang(),
      onPick: (hit) => { if (S.sheet && ['route', 'navlist'].includes(S.sheet.name)) return; if (hit) showItem(item(hit.type, hit.id), false); else if (S.sheet) { closeSheet(); renderBack(); } },
      onMode: () => renderSide(), onMoveByUser: () => { if (S.follow) { S.follow = false; renderSide(); } },
      onReady: () => { S.mapState = 'ready'; document.documentElement.dataset.map = 'ready'; renderTop(); renderBack(); drawPosition(); if (S.route) S.map.setRoute(S.route); },
    });
    S.map = map; renderSide();
  } catch (e) { S.mapState = e.message === 'webgl' ? 'nowebgl' : 'fail'; }
  renderAll();
  setInterval(tick, 20000);
}
function tick() {
  if (document.hidden) return;
  if (S.pos && stale()) drawPosition();
  if (S.nav) { renderNav(); renderTop(); } else { checkHome(false); renderTop(); renderBack(); }
  if (S.sheet?.name === 'status' && !status.current && status.state === 'ok') { status.data = null; status.state = 'offline'; drawSheet(false); }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (S.nav) keepAwake(true);
  // iOS pauses positioning in the background: restart it so that an old position is not taken for a new one.
  if (S.watch !== null) { navigator.geolocation.clearWatch(S.watch); S.watch = null; const f = S.follow; startGps(); S.follow = f; if (S.pos) S.gps = 'on'; renderSide(); }
  tick();
});
void project;
start();
