import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { bundle } from '../scripts/bundle.mjs';
import { build, runtimeDataFiles } from '../scripts/build.mjs';
import { RACE_FILES, filesFor } from '../sim/config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Write a fixture project { 'a.js': 'code', ... } into a temp dir and return its path. */
function fixture(files) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bundle-test-'));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), text);
  }
  return dir;
}
/** Bundle a fixture and run the result in a fresh context. The entry stores its result on globalThis.out. */
function run(files, entry = 'main.js') {
  const dir = fixture(files);
  try {
    const code = bundle(path.join(dir, entry), { rootDir: dir });
    const ctx = { out: undefined };
    vm.runInNewContext(code, ctx);
    return JSON.parse(JSON.stringify(ctx.out ?? null)); // plain data: the context has its own Array and Object
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const bundleOf = (files, entry = 'main.js') => {
  const dir = fixture(files);
  try {
    return bundle(path.join(dir, entry), { rootDir: dir });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test('bundler: named, default, namespace and aliased imports, and the export forms', () => {
  const out = run({
    'main.js': `import def, { one, two as deux } from './lib.js';
import * as ns from './lib.js';
import Klass from './klass.js';
globalThis.out = [def(), one, deux, ns.one, ns.fn(2), new Klass().v, ns.late];`,
    'lib.js': `export const one = 1;
const two = 2;
export function fn(x) { return x * 10; }
export { two };
export let late = 'L';
export default function () { return 'D'; }`,
    'klass.js': `export default class K { get v() { return 'K'; } }`,
  });
  assert.deepEqual(out, ['D', 1, 2, 1, 20, 'K', 'L']);
});

test('bundler: a bare import runs the module once, shared modules are evaluated once', () => {
  const out = run({
    'main.js': `import './side.js';
import { a } from './a.js';
import { b } from './b.js';
globalThis.out = [globalThis.count, a, b];`,
    'side.js': `globalThis.count = (globalThis.count ?? 0) + 1;`,
    'a.js': `import { shared } from './shared.js';\nexport const a = shared.n += 1;`,
    'b.js': `import { shared } from './shared.js';\nexport const b = shared.n += 1;`,
    'shared.js': `import './side.js';\nexport const shared = { n: 0 };`,
  });
  assert.deepEqual(out, [1, 1, 2]);
});

test('bundler: JSON imports, with < escaped so the inlined text is safe in HTML', () => {
  const files = {
    'main.js': `import data from './d.json' with { type: 'json' };
globalThis.out = data;`,
    'd.json': JSON.stringify({ a: [1, 2], s: '</script><!-- x', u: 'line sep' }),
  };
  assert.deepEqual(run(files), { a: [1, 2], s: '</script><!-- x', u: 'line sep' });
  const code = bundleOf(files);
  assert.doesNotMatch(code, /<\/script|<!--/);
  assert.ok(!code.includes(' '));
});

test('bundler: import(variable) stays only when runtimeImport is set, a literal import() always throws', () => {
  const files = { 'main.js': `const U = 'https://example.test/x.js'; globalThis.out = typeof import(U).then;` };
  assert.throws(() => bundleOf(files), /Dynamic import/);
  const dir = fixture(files);
  try {
    assert.match(bundle(path.join(dir, 'main.js'), { rootDir: dir, runtimeImport: true }), /import\(U\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const literal = fixture({ 'main.js': `import('./a.js');`, 'a.js': '' });
  try {
    assert.throws(() => bundle(path.join(literal, 'main.js'), { rootDir: literal, runtimeImport: true }), /Dynamic import/);
  } finally {
    rmSync(literal, { recursive: true, force: true });
  }
});

test('bundler: import cycle, bare specifier, import.meta, dynamic import and re-export all throw', () => {
  assert.throws(() => bundleOf({ 'main.js': `import './a.js';`, 'a.js': `import './b.js';`, 'b.js': `import './a.js';` }), /cycle/i);
  assert.throws(() => bundleOf({ 'main.js': `import fs from 'node:fs'; globalThis.out = fs;` }), /./);
  assert.throws(() => bundleOf({ 'main.js': `globalThis.out = import.meta.url;` }), /import\.meta/);
  assert.throws(() => bundleOf({ 'main.js': `import('./a.js');`, 'a.js': '' }), /Dynamic import/);
  assert.throws(() => bundleOf({ 'main.js': `export { x } from './a.js';`, 'a.js': 'export const x = 1;' }), /Unsupported export/);
  assert.throws(() => bundleOf({ 'main.js': `import './missing.js';` }), /./);
});

/** Build the whole site into a fresh temp folder; the callback gets the build result. */
function withSite(fn) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'taipei-site-'));
  const outDir = path.join(dir, 'dist');
  try {
    return fn({ outDir, ...build({ root: ROOT, outDir }) });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const textFiles = (files) => files.filter((f) => /\.(html|js|css)$/.test(f));

test('build: the info page is one self-contained file that runs without network', () => {
  withSite(({ outDir, infoHtml }) => {
    const html = readFileSync(path.join(outDir, 'index.html'), 'utf8');
    assert.equal(html, infoHtml);
    // Nothing left to load: no module scripts, no import or export statements, no external references.
    assert.doesNotMatch(html, /<script[^>]*\ssrc=/i);
    assert.doesNotMatch(html, /type="module"/);
    assert.doesNotMatch(html, /<link[^>]*rel="stylesheet"/i);
    assert.doesNotMatch(html, /^\s*(import|export)\s/m);
    assert.doesNotMatch(html, /\b(?:src)\s*=\s*["']?(?:https?:)?\/\//i);
    assert.doesNotMatch(html, /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|@import|url\(\s*["']?https?:/);
    assert.doesNotMatch(html, /data-inline/);
    assert.ok(html.includes('<style>') && html.includes('id="app"') && html.includes('id="band-view"'));
    // The inlined script is valid and runs outside a browser (boot is guarded by typeof document).
    const scripts = [...html.matchAll(/<script>\n([\s\S]*?)\n<\/script>/g)].map((m) => m[1]);
    assert.equal(scripts.length, 1);
    vm.runInNewContext(scripts[0], {});
  });
});

const inArticles = (f) => f.startsWith('articles/');

test('build: the site folder holds the two pages, their assets and the data, and the article files', () => {
  withSite(({ files }) => {
    assert.deepEqual(files.filter((f) => !inArticles(f)), ['.nojekyll', '404.html', 'data/cheer-spots.json', 'data/half/cheer-spots.json', 'data/half/landmarks.json', 'data/half/route.geojson', 'data/landmarks.json', 'data/route.geojson', 'index.html', 'sim/index.html', 'sim/sim.css', 'sim/sim.js']);
    for (const f of files.filter((x) => !inArticles(x))) {
      const top = f.split('/')[0];
      assert.ok(!['docs', 'out', 'research', 'tests', 'scripts', 'src', 'node_modules'].includes(top), `${f} must not be published`);
    }
  });
});

/** The PNG files under a folder, as paths relative to it. */
const pngsUnder = (dir) =>
  readdirSync(dir, { recursive: true }).map((f) => f.split(path.sep).join('/')).filter((f) => f.endsWith('.png')).sort();

test('build: under articles/ only the paste pages, the update pages and the PNG images go out, never drafts, SVG or tools', () => {
  withSite(({ files, outDir }) => {
    const mine = files.filter(inArticles).map((f) => f.slice('articles/'.length));
    const pages = mine.filter((f) => !f.startsWith('images/'));
    for (const f of pages) assert.match(f, /^((\d\d|index)|updates\/[\w-]+)\.html$/, `${f} is a paste page or an update page`);
    const images = mine.filter((f) => f.startsWith('images/')).map((f) => f.slice('images/'.length));
    assert.deepEqual(images, pngsUnder(path.join(ROOT, 'articles', 'images')));
    for (const f of mine) assert.doesNotMatch(f, /\.(md|svg|mjs|json)$|^tools\/|^tables-src\//);
    for (const f of pages) {
      const html = readFileSync(path.join(outDir, 'articles', f), 'utf8');
      assert.match(html, /<meta name="robots" content="noindex">/);
    }
  });
});

test('build: no URL in the output starts at the site root, so the site works under a sub-path', () => {
  withSite(({ outDir, files }) => {
    for (const f of textFiles(files)) {
      const text = readFileSync(path.join(outDir, f), 'utf8');
      assert.doesNotMatch(text, /\b(?:href|src|action|poster|data)\s*=\s*["']\/(?!\/)/i, `${f}: attribute URL starting with /`);
      assert.doesNotMatch(text, /\b(?:href|src)\s*=\s*["']\/\//i, `${f}: protocol-relative URL`);
      assert.doesNotMatch(text, /\burl\(\s*["']?\/(?!\/)/i, `${f}: css url(/...)`);
      assert.doesNotMatch(text, /\b(?:fetch|import)\s*\(\s*["'`]\/(?!\/)/, `${f}: fetch or import of /...`);
      assert.doesNotMatch(text, /(?:route|landmarks|cheer):\s*["']\//, `${f}: data URL starting with /`);
    }
  });
});

test('build: the 3D page is a classic script plus css, all relative, and its run-time data resolves inside the folder', () => {
  withSite(({ outDir, files, simHtml }) => {
    assert.equal(readFileSync(path.join(outDir, 'sim/index.html'), 'utf8'), simHtml);
    assert.doesNotMatch(simHtml, /type="module"|data-copy|data-bundle|<!--/);
    const css = /<link rel="stylesheet" href="\.\/(sim\.css)\?v=([0-9a-f]{8})">/.exec(simHtml);
    const js = /<script src="\.\/(sim\.js)\?v=([0-9a-f]{8})"><\/script>/.exec(simHtml);
    assert.ok(css && js, 'stylesheet and script tags with a content hash');
    const code = readFileSync(path.join(outDir, 'sim/sim.js'), 'utf8');
    assert.doesNotMatch(code, /^\s*(import|export)\s/m);
    assert.doesNotMatch(code, /import\.meta/);
    new vm.Script(code); // parses as a classic script (no module syntax)
    // The only dynamic import left is the MapLibre CDN load, by variable.
    assert.deepEqual([...code.matchAll(/\bimport\s*\(([^)]*)\)/g)].map((m) => m[1]), ['MAPLIBRE_JS']);
    // Each URL the page fetches, for each race, resolves from sim/index.html to a file in the folder.
    for (const [race, set] of Object.entries(RACE_FILES)) {
      for (const [name, url] of Object.entries(set)) {
        assert.ok(!url.startsWith('/') && !/^[a-z]+:/.test(url), `${race} ${name}: ${url}`);
        assert.ok(code.includes(`'${url}'`), `${race} ${name}: the bundle holds ${url}`);
        assert.ok(files.includes(path.posix.normalize(path.posix.join('sim', url))), `${race} ${name} -> ${url}`);
      }
    }
    // The info page links to the 3D page with a relative path. (The links back are built at run time from src/site.js.)
    const info = readFileSync(path.join(outDir, 'index.html'), 'utf8');
    assert.ok(info.includes('sim/index.html'), 'the info page links to the 3D page');
  });
});

test('build: 404.html links back home, relative at first', () => {
  withSite(({ outDir }) => {
    const html = readFileSync(path.join(outDir, '404.html'), 'utf8');
    assert.match(html, /<a id="home" href="\.\/">/);
    assert.match(html, /<meta name="robots" content="noindex">/);
  });
});

test('build: a second build replaces the first, a folder that is not build output is refused', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'taipei-clean-'));
  try {
    const outDir = path.join(dir, 'dist');
    build({ root: ROOT, outDir });
    writeFileSync(path.join(outDir, 'sim', 'stale.js'), 'old');
    const again = build({ root: ROOT, outDir });
    assert.ok(!existsSync(path.join(outDir, 'sim', 'stale.js')), 'a stale file is removed');
    assert.equal(again.files.filter((f) => !inArticles(f)).length, 12);
    const other = path.join(dir, 'mine');
    mkdirSync(other);
    writeFileSync(path.join(other, 'notes.txt'), 'keep me');
    assert.throws(() => build({ root: ROOT, outDir: other }), /did not make/);
    assert.equal(readFileSync(path.join(other, 'notes.txt'), 'utf8'), 'keep me');
    assert.throws(() => build({ root: ROOT, outDir: '.' }), /Refusing/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('build: the bundled page code renders every block and the band view into HTML', () => {
  const entry = `import { blocks } from './views/page/index.js';
import { render as renderBand } from './views/wristband/wristband.js';
import { data } from './data.js';
import { createInputSchema } from './domain/input-schema.js';
import { STYLE_IDS } from './views/wristband/style-ids.js';
import { buildPlan } from './domain/pace-model.js';
import { buildFuelPlan } from './domain/fuel-model.js';
const schema = createInputSchema(data.params, data.weather, { bandStyles: STYLE_IDS });
const { inputs, view } = schema.parse(schema.defaults());
const plan = buildPlan(inputs, data.course, data.params, data.weather);
const fuel = buildFuelPlan(plan, data.course, data.params);
globalThis.out = {
  blocks: blocks.map((b) => [b.id, b.module.render(plan, fuel, data)]),
  band: renderBand(plan, fuel, data, view),
};`;
  const dir = mkdtempSync(path.join(os.tmpdir(), 'entry-test-'));
  try {
    const toSrc = path.relative(dir, path.join(ROOT, 'src')).split(path.sep).join('/');
    writeFileSync(path.join(dir, 'entry.js'), entry.replaceAll("'./", `'${toSrc}/`));
    const code = bundle(path.join(dir, 'entry.js'), { rootDir: ROOT });
    const ctx = { out: undefined, URLSearchParams }; // a bare vm context has no web APIs: the link builders need this one
    vm.runInNewContext(code, ctx);
    const out = JSON.parse(JSON.stringify(ctx.out));
    const ids = out.blocks.map(([id]) => id);
    assert.deepEqual(ids, ['inputs', 'summary', 'strategy', 'course', 'sections', 'fueling', 'contingency', 'weather', 'prerace', 'sources']);
    for (const [id, html] of out.blocks) {
      assert.ok(html.length > 20, id);
      assert.doesNotMatch(html, /NaN|undefined|Infinity/, id);
    }
    assert.match(out.band, /<svg class="band-svg"/);
    assert.doesNotMatch(out.band, /NaN|undefined|Infinity/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('build: the 3D page has one set of run-time files for each race, and the build copies exactly those', () => {
  assert.deepEqual(Object.keys(RACE_FILES).sort(), ['full', 'half']);
  assert.equal(filesFor('half'), RACE_FILES.half);
  assert.equal(filesFor('nope'), RACE_FILES.full, 'an unknown race gives the full marathon');
  for (const [race, set] of Object.entries(RACE_FILES)) assert.deepEqual(Object.keys(set).sort(), ['cheer', 'landmarks', 'route'], race);
  const wanted = runtimeDataFiles();
  assert.equal(wanted.length, 6);
  assert.equal(new Set(wanted).size, 6, 'no file twice');
  for (const rel of wanted) {
    assert.ok(existsSync(path.join(ROOT, rel)), `${rel} exists in the project`);
    assert.ok(rel.startsWith('data/'), rel);
  }
  assert.ok(wanted.includes('data/half/route.geojson') && wanted.includes('data/route.geojson'));
});
