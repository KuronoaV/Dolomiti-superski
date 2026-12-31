// Places to eat: what to expect, price range and published guide awards. What is not known is said to be unknown.
import { S, eatOf, placeName, areaShort, kindIcon, today, niceDate, hm, mine, around } from './core.js';
import { openSpans } from './time.js';
import { metres } from './net.js';
import { fold, search } from './search.js';
import { t, getLang, locale, cap } from './i18n.js';
import { h, svg, dist } from './ui.js';
import { AREAS } from './tour.js';
import { PAGES, open, redraw, row, box, cells, chipRow, quiet, btn, link, linkRow, rise } from './sheet.js';
import { showItem } from './pages.js';

const RATED = { mi: 0, green: 1, bib: 1, gm: 2, es: 3, gr: 3, sf: 2 };
const words = (en, it, de) => ({ en, it, de })[getLang()];
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

export function awardText([g, v, year]) {
  const n = (one, many) => `${v} ${v === 1 ? one : many}`, x = {
    mi: `Michelin: ${words(n('star', 'stars'), n('stella', 'stelle'), n('Stern', 'Sterne'))}`, green: words('Michelin Green Star', 'Stella verde Michelin', 'Grüner Michelin-Stern'), bib: 'Michelin Bib Gourmand', gm: `Gault&Millau: ${words(n('toque', 'toques'), n('cappello', 'cappelli'), n('Haube', 'Hauben'))}`,
    gr: `Gambero Rosso: ${words(n('fork', 'forks'), n('forchetta', 'forchette'), n('Gabel', 'Gabeln'))}`, sf: words('Slow Food: snail award', 'Slow Food: chiocciola', 'Slow Food: Schnecke'), es: `L’Espresso: ${words(n('hat', 'hats'), n('cappello', 'cappelli'), n('Hut', 'Hüte'))}`, sg: 'Südtiroler Gasthaus', cg: words('A taste for skiing (gourmet hut programme)', 'Sciare con gusto (iniziativa dei rifugi gourmet)', 'Skifahren mit Genuss (Programm der Gourmethütten)') }[g];
  return `${x}${year ? ` (${year})` : ''}`;
}
export const rated = (e) => !!(e && e.a && e.a.some((x) => x[0] in RATED));
export const euro = (p) => (p ? h('span', { class: 'euro', role: 'img', 'aria-label': `${t('price')}: ${p} / 3` }, '€'.repeat(p), h('i', {}, '€'.repeat(3 - p))) : null);
const best = (e) => (rated(e) ? awardText([...e.a].sort((a, b) => (RATED[a[0]] ?? 9) - (RATED[b[0]] ?? 9))[0]) : '');

const CUISINE = { pizza: ['pizza', 'pizza', 'Pizza'], regional: ['regional dishes', 'cucina regionale', 'regionale Küche'], local: ['local dishes', 'cucina locale', 'lokale Küche'], italian: ['Italian', 'cucina italiana', 'italienische Küche'], burger: ['burgers', 'hamburger', 'Burger'], coffee_shop: ['coffee', 'caffè', 'Kaffee'], tyrolean: ['Tyrolean', 'cucina tirolese', 'Tiroler Küche'], ice_cream: ['ice cream', 'gelato', 'Eis'], kebab: ['kebab', 'kebab', 'Kebab'], mountain: ['mountain cooking', 'cucina di montagna', 'Bergküche'], steak_house: ['steaks', 'carne alla griglia', 'Steaks'], asian: ['Asian', 'cucina asiatica', 'asiatische Küche'], chinese: ['Chinese', 'cucina cinese', 'chinesische Küche'], sushi: ['sushi', 'sushi', 'Sushi'], japanese: ['Japanese', 'cucina giapponese', 'japanische Küche'], cake: ['cakes', 'torte', 'Kuchen'], sandwich: ['sandwiches', 'panini', 'belegte Brote'], barbecue: ['barbecue', 'barbecue', 'Barbecue'], grill: ['grill', 'griglia', 'Grill'], fish: ['fish', 'pesce', 'Fisch'], seafood: ['seafood', 'pesce di mare', 'Meeresfrüchte'], mediterranean: ['Mediterranean', 'cucina mediterranea', 'mediterrane Küche'], international: ['international', 'cucina internazionale', 'internationale Küche'], indian: ['Indian', 'cucina indiana', 'indische Küche'], austrian: ['Austrian', 'cucina austriaca', 'österreichische Küche'], ladin: ['Ladin dishes', 'cucina ladina', 'ladinische Küche'], vegetarian: ['vegetarian', 'vegetariano', 'vegetarisch'], pasta: ['pasta', 'pasta', 'Pasta'], mexican: ['Mexican', 'cucina messicana', 'mexikanische Küche'], american: ['American', 'cucina americana', 'amerikanische Küche'], breakfast: ['breakfast', 'colazione', 'Frühstück'], wine: ['wine', 'vino', 'Wein'] };
const about = (e) => (e ? e[getLang()] || e.en || (e.c ? cap(e.c.map((c) => words(...CUISINE[c])).join(', ')) : '') : '');

/** Nearest town, only to tell a map search which of several places with this name is meant: not one in another valley. */
function townOf(p) { let b = null, m = 4000; for (const i of S.index) if (i.kind === 'town') { const d = metres(...p, ...i.p); if (d < m) { m = d; b = i; } } return b ? b.name : ''; }
export const reviewsUrl = (o) => `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: townOf(o.p) ? `${o.n}, ${townOf(o.p)}` : `${o.n} ${o.p[1].toFixed(4)},${o.p[0].toFixed(4)}` })}`;

const LIKE = { hut: 'hut', farm: 'hut', snack: 'hut', self: 'hut', apres: 'hut', pizzeria: 'pizzeria', restaurant: 'restaurant', gourmet: 'gourmet' };
/** For places without a known price: what the published menus of the same kind of place usually ask (middle value of the lowest and highest main course). */
function typical(type) {
  const kind = LIKE[type]; if (!kind) return '';
  const all = S.eat.places.filter((r) => r.pr && LIKE[r.t] === kind); if (all.length < 10) return '';
  const middle = (i) => Math.round(all.map((r) => r.pr[i]).sort((a, b) => a - b)[Math.floor(all.length / 2)]);
  return t('priceTypical', { k: cap(t(`many_${kind}`)), a: middle(0), b: middle(1) });
}
const weekday = (n) => new Date(Date.UTC(2027, 0, 3 + n)).toLocaleDateString(locale(), { weekday: 'long', timeZone: 'UTC' }); // 4 January 2027 is a Monday
/** Open in winter? What the place itself or the list of its valley says, for one date. Nothing published: null. */
export function season(e, date = today()) {
  if (!e || !e.w) return null;
  if (e.w === 'closed') return { shut: true, head: '', short: t('winShut') }; // head: who says so
  if (!e.s) return { shut: false, head: t('winOpen') };
  const [, from, to, days = [], but = []] = e.s, shut = date < from || date > to || (days.includes(new Date(`${date}T12:00:00Z`).getUTCDay() || 7) && !but.includes(date));
  const it = getLang() === 'it', the = (d, a, b) => (it ? `${/-(08|11)$/.test(d) ? b : a}${niceDate(d)}` : niceDate(d)), names = days.map(weekday); // dal 5, dall'8 e dall'11; il martedì e il mercoledì
  return { shut, head: t('season', { a: the(from, 'dal ', 'dall’'), b: the(to, 'al ', 'all’') }) + (days.length ? `, ${t('closedOn', { d: names.length < 2 ? names[0] : `${names.slice(0, -1).join(', ')}${words(' and ', ' e il ', ' und ')}${names.at(-1)}` })}` : ''), short: t('shutToday') };
}
/** Today's hours as OpenStreetMap has them, with the year somebody last looked: '' when nothing is known. */
export function eatHours(e, date = today()) {
  const s = openSpans(e?.h, date); if (!s) return '';
  return t('hoursToday', { h: !s.length ? t('hoursOff') : s[0][0] === 0 && s[0][1] >= 1440 ? t('hoursDays') : s.map(([a, b]) => `${hm(a)}–\u2060${hm(b)}`).join(', ') });
}
/** What a card for a place to eat shows. */
export function eatDetails(o) {
  const e = eatOf(o); if (!e) return [];
  const out = [link(reviewsUrl(o), t('reviews'), 'star', { id: 'reviews' })], text = about(e), when = season(e), hours = when?.shut ? '' : eatHours(e);
  if (when && when.shut) out.push(box('caution', 'warn', when.short, when.head, { id: 'eatShut' }));
  out.push(h('div', { class: 'cells' },
    text && h('div', { class: 'pad', id: 'eatText' }, text),
    when && !when.shut && h('div', { class: 'pad', id: 'eatSeason' }, when.head),
    hours && h('div', { class: 'pad', id: 'eatHours' }, hours, h('span', { class: 'mute' }, ` (${t('hoursSrc', { y: e.hy })})`)), // what is not known is left out: the button above leads to it
    (e.p || typical(e.t)) && h('div', { class: 'pad', id: 'eatPrice' }, e.p ? h('span', {}, euro(e.p), ' ', e.pr ? t('priceMain', { a: e.pr[0], b: e.pr[1] }) : '', e.py && h('span', { class: 'mute' }, ` (${e.py})`)) : h('span', { class: 'mute' }, typical(e.t))),
    e.a && h('div', { class: 'pad', id: 'eatRating' }, h('div', { class: 'tags' }, e.a.map((a) => h('span', { class: a[0] in RATED ? 'award' : '' }, awardText(a)))))));
  if (e.f && e.f.length) out.push(h('div', { class: 'tags' }, e.f.map((f) => h('span', {}, t(`f_${f}`)))));
  return out;
}
export function eatLinks(o) {
  const e = eatOf(o), out = [], seen = new Set([e?.u, e?.s && S.eat.urls[e.s[0]], e?.ps].filter(Boolean).map(host)), add = (u, r) => { if (!seen.has(host(u))) { seen.add(host(u)); out.push(r); } }; // one row for one website
  if (e && e.u) out.push(linkRow(e.u, t(/\.pdf$/i.test(e.u) ? 'source' : 'website'), host(e.u)));
  if (e && e.s) out.push(linkRow(S.eat.urls[e.s[0]], t('seasonFrom'), host(S.eat.urls[e.s[0]])));
  if (e && e.ps) out.push(linkRow(e.ps, t('menuPage'), host(e.ps)));
  if (e && e.a) for (const u of [...new Set(e.a.map((a) => S.eat.urls[a[3]]))].slice(0, 3)) add(u, linkRow(u, t('source'), host(u)));
  return out.length ? cells(out) : null;
}

// ---------------------------------------------------------------- the list
const F = { where: 'piste', kinds: 'all', award: false, text: '', limit: 40 };
const GROUPS = { all: null, hut: ['hut', 'self', 'apres'], restaurant: ['restaurant', 'gourmet', 'farm'], pizzeria: ['pizzeria'], bar: ['bar', 'apres', 'cafe', 'snack', 'ice'] };
/** The name counts too: Rifugio Comici is a restaurant and a hut. For pizza also the description. */
const NAMED = { hut: /\b(rifugio|baita|malga|capanna)\b|h[uü]tte|[uü]tia|alm\b|schwaige/i, pizzeria: /pizz/i };
const named = (kind, o, e) => !!NAMED[kind] && NAMED[kind].test([o.n, ...Object.values(o.nm || {}), ...(kind === 'pizzeria' ? [e.it, e.c] : [])].join(' '));
/** What was tapped counts for a word too. Only where nothing is left, a name is looked for everywhere. */
export function eatList() { const all = listed(true); return all.length || !F.text ? all : listed(false); }
function listed(chips) {
  const at = around(), q = fold(F.text), kinds = GROUPS[F.kinds], out = [], found = q ? search(S.index, F.text, { kinds: ['hut', 'food', 'bar'], limit: 9999 }) : [], hits = new Set(found.map((i) => i.id));
  for (const i of S.index) {
    if (i.type !== 'poi' || !['hut', 'food', 'bar'].includes(i.kind)) continue;
    const o = S.pois[i.id], e = eatOf(o); if (!e) continue;
    if (chips && (F.where === 'piste' ? o.d > 250 : F.where === 'village' && o.d <= 250)) continue;
    if (chips && AREAS.includes(F.where) && o.a !== F.where) continue;
    if (chips && kinds && !kinds.includes(e.t) && !named(F.kinds, o, e)) continue;
    if (chips && F.award && !rated(e)) continue;
    const said = q && fold(about(e)).includes(q); if (q && !said && !hits.has(i.id)) continue;
    out.push({ i, o, e, m: metres(...at, ...i.p), shut: !!season(e)?.shut, like: !!found.like && !said });
  }
  const sure = out.filter((x) => !x.like); // names that are only similar count when nothing fits
  return (sure.length ? sure : out).sort((a, b) => a.shut - b.shut || a.m - b.m); // what is closed comes last
}
PAGES.eat = () => {
  const change = (k, v) => { F[k] = v; F.limit = 40; redraw(); };
  const list = h('ul', { class: 'cells', id: 'eatList' }), more = h('div', {});
  const draw = () => {
    const all = eatList();
    list.replaceChildren(...all.slice(0, F.limit).map(({ i, o, e, m, shut }) => h('li', {}, row({ sign: kindIcon(i), title: placeName(o), sub: [shut && h('span', { class: 'shut' }, season(e).short), best(e) && h('span', { class: 'prize' }, best(e)), h('span', { class: 'clip' }, about(e) || `${cap(t(`ty_${e.t}`))}, ${areaShort(o.a)}`)], right: e.p ? euro(e.p) : null, rightSub: dist(m), more: false, cls: 'tallrow', onclick: () => showItem(i, { back: () => open('eat') }) }))));
    if (!all.length) list.append(h('li', { class: 'pad mute' }, t('nothing')));
    more.style.minHeight = F.text ? '60vh' : ''; // room to keep the field at the top with one hit
    more.replaceChildren(...(all.length > F.limit ? [btn('', `${t('showAll')} (${all.length - F.limit})`, () => { F.limit += 60; draw(); }, 'plus')] : []));
  };
  const input = h('input', { type: 'search', id: 'eatQ', onfocus: () => rise(input), placeholder: t('searchShort'), 'aria-label': t('searchShort'), autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search', value: F.text, oninput: (ev) => { F.text = ev.target.value; F.limit = 40; draw(); rise(input); } });
  draw();
  return { title: t('eatT'), body: [
    chipRow('eatWhere', [['piste', t('eatOnPiste')], ['village', t('eatVillage')], ['all', t('eatAll')], ...AREAS.map((a) => [a, areaShort(a)])], F.where, (v) => change('where', v)),
    chipRow('eatKind', [['all', t('allS')], ['hut', t('chHut')], ['restaurant', t('chFood')], ['pizzeria', cap(t('many_pizzeria'))], ['bar', t('chBar')], ['award', t('eatAwards'), 'star']], [F.kinds, F.award ? 'award' : null], (v) => (v === 'award' ? change('award', !F.award) : change('kinds', v))),
    h('label', { class: 'find' }, svg('search', 24), input), !mine() && quiet(t('eatFromMap')), list, more, quiet(t('priceRule'))] };
};
