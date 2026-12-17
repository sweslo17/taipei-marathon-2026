// The finish fireworks: a fixed show that is a pure function of time. No clock, no random numbers at run time, so the
// same position in the video (or the same seek) always gives the same sky. Pure functions.
//
// Positions are metres east, north and up from the centre of the show (the stadium, or the road past the finish line).
// A particle is 8 floats:
// x y z size r g b a (size is the diameter in metres; colour and alpha are for additive blending).
import { rng } from './pack.js';
import { smoothstep } from './geo.js';

export const PARTICLE_FLOATS = 8;
export const MAX_PARTICLES = 4200;

/**
 * The teaser: a few small bursts in the last leadKm before the finish line. Their age follows the km, not the clock.
 * The distances are counted back from the finish, so that every race has its teaser.
 */
export const TEASER = { leadKm: 0.195, spanSec: 6 };
/** The km where the teaser starts on a course of totalKm. */
export const teaserFromKm = (totalKm) => totalKm - TEASER.leadKm;

function needTotal(totalKm) {
  if (!(totalKm > TEASER.leadKm)) throw new RangeError('fireworks: totalKm (the length of the course) is required');
  return totalKm;
}

const TAU = Math.PI * 2;
const GRAVITY = 9.8;
const DRAG = 1.5; // per second
const RISE_SEC = 0.95;

const COLOR = {
  red: [1, 0.28, 0.22], gold: [1, 0.8, 0.28], green: [0.32, 1, 0.5], blue: [0.38, 0.62, 1],
  white: [1, 0.96, 0.9], pink: [1, 0.38, 0.78], violet: [0.72, 0.5, 1], orange: [1, 0.58, 0.18],
};

/**
 * One shell: it rises from the ground, bursts at (x, y, alt) and its sparks fall.
 * kind: peony (a ball), ring (a flat ring, tilted), willow (slow golden sparks that droop)
 */
const ALT = 0.74; // the whole show is a little lower than the numbers below say: the camera must see all of it
const shell = (launchT, x, y, alt, color, kind = 'peony', extra = {}) => ({
  launchT, x, y, alt: alt * ALT, color: COLOR[color], kind, count: 130, speed: 58, lifeSec: 2.6, size: 4.2, tilt: 0.5, ...extra,
});

/** The main show: nine groups of shells over about eight seconds, then the sparks fall. */
export const SHOW_SHELLS = [
  shell(0.0, 0, 0, 96, 'red'),
  shell(0.9, -26, 10, 82, 'gold', 'willow', { count: 130, lifeSec: 3.0, speed: 46 }),
  shell(1.5, 32, -14, 108, 'blue'),
  shell(2.5, -42, -10, 118, 'green', 'ring', { count: 80, tilt: 0.7 }),
  shell(2.9, 16, 26, 90, 'pink'),
  shell(3.9, 0, 2, 132, 'white', 'peony', { count: 150, speed: 66, size: 4.8 }),
  shell(4.3, -36, 22, 102, 'orange', 'willow', { count: 130, lifeSec: 3.0, speed: 46 }),
  shell(4.7, 42, 6, 112, 'violet', 'ring', { count: 80, tilt: 0.35 }),
  // the finale: a volley
  shell(5.4, -20, -8, 78, 'red', 'peony', { count: 100 }),
  shell(5.6, 24, 12, 92, 'gold', 'peony', { count: 100 }),
  shell(5.8, -4, 28, 122, 'green', 'peony', { count: 100 }),
  shell(6.0, 38, -22, 100, 'blue', 'peony', { count: 100 }),
  shell(6.1, -38, 4, 106, 'pink', 'peony', { count: 100 }),
  shell(6.3, 0, 0, 128, 'gold', 'willow', { count: 180, lifeSec: 3.2, speed: 62, size: 4.8 }),
];

/** Small bursts for the teaser. at = how far along the lead-in (0 to 1) the shell is fired. */
export const TEASER_SHELLS = [
  { at: 0.1, ...shell(0, -14, 8, 42, 'gold', 'peony', { count: 50, speed: 30, lifeSec: 2.0, size: 3.0 }) },
  { at: 0.36, ...shell(0, 16, -8, 48, 'red', 'peony', { count: 50, speed: 30, lifeSec: 2.0, size: 3.0 }) },
  { at: 0.6, ...shell(0, -6, 18, 44, 'blue', 'peony', { count: 56, speed: 32, lifeSec: 2.0, size: 3.0 }) },
  { at: 0.84, ...shell(0, 12, 6, 52, 'green', 'ring', { count: 48, speed: 32, lifeSec: 2.0, size: 3.0 }) },
];

/** When the last spark has gone out, in seconds from the start of the show. */
export const SHOW_END_SEC = Math.max(...SHOW_SHELLS.map((s) => s.launchT + RISE_SEC + s.lifeSec));
/** How long the video holds on the finish: the whole show and a moment of quiet sky. */
export const FINISH_HOLD_SEC = Math.ceil((SHOW_END_SEC + 0.8) * 2) / 2;

/** Teaser age in seconds for a shell at km (negative: not fired yet). */
export const teaserAge = (km, at, finishT, totalKm) => {
  const p = Math.min(1, Math.max(0, (km - teaserFromKm(needTotal(totalKm))) / TEASER.leadKm));
  return (p - at) * TEASER.spanSec + (finishT ?? 0);
};

/**
 * How much the scene darkens for the show (0 = daylight, DUSK_MAX = dusk): the colours of the sparks only show against a
 * darker sky. It starts with the small bursts before the line, deepens as the show begins and lifts when the last spark is out.
 */
export const DUSK_MAX = 0.58;
const TEASER_DUSK = 0.3;
export function duskAt({ km, finishT = null, totalKm }) {
  const lead = smoothstep(teaserFromKm(needTotal(totalKm)), totalKm, km) * TEASER_DUSK;
  if (finishT === null || finishT === undefined) return lead;
  const deepen = Math.max(lead, DUSK_MAX * smoothstep(0, 1.4, finishT));
  return deepen * (1 - smoothstep(SHOW_END_SEC - 0.6, SHOW_END_SEC + 0.6, finishT));
}

/** The show is over: the page offers to play it again. */
export const hasEnded = (finishT) => finishT !== null && finishT !== undefined && finishT > SHOW_END_SEC;

// ---------------------------------------------------------------------------------------------------------------

const scratch = new Float32Array(MAX_PARTICLES * PARTICLE_FLOATS);

/** Sparks of one shell: unit directions, fixed by the shell's position so that they never change between frames. */
const sparkCache = new Map();
function sparksOf(s) {
  const key = `${s.kind}:${s.count}:${s.x}:${s.y}:${s.alt}:${s.tilt}`;
  let list = sparkCache.get(key);
  if (list) return list;
  const rand = rng(Math.abs(Math.round(s.x * 31 + s.y * 17 + s.alt * 7 + s.count)) + 99);
  list = [];
  for (let i = 0; i < s.count; i++) {
    let dir;
    if (s.kind === 'ring') {
      const a = (i / s.count) * TAU;
      // a ring in a plane that is tilted around the east-west axis (and turned a little around the vertical)
      dir = [Math.cos(a), Math.sin(a) * Math.cos(s.tilt), Math.sin(a) * Math.sin(s.tilt)];
    } else {
      const z = 1 - (2 * (i + 0.5)) / s.count;
      const r = Math.sqrt(1 - z * z);
      const phi = i * 2.399963;
      dir = [r * Math.cos(phi), r * Math.sin(phi), z];
    }
    const k = s.kind === 'ring' ? 1 : 0.72 + 0.28 * rand();
    list.push({ dir, k, phase: rand() * TAU, tint: rand() });
  }
  sparkCache.set(key, list);
  return list;
}

function push(out, n, x, y, z, size, c, a) {
  if (n >= MAX_PARTICLES || a <= 0.004 || size <= 0) return n;
  const o = n * PARTICLE_FLOATS;
  out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = size; out[o + 4] = c[0]; out[o + 5] = c[1]; out[o + 6] = c[2]; out[o + 7] = a;
  return n + 1;
}

const mixWhite = (c, t) => [c[0] + (1 - c[0]) * t, c[1] + (1 - c[1]) * t, c[2] + (1 - c[2]) * t];

/** Position (relative to the burst) of a spark that left the burst point at velocity v, tau seconds ago: drag and gravity. */
export function sparkAt(v, tau, willow) {
  const k = willow ? DRAG * 1.15 : DRAG;
  const g = willow ? GRAVITY * 1.1 : GRAVITY * 0.7;
  const e = (1 - Math.exp(-k * tau)) / k;
  return [v[0] * e, v[1] * e, v[2] * e - (g / k) * (tau - e)];
}

function addShell(out, n, s, age, scale = 1) {
  if (age < 0) return n;
  const rise = RISE_SEC;
  if (age < rise) {
    // the rocket going up, with a trail of dots
    const at = (a) => s.alt * (1 - (1 - Math.min(1, Math.max(0, a / rise))) ** 2);
    const wob = (a) => Math.sin(a * 9) * 0.5;
    n = push(out, n, s.x + wob(age), s.y, at(age), 1.9 * scale, [1, 0.95, 0.8], 1);
    for (let k = 1; k <= 8; k++) {
      const a = age - k * 0.045;
      if (a < 0) break;
      n = push(out, n, s.x + wob(a), s.y, at(a), 1.5 * scale * (1 - k / 11), [1, 0.62, 0.22], (1 - k / 9) * 0.85);
    }
    return n;
  }
  const tau = age - rise;
  if (tau > s.lifeSec) return n;
  const willow = s.kind === 'willow';
  const life = s.lifeSec;
  if (tau < 0.22) n = push(out, n, s.x, s.y, s.alt, 34 * scale * (1 - tau / 0.22), mixWhite(s.color, 0.6), 1 - tau / 0.22); // the flash
  const v0 = s.speed * (willow ? 0.8 : 1);
  for (const sp of sparksOf(s)) {
    const v = [sp.dir[0] * v0 * sp.k, sp.dir[1] * v0 * sp.k, sp.dir[2] * v0 * sp.k];
    const tint = willow ? [1, 0.78 + 0.1 * sp.tint, 0.3] : mixWhite(s.color, 0.25 * sp.tint);
    for (let trail = 0; trail < 3; trail++) {
      const t = tau - trail * 0.075;
      if (t < 0) break;
      const [dx, dy, dz] = sparkAt(v, t, willow);
      const fade = Math.max(0, 1 - t / life) ** 1.4 * (0.78 + 0.22 * Math.sin(t * 28 + sp.phase));
      const w = trail === 0 ? 1 : trail === 1 ? 0.5 : 0.26;
      n = push(out, n, s.x + dx, s.y + dy, s.alt + dz, s.size * scale * (1 - 0.45 * (t / life)) * (trail === 0 ? 1 : 0.75), tint, fade * w);
    }
  }
  return n;
}

/**
 * The sky at this moment.
 * @param {{ km: number, finishT: number | null, totalKm: number }} p km of the viewer; finishT = seconds since the runner
 *   reached the finish (null before); totalKm = the length of the course
 * @returns {{ data: Float32Array, count: number }} data is reused by the next call: use it before calling again
 */
export function fireworksAt({ km, finishT = null, totalKm }) {
  let n = 0;
  if (km >= teaserFromKm(needTotal(totalKm))) {
    for (const t of TEASER_SHELLS) n = addShell(scratch, n, t, teaserAge(km, t.at, finishT, totalKm), 1);
  }
  if (finishT !== null && finishT >= 0) {
    for (const s of SHOW_SHELLS) n = addShell(scratch, n, s, finishT - s.launchT, 1);
  }
  return { data: scratch.subarray(0, n * PARTICLE_FLOATS), count: n };
}
