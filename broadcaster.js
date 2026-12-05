// Local live-gameplay relay for the arras.io+ stream overlay.
// Run: node broadcaster.js   then add OBS browser source: http://127.0.0.1:8790/
// The in-game userscript pushes state to ws://127.0.0.1:8790/?role=ingest;
// overlay pages connect as ?role=overlay and receive live updates.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT ? Number(process.env.PORT) : 8790;
let latest = null;
const overlays = new Set();

const server = http.createServer((req, res) => {
  const u = (req.url || '/').split('?')[0];
  if (u === '/' || u === '/overlay' || u === '/overlay.html') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(fs.readFileSync(path.join(__dirname, 'overlay.html')));
  } else if (u === '/state') {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(latest || {}));
  } else {
    res.statusCode = 404; res.end('not found');
  }
});

const wss = new WebSocketServer({ server });
wss.on('connection', (ws, req) => {
  const role = new URL(req.url, 'http://local').searchParams.get('role') || 'overlay';
  if (role === 'ingest') {
    ws.on('message', (d) => {
      try { latest = JSON.parse(d); } catch { return; }
      latest.ts = Date.now();
      const msg = JSON.stringify(latest);
      for (const o of overlays) if (o.readyState === 1) o.send(msg);
    });
  } else {
    overlays.add(ws);
    if (latest) ws.send(JSON.stringify(latest));
    ws.on('close', () => overlays.delete(ws));
    ws.on('error', () => overlays.delete(ws));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('broadcaster listening on http://127.0.0.1:' + PORT + '/');
  console.log('OBS browser source URL: http://127.0.0.1:' + PORT + '/  (add ?bg=transparent for clear background)');
});
