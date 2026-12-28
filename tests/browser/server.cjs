// A small static server that behaves like GitHub Pages: the app lives under a folder, unknown files are 404.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '../../docs'), BASE = '/Dolomiti-superski/';
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.md': 'text/markdown' };

/** Starts the server; `state.down = true` makes it unreachable, like a dead mobile network. extra(req, res, url) may answer a request first. */
exports.serve = (port = 0, extra = null) => new Promise((ok) => {
  const state = { down: false, hits: [] };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (extra && extra(req, res, u)) return;
    if (state.down) { req.socket.destroy(); return; }
    state.hits.push(u.pathname);
    if (!u.pathname.startsWith(BASE)) { res.writeHead(404); res.end(); return; }
    let f = path.join(ROOT, decodeURIComponent(u.pathname.slice(BASE.length)) || 'index.html');
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600' });
    fs.createReadStream(f).pipe(res);
  }).listen(port, '127.0.0.1', () => ok({ url: `http://localhost:${server.address().port}${BASE}`, state, close: () => { server.closeAllConnections?.(); server.close(); } }));
});
