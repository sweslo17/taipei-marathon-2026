import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveRequestPath, startServer } from '../scripts/serve.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('resolveRequestPath: maps URL paths into the root and strips query and hash', () => {
  assert.equal(resolveRequestPath('/sim/index.html?x=1#a', root), path.join(root, 'sim', 'index.html'));
  assert.equal(resolveRequestPath('/', root), root);
});

test('resolveRequestPath: refuses paths outside the root', () => {
  for (const bad of ['/../etc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '/sim/../../x', '/a%00b', '/%E0%A4%A']) {
    const hit = resolveRequestPath(bad, root);
    assert.ok(hit === null || hit === root || hit.startsWith(root + path.sep), `${bad} -> ${hit}`);
  }
  assert.equal(resolveRequestPath('/a%00b', root), null);
  assert.equal(resolveRequestPath('/%E0%A4%A', root), null);
});

test('server: serves the page and the data over HTTP, 404 for a missing file, no write methods', async () => {
  const { server, url } = await startServer({ port: 0 });
  try {
    const page = await fetch(`${url}sim/index.html`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    const route = await fetch(`${url}data/route.geojson`);
    assert.equal(route.status, 200);
    assert.equal((await route.json()).type, 'FeatureCollection');
    assert.equal((await fetch(`${url}no-such-file.txt`)).status, 404);
    assert.equal((await fetch(`${url}sim/index.html`, { method: 'POST' })).status, 405);
    const js = await fetch(`${url}sim/main.js`);
    assert.match(js.headers.get('content-type'), /javascript/);
  } finally {
    server.close();
  }
});

test('server: with --root, serves that folder as the site root and answers a missing path with its 404.html', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const os = await import('node:os');
  const dir = mkdtempSync(path.join(os.tmpdir(), 'serve-root-'));
  try {
    mkdirSync(path.join(dir, 'sim'));
    writeFileSync(path.join(dir, 'index.html'), '<p>home</p>');
    writeFileSync(path.join(dir, 'sim', 'index.html'), '<p>sim</p>');
    writeFileSync(path.join(dir, '404.html'), '<p>lost</p>');
    const { server, url } = await startServer({ port: 0, root: dir });
    try {
      assert.equal(await (await fetch(url)).text(), '<p>home</p>');
      assert.equal(await (await fetch(`${url}sim/`)).text(), '<p>sim</p>');
      const missing = await fetch(`${url}nope/deeper`);
      assert.equal(missing.status, 404);
      assert.equal(await missing.text(), '<p>lost</p>');
    } finally {
      server.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
