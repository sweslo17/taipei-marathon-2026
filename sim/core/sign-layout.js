// Where the big aid station sign goes on the screen. Pure geometry in CSS px: no DOM here.
// The sign wants to hang over its pole. When the pole top is behind the HUD or off the top of the screen, the sign
// moves sideways first, then down, then shrinks a little, and it always stays above the viewer's head tag.

export const EDGE_PX = 8;
/** Room above the sign for its bob and its hop (see signs.js). */
export const MOTION_PX = 16;
export const SCALES = [1, 0.9, 0.8, 0.7];
/** How far below the limit the sign may reach when nothing fits above it. */
export const LOWEST_SLACK_PX = 70;

const hits = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
export const boxOf = ({ x, y, w, h }) => ({ left: x - w / 2, right: x + w / 2, top: y - h, bottom: y });

/**
 * Move a box off the rectangles it hits: to the side first (the nearest free spot), else down under the rectangle.
 * The box is { x, y, w, h } with (x, y) the middle of its bottom edge. Returns { x, y, free }.
 */
export function clearOf(box, obstacles, { viewW, lowestY }) {
  const { x, y, w, h } = box;
  const free = (cx, by) => !obstacles.some((o) => hits(boxOf({ x: cx, y: by, w, h }), o));
  if (free(x, y)) return { x, y, free: true };
  const sides = [];
  for (const o of obstacles) {
    if (hits(boxOf(box), o)) sides.push(o.left - EDGE_PX - w / 2, o.right + EDGE_PX + w / 2);
  }
  const ok = sides.filter((cx) => cx - w / 2 >= EDGE_PX && cx + w / 2 <= viewW - EDGE_PX && free(cx, y)).sort((a, b) => Math.abs(a - x) - Math.abs(b - x));
  if (ok.length) return { x: ok[0], y, free: true };
  for (const o of [...obstacles].sort((a, b) => a.bottom - b.bottom)) {
    if (!hits(boxOf(box), o)) continue;
    const by = o.bottom + EDGE_PX + h;
    if (by <= lowestY && free(x, by)) return { x, y: by, free: true };
  }
  return { x, y, free: false };
}

/**
 * @param {{ x: number, y: number, w: number, h: number }} want the pole top on screen (x, y) and the size of the sign at scale 1
 * @param {object} frame
 * @param {Array<{ left, top, right, bottom }>} frame.obstacles HUD, caption strip, controls
 * @param {number} frame.viewW
 * @param {number} frame.lowestY the sign stays above this screen height (the viewer's head tag)
 * @param {number} [frame.minTop] the top edge of the sign stays under this screen height (under the HUD, on a phone)
 * @returns {{ x: number, y: number, scale: number, free: boolean }} (x, y) is the middle of the bottom edge
 */
export function fitSign(want, { obstacles, viewW, lowestY, minTop = 0 }) {
  // First keep clear of everything. When the free band is too small (a phone), the sign may cover the top of the
  // viewer's head tag, and then the figure's head, before it covers anything else.
  let last = null;
  for (const slack of [0, LOWEST_SLACK_PX]) {
    for (const scale of SCALES) {
      const w = want.w * scale;
      const h = want.h * scale;
      const limit = lowestY + slack;
      const x = Math.min(Math.max(want.x, w / 2 + EDGE_PX), Math.max(viewW - w / 2 - EDGE_PX, w / 2 + EDGE_PX));
      const top = Math.max(EDGE_PX, minTop) + MOTION_PX;
      const y = Math.min(Math.max(want.y, top + h), Math.max(limit, top + h));
      const spot = clearOf({ x, y, w, h }, obstacles, { viewW, lowestY: Math.max(limit, top + h) });
      last = { x: spot.x, y: spot.y, scale, free: spot.free && spot.y <= Math.max(limit, top + h) + 0.5 };
      if (last.free && spot.y <= limit + 0.5) return last;
    }
  }
  return { ...last, free: false };
}
