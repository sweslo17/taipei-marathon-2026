// Which layout a screen gets, and how big the minimap is on it. Pure arithmetic on pixel numbers.
//
// A phone in portrait is narrow, a phone in landscape is short: both get the compact layout (one slim bar on top,
// one control bar at the bottom, the rest of the screen is the 3D view). Wider and taller screens get the full panels.

export const COMPACT_MAX_WIDTH = 600;
export const COMPACT_MAX_HEIGHT = 520;
/** The same test as a media query string (the page watches it; CSS uses the class the page sets). */
export const COMPACT_MEDIA = `(max-width: ${COMPACT_MAX_WIDTH}px), (max-height: ${COMPACT_MAX_HEIGHT}px)`;
/** In the default state at least this share of the screen height stays free for the 3D view. */
export const MIN_FREE_FRACTION = 0.55;

export const isCompact = ({ width, height }) => width <= COMPACT_MAX_WIDTH || height <= COMPACT_MAX_HEIGHT;

/**
 * Where the caption strip goes:
 * side: top right, wide screens. bottom: recordings. strip: one line over the control bar, portrait phones.
 * top: one line beside the HUD, landscape phones.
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
