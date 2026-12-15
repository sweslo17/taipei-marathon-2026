// Km <-> chip-time mapping and playback stepping, driven by the plan's profile. Pure functions.
import { timeAtKm } from '../../src/domain/pace-model.js';
import { clamp } from './geo.js';

/** Playback speeds offered by the page: N x real time. */
export const SPEEDS = [1, 10, 30, 60, 120];

/** The speed after `current` in the order the speed button cycles through: the SPEEDS, then 'tour', then the first again. */
export function nextSpeed(current) {
  const order = [...SPEEDS, 'tour'];
  const i = order.indexOf(current);
  return order[(i + 1) % order.length]; // an unknown value starts at the first
}

/** Chip time (s) at km. Same function the main page uses. */
export const chipSecAtKm = (plan, km) => timeAtKm(plan, clamp(km, 0, plan.profile.at(-1).km));

/** Distance (km) reached at chip time sec: the inverse of timeAtKm. Clamped to the course. */
export function kmAtTime(plan, sec) {
  const prof = plan.profile;
  if (sec <= 0) return 0;
  const last = prof.at(-1);
  if (sec >= last.cumChipSec) return last.km;
  let lo = 0;
  let hi = prof.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (prof[mid].cumChipSec <= sec) lo = mid;
    else hi = mid;
  }
  const a = prof[lo];
  const b = prof[hi];
  return a.km + ((b.km - a.km) * (sec - a.cumChipSec)) / (b.cumChipSec - a.cumChipSec);
}

/** Pace (s/km) at km from the 100 m profile around it. */
export function secPerKmAt(plan, km) {
  const prof = plan.profile;
  const k = clamp(km, 0, prof.at(-1).km);
  let lo = 0;
  let hi = prof.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (prof[mid].km <= k) lo = mid;
    else hi = mid;
  }
  return (prof[hi].cumChipSec - prof[lo].cumChipSec) / (prof[hi].km - prof[lo].km);
}

/** How fast the runner covers the course on screen, in km per wall-clock second, at a speed multiplier. */
export const kmPerWallSec = (plan, km, speed) => speed / secPerKmAt(plan, km);

/** Chip time after dtSec of wall-clock time at the given speed, kept inside [0, target]. */
export const advanceRaceSec = (plan, raceSec, dtSec, speed) =>
  clamp(raceSec + dtSec * speed, 0, plan.profile.at(-1).cumChipSec);
