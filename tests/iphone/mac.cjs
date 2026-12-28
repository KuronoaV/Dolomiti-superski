// The map drawn by Safari's engine on Apple's own graphics (Metal), with pictures: node tests/iphone/mac.cjs OUT
process.env.BROWSER ||= 'webkit';
const { launch, throughGlass } = require('../browser/helpers.cjs'), fs = require('node:fs'), out = process.argv[2] || 'mac-shots';
(async () => {
  fs.mkdirSync(out, { recursive: true }); let failed = 0; const t0 = Date.now(), say = (...x) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(6)} s `, ...x);
  const app = await launch({ at: '2026-12-28T09:00:00Z', prefs: { intro: 1 }, here: { lon: 11.7618, lat: 46.5553 } }), p = app.page;
  const step = async (name, fn) => { try { await fn(); await p.screenshot({ path: `${out}/${name}.png` }); say('ok  ', name); } catch (e) { failed++; say('FAIL', name, e.message.slice(0, 300)); await p.screenshot({ path: `${out}/${name}-failed.png` }).catch(() => {}); } };
  const count = async (min) => { const n = await app.until(() => app.state('(S) => S.map.map.queryRenderedFeatures({ layers: ["piste"] }).length'), (x) => x >= min, 15000); if (n < min) throw new Error(`only ${n} pistes drawn`); };
  await step('01-map', async () => { await app.open(); await p.waitForTimeout(1500); await count(50); say(await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), x = g.getExtension('WEBGL_debug_renderer_info'); return `${g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)}, ${navigator.userAgent}`; })); });
  await step('01b-glass', async () => { const { bare, ...glass } = await throughGlass(p); say(`through the glass, 0 to 255: ${JSON.stringify(glass)}, bare ${bare}`); if (Object.values(glass).some((x) => x > 12)) throw new Error('the glass is not blurred'); });
  await step('02-close', async () => { await app.state('(S) => S.map.map.jumpTo({ center: [11.87, 46.55], zoom: 13.6 })'); await p.waitForTimeout(2500); await count(5); });
  await step('03-3d', async () => { await p.click('#btn3d'); await p.waitForTimeout(4000); await count(5); });
  await step('04-satellite-3d', async () => { await p.click('#btnPhoto'); await p.waitForTimeout(4000); await count(5); });
  await step('05-satellite', async () => { await p.click('#btn3d'); await p.waitForTimeout(3000); await count(5); });
  await step('06-navigation', async () => { await p.click('#btnPhoto'); await app.plan(null, 'Corvara'); await app.start(); await p.waitForTimeout(2500); });
  await step('07-speed', async () => { const fps = await app.state('async (S) => { const m = S.map.map; let n = 0; m.on("render", () => n++); const t = performance.now(); for (let i = 0; i < 6; i++) { m.easeTo({ center: [11.80 + i * 0.012, 46.52 + i * 0.006], zoom: 12.5 + (i % 3) * 0.7, duration: 700, essential: true }); await new Promise((r) => setTimeout(r, 720)); } return Math.round(n / (performance.now() - t) * 1000); }'); say(`${fps} pictures a second while moving`); });
  if (app.errors.length) { failed++; say('errors:', app.errors.slice(0, 5).join(' | ')); }
  await app.close(); say(failed ? `${failed} failed` : 'all fine'); process.exit(failed ? 1 : 0);
})();
