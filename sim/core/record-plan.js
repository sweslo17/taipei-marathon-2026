// Frame schedule for the video recorder: which km each frame shows. Pure functions.
//   'tour'     variable speed (core/tour.js): fast on plain stretches, slow near the points of interest.
//              The page owns the speed curve, so here only video time -> tour time is planned (tourFrameTimes).
//   'plan'     the runner follows the plan: video time is linear in chip time, so the video slows down
//              on climbs and speeds up on descents exactly like the plan's pace.
//   'distance' the runner moves at a constant km per video second.
import { clamp } from './geo.js';

export const KM_MODES = ['plan', 'distance']; // modes where this module decides the km of each frame
export const RECORD_MODES = ['tour', ...KM_MODES];

/** Number of frames for a video of durationSec at fps (at least 2, so the first and last km both appear). */
export function frameCount(durationSec, fps) {
  if (!(durationSec > 0) || !(fps > 0)) throw new RangeError('duration and fps must be positive');
  return Math.max(2, Math.round(durationSec * fps));
}

/**
 * @param {{ frames: number, fromKm: number, toKm: number, mode?: 'plan'|'distance',
 *           chipSecAtKm: (km:number)=>number, kmAtTime: (sec:number)=>number }} p
 * @returns {number[]} one km per frame, first = fromKm and last = toKm
 */
export function frameKms({ frames, fromKm, toKm, mode = 'plan', chipSecAtKm, kmAtTime }) {
  if (!KM_MODES.includes(mode)) throw new RangeError(`unknown record mode: ${mode}`);
  if (frames < 2) throw new RangeError('at least 2 frames');
  if (!(toKm > fromKm)) throw new RangeError('toKm must be larger than fromKm');
  const t0 = chipSecAtKm(fromKm);
  const t1 = chipSecAtKm(toKm);
  return Array.from({ length: frames }, (_, i) => {
    const f = i / (frames - 1);
    if (i === frames - 1) return toKm;
    return clamp(mode === 'plan' ? kmAtTime(t0 + (t1 - t0) * f) : fromKm + (toKm - fromKm) * f, fromKm, toKm);
  });
}

/**
 * Tour time (seconds into the tour) of every frame: linear from fromSec to toSec, so the first frame is the start
 * of the window and the last frame is its end (the finish line when the window is the whole tour).
 */
export function tourFrameTimes({ frames, fromSec, toSec }) {
  if (frames < 2) throw new RangeError('at least 2 frames');
  if (!(toSec > fromSec)) throw new RangeError('toSec must be larger than fromSec');
  return Array.from({ length: frames }, (_, i) => (i === frames - 1 ? toSec : fromSec + ((toSec - fromSec) * i) / (frames - 1)));
}

/** Video speed of frame i in km per video second (from its neighbours), for the HUD callout window. */
export function kmPerVideoSec(kms, i, fps) {
  const a = kms[Math.max(0, i - 1)];
  const b = kms[Math.min(kms.length - 1, i + 1)];
  const span = Math.min(kms.length - 1, i + 1) - Math.max(0, i - 1);
  return span > 0 ? ((b - a) / span) * fps : 0;
}

/** Round a pixel size down to an even number (H.264 with yuv420p needs even width and height). */
export const evenSize = (n) => Math.max(2, Math.floor(n / 2) * 2);
