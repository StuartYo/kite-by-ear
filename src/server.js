// Kite by Ear - tiny local web server. Binds to 127.0.0.1 only.
//
//   node src/server.js --demo     simulated signal, opens in any browser, no key needed
//   (Electron starts it in live mode; see electron/main.js)
//
// In live mode the SmartSpectra key is read from the SMARTSPECTRA_API_KEY
// environment variable and handed out once, only to a request carrying the
// per-launch token that Electron put in its own window's URL.

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const ROUTES = [
  ['/assets/', path.join(ROOT, 'public')],
  ['/core/', path.join(ROOT, 'src', 'core')],
];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
};

function startServer(opts) {
  const o = Object.assign({ mode: 'demo', port: Number(process.env.KITE_PORT) || 4860 }, opts || {});
  const token = crypto.randomBytes(16).toString('hex');
  let keyHandedOut = false;

  function send(res, code, type, body, extra) {
    res.writeHead(code, Object.assign({
      'Content-Type': type,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-cache',
    }, extra || {}));
    res.end(body);
  }

  function file(res, abs) {
    fs.readFile(abs, (err, buf) => {
      if (err) return send(res, 404, 'text/plain', 'Not found');
      send(res, 200, TYPES[path.extname(abs)] || 'application/octet-stream', buf);
    });
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const p = decodeURIComponent(url.pathname);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'text/plain', 'Method not allowed');

    if (p === '/' || p === '/index.html') return file(res, path.join(ROOT, 'public', 'index.html'));
    if (p === '/config.json') return send(res, 200, TYPES['.json'], JSON.stringify({ mode: o.mode }));
    if (p === '/live.bundle.js') {
      if (o.mode !== 'live') return send(res, 200, TYPES['.js'], '// demo mode: the live SmartSpectra adapter is not loaded\n');
      return file(res, path.join(ROOT, 'build', 'live.bundle.js'));
    }
    if (p === '/api/key') {
      const ok = o.mode === 'live' && !keyHandedOut && req.headers['x-kite-token'] === token;
      if (!ok) return send(res, 403, 'text/plain', 'No');
      keyHandedOut = true;
      return send(res, 200, TYPES['.json'], JSON.stringify({ key: process.env.SMARTSPECTRA_API_KEY || '' }), { 'Cache-Control': 'no-store' });
    }
    for (const [prefix, dir] of ROUTES) {
      if (p.startsWith(prefix)) {
        const abs = path.normalize(path.join(dir, p.slice(prefix.length)));
        if (!abs.startsWith(dir + path.sep)) return send(res, 403, 'text/plain', 'No');
        return file(res, abs);
      }
    }
    send(res, 404, 'text/plain', 'Not found');
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.port, '127.0.0.1', () => resolve({ server, token, port: o.port, url: `http://127.0.0.1:${o.port}` }));
  });
}

module.exports = { startServer };

if (require.main === module) {
  const demo = process.argv.includes('--demo');
  if (!demo) {
    console.log('Live mode needs the camera bridge in Electron: run `npm start`. For the simulated demo: `npm run demo`.');
    process.exit(1);
  }
  startServer({ mode: 'demo' }).then((s) => {
    console.log(`Kite by Ear demo (SIMULATED SIGNAL, no camera): ${s.url}/`);
  }).catch((e) => {
    console.error(e.code === 'EADDRINUSE' ? 'Port 4860 is in use. Close the other copy or set KITE_PORT.' : e);
    process.exit(1);
  });
}
