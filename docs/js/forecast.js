// The forecast of MET Norway (CC BY 4.0): which points are asked for, and what is read from the answer.
import { rome } from './time.js';

/** MET Norway asks that whoever runs an app accepts its terms first (api.met.no/doc/TermsOfService). Until that is done, nothing is asked for and nothing about it is shown.
 *  To switch it on: true here, and https://api.met.no behind connect-src in index.html. */
export const ON = false;

/** Where the forecast of an area is for: a top station in its middle, with its height in metres. */
export const POINTS = { gardena: [11.7524, 46.5387, 2242], badia: [11.9067, 46.5534, 2041], arabba: [11.8671, 46.4731, 2484], fassa: [11.8018, 46.4747, 2373], kronplatz: [11.9585, 46.7379, 2273], cortina: [12.0761, 46.5364, 2297], dreizinnen: [12.3744, 46.7166, 2220], civetta: [12.0455, 46.4238, 2078], sanpellegrino: [11.8014, 46.3922, 2256], fiemme: [11.5205, 46.3457, 2423], sanmartino: [11.7771, 46.2413, 2141], pusteria: [11.7335, 46.6949, 2453] };
const HOST = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
export const url = (area) => { const [lon, lat, z] = POINTS[area]; return `${HOST}?altitude=${z}&lat=${lat}&lon=${lon}`; };

export const cold = (c) => c <= 0.5;
/** The source fits only the temperature to the height that is asked for, not its symbol: what is rain further down is snow up here. */
const fits = (code, c) => (cold(c) ? code.replace(/rain|sleet/, 'snow') : code);
/** What is needed of an answer: { at, hours: [[time, degrees, metres per second, from (degrees), symbol, mm]], days: [{ d, lo, hi, wind, snow (cm), rain (mm), sym }] }. at: when the forecast was made. */
export function parse(json) {
  const list = json.properties.timeseries, hours = [], by = new Map(), warm = new Map(list.map((x) => [Date.parse(x.time), x.data.instant.details.air_temperature]));
  for (const { time, data } of list) {
    const ms = Date.parse(time), i = data.instant.details, one = data.next_1_hours, six = data.next_6_hours, c = i.air_temperature, w = i.wind_speed; if (![ms, c, w].every(Number.isFinite)) continue;
    const mean = (h) => { const b = warm.get(ms + h * 3600e3); return Number.isFinite(b) ? (c + b) / 2 : c; }; // over the hours that a symbol or an amount is for
    if (one) hours.push([ms, Math.round(c), Math.round(w * 10) / 10, Math.round(i.wind_from_direction) || 0, fits(one.summary.symbol_code, mean(1)), one.details.precipitation_amount || 0]);
    const at = rome(new Date(ms)), part = one || six, mid = rome(new Date(ms + (one ? 0.5 : 3) * 3600e3)).date, day = (d) => { if (!by.has(d)) by.set(d, { d, lo: Infinity, hi: -Infinity, wind: 0, snow: 0, rain: 0, sym: null, best: Infinity, last: 0 }); return by.get(d); }, x = day(at.date);
    if (at.min >= 420 && at.min <= 1140) { x.lo = Math.min(x.lo, c); x.hi = Math.max(x.hi, c); if (at.min <= 1020) x.wind = Math.max(x.wind, w); x.last = Math.max(x.last, at.min); } // while people ski
    if (part) { const mm = part.details.precipitation_amount || 0, y = day(mid); if (cold(mean(one ? 1 : 6)) || /snow/.test(part.summary.symbol_code)) y.snow += mm; else y.rain += mm; } // a millimetre of water is about a centimetre of snow
    const off = Math.abs(at.min - 540); if (six && off < x.best && at.min >= 360) { x.best = off; x.sym = fits(six.summary.symbol_code, mean(6)); } // the six hours from about nine
  }
  return { at: Date.parse(json.properties.meta.updated_at), hours, days: [...by.values()].filter((x) => x.sym && x.lo < 99 && x.last >= 720).map(({ d, lo, hi, wind, snow, rain, sym }) => ({ d, lo: Math.round(lo), hi: Math.round(hi), wind: Math.round(wind * 10) / 10, snow: Math.round(snow), rain: Math.round(rain), sym })) };
}
