// Weather on the mountain for the twelve areas, and the webcams. The forecast comes from MET Norway (CC BY 4.0) for one fixed point of the area that is looked at:
// never for the place where somebody is. The last ones stay on the phone for a day, so that they can be read without a signal, with their time beside them.
import { S, saved, around, areaShort, plainSign, rome, hm, today } from './core.js';
import { metres } from './net.js';
import { AREAS } from './tour.js';
import { ON, POINTS, url, parse, cold } from './forecast.js';
import { loadJson } from './store.js';
import { t, getLang, locale } from './i18n.js';
import { h, svg } from './ui.js';
import { PAGES, open, redraw, box, head, cells, row, chipRow, linkRow } from './sheet.js';

/** set by app.js */
export const sunny = { show() {} };
const KEEP = 24 * 3600e3, good = (x) => !!x && Number.isFinite(x.at) && Array.isArray(x.hours) && Array.isArray(x.days);

// ---------------------------------------------------------------- what is known, and asking for it
const got = new Map(Object.entries(saved.get('meteo') || {}).filter(([a, x]) => POINTS[a] && good(x) && Date.now() - x.at < KEEP)), failed = new Map(), asking = new Map();
if (saved.get('meteo') && !got.size) saved.set('meteo', null);
/** The forecast of an area that can still be read: made less than a day ago. */
export const forecast = (area) => { const x = got.get(area); return ON && x && Date.now() - x.at < KEEP ? x : null; };
/** Asked again only when the source says that there may be news, and never by itself. */
export function ask(area) {
  const x = got.get(area); if (!ON || asking.has(area) || !navigator.onLine || (x && Date.now() < x.until) || Date.now() - (failed.get(area) || 0) < 60000) return asking.get(area) || Promise.resolve();
  const c = new AbortController(), timer = setTimeout(() => c.abort(), 12000), job = fetch(url(area), { credentials: 'omit', referrerPolicy: 'no-referrer', signal: c.signal }).then(async (r) => {
    if (!r.ok) throw new Error(String(r.status)); const y = parse(await r.json()); if (!good(y) || !y.hours.length) throw new Error('empty');
    got.set(area, { ...y, until: Math.max(Date.parse(r.headers.get('expires')) || 0, Date.now() + 30 * 60000) }); failed.delete(area);
    saved.set('meteo', Object.fromEntries([...got].filter(([, v]) => Date.now() - v.at < KEEP).sort(([, p], [, q]) => q.until - p.until).slice(0, 4))); // the last few areas
  }).catch(() => { failed.set(area, Date.now()); }).finally(() => { clearTimeout(timer); asking.delete(area); redraw('weather', 'lifts'); });
  asking.set(area, job); return job;
}

/** What stands on the page is for now: drawn again when one comes back to the app, when the signal is back, and every ten minutes. */
const renew = () => { if (!document.hidden) redraw('weather', 'lifts'); }; document.addEventListener('visibilitychange', renew); addEventListener('online', renew); addEventListener('offline', renew); setInterval(renew, 600000);

// ---------------------------------------------------------------- in words and signs
/** clearsky_day, lightsnowshowers_night, heavyrainandthunder ... : [sign, words] */
export function look(code) {
  const [k, when] = String(code).split('_'), night = when === 'night', wet = /(rain|sleet|snow)/.exec(k)?.[1], thunder = k.includes('thunder');
  if (!wet) return { clearsky: [night ? 'moon' : 'sun', t('wxClear')], fair: [night ? 'mooncloud' : 'suncloud', t('wxFair')], partlycloudy: [night ? 'mooncloud' : 'suncloud', t('wxPart')], cloudy: ['cloud', t('wxCloudy')], fog: ['fog', t('wxFog')] }[k] || ['cloud', ''];
  const much = k.startsWith('light') ? 0 : k.startsWith('heavy') ? 2 : 1; return [thunder ? 'thunder' : wet, `${t(`wx_${wet}`).split('|')[much]}${thunder ? ` ${t('wxThunder')}` : ''}`];
}
const kmh = (v) => Math.round(v * 3.6), deg = (c) => `${c < 0 ? '−' : ''}${Math.abs(c)}°`, from = (d) => t('wxDirs').split(' ')[Math.round(d / 45) % 8], STRONG = 11; // m/s, about 40 km/h
const icon = (code, size = 26) => { const [name, words] = look(code), s = svg(name, size); s.classList.add('wx', `wx-${name}`); return h('span', { role: 'img', 'aria-label': words }, s); };
export const nowOf = (x) => { const m = Date.now(); return x.hours.find(([at], i) => at <= m && m < (x.hours[i + 1]?.[0] ?? at + 3600e3)) || x.hours.find(([at]) => at > m) || null; };
const wind = (w, d) => t('wxWind', { v: kmh(w), d: from(d) });

/** The area that is on the map: where the closest lift stands. */
export function areaHere() { const p = S.map?.center() || around(); let best = null, m = Infinity; for (const l of S.net.lifts) { const x = metres(...p, ...l.line[0]); if (x < m && POINTS[l.area]) { m = x; best = l.area; } } return best || 'gardena'; }

let cams = null, lost = false; const loadCams = () => { cams ||= loadJson('data/webcams.json').then((x) => { cams = x; lost = false; redraw('weather', 'place'); return x; }).catch(() => { cams = null; if (!lost) { lost = true; redraw('weather'); } return []; }); return cams; };
export const camName = (c) => (getLang() !== 'it' && (c[getLang()] || c.en)) || c.n;
/** For the page of a lift: the camera at one of its stations. */
export function camOf(l) { if (!Array.isArray(cams)) { loadCams(); return null; } const c = l.official && cams.find((x) => x.l?.includes(l.official)); return c && linkRow(c.u, 'Webcam', camName(c), { id: 'liftCam' }); }
/** A picture of ten minutes ago is not shown again as the one of now. */
const fresh = (u) => `${u}${u.includes('?') ? '&' : '?'}at=${Math.floor(Date.now() / 600000)}`;
/** The address comes last: Safari asks for the picture as soon as it has one, whatever is said about waiting afterwards. */
const camTile = (c) => h('a', { class: 'cam', href: c.u, target: '_blank', rel: 'noopener noreferrer' }, h('img', { alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', onerror: (e) => e.target.closest('.cam')?.classList.add('gone'), src: fresh(c.p) }), h('span', {}, camName(c)));

/** The name of the page and its sign: only what it really has. */
export const wxName = () => t(ON ? 'wxTitle' : 'sunCams'), wxSign = () => plainSign(ON ? 'suncloud' : 'sun');
/** One row that leads to the page: with the weather of now where it is known. */
export function weatherRow(area, back) {
  const x = forecast(area), n = x && Date.now() < x.until && nowOf(x), w = n && look(n[4]); // an older one only on its page, with its time
  return row({ sign: w ? plainSign(w[0]) : wxSign(), title: n ? `${deg(n[1])}, ${w[1].toLowerCase()}` : wxName(), sub: n ? `${wxName()}, ${areaShort(area)}` : areaShort(area), attrs: { id: 'toWeather' }, onclick: () => open('weather', { area, back }) });
}

PAGES.weather = (arg = {}) => {
  const area = arg.area || areaHere(); ask(area); const x = forecast(area), n = x && nowOf(x), show = (a) => { S.sheet.arg = { ...arg, area: a }; redraw(); }, body = [chipRow('wxArea', AREAS.map((a) => [a, areaShort(a)]), area, show)];
  if (n) {
    const [, words] = look(n[4]), tonight = today();
    body.push(h('div', { class: 'box top wxnow' }, h('div', {}, h('b', { class: 'speed', id: 'wxTemp' }, deg(n[1])), h('span', {}, words), h('span', { class: 'small' }, wind(n[2], n[3])), h('span', { class: 'small', id: 'wxMade' }, t('wxMade', { t: `${rome(new Date(x.at)).date === today() ? '' : `${t('yesterday')} `}${hm(rome(new Date(x.at)).min)}`, m: `${POINTS[area][2]}\u00a0m` }))), icon(n[4], 92)));
    const soon = x.days.find((d) => d.d >= tonight && (d.d > tonight || rome().min < 1020)); if (soon && soon.wind >= STRONG) body.push(box('caution', 'warn', '', t(soon.d === tonight ? 'wxStrong' : 'wxStrongNext'), { id: 'wxStrong' }));
    const hours = x.hours.filter(([at]) => at > Date.now() - 3600e3).slice(0, 30); body.push(h('div', { class: 'cells' }, h('div', { class: 'wxhours', id: 'wxHours', tabindex: '0', role: 'group', 'aria-label': t('wxHours') }, hours.map(([at, c, , , sym, mm], i) => { const r = rome(new Date(at)); return h('div', { role: 'img', 'aria-label': [i ? hm(r.min) : t('now'), look(sym)[1], deg(c), mm >= 0.5 && `${Math.round(mm)} ${cold(c) || /snow/.test(sym) ? 'cm' : 'mm'}`].filter(Boolean).join(', ') }, h('small', {}, i ? hm(r.min).slice(0, 2) : t('now')), icon(sym, 28), h('b', {}, deg(c)), h('i', {}, mm >= 0.5 ? `${Math.round(mm)} ${cold(c) || /snow/.test(sym) ? 'cm' : 'mm'}` : '')); }))));
    body.push(h('div', { class: 'cells', id: 'wxDays' }, x.days.filter((d) => d.d >= tonight).slice(0, 6).map((d) => h('div', { class: 'item wxday' }, h('b', {}, d.d === tonight ? t('today') : new Date(`${d.d}T12:00:00Z`).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', timeZone: 'UTC' })), icon(d.sym, 30), h('span', { class: 't' }, [d.snow >= 1 && t('wxSnow', { n: d.snow }), d.rain >= 1 && t('wxRain', { n: d.rain }), d.wind >= STRONG && t('wxGust', { v: kmh(d.wind) })].filter(Boolean).map((s) => h('small', {}, s))), h('span', { class: 'r' }, `${deg(d.lo)} / ${deg(d.hi)}`)))));
  } else if (ON) {
    const none = box('', asking.has(area) ? 'refresh' : 'cloud', t(asking.has(area) ? 'wxLoad' : navigator.onLine ? 'wxSilent' : 'wxOffline'), null, { id: 'wxNone' }); body.push(none);
    if (!asking.has(area) && navigator.onLine) none.append(h('button', { class: 'round', id: 'wxAgain', 'aria-label': t('refresh'), onclick: () => { failed.delete(area); redraw(); } }, svg('refresh', 24)));
  }
  body.push(cells(row({ sign: plainSign('sun'), title: t('sunMap'), sub: t('sunMapS'), attrs: { id: 'toSun' }, onclick: () => sunny.show() })));
  if (Array.isArray(cams)) { const all = cams.filter((c) => c.a === area), pics = all.filter((c) => c.p), rest = all.filter((c) => !c.p); body.push(head(t('camsT')), navigator.onLine && pics.length > 0 && h('div', { class: 'cams', id: 'cams' }, pics.map(camTile)), cells((navigator.onLine ? rest : all).map((c) => linkRow(c.u, camName(c), null, { 'data-cam': c.n })))); } else if (!ON && lost) body.push(box('', 'camera', t('camsNone'), null, { id: 'wxNone' }));
  if (n) body.push(h('p', { class: 'box quiet' }, h('span', {}, h('a', { class: 'link', href: 'https://www.met.no/en', target: '_blank', rel: 'noopener noreferrer' }, 'MET Norway'), ' (', h('a', { class: 'link', href: 'https://creativecommons.org/licenses/by/4.0/', target: '_blank', rel: 'noopener noreferrer' }, 'CC BY 4.0'), ')')));
  return { title: t(ON ? 'weather' : 'sunCams'), sub: areaShort(area), back: arg.back ? () => open(arg.back.name, arg.back.arg) : null, body, after: (el, fresh) => { if (!fresh) return; loadCams(); const c = el.querySelector('#wxArea'), on = c.querySelector('[aria-pressed=true]'); c.scrollLeft = on.offsetLeft - (c.clientWidth - on.offsetWidth) / 2; } }; // the area that is shown stands in the middle of its row
};
