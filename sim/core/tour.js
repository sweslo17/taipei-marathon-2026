// Tour mode: video time -> km with a variable speed. Fast on plain stretches, slow near the points of interest.
// Pure functions: no DOM, no clock. The speed is smooth (a sum of bumps), so the camera never jerks.
import { clamp } from './geo.js';

const STEP_KM = 0.005;

/** Extra slowness of each kind of point of interest: weight w makes the camera (1 + w) times slower at its centre. */
export const POI_WEIGHTS = {
  start: { w: 5, sigmaKm: 0.22 },
  finish: { w: 8, sigmaKm: 0.16 },
  model: { w: 2.4, sigmaKm: 0.14 }, // a landmark with a 3D model
  roundabout: { w: 4, sigmaKm: 0.13 },
  bridge: { w: 2.6, sigmaKm: 0.18 },
  ramp: { w: 3, sigmaKm: 0.16 },
  top: { w: 3.5, sigmaKm: 0.22 },
  descent: { w: 3, sigmaKm: 0.2 },
  turnaround: { w: 5, sigmaKm: 0.1 },
  gate: { w: 3, sigmaKm: 0.1 },
  gel: { w: 1.6, sigmaKm: 0.08 },
  bottleneck: { w: 2.2, sigmaKm: 0.1 },
  checkpoint: { w: 2, sigmaKm: 0.07 },
  cheer: { w: 1.8, sigmaKm: 0.15 },
  final: { w: 1.6, sigmaKm: 0.4 },
};

/** Small models (a house, a medical table) earn a shorter stop than a big landmark: the tour has to finish in time. */
const MODEL_STOP_SCALE = { medical_post: 0.2, villa_white: 0.4, villa_tudor: 0.4, red_house: 0.45, gate_xiaonan: 0.5 };

/** A climb named like this is a viaduct ramp (the full course); any other is a bridge. */
const RAMP_NAME = /匝道|環東/;

const poi = (kind, km, label, scale = 1) => ({ kind, km, label, weight: POI_WEIGHTS[kind].w * scale, sigmaKm: POI_WEIGHTS[kind].sigmaKm });

/**
 * Points of interest from the data we already hold.
 * @param {object} p
 * @param {object} p.course data/course.json
 * @param {Array} p.points route points ({ km, kind, name })
 * @param {Array} p.gelKms km of the gel stations in the fuel plan
 * @param {Array} p.landmarks placed landmarks
 * @param {Array} p.cheerSpots
 * @param {Array} [p.checkpointsKm]
 */
export function buildPois({ course, points = [], gelKms = [], landmarks = [], cheerSpots = [], checkpointsKm = [] }) {
  const total = course.distanceKm;
  const out = [poi('start', 0, '起跑'), poi('finish', total, '終點'), poi('final', total - 0.5, '最後 1 公里')];
  for (const lm of landmarks) {
    if (lm.kind === 'viaduct' && /最高/.test(lm.name)) out.push(poi('top', lm.km, lm.name));
    if (!lm.hasModel || lm.kind === 'arch') continue;
    out.push(poi(lm.model === 'roundabout' ? 'roundabout' : 'model', lm.km, lm.name, (lm.distM > 300 ? 0.5 : 1) * (MODEL_STOP_SCALE[lm.model] ?? 1)));
  }
  for (const p of points) {
    if (p.kind === 'turnaround') out.push(poi('turnaround', p.km, p.name ?? '折返'));
    if (p.kind === 'floodgate') out.push(poi('gate', p.km, p.name ?? '水門'));
  }
  for (const km of gelKms) out.push(poi('gel', km, '補給膠'));
  for (const b of course.bottlenecks) {
    if (b.toKm - b.fromKm > 3) continue;
    out.push(poi('bottleneck', (b.fromKm + b.toKm) / 2, b.issue));
  }
  for (const g of course.grades) {
    const mid = (g.fromKm + g.toKm) / 2;
    if (g.gradePct >= 2) out.push(poi(RAMP_NAME.test(g.name) ? 'ramp' : 'bridge', mid, g.name));
    else if (g.gradePct <= -2) out.push(poi('descent', mid, g.name));
  }
  for (const km of checkpointsKm) out.push(poi('checkpoint', km, `${km} 公里檢查點`));
  for (const s of cheerSpots) {
    const len = s.toKm - s.fromKm;
    out.push({ ...poi('cheer', (s.fromKm + s.toKm) / 2, s.name, 0.6 + 0.4 * s.size), sigmaKm: Math.max(0.12, len * 0.3) });
  }
  return out.sort((a, b) => a.km - b.km);
}

/** Slowness at km: 1 on a plain stretch, more near points of interest. */
export function slownessAt(pois, km) {
  let s = 1;
  for (const p of pois) {
    const d = (km - p.km) / p.sigmaKm;
    if (Math.abs(d) < 4) s += p.weight * Math.exp(-0.5 * d * d);
  }
  return s;
}

/**
 * A tour of durationSec video seconds over totalKm.
 * time(km) is the integral of the slowness, scaled to the duration; kmAtTime() is its inverse.
 */
export function createTour(pois, { totalKm, durationSec }) {
  if (!(durationSec > 0) || !(totalKm > 0)) throw new RangeError('tour: durationSec and totalKm must be positive');
  const n = Math.ceil(totalKm / STEP_KM);
  const kms = new Float64Array(n + 1);
  const cum = new Float64Array(n + 1); // video seconds at kms[i]
  let acc = 0;
  for (let i = 0; i <= n; i++) {
    kms[i] = Math.min(totalKm, i * STEP_KM);
    if (i > 0) acc += ((slownessAt(pois, kms[i - 1]) + slownessAt(pois, kms[i])) / 2) * (kms[i] - kms[i - 1]);
    cum[i] = acc;
  }
  const scale = durationSec / acc;
  for (let i = 0; i <= n; i++) cum[i] *= scale;

  function kmAtTime(t) {
    const tt = clamp(t, 0, durationSec);
    let lo = 0;
    let hi = n;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= tt) lo = mid;
      else hi = mid;
    }
    const span = cum[hi] - cum[lo];
    return span > 0 ? kms[lo] + ((tt - cum[lo]) / span) * (kms[hi] - kms[lo]) : kms[lo];
  }

  function timeAtKm(km) {
    const k = clamp(km, 0, totalKm);
    const i = Math.min(n - 1, Math.floor(k / STEP_KM));
    const span = kms[i + 1] - kms[i];
    return span > 0 ? cum[i] + ((k - kms[i]) / span) * (cum[i + 1] - cum[i]) : cum[i];
  }

  /** Speed in km per video second at km. */
  const speedAt = (km) => 1 / (slownessAt(pois, km) * scale);

  return { durationSec, totalKm, kmAtTime, timeAtKm, speedAt, pois };
}

/** How far the camera turns toward a landmark at its peak: more for a landmark that stands farther from the road. */
export function swingAmplitude(lm) {
  if (Number.isFinite(lm.swingDeg)) return lm.swingDeg;
  return clamp((Math.atan(lm.distM / 140) * 180) / Math.PI, 14, 72);
}

/**
 * How far to turn the camera toward the landmarks (degrees, positive = clockwise = toward the right side).
 * A smooth bump around each modelled landmark that is off the road; bumps add up.
 */
export function swingAt(landmarks, km) {
  let sum = 0;
  let limit = 0;
  for (const lm of landmarks) {
    if (!lm.hasModel || lm.kind === 'arch' || lm.distM < 15 || lm.swing === false) continue;
    const amp = swingAmplitude(lm);
    const half = clamp(amp / 160, 0.2, 0.6); // a bigger turn takes more road, so the camera never whips round
    const d = Math.abs(km - lm.km) / half;
    if (d >= 1) continue;
    sum += (lm.side === 'left' ? -1 : 1) * amp * 0.5 * (1 + Math.cos(Math.PI * d));
    limit = Math.max(limit, amp);
  }
  return clamp(sum, -limit, limit);
}

/** Playback of a tour, with the same small interface as the plan player. */
export function createTourPlayer(tour) {
  const state = { t: 0, playing: false, holding: false, speed: 1 };
  return {
    state,
    tour,
    get km() {
      return tour.kmAtTime(state.t);
    },
    get atEnd() {
      return state.t >= tour.durationSec;
    },
    setSpeed(s) {
      state.speed = s;
    },
    play() {
      if (state.t >= tour.durationSec) state.t = 0;
      state.playing = true;
    },
    pause() {
      state.playing = false;
    },
    togglePlay() {
      if (state.playing) this.pause();
      else this.play();
    },
    hold(on) {
      state.holding = Boolean(on);
    },
    seekKm(km) {
      state.t = tour.timeAtKm(km);
    },
    seekSec(t) {
      state.t = clamp(t, 0, tour.durationSec);
    },
    tick(dt) {
      if (!(state.playing || state.holding) || !(dt > 0)) return false;
      const before = state.t;
      state.t = Math.min(tour.durationSec, state.t + dt * state.speed);
      if (state.t >= tour.durationSec) state.playing = false;
      return state.t !== before;
    },
  };
}
