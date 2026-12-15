// Camera heading along the route, smoothed so turns do not snap.
// The table is built once from the whole route and then looked up by km, so a seek to any km
// gives the same heading as playing up to it (needed for frame-exact video).
import { angleDiffDeg, lerpAngleDeg, normDeg, clamp } from './geo.js';

/**
 * Exponentially smooth a sequence of headings (degrees) taken at a fixed step.
 * Each step moves a fraction 1 - exp(-step/tau) along the shorter arc toward the target,
 * so a 90 or 180 degree change becomes a smooth swing over a few tau and never jumps.
 * With turnScaleDeg, tau grows with the remaining turn: tau * (1 + |turn| / turnScaleDeg).
 * A big turn (a U-turn) then swings at a bounded rate instead of whipping round.
 * @returns {Float64Array} headings in [0, 360)
 */
export function smoothAngles(targets, stepKm, tauKm, start = targets[0], { turnScaleDeg = Infinity } = {}) {
  const out = new Float64Array(targets.length);
  let h = normDeg(start);
  for (let i = 0; i < targets.length; i++) {
    const tau = tauKm * (1 + Math.abs(angleDiffDeg(h, targets[i])) / turnScaleDeg);
    h = lerpAngleDeg(h, targets[i], 1 - Math.exp(-stepKm / tau));
    out[i] = h;
  }
  return out;
}

/**
 * Heading table for a route.
 * target(k) = bearing of the chord from km to km + aheadKm; then smoothed with time constant tauKm.
 */
export function buildHeadingTable(route, { stepKm = 0.01, aheadKm = 0.12, tauKm = 0.07, turnScaleDeg = 60 } = {}) {
  const n = Math.floor(route.totalKm / stepKm) + 2;
  const targets = new Float64Array(n);
  for (let i = 0; i < n; i++) targets[i] = route.bearingAhead(i * stepKm, aheadKm);
  // Start on the first target so the camera does not swing at the start line.
  return { stepKm, values: smoothAngles(targets, stepKm, tauKm, targets[0], { turnScaleDeg }) };
}

/** Heading in degrees at km, interpolated along the shorter arc between table entries. */
export function headingAt(table, km) {
  const x = clamp(km / table.stepKm, 0, table.values.length - 1);
  const i = Math.min(Math.floor(x), table.values.length - 2);
  const t = x - i;
  return lerpAngleDeg(table.values[i], table.values[i + 1], t);
}

/** Largest heading change between neighbouring table entries, in degrees (a smoothness check). */
export function maxHeadingStep(table) {
  let m = 0;
  for (let i = 1; i < table.values.length; i++) m = Math.max(m, Math.abs(angleDiffDeg(table.values[i - 1], table.values[i])));
  return m;
}
