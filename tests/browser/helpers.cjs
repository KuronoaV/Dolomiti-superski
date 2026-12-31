// Opens the app in a phone-sized browser. BROWSER=webkit runs the same tests with Safari's engine.
const pw = require('playwright'), { serve } = require('./server.cjs');

/** The size of the map data, by which the app knows whether remembered numbers still fit. */
const data = (f) => JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../../docs/data', f))), raw = data('ski.json'), MAP_IS = [raw.lifts.length, raw.pistes.length, raw.edges.length, data('pois.json').length].join();

/** The servers of the webcams, as the page allows them. */
const CAMS = new RegExp([...new Set(data('webcams.json').filter((c) => c.p).map((c) => new URL(c.p).host.replace(/\./g, '\\.')))].join('|'));
/** A forecast as MET Norway sends it: by the hour for two days and a half, then every six hours. f(hours from the start): { c, wind, dir, sym, mm } */
exports.met = (start, f) => { const at = Date.parse(start), iso = (h) => new Date(at + h * 3600e3).toISOString().replace('.000', ''), list = []; for (let h = 0; h <= 60; h++) { const x = f(h), six = Array.from({ length: 6 }, (_, i) => f(h + i)); list.push({ time: iso(h), data: { instant: { details: { air_temperature: x.c, wind_speed: x.wind ?? 3, wind_from_direction: x.dir ?? 225 } }, next_1_hours: { summary: { symbol_code: x.sym }, details: { precipitation_amount: x.mm || 0 } }, next_6_hours: { summary: { symbol_code: x.six || six[2].sym }, details: { precipitation_amount: six.reduce((s, y) => s + (y.mm || 0), 0) } } } }); } for (let h = 61 + (6 - (new Date(at + 61 * 3600e3).getUTCHours() % 6)) % 6; h < 220; h += 6) { const six = Array.from({ length: 6 }, (_, i) => f(h + i)); list.push({ time: iso(h), data: { instant: { details: { air_temperature: f(h).c, wind_speed: f(h).wind ?? 3, wind_from_direction: 225 } }, next_6_hours: { summary: { symbol_code: six[2].sym }, details: { precipitation_amount: six.reduce((s, y) => s + (y.mm || 0), 0) } } } }); } return { type: 'Feature', properties: { meta: { updated_at: iso(0) }, timeseries: list } }; };

/** The app with its forecast switched on (see ON in js/forecast.js), whatever is published. */
const withForecast = (more) => (req, res, u) => {
  if (more?.(req, res, u)) return true; const file = /\/js\/forecast\.js$/.test(u.pathname) ? 'js/forecast.js' : /\/(index\.html)?$/.test(u.pathname) ? 'index.html' : null; if (!file) return false;
  const s = require('fs').readFileSync(require('path').join(__dirname, '../../docs', file), 'utf8').replace('export const ON = false;', 'export const ON = true;').replace(/connect-src 'self'(?![^;]*api\.met\.no)/, "connect-src 'self' https://api.met.no");
  res.writeHead(200, { 'content-type': file.endsWith('js') ? 'text/javascript' : 'text/html; charset=utf-8', 'cache-control': 'max-age=600' }); res.end(s); return true;
};

/** Runs before the app: a clock and a GPS under control of the test, and a voice that writes down what it says. */
const CONTROL = `{
  const D = Date; let at = null, real = 0;
  window.__clock = (ms) => { at = ms; real = D.now(); };
  const now = () => (at === null ? D.now() : at + D.now() - real);
  window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } };
  window.__said = [];
  Object.defineProperty(window, 'speechSynthesis', { value: { speak(u) { if (u.text.trim()) window.__said.push(u.text); }, cancel() {}, addEventListener() {}, getVoices: () => [{ name: 'A', lang: 'it-IT', localService: true }, { name: 'B', lang: 'en-GB', localService: true }] } });
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  const geo = { watchPosition(ok) { window.__fix = (f) => ok({ coords: { longitude: f.lon, latitude: f.lat, accuracy: f.accuracy ?? 8, altitude: f.ele ?? null, speed: f.speed ?? null, heading: f.heading ?? null } }); if (window.__here) setTimeout(() => window.__fix?.(window.__here), 20); return 7; }, clearWatch() { window.__fix = null; }, getCurrentPosition() {} };
  Object.defineProperty(navigator, 'geolocation', { value: geo });
}`;

/** opts: { width, height, locale, at: '2026-12-28T09:00Z', here: {lon,lat}, worker: true to allow offline use, prefs: { key: value }, extra: answers requests before the server does, init: script } */
exports.launch = async (opts = {}) => {
  if (opts.weather) opts = { ...opts, extra: withForecast(opts.extra) };
  const kind = process.env.BROWSER || 'chromium', srv = await serve(0, opts.extra || null);
  const browser = await pw[kind].launch(kind === 'chromium' ? { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } : {});
  const context = await browser.newContext({ viewport: { width: opts.width || 393, height: opts.height || 852 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: opts.locale || 'en-GB', timezoneId: 'Europe/Rome', serviceWorkers: opts.worker ? 'allow' : 'block', userAgent: pw.devices['iPhone 15'].userAgent });
  await context.addInitScript(CONTROL);
  if (opts.at) await context.addInitScript(`window.__clock(${Date.parse(opts.at)})`);
  if (opts.here) await context.addInitScript(`window.__here = ${JSON.stringify(opts.here)}`);
  if (opts.prefs?.dest || opts.prefs?.shut) opts.prefs = { mapIs: MAP_IS, ...opts.prefs }; // remembered with the map of today
  if (opts.prefs) await context.addInitScript(`for (const [k, v] of Object.entries(${JSON.stringify(opts.prefs)})) if (localStorage.getItem('ski.' + k) === null) localStorage.setItem('ski.' + k, JSON.stringify(v));`);
  if (opts.init) await context.addInitScript(opts.init);
  await context.route(/tourism\.opendatahub\.com/, (r) => (opts.status ? r.fulfill({ json: opts.status, headers: { 'access-control-allow-origin': '*' } }) : r.abort())); // tests never depend on, or load, the outside source
  await context.route(/api\.met\.no/, (r) => { const json = typeof opts.weather === 'function' ? opts.weather(r.request().url()) : opts.weather; return json ? r.fulfill({ json, headers: { 'access-control-allow-origin': '*', ...(opts.weatherUntil && { expires: new Date(opts.weatherUntil).toUTCString() }) } }) : r.abort(); });
  await context.route(CAMS, (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="496" height="279"><rect width="496" height="279" fill="#8fa9c4"/><path d="M0 279V190l120-90 90 70 80-60 206 130v39z" fill="#f4f8fc"/></svg>' })); // nor the cameras
  if (opts.relay) await opts.relay.attach(context); else await context.routeWebSocket(/^wss:/, (ws) => ws.close());
  const page = await context.newPage(), errors = [], requests = [];
  page.on('pageerror', (e) => errors.push(`${e.message}\n${(e.stack || '').split('\n').slice(1, 4).join('\n')}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  context.on('request', (r) => requests.push(r.url()));
  page.setDefaultTimeout(45000); // the computers that test for GitHub are slow at times
  const app = {
    page, context, errors, requests, srv,
    ready: () => page.waitForSelector('html[data-map=ready]', { timeout: 60000 }),
    /** Opens the page; `intro` leaves the first notice on the screen. */
    async open({ intro = false } = {}) { await page.goto(srv.url); await page.waitForSelector('#introOk:visible, #tabRoute:visible'); if (!intro && !await page.evaluate(() => localStorage.getItem('ski.intro'))) { await page.click('#introOk'); await app.ready(); if (await page.$('#sheet')) await page.click('#btnClose'); } await app.ready(); },
    /** Chooses a place for the field with this id. */
    async pick(id, text) { await page.click(id); await page.fill('#q', text); await page.waitForTimeout(120); await page.click('#results li:first-child button'); },
    state: (fn, arg) => page.evaluate(`(async () => { const { S } = await import(new URL('js/core.js', document.baseURI).href); return (${fn})(S, ${JSON.stringify(arg ?? null)}); })()`),
    fixes: (list) => page.evaluate((fs) => fs.map((f) => { if (f.time) window.__clock(f.time); window.__fix(f); const n = document.getElementById('navText'); return { text: n ? n.textContent : null, far: document.getElementById('navFar')?.textContent || '', said: window.__said.splice(0) }; }), list),
    /** Feeds positions one by one and gives the app time to answer; returns what changed on the screen or was said. */
    async run(list, n = 100) {
      const out = [];
      for (let i = 0; i < list.length; i += n) out.push(...await page.evaluate(async (fs) => {
        const res = [], at = (id) => (document.getElementById(id)?.textContent || '').replace(/\s+/g, ' ').trim();
        for (const f of fs) {
          window.__clock(f.time); window.__fix?.(f);
          for (let k = 0; k < 3; k++) await new Promise((r) => setTimeout(r, 0));
          res.push({ time: f.time, card: at('navCard'), text: at('navText'), warn: at('navWarn'), said: window.__said.splice(0) });
        }
        return res;
      }, list.slice(i, i + n)));
      return out;
    },
    /** Waits until check() holds: a slow computer may need longer than a phone. Returns the last value. */
    async until(check, want, ms = 40000) { let v; for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(150)) { v = await check(); if (want(v)) break; } return v; },
    /** Where the day ends, as if chosen in the menu. */
    home: (name) => app.state('async (S, n) => { const c = await import(new URL("js/core.js", document.baseURI).href); c.setHome(c.homePlaces().find((x) => x.n === n).i); dispatchEvent(new Event("resize")); }', name),
    async plan(from, to, before) { await page.click('#tabRoute'); if (from) await app.pick('#from', from); if (to) await app.pick('#to', to); if (before) await before(); await page.click('#find'); await page.waitForSelector('#startNav'); },
    /** Until nothing that ends by itself is still moving or fading in. */
    calm: () => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity)),
    async start() { await page.click('#startNav'); await page.waitForSelector('#navCard'); },
    close: async () => { await browser.close(); srv.close(); },
  };
  return app;
};
/** Two fingers side by side, moved up or down together. */
exports.twoFingers = async (page, context, dy) => {
  const c = await context.newCDPSession(page), pts = (y) => [{ x: 150, y, id: 1 }, { x: 240, y, id: 2 }];
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(520) });
  for (let i = 1; i <= 12; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(520 + dy * i / 12) }); await page.waitForTimeout(16); }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(700);
};
/** How much of a fine black and white pattern can still be seen through each kind of glass, 0 to 255; `bare` is the pattern itself. */
exports.throughGlass = async (page) => {
  const kinds = ['', 'sheet', 'on', 'sos', 'late', 'night', 'caution'];
  await page.evaluate((kinds) => {
    const back = document.createElement('div'); back.className = 'try'; back.style.cssText = 'position:absolute;inset:0;background:repeating-linear-gradient(90deg,#000 0 3px,#fff 3px 6px)'; document.getElementById('map').append(back);
    kinds.forEach((k, i) => { const e = document.createElement('div'); e.className = `glass try ${k}`; e.dataset.try = k || 'clear'; e.style.cssText = `position:fixed;left:40px;top:${100 + i * 70}px;width:220px;height:56px;right:auto;bottom:auto;margin:0;border-radius:20px;animation:none;max-width:none;z-index:50`; document.getElementById('ui').append(e); });
  }, kinds);
  await page.waitForTimeout(500); const png = (await page.screenshot()).toString('base64');
  return page.evaluate(async (png) => {
    const im = new Image(); im.src = `data:image/png;base64,${png}`; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const k = im.width / innerWidth, out = {};
    const seen = (x, y, w) => { const d = g.getImageData(Math.round(x * k), Math.round(y * k), Math.round(w * k), 1).data; let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { lo = Math.min(lo, d[i + 1]); hi = Math.max(hi, d[i + 1]); } return hi - lo; };
    for (const e of document.querySelectorAll('[data-try]')) { const r = e.getBoundingClientRect(); out[e.dataset.try] = seen(r.left + 60, r.top + 28, 90); } out.bare = seen(100, 90, 90);
    for (const e of document.querySelectorAll('.try')) e.remove(); return out;
  }, png);
};

/** The open relays, played by the test: each keeps one note per sender and room, hands it out, and checks that every note is properly signed. down: nobody gets through; mute: the lines look open, but nothing gets through; out: relays (hosts) that cannot be reached. */
exports.relay = () => {
  const lines = new Set(), log = []; let secp;
  const r = {
    stores: new Map(), log, down: false, out: new Set(), now: 0,
    cut(host) { for (const l of [...lines]) if (!host || l.host === host) { l.ws.close(); lines.delete(l); } },
    /** A note from a phone that is not among the browsers of the test. */
    give(e) { for (const store of r.stores.values()) store.set(e.pubkey + e.tags.find((x) => x[0] === 'd')[1], e); for (const o of lines) if (o.ask && hit(o.ask, e)) o.ws.send(JSON.stringify(['EVENT', 'group', e])); },
    async attach(context) {
      secp ||= await import('../../docs/vendor/secp256k1.js');
      await context.routeWebSocket(/^wss:/, (ws) => {
        const host = new URL(ws.url()).host; if (r.down || r.out.has(host)) { ws.close(); return; }
        if (!r.stores.has(host)) r.stores.set(host, new Map()); const store = r.stores.get(host), l = { ws, host, ask: null }; lines.add(l); ws.onClose(() => lines.delete(l));
        ws.onMessage(async (text) => {
          if (r.mute) return; // the line looks open, but nothing gets through
          const m = JSON.parse(text);
          if (m[0] === 'REQ') { l.ask = m.slice(2); const lying = [...store.values()].filter((e) => +e.tags.find((x) => x[0] === 'expiration')[1] > r.now).sort((x, y) => y.created_at - x.created_at); for (const e of new Set(l.ask.flatMap((q) => lying.filter((x) => fits(q, x)).slice(0, q.limit)))) ws.send(JSON.stringify(['EVENT', m[1], e])); ws.send(JSON.stringify(['EOSE', m[1]])); return; }
          if (m[0] !== 'EVENT') return;
          const e = m[1], id = require('node:crypto').createHash('sha256').update(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])).digest('hex'), bytes = (h) => Uint8Array.from(Buffer.from(h, 'hex'));
          if (r.no?.(e)) { ws.send(JSON.stringify(['OK', e.id, false, 'rate-limited: slow down'])); return; }
          const good = id === e.id && await secp.schnorr.verifyAsync(bytes(e.sig), bytes(id), bytes(e.pubkey)), key = e.pubkey + e.tags.find((x) => x[0] === 'd')[1], had = store.get(key);
          log.push({ host, good, e }); ws.send(JSON.stringify(['OK', e.id, good, good ? '' : 'invalid: signature']));
          if (!good || (had && had.created_at > e.created_at)) return; store.set(key, e);
          for (const o of lines) if (o.host === host && o.ask && hit(o.ask, e)) o.ws.send(JSON.stringify(['EVENT', 'group', e]));
        });
      });
    },
  };
  // NIP-01: a note is wanted if one of the questions fits; each question gets the newest ones up to its limit
  const fits = (q, e) => q.kinds.includes(e.kind) && (!q.authors || q.authors.includes(e.pubkey)) && q['#d'].includes(e.tags.find((x) => x[0] === 'd')[1]), hit = (asks, e) => asks.some((q) => fits(q, e));
  return r;
};
