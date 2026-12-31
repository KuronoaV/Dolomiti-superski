// Friends on the map: only while it is switched on, only for those who have the group's code. Positions of others live in memory and are never written down.
import { S, $, saved, standalone, ios, stale, today, rome, hm, niceStamp, plainSign, skiDay, kindIcon, itemName, itemSub, eatOf, liftsOf } from './core.js';
import { openSpans } from './time.js';
import { metres } from './net.js';
import { t, cap } from './i18n.js';
import { h, svg, dist } from './ui.js';
import { RANKS, pack, readFigures, ranked, readMeet, newer, holds as stands } from './board.js';
import { PAGES, events, open, close, redraw, btn, tile, box, quiet, head, cells, row, facts, toggle, seg, group as part, toast, room, isOpen } from './sheet.js';
import { startGps, needPosition } from './gps.js';
import { readCode, showCode, random, openRoom, Lines, Post, newGroup, gone, hello, mark, phoneIn, charter, readCharter, letter, readLetter, notice } from './relay.js';
import { takeMe, nearText, placeWords, openSearch } from './pages.js';
import { pocket, movedAway } from './nav.js';
import { figures, endOfDay, offRow } from './day.js';
import { fromHere, options } from './plans.js';
import { project } from './router.js';
import { between } from './between.js';
import { season } from './eat.js';
import { say } from './voice.js';

const KEEP = 3 * 3600, MOST = 40, DAY = 86400; // the last position lives three hours
/** list: sender -> { id, name, p, z, acc, time (of the position), made (of the note), end }; state: off, wait, on (somebody has the note), quiet (no signal) */
export const friends = { list: new Map(), state: 'off', changed() {}, spot: null, count: () => shown().length };
let turn = 0, tried = 0, before = false, lines = null, sent = { time: 0, p: null }, told = 0;
const closing = new Set(), over = new Map(); // lines that still have to take a position back; sender -> when they stopped: a relay that missed it must not bring them back
/** Kept on the phone: code, me (this phone's own number), name, until (sharing goes on until then), title, r (of the last word of the administrator), boss (the administrator's phone), a and chair (the administrator's key and the sender of their notes), said (when hello was said, and the name), out (the code has changed without a letter for us).
    Only for the administrator: adm (the secret key), told (when the charter was sent), crew: phone -> { n (name), t (last heard) }, rank: takes part in the ranking; put: the day something was put on the board; due: no relay has the last word for it yet (2: with a meeting point); meet: the meeting point, a place on the map that somebody chose for all; last: the last day of sharing; not: the day the offer to share again was declined.
    late: who may not have the new code: { t (since when), all (nobody could be read), n (names of those with an old app) } */
const group = () => saved.get('group'), keep = (g) => saved.set('group', g);
const now = () => Math.floor(Date.now() / 1000);
export const sharing = () => friends.state !== 'off';
const SEASON = 240 * DAY, pause = (ms) => new Promise((r) => setTimeout(r, ms)), enterRoom = (g) => openRoom(g.code, g.me, skiDay(), { boss: g.a, chair: g.chair });
/** Whole signs only: an emoji cut in half would stop every message with the name in it. */
export const clean = (s, most = 16) => { let out = ''; for (const c of String(s ?? '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim()) { if (out.length + c.length > most) break; out += c; } return out.trim(); };
const num = (x, lo, hi) => (typeof x === 'number' && x >= lo && x <= hi ? x : null);
const COLORS = ['#b0126f', '#0b6b3a', '#6a2fc0', '#a34700', '#00657a', '#8a1c1c', '#3c4a9e', '#5d5a00'];
const worn = new Map(); // phone -> colour: nobody has the colour of another friend as long as there are enough of them
const colorOf = (id) => { let c = worn.get(id); if (!c) { const i = parseInt(String(id).slice(0, 6), 16) % COLORS.length || 0, used = new Set(worn.values()); c = COLORS.map((_, k) => COLORS[(i + k) % COLORS.length]).find((x) => !used.has(x)) || COLORS[i]; worn.set(id, c); } return c; };
const clock = (ms) => hm(rome(new Date(ms)).min);
const ago = (time) => { const n = Math.floor((Date.now() - time) / 60000); return n < 3 ? t('justNow') : n < 60 ? t('minAgo', { n }) : t('atTime', { t: clock(time) }); };
const old = (f) => Date.now() - f.time > 10 * 60000;
/** Whoever joined with the browser and then again with the installed app is one person: the entry that fell silent before the other one began is not shown any more. Two people with one name both share: they both stay, also when one of them has the phone locked. */
const same = (a, b) => a.toLowerCase() === (b || '').toLowerCase();
const shown = () => { const all = [...friends.list.values()], me = group()?.name; return all.filter((f) => !old(f) || !((same(f.name, me) && f.made < (group()?.joined || 0)) || all.some((x) => x !== f && same(f.name, x.name) && f.made < (came.get(x.k) || 0)))); };
const came = new Map(); // phone -> when it came into the group, as its hello says
const placed = (f) => (f.p ? placeWords(...f.p, f.lift ?? null) : '');
const spotTime = (f) => (f.time ? niceStamp(f.time) : t('timeNot')), spotSub = (f) => (f.name === t('spotT') ? spotTime(f) : `${t('spotT')}, ${spotTime(f)}`);

// ---------------------------------------------------------------- sending and receiving
/** A note: v, n (name), t (when the position was measured), u (until when it may be shown), p (place, accuracy, height). An old position never becomes younger by being sent again. */
async function heard(room, from, n, made) {
  const was = friends.list.get(from); if (!n || n.v !== 1 || made <= (over.get(from) || 0) || (was && was.made >= made)) return;
  if (n.off) { if (over.size > 500) over.clear(); over.set(from, made); if (was) { if (!n.m) lost(was); else setTimeout(() => lost(was, true), 40000); /* it comes back with the new code, unless it was taken out */ friends.list.delete(from); show(); } return; }
  if (!Number.isFinite(n.t)) return; const k = phoneOf.get(from) || await phoneIn(room, from, n); if (lines?.room !== room) return; if (k) { phoneOf.set(from, k); met(k, n.n, made); } // proven once for every sender of the day
  const time = Math.min(n.t * 1000, Date.now()), end = (num(n.u, 0, 1e11) || 1e11) * 1000;
  if (Date.now() - time > KEEP * 1000 || Date.now() >= end || (!was && friends.list.size >= MOST)) return;
  const lon = num(n.p?.[0], -180, 180), lat = num(n.p?.[1], -90, 90), here = lon !== null && lat !== null, name = clean(n.n) || '?';
  friends.list.set(from, { id: from, k, name, made, end, time: here || !was?.p ? time : was.time, p: here ? [lon, lat] : was?.p || null, acc: here ? num(n.p[2], 0, 1e5) : was?.acc, z: here ? num(n.p[3], -500, 9000) : was?.z, lift: here ? num(n.l, 0, 1e5) : was?.lift, max: [1, 2, 3].includes(n.d) ? n.d : null, pass: typeof n.i === 'string' ? n.i.slice(0, 24) : null, down: here && n.b === 1 });
  const g = group(); if (g?.late?.n.includes(name)) keep({ ...g, late: { ...g.late, n: g.late.n.filter((x) => x !== name) } }); // has the new code
  if (!was && made * 1000 > told && !(k && seen.has(k))) toast(t('joined', { n: name }));
  if (same(name, g?.name) && twin !== name && made * 1000 > friends.since + 30000) { twin = name; toast(t('twins', { n: name }), 9000); } // both are sharing: two people, or two phones
  const goal = S.nav?.to; if (here && goal?.type === 'spot' && who(goal.id)?.id === from) movedAway(metres(...goal.p, lon, lat) > 300 ? t('movedOn', { n: name }) : null);
  show();
}
let twin = '';
/** Somebody is being guided to this friend, who does not share any more: said, and the way leads to the last known place. */
function lost(f, later = false) { const to = S.nav?.to, x = to?.type === 'spot' && who(to.id); if (to?.type !== 'spot' || (later ? !!x || (to.id !== f.id && (!f.k || phoneOf.get(to.id) !== f.k)) : x?.id !== f.id)) return; // later: nobody has come back in the place of this one
  if (f.p) { const at = { p: f.p, time: f.time }; S.nav.to = { ...to, ...at }; S.nav.own.routeTo = S.nav.to; if (S.route === S.nav.route) S.routeTo = S.nav.to; } movedAway(t('noMore', { n: f.name }), true); }
const known = () => S.pos && !stale() && S.pos.accuracy <= 500;
/** What the group gets from this phone now, as a word for the button, the page and the dark screen. */
export const phase = () => (friends.state === 'off' ? '' : S.gps === 'off' ? 'gpsOff' : !known() ? (S.gps === 'wait' ? 'waitGps' : 'shareNoPos') : friends.state === 'on' && lines?.up && !lines.held ? 'shareOn' : friends.state === 'wait' || lines?.held ? 'shareWait' : 'shareQuiet');
/** Another window of the app has left the group, or got its new code: these lines belong to something that is over. Nothing goes out through them any more. */
function foreign() {
  const g = group(); if (!lines || (g && lines.me === g.me + g.code)) return false;
  stop({ hop: true, left: !g || !lines.me.startsWith(g.me) }); crew.clear(); board.clear(); spoken = { key: '', at: 0 }; if (g && g.until > Date.now()) begin({ again: true }); else show();
  return true;
}
addEventListener('storage', (e) => { if (e.key === 'ski.group' && lines) foreign(); });
async function send() {
  if (foreign()) return;
  const g = group(), mine = lines; if (!mine?.mark || !g || mine.held) return;
  const left = Math.round((g.until - Date.now()) / 1000); if (left <= 0) return; // the beat ends it
  const p = S.pos && S.pos.accuracy <= 500 ? [S.pos.lon, S.pos.lat] : null, at = p ? S.posAt : Date.now(), age = (Date.now() - at) / 1000, no = ++tried;
  if ((!p && (before || sent.p)) || age > KEEP) return; // after a restart the relays still have the last position, with its age: nothing takes its place
  sent = { time: Date.now(), p: p || sent.p, at };
  const done = () => { if (mine !== lines || no !== tried) return; if (p) friends.sentAt = at; set('on'); }; // only the newest note counts
  if (await mine.send({ v: 1, n: g.name, t: Math.round(at / 1000), u: Math.round(g.until / 1000), p: p && [+p[0].toFixed(5), +p[1].toFixed(5), Math.round(S.pos.accuracy), S.pos.ele === null ? null : Math.round(S.pos.ele)], ...(p && S.ride && { l: S.ride.lift.id, ...(S.ride.node === S.ride.lift.a && { b: 1 }) }), d: S.max, ...(S.pass && { i: S.pass }), ...mine.mark }, Math.round(Math.max(60, Math.min(KEEP - age, left))))) done();
  else if (mine === lines && no === tried) { mine.got = done; set('quiet'); }
}
const set = (state) => { if (friends.state !== state) { friends.state = state; show(); } };
/** With every new position: at once after a pause (the phone was locked), often while moving, seldom at rest, a little less often in a big group. */
export function moved() {
  if (!lines || !known()) return;
  const wait = Date.now() - sent.time;
  if (!sent.p || S.posAt - sent.at > 120000 || (wait > Math.max(20000, friends.list.size * 4000) && metres(...sent.p, S.pos.lon, S.pos.lat) > 25) || wait > 120000) send();
}
/** Every few seconds: the end of the day, positions that have expired, and a sign of life with the last position and its age. */
export function beat() { return pulse() || ''; }
function pulse() {
  foreign(); const g = group(); if (!g) return; chalk(); if (g.due && !lines && !peeking && navigator.onLine && Date.now() - spoken.at > slow) { slow = Math.min(300000, slow * 2); tell(); } if (gathering() !== pulse.meet) { pulse.meet = gathering(); show(); } if (!lines) return;
  if (Date.now() >= g.until) { const late = Date.now() - g.until > 3600000; stop(); return late ? 'late' : 'now'; }
  if (Date.now() - sent.time > 300000) send(); else if (friends.state === 'quiet' && lines.up && Date.now() - sent.time > 15000) send();
  let gone = false; for (const [k, f] of friends.list) if (Date.now() - f.time > KEEP * 1000 || Date.now() >= f.end) { lost(f); friends.list.delete(k); gone = true; }
  const key = [phase(), ...[...friends.list.values()].map((f) => ago(f.time) + old(f))].join(); if (gone || key !== pulse.key) { pulse.key = key; show(); }
}
export const awake = () => { foreign(); for (const l of [lines, ...closing]) l?.wake(true); post?.go(true); slow = 30000; if (group()?.due && !lines) tell(); else if (Date.now() - looked > 300000) look(); };
/** Whoever has a group but does not share now sees the meeting point too: a look when the app is opened or comes back. */
let looked = 0; const look = () => { if (!lines && group() && navigator.onLine) { looked = Date.now(); peek(); } };
addEventListener('online', awake);

/** Another end was chosen while sharing. */
export function newEnd(until) { const g = group(); if (!g || !sharing()) return; keep({ ...g, until }); if (until > Date.now()) { show(); send(); } }
/** again: after a restart of the app; hop: the group has a new code, everything else goes on */
export async function begin({ again = false, hop = false } = {}) {
  const g = group(); if (!g || sharing()) return; const mine = ++turn; // a second tap in a hurry changes nothing
  if (!again && !hop) $('toast')?.remove(); // "it is 17:00, your position is no longer shared" is not true any more
  keep({ ...g, until: again || hop ? Math.min(g.until, endOfDay()) : endOfDay(), out: undefined, last: skiDay() }); peeking?.stop(); peeking = null; spoken = { key: '', at: 0 };
  for (const l of closing) if (l.me === g.me + g.code) { l.stop(); closing.delete(l); } // the new note takes the place of the old one; another group keeps its own line until that is done
  before = again; friends.list.clear(); if (!hop) { seen.clear(); crew.clear(); } friends.sentAt = 0; sent = { time: 0, p: null }; told = Date.now(); friends.state = 'wait'; friends.since = Date.now(); startGps(); show();
  try {
    const room = await enterRoom(g); if (mine !== turn) return; // switched off again in the meantime
    const own = lines = new Lines(room, { note: hears(room), state: () => { if (lines === own) show(); } }); own.me = g.me + g.code;
    await own.start(); if (lines !== own) return; post?.drop(own.from); own.mark = await mark(room); if (lines !== own) return; greet(room).catch(() => { /* said with the next start */ }); tell(); await send();
  } catch { if (mine !== turn) return; lines = null; friends.state = 'off'; toast(t('shareFail'), 7000); show(); }
}
/** The last position is replaced by an empty note on every relay. Without signal that is done as soon as there is some, while the app is open. */
export async function stop({ hop = false, left = false } = {}) {
  const g = group(), mine = lines, out = (sent.p || before) && !hop; turn++; lines = null; friends.state = 'off'; friends.list.clear(); if (g && !hop) { keep({ ...g, until: 0 }); tell(); } if (!hop) show();
  if (!mine) { if (before && g && !hop) enterRoom(g).then(async (r) => { if (!sharing()) mail([await gone(r, KEEP)]); }).catch(() => {}); return; } // switched off before the lines were open, but the relays still have a place from before the restart
  if (!mine.ready) { if (!before) { mine.stop(); return; } await mine.start(); } // nothing has gone out yet: no line is opened any more
  mine.note = () => {}; mine.held = false; closing.add(mine); let done = false;
  mine.took = (url, id) => post?.took(url, id); const end = () => { mine.stop(); closing.delete(mine); mail(); }, taken = () => { if (done) return; done = true; mine.wake(); setTimeout(end, 20000); }; // time for the relays that were out of reach
  if (await mine.send({ v: 1, off: 1, ...(hop && !left && { m: 1 }) }, KEEP, mine.up ? 4000 : 600, (e) => mail([e], true))) taken(); else if (closing.has(mine)) { if (out) toast(t('stopLater'), 9000); if (mine.newest) mail([mine.newest]); mine.got = taken; setTimeout(end, KEEP * 1000); } // it lies in the mail from the first moment, until every relay has it: the phone may stop the app at any time, and in a tunnel the lines look open for a while
}
/** On opening the app: whoever was sharing goes on until the time that was said, and is told so. */
export function resume() { const g = group(); if (g && !(g.until > Date.now())) setTimeout(look, 3000); if (!g?.until) return; if (Date.now() < g.until) { begin({ again: true }); toast(t('shareGoes', { t: clock(group().until) }), 6000); } else keep({ ...g, until: 0 }); }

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
const waiting = () => !!post?.waiting || (group()?.due === 2 && Date.now() - spoken.at > 4500), waits = () => waiting() && box('caution', 'warn', t('waitNet'), t('waitNetS'), { id: 'waitNet' });
/** Says that something is done only when a relay has it: with bars but no data the phone believes to be online. */
async function confirmed(text) { const open = () => post?.items.some((x) => !x.ok) || group()?.due === 2; for (let i = 0; navigator.onLine && open() && i < 20; i++) await pause(200); toast(open() ? t('savedLater') : text, 7000); }
if (saved.get('post')) setTimeout(mail, 3000);
const holds = (g, room) => ({ r: g.r, g: g.title || '', k: room.id });
/** Once a day, and after a change of name: who I am, and for the administrator what holds for the group. Both would otherwise be forgotten by the relays after a month. */
async function greet(room) {
  for (;;) {
    const g = group(); if (!g || g.code !== room.code) return; const out = [];
    if (g.said?.n !== g.name || now() - g.said.t > DAY) out.push(await hello(room, g.name, g.joined));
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
    if (n.h) { if (num(n.j, 1, 1e11)) came.set(k, Math.min(n.j, made)); met(k, n.n, made); } else if (!(crew.get(k)?.t > made)) { parted.set(k, made); crew.delete(k); board.delete(k); if (g.crew?.[k]) { const c = { ...g.crew }; delete c[k]; keep({ ...g, crew: c }); } }
    show(); return;
  }
  if (g.adm) return; // whoever is the administrator does not take orders
  if (n.to) { const code = await readLetter(room, n); if (code && code !== room.code) follow(room.code, code); return; }
  const c = n.a && await readCharter(room, from, n); g = group(); if (!c || g?.code !== room.code) return;
  if (g.chair !== from) { g = { ...g, a: c.a, chair: from }; keep(g); room.chair = from; } if (c.r <= (g.r || 0)) return;
  if (c.x === 'end') { typedName = g.name; stop(); keep(null); events.change(); toast(t(g.title ? 'groupEnded' : 'groupEndedS', { n: g.title }), 12000); redraw(); return; }
  if (c.x === 'moved') { // the letter lies on the relays too, or there is none for this phone: judged only when they have been read to the end
    if (g.out) return; // told already
    if (peeking?.room === room) peeking.held = true; const own = lines?.room === room ? lines : null; if (own) { own.held = true; show(); } if (judging === room) return; judging = room;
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
  const g = group(); next = { ...next, was: [...(g?.was || []), g?.code].filter((c) => c && c !== next.code).slice(-5) }; // an invitation from before still opens this group
  const goal = S.nav?.to?.type === 'spot' && who(S.nav.to.id); if (goal) setTimeout(() => lost(goal, true), 40000); // taken out, or with an old app: it does not come along
  const on = sharing(); for (const f of friends.list.values()) if (f.k) seen.add(f.k); for (const k of crew.keys()) seen.add(k);
  if (on) stop({ hop: true }); crew.clear(); board.clear(); keep(next); spoken = { key: '', at: 0 }; if (on) begin({ hop: true }); else { peeking?.stop(); peeking = null; peek(); tell(); show(); } redraw(); // whoever was taken out is not in the ranking of the new room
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
  const [room, fresh] = await Promise.all([enterRoom(g), newGroup()]), out = [], done = new Set(), left = new Set(without ? [without, ...twins(without, name)] : []); for (const k of left) board.delete(k);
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
  const g = group(); if (!g || lines || peeking) return;
  try { const room = await enterRoom(g); if (lines || peeking || group()?.code !== g.code) return; const own = peeking = new Lines(room, { only: true, note: hears(room) }); await own.start(); const rest = () => { if (busy) { setTimeout(rest, 5000); return; } own.stop(); if (peeking === own) peeking = null; }; setTimeout(rest, g.out ? 600000 : 20000); } catch { /* the list as it was */ }
}

// ---------------------------------------------------------------- the board of the day: the ranking, and where to meet
const board = new Map(); let boardDay = '', spoken = { key: '', at: 0 }, slow = 30000; // phone -> { k, n, f, made }: only in memory; what was last put there from here
const hears = (room) => (from, n, made, where) => (where === room.board ? onBoard(room, from, n, made) : where ? atDoor(room, from, n, made) : heard(room, from, n, made));
const others = () => { if (boardDay !== skiDay()) { boardDay = skiDay(); board.clear(); } return board; };
const meeting = () => { const m = group()?.meet; return stands(m, skiDay(), rome().min) ? m : null; }, gathering = () => { const m = meeting(); return m ? `${m.at}` : ''; };
const meetWhen = (m) => (m.t === null ? t('meetT') : t('meetAt', { t: hm(m.t) }));
const meetFrom = (m) => (m.own ? t('meetByMe') : t('meetBy', { n: m.by }));
async function onBoard(room, from, n, made) {
  if (n?.v !== 1) return; const k = await phoneIn(room.board, from, n), g = group(), all = others(); if (!k || k === room.id || g?.code !== room.code || g.out || room.day !== boardDay || made <= (parted.get(k) || 0)) return;
  const was = all.get(k); if (was ? was.made >= made : all.size >= 3 * MOST) return; all.set(k, { k, n: clean(n.n) || '?', f: readFigures(n.f), made });
  const m = readMeet(n.m, Math.max(made, now()) + 1800), old = g.meet?.day === boardDay ? g.meet : null;
  if (m && newer(m, old)) {
    const before = meeting(), by = clean(n.n) || '?'; keep({ ...g, meet: { ...m, day: boardDay, by } }); const x = meeting(), words = x ? t('meetNew', { n: by, w: meetWhen(x), p: x.n }) : before && m.x ? t('meetOff', { n: by, p: before.n }) : '';
    const told = onTheWay(x, words);
    if (words) { toast(words, 12000); navigator.vibrate?.([200, 100, 200]); if ($('pocket') && S.voice && !told) say(words); }
  }
  show();
}
/** Whoever is being guided to the meeting point sees that it has moved or is off, also when they did it themselves. */
function onTheWay(x, off) { if (S.nav?.to?.id !== 'meet') return false; return x ? movedAway(metres(...S.nav.to.p, ...x.p) > 50 ? t('movedOn', { n: t('meetIt') }) : null) : !!off && movedAway(off, true); }
/** What this phone has to say on the board: its figures, if its owner takes part, and the meeting point if it was set here. Like a position it leaves only after the door has been read:
    the group may have a new code, and whoever was taken out still has the old one. Without signal it is said again later, also after a restart: what it says is kept, not the note. */
async function tell() {
  const g = group(), day = skiDay(); if (!g || g.out) return; const f = g.rank ? pack(figures()) : null, x = g.meet?.own && g.meet.day === day ? g.meet : null, m = x && (x.x ? { a: x.at, x: 1 } : { a: x.at, n: x.n, p: x.p, ...(x.t !== null && { t: x.t }), ...(x.z !== null && { z: x.z }) });
  const key = JSON.stringify([g.code, g.name, f, m]); if (!f && !m && g.put !== day) { if (g.due) keep({ ...g, due: undefined }); return; } if (key === spoken.key && !g.due) return;
  spoken = { key, at: Date.now() }; keep({ ...g, put: day, due: g.due || 1 });
  try {
    if (!lines && !peeking) await peek(); const by = lines || peeking; if (!by || by.room.code !== g.code || by.room.day !== day) return; // once more from the beat
    const e = await notice(by.room, { n: g.name, ...(f && { f }), ...(m && { m }) }, ((240 - rome().min + 1439) % 1440 + 1) * 60); // until four in the morning
    if (group()?.code === g.code && spoken.key === key) by.tell(e, () => { const x = group(); slow = 30000; if (x?.code === g.code && x.due && spoken.key === key) { keep({ ...x, due: undefined }); redraw('friends', 'manage'); } });
  } catch { /* once more from the beat */ }
}
/** Every few minutes while something is counted: the new figures. now: the tracker was stopped. */
export function chalk(now = false) { const g = group(); if (!g?.rank || g.out || (!now && ((!lines && !S.track) || Date.now() - spoken.at < (lines ? 180000 : 600000)))) return; tell(); }
/** Is there a group for a meeting point? */
export const grouped = () => { const g = group(); return !!g && !g.out; };
/** A place on the map becomes the meeting point: the time comes next. */
export const meetAt = (i, back) => { const m = meeting(); meetTime = m && (m.t === null || m.t >= rome().min) ? (m.t === null ? '' : hm(m.t)) : hm(Math.min(Math.ceil((rome().min + 20) / 30) * 30, 23 * 60 + 30)); open('meet', { i, back }); };
/** For the dark screen. */
export const meetLine = () => { const m = meeting(); return m ? `${meetWhen(m)}, ${m.n}` : ''; };
let meetTime = '';
/** At a lift people meet at the bottom, at a run where it begins: that is where the point is. */
const meetName = (i) => (i.type === 'lift' ? t('valleyAt', { n: itemName(i) }) : i.type === 'piste' ? t('topAt', { n: itemName(i) }) : itemName(i));
function setMeet(x) { const g = group(), at = Math.max(now(), (g.meet?.at || 0) + 1); keep({ ...g, due: 2, meet: { ...x, at, day: skiDay(), by: g.name, own: 1 } }); show(); onTheWay(meeting(), t('meetCancelled')); setTimeout(() => redraw('friends'), 5000); return tell(); }
PAGES.meet = ({ i, back } = {}) => {
  const g = group(), m = meeting(), home = () => open('friends'); if (!g) return { title: t('friends'), back: home, body: [quiet(t('nobody'))] };
  if (i) {
    const z = i.poi?.z ?? i.z, save = async () => { const v = document.getElementById('meetTime')?.value || '', p = i.p.map((c) => +c.toFixed(5)), at = v ? +v.slice(0, 2) * 60 + +v.slice(3, 5) : null; if (!stands({ day: skiDay(), t: at }, skiDay(), rome().min)) { toast(t('meetPast'), 7000); return; } open('friends'); await setMeet({ n: clean(meetName(i), 72), p, z: Number.isFinite(z) ? Math.round(z) : null, t: at }); confirmed(t('meetSent')); };
    return { title: t('meetT'), sub: g.title || null, back: back || home, body: [cells(row({ sign: kindIcon(i), title: meetName(i), sub: itemSub(i), right: t('meetNewT'), attrs: { id: 'meetPlace' }, onclick: () => pickMeet({ i, back }) })), part(t('meetTime'), h('input', { type: 'time', id: 'meetTime', value: meetTime, 'aria-label': t('meetTime'), onchange: (e) => { meetTime = e.target.value; } }))], foot: btn('main', t('meetTell'), save, 'send', { id: 'meetTell' }) };
  }
  if (!m) return { title: t('meetT'), part: true, back: home, body: [quiet(t('meetGone'))] };
  const inside = !S.map || S.map.inArea(m.p), near = nearText(...m.p);
  return { title: m.n, sub: `${meetWhen(m)}, ${meetFrom(m)}`, part: true, back: home, body: [
    inside && h('div', { class: 'tiles' }, h('button', { class: 'tile main', id: 'goHere', onclick: () => takeMe({ type: 'spot', kind: 'spot', id: 'meet', name: m.n, p: m.p, z: m.z ?? undefined, now: () => { const x = meeting(); return x && { name: x.n, p: x.p, z: x.z ?? undefined }; } }) }, svg('go', 27), h('span', {}, t('toHere'))), tile(t('meetNewT'), () => { const { n, p, z } = m; meetAt({ type: 'spot', kind: 'spot', id: 'meet', name: n, p, z }, () => open('meet')); }, 'edit', { id: 'meetChange' })),
    facts([[t('distance'), away(m)], [t('heightT'), m.z ? `${m.z} m` : ''], [t('meetLeft'), m.t === null || m.t < rome().min ? '' : m.t - rome().min < 60 ? `${m.t - rome().min} ${t('min')}` : `${Math.floor((m.t - rome().min) / 60)} h ${String((m.t - rome().min) % 60).padStart(2, '0')}`]]), near && box('', 'piste', '', cap(near)), btn('', t('meetCancel'), () => { setMeet({ x: 1 }).then(() => confirmed(t('meetCancelled'))); open('friends'); }, 'close', { id: 'meetCancel' })],
  after: (el, first) => { if (first && inside) { S.follow = false; friends.changed(); S.map?.fly(m.p, 14, room()); } } };
};
/** from: the page where the time is being chosen; it keeps its time. */
const pickMeet = (from) => openSearch({ title: t('meetWhere'), rows: () => [row({ sign: plainSign('friends'), title: t('bestT'), sub: t(everyone().length > 1 ? 'bestS' : 'bestNeeds'), attrs: { id: 'bestPlace' }, onclick: () => { best = null; open('best', { from }); } })], pistes: true, back: () => open(from ? 'meet' : 'friends', from), first: ['hut', 'food', 'bar'], home: true, choose: (i) => (from ? open('meet', { ...from, i }) : meetAt(i)) });
const mineOld = () => !S.pos || Date.now() - S.posAt > 10 * 60000; // the same patience as with a friend
/** Who can be counted: whoever has a fresh position, on a lift from its next station on; each with their own limit and ski pass. */
function everyone() {
  const me = mineOld() ? null : fromHere(), out = me ? [{ name: t('you'), me: true, from: me.start, wait: me.wait, max: S.max, pass: liftsOf(S.pass) }] : [];
  for (const f of shown()) if (f.p && !old(f)) {
    const l = f.lift === null || f.lift === undefined ? null : S.net.lifts[f.lift], x = l && project(l.line, ...f.p), down = f.down && l?.two, n = l && S.net.nodes[down ? l.a : l.b];
    out.push({ name: f.name, max: f.max || S.max, pass: liftsOf(f.pass), ...(x && x.d < 150 ? { from: { type: 'gps', p: [n.lon, n.lat], z: n.ele }, wait: Math.ceil((down ? x.t : 1 - x.t) * l.min) } : { from: { type: 'gps', p: f.p, z: f.z ?? undefined }, wait: 0 }) });
  }
  return out;
}
/** Not a place that is known to be closed when the last of us gets there, or soon after. */
const openThen = (i, min) => { const s = openSpans(eatOf(S.pois[i.id])?.h, today()); return !s || s.some(([a, b]) => min >= a - 5 && min <= b - 20); };
let best = null; // { job } while it is worked out, then the answer of between()
/** The hut that the last of the group reaches soonest: three of them, with everybody's minutes. */
PAGES.best = ({ from } = {}) => {
  const at = rome();
  if (!best) {
    const job = {}, all = everyone(), without = [...(mineOld() ? [t('youOf')] : []), ...shown().filter((f) => !f.p || old(f)).map((f) => f.name)]; best = { job };
    const places = S.index.filter((i) => ['hut', 'food', 'bar'].includes(i.kind) && i.name && i.near < 250 && !season(eatOf(S.pois[i.id]))?.shut);
    setTimeout(() => between(S.net, S.adj, all, places, options(at.date, at.min), { open: openThen, rest: () => new Promise((r) => { setTimeout(r, 0); }) }).catch(() => ({ best: [], out: [] })).then((x) => { if (best?.job === job) { best = { ...x, without, left: all.length - x.out.length }; redraw(); } }), 60);
  }
  const back = () => { best = null; pickMeet(from); }, left = best.job ? [] : [...best.out.map((x) => t(x.why === 'far' ? 'bestFar' : 'bestStuck', { n: x.me ? t('youOf') : x.name })), ...(best.without.length ? [t('bestWithout', { n: best.without.join(', ') })] : [])];
  return { title: t('bestT'), sub: t('bestS'), back, body: [
    best.job ? box('', 'refresh', t('bestWork')) : !best.best.length ? box('caution', 'warn', '', t(best.shut ? 'bestShut' : best.left > 1 ? 'bestNone' : 'bestNeeds'), { id: 'bestNone' })
      : cells(best.best.map((x) => row({ cls: 'tallrow', sign: kindIcon(x.i), title: itemName(x.i), sub: cap(x.each.map((e) => `${e.name} ${e.min} ${t('min')}${e.over ? ` (${t('pisteOf', { c: t(`d${e.over}`) })})` : ''}`).join(', ')), right: `${x.last} ${t('min')}`, attrs: { 'data-best': x.i.name }, onclick: () => { meetAt(x.i, () => open('best', { from })); meetTime = hm(Math.min(Math.ceil((rome().min + x.last + 2) / 5) * 5, 23 * 60 + 55)); redraw(); } }))),
    left.map((x) => box(best.best.length ? 'quiet' : 'caution', best.best.length ? null : 'warn', '', x, { 'data-without': '' }))] };
};
let rankBy = 'top';
const rankValue = (k, v) => (!v ? '–' : k === 'top' ? `${v} km/h` : k === 'runs' ? String(v) : k === 'dist' ? dist(v) : `${Math.round(v)} m`);
function rows() { const g = group(), since = (x) => (x.me ? g.joined : came.get(x.k)) || 0, f = g.rank ? readFigures(pack(figures())) : null, all = [...(g.rank ? [{ k: 'me', me: true, n: g.name, f, made: now() }] : []), ...[...others().values()].filter((x) => x.f)]; return all.filter((r) => !all.some((x) => x !== r && same(x.n, r.n) && x.made > r.made + 600 && r.made < since(x) && (x.f?.dist || 0) >= (r.f?.dist || 0))); }
PAGES.rank = ({ day } = {}) => {
  const g = group(), back = () => open(day ? 'day' : 'friends'); if (!g) return { title: t('rankT'), back, body: [quiet(t('nobody'))] };
  const all = ranked(rows(), rankBy);
  return { title: t('rankT'), sub: g.title || null, back, body: [
    cells(toggle('rankOn', !!g.rank, t('rankMe'), t('rankMeS'), (v) => { keep({ ...group(), rank: v ? 1 : undefined }); redraw(); tell(); })),
    seg('rankBy', RANKS.map(([k]) => [k, t(`rank_${k}`)]), rankBy, (k) => { rankBy = k; redraw(); }),
    all.length ? cells(all.map((r) => row({ cls: `rank${r.me ? ' mine' : ''}`, sign: h('span', { class: `sign place${r.place && r.place <= 3 ? ` n${r.place}` : ''}` }, h('b', {}, r.place ? String(r.place) : '–')), title: r.me ? `${r.n} (${t('you')})` : r.n, sub: !r.me && Date.now() / 1000 - r.made > 1800 ? t('dataOf', { t: clock(r.made * 1000) }) : null, right: rankValue(rankBy, r.v), more: false, attrs: { 'data-who': r.n, disabled: true } }))) : quiet(t('rankNone'))],
  after: (el, first) => { if (first) { peek(); if (g.rank) tell(); } } };
};
const rankLine = () => { const x = ranked(rows(), 'top')[0]; return x?.v ? `${t('topSpeed')}: ${x.n}, ${rankValue('top', x.v)}` : t('rankS'); };
/** In the morning, one tap to go on with the same group. */
export const again = () => { const g = group(), m = rome().min; return g && !g.out && !sharing() && g.last && g.last !== skiDay() && g.not !== skiDay() && Date.now() - Date.parse(g.last) < 7 * DAY * 1000 && m > 7 * 60 && m < 15 * 60 ? { name: g.title, yes: () => begin(), no: () => { keep({ ...group(), not: skiDay() }); friends.changed(); } } : null; };

/** Nobody under the round buttons on both sides. */
const free = () => { const r = room(); return { ...r, left: Math.max(r.left, 92), right: innerWidth > innerHeight ? 168 : r.right }; };
/** A mark on the map was tapped. Several in one: closer, until each has its own, or the list if they really stand together. */
function tapped(ids) {
  if (ids.length === 1) return ids[0] === 'meet' ? open('meet') : open('friend', { id: ids[0] }); const at = S.map.friends.filter((f) => ids.includes(f.id)).map((f) => f.p);
  if (at.some((p) => metres(...p, ...at[0]) > 40)) { close(); S.follow = false; if (S.nav) S.nav.userAt = Date.now(); friends.changed(); S.map.fit(at, free(), 17); } else open('friends');
}
/** Everybody on the map at once, with the meeting point and oneself. */
function seeAll() { const m = meeting(), at = [...shown().map((f) => f.p), m?.p, S.pos && [S.pos.lon, S.pos.lat]].filter((p) => p && S.map.inArea(p)); close(); S.follow = false; if (S.nav) S.nav.userAt = Date.now(); friends.changed(); S.map.fit(at, free(), 15.5); }
export function show() {
  const all = shown().filter((f) => f.p).map((f) => ({ id: f.id, name: f.name, p: f.p, old: old(f), text: ago(f.time), color: colorOf(f.k || f.id) })), x = friends.spot;
  if (x) all.push({ id: 'spot', name: x.name, p: x.p, old: old(x), text: spotTime(x), color: '#0b2f6b' });
  const m = meeting(); if (m) all.push({ id: 'meet', name: meetWhen(m), p: m.p, old: false, text: m.n, color: '#0b57a4', icon: () => svg('flag', 22, 2.4) });
  S.map?.setFriends(all, tapped); friends.changed(); redraw('friends', 'friend', 'manage', 'rank', 'meet');
}

// ---------------------------------------------------------------- messages that go out by hand
export const base = () => new URL('.', location.href).href.split('#')[0];
/** Links of other parts of the app: letter -> what opens them. */
export const links = {};
/** What a link shows on the map: at once, or as soon as the map is there. A link that starts the app is read long before. */
export const onMap = (draw) => { if (S.mapState === 'ready') draw(); else friends.next = draw; };
/** The phone opens its share sheet, or copies, only directly after a tap. If that was too long ago because the position had to be found first, a page asks for one more. */
export async function pass(text, title = t('spotSend')) {
  if (navigator.share) { try { await navigator.share({ text }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return ''; } }
  try { await navigator.clipboard.writeText(text); toast(t('copied')); return 'copied'; } catch { if (isOpen('message')) toast(t('sendNot'), 7000); else open('message', { text, title, from: S.sheet && { ...S.sheet } }); }
  return '';
}
PAGES.message = ({ text, title, from }) => ({ title, part: true, back: from && (() => open(from.name, from.arg)), body: [btn('main', t('sendNow'), () => pass(text, title), 'send', { id: 'sendNow' }), h('p', { class: 'box words' }, text)] });
/** One message with the place where somebody stands now, for any messenger. It is not updated afterwards. */
export async function sendSpot() {
  if (!S.pos || stale()) { toast(t('waitGps'), 16000); await needPosition(); if (S.gps === 'off') return; $('toast')?.remove(); }
  if (!S.pos) { toast(t('gpsFail'), 6000); return; }
  const lat = S.pos.lat.toFixed(5), lon = S.pos.lon.toFixed(5), near = nearText(S.pos.lon, S.pos.lat), name = group()?.name || '';
  await pass(`${t(stale() ? 'spotWas' : 'spotText', { c: `${lat}, ${lon}`, m: Math.round(S.pos.accuracy), t: clock(S.posAt) })}${near ? ` ${t('sosNear')}: ${near}.` : ''}\n${base()}#p=${lat},${lon},${Math.round(S.posAt / 1000)}${name ? `,${encodeURIComponent(clean(name))}` : ''}`);
}
/** An invitation or a place in the address. The part after # never reaches a server; it is taken out of the address at once, before the first page adds an entry to the history. */
let asked = '';
function take() { if (/^#[ghpr]=/i.test(location.hash)) { asked = location.hash; history.replaceState(history.state, '', location.pathname + location.search); } }
take();
/** A link was tapped and its page is not open yet. */
export const linked = () => !!asked;
export function readLink() {
  take(); const x = asked; asked = ''; if (!x) return false; const more = links[x[1].toLowerCase()]; if (more) return more(x.slice(3));
  if (/^#g=/i.test(x)) { const code = readCode(x); if (code) { if (group()?.code === code || (group()?.was || []).includes(code) && !group().out) open('friends'); // also with an invitation from before the code was changed
     else { typedCode = showCode(code); open('friends', { code }); } } else toast(t('codeWrong'), 7000); return true; }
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
function enter(code, more) { const name = need(), old = group(); if (!name) return; if (!code) { toast(t('codeWrong'), 7000); return; } if (old?.code === code || (old && !old.out && (old.was || []).includes(code))) { typedCode = ''; setName(name); open('friends'); begin(); return; } typedCode = typedTitle = ''; if (sharing()) stop(); if (old && old.code !== code) depart(old); crew.clear(); board.clear(); keep({ code, me: random(16), name, until: endOfDay(), joined: now(), ...(old?.out && { was: [...(old.was || []), old.code].slice(-5) }), ...more }); open('friends'); begin(); }
const create = () => { const name = clean(typedTitle, 24), code = readCode(typedCode); if (code) { enter(code); return; } if (need()) decide(async () => { const { code, adm } = await newGroup(); enter(code, { adm, title: name, r: now() }); }); };
const invite = (code) => pass(`${t(group()?.title ? 'inviteNamed' : 'inviteText', { c: showCode(code), n: group()?.title })}\n${base()}#g=${code}`);
const spotRow = () => row({ sign: plainSign('send'), title: t('spotSend'), sub: t('spotSendS'), more: false, attrs: { id: 'sendSpot' }, onclick: sendSpot });
const away = (f) => (S.pos && f.p ? dist(metres(S.pos.lon, S.pos.lat, ...f.p)) : '');

function joinPage(code, menu, other) {
  const g = group();
  return { title: t(code ? 'invited' : 'friends'), sub: code ? showCode(code) : t('friendsS'), back: other ? () => open('friends', { menu }) : menu ? () => open('menu') : null, body: [
    waits(),
    (code || other) && g && !g.out && box('caution', 'warn', '', t(g.adm ? 'leavesBoss' : 'leavesOld')),
    h('div', { class: 'group' }, h('span', { class: 'lab', 'aria-hidden': 'true' }, t('yourName')), field('myName', t('yourName'), typedName ?? g?.name ?? '', { icon: 'friends', max: 16, caps: 'words' }, (v) => { typedName = v; })),
    code ? btn('main', t('join'), () => enter(code), 'check', { id: 'join' }) : [
      h('div', { class: 'group' }, h('span', { class: 'lab', 'aria-hidden': 'true' }, t('haveCode')), field('code', t('code'), typedCode, { icon: 'pocket', max: 400, caps: 'characters' }, (v) => { typedCode = v; }), h('div', { class: 'two' }, navigator.clipboard?.readText && tile(t('paste'), async () => { try { typedCode = await navigator.clipboard.readText(); const c = readCode(typedCode); typedCode = c ? showCode(c) : ''; if (!c) toast(t('codeWrong'), 7000); redraw(); } catch { toast(t('pasteNo'), 6000); } }, 'copy', { id: 'paste' }), h('button', { class: 'tile main', id: 'join', onclick: () => enter(readCode(typedCode)) }, svg('check', 27), h('span', {}, t('join'))))),
      h('div', { class: 'group' }, h('span', { class: 'lab', 'aria-hidden': 'true' }, t('orNew')), field('groupName', t('groupNameOpt'), typedTitle, { icon: 'edit', max: 24, caps: 'sentences' }, (v) => { typedTitle = v; }), btn('', t(busy ? 'oneMoment' : 'newGroup'), create, 'plus', { id: 'newGroup', disabled: busy })),
      !other && [head(t('orOnce')), cells(spotRow())]], quiet(t('joinStarts'), ' ', t('sharePrivate'), ' ', t('shareOpen')),
    code && ios && !standalone && cells(row({ sign: plainSign('phone2'), title: t('inviteApp'), sub: t('inviteAppS'), right: svg('copy', 22), more: false, attrs: { id: 'copyInvite' }, onclick: async () => { try { await navigator.clipboard.writeText(showCode(code)); toast(t('copied')); } catch { toast(showCode(code), 15000); } } }))] };
}
function status() {
  const g = group(), last = friends.sentAt && t('shareLast', { t: clock(friends.sentAt) }), now = phase();
  if (!now) return g.out ? box('caution', 'warn', t('outT'), t('outS'), { id: 'groupOut' }) : null;
  if (now === 'gpsOff') return [box('caution', 'locate', t('gpsOff'), `${t('sharePosOff')}`), btn('main', t('gpsUse'), () => { startGps(); redraw(); }, 'locate', { id: 'shareGps' })];
  if (now === 'waitGps' || now === 'shareNoPos') return S.pos && !stale() && S.pos.accuracy > 1000 ? box('caution', 'locate', t('roughT'), t('roughS'), { id: 'rough' }) : box('caution', 'locate', t(now), last || t('shareNoPosS'));
  if (now === 'shareOn') return null; // the switch itself says until when
  return now === 'shareWait' ? box('', 'refresh', t('shareWait')) : box('caution', 'warn', t('shareQuiet'), last ? `${last} ${t('shareQuietS')}` : t('shareQuietN'), { id: 'shareQuiet' });
}
/** Two taps, so that a glove leaves no group. */
const leaveRow = (g) => row({ sign: plainSign('close'), title: t(Date.now() - sure < 5000 ? 'leaveSure' : 'leave2'), sub: t(g.adm ? 'leaveBoss' : 'leave2S'), more: false, attrs: { id: 'leaveGroup' }, onclick: () => { if (Date.now() - sure > 5000) { sure = Date.now(); redraw(); setTimeout(() => redraw('friends'), 5100); return; } sure = 0; stop(); typedName = g.name; keep(null); depart(g); redraw(); } });
PAGES.friends = (arg = {}) => {
  const g = group(); if (!g || arg.code || arg.other) return joinPage(arg.code, arg.menu, arg.other);
  if (g.out) return { title: g.title || t('friends'), sub: t('youAre', { n: g.name }), back: arg.menu ? () => open('menu') : null, body: [status(), btn('main', t('newCodeHere'), () => open('friends', { other: true, menu: arg.menu }), 'pocket', { id: 'newCodeHere' }), cells(spotRow(), leaveRow(g))] }; // only what still works
  const on = sharing(), m = meeting(), here = new Set([...friends.list.values()].map((f) => f.k)), late = g.late || {}, wait = now() - late.t < 7 * DAY ? late.n : [], rest = [...new Map([...Object.entries(g.crew || {}).filter(([, c]) => now() - c.t < 31 * DAY), ...crew])].filter(([k, c]) => !here.has(k) && !same(c.n, g.name) && ![...friends.list.values()].some((f) => same(f.name, c.n))).map(([, c]) => c.n).filter((n, i, l) => l.findIndex((x) => same(x, n)) === i), all = shown().sort((a, b) => (S.pos ? (a.p ? metres(S.pos.lon, S.pos.lat, ...a.p) : 1e9) - (b.p ? metres(S.pos.lon, S.pos.lat, ...b.p) : 1e9) : a.name.localeCompare(b.name)));
  const alone = on && !all.length && !rest.length, asking = [head(t('inviteT')), h('div', { class: 'box code', id: 'groupCode' }, h('b', { class: 'coords' }, showCode(g.code))), btn(on && !all.length ? 'main' : '', t('invite'), () => invite(g.code), 'send', { id: 'invite' })]; // the first thing to do in a new group
  return { title: g.title || t('friends'), sub: t(g.adm ? 'youAreBoss' : 'youAre', { n: g.name }), back: arg.menu ? () => open('menu') : null, body: [
    cells(toggle('shareOn', on, t('shareMine'), phase() === 'shareOn' ? h('span', { id: 'shareOk' }, t('shareOnS', { t: clock(g.until) })) : t('shareMineS'), (v) => (v ? begin() : stop())), offRow(on && g.until)), status(), phase() !== 'shareQuiet' && waits(),
    on && (all.length ? cells(all.map((f) => row({ sign: badge(f), title: f.name, sub: [cap(f.p ? ago(f.time) : t('noPlace')), placed(f), f.k && f.k === g.boss && t('bossT')].filter(Boolean).join(', '), right: away(f), onclick: () => (f.p ? open('friend', { id: f.id, list: true }) : toast(cap(t('noPlace')))) }))) : !alone && quiet(t('nobody'))), alone && asking, on && rest.length > 0 && quiet(t('notSharing', { n: rest.sort((a, b) => a.localeCompare(b)).join(', ') })),
    on && S.map && all.some((f) => f.p) && btn('', t('seeAll'), seeAll, 'pin', { id: 'seeAll' }),
    cells(row({ sign: plainSign('flag'), title: m ? m.n : t('meetSet'), sub: m ? `${meetWhen(m)}, ${meetFrom(m)}` : t('meetSetS'), right: m && away(m), attrs: { id: 'meet' }, onclick: () => (m ? open('meet') : pickMeet()) }), row({ sign: plainSign('cup'), title: t('rankT'), sub: rankLine(), attrs: { id: 'rank' }, onclick: () => open('rank') })),
    friends.spot && cells(row({ sign: plainSign('pin'), title: friends.spot.name, sub: spotSub(friends.spot), right: away(friends.spot), attrs: { id: 'spotHere' }, onclick: () => open('friend', { id: 'spot', list: true }) })), // it can share a mark on the map with a friend
    on && cells(row({ sign: plainSign('pocket'), title: t('pocket'), sub: t('pocketShare'), attrs: { id: 'pocketShare' }, onclick: () => { S.sheet && $('btnClose')?.click(); pocket(); } })),
    cells(g.adm && row({ sign: plainSign('shield'), title: t('manage'), sub: t('manageS'), attrs: { id: 'manage' }, onclick: () => open('manage') }), row({ sign: plainSign('edit'), title: t('yourName'), sub: g.name, attrs: { id: 'editName' }, onclick: () => { typedNew = null; open('rename', { what: 'me' }); } })),
    on && !g.adm && !g.boss && friends.state === 'on' && Date.now() - friends.since > 12000 && quiet(t('noBoss')), wait.length > 0 && box('caution', 'info', t('sendNew', { n: wait.join(', ') }), t('sendNewS'), { id: 'sendNew' }), late.all && now() - late.t < DAY && box('caution', 'info', t('sendAll'), t('sendAllS'), { id: 'sendAll' }),
    !alone && asking,
    cells(spotRow(), row({ sign: plainSign('copy'), title: t('otherCode'), sub: t('otherCodeS'), attrs: { id: 'otherCode' }, onclick: () => open('friends', { other: true, menu: arg.menu }) }),
      leaveRow(g)), on && quiet(t('shareOpen'))], after: (el, first) => { if (first) peek(); } };
};
/** Another name for oneself, or for the group. */
PAGES.rename = ({ what }) => {
  const g = group(), me = what === 'me', back = () => open(me ? 'friends' : 'manage'); if (!g || (!me && !g.adm)) return { title: t('friends'), body: [quiet(t('nobody'))] };
  const save = async () => { const v = clean(typedNew ?? (me ? g.name : g.title), me ? 16 : 24); if (me && !v) { toast(t('nameFirst')); $('newName')?.focus(); return; } typedNew = null; if (me) setName(v); else if (!await setTitle(v)) return; if (isOpen('rename')) back(); confirmed(t('savedIt')); };
  return { title: t(me ? 'yourName' : 'groupName'), back, body: [field('newName', t(me ? 'yourName' : 'groupName'), typedNew ?? (me ? g.name : g.title || ''), { icon: me ? 'friends' : 'edit', max: me ? 16 : 24, caps: me ? 'words' : 'sentences', enter: save }, (v) => { typedNew = v; }), btn('main', t(busy ? 'oneMoment' : 'saveIt'), save, 'check', { id: 'saveName', disabled: busy })] };
};
let typedNew = null;
PAGES.manage = () => {
  const g = group(), back = () => open('friends'); if (!g?.adm) return { title: t('friends'), back, body: [quiet(t('nobody'))] };
  const live = new Map([...friends.list.values()].map((f) => [f.k || f.id, f])), all = new Map([...Object.entries(g.crew || {}).map(([k, c]) => [k, c.n]), ...[...live].map(([k, f]) => [k, f.name])]);
  return { title: t('manage'), sub: title(g), back, body: [
    waits(),
    cells(row({ sign: plainSign('edit'), title: t('groupName'), sub: g.title || cap(t('noTitle')), attrs: { id: 'editTitle' }, onclick: () => { typedNew = null; open('rename', { what: 'title' }); } })),
    head(t('people')), all.size ? cells([...all].sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => row({ sign: badge(live.get(k) || { id: k, name: n, time: 0 }), title: n, sub: t(live.has(k) ? 'sharesNow' : 'sharesNot'), right: t('takeOut'), more: true, attrs: { 'data-member': n }, onclick: () => open('sure', { what: 'out', k, n }) }))) : quiet(t('nobodyYet')),
    cells(row({ sign: plainSign('refresh'), title: t('changeCode'), sub: t('changeCodeS'), attrs: { id: 'changeCode' }, onclick: () => open('sure', { what: 'code' }) }), row({ sign: plainSign('close'), title: t('endGroup'), sub: t('endGroupS'), attrs: { id: 'endGroup' }, onclick: () => open('sure', { what: 'end' }) }))],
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
  const near = got ? nearText(...f.p) : placed(f), inside = !S.map || S.map.inArea(f.p), aim = { type: 'spot', kind: 'spot', id, name: f.name, p: f.p, z: f.z ?? undefined, time: f.time, now: () => { const x = who(id); return x?.p ? { p: x.p, z: x.z ?? undefined, time: x.time } : null; } };
  return { title: f.name, sub: got ? spotSub(f) : `${cap(ago(f.time))}${old(f) ? `, ${t('lastSeen')}` : ''}`, part: true, back, body: [
    inside ? h('div', { class: 'tiles' }, h('button', { class: 'tile main', id: 'goHere', onclick: () => takeMe(aim) }, svg('go', 27), h('span', {}, t('toHere'))), tile(t('showIt'), () => S.map?.fly(f.p, 14.5, room()), 'pin', { id: 'showFriend' })) : box('caution', 'info', '', t('friendOut')),
    facts([[t('distance'), away(f)], [t('heightT'), f.z ? `${Math.round(f.z)} m` : ''], [t('atT'), got ? '' : clock(f.time)]]), near && box('', 'piste', '', cap(near)), old(f) && box('caution', 'clock', '', t(got ? 'spotOld' : 'oldPlace')),
    got && btn('', t('spotGone'), () => { friends.spot = null; close(); show(); }, 'close', { id: 'spotGone' })],
  after: (el, first) => { if (!first || !inside) return; S.follow = false; friends.changed(); if (list || fly) S.map?.fly(f.p, 14.5, room()); else S.map?.reveal(f.p, room()); } };
};
