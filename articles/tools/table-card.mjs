// The HTML of one table image: a white card, as wide as its table, with large type. Pure.
//
// The PNG is shown about 700 px wide in the editor (Medium). A card that is W px wide in the page is
// scaled by 700 / W, so a cell font of F px shows as F × 700 / W px. The card is at most MAX_WIDTH_PX
// wide (the text wraps beyond that), and BASE_FONT_PX is chosen so the cell text stays at or above
// MIN_DISPLAY_FONT_PX at that width.
import { esc, FONT } from './html.mjs';
import { parseInline, renderInline } from './md-inline.mjs';
import { SITE_LABEL } from './locations.mjs';

export const DISPLAY_WIDTH_PX = 700;
export const MIN_DISPLAY_FONT_PX = 15;
export const BASE_FONT_PX = 22;
export const MIN_WIDTH_PX = 560;
export const MAX_WIDTH_PX = 1000;

/** The size in px at which text of fontPx shows when a card of widthPx is displayed 700 px wide. */
export const displayedFontPx = (fontPx, widthPx) => (fontPx * DISPLAY_WIDTH_PX) / widthPx;

const FOOTER = `${esc('2026 臺北馬拉松賽前指南｜獨立整理，非官方｜')}<span>${esc(SITE_LABEL)}</span>`; // the address never breaks
const cell = (text) => renderInline(parseInline(text));

/** @param {{ caption: string, head: string[], rows: string[][] }} table */
export function tableCardHtml({ caption, head, rows }) {
  const headRow = `<tr>${head.map((h) => `<th>${cell(h)}</th>`).join('')}</tr>`;
  const bodyRows = rows.map((r) => `<tr>${r.map((c) => `<td>${cell(c)}</td>`).join('')}</tr>`).join('\n');
  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<title>${esc(caption)}</title>
<style>
  body { margin: 0; background: #fff; font-family: ${FONT}; color: #1f2933; }
  /* the card is as wide as its table; the caption and the footer wrap inside that width and never widen it */
  .card { display: inline-block; box-sizing: border-box; width: max-content; min-width: ${MIN_WIDTH_PX}px; max-width: ${MAX_WIDTH_PX}px; padding: 28px 32px 22px; background: #fff; }
  h1 { width: 0; min-width: 100%; margin: 0 0 16px; font-size: ${BASE_FONT_PX + 4}px; line-height: 1.4; }
  table { border-collapse: collapse; width: 100%; font-size: ${BASE_FONT_PX}px; line-height: 1.45; font-variant-numeric: tabular-nums; }
  th { text-align: left; background: #e6edf3; padding: 11px 14px; font-weight: 700; }
  td { padding: 10px 14px; border-top: 1px solid #d3dbe2; vertical-align: top; }
  tr:nth-child(even) td { background: #f6f8fa; }
  .src span { white-space: nowrap; }
  .src { width: 0; min-width: 100%; margin: 14px 0 0; font-size: ${BASE_FONT_PX - 5}px; color: #5f6b76; }
</style>
</head>
<body>
<div class="card">
<h1>${cell(caption)}</h1>
<table>
<thead>${headRow}</thead>
<tbody>
${bodyRows}
</tbody>
</table>
<p class="src">${FOOTER}</p>
</div>
</body>
</html>
`;
}
