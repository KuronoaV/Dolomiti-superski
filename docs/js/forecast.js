// The mountain bulletin of South Tyrol's weather service, passed on by the Open Data Hub (CC0): what is asked for, and what is read from the answer.
import { midnight } from './sun.js';

export const url = (lang) => `https://tourism.opendatahub.com/v1/Weather?language=${lang}`;
/** The letters of the service and the sign for each. */
export const SIGNS = { a: 'sun', b: 'suncloud', c: 'suncloud', d: 'cloud', e: 'cloud', f: 'rain', g: 'rain', h: 'rain', i: 'rain', j: 'rain', k: 'suncloud', l: 'snow', m: 'snow', n: 'snow', o: 'snow', p: 'snow', q: 'sleet', r: 'sleet', s: 'cloud', t: 'fog', u: 'thunder', v: 'thunder', w: 'thunder', x: 'thunder', y: 'thunder', z: 'thunder' };

const num = (x, lo, hi) => { const v = x === null || x === '' ? NaN : Number(x); return Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null; }, MARKS = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: '’', '#39': '’' }, text = (x, most) => (typeof x === 'string' ? x.replace(/<\/?[a-z][^>]*>/gi, ' ').replace(/&(\w+|#39);/g, (all, k) => MARKS[k] ?? all).replace(/\s+/g, ' ').trim().slice(0, most) : ''), list = (x) => (Array.isArray(x) ? x.filter((y) => y && typeof y === 'object') : []), code = (x) => (SIGNS[String(x).trim()] ? String(x).trim() : null), date = (x) => (/^\d{4}-\d\d-\d\d/.test(x) ? x.slice(0, 10) : null);
/** "F3": from where (0 north, then clockwise, null when it changes) and how strong (1 light to 4 storm). */
const wind = (x) => { const m = /^([A-I])([1-4])$/.exec(x || ''); return m ? [m[1] === 'I' ? null : m[1].charCodeAt(0) - 65, +m[2]] : null; };
/**
 * { at: when it was written, lang, days: [{ d, code, low, high (degrees at 2000 and 3000 m), zero, line: [from, to] (m), wind, title, text }], later: [{ d, code }] }
 * The Dolomites are the southern side of the bulletin. null: nothing in it that can be used.
 */
export function parse(j, lang) {
  const day = date(j?.Date), time = /T(\d\d):(\d\d)/.exec(j?.Date || ''); if (!day || !time) return null;
  const days = list(j.Mountain).map((m) => { const line = (Array.isArray(m.Snowlimit) ? m.Snowlimit : []).map((v) => num(v, 0, 5000)).filter((v) => v !== null); return { d: date(m.Date), code: code(m.SouthCode) || code(m.NorthCode), low: num(m.Temp2000, -50, 40), high: num(m.Temp3000, -60, 30), zero: num(m.Zerolimit, 0, 6000), line: line.length ? [Math.min(...line), Math.max(...line)] : null, wind: wind(m.WindCode), title: text(m.Title, 120), text: text(m.WeatherDesc, 700) }; }).filter((x) => x.d && x.code && x.low !== null);
  const later = list(j.Forecast).map((f) => ({ d: date(f.Date), code: code(f.WeatherCode) })).filter((x) => x.d && x.code && !days.some((y) => y.d === x.d));
  return days.length ? { at: midnight(day) + (+time[1] * 60 + +time[2]) * 60000, lang, days, later } : null;
}
