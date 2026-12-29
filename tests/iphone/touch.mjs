// The dark pocket screen under a real finger: Safari of an iPhone simulator, driven through safaridriver (macOS with Xcode only): node tests/iphone/touch.mjs [iOS version]
import { execFile, spawn } from 'node:child_process';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { request } from 'node:http';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';

const { serve } = createRequire(import.meta.url)('../browser/server.cjs'), run = promisify(execFile), wait = (ms) => new Promise((r) => setTimeout(r, ms)), wanted = process.argv[2] || '';
const sim = async (...a) => (await run('xcrun', ['simctl', ...a], { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 300000 })).stdout;
const runtimes = Object.entries(JSON.parse(await sim('list', 'devices', 'available', '-j')).devices).filter(([k, v]) => /iOS/.test(k) && v.length).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }));
const [system, list] = runtimes.filter(([k]) => k.includes(`iOS-${wanted}`)).at(-1) || runtimes.at(-1), phones = list.filter((d) => /^iPhone/.test(d.name)), phone = phones.find((d) => /^iPhone \d+$/.test(d.name)) || phones[0];
console.log(`${phone.name}, ${system.split('.').at(-1)}`);
// without the map: the graphics of these simulators stop at it
const srv = await serve(8099, (req, res, u) => {
  if (u.pathname.endsWith('/sw.js')) { res.writeHead(404); res.end(); return true; }
  if (!u.pathname.endsWith('/js/app.js')) return false;
  res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); res.end(readFileSync(new URL('../../docs/js/app.js', import.meta.url), 'utf8').replace("if (!gl) throw new Error('webgl')", "throw new Error('webgl')")); return true;
});
await sim('boot', phone.udid).catch(() => {}); await sim('bootstatus', phone.udid, '-b');
const driver = spawn('safaridriver', ['-p', '4723', '--diagnose'], { stdio: 'inherit' }); driver.on('exit', (c) => console.log('safaridriver ended', c)); await wait(4000);
let base = '';
/** By hand instead of fetch, which gives up after five minutes: the first session on a cold simulator can take longer. */
const ask = (method, path, body) => new Promise((ok, no) => {
  const text = body ? JSON.stringify(body) : '', q = request({ host: 'localhost', port: 4723, path: base + path || '/', method, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) }, timeout: 600000 }, (r) => {
    let t = ''; r.on('data', (d) => { t += d; }).on('end', () => { try { const j = JSON.parse(t); if (r.statusCode === 200) ok(j.value); else no(new Error(`${path}: ${t.slice(0, 500)}`)); } catch { no(new Error(`${path}: ${r.statusCode} ${t.slice(0, 300)}`)); } }); });
  q.on('timeout', () => q.destroy(new Error(`${path}: no answer`))).on('error', (e) => no(new Error(`${path}: ${e.code || ''} ${e.message}`))); q.end(text);
});
let failed = 0;
try {
  for (let i = 0; i < 20; i++) { try { console.log('driver', JSON.stringify(await ask('GET', '/status')).slice(0, 120)); break; } catch (e) { if (i === 19) throw e; await wait(1000); } }
  const s = await ask('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceUDID': phone.udid } } }); base += `/session/${s.sessionId}`;
  const js = (script, ...args) => ask('POST', '/execute/sync', { script, args }), later = (script, ...args) => ask('POST', '/execute/async', { script, args });
  await ask('POST', '/url', { url: 'http://localhost:8099/Dolomiti-superski/' });
  for (let i = 0; i < 40 && !await js('return !!document.querySelector("#introOk, #tabRoute")'); i++) await wait(1000);
  await js('localStorage.setItem("ski.intro", "1")'); await ask('POST', '/url', { url: 'http://localhost:8099/Dolomiti-superski/' });
  for (let i = 0; i < 40 && !await js('return !!document.querySelector("#tabRoute")'); i++) await wait(1000);
  await js('window.__ev = []; for (const e of ["pointerdown", "pointerup", "pointerleave", "pointercancel", "touchstart", "touchend", "touchcancel", "contextmenu", "click"]) addEventListener(e, (x) => window.__ev.push(e + "@" + (x.target.id || x.target.tagName) + "+" + Math.round(performance.now() - (window.__t0 || performance.now()))), true)');
  const lock = async () => { await later('const done = arguments[0]; import(new URL("js/nav.js", document.baseURI).href).then((m) => { if (!document.getElementById("pocket")) m.pocket(); window.__ev = []; window.__t0 = performance.now(); done(1); }, (e) => done(String(e)))'); await wait(400); };
  const spot = (id) => js(`const r = document.getElementById("${id}").getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)];`);
  const touch = async ([x, y], steps) => { await ask('POST', '/actions', { actions: [{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' }, actions: [{ type: 'pointerMove', duration: 0, x, y, origin: 'viewport' }, ...steps] }] }); await wait(300); };
  const down = { type: 'pointerDown', button: 0 }, up = { type: 'pointerUp', button: 0 }, rest = (duration) => ({ type: 'pause', duration });
  const say = async (what, want) => { const open = await js('return !document.getElementById("pocket")'), ok = open === want; if (!ok) failed++; console.log(ok ? 'ok  ' : 'BAD ', what, open ? 'unlocked' : 'locked', (await js('return window.__ev.join(" ")')).slice(0, 900)); };
  await lock(); await touch(await spot('pocketOff'), [down, rest(1500), up]); await say('held', true); await wait(600);
  await lock(); await touch(await spot('pocketOff'), [down, rest(80), up]); await wait(1200); await say('one tap', false);
  await touch(await spot('pocketOff'), [1, 2, 3, 4, 5, 6].flatMap(() => [down, rest(90), up, rest(90)])); await say('tapped several times', true); await wait(600);
  await lock(); const [x, y] = await spot('pocketOff'); await touch([x, y], [down, ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap((i) => [{ type: 'pointerMove', duration: 120, x: x + i * 3, y: y - i * 3, origin: 'viewport' }]), rest(500), up]); await say('held with a drifting finger', true); await wait(600);
  // what the phone does with a long touch on a button that does not ask for it: only written down
  await js('const b = document.createElement("button"); b.id = "plain"; b.textContent = "plain"; b.style = "position:fixed;left:20px;right:20px;top:300px;height:88px;z-index:20;background:#ccc"; document.body.append(b); window.__ev = []; window.__t0 = performance.now();');
  await touch(await spot('plain'), [down, rest(1500), up]); console.log('note a plain button', await js('return window.__ev.join(" ")'));
} catch (e) { failed++; console.log('FAILED', e.message);
  const logs = `${homedir()}/Library/Logs/com.apple.WebDriver`; for (const f of existsSync(logs) ? readdirSync(logs) : []) console.log(f, readFileSync(`${logs}/${f}`, 'utf8').slice(-2500)); }
await ask('DELETE', '').catch(() => {}); driver.kill(); srv.close(); await sim('shutdown', phone.udid).catch(() => {});
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
