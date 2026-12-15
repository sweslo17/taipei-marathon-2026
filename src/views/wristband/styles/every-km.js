// Style "every km": all 42 km and the finish in two columns. The classic per-km band, on a wider strip.
// 22 rows per column: km 1-21 and the half marathon on the left, km 22-42 and the finish on the right.
import { contentLengthMm, ptToMm, textWidthMm } from '../geometry.js';
import { text, line, rect, makeLayout, fit } from '../layout.js';
import { kmMarks, withTimes, HEAD_TIERS, FOOT_HEIGHTS, headerItems, footerItems, VIADUCT_GREY, RULE_GREY } from '../parts.js';
import { time, km as kmText } from '../../format.js';

const W = 40;
const COLS = 2;
const COL_W = W / COLS;
const BAR_X = 0.5; // gel bar: black strip at the left edge of a column
const BAR_W = 1;
const LABEL_X = 2.1;
const EDGE = 0.5; // gap between the time and the column edge
const FIVE_KM_RULE = 0.45;
const THIN_RULE = 0.15;

// Time sizes to try, widest first. The width of a 20 mm column decides; 9 pt is the floor.
const STEPS = [
  ...[{ timePt: 9.5 }, { timePt: 9 }].flatMap((t) => [0, 1, 2].map((head) => ({ ...t, head, foot: head }))),
];

/** Short label of a row: the km, or a single character for the half marathon and the finish. */
const rowLabel = (m) => (m.tag === '半程' ? '半' : m.tag === '終點' ? '終' : kmText(m.km));
const isFiveKm = (m) => !m.tag && m.km % 5 === 0;

function buildLayout(ctx, s, rows) {
  const C = contentLengthMm(ctx.wristMm);
  const tier = HEAD_TIERS[s.head];
  const footH = FOOT_HEIGHTS[s.foot];
  const perCol = rows.length / COLS;
  const rowH = (C - tier.h - footH) / perCol;
  const timeMm = ptToMm(s.timePt);
  const timeW = textWidthMm('0:00:00', s.timePt, -0.02);
  const items = [...headerItems(ctx.plan, W, tier)];
  rows.forEach((m, i) => {
    const col = Math.floor(i / perCol);
    const x0 = col * COL_W;
    const y0 = tier.h + (i % perCol) * rowH;
    if (m.inViaduct) items.push(rect({ x: x0, y: y0, w: COL_W, h: rowH, fill: VIADUCT_GREY }));
    const five = isFiveKm(m);
    items.push(line({ x1: x0, y1: y0, x2: x0 + COL_W, y2: y0, sw: five ? FIVE_KM_RULE : THIN_RULE, stroke: five ? '#000' : RULE_GREY }));
    if (m.gelKm.length) items.push(rect({ x: x0 + BAR_X, y: y0 + 0.4, w: BAR_W, h: rowH - 0.8, fill: '#000' }));
    const label = rowLabel(m);
    items.push(text({ x: x0 + LABEL_X, y: y0, w: textWidthMm(label, s.timePt), h: rowH, text: label, pt: s.timePt, weight: five ? 900 : 700, role: 'label' }));
    items.push(text({ x: x0 + COL_W - EDGE - timeW, y: y0, w: timeW, h: rowH, text: time(m.sec), pt: s.timePt, weight: five ? 900 : 800, align: 'end', role: 'time', spacingEm: -0.02 }));
  });
  items.push(line({ x1: COL_W, y1: tier.h, x2: COL_W, y2: C - footH, sw: 0.3 }));
  items.push(...footerItems(ctx.plan, W, C, footH));
  return makeLayout({ styleId: 'every-km', widthMm: W, contentMm: C, items, rowCount: rows.length });
}

export default {
  id: 'every-km',
  name: '每公里完整版',
  description: '每個公里牌都有累計時間，分左右兩欄，共 44 列。每 5 公里的線和字較粗。環東灰底，黑條是吃膠。',
  bestFor: '每個公里牌都想對時間的人',
  widthMm: W,
  declared: { minPt: 6, minTimePt: 9 },
  legend: '左欄 1 至 21 公里加半程，右欄 22 至 42 公里加終點。黑條：這一公里內要吃膠。灰底：環東。粗線：每 5 公里。這是寬版，40 mm。',
  layout(ctx) {
    const rows = withTimes(kmMarks(ctx.course), ctx.plan, ctx.fuel, ctx.course);
    return fit(STEPS, (s) => buildLayout(ctx, s, rows), 'every-km layout');
  },
};
