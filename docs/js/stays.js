// Hotels, guest houses and house numbers near the lifts, found by name or by a pasted address. The list lies on the phone: what is typed goes nowhere.
import { fold } from './search.js';
import { metres } from './net.js';

/** What stands at the end of an address: province and country. In front it is a name (Corso Italia). */
const TAIL = /^(tn|bz|bl|it|italia|italy|italien|trento|bolzano|bozen|belluno)$/;
/** Words of an address that tell nothing: the kind of street and small words. */
const SMALL = /^(via|viale|vicolo|streda|strada|str|strasse|straße|gasse|weg|piazza|piaz|plaza|plaz|platz|localita|loc|frazione|fraz|di|de|del|della|dei|da|in|im|am|a|e|la|le|il|lo|the|snc|hotel|garni|residence|appartamenti|apartments|apartment|b|\d{5})$/;
/** Words for a house to stay in: said alone, or with a village, they ask for all of them there. */
const HOUSE = /^(hotels?|garni|residences?|albergh?[oi]|alloggi[oi]?|appartament[oi]|apartments?|pensione?|pensioni|unterkunft|unterkuenfte|ferienwohnung(en)?|accommodation|lodging|b)$/;
const words = (s) => fold(s).split(' ').filter(Boolean), DEG = 1e5;

export class Stays {
  constructor(x) {
    const town = x.towns.map((n) => words(n)), called = x.towns.map((n) => n.split('|')[0] || n.slice(1));
    this.stays = x.stays.map(([name, t, lon, lat, address]) => ({ name, town: called[t], p: [lon / DEG, lat / DEG], hotel: true, own: words(name), more: [...words(address), ...town[t]], village: town[t] }));
    this.streets = x.streets.map(([name, t, lon, lat, numbers, d]) => ({ name, town: called[t], lon, lat, numbers: numbers.split(' '), d, own: words(name), more: town[t] }));
  }
  /** All places to stay, the closest first. */
  near(at, limit = 30) { return this.stays.map((x) => ({ name: x.name, town: x.town, p: x.p, hotel: true, d: at ? metres(...at, ...x.p) : 0 })).sort((a, b) => a.d - b.d).slice(0, limit); }
  /** The place of a house number; without one, or with one that nobody has mapped, the closest number that is known. */
  static number(s, wish) {
    const want = parseInt(wish, 10); let x = s.lon, y = s.lat, best = null;
    s.numbers.forEach((n, i) => { if (i) { x += s.d[2 * i - 2]; y += s.d[2 * i - 1]; } const off = !wish ? Math.abs(i - (s.numbers.length >> 1)) : n === wish ? -1 : Math.abs(parseInt(n, 10) - want) + (n.length > String(want).length ? 0.5 : 0); if (!best || off < best.off) best = { n, off, p: [x / DEG, y / DEG] }; });
    return { ...best, exact: best.off < 0 };
  }
  /** [{ name, town, p, hotel, wish (the number that is not on the map: this one is the closest) }], the best first. Every word that tells something has to fit; one that nobody has mapped may be left over when there are several. */
  find(text, { near = null, limit = 60 } = {}) {
    const all = words(text.replace(/(\d)\s*[/-]\s*([a-z])\b/gi, '$1$2')); while (all.length > 1 && TAIL.test(all.at(-1)) && !(all.length < 4 && /^(corso|via|viale|piazza)$/.test(all.at(-2)))) all.pop(); const said = all.filter((w) => !SMALL.test(w)), number = said.find((w) => /^\d{1,4}[a-z]?$/.test(w)) || null, core = said.filter((w) => w !== number);
    const asks = all.some((w) => HOUSE.test(w)), only = core.filter((w) => !HOUSE.test(w)), d = (x) => (near ? Math.min(metres(...near, ...x.p) / 40000, 1) : 0);
    if (!only.length) return asks ? this.near(near, limit) : []; if (only.join('').length < 3) return [];
    const out = [], fits = (list, w) => list.some((v) => v === w || (w.length > 2 && v.startsWith(w))), slack = core.length > 2 ? 1 : 0;
    const rate = (x) => { let own = 0, miss = 0; for (const w of core) if (x.own.includes(w)) own += 1.5; else if (fits(x.own, w)) own++; else if (!fits(x.more, w)) miss++; return own && miss <= slack ? miss * 10 - own + Math.max(0, x.own.filter((v) => !SMALL.test(v)).length - own) * 0.4 : null; };
    for (const x of this.stays) { const s = rate(x); if (s !== null) out.push({ s: s + (number && !x.more.includes(number) ? 2 : 0), name: x.name, town: x.town, p: x.p, hotel: true }); }
    for (const x of this.streets) { const s = rate(x); if (s === null) continue; const at = Stays.number(x, number); out.push({ s: s + (number ? (at.exact ? 0 : 1 + Math.min(at.off / 1000, 0.9)) : 1), street: x.own.join(' '), name: number ? `${x.name} ${at.n}` : x.name, town: x.town, p: at.p, hotel: false, wish: number && !at.exact ? number : null }); }
    const there = number ? [] : this.stays.filter((x) => only.every((w) => x.village.includes(w))); // a village: whatever stands there, after the ones that carry the name
    if (there.length) { const has = new Set(out.map((x) => x.name + x.p)); for (const x of there) if (!has.has(x.name + x.p)) out.push({ s: asks ? 5 : 9, name: x.name, town: x.town, p: x.p, hotel: true }); }
    const seen = []; // one street lies in several parts of a village: its best one
    return out.sort((a, b) => a.s + d(a) - b.s - d(b)).filter((x) => !x.street || !(seen.some((y) => y.street === x.street && metres(...y.p, ...x.p) < 5000) || !seen.push(x))).slice(0, limit);
  }
}
