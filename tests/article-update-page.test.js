import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { splitUpdate, updatePage } from '../articles/tools/update-page.mjs';

const BASE = 'https://example.org/articles/';
const SRC = `# 修改

說明。

<!-- PART: 第 1 篇｜替換這一點 -->

- **重點**：內容 5～10 km。

<!-- PART: 第 2 篇｜換圖 -->

![圖 1：補給站](images/aid-stations.png)
`;

test('update source: title, intro and parts in order', () => {
  const u = splitUpdate(SRC);
  assert.equal(u.title, '修改');
  assert.equal(u.intro, '說明。');
  assert.deepEqual(u.parts.map((p) => p.label), ['第 1 篇｜替換這一點', '第 2 篇｜換圖']);
});

test('update page: one copy button and one article per part, no stand-in title, absolute image', () => {
  const { html } = updatePage(SRC, { imageBase: BASE });
  assert.equal((html.match(/data-part="part-\d"/g) || []).length, 2);
  assert.ok(html.includes('<article id="part-1">') && html.includes('<article id="part-2">'));
  assert.ok(!html.includes('<h1>x</h1>'));
  assert.ok(html.includes('src="https://example.org/articles/images/aid-stations.png"'));
  assert.ok(html.includes('<figcaption>圖 1：補給站</figcaption>'));
  assert.ok(html.includes('noindex'));
});

test('update source without a part or a title is an error', () => {
  assert.throws(() => splitUpdate('# t\n\ntext'), /PART/);
  assert.throws(() => splitUpdate('<!-- PART: a -->\ntext'), /title/);
});

test('every update source in articles/updates renders', () => {
  const dir = new URL('../articles/updates/', import.meta.url);
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.md'))) {
    assert.doesNotThrow(() => updatePage(readFileSync(new URL(f, dir), 'utf8'), { imageBase: BASE }), f);
  }
});
