// This repository is public. These checks run with every test and stop anything private from getting in.
import test from 'node:test';
import assert from 'node:assert/strict';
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

test('the app talks to one other host only and never stores or sends a position', () => {
  const src = files.filter((f) => /^docs\/js\/.*\.js$/.test(f)).map((f) => [f, read(f)]), all = src.map(([, s]) => s).join('\n'), html = read('docs/index.html');
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
  assert.match(csp, /default-src 'none'/); assert.match(csp, /connect-src 'self' https:\/\/tourism\.opendatahub\.com;/); assert.match(csp, /form-action 'none'/);
  assert.ok(!/sendBeacon|XMLHttpRequest|WebSocket|EventSource|document\.cookie|indexedDB|sessionStorage|google-analytics|gtag|plausible|matomo|sentry/i.test(all));
  // everything kept on the phone: preferences and names of places chosen by hand, one wrapper, no other access to storage
  const keys = [...new Set([...all.matchAll(/saved\.set\('([\w-]+)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(keys.filter((k) => !['dest', 'home', 'intro', 'lang', 'mapTry', 'max', 'offline', 'pass', 'photo', 'shut', 'solid', 'voice'].includes(k)), []);
  assert.ok((all.match(/localStorage/g) || []).length <= 3, 'one wrapper only');
  for (const [f, s] of src) for (const line of s.split('\n')) if (/saved\.set\(|localStorage\.setItem|fetch\(|caches\.open|console\./.test(line)) assert.ok(!/S\.pos\b|coords|latitude|longitude/.test(line), `${f}: ${line.trim().slice(0, 120)}`);
});

test('every author in the history is the tool or the anonymous address of the platform', () => {
  let log;
  try { log = execFileSync('git', ['log', '--all', '--format=%ae%n%ce'], { cwd: root, encoding: 'utf8' }); } catch { return; }
  for (const a of new Set(log.split('\n').filter(Boolean))) assert.match(a, /^(noreply@anthropic\.com|noreply@github\.com|[\w+[\]-]+@users\.noreply\.github\.com)$/, 'private address in the history');
  const text = execFileSync('git', ['log', '--all', '--format=%B'], { cwd: root, encoding: 'utf8' }).replace(/Co-Authored-By: Claude <noreply@anthropic\.com>/g, '');
  assert.ok(!/[\w.+-]+@[\w-]+\.[a-z]{2,}|claude\.ai\/|session_\w{10,}/i.test(text), 'private text in a commit message');
});
