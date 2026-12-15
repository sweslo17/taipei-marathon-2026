// Draws a Layout as one inline SVG in millimetres: the frame, the items, then the blank glue tab with
// its dashed overlap line. The tab and the frame are the same for every style.
import { esc } from '../format.js';
import { TAB_MM, ptToMm } from './geometry.js';

const FRAME_MM = 0.35;
// Previews (style cards) are drawn at this many CSS pixels per mm, the same for every style, so the
// card shows which style is wider.
const PREVIEW_PX_PER_MM = 1.5;
const TAB_TEXT = '重疊黏貼處';
const TAB_TEXT_PT = 6.5;
// The baseline sits this far (em) below the middle of the line: the middle of digits and of
// full-width characters both land close to the centre of the cell.
const BASELINE_EM = 0.36;

// One SVG user unit is 0.1 mm. Large user units keep every font size above 17, so browsers choose the
// same (display) cut of variable system fonts for all sizes and the text widths stay predictable.
const U = 10;
const n = (mm) => String(Number((mm * U).toFixed(2)));

function textSvg(it) {
  const fontMm = ptToMm(it.pt);
  const anchor = it.align === 'end' ? 'end' : it.align === 'middle' ? 'middle' : 'start';
  const x = it.align === 'end' ? it.x + it.w : it.align === 'middle' ? it.x + it.w / 2 : it.x;
  const y = it.y + it.h / 2 + BASELINE_EM * fontMm;
  const bg = it.bg ? `<rect x="${n(it.x)}" y="${n(it.y)}" width="${n(it.w)}" height="${n(it.h)}" rx="${n(0.5)}" fill="${it.bg}"/>` : '';
  const spacing = it.spacingEm ? ` letter-spacing="${Number(it.spacingEm.toFixed(3))}em"` : '';
  return `${bg}<text x="${n(x)}" y="${n(y)}" font-size="${n(fontMm)}" font-weight="${it.weight}" fill="${it.fill}" text-anchor="${anchor}"${spacing} data-role="${it.role}" data-box="${[it.x, it.y, it.w, it.h].map((v) => Number(v.toFixed(3))).join(' ')}">${esc(it.text)}</text>`;
}

function itemSvg(it) {
  switch (it.type) {
    case 'text':
      return textSvg(it);
    case 'rect':
      return `<rect x="${n(it.x)}" y="${n(it.y)}" width="${n(it.w)}" height="${n(it.h)}" fill="${it.fill}"/>`;
    case 'line':
      return `<line x1="${n(it.x1)}" y1="${n(it.y1)}" x2="${n(it.x2)}" y2="${n(it.y2)}" stroke="${it.stroke}" stroke-width="${n(it.sw)}"${it.dash ? ` stroke-dasharray="${it.dash}"` : ''}/>`;
    case 'poly':
      return `<polygon points="${it.points.map((p) => `${n(p[0])},${n(p[1])}`).join(' ')}" fill="${it.fill}"${it.stroke ? ` stroke="${it.stroke}" stroke-width="${n(it.sw)}" stroke-linejoin="round"` : ''}/>`;
    case 'circle':
      return `<circle cx="${n(it.cx)}" cy="${n(it.cy)}" r="${n(it.r)}" fill="${it.fill}" stroke="${it.stroke}" stroke-width="${n(it.sw)}"/>`;
    default:
      throw new Error(`unknown layout item: ${it.type}`);
  }
}

/** Total strip length in mm: the content plus the glue tab. */
export const totalLengthMm = (layout) => layout.contentMm + TAB_MM;

/**
 * SVG markup of a strip. `preview` leaves the size to CSS (for the style cards); otherwise the
 * element is exactly widthMm by (contentMm + tab) mm.
 */
export function renderBandSvg(layout, { label = '配速手環', preview = false } = {}) {
  const W = layout.widthMm;
  const C = layout.contentMm;
  const T = totalLengthMm(layout);
  const mm = (x) => `${Number(x.toFixed(3))}mm`;
  const px = (x) => Number((x * PREVIEW_PX_PER_MM).toFixed(1));
  const size = preview ? ` width="${px(W)}" height="${px(T)}"` : ` width="${mm(W)}" height="${mm(T)}"`;
  return `<svg class="band-svg${preview ? ' band-svg-preview' : ''}" data-style="${esc(layout.styleId)}" viewBox="0 0 ${n(W)} ${n(T)}"${size} role="img" aria-label="${esc(label)}">
<rect x="${n(FRAME_MM / 2)}" y="${n(FRAME_MM / 2)}" width="${n(W - FRAME_MM)}" height="${n(T - FRAME_MM)}" fill="#fff" stroke="#000" stroke-width="${n(FRAME_MM)}"/>
${layout.items.map(itemSvg).join('\n')}
<line x1="0" y1="${n(C)}" x2="${n(W)}" y2="${n(C)}" stroke="#000" stroke-width="${n(FRAME_MM)}" stroke-dasharray="${n(1.4)} ${n(0.9)}" data-part="tab-line"/>
<text x="${n(W / 2)}" y="${n(C + TAB_MM / 2 + BASELINE_EM * ptToMm(TAB_TEXT_PT))}" font-size="${n(ptToMm(TAB_TEXT_PT))}" font-weight="600" text-anchor="middle" fill="#000" data-role="tab">${TAB_TEXT}</text>
</svg>`;
}
