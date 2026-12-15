// The viewer's own adjustment of the follow camera: zoom, orbit and tilt around the runner. Pure functions.
//
// The offset is a small value (zoom, yaw, pitch) that sits on top of a view preset. The follow loop still places the
// runner and the camera every frame from the km; offsetView() turns preset + offset into the numbers it uses, so the
// offset stays while the runner moves, never changes the runner's km, and never fights the loop (there is only one
// writer of the camera). The recorder passes no offset.
import { RUNNER_CHEST_M } from './camera-rig.js';
import { clamp, normDeg } from './geo.js';

const DEG = Math.PI / 180;

export const DEFAULT_OFFSET = Object.freeze({ zoom: 1, yawDeg: 0, pitchDeg: 0 });

export const LIMITS = {
  minDistM: 4.5, // near first person
  maxDistM: 640, // a high overview
  minZoom: 0.05,
  maxZoom: 9,
  pitchMinDeg: -45,
  pitchMaxDeg: 60,
  minElevDeg: 3, // the camera never goes below this angle over the runner's chest ...
  maxElevDeg: 86, // ... or straight overhead
  minCamHeightM: 3.6, // MapLibre clips what is nearer than its near plane: a camera lower than this loses the road under it
};

/** Pixels of mouse drag per degree: dragging the scene sideways turns it, dragging down tips the camera over. */
export const YAW_PER_PX = 0.35;
export const PITCH_PER_PX = 0.22;
const WHEEL_K = { pixel: 0.0012, line: 0.04, pinch: 0.012 };

const EPS = 1e-6;
export const isDefault = (o) => Math.abs(o.zoom - 1) < EPS && Math.abs(o.yawDeg) < 1e-3 && Math.abs(o.pitchDeg) < 1e-3;

const pivotOf = (view) => view.chestM ?? RUNNER_CHEST_M;
/** Distance from the runner's chest to the preset camera, and its elevation angle (degrees). */
function baseOf(view) {
  const up = view.heightM - pivotOf(view);
  return { dist: Math.hypot(view.backM, up), elev: Math.atan2(up, view.backM) / DEG };
}

/** Keep an offset inside what makes sense for this preset (the zoom limit is a distance, so it depends on the preset). */
export function clampOffset(o, view) {
  const { dist } = baseOf(view);
  return {
    zoom: clamp(o.zoom, Math.max(LIMITS.minZoom, LIMITS.minDistM / dist), Math.min(LIMITS.maxZoom, LIMITS.maxDistM / dist)),
    yawDeg: ((((o.yawDeg + 180) % 360) + 360) % 360) - 180, // wrap, so that a long drag never ends up "far away" from the default
    pitchDeg: clamp(o.pitchDeg, LIMITS.pitchMinDeg, LIMITS.pitchMaxDeg),
  };
}

/** Drag by (dxPx, dyPx): the scene follows the pointer sideways; dragging down raises the camera. */
export function orbit(o, { dxPx, dyPx }, view) {
  return clampOffset({ ...o, yawDeg: o.yawDeg + dxPx * YAW_PER_PX, pitchDeg: o.pitchDeg + dyPx * PITCH_PER_PX }, view);
}

/** Multiply the follow distance: factor above 1 zooms out. */
export function zoomBy(o, factor, view) {
  return clampOffset({ ...o, zoom: o.zoom * factor }, view);
}

/** Zoom factor of a wheel event: a mouse notch is about 13 percent, a trackpad pinch (ctrlKey) is finer. */
export function wheelFactor({ deltaY = 0, deltaMode = 0, ctrlKey = false }) {
  const k = ctrlKey ? WHEEL_K.pinch : deltaMode === 1 ? WHEEL_K.line : WHEEL_K.pixel;
  return Math.exp(clamp(deltaY, -400, 400) * k);
}

/** Zoom factor of a two-finger pinch: fingers spreading (ratio above 1) zoom in. */
export const pinchFactor = (prevDistPx, nowDistPx) => (nowDistPx > 1 && prevDistPx > 1 ? prevDistPx / nowDistPx : 1);

/** Figures stay readable when the camera moves away and keep a sane size when it comes close. */
export function figureScaleFor(base, zoom) {
  const mult = zoom > 1 ? zoom ** 0.3 : Math.max(zoom, 0.2);
  return Math.max(1, base * mult);
}

/**
 * The view the follow loop uses: the preset with the offset applied. The runner's position is not part of it.
 * Zoom scales the whole rig (camera and look-at point) around the runner; pitch moves the camera up or down on its
 * circle around the runner's chest; yaw is returned separately (the loop adds it to the heading).
 * @returns {object} a view with the same fields as a preset, plus yawDeg
 */
export function offsetView(view, offset) {
  const o = clampOffset(offset ?? DEFAULT_OFFSET, view);
  if (isDefault(o)) return { ...view, yawDeg: 0 };
  const pivot = pivotOf(view);
  const base = baseOf(view);
  const dist = base.dist * o.zoom;
  const elev = clamp(base.elev + o.pitchDeg, LIMITS.minElevDeg, LIMITS.maxElevDeg);
  let up = dist * Math.sin(elev * DEG);
  let back = dist * Math.cos(elev * DEG);
  if (pivot + up < LIMITS.minCamHeightM) {
    up = LIMITS.minCamHeightM - pivot;
    back = Math.sqrt(Math.max(1, dist * dist - up * up));
  }
  return {
    ...view,
    backM: back,
    heightM: pivot + up,
    aheadM: view.aheadM * o.zoom,
    markerM: o.zoom < 0.45 ? 0 : view.markerM, // the arrow over the head would be a cone in the lens from this close
    selfScale: figureScaleFor(view.selfScale ?? 1, o.zoom),
    packScale: figureScaleFor(view.packScale ?? 1, o.zoom),
    yawDeg: normDeg(o.yawDeg) > 180 ? normDeg(o.yawDeg) - 360 : normDeg(o.yawDeg),
  };
}
