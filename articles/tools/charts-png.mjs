#!/usr/bin/env node
// Render every chart SVG in articles/images/ to a PNG of the same name, 1600 px wide, white background.
//   node articles/tools/charts-png.mjs
import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser, shootElement } from './shoot.mjs';

const IMAGES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../images');
const WIDTH = 1600;

const files = (await readdir(IMAGES)).filter((f) => f.endsWith('.svg'));
await withBrowser(async (cdp) => {
  for (const f of files) {
    const svg = await readFile(path.join(IMAGES, f), 'utf8');
    const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#fff}#c{width:${WIDTH}px}#c svg{display:block;width:100%;height:auto}</style><div id="c">${svg}</div>`;
    const { png, width, height } = await shootElement(cdp, html, { selector: '#c', scale: 1, viewportWidth: WIDTH });
    const out = path.join(IMAGES, f.replace(/\.svg$/, '.png'));
    await writeFile(out, png);
    console.log(`wrote ${path.relative(process.cwd(), out)} (${width} x ${height} px)`);
  }
});
