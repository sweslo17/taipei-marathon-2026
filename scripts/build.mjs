#!/usr/bin/env node
// Build the whole site into dist/ (the folder GitHub Pages serves). No dependencies.
//
//   dist/index.html        the info page: one self-contained file (CSS, JS modules and JSON inlined), also opens from file://
//   dist/sim/index.html    the 3D page, with sim/sim.css and sim/sim.js (all its modules and the JSON bundled into one script)
//   dist/data/, dist/data/half/   the files the 3D page fetches at run time: route, landmarks and cheer spots of each race
//                          (the URLs are in sim/config.js, relative to sim/)
//   dist/articles/         the article pages to paste into Medium (01.html ...) and the PNG images they use (articles/images/)
//   dist/404.html          a short page with a link home
//   dist/.nojekyll         tells GitHub Pages to serve the files as they are
//
// Every URL in the output is relative, so the site works under a sub-path (https://<user>.github.io/<repo>/) and from file://.
// Nothing outside src/, sim/, the data files and the articles' paste pages and PNG images is copied: research notes,
// article drafts, tests, scripts and the official PDFs stay out.
// An article that leaves the Markdown subset (a table, a nested list ...) gives a warning and no pages. --strict makes it an error.
//
// The templates mark what to build with attributes:
//   <link rel="stylesheet" href="./a.css" data-inline>             -> <style>...</style>          (src/index.html)
//   <script type="module" src="./main.js" data-inline></script>    -> bundled classic <script>   (src/index.html)
//   <link rel="stylesheet" href="./sim.css" data-copy>             -> copied next to the page, href gets ?v=<hash>
//   <script type="module" src="./main.js" data-bundle></script>    -> bundled to sim.js next to the page, ?v=<hash>
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from './bundle.mjs';
import { createArgs } from './lib/args.mjs';
import { articleSiteFiles, ArticleCheckError } from './lib/article-site.mjs';
import { RACE_FILES } from '../sim/config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(f, 'utf8');
const stripComments = (html) => html.replace(/<!--[\s\S]*?-->\s*/g, ''); // first, so nothing inside inlined code can be mistaken for one
const hashOf = (text) => createHash('sha1').update(text).digest('hex').slice(0, 8);

/** The info page as one HTML text. */
export function buildInfoPage({ root = ROOT } = {}) {
  const srcDir = path.join(root, 'src');
  let html = stripComments(read(path.join(srcDir, 'index.html')));
  // Function replacers: a string replacement would treat "$&" in the inlined code as a pattern.
  html = html.replace(/<link\s+rel="stylesheet"\s+href="([^"]+)"\s+data-inline\s*>/g, (m, href) => {
    const css = read(path.resolve(srcDir, href));
    if (/<\/style/i.test(css)) throw new Error(`${href} contains "</style"`);
    return `<style>\n${css.trim()}\n</style>`;
  });
  html = html.replace(/<script\s+type="module"\s+src="([^"]+)"\s+data-inline\s*><\/script>/g, (m, src) => {
    const js = bundle(path.resolve(srcDir, src), { rootDir: root });
    if (/<\/script|<!--/i.test(js)) throw new Error(`${src} bundle contains "</script" or "<!--"`);
    return `<script>\n${js}\n</script>`;
  });
  if (/data-inline/.test(html)) throw new Error('An element with data-inline was not inlined');
  return html;
}

/**
 * The 3D page: the HTML, and the files next to it ({ name, text }).
 * The sim modules are bundled into one classic script. JSON imports and about 90 module requests disappear,
 * so the page also runs on browsers without import attributes, and it loads faster from a static host.
 */
export function buildSimPage({ root = ROOT } = {}) {
  const simDir = path.join(root, 'sim');
  const assets = [];
  let html = stripComments(read(path.join(simDir, 'index.html')));
  html = html.replace(/<link\s+rel="stylesheet"\s+href="\.\/([^"]+)"\s+data-copy\s*>/g, (m, name) => {
    const text = read(path.join(simDir, name));
    assets.push({ name, text });
    return `<link rel="stylesheet" href="./${name}?v=${hashOf(text)}">`;
  });
  html = html.replace(/<script\s+type="module"\s+src="\.\/([^"]+)"\s+data-bundle\s*><\/script>/g, (m, entry) => {
    // import(variable) stays: MapLibre is loaded from a pinned CDN URL at run time (sim/map-loader.js).
    const text = bundle(path.join(simDir, entry), { rootDir: root, runtimeImport: true });
    const name = 'sim.js';
    assets.push({ name, text });
    return `<script src="./${name}?v=${hashOf(text)}"></script>`;
  });
  if (/data-copy|data-bundle/.test(html)) throw new Error('An element with data-copy or data-bundle was not built');
  return { html, assets };
}

/** Files the 3D page fetches at run time (both races), as paths under the site root. The URLs in sim/config.js are relative to sim/. */
export function runtimeDataFiles() {
  return Object.values(RACE_FILES)
    .flatMap((files) => Object.values(files))
    .map((u) => path.posix.normalize(path.posix.join('sim', u)));
}

/** A page for a missing address. GitHub Pages serves it for any depth, so its link is computed from the address. */
export function notFoundPage() {
  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>找不到頁面｜2026 臺北馬拉松</title>
<style>
body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 16px/1.6 system-ui, -apple-system, "Segoe UI", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif; background: #f4f3ef; color: #14171a; }
main { padding: 24px; max-width: 28em; }
h1 { margin: 0 0 8px; font-size: 1.4rem; }
a { color: #0a5d8f; font-weight: 700; }
@media (prefers-color-scheme: dark) { body { background: #101315; color: #eef0f2; } a { color: #6cc0ee; } }
</style>
</head>
<body>
<main>
<h1>找不到這個頁面</h1>
<p>網址可能打錯了。回到 <a id="home" href="./">2026 臺北馬拉松 配速與策略</a>，或直接開 <a id="sim" href="./sim/index.html">3D 試跑</a>。</p>
</main>
<script>
// On a project page (user.github.io/repo/...) the site root is the first path segment. Without it the links stay relative.
(function () {
  var parts = location.pathname.split('/');
  if (!/\\.github\\.io$/.test(location.hostname) || parts.length < 2 || !parts[1]) return;
  var base = '/' + parts[1] + '/';
  document.getElementById('home').href = base;
  document.getElementById('sim').href = base + 'sim/index.html';
})();
</script>
</body>
</html>
`;
}

const OUTPUT_ENTRIES = new Set(['index.html', '404.html', '.nojekyll', 'sim', 'data', 'articles']); // what a build puts at the top of dist/

/** Remove the old output. Only a folder that holds nothing but build output goes, and never the project itself. */
function clean(outDir, root) {
  if (outDir === root || root.startsWith(outDir + path.sep)) throw new Error(`Refusing to use ${outDir} as the output folder`);
  if (!existsSync(outDir)) return;
  const foreign = readdirSync(outDir).filter((e) => !OUTPUT_ENTRIES.has(e));
  if (foreign.length) throw new Error(`${outDir} holds files this build did not make (${foreign.join(', ')}). Remove them or choose another --out.`);
  rmSync(outDir, { recursive: true, force: true });
}

function listFiles(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(full, base) : [path.relative(base, full).split(path.sep).join('/')];
  });
}

/**
 * Build the site.
 * @param {{ root?: string, outDir?: string, strict?: boolean }} [opts] outDir is relative to root unless it is absolute.
 *   strict: an article that fails the check stops the build (otherwise it is a warning in the result).
 * @returns {{ outDir: string, files: string[], infoHtml: string, simHtml: string, warnings: string[] }}
 */
export function build({ root = ROOT, outDir = 'dist', strict = false } = {}) {
  const out = path.resolve(root, outDir);
  const infoHtml = buildInfoPage({ root });
  const sim = buildSimPage({ root });
  const articles = articleSiteFiles({ root, strict });

  clean(out, root);
  const write = (rel, text) => {
    const file = path.join(out, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  };
  write('index.html', infoHtml);
  write('sim/index.html', sim.html);
  for (const a of sim.assets) write(`sim/${a.name}`, a.text);
  for (const rel of runtimeDataFiles()) {
    const target = path.join(out, rel);
    mkdirSync(path.dirname(target), { recursive: true });
    copyFileSync(path.join(root, rel), target);
  }
  for (const f of articles.files) {
    if (f.text !== undefined) write(f.rel, f.text);
    else {
      mkdirSync(path.dirname(path.join(out, f.rel)), { recursive: true });
      copyFileSync(f.from, path.join(out, f.rel));
    }
  }
  write('404.html', notFoundPage());
  write('.nojekyll', '');
  return { outDir: out, files: listFiles(out).sort(), infoHtml, simHtml: sim.html, warnings: articles.warnings };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = createArgs();
  try {
    const { outDir, files, warnings } = build({ outDir: args.get('out', 'dist'), strict: args.flag('strict') });
    for (const w of warnings) console.warn(`warning: ${w}`);
    for (const f of files) {
      const bytes = readFileSync(path.join(outDir, f)).length;
      console.log(`  ${f.padEnd(28)} ${(bytes / 1024).toFixed(0).padStart(5)} KB`);
    }
    console.log(`wrote ${files.length} files to ${path.relative(process.cwd(), outDir) || '.'}`);
  } catch (e) {
    if (!(e instanceof ArticleCheckError)) throw e;
    console.error(`error (--strict): ${e.message}`);
    process.exit(1);
  }
}
