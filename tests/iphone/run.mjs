// The app in the real Safari of an iPhone simulator, driven with WebDriver (macOS only): node tests/iphone/run.mjs OUT
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { serve } = createRequire(import.meta.url)('../browser/server.cjs');
const out = process.argv[2] || 'iphone-shots', PORT = 4455, wait = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });
const srv = await serve(8099), driver = spawn('safaridriver', ['-p', String(PORT)], { stdio: 'inherit' });
const call = async (method, path, body) => {
  const r = await fetch(`http://localhost:${PORT}${path}`, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), j = await r.json();
  if (!r.ok) throw new Error(`${path}: ${JSON.stringify(j.value).slice(0, 500)}`);
  return j.value;
};
let id = null, failed = 0, n = 0;
const js = (script, ...args) => call('POST', `/session/${id}/execute/sync`, { script, args });
const later = (script, ...args) => call('POST', `/session/${id}/execute/async`, { script, args });
const shot = async (name) => { const file = `${out}/${String(++n).padStart(2, '0')}-${name}.png`; try { execFileSync('xcrun', ['simctl', 'io', 'booted', 'screenshot', file], { stdio: 'ignore' }); } catch { writeFileSync(file, Buffer.from(await call('GET', `/session/${id}/screenshot`), 'base64')); } };
const until = async (what, script, ms = 40000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(250)) if (await js(script)) return; throw new Error(`waited too long for ${what}`); };
const tap = async (css) => { await until(css, `const e = document.querySelector(${JSON.stringify(css)}); return !!e && e.getClientRects().length > 0;`, 15000); const el = await call('POST', `/session/${id}/element`, { using: 'css selector', value: css }); await call('POST', `/session/${id}/element/${Object.values(el)[0]}/click`, {}); await wait(350); };
const type = (css, text) => js('const e = document.querySelector(arguments[0]); e.focus(); e.value = arguments[1]; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true }));', css, text);
const text = (css) => js('return (document.querySelector(arguments[0])?.textContent || "").replace(/\\s+/g, " ").trim();', css);
const step = async (name, fn) => { try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`); await shot('failed').catch(() => {}); } };
const pick = async (field, words) => { await tap(field); await type('#q', words); await wait(300); await tap('#results button'); };

try {
  for (let i = 0; ; i++) { // the simulator can need a while to start
    try { id = (await call('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'Safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceType': 'iPhone' } } })).sessionId; break; } catch (e) { console.log(`no session yet: ${e.message}`); if (i > 5) throw e; await wait(8000); }
  }
  await call('POST', `/session/${id}/url`, { url: srv.url });
  await step('starts', async () => { await until('the notice', 'return !!document.querySelector("#introOk");'); await shot('intro'); await tap('#introOk'); await until('the map', 'return document.documentElement.dataset.map === "ready";', 90000); await wait(3000); await js('document.querySelector("#btnClose")?.click();'); await wait(1500); await shot('map'); });
  await step('is what it should be', async () => { const info = await js('return { ua: navigator.userAgent, glass: CSS.supports("-webkit-backdrop-filter", "blur(1px)") || CSS.supports("backdrop-filter", "blur(1px)"), wake: "wakeLock" in navigator, say: "speechSynthesis" in window, sw: "serviceWorker" in navigator, zip: "DecompressionStream" in window, w: innerWidth, h: innerHeight, wide: document.documentElement.scrollWidth };'); console.log(JSON.stringify(info)); assert.ok(info.glass && info.say && info.sw); assert.ok(info.wide <= info.w); });
  await step('directions', async () => { await tap('#tabRoute'); await pick('#from', 'selva'); await pick('#to', 'corvara'); await shot('form'); await tap('#find'); await until('a route', 'return !!document.querySelector("#startNav");'); assert.match(await text('#steps'), /Take the/); await wait(1800); await shot('route'); });
  await step('navigation', async () => { await tap('#startNav'); await wait(2500); assert.match(await text('#navText'), /\S/); await shot('navigation'); await js('document.querySelector("#navEnd").click();'); await wait(500); });
  await step('Sellaronda, food, lifts, SOS, menu', async () => { for (const t of ['#tabSr', '#tabEat', '#tabLifts', '#tabSos', '#btnMenu']) { await tap(t); await wait(900); await shot(t.slice(1)); await tap('#btnClose'); } });
  await step('3D and satellite', async () => { await tap('#btn3d'); await wait(4000); await shot('3d'); await tap('#btnPhoto'); await wait(4000); await shot('satellite3d'); await tap('#btn3d'); await wait(2500); await shot('satellite'); });
  await step('download for offline use', async () => { await tap('#btnMenu'); await tap('#download'); await until('the download', 'return !!document.querySelector("#offlineReady");', 120000); await shot('offline-ready'); });
  await step('starts without a network', async () => {
    srv.state.down = true; await call('POST', `/session/${id}/refresh`, {}); await until('the app', 'return document.documentElement.dataset.map === "ready";', 60000); await wait(1500);
    await tap('#tabRoute'); await pick('#from', 'canazei'); await pick('#to', 'arabba'); await tap('#find'); await until('a route', 'return !!document.querySelector("#startNav, #noRoute");'); assert.match(await text('#steps'), /Take the/); await wait(1500); await shot('offline-route');
    const missing = await later('const done = arguments[arguments.length - 1]; (async () => { const { baseTile, terrainTile } = await import(new URL("js/store.js", document.baseURI).href); let bad = 0; for (const [x, y] of [[2181, 1448], [2186, 1448], [2183, 1444]]) for (const f of [baseTile, terrainTile]) { try { if (!(await f(12, x, y))) bad++; } catch { bad++; } } done(bad); })();'); assert.equal(missing, 0);
  });
} catch (e) { failed++; console.log(`FAIL ${e.message}`); } finally {
  if (id) await call('DELETE', `/session/${id}`).catch(() => {});
  driver.kill(); srv.close();
}
process.exit(failed ? 1 : 0);
