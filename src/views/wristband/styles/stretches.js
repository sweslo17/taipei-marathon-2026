// Style "stretches": one row per stretch of road between key points. Big number: the pace the watch
// should show on that stretch. Small: the pace between the km markers (牌) and the clock time at the
// end of the stretch. For runners who pace by watch lap pace instead of the clock.
import { contentLengthMm, ptToMm, textWidthMm } from '../geometry.js';
import { text, line, rect, makeLayout, fit } from '../layout.js';
import { keyMarks, viaductRange, inRange, HEAD_TIERS, FOOT_HEIGHTS, headerItems, footerItems, solidBlock, kmLabel, VIADUCT_GREY, RULE_GREY } from '../parts.js';
import { stretch } from '../../../domain/plan-queries.js';
import { time, pace } from '../../format.js';

const W = 40;
const PAD_X = 1.2;
const GAP = 0.8;
const ROW_PAD = 0.35;
// Plain marks closer than this to a named mark (km) do not start a stretch of their own.
const MIN_STRETCH_KM = 1;
const TAGS = new Set(['半程', '終點']);
const TAG_PT = 8;
const TAG_PAD = 1.4;

// Sizes to try, most generous first: [big pace pt, small line pt], times three header tiers.
const SIZES = [[22, 11], [20, 11], [18, 10.5], [17, 10.5], [16, 10], [15, 10]];
const STEPS = SIZES.flatMap(([bigPt, smallPt]) => [0, 1, 2].map((head) => ({ bigPt, smallPt, head, foot: head })));

/** Stretch boundaries (km): the key marks without the plain marks inside or right before the viaduct. */
function boundaries(course) {
  const v = viaductRange(course);
  const marks = keyMarks(course);
  const named = marks.filter((m) => m.tag);
  const keep = marks.filter((m) => {
    if (m.tag) return true;
    if (v && m.km > v.fromKm && m.km < v.toKm) return false;
    return named.every((n) => Math.abs(n.km - m.km) >= MIN_STRETCH_KM);
  });
  return [0, ...keep.map((m) => m.km)].map((km, i, all) => ({ km, tag: i === 0 ? '' : keep[i - 1].tag, prev: all[i - 1] }));
}

function stretchRows(plan, course) {
  const v = viaductRange(course);
  const b = boundaries(course);
  return b.slice(1).map((end, i) => {
    const from = b[i].km;
    const s = stretch(plan, from, end.km);
    return { ...s, tag: TAGS.has(end.tag) ? end.tag : '', inViaduct: Boolean(v) && inRange(v, from) && inRange(v, end.km) };
  });
}

function buildLayout(ctx, s, rows) {
  const C = contentLengthMm(ctx.wristMm);
  const tier = HEAD_TIERS[s.head];
  const footH = FOOT_HEIGHTS[s.foot];
  const rowH = (C - tier.h - footH) / rows.length;
  const bigMm = ptToMm(s.bigPt);
  const smallMm = ptToMm(s.smallPt);
  const items = [...headerItems(ctx.plan, W, tier)];
  rows.forEach((r, i) => {
    const y0 = tier.h + i * rowH;
    if (r.inViaduct) items.push(rect({ x: 0, y: y0, w: W, h: rowH, fill: VIADUCT_GREY }));
    items.push(line({ x1: 0, y1: y0 + rowH, x2: W, y2: y0 + rowH, sw: 0.2, stroke: RULE_GREY }));
    // Line 1: range on the left, clock time at the end of the stretch on the right.
    const l1y = y0 + ROW_PAD;
    const range = `${kmLabel(r.fromKm)}–${kmLabel(r.toKm)}`;
    const timeW = textWidthMm('0:00:00', s.smallPt, -0.02);
    items.push(text({ x: PAD_X, y: l1y, w: textWidthMm(range, s.smallPt), h: smallMm, text: range, pt: s.smallPt, weight: 800, role: 'label' }));
    items.push(text({ x: W - PAD_X - timeW, y: l1y, w: timeW, h: smallMm, text: time(r.endSec), pt: s.smallPt, weight: 800, align: 'end', role: 'time', spacingEm: -0.02 }));
    // Line 2: watch pace big; on the right the marker pace, with a solid tag block before it.
    const l2y = y0 + rowH - ROW_PAD - bigMm;
    const big = pace(r.watchPaceSec);
    const bigW = textWidthMm(big, s.bigPt, -0.02);
    items.push(text({ x: PAD_X, y: l2y, w: bigW, h: bigMm, text: big, pt: s.bigPt, weight: 800, role: 'pace', spacingEm: -0.02 }));
    const marker = `牌 ${pace(r.paceSec)}`;
    const markerW = textWidthMm(marker, s.smallPt);
    items.push(text({ x: W - PAD_X - markerW, y: l2y, w: markerW, h: bigMm, text: marker, pt: s.smallPt, weight: 700, align: 'end', role: 'pace' }));
    if (r.tag) {
      const bw = textWidthMm(r.tag, TAG_PT) + TAG_PAD;
      const bh = ptToMm(TAG_PT) + TAG_PAD;
      items.push(solidBlock({ x: W - PAD_X - markerW - GAP - bw, y: l2y + (bigMm - bh) / 2, w: bw, h: bh, text: r.tag, pt: TAG_PT }));
    }
  });
  items.push(...footerItems(ctx.plan, W, C, footH));
  return makeLayout({ styleId: 'stretches', widthMm: W, contentMm: C, items, rowCount: rows.length });
}

export default {
  id: 'stretches',
  name: '分段配速版',
  description: '每一段路一列。大字：這一段手錶上要看到的配速。小字：公里牌配速和這一段終點的累計時間。環東灰底。',
  bestFor: '看手錶單圈配速、想知道每一段該多快的人',
  widthMm: W,
  declared: { minPt: 6, minTimePt: 10 },
  legend: '每列是一段路。左上：這一段從哪公里到哪公里。右上：這一段終點的累計晶片時間。大字：手錶上要看到的配速。右下「牌」：公里牌之間的配速。黑底字：這一段終點在半程或終點。灰底：環東。這是寬版，40 mm。',
  layout(ctx) {
    const rows = stretchRows(ctx.plan, ctx.course);
    return fit(STEPS, (s) => buildLayout(ctx, s, rows), 'stretches layout');
  },
};
