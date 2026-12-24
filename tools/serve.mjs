// Tiny static server for local work: node tools/serve.mjs [port], and the windows in which the other tools look at the page
import http from 'node:http'; import { createReadStream, statSync } from 'node:fs'; import { join, extname, normalize, dirname } from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain', '.md': 'text/markdown; charset=utf-8' };
export const SIZES = { desktop: [1440, 900], laptop: [1280, 720], short: [1185, 640], low: [1366, 600], wide: [1920, 1080], tablet: [1024, 768], high: [1024, 1366], half: [960, 950], pane: [720, 900], phone: [390, 844], se: [375, 553], small: [360, 640], tiny: [320, 568], side: [844, 390] };
export function serve(port = 0) {
  const s = http.createServer((q, r) => { let p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^([/\\])+/, ''); if (!p || p.endsWith('/')) p += 'index.html'; const f = join(ROOT, p); try { if (!f.startsWith(ROOT) || !statSync(f).isFile()) throw 0; r.writeHead(200, { 'content-type': TYPE[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); createReadStream(f).pipe(r); } catch { r.writeHead(404); r.end('not found'); } });
  return new Promise(ok => s.listen(port, '127.0.0.1', () => ok({ port: s.address().port, close: () => s.close() })));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) serve(+process.argv[2] || 8000).then(s => console.log(`http://127.0.0.1:${s.port}/  (single chapters: /dev.html?ch=pyramid)`));
