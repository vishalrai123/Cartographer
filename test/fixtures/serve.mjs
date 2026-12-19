import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json' };
const ROUTES = { '/': 'index.html', '/pricing': 'pricing.html', '/about': 'about.html' };
const HOLDINGS = [{ symbol: 'AAA', pnl: 120 }, { symbol: 'BBB', pnl: -40 }, { symbol: 'CCC', pnl: 75 }];

export async function startServer(dir, { port = 0, failApi = false } = {}) {
  const base = path.resolve(dir);
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    requests.push({ method: req.method, path: u.pathname });
    const head = { 'cache-control': 'no-store' };
    if (u.pathname.startsWith('/api/')) {
      if (!failApi && u.pathname === '/api/lazy') await new Promise((r) => setTimeout(r, 600));
      const cookie = u.pathname.startsWith('/api/holdings') ? { 'set-cookie': 'sid=secret123; Path=/' } : {};
      res.writeHead(failApi ? 500 : 200, { ...head, ...cookie, 'content-type': 'application/json' });
      return res.end(JSON.stringify(failApi ? { error: 'down' } : u.pathname.startsWith('/api/holdings') ? HOLDINGS : { ok: true }));
    }
    let rel;
    try { rel = ROUTES[u.pathname] ?? decodeURIComponent(u.pathname).replace(/^\/+/, ''); } catch { res.writeHead(400, head); return res.end(); }
    const file = path.resolve(base, rel);
    if (!file.startsWith(base + path.sep)) { res.writeHead(403, head); return res.end(); }
    try {
      const body = await fs.readFile(file);
      res.writeHead(200, { ...head, 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404, head);
      res.end('not found');
    }
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  const p = server.address().port;
  return {
    url: `http://127.0.0.1:${p}`, port: p, requests,
    close: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }),
  };
}
