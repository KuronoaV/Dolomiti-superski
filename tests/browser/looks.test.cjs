// How it looks, measured on real pixels: signs without borders and with their glyph in the middle, and words that can be read on the glass.
const test = require('node:test'), assert = require('node:assert/strict'), { launch, relay, throughGlass } = require('./helpers.cjs');
const run = (name, opts, fn) => test(name, { timeout: 120000 }, async () => { const app = await launch(opts); try { await fn(app, app.page); assert.deepEqual(app.errors, []); } finally { await app.close(); } });

/** Contrast of every visible word with what is really behind it: a picture without the words, then the faintest twentieth of each line. */
async function measure(page) {
  const words = await page.evaluate(() => {
    const out = [], w = document.createTreeWalker(document.getElementById('ui'), NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const n = w.currentNode, s = n.textContent.trim(), el = n.parentElement; if (!s || !el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) || el.closest('[disabled], [hidden]')) continue;
      const range = document.createRange(); range.selectNodeContents(n); const cs = getComputedStyle(el), size = parseFloat(cs.fontSize); let opacity = 1; for (let e = el; e && e.id !== 'ui'; e = e.parentElement) opacity *= +getComputedStyle(e).opacity;
      let end = innerHeight, start = 0; for (let e = el; e && e.id !== 'ui'; e = e.parentElement) if (getComputedStyle(e).overflowY !== 'visible') { const b = e.getBoundingClientRect(); end = Math.min(end, b.bottom); start = Math.max(start, b.top); } // a line cut off by the edge of a list is not judged
      for (const r of range.getClientRects()) {
        const x = r.left + r.width / 2, y = r.top + r.height / 2; if (r.width < 3 || r.top < start || r.bottom > end || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
        const top = document.elementFromPoint(x, y); if (top && (top === el || el.contains(top) || top.contains(el))) out.push({ s: s.slice(0, 40), color: cs.color, opacity, large: size >= 24 || (size >= 18.66 && +cs.fontWeight >= 700), x: r.left, y: r.top, w: r.width, h: r.height });
      }
    }
    return out;
  });
  await page.addStyleTag({ content: '#ui, #ui * { color: transparent !important; text-shadow: none !important; -webkit-text-fill-color: transparent !important; } #ui svg { opacity: 0 !important; } * { animation: none !important; transition: none !important; }' }).then((h) => h.evaluate((e) => { e.id = 'nowords'; }));
  await page.waitForTimeout(300); const png = (await page.screenshot()).toString('base64');
  return page.evaluate(async ([png, words]) => {
    document.getElementById('nowords').remove(); const im = new Image(); im.src = `data:image/png;base64,${png}`; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); const k = im.width / innerWidth;
    const lin = (v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, L = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b), ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    return words.map((w) => {
      const x = Math.max(0, Math.round(w.x * k)), y = Math.max(0, Math.round(w.y * k)), d = g.getImageData(x, y, Math.max(1, Math.min(c.width - x, Math.round(w.w * k))), Math.max(1, Math.min(c.height - y, Math.round(w.h * k)))).data;
      const m = w.color.match(/[\d.]+/g).map(Number), a = (m[3] ?? 1) * w.opacity, all = [];
      for (let i = 0; i < d.length; i += 4) { const p = [d[i], d[i + 1], d[i + 2]]; all.push(ratio(L(...p.map((v, j) => m[j] * a + v * (1 - a))), L(...p))); }
      all.sort((p, q) => p - q); return { s: w.s, ratio: all[Math.floor(all.length * 0.05)], need: w.large ? 3 : 4.5 };
    });
  }, [png, words]);
}

run('signs: no border, and the glyph in the middle', {}, async (app, p) => {
  await app.open();
  const found = await p.evaluate(async () => {
    const { iconUrl } = await import(new URL('js/style.js', document.baseURI).href), names = ['hut', 'food', 'star', 'bar', 'bivouac', 'toilets', 'medical', 'rescue', 'tickets', 'pharmacy', 'aed', ...['gondola', 'cable_car', 'chair_lift', 'platter', 'magic_carpet', 'funicular'].map((x) => `lift-${x}`)], out = {};
    for (const n of names) {
      const im = new Image(); im.src = iconUrl(n); await im.decode(); const c = document.createElement('canvas'), W = c.width = c.height = im.width, k = W / 28, g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, W, W).data;
      const at = (x, y) => { const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]]; }, bg = at(Math.round(14 * k), Math.round(4 * k)), ink = n === 'star' ? [63, 35, 0] : [255, 255, 255], off = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); let l = W, t = W, r = 0, b = 0, rim = 0;
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const q = at(x, y); if (q[3] < 250) continue; if (off(q, bg) > off(ink, bg) / 2) { l = Math.min(l, x); t = Math.min(t, y); r = Math.max(r, x + 1); b = Math.max(b, y + 1); } }
      for (let i = 0; i < 360; i += 3) { let far = null; for (let s = 13.9; s > 8; s -= 0.1) { const q = at(Math.round((14 + s * Math.cos(i * Math.PI / 180)) * k), Math.round((14 + s * Math.sin(i * Math.PI / 180)) * k)); if (q[3] >= 254) { far = q; break; } } if (far && off(far, bg) > 40) rim++; }
      out[n] = { x: (l + r) / 2 / k - 14, y: (t + b) / 2 / k - 14, rim, wide: (r - l) / k };
    }
    return out;
  });
  for (const [n, o] of Object.entries(found)) { assert.ok(Math.abs(o.x) <= 0.3 && Math.abs(o.y) <= 0.3, `${n} is off the middle by ${o.x.toFixed(2)}, ${o.y.toFixed(2)} of 28`); assert.ok(o.wide > 8, `${n} has a glyph`); assert.equal(o.rim, 0, `${n} has a border`); }
});

// Safari's engine leaves every backdrop filter out of the pictures it takes for a test (the same values on Linux and on a Mac with its own graphics). There the words are measured on solid panes, and the glass on the screen of a simulated iPhone: tests/iphone.
const GLASS = process.env.BROWSER !== 'webkit';
if (GLASS) run('the glass is frosted: a fine pattern behind it cannot be made out', {}, async (app, p) => {
  await app.open(); const { bare, ...glass } = await throughGlass(p); assert.ok(bare > 200, `the pattern itself: ${bare}`);
  for (const [kind, seen] of Object.entries(glass)) assert.ok(seen <= 12, `${kind}: the pattern shows through (${JSON.stringify(glass)})`);
});

const LOOKS = [['on glass, map, Italian', 'it-IT', {}], ['on glass, satellite, English', 'en-GB', { photo: true }], ['with less transparency, map, English', 'en-GB', { solid: true }], ['with less transparency, satellite, Italian', 'it-IT', { solid: true, photo: true }]];
for (const [name, locale, prefs] of LOOKS.filter(([, , o]) => (GLASS ? !(o.solid && o.photo) : o.solid))) run(`every word can be read: ${name}`, { at: '2026-12-28T14:20:00Z', here: { lon: 11.8738, lat: 46.4983 }, locale, relay: relay(), prefs: { intro: 1, ...prefs } }, async (app, p) => {
  const faint = [], look = async (page) => { await p.waitForTimeout(500); await app.calm(); let all = await measure(p); assert.ok(all.length > (page === 'rename' ? 1 : 5), page);
    if (all.some((w) => w.ratio < w.need)) { await p.waitForTimeout(2000); await app.calm(); all = await measure(p); } // a slow computer may still be drawing the page: what is really faint is faint again
    for (const w of all) if (w.ratio < w.need) faint.push(`${page}: "${w.s}" ${w.ratio.toFixed(2)}`); };
  await app.open(); await look('map'); await app.home('Selva'); await p.click('#btnGps'); await p.waitForSelector('#notes .note'); await p.waitForTimeout(1500); await look('late warning');
  await p.click('#btnTrack'); await p.waitForSelector('#trkStop'); await look('tracker'); await p.click('#trkStop'); await look('my day'); await p.click('#btnClose');
  await p.click('#btnFriends'); await look('friends'); await p.fill('#myName', 'Anna'); await p.click('#newGroup'); await p.waitForSelector('#manage'); await look('group');
  await p.evaluate(() => { const g = JSON.parse(localStorage.getItem('ski.group')); g.crew = { ['a'.repeat(64)]: { n: 'Bruno', t: Math.floor(Date.now() / 1000) } }; localStorage.setItem('ski.group', JSON.stringify(g)); });
  await p.click('#manage'); await look('manage'); await p.click('#editTitle'); await look('rename'); await p.click('#btnBack'); await p.click('[data-member=Bruno]'); await look('sure'); await p.click('#btnBack'); await p.click('#btnBack'); await p.click('#shareOn'); await p.click('#btnClose');
  for (const [tab, page] of [['#tabRoute', 'directions'], ['#tabSr', 'Sellaronda'], ['#tabEat', 'eat'], ['#tabLifts', 'lifts'], ['#tabSos', 'SOS'], ['#btnMenu', 'menu']]) { await p.click(tab); await look(page); if (page === 'eat') { await p.click('#eatList button'); await look('place to eat'); } await p.click('#btnClose'); }
  await app.plan('Selva', 'Corvara', async () => { await p.locator('#day').selectOption({ index: await p.locator('#day option').count() - 1 }); await p.fill('#time', '10:00'); }); await look('route'); assert.deepEqual(faint, []);
});
