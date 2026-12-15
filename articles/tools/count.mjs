#!/usr/bin/env node
// Character counts for the article drafts.
//   node articles/tools/count.mjs
// "漢字" counts CJK ideographs only. "正文字元" counts every non-space character outside
// URLs, image lines and the 參考資料 list, with Markdown symbols removed.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { ARTICLES_DIR } from './lib.mjs';

const files = readdirSync(ARTICLES_DIR).filter((f) => /^\d\d-.*\.md$/.test(f)).sort();
for (const f of files) {
  const all = readFileSync(path.join(ARTICLES_DIR, f), 'utf8');
  const body = all
    .split(/\n## 參考資料/)[0]
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\]\([^)]*\)/g, ']')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[#*>|`\-[\]_]/g, '');
  const han = (s) => (s.match(/\p{Script=Han}/gu) ?? []).length;
  const chars = body.replace(/\s/g, '').length;
  console.log(`${f}\t漢字 ${han(body)}\t正文字元 ${chars}\t全文漢字 ${han(all)}`);
}
