// Search over towns, lifts, pistes, huts and services, in all mapped languages, accents ignored.
import { metres } from './net.js';

export const fold = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
/** San, Santa, St., Sankt: all the same word. */
const saint = (s) => s.replace(/\b(sankt|sanct|santa|santo|sant|san|st)\b(?= .)/g, 's');
/** Words that may be missing or different in the name on the map ("Alpe Lusia" is there as "Passo Lusia"). */
const SMALL = /^(di|de|del|della|dei|delle|dal|da|d|la|il|le|lo|i|al|alla|in|im|am|the|of|val|valle|alpe|alp|monte|mont|passo|pass|rifugio|rif|hutte|hut|baita|malga|utia|ristorante|restaurant|bar|hotel|albergo|gasthof)$/;
/** Typing only one of these means: the nearest ones. */
const KINDS = [[/^(wc|(public )?toilets?|toilettes?|bagn[oi]( pubblic[oi])?|servizi( i\w*)?|bathroom|restroom|gabinetto|klo)$/, ['toilets']], [/^(ospedale|hospital|clinica?|(pronto )?soccorso|first aid|krankenhaus|spital|erste hilfe|notaufnahme)$/, ['clinic', 'firstaid']], [/^(medic[oi]|dottore|doctor|arzt|arzte|praxis)$/, ['doctor', 'clinic']],
  [/^(farmaci[ae]|pharmacy|apotheke)$/, ['pharmacy']], [/^(defibrillator[ei]?|dae|aed)$/, ['aed']], [/^(rifugi?o?|(mountain )?huts?|(berg|ski|schutz)?hutten?|almen?|bait[ae])$/, ['hut']], [/^(ristorant[ei]|restaurants?|mangiare|food|lunch|pranzo|essen|mittagessen|gasthaus|gasthauser)$/, ['food', 'hut']], [/^(bars?|caffe|cafe)$/, ['bar']],
  [/^(buy (a )?|compra(re)? (lo )?|acquista(re)? (lo )?)?((ufficio|uffici|cassa|casse|biglietteria) )?(ski ?pass(es)?( kaufen)?|skipasse|biglietteri[ae]|biglietti|cass[ae]|tickets?|ticket (office|desk|shop|machine)s?|ski ?pass (office|desk|machine)s?|kassen?|liftkassen?|skipass(kassen?|buro|buros|automat|automaten))$/, ['tickets']]];
const RANK = { town: 0, lift: 1, piste: 1, pass: 2, hut: 2, hamlet: 3, food: 4, bar: 4, peak: 5, bivouac: 5, clinic: 3, doctor: 5, pharmacy: 5, rescue: 5, aed: 6, toilets: 6, firstaid: 3, tickets: 4 };

/** A few metres of a run are not a run of their own where a longer part with the same name, or else the same number, lies right beside them: that part, or null. */
function longPart(net, p) {
  if (p.len >= 120) return null; const ends = (x) => x.edges.flatMap((i) => [net.nodes[net.edges[i].a], net.nodes[net.edges[i].b]]), own = ends(p), same = (x) => p.name && fold(x.name) === fold(p.name);
  return net.pistes.filter((x) => x !== p && x.len > Math.max(300, p.len * 3) && x.area === p.area && !x.freeride && !x.foot && !x.connection && ((p.ref && x.ref === p.ref) || same(x)) && ends(x).some((a) => own.some((b) => metres(a.lon, a.lat, b.lon, b.lat) < 300))).sort((a, b) => !!same(b) - !!same(a) || b.len - a.len)[0] || null;
}
/** The areas as one says them, for "14 Alta Badia". */
export const WHERE = { gardena: 'val gardena groden gherdeina', badia: 'alta badia', arabba: 'arabba marmolada marmolata', fassa: 'val di fassa carezza fassatal', kronplatz: 'plan de corones kronplatz', cortina: 'cortina ampezzo', dreizinnen: 'tre cime dolomiti 3 zinnen', civetta: 'civetta zoldo alleghe', sanpellegrino: 'alpe lusia san pellegrino', fiemme: 'val di fiemme obereggen', sanmartino: 'san martino di castrozza passo rolle', pusteria: 'rio pusteria bressanone brixen gitschberg jochtal plose' };

export function buildIndex(net, pois) {
  const items = [], short = new Map(); // the names of such short parts count for the long one
  for (const p of net.pistes) if (p.name && p.edges.length && !p.freeride && !p.foot) { const x = longPart(net, p); if (x) short.set(x.id, [...(short.get(x.id) || []), p.name]); }
  for (const l of net.lifts) {
    if (!l.name && !l.ref) continue;
    const m = net.nodes[l.a];
    items.push({ type: 'lift', kind: 'lift', id: l.id, name: l.name, ref: l.ref, area: l.area, p: [m.lon, m.lat], z: m.ele, sub: l.type, other: l.otherRef, alt: Object.values(l.names) });
  }
  for (const p of net.pistes) {
    if ((!p.name && !p.ref) || p.freeride || p.foot || !p.edges.length || p.connection || longPart(net, p)) continue;
    const top = p.edges.map((i) => net.nodes[net.edges[i].a]).sort((a, b) => b.ele - a.ele)[0];
    items.push({ type: 'piste', kind: 'piste', id: p.id, name: p.name, ref: p.ref, area: p.area, d: p.d, len: p.len, other: p.otherRef, p: [top.lon, top.lat], z: top.ele, alt: [...Object.values(p.names), ...(short.get(p.id) || [])] });
  }
  pois.forEach((o, id) => items.push({ type: 'poi', kind: o.k, id, name: o.n, area: o.a, p: o.p, z: o.z, alt: Object.values(o.nm || {}).flatMap((x) => x.split(/\s*;\s*/)), near: o.d, poi: o }));
  for (const i of items) {
    const digits = (k) => k.replace(/\b(iii|ii|i)\b/g, (x) => x.length); // "Kronplatz 2" is there as "Kronplatz II"
    i.keys = [...new Set([i.name, ...i.alt].filter(Boolean).map(fold).flatMap((k) => [k, saint(k), digits(k)]))]; i.main = i.type === 'poi' ? i.keys.length : new Set([i.name].filter(Boolean).map(fold).flatMap((k) => [k, saint(k), digits(k)])).size; // the names after these are other titles of a lift or run
    i.tight = i.keys.map((k) => k.replace(/ /g, ''));
    i.num = fold(i.ref).replace(/^0+(?=\d)/, ''); i.num2 = fold(i.other); // the number on older maps
  }
  return items;
}

/** One run mapped in several parts: the same name, colour and area, a number that does not differ, and each part close to another one. */
export function partsOf(net, p) {
  if (!p.name || p.freeride || p.foot) return [p];
  const key = fold(p.name), all = net.pistes.filter((x) => x.area === p.area && x.d === p.d && !x.freeride && !x.foot && x.connection === p.connection && x.edges.length && fold(x.name) === key && (x.ref === p.ref || !x.ref || !p.ref)), ends = (x) => x.edges.flatMap((i) => [net.nodes[net.edges[i].a], net.nodes[net.edges[i].b]]);
  const out = [p], rest = all.filter((x) => x !== p);
  for (let i = 0; i < out.length; i++) for (const x of [...rest]) if (ends(out[i]).some((a) => ends(x).some((b) => metres(a.lon, a.lat, b.lon, b.lat) < 400))) { out.push(x); rest.splice(rest.indexOf(x), 1); }
  return out;
}

/** Fewest typing mistakes that turn w into the beginning of v (as Levenshtein); gives up above max. */
function slips(w, v, max) {
  if (v.startsWith(w)) return 0;
  let row = Array.from({ length: v.length + 1 }, (_, j) => j);
  for (let i = 1; i <= w.length; i++) {
    const next = [i];
    for (let j = 1; j <= v.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (w[i - 1] === v[j - 1] ? 0 : 1));
    if (Math.min(...next) > max) return Infinity;
    row = next;
  }
  return Math.min(...row);
}
/** How far a name is from what was typed when nothing fits exactly: small words may be missing, longer words may have a mistake or two. */
function likeness(k, words) {
  const own = k.split(' '); let sum = 0, big = 0;
  for (const w of words) {
    const max = w.length < 4 ? 0 : w.length < 8 ? 1 : 2; let best = Infinity;
    for (const v of own) { const s = slips(w, v, max); if (s < best) best = s; if (!s) break; }
    if (best <= max) { sum += best; if (w.length > 3 && !SMALL.test(w)) big++; } else if (w.length < 4 || SMALL.test(w)) sum += 0.5; else return Infinity;
  }
  return big ? sum : Infinity;
}

// Words that say what a place is, not what it is called: "Rifugio Pralongia" is on the map as "Pralongià", "Rudihütte" as "Rudi-Hütte".
const SORT = /^(rifugio|rif|baita|malga|malghetta|agritur|agriturismo|capanna|chalet|ristoro|ristorante|restaurant|pizzeria|bar|caffe|cafe|berggasthof|berggasthaus|gasthof|gasthaus|albergo|hotel|hof|utia|ucia|hut|hutte|huette|skihutte|schutzhutte|alm|schwaige)$/;
const bare = (q) => q.split(' ').map((w) => w.replace(/^(.{3,})(hutte|huette|alm|stube|schwaige)$/, '$1')).filter((w) => !SORT.test(w)).join(' ');

const LIFTS = /^(lifte?|chairlift|gondola|funicular|impianto|seggiovia|funivia|cabinovia|telecabina|ovovia|funicolare|sciovia|skilift|sessell?ift|sesselbahn|(stand)?seilbahn|(gondel|kabinen|umlauf|kombi)?bahn|gondel|(schlepp|teller|anker|seil)lift)$/, RUNS = /^(pisten?|pista|slope|run|(tal)?abfahrt)$/;
/** The result has like: true when nothing fits exactly and these are only similar names. */
export function search(items, text, opts = {}) {
  const exact = find(items, text, opts, false), q = fold(text), short = bare(q);
  // a ski pass office that happens to have the word in its name does not hide the mountain that was meant
  const office = exact.length > 0 && !opts.kinds && !/ski ?pass|bigliett|cassa|ticket/.test(q) && exact.every((i) => i.kind === 'tickets');
  if ((exact.length && !office) || !q) return exact;
  if (short && short !== q) { const r = find(items, short, { ...opts, kinds: opts.kinds || ['hut', 'food', 'bar'] }, false); if (r.length) return r; }
  const name = q.split(' ').filter((w) => !LIFTS.test(w) && !RUNS.test(w)).join(' '); if (!exact.length && name && name !== q) { const r = find(items, name, opts, false); if (r.length) return r; } // "funivia Marmolada": no lift has that name, but there is a place that has it
  const similar = find(items, text, opts, true).filter((i) => !exact.some((x) => x.kind === i.kind && x.id === i.id)), all = [...similar, ...exact]; all.like = similar.length > 0;
  return all;
}
function find(items, text, { near = null, kinds = null, limit = 30 }, loose) {
  let q = fold(text).replace(/\b(n|nr|no|num|numero|number)\s+(?=\d)/g, '').replace(/\b(cable car|(chair|drag) lift)\b/g, 'lift');
  const kind = KINDS.find(([re]) => re.test(q)); if (kind && (!kinds || kinds.some((k) => kind[1].includes(k)))) { q = ''; kinds = kinds ? kinds.filter((k) => kind[1].includes(k)) : kind[1]; }
  let wantLift = false, wantPiste = false;
  const words = q.split(' ').filter((w) => {
    if (LIFTS.test(w)) { wantLift = true; return false; }
    if (RUNS.test(w)) { wantPiste = true; return false; }
    return w;
  });
  q = words.join(' ');
  const one = q.length > 4 ? q.replace(/ /g, '') : '', no = words.find((w) => /^\d/.test(w)), area = no && words.length > 1 ? words.filter((w) => w !== no) : null; // "Grödnerjoch" is there as "Grödner Joch"; "14 Alta Badia" is a number and an area
  const q2 = saint(q), forms = q2 === q ? [[q, words]] : [[q, words], [q2, q2.split(' ')]], out = [];
  for (const i of items) {
    if (kinds && !kinds.includes(i.kind)) continue;
    if (wantLift && i.kind !== 'lift') continue;
    if (wantPiste && i.kind !== 'piste') continue;
    let s = 0;
    if (q) {
      s = Infinity;
      const num = q.replace(/^0+(?=\d)/, '');
      if (i.num && i.num === num) s = 0; else if (i.num2 && i.num2 === num) s = 1;
      if (area && !loose && i.num === no.replace(/^0+(?=\d)/, '') && area.every((w) => ` ${WHERE[i.area] || ''}`.includes(` ${w}`))) s = 2.5; // what is really called that comes first
      if (one && !loose && s > 2 && i.tight.some((k) => k.startsWith(one))) s = 2;
      if (loose) { for (const k of i.keys) s = Math.min(s, likeness(k, words)); } else i.keys.forEach((k, nth) => { const more = nth < i.main ? 0 : 0.6; for (const [q, words] of forms) { // another title counts a little less than the name on the map
        if (k === q) s = Math.min(s, more);
        else if (k.startsWith(q)) s = Math.min(s, 1 + more);
        else if (words.every((w) => (' ' + k).includes(' ' + w))) s = Math.min(s, 2 + more / 2);
        else if (words.every((w) => k.includes(w) || i.num === w)) s = Math.min(s, 3);
      } });
      if (s === Infinity) continue;
    }
    const d = near ? metres(near[0], near[1], i.p[0], i.p[1]) : 0;
    out.push({ i, d, s: s * 10 + (q ? RANK[i.kind] ?? 5 : 0) + (q ? Math.min(d / 8000, 6) + (i.kind === 'town' ? Math.min((i.near || 0) / 1000, 3) : 0) : d) });
  }
  out.sort((a, b) => a.s - b.s || a.i.name.localeCompare(b.i.name));
  // One piste mapped in several parts with the same name is one result: the longest part stands for it.
  const same = new Map(), hidden = new Set(); // also when an accent or the number is missing on one part
  for (const o of out) if (o.i.kind === 'piste') {
    const k = `${fold(o.i.name) || o.i.ref}|${o.i.d}|${o.i.area}`, all = same.get(k) || [], first = all.find((x) => (x.i.ref === o.i.ref || !x.i.ref || !o.i.ref) && metres(...x.i.p, ...o.i.p) < 2500);
    if (!first) { same.set(k, [...all, o]); continue; }
    hidden.add(o); if (o.i.len > first.i.len) first.i = o.i;
  }
  return out.filter((o) => !hidden.has(o)).slice(0, limit).map((o) => ({ ...o.i, dist: near ? o.d : null }));
}
