// Colours used by the 3D scene and the HUD legend. Plain data.

/**
 * Ribbon colour by section id (the sections of data/course.json and data/half/course.json). A section id that both races
 * use (city, north, finish) has the same colour in both. dazhi is the half marathon's own section.
 */
export const SECTION_COLORS = {
  city: '#2563eb',
  north: '#15a34a',
  viaduct: '#ea580c',
  river: '#7c3aed',
  finish: '#db2777',
  dazhi: '#0891b2',
};

export const FALLBACK_SECTION_COLOR = '#2563eb';

/** Horizon haze of the map's sky: far objects blend toward it. */
export const FOG_COLOR = '#e6edf3';

/** Marker post colours by kind. */
export const MARKER_COLORS = {
  km: '#ffffff',
  km5: '#ffb300',
  turnaround: '#e91e63',
  gate: '#b71c1c',
  start: '#00c853',
  finish: '#212121',
};

export const RUNNER_COLORS = { body: '#c6ff00', halo: '#ffeb3b', beacon: '#fff176' }; // lime: stands out on every ribbon colour
export const DECK_COLOR = '#a9aeb5';
export const PIER_COLOR = '#8a9099';
