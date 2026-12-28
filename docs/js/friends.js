// Friends on the map: only while it is switched on, only for those who have the group's code. Positions of others live in memory and are never written down.
import { S, $, saved, standalone, ios, stale, rome, hm, niceStamp, plainSign } from './core.js';
import { metres } from './net.js';
import { t } from './i18n.js';
import { h, svg, dist } from './ui.js';
import { PAGES, open, close, redraw, btn, tile, box, quiet, head, cells, row, facts, toggle, toast, room, isOpen } from './sheet.js';
import { startGps, needPosition } from './gps.js';
import { readCode, showCode, random, openRoom, Lines, Post, newGroup, gone, hello, mark, phoneIn, charter, readCharter, letter, readLetter } from './relay.js';
import { takeMe, nearText } from './pages.js';
import { pocket } from './nav.js';

const KEEP = 3 * 3600, MOST = 40, EVENING = 20 * 60, DAY = 86400; // the last position lives three hours; at eight in the evening sharing ends by itself
/** list: sender -> { id, name, p, z, acc, time (of the position), made (of the note), end }; state: off, wait, on (somebody has the note), quiet (no signal) */
export const friends = { list: new Map(), state: 'off', changed() {}, spot: null };
let turn = 0, tried = 0, before = false, lines = null, sent = { time: 0, p: null }, told = 0;
const closing = new Set(), over = new Map(); // lines that still have to take a position back; sender -> when they stopped: a relay that missed it must not bring them back
/** Kept on the phone: code, me (this phone's own number), name, until (sharing goes on until then), title, r (of the last word of the administrator), boss (the administrator's phone), a and chair (the administrator's key and the sender of their notes), said (when hello was said, and the name), out (the code has changed without a letter for us).
    Only for the administrator: adm (the secret key), told (when the charter was sent), crew: phone -> { n (name), t (last heard) }, late: who may not have the new code: { t (since when), all (nobody could be read), n (names of those with an old app) } */
const group = () => saved.get('group'), keep = (g) => saved.set('group', g);
const now = () => Math.floor(Date.now() / 1000);
export const sharing = () => friends.state !== 'off';
const SEASON = 240 * DAY, pause = (ms) => new Promise((r) => setTimeout(r, ms)), enterRoom = (g) => openRoom(g.code, g.me, skiDay(), { boss: g.a, chair: g.chair });
const skiDay = () => rome(new Date(Date.now() - 4 * 3600000)).date; // a night out belongs to the day before
const clean = (s, most = 16) => String(s ?? '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim().slice(0, most).trim();
const num = (x, lo, hi) => (typeof x === 'number' && x >= lo && x <= hi ? x : null);
const COLORS = ['#b0126f', '#0b6b3a', '#6a2fc0', '#a34700', '#00657a', '#8a1c1c', '#3c4a9e', '#5d5a00'];
const colorOf = (id) => COLORS[parseInt(String(id).slice(0, 6), 16) % COLORS.length] || COLORS[0];
const clock = (ms) => hm(rome(new Date(ms)).min);
const ago = (time) => { const n = Math.floor((Date.now() - time) / 60000); return n < 3 ? t('justNow') : n < 60 ? t('minAgo', { n }) : t('atTime', { t: clock(time) }); };
const old = (f) => Date.now() - f.time > 10 * 60000;
const spotTime = (f) => (f.time ? niceStamp(f.time) : t('timeNot'));

// ---------------------------------------------------------------- sending and receiving
/** A note: v, n (name), t (when the position was measured), u (until when it may be shown), p (place, accuracy, height). An old position never becomes younger by being sent again. */
async function heard(room, from, n, made) {
  const was = friends.list.get(from); if (!n || n.v !== 1 || made <= (over.get(from) || 0) || (was && was.made >= made)) return;
  if (n.off) { if (over.size > 500) over.clear(); over.set(from, made); if (was) { friends.list.delete(from); show(); } return; }
  if (!Number.isFinite(n.t)) return; const k = phoneOf.get(from) || await phoneIn(room, from, n); if (lines?.room !== room) return; if (k) { phoneOf.set(from, k); met(k, n.n, made); } // proven once for every sender of the day
  const time = Math.min(n.t * 1000, Date.now()), end = (num(n.u, 0, 1e11) || 1e11) * 1000;
  if (Date.now() - time > KEEP * 1000 || Date.now() >= end || (!was && friends.list.size >= MOST)) return;
  const lon = num(n.p?.[0], -180, 180), lat = num(n.p?.[1], -90, 90), here = lon !== null && lat !== null, name = clean(n.n) || '?';
  friends.list.set(from, { id: from, k, name, made, end, time: here || !was?.p ? time : was.time, p: here ? [lon, lat] : was?.p || null, acc: here ? num(n.p[2], 0, 1e5) : was?.acc, z: here ? num(n.p[3], -500, 9000) : was?.z });
  const g = group(); if (g?.late?.n.includes(name)) keep({ ...g, late: { ...g.late, n: g.late.n.filter((x) => x !== name) } }); // has the new code
  if (!was && made * 1000 > told && !(k && seen.has(k))) toast(t('joined', { n: name }));
  const goal = S.nav?.to; if (here && goal?.type === 'spot' && who(goal.id)?.id === from && !S.nav.movedOn && metres(...goal.p, lon, lat) > 300) { S.nav.movedOn = true; toast(t('movedOn', { n: name }), 9000); }
  show();
}
const known = () => S.pos && !stale() && S.pos.accuracy <= 500;
/** What the group gets from this phone now, as a word for the button, the page and the dark screen. */
export const phase = () => (friends.state === 'off' ? '' : S.gps === 'off' ? 'gpsOff' : !known() ? (S.gps === 'wait' ? 'waitGps' : 'shareNoPos') : friends.state === 'on' && lines?.up && !lines.held ? 'shareOn' : friends.state === 'wait' || lines?.held ? 'shareWait' : 'shareQuiet');
async function send() {
  const g = group(), mine = lines; if (!mine?.mark || !g || mine.held) return;
  const left = Math.round((g.until - Date.now()) / 1000); if (left <= 0) { stop(); toast(t('shareOver'), 8000); return; }
  const p = S.pos && S.pos.accuracy <= 500 ? [S.pos.lon, S.pos.lat] : null, at = p ? S.posAt : Date.now(), age = (Date.now() - at) / 1000, no = ++tried;
  if ((!p && (before || sent.p)) || age > KEEP) return; // after a restart the relays still have the last position, with its age: nothing takes its place
  sent = { time: Date.now(), p: p || sent.p };
  const done = () => { if (mine !== lines || no !== tried) return; if (p) friends.sentAt = at; set('on'); }; // only the newest note counts
  if (await mine.send({ v: 1, n: g.name, t: Math.round(at / 1000), u: Math.round(g.until / 1000), p: p && [+p[0].toFixed(5), +p[1].toFixed(5), Math.round(S.pos.accuracy), S.pos.ele === null ? null : Math.round(S.pos.ele)], ...mine.mark }, Math.round(Math.max(60, Math.min(KEEP - age, left))))) done();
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
export const awake = () => { for (const l of [lines, ...closing]) l?.wake(true); post?.go(true); };
addEventListener('online', awake);

/** until: the same evening at eight, or three hours for those who start late */
function evening() { const m = rome().min; return Date.now() + (m >= 4 * 60 && m < EVENING - 60 ? EVENING - m : 180) * 60000; }
/** again: after a restart of the app; hop: the group has a new code, everything else goes on */
export async function begin({ again = false, hop = false } = {}) {
  const g = group(); if (!g || sharing()) return; const mine = ++turn; // a second tap in a hurry changes nothing
  keep({ ...g, until: again || hop ? g.until : evening(), out: undefined }); peeking?.stop(); peeking = null;
  for (const l of closing) if (l.me === g.me + g.code) { l.stop(); closing.delete(l); } // the new note takes the place of the old one; another group keeps its own line until that is done
  before = again; friends.list.clear(); if (!hop) { seen.clear(); crew.clear(); } friends.sentAt = 0; sent = { time: 0, p: null }; told = Date.now() - 60000; friends.state = 'wait'; friends.since = Date.now(); startGps(); show();
  try {
    const room = await enterRoom(g); if (mine !== turn) return; // switched off again in the meantime
    const own = lines = new Lines(room, { note: (from, n, made, door) => (door ? atDoor(room, from, n, made) : heard(room, from, n, made)), state: () => { if (lines === own) show(); } }); own.me = g.me + g.code;
    await own.start(); if (lines !== own) return; post?.drop(own.from); own.mark = await mark(room); if (lines !== own) return; greet(room).catch(() => { /* said with the next start */ }); await send();
  } catch { if (mine !== turn) return; lines = null; friends.state = 'off'; toast(t('shareFail'), 7000); show(); }
}
/** The last position is replaced by an empty note on every relay. Without signal that is done as soon as there is some, while the app is open. */
export async function stop({ hop = false } = {}) {
  const g = group(), mine = lines, out = (sent.p || before) && !hop; turn++; lines = null; friends.state = 'off'; friends.list.clear(); if (g && !hop) keep({ ...g, until: 0 }); if (!hop) show();
  if (!mine) { if (before && g && !hop) enterRoom(g).then(async (r) => { if (!sharing()) mail([await gone(r, KEEP)]); }).catch(() => {}); return; } // switched off before the lines were open, but the relays still have a place from before the restart
  if (!mine.ready) { if (!before) { mine.stop(); return; } await mine.start(); } // nothing has gone out yet: no line is opened any more
  mine.note = () => {}; mine.held = false; closing.add(mine); let done = false;
  mine.took = (url, id) => post?.took(url, id); const end = () => { mine.stop(); closing.delete(mine); mail(); }, taken = () => { if (done) return; done = true; mine.wake(); setTimeout(end, 20000); }; // time for the relays that were out of reach
  if (await mine.send({ v: 1, off: 1 }, KEEP, mine.up ? 4000 : 600, (e) => mail([e], true))) taken(); else if (closing.has(mine)) { if (out) toast(t('stopLater'), 9000); if (mine.newest) mail([mine.newest]); mine.got = taken; setTimeout(end, KEEP * 1000); } // it lies in the mail from the first moment, until every relay has it: the phone may stop the app at any time, and in a tunnel the lines look open for a while
}
/** On opening the app: whoever was sharing goes on until the time that was said, and is told so. */
export function resume() { const g = group(); if (!g?.until) return; if (Date.now() < g.until) { begin({ again: true }); toast(t('shareGoes', { t: clock(g.until) }), 6000); } else keep({ ...g, until: 0 }); }

// ---------------------------------------------------------------- the group itself: its name, who is in it, and what the administrator decides
const crew = new Map(), seen = new Set(), phoneOf = new Map(), HEX = /^[0-9a-f]{64}$/; // phone -> { n, t }: who is in the group, also without sharing now; phones known before the code changed; sender of today -> phone
export const boss = () => !!group()?.adm;
/** A friend by the sender of today, also after the code has changed: then the same phone has another sender. */
const who = (id) => friends.list.get(id) || [...friends.list.values()].find((f) => f.k && f.k === phoneOf.get(id));
const parted = new Map(); // phone -> when it said goodbye: a relay that missed it must not bring it back
function met(k, name, at) {
  const made = Math.min(at, now()), g = group(), n = clean(name) || '?', was = crew.get(k); if (!g || (was && was.t >= made) || at <= (parted.get(k) || 0)) return;
  crew.set(k, { n, t: made }); for (const x of spare([...crew])) crew.delete(x); if (!g.adm || k === g.boss) return;
  const old = g.crew?.[k]; if (old && old.n === n && made - old.t <= 3600) return; const all = { ...g.crew, [k]: { n, t: made } }; for (const x of spare(Object.entries(all))) delete all[x]; keep({ ...g, crew: all }); // the administrator's phone remembers whom to write to when the code changes
}
/** Too many for one group: whoever was not heard for longest and does not share now makes room. */
const spare = (all) => { if (all.length <= 3 * MOST) return []; const live = new Set([...friends.list.values()].map((f) => f.k)); return all.filter(([k]) => !live.has(k)).sort((a, b) => a[1].t - b[1].t).slice(0, all.length - 3 * MOST).map(([k]) => k); };
let post = null, peeking = null, busy = false, judging = null;
/** The notes about the group that some relay still has to get. They go out also while nobody shares: they hold names, never a position. */
const mail = (events, later) => { post ||= new Post({ items: saved.get('post'), keep: (x) => { saved.set('post', x.length ? x : null); redraw('manage', 'friends'); } }); if (events) { post.add(events, later); setTimeout(() => redraw('manage', 'friends'), 5000); } else post.go(); };
const waiting = () => !!post?.waiting, waits = () => waiting() && box('caution', 'warn', t('waitNet'), t('waitNetS'), { id: 'waitNet' });
/** Says that something is done only when a relay has it: with bars but no data the phone believes to be online. */
async function confirmed(text) { const open = () => post?.items.some((x) => !x.ok); for (let i = 0; navigator.onLine && open() && i < 20; i++) await pause(200); toast(open() ? t('savedLater') : text, 7000); }
if (saved.get('post')) setTimeout(mail, 3000);
const holds = (g, room) => ({ r: g.r, g: g.title || '', k: room.id });
/** Once a day, and after a change of name: who I am, and for the administrator what holds for the group. Both would otherwise be forgotten by the relays after a month. */
async function greet(room) {
  for (;;) {
    const g = group(); if (!g || g.code !== room.code) return; const out = [];
    if (g.said?.n !== g.name || now() - g.said.t > DAY) out.push(await hello(room, g.name));
    if (g.adm && !(now() - g.told < DAY)) out.push(await charter(room, g.adm, holds(g, room)));
    const x = group(); if (!out.length || x?.code !== room.code) return;
    if (x.name !== g.name || (g.adm && (x.title !== g.title || x.r !== g.r))) continue; // changed while the note was being made: once more, with what holds now
    keep({ ...x, said: { t: now(), n: g.name }, ...(g.adm && { told: now(), boss: room.id, crew: Object.fromEntries(Object.entries(x.crew || {}).filter(([, c]) => now() - c.t < SEASON)) }) }); mail(out); return;
  }
}
/** A note that lies at the door. */
async function atDoor(room, from, n, made) {
  let g = group(); if (!n || n.v !== 1 || g?.code !== room.code) return;
  if (n.h !== undefined) { // somebody has come or left
    const k = await phoneIn(room.door, from, n); g = group(); if (!k || k === room.id || g?.code !== room.code || now() - made > 31 * DAY) return;
    if (n.h) met(k, n.n, made); else if (!(crew.get(k)?.t > made)) { parted.set(k, made); crew.delete(k); if (g.crew?.[k]) { const c = { ...g.crew }; delete c[k]; keep({ ...g, crew: c }); } }
    show(); return;
  }
  if (g.adm) return; // whoever is the administrator does not take orders
  if (n.to) { const code = await readLetter(room, n); if (code && code !== room.code) follow(room.code, code); return; }
  const c = n.a && await readCharter(room, from, n); g = group(); if (!c || g?.code !== room.code) return;
  if (g.chair !== from) { g = { ...g, a: c.a, chair: from }; keep(g); room.chair = from; } if (c.r <= (g.r || 0)) return;
  if (c.x === 'end') { typedName = g.name; stop(); keep(null); toast(t(g.title ? 'groupEnded' : 'groupEndedS', { n: g.title }), 12000); redraw(); return; }
  if (c.x === 'moved') { // the letter lies on the relays too, or there is none for this phone: judged only when they have been read to the end
    if (g.out) return; // told already
    const own = lines?.room === room ? lines : null; if (own) { own.held = true; show(); } if (judging === room) return; judging = room;
    const judge = () => { const x = group(), last = judging === room; if (x?.code !== room.code || own !== lines) { if (last) judging = null; return; } if (own && !own.all.some((l) => l.read)) { setTimeout(judge, 5000); return; } if (last) judging = null; keep({ ...x, out: 1 }); if (sharing()) stop(); toast(t('outT'), 9000); redraw(); peek(); };
    setTimeout(judge, 15000); return;
  }
  keep({ ...g, r: c.r, title: clean(c.g, 24), boss: HEX.test(c.k) ? c.k : undefined }); show();
}
/** The administrator has changed the code, and this phone has got the new one. */
function follow(old, code) {
  const g = group(); if (g?.code !== old) return;
  hop({ ...g, code, r: 0, a: undefined, chair: undefined, said: undefined, out: undefined }); toast(t('codeNew'), 7000);
}
function hop(next) {
  const on = sharing(); for (const f of friends.list.values()) if (f.k) seen.add(f.k); for (const k of crew.keys()) seen.add(k);
  if (on) stop({ hop: true }); crew.clear(); keep(next); if (on) begin({ hop: true }); else show(); redraw();
}
/** What the administrator does goes to the relays as soon as there is signal; on this phone it holds at once. */
async function decide(what) { if (busy) return false; busy = true; redraw(); try { return await what(); } catch { toast(t('shareFail'), 7000); return false; } finally { busy = false; redraw(); } }
const title = (g = group()) => g?.title || t('groupT');
const setTitle = (name) => decide(async () => {
  const g = group(), room = await enterRoom(g), next = { ...g, title: clean(name, 24), r: Math.max((g.r || 0) + 1, now()), told: now(), boss: room.id }, e = await charter(room, g.adm, holds(next, room));
  if (group()?.code !== g.code) return false; keep({ ...group(), title: next.title, r: next.r, told: next.told, boss: next.boss }); mail([e]); show(); return true;
});
/** Whoever has just joined must be known before the letters are written. All relays are asked again, because a line that looks open may be dead. false: none could be read now. */
async function readDoor() {
  if (!lines && !peeking) await peek();
  const l = lines || peeking, read = () => l.clear && l.all.some((x) => x.heard); if (!l) return false;
  l.held = true; l.wake(true); // the last position does not go out once more
  for (let i = 0; navigator.onLine && !read() && !l.all.every((x) => x.failed) && i < 30; i++) await pause(200);
  await l.work; l.held = false; return read();
}
/** Who is in the group, as this phone knows it: phone -> { n, t } */
const folk = (g = group()) => ({ ...g.crew, ...Object.fromEntries([...friends.list.values()].filter((f) => f.k && f.k !== g.boss).map((f) => [f.k, { n: f.name, t: f.made }])) });
/** One person can be in the list twice, with the browser and with the installed app: whoever has the same name goes too. */
const twins = (k, n) => Object.entries(folk()).filter(([x, c]) => x !== k && c.n.toLowerCase() === n.toLowerCase()).map(([x]) => x);
/** Whoever is taken out knows the code. So there is a new one, and all the others get it by themselves, each in a letter of their own. */
const newKeys = (without, name) => decide(async () => {
  const read = await readDoor(), g = group(); if (!g?.adm) return false;
  const [room, fresh] = await Promise.all([enterRoom(g), newGroup()]), out = [], done = new Set(), left = new Set(without ? [without, ...twins(without, name)] : []);
  const next = () => Object.keys(folk()).find((k) => !done.has(k) && !left.has(k) && k !== room.id); // whoever comes in while the letters are being written gets one too
  for (let k = next(); k && group()?.code === g.code; k = next()) { done.add(k); try { out.push(await letter(room, g.adm, k, fresh.code)); } catch { /* no key at all: a made-up entry */ } }
  out.push(await charter(room, g.adm, { ...holds(g, room), r: Math.max((g.r || 0) + 1, now()), x: 'moved' }));
  const x = group(); if (x?.code !== g.code) return false; const all = folk(x), c = Object.fromEntries([...done].filter((k) => all[k]).map((k) => [k, all[k]]));
  const names = [...friends.list.values()].filter((f) => !f.k && f.id !== without && f.name.toLowerCase() !== name?.toLowerCase()).map((f) => f.name); // an app from before there were administrators: it cannot get a letter
  mail(out); hop({ ...x, ...fresh, r: now(), crew: c, said: undefined, told: undefined, late: { t: now(), all: !read, n: names } }); if (!sharing()) enterRoom(group()).then(greet).catch(() => {}); return true;
});
const endAll = () => decide(async () => {
  const g = group(), room = await enterRoom(g), e = await charter(room, g.adm, { ...holds(g, room), r: Math.max((g.r || 0) + 1, now()), x: 'end' });
  if (group()?.code !== g.code) return false; typedName = g.name; stop(); keep(null); mail([e]); return true;
});
async function setName(name) {
  const g = group(); if (!g || g.name === name) return; keep({ ...g, name }); show(); if (sharing()) send();
  if (g.said || sharing()) try { await greet(lines?.room || await enterRoom(g)); } catch { /* said with the next start */ }
}
/** Gone from the group: the others do not wait for this phone any more. */
async function depart(g) { if (g?.said) try { mail([await hello(await enterRoom(g), null)]); } catch { /* forgotten after a month */ } }
/** A look at the door, without showing anybody a position: who is in the group may have changed since the administrator last shared; and for a phone without the new code, whether a letter has come after all. */
async function peek() {
  const g = group(); if (!(g?.adm || g?.out) || lines || peeking) return;
  try { const room = await enterRoom(g); if (lines || peeking || group()?.code !== g.code) return; const own = peeking = new Lines(room, { only: true, note: (from, n, made) => atDoor(room, from, n, made) }); await own.start(); const rest = () => { if (busy) { setTimeout(rest, 5000); return; } own.stop(); if (peeking === own) peeking = null; }; setTimeout(rest, g.out ? 600000 : 20000); } catch { /* the list as it was */ }
}

/** A mark on the map was tapped. Several in one: closer, until each has its own, or the list if they really stand together. */
function tapped(ids) {
  if (ids.length === 1) return open('friend', { id: ids[0] }); const at = S.map.friends.filter((f) => ids.includes(f.id)).map((f) => f.p);
  if (at.some((p) => metres(...p, ...at[0]) > 40)) { close(); S.follow = false; if (S.nav) S.nav.userAt = Date.now(); friends.changed(); S.map.fit(at, room(), 17); } else open('friends');
}
export function show() {
  const all = [...friends.list.values()].filter((f) => f.p).map((f) => ({ id: f.id, name: f.name, p: f.p, old: old(f), text: ago(f.time), color: colorOf(f.k || f.id) })), x = friends.spot;
  if (x) all.push({ id: 'spot', name: x.name, p: x.p, old: old(x), text: spotTime(x), color: '#0b2f6b' });
  S.map?.setFriends(all, tapped); friends.changed(); redraw('friends', 'friend', 'manage');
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
let typedName = null, typedCode = '', typedTitle = '', sure = 0;
const field = (id, label, value, attrs, set) => h('label', { class: 'find' }, svg(attrs.icon, 24), h('input', { type: 'text', id, value, 'aria-label': label, placeholder: label, autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', maxlength: attrs.max, autocapitalize: attrs.caps, onkeydown: (e) => { if (e.key === 'Enter') { e.target.blur(); attrs.enter?.(); } }, oninput: (e) => set(e.target.value) }));
function need() { const n = clean(typedName ?? group()?.name); if (n) return n; toast(t('nameFirst')); $('myName')?.focus(); return null; }
function enter(code, more) { const name = need(), old = group(); if (!name) return; if (!code) { toast(t('codeWrong'), 7000); return; } if (old?.code === code) { typedCode = ''; setName(name); open('friends'); begin(); return; } typedCode = typedTitle = ''; if (sharing()) stop(); if (old && old.code !== code) depart(old); crew.clear(); keep({ code, me: random(16), name, until: 0, ...more }); open('friends'); begin(); }
const create = () => { const name = clean(typedTitle, 24); if (need()) decide(async () => { const { code, adm } = await newGroup(); enter(code, { adm, title: name, r: now() }); }); };
const invite = (code) => pass(`${t(group()?.title ? 'inviteNamed' : 'inviteText', { c: showCode(code), n: group()?.title })}\n${base()}#g=${code}`);
const spotRow = () => row({ sign: plainSign('send'), title: t('spotSend'), sub: t('spotSendS'), more: false, attrs: { id: 'sendSpot' }, onclick: sendSpot });
const how = () => [quiet(t('sharePrivate')), quiet(t(ios ? 'shareIos' : 'shareOpen'))];
const away = (f) => (S.pos && f.p ? dist(metres(S.pos.lon, S.pos.lat, ...f.p)) : '');

function joinPage(code, menu, other) {
  const g = group();
  return { title: t(code ? 'invited' : 'friends'), sub: code ? showCode(code) : t('friendsS'), back: other ? () => open('friends', { menu }) : menu ? () => open('menu') : null, body: [
    waits(), code && ios && !standalone && [box('', 'phone2', t('inviteApp'), t('inviteAppS')), btn('', t('copyCode'), async () => { try { await navigator.clipboard.writeText(showCode(code)); toast(t('copied')); } catch { toast(showCode(code), 15000); } }, 'copy', { id: 'copyInvite' })],
    (code || other) && g && !g.out && box('caution', 'warn', '', t(g.adm ? 'leavesBoss' : 'leavesOld')),
    h('div', { class: 'group' }, h('span', { class: 'lab', 'aria-hidden': 'true' }, t('yourName')), field('myName', t('yourName'), typedName ?? g?.name ?? '', { icon: 'friends', max: 16, caps: 'words' }, (v) => { typedName = v; })),
    code ? btn('main', t('join'), () => enter(code), 'check', { id: 'join' }) : [h('div', { class: 'group' }, h('span', { class: 'lab', 'aria-hidden': 'true' }, t('groupNameOpt')), field('groupName', t('groupName'), typedTitle, { icon: 'edit', max: 24, caps: 'sentences' }, (v) => { typedTitle = v; })), btn('main', t(busy ? 'oneMoment' : 'newGroup'), create, 'plus', { id: 'newGroup', disabled: busy }),
      h('div', { class: 'group' }, h('span', { class: 'lab', 'aria-hidden': 'true' }, t('haveCode')), field('code', t('code'), typedCode, { icon: 'pocket', max: 400, caps: 'characters' }, (v) => { typedCode = v; }), h('div', { class: 'two' }, navigator.clipboard?.readText && tile(t('paste'), async () => { try { typedCode = await navigator.clipboard.readText(); const c = readCode(typedCode); typedCode = c ? showCode(c) : ''; if (!c) toast(t('codeWrong'), 7000); redraw(); } catch { toast(t('pasteNo'), 6000); } }, 'copy', { id: 'paste' }), tile(t('join'), () => enter(readCode(typedCode)), 'check', { id: 'join' }))),
      !other && [head(t('orOnce')), cells(spotRow())]], box('', 'info', '', t('joinStarts')), how()] };
}
function status() {
  const g = group(), last = friends.sentAt && t('shareLast', { t: clock(friends.sentAt) }), now = phase();
  if (!now) return g.out ? box('caution', 'warn', t('outT'), t('outS'), { id: 'groupOut' }) : box('', 'info', '', t('shareOff'));
  if (now === 'gpsOff') return [box('caution', 'locate', t('gpsOff'), `${t('sharePosOff')}`), btn('main', t('gpsUse'), () => { startGps(); redraw(); }, 'locate', { id: 'shareGps' })];
  if (now === 'waitGps' || now === 'shareNoPos') return box('caution', 'locate', t(now), last || t('shareNoPosS'));
  if (now === 'shareOn') return box('good', 'check', t('shareOn'), t('shareOnS', { t: clock(g.until) }), { id: 'shareOk' });
  return now === 'shareWait' ? box('', 'refresh', t('shareWait')) : box('caution', 'warn', t('shareQuiet'), last ? `${last} ${t('shareQuietS')}` : t('shareQuietN'), { id: 'shareQuiet' });
}
PAGES.friends = (arg = {}) => {
  const g = group(); if (!g || arg.code || arg.other) return joinPage(arg.code, arg.menu, arg.other);
  const on = sharing(), here = new Set([...friends.list.values()].map((f) => f.k)), late = g.late || {}, wait = now() - late.t < 7 * DAY ? late.n : [], rest = [...new Map([...Object.entries(g.crew || {}).filter(([, c]) => now() - c.t < 31 * DAY), ...crew])].filter(([k]) => !here.has(k)).map(([, c]) => c.n), all = [...friends.list.values()].sort((a, b) => (S.pos ? (a.p ? metres(S.pos.lon, S.pos.lat, ...a.p) : 1e9) - (b.p ? metres(S.pos.lon, S.pos.lat, ...b.p) : 1e9) : a.name.localeCompare(b.name)));
  return { title: g.title || t('friends'), sub: t(g.adm ? 'youAreBoss' : 'youAre', { n: g.name }), back: arg.menu ? () => open('menu') : null, body: [
    cells(toggle('shareOn', on, t('shareMine'), t('shareMineS'), (v) => (v ? begin() : stop()))), status(), phase() !== 'shareQuiet' && waits(),
    on && (all.length ? cells(all.map((f) => row({ sign: badge(f), title: f.name, sub: `${f.p ? `${ago(f.time)}${old(f) ? `, ${t('lastSeen')}` : ''}` : t('noPlace')}${f.k && f.k === g.boss ? `, ${t('bossT')}` : ''}`, right: away(f), onclick: () => (f.p ? open('friend', { id: f.id, list: true }) : toast(t('noPlace'))) }))) : quiet(t('nobody'))), on && rest.length > 0 && quiet(t('notSharing', { n: rest.sort((a, b) => a.localeCompare(b)).join(', ') })),
    friends.spot && cells(row({ sign: plainSign('pin'), title: friends.spot.name, sub: `${t('spotT')}, ${spotTime(friends.spot)}`, right: away(friends.spot), attrs: { id: 'spotHere' }, onclick: () => open('friend', { id: 'spot', list: true }) })), // it can share a mark on the map with a friend
    on && cells(row({ sign: plainSign('pocket'), title: t('pocket'), sub: t('pocketShare'), attrs: { id: 'pocketShare' }, onclick: () => { S.sheet && $('btnClose')?.click(); pocket(); } })),
    cells(g.adm && row({ sign: plainSign('shield'), title: t('manage'), sub: t('manageS'), attrs: { id: 'manage' }, onclick: () => open('manage') }), row({ sign: plainSign('edit'), title: t('yourName'), sub: g.name, attrs: { id: 'editName' }, onclick: () => { typedNew = null; open('rename', { what: 'me' }); } })),
    on && !g.adm && !g.boss && friends.state === 'on' && Date.now() - friends.since > 12000 && quiet(t('noBoss')), wait.length > 0 && box('caution', 'info', t('sendNew', { n: wait.join(', ') }), t('sendNewS'), { id: 'sendNew' }), late.all && now() - late.t < DAY && box('caution', 'info', t('sendAll'), t('sendAllS'), { id: 'sendAll' }),
    g.out ? btn('main', t('newCodeHere'), () => open('friends', { other: true, menu: arg.menu }), 'pocket', { id: 'newCodeHere' }) : [head(t('inviteT')), h('div', { class: 'box code', id: 'groupCode' }, h('b', { class: 'coords' }, showCode(g.code))), btn(on && !all.length ? 'main' : '', t('invite'), () => invite(g.code), 'send', { id: 'invite' })],
    cells(spotRow(), row({ sign: plainSign('copy'), title: t('otherCode'), sub: t('otherCodeS'), attrs: { id: 'otherCode' }, onclick: () => open('friends', { other: true, menu: arg.menu }) }),
      row({ sign: plainSign('close'), title: t(Date.now() - sure < 5000 ? 'leaveSure' : 'leave2'), sub: t(g.adm ? 'leaveBoss' : 'leave2S'), more: false, attrs: { id: 'leaveGroup' }, onclick: () => { if (Date.now() - sure > 5000) { sure = Date.now(); redraw(); setTimeout(() => redraw('friends'), 5100); return; } sure = 0; stop(); typedName = g.name; keep(null); depart(g); redraw(); } })), how()], after: (el, first) => { if (first && g.out) peek(); } };
};
/** Another name for oneself, or for the group. */
PAGES.rename = ({ what }) => {
  const g = group(), me = what === 'me', back = () => open(me ? 'friends' : 'manage'); if (!g || (!me && !g.adm)) return { title: t('friends'), body: [quiet(t('nobody'))] };
  const save = async () => { const v = clean(typedNew ?? (me ? g.name : g.title), me ? 16 : 24); if (me && !v) { toast(t('nameFirst')); $('newName')?.focus(); return; } typedNew = null; if (me) setName(v); else if (!await setTitle(v)) return; if (isOpen('rename')) back(); confirmed(t('savedIt')); };
  return { title: t(me ? 'yourName' : 'groupName'), back, body: [field('newName', t(me ? 'yourName' : 'groupName'), typedNew ?? (me ? g.name : g.title || ''), { icon: me ? 'friends' : 'edit', max: me ? 16 : 24, caps: me ? 'words' : 'sentences', enter: save }, (v) => { typedNew = v; }), btn('main', t(busy ? 'oneMoment' : 'saveIt'), save, 'check', { id: 'saveName', disabled: busy }), quiet(t(me ? 'nameSeen' : 'titleSeen'))] };
};
let typedNew = null;
PAGES.manage = () => {
  const g = group(), back = () => open('friends'); if (!g?.adm) return { title: t('friends'), back, body: [quiet(t('nobody'))] };
  const live = new Map([...friends.list.values()].map((f) => [f.k || f.id, f])), all = new Map([...Object.entries(g.crew || {}).map(([k, c]) => [k, c.n]), ...[...live].map(([k, f]) => [k, f.name])]);
  return { title: t('manage'), sub: title(g), back, body: [
    waits(),
    cells(row({ sign: plainSign('edit'), title: t('groupName'), sub: g.title || t('noTitle'), attrs: { id: 'editTitle' }, onclick: () => { typedNew = null; open('rename', { what: 'title' }); } })),
    head(t('people')), all.size ? cells([...all].sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => row({ sign: badge(live.get(k) || { id: k, name: n, time: 0 }), title: n, sub: t(live.has(k) ? 'sharesNow' : 'sharesNot'), right: t('takeOut'), more: true, attrs: { 'data-member': n }, onclick: () => open('sure', { what: 'out', k, n }) }))) : quiet(t('nobodyYet')),
    cells(row({ sign: plainSign('refresh'), title: t('changeCode'), sub: t('changeCodeS'), attrs: { id: 'changeCode' }, onclick: () => open('sure', { what: 'code' }) }), row({ sign: plainSign('close'), title: t('endGroup'), sub: t('endGroupS'), attrs: { id: 'endGroup' }, onclick: () => open('sure', { what: 'end' }) })), quiet(t('bossHow'))],
  after: (el, first) => { if (first) peek(); } };
};
/** Before something that cannot be taken back: what will happen, in one place. */
PAGES.sure = ({ what, k, n }) => {
  const act = async () => { if (!await (what === 'end' ? endAll() : newKeys(...(what === 'out' ? [k, n] : [])))) return; if (isOpen('sure', 'manage')) open('friends'); /* slow relays: another page may be open by now, and it stays */ confirmed(t(what === 'out' ? 'outDone' : what === 'code' ? 'codeDone' : 'endDone', { n })); };
  return { title: t({ out: 'outQ', code: 'changeCode', end: 'endGroup' }[what], { n }), back: () => open('manage'), body: [box('caution', 'warn', '', `${t({ out: 'outText', code: 'codeText', end: 'endText' }[what], { n })}${what === 'out' && twins(k, n).length ? ` ${t('outTwins', { n, m: twins(k, n).length + 1 })}` : ''}`)], foot: btn('main', t(busy ? 'oneMoment' : { out: 'outYes', code: 'codeYes', end: 'endYes' }[what], { n }), act, what === 'code' ? 'refresh' : 'close', { id: 'doIt', disabled: busy }) };
};
const badge = (f) => h('span', { class: `sign friend${old(f) ? ' old' : ''}`, style: `--pal:${colorOf(f.k || f.id)}` }, h('b', {}, [...f.name][0].toUpperCase()));
PAGES.friend = ({ id, list, fly }) => {
  const got = id === 'spot', f = got ? friends.spot : who(id), back = list && (() => open('friends'));
  if (!f || !f.p) return { title: t('friends'), part: true, back, body: [quiet(t('gone'))] };
  const near = nearText(...f.p), inside = !S.map || S.map.inArea(f.p), aim = { type: 'spot', kind: 'spot', id, name: f.name, p: f.p, z: f.z ?? undefined, time: f.time, now: () => { const x = who(id); return x?.p ? { p: x.p, z: x.z ?? undefined, time: x.time } : null; } };
  return { title: f.name, sub: got ? `${t('spotT')}, ${spotTime(f)}` : `${ago(f.time)}${old(f) ? `, ${t('lastSeen')}` : ''}`, part: true, back, body: [
    inside ? h('div', { class: 'tiles' }, h('button', { class: 'tile main', id: 'goHere', onclick: () => takeMe(aim) }, svg('go', 27), h('span', {}, t('toHere'))), tile(t('showIt'), () => S.map?.fly(f.p, 14.5, room()), 'pin', { id: 'showFriend' })) : box('caution', 'info', '', t('friendOut')),
    facts([[t('distance'), away(f)], [t('heightT'), f.z ? `${Math.round(f.z)} m` : ''], [t('atT'), got ? spotTime(f) : clock(f.time)]]), near && box('', 'piste', '', near), old(f) && box('caution', 'clock', '', t(got ? 'spotOld' : 'oldPlace')), quiet(t('spotNote')),
    !got && boss() && btn('', t('takeOutLong'), () => open('sure', { what: 'out', k: f.k || f.id, n: f.name }), 'close', { id: 'takeOut' }),
    got && btn('', t('spotGone'), () => { friends.spot = null; close(); show(); }, 'close', { id: 'spotGone' })],
  after: (el, first) => { if (!first || !inside) return; S.follow = false; friends.changed(); if (list || fly) S.map?.fly(f.p, 14.5, room()); else S.map?.reveal(f.p, room()); } };
};
