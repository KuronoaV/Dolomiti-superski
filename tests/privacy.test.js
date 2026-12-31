// This repository is public. These checks run with every test and stop anything private from getting in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 }).split('\0').filter(Boolean);
const isText = (f) => /\.(js|mjs|cjs|py|json|md|html|css|svg|yml|yaml|txt|webmanifest|sh|toml)$|^\.?[\w-]+$/.test(f);
const own = (f) => !f.startsWith('docs/vendor/') && !f.startsWith('docs/fonts/');
const read = (f) => { try { return readFileSync(root + f, 'utf8'); } catch { return ''; } };

test('no e-mail addresses, phone numbers, keys, chat links or local paths', () => {
  const bad = {
    'e-mail address': /[\w.+-]+@(?!2x)[\w-]+\.(?!js\b|css\b|png\b)[a-z]{2,}/gi,
    'phone number': /(?<![\d.,\-\w])(?:\+|00)(?:39|43|49|41|44|33|1)[\s./-]?\d(?:[\s./-]?\d){6,}/g,
    'key or token': /AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|gh[pousr]_\w{30,}|github_pat_\w{20,}|sk-[\w-]{20,}|xox[abprs]-[\w-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY|eyJ[\w-]{15,}\.eyJ[\w-]{15,}|(?:api[_-]?key|secret|password|passwd|token)["']?\s*[:=]\s*["'][^"'\s]{8,}["']/gi,
    'chat or session link': /claude\.ai\/(?:code|chat|share)\/|session_[0-9A-Za-z]{16,}/g,
    'path of a private computer': /\/(?:home|Users)\/(?!runner\b)[\w.-]+\/|\/tmp\/claude/g,
  };
  for (const f of files.filter((x) => isText(x) && own(x) && x !== 'tests/privacy.test.js')) for (const [what, re] of Object.entries(bad)) {
    const hit = read(f).match(re);
    assert.equal(hit, null, `${what} in ${f}: ${hit && hit.length} found`);
  }
});

test('no secret files, logs or databases', () => {
  for (const f of files) assert.ok(!/(^|\/)\.env|\.(pem|key|p12|pfx|log|sqlite|db|har|gpx|kml|fit|tcx)$|(^|\/)(credentials|secrets?)\b/i.test(f), f);
});

test('pictures carry no camera, author or place details', () => {
  for (const f of files.filter((x) => /\.(png|jpe?g|webp)$/i.test(x) && !x.startsWith('docs/data/terrain/'))) {
    const b = readFileSync(root + f).toString('latin1');
    assert.ok(!/eXIf|tEXt|iTXt|zTXt|Exif\0\0|http:\/\/ns\.adobe\.com|EXIF/.test(b), f);
  }
});

test('the app talks to named hosts only, stores no position, and sends one only where the skier shares it', () => {
  const src = files.filter((f) => /^docs\/js\/.*\.js$/.test(f)).map((f) => [f, read(f)]), all = src.map(([, s]) => s).join('\n'), html = read('docs/index.html');
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)[1], relays = [.../RELAYS = \[([^\]]+)\]/.exec(read('docs/js/relay.js'))[1].matchAll(/'(wss:\/\/[\w.]+)'/g)].map((m) => m[1]);
  const inline = [...html.matchAll(/<script>([^]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`); assert.equal(inline.length, 1); assert.equal(/script-src ([^;]+);/.exec(csp)[1], ['\'self\'', ...inline].join(' '), 'only the lines that are written here run inside the page');
  assert.match(csp, /default-src 'none'/); assert.match(csp, /form-action 'none'/); assert.equal(/connect-src ([^;]+);/.exec(csp)[1], ["'self'", 'https://tourism.opendatahub.com', ...(/export const ON = true;/.test(read('docs/js/forecast.js')) ? ['https://api.met.no'] : []), ...relays].join(' ')); assert.equal(relays.length, 4);
  assert.ok(!/sendBeacon|XMLHttpRequest|EventSource|document\.cookie|indexedDB|sessionStorage|google-analytics|gtag|plausible|matomo|sentry/i.test(all));
  // The forecast is asked for with the fixed point of an area and nothing else; pictures come from the cameras in the list only.
  const asks = src.filter(([, s]) => /api\.met\.no/.test(s)).map(([f]) => f); assert.deepEqual(asks, ['docs/js/forecast.js']); assert.match(read('docs/js/forecast.js'), /export const url = \(area\) => \{ const \[lon, lat, z\] = POINTS\[area\]; return `\$\{HOST\}\?altitude=\$\{z\}&lat=\$\{lat\}&lon=\$\{lon\}`; \};/); assert.ok(!/S\.pos|geolocation|coords/.test(read('docs/js/forecast.js') + read('docs/js/weather.js')));
  const hosts = [...new Set(JSON.parse(read('docs/data/webcams.json')).filter((c) => c.p).map((c) => new URL(c.p).origin))].sort(); assert.equal(/img-src ([^;]+);/.exec(csp)[1], ["'self'", 'data:', 'blob:', ...hosts].join(' '));
  // One door to the relays, used by one module, which seals every note before it goes out.
  assert.deepEqual(src.filter(([, s]) => /WebSocket/.test(s)).map(([f]) => f), ['docs/js/relay.js']); assert.deepEqual(src.filter(([, s]) => /from '\.\/relay\.js'|import\('\.\/relay\.js'\)/.test(s)).map(([f]) => f), ['docs/js/friends.js']);
  const relay = read('docs/js/relay.js'); assert.equal((relay.match(/content: await seal\(place, from, note\)/g) || []).length, 1, 'one way to make a note, and it is sealed'); assert.equal((relay.match(/pubkey: /g) || []).length, 1); assert.equal((relay.match(/\.send\(/g) || []).length, 2, 'the question for the room and the sealed note, nothing else');
  // everything kept on the phone: preferences, names of places chosen by hand, the group's code and the numbers of each day; one wrapper, no other access to storage
  const keys = [...new Set([...all.matchAll(/saved\.set\('([\w-]+)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(keys.filter((k) => !['cardWay', 'day', 'dest', 'group', 'home', 'house', 'intro', 'lang', 'mapIs', 'mapTry', 'max', 'meteo', 'offAt', 'offline', 'pass', 'photo', 'photoSaid', 'post', 'renewed', 'season', 'shut', 'solid', 'track', 'voice'].includes(k)), []);
  assert.ok((all.match(/localStorage/g) || []).length <= 3, 'one wrapper only');
  for (const [f, s] of src) for (const line of s.split('\n')) if (/saved\.set\(|\bkeep\(\{|localStorage\.setItem|fetch\(|caches\.open|console\./.test(line)) assert.ok(!/S\.pos\b|S\.trail|trace\.lines|coords|latitude|longitude|\bp: \[/.test(line), `${f}: ${line.trim().slice(0, 120)}`);
});

test('every author in the history is the tool or the anonymous address of the platform', () => {
  let log;
  try { log = execFileSync('git', ['log', '--all', '--format=%ae%n%ce'], { cwd: root, encoding: 'utf8' }); } catch { return; }
  for (const a of new Set(log.split('\n').filter(Boolean))) assert.match(a, /^(noreply@anthropic\.com|noreply@github\.com|[\w+[\]-]+@users\.noreply\.github\.com)$/, 'private address in the history');
  const text = execFileSync('git', ['log', '--all', '--format=%B'], { cwd: root, encoding: 'utf8' }).replace(/Co-Authored-By: Claude <noreply@anthropic\.com>/g, '');
  assert.ok(!/[\w.+-]+@[\w-]+\.[a-z]{2,}|claude\.ai\/|session_\w{10,}/i.test(text), 'private text in a commit message');
});
