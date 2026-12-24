// Zero-dependency static server: npm start, then open http://localhost:8080
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { join, normalize, extname, sep } from 'node:path'; import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url)), port = +(process.env.PORT || 8080), T = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
createServer(async (q, r) => {
  try { const p = normalize(join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname))); if (p !== root && !p.startsWith(root.endsWith(sep) ? root : root + sep)) throw 0; const f = p.endsWith(sep) ? join(p, 'index.html') : p; const b = await readFile(f); r.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log('Glass Jaw on http://localhost:' + port));
