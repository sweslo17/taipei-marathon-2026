#!/usr/bin/env node
// Tiny static file server for the project root. No dependencies.
//   node scripts/serve.mjs [--port 8080] [--host 127.0.0.1] [--root <folder>]
// Without --root it serves the project: open /sim/index.html (3D page from source) or /dist/index.html.
// With --root dist it serves exactly what GitHub Pages will serve: open /index.html and /sim/index.html.
// The 3D page needs a server: it fetches its data and loads MapLibre, which file:// blocks.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createArgs } from './lib/args.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

/** Map a URL path to a file under root, or null if it escapes root. */
export function resolveRequestPath(urlPath, root = ROOT) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath.split('?')[0].split('#')[0]);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const file = path.resolve(root, `.${path.posix.normalize(`/${decoded}`)}`);
  return file === root || file.startsWith(root + path.sep) ? file : null;
}

async function pickFile(file) {
  let s = await stat(file);
  if (s.isDirectory()) {
    file = path.join(file, 'index.html');
    s = await stat(file);
  }
  return { file, size: s.size };
}

/** Start the server. Resolves with { server, url, port }. port 0 picks a free port. */
export function startServer({ port = 8080, host = '127.0.0.1', root = ROOT } = {}) {
  const server = createServer(async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const target = resolveRequestPath(req.url ?? '/', root);
    if (!target) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    try {
      const { file, size } = await pickFile(target);
      const body = req.method === 'HEAD' ? null : await readFile(file);
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
        'Content-Length': size,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(body);
    } catch {
      // Like GitHub Pages: a missing path gets the site's own 404.html (status 404) when the root has one.
      const page = await readFile(path.join(root, '404.html')).catch(() => null);
      if (page && req.method === 'GET') res.writeHead(404, { 'Content-Type': MIME['.html'] }).end(page);
      else res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      resolve({ server, port: addr.port, url: `http://${host}:${addr.port}/` });
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = createArgs();
  const port = args.number('port', Number(process.env.PORT ?? 8080));
  const host = args.get('host', '127.0.0.1');
  const root = path.resolve(args.get('root', ROOT));
  startServer({ port, host, root })
    .then(({ url }) => {
      console.log(`Serving ${root}`);
      if (root === ROOT) {
        console.log(`3D page (source):  ${url}sim/index.html`);
        console.log(`Info page (built): ${url}dist/index.html`);
      } else {
        console.log(`Info page:  ${url}index.html`);
        console.log(`3D page:    ${url}sim/index.html`);
      }
    })
    .catch((e) => {
      console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Try --port ${port + 1}.` : e.message);
      process.exit(1);
    });
}
