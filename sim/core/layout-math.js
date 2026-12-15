// Lens shift: move the picture up or down so the runner sits in the free band between the HUD and the controls.
// Pure arithmetic on pixel numbers; the stage applies the result as MapLibre padding.

const MAX_PADDING_FRACTION = 0.8;

/**
 * @param {{ runnerFrac: number, viewportH: number, bandTop: number, bandBottom: number, runnerInBand?: number }} p
 *   runnerFrac: runner's screen position without a shift (0 top .. 1 bottom);
 *   bandTop / bandBottom: the free area in px; runnerInBand: where in that band the runner should be (0 top .. 1 bottom).
 * @returns {{ top: number, bottom: number }} padding in px. Padding moves the view centre by half of its difference.
 */
export function lensShiftPadding({ runnerFrac, viewportH, bandTop, bandBottom, runnerInBand = 0.6 }) {
  const wantY = bandTop + (bandBottom - bandTop) * runnerInBand;
  const shift = wantY - runnerFrac * viewportH; // positive: move the picture down
  const cap = viewportH * MAX_PADDING_FRACTION;
  const pad = Math.min(cap, Math.abs(2 * shift));
  return shift >= 0 ? { top: Math.round(pad), bottom: 0 } : { top: 0, bottom: Math.round(pad) };
}
