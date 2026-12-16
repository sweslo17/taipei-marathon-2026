// Reads a table source file: articles/tables-src/<NN>-<name>.md. Pure.
//
//   <!-- caption: 表 1：五段的平均配速 -->
//   | 路段 | 3:15 |
//   |---|---|
//   | 全程平均 | 4:37 |
//
// One caption comment and one Markdown table, nothing else. Cells may hold **bold**, *italic* and `code`.

const CAPTION = /^\s*<!--\s*caption:\s*(.+?)\s*-->\s*$/;
const ROW = /^\s*\|.*\|\s*$/;
const SEPARATOR = /^\s*\|(\s*:?-+:?\s*\|)+\s*$/;
const splitRow = (row) =>
  row
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.replace(/\\\|/g, '|').trim());

/**
 * @param {string} md the file text
 * @param {string} [name] the file name, for the error messages
 * @returns {{ caption: string, head: string[], rows: string[][] }}
 * @throws {Error} when the file is not one caption and one table
 */
export function parseTableSource(md, name = 'table source') {
  const fail = (why) => {
    throw new Error(`${name}: ${why}`);
  };
  const lines = md.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim() !== '');
  const captions = lines.filter((l) => CAPTION.test(l));
  if (captions.length !== 1) fail(`needs exactly one line <!-- caption: ... -->, found ${captions.length}`);
  const tableLines = lines.filter((l) => !CAPTION.test(l));
  const stray = tableLines.find((l) => !ROW.test(l));
  if (stray) fail(`only the caption comment and one table are allowed, found: ${stray.trim().slice(0, 40)}`);
  if (tableLines.length < 3 || !SEPARATOR.test(tableLines[1])) fail('needs a header row, a |---| row and at least one body row');
  if (tableLines.slice(2).some((l) => SEPARATOR.test(l))) fail('holds more than one table');
  const head = splitRow(tableLines[0]);
  const rows = tableLines.slice(2).map(splitRow);
  rows.forEach((r, i) => {
    if (r.length !== head.length) fail(`body row ${i + 1} has ${r.length} cells, the header has ${head.length}`);
  });
  return { caption: CAPTION.exec(captions[0])[1], head, rows };
}
