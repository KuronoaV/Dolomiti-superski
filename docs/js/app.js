// Start-up, the map and the controls that float over it. Positions live in memory only and are never stored.
import { S, $, saved, ios, standalone, item, itemName, sameItem, homeItem, homeName, saveShut, passOf, passName, covered, areaShort, stale, rome, hm, today, sameMap } from './core.js';
import { buildNet, decode } from './net.js';
import { buildAdjacency } from './router.js';
import { buildIndex } from './search.js';
import { planTour, tourLifts, findHomes, DEADLINE, CAUTION } from './tour.js';
import { loadJson, warm, PHOTO_MAX, early as firstFiles } from './store.js';
import { t, setLang, getLang, phoneLang } from './i18n.js';
import { h, svg, fill } from './ui.js';
import { open, close, redraw, toast, setDock, room, events, isOpen, announce } from './sheet.js';
import { gps, startGps, stopGps, startCompass, restartGps, keepAwake, draw as drawPosition } from './gps.js';
import { status, closedNow, checkHome, checkRide, ringHome, drawRoute } from './plans.js';
import { app, offline, openSearch, showItem, showArea, showRoute, dropRoute, failText, find, sosMoved, readStays, stayAt } from './pages.js';
import { recheck, nav, restore, moved as navMoved, show as showNav, camera, beat as navBeat, setPocket, pocketBeat, unpocket, awake as navAwake, remap } from './nav.js';
import './eat.js';
import './tap.js';
import { say, unlock } from './voice.js';
import { friends, sharing, phase, again, chalk, newEnd, grouped, meetAt, meetLine, moved as shareMoved, beat as shareBeat, awake, resume, readLink, linked, sendSpot, stop as stopSharing, show as showFriends } from './friends.js';
import './share.js';
import { carry, houseRow } from './house.js';
import { showSun, hideSun, sunBar, sunKey, paint as paintSun } from './sunny.js';
import { apart } from './plan.js';
import { sunny } from './weather.js';
import { wrongRow } from './wrong.js';
import { counted, keep as keepDay, topSpeed, day, track, trackOn, trackBeat, untrack, tracker, drawTrace } from './day.js';

setLang(saved.get('lang') || phoneLang());
const RANK = { gardena: 1, badia: 1, arabba: 1, fassa: 1, kronplatz: 1, cortina: 1, dreizinnen: 2, civetta: 2, sanpellegrino: 2, fiemme: 1, sanmartino: 2, pusteria: 2 };
const regions = () => S.net.regions.map((r) => ({ ...r, label: areaShort(r.id), rank: RANK[r.id] || 2 }));

// ---------------------------------------------------------------- controls over the map
const ui = $('ui'); $('boot')?.remove();
ui.append(h('div', { id: 'top' }, h('div', { id: 'bar' }), h('div', { id: 'notes', style: 'display:grid;gap:8px' })), h('div', { id: 'left' }), h('div', { id: 'mid' }), h('div', { id: 'side' }), h('div', { id: 'dock' }), h('div', { id: 'live', 'aria-live': 'polite' }));

function side() {
  const three = !!S.map?.is3d, key = [three, S.photo, S.follow, S.gps, S.mapState, getLang(), !!S.nav].join();
  fill($('side'), key, () => [
    h('div', { class: 'glass stack' },
      h('button', { id: 'btnPhoto', class: S.photo ? 'on' : '', 'aria-label': t('toPhoto'), 'aria-pressed': String(S.photo), onclick: togglePhoto }, svg('photo', 30)),
      h('button', { id: 'btn3d', class: three ? 'on' : '', 'aria-pressed': String(three), onclick: () => (S.map ? S.map.toggle3d() : sayNoMap()) }, h('b', {}, '3D'))),
    h('div', { class: 'glass stack zoom' }, h('button', { id: 'zoomIn', 'aria-label': t('zoomIn'), onclick: () => (S.map ? S.map.zoomBy(1) : sayNoMap()) }, svg('plus', 28)), h('button', { id: 'zoomOut', 'aria-label': t('zoomOut'), onclick: () => (S.map ? S.map.zoomBy(-1) : sayNoMap()) }, svg('minus', 28))),
    h('button', { class: `glass fab${S.follow ? ' on' : ''}${S.gps === 'wait' ? ' wait' : ''}`, id: 'btnGps', 'aria-label': t(S.nav ? 'recentre' : 'locate'), 'aria-pressed': String(S.gps !== 'off'), onclick: tapLocate }, svg(S.gps === 'on' ? 'located' : 'locate', 30))]);
  const word = phase(); const n = friends.count(); fill($('left'), [getLang(), word, n].join(), () => [h('button', { class: `glass fab friends${sharing() ? ' on' : ''}${friends.state === 'wait' ? ' wait' : ''}`, id: 'btnFriends', 'aria-label': word ? `${t('friends')}: ${t(word)}` : t('friends'), onclick: () => open('friends') }, svg('friends', 30), word && !/shareOn|shareWait|waitGps/.test(word) ? h('i', { class: 'no' }, '!') : word && n ? h('i', {}, String(n)) : null),
    h('button', { class: 'glass sos fab', id: 'tabSos', 'aria-label': t('sosTitle'), onclick: () => open('sos') }, h('b', {}, 'SOS'))]);
}
/** Between the round buttons: start without a destination, then the figures of the tracker. */
function mid() {
  if (S.track) { tracker($('mid'), () => { untrack(sharing()); open('day'); }); return; }
  fill($('mid'), [getLang(), !S.net || !!S.route].join(), () => (S.net && !S.route ? [h('button', { class: 'glass', id: 'btnTrack', onclick: startTrack }, svg('play', 24), h('span', {}, t('trackGo')))] : []));
}
function startTrack() { if (!S.map) sayNoMap(); track(); if (S.track && S.pos) centre(); render(); }
function dock() {
  const tab = (id, icon, label, page) => h('button', { id, onclick: () => { S.fail = null; open(page); } }, svg(icon, 27), h('span', {}, t(label)));
  const credit = () => h('div', { class: 'credit' }, h('button', { id: 'btnCredit', onclick: () => open('licences') }, S.photo ? '© OpenStreetMap, Copernicus' : '© OpenStreetMap'));
  if (S.sun && !S.nav) { fill($('dock'), `${getLang()} sun ${sunKey()} ${S.photo}`, () => [sunBar(render), credit()]); requestAnimationFrame(setDock); return; }
  fill($('dock'), getLang() + S.photo, () => [h('nav', { class: 'glass tabs', 'aria-label': t('menu') }, tab('tabRoute', 'go', 'directions', 'directions'), tab('tabSr', 'loop', 'sellaronda', 'sellaronda'), tab('tabEat', 'food', 'eat', 'eat'), tab('tabLifts', 'chair', 'lifts', 'lifts')), credit()]);
  requestAnimationFrame(setDock);
}
const note = (cls, icon, head, text, onclick, attrs) => h(onclick ? 'button' : 'div', { class: `glass note ${cls}`, role: onclick ? null : cls === 'late' ? 'alert' : 'status', onclick, ...attrs }, svg(icon, 28), h('span', { class: 'grow' }, head, text && h('small', {}, text)), onclick && svg('next', 22));

/** Warnings over the map when nobody is navigating: the way home first. */
function homeNote() {
  const p = S.homeInfo, min = rome().min, home = homeName();
  if (S.gps !== 'on' || !p || min < 7 * 60 || min > 18 * 60) return null;
  if (apart(p)) return min >= 14 * 60 && !S.sheet ? note('ok', 'home', t('homeApart', { h: home }), null, goHome) : null; // came by ski bus or car: no alarm all day, a word in time for the way back
  if (!p.ok) return p.reason === 'difficulty' || p.reason === 'pass' ? note('caution', 'warn', t('homeNoLimit', { h: home }), failText(p, true).text, goHome) : note('late', 'warn', t('homeNo', { h: home }), t('homeNoText'), goHome);
  if (p.pass && p.pass.time > DEADLINE) return note('late', 'warn', t('passLate'), t('passLateHome', { p: t(`over_${p.pass.pass}`), t: hm(p.pass.time) }), goHome);
  const by = p.latest ? t('leaveBy', { t: hm(p.latest), h: home }) : null;
  if (p.pass && p.pass.time > CAUTION) return note('caution', 'warn', t('passCaution', { p: t(`over_${p.pass.pass}`), t: hm(p.pass.time) }), by, goHome);
  if (p.latest && p.latest - min < 45) return note('caution', 'home', by, p.pass ? t('passOk', { p: t(`over_${p.pass.pass}`), t: hm(p.pass.time) }) : null, goHome);
  return by && !S.sheet ? note('ok', 'home', by, null, goHome) : null; // all is well: one line, and none over a page that needs the map
}
/** The way home is open and says the same itself. */
const toHome = () => { const r = S.route; return !!r && !r.tour && r.date === today() && S.routeFrom?.type === 'gps' && sameItem(S.routeTo, homeItem()); };
let told = ''; // the warning a screen reader has read, without its numbers: they change every minute
/** From the warning straight to the way home. */
function goHome() { S.to = homeItem(); S.from = { type: 'gps' }; S.when = null; dropRoute(); open('directions'); find('route', 'directions', { from: S.from, to: S.to }); }
function top() {
  fill($('bar'), [getLang(), S.pass, !!S.passes].join(), () => h('div', { class: 'glass searchbar' },
    h('button', { id: 'btnSearch', onclick: () => openSearch() }, svg('search', 26), h('span', {}, h('b', {}, t('search')), h('small', { id: 'btnPass' }, passName()))),
    h('button', { class: 'round sos', id: 'barSos', 'aria-label': t('sosTitle'), onclick: () => open('sos') }, h('b', {}, 'SOS')), h('button', { class: 'round', id: 'btnMenu', 'aria-label': t('menu'), onclick: () => open('menu') }, svg('menu', 28))));
  const list = [];
  if (S.mapState === 'loading') list.push(['load', () => note('', 'peaks', t('loading'))]);
  if (S.mapState === 'nowebgl') list.push(['nogl', () => note('caution', 'warn', t('noWebgl'))]);
  if (S.mapState === 'off') list.push(['off', () => note('caution', 'peaks', t('mapOff'), t('mapOffS'), () => { saved.set('mapTry', null); location.reload(); }, { id: 'mapOff' })]);
  if (S.mapState === 'fail') list.push(['fail', () => note('late', 'warn', t('loadFail'), null, () => location.reload())]);
  // A download that runs or has stopped is seen without opening the menu.
  const m = offline.map, pct = Math.floor(m.have / Math.max(m.total, 1) * 100);
  if (m.state === 'loading') list.push([`dl${pct}${m.waiting}`, () => note('', 'save', t('offlineBusy', { p: pct }), t(m.waiting ? 'offlineWait' : 'offlineKeep'), () => open('menu'))]);
  else if (S.gaps) { const can = navigator.onLine && m.state !== 'unsupported'; list.push([`gaps${can}`, () => note('caution', 'save', t(can ? 'notSavedTap' : 'notSaved'), null, () => { if (can && !(ios && !standalone)) offline.download('map'); else open('menu'); })]); }
  else if (m.state === 'partial' && saved.get('offline') && (m.error || S.mapState !== 'loading')) list.push([`dl${m.error}`, () => note('caution', 'save', t(m.error === 'full' ? 'offlineFull' : 'offlineFail'), null, () => offline.download('map'))]);
  if (S.update || S.reload) list.push(['update', () => note('', 'refresh', t('update'), null, renew, { id: 'update' })]); // the tracker and sharing go on by themselves after it
  if (S.net && S.resume && !S.sheet && !S.nav) { const r = S.resume, n = r.tour ? t('sellaronda') : itemName(item(r.type, r.id)); list.push([`resume${n}`, () => h('div', { class: 'glass note', id: 'resume' }, h('span', { class: 'grow' }, t('resume', { n })), h('button', { class: 'btn', onclick: resumeRoute }, t('yes')), h('button', { class: 'btn', onclick: () => { S.resume = null; saved.set('dest', null); render(); } }, t('no')))]); }
  const more = S.net && !S.sheet && !S.resume && again(); if (more) list.push([`again${more.name}`, () => h('div', { class: 'glass note', id: 'again' }, svg('friends', 28), h('span', { class: 'grow' }, more.name ? t('againN', { n: more.name }) : t('againQ')), h('button', { class: 'btn', onclick: () => { more.yes(); top(); } }, t('yes')), h('button', { class: 'btn', onclick: () => { more.no(); top(); } }, t('no')))]);
  if (S.net) { const x = homeNote(), said = x && !x.classList.contains('ok') ? [...x.querySelector('.grow').childNodes].map((y) => y.textContent.replace(/\.$/, '')).join('. ') : '', like = said.replace(/\d/g, ''); if (x && !(isOpen('route') && toHome())) list.push([`home${x.textContent}`, () => x]); if (like !== told) { told = like; if (said) { announce(said); if ($('pocket') && S.voice) { navigator.vibrate?.([300, 120, 300]); say(said); } } } }
  if (S.pos && stale()) { const n = Math.max(1, Math.round((Date.now() - S.posAt) / 60000)); list.push([`stale${n}`, () => note('caution', 'locate', t('gpsStale', { n }))]); }
  if (S.route && !S.nav && !S.sheet) { const n = S.route.tour ? t('sellaronda') : itemName(S.routeTo); list.push([`route${n}`, () => h('div', { class: 'glass note', style: 'padding:6px 6px 6px 16px' }, h('button', { id: 'backroute', class: 'grow', style: 'display:flex;align-items:center;gap:12px;min-height:48px', onclick: showRoute }, svg('list', 26), h('span', {}, n)), h('button', { class: 'round', id: 'dropRoute', 'aria-label': t('close'), onclick: () => { dropRoute(); S.from = { type: 'gps' }; render(); } }, svg('close', 24)))]); }
  const key = $('notes').dataset.key; fill($('notes'), [getLang(), ...list.map((x) => x[0])].join('|'), () => list.map((x) => x[1]()));
  if ($('notes').dataset.key !== key) requestAnimationFrame(setDock);
}
function render() { document.title = t('app'); document.documentElement.lang = getLang(); for (const x of [$('map'), $('map').querySelector('canvas')]) x?.setAttribute('aria-label', t('mapT')); document.documentElement.toggleAttribute('data-solid', !!saved.get('solid')); document.documentElement.toggleAttribute('data-photo', !!S.photo); top(); side(); mid(); dock(); if (S.nav) showNav(); }

/** A phone may stop the page while it draws the map (graphics memory). After one such start the map is drawn lighter, after two it stays off for a week or until asked for: search, directions and SOS must always open. */
const tries = () => { const x = saved.get('mapTry'); return x && today() < x.until ? x : null; };
const count = (n) => saved.set('mapTry', n ? { n, until: tries()?.until || new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) } : null); // a week from the first time, then full quality is tried again

async function togglePhoto() {
  if (!S.map) { sayNoMap(); return; }
  if (!S.photo && !navigator.onLine && offline.photo.state !== 'ready') { toast(t('photoFail'), 7000); return; }
  S.photo = !S.photo; saved.set('photo', S.photo || null); S.map.setPhoto(S.photo); render();
  if (S.photo && !saved.get('photoSaid')) { saved.set('photoSaid', 1); toast(t('photoNote'), 5000); } // once: how old the picture is
}
const sayNoMap = () => toast(t({ nowebgl: 'noWebgl', off: 'mapOff', fail: 'loadFail' }[S.mapState] || 'loading'), 6000);
/** Always brings the skier back to the middle. The position is switched off in the menu, never by one tap too many. */
function tapLocate() {
  if (!S.map) sayNoMap();
  if (S.gps === 'off') { startGps(true); return; }
  if (!S.pos) { toast(t('waitGps'), 4000); return; }
  if (S.map && !S.map.inArea([S.pos.lon, S.pos.lat])) { toast(t('gpsOutside'), 6000); return; }
  if (S.follow && !S.compass) startCompass();
  S.follow = true; centre(); render();
}
/** zoom: 0 keeps the one the skier has chosen. */
function centre(zoom = 14.6) { if (!S.pos || !S.map?.inArea([S.pos.lon, S.pos.lat])) return; if (S.nav) camera(500, true); else S.map.fly([S.pos.lon, S.pos.lat], zoom, room()); }
function resumeRoute() {
  const r = S.resume, gps = { type: 'gps' }; S.resume = null; S.when = null; S.fail = null; unlock(); startGps(true); startCompass(true); // sound, compass and position only in answer to the tap itself; go: the guidance goes on without another one
  if (!r.tour) { S.to = item(r.type, r.id); S.from = gps; open('directions'); find('route', 'directions', { from: gps, to: S.to, go: true }); } else {
    S.dir = r.tour; S.srFrom = gps; open('sellaronda');
    if (ringHome()) find('tour', 'sellaronda', { from: gps, to: ringHome(), dir: S.dir, rest: !!r.rest, go: true }); // half way round: the rest of the circuit, not all of it
  }
  render();
}

// ---------------------------------------------------------------- wiring
events.change = () => { restart(); if (S.nav && !S.sheet) restore(); if (S.net) render(); if (!S.sheet) setTimeout(offer); };
day.offChanged = (until) => newEnd(until); day.changed = () => { if (!S.track) chalk(true); render(); };
gps.changed = () => { if (S.gps === 'off') untrack(true); render(); redraw('sos', 'menu', 'friends'); };
gps.moved = (first) => {
  if (S.net) { checkRide(); counted(); shareMoved(); }
  if (first === true && S.map && !S.map.inArea([S.pos.lon, S.pos.lat])) { S.follow = false; if (!S.sheet) toast(t('gpsOutside'), 6000); }
  if (S.nav) navMoved(); else { if (S.follow && !$('pocket') && (first || !S.sheet)) S.map?.map.isMoving() || centre(first === true ? 14.6 : 0); if (checkHome(first)) top(); }
  if (first) { side(); redraw('eat', 'lifts', 'friends'); }
  sosMoved();
  side(); mid();
};
nav.changed = () => { if (S.nav && S.sun) hideSun(render); side(); }; nav.shares = sharing;
nav.ended = () => { S.from = { type: 'gps' }; seen = 0; if (S.resume) S.resume.hand = true; if (S.reload && !S.track) { location.reload(); return; } checkHome(true); render(); };
status.changed = (home) => { redraw('lifts', 'place'); if (home === true) top(); if (status.state !== 'loading') later(() => { offLifts(); recheck(); }); };
/** Once the answer to the tap is on the screen: what follows can take a slow phone a third of a second. */
function later(fn) { if (document.hidden) fn(); else requestAnimationFrame(() => setTimeout(fn, 0)); }
for (const [e, on] of [['touchstart', true], ['touchend', false], ['touchcancel', false]]) addEventListener(e, (x) => { if (!x.target.closest?.('#map')) S.map?.hold(on); }, { capture: true, passive: true });
addEventListener('click', () => S.map?.hold(null), true);
/** Once, as soon as nothing else is open: the page that puts the app on the Home Screen, or downloads the map. */
function offer() { if (!offline.offer || S.sheet || linked() || (offline.map.state === 'unknown' && !(ios && !standalone))) return; offline.offer = false; if (((ios && !standalone) || offline.map.state === 'partial') && !S.nav && !S.route && !S.track) open('install'); }
offline.changed = () => { offer(); redraw('menu', 'install'); if (offline.map.state === 'loading') saved.set('offline', 1); if (offline.map.state === 'ready' && S.gaps) { S.gaps = false; S.map?.retry(); } top(); };
app.changed = () => render(); app.homeChanged = () => { carry(); S.homeInfo = null; later(() => { checkHome(true); top(); }); };
sunny.show = () => { if (!S.map) sayNoMap(); else showSun(render); }; app.noMap = () => sayNoMap(); app.track = () => { close(); startTrack(); }; app.sendSpot = sendSpot; app.grouped = grouped; app.meetAt = meetAt; app.readLink = readLink; app.wrong = wrongRow; app.houseRow = houseRow; app.gpsOff = () => { if (sharing()) stopSharing(); }; // position off is off for the friends too, until the skier shares again
friends.changed = () => side();
setPocket(() => { const now = hm(rome().min), top = topSpeed(), x = homeNote(); return [now, t(phase() || (S.gps === 'off' ? 'gpsOff' : !S.pos || stale() ? 'waitGps' : 'counting')), meetLine() || (top ? `${t('topSpeed')} ${top}` : ''), x && !x.classList.contains('ok') ? x.querySelector('.grow').firstChild.textContent : '']; });
app.shutChanged = () => later(() => { offLifts(); recheck(); });
app.langChanged = () => { S.map?.setLang(getLang(), regions()); render(); };
app.passChanged = () => { applyPass(); render(); };
app.routeShown = () => top();
/** Lifts shown as not usable: reported closed today or marked by the skier. */
function offLifts() { if (S.net && S.map) S.map.setOff(closedNow(today()).closed); }
function applyPass() {
  const p = passOf();
  S.map?.setPass(p ? { covered: covered(), pistes: new Set(p.pistes), shape: p.shape.map((poly) => poly.map(decode)) } : null);
}
function touched(ev) { if (S.nav) S.nav.userAt = Date.now(); if (S.follow && ev !== 'zoomstart') { S.follow = false; side(); } }

/** Over to the new version that lies ready. Figures, sharing and the tracker go on by themselves after it. */
function renew() { S.asked = true; keepDay(); if (S.reload) leave(); else { cover(); S.update.postMessage('update'); setTimeout(() => location.reload(), 5000); } }
/** The old page stays on the screen for a second or more: what is tapped there would be lost, so it says that the app is starting again. */
const cover = () => { if (!$('again0')) ui.append(h('div', { id: 'again0', style: 'position:fixed;inset:0;z-index:20;display:grid;place-items:center;background:rgb(232 240 248 / .86)' }, h('div', { class: 'glass note', role: 'status' }, svg('refresh', 28), h('span', { class: 'grow' }, t('loading'))))); };
const leave = () => { cover(); location.reload(); }; // S.reload: another window of the app has already brought it in
// Without this everybody would always be one version behind: what is fetched while the app is open would only count the next time it is opened.
let hand = false; addEventListener('pointerdown', () => { hand = true; }, { capture: true, once: true });
/** Just opened and not touched yet: the new version comes in at once. */
const early = () => !hand && performance.now() < 30000;
/** Nothing on the screen that a reload would take away. */
const idle = () => !S.nav && !S.sheet && !S.route && !friends.spot && !linked() && ![offline.map, offline.photo].some((x) => x.state === 'loading' && !x.auto); // a download that goes on by itself does so after it as well
/** By itself, and not again for ten minutes: just after a release some servers still hand out the old version, and the app must not go back and forth. False: it waits for a tap. */
function renewed() {
  const now = Date.now(); if (!idle() || Math.abs(now - (saved.get('renewed') || 0)) < 600000) return false;
  if (!saved.set('renewed', now)) return false; // what cannot be remembered would begin again and again
  S.auto = true; S.update.postMessage('update'); return true; // covered only when the new version has really taken over: tiles still on their way can hold it back for long
}
let kept = false;
/** The part that keeps the app on the phone starts after the first map: it must not take the line away from what the skier waits for. */
function keepOnPhone() {
  if (!kept && 'serviceWorker' in navigator) {
    kept = true;
    let had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!had) { had = true; navigator.serviceWorker.controller?.postMessage({ keep: [...firstFiles] }); setTimeout(() => offline.check(), 3000); return; } // the very first start, not an update: what is on the screen stays on the phone
      if (S.asked || (idle() && (S.auto ? !hand : !S.track))) leave(); else { $('again0')?.remove(); S.reload = true; top(); } // never by itself in the middle of a descent, nor under a page that is open
    });
    navigator.serviceWorker.register('sw.js').then((reg) => {
      const ready = () => { if (reg.waiting && navigator.serviceWorker.controller) { S.update = reg.waiting; if (!early() || !renewed()) top(); } };
      ready();
      reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { ready(); if (w.state === 'activated') offline.check(); }); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden && navigator.onLine) reg.update().catch(() => {}); });
    }).catch(() => {});
  }
}
/** The lifts of the ski passes, and the places to eat: the rest works without them. They may come a little later, and are asked for again while they are missing. */
const EXTRA = { passes: 'data/passes.json', eat: 'data/eat.json' }, asked = new Set();
async function extra(k, times) {
  if (S[k] || asked.has(k)) return; asked.add(k); const v = await loadJson(EXTRA[k], times).catch(() => null); asked.delete(k); if (!v) return;
  S[k] = v; if (!S.net) return;
  if (k === 'passes') {
    noPass(); app.passChanged(); checkHome(true); const c = covered(), r = S.route;
    if (c && r && !S.nav && r.legs.some((l) => l.k === 'lift' && !c.has(l.l.id))) { const from = S.routeFrom, to = S.routeTo, page = r.tour ? 'sellaronda' : 'directions', shown = isOpen('route'); dropRoute(); if (shown) { open(page); if (!r.tour) find('route', page, { from, to }); } } // planned before it was known which lifts the pass covers
  }
  render(); redraw('eat', 'place', 'pass', 'menu', 'directions');
}
const noPass = () => { if (S.passes && S.pass && !passOf()) { S.pass = null; saved.set('pass', null); } };
async function start() {
  render();
  if (navigator.serviceWorker?.controller) keepOnPhone();
  if (!saved.get('intro')) open('intro'); // can be read while the data come
  const died = tries()?.n || 0; let engine;
  const late = () => { if (document.hidden) setTimeout(late, 30000); else if (S.mapState === 'loading') { S.mapState = 'fail'; top(); } }; setTimeout(late, 90000); // something never answers: from now on a tap tries again; a map that comes later is still shown
  try {
    const data = Promise.all([loadJson('data/ski.json'), loadJson('data/pois.json')]), more = [extra('passes'), extra('eat')], soon = (ms) => new Promise((r) => { setTimeout(r, ms); });
    if (died < 2) { engine = import('./map.js'); warm(); engine.catch(() => {}); } // side by side with the data, not after them
    const [raw, pois] = await data; await Promise.race([Promise.all(more), soon(1500)]); if (S.pass) await Promise.race([more[0], soon(8000)]); // whoever has chosen a valley pass waits longer for its lifts
    S.net = buildNet(raw); S.adj = buildAdjacency(S.net); S.pois = pois; S.index = buildIndex(S.net, pois); sameMap();
    setTimeout(keepOnPhone, 45000); // at the latest: on a very slow line the map may still be on its way
    noPass();
    if (S.home && !homeItem()) { S.home = null; saved.set('home', null); }
  } catch { S.mapState = 'fail'; if (!isOpen('sos')) close(); top(); keepOnPhone(); return; }
  if (!isOpen('intro')) { if (!saved.get('intro') && !S.sheet) open('intro'); else { redraw(); if (isOpen('lifts', 'place')) status.refresh(); } } // a page asked for too early opens now
  render(); offline.check(); resume(); trackOn(); if (!isOpen('intro')) readLink(); carry();
  try {
    if (died > 1) throw new Error('off');
    const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) throw new Error('webgl');
    gl.getExtension('WEBGL_lose_context')?.loseContext(); // only a question: give its memory back at once
    const light = died === 1, calm = () => count(light ? 1 : 0), brave = () => count(light ? 2 : 1); if (!document.hidden) brave(); // a page that starts in the background draws nothing and has not failed
    addEventListener('pagehide', calm); document.addEventListener('visibilitychange', () => { if (document.hidden) calm(); else if (S.mapState === 'loading') brave(); });
    const { SkiMap } = await engine;
    const loop = (dir) => {
      const first = tourLifts(S.net, dir)[0], n = { kind: 'node', n: first.rev ? first.l.b : first.l.a }, r = planTour(S.net, S.adj, dir, [n], [n], { max: 2 });
      return r.ok ? r.legs.flatMap((l) => l.line || []) : [];
    };
    const nth = {}, towns = new Map(findHomes(S.index).map((x) => [x.i.id, Math.min(nth[x.a] = (nth[x.a] ?? -1) + 1, 2)])); // rank within its area
    // opens on the area where the day ends, otherwise on the Sellaronda; zooming out shows all twelve areas
    const cw = loop('cw'), home = homeItem(), seen = home ? S.net.lifts.filter((l) => l.area === home.area).flatMap((l) => l.line) : cw, xs = seen.map((c) => c[0]), ys = seen.map((c) => c[1]);
    S.map = new SkiMap($('map'), {
      start: seen.length ? [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]] : null,
      light, net: S.net, pois: S.pois, loops: { cw, ccw: loop('ccw') }, lang: getLang(), regions: regions(), towns, photo: PHOTO_MAX,
      onPick: (hit, at) => { if (isOpen('route', 'navlist')) return; if (hit?.type === 'area') showArea(hit.id); else if (hit?.type === 'closer') { S.follow = false; if (S.nav) S.nav.userAt = Date.now(); S.map.zoomBy(2, at); side(); } else if (hit) { if (hit.type === 'stay' && !S.map.stays) return; showItem(hit.type === 'stay' ? stayAt(S.map.stays[hit.id]) : item(hit.type, hit.id), { fly: false }); S.map.reveal(at, room()); } else if (S.sheet) close(); },
      onMode: () => side(), onMoveByUser: touched,
      onLost: (gone) => { if (gone) { S.mapState = 'fail'; top(); } else if (S.mapState === 'fail') { S.mapState = 'ready'; top(); } },
      onGap: (kind) => { // a tile that is neither on the phone nor to be had now
        if (kind === 'sat' && S.photo) { S.photo = false; S.map.setPhoto(false); side(); dock(); toast(t('photoFail'), 7000); } else if (kind !== 'sat' && !S.gaps && offline.map.state !== 'ready') { S.gaps = true; top(); }
      },
      onStyle: () => { applyPass(); offLifts(); drawPosition(); showFriends(); if (S.nav) remap(); else if (S.route) drawRoute(); else S.map?.setRoute(null); drawTrace(true); if (S.sun) paintSun(); else S.map?.setSun(null); },
      onReady: () => { const houses = () => { if (S.map.map.getZoom() < 14 || S.map.stays) return; readStays().then((x) => { if (x && !S.map.stays) S.map.setStays(x.stays); }); }; S.map.map.on('moveend', houses); houses(); setTimeout(calm, 12000); S.mapState = 'ready'; if (saved.get('photo')) { S.photo = true; S.map.setPhoto(true); } document.documentElement.dataset.map = 'ready'; if (friends.spot && isOpen('friend')) S.map.fly(friends.spot.p, 14.5, room()); friends.next?.(); friends.next = null; render(); keepOnPhone(); goOn(); if (navigator.onLine) status.refresh(); }, // closed lifts are grey from the first look
    });
  } catch (e) { S.mapState = { webgl: 'nowebgl', off: 'off' }[e.message] || 'fail'; keepOnPhone(); goOn(); }
  render();
  setInterval(tick, 5000);
}
/** A download that was once begun goes on by itself whenever there is a signal, but not before the map stands: it would take the line away from it. */
async function goOn() { if (S.mapState === 'loading') return; if (offline.map.state === 'unknown') await offline.check(); const m = offline.map; if (saved.get('offline') && m.state === 'partial' && m.error !== 'full' && navigator.onLine) offline.download('map', { auto: true }); }
offline.busy = () => S.mapState === 'loading' || !!(S.map && S.mapState === 'ready' && !document.hidden && !S.map.map.areTilesLoaded());
/** Is there a net again? A few bytes tell. */
const reached = () => fetch('manifest.webmanifest', { method: 'HEAD', cache: 'no-store', signal: window.AbortSignal?.timeout?.(8000) }).then((r) => r.ok, () => false);
/** Then the missing pieces of the map come and the note goes. */
let mending = false;
async function mend() {
  if (!S.gaps || mending || !navigator.onLine || !S.map) return; mending = true;
  if (await reached()) { S.gaps = false; S.map.retry(); top(); }
  mending = false;
}
let fresh = false, trying = false; // the app itself could not be loaded, and now there is a signal: again from the start, but nobody loses the page for an emergency, nor the app to a signal that is gone again
async function restart() { const can = () => fresh && S.mapState === 'fail' && !S.net && !S.sheet && !document.hidden && navigator.onLine; if (trying || !can()) return; trying = true; if (await reached() && can()) location.reload(); trying = false; }
addEventListener('online', () => { fresh = true; restart(); mend(); if (S.net) goOn(); });
/** The app was open all night: a lift marked as closed yesterday is not avoided today. */
function newDay() { if (S.resume && S.resume.date !== today()) { S.resume = null; saved.set('dest', null); } const x = saved.get('shut'); if (!x || x.date === today()) return; S.shut.lifts.clear(); S.shut.pistes.clear(); saveShut(); app.shutChanged(); }
/** Five in the afternoon, or the hour that was chosen: the position goes off too, unless somebody is being guided. Said once, not the next morning. */
function ended(a, b) { if (!S.nav && !S.track && !sharing()) { stopGps(); keepAwake(false); } // the phone may lock itself again, also behind the dark screen
  if ([a, b].includes('now')) toast(t(a && b ? 'bothOver' : a ? 'shareOver' : 'trackOver', { t: hm(rome().min) }), 9000); render(); }
let beat = 0, seen = 0;
function tick() {
  if (document.hidden) return;
  beat++; const a = shareBeat(), b = trackBeat(); if (a || b) ended(a, b); pocketBeat();
  if (S.pos && stale()) drawPosition(); if (beat % 6 === 0 && navigator.onLine) { if (S.gaps) mend(); extra('passes', 1); extra('eat', 1); }
  if (S.nav) { navBeat(); if (!S.nav) return; if (beat % 4 === 0 || stale()) showNav(); return; }
  mid(); if (S.sun) dock(); redraw('day'); if (beat % 4 === 0) { checkHome(false); top(); }
  if (isOpen('lifts', 'place') && !status.current && status.state === 'ok') { status.data = null; status.state = 'idle'; status.refresh(); }
  if (S.resume?.hand && !S.sheet && (seen += 5) > 120) { S.resume = null; saved.set('dest', null); top(); } // asked long enough: whoever wanted to go on has said so
}
// Whoever comes back to the app has the phone in the hand: the dark screen opens by itself, also when the touch does not.
document.addEventListener('visibilitychange', () => { if (document.hidden) { keepDay(); if (S.reload && !S.track && idle()) location.reload(); return; } if ($('pocket')) unpocket(true); if (S.nav || S.track) keepAwake(true); fresh = true; restart(); restartGps(); awake(); navAwake(); newDay(); tick(); });
start();
