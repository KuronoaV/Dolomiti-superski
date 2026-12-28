// The app in the real Safari of an iPhone simulator (macOS with Xcode only): node tests/iphone/run.mjs OUT [iOS version]
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';

const { serve } = createRequire(import.meta.url)('../browser/server.cjs'), out = process.argv[2] || 'iphone-shots', wanted = process.argv[3] || '';
const run = promisify(execFile), wait = (ms) => new Promise((r) => setTimeout(r, ms)), t0 = Date.now();
const sim = async (...a) => (await run('xcrun', ['simctl', ...a], { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 300000 })).stdout;
const say = (...x) => console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(4)} s `, ...x);
mkdirSync(out, { recursive: true });

const runtimes = Object.entries(JSON.parse(await sim('list', 'devices', 'available', '-j')).devices).filter(([k, v]) => /iOS/.test(k) && v.length).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }));
say(`available: ${runtimes.map(([k]) => k.split('.').at(-1)).join(', ')}`);
const [system, list] = runtimes.filter(([k]) => k.includes(`iOS-${wanted}`)).at(-1) || runtimes.at(-1), phones = list.filter((d) => /^iPhone/.test(d.name)), phone = phones.find((d) => /^iPhone \d+$/.test(d.name)) || phones[0];
say(`${phone.name}, ${system.split('.').at(-1)}`);

let n = 0, beat = null, done = null;
const shot = async (name) => { const f = `${out}/${String(++n).padStart(2, '0')}-${name}.png`; try { await sim('io', phone.udid, 'screenshot', f); } catch (e) { say(`no picture ${name}: ${e.message.slice(0, 200)}`); } };
const page = readFileSync(new URL('./harness.html', import.meta.url));
const srv = await serve(8099, (req, res, u) => {
  if (!u.pathname.startsWith('/__test/')) return false;
  if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(page); return true; }
  let body = ''; req.on('data', (d) => { body += d; }).on('end', async () => {
    const what = u.pathname.split('/').at(-1), arg = JSON.parse(body); beat = { at: Date.now(), step: beat?.step || '' };
    if (what === 'beat') beat.step = arg;
    if (what === 'log') say(arg);
    if (what === 'down') srv.state.down = arg;
    if (what === 'shot') await shot(arg);
    if (what === 'done') done = arg;
    beat.at = Date.now(); res.writeHead(200, { 'content-type': 'application/json' }); res.end('true');
  });
  return true;
});

/** Opens the test page and follows it until it has finished or gone silent. */
async function drive(query) {
  beat = null; done = null; srv.state.down = false;
  for (let i = 0; i < 4 && !beat; i++) { await sim('openurl', phone.udid, `http://localhost:8099/__test/harness.html${query}`).catch((e) => say(e.message.slice(0, 200))); for (let k = 0; k < 90 && !beat; k++) await wait(1000); if (!beat) { say('Safari has not opened the page yet'); await shot('waiting'); } }
  if (!beat) return 'Safari never opened the page';
  for (let told = 0; done === null; await wait(1000)) {
    const quiet = Math.round((Date.now() - beat.at) / 1000);
    if (quiet < 20) told = 0;
    if (quiet > 25 && !told) { told = 1; say(`page silent for ${quiet} s during "${beat.step}"`); await shot('silent'); }
    if (quiet > 180) return `the page stopped during "${beat.step}"`;
  }
  return done ? `${done} steps failed` : '';
}

await sim('boot', phone.udid); await sim('bootstatus', phone.udid, '-b'); say('started');
let failed = await drive('');
if (/stopped/.test(failed)) {
  say(`${failed}; again without 3D graphics`);
  await sim('spawn', phone.udid, 'log', 'show', '--last', '6m', '--style', 'compact', '--predicate', 'process CONTAINS "WebKit" AND (messageType == error OR messageType == fault)').then((t) => writeFileSync(`${out}/webkit.log`, t.split('\n').slice(-3000).join('\n'))).catch((e) => say(e.message.slice(0, 200)));
  await sim('terminate', phone.udid, 'com.apple.mobilesafari').catch(() => {}); failed = await drive('?flat=1');
}
// the page by itself, as people see it: with the real toolbars, then from the phone without a network
srv.state.down = false; await sim('openurl', phone.udid, 'http://localhost:8099/Dolomiti-superski/'); await wait(25000); await shot('whole-page');
srv.state.down = true; await sim('terminate', phone.udid, 'com.apple.mobilesafari').catch(() => {}); await sim('openurl', phone.udid, 'http://localhost:8099/Dolomiti-superski/?again'); await wait(25000); await shot('whole-page-offline');
say(failed ? `failed: ${failed}` : 'all steps passed');
srv.close(); await sim('shutdown', phone.udid).catch(() => {});
process.exit(failed ? 1 : 0);
