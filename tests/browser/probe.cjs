// Temporary: what Safari's engine does after a script was cut off.
const { launch } = require('./helpers.cjs');
(async () => {
  for (const how of ['reload', 'hash', 'offline']) {
    let cut = true; const log = [], t0 = Date.now(), say = (x) => log.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${x}`);
    const app = await launch({ extra: (req, res, u) => { if (/voice|app\.js|index|\/$/.test(u.pathname)) say(`server ${u.pathname} ${cut && u.pathname.endsWith('/voice.js') ? 'CUT' : 'served'}`); if (!cut || !u.pathname.endsWith('/js/voice.js')) return false; req.socket.destroy(); return true; } }), p = app.page;
    p.on('requestfailed', (r) => say(`failed ${r.url().split('/').pop()} ${r.failure()?.errorText}`)); p.on('framenavigated', () => say('navigated')); p.on('console', (m) => say(`console ${m.text().slice(0, 200)}`)); p.on('pageerror', (e) => say(`error ${e.message}`)); p.on('requestfinished', (r) => { if (/voice|app\.js/.test(r.url())) say(`finished ${r.url().split('/').pop()}`); });
    await p.goto(app.srv.url + (how === 'hash' ? '#x' : '')); await p.waitForTimeout(13500); say(`link visible ${await p.isVisible('#boot a')}`); cut = false; say(`-- ${how}`);
    if (how === 'offline') { cut = true; await p.click('#boot a'); await p.waitForTimeout(16000); say(`again visible ${await p.isVisible('#boot a')}`); cut = false; await p.click('#boot a'); } else if (how === 'reload' || how === 'hash') await p.click('#boot a'); else if (how === 'link') await p.evaluate(() => { location.href = './?x'; }); else if (how === 'goto') await p.goto(app.srv.url); else if (how === 'query') { say(`import ${await p.evaluate(() => import(new URL('js/voice.js', document.baseURI).href).then(() => 'ok', (e) => String(e)))}`); say(`import2 ${await p.evaluate(() => import(new URL('js/voice.js?again', document.baseURI).href).then(() => 'ok', (e) => String(e)))}`); } else { await p.evaluate(() => fetch('js/voice.js', { cache: 'reload' }).then((r) => r.text())); await p.evaluate(() => location.reload()); }
    const ok = await p.waitForSelector('#introOk', { timeout: 12000 }).then(() => true, () => false); say(`started ${ok}, boot ${await p.locator('#boot').count()}`); console.log(`== ${how}\n${log.join('\n')}`); await app.close();
  }
  process.exit(0);
})();
