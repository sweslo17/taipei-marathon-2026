// The article part of the site: the paste pages (/articles/01.html ...) and the PNG images they use.
// The pages are made from the article Markdown at build time, so they are never out of date.
// Only .png files go out: not the .svg, the .md, the table sources or the tools.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { renderArticleFolder, ArticleCheckError } from '../../articles/tools/render.mjs';
import { updatePage } from '../../articles/tools/update-page.mjs';
import { ARTICLES_URL } from '../../articles/tools/locations.mjs';

export { ArticleCheckError };

const listPng = (dir, base = dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return listPng(full, base);
    return e.name.endsWith('.png') ? [path.relative(base, full).split(path.sep).join('/')] : [];
  });

/**
 * The files of the article part, as paths under the site root: { rel, text } or { rel, from } (copy this file).
 * An article that leaves the Markdown subset gives a warning and no pages; strict makes it an error.
 * @returns {{ files: Array<{rel:string, text?:string, from?:string}>, warnings: string[] }}
 */
export function articleSiteFiles({ root, strict = false }) {
  const articlesDir = path.join(root, 'articles');
  const files = [];
  const warnings = [];
  try {
    const rendered = renderArticleFolder(articlesDir);
    for (const p of rendered.pages) files.push({ rel: `articles/${p.name}`, text: p.html });
    warnings.push(...rendered.warnings);
  } catch (e) {
    if (!(e instanceof ArticleCheckError) || strict) throw e;
    warnings.push(`The article pages were skipped. Fix the articles, then run "node articles/tools/render.mjs --check".\n${e.message}`);
  }
  // Update pages: the parts to replace in articles that are already published (articles/updates/*.md).
  const updatesDir = path.join(articlesDir, 'updates');
  if (existsSync(updatesDir)) {
    for (const f of readdirSync(updatesDir).filter((n) => n.endsWith('.md')).sort()) {
      const { html } = updatePage(readFileSync(path.join(updatesDir, f), 'utf8'), { imageBase: ARTICLES_URL });
      files.push({ rel: `articles/updates/${f.replace(/\.md$/, '.html')}`, text: html });
    }
  }
  const imagesDir = path.join(articlesDir, 'images');
  if (existsSync(imagesDir)) {
    for (const rel of listPng(imagesDir)) files.push({ rel: `articles/images/${rel}`, from: path.join(imagesDir, rel) });
  }
  return { files, warnings };
}
