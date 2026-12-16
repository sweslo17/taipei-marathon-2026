// The paste pages: page layout, the renderer that checks and writes them, and the part of the build that publishes them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { pastePage, indexPage } from '../articles/tools/paste-page.mjs';
import { renderArticles, readArticles, renderArticleFolder, ArticleCheckError } from '../articles/tools/render.mjs';
import { articleSiteFiles } from '../scripts/lib/article-site.mjs';
import { ARTICLES_URL } from '../articles/tools/locations.mjs';

const GOOD = '# 標題 A\n\n![圖 1：高度](images/a.png)\n\n正文 5～10 km。\n';
const article = (id, md) => ({ file: `${id}-x.md`, id, md });
const always = () => true;

/** A folder with the given files { 'name': 'text' }. */
function fixture(files) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'article-test-'));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), text);
  }
  return dir;
}
const withFixture = (files, fn) => {
  const dir = fixture(files);
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test('paste page: a header with the copy button comes before the article, and is not inside it', () => {
  const page = pastePage({ title: '標題 <A>', bodyHtml: '<h1>標題 &lt;A&gt;</h1>\n<p>內文</p>' });
  assert.match(page, /<meta name="robots" content="noindex">/);
  assert.match(page, /<title>標題 &lt;A&gt;（貼上用）<\/title>/);
  assert.match(page, /<html lang="zh-Hant">/);
  const header = page.slice(page.indexOf('<header>'), page.indexOf('</header>'));
  assert.match(header, /複製全文/);
  assert.match(header, /<button type="button" id="copy">/);
  assert.ok(page.indexOf('</header>') < page.indexOf('<article>'), 'header first');
  const body = page.slice(page.indexOf('<article>'), page.indexOf('</article>'));
  assert.equal(body, '<article>\n<h1>標題 &lt;A&gt;</h1>\n<p>內文</p>\n');
  assert.doesNotMatch(body, /複製全文|<button|<script|\sstyle=|\sclass=|<div/);
  assert.match(page, /max-width: 700px/);
});

test('paste page: the copy script is valid, copies HTML and text, and falls back to a selection copy', () => {
  const page = pastePage({ title: 'T', bodyHtml: '<h1>T</h1>' });
  const script = /<script>\n([\s\S]*?)\n<\/script>/.exec(page)[1];
  new vm.Script(script);
  assert.match(script, /ClipboardItem/);
  assert.match(script, /'text\/html'/);
  assert.match(script, /'text\/plain'/);
  assert.match(script, /execCommand\('copy'\)/);
  assert.match(script, /selectNodeContents\(article\)/);
});

test('paste page: the index links to each page by a relative address', () => {
  const page = indexPage([{ href: '01.html', title: '賽道篇 & 配速' }, { href: '02.html', title: '補給篇' }]);
  assert.match(page, /<a href="01\.html">賽道篇 &amp; 配速<\/a>/);
  assert.match(page, /<a href="02\.html">補給篇<\/a>/);
  assert.match(page, /<meta name="robots" content="noindex">/);
  assert.match(page, /Import a story/);
});

test('render: each article gives a page, plus an index, and the image src is an absolute URL', () => {
  const { pages, warnings } = renderArticles([article('01', GOOD), article('02', '# 標題 B\n\n正文')], { fileExists: always });
  assert.deepEqual(pages.map((p) => p.name), ['01.html', '02.html', 'index.html']);
  assert.deepEqual(warnings, []);
  assert.ok(pages[0].html.includes(`<img src="${ARTICLES_URL}images/a.png" alt="圖 1：高度"><figcaption>圖 1：高度</figcaption>`));
  assert.ok(pages[0].html.includes('正文 5～10 km。'), 'the fullwidth tilde passes through');
  assert.ok(pages[2].html.includes('href="01.html">標題 A<') && pages[2].html.includes('href="02.html">標題 B<'));
  assert.match(ARTICLES_URL, /^https:\/\/sweslo17\.github\.io\/taipei-marathon-2026\/articles\/$/);
});

test('render: a missing image file is a warning, not a failure', () => {
  const { warnings } = renderArticles([article('01', GOOD)], { fileExists: () => false });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /01-x\.md.*images\/a\.png/);
});

test('render: a table, a nested list, a deep heading or a bare tilde fails, with every problem listed by file and line', () => {
  const bad = (md) => assert.throws(() => renderArticles([article('01', GOOD), article('02', md)], { fileExists: always }), ArticleCheckError);
  bad('# T\n\n| a |\n|---|\n');
  bad('# T\n\n- a\n  - b\n');
  bad('# T\n\n#### x\n');
  bad('# T\n\n3~4 km\n');
  try {
    renderArticles([article('01', '# T\n\n3~4\n'), article('02', '# T\n\n#### x\n\n| a |\n|---|')], { fileExists: always });
    assert.fail('should throw');
  } catch (e) {
    assert.ok(e instanceof ArticleCheckError);
    assert.equal(e.problems.length, 3);
    assert.match(e.message, /01-x\.md:3: An ASCII "~"/);
    assert.match(e.message, /02-x\.md:3: Headings deeper/);
    assert.match(e.message, /02-x\.md:5: Markdown tables/);
  }
});

test('render: readArticles takes only NN-*.md files, in order, and a missing folder holds none', () => {
  withFixture({ '02-b.md': '# B', '01-a.md': '# A', 'IMAGES.md': 'x', 'README.md': 'x', 'notes.txt': 'x' }, (dir) => {
    assert.deepEqual(readArticles(dir).map((a) => [a.file, a.id]), [['01-a.md', '01'], ['02-b.md', '02']]);
    assert.deepEqual(readArticles(path.join(dir, 'nope')), []);
  });
});

test('render: a folder is checked with its image files looked up in the folder', () => {
  withFixture({ '01-a.md': GOOD, 'images/a.png': 'x' }, (dir) => assert.deepEqual(renderArticleFolder(dir).warnings, []));
  withFixture({ '01-a.md': GOOD }, (dir) => assert.equal(renderArticleFolder(dir).warnings.length, 1));
});

test('build part: pages for good articles, and only the PNG images next to them', () => {
  withFixture({
    'articles/01-a.md': GOOD,
    'articles/images/a.png': 'png',
    'articles/images/tables/t.png': 'png',
    'articles/images/a.svg': 'svg',
    'articles/tables-src/01-t.md': '| a |',
    'articles/tools/z.mjs': '',
    'articles/paste/99.html': 'old',
  }, (root) => {
    const { files, warnings } = articleSiteFiles({ root });
    assert.deepEqual(files.map((f) => f.rel).sort(), ['articles/01.html', 'articles/images/a.png', 'articles/images/tables/t.png', 'articles/index.html']);
    assert.deepEqual(warnings, []);
    assert.ok(files.find((f) => f.rel === 'articles/01.html').text.includes('<article>'));
    assert.equal(files.find((f) => f.rel === 'articles/images/tables/t.png').from, path.join(root, 'articles/images/tables/t.png'));
  });
});

test('build part: an article that fails the check gives a warning and no pages, the images still go out', () => {
  withFixture({ 'articles/01-a.md': '# T\n\n| a |\n|---|\n', 'articles/images/a.png': 'png' }, (root) => {
    const { files, warnings } = articleSiteFiles({ root });
    assert.deepEqual(files.map((f) => f.rel), ['articles/images/a.png']);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /skipped/);
    assert.match(warnings[0], /01-a\.md:3/);
    assert.match(warnings[0], /--check/);
  });
});

test('build part: strict turns that warning into an error', () => {
  withFixture({ 'articles/01-a.md': '# T\n\n3~4\n' }, (root) => {
    assert.throws(() => articleSiteFiles({ root, strict: true }), ArticleCheckError);
  });
});

test('build part: a root without articles gives nothing', () => {
  withFixture({ 'other.txt': 'x' }, (root) => assert.deepEqual(articleSiteFiles({ root }), { files: [], warnings: [] }));
});
