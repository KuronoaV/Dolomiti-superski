// The app in the real Safari of an iPhone simulator (macOS with Xcode only): node tests/iphone/run.mjs OUT
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { serve } = createRequire(import.meta.url)('../browser/server.cjs'), out = process.argv[2] || 'iphone-shots';
const sim = (...a) => execFileSync('xcrun', ['simctl', ...a], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'inherit'] }), wait = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });
const runtimes = Object.entries(JSON.parse(sim('list', 'devices', 'available', '-j')).devices).filter(([k]) => /iOS/.test(k)).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }));
const all = runtimes.at(-1)[1].filter((d) => /^iPhone/.test(d.name)), phone = all.find((d) => /^iPhone \d+$/.test(d.name)) || all[0];
console.log(`${phone.name}, ${runtimes.at(-1)[0].split('.').at(-1)}`);

let end, n = 0; const finished = new Promise((r) => { end = r; });
const page = readFileSync(new URL('./harness.html', import.meta.url));
const srv = await serve(8099, (req, res, u) => {
  if (!u.pathname.startsWith('/__test/')) return false;
  if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(page); return true; }
  let body = ''; req.on('data', (d) => { body += d; }).on('end', () => {
    const what = u.pathname.split('/').at(-1), arg = JSON.parse(body);
    if (what === 'log') console.log(arg);
    if (what === 'down') srv.state.down = arg;
    if (what === 'shot') try { sim('io', phone.udid, 'screenshot', `${out}/${String(++n).padStart(2, '0')}-${arg}.png`); } catch (e) { console.log(`no picture: ${e.message}`); }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end('true');
    if (what === 'done') end(arg);
  });
  return true;
});
sim('boot', phone.udid); sim('bootstatus', phone.udid, '-b');
const url = 'http://localhost:8099/__test/harness.html';
for (let i = 0; i < 4 && !n; i++) { try { sim('openurl', phone.udid, url); } catch (e) { console.log(e.message); } for (let k = 0; k < 90 && !n; k++) await wait(1000); if (!n) { console.log('Safari has not opened the page yet'); sim('io', phone.udid, 'screenshot', `${out}/00-waiting-${i}.png`); } }
const failed = await Promise.race([finished, wait(10 * 60000).then(() => 'timeout')]);
console.log(failed ? `failed: ${failed}` : 'all steps passed');
srv.close(); sim('shutdown', phone.udid);
process.exit(failed ? 1 : 0);
