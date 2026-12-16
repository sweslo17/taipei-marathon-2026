#!/usr/bin/env node
// Turns each article (articles/NN-*.md) into a page to paste into Medium or the 運動視界 editor.
//   node articles/tools/render.mjs            writes articles/paste/01.html, 02.html, 03.html and index.html
//   node articles/tools/render.mjs --check    only checks that the articles stay inside the Markdown subset
// The build (scripts/build.mjs) publishes the same pages as /articles/01.html and so on.
// A problem (a table, a nested list, a heading deeper than ###, an ASCII "~", a bad image path)
// stops the run with the file, the line and the reason. Missing image files are only warnings.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, unlinkSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARTICLES_DIR, PASTE_DIR, ARTICLES_URL, ROOT } from './locations.mjs';
import { markdownToHtml } from './md-html.mjs';
import { MarkdownError } from './md-blocks.mjs';
import { pastePage, indexPage } from './paste-page.mjs';
import { createArgs } from '../../scripts/lib/args.mjs';

const ARTICLE_FILE = /^(\d\d)-.*\.md$/;

export class ArticleCheckError extends Error {
  /** @param {{file:string, line:number, message:string}[]} problems */
  constructor(problems) {
    super(`${problems.length} problem(s) in the articles:\n${problems.map((p) => `  ${p.file}:${p.line}: ${p.message}`).join('\n')}`);
    this.name = 'ArticleCheckError';
    this.problems = problems;
  }
}

/** The articles in a folder: [{ file, id, md }], in file order. A missing folder holds none. */
export function readArticles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => ARTICLE_FILE.test(f))
    .sort()
    .map((file) => ({ file, id: ARTICLE_FILE.exec(file)[1], md: readFileSync(path.join(dir, file), 'utf8') }));
}

/**
 * The paste pages for articles, and the warnings (an image file that does not exist).
 * @param {{file:string, id:string, md:string}[]} articles
 * @param {{ fileExists: (relativePath: string) => boolean }} env tells whether an image path (as written in an article) has a file
 * @returns {{ pages: {name:string, html:string}[], warnings: string[] }}
 * @throws {ArticleCheckError} when any article leaves the Markdown subset; every problem is listed
 */
export function renderArticles(articles, { fileExists }) {
  if (articles.length === 0) return { pages: [], warnings: [] };
  const problems = [];
  const warnings = [];
  const rendered = [];
  for (const a of articles) {
    try {
      const { title, html, images } = markdownToHtml(a.md, { imageBase: ARTICLES_URL });
      rendered.push({ id: a.id, title, html });
      for (const src of images) if (!/^https?:/.test(src) && !fileExists(src)) warnings.push(`${a.file}: the image file ${src} does not exist yet`);
    } catch (e) {
      if (!(e instanceof MarkdownError)) throw e;
      problems.push(...e.problems.map((p) => ({ file: a.file, ...p })));
    }
  }
  if (problems.length) throw new ArticleCheckError(problems);
  const pages = rendered.map((r) => ({ name: `${r.id}.html`, html: pastePage({ title: r.title, bodyHtml: r.html }) }));
  pages.push({ name: 'index.html', html: indexPage(rendered.map((r) => ({ href: `${r.id}.html`, title: r.title }))) });
  return { pages, warnings };
}

/** renderArticles() for the articles in a folder, with image files looked up in that folder. */
export function renderArticleFolder(dir = ARTICLES_DIR) {
  return renderArticles(readArticles(dir), { fileExists: (rel) => existsSync(path.join(dir, rel)) });
}

/** Replace the .html files in outDir with the pages. */
function writePages(pages, outDir) {
  mkdirSync(outDir, { recursive: true });
  for (const f of readdirSync(outDir)) if (f.endsWith('.html')) unlinkSync(path.join(outDir, f));
  for (const p of pages) writeFileSync(path.join(outDir, p.name), p.html);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = createArgs();
  try {
    const { pages, warnings } = renderArticleFolder();
    for (const w of warnings) console.warn(`warning: ${w}`);
    if (args.flag('check')) {
      console.log(pages.length ? `ok: ${pages.length - 1} articles stay inside the Markdown subset` : 'no articles (NN-*.md) found');
    } else {
      writePages(pages, PASTE_DIR);
      for (const p of pages) console.log(`wrote ${path.relative(ROOT, path.join(PASTE_DIR, p.name))}`);
    }
  } catch (e) {
    if (!(e instanceof ArticleCheckError)) throw e;
    console.error(e.message);
    process.exit(1);
  }
}
