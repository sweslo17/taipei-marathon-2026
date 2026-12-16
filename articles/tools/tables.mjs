#!/usr/bin/env node
// Renders the tables that stay as images, for Medium (which has no tables).
//   node articles/tools/tables.mjs [--src articles/tables-src] [--out articles/images/tables]
// Reads articles/tables-src/<NN>-<name>.md (see table-src.mjs) and writes articles/images/tables/<NN>-<name>.png
// at 2x resolution, as wide as the table, with large type: the text still shows at 15 px or more when
// the image is displayed 700 px wide (see table-card.mjs).
import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { TABLES_SRC_DIR, TABLE_IMAGES_DIR, ROOT } from './locations.mjs';
import { parseTableSource } from './table-src.mjs';
import { tableCardHtml, BASE_FONT_PX, displayedFontPx } from './table-card.mjs';
import { withBrowser, shootElement } from './shoot.mjs';
import { pngSize } from './png.mjs';
import { createArgs } from '../../scripts/lib/args.mjs';

const SCALE = 2;
const rel = (p) => path.relative(ROOT, p) || '.';

const args = createArgs();
const srcDir = path.resolve(args.get('src', TABLES_SRC_DIR));
const outDir = path.resolve(args.get('out', TABLE_IMAGES_DIR));
const sources = existsSync(srcDir) ? readdirSync(srcDir).filter((f) => f.endsWith('.md')).sort() : [];

if (sources.length === 0) {
  console.log(`No table sources in ${rel(srcDir)} (files like 01-name.md). Nothing to render.`);
} else {
  const tables = sources.map((file) => ({ name: file.replace(/\.md$/, ''), table: parseTableSource(readFileSync(path.join(srcDir, file), 'utf8'), file) }));
  mkdirSync(outDir, { recursive: true });
  await withBrowser(async (cdp) => {
    for (const { name, table } of tables) {
      const { png } = await shootElement(cdp, tableCardHtml(table), { selector: '.card', scale: SCALE });
      const file = path.join(outDir, `${name}.png`);
      writeFileSync(file, png);
      const { width, height } = pngSize(png);
      console.log(`wrote ${rel(file)} (${width} x ${height} px, cell text ${displayedFontPx(BASE_FONT_PX, width / SCALE).toFixed(1)} px at 700 px wide)`);
    }
  });
  const known = new Set(sources.map((f) => f.replace(/\.md$/, '.png')));
  const orphans = readdirSync(outDir).filter((f) => f.endsWith('.png') && !known.has(f));
  for (const f of orphans) console.warn(`warning: ${rel(path.join(outDir, f))} has no source file in ${rel(srcDir)}. Delete it if no article uses it.`);
}
