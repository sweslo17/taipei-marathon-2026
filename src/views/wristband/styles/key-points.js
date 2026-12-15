// Style "key points": 12 rows, one big cumulative time each. The classic wrist-friendly band.
import { contentLengthMm, BAND_WIDTH_MM, ptToMm, textWidthMm } from '../geometry.js';
import { text, line, rect, makeLayout, fit } from '../layout.js';
import { keyRows, HEAD_TIERS, FOOT_HEIGHTS, headerItems, footerItems, solidBlock, kmLabel, VIADUCT_GREY, RULE_GREY } from '../parts.js';
import { time } from '../../format.js';

const W = BAND_WIDTH_MM;
const PAD_X = 1.4;
const GAP = 0.8;
const TAG_PT = 8;
const GEL_PT = 9;
const GEL_KM_PT = 8;
const GEL_PAD = 1.6;
const GEL_BLOCK_H = 0.7;

// Sizing steps, most generous first. Paddings shrink first, then the header and footer, and only
// then the time (18 -> 15 pt, never lower).
const STEPS = [
  { kmPt: 11.5, timePt: 18, pad: 0.8, head: 0, foot: 0 },
  { kmPt: 11, timePt: 18, pad: 0.8, head: 0, foot: 0 },
  { kmPt: 11, timePt: 18, pad: 0.2, head: 0, foot: 1 },
  { kmPt: 11, timePt: 18, pad: 0.2, head: 1, foot: 1 },
  { kmPt: 11, timePt: 18, pad: 0.2, head: 2, foot: 2 },
  ...[17.5, 17, 16.5, 16, 15.5, 15].map((timePt) => ({ kmPt: 11, timePt, pad: 0.2, head: 2, foot: 2 })),
];

/** Line 1 of a row: km label on the left; tag, gel block and gel km on the right. */
function lineOne(r, y, h, s) {
  const items = [];
  const label = kmLabel(r.km);
  const labelW = textWidthMm(label, s.kmPt);
  items.push(text({ x: PAD_X, y, w: labelW, h, text: label, pt: s.kmPt, weight: 800, role: 'label' }));
  const leftLimit = PAD_X + labelW + GAP;
  // Right to left: gel km, gel block, tag. Drop the gel km first when the line is too full.
  const build = (withGelKm) => {
    const out = [];
    let right = W - PAD_X;
    if (r.gelKm.length) {
      const gelLabel = r.gelKm.map(kmLabel).join('·');
      if (withGelKm) {
        const w = textWidthMm(gelLabel, GEL_KM_PT);
        out.push(text({ x: right - w, y, w, h, text: gelLabel, pt: GEL_KM_PT, weight: 800, align: 'end', role: 'label' }));
        right -= w + GAP;
      }
      const bw = textWidthMm('膠', GEL_PT) + GEL_PAD;
      const bh = ptToMm(GEL_PT) + GEL_BLOCK_H;
      out.push(solidBlock({ x: right - bw, y: y + (h - bh) / 2, w: bw, h: bh, text: '膠', pt: GEL_PT }));
      right -= bw + GAP;
    }
    if (r.tag) {
      const w = textWidthMm(r.tag, TAG_PT);
      out.push(text({ x: right - w, y, w, h, text: r.tag, pt: TAG_PT, weight: 700, align: 'end', role: 'label' }));
      right -= w + GAP;
    }
    return { out, left: right + GAP };
  };
  const full = build(true);
  const chosen = r.gelKm.length && full.left < leftLimit + 0.8 ? build(false) : full;
  return items.concat(chosen.out);
}

function buildLayout(ctx, s, rows) {
  const C = contentLengthMm(ctx.wristMm);
  const tier = HEAD_TIERS[s.head];
  const footH = FOOT_HEIGHTS[s.foot];
  const rowH = (C - tier.h - footH) / rows.length;
  const items = [...headerItems(ctx.plan, W, tier)];
  rows.forEach((r, i) => {
    const y0 = tier.h + i * rowH;
    if (r.inViaduct) items.push(rect({ x: 0, y: y0, w: W, h: rowH, fill: VIADUCT_GREY }));
    items.push(line({ x1: 0, y1: y0 + rowH, x2: W, y2: y0 + rowH, sw: 0.2, stroke: RULE_GREY }));
    const kmMm = ptToMm(s.kmPt);
    const timeMm = ptToMm(s.timePt);
    items.push(...lineOne(r, y0 + s.pad, kmMm, s));
    items.push(text({ x: PAD_X, y: y0 + rowH - s.pad - timeMm, w: W - 2 * PAD_X, h: timeMm, text: time(r.sec), pt: s.timePt, weight: 800, role: 'time', spacingEm: -0.02 }));
  });
  items.push(...footerItems(ctx.plan, W, C, footH));
  return makeLayout({ styleId: 'key-points', widthMm: W, contentMm: C, items, rowCount: rows.length });
}

export default {
  id: 'key-points',
  name: '關鍵點大字',
  description: '12 個關鍵點，每個點一個大字的累計時間。環東灰底，黑底「膠」是吃膠。',
  bestFor: '想一眼看到時間、不想數公里的人',
  widthMm: W,
  declared: { minPt: 6, minTimePt: 15 },
  legend: '大字：A 目標的累計晶片時間。黑底「膠」：到下一列之前要吃能量膠，後面的數字是公里（放不下時只留黑底）。灰底：環東。表尾是 B、C 目標的完賽時間。',
  layout(ctx) {
    const rows = keyRows(ctx.plan, ctx.fuel, ctx.course);
    return fit(STEPS, (s) => buildLayout(ctx, s, rows), 'key-points layout');
  },
};
