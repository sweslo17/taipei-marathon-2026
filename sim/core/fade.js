// Distance fade for everything we draw on top of the map (models, crowds, signs, labels). Pure functions.
//
// MapLibre draws the base map only up to its far plane: about 450 m ahead of the chase camera, 850 m in the high view.
// Beyond it there is no ground, no road and no building. A model drawn there would float over the sky, so every custom
// object fades out inside that distance. The band is a fraction of the far plane, which follows the pitch and the zoom.

/** The fade starts at this fraction of the far plane and is over at the end fraction. */
import { smoothstep } from './geo.js';

export const FADE_START = 0.55;
export const FADE_END = 0.86;

/** How much of the fog colour a fading object takes on: it hazes out like the map does toward its horizon. */
export const HAZE_MAX = 0.6;

/**
 * @param {number} depth distance along the view axis (the w of the clip position)
 * @param {number} farZ the map's far plane, in the same unit
 * @returns {number} 1 = fully visible, 0 = gone
 */
export function fadeAt(depth, farZ, start = FADE_START, end = FADE_END) {
  if (!(farZ > 0) || !Number.isFinite(depth)) return 1;
  return 1 - smoothstep(start * farZ, end * farZ, depth);
}

/** The distance in metres at which an object is gone, for a far plane of farZ pixels at this many metres per pixel. */
export const goneAtM = (farZ, metresPerPx, end = FADE_END) => farZ * metresPerPx * end;

/**
 * After a jump the models wait for the tiles: reveal runs from 0 to 1 over rampSec once they are loaded.
 * @param {number} reveal current value
 * @param {number} dtSec
 * @param {boolean} ready the tiles around the camera are loaded
 */
export function stepReveal(reveal, dtSec, ready, rampSec = 0.35) {
  if (!ready) return reveal;
  return Math.min(1, reveal + Math.max(0, dtSec) / rampSec);
}
