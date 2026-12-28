// Friends on the map: only while it is switched on, only for those who have the group's code. Positions of others live in memory and are never written down.
import { S, $, saved, standalone, ios, stale, rome, hm, niceStamp, plainSign } from './core.js';
import { metres } from './net.js';
import { t } from './i18n.js';
import { h, svg, dist } from './ui.js';
import { PAGES, open, close, redraw, btn, tile, box, quiet, head, cells, row, facts, toggle, toast, room, isOpen } from './sheet.js';
import { startGps, needPosition } from './gps.js';
import { newCode, readCode, showCode, random, openRoom, Lines } from './relay.js';
import { takeMe, nearText } from './pages.js';
import { pocket } from './nav.js';

const KEEP = 3 * 3600, MOST = 40, EVENING = 20 * 60; // the last position lives three hours; at eight in the evening sharing ends by itself
/** list: sender -> { id, name, p, z, acc, time (of the position), made (of the note), end }; state: off, wait, on (somebody has the note), quiet (no signal) */
export const friends = { list: new Map(), state: 'off', changed() {}, spot: null };
let turn = 0, tried = 0, before = false, lines = null, sent = { time: 0, p: null }, told = 0;
const closing = new Set(), over = new Map(); // lines that still have to take a position back; sender -> when they stopped: a relay that missed it must not bring them back
const group = () => saved.get('group'), keep = (g) => saved.set('group', g);
export const sharing = () => friends.state !== 'off';
const skiDay = () => rome(new Date(Date.now() - 4 * 3600000)).date; // a night out belongs to the day before
const clean = (s) => String(s ?? '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim().slice(0, 16).trim();
const num = (x, lo, hi) => (typeof x === 'number' && x >= lo && x <= hi ? x : null);
const COLORS = ['#b0126f', '#0b6b3a', '#6a2fc0', '#a34700', '#00657a', '#8a1c1c', '#3c4a9e', '#5d5a00'];
const colorOf = (id) => COLORS[parseInt(String(id).slice(0, 6), 16) % COLORS.length] || COLORS[0];
const clock = (ms) => hm(rome(new Date(ms)).min);
const ago = (time) => { const n = Math.floor((Date.now() - time) / 60000); return n < 3 ? t('justNow') : n < 60 ? t('minAgo', { n }) : t('atTime', { t: clock(time) }); };
const old = (f) => Date.now() - f.time > 10 * 60000;
const spotTime = (f) => (f.time ? niceStamp(f.time) : t('timeNot'));

// ---------------------------------------------------------------- sending and receiving
/** A note: v, n (name), t (when the position was measured), u (until when it may be shown), p (place, accuracy, height). An old position never becomes younger by being sent again. */
function heard(from, n, made) {
  const was = friends.list.get(from); if (!n || n.v !== 1 || made <= (over.get(from) || 0) || (was && was.made >= made)) return;
  if (n.off) { if (over.size > 500) over.clear(); over.set(from, made); if (was) { friends.list.delete(from); show(); } return; }
  if (!Number.isFinite(n.t)) return;
  const time = Math.min(n.t * 1000, Date.now()), end = (num(n.u, 0, 1e11) || 1e11) * 1000;
  if (Date.now() - time > KEEP * 1000 || Date.now() >= end || (!was && friends.list.size >= MOST)) return;
  const lon = num(n.p?.[0], -180, 180), lat = num(n.p?.[1], -90, 90), here = lon !== null && lat !== null, name = clean(n.n) || '?';
  friends.list.set(from, { id: from, name, made, end, time: here || !was?.p ? time : was.time, p: here ? [lon, lat] : was?.p || null, acc: here ? num(n.p[2], 0, 1e5) : was?.acc, z: here ? num(n.p[3], -500, 9000) : was?.z });
  if (!was && made * 1000 > told) toast(t('joined', { n: name }));
  const goal = S.nav?.to; if (here && goal?.type === 'spot' && goal.id === from && !S.nav.movedOn && metres(...goal.p, lon, lat) > 300) { S.nav.movedOn = true; toast(t('movedOn', { n: name }), 9000); }
  show();
}
const known = () => S.pos && !stale() && S.pos.accuracy <= 500;
/** What the group gets from this phone now, as a word for the button, the page and the dark screen. */
export const phase = () => (friends.state === 'off' ? '' : S.gps === 'off' ? 'gpsOff' : !known() ? (S.gps === 'wait' ? 'waitGps' : 'shareNoPos') : friends.state === 'on' && lines?.up ? 'shareOn' : friends.state === 'wait' ? 'shareWait' : 'shareQuiet');
async function send() {
  const g = group(), mine = lines; if (!mine || !g) return;
  const left = Math.round((g.until - Date.now()) / 1000); if (left <= 0) { stop(); toast(t('shareOver'), 8000); return; }
  const p = S.pos && S.pos.accuracy <= 500 ? [S.pos.lon, S.pos.lat] : null, at = p ? S.posAt : Date.now(), age = (Date.now() - at) / 1000, no = ++tried;
  if ((!p && (before || sent.p)) || age > KEEP) return; // after a restart the relays still have the last position, with its age: nothing takes its place
  sent = { time: Date.now(), p: p || sent.p };
  const done = () => { if (mine !== lines || no !== tried) return; if (p) friends.sentAt = at; set('on'); }; // only the newest note counts
  if (await mine.send({ v: 1, n: g.name, t: Math.round(at / 1000), u: Math.round(g.until / 1000), p: p && [+p[0].toFixed(5), +p[1].toFixed(5), Math.round(S.pos.accuracy), S.pos.ele === null ? null : Math.round(S.pos.ele)] }, Math.round(Math.max(60, Math.min(KEEP - age, left))))) done();
  else if (mine === lines && no === tried) { mine.got = done; set('quiet'); }
}
const set = (state) => { if (friends.state !== state) { friends.state = state; show(); } };
/** With every new position: often while moving, seldom at rest, a little less often in a big group. */
export function moved() {
  if (!lines || !known()) return;
  const wait = Date.now() - sent.time;
  if (!sent.p || (wait > Math.max(20000, friends.list.size * 4000) && metres(...sent.p, S.pos.lon, S.pos.lat) > 25) || wait > 120000) send();
}
/** Every few seconds: the end of the day, positions that have expired, and a sign of life with the last position and its age. */
export function beat() {
  const g = group(); if (!lines || !g) return;
  if (Date.now() >= g.until) { stop(); toast(t('shareOver'), 8000); return; }
  if (Date.now() - sent.time > 300000) send(); else if (friends.state === 'quiet' && lines.up && Date.now() - sent.time > 15000) send();
  let gone = false; for (const [k, f] of friends.list) if (Date.now() - f.time > KEEP * 1000 || Date.now() >= f.end) { friends.list.delete(k); gone = true; }
  const key = [phase(), ...[...friends.list.values()].map((f) => ago(f.time) + old(f))].join(); if (gone || key !== beat.key) { beat.key = key; show(); }
}
export const awake = () => { for (const l of [lines, ...closing]) l?.wake(true); };
addEventListener('online', awake);

/** until: the same evening at eight, or three hours for those who start late */
function evening() { const m = rome().min; return Date.now() + (m >= 4 * 60 && m < EVENING - 60 ? EVENING - m : 180) * 60000; }
export async function begin(again = false) {
  const g = group(), mine = ++turn; if (!g || sharing()) return;
  if (!again) keep({ ...g, until: evening() });
  for (const l of closing) if (l.me === g.me) { l.stop(); closing.delete(l); } // the new note takes the place of the old one; another group keeps its own line until that is done
  before = again; friends.list.clear(); friends.sentAt = 0; sent = { time: 0, p: null }; told = Date.now() - 60000; friends.state = 'wait'; startGps(); show();
  try {
    const room = await openRoom(g.code, g.me, skiDay()); if (mine !== turn) return; // switched off again in the meantime
    const own = lines = new Lines(room, { note: heard, state: () => { if (lines === own) show(); } }); own.me = g.me;
    await own.start(); if (lines === own) await send();
  } catch { if (mine !== turn) return; lines = null; friends.state = 'off'; toast(t('shareFail'), 7000); show(); }
}
/** The last position is replaced by an empty note on every relay. Without signal that is done as soon as there is some, while the app is open. */
export async function stop() {
  const g = group(), mine = lines, out = sent.p || before; turn++; lines = null; friends.state = 'off'; friends.list.clear(); if (g) keep({ ...g, until: 0 }); show();
  if (!mine) return;
  if (!mine.secp) { if (!before) { mine.stop(); return; } await mine.start(); } // nothing has gone out yet: no line is opened any more
  mine.note = () => {}; closing.add(mine); let done = false;
  const end = () => { mine.stop(); closing.delete(mine); }, taken = () => { if (done) return; done = true; mine.wake(); setTimeout(end, 20000); }; // time for the relays that were out of reach
  if (await mine.send({ v: 1, off: 1 }, KEEP)) taken(); else { if (out) toast(t('stopLater'), 9000); mine.got = taken; setTimeout(end, KEEP * 1000); }
}
/** On opening the app: whoever was sharing goes on until the time that was said, and is told so. */
export function resume() { const g = group(); if (!g?.until) return; if (Date.now() < g.until) { begin(true); toast(t('shareGoes', { t: clock(g.until) }), 6000); } else keep({ ...g, until: 0 }); }

/** A mark on the map was tapped. Several in one: closer, until each has its own, or the list if they really stand together. */
function tapped(ids) {
  if (ids.length === 1) return open('friend', { id: ids[0] }); const at = S.map.friends.filter((f) => ids.includes(f.id)).map((f) => f.p);
  if (at.some((p) => metres(p, at[0]) > 40)) { close(); S.map.fit(at, room(), 17); } else open('friends');
}
export function show() {
  const all = [...friends.list.values()].filter((f) => f.p).map((f) => ({ id: f.id, name: f.name, p: f.p, old: old(f), text: ago(f.time), color: colorOf(f.id) })), x = friends.spot;
  if (x) all.push({ id: 'spot', name: x.name, p: x.p, old: old(x), text: spotTime(x), color: '#0b2f6b' });
  S.map?.setFriends(all, tapped); friends.changed(); redraw('friends', 'friend');
}

// ---------------------------------------------------------------- messages that go out by hand
const base = () => new URL('.', location.href).href.split('#')[0];
/** The phone opens its share sheet, or copies, only directly after a tap. If that was too long ago because the position had to be found first, a page asks for one more. */
async function pass(text) {
  if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); toast(t('copied')); } catch { if (isOpen('message')) toast(t('sendNot'), 7000); else open('message', { text, from: S.sheet && { ...S.sheet } }); }
}
PAGES.message = ({ text, from }) => ({ title: t('spotSend'), part: true, back: from && (() => open(from.name, from.arg)), body: [btn('main', t('sendNow'), () => pass(text), 'send', { id: 'sendNow' }), h('p', { class: 'box words' }, text)] });
/** One message with the place where somebody stands now, for any messenger. It is not updated afterwards. */
export async function sendSpot() {
  if (!S.pos || stale()) { toast(t('waitGps'), 16000); await needPosition(); if (S.gps === 'off') return; $('toast')?.remove(); }
  if (!S.pos) { toast(t('gpsFail'), 6000); return; }
  const lat = S.pos.lat.toFixed(5), lon = S.pos.lon.toFixed(5), near = nearText(S.pos.lon, S.pos.lat), name = group()?.name || '';
  await pass(`${t(stale() ? 'spotWas' : 'spotText', { c: `${lat}, ${lon}`, m: Math.round(S.pos.accuracy), t: clock(S.posAt) })}${near ? ` ${t('sosNear')}: ${near}.` : ''}\n${base()}#p=${lat},${lon},${Math.round(S.posAt / 1000)}${name ? `,${encodeURIComponent(name)}` : ''}`);
}
/** An invitation or a place in the address. The part after # never reaches a server; it is taken out of the address at once, before the first page adds an entry to the history. */
let asked = '';
function take() { if (/^#[gp]=/i.test(location.hash)) { asked = location.hash; history.replaceState(history.state, '', location.pathname + location.search); } }
take();
export function readLink() {
  take(); const x = asked; asked = ''; if (!x) return false;
  if (/^#g=/i.test(x)) { const code = readCode(x); if (code) { if (group()?.code === code) open('friends'); else { typedCode = showCode(code); open('friends', { code }); } } else toast(t('codeWrong'), 7000); return true; }
  const [lat, lon, time, name] = x.slice(3).split(','), p = [num(parseFloat(lon), -180, 180), num(parseFloat(lat), -90, 90)]; if (p.includes(null)) return false;
  let who = ''; try { who = clean(decodeURIComponent(name || '')); } catch { /* cut off by the messenger */ }
  friends.spot = { id: 'spot', name: who || t('spotT'), p, time: Math.min(num(+time * 1000, 1.7e12, Date.now() + 300000) || 0, Date.now()) }; show(); open('friend', { id: 'spot', list: false, fly: true }); // time 0: unknown
  return true;
}
addEventListener('hashchange', () => { take(); if (S.net) readLink(); });

// ---------------------------------------------------------------- pages
let typedName = null, typedCode = '', sure = 0;
const field = (id, label, value, attrs, set) => h('label', { class: 'find' }, svg(attrs.icon, 24), h('input', { type: 'text', id, value, 'aria-label': label, placeholder: label, autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', maxlength: attrs.max, autocapitalize: attrs.caps, oninput: (e) => set(e.target.value) }));
function need() { const n = clean(typedName ?? group()?.name); if (n) return n; toast(t('nameFirst')); $('myName')?.focus(); return null; }
function enter(code) { const name = need(); if (!name) return; if (!code) { toast(t('codeWrong'), 7000); return; } typedCode = ''; if (sharing()) stop(); keep({ code, me: random(16), name, until: 0 }); open('friends'); begin(); }
const invite = (code) => pass(`${t('inviteText', { c: showCode(code) })}\n${base()}#g=${code}`);
const spotRow = () => row({ sign: plainSign('send'), title: t('spotSend'), sub: t('spotSendS'), more: false, attrs: { id: 'sendSpot' }, onclick: sendSpot });
const how = () => [quiet(t('sharePrivate')), quiet(t(ios ? 'shareIos' : 'shareOpen'))];
const away = (f) => (S.pos && f.p ? dist(metres(S.pos.lon, S.pos.lat, ...f.p)) : '');

function joinPage(code, menu, other) {
  const g = group();
  return { title: t(code ? 'invited' : 'friends'), sub: code ? showCode(code) : t('friendsS'), back: other ? () => open('friends', { menu }) : menu ? () => open('menu') : null, body: [
    code && ios && !standalone && [box('', 'phone2', t('inviteApp'), t('inviteAppS')), btn('', t('copyCode'), async () => { try { await navigator.clipboard.writeText(showCode(code)); toast(t('copied')); } catch { toast(showCode(code), 15000); } }, 'copy', { id: 'copyInvite' })],
    (code || other) && g && box('caution', 'warn', '', t('leavesOld')),
    h('div', { class: 'group' }, h('span', { class: 'lab', 'aria-hidden': 'true' }, t('yourName')), field('myName', t('yourName'), typedName ?? g?.name ?? '', { icon: 'friends', max: 16, caps: 'words' }, (v) => { typedName = v; })),
    code ? btn('main', t('join'), () => enter(code), 'check', { id: 'join' }) : [btn('main', t('newGroup'), () => enter(newCode()), 'plus', { id: 'newGroup' }),
      h('div', { class: 'group' }, h('span', { class: 'lab', 'aria-hidden': 'true' }, t('haveCode')), field('code', t('code'), typedCode, { icon: 'pocket', max: 400, caps: 'characters' }, (v) => { typedCode = v; }), h('div', { class: 'two' }, navigator.clipboard?.readText && tile(t('paste'), async () => { try { typedCode = await navigator.clipboard.readText(); const c = readCode(typedCode); typedCode = c ? showCode(c) : ''; if (!c) toast(t('codeWrong'), 7000); redraw(); } catch { toast(t('pasteNo'), 6000); } }, 'copy', { id: 'paste' }), tile(t('join'), () => enter(readCode(typedCode)), 'check', { id: 'join' }))),
      !other && [head(t('orOnce')), cells(spotRow())]], box('', 'info', '', t('joinStarts')), how()] };
}
function status() {
  const g = group(), last = friends.sentAt && t('shareLast', { t: clock(friends.sentAt) }), now = phase();
  if (!now) return box('', 'info', '', t('shareOff'));
  if (now === 'gpsOff') return [box('caution', 'locate', t('gpsOff'), `${t('sharePosOff')}`), btn('main', t('gpsUse'), () => { startGps(); redraw(); }, 'locate', { id: 'shareGps' })];
  if (now === 'waitGps' || now === 'shareNoPos') return box('caution', 'locate', t(now), last || t('shareNoPosS'));
  if (now === 'shareOn') return box('good', 'check', t('shareOn'), t('shareOnS', { t: clock(g.until) }), { id: 'shareOk' });
  return now === 'shareWait' ? box('', 'refresh', t('shareWait')) : box('caution', 'warn', t('shareQuiet'), last ? `${last} ${t('shareQuietS')}` : t('shareQuietN'), { id: 'shareQuiet' });
}
PAGES.friends = (arg = {}) => {
  const g = group(); if (!g || arg.code || arg.other) return joinPage(arg.code, arg.menu, arg.other);
  const on = sharing(), all = [...friends.list.values()].sort((a, b) => (S.pos ? (a.p ? metres(S.pos.lon, S.pos.lat, ...a.p) : 1e9) - (b.p ? metres(S.pos.lon, S.pos.lat, ...b.p) : 1e9) : a.name.localeCompare(b.name)));
  return { title: t('friends'), sub: t('youAre', { n: g.name }), back: arg.menu ? () => open('menu') : null, body: [
    cells(toggle('shareOn', on, t('shareMine'), t('shareMineS'), (v) => (v ? begin() : stop()))), status(),
    on && (all.length ? cells(all.map((f) => row({ sign: badge(f), title: f.name, sub: f.p ? `${ago(f.time)}${old(f) ? `, ${t('lastSeen')}` : ''}` : t('noPlace'), right: away(f), onclick: () => (f.p ? open('friend', { id: f.id, list: true }) : toast(t('noPlace'))) }))) : quiet(t('nobody'))),
    on && cells(row({ sign: plainSign('pocket'), title: t('pocket'), sub: t('pocketShare'), attrs: { id: 'pocketShare' }, onclick: () => { S.sheet && $('btnClose')?.click(); pocket(); } })),
    head(t('inviteT')), h('div', { class: 'box code', id: 'groupCode' }, h('b', { class: 'coords' }, showCode(g.code))), btn(on && !all.length ? 'main' : '', t('invite'), () => invite(g.code), 'send', { id: 'invite' }),
    cells(spotRow(), row({ sign: plainSign('copy'), title: t('otherCode'), sub: t('otherCodeS'), attrs: { id: 'otherCode' }, onclick: () => open('friends', { other: true, menu: arg.menu }) }),
      row({ sign: plainSign('close'), title: t(Date.now() - sure < 5000 ? 'leaveSure' : 'leave2'), sub: t('leave2S'), more: false, attrs: { id: 'leaveGroup' }, onclick: () => { if (Date.now() - sure > 5000) { sure = Date.now(); redraw(); setTimeout(() => redraw('friends'), 5100); return; } sure = 0; stop(); typedName = g.name; keep(null); redraw(); } })), how()] };
};
const badge = (f) => h('span', { class: `sign friend${old(f) ? ' old' : ''}`, style: `--pal:${colorOf(f.id)}` }, h('b', {}, [...f.name][0].toUpperCase()));
PAGES.friend = ({ id, list, fly }) => {
  const got = id === 'spot', f = got ? friends.spot : friends.list.get(id), back = list && (() => open('friends'));
  if (!f || !f.p) return { title: t('friends'), part: true, back, body: [quiet(t('gone'))] };
  const near = nearText(...f.p), inside = !S.map || S.map.inArea(f.p), aim = { type: 'spot', kind: 'spot', id, name: f.name, p: f.p, z: f.z ?? undefined, time: f.time, now: () => { const x = friends.list.get(id); return x?.p ? { p: x.p, z: x.z ?? undefined, time: x.time } : null; } };
  return { title: f.name, sub: got ? `${t('spotT')}, ${spotTime(f)}` : `${ago(f.time)}${old(f) ? `, ${t('lastSeen')}` : ''}`, part: true, back, body: [
    inside ? h('div', { class: 'tiles' }, h('button', { class: 'tile main', id: 'goHere', onclick: () => takeMe(aim) }, svg('go', 27), h('span', {}, t('toHere'))), tile(t('showIt'), () => S.map?.fly(f.p, 14.5, room()), 'pin', { id: 'showFriend' })) : box('caution', 'info', '', t('friendOut')),
    facts([[t('distance'), away(f)], [t('heightT'), f.z ? `${Math.round(f.z)} m` : ''], [t('atT'), got ? spotTime(f) : clock(f.time)]]), near && box('', 'piste', '', near), old(f) && box('caution', 'clock', '', t(got ? 'spotOld' : 'oldPlace')), quiet(t('spotNote')),
    got && btn('', t('spotGone'), () => { friends.spot = null; close(); show(); }, 'close', { id: 'spotGone' })],
  after: (el, first) => { if (!first || !inside) return; S.follow = false; friends.changed(); if (list || fly) S.map?.fly(f.p, 14.5, room()); else S.map?.reveal(f.p, room()); } };
};
