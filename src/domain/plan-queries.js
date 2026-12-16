// Read-only queries over a plan and a course. They keep views free of pace arithmetic.
import { timeAtKm } from './pace-model.js';

const EPS = 1e-9;

/** Average pace as a watch shows it (the watch over-measures the course by watchFactor). */
export const avgWatchPaceSec = (plan) => plan.avgPaceSec / plan.watchFactor;

/**
 * Cumulative chip time at km for goal 'A', 'B' or 'C'. The plan scales its A profile by each goal's target
 * (the same ratio as plan.goals[].checkpoints), so a goal's time at any km follows from the plan alone.
 * @throws {RangeError} for an unknown goal
 */
export function goalSecAtKm(plan, goal, km) {
  const g = plan.goals?.[goal];
  if (!g) throw new RangeError(`unknown goal: ${goal}`);
  return (timeAtKm(plan, km) * g.targetSec) / plan.targetSec;
}

/**
 * The part of the race between two distances.
 * paceSec is per course km (what the km markers show). watchPaceSec is the same pace as the watch
 * shows it. deltaVsAvgSec is the pace minus the race average pace: positive means slower.
 * @throws {RangeError} when toKm is not after fromKm
 */
export function stretch(plan, fromKm, toKm) {
  if (!(toKm > fromKm)) throw new RangeError(`stretch needs fromKm < toKm: ${fromKm}, ${toKm}`);
  const startSec = timeAtKm(plan, fromKm);
  const endSec = timeAtKm(plan, toKm);
  const secs = endSec - startSec;
  const paceSec = secs / (toKm - fromKm);
  return {
    fromKm,
    toKm,
    lengthKm: toKm - fromKm,
    startSec,
    endSec,
    secs,
    paceSec,
    watchPaceSec: paceSec / plan.watchFactor,
    deltaVsAvgSec: paceSec - plan.avgPaceSec,
  };
}

/**
 * Climbs and descents steep enough to mark: ranges of course.grades whose grade is at least
 * thresholdPct up or down. Touching ranges that go the same way merge into one.
 * @returns {{fromKm:number, toKm:number, gradePct:number, dir:'up'|'down'}[]} gradePct is the length-weighted mean
 */
export function gradeMarks(course, thresholdPct = 2) {
  const out = [];
  for (const g of course.grades ?? []) {
    if (Math.abs(g.gradePct) < thresholdPct) continue;
    const dir = g.gradePct > 0 ? 'up' : 'down';
    const prev = out.at(-1);
    if (prev && prev.dir === dir && Math.abs(prev.toKm - g.fromKm) < EPS) {
      const len = g.toKm - g.fromKm;
      const prevLen = prev.toKm - prev.fromKm;
      prev.gradePct = (prev.gradePct * prevLen + g.gradePct * len) / (prevLen + len);
      prev.toKm = g.toKm;
    } else {
      out.push({ fromKm: g.fromKm, toKm: g.toKm, gradePct: g.gradePct, dir });
    }
  }
  return out;
}

/** Elevation in metres at km, linear between the points of course.elevation (clamped at both ends). */
export function elevationAt(course, km) {
  const pts = course.elevation;
  if (km <= pts[0].km) return pts[0].m;
  if (km >= pts.at(-1).km) return pts.at(-1).m;
  const i = pts.findIndex((p) => p.km >= km);
  const a = pts[i - 1];
  const b = pts[i];
  return a.m + ((b.m - a.m) * (km - a.km)) / (b.km - a.km);
}
