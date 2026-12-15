// Style "minimal": five rows only (10 km, half marathon, 30 km, 40 km, finish) in the largest type
// the strip can hold. A wide strip, so the time can be big.
import { contentLengthMm, ptToMm } from '../geometry.js';
import { text, line, rect, makeLayout, fit } from '../layout.js';
import { keyMarks, withTimes, HEAD_TIERS, FOOT_HEIGHTS, headerItems, footerItems, kmLabel, VIADUCT_GREY, RULE_GREY } from '../parts.js';
import { time } from '../../format.js';

const W = 40;
const PAD_X = 1.2;
const GAP = 0.8;
// The 5 km multiples that stay. The half marathon and the finish are named marks and always stay.
const KEPT_KM = [10, 30, 40];
const STEPS = [
  { timePt: 26, labelPt: 18 },
  { timePt: 24, labelPt: 18 },
  { timePt: 22, labelPt: 16 },
  { timePt: 20, labelPt: 16 },
  { timePt: 18, labelPt: 14 },
].flatMap((t) => [0, 1, 2].map((head) => ({ ...t, head, foot: head })));

const rowLabel = (m) => (m.tag === '半程' || m.tag === '終點' ? m.tag : `${kmLabel(m.km)} km`);

function selectRows(marks) {
  return marks.filter((m) => m.tag === '半程' || m.tag === '終點' || KEPT_KM.includes(m.km));
}

function buildLayout(ctx, s, rows) {
  const C = contentLengthMm(ctx.wristMm);
  const tier = HEAD_TIERS[s.head];
  const footH = FOOT_HEIGHTS[s.foot];
  const rowH = (C - tier.h - footH) / rows.length;
  const labelMm = ptToMm(s.labelPt);
  const timeMm = ptToMm(s.timePt);
  const items = [...headerItems(ctx.plan, W, tier)];
  rows.forEach((m, i) => {
    const y0 = tier.h + i * rowH;
    if (m.inViaduct) items.push(rect({ x: 0, y: y0, w: W, h: rowH, fill: VIADUCT_GREY }));
    items.push(line({ x1: 0, y1: y0 + rowH, x2: W, y2: y0 + rowH, sw: 0.25, stroke: RULE_GREY }));
    const top = y0 + (rowH - labelMm - GAP - timeMm) / 2;
    const label = rowLabel(m);
    items.push(text({ x: PAD_X, y: top, w: W - 2 * PAD_X, h: labelMm, text: label, pt: s.labelPt, weight: 800, align: 'middle', role: 'label' }));
    items.push(text({ x: PAD_X, y: top + labelMm + GAP, w: W - 2 * PAD_X, h: timeMm, text: time(m.sec), pt: s.timePt, weight: 900, align: 'middle', role: 'time', spacingEm: -0.02 }));
  });
  items.push(...footerItems(ctx.plan, W, C, footH));
  return makeLayout({ styleId: 'minimal', widthMm: W, contentMm: C, items, rowCount: rows.length });
}

export default {
  id: 'minimal',
  name: '極簡大字版',
  description: '只有 10 公里、半程、30 公里、40 公里和終點五個數字，用最大的字。',
  bestFor: '視力不好，或只想看幾個關鍵數字的人',
  widthMm: W,
  declared: { minPt: 6, minTimePt: 18 },
  legend: '只列 10 公里、半程、30 公里、40 公里和終點的累計晶片時間。這是寬版，40 mm，換來最大的字。',
  layout(ctx) {
    const rows = selectRows(withTimes(keyMarks(ctx.course), ctx.plan, ctx.fuel, ctx.course));
    return fit(STEPS, (s) => buildLayout(ctx, s, rows), 'minimal layout');
  },
};
