// Building blocks shared by the wristband styles: which rows a band has, where the gels fall,
// and the header and footer. Every number comes from the plan or fuel plan. Formatting only.
import { timeAtKm } from '../../domain/pace-model.js';
import { avgWatchPaceSec } from '../../domain/plan-queries.js';
import { km as kmText, time, pace } from '../format.js';
import { text, rect } from './layout.js';
import { ptToMm, textWidthMm } from './geometry.js';

const EPS = 1e-9;
const VIADUCT_ID = 'viaduct';
export const VIADUCT_GREY = '#d6d6d6';
export const RULE_GREY = '#666';
export const BLACK = '#000';
export const WHITE = '#fff';

/** The viaduct range from course.sections, or null. */
export function viaductRange(course) {
  const v = (course.sections ?? []).find((s) => s.id === VIADUCT_ID);
  return v ? { fromKm: v.fromKm, toKm: v.toKm } : null;
}

export const inRange = (range, km) => Boolean(range) && km >= range.fromKm - EPS && km <= range.toKm + EPS;

// Marks closer than this (km) count as the same place.
const SAME_PLACE_KM = 0.05;

/** Sort marks by km and merge the ones at the same place. A tagged mark keeps its tag. */
function mergeMarks(marks) {
  const sorted = [...marks].sort((a, b) => a.km - b.km);
  const out = [];
  for (const m of sorted) {
    const prev = out.at(-1);
    if (prev && Math.abs(prev.km - m.km) < SAME_PLACE_KM) {
      if (m.tag) prev.tag = m.tag;
    } else out.push({ ...m });
  }
  return out;
}

/** Key points: every 5 km, the half marathon, the viaduct start and end, the finish. */
export function keyMarks(course) {
  const total = course.distanceKm;
  const v = viaductRange(course);
  const marks = [];
  for (let k = 5; k < total - EPS; k += 5) marks.push({ km: k, tag: '' });
  marks.push({ km: total / 2, tag: '半程' });
  if (v) {
    marks.push({ km: v.fromKm, tag: '環東起' });
    marks.push({ km: v.toKm, tag: '環東終' });
  }
  marks.push({ km: total, tag: '終點' });
  return mergeMarks(marks);
}

/** Every km, with the half marathon and the finish in their place. */
export function kmMarks(course) {
  const total = course.distanceKm;
  const marks = [];
  for (let k = 1; k < total - EPS; k++) marks.push({ km: k, tag: '' });
  marks.push({ km: total / 2, tag: '半程' });
  marks.push({ km: total, tag: '終點' });
  return mergeMarks(marks);
}

/**
 * Gel kms that belong to each mark: the gels from that mark up to (not including) the next mark.
 * Gels before the first mark go to the first mark.
 */
function assignGels(markKms, gelKm) {
  return markKms.map((k, i) => {
    const next = markKms[i + 1];
    return gelKm.filter((g) => (i === 0 || g >= k - EPS) && (next === undefined || g < next - EPS));
  });
}

/** Marks with the chip time, the viaduct flag and the gels of the row. */
export function withTimes(marks, plan, fuel, course) {
  const v = viaductRange(course);
  const gels = assignGels(marks.map((m) => m.km), fuel.gelKm);
  return marks.map((m, i) => ({ ...m, sec: timeAtKm(plan, m.km), inViaduct: inRange(v, m.km), gelKm: gels[i] }));
}

/** The twelve key rows of the "key points" band. */
export const keyRows = (plan, fuel, course) => withTimes(keyMarks(course), plan, fuel, course);

// Header tiers, most generous first: height in mm, target time size, pace line size (pt).
export const HEAD_TIERS = [
  { h: 18, targetPt: 16, pacePt: 8 },
  { h: 14, targetPt: 15, pacePt: 7.5 },
  { h: 12, targetPt: 14, pacePt: 7 },
];
// Footer heights in mm, most generous first.
export const FOOT_HEIGHTS = [7, 6, 5.3];
const FOOT_PT = [8, 7.5, 7, 6.5, 6];
const RULE_MM = 0.7;
const FOOT_RULE_MM = 0.5;
const FOOT_LINE = 1.1;

/** Header: target time, marker pace and watch pace, then a heavy rule. Occupies 0..tier.h. */
export function headerItems(plan, w, tier) {
  const targetMm = ptToMm(tier.targetPt);
  const paceMm = ptToMm(tier.pacePt);
  const lineH = [targetMm * 1.05, paceMm * 1.1, paceMm * 1.1];
  const top = (tier.h - RULE_MM - lineH.reduce((a, b) => a + b, 0)) / 2;
  const cell = (i, s, pt, weight, role) => text({ x: 0.6, y: top + lineH.slice(0, i).reduce((a, b) => a + b, 0), w: w - 1.2, h: lineH[i], text: s, pt, weight, align: 'middle', role, spacingEm: i === 0 ? -0.01 : 0 });
  return [
    cell(0, time(plan.targetSec), tier.targetPt, 800, 'head'),
    cell(1, `均速 ${pace(plan.avgPaceSec)}/km`, tier.pacePt, 700, 'fine'),
    cell(2, `手錶 ${pace(avgWatchPaceSec(plan))}/km`, tier.pacePt, 500, 'fine'),
    rect({ x: 0, y: tier.h - RULE_MM, w, h: RULE_MM }),
  ];
}

/** Footer: the chip-time label and the B and C finish times, below a rule, ending at `bottom`. */
export function footerItems(plan, w, bottom, h) {
  const bc = `B ${time(plan.goals.B.targetSec)} · C ${time(plan.goals.C.targetSec)}`;
  const pt = FOOT_PT.find((p) => ptToMm(p) * FOOT_LINE * 2 + FOOT_RULE_MM <= h && textWidthMm(bc, p) <= w - 1.2) ?? FOOT_PT.at(-1);
  const lineH = ptToMm(pt) * FOOT_LINE;
  const top = bottom - h + FOOT_RULE_MM + (h - FOOT_RULE_MM - 2 * lineH) / 2;
  return [
    rect({ x: 0, y: bottom - h, w, h: FOOT_RULE_MM }),
    text({ x: 0.6, y: top, w: w - 1.2, h: lineH, text: '晶片時間', pt, weight: 700, align: 'middle', role: 'fine' }),
    text({ x: 0.6, y: top + lineH, w: w - 1.2, h: lineH, text: bc, pt, weight: 700, align: 'middle', role: 'fine' }),
  ];
}

/** Km label as printed on a band: 5, 20.4, 21.1, 42.195. */
export const kmLabel = kmText;

/** Solid black block with white text, for example the gel mark. */
export const solidBlock = ({ x, y, w, h, text: s, pt }) => text({ x, y, w, h, text: s, pt, weight: 800, align: 'middle', fill: WHITE, bg: BLACK, role: 'mark' });
