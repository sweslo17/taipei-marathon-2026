// Table images: the table source files, the card HTML, the size rule for phones, and the tool on an empty folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTableSource } from '../articles/tools/table-src.mjs';
import {
  tableCardHtml, displayedFontPx, BASE_FONT_PX, MIN_WIDTH_PX, MAX_WIDTH_PX, MIN_DISPLAY_FONT_PX, DISPLAY_WIDTH_PX,
} from '../articles/tools/table-card.mjs';
import { pngSize } from '../articles/tools/png.mjs';

const TOOL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../articles/tools/tables.mjs');
const SRC = `<!-- caption: 表 1：五段配速 -->
| 路段 | 3:15 | 3:30 |
|---|---|---|
| **全程平均** | 4:37 | 4:59 |
| 市區（0～10 km） | 4:34（−3） | 4:55（−3） |
`;

test('table source: one caption and one table are read into head and rows', () => {
  assert.deepEqual(parseTableSource(SRC), {
    caption: '表 1：五段配速',
    head: ['路段', '3:15', '3:30'],
    rows: [['**全程平均**', '4:37', '4:59'], ['市區（0～10 km）', '4:34（−3）', '4:55（−3）']],
  });
  assert.deepEqual(parseTableSource('<!-- caption: c -->\n\n| a | b |\n| :--- | ---: |\n| x \\| y | 2 |\r\n').rows, [['x | y', '2']], 'an escaped pipe, blank lines, CRLF, alignment colons');
});

test('table source: a file that is not one caption and one table is refused, with its name', () => {
  const bad = (md, re) => assert.throws(() => parseTableSource(md, '01-a.md'), (e) => re.test(e.message) && e.message.startsWith('01-a.md:'));
  bad('| a |\n|---|\n| 1 |', /exactly one line <!-- caption/);
  bad(`<!-- caption: a -->\n${SRC}`, /found 2/);
  bad('<!-- caption: c -->\n| a |\n| 1 |', /header row/);
  bad('<!-- caption: c -->\n| a | b |\n|---|---|\n| 1 |', /body row 1 has 1 cells, the header has 2/);
  bad('<!-- caption: c -->\n文字\n| a |\n|---|\n| 1 |', /only the caption comment and one table/);
  bad('<!-- caption: c -->\n| a |\n|---|\n| 1 |\n| b |\n|---|\n| 2 |', /more than one table/);
});

test('table card: caption, head and cells become HTML; bold works; text is escaped', () => {
  const html = tableCardHtml({ caption: '表 <1> & 2', head: ['路段', '**3:15**'], rows: [['a & b', '*x*'], ['`c`', '<d>']] });
  assert.match(html, /<h1>表 &lt;1&gt; &amp; 2<\/h1>/);
  assert.match(html, /<th>路段<\/th><th><strong>3:15<\/strong><\/th>/);
  assert.match(html, /<td>a &amp; b<\/td><td><em>x<\/em><\/td>/);
  assert.match(html, /<td><code>c<\/code><\/td><td>&lt;d&gt;<\/td>/);
  assert.match(html, /<title>表 &lt;1&gt; &amp; 2<\/title>/);
  assert.equal((html.match(/<table>/g) ?? []).length, 1);
});

test('table card: the width fits the table, within limits, and the type stays readable at 700 px wide', () => {
  const html = tableCardHtml(parseTableSource(SRC));
  assert.match(html, /width: max-content/);
  assert.ok(html.includes(`min-width: ${MIN_WIDTH_PX}px`) && html.includes(`max-width: ${MAX_WIDTH_PX}px`));
  // The widest card shows the smallest text. It still reaches the minimum.
  assert.equal(DISPLAY_WIDTH_PX, 700);
  assert.ok(displayedFontPx(BASE_FONT_PX, MAX_WIDTH_PX) >= MIN_DISPLAY_FONT_PX, `${displayedFontPx(BASE_FONT_PX, MAX_WIDTH_PX)} px`);
  assert.equal(displayedFontPx(20, 700), 20);
  assert.equal(displayedFontPx(20, 1400), 10);
  assert.ok(MIN_WIDTH_PX < MAX_WIDTH_PX);
});

test('png: the size comes from the header, anything else is refused', () => {
  const header = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(header);
  header.writeUInt32BE(13, 8);
  header.write('IHDR', 12, 'ascii');
  header.writeUInt32BE(1200, 16);
  header.writeUInt32BE(630, 20);
  assert.deepEqual(pngSize(header), { width: 1200, height: 630 });
  assert.throws(() => pngSize(Buffer.from('GIF89a...............................')), /Not a PNG/);
});

test('tables tool: an empty or missing source folder is a no-op with a clear message, and writes nothing', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tables-test-'));
  try {
    const out = path.join(dir, 'out');
    mkdirSync(path.join(dir, 'src'));
    for (const src of [path.join(dir, 'src'), path.join(dir, 'missing')]) {
      const text = execFileSync(process.execPath, [TOOL, '--src', src, '--out', out], { encoding: 'utf8' });
      assert.match(text, /No table sources in .* Nothing to render\./);
    }
    assert.deepEqual(readdirSync(dir).sort(), ['src']);
    writeFileSync(path.join(dir, 'src', 'notes.txt'), 'x');
    assert.match(execFileSync(process.execPath, [TOOL, '--src', path.join(dir, 'src'), '--out', out], { encoding: 'utf8' }), /Nothing to render/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
