// Reported lift and piste status: official Dolomiti Superski records published by the South Tyrol Open Data Hub (CC0).
// It is operator-reported and can lag by hours, so it is always shown with its times and never called live.
// The request contains no position and no identifier, and the answer is never stored.
const API = 'https://tourism.opendatahub.com/v1/ODHActivityPoi';
export const OFFICIAL_PAGES = { en: 'https://www.dolomitisuperski.com/en/live-info', it: 'https://www.dolomitisuperski.com/it/live-info', de: 'https://www.dolomitisuperski.com/en/live-info' }; // a German page could not be confirmed
const MAX_AGE = 15 * 60e3, FEED_LIMIT = 36 * 3600e3;

export function url(tag) {
  const q = new URLSearchParams({ source: 'dss', pagesize: '1500', rawfilter: `in(TagIds.[],'${tag}')`, fields: `Id,IsOpen,Active,LastChange${tag === 'lifts' ? ',OperationSchedule' : ''}` });
  return `${API}?${q}`;
}

/** Published hours of a record as [first day, last day, opens, closes], this winter only. Records with last season's dates or empty hours give nothing. The same rules as in scripts/build_graph.py. */
export function hoursOf(record, now = Date.now()) {
  const d = new Date(now), y = d.getUTCFullYear() - (d.getUTCMonth() < 6 ? 1 : 0), first = `${y}-11-01`, last = `${y + 1}-05-31`, out = [];
  for (const s of record.OperationSchedule || []) {
    let a = String(s.Start || '').slice(0, 10), b = String(s.Stop || '').slice(0, 10);
    const early = `${+a.slice(0, 4) - 1}${a.slice(4)}`; if (a > b && early < b && /^1[12]/.test(early.slice(5, 7))) a = early; // the year of the start is one too high in some records
    if (!/^\d{4}-\d\d-\d\d$/.test(a) || !(a < b) || b < first || a > last || a < first) continue;
    for (const h of s.OperationScheduleTime || []) { const f = String(h.Start || '').slice(0, 5), t = String(h.End || '').slice(0, 5); if (/^\d\d:\d\d$/.test(f) && /^\d\d:\d\d$/.test(t) && f < t) out.push([a, b, f, t]); }
  }
  return out;
}

export function parse(items, now = Date.now()) {
  const by = new Map();
  let newest = 0;
  for (const i of items) {
    if (typeof i.IsOpen !== 'boolean' || typeof i.Id !== 'string' || /:snowpark:/.test(i.Id)) continue; // snow parks reuse the numbers of lifts
    const changed = Date.parse(i.LastChange) || 0;
    if (changed <= now + 3600e3) newest = Math.max(newest, changed);
    // Records the operator has not renewed for this season say nothing about today: leave them unknown.
    if (i.Active === false) continue;
    by.set(i.Id.split(':').pop(), { open: i.IsOpen, changed, hours: hoursOf(i, now) });
  }
  return { by, newest, stale: !newest || now - newest > FEED_LIMIT };
}

/**
 * A lift that ran this season, was reported closed (a storm) and has had no newer report for a day and a half: the record may simply have been forgotten,
 * the operators' own pages have shown such lifts open. A lift that never opened (closed since its season began) stays closed.
 */
export const doubtful = (r, seasonStart, now = Date.now()) => !!r && !r.open && now - r.changed > FEED_LIMIT && !!seasonStart && r.changed > Date.parse(seasonStart) + 3 * 864e5;

/**
 * Runs, the other way round: a closure from before the lifts of the area opened is often never renewed, also for runs of the Sellaronda that everybody skis.
 * One reported while the season was running is taken as it is.
 */
export const oldRunReport = (r, seasonStart, now = Date.now()) => !!r && !r.open && now - r.changed > FEED_LIMIT && !!seasonStart && r.changed <= Date.parse(seasonStart) + 3 * 864e5;

export class Status {
  /** fits(by): whether the records belong to the lifts of the map */
  constructor(onChange, fits = () => true) { this.onChange = onChange; this.fits = fits; this.data = null; this.state = 'idle'; this.failed = 0; }
  /** Data that may be shown now, or null. */
  get current() { return this.data && !this.data.stale && Date.now() - this.data.at < MAX_AGE ? this.data : null; }
  of(official) { return (official && this.current && this.current.by.get(official)) || null; }
  /** Whoever asks while an answer is on its way waits for that one. */
  refresh(force = false) { if (this.state !== 'loading') this.job = this.#ask(force); return this.job; }
  async #ask(force) {
    if (!force && this.current) return;
    if (!navigator.onLine) { this.state = 'offline'; this.onChange(); return; }
    if (!force && Date.now() - this.failed < 60000) return; // bars but no data: nobody waits for it at every plan
    this.state = 'loading'; this.onChange();
    const c = new AbortController(), timer = setTimeout(() => c.abort(), 12000);
    try {
      const get = async (tag) => {
        const r = await fetch(url(tag), { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: c.signal });
        if (!r.ok) throw new Error(String(r.status));
        return (await r.json()).Items || [];
      };
      const [lifts, slopes] = await Promise.all([get('lifts'), get('slopes').catch(() => [])]); // without the runs the lifts still count
      if (lifts.length < 200) throw new Error('incomplete');
      const read = parse([...lifts, ...slopes]); if (!this.fits(read.by)) read.stale = true;
      this.data = { ...read, at: Date.now() }; this.failed = 0;
      this.state = this.data.stale ? 'stale' : 'ok'; if (!this.data.stale) this.last = this.data;
    } catch { this.failed = Date.now(); if (this.current) this.state = 'ok'; else { this.data = null; this.state = navigator.onLine ? 'silent' : 'offline'; } } // silent: the source does not answer
    clearTimeout(timer);
    this.onChange();
  }
}
