// The app in the real Safari of an iPhone simulator (macOS with Xcode only): node tests/iphone/run.mjs OUT [iOS version] [glass]
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';

const { serve } = createRequire(import.meta.url)('../browser/server.cjs'), out = process.argv[2] || 'iphone-shots', wanted = process.argv[3] || '', part = process.argv[4] || '';
const run = promisify(execFile), wait = (ms) => new Promise((r) => setTimeout(r, ms)), t0 = Date.now();
const sim = async (...a) => (await run('xcrun', ['simctl', ...a], { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 300000 })).stdout;
const say = (...x) => console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(4)} s `, ...x);
mkdirSync(out, { recursive: true });

const runtimes = Object.entries(JSON.parse(await sim('list', 'devices', 'available', '-j')).devices).filter(([k, v]) => /iOS/.test(k) && v.length).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }));
say(`available: ${runtimes.map(([k]) => k.split('.').at(-1)).join(', ')}`);
const [system, list] = runtimes.filter(([k]) => k.includes(`iOS-${wanted}`)).at(-1) || runtimes.at(-1), phones = list.filter((d) => /^iPhone/.test(d.name)), phone = phones.find((d) => /^iPhone \d+$/.test(d.name)) || phones[0];
say(`${phone.name}, ${system.split('.').at(-1)}`);

/** The app with parts of the map taken away, to find what a simulator's graphics cannot do. Each: [layers to keep, other changes]. */
const PROBES = {
  background: ['l.type === "background"'], base: ['l.source === "base" && l.type !== "symbol" || l.type === "background"'], 'no-hills': ['l.type !== "hillshade"'], 'no-labels': ['l.type !== "symbol"'],
  'hills-only': ['l.type === "hillshade" || l.type === "background"'], 'no-glass': ['true', 'glass'], 'low-resolution': ['true', 'low'], all: ['true'],
};
let n = 0, beat = null, done = null, probe = null;
/** Serves the changed files of a probe. */
const changed = (path) => {
  const file = path.replace('/Dolomiti-superski/', ''), text = () => readFileSync(new URL(`../../docs/${file}`, import.meta.url), 'utf8'), [keep, other] = PROBES[probe];
  if (file === 'js/map.js') { const s = text().replace(/style: (mapStyle\(\{.*\}\)),\n/, (_, x) => `style: ((s) => ({ ...s, layers: s.layers.filter((l) => ${keep}) }))(${x}),\n`); return ['text/javascript', other === 'low' ? s.replace(/pixelRatio: [^\n]*2\),/, 'pixelRatio: 1,') : s]; }
  if (file === 'css/app.css' && other === 'glass') return ['text/css', text().replace(/(-webkit-)?backdrop-filter:[^;}]*;?/g, '')];
  return null;
};
const shot = async (name) => { const f = `${out}/${String(++n).padStart(2, '0')}-${name}.png`; try { await sim('io', phone.udid, 'screenshot', f); } catch (e) { say(`no picture ${name}: ${e.message.slice(0, 200)}`); } };
/** Over a fine black and white pattern lie panes of glass, 46 points high: how many of them really blur it, read from a picture of the phone's screen. */
const panes = async () => {
  const f = `${out}/${String(++n).padStart(2, '0')}-glass.png`, b = `${out}/glass.bmp`; await sim('io', phone.udid, 'screenshot', f); await run('sips', ['-s', 'format', 'bmp', f, '--out', b]); const d = readFileSync(b); rmSync(b);
  const at = d.readUInt32LE(10), w = d.readInt32LE(18), h = Math.abs(d.readInt32LE(22)), bytes = d.readUInt16LE(28) / 8, line = Math.ceil(w * bytes / 4) * 4, rows = [];
  for (let y = 0; y < h; y++) { let lo = 255, hi = 0, edges = 0, before = null; for (let x = Math.round(w * 0.4); x < w * 0.6; x++) { const v = d[at + y * line + x * bytes + 1]; lo = Math.min(lo, v); hi = Math.max(hi, v); if (before !== null && Math.abs(v - before) > 60) edges++; before = v; } rows.push({ seen: hi - lo, pattern: hi - lo > 200 && edges >= 18 }); }
  const first = rows.findIndex((r) => r.pattern), last = rows.findLastIndex((r) => r.pattern); if (first < 0) return 'nothing drawn'; // the phone's own bars above and below the page do not count
  let found = 0, calm = 0; for (let y = first; y <= last; y++) { if (rows[y].seen <= 16) calm++; else { if (calm > 90 && calm < 145) found++; calm = 0; } } // three pixels per point
  return found;
};
const page = readFileSync(new URL('./harness.html', import.meta.url));
/** At night no lift runs, and rightly nobody is guided then: the app begins at ten in the morning, whenever a Mac is free. */
const CLOCK = `{ const D = Date, n = D.now(), d = new D(n), h = d.getUTCHours(); if (h < 7 || h > 12) { const o = D.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 9) - n; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + o); } static now() { return D.now() + o; } }; } }`;
const answer = (req, res, u) => {
  if (u.pathname === '/Dolomiti-superski/clock.js') { res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); res.end(CLOCK); return true; }
  if (!probe && req.method === 'GET' && u.pathname === '/Dolomiti-superski/' && !srv?.state.down) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(readFileSync(new URL('../../docs/index.html', import.meta.url), 'utf8').replace('<link rel="stylesheet"', '<script src="clock.js"></script>\n<link rel="stylesheet"')); return true; }
  if (probe && !u.pathname.startsWith('/__test/')) { if (u.pathname.endsWith('/sw.js')) { res.writeHead(404); res.end(); return true; } const c = changed(u.pathname); if (!c) return false; res.writeHead(200, { 'content-type': c[0], 'cache-control': 'no-store' }); res.end(c[1]); return true; }
  if (!u.pathname.startsWith('/__test/')) return false;
  if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(page); return true; }
  let body = ''; req.on('data', (d) => { body += d; }).on('end', async () => {
    const what = u.pathname.split('/').at(-1), arg = JSON.parse(body); let reply = true; beat = { at: Date.now(), step: beat?.step || '' };
    if (what === 'beat') beat.step = arg;
    if (what === 'log') say(arg);
    if (what === 'down') srv.state.down = arg;
    if (what === 'shot') await shot(arg);
    if (what === 'glass') reply = await panes().catch((e) => e.message.slice(0, 200));
    if (what === 'done') done = arg;
    beat.at = Date.now(); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(reply));
  });
  return true;
};
const srv = await serve(8099, answer), extra = await serve(8100, answer); // the probes have an address, and so a storage, of their own

/** Opens the test page and follows it until it has finished or gone silent. */
async function drive(query, port = 8099, patience = 180) {
  beat = null; done = null; srv.state.down = false;
  for (let i = 0; i < 4 && !beat; i++) { await sim('openurl', phone.udid, `http://localhost:${port}/__test/harness.html${query}`).catch((e) => say(e.message.slice(0, 200))); for (let k = 0; k < 90 && !beat; k++) await wait(1000); if (!beat) { say('Safari has not opened the page yet'); await shot('waiting'); } }
  if (!beat) return 'Safari never opened the page';
  for (let told = 0; done === null; await wait(1000)) {
    const quiet = Math.round((Date.now() - beat.at) / 1000);
    if (quiet < 20) told = 0;
    if (quiet > 25 && !told) { told = 1; say(`page silent for ${quiet} s during "${beat.step}"`); await shot('silent'); }
    if (quiet > patience) return `the page stopped during "${beat.step}"`;
  }
  return done ? `${done} steps failed` : '';
}

await sim('boot', phone.udid); await sim('bootstatus', phone.udid, '-b'); say('started');
let failed = await drive(part && `?${part}`);
if (!part && /stopped/.test(failed)) {
  say(`${failed}; again without 3D graphics`);
  await sim('spawn', phone.udid, 'log', 'show', '--last', '6m', '--style', 'compact', '--predicate', 'process CONTAINS "WebKit" AND (messageType == error OR messageType == fault)').then((t) => writeFileSync(`${out}/webkit.log`, t.split('\n').slice(-3000).join('\n'))).catch((e) => say(e.message.slice(0, 200)));
  const results = [];
  for (probe of Object.keys(PROBES)) { await sim('terminate', phone.udid, 'com.apple.mobilesafari').catch(() => {}); const r = await drive(`?probe=${probe}`, 8100, 35); results.push(`${probe}: ${r || 'fine'}`); say(`probe ${results.at(-1)}`); }
  probe = null; say(`PROBES ${results.join(' | ')}`);
  await sim('terminate', phone.udid, 'com.apple.mobilesafari').catch(() => {}); failed = await drive('?flat=1');
}
// the page by itself, as people see it: with the real toolbars, then from the phone without a network
if (!part) {
  srv.state.down = false; await sim('openurl', phone.udid, 'http://localhost:8099/Dolomiti-superski/'); await wait(25000); await shot('whole-page');
  srv.state.down = true; await sim('terminate', phone.udid, 'com.apple.mobilesafari').catch(() => {}); await sim('openurl', phone.udid, 'http://localhost:8099/Dolomiti-superski/?again'); await wait(25000); await shot('whole-page-offline');
}
// what the Mac itself wrote down about programs that stopped: the simulator's graphics run in one of them
const reports = `${homedir()}/Library/Logs/DiagnosticReports`;
for (const f of existsSync(reports) ? readdirSync(reports).filter((x) => /Metal|WebKit|Safari/i.test(x)).slice(0, 8) : []) {
  const text = readFileSync(`${reports}/${f}`, 'utf8'); writeFileSync(`${out}/${f}.txt`, text);
  try { const r = JSON.parse(text.slice(text.indexOf('\n') + 1)), t = r.threads?.[r.faultingThread ?? 0]; say(`stopped: ${r.procName}, ${JSON.stringify(r.exception || '')} ${JSON.stringify(r.termination || '')} ${JSON.stringify(r.asi || '')}\n        ${(t?.frames || []).slice(0, 14).map((x) => `${r.usedImages?.[x.imageIndex]?.name || '?'}: ${x.symbol || '?'}`).join('\n        ')}`); } catch { say(`stopped: ${f}`); }
}
say(failed ? `failed: ${failed}` : 'all steps passed');
srv.close(); extra.close(); await sim('shutdown', phone.udid).catch(() => {});
process.exit(failed ? 1 : 0);
