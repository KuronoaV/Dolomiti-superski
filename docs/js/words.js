// How a step of a route is written and spoken. The hardest part of a step decides its colour, never the average.
import { liftOf, pisteOf, liftName, pisteName, ownName, itemName, pisteSign, liftSign, plainSign } from './core.js';
import { t, getLang, liftNoun, cap } from './i18n.js';
import { hm } from './time.js';
import { dist } from './ui.js';
import { limitOf } from './router.js';

export function hardestOf(s) {
  const p = pisteOf(s.piste);
  return !p.d ? 0 : Math.max(s.d, s.legs.reduce((m, l) => Math.max(m, l.e && !l.e.unknown ? limitOf(l.e) : 0), 0));
}
/** "Pista blu dell’Orso", not "Pista blu Pista dell’Orso". */
const short = (name) => name.replace(/^pista (?:rossa |blu |nera )?/i, '');
const liftWord = (l) => ownName(l) || (l.ref ? t('liftNo', { n: l.ref }) : '');

const walkWords = (s) => (s.legs?.[0]?.mid ? (s.len > 300 ? 'walkOnFar' : 'walkOn') : s.start ? (s.len > 700 ? 'walkFar' : 'walkTo') : s.len > 700 ? 'walkEndFar' : 'walkEnd');

/** { sign, title, sub } for lists and cards. */
export function stepText(s, size = '') {
  if (s.k === 'lift') {
    const l = liftOf(s.lift), wait = s.t1 - s.ride - s.t0; // not open yet: the waiting is not part of the ride
    return { name: `${cap(t(l.type))} ${liftName(l) === cap(t(l.type)) ? '' : liftName(l)}`.trim(), sign: liftSign(l.type, size), title: `${t(s.rev && !l.across ? 'rideDown' : 'takeUp', { k: liftNoun(l.type), n: l.name || l.ref ? liftName(l) : '' }).trim()}${s.second ? `, ${t('second')}` : ''}`, sub: `${wait > 15 ? `${Math.round(s.ride)} ${t('min')}, ${t('liftOpens', { t: hm(s.t1 - s.ride) }).toLowerCase()}` : `${Math.round(s.t1 - s.t0)} ${t('min')}`}${s.rev && l.ask ? `, ${t('askDown')}` : ''}` };
  }
  if (s.k === 'piste') {
    const p = pisteOf(s.piste), nm = short(pisteName(p)), len = `${dist(s.len)}${s.down > 5 ? `, ↓ ${Math.round(s.down)} m` : ''}`;
    const bare = s.legs.some((l) => l.e && pisteOf(l.e.piste).uncontrolled); // also where such a link is only a short part of the step
    if (s.foot) return { sign: plainSign('walk', size), title: nm ? t('onFoot', { n: nm }) : cap(t('footpath')), sub: [dist(s.len), t('footpathHint'), bare && t('uncontrolledStep')].filter(Boolean).join(', ') };
    const d = hardestOf(s), flat = s.connection || s.down < s.len * 0.03;
    return { sign: pisteSign(d, p.ref, size), title: cap((s.connection && !nm ? t('skiConn', { n: '' }) : t(d ? 'skiOn' : 'skiOn0', { c: t(`d${d}`), n: nm })).trim()), sub: [len, s.legs.some((l) => l.over) && t('overLimit'), flat && t('connectionHint'), bare && t('uncontrolledStep')].filter(Boolean).join(', ') };
  }
  const m = dist(s.len);
  // Slopes mapped as open areas have no line of their own.
  if (s.k === 'walk' && s.legs[0].why === 'slope area') return { sign: plainSign('piste', size), title: t('crossSlope', { m }), sub: '' };
  if (s.k === 'walk') return { sign: plainSign('walk', size), title: t('walkGap', { m }), sub: '' };
  return { sign: plainSign('walk', size), title: t(walkWords(s), { m }), sub: s.len > 700 ? cap(t('walkStraight')) : '' };
}

/** Distances the way one says them. */
export function spokenDistance(m) {
  if (m >= 950) { const k = Math.round(m / 100) / 10; return k === 1 ? t('oneKm') : t('kilometres', { n: getLang() === 'en' ? k : String(k).replace('.', ',') }); }
  const n = m > 250 ? Math.round(m / 50) * 50 : Math.max(20, Math.round(m / 10) * 10);
  return t('metres', { n });
}
const numbers = (s) => s.replace(/\(([^)]*)\)/g, ', $1').replace(/ \/ /g, ', ').replace(/\s+/g, ' ');

export function spokenStep(s, turn = null) {
  let x;
  if (s.k === 'lift') { const l = liftOf(s.lift); x = t(s.rev && !l.across ? 'sayDown' : 'sayTake', { k: liftNoun(l.type), n: `${liftWord(l)}${s.second ? `, ${t('second')}` : ''}` }); } else if (s.k === 'piste') {
    const p = pisteOf(s.piste), nm = short(ownName(p) || p.ref || ''), d = hardestOf(s), m = spokenDistance(s.len), conn = s.connection && !nm;
    if (s.foot) x = t('sayWalk', { m });
    else if (turn) x = t(conn ? 'sayTurnConn' : 'sayTurn', { t: turnWord(turn), c: d ? t(`d${d}`) : '', n: nm });
    else x = t(conn ? 'sayConn' : 'saySki', { c: d ? t(`d${d}`) : '', n: nm, m });
  } else if (s.k === 'walk') x = s.legs[0].why === 'slope area' ? t('sayCross', { m: spokenDistance(s.len) }) : `${t('walkGap', { m: spokenDistance(s.len) })}.`;
  else x = `${t(walkWords(s), { m: spokenDistance(s.len) })}.`;
  return numbers(x).replace(/ ([.,])/g, '$1');
}
export const turnWord = (x) => t(x.side === 'straight' ? 'straight' : x.side === 'back' ? 'uturn' : x.slight ? x.side : `turn${x.side}`);
export const turnIcon = (x) => (x.side === 'straight' ? 'straight' : x.side === 'back' ? 'uturn' : x.slight ? `half${x.side}` : x.side);
export const lower = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);
export const placeWords = (i) => (i ? itemName(i) : '');
