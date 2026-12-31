// Weather on the mountain, the sun and the webcams. The bulletin is one for the whole region: nothing is asked for that tells where somebody is.
// The last one stays on the phone while it still says something about today, so that it can be read without a signal, with its time.
import { S, saved, around, areaShort, plainSign, rome, hm, today, nextDay } from './core.js';
import { metres } from './net.js';
import { AREAS } from './tour.js';
import { SIGNS, url, parse } from './forecast.js';
import { loadJson } from './store.js';
import { t, getLang, locale, cap } from './i18n.js';
import { h, svg } from './ui.js';
import { PAGES, open, redraw, box, head, cells, row, chipRow, linkRow, facts } from './sheet.js';

/** set by app.js */
export const sunny = { show() {} };
const HOUR = 3600e3, HOME = { en: 'https://weather.province.bz.it/en', it: 'https://meteo.provincia.bz.it/it', de: 'https://wetter.provinz.bz.it/de' };

// ---------------------------------------------------------------- what is known, and asking for it
let got = saved.get('meteo'), failed = 0, asking = null; if (!got || !Number.isFinite(got.at) || !Array.isArray(got.days) || !Array.isArray(got.later) || Date.now() - got.at > 3 * 24 * HOUR) { if (got) saved.set('meteo', null); got = null; }
/** The bulletin, while it still speaks of today or, written in the evening, of tomorrow. */
const speaks = (x) => x.days.some((d) => d.d >= today()); export const bulletin = () => (got && speaks(got) ? got : null);
/** Asked for when the page is opened, at most every three quarters of an hour: it is written once or twice a day. */
export function ask() {
  const lang = getLang(); if (asking || !navigator.onLine || (got && got.lang === lang && Date.now() < got.until) || Date.now() - failed < 60000) return asking || Promise.resolve();
  const c = new AbortController(), timer = setTimeout(() => c.abort(), 12000);
  return asking = fetch(url(lang), { credentials: 'omit', referrerPolicy: 'no-referrer', signal: c.signal }).then(async (r) => { const x = r.ok && parse(await r.json(), lang); if (!x || !speaks(x)) throw new Error(String(r.status)); got = { ...x, until: Date.now() + 0.75 * HOUR }; failed = 0; saved.set('meteo', got); })
    .catch(() => { failed = Date.now(); }).finally(() => { clearTimeout(timer); asking = null; redraw('weather', 'lifts'); });
}
/** What stands on the page is for now: drawn again when one comes back to the app, when the signal is back, and every ten minutes. */
const renew = () => { if (!document.hidden) redraw('weather', 'lifts'); }; document.addEventListener('visibilitychange', renew); addEventListener('online', renew); addEventListener('offline', renew); setInterval(renew, 600000);

// ---------------------------------------------------------------- in words and signs
const deg = (c) => `${c < 0 ? '−' : ''}${Math.abs(c)}°`, STRONG = 3, NB = '\u00a0', sky = (code) => t(`sky_${code}`), day = (d) => (d === today() ? t('today') : d === nextDay(today()) ? t('tomorrow') : new Date(`${d}T12:00:00Z`).toLocaleDateString(locale(), { weekday: 'long', timeZone: 'UTC' }));
const icon = (code, size = 26) => { const s = svg(SIGNS[code], size); s.classList.add('wx', `wx-${SIGNS[code]}`); return h('span', { role: 'img', 'aria-label': sky(code) }, s); };
const windy = ([from, force]) => { const f = t('wxForce').split('|')[force - 1]; return from === null ? f : t('wxFrom', { f, d: t('wxDirs').split('|')[from] }); };

/** The area where I am while the map follows me (it may still be on its way there), otherwise the one that is on the map: where the closest lift stands. */
export function areaHere() { const p = S.follow || !S.map ? around() : S.map.center(); let best = null, m = Infinity; for (const l of S.net.lifts) { const x = metres(...p, ...l.line[0]); if (x < m && AREAS.includes(l.area)) { m = x; best = l.area; } } return best || 'gardena'; }

let cams = null, lost = false; const loadCams = () => { cams ||= loadJson('data/webcams.json').then((x) => { cams = x; lost = false; redraw('weather', 'place'); return x; }).catch(() => { cams = null; if (!lost) { lost = true; redraw('weather'); } return []; }); return cams; };
export const camName = (c) => (getLang() !== 'it' && (c[getLang()] || c.en)) || c.n;
/** For the page of a lift: the camera at one of its stations. */
export function camOf(l) { if (!Array.isArray(cams)) { loadCams(); return null; } const c = l.official && cams.find((x) => x.l?.includes(l.official)); return c && linkRow(c.u, 'Webcam', camName(c), { id: 'liftCam' }); }
/** A picture of ten minutes ago is not shown again as the one of now. */
const fresh = (u) => `${u}${u.includes('?') ? '&' : '?'}at=${Math.floor(Date.now() / 600000)}`;
/** The address comes last: Safari asks for the picture as soon as it has one, whatever is said about waiting afterwards. */
const camTile = (c) => h('a', { class: 'cam', href: c.u, target: '_blank', rel: 'noopener noreferrer' }, h('img', { alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', onerror: (e) => e.target.closest('.cam')?.classList.add('gone'), src: fresh(c.p) }), h('span', {}, camName(c)));

/** The name of the page. */
export const wxName = () => t('wxTitle'), wxSign = () => plainSign('suncloud');
/** One row that leads to the page: with the weather of today where it is known. */
export function weatherRow(area, back) {
  const x = bulletin()?.days.find((d) => d.d === today());
  return row({ sign: x ? plainSign(SIGNS[x.code]) : wxSign(), title: x ? t('wxAt', { c: deg(x.low), m: `2000${NB}m` }) : wxName(), sub: x ? `${sky(x.code)}. ${wxName()}` : areaShort(area), attrs: { id: 'toWeather' }, onclick: () => open('weather', { area, back }) });
}
/** The day that is looked at: today, from five in the afternoon on the next one. */
const mainDay = (x, wish) => { const all = x.days.filter((d) => d.d >= today()); return all.find((d) => d.d === wish) || (rome().min >= 1020 && all.find((d) => d.d > today())) || all[0]; };

PAGES.weather = (arg = {}) => {
  const area = arg.area || areaHere(), show = (more) => { S.sheet.arg = { ...S.sheet.arg, ...more }; redraw(); }, body = []; ask(); const x = bulletin();
  if (x) {
    const m = mainDay(x, arg.day), own = x.lang === getLang();
    body.push(h('div', { class: 'box top wxnow', id: 'wxNow' }, h('div', {}, h('span', { class: 'small' }, `${cap(day(m.d))}, 2000${NB}m`), h('b', { class: 'speed', id: 'wxTemp' }, deg(m.low)), h('span', {}, sky(m.code))), icon(m.code, 92)));
    if (m.wind?.[1] >= STRONG) body.push(box('caution', 'warn', '', t('wxStrong'), { id: 'wxStrong' }));
    body.push(facts([[`3000${NB}m`, m.high === null ? '' : deg(m.high)], [t('wxZero'), m.zero === null ? '' : `${m.zero}${NB}m`], [t('wxLine'), m.line ? (m.line[0] === m.line[1] ? `${m.line[0]}${NB}m` : `${m.line[0]}–${m.line[1]}${NB}m`) : ''], [t('wxWind'), m.wind ? windy(m.wind) : '']]));
    if (own && (m.title || m.text)) body.push(h('div', { class: 'box', id: 'wxText' }, h('div', {}, m.title && h('b', {}, m.title), m.text && h('span', {}, m.text))));
    const others = x.days.filter((d) => d !== m && d.d >= today()), more = x.later.filter((d) => d.d > today());
    if (others.length || more.length) body.push(cells(others.map((d) => row({ sign: icon(d.code, 34), title: cap(day(d.d)), sub: sky(d.code), right: deg(d.low), attrs: { 'data-day': d.d }, onclick: () => show({ day: d.d }) })), more.map((d) => h('div', { class: 'item' }, icon(d.code, 34), h('span', { class: 't' }, h('b', {}, cap(day(d.d))), h('small', {}, sky(d.code)))))));
    const at = rome(new Date(x.at)); body.push(h('p', { class: 'box quiet', id: 'wxSource' }, h('span', {}, `${t('wxMade', { t: `${at.date === today() ? '' : `${t('yesterday')} `}${hm(at.min)}` })} `, h('a', { class: 'link', href: HOME[getLang()], target: '_blank', rel: 'noopener noreferrer' }, t('wxFromT')))));
  } else {
    const none = box('', asking ? 'refresh' : 'cloud', t(asking ? 'wxLoad' : navigator.onLine ? 'wxSilent' : 'wxOffline'), null, { id: 'wxNone' }); body.push(none);
    if (!asking && navigator.onLine) none.append(h('button', { class: 'round', id: 'wxAgain', 'aria-label': t('refresh'), onclick: () => { failed = 0; if (got) got.until = 0; redraw(); } }, svg('refresh', 24)));
  }
  // During the guidance the map is needed for the way.
  body.push(!S.nav && cells(row({ sign: plainSign('sun'), title: t('sunMap'), sub: t('sunMapS'), attrs: { id: 'toSun' }, onclick: () => sunny.show() })), head(t('camsT')), chipRow('wxArea', AREAS.map((a) => [a, areaShort(a)]), area, (a) => show({ area: a })));
  if (Array.isArray(cams)) { const all = cams.filter((c) => c.a === area), pics = all.filter((c) => c.p), rest = all.filter((c) => !c.p); body.push(navigator.onLine && pics.length > 0 && h('div', { class: 'cams', id: 'cams' }, pics.map(camTile)), cells((navigator.onLine ? rest : all).map((c) => linkRow(c.u, camName(c), null, { 'data-cam': c.n })))); } else if (lost) body.push(box('', 'camera', t('camsNone'), null, { id: 'camsNone' }));
  return { title: t('wxTitle'), back: arg.back ? () => open(arg.back.name, arg.back.arg) : null, body, after: (el, fresh) => { if (!fresh) return; loadCams(); const c = el.querySelector('#wxArea'), on = c.querySelector('[aria-pressed=true]'); c.scrollLeft = on.offsetLeft - (c.clientWidth - on.offsetWidth) / 2; } }; // the area that is shown stands in the middle of its row
};
