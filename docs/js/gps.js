// The position of the phone: asked for on a tap, kept in memory and never stored. Only friends.js sends it, and only while the skier shares it.
import { S, stale, standalone, ios } from './core.js';
import { t } from './i18n.js';
import { toast } from './sheet.js';

/** moved(first): a new position, first: true, or 'again' after a pause; changed(): on, off or waiting */
export const gps = { moved() {}, changed() {} };
let first = false;

/** again: only taken up once more after a pause, everything on the screen stays as it was */
export function startGps(follow = false, again = false) {
  if (follow) S.follow = true;
  if (S.watch !== null) { gps.changed(); return; }
  if (!navigator.geolocation) { toast(t('gpsFail')); return; }
  S.gps = S.pos ? 'on' : 'wait'; first = again && S.pos ? 'again' : true;
  S.watch = navigator.geolocation.watchPosition(got, (e) => {
    if (e.code === 1) { stopGps(); toast(t('gpsDenied'), 9000); } else if (!S.pos) toast(t('gpsFail'));
  }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
  gps.changed();
}
export function stopGps() {
  if (S.watch !== null) navigator.geolocation.clearWatch(S.watch);
  S.watch = null; S.gps = 'off'; S.follow = false; S.pos = null; S.trail = []; S.ride = null; S.homeInfo = null;
  if (S.compass?.fn) for (const k of EVENTS) removeEventListener(k, S.compass.fn);
  S.compass = null; S.map?.setPosition(null); gps.changed();
}
function got({ coords: c, timestamp }) {
  // An iPhone first answers with the place it still remembers, minutes or hours old: it keeps its own time, and never replaces a newer one.
  const now = Date.now(), at = ios && timestamp < now ? timestamp : now; if (S.pos && at < S.posAt && now - at > 2000) return;
  const moving = c.speed > 1.2 && Number.isFinite(c.heading);
  S.pos = { lon: c.longitude, lat: c.latitude, accuracy: c.accuracy || 999, ele: c.altitude, speed: c.speed, course: moving ? c.heading : null };
  S.posAt = at; S.gps = 'on'; draw();
  S.trail = S.trail.filter((q) => q.time <= S.posAt && S.posAt - q.time < 20000); if (S.pos.accuracy <= 60) S.trail.push({ p: [S.pos.lon, S.pos.lat], time: S.posAt, acc: S.pos.accuracy }); // the last seconds, in memory only: they tell whether somebody sits on a lift
  const f = first; first = false; gps.moved(f);
}
export function draw() { if (S.map && S.pos) S.map.setPosition({ ...S.pos, heading: S.pos.course ?? S.compass?.value, stale: stale() }); }

export async function needPosition() {
  if (S.pos && !stale()) return true;
  startGps();
  for (let i = 0; i < (S.pos ? 20 : 60) && (!S.pos || stale()) && S.gps !== 'off'; i++) await new Promise((r) => setTimeout(r, 250));
  return !!S.pos;
}

/** On the move, and the position has only just been switched on: a few seconds more show whether it is a lift. */
export const unsure = () => S.gps === 'on' && S.pos?.speed > 1 && S.trail.length > 0 && S.posAt - S.trail[0].time < 6000;
export async function settle() { for (let i = 0; i < 28 && unsure(); i++) await new Promise((r) => setTimeout(r, 250)); }

const EVENTS = ['deviceorientationabsolute', 'deviceorientation']; let asking = false;
/** How far the page is turned against the phone. An iPhone never turns it upside down: upright is 0, whatever the browser says of the screen. */
const turned = () => /iPhone/.test(navigator.userAgent) && innerHeight > innerWidth ? 0 : window.orientation ?? screen.orientation?.angle ?? 0;
/** Where the phone points, from north: iPhones say it themselves, others only in an event that is measured from north. */
function pointing(e) { const v = Number.isFinite(e.webkitCompassHeading) ? (e.webkitCompassHeading >= 0 ? e.webkitCompassHeading : null) : e.absolute && Number.isFinite(e.alpha) ? 360 - e.alpha : null; return v === null ? null : (v + turned() + 360) % 360; }
/** iPhones ask for the compass separately, and only on a tap. */
export function startCompass(quiet) {
  if (S.compass || asking) return;
  const go = () => {
    let last = 0;
    const fn = (e) => {
      const v = pointing(e), old = S.compass?.value; if (v === null || !S.compass || Date.now() - last < 100 || document.documentElement.dataset.pocket !== undefined) return; // nothing is drawn behind the dark screen
      if (old !== null && Math.abs((v - old + 540) % 360 - 180) < 1.5) return; // held still: nothing to draw
      last = Date.now(); S.compass.value = v; draw();
    };
    S.compass = { fn, value: null }; for (const k of EVENTS) addEventListener(k, fn); if (!quiet) toast(t('compass'), 2000);
  };
  const ask = window.DeviceOrientationEvent?.requestPermission;
  if (!ask) { go(); return; }
  asking = true; ask.call(window.DeviceOrientationEvent).then((r) => { asking = false; if (S.gps === 'off') return; if (r !== 'denied') go(); else S.compass = { value: null }; /* Chrome may say 'prompt' and send the values all the same */ }).catch(() => { asking = false; }); // refused only because the iPhone did not take the press for a tap: asked again with the next one
}
// However the position was switched on, the skis show where one looks: the compass comes with the same tap, or with the next.
addEventListener('click', () => { if (S.gps !== 'off' && !S.compass) startCompass(true); });

/** iOS pauses positioning in the background: start again, so that an old position is not taken for a new one. */
export function restartGps() {
  if (S.watch === null) return;
  navigator.geolocation.clearWatch(S.watch); S.watch = null; startGps(false, true);
}

let lock = null, wish = false;
export async function keepAwake(on) {
  wish = on;
  try {
    if (!on) { const l = lock; lock = null; await l?.release(); } else if (!lock) {
      const l = await navigator.wakeLock?.request('screen');
      if (!wish || lock) await l?.release(); else if (l) { lock = l; l.addEventListener('release', () => { if (lock === l) lock = null; }); } // the answer can come after somebody has thought better of it
    }
  } catch { lock = null; }
  return !!lock && !(standalone && /iPhone OS (1[0-7]_|18_[0-3][_ ])/.test(navigator.userAgent)); // installed apps before iOS 18.4 get a lock that does nothing (WebKit bug 254545)
}
