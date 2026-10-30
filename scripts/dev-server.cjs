const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const port = Number(process.env.PORT || 5173);
const clients = new Set();
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.stl': 'model/stl' };
const reload = `<script>const source = new EventSource('/__reload'); source.onmessage = () => location.reload();</script>`;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/__reload') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.write(': connected\n\n'); clients.add(res); req.on('close', () => clients.delete(res)); return;
  }
  let pathname; try { pathname = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end(); return; }
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep) || file.split(path.sep).includes('.git') || file.split(path.sep).includes('node_modules')) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end('Not found'); return; }
    const ext = path.extname(file).toLowerCase(); res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(ext === '.html' ? data.toString('utf8').replace('</body>', reload + '</body>') : data);
  });
});
let timer;
fs.watch(root, { recursive: true }, (event, filename) => {
  if (!filename || !/\.(html|css|js)$/i.test(filename) || /(^|[\\/])(node_modules|\.git|__pycache__)([\\/]|$)/.test(filename)) return;
  clearTimeout(timer); timer = setTimeout(() => { for (const client of clients) client.write('data: reload\n\n'); }, 100);
});
let currentPort = port;
server.on('error', error => { if (error.code === 'EADDRINUSE' && !process.env.PORT && currentPort < port + 20) server.listen(++currentPort, '127.0.0.1'); else { console.error(error.message); process.exitCode = 1; } });
server.listen(currentPort, '127.0.0.1', () => console.log(`stl2svg: http://127.0.0.1:${currentPort}`));
