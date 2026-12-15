// Which layout a screen gets, and how big the minimap is on it. Pure arithmetic on pixel numbers.
//
// A phone in portrait is narrow, a phone in landscape is short: both get the compact layout (a fixed HUD block on top, a fixed
// caption band and one control row at the bottom, the rest of the screen is the 3D view). Wider and taller screens get the full panels.

export const COMPACT_MAX_WIDTH = 600;
export const COMPACT_MAX_HEIGHT = 520;
/** The same test as a media query string (the page watches it; CSS uses the class the page sets). */
export const COMPACT_MEDIA = `(max-width: ${COMPACT_MAX_WIDTH}px), (max-height: ${COMPACT_MAX_HEIGHT}px)`;
/** In the default state at least this share of the screen height stays free for the 3D view: a portrait phone 60%, a landscape phone 50%. */
export const MIN_FREE_FRACTION = { portrait: 0.6, landscape: 0.5 };
/** The share that applies to a screen. */
export const minFreeFraction = ({ width, height }) => (width > height ? MIN_FREE_FRACTION.landscape : MIN_FREE_FRACTION.portrait);

export const isCompact = ({ width, height }) => width <= COMPACT_MAX_WIDTH || height <= COMPACT_MAX_HEIGHT;

/**
 * Where the captions go:
 * side: top right, wide screens. bottom: recordings. strip: a fixed two-line band over the control bar, portrait phones.
 * top: the same band beside the HUD, landscape phones.
 * @returns {'side' | 'bottom' | 'strip' | 'top'}
 */
export function captionDock({ width, height, record = false }) {
  if (record) return 'bottom';
  if (!isCompact({ width, height })) return 'side';
  return width > COMPACT_MAX_WIDTH ? 'top' : 'strip';
}

/** The box (CSS px) the minimap drawing must fit in. Compact screens show it as a sheet when opened: bigger, so the taps can be exact. */
export function minimapBox({ width, height, record = false }) {
  if (record) return { maxW: 250, maxH: 130 };
  if (isCompact({ width, height })) return { maxW: Math.max(150, Math.min(width - 32, 340)), maxH: Math.max(90, Math.min(190, height - 190)) };
  return { maxW: 300, maxH: 160 };
}

/** Share of the screen height that is the free band for the 3D view. */
export const freeFraction = ({ height, bandTop, bandBottom }) => Math.max(0, bandBottom - bandTop) / height;

/**
 * Where in the free band the runner stands (0 top .. 1 bottom). The band of a phone is short, and the aid sign and the "我" tag
 * stand above the runner, so the runner stands lower: 0.72 in portrait, 0.85 in landscape (the band there is only 230 px).
 * Wide screens and recordings keep 0.62.
 */
export function runnerInBand({ width, height, record = false }) {
  if (record || !isCompact({ width, height })) return 0.62;
  return width > COMPACT_MAX_WIDTH ? 0.85 : 0.72;
}
