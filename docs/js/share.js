// The picture of the day or the season to share. It is made while the page opens, so that the tap on the button goes straight to the phone's own share sheet.
import { S, saved, skiDay } from './core.js';
import { t, getLang } from './i18n.js';
import { h, svg, dist } from './ui.js';
import { PAGES, open, redraw, btn, toggle } from './sheet.js';
import { kmh } from './tally.js';
import { sum } from './season.js';
import { allDays, wayDone, dayFigures, count, nice } from './day.js';
import { paint, onPistes, around, W, H } from './card.js';

const MARMOLADA = 3343, EVEREST = 8849, comma = (n) => n.toLocaleString(getLang() === 'it' ? 'it-IT' : 'en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
let made = null, making = null, withWay = saved.get('cardWay') ?? true; // made: { key, url, file }
const long = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString(getLang() === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const km = (m) => (m >= 9950 ? [count(m / 1000), 'km'] : dist(m).split(' '));
/** How often the height of a mountain everybody knows; nothing for a day on the practice slope. */
const times = (down, height, key) => (down >= height * 1.1 ? t(key, { x: comma(down / height) }).split('|') : null);

function dayPicture() {
  const f = dayFigures(), lines = withWay && S.net ? onPistes(S.net, wayDone()) : [];
  return { date: long(skiDay()), hero: [t('cardToday'), ...km(f.dist)], under: times(f.down, MARMOLADA, 'cardMarmolada'), way: lines.length ? { lines, around: around(S.net, lines) } : null, credit: lines.length ? '© OpenStreetMap' : '',
    facts: [[t('downT'), `${count(f.down)} m`], [t('runsT'), count(f.runs)], [t('liftsT'), count(f.lifts)], f.top && [t('topSpeed'), `${kmh(f.top)} km/h`]].filter(Boolean) };
}
function seasonPicture(winter) {
  const x = sum(allDays(), winter), days = [...x.list].reverse(), best = days.reduce((b, [, f], i) => (f.down > days[b][1].down ? i : b), 0), short = (d) => nice(d, false);
  return { date: `${t('winterS')} ${winter}`, hero: [t(x.days === 1 ? 'cardDay' : 'cardDays', { n: x.days }), ...km(x.dist)], under: times(x.down, EVEREST, 'cardEverest') || times(x.down, MARMOLADA, 'cardMarmolada'),
    facts: [[t('downT'), `${count(x.down)} m`], [t('runsT'), count(x.runs)], [t('liftsT'), count(x.lifts)], x.top && [t('topSpeed'), `${kmh(x.top)} km/h`]].filter(Boolean),
    bars: days.length > 1 ? { title: t('cardPerDay'), days: days.map(([, f]) => f.down), best, label: `${count(days[best][1].down)} m, ${short(days[best][0])}`, from: short(days[0][0]), to: short(days[days.length - 1][0]) } : null };
}
/** In words, for those who do not see it. */
const said = (x) => [x.date, `${x.hero[0]}: ${x.hero[1]} ${x.hero[2]}`, ...x.facts.map((f) => f.join(' '))].join(', ');
function make(x, key, of) {
  making = new Promise((done) => setTimeout(() => {
    const c = document.createElement('canvas'); paint(c, { name: t('app'), foot: (location.host + location.pathname).replace(/\/(index\.html)?$/, ''), ...x });
    c.toBlob((b) => { c.width = c.height = 0; if (made) URL.revokeObjectURL(made.url); made = b && { key, of, url: URL.createObjectURL(b), file: new File([b], `ski-${skiDay()}.jpg`, { type: 'image/jpeg' }) }; done(); redraw('card'); }, 'image/jpeg', 0.93); // the canvas gives its memory back at once
  }, 40));
}
const canShare = () => { try { return !!navigator.canShare?.({ files: [new File(['x'], 'x.jpg', { type: 'image/jpeg' })] }); } catch { return false; } };
async function give() {
  await making; if (!made) return;
  if (canShare()) { try { await navigator.share({ files: [made.file] }); } catch { /* given up, or tapped twice */ } return; } // never the download as well: in an installed app on an iPhone it opens in place of the app, with no way back
  h('a', { href: made.url, download: made.file.name }).click();
}
PAGES.card = (arg = {}) => {
  const x = arg.season ? seasonPicture(arg.winter) : dayPicture(), key = JSON.stringify([getLang(), x.date, x.hero, x.facts, !!x.way, x.bars]), ready = made?.key === key, of = arg.season ? arg.winter : 'day';
  if (!ready) make(x, key, of);
  return { title: t('shareIt'), back: () => open('day', { menu: arg.menu, season: arg.season, winter: arg.winter }), body: [
    ready || made?.of === of ? h('img', { id: ready ? 'cardPic' : null, class: 'cardpic', src: made.url, width: W, height: H, alt: said(x) }) : h('div', { class: 'cardpic wait' }, svg('photo', 40)), // the one before stays until the new one is there
    !arg.season && wayDone().length > 0 && h('div', { class: 'cells' }, toggle('cardWay', withWay, t('cardWay'), t('cardWayS'), (v) => { withWay = v; saved.set('cardWay', v ? null : false); redraw(); }))],
  foot: btn('main', t(canShare() ? 'shareIt' : 'cardSave'), give, canShare() ? 'share' : 'save', { id: 'cardGo' }) };
};
