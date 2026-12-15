// Spectators: where the cheering groups stand, from data/cheer-spots.json. Pure functions.
import { rng } from './pack.js';
import { HALF_ROAD_M } from './placement.js';

/** How a spot's size (1 small, 2 medium, 3 big) turns into clusters of people along the kerb: a cluster every everyM metres, min..max people in it. */
export const SIZE_SPEC = {
  1: { everyM: 26, min: 5, max: 8 },
  2: { everyM: 17, min: 7, max: 11 },
  3: { everyM: 11, min: 9, max: 14 },
};
export const ROWS = 3; // people stand up to three deep
// Positions are in units of the figure's scale, so a crowd of big figures is as dense as one of small figures.
export const COLUMN_STEP = 0.5; // along the road between the people of a cluster
export const ROW_STEP = 0.46; // across: the next row
export const EDGE_GAP_M = 0.5; // between the ribbon's edge and the nearest shoulder
export const REACH = 0.32; // half the width of a figure with its arms up
export const KERB_M = HALF_ROAD_M + EDGE_GAP_M; // the road's edge plus the gap: the nearest a body may start

/** Metres from the course centre line to a person (positive = right of the running direction). Never inside the ribbon. */
export const lateralOf = (sign, row, jit, scale) => sign * (KERB_M + (REACH + row * ROW_STEP + jit * 0.25) * scale);
/** Metres along the route from the cluster's centre to a person. */
export const alongOf = (u, scale) => u * COLUMN_STEP * scale;

const POSE_WEIGHTS = [['wave', 0.26], ['pump', 0.18], ['jump', 0.16], ['flag', 0.14], ['one', 0.1], ['board', 0.1], ['idle', 0.06]];
const pickPose = (r) => {
  let acc = 0;
  for (const [pose, w] of POSE_WEIGHTS) {
    acc += w;
    if (r < acc) return pose;
  }
  return 'idle';
};
const ACCENTS = ['#e63946', '#1d6fd8', '#f4b400', '#2e9e5b', '#ffffff', '#ec407a'];

const hashOf = (text) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

/** Problems with the cheer-spot data, as strings. */
export function validateCheerSpots(data, totalKm) {
  const problems = [];
  for (const s of data.spots ?? []) {
    if (!(s.fromKm >= 0 && s.toKm <= totalKm && s.fromKm < s.toKm)) problems.push(`${s.id}: bad km range`);
    if (![1, 2, 3].includes(s.size)) problems.push(`${s.id}: size must be 1, 2 or 3`);
    if (![null, undefined, 'left', 'right'].includes(s.side)) problems.push(`${s.id}: bad side`);
    if (!s.basis) problems.push(`${s.id}: missing basis`);
    for (const q of data.quiet ?? []) {
      if (s.fromKm < q.toKm && s.toKm > q.fromKm) problems.push(`${s.id}: overlaps the quiet zone ${q.id}`);
    }
  }
  return problems;
}

/** True when the basis names a research line instead of a guess. */
export const isEvidence = (spot) => /research\/|^0\d-|\.md:\d+/.test(spot.basis ?? '');

/** The spot the viewer is inside at km (or null). */
export function cheerAt(spots, km) {
  return spots.find((s) => km >= s.fromKm && km <= s.toKm) ?? null;
}

/**
 * The clusters of people of one cheer spot, in km order. A cluster stands on one side of the course.
 * @returns {Array<{ id, spotId, km, sign: 1 | -1, cols, people: Array<{ u, row, jit, faceDeg, hash, pose, phase, accent }> }>}
 *   u is the place along the road in columns, faceDeg is relative to the running direction
 */
export function crowdClusters(spot) {
  const spec = SIZE_SPEC[spot.size] ?? SIZE_SPEC[1];
  const sides = spot.side ? [spot.side] : ['left', 'right'];
  const out = [];
  for (const side of sides) {
    const sign = side === 'right' ? 1 : -1;
    const rand = rng(hashOf(`${spot.id}:${side}`));
    let k = 0;
    for (let m = spot.fromKm * 1000 + (spec.everyM / 2) * (0.6 + rand() * 0.8); m < spot.toKm * 1000; m += spec.everyM * (0.85 + rand() * 0.3), k++) {
      const n = spec.min + Math.floor(rand() * (spec.max - spec.min + 1));
      const cols = Math.ceil(n / ROWS);
      const people = Array.from({ length: n }, (_, i) => ({
        u: Math.floor(i / ROWS) - (cols - 1) / 2 + (rand() - 0.5) * 0.4,
        row: i % ROWS,
        jit: rand(),
        faceDeg: sign * -90 + (rand() - 0.5) * 36,
        hash: Math.floor(rand() * 1e9),
        pose: pickPose(rand()),
        phase: rand() * 2 * Math.PI,
        accent: ACCENTS[Math.floor(rand() * ACCENTS.length)],
      }));
      out.push({ id: `${spot.id}:${sign > 0 ? 'R' : 'L'}${k}`, spotId: spot.id, km: m / 1000, sign, cols, people });
    }
  }
  return out.sort((a, b) => a.km - b.km);
}
