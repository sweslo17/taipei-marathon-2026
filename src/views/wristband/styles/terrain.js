// Style "terrain": a narrow elevation profile along the left edge, drawn to the same distance scale
// as the rows. Each row ends at its km mark and shows the clock time there, plus how much slower (+)
// or faster (-) than the race average pace the stretch before it is run.
// On the profile: white dots are gels, ticks are aid stations, triangles are climbs and descents.
import { contentLengthMm, ptToMm, textWidthMm } from '../geometry.js';
import { text, line, rect, poly, circle, makeLayout, fit } from '../layout.js';
import { viaductRange, HEAD_TIERS, FOOT_HEIGHTS, headerItems, footerItems, kmLabel, VIADUCT_GREY, RULE_GREY, BLACK, WHITE } from '../parts.js';
import { timeAtKm } from '../../../domain/pace-model.js';
import { stretch, gradeMarks, elevationAt } from '../../../domain/plan-queries.js';
import { time, delta } from '../../format.js';

const W = 28;
const AID_X0 = 0.7;
const AID_X1 = 1.8;
const ARROW_X = 3.3;
const ARROW_W = 2.2;
const ARROW_MIN_H = 2.4;
const PROFILE_X0 = 4.6;
const PROFILE_X1 = 8.8;
// The lowest point of the course still draws this wide, so the profile stays a visible ribbon.
const PROFILE_BASE = 0.9;
const TEXT_X = 9.7;
const TEXT_END = W - 0.9;
const GEL_R = 0.8;
const FINISH_H = 9.4;
const LINE_GAP = 0.2;
const BOTTOM_PAD = 0.5;
const SAMPLE_KM = 0.25;
// Climbs and descents at least this steep (percent) get a triangle.
const MARK_GRADE_PCT = 2;
// A 5 km multiple closer than this (km) to the half marathon gives way to it.
const HALF_GAP_KM = 2;

const STEPS = [
  { timePt: 12, kmPt: 11, deltaPt: 9 },
  { timePt: 11.5, kmPt: 11, deltaPt: 9 },
  { timePt: 11, kmPt: 11, deltaPt: 9 },
  { timePt: 11, kmPt: 10.5, deltaPt: 8.5 },
  { timePt: 11, kmPt: 10, deltaPt: 8 },
].flatMap((t) => [0, 1, 2].map((head) => ({ ...t, head, foot: head })));

/** Row anchors: every 5 km, with the half marathon instead of the 5 km mark next to it. */
function anchors(course) {
  const total = course.distanceKm;
  const half = total / 2;
  const out = [];
  for (let k = 5; k < total - 1e-9; k += 5) if (Math.abs(k - half) >= HALF_GAP_KM) out.push({ km: k, label: kmLabel(k) });
  out.push({ km: half, label: '半程' });
  out.sort((a, b) => a.km - b.km);
  return out;
}

function buildLayout(ctx, s, model) {
  const { plan, course, fuel } = ctx;
  const C = contentLengthMm(ctx.wristMm);
  const tier = HEAD_TIERS[s.head];
  const footH = FOOT_HEIGHTS[s.foot];
  const axisTop = tier.h;
  const axisBottom = C - footH - FINISH_H;
  const scale = (axisBottom - axisTop) / course.distanceKm;
  const y = (km) => axisTop + km * scale;
  const px = (m) => PROFILE_X0 + PROFILE_BASE + ((m - model.minM) / (model.maxM - model.minM)) * (PROFILE_X1 - PROFILE_X0 - PROFILE_BASE);

  const items = [...headerItems(plan, W, tier)];

  // Behind everything: the viaduct shading.
  const v = viaductRange(course);
  if (v) items.push(rect({ x: 0, y: y(v.fromKm), w: W, h: (v.toKm - v.fromKm) * scale, fill: VIADUCT_GREY }));

  // Elevation profile, drawn as a black area from its left edge.
  const pts = [[PROFILE_X0, y(0)]];
  for (let k = 0; k < course.distanceKm; k += SAMPLE_KM) pts.push([px(elevationAt(course, k)), y(k)]);
  pts.push([px(elevationAt(course, course.distanceKm)), y(course.distanceKm)], [PROFILE_X0, y(course.distanceKm)]);
  items.push(poly({ points: pts, fill: BLACK }));

  // Aid stations: short ticks on the left edge.
  for (const a of course.aidStations ?? []) items.push(line({ x1: AID_X0, y1: y(a.km), x2: AID_X1, y2: y(a.km), sw: 0.3 }));

  // Climbs and descents: triangles pointing the way the road goes.
  for (const g of gradeMarks(course, MARK_GRADE_PCT)) {
    const cy = y((g.fromKm + g.toKm) / 2);
    const h = Math.max(ARROW_MIN_H, (g.toKm - g.fromKm) * scale);
    const up = g.dir === 'up';
    items.push(poly({
      points: up
        ? [[ARROW_X, cy - h / 2], [ARROW_X - ARROW_W / 2, cy + h / 2], [ARROW_X + ARROW_W / 2, cy + h / 2]]
        : [[ARROW_X, cy + h / 2], [ARROW_X - ARROW_W / 2, cy - h / 2], [ARROW_X + ARROW_W / 2, cy - h / 2]],
    }));
  }

  // Gels, on the profile at the km where each is due.
  for (const g of fuel.gelKm) items.push(circle({ cx: px(elevationAt(course, g)), cy: y(g), r: GEL_R, fill: WHITE, stroke: BLACK, sw: 0.3 }));

  // Rows: each ends at its anchor. Line 2 is the time, line 1 the label and the pace delta.
  const kmMm = ptToMm(s.kmPt);
  const timeMm = ptToMm(s.timePt);
  const deltaMm = ptToMm(s.deltaPt);
  const textW = TEXT_END - TEXT_X;
  const deltaOf = (from, to) => `${delta(stretch(plan, from, to).deltaVsAvgSec)}″`;
  let prev = 0;
  for (const a of model.anchors) {
    const yEnd = y(a.km);
    const timeY = yEnd - BOTTOM_PAD - timeMm;
    const labelY = timeY - LINE_GAP - kmMm;
    items.push(line({ x1: PROFILE_X1 + 0.4, y1: yEnd, x2: TEXT_END, y2: yEnd, sw: 0.2, stroke: RULE_GREY }));
    items.push(text({ x: TEXT_X, y: labelY, w: textWidthMm(a.label, s.kmPt), h: kmMm, text: a.label, pt: s.kmPt, weight: 800, role: 'label' }));
    const d = deltaOf(prev, a.km);
    const dw = textWidthMm(d, s.deltaPt);
    items.push(text({ x: TEXT_END - dw, y: labelY + (kmMm - deltaMm) / 2, w: dw, h: deltaMm, text: d, pt: s.deltaPt, weight: 800, align: 'end', role: 'pace' }));
    items.push(text({ x: TEXT_X, y: timeY, w: textW, h: timeMm, text: time(timeAtKm(plan, a.km)), pt: s.timePt, weight: 800, role: 'time', spacingEm: -0.02 }));
    prev = a.km;
  }
  // Finish row, below the profile.
  items.push(line({ x1: PROFILE_X1 + 0.4, y1: axisBottom, x2: TEXT_END, y2: axisBottom, sw: 0.2, stroke: RULE_GREY }));
  const finTimeY = axisBottom + FINISH_H - BOTTOM_PAD - timeMm;
  items.push(text({ x: TEXT_X, y: finTimeY - LINE_GAP - kmMm, w: textWidthMm('終點', s.kmPt), h: kmMm, text: '終點', pt: s.kmPt, weight: 800, role: 'label' }));
  // The stretch from the last anchor to the finish gets its delta on the finish row, like every other row.
  const tail = deltaOf(model.anchors.at(-1).km, course.distanceKm);
  const tw = textWidthMm(tail, s.deltaPt);
  items.push(text({ x: TEXT_END - tw, y: finTimeY - LINE_GAP - kmMm + (kmMm - deltaMm) / 2, w: tw, h: deltaMm, text: tail, pt: s.deltaPt, weight: 800, align: 'end', role: 'pace' }));
  items.push(text({ x: TEXT_X, y: finTimeY, w: textW, h: timeMm, text: time(plan.targetSec), pt: s.timePt, weight: 800, role: 'time', spacingEm: -0.02 }));

  items.push(...footerItems(plan, W, C, footH));
  return makeLayout({ styleId: 'terrain', widthMm: W, contentMm: C, items, rowCount: model.anchors.length + 1 });
}

export default {
  id: 'terrain',
  name: '地形圖版',
  description: '左邊是和公里刻度對齊的路線高度圖，標出上坡、下坡、水站和吃膠位置。每列是公里和累計時間，右上是這一段比平均配速快或慢幾秒。',
  bestFor: '想知道哪裡上坡、哪裡該慢一點的人',
  widthMm: W,
  declared: { minPt: 6, minTimePt: 11 },
  legend: '左邊的黑色是路線高度，到右邊表示更高。白點：吃膠位置。短線：水站。三角形：坡度 2% 以上的上坡（尖端向上）和下坡。灰底：環東。每列在公里標的位置：公里、累計時間，右上是這一段比全程平均配速慢（+）或快（−）幾秒。',
  layout(ctx) {
    const elev = ctx.course.elevation.map((p) => p.m);
    const model = { anchors: anchors(ctx.course), minM: Math.min(...elev), maxM: Math.max(...elev) };
    return fit(STEPS, (s) => buildLayout(ctx, s, model), 'terrain layout');
  },
};
