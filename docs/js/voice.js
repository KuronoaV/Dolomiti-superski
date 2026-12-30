// Spoken directions with the voices already on the phone. Only voices that work without a network are used on the slopes.
import { getLang } from './i18n.js';

const synth = window.speechSynthesis;
let voice = null, tried = false, heard = false;

function choose() {
  if (!synth) return null;
  const want = getLang() === 'it' ? 'it' : 'en', all = synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith(want));
  const local = all.filter((v) => v.localService), list = local.length ? local : all;
  // Joke voices on Apple devices share the language tag: prefer the default or a regional match.
  const rank = (v) => (v.default ? 0 : 2) + (/it-IT|en-GB|en-US/i.test(v.lang.replace('_', '-')) ? 0 : 1) + (/albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley/i.test(v.name) ? 5 : 0) + (/enhanced|premium|siri/i.test(v.name) ? -1 : 0);
  return list.sort((a, b) => rank(a) - rank(b))[0] || null;
}
synth?.addEventListener?.('voiceschanged', () => { voice = choose(); });
export const hasVoice = () => !!(synth && (voice ||= choose()));

/** Browsers allow speech only after a tap: say something silent on the Start button. True the first time. */
export function unlock() {
  if (!synth || heard) return false;
  const first = !tried; tried = true; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.onstart = u.onend = () => { heard = true; }; synth.speak(u); // until the phone has really let it through
  return first;
}
let since = 0, free = 0; // when a message last began or ended; when the next one may start
export function say(text, urgent = false) {
  if (!synth || !text) return;
  // iPhone: after a call or Siri the end of a message is sometimes never reported, and then every later one waits for ever. Nothing here takes 20 seconds to say.
  const busy = synth.speaking || synth.pending, clear = busy && (urgent || Date.now() - since > 20000);
  if (clear) { synth.cancel(); free = Date.now() + 300; } // up to iOS 26 a message right after cancel() is dropped (WebKit bug 191745)
  if (synth.paused) synth.resume(); // an iPhone may leave the voice on pause after the app was in the background
  voice = choose() || voice;
  const u = new SpeechSynthesisUtterance(text), go = () => { since = Date.now(); synth.speak(u); };
  u.lang = voice ? voice.lang : getLang() === 'it' ? 'it-IT' : 'en-GB'; if (voice) u.voice = voice;
  u.rate = 1; u.onstart = u.onend = u.onerror = () => { since = Date.now(); };
  const wait = free - Date.now(); if (wait > 0) setTimeout(go, wait); else if (busy) synth.speak(u); else go();
}
export const hush = () => synth?.cancel();
