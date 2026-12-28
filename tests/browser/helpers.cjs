// Opens the app in a phone-sized browser. BROWSER=webkit runs the same tests with Safari's engine.
const pw = require('playwright'), { serve } = require('./server.cjs');

/** Runs before the app: a clock and a GPS under control of the test, and a voice that writes down what it says. */
const CONTROL = `{
  const D = Date; let at = null, real = 0;
  window.__clock = (ms) => { at = ms; real = D.now(); };
  const now = () => (at === null ? D.now() : at + D.now() - real);
  window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } };
  window.__said = [];
  Object.defineProperty(window, 'speechSynthesis', { value: { speak(u) { if (u.text.trim()) window.__said.push(u.text); }, cancel() {}, addEventListener() {}, getVoices: () => [{ name: 'A', lang: 'it-IT', localService: true }, { name: 'B', lang: 'en-GB', localService: true }] } });
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  const geo = { watchPosition(ok) { window.__fix = (f) => ok({ coords: { longitude: f.lon, latitude: f.lat, accuracy: f.accuracy ?? 8, altitude: f.ele ?? null, speed: f.speed ?? null, heading: f.heading ?? null } }); if (window.__here) setTimeout(() => window.__fix(window.__here), 20); return 7; }, clearWatch() { window.__fix = null; }, getCurrentPosition() {} };
  Object.defineProperty(navigator, 'geolocation', { value: geo });
}`;

/** opts: { width, height, locale, at: '2026-12-28T09:00Z', here: {lon,lat}, worker: true to allow offline use, prefs: { key: value } } */
exports.launch = async (opts = {}) => {
  const kind = process.env.BROWSER || 'chromium', srv = await serve();
  const browser = await pw[kind].launch(kind === 'chromium' ? { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } : {});
  const context = await browser.newContext({ viewport: { width: opts.width || 393, height: opts.height || 852 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: opts.locale || 'en-GB', timezoneId: 'Europe/Rome', serviceWorkers: opts.worker ? 'allow' : 'block', userAgent: pw.devices['iPhone 15'].userAgent });
  await context.addInitScript(CONTROL);
  if (opts.at) await context.addInitScript(`window.__clock(${Date.parse(opts.at)})`);
  if (opts.here) await context.addInitScript(`window.__here = ${JSON.stringify(opts.here)}`);
  if (opts.prefs) await context.addInitScript(`for (const [k, v] of Object.entries(${JSON.stringify(opts.prefs)})) if (localStorage.getItem('ski.' + k) === null) localStorage.setItem('ski.' + k, JSON.stringify(v));`);
  const page = await context.newPage(), errors = [], requests = [];
  page.on('pageerror', (e) => errors.push(`${e.message}\n${(e.stack || '').split('\n').slice(1, 4).join('\n')}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  context.on('request', (r) => requests.push(r.url()));
  page.setDefaultTimeout(20000);
  const app = {
    page, context, errors, requests, srv,
    ready: () => page.waitForSelector('html[data-map=ready]', { timeout: 60000 }),
    /** Opens the page; `intro` leaves the first notice on the screen. */
    async open({ intro = false } = {}) { await page.goto(srv.url); await page.waitForSelector('#introOk:visible, #tabRoute:visible'); if (!intro && await page.$('#introOk')) { await page.click('#introOk'); await app.ready(); if (await page.$('#sheet')) await page.click('#btnClose'); } await app.ready(); },
    /** Chooses a place for the field with this id. */
    async pick(id, text) { await page.click(id); await page.fill('#q', text); await page.waitForTimeout(120); await page.click('#results li:first-child button'); },
    state: (fn, arg) => page.evaluate(`(async () => { const { S } = await import(new URL('js/core.js', document.baseURI).href); return (${fn})(S, ${JSON.stringify(arg ?? null)}); })()`),
    fixes: (list) => page.evaluate((fs) => fs.map((f) => { if (f.time) window.__clock(f.time); window.__fix(f); const n = document.getElementById('navText'); return { text: n ? n.textContent : null, far: document.getElementById('navFar')?.textContent || '', said: window.__said.splice(0) }; }), list),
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
