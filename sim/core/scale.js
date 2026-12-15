// How big the figures are drawn. Readability, not realism: from a camera 40 m up a real runner is a dot.
// Everything that depends on figure size reads these numbers, so this is the one place to tune them.
//
// chase view at 1280x720: the viewer ("me") fills about 12 to 15 percent of the screen height and the others
// about three quarters of that. The first-person view stays life size.

/** Drawn size of a figure, as a multiple of a 1.8 m runner. self = the viewer, pack = everybody else. */
export const FIGURE_SCALE = {
  chase: { self: 6, pack: 4.5 },
  overview: { self: 9, pack: 6.5 },
  low: { self: 1, pack: 1 },
};

/** Room one figure needs on the road, per unit of scale: its stride along the route and its shoulders across. */
export const SPACING = { alongM: 0.95, lateralM: 0.7 };

/** The ring under the viewer's feet stops growing with the figure (it would cover the whole road). */
export const HALO_MAX_SCALE = 2.4;

/** Where the viewer's figure stands, for the "me" tag: metres above the feet to the top of the head, per unit of scale. */
export const HEAD_TOP_M = 1.95;

export const scalesFor = (viewId) => FIGURE_SCALE[viewId] ?? FIGURE_SCALE.chase;
