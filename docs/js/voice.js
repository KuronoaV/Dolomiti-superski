// Spoken directions with the voices already on the phone. Only voices that work without a network are used on the slopes.
import { getLang } from './i18n.js';

const synth = window.speechSynthesis;
let voice = null, tried = false;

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

/** Browsers allow speech only after a tap: say something silent on the Start button. */
export function unlock() {
  if (!synth || tried) return;
  tried = true; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u);
}
export function say(text, urgent = false) {
  if (!synth || !text) return;
  if (urgent) synth.cancel();
  voice = choose() || voice;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = voice ? voice.lang : getLang() === 'it' ? 'it-IT' : 'en-GB'; if (voice) u.voice = voice;
  u.rate = 1; synth.speak(u);
}
export const hush = () => synth?.cancel();
