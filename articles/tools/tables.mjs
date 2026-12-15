#!/usr/bin/env node
// Medium renders Markdown tables poorly. This tool reads every table in the article drafts and
// writes one image-ready HTML file per table to articles/tables/, plus an index page.
//   node articles/tools/tables.mjs
// Open a file in a browser at 1000 px wide and screenshot the white card, or paste it as HTML.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { ARTICLES_DIR, FONT, esc, writeOut } from './lib.mjs';

const OUT_DIR = path.join(ARTICLES_DIR, 'tables');

/** Inline Markdown that appears in table cells: **bold** only. */
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
const cells = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

/** Tables in a Markdown text, each with the nearest heading or bold caption line above it. */
function findTables(md) {
  const lines = md.split('\n');
  const tables = [];
  let caption = '';
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^#{2,4} /.test(l)) caption = l.replace(/^#+ /, '');
    else if (/^\*\*.+\*\*$/.test(l.trim())) caption = l.trim().replace(/\*\*/g, '').replace(/[：:]$/, '');
    if (l.startsWith('|') && lines[i + 1]?.startsWith('|---')) {
      const head = cells(l);
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].startsWith('|')) rows.push(cells(lines[i++]));
      tables.push({ caption, head, rows });
    }
  }
  return tables;
}

const page = (title, body) => `<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<style>
  body { margin: 0; padding: 32px; background: #eef1f4; font-family: ${FONT}; color: #1f2933; }
  .card { width: 936px; background: #fff; padding: 28px 32px; box-sizing: border-box; }
  h1 { font-size: 22px; margin: 0 0 16px; }
  table { border-collapse: collapse; width: 100%; font-size: 17px; font-variant-numeric: tabular-nums; }
  th { text-align: left; background: #eef2f6; padding: 10px 12px; font-weight: 700; }
  td { padding: 9px 12px; border-top: 1px solid #e3e7eb; vertical-align: top; }
  tr:nth-child(even) td { background: #fafbfc; }
  .src { margin-top: 14px; font-size: 13px; color: #5f6b76; }
  li { margin: 6px 0; }
</style>
</head>
<body>
${body}
</body>
</html>
`;

const SOURCE_NOTE = '數字來自 2026 臺北馬拉松賽前指南（獨立整理，非官方）。配速數字為配速計算器的模型輸出。';
const index = [];
for (const file of readdirSync(ARTICLES_DIR).filter((f) => /^\d\d-.*\.md$/.test(f)).sort()) {
  const prefix = file.slice(0, 2);
  findTables(readFileSync(path.join(ARTICLES_DIR, file), 'utf8')).forEach((t, k) => {
    const name = `${prefix}-table-${String(k + 1).padStart(2, '0')}.html`;
    const html = `<div class="card">
<h1>${inline(t.caption)}</h1>
<table>
<thead><tr>${t.head.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead>
<tbody>
${t.rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('\n')}
</tbody>
</table>
<p class="src">${esc(SOURCE_NOTE)}</p>
</div>`;
    writeOut(path.join(OUT_DIR, name), page(t.caption, html));
    index.push({ name, file, caption: t.caption });
  });
}
writeOut(
  path.join(OUT_DIR, 'index.html'),
  page('表格截圖清單', `<div class="card"><h1>表格截圖清單</h1><ul>${index
    .map((x) => `<li><a href="${x.name}">${x.name}</a>：${esc(x.file)}｜${inline(x.caption)}</li>`)
    .join('')}</ul></div>`)
);
