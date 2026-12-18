(function () {
"use strict";
var __defs = {
"sim/core/geo.js": function (exports, __require) {
// Geometry helpers on [lon, lat] pairs. Pure functions: no DOM, no MapLibre.

const EARTH_RADIUS_M = 6371008.8;
const RAD = Math.PI / 180;
/** Metres per degree of latitude (spherical earth, same radius as the haversine below). */
const M_PER_DEG_LAT = EARTH_RADIUS_M * RAD;

/** Metres per degree of longitude at a latitude. */
const mPerDegLon = (latDeg) => M_PER_DEG_LAT * Math.cos(latDeg * RAD);

/** Angle in degrees -> [0, 360). */
const normDeg = (d) => ((d % 360) + 360) % 360;

/** Signed shortest turn from `from` to `to`, in [-180, 180). Exactly opposite headings give -180. */
const angleDiffDeg = (from, to) => ((((to - from) % 360) + 540) % 360) - 180;

/** Move from angle `a` toward `b` by fraction t along the shorter arc. Result in [0, 360). */
const lerpAngleDeg = (a, b, t) => normDeg(a + angleDiffDeg(a, b) * t);

/** Great-circle distance in metres. */
function haversineM([lon1, lat1], [lon2, lat2]) {
  const h =
    Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 +
    Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(((lon2 - lon1) * RAD) / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Initial compass bearing from a to b in degrees (0 = north, 90 = east). */
function bearingDeg([lon1, lat1], [lon2, lat2]) {
  const y = Math.sin((lon2 - lon1) * RAD) * Math.cos(lat2 * RAD);
  const x =
    Math.cos(lat1 * RAD) * Math.sin(lat2 * RAD) -
    Math.sin(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.cos((lon2 - lon1) * RAD);
  return normDeg(Math.atan2(y, x) / RAD);
}

/** Point reached from `from` after distM metres on a bearing (great circle). */
function destination([lon, lat], bearing, distM) {
  const d = distM / EARTH_RADIUS_M;
  const b = bearing * RAD;
  const phi1 = lat * RAD;
  const phi2 = Math.asin(Math.sin(phi1) * Math.cos(d) + Math.cos(phi1) * Math.sin(d) * Math.cos(b));
  const lam2 =
    lon * RAD + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(phi1), Math.cos(d) - Math.sin(phi1) * Math.sin(phi2));
  return [((lam2 / RAD + 540) % 360) - 180, phi2 / RAD];
}

/**
 * Local flat frame around an origin: lon/lat <-> east/north metres.
 * Good to well under a metre over the few km this course spans.
 */
function localFrame([lon0, lat0]) {
  const kx = mPerDegLon(lat0);
  return {
    toXY: ([lon, lat]) => [(lon - lon0) * kx, (lat - lat0) * M_PER_DEG_LAT],
    toLonLat: ([x, y]) => [lon0 + x / kx, lat0 + y / M_PER_DEG_LAT],
  };
}

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/** 0 below a, 1 above b, a smooth S curve between (a >= b is a step at b). */
function smoothstep(a, b, x) {
  if (!(b > a)) return x >= b ? 1 : 0;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

exports.EARTH_RADIUS_M = EARTH_RADIUS_M;
exports.M_PER_DEG_LAT = M_PER_DEG_LAT;
exports.mPerDegLon = mPerDegLon;
exports.normDeg = normDeg;
exports.angleDiffDeg = angleDiffDeg;
exports.lerpAngleDeg = lerpAngleDeg;
exports.haversineM = haversineM;
exports.bearingDeg = bearingDeg;
exports.destination = destination;
exports.localFrame = localFrame;
exports.clamp = clamp;
exports.smoothstep = smoothstep;
},
"sim/core/route-model.js": function (exports, __require) {
// Route model: the course geometry from data/route.geojson, addressed by km.
// Pure functions over parsed GeoJSON: no DOM, no MapLibre.
const __imp0 = __require("sim/core/geo.js"); const { bearingDeg, haversineM, clamp, localFrame } = __imp0;

const MIN_CHORD_M = 1; // a bearing from points closer than this is meaningless

/**
 * Smooth a [lon, lat, ele] polyline with a triangular kernel of +-halfWindowM metres along the path.
 * The kernel shrinks toward both ends, so the first and last vertex stay where they are.
 * A GPS-derived line wobbles a few metres either side of the road; this takes that out of the drawn ribbon.
 */
function smoothCoords(coords, halfWindowM) {
  if (!(halfWindowM > 0) || coords.length < 3) return coords.map((c) => [...c]);
  const frame = localFrame(coords[0]);
  const xy = coords.map(frame.toXY);
  const s = [0];
  for (let i = 1; i < xy.length; i++) s.push(s[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
  const total = s.at(-1);
  return coords.map((c, i) => {
    const w = Math.min(halfWindowM, s[i], total - s[i]);
    if (!(w > 0)) return [...c];
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let sw = 0;
    for (let j = i; j >= 0 && s[i] - s[j] < w; j--) accumulate(j);
    for (let j = i + 1; j < xy.length && s[j] - s[i] < w; j++) accumulate(j);
    function accumulate(j) {
      const k = 1 - Math.abs(s[j] - s[i]) / w;
      sx += xy[j][0] * k;
      sy += xy[j][1] * k;
      sz += coords[j][2] * k;
      sw += k;
    }
    const [lon, lat] = frame.toLonLat([sx / sw, sy / sw]);
    return [lon, lat, sz / sw];
  });
}

/**
 * @param {object} geojson FeatureCollection with one LineString ([lon, lat, ele] per vertex,
 *   properties.km[] cumulative marker km, properties.deckM[] running surface above ground)
 *   and Point features (kind: start | finish | km | aid | turnaround | floodgate | section).
 * @param {{ smoothM?: number }} [opts] smoothM: smooth the line over +-smoothM metres (see smoothCoords)
 */
function createRoute(geojson, { smoothM = 0 } = {}) {
  const line = geojson?.features?.find((f) => f.geometry?.type === 'LineString');
  if (!line) throw new RangeError('route: no LineString feature');
  const raw = line.geometry.coordinates;
  const coords = smoothM > 0 ? smoothCoords(raw, smoothM) : raw;
  const { km, deckM } = line.properties ?? {};
  if (!Array.isArray(km) || km.length !== coords.length) throw new RangeError('route: properties.km must match the vertices');
  if (!Array.isArray(deckM) || deckM.length !== coords.length) throw new RangeError('route: properties.deckM must match the vertices');
  if (coords.length < 2) throw new RangeError('route: need at least two vertices');
  for (let i = 1; i < km.length; i++) if (!(km[i] > km[i - 1])) throw new RangeError(`route: km must increase (vertex ${i})`);

  const totalKm = km.at(-1);
  const points = geojson.features
    .filter((f) => f.geometry?.type === 'Point')
    .map((f) => ({ ...f.properties, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));

  /** Index i of the segment [i, i+1] that holds km (clamped to the route). */
  function indexAt(k) {
    if (k <= km[0]) return 0;
    if (k >= totalKm) return km.length - 2;
    let lo = 0;
    let hi = km.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (km[mid] <= k) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  /** Position at km, linear between vertices. k is clamped to [0, totalKm]. */
  function pointAt(k) {
    const kk = clamp(k, 0, totalKm);
    const i = indexAt(kk);
    const t = (kk - km[i]) / (km[i + 1] - km[i]);
    const a = coords[i];
    const b = coords[i + 1];
    return {
      km: kk,
      lon: a[0] + (b[0] - a[0]) * t,
      lat: a[1] + (b[1] - a[1]) * t,
      ele: a[2] + (b[2] - a[2]) * t,
      deckM: deckM[i] + (deckM[i + 1] - deckM[i]) * t,
    };
  }

  /** Running-surface height averaged over +-halfWindowKm, so a camera does not follow every wobble. */
  function deckSmoothAt(k, halfWindowKm = 0.06) {
    const n = 6;
    let sum = 0;
    for (let j = 0; j <= n; j++) sum += pointAt(k - halfWindowKm + (2 * halfWindowKm * j) / n).deckM;
    return sum / (n + 1);
  }

  /**
   * Bearing from the position at km to the position aheadKm further on (the end of the route if that is
   * past it). Falls back to the last segment's bearing when the chord is too short to mean anything.
   */
  function bearingAhead(k, aheadKm) {
    const a = pointAt(k);
    const b = pointAt(k + aheadKm);
    if (haversineM([a.lon, a.lat], [b.lon, b.lat]) >= MIN_CHORD_M) return bearingDeg([a.lon, a.lat], [b.lon, b.lat]);
    const i = indexAt(clamp(k, 0, totalKm));
    return bearingDeg(coords[i], coords[i + 1]);
  }

  const pointsOfKind = (kind) => points.filter((p) => p.kind === kind);

  return { totalKm, coords, km, deckM, points, pointsOfKind, indexAt, pointAt, deckSmoothAt, bearingAhead };
}

exports.smoothCoords = smoothCoords;
exports.createRoute = createRoute;
},
"sim/core/heading.js": function (exports, __require) {
// Camera heading along the route, smoothed so turns do not snap.
// The table is built once from the whole route and then looked up by km, so a seek to any km
// gives the same heading as playing up to it (needed for frame-exact video).
const __imp0 = __require("sim/core/geo.js"); const { angleDiffDeg, lerpAngleDeg, normDeg, clamp } = __imp0;

/**
 * Exponentially smooth a sequence of headings (degrees) taken at a fixed step.
 * Each step moves a fraction 1 - exp(-step/tau) along the shorter arc toward the target,
 * so a 90 or 180 degree change becomes a smooth swing over a few tau and never jumps.
 * With turnScaleDeg, tau grows with the remaining turn: tau * (1 + |turn| / turnScaleDeg).
 * A big turn (a U-turn) then swings at a bounded rate instead of whipping round.
 * @returns {Float64Array} headings in [0, 360)
 */
function smoothAngles(targets, stepKm, tauKm, start = targets[0], { turnScaleDeg = Infinity } = {}) {
  const out = new Float64Array(targets.length);
  let h = normDeg(start);
  for (let i = 0; i < targets.length; i++) {
    const tau = tauKm * (1 + Math.abs(angleDiffDeg(h, targets[i])) / turnScaleDeg);
    h = lerpAngleDeg(h, targets[i], 1 - Math.exp(-stepKm / tau));
    out[i] = h;
  }
  return out;
}

/**
 * Heading table for a route.
 * target(k) = bearing of the chord from km to km + aheadKm; then smoothed with time constant tauKm.
 */
function buildHeadingTable(route, { stepKm = 0.01, aheadKm = 0.12, tauKm = 0.07, turnScaleDeg = 60 } = {}) {
  const n = Math.floor(route.totalKm / stepKm) + 2;
  const targets = new Float64Array(n);
  for (let i = 0; i < n; i++) targets[i] = route.bearingAhead(i * stepKm, aheadKm);
  // Start on the first target so the camera does not swing at the start line.
  return { stepKm, values: smoothAngles(targets, stepKm, tauKm, targets[0], { turnScaleDeg }) };
}

/** Heading in degrees at km, interpolated along the shorter arc between table entries. */
function headingAt(table, km) {
  const x = clamp(km / table.stepKm, 0, table.values.length - 1);
  const i = Math.min(Math.floor(x), table.values.length - 2);
  const t = x - i;
  return lerpAngleDeg(table.values[i], table.values[i + 1], t);
}

/** Largest heading change between neighbouring table entries, in degrees (a smoothness check). */
function maxHeadingStep(table) {
  let m = 0;
  for (let i = 1; i < table.values.length; i++) m = Math.max(m, Math.abs(angleDiffDeg(table.values[i - 1], table.values[i])));
  return m;
}

exports.smoothAngles = smoothAngles;
exports.buildHeadingTable = buildHeadingTable;
exports.headingAt = headingAt;
exports.maxHeadingStep = maxHeadingStep;
},
"sim/core/scale.js": function (exports, __require) {
// How big the figures are drawn. Readability, not realism: from a camera 40 m up a real runner is a dot.
// Everything that depends on figure size reads these numbers, so this is the one place to tune them.
//
// chase view at 1280x720: the viewer ("me") fills about 12 to 15 percent of the screen height and the others
// about two thirds of that. The first-person view stays life size.

/** Drawn size of a figure, as a multiple of a 1.8 m runner. self = the viewer, pack = everybody else. */
const FIGURE_SCALE = {
  chase: { self: 6, pack: 4 },
  overview: { self: 9, pack: 5.8 },
  low: { self: 1, pack: 1 },
};

/** Room one figure needs on the road, per unit of scale: its stride along the route and its shoulders across. */
const SPACING = { alongM: 0.95, lateralM: 0.7 };

/** The ring under the viewer's feet stops growing with the figure (it would cover the whole road). */
const HALO_MAX_SCALE = 2.4;

/** Where the viewer's figure stands, for the "me" tag: metres above the feet to the top of the head, per unit of scale. */
const HEAD_TOP_M = 1.95;

const scalesFor = (viewId) => FIGURE_SCALE[viewId] ?? FIGURE_SCALE.chase;

exports.FIGURE_SCALE = FIGURE_SCALE;
exports.SPACING = SPACING;
exports.HALO_MAX_SCALE = HALO_MAX_SCALE;
exports.HEAD_TOP_M = HEAD_TOP_M;
exports.scalesFor = scalesFor;
},
"sim/core/camera-rig.js": function (exports, __require) {
// Camera placement for a runner position. Pure geometry: no MapLibre calls.
// All heights are metres above the ground under the runner; the map layer adds the terrain height.
const __imp0 = __require("sim/core/geo.js"); const { destination } = __imp0;
const __imp1 = __require("sim/core/heading.js"); const { headingAt } = __imp1;
const __imp2 = __require("sim/core/scale.js"); const { FIGURE_SCALE } = __imp2;

/**
 * Camera presets.
 *  backM / heightM: how far behind and how high above the running surface the camera sits.
 *  aheadM / targetUpM: where it looks (ahead along the heading, above the running surface).
 *  fovDeg: vertical field of view. beaconM: height of the beacon above the runner (0 = none).
 */
const VIEWS = {
  // The camera is close (the figures are drawn big, see scale.js): the viewer fills about 12 percent of the screen height.
  chase: { id: 'chase', label: '跟跑', backM: 70, heightM: 42, aheadM: 80, targetUpM: 2, fovDeg: 56, beaconM: 0 },
  overview: { id: 'overview', label: '高空', backM: 260, heightM: 300, aheadM: 200, targetUpM: 0, fovDeg: 50, beaconM: 120, markerM: 0 },
  // Close behind the runner, a little above head height: the pack ahead and the landmarks at street level.
  // The camera must stay higher than about 3.5 m: MapLibre clips what is nearer than its near plane (about 3.4 m
  // in front of the lens), and from lower down a strip of the road right below the camera disappears.
  low: { id: 'low', label: '跑者視角', backM: 8, heightM: 3.8, aheadM: 80, targetUpM: 2, fovDeg: 66, beaconM: 0, chestM: 1.3, markerM: 0, halo: false },
};
VIEWS.chase.markerM = 1;
for (const [id, s] of Object.entries(FIGURE_SCALE)) Object.assign(VIEWS[id], { selfScale: s.self, packScale: s.pack });

/** The next view in the order chase, overview, low. */
const nextView = (view) => {
  const ids = Object.keys(VIEWS);
  return VIEWS[ids[(ids.indexOf(view.id) + 1) % ids.length]];
};

/**
 * @returns {{ runner, camera, target, heading }}
 *   runner: { lon, lat, deckM }; camera / target: { lon, lat, upM } (upM = metres above ground);
 *   heading: smoothed compass heading in degrees (the camera bearing).
 */
function cameraFor({ route, headings, km, view, swingDeg = 0 }) {
  const p = route.pointAt(km);
  const heading = headingAt(headings, km);
  const deck = route.deckSmoothAt(km);
  const look = heading + swingDeg; // the camera may turn around the runner toward a landmark (tour mode)
  const cam = destination([p.lon, p.lat], look + 180, view.backM);
  const tgt = destination([p.lon, p.lat], look, view.aheadM);
  return {
    runner: { lon: p.lon, lat: p.lat, deckM: p.deckM },
    camera: { lon: cam[0], lat: cam[1], upM: deck + view.heightM },
    target: { lon: tgt[0], lat: tgt[1], upM: deck + view.targetUpM },
    heading: look,
  };
}

const RUNNER_CHEST_M = 3; // the runner marker is read at about this height above the running surface

/**
 * Where the runner appears on screen, as a fraction of the viewport height (0 = top, 1 = bottom),
 * with no lens shift. The camera looks at the target point, so the runner sits below the centre line.
 */
function runnerScreenFraction(view) {
  const axis = Math.atan2(view.heightM - view.targetUpM, view.backM + view.aheadM); // angle below horizontal
  const toRunner = Math.atan2(view.heightM - (view.chestM ?? RUNNER_CHEST_M), view.backM);
  return 0.5 + (0.5 * Math.tan(toRunner - axis)) / Math.tan((view.fovDeg * Math.PI) / 360);
}

exports.VIEWS = VIEWS;
exports.nextView = nextView;
exports.cameraFor = cameraFor;
exports.RUNNER_CHEST_M = RUNNER_CHEST_M;
exports.runnerScreenFraction = runnerScreenFraction;
},
"sim/core/view-offset.js": function (exports, __require) {
// The viewer's own adjustment of the follow camera: zoom, orbit and tilt around the runner. Pure functions.
//
// The offset is a small value (zoom, yaw, pitch) that sits on top of a view preset. The follow loop still places the
// runner and the camera every frame from the km; offsetView() turns preset + offset into the numbers it uses, so the
// offset stays while the runner moves, never changes the runner's km, and never fights the loop (there is only one
// writer of the camera). The recorder passes no offset.
const __imp0 = __require("sim/core/camera-rig.js"); const { RUNNER_CHEST_M } = __imp0;
const __imp1 = __require("sim/core/geo.js"); const { clamp, normDeg } = __imp1;

const DEG = Math.PI / 180;

const DEFAULT_OFFSET = Object.freeze({ zoom: 1, yawDeg: 0, pitchDeg: 0 });

const LIMITS = {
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
const YAW_PER_PX = 0.35;
const PITCH_PER_PX = 0.22;
const WHEEL_K = { pixel: 0.0012, line: 0.04, pinch: 0.012 };

const EPS = 1e-6;
const isDefault = (o) => Math.abs(o.zoom - 1) < EPS && Math.abs(o.yawDeg) < 1e-3 && Math.abs(o.pitchDeg) < 1e-3;

const pivotOf = (view) => view.chestM ?? RUNNER_CHEST_M;
/** Distance from the runner's chest to the preset camera, and its elevation angle (degrees). */
function baseOf(view) {
  const up = view.heightM - pivotOf(view);
  return { dist: Math.hypot(view.backM, up), elev: Math.atan2(up, view.backM) / DEG };
}

/** Keep an offset inside what makes sense for this preset (the zoom limit is a distance, so it depends on the preset). */
function clampOffset(o, view) {
  const { dist } = baseOf(view);
  return {
    zoom: clamp(o.zoom, Math.max(LIMITS.minZoom, LIMITS.minDistM / dist), Math.min(LIMITS.maxZoom, LIMITS.maxDistM / dist)),
    yawDeg: ((((o.yawDeg + 180) % 360) + 360) % 360) - 180, // wrap, so that a long drag never ends up "far away" from the default
    pitchDeg: clamp(o.pitchDeg, LIMITS.pitchMinDeg, LIMITS.pitchMaxDeg),
  };
}

/** Drag by (dxPx, dyPx): the scene follows the pointer sideways; dragging down raises the camera. */
function orbit(o, { dxPx, dyPx }, view) {
  return clampOffset({ ...o, yawDeg: o.yawDeg + dxPx * YAW_PER_PX, pitchDeg: o.pitchDeg + dyPx * PITCH_PER_PX }, view);
}

/** Multiply the follow distance: factor above 1 zooms out. */
function zoomBy(o, factor, view) {
  return clampOffset({ ...o, zoom: o.zoom * factor }, view);
}

/** Zoom factor of a wheel event: a mouse notch is about 13 percent, a trackpad pinch (ctrlKey) is finer. */
function wheelFactor({ deltaY = 0, deltaMode = 0, ctrlKey = false }) {
  const k = ctrlKey ? WHEEL_K.pinch : deltaMode === 1 ? WHEEL_K.line : WHEEL_K.pixel;
  return Math.exp(clamp(deltaY, -400, 400) * k);
}

/** Zoom factor of a two-finger pinch: fingers spreading (ratio above 1) zoom in. */
const pinchFactor = (prevDistPx, nowDistPx) => (nowDistPx > 1 && prevDistPx > 1 ? prevDistPx / nowDistPx : 1);

/** Figures stay readable when the camera moves away and keep a sane size when it comes close. */
function figureScaleFor(base, zoom) {
  const mult = zoom > 1 ? zoom ** 0.3 : Math.max(zoom, 0.2);
  return Math.max(1, base * mult);
}

/**
 * The view the follow loop uses: the preset with the offset applied. The runner's position is not part of it.
 * Zoom scales the whole rig (camera and look-at point) around the runner; pitch moves the camera up or down on its
 * circle around the runner's chest; yaw is returned separately (the loop adds it to the heading).
 * @returns {object} a view with the same fields as a preset, plus yawDeg
 */
function offsetView(view, offset) {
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

exports.DEFAULT_OFFSET = DEFAULT_OFFSET;
exports.LIMITS = LIMITS;
exports.YAW_PER_PX = YAW_PER_PX;
exports.PITCH_PER_PX = PITCH_PER_PX;
exports.isDefault = isDefault;
exports.clampOffset = clampOffset;
exports.orbit = orbit;
exports.zoomBy = zoomBy;
exports.wheelFactor = wheelFactor;
exports.pinchFactor = pinchFactor;
exports.figureScaleFor = figureScaleFor;
exports.offsetView = offsetView;
},
"sim/core/layout-math.js": function (exports, __require) {
// Lens shift: move the picture up or down so the runner sits in the free band between the HUD and the controls.
// Pure arithmetic on pixel numbers; the stage applies the result as MapLibre padding.

const MAX_PADDING_FRACTION = 0.8;

/**
 * @param {{ runnerFrac: number, viewportH: number, bandTop: number, bandBottom: number, runnerInBand?: number }} p
 *   runnerFrac: runner's screen position without a shift (0 top .. 1 bottom);
 *   bandTop / bandBottom: the free area in px; runnerInBand: where in that band the runner should be (0 top .. 1 bottom).
 * @returns {{ top: number, bottom: number }} padding in px. Padding moves the view centre by half of its difference.
 */
function lensShiftPadding({ runnerFrac, viewportH, bandTop, bandBottom, runnerInBand = 0.6 }) {
  const wantY = bandTop + (bandBottom - bandTop) * runnerInBand;
  const shift = wantY - runnerFrac * viewportH; // positive: move the picture down
  const cap = viewportH * MAX_PADDING_FRACTION;
  const pad = Math.min(cap, Math.abs(2 * shift));
  return shift >= 0 ? { top: Math.round(pad), bottom: 0 } : { top: 0, bottom: Math.round(pad) };
}

exports.lensShiftPadding = lensShiftPadding;
},
"sim/core/aid-signs.js": function (exports, __require) {
// What stands at an aid station, as plain values and short Chinese text: the sign over the station, the HUD line and
// the caption all read from here, so they list the same things. Pure.
//
// Two sources are kept apart on purpose:
//   official: what the organiser hands out (data/course.json aidStations: water, sports, sponge, salt, gel, food, toilet, medical)
//   plan:     what the runner's own plan does there (fuel.stations[].gel = take a gel, .drink = what to drink)

/** Items in the order they are shown. `official` items come from course.json. */
const ITEMS = [
  { kind: 'water', label: '水' },
  { kind: 'sports', label: '運動飲料' },
  { kind: 'sponge', label: '海綿' },
  { kind: 'food', label: '食物' },
  { kind: 'salt', label: '鹽糖' },
  { kind: 'gel', label: '大會能量膠' },
  { kind: 'toilet', label: '廁所' },
  { kind: 'medical', label: '醫護' },
];

const DRINK_LABEL = { water: '喝水', sports: '喝運動飲料' };

const has = (o, kind) => (kind === 'food' ? (o.food?.length ?? 0) > 0 : Boolean(o[kind]));

/**
 * @param {object} station one of fuel.stations: { km, place, gel, drink, official: { water, sports, sponge, gel, salt, food[], toilet, medical } }
 * @returns {{ km, place, items: Array<{ kind, label }>, food: string[], officialGel: boolean, plan: { gel: boolean, drink: string, drinkText: string }, tone: string }}
 *   tone: 'plan-gel' (the plan takes a gel here), 'official-gel' (the organiser gives one, the plan does not), 'plain'
 */
function stationSpec(station) {
  const o = station.official ?? {};
  const items = ITEMS.filter((it) => has(o, it.kind)).map((it) => ({ ...it }));
  const drink = station.drink === 'water' ? 'water' : 'sports';
  const planGel = Boolean(station.gel);
  const officialGel = Boolean(o.gel);
  return {
    km: station.km,
    place: station.place,
    items,
    food: [...(o.food ?? [])],
    officialGel,
    plan: { gel: planGel, drink, drinkText: DRINK_LABEL[drink] },
    tone: planGel ? 'plan-gel' : officialGel ? 'official-gel' : 'plain',
  };
}

const buildStationSpecs = (stations) => stations.map(stationSpec);

/** "水、運動飲料、海綿、食物、鹽糖、大會能量膠、廁所、醫護" */
const itemsText = (spec) => spec.items.map((i) => i.label).join('、');

/** The food list, as short as it can be: "香蕉、小番茄 等 8 種". */
function foodText(spec, max = 3) {
  if (!spec.food.length) return '';
  return spec.food.length <= max ? spec.food.join('、') : `${spec.food.slice(0, max).join('、')} 等 ${spec.food.length} 種`;
}

/** What the runner's own plan does at this station: "吃膠＋喝水". */
const planText = (spec) => (spec.plan.gel ? `吃膠＋${spec.plan.drinkText}` : spec.plan.drinkText);

/** One line for the HUD and the caption: "水、運動飲料、食物（香蕉、小番茄 等 8 種）、大會能量膠". */
function contentsLine(spec, { foodMax = 3 } = {}) {
  return spec.items.map((i) => (i.kind === 'food' ? `食物（${foodText(spec, foodMax)}）` : i.label)).join('、');
}

/** The caption strip: "20 公里水站｜喝運動飲料｜水、運動飲料、食物、鹽糖、大會能量膠、廁所". */
const captionText = (spec) => `${spec.km} 公里水站｜${planText(spec)}｜${itemsText(spec)}`;

/** The callout when the runner passes: a title and a text (the full contents, with the food named). */
const calloutOf = (spec) => ({ title: `${spec.km} 公里水站`, text: `${planText(spec)}。${contentsLine(spec, { foodMax: 4 })}` });

/**
 * Which stations get a sign and how big: the first station ahead inside bigAheadKm (and just passed, inside bigBehindKm)
 * is shown in full, the next ones inside compactAheadKm are small. Everything else is not shown.
 * @returns {Array<{ spec, mode: 'big' | 'compact' }>}
 */
function signsFor(specs, km, { bigAheadKm = 0.45, bigBehindKm = 0.1, compactAheadKm = 1.0, maxCompact = 2 } = {}) {
  const out = [];
  let big = false;
  let compact = 0;
  for (const spec of [...specs].sort((a, b) => a.km - b.km)) {
    const d = spec.km - km;
    if (d < -bigBehindKm || d > compactAheadKm) continue;
    if (!big && d <= bigAheadKm) {
      out.push({ spec, mode: 'big' });
      big = true;
    } else if (compact < maxCompact && d > 0) {
      out.push({ spec, mode: 'compact' });
      compact++;
    }
  }
  return out;
}

/** Every station in compact form (the overview). */
const allCompact = (specs) => specs.map((spec) => ({ spec, mode: 'compact' }));

exports.ITEMS = ITEMS;
exports.stationSpec = stationSpec;
exports.buildStationSpecs = buildStationSpecs;
exports.itemsText = itemsText;
exports.foodText = foodText;
exports.planText = planText;
exports.contentsLine = contentsLine;
exports.captionText = captionText;
exports.calloutOf = calloutOf;
exports.signsFor = signsFor;
exports.allCompact = allCompact;
},
"sim/core/events.js": function (exports, __require) {
// Course events that earn a short on-screen callout when the runner passes them. Pure functions.

// Lower number = shown first when several events sit at the same km.
const __imp0 = __require("sim/core/aid-signs.js"); const { calloutOf } = __imp0;

const PRIORITY = { turnaround: 0, gate: 1, aid: 1.5, bottleneck: 2, climb: 3, descent: 4, section: 5 };

const CLIMB_MIN_PCT = 2;

/**
 * Events from course.json (bottlenecks, grades, sections), the route's turnaround / flood gate points and the aid stations.
 * @param {Array} [stationSpecs] aid-signs.js specs: each station earns a callout with its contents
 * @returns {Array<{ km: number, kind: string, title: string, text: string }>} sorted by km
 */
function buildEvents(course, route, stationSpecs = []) {
  const events = [];
  for (const p of route.points) {
    if (p.kind === 'turnaround') events.push({ km: p.km, kind: 'turnaround', title: '折返點', text: p.name });
    if (p.kind === 'floodgate') events.push({ km: p.km, kind: 'gate', title: '水門', text: p.name });
  }
  for (const spec of stationSpecs) events.push({ km: spec.km, kind: 'aid', ...calloutOf(spec) });
  for (const b of course.bottlenecks) events.push({ km: b.fromKm, kind: 'bottleneck', title: '留意', text: b.issue });
  for (const g of course.grades) {
    if (g.gradePct >= CLIMB_MIN_PCT) events.push({ km: g.fromKm, kind: 'climb', title: '上坡開始', text: `${g.name}，坡度約 ${g.gradePct}%` });
    else if (g.gradePct <= -CLIMB_MIN_PCT) events.push({ km: g.fromKm, kind: 'descent', title: '下坡開始', text: `${g.name}，坡度約 ${g.gradePct}%` });
  }
  for (const s of course.sections.slice(1)) events.push({ km: s.fromKm, kind: 'section', title: '進入新路段', text: s.name });
  return events.sort((a, b) => a.km - b.km || PRIORITY[a.kind] - PRIORITY[b.kind]);
}

/**
 * Events to show at km: those the runner reached within the last windowKm (and those up to leadKm ahead).
 * Newest first, at most `limit`.
 */
function activeEvents(events, km, { windowKm = 0.3, leadKm = 0.02, limit = 2 } = {}) {
  return events
    .filter((e) => e.km <= km + leadKm && e.km > km - windowKm)
    .sort((a, b) => b.km - a.km || PRIORITY[a.kind] - PRIORITY[b.kind])
    .slice(0, limit);
}

exports.buildEvents = buildEvents;
exports.activeEvents = activeEvents;
},
"src/domain/course.js": function (exports, __require) {
// Course lookups and the 100 m piece grid. Pure functions over parsed course.json.

const EPS = 1e-9;

// Item whose [fromKm, toKm) contains km. The last item also contains its end.
function findRange(items, km) {
  const hit = items.find((it) => km >= it.fromKm - EPS && km < it.toKm - EPS);
  return hit ?? items.at(-1);
}

const segmentAt = (course, km) => findRange(course.segments, km);
const sectionAt = (course, km) => findRange(course.sections, km);

/** Grade in percent at km, from course.grades (falls back to segments). */
function gradeAt(course, km) {
  return findRange(course.grades ?? course.segments, km).gradePct;
}

/** Length-weighted mean of `field` over [fromKm, toKm) for range items. */
function meanOver(items, fromKm, toKm, field) {
  let acc = 0;
  for (const it of items) {
    const lo = Math.max(fromKm, it.fromKm);
    const hi = Math.min(toKm, it.toKm);
    if (hi > lo) acc += (hi - lo) * it[field];
  }
  return acc / (toKm - fromKm);
}

/**
 * Cut the course into pieces of at most stepKm, aligned to whole km marks.
 * Each piece takes grade and heading at its midpoint.
 */
function buildPieces(course, stepKm = 0.1) {
  const total = course.distanceKm;
  const pieces = [];
  for (let k = 0; k < total - EPS; k++) {
    const kmEnd = Math.min(k + 1, total);
    const steps = Math.ceil((kmEnd - k) / stepKm - EPS);
    for (let i = 0; i < steps; i++) {
      const fromKm = k + i * stepKm;
      // Last piece ends exactly on the km mark.
      const toKm = i === steps - 1 ? kmEnd : k + (i + 1) * stepKm;
      const midKm = (fromKm + toKm) / 2;
      pieces.push({
        fromKm,
        toKm,
        lenKm: toKm - fromKm,
        midKm,
        kmIndex: k,
        gradePct: gradeAt(course, midKm),
        headingDeg: segmentAt(course, midKm).headingDeg,
      });
    }
  }
  return pieces;
}

exports.segmentAt = segmentAt;
exports.sectionAt = sectionAt;
exports.gradeAt = gradeAt;
exports.meanOver = meanOver;
exports.buildPieces = buildPieces;
},
"src/domain/time.js": function (exports, __require) {
// Time parsing and formatting. Pure functions.

const TIME_RE = /^(\d+):(\d{1,2})(?::(\d{1,2}))?$/;

/** "h:mm:ss" or "h:mm" -> seconds. Throws RangeError on invalid input. */
function parseTime(text) {
  if (typeof text !== 'string') throw new RangeError(`Invalid time: ${text}`);
  const m = TIME_RE.exec(text.trim());
  if (!m) throw new RangeError(`Invalid time: ${text}`);
  const [h, mm, ss = 0] = [m[1], m[2], m[3]].map((x) => (x === undefined ? undefined : Number(x)));
  if (mm > 59 || ss > 59) throw new RangeError(`Invalid time: ${text}`);
  return h * 3600 + mm * 60 + ss;
}

function assertFinite(sec) {
  if (typeof sec !== 'number' || !Number.isFinite(sec)) throw new RangeError(`Invalid seconds: ${sec}`);
}

const pad = (n) => String(n).padStart(2, '0');

/** Seconds -> "h:mm:ss", rounded to the nearest second. */
function formatTime(sec) {
  assertFinite(sec);
  const sign = sec < 0 ? '-' : '';
  const t = Math.round(Math.abs(sec));
  return `${sign}${Math.floor(t / 3600)}:${pad(Math.floor((t % 3600) / 60))}:${pad(t % 60)}`;
}

/** Seconds per km -> "m:ss", rounded to the nearest second. */
function formatPace(secPerKm) {
  assertFinite(secPerKm);
  const t = Math.round(Math.abs(secPerKm));
  return `${secPerKm < 0 ? '-' : ''}${Math.floor(t / 60)}:${pad(t % 60)}`;
}

/** Start clock "HH:MM" plus elapsed seconds -> "HH:MM" (rounded down to the minute). */
function formatClock(startClock, elapsedSec) {
  assertFinite(elapsedSec);
  const [h, m] = startClock.split(':').map(Number);
  const total = Math.floor((h * 3600 + m * 60 + elapsedSec) / 60);
  return `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`;
}

exports.parseTime = parseTime;
exports.formatTime = formatTime;
exports.formatPace = formatPace;
exports.formatClock = formatClock;
},
"src/views/format.js": function (exports, __require) {
// Formatting helpers shared by the page blocks. Formatting only: no pace or fuel arithmetic here.
const __imp0 = __require("src/domain/time.js"); const { formatTime, formatPace } = __imp0;

const DASH = '—';
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escape text for HTML content and attribute values. */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** h:mm:ss, or a dash for a missing value. */
const time = (sec) => (isNum(sec) ? formatTime(sec) : DASH);

/** h:mm rounded to the minute, for estimates that must not look exact. */
const timeToMinute = (sec) => (isNum(sec) ? formatTime(Math.round(sec / 60) * 60).replace(/:00$/, '') : DASH);

/** m:ss per km, or a dash. */
const pace = (sec) => (isNum(sec) ? formatPace(sec) : DASH);

/** Signed whole seconds with a real minus sign: +5, −3, ±0. */
function delta(sec) {
  if (!isNum(sec)) return DASH;
  const r = Math.round(sec);
  if (r === 0) return '±0';
  return `${r > 0 ? '+' : '−'}${Math.abs(r)}`;
}

/** Number with at most `digits` decimals, or a dash. */
const num = (x, digits = 1) => (isNum(x) ? String(Number(x.toFixed(digits))) : DASH);

/** Signed percent with one decimal: +0.4%, −1.0%. Zero is shown without a sign. */
function signedPct(x, digits = 1) {
  if (!isNum(x)) return DASH;
  const v = Number(x.toFixed(digits));
  if (v === 0) return '0%';
  return `${v > 0 ? '+' : '−'}${Math.abs(v)}%`;
}

/** Distance in km with just enough decimals: 5, 20.4, 21.1 (for 21.0975), 42.195. */
function km(n) {
  if (!isNum(n)) return DASH;
  for (let d = 0; d <= 3; d++) {
    if (Math.abs(Number(n.toFixed(d)) - n) < 0.003) return String(Number(n.toFixed(d)));
  }
  return String(Number(n.toFixed(3)));
}

// The half marathon distance. A halfway point at this distance is called 半馬, any other halfway point 半程.
const HALF_MARATHON_KM = 21.0975;

/** The name of the halfway point of a race of totalKm: "半馬 21.1 km" in the full marathon, "半程 10.5 km" in the half. */
function halfwayLabel(totalKm) {
  const mid = totalKm / 2;
  return `${Math.abs(mid - HALF_MARATHON_KM) < 0.01 ? '半馬' : '半程'} ${num(mid, 1)} km`;
}

/** "a~b" range text from a two-number array, or a dash. */
const range = (r, digits = 0) =>
  Array.isArray(r) && r.length === 2 && r.every(isNum) ? `${num(r[0], digits)}~${num(r[1], digits)}` : DASH;

/** Confidence class for 高/中/低 and mixed labels such as "低~中": the lowest level wins. */
function confidenceClass(level) {
  const s = String(level ?? '');
  if (s.includes('低')) return 'low';
  if (s.includes('中')) return 'mid';
  if (s.includes('高')) return 'high';
  return 'none';
}

/** Small confidence badge. Returns an empty string when there is no level. */
function badge(level) {
  if (!level) return '';
  return `<span class="badge badge-${confidenceClass(level)}" title="信心度：${esc(level)}">信心 ${esc(level)}</span>`;
}

/** <ul> from a list of plain strings. */
const list = (items, cls = '') =>
  Array.isArray(items) && items.length
    ? `<ul${cls ? ` class="${cls}"` : ''}>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`
    : '';

/** Local label text for flags that plan rows carry but course.flagLabels does not name. */
const EXTRA_FLAG_LABELS = { aid: '水站', cutoff: '關門點' };

exports.DASH = DASH;
exports.isNum = isNum;
exports.esc = esc;
exports.time = time;
exports.timeToMinute = timeToMinute;
exports.pace = pace;
exports.delta = delta;
exports.num = num;
exports.signedPct = signedPct;
exports.km = km;
exports.halfwayLabel = halfwayLabel;
exports.range = range;
exports.confidenceClass = confidenceClass;
exports.badge = badge;
exports.list = list;
exports.EXTRA_FLAG_LABELS = EXTRA_FLAG_LABELS;
},
"src/domain/weather-effect.js": function (exports, __require) {
// Temperature and wind effects. Pure functions over parsed params.json / weather.json.

const RAD = Math.PI / 180;
const CONFIDENCE_ORDER = ['低', '中', '高'];
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

/** Lowest of the given confidence labels (高/中/低). */
function lowestConfidence(...labels) {
  return labels.reduce((lo, c) =>
    CONFIDENCE_ORDER.indexOf(c) < CONFIDENCE_ORDER.indexOf(lo) ? c : lo
  );
}

const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/**
 * Race-window means from weather.json hourly rows between fromTime and toTime (inclusive).
 * windFromDeg is a vector mean (meteorological: direction the wind comes FROM).
 * Null fields are skipped. Returns nulls when nothing is usable.
 */
/** The hours of the race window when a course gives none (the full marathon: 06:00 to 10:00). */
const DEFAULT_WEATHER_WINDOW = ['06:00', '10:00'];

/** The race-window hours of a course: course.weatherWindow, or DEFAULT_WEATHER_WINDOW. */
const weatherWindowOf = (course) => (course?.weatherWindow?.length === 2 ? course.weatherWindow : DEFAULT_WEATHER_WINDOW);

/** raceWindow over the hours of one race. */
const courseWindow = (weather, course) => raceWindow(weather, ...weatherWindowOf(course));

function raceWindow(weather, fromTime = DEFAULT_WEATHER_WINDOW[0], toTime = DEFAULT_WEATHER_WINDOW[1]) {
  const rows = (weather?.hourly ?? []).filter((h) => h.time >= fromTime && h.time <= toTime);
  const tempC = mean(rows.map((h) => h.temp_c).filter(isNum));
  const windRows = rows.filter((h) => isNum(h.wind_kmh));
  const windMs = windRows.length ? mean(windRows.map((h) => h.wind_kmh / 3.6)) : null;

  let windFromDeg = null;
  const dirRows = windRows.filter((h) => isNum(h.wind_dir_deg));
  if (dirRows.length) {
    // Speed-weighted unit vectors; fall back to equal weights when all calm.
    const w = (h) => (h.wind_kmh > 0 ? h.wind_kmh : 1);
    const x = dirRows.reduce((s, h) => s + w(h) * Math.sin(h.wind_dir_deg * RAD), 0);
    const y = dirRows.reduce((s, h) => s + w(h) * Math.cos(h.wind_dir_deg * RAD), 0);
    windFromDeg = (Math.atan2(x, y) / RAD + 360) % 360;
  }
  return { tempC, windMs, windFromDeg };
}

/**
 * Pace multiplier from wind for one piece of road.
 * Headwind component h = w·cos(windFrom − heading). Extra cost = dragShare·((v+h)² − v²)/v².
 * Tailwind savings are scaled by tailwindBenefitFactor. Below thresholdMs the factor is 1.
 */
function windFactor({ headingDeg, windMs, windFromDeg, speedMs }, windParams) {
  if (!isNum(windMs) || !isNum(windFromDeg) || windMs < windParams.thresholdMs.value) return 1;
  const v = speedMs;
  const h = windMs * Math.cos((windFromDeg - headingDeg) * RAD);
  const rel = Math.max(0, v + h);
  const delta = (windParams.dragShare.value * (rel * rel - v * v)) / (v * v);
  return delta >= 0 ? 1 + delta : 1 + windParams.tailwindBenefitFactor.value * delta;
}

/** Speed loss fraction at tempC (El Helou fit, clamped to the valid range). */
function speedLoss(tempC, T) {
  const [lo, hi] = T.validRangeC.value;
  const t = Math.min(hi, Math.max(lo, tempC));
  return (T.lossCoefficient.value * (t - T.optimumC.value) ** 2) / 100;
}

/**
 * Estimated race-time change at raceTempC versus baselineTempC. Reminder only.
 * Returns null when either temperature is missing.
 */
function tempEffect({ raceTempC, baselineTempC, targetSec }, T) {
  if (!isNum(raceTempC) || !isNum(baselineTempC)) return null;
  const ratio = (1 - speedLoss(baselineTempC, T)) / (1 - speedLoss(raceTempC, T));
  const pct = (ratio - 1) * 100;
  return {
    raceTempC,
    baselineTempC,
    pct,
    sec: (targetSec * pct) / 100,
    confidence: lowestConfidence(
      T.lossCoefficient.confidence,
      T.relativeAdjustment.confidence,
      T.baselineTempC.confidence
    ),
  };
}

exports.lowestConfidence = lowestConfidence;
exports.DEFAULT_WEATHER_WINDOW = DEFAULT_WEATHER_WINDOW;
exports.weatherWindowOf = weatherWindowOf;
exports.courseWindow = courseWindow;
exports.raceWindow = raceWindow;
exports.windFactor = windFactor;
exports.tempEffect = tempEffect;
},
"src/domain/predictor.js": function (exports, __require) {
// Race time prediction from a reference result (Riegel, and Vickers & Vertosick 2016 Model 1 for the marathon).
// params.prediction.reference names the reference race: a half marathon for the full, a 10 km for the half.

const MARATHON_M = 42195;
const isPos = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;

/** Riegel: t2 = t1 · (d2/d1)^k. */
const riegel = (t1Sec, d1M, d2M, k) => t1Sec * (d2M / d1M) ** k;

/**
 * Predict the race time from refSec (the reference result) and weeklyKm.
 * The Vickers model is for the marathon only (reference.vickers): it needs weeklyKm too.
 * Otherwise the prediction is Riegel alone.
 * @param {{ refSec?: number, weeklyKm?: number }} inputs
 * @param {object} P params.prediction
 * @param {number} [raceM] race distance in metres
 * @returns {{ method: 'vickers'|'riegel', predictedSec: number, riegelSec: number, vickersSec: number|null } | null}
 *   null when an input is missing or not valid
 */
function predict({ refSec, weeklyKm }, P, raceM = MARATHON_M) {
  const ref = P.reference.value;
  if (!isPos(refSec)) return null;
  const riegelSec = riegel(refSec, ref.distanceM, raceM, P.riegelK.value);
  if (!ref.vickers) return { method: 'riegel', predictedSec: riegelSec, riegelSec, vickersSec: null };
  if (!isPos(weeklyKm)) return null;
  const vRiegel = MARATHON_M / riegel(refSec, ref.distanceM, MARATHON_M, P.vickersRiegelK.value);
  const miles = weeklyKm / P.kmPerMile.value;
  const vMarathon =
    P.vickersIntercept.value + P.vickersRiegelCoef.value * vRiegel + P.vickersMileageCoef.value * (miles / 10);
  const vickersSec = MARATHON_M / vMarathon;
  return { method: 'vickers', predictedSec: vickersSec, riegelSec, vickersSec };
}

exports.riegel = riegel;
exports.predict = predict;
},
"src/domain/pace-model.js": function (exports, __require) {
// Target time -> per-km plan. The returned plan is the single source for every view and export.
const __imp0 = __require("src/domain/course.js"); const { buildPieces, meanOver, sectionAt } = __imp0;
const __imp1 = __require("src/domain/weather-effect.js"); const { courseWindow, windFactor, tempEffect } = __imp1;
const __imp2 = __require("src/domain/predictor.js"); const { predict } = __imp2;

const EPS = 1e-9;
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

// Quantize seconds to 1/1024 s so chip + delay - chip is exact in floating point.
const q = (sec) => Math.round(sec * 1024) / 1024;

/** Minetti 2002 cost ratio Cr(i)/Cr(0); downhill benefit scaled, grade clamped. */
function gradeFactor(gradePct, G) {
  const lim = G.maxAbsGradePct.value;
  const i = Math.min(lim, Math.max(-lim, gradePct)) / 100;
  const c = G.minettiCoefficients.value;
  const cr = c.reduce((acc, k) => acc * i + k, 0);
  const ratio = cr / c.at(-1);
  return ratio >= 1 ? ratio : 1 - G.downhillBenefitFactor.value * (1 - ratio);
}

/** Linear fatigue factor at fraction x of the course for slope a. */
const fatigueFactor = (x, a) => 1 + a * (x - 0.5);

function resolveInputs(inputs, params, weather, course) {
  const P = params.pacing;
  const { targetSec } = inputs;
  const [minT, maxT] = P.targetRangeSec.value;
  if (!isNum(targetSec) || targetSec < minT || targetSec > maxT) {
    throw new RangeError(`targetSec must be ${minT}-${maxT}: ${targetSec}`);
  }
  const startDelaySec = inputs.startDelaySec ?? P.defaultStartDelaySec?.value ?? 60;
  if (!isNum(startDelaySec) || startDelaySec < 0) throw new RangeError(`Invalid startDelaySec: ${startDelaySec}`);
  const secondHalfSlowPct = inputs.secondHalfSlowPct ?? P.secondHalfSlowPct.value;
  const [minS, maxS] = P.secondHalfSlowPct.range;
  if (!isNum(secondHalfSlowPct) || secondHalfSlowPct < minS || secondHalfSlowPct > maxS) {
    throw new RangeError(`secondHalfSlowPct must be ${minS}-${maxS}: ${secondHalfSlowPct}`);
  }
  // undefined -> forecast; explicit null -> no data.
  const win = courseWindow(weather, course);
  const pick = (k) => (inputs[k] !== undefined ? inputs[k] : win[k]);
  return {
    ...inputs,
    targetSec,
    startDelaySec,
    secondHalfSlowPct,
    tempC: pick('tempC'),
    windMs: pick('windMs'),
    windFromDeg: pick('windFromDeg'),
    baselineTempC: inputs.baselineTempC ?? params.temperature.baselineTempC.value,
    gelCarbG: inputs.gelCarbG ?? params.fueling.gelCarbG.value,
  };
}

/** Per-piece cost multipliers without fatigue (grade × wind × start). */
function baseCosts(pieces, inp, params, totalKm) {
  const P = params.pacing;
  const speedMs = (totalKm * 1000) / inp.targetSec;
  return pieces.map((p) => {
    let c = gradeFactor(p.gradePct, params.grade);
    c *= windFactor({ headingDeg: p.headingDeg, windMs: inp.windMs, windFromDeg: inp.windFromDeg, speedMs }, params.wind);
    if (p.midKm < 1) c *= P.startFirstKmFactor.value;
    if (p.midKm < 5) c *= P.startFirst5kFactor.value;
    return c;
  });
}

/**
 * Solve km split times so they sum to targetSec, with no km faster than capPace.
 * Capped km are fixed at the cap; the base pace is re-solved for the rest until stable.
 */
function solveKmTimes(kmCost, kmDist, targetSec, capPace) {
  const fixed = new Array(kmCost.length).fill(null);
  for (;;) {
    let fixedSec = 0;
    let freeCost = 0;
    kmCost.forEach((c, k) => (fixed[k] === null ? (freeCost += c) : (fixedSec += fixed[k])));
    const base = (targetSec - fixedSec) / freeCost;
    let changed = false;
    kmCost.forEach((c, k) => {
      if (fixed[k] === null && (base * c) / kmDist[k] < capPace) {
        fixed[k] = capPace * kmDist[k];
        changed = true;
      }
    });
    if (!changed) return kmCost.map((c, k) => fixed[k] ?? base * c);
  }
}

// Linear interpolation of cumulative chip time on a [{km, cumChipSec}] profile.
function interp(prof, km) {
  if (km <= 0) return 0;
  if (km >= prof.at(-1).km) return prof.at(-1).cumChipSec;
  let lo = 0;
  let hi = prof.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (prof[mid].km <= km) lo = mid;
    else hi = mid;
  }
  const a = prof[lo];
  const b = prof[hi];
  return a.cumChipSec + ((b.cumChipSec - a.cumChipSec) * (km - a.km)) / (b.km - a.km);
}

/** Chip time at distance km, interpolated on plan.profile (100 m resolution). */
const timeAtKm = (plan, km) => interp(plan.profile, km);

function buildProfile(pieces, pieceSec, quantize) {
  const prof = [{ km: 0, cumChipSec: 0 }];
  let cum = 0;
  pieces.forEach((p, j) => {
    cum += pieceSec[j];
    prof.push({ km: p.toKm, cumChipSec: quantize ? q(cum) : cum });
  });
  return prof;
}

/** Piece times for fatigue slope a: cost-weighted, capped per km, summing to targetSec. */
function solvePieces(pieces, base, a, totalKm, targetSec, capPace) {
  const costs = pieces.map((p, j) => base[j] * fatigueFactor(p.midKm / totalKm, a));
  const nKm = pieces.at(-1).kmIndex + 1;
  const kmCost = new Array(nKm).fill(0);
  const kmDist = new Array(nKm).fill(0);
  pieces.forEach((p, j) => {
    kmCost[p.kmIndex] += costs[j] * p.lenKm;
    kmDist[p.kmIndex] += p.lenKm;
  });
  const kmSec = solveKmTimes(kmCost, kmDist, targetSec, capPace);
  // Spread each km's time over its pieces in proportion to cost.
  return pieces.map((p, j) => (kmSec[p.kmIndex] * costs[j] * p.lenKm) / kmCost[p.kmIndex]);
}

/**
 * Find the fatigue slope whose realized second/first half ratio is 1 + slowPct/100
 * (bisection; the ratio rises with the slope). Returns { pieceSec, slope, clamped }.
 */
function calibrateFatigue(pieces, base, totalKm, targetSec, capPace, slowPct, bound) {
  const halfKm = totalKm / 2;
  const want = 1 + slowPct / 100;
  const run = (a) => {
    const pieceSec = solvePieces(pieces, base, a, totalKm, targetSec, capPace);
    const first = interp(buildProfile(pieces, pieceSec, false), halfKm);
    return { pieceSec, ratio: (targetSec - first) / first };
  };
  let lo = -bound;
  let hi = bound;
  if (run(lo).ratio > want) return { ...run(lo), slope: lo, clamped: true };
  if (run(hi).ratio < want) return { ...run(hi), slope: hi, clamped: true };
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (run(mid).ratio < want) lo = mid;
    else hi = mid;
  }
  const slope = (lo + hi) / 2;
  return { ...run(slope), slope, clamped: false };
}

function kmRows(course, profile, inp, watchFactor) {
  const rows = [];
  const stationKm = course.aidStations.map((a) => a.km);
  const cutoffKm = course.cutoffs.map((c) => c.km);
  const nKm = Math.ceil(course.distanceKm - EPS);
  for (let k = 0; k < nKm; k++) {
    const fromKm = k;
    const toKm = Math.min(k + 1, course.distanceKm);
    // km marks are profile nodes, so these are exact node values.
    const prevCum = interp(profile, fromKm);
    const cumChipSec = interp(profile, toKm);
    const splitSec = cumChipSec - prevCum;
    const distKm = toKm - fromKm;
    const paceSec = splitSec / distKm;
    const overlapping = course.segments.filter((s) => s.toKm > fromKm + EPS && s.fromKm < toKm - EPS);
    const main = overlapping.reduce((best, s) =>
      Math.min(toKm, s.toKm) - Math.max(fromKm, s.fromKm) > Math.min(toKm, best.toKm) - Math.max(fromKm, best.fromKm) ? s : best
    );
    const flags = new Set(overlapping.flatMap((s) => s.flags));
    const inKm = (x) => x > fromKm + EPS && x <= toKm + EPS;
    if (stationKm.some(inKm)) flags.add('aid');
    if (cutoffKm.some(inKm)) flags.add('cutoff');
    rows.push({
      km: k + 1 > course.distanceKm ? course.distanceKm : k + 1,
      distKm,
      paceSec,
      watchPaceSec: paceSec / watchFactor,
      splitSec,
      cumChipSec,
      cumGunSec: cumChipSec + inp.startDelaySec,
      gradePct: meanOver(course.grades, fromKm, toKm, 'gradePct'),
      headingDeg: main.headingDeg,
      sectionId: sectionAt(course, (fromKm + toKm) / 2).id,
      flags: [...flags],
    });
  }
  return rows;
}

function buildWarnings(inp, params, temp, prediction) {
  const w = [];
  const threshold = params.wind.thresholdMs.value;
  if (!isNum(inp.tempC)) w.push('沒有比賽氣溫資料，無法估計氣溫的影響。');
  if (isNum(inp.windMs) && inp.windMs >= threshold && !isNum(inp.windFromDeg)) {
    w.push(`風速 ${inp.windMs.toFixed(1)} m/s 但沒有風向，計畫沒有計算風的影響。`);
  } else if (isNum(inp.windMs) && inp.windMs >= threshold) {
    w.push(`風速 ${inp.windMs.toFixed(1)} m/s，計畫已加入風的影響。風的參數信心度低。`);
  }
  if (temp && temp.pct >= 1) {
    w.push(`比賽氣溫比基準氣溫高，估計慢約 ${temp.pct.toFixed(1)}%（信心度${temp.confidence}）。目標時間沒有自動調整。`);
  }
  if (prediction && inp.targetSec < prediction.predictedSec) {
    const min = Math.round((prediction.predictedSec - inp.targetSec) / 60);
    const model = prediction.method === 'vickers' ? 'Vickers' : 'Riegel';
    w.push(`目標比 ${model} 預測快約 ${min} 分鐘。目標偏積極。`);
  }
  return w;
}

/**
 * Warnings for the cutoffs: the tightest cutoff (gun time) for goal A, and for goal C when only C misses one.
 * @returns {string[]}
 */
function cutoffWarnings(plan, course, params) {
  const cutoffs = course.cutoffs ?? [];
  if (!cutoffs.length) return [];
  const delay = plan.inputs.startDelaySec;
  const warnSec = params.pacing.cutoffWarnSec.value;
  const tightest = (ratio) => cutoffs
    .map((c) => ({ c, marginSec: c.fromGunSec - (timeAtKm(plan, c.km) * ratio + delay) }))
    .reduce((a, b) => (b.marginSec < a.marginSec ? b : a));
  const where = ({ c }) => `${c.km} km 關門點（${c.clock}）`;
  const a = tightest(1);
  if (a.marginSec < 0) {
    return [`照這個目標和起跑延遲，會在 ${where(a)}關門後約 ${Math.ceil(-a.marginSec / 60)} 分鐘才到。請把目標時間調快，或減少起跑延遲。`];
  }
  const w = [];
  if (a.marginSec < warnSec) {
    const min = Math.floor(a.marginSec / 60);
    w.push(`離 ${where(a)}只剩${min < 1 ? '不到 1' : `約 ${min}`} 分鐘。`);
  }
  const c = tightest(plan.goals.C.targetSec / plan.targetSec);
  if (c.marginSec < 0) w.push(`退到 C 目標時，會超過 ${where(c)}。`);
  return w;
}

/** The 5 km marks below the finish, the halfway point and the finish, in order: 5, 10, ..., 21.0975, ..., 40, 42.195. */
function checkMarks(totalKm) {
  const marks = [];
  for (let k = 5; k < totalKm - EPS; k += 5) marks.push(k);
  marks.push(totalKm / 2, totalKm);
  return [...new Set(marks)].sort((a, b) => a - b);
}

/** Build the race plan. Throws RangeError on invalid targetSec, startDelaySec or secondHalfSlowPct. */
function buildPlan(inputs, course, params, weather) {
  const inp = resolveInputs(inputs ?? {}, params, weather, course);
  const P = params.pacing;
  const totalKm = course.distanceKm;
  const watchFactor = P.watchFactor.value;
  const avgPaceSec = inp.targetSec / totalKm;
  const capPace = avgPaceSec * (1 - P.speedCapPct.value / 100);

  const pieces = buildPieces(course);
  const base = baseCosts(pieces, inp, params, totalKm);
  const fatigue = calibrateFatigue(
    pieces, base, totalKm, inp.targetSec, capPace, inp.secondHalfSlowPct, P.fatigueSlopeBound.value
  );
  const profile = buildProfile(pieces, fatigue.pieceSec, true);
  profile[profile.length - 1].cumChipSec = q(inp.targetSec);

  const plan = { inputs: inp, targetSec: inp.targetSec, avgPaceSec, watchFactor, profile };
  plan.km = kmRows(course, profile, inp, watchFactor);

  const at = (km) => q(timeAtKm(plan, km));
  const halfKm = totalKm / 2;
  const fiveKMarks = checkMarks(totalKm);
  plan.fiveK = fiveKMarks.map((km) => {
    const prev = Math.floor((km - EPS) / 5) * 5;
    const cumChipSec = at(km);
    return { km, cumChipSec, cumGunSec: cumChipSec + inp.startDelaySec, avgPaceSec: (cumChipSec - at(prev)) / (km - prev) };
  });

  plan.sections = course.sections.map((s) => {
    const sec = timeAtKm(plan, s.toKm) - timeAtKm(plan, s.fromKm);
    const pace = sec / (s.toKm - s.fromKm);
    return { id: s.id, name: s.name, fromKm: s.fromKm, toKm: s.toKm, avgPaceSec: pace, deltaVsAvgSec: pace - avgPaceSec };
  });

  const firstSec = timeAtKm(plan, halfKm);
  plan.halves = { firstSec, secondSec: inp.targetSec - firstSec };

  const step = P.goalStepPct.value / 100;
  const checkpointsKm = P.goalCheckpointsKm.value;
  plan.goals = Object.fromEntries(
    ['A', 'B', 'C'].map((name, i) => {
      const ratio = 1 + step * i;
      return [name, {
        targetSec: inp.targetSec * ratio,
        checkpoints: checkpointsKm.map((km) => ({ km, cumChipSec: timeAtKm(plan, km) * ratio })),
      }];
    })
  );

  plan.tempEffect = tempEffect(
    { raceTempC: inp.tempC, baselineTempC: inp.baselineTempC, targetSec: inp.targetSec },
    params.temperature
  );
  plan.prediction = predict({ refSec: inp.refSec, weeklyKm: inp.weeklyKm }, params.prediction, totalKm * 1000);
  plan.warnings = [...buildWarnings(inp, params, plan.tempEffect, plan.prediction), ...cutoffWarnings(plan, course, params)];
  if (fatigue.clamped) plan.warnings.push('坡度和風的影響太大，前後半差無法完全符合設定值。');
  return plan;
}

exports.gradeFactor = gradeFactor;
exports.fatigueFactor = fatigueFactor;
exports.timeAtKm = timeAtKm;
exports.cutoffWarnings = cutoffWarnings;
exports.checkMarks = checkMarks;
exports.buildPlan = buildPlan;
},
"sim/core/playback.js": function (exports, __require) {
// Km <-> chip-time mapping and playback stepping, driven by the plan's profile. Pure functions.
const __imp0 = __require("src/domain/pace-model.js"); const { timeAtKm } = __imp0;
const __imp1 = __require("sim/core/geo.js"); const { clamp } = __imp1;

/** Playback speeds offered by the page: N x real time. */
const SPEEDS = [1, 10, 30, 60, 120];

/** The speed after `current` in the order the speed button cycles through: the SPEEDS, then 'tour', then the first again. */
function nextSpeed(current) {
  const order = [...SPEEDS, 'tour'];
  const i = order.indexOf(current);
  return order[(i + 1) % order.length]; // an unknown value starts at the first
}

/** Chip time (s) at km. Same function the main page uses. */
const chipSecAtKm = (plan, km) => timeAtKm(plan, clamp(km, 0, plan.profile.at(-1).km));

/** Distance (km) reached at chip time sec: the inverse of timeAtKm. Clamped to the course. */
function kmAtTime(plan, sec) {
  const prof = plan.profile;
  if (sec <= 0) return 0;
  const last = prof.at(-1);
  if (sec >= last.cumChipSec) return last.km;
  let lo = 0;
  let hi = prof.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (prof[mid].cumChipSec <= sec) lo = mid;
    else hi = mid;
  }
  const a = prof[lo];
  const b = prof[hi];
  return a.km + ((b.km - a.km) * (sec - a.cumChipSec)) / (b.cumChipSec - a.cumChipSec);
}

/** Pace (s/km) at km from the 100 m profile around it. */
function secPerKmAt(plan, km) {
  const prof = plan.profile;
  const k = clamp(km, 0, prof.at(-1).km);
  let lo = 0;
  let hi = prof.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (prof[mid].km <= k) lo = mid;
    else hi = mid;
  }
  return (prof[hi].cumChipSec - prof[lo].cumChipSec) / (prof[hi].km - prof[lo].km);
}

/** How fast the runner covers the course on screen, in km per wall-clock second, at a speed multiplier. */
const kmPerWallSec = (plan, km, speed) => speed / secPerKmAt(plan, km);

/** Chip time after dtSec of wall-clock time at the given speed, kept inside [0, target]. */
const advanceRaceSec = (plan, raceSec, dtSec, speed) =>
  clamp(raceSec + dtSec * speed, 0, plan.profile.at(-1).cumChipSec);

exports.SPEEDS = SPEEDS;
exports.nextSpeed = nextSpeed;
exports.chipSecAtKm = chipSecAtKm;
exports.kmAtTime = kmAtTime;
exports.secPerKmAt = secPerKmAt;
exports.kmPerWallSec = kmPerWallSec;
exports.advanceRaceSec = advanceRaceSec;
},
"sim/core/lookup.js": function (exports, __require) {
// Look-ups along the course: the next aid station. Pure functions.

const NEXT_EPS_KM = 0.005; // a station less than 5 m ahead counts as "here", not "next"

/**
 * The next aid station ahead of km, from fuel.stations ({ km, place, gel, drink, clockTime, ... }).
 * @returns {{ station: object, distKm: number, gel: boolean } | null} null after the last station
 */
function nextAidStation(stations, km) {
  let best = null;
  for (const s of stations) {
    if (s.km > km + NEXT_EPS_KM && (best === null || s.km < best.km)) best = s;
  }
  return best ? { station: best, distKm: best.km - km, gel: Boolean(best.gel) } : null;
}

/** The nearest gel station ahead (or null), for a "next gel" hint. */
function nextGelStation(stations, km) {
  return nextAidStation(stations.filter((s) => s.gel), km);
}

exports.nextAidStation = nextAidStation;
exports.nextGelStation = nextGelStation;
},
"sim/core/hud-model.js": function (exports, __require) {
// HUD view-model: everything the heads-up display shows at one km, as plain values and strings.
// Pure: it reads the plan, the fuel plan and the course data; it never touches the DOM.
const __imp0 = __require("src/domain/course.js"); const { segmentAt, sectionAt, gradeAt } = __imp0;
const __imp1 = __require("src/domain/time.js"); const { formatPace, formatTime, parseTime } = __imp1;
const __imp2 = __require("src/views/format.js"); const { signedPct } = __imp2;
const __imp3 = __require("sim/core/playback.js"); const { chipSecAtKm } = __imp3;
const __imp4 = __require("sim/core/lookup.js"); const { nextAidStation } = __imp4;
const __imp5 = __require("sim/core/aid-signs.js"); const { stationSpec, contentsLine, planText } = __imp5;
const __imp6 = __require("sim/core/geo.js"); const { clamp } = __imp6;

const DECK_SHOWN_MIN_M = 3; // below this the running surface is "at ground level"
/** A grade of this size (percent, up or down) is a climb or a descent worth a word: the grade cues and the colour of the grade on a phone. */
const NOTABLE_GRADE_PCT = 2;

/** 'up' on a climb, 'down' on a descent, 'flat' otherwise. */
const slopeOf = (gradePct) => (gradePct >= NOTABLE_GRADE_PCT ? 'up' : gradePct <= -NOTABLE_GRADE_PCT ? 'down' : 'flat');

/** "中山北路四段（快車道內側兩線）" -> "中山北路四段": the road without its note, for the one-line HUD of a phone. */
const roadShortOf = (road) => road.replace(/（.*?）/g, '').trim() || road;

const pad2 = (n) => String(n).padStart(2, '0');

/** Seconds since midnight -> "HH:MM:SS" (wraps past 24 h). */
function clockText(sec) {
  const t = Math.round(sec) % 86400;
  return `${pad2(Math.floor(t / 3600))}:${pad2(Math.floor((t % 3600) / 60))}:${pad2(t % 60)}`;
}

/** 350 m under a km, otherwise 1.2 km. Rounded to 10 m so the text does not flicker. */
function distanceText(distKm) {
  return distKm < 1 ? `${Math.max(10, Math.round((distKm * 1000) / 10) * 10)} 公尺` : `${distKm.toFixed(1)} 公里`;
}

/** "12.3 / 21.0975 公里": the position of the scrubber and the length of the course. */
const scrubText = (km, totalKm) => `${km.toFixed(1)} / ${totalKm} 公里`;

/**
 * The finish banner: the plan's finish time. Chip time runs from the start line, gun time from the starting gun
 * (the plan's start delay later: the walk from the pen to the line), and the clock is the time of day at the finish line.
 */
function finishSummary({ plan, course }) {
  const chipSec = chipSecAtKm(plan, course.distanceKm);
  const delaySec = plan.inputs.startDelaySec;
  return {
    title: '完賽！',
    chipText: formatTime(chipSec),
    gunText: formatTime(chipSec + delaySec),
    delayText: formatTime(delaySec),
    clockText: clockText(parseTime(course.startClock) + delaySec + chipSec),
  };
}

/**
 * @param {{ km: number, plan: object, fuel: object, course: object, strategy: object, deckM?: number }} input
 *   deckM: running-surface height above ground at km (from the route); optional.
 */
function buildHud({ km: rawKm, plan, fuel, course, strategy, deckM = 0 }) {
  const km = clamp(rawKm, 0, course.distanceKm);
  const row = plan.km[Math.min(Math.floor(km), plan.km.length - 1)];
  const section = sectionAt(course, km);
  const chipSec = chipSecAtKm(plan, km);
  const gunSec = parseTime(course.startClock) + plan.inputs.startDelaySec + chipSec;
  const grade = gradeAt(course, km);
  const aid = nextAidStation(fuel.stations, km);
  const spec = aid && stationSpec(aid.station);

  return {
    km,
    kmText: km.toFixed(2),
    progress: km / course.distanceKm,
    road: segmentAt(course, km).road,
    roadShort: roadShortOf(segmentAt(course, km).road),
    sectionId: section.id,
    sectionName: section.name,
    headline: strategy.sections[section.id]?.headline ?? '',
    paceText: formatPace(row.paceSec),
    watchPaceText: formatPace(row.watchPaceSec),
    chipText: formatTime(chipSec),
    clockText: clockText(gunSec),
    gradePct: grade,
    gradeText: signedPct(grade),
    slope: slopeOf(grade),
    deckM,
    deckText: deckM >= DECK_SHOWN_MIN_M ? `高架 +${Math.round(deckM)} 公尺` : '',
    nextAid: aid && {
      km: aid.station.km,
      place: aid.station.place,
      distText: distanceText(aid.distKm),
      gel: aid.gel,
      clockText: aid.station.clockTime,
      text: aid.gel ? `吃能量膠＋${spec.plan.drinkText}` : `不吃膠，${spec.plan.drinkText}`,
      planText: planText(spec),
      itemsText: contentsLine(spec),
      officialGel: spec.officialGel,
    },
  };
}

exports.NOTABLE_GRADE_PCT = NOTABLE_GRADE_PCT;
exports.slopeOf = slopeOf;
exports.roadShortOf = roadShortOf;
exports.clockText = clockText;
exports.distanceText = distanceText;
exports.scrubText = scrubText;
exports.finishSummary = finishSummary;
exports.buildHud = buildHud;
},
"sim/core/palette.js": function (exports, __require) {
// Colours used by the 3D scene and the HUD legend. Plain data.

/**
 * Ribbon colour by section id (the sections of data/course.json and data/half/course.json). A section id that both races
 * use (city, north, finish) has the same colour in both. dazhi is the half marathon's own section.
 */
const SECTION_COLORS = {
  city: '#2563eb',
  north: '#15a34a',
  viaduct: '#ea580c',
  river: '#7c3aed',
  finish: '#db2777',
  dazhi: '#0891b2',
};

const FALLBACK_SECTION_COLOR = '#2563eb';

/** Horizon haze of the map's sky: far objects blend toward it. */
const FOG_COLOR = '#e6edf3';

/** Marker post colours by kind. */
const MARKER_COLORS = {
  km: '#ffffff',
  km5: '#ffb300',
  turnaround: '#e91e63',
  gate: '#b71c1c',
  start: '#00c853',
  finish: '#212121',
};

const RUNNER_COLORS = { body: '#c6ff00', halo: '#ffeb3b', beacon: '#fff176' }; // lime: stands out on every ribbon colour
const DECK_COLOR = '#a9aeb5';
const PIER_COLOR = '#8a9099';

exports.SECTION_COLORS = SECTION_COLORS;
exports.FALLBACK_SECTION_COLOR = FALLBACK_SECTION_COLOR;
exports.FOG_COLOR = FOG_COLOR;
exports.MARKER_COLORS = MARKER_COLORS;
exports.RUNNER_COLORS = RUNNER_COLORS;
exports.DECK_COLOR = DECK_COLOR;
exports.PIER_COLOR = PIER_COLOR;
},
"sim/core/scene-data.js": function (exports, __require) {
// GeoJSON for the 3D scene, built from the route: ribbon, viaduct deck and piers, marker posts, runner.
// Every polygon carries { color, base, height } in metres above the ground (fill-extrusion).
// Pure functions: no DOM, no MapLibre.
const __imp0 = __require("sim/core/geo.js"); const { localFrame, destination, bearingDeg } = __imp0;
const __imp1 = __require("sim/core/palette.js"); const { SECTION_COLORS, FALLBACK_SECTION_COLOR, MARKER_COLORS, RUNNER_COLORS, DECK_COLOR, PIER_COLOR } = __imp1;

const RIBBON = { halfWidthM: 6, thicknessM: 0.8, liftBaseM: 0.25, liftSpanM: 0.9, miterLimit: 1.6 };
const DECK = { minDeckM: 3, rampMinM: 0.3, halfWidthM: 9.5, slabM: 2.4, pierEveryKm: 0.04, pierHalfM: 1.2 };
const POST_SIDE_OFFSET_M = 9;

/** Marker post dimensions by style: half width, height, optional cap box { half, height } on top. */
const POSTS = {
  km: { half: 0.5, height: 13 },
  km5: { half: 0.8, height: 34, cap: { half: 2.0, height: 2.6 } },
  turnaround: { half: 1.4, height: 46, cap: { half: 5, height: 7 } },
  gate: { half: 1.2, height: 34, cap: { half: 3.2, height: 5 } },
  start: { half: 1.2, height: 18, cap: { half: 3, height: 3 } }, // the gantry across the road is the main shape
  finish: { half: 1.2, height: 18, cap: { half: 3, height: 3 } },
};

const round6 = (x) => Math.round(x * 1e6) / 1e6;
const ll = ([lon, lat]) => [round6(lon), round6(lat)];
const polygon = (ring, properties) => ({
  type: 'Feature',
  properties,
  geometry: { type: 'Polygon', coordinates: [ring.map(ll)] },
});
const featureCollection = (features) => ({ type: 'FeatureCollection', features });

/** Closed square ring of half-size s metres around [lon, lat]. */
function squareRing(center, half) {
  const frame = localFrame(center);
  return [[-half, -half], [half, -half], [half, half], [-half, half], [-half, -half]].map((xy) => frame.toLonLat(xy));
}

/** Closed regular n-gon ring of radius r metres around [lon, lat]. */
function discRing(center, r, n = 14) {
  const frame = localFrame(center);
  const ring = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    ring.push(frame.toLonLat([r * Math.cos(a), r * Math.sin(a)]));
  }
  ring.push(ring[0]);
  return ring;
}

/**
 * One quad per route segment, offset +-halfWidth from the centre line with mitred joins at the
 * vertices (neighbouring quads share their edge, so there are no gaps on bends).
 * build(i, ring) returns the feature for segment i, or null to skip it.
 */
function stripFeatures(route, halfWidthM, build, miterLimit = RIBBON.miterLimit) {
  const frame = localFrame(route.coords[0]);
  const xy = route.coords.map(frame.toXY);
  const n = xy.length;
  const segNormal = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = xy[i + 1][0] - xy[i][0];
    const dy = xy[i + 1][1] - xy[i][1];
    const len = Math.hypot(dx, dy);
    segNormal.push(len > 1e-6 ? [-dy / len, dx / len] : null);
  }
  const offsetAt = (i) => {
    const a = i > 0 ? segNormal[i - 1] : null;
    const b = i < n - 1 ? segNormal[i] : null;
    const only = a ?? b;
    if (!only) return [0, 0];
    if (!a || !b) return [only[0] * halfWidthM, only[1] * halfWidthM];
    const sx = a[0] + b[0];
    const sy = a[1] + b[1];
    const sl = Math.hypot(sx, sy);
    if (sl < 1e-6) return [b[0] * halfWidthM, b[1] * halfWidthM]; // a full U-turn: no mitre
    const nx = sx / sl;
    const ny = sy / sl;
    const scale = halfWidthM / Math.max(nx * b[0] + ny * b[1], 1 / miterLimit);
    return [nx * scale, ny * scale];
  };
  const offsets = xy.map((_, i) => offsetAt(i));
  const features = [];
  for (let i = 0; i < n - 1; i++) {
    if (!segNormal[i]) continue;
    const [p0, p1] = [xy[i], xy[i + 1]];
    const [o0, o1] = [offsets[i], offsets[i + 1]];
    const ring = [
      [p0[0] + o0[0], p0[1] + o0[1]],
      [p1[0] + o1[0], p1[1] + o1[1]],
      [p1[0] - o1[0], p1[1] - o1[1]],
      [p0[0] - o0[0], p0[1] - o0[1]],
    ];
    ring.push(ring[0]);
    const f = build(i, ring.map(frame.toLonLat));
    if (f) features.push(f);
  }
  return features;
}

/** Later parts of the course sit a little higher, so overlapping out-and-back legs do not flicker. */
const liftAt = (route, km) => RIBBON.liftBaseM + RIBBON.liftSpanM * (km / route.totalKm);

/** Height of the running surface (top of the ribbon) above the ground at km. Runners and tents stand on it. */
const surfaceHeightAt = (route, km) => route.pointAt(km).deckM + liftAt(route, km) + RIBBON.thicknessM;

/** Segment i: mean km and mean deck height of its two ends. */
function segmentInfo(route, i) {
  return { km: (route.km[i] + route.km[i + 1]) / 2, deck: (route.deckM[i] + route.deckM[i + 1]) / 2 };
}

/**
 * The coloured running ribbon. Colour by section; raised by the deck height on bridges and viaducts.
 * @param {(km: number) => string} sectionIdAt
 */
function buildRibbon(route, sectionIdAt) {
  return featureCollection(
    stripFeatures(route, RIBBON.halfWidthM, (i, ring) => {
      const { km, deck } = segmentInfo(route, i);
      const base = deck + liftAt(route, km);
      const sectionId = sectionIdAt(km);
      return polygon(ring, {
        sectionId,
        color: SECTION_COLORS[sectionId] ?? FALLBACK_SECTION_COLOR,
        base,
        height: base + RIBBON.thicknessM,
        km,
      });
    })
  );
}

/**
 * The viaduct and bridge deck under the ribbon, with piers down to the ground.
 * Where the deck is lower than minDeckM (the approach ramps) the slab is solid down to the ground.
 */
function buildDeck(route) {
  const slabs = stripFeatures(route, DECK.halfWidthM, (i, ring) => {
    const { km, deck } = segmentInfo(route, i);
    if (deck < DECK.rampMinM) return null;
    const top = deck + liftAt(route, km);
    const base = deck < DECK.minDeckM ? 0 : top - DECK.slabM;
    return polygon(ring, { color: DECK_COLOR, base, height: top, kind: deck < DECK.minDeckM ? 'ramp' : 'slab' });
  });
  const piers = [];
  const first = Math.ceil(route.km[0] / DECK.pierEveryKm);
  for (let k = first * DECK.pierEveryKm; k <= route.totalKm; k += DECK.pierEveryKm) {
    const p = route.pointAt(k);
    if (p.deckM < DECK.minDeckM + 0.5) continue;
    const top = p.deckM + liftAt(route, k) - DECK.slabM;
    piers.push(polygon(squareRing([p.lon, p.lat], DECK.pierHalfM), { color: PIER_COLOR, base: 0, height: top + 0.1, kind: 'pier' }));
  }
  return featureCollection([...slabs, ...piers]);
}

/** Style key of a route point, or null for points that get no post (section starts). */
function postStyle(point) {
  switch (point.kind) {
    case 'km':
      return point.km % 5 === 0 ? 'km5' : 'km';
    case 'aid':
      return null; // the aid stations have their own stand and sign (aid-signs.js, scene-statics.js)
    case 'turnaround':
      return 'turnaround';
    case 'floodgate':
      return 'gate';
    case 'start':
      return 'start';
    case 'finish':
      return 'finish';
    default:
      return null;
  }
}

function labelOf(point, style) {
  switch (style) {
    case 'km':
    case 'km5':
      return String(point.km);
    case 'turnaround':
      return '折返';
    case 'gate':
      return '水門';
    case 'start':
      return '起點';
    case 'finish':
      return '終點';
    default:
      return '';
  }
}

/**
 * Marker posts (fill-extrusion polygons) and their text labels (points).
 * Posts stand beside the course on the runner's right. On a viaduct they stand on the deck.
 */
function buildMarkers(route) {
  const posts = [];
  const labels = [];
  for (const pt of route.points) {
    const style = postStyle(pt);
    if (!style) continue;
    const spec = POSTS[style];
    const color = style === 'km' ? MARKER_COLORS.km : MARKER_COLORS[style];
    const onRoute = route.pointAt(pt.km);
    const here = [onRoute.lon, onRoute.lat];
    const ahead = route.pointAt(pt.km + 0.01);
    const behind = route.pointAt(pt.km - 0.01);
    const heading = bearingDeg([behind.lon, behind.lat], [ahead.lon, ahead.lat]);
    const at = destination(here, heading + 90, POST_SIDE_OFFSET_M);
    const base = onRoute.deckM;
    posts.push(polygon(squareRing(at, spec.half), { color, base, height: base + spec.height, kind: style }));
    if (spec.cap) {
      posts.push(
        polygon(squareRing(at, spec.cap.half), {
          color,
          base: base + spec.height - spec.cap.height,
          height: base + spec.height,
          kind: style,
        })
      );
    }
    labels.push({
      type: 'Feature',
      properties: { text: labelOf(pt, style), kind: style, size: style === 'km' ? 12 : style === 'km5' ? 17 : 14, sort: style === 'km' ? 9 : 1 },
      geometry: { type: 'Point', coordinates: ll(at) },
    });
  }
  return { posts: featureCollection(posts), labels: featureCollection(labels) };
}

/**
 * The runner: a halo disc on the course and a body, plus a tall beacon when beaconM > 0
 * (useful from a high camera, in the way of a low one). Rebuilt every frame: 2 or 3 small polygons.
 */
function buildRunner({ lon, lat, deckM }, { beaconM = 0, bodyless = false } = {}) {
  const c = [lon, lat];
  const features = bodyless ? [] : [
    polygon(discRing(c, 9, 18), { color: RUNNER_COLORS.halo, base: deckM + 2.1, height: deckM + 2.7 }),
    polygon(discRing(c, 2.2, 10), { color: RUNNER_COLORS.body, base: deckM + 2.1, height: deckM + 9 }),
  ];
  if (beaconM > 0) features.push(polygon(discRing(c, 0.7, 8), { color: RUNNER_COLORS.beacon, base: deckM + (bodyless ? 7 : 9), height: deckM + 9 + beaconM }));
  return featureCollection(features);
}

exports.RIBBON = RIBBON;
exports.DECK = DECK;
exports.POST_SIDE_OFFSET_M = POST_SIDE_OFFSET_M;
exports.POSTS = POSTS;
exports.featureCollection = featureCollection;
exports.stripFeatures = stripFeatures;
exports.surfaceHeightAt = surfaceHeightAt;
exports.buildRibbon = buildRibbon;
exports.buildDeck = buildDeck;
exports.postStyle = postStyle;
exports.buildMarkers = buildMarkers;
exports.buildRunner = buildRunner;
},
"sim/core/placement.js": function (exports, __require) {
// Where things stand relative to the course. Pure geometry on the route model.
const __imp0 = __require("sim/core/geo.js"); const { localFrame, bearingDeg } = __imp0;
const __imp1 = __require("sim/core/scene-data.js"); const { surfaceHeightAt } = __imp1;

const DEG = Math.PI / 180;
const HALF_ROAD_M = 6; // the ribbon is 12 m wide

/**
 * A spot beside the course in a flat frame (east, north metres from frame's origin).
 * @param {number} lateralM metres to the right of the running direction (negative = left)
 * @returns {{ x, y, z, heading }} z is the running surface when on the road, otherwise the deck or the ground (0)
 */
function placeBesideRoute(route, frame, km, lateralM, { aheadKm = 0.015 } = {}) {
  const p = route.pointAt(km);
  const heading = route.bearingAhead(km, aheadKm);
  const [x, y] = frame.toXY([p.lon, p.lat]);
  const r = heading * DEG;
  const onRoad = Math.abs(lateralM) < HALF_ROAD_M + 1;
  const onDeck = p.deckM > 0.5 && Math.abs(lateralM) < 9.5;
  return {
    x: x + Math.cos(r) * lateralM,
    y: y - Math.sin(r) * lateralM,
    z: onRoad ? surfaceHeightAt(route, km) : onDeck ? p.deckM : p.deckM > 0.5 ? p.deckM : 0,
    heading,
  };
}

/** Nearest course point to a lon/lat, searched in steps of stepM metres. */
function nearestCourse(route, lon, lat, { stepKm = 0.005, fromKm = 0, toKm = route.totalKm } = {}) {
  const frame = localFrame([lon, lat]);
  let best = { distM: Infinity, km: 0, lon: 0, lat: 0 };
  for (let km = fromKm; km <= toKm + 1e-9; km += stepKm) {
    const p = route.pointAt(km);
    const [x, y] = frame.toXY([p.lon, p.lat]);
    const d = Math.hypot(x, y);
    if (d < best.distM) best = { distM: d, km, lon: p.lon, lat: p.lat };
  }
  return best;
}

const bearingBetween = (from, to) => bearingDeg([from.lon, from.lat], [to.lon, to.lat]);

exports.HALF_ROAD_M = HALF_ROAD_M;
exports.placeBesideRoute = placeBesideRoute;
exports.nearestCourse = nearestCourse;
exports.bearingBetween = bearingBetween;
},
"sim/core/landmarks.js": function (exports, __require) {
// Landmarks along the course: checks, placement (which way each model faces) and the "near" set for labels.
// Pure functions. The data file is data/landmarks.json.
const __imp0 = __require("sim/core/geo.js"); const { angleDiffDeg, normDeg } = __imp0;
const __imp1 = __require("sim/core/placement.js"); const { nearestCourse, bearingBetween } = __imp1;

const REQUIRED = ['id', 'name', 'km', 'lon', 'lat', 'side', 'kind', 'model', 'source'];
/** Models that stand across or along the road and take their direction from the course, not from the footprint. */
const ACROSS_ROAD = new Set(['arch_start', 'arch_finish']);
/** Models with a long axis taken from the OSM footprint: local +x runs along axisDeg. */
const LONG_AXIS = new Set(['stadium', 'arch_rainbow']);
const MODELS_WITH_FRONT = new Set(['hall_sysm', 'hall_cks', 'gate_jingfu', 'gate_beimen', 'gate_xiaonan', 'president', 'grand_hotel', 'wheel', 'city_hall', 'red_house', 'villa_white', 'villa_tudor']);

/** Problems with the landmark list, as strings. An empty list means it is fine. */
function validateLandmarks(list, totalKm) {
  const problems = [];
  const ids = new Set();
  for (const lm of list) {
    for (const key of REQUIRED) if (lm[key] === undefined || lm[key] === '') problems.push(`${lm.id ?? '?'}: missing ${key}`);
    if (ids.has(lm.id)) problems.push(`${lm.id}: duplicate id`);
    ids.add(lm.id);
    if (!(lm.km >= 0 && lm.km <= totalKm)) problems.push(`${lm.id}: km out of range`);
    if (!['left', 'right'].includes(lm.side)) problems.push(`${lm.id}: side must be left or right`);
    if (!/OSM|route\.geojson|course\.json|官方路線圖/.test(lm.source ?? '')) problems.push(`${lm.id}: source must name OSM, a course file or the official route map`);
    if (lm.kind === 'medical' && !/位置估計/.test(lm.basis ?? '')) problems.push(`${lm.id}: a medical post from the route map must say that its place is an estimate`);
  }
  for (let i = 1; i < list.length; i++) if (list[i].km < list[i - 1].km) problems.push(`${list[i].id}: not sorted by km`);
  return problems;
}

/** Compass direction a model's front (+y) points. */
function headingOf(lm, route) {
  if (Number.isFinite(lm.facingDeg)) return normDeg(lm.facingDeg);
  if (ACROSS_ROAD.has(lm.model)) return route.bearingAhead(Math.min(lm.km, route.totalKm - 0.02), 0.01);
  const near = nearestCourse(route, lm.lon, lm.lat, { fromKm: Math.max(0, lm.km - 0.3), toKm: Math.min(route.totalKm, lm.km + 0.3) });
  const toRoad = near.distM > 6 ? bearingBetween(lm, near) : route.bearingAhead(lm.km, 0.01);
  if (LONG_AXIS.has(lm.model) && Number.isFinite(lm.axisDeg)) {
    // local +x runs along the axis: pick the end that faces where the course comes from (stadium) or either (bridge)
    const entry = route.pointAt(Math.max(0, lm.km - 0.15));
    const toward = lm.model === 'stadium' ? bearingBetween(lm, entry) : toRoad;
    const a = lm.axisDeg;
    const pick = Math.abs(angleDiffDeg(a, toward)) <= Math.abs(angleDiffDeg(a + 180, toward)) ? a : a + 180;
    return normDeg(pick - 90);
  }
  if (Number.isFinite(lm.axisDeg) && MODELS_WITH_FRONT.has(lm.model)) {
    const c1 = lm.axisDeg - 90;
    const c2 = lm.axisDeg + 90;
    return normDeg(Math.abs(angleDiffDeg(c1, toRoad)) <= Math.abs(angleDiffDeg(c2, toRoad)) ? c1 : c2);
  }
  return normDeg(toRoad);
}

/** The finish gantry of a course whose landmark file has none (the half marathon): it stands on the finish line. */
function finishArchOf(route) {
  const end = route.pointAt(route.totalKm);
  return {
    id: 'finish-arch', name: '終點拱門', km: route.totalKm, lon: end.lon, lat: end.lat, side: 'right', distM: 0, kind: 'arch', model: 'arch_finish',
    source: 'route.geojson finish point',
  };
}

/** The list with a finish gantry on the finish line, unless the list has one already. The list stays sorted by km. */
function withFinishArch(list, route) {
  return list.some((lm) => lm.model === 'arch_finish') ? list : [...list, finishArchOf(route)];
}

/** The list with a heading, a model flag and the real distance to the course on every entry. */
function placeLandmarks(list, route) {
  return list.map((lm) => ({
    ...lm,
    headingDeg: headingOf(lm, route),
    hasModel: lm.model !== 'pin',
    deckM: lm.distM <= 15 ? route.pointAt(lm.km).deckM : 0,
  }));
}

const LABEL_WINDOW = { behindKm: 0.2, aheadKm: 0.9 };

/**
 * Landmarks to label at km: ahead of the viewer first. Labels stay a little after a landmark passes.
 * Big far-off buildings (101, the wheel) are labelled for longer.
 */
function labelSet(placed, km, { behindKm = LABEL_WINDOW.behindKm, aheadKm = LABEL_WINDOW.aheadKm, limit = 5 } = {}) {
  const far = (lm) => (lm.distM > 300 ? 1.6 : 1);
  return placed
    .filter((lm) => lm.name && lm.km - km <= aheadKm * far(lm) && km - lm.km <= behindKm * far(lm) && !lm.hideLabel)
    .sort((a, b) => Math.abs(a.km - km) - Math.abs(b.km - km))
    .slice(0, limit);
}

exports.validateLandmarks = validateLandmarks;
exports.headingOf = headingOf;
exports.finishArchOf = finishArchOf;
exports.withFinishArch = withFinishArch;
exports.placeLandmarks = placeLandmarks;
exports.LABEL_WINDOW = LABEL_WINDOW;
exports.labelSet = labelSet;
},
"sim/core/pack.js": function (exports, __require) {
// The pack of runners around the viewer: who is where, as a pure function of the viewer's km.
// Nothing here moves by itself: every runner has fixed traits and an offset from the viewer that is a function of km
// (so a seek to any km always shows the same pack, and the pack follows a fast tour as well as a slow run).
//
// Offsets are metres along the route relative to the viewer, wrapped inside a window. A runner who is a little faster
// than the viewer drifts forward and wraps from the front edge of the window to the back edge, far out of sight.

const __imp0 = __require("sim/core/scale.js"); const { SPACING } = __imp0;

const WINDOW = { behindM: 140, aheadM: 170 };
const MAX_LATERAL_M = 5; // the ribbon is 12 m wide

// Each race has its own tables (PACK_TABLES): how dense the field is along the course, and which other runners share the road.

/** Runners per metre of route, by km (linear between the knots). All lanes together. Full marathon. */
const DENSITY_KNOTS = [
  [0, 0.55], [1.5, 0.5], [2.5, 0.36], [6, 0.26], [9.5, 0.2], [10.5, 0.14], [20, 0.1], [20.4, 0.055], [27, 0.04],
  [31, 0.03], [32, 0.022], [38.6, 0.014], [40.1, 0.016], [40.3, 0.03], [42.195, 0.04],
];
/** Faster half marathon runners who overtake the viewer (km 10 to 20.4). */
const OVERTAKER_KNOTS = [[9.8, 0], [10.3, 0.05], [20, 0.05], [20.4, 0]];
/** Slow runners and walkers that the viewer overtakes (km 32 to 38.6). */
const WALKER_KNOTS = [[31.5, 0], [32.5, 0.016], [37.5, 0.016], [38.6, 0]];
/** Half marathon finishers on the other carriageway of Nanjing East Road (km 40.15 to the stadium). */
const OPPOSITE_KNOTS = [[40.1, 0], [40.4, 0.2], [41.8, 0.2], [42.0, 0]];

/**
 * The half marathon field: 19,000 runners on one start gun, so it stays packed until the course opens out on 樂群一路
 * (about km 15; a runner report: "到了樂群一路才不必說抱歉借過"), then thins, and fills up again toward the finish.
 */
const HALF_DENSITY_KNOTS = [
  [0, 0.6], [1.5, 0.55], [2.5, 0.44], [6, 0.34], [11, 0.27], [15, 0.2], [15.7, 0.1], [18, 0.07], [20.5, 0.09], [21.0975, 0.16],
];
/** Slower full marathon runners on the same road (the full course shares 中山北路 to 堤頂大道, half km 7.1 to 17.36). */
const HALF_SLOW_KNOTS = [[7.1, 0], [7.6, 0.035], [17, 0.035], [17.36, 0]];
/** Full marathon runners on the other carriageway of Nanjing East Road (half km 19.71 to the finish). */
const HALF_OPPOSITE_KNOTS = [[19.71, 0], [20.0, 0.12], [21, 0.12], [21.0975, 0.06]];

/**
 * The tables of each race.
 *   density: runners of the viewer's own race
 *   pools: the other pools by km (a pool without knots is empty in that race)
 *   runs: which race the runners of a pool run, when it is not the viewer's own
 *   pacers: the pace group (null: the race has none)
 */
const PACK_TABLES = {
  full: {
    race: 'full',
    density: DENSITY_KNOTS,
    pools: { over: OVERTAKER_KNOTS, walk: WALKER_KNOTS, opp: OPPOSITE_KNOTS },
    runs: { over: 'half', opp: 'half' },
    pacers: { targetSec: 3.5 * 3600, toleranceSec: 180 },
  },
  half: {
    race: 'half',
    density: HALF_DENSITY_KNOTS,
    pools: { slow: HALF_SLOW_KNOTS, opp: HALF_OPPOSITE_KNOTS },
    runs: { slow: 'full', opp: 'full' },
    pacers: null, // the 2026 order book names no half marathon pacers
  },
};

const POOL_SIZES = { main: 340, over: 90, walk: 50, opp: 120, slow: 70 };

/** Linear interpolation in a [km, value] table; 0 outside. */
function interp(knots, km) {
  if (km < knots[0][0] || km > knots.at(-1)[0]) return 0;
  for (let i = 1; i < knots.length; i++) {
    if (km <= knots[i][0]) {
      const [k0, v0] = knots[i - 1];
      const [k1, v1] = knots[i];
      return v0 + ((v1 - v0) * (km - k0)) / (k1 - k0);
    }
  }
  return knots.at(-1)[1];
}

/** Density of the main pack (the table holds values from km 0 on, so clamp to its ends). */
const densityAt = (km, tables = PACK_TABLES.full) => interp(tables.density, Math.min(Math.max(km, 0), tables.density.at(-1)[0]));

/** Runners per metre of one pool at km in a race. */
const poolDensityAt = (pool, km, tables) => (pool === 'main' ? densityAt(km, tables) : tables.pools[pool] ? interp(tables.pools[pool], km) : 0);

/** mulberry32: a small seeded random generator. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const wrap = (x, lo, hi) => lo + ((((x - lo) % (hi - lo)) + (hi - lo)) % (hi - lo));

/** Fixed traits of every candidate runner. Same seed, same pack. */
function createPack(seed = 2026) {
  const rand = rng(seed);
  const make = (pool, n, trait) =>
    Array.from({ length: n }, (_, i) => ({
      id: `${pool}${i}`,
      pool,
      rank: (i + rand() * 0.9) / n, // spread evenly: a density of d switches on the first d * n slots
      hash: Math.floor(rand() * 1e9),
      phase0: rand() * Math.PI * 2,
      cadence: 0.92 + rand() * 0.2,
      scale: 0.93 + rand() * 0.14,
      a0: -WINDOW.behindM + rand() * (WINDOW.behindM + WINDOW.aheadM),
      ...trait(rand),
    }));
  return {
    main: make('main', POOL_SIZES.main, (r) => ({ lateral: (r() * 2 - 1) * MAX_LATERAL_M, v: (r() * 2 - 1) * 0.007, amp: 1 })),
    over: make('over', POOL_SIZES.over, (r) => ({ lateral: (r() * 2 - 1) * MAX_LATERAL_M, v: 0.045 + r() * 0.06, amp: 1.1 })),
    walk: make('walk', POOL_SIZES.walk, (r) => ({ lateral: (r() > 0.5 ? 1 : -1) * (2.8 + r() * 2.2), v: -(0.03 + r() * 0.07), amp: 0.5 })),
    opp: make('opp', POOL_SIZES.opp, (r) => ({ lateral: 11 + r() * 11, v: (r() * 2 - 1) * 0.01, amp: 1 })),
    slow: make('slow', POOL_SIZES.slow, (r) => ({ lateral: (r() * 2 - 1) * MAX_LATERAL_M, v: -(0.04 + r() * 0.12), amp: 0.85 })), // after the others: their values do not change
  };
}

/** The pace group (配速員) is shown when the target is within the race's tolerance of its pacer time (full: 3:30:00). */
const hasPacers = (targetSec, tables = PACK_TABLES.full) =>
  Boolean(tables.pacers) && Math.abs(targetSec - tables.pacers.targetSec) <= tables.pacers.toleranceSec;

/**
 * Runners to draw around the viewer at km.
 * @param {object} p
 * @param {number} p.totalKm length of the course: nobody stands beyond its ends
 * @param {object} [p.tables] the race's tables (PACK_TABLES.full or .half)
 * @returns {Array<{ id, pool, race, kmAbs, lateral, scale, presence, hash, phase0, cadence, amp }>} presence is 0..1 (fades in and out);
 *   race is the race the runner runs ('full' or 'half')
 */
function packAt({ km, pack, totalKm, tables = PACK_TABLES.full, targetSec = 0, figureScale = 1 }) {
  if (!(totalKm > 0)) throw new RangeError('packAt: totalKm is required');
  const out = [];
  const span = WINDOW.behindM + WINDOW.aheadM;
  for (const [pool, slots] of Object.entries(pack)) {
    const perM = poolDensityAt(pool, km, tables);
    if (perM <= 0) continue;
    const frac = (perM * span) / slots.length;
    for (const s of slots) {
      const presence = Math.min(1, Math.max(0, (frac - s.rank) * slots.length / 6));
      if (presence <= 0) continue;
      const off = wrap(s.a0 + s.v * km * 1000, -WINDOW.behindM, WINDOW.aheadM);
      const kmAbs = km + off / 1000;
      if (kmAbs < 0.002 || kmAbs > totalKm - 0.002) continue;
      out.push({ id: s.id, pool, race: tables.runs[pool] ?? tables.race, kmAbs, lateral: s.lateral, scale: s.scale, presence, hash: s.hash, phase0: s.phase0, cadence: s.cadence, amp: s.amp });
    }
  }
  if (hasPacers(targetSec, tables)) out.push(...pacerGroup(km, totalKm, figureScale).map((g) => ({ ...g, race: tables.race })));
  return out;
}

/**
 * Two pacers with balloons ahead of the viewer and a small group of runners tucked behind them, in rows.
 * The group is laid out for figures of drawn size `figureScale`, so big figures do not stand inside each other.
 */
function pacerGroup(km, totalKm, figureScale = 1) {
  const base = { scale: 1, presence: 1, cadence: 1, amp: 1 };
  const at = (rel) => Math.min(Math.max(km + rel / 1000, 0.002), totalKm - 0.002);
  const side = Math.max(1.3, SPACING.lateralM * figureScale * 1.15); // across the road, between neighbours
  const row = Math.max(2.2, SPACING.alongM * figureScale * 1.2); // along the road, between rows
  const front = 8 + 3 * row; // the pacers stand this far ahead of the viewer: three rows fit behind them
  const group = [
    { id: 'pacer-a', pool: 'pacer', relM: front, lateral: -side / 2, hash: 4242, phase0: 0.4 },
    { id: 'pacer-b', pool: 'pacer', relM: front + 0.5, lateral: side / 2, hash: 4243, phase0: 2.9 },
  ];
  const r = rng(99);
  for (let i = 0; i < 9; i++) {
    const rowIndex = Math.floor(i / 3) + 1;
    group.push({
      id: `pace-f${i}`, pool: 'pace-follower', relM: front - rowIndex * row + (r() - 0.5) * row * 0.2,
      lateral: ((i % 3) - 1) * side + (r() - 0.5) * side * 0.15, hash: 5000 + i * 17, phase0: r() * 6.28,
    });
  }
  return group.map((g) => ({ ...base, ...g, kmAbs: at(g.relM) }));
}

exports.WINDOW = WINDOW;
exports.MAX_LATERAL_M = MAX_LATERAL_M;
exports.DENSITY_KNOTS = DENSITY_KNOTS;
exports.OVERTAKER_KNOTS = OVERTAKER_KNOTS;
exports.WALKER_KNOTS = WALKER_KNOTS;
exports.OPPOSITE_KNOTS = OPPOSITE_KNOTS;
exports.HALF_DENSITY_KNOTS = HALF_DENSITY_KNOTS;
exports.HALF_SLOW_KNOTS = HALF_SLOW_KNOTS;
exports.HALF_OPPOSITE_KNOTS = HALF_OPPOSITE_KNOTS;
exports.PACK_TABLES = PACK_TABLES;
exports.POOL_SIZES = POOL_SIZES;
exports.interp = interp;
exports.densityAt = densityAt;
exports.poolDensityAt = poolDensityAt;
exports.rng = rng;
exports.createPack = createPack;
exports.hasPacers = hasPacers;
exports.packAt = packAt;
exports.pacerGroup = pacerGroup;
},
"sim/core/crowd.js": function (exports, __require) {
// Spectators: where the cheering groups stand, from data/cheer-spots.json. Pure functions.
const __imp0 = __require("sim/core/pack.js"); const { rng } = __imp0;
const __imp1 = __require("sim/core/placement.js"); const { HALF_ROAD_M } = __imp1;

/** How a spot's size (1 small, 2 medium, 3 big) turns into clusters of people along the kerb: a cluster every everyM metres, min..max people in it. */
const SIZE_SPEC = {
  1: { everyM: 26, min: 5, max: 8 },
  2: { everyM: 17, min: 7, max: 11 },
  3: { everyM: 11, min: 9, max: 14 },
};
const ROWS = 3; // people stand up to three deep
// Positions are in units of the figure's scale, so a crowd of big figures is as dense as one of small figures.
const COLUMN_STEP = 0.5; // along the road between the people of a cluster
const ROW_STEP = 0.46; // across: the next row
const EDGE_GAP_M = 0.5; // between the ribbon's edge and the nearest shoulder
const REACH = 0.32; // half the width of a figure with its arms up
const KERB_M = HALF_ROAD_M + EDGE_GAP_M; // the road's edge plus the gap: the nearest a body may start

/** Metres from the course centre line to a person (positive = right of the running direction). Never inside the ribbon. */
const lateralOf = (sign, row, jit, scale) => sign * (KERB_M + (REACH + row * ROW_STEP + jit * 0.25) * scale);
/** Metres along the route from the cluster's centre to a person. */
const alongOf = (u, scale) => u * COLUMN_STEP * scale;

const POSE_WEIGHTS = [['wave', 0.26], ['pump', 0.18], ['jump', 0.16], ['flag', 0.14], ['one', 0.1], ['board', 0.1], ['idle', 0.06]];
const pickPose = (r) => {
  let acc = 0;
  for (const [pose, w] of POSE_WEIGHTS) {
    acc += w;
    if (r < acc) return pose;
  }
  return 'idle';
};
const ACCENTS = ['#e63946', '#1d6fd8', '#f4b400', '#2e9e5b', '#ffffff', '#ec407a'];

const hashOf = (text) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

/** Problems with the cheer-spot data, as strings. */
function validateCheerSpots(data, totalKm) {
  const problems = [];
  for (const s of data.spots ?? []) {
    if (!(s.fromKm >= 0 && s.toKm <= totalKm && s.fromKm < s.toKm)) problems.push(`${s.id}: bad km range`);
    if (![1, 2, 3].includes(s.size)) problems.push(`${s.id}: size must be 1, 2 or 3`);
    if (![null, undefined, 'left', 'right'].includes(s.side)) problems.push(`${s.id}: bad side`);
    if (!s.basis) problems.push(`${s.id}: missing basis`);
    for (const q of data.quiet ?? []) {
      if (s.fromKm < q.toKm && s.toKm > q.fromKm) problems.push(`${s.id}: overlaps the quiet zone ${q.id}`);
    }
  }
  return problems;
}

/** True when the basis names a research line instead of a guess. */
const isEvidence = (spot) => /research\/|^0\d-|\.md:\d+/.test(spot.basis ?? '');

/** The spot the viewer is inside at km (or null). */
function cheerAt(spots, km) {
  return spots.find((s) => km >= s.fromKm && km <= s.toKm) ?? null;
}

/**
 * The clusters of people of one cheer spot, in km order. A cluster stands on one side of the course.
 * @returns {Array<{ id, spotId, km, sign: 1 | -1, cols, people: Array<{ u, row, jit, faceDeg, hash, pose, phase, accent }> }>}
 *   u is the place along the road in columns, faceDeg is relative to the running direction
 */
function crowdClusters(spot) {
  const spec = SIZE_SPEC[spot.size] ?? SIZE_SPEC[1];
  const sides = spot.side ? [spot.side] : ['left', 'right'];
  const out = [];
  for (const side of sides) {
    const sign = side === 'right' ? 1 : -1;
    const rand = rng(hashOf(`${spot.id}:${side}`));
    let k = 0;
    for (let m = spot.fromKm * 1000 + (spec.everyM / 2) * (0.6 + rand() * 0.8); m < spot.toKm * 1000; m += spec.everyM * (0.85 + rand() * 0.3), k++) {
      const n = spec.min + Math.floor(rand() * (spec.max - spec.min + 1));
      const cols = Math.ceil(n / ROWS);
      const people = Array.from({ length: n }, (_, i) => ({
        u: Math.floor(i / ROWS) - (cols - 1) / 2 + (rand() - 0.5) * 0.4,
        row: i % ROWS,
        jit: rand(),
        faceDeg: sign * -90 + (rand() - 0.5) * 36,
        hash: Math.floor(rand() * 1e9),
        pose: pickPose(rand()),
        phase: rand() * 2 * Math.PI,
        accent: ACCENTS[Math.floor(rand() * ACCENTS.length)],
      }));
      out.push({ id: `${spot.id}:${sign > 0 ? 'R' : 'L'}${k}`, spotId: spot.id, km: m / 1000, sign, cols, people });
    }
  }
  return out.sort((a, b) => a.km - b.km);
}

exports.SIZE_SPEC = SIZE_SPEC;
exports.ROWS = ROWS;
exports.COLUMN_STEP = COLUMN_STEP;
exports.ROW_STEP = ROW_STEP;
exports.EDGE_GAP_M = EDGE_GAP_M;
exports.REACH = REACH;
exports.KERB_M = KERB_M;
exports.lateralOf = lateralOf;
exports.alongOf = alongOf;
exports.validateCheerSpots = validateCheerSpots;
exports.isEvidence = isEvidence;
exports.cheerAt = cheerAt;
exports.crowdClusters = crowdClusters;
},
"sim/core/text-fit.js": function (exports, __require) {
// Cutting text to a size, and measuring it. Pure: no DOM, so the limits can be tested.

/** Cut a long sentence at sentence or clause ends so that it fits max characters. */
function abbreviate(text, max) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const pieces = clean.split(/(?<=[。；！？])/).filter(Boolean);
  let out = '';
  for (const piece of pieces) {
    if ((out + piece).length > max) break;
    out += piece;
  }
  if (!out) {
    const clauses = pieces[0].split(/(?<=[，、])/).filter(Boolean);
    for (const clause of clauses) {
      if ((out + clause).length > max) break;
      out += clause;
    }
  }
  if (!out) out = clean.slice(0, max - 1);
  return out.replace(/[，、；：\s]+$/, '').replace(/。$/, '');
}

/**
 * The width of a text in em, for bold UI type: a Chinese character or a full-width mark is 1 em, a digit or a letter a little
 * more than half of that. It is a safe estimate (a little wide), used to keep the phone captions inside two lines.
 */
function emWidth(text) {
  let w = 0;
  for (const ch of text) {
    if (ch.codePointAt(0) >= 0x2e00) w += 1;
    else if (ch === ' ') w += 0.3;
    else if (/[0-9]/.test(ch)) w += 0.6;
    else if (/[A-Z]/.test(ch)) w += 0.7;
    else if (/[a-z]/.test(ch)) w += 0.6;
    else w += 0.45; // . : ~ % and the like
  }
  return w;
}

exports.abbreviate = abbreviate;
exports.emWidth = emWidth;
},
"src/race.js": function (exports, __require) {
// The two races of the event: the full marathon and the half marathon. Pure functions, no DOM.
// Both pages read the race from the URL (?race=half) or from the last race the runner chose.
// The full marathon is the default, so every link made before the half existed still opens the full marathon.

const RACE_PARAM = 'race';
const DEFAULT_RACE = 'full';

const RACES = {
  full: { id: 'full', label: '全馬', name: '全程馬拉松', distanceText: '42.195 km' },
  half: { id: 'half', label: '半馬', name: '半程馬拉松', distanceText: '21.0975 km' },
};
const RACE_IDS = Object.keys(RACES);

const isRace = (id) => RACE_IDS.includes(id);

/** The race the query names, or null. */
function raceInQuery(search = '') {
  const id = new URLSearchParams(String(search).replace(/^\?/, '')).get(RACE_PARAM);
  return isRace(id) ? id : null;
}

/**
 * The race to show: the race the URL names, then the last race the runner chose, then the full marathon.
 * A URL with parameters but no race is a full marathon link (full links leave the race out, and every link from
 * before the half marathon has no race). So it opens the full marathon, also for a runner who last chose the half.
 */
function pickRace({ search = '', storedRace = null } = {}) {
  const named = raceInQuery(search);
  if (named) return named;
  if (new URLSearchParams(String(search).replace(/^\?/, '')).size > 0) return DEFAULT_RACE;
  return isRace(storedRace) ? storedRace : DEFAULT_RACE;
}

/** A query with the race in it. The full marathon is the default, so it is left out: old links stay as they were. */
function withRace(query = '', race = DEFAULT_RACE) {
  const q = new URLSearchParams(String(query).replace(/^\?/, ''));
  q.delete(RACE_PARAM);
  const rest = q.toString();
  if (race === DEFAULT_RACE || !isRace(race)) return rest;
  return rest ? `${RACE_PARAM}=${race}&${rest}` : `${RACE_PARAM}=${race}`;
}

/** The query without the race parameter (the input schema reads the rest). */
function withoutRace(query = '') {
  const q = new URLSearchParams(String(query).replace(/^\?/, ''));
  q.delete(RACE_PARAM);
  return q.toString();
}

exports.RACE_PARAM = RACE_PARAM;
exports.DEFAULT_RACE = DEFAULT_RACE;
exports.RACES = RACES;
exports.RACE_IDS = RACE_IDS;
exports.isRace = isRace;
exports.raceInQuery = raceInQuery;
exports.pickRace = pickRace;
exports.withRace = withRace;
exports.withoutRace = withoutRace;
},
"sim/core/cue-short.js": function (exports, __require) {
// The phone form of a cue: one short action line, a tone (urgent or not) and an icon name. Pure.
//
// The long text of a cue (core/cues.js) stays for wide screens. A phone has a caption band of two lines, so it reads the
// short form: it must be readable in a glance, and it is never cut with an ellipsis.
//
// One source for both forms:
//   - Cues that come from numbers (aid stations, checkpoints, grades, turnarounds, landmarks, cheer spots) get their short
//     text from the same fields as the long text, so the numbers cannot differ.
//   - The notes in data/strategy.json and the bottlenecks in data/course.json (and their half marathon twins in data/half/)
//     are prose. Their short wording is the CURATED table of the race, keyed by the start of the source sentence. A number
//     that varies is a token ({km} {end} {len} {time}), filled in from the cue. A fixed number that the sentence itself has
//     (30 seconds, 90 seconds) is written in the short text, and tests/sim-cue-short.test.js checks that it occurs in the
//     source sentence. A sentence that both races say, with the same numbers, shares one entry.
const __imp0 = __require("sim/core/text-fit.js"); const { abbreviate } = __imp0;
const __imp1 = __require("src/race.js"); const { DEFAULT_RACE } = __imp1;

/** At 320 px one line holds about 14 em of bold 17 px type; the band holds two lines. */
const ONE_LINE_EM = 14.5;
const MAX_SHORT_EM = 26;
/** A cue that has no curated wording is cut to this many characters (the tests make sure that none of the real cues needs it). */
const FALLBACK_CHARS = 14;

/** 7.5, 21.1, 26: no trailing zero. */
const kmText = (km) => String(Number(km.toFixed(1)));
const BRIEF_SEPARATOR = /[：，]/;

const T = (at, short, opts = {}) => ({ at, short, ...opts });
const URGENT = { urgent: true };

// Entries that both races share (the same sentence, the same numbers).
const NO_AID_BEFORE_5 = T('0~5 公里沒有水站', '{end}K 前沒水站：到站拿後段桌', { icon: 'drink' });
const CAT_EYES = T('仁愛路有貓眼石', '仁愛路有貓眼石：雨天路面滑', { icon: 'warn' });

/** Curated short wording of the full marathon, in course order. `at` is the start of the source sentence (after "留意：" for a bottleneck). */
const FULL = [
  T('人多。不要推擠', '人多：不要推擠', { icon: 'warn' }),
  NO_AID_BEFORE_5,
  T('第 1 公里人多', '人多：慢 5~15 秒，不要左右穿插', { icon: 'warn' }),
  CAT_EYES,
  T('4.5~10 公里有 7 個轉彎', '{km}~{end}K 有 7 個轉彎：走內側', { icon: 'turn' }),
  T('第一個水站幾乎一定壅擠', '第一個水站很擠', { icon: 'warn' }),
  T('8.4~8.8 公里（忠孝西路', '高樓多：看圈平均配速', { icon: 'warn' }),
  T('10 公里檢查', '{km}K 檢查 {time}：太快就放慢', { icon: 'clock' }),
  T('10 公里起半馬跑者併入', '半馬跑者併入：不跟他們的速度', { icon: 'warn' }),
  T('13.6~14.0 公里上中山橋', '上橋 {len} 公里：慢一點沒關係', { ...URGENT, icon: 'climb' }),
  T('14.1 公里後全馬走快車道', '全馬走快車道內側兩線'),
  T('中山橋尾到北安路分流', '橋尾分流：全馬走快車道內側', { icon: 'warn' }),
  T('14.5~18.7 公里往東，路平', '路平：最容易維持配速'),
  T('17.5~20 公里開始找集團', '找 4~8 人集團：上匝道前跟好'),
  T('20 公里水站是上環東前', '最後有食物的水站：一定喝水', { icon: 'drink' }),
  T('20.4~20.7 公里上匝道', '上匝道 {len} 公里：縮小步幅', { ...URGENT, icon: 'climb' }),
  T('東北風時這一段是逆風', '逆風沒遮蔽：躲在集團後面'),
  T('逐公里表在這一段已經放慢', '照逐公里表跑：不追平均配速'),
  T('路面有橫向傾斜', '路面傾斜：靠內側，小心貓眼石', { icon: 'warn' }),
  T('22.6~23.1 公里是第二段上坡', '第二段上坡 {len} 公里：升到最高層', { ...URGENT, icon: 'climb' }),
  T('25 公里檢查', '{km}K 檢查 {time}：心率高改 B', { icon: 'clock' }),
  T('26.0~26.5 公里下匝道', '下匝道 {len} 公里：放鬆，不要衝', { icon: 'down' }),
  T('河濱自行車道窄', '河濱道窄：提早看路，外側超車', { icon: 'warn' }),
  T('腿出現抽筋前兆', '抽筋前兆：放慢 10~20 秒', { icon: 'warn' }),
  T('26.8 公里是 180 度折返', '{km}K 180 度折返：減速通過', { ...URGENT, icon: 'turn' }),
  T('港東街急轉', '急彎加窄口：減速通過', { ...URGENT, icon: 'turn' }),
  T('河濱自行車道彎多', '河濱道彎多路窄：小心推擠', { icon: 'warn' }),
  T('28.2~31.3 公里在高架下方', '高架下：手錶會飄，看公里牌', { icon: 'warn' }),
  T('29~33.5 公里往西南西', '順風段：不要快過計畫 5 秒'),
  T('30 公里檢查', '{km}K 決定點：落後 90 秒改 B', { ...URGENT, icon: 'decision' }),
  T('33.9~36.5 公里轉向北', '轉向北：側逆風，第二個難點', { icon: 'warn' }),
  T('約 37.3 公里是迎風折返點', '{km}K 迎風折返：180 度掉頭', { ...URGENT, icon: 'turn' }),
  T('迎風折返點，180°', '折返點：180 度掉頭', { ...URGENT, icon: 'turn' }),
  T('35 公里吃最後一包能量膠', '{km}K 吃最後一包能量膠', { ...URGENT, icon: 'gel' }),
  T('38.6 公里出基6 水門', '出水門：右轉再左轉，短上坡', { ...URGENT, icon: 'turn' }),
  T('基6 水門出口', '出水門：右轉再左轉', { ...URGENT, icon: 'turn' }),
  T('塔悠路往南', '塔悠路往南：東北風時順風'),
  T('40 公里有計時鐘', '{km}K 有計時鐘：核對大會時間', { icon: 'clock' }),
  T('全馬與半馬匯集', '全馬半馬匯集：小心相撞', { icon: 'warn' }),
  T('還有力氣，從 40 公里開始', '有力氣：每公里加快 5~10 秒'),
  T('40.15 公里右轉進南京東路', '右轉進南京東路：直線 1.8 公里', { icon: 'turn' }),
  T('最後左轉進臺北田徑場', '左轉進田徑場：終點在場內', { icon: 'turn' }),
];

/** Curated short wording of the half marathon, in course order. */
const HALF = [
  T('半馬 19,000 人同一槍起跑。後段分區過起跑線要 7~15 分鐘。前', '前 2 公里很擠：慢 30 秒正常', { icon: 'warn' }),
  T('半馬 19,000 人同一槍起跑。後段分區過起跑線要 7~15 分鐘。關門', '後段分區過起跑線要 7~15 分鐘', { icon: 'clock' }),
  NO_AID_BEFORE_5,
  T('第 1 公里人多，會慢 15~40 秒', '人多：慢 15~40 秒，別左右穿插', { icon: 'warn' }),
  CAT_EYES,
  T('第一個水站很擠', '第一個水站很擠：拿後段桌', { icon: 'warn' }),
  T('5.8 公里在杭州南路過金華街口後 180 度折返', '{km}K 180 度折返：減速走內側', { ...URGENT, icon: 'turn' }),
  T('杭州南路過金華街口後 180°', '180 度折返：減速通過', { ...URGENT, icon: 'turn' }),
  T('7.1 公里景福門是第一個關門點', '{km}K 第一個關門點 08:15', { icon: 'clock' }),
  T('7.1 公里起比較慢的全馬跑者', '全馬跑者同路：超車先看清楚', { icon: 'warn' }),
  T('7.5 公里吃第一包能量膠', '{km}K 吃第一包能量膠', { ...URGENT, icon: 'gel' }),
  T('10.65~11.0 公里上中山橋', '上橋 {len} 公里：慢一點沒關係', { ...URGENT, icon: 'climb' }),
  T('中山橋上人很多', '橋上人多：橋尾後機車道較窄', { icon: 'warn' }),
  T('11.1 公里中山橋尾是第二個關門點', '{km}K 第二個關門點 08:49', { icon: 'clock' }),
  T('人潮到樂群一路才散開', '人多：到樂群一路才散開', { icon: 'warn' }),
  T('北安路到樂群一路往東，路平', '路平：到樂群一路人潮才散開'),
  T('15 公里吃第二包能量膠', '{km}K 吃第二包能量膠', { ...URGENT, icon: 'gel' }),
  T('15 公里檢查', '{km}K 決定點：落後 60 秒改 B', { ...URGENT, icon: 'decision' }),
  T('堤頂大道往南，沒有遮蔽', '沒遮蔽：有風跟在別人後面'),
  T('17.36 公里全馬跑者往左上', '全馬往左上匝道：半馬直行', { icon: 'turn' }),
  T('17.9 公里麥帥二橋匝道旁', '{km}K 最後關門點 09:47', { icon: 'clock' }),
  T('18.6 公里右轉南京東路六段', '右轉上麥帥一橋：縮小步幅', { ...URGENT, icon: 'climb' }),
  T('終點在南京東路四段', '終點在健康路口前：過線繼續走', { icon: 'flag' }),
  T('麥帥一橋：最後 3 km', '麥帥一橋：最後的難點，別硬衝', { icon: 'climb' }),
  T('過基隆河之後下橋', '下橋：放鬆讓重力帶，不要衝', { icon: 'down' }),
  T('20 公里水站在南京東路五段', '不吃膠：喝一口水就好', { icon: 'drink' }),
  T('南京東路最後直線約 1.4 公里', '最後直線：有力氣就加快'),
  T('終點前很擠', '終點前很擠：過線繼續走', { icon: 'warn' }),
];

/** Curated short wording by race. */
const CURATED = { full: FULL, half: HALF };

/** The sentence a curated entry is matched against. */
const sourceOf = (cue) => (cue.raw ?? cue.text).replace(/^留意：/, '');

/** The curated entries of a race that match a cue (one for every real cue: the tests check it). */
const curatedFor = (cue, race = DEFAULT_RACE) => (CURATED[race] ?? CURATED[DEFAULT_RACE]).filter((e) => sourceOf(cue).startsWith(e.at));

const TOKENS = {
  '{km}': (c) => kmText(c.km),
  '{end}': (c) => kmText(c.endKm),
  '{len}': (c) => (c.endKm - c.km).toFixed(1),
  '{time}': (c) => c.timeText,
};

/** Fill the tokens of a curated short text from the cue. A token that the cue cannot fill is left in place (the tests catch it). */
const fillTokens = (template, cue) => Object.entries(TOKENS).reduce((s, [token, value]) => s.replaceAll(token, () => value(cue) ?? token), template);

const ICON_BY_KIND = { aid: 'drink', checkpoint: 'clock', grade: 'climb', turnaround: 'turn', final: 'flag', landmark: 'pin', cheer: 'cheer', bottleneck: 'warn' };

/** "30K 決定點：落後 90 秒改 B" -> "30K 決定點": the first part, for the next line when the whole text is too wide. */
function briefOf(short) {
  const head = short.split(BRIEF_SEPARATOR)[0];
  return head.length >= 2 ? head : short;
}

/** The brief without a bracket note ("醫護站（中山橋前）" -> "醫護站"): the last form of the next line. */
const bareOf = (brief) => brief.replace(/（.*?）/g, '').trim() || brief;

/** The short text, tone and icon of a cue by its kind. */
function formOf(cue, race) {
  switch (cue.kind) {
    case 'aid':
      return { short: `${kmText(cue.stationKm)}K 水站：${cue.planText}`, urgent: cue.gel, icon: cue.gel ? 'gel' : 'drink' };
    case 'checkpoint':
      return { short: `${kmText(cue.km)}K 檢查點：目標 ${cue.timeText}`, icon: 'clock' };
    case 'grade': {
      const up = cue.gradePct > 0;
      return { short: `${up ? '上坡' : '下坡'} ${(cue.endKm - cue.km).toFixed(1)} 公里：${cue.placeName}`, urgent: up, icon: up ? 'climb' : 'down' };
    }
    case 'turnaround':
      return { short: cue.turnKind === 'turnaround' ? '折返點：180 度掉頭' : '進水門：減速通過', urgent: true, icon: 'turn' };
    case 'final':
      return { short: cue.text, urgent: true, icon: 'flag' };
    case 'landmark':
    case 'cheer':
      return { short: cue.text, icon: ICON_BY_KIND[cue.kind] };
    default: {
      // strategy, bottleneck, general: the curated wording, or (never for the real data) a cut of the long text
      const [entry] = curatedFor(cue, race);
      if (entry) return { short: fillTokens(entry.short, cue), urgent: Boolean(entry.urgent), icon: entry.icon ?? ICON_BY_KIND[cue.kind] ?? 'note' };
      return { short: abbreviate(sourceOf(cue), FALLBACK_CHARS), icon: ICON_BY_KIND[cue.kind] ?? 'note' };
    }
  }
}

/**
 * @param {object} cue a cue of core/cues.js with the fields its kind needs (see buildCues)
 * @param {string} [race] 'full' or 'half': the prose of each race has its own curated wording
 * @returns {{ short: string, brief: string, bare: string, tone: 'urgent' | 'info', icon: string }}
 *   brief and bare are the shorter forms of the next line, for a screen where the short form does not fit beside the distance
 */
function phoneForm(cue, race = DEFAULT_RACE) {
  const { short, urgent = false, icon } = formOf(cue, race);
  const brief = briefOf(short);
  return { short, brief, bare: bareOf(brief), tone: urgent ? 'urgent' : 'info', icon };
}

/** The form of a line that is not a cue (the section headline that shows when no cue is active, the finish line). */
const plainForm = (text, { tone = 'info', icon = 'note' } = {}) => {
  const short = abbreviate(text, FALLBACK_CHARS);
  const brief = briefOf(short);
  return { short, brief, bare: bareOf(brief), tone, icon };
};

exports.ONE_LINE_EM = ONE_LINE_EM;
exports.MAX_SHORT_EM = MAX_SHORT_EM;
exports.FALLBACK_CHARS = FALLBACK_CHARS;
exports.kmText = kmText;
exports.BRIEF_SEPARATOR = BRIEF_SEPARATOR;
exports.CURATED = CURATED;
exports.sourceOf = sourceOf;
exports.curatedFor = curatedFor;
exports.fillTokens = fillTokens;
exports.briefOf = briefOf;
exports.bareOf = bareOf;
exports.phoneForm = phoneForm;
exports.plainForm = plainForm;
},
"sim/core/cues.js": function (exports, __require) {
// Running captions: the reminder for "now" and the next one with its distance, built from data we already have
// (strategy points, bottlenecks, aid stations and the fuel plan, grades, goal checkpoints, landmarks, cheer spots).
// Pure functions. The wording comes from the data files; this module only cuts and joins it.
const __imp0 = __require("src/domain/time.js"); const { formatTime } = __imp0;
const __imp1 = __require("sim/core/hud-model.js"); const { distanceText, NOTABLE_GRADE_PCT } = __imp1;
const __imp2 = __require("sim/core/aid-signs.js"); const { stationSpec, captionText, planText } = __imp2;
const __imp3 = __require("sim/core/text-fit.js"); const { abbreviate } = __imp3;
const __imp4 = __require("sim/core/cue-short.js"); const { phoneForm, plainForm } = __imp4;



const PRIORITY = { turnaround: 0, final: 0, strategy: 1, bottleneck: 2, aid: 3, checkpoint: 4, grade: 5, landmark: 6, cheer: 7, general: 9 };
const MAX_NOW_CHARS = 52;
const MAX_NEXT_CHARS = 30;
const LONG_RANGE_KM = 1.5; // a km range longer than this is a "keep in mind" note, not a place
const AID_APPROACH_KM = 0.3; // the aid station caption starts this far before the table
const HOLD_KM = { min: 0.3, max: 0.9 }; // how long a place-bound cue stays as "now" after its start
const ROTATE_KM = 0.9; // a general note changes after this many km

const LEADING_KM = /^(?:約\s*)?(\d+(?:\.\d+)?)(?:\s*[~～–-]\s*(\d+(?:\.\d+)?))?\s*(?:公里|K|km)\s*/i;

/** Text that cannot stand without its km phrase ("14.1 公里後全馬走…", "26.8 公里是 180 度折返"). */
const NEEDS_KM_PHRASE = /^(後|起|是|有|在|往|轉向|的|開始|檢查|（)/;

/**
 * "26.0~26.5 公里下匝道，…" -> { fromKm: 26, toKm: 26.5, rest: "下匝道，…" }; null when the text has no leading km.
 * rest keeps the km phrase when the text would not read without it.
 */
function parseLeadingKm(text) {
  const m = LEADING_KM.exec(text);
  if (!m) return null;
  const from = Number(m[1]);
  const to = m[2] === undefined ? from : Number(m[2]);
  const rest = text.slice(m[0].length).replace(/^[：:，,、]/, '');
  return { fromKm: from, toKm: Math.max(from, to), rest: NEEDS_KM_PHRASE.test(rest) ? text : rest };
}

const cue = (kind, km, endKm, text, extra = {}) => ({ kind, priority: PRIORITY[kind], km, endKm: Math.max(km, endKm), text, ...extra });

/** The stretch a note without a leading km applies to: a road it names, "第 N 公里", "從 N 公里開始", "最後", else its whole section. */
function rangeOfNote(raw, section, course) {
  const first = /第\s*(\d+(?:\.\d+)?)\s*公里/.exec(raw);
  if (first) return { from: Math.max(section.fromKm, Number(first[1]) - 1), to: Math.min(section.toKm, Number(first[1])) };
  const from = /從\s*(\d+(?:\.\d+)?)\s*公里開始/.exec(raw);
  if (from) return { from: Number(from[1]), to: section.toKm };
  if (raw.startsWith('最後')) return { from: Math.max(section.fromKm, section.toKm - 1.2), to: section.toKm };
  const roadOf = (seg) => seg.road.replace(/[（(].*$/, '').replace(/[一二三四五六七八九十]段.*$/, '');
  const named = course.segments
    .filter((seg) => seg.toKm > section.fromKm && seg.fromKm < section.toKm)
    .map((seg) => ({ seg, base: roadOf(seg) }))
    .filter(({ base }) => base.length >= 3 && raw.includes(base));
  if (named.length) {
    const base = named.sort((a, b) => b.base.length - a.base.length)[0].base;
    const segs = named.filter((n) => n.base === base).map((n) => n.seg);
    return { from: Math.min(...segs.map((x) => x.fromKm)), to: Math.max(...segs.map((x) => x.toKm)) };
  }
  return { from: section.fromKm, to: section.toKm };
}

function strategyCues(strategy, course) {
  const out = [];
  for (const section of course.sections) {
    const points = strategy.sections?.[section.id]?.points ?? [];
    const general = [];
    for (const raw of points) {
      const lead = parseLeadingKm(raw);
      if (!lead || lead.fromKm < section.fromKm - 0.01 || lead.fromKm > section.toKm + 0.01) {
        general.push(raw);
        continue;
      }
      const long = lead.toKm - lead.fromKm > LONG_RANGE_KM;
      out.push(cue(long ? 'general' : 'strategy', lead.fromKm, lead.toKm, lead.rest || raw, { raw, fromKm: lead.fromKm, toKm: lead.toKm, section: section.id }));
    }
    for (const raw of general) {
      const { from, to } = rangeOfNote(raw, section, course);
      out.push(cue('general', from, to, raw, { raw, section: section.id }));
    }
  }
  return out;
}

/** "總統府（右側）"; a name that already has brackets gets a comma: "麗正門（南門），右側". */
const nameWithSide = (lm) => (/（/.test(lm.name) ? `${lm.name}，${sideText(lm)}` : `${lm.name}（${sideText(lm)}）`);
const sideText = (lm) => (lm.distM > 300 ? `${lm.side === 'left' ? '左' : '右'}側遠處` : `${lm.side === 'left' ? '左' : '右'}側`);

/**
 * All cues of the course, sorted by km.
 * @param {object} p
 * @param {object} p.strategy data/strategy.json
 * @param {object} p.course data/course.json
 * @param {object} p.fuel buildFuelPlan() result (stations with gel flags)
 * @param {object} p.plan buildPlan() result (goals with checkpoints)
 * @param {Array} [p.landmarks] placed landmarks; only those with a model become cues
 * @param {Array} [p.cheerSpots]
 * @param {Array} [p.turnarounds] route points of kind turnaround or floodgate ({ km, kind, name })
 * @param {string} [p.race] 'full' (default) or 'half': picks the curated short wording of the prose notes (cue-short.js)
 */
function buildCues({ strategy, course, fuel, plan, landmarks = [], cheerSpots = [], turnarounds = [], race }) {
  const cues = strategyCues(strategy, course);
  const strategyAt = (km, tol) => cues.some((c) => c.kind === 'strategy' && Math.abs(c.km - km) <= tol);

  for (const b of course.bottlenecks) {
    if (strategyAt(b.fromKm, 0.25) && b.issue.length > 12 && b.toKm - b.fromKm > 3) continue;
    cues.push(cue('bottleneck', b.fromKm, b.toKm, `留意：${b.issue}`, { long: b.toKm - b.fromKm > LONG_RANGE_KM }));
  }
  for (const s of fuel.stations) {
    // The same contents as the sign over the station, and the caption comes before the table, so the runner can choose in time.
    cues.push(cue('aid', Math.max(0, s.km - AID_APPROACH_KM), s.km + 0.1, captionText(stationSpec(s)), { stationKm: s.km, gel: s.gel, planText: planText(stationSpec(s)), whole: true }));
  }
  const goal = plan.goals?.A;
  for (const c of goal?.checkpoints ?? []) {
    const timeText = formatTime(c.cumChipSec);
    const label = `A 目標 ${timeText}`;
    const km = Number(c.km.toFixed(1));
    const same = cues.find((x) => x.kind === 'strategy' && Math.abs(x.km - c.km) <= 0.05 && /檢查/.test(x.text));
    if (same) Object.assign(same, { text: `${km} 公里檢查點（${label}）：${same.text.replace(/^.*?檢查[：:]?/, '')}`, timeText });
    else cues.push(cue('checkpoint', c.km, c.km + 0.2, `${km} 公里檢查點：${label}`, { timeText }));
  }
  for (const g of course.grades) {
    if (Math.abs(g.gradePct) < NOTABLE_GRADE_PCT || strategyAt(g.fromKm, 0.25)) continue;
    cues.push(cue('grade', g.fromKm, g.toKm, `${g.gradePct > 0 ? '上坡' : '下坡'}：${g.name}，約 ${Math.abs(g.gradePct)}%`, { gradePct: g.gradePct, placeName: g.name }));
  }
  for (const t of turnarounds) {
    if (strategyAt(t.km, 0.6)) continue;
    cues.push(cue('turnaround', t.km - 0.05, t.km + 0.15, `${t.kind === 'turnaround' ? '折返點' : '水門'}：${t.name}`, { turnKind: t.kind, placeName: t.name }));
  }
  const total = course.distanceKm;
  cues.push(cue('final', total - 1, total, '最後 1 公里'));
  for (const lm of landmarks) {
    if (!lm.hasModel || lm.kind === 'arch' || lm.id === 'city-hall') continue;
    cues.push(cue('landmark', lm.km - 0.1, lm.km + 0.2, nameWithSide(lm), { landmarkId: lm.id, placeKm: lm.km }));
  }
  for (const s of cheerSpots) cues.push(cue('cheer', s.fromKm, Math.min(s.toKm, s.fromKm + 0.8), `加油區：${s.name}`, { cheerId: s.id }));

  for (const c of cues) Object.assign(c, phoneForm(c, race)); // short, brief, tone, icon: the phone caption band reads these
  return cues.sort((a, b) => a.km - b.km || a.priority - b.priority);
}

/** True when a cue is a place-bound reminder (not a long-range note that rotates). */
const isPlace = (c) => c.kind !== 'general' && !c.long;

function holdEnd(c) {
  return Math.min(Math.max(c.endKm, c.km + HOLD_KM.min), c.km + HOLD_KM.max);
}

/** The caption at the finish line, while the fireworks go off. */
const FINISH_CAPTION = { now: { text: '抵達終點，恭喜完賽！', kind: 'final', short: '抵達終點，完賽！', brief: '抵達終點', bare: '抵達終點', tone: 'urgent', icon: 'flag' }, next: null };

/**
 * What to show at km.
 * @returns {{ now: { text, kind, short, tone, icon } | null, next: { text, kind, short, brief, bare, tone, icon, distKm, distText } | null }}
 *   text is the long form (wide screens); short, brief, tone and icon are for the phone band (see cue-short.js)
 */
function captionAt(cues, km, { fallback = '' } = {}) {
  const active = cues.filter((c) => isPlace(c) && km >= c.km - 1e-9 && km <= holdEnd(c));
  active.sort((a, b) => b.km - a.km || a.priority - b.priority);
  // A recent cue wins, but when two start within 50 m the more important one wins.
  let now = active[0];
  if (now) now = active.filter((c) => now.km - c.km < 0.05).sort((a, b) => a.priority - b.priority)[0];
  // On the way to an aid station its contents stay up: the runner must be able to read them before the table.
  const aidNow = active.find((c) => c.kind === 'aid' && km <= c.stationKm + 0.02);
  if (aidNow) now = aidNow;

  if (!now) {
    const pool = cues.filter((c) => (c.kind === 'general' || c.long) && km >= c.km - 1e-9 && km <= c.endKm);
    if (pool.length) now = pool[Math.floor(km / ROTATE_KM) % pool.length];
  }

  const ahead = cues.find((c) => isPlace(c) && c.km > km + 0.01 && c !== now);
  const peers = ahead ? cues.filter((c) => isPlace(c) && Math.abs(c.km - ahead.km) < 0.02 && c.km > km + 0.01) : [];
  const nextCue = peers.sort((a, b) => a.priority - b.priority)[0];

  const nextText = (c) => (c.whole ? abbreviate(`${c.stationKm} 公里水站${c.gel ? '：吃膠' : ''}`, MAX_NEXT_CHARS) : abbreviate(c.text, MAX_NEXT_CHARS));
  const distOf = (c) => (c.stationKm ?? c.km) - km; // the distance to the place, not to the start of a caption that leads it
  const form = (c) => ({ short: c.short, tone: c.tone, icon: c.icon });
  return {
    now: now
      ? { text: now.whole ? now.text : abbreviate(now.text, MAX_NOW_CHARS), kind: now.kind, ...form(now) }
      : fallback
        ? { text: fallback, kind: 'general', ...plainForm(fallback) }
        : null,
    next: nextCue ? { text: nextText(nextCue), kind: nextCue.kind, ...form(nextCue), brief: nextCue.brief, bare: nextCue.bare, distKm: distOf(nextCue), distText: `再 ${distanceText(distOf(nextCue))}` } : null,
  };
}

exports.PRIORITY = PRIORITY;
exports.MAX_NOW_CHARS = MAX_NOW_CHARS;
exports.MAX_NEXT_CHARS = MAX_NEXT_CHARS;
exports.parseLeadingKm = parseLeadingKm;
exports.rangeOfNote = rangeOfNote;
exports.buildCues = buildCues;
exports.FINISH_CAPTION = FINISH_CAPTION;
exports.captionAt = captionAt;
exports.abbreviate = abbreviate;
},
"sim/core/tour.js": function (exports, __require) {
// Tour mode: video time -> km with a variable speed. Fast on plain stretches, slow near the points of interest.
// Pure functions: no DOM, no clock. The speed is smooth (a sum of bumps), so the camera never jerks.
const __imp0 = __require("sim/core/geo.js"); const { clamp } = __imp0;

const STEP_KM = 0.005;

/** Extra slowness of each kind of point of interest: weight w makes the camera (1 + w) times slower at its centre. */
const POI_WEIGHTS = {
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
function buildPois({ course, points = [], gelKms = [], landmarks = [], cheerSpots = [], checkpointsKm = [] }) {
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
function slownessAt(pois, km) {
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
function createTour(pois, { totalKm, durationSec }) {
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
function swingAmplitude(lm) {
  if (Number.isFinite(lm.swingDeg)) return lm.swingDeg;
  return clamp((Math.atan(lm.distM / 140) * 180) / Math.PI, 14, 72);
}

/**
 * How far to turn the camera toward the landmarks (degrees, positive = clockwise = toward the right side).
 * A smooth bump around each modelled landmark that is off the road; bumps add up.
 */
function swingAt(landmarks, km) {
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
function createTourPlayer(tour) {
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

exports.POI_WEIGHTS = POI_WEIGHTS;
exports.buildPois = buildPois;
exports.slownessAt = slownessAt;
exports.createTour = createTour;
exports.swingAmplitude = swingAmplitude;
exports.swingAt = swingAt;
exports.createTourPlayer = createTourPlayer;
},
"sim/core/mesh.js": function (exports, __require) {
// A tiny low-poly mesh builder: flat-shaded triangles with one colour each. Pure maths, no WebGL.
// Local frame: x east, y north, z up, metres. Vertex layout (9 floats): x y z  nx ny nz  r g b.
// Every primitive is built in the current transform (translate / rotate / scale), with its origin at the
// centre of its base, so that a model reads like a stack of blocks.

const FLOATS_PER_VERTEX = 9;

const DEG = Math.PI / 180;

/** '#rrggbb' or [r, g, b] in 0..1 -> [r, g, b] in 0..1. */
function rgb(c) {
  if (Array.isArray(c)) return c;
  const n = parseInt(c.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Mix two colours: t = 0 gives a, t = 1 gives b. */
const mix = (a, b, t) => rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t);
/** Scale the brightness of a colour. */
const shade = (c, k) => rgb(c).map((v) => Math.min(1, Math.max(0, v * k)));

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; // row-major 3x4

/** a * b for two 3x4 affine matrices (b is applied first). */
function mul(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c];
    o[r * 4 + 3] = a[r * 4] * b[3] + a[r * 4 + 1] * b[7] + a[r * 4 + 2] * b[11] + a[r * 4 + 3];
  }
  return o;
}

class MeshBuilder {
  constructor(capacityVertices = 2048) {
    this.data = new Float32Array(capacityVertices * FLOATS_PER_VERTEX);
    this.count = 0; // vertices
    this.m = IDENTITY.slice();
    this.stack = [];
    this.color = [0.8, 0.8, 0.8];
  }

  clear() {
    this.count = 0;
    this.m = IDENTITY.slice();
    this.stack.length = 0;
    return this;
  }

  /** The vertices written so far (a view, valid until the next write). */
  vertices() {
    return this.data.subarray(0, this.count * FLOATS_PER_VERTEX);
  }

  /** A copy that stays valid. */
  toFloat32Array() {
    return this.vertices().slice();
  }

  // --- transform stack -------------------------------------------------------------------------------------------
  save() {
    this.stack.push(this.m);
    return this;
  }
  restore() {
    this.m = this.stack.pop() ?? IDENTITY.slice();
    return this;
  }
  /** Run fn inside a saved transform. */
  with(fn) {
    this.save();
    fn(this);
    return this.restore();
  }
  translate(x, y, z = 0) {
    this.m = mul(this.m, [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]);
    return this;
  }
  scale(x, y = x, z = x) {
    this.m = mul(this.m, [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0]);
    return this;
  }
  /** Turn counter-clockwise (seen from above) by deg around the local z axis. */
  rotateZ(deg) {
    const c = Math.cos(deg * DEG);
    const s = Math.sin(deg * DEG);
    this.m = mul(this.m, [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]);
    return this;
  }
  /** Rotate around the local x axis (positive tips +y toward +z). */
  rotateX(deg) {
    const c = Math.cos(deg * DEG);
    const s = Math.sin(deg * DEG);
    this.m = mul(this.m, [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]);
    return this;
  }
  /** Rotate around the local y axis (positive tips +z toward +x). */
  rotateY(deg) {
    const c = Math.cos(deg * DEG);
    const s = Math.sin(deg * DEG);
    this.m = mul(this.m, [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]);
    return this;
  }
  setColor(c) {
    this.color = rgb(c);
    return this;
  }
  /** A local point in the output frame. */
  point(x, y, z) {
    const m = this.m;
    return [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];
  }
  /** A local direction in the output frame (rotation and scale only). */
  direction(x, y, z) {
    const m = this.m;
    return [m[0] * x + m[1] * y + m[2] * z, m[4] * x + m[5] * y + m[6] * z, m[8] * x + m[9] * y + m[10] * z];
  }

  // --- raw triangles ---------------------------------------------------------------------------------------------
  #grow(extra) {
    const need = (this.count + extra) * FLOATS_PER_VERTEX;
    if (need <= this.data.length) return;
    const next = new Float32Array(Math.max(need, this.data.length * 2));
    next.set(this.data);
    this.data = next;
  }

  /** One triangle of output-frame points; the normal points the way `want` (if given) points. */
  #tri(p, q, r, color, want) {
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
    const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-12) return; // degenerate
    nx /= len; ny /= len; nz /= len;
    if (want && nx * want[0] + ny * want[1] + nz * want[2] < 0) {
      [q, r] = [r, q];
      nx = -nx; ny = -ny; nz = -nz;
    }
    this.#grow(3);
    const d = this.data;
    let o = this.count * FLOATS_PER_VERTEX;
    for (const v of [p, q, r]) {
      d[o++] = v[0]; d[o++] = v[1]; d[o++] = v[2];
      d[o++] = nx; d[o++] = ny; d[o++] = nz;
      d[o++] = color[0]; d[o++] = color[1]; d[o++] = color[2];
    }
    this.count += 3;
  }

  /**
   * A flat convex polygon (as a fan) from local points, facing `wantLocal` (a local direction) when given.
   * @param {number[][]} pts local [x, y, z] points in order
   */
  polygon(pts, color = this.color, wantLocal = null) {
    const world = pts.map((p) => this.point(p[0], p[1], p[2]));
    const want = wantLocal ? this.direction(wantLocal[0], wantLocal[1], wantLocal[2]) : null;
    const c = rgb(color);
    for (let i = 1; i < world.length - 1; i++) this.#tri(world[0], world[i], world[i + 1], c, want);
    return this;
  }

  // --- solids ----------------------------------------------------------------------------------------------------
  /**
   * Box centred on x and y, standing on z = 0.
   * @param {{ bottom?: boolean, top?: boolean }} [faces]
   */
  box(w, d, h, color = this.color, { bottom = true, top = true } = {}) {
    const x = w / 2, y = d / 2;
    const P = (sx, sy, z) => [sx * x, sy * y, z];
    const c = color;
    this.polygon([P(1, -1, 0), P(1, 1, 0), P(1, 1, h), P(1, -1, h)], c, [1, 0, 0]); // east
    this.polygon([P(-1, 1, 0), P(-1, -1, 0), P(-1, -1, h), P(-1, 1, h)], c, [-1, 0, 0]); // west
    this.polygon([P(1, 1, 0), P(-1, 1, 0), P(-1, 1, h), P(1, 1, h)], c, [0, 1, 0]); // north
    this.polygon([P(-1, -1, 0), P(1, -1, 0), P(1, -1, h), P(-1, -1, h)], c, [0, -1, 0]); // south
    if (top) this.polygon([P(-1, -1, h), P(1, -1, h), P(1, 1, h), P(-1, 1, h)], c, [0, 0, 1]);
    if (bottom) this.polygon([P(-1, -1, 0), P(-1, 1, 0), P(1, 1, 0), P(1, -1, 0)], c, [0, 0, -1]);
    return this;
  }

  /**
   * Square frustum: a rectangle w0 x d0 at z = 0 narrowing (or widening) to w1 x d1 at z = h.
   * With w1 = d1 = 0 it is a pyramid.
   */
  taper(w0, d0, w1, d1, h, color = this.color, { bottom = true, top = true } = {}) {
    const B = (sx, sy) => [sx * w0 / 2, sy * d0 / 2, 0];
    const T = (sx, sy) => [sx * w1 / 2, sy * d1 / 2, h];
    const c = color;
    const dir = (dx, dy, rise) => [dx, dy, rise];
    const tilt = (wTop, wBot) => (wBot - wTop) / 2 / Math.max(h, 1e-6); // outward lean of a side face
    this.polygon([B(1, -1), B(1, 1), T(1, 1), T(1, -1)], c, dir(1, 0, tilt(w1, w0)));
    this.polygon([B(-1, 1), B(-1, -1), T(-1, -1), T(-1, 1)], c, dir(-1, 0, tilt(w1, w0)));
    this.polygon([B(1, 1), B(-1, 1), T(-1, 1), T(1, 1)], c, dir(0, 1, tilt(d1, d0)));
    this.polygon([B(-1, -1), B(1, -1), T(1, -1), T(-1, -1)], c, dir(0, -1, tilt(d1, d0)));
    if (top && (w1 > 0 || d1 > 0)) this.polygon([T(-1, -1), T(1, -1), T(1, 1), T(-1, 1)], c, [0, 0, 1]);
    if (bottom) this.polygon([B(-1, -1), B(-1, 1), B(1, 1), B(1, -1)], c, [0, 0, -1]);
    return this;
  }

  /** A box between two local points, with a square section of `thick` metres (limbs, spokes, struts). */
  beam(a, b, thick, color = this.color, faces) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-9) return this;
    return this.with((m) => {
      m.translate(a[0], a[1], a[2]);
      // turn the local z axis onto the beam direction
      const yaw = Math.atan2(dy, dx) / DEG;
      const tilt = Math.acos(Math.max(-1, Math.min(1, dz / len))) / DEG;
      m.rotateZ(yaw).rotateY(tilt).box(thick, thick, len, color, faces);
    });
  }

  /**
   * Solid of revolution around the local z axis from a profile of [r, z] points. List the points counter-clockwise
   * in the (r, z) half plane (r to the right, z up): a closed cylinder is (0,0) (R,0) (R,H) (0,H).
   */
  lathe(profile, segments = 16, color = this.color, { phase = 0 } = {}) {
    const c = rgb(color);
    const ring = (r, z, k) => {
      const a = (phase + (k / segments) * 360) * DEG;
      return this.point(r * Math.cos(a), r * Math.sin(a), z);
    };
    for (let i = 0; i < profile.length; i++) {
      const [r0, z0] = profile[i];
      const [r1, z1] = profile[(i + 1) % profile.length];
      const dr = r1 - r0, dz = z1 - z0;
      const len = Math.hypot(dr, dz);
      if (len < 1e-9 || (Math.abs(r0) < 1e-9 && Math.abs(r1) < 1e-9)) continue; // a point, or along the axis
      const n2 = [dz / len, -dr / len]; // outward: to the right of the direction of travel
      for (let k = 0; k < segments; k++) {
        const mid = (phase + ((k + 0.5) / segments) * 360) * DEG;
        const want = this.direction(n2[0] * Math.cos(mid), n2[0] * Math.sin(mid), n2[1]);
        const A = ring(r0, z0, k), B = ring(r0, z0, k + 1), C = ring(r1, z1, k + 1), D = ring(r1, z1, k);
        if (Math.abs(r0) < 1e-9) this.#tri(A, C, D, c, want);
        else if (Math.abs(r1) < 1e-9) this.#tri(A, B, C, c, want);
        else {
          this.#tri(A, B, C, c, want);
          this.#tri(A, C, D, c, want);
        }
      }
    }
    return this;
  }

  cylinder(r, h, color, segments = 12) {
    return this.lathe([[0, 0], [r, 0], [r, h], [0, h]], segments, color);
  }

  /** Cone or truncated cone (rTop = 0 is a cone). */
  frustum(rBottom, rTop, h, color, segments = 12) {
    return this.lathe(rTop > 0 ? [[0, 0], [rBottom, 0], [rTop, h], [0, h]] : [[0, 0], [rBottom, 0], [0, h]], segments, color);
  }

  /** Upper half of a sphere standing on z = 0. */
  dome(r, color, segments = 16, rings = 5) {
    const prof = [[0, 0]];
    for (let i = 0; i <= rings; i++) {
      const a = (i / rings) * (Math.PI / 2);
      prof.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return this.lathe(prof, segments, color);
  }

  /** Ball resting on z = 0. */
  sphere(r, color, segments = 12, rings = 6) {
    const prof = [];
    for (let i = 0; i <= rings; i++) {
      const a = -Math.PI / 2 + (i / rings) * Math.PI;
      prof.push([Math.max(r * Math.cos(a), 0), r * Math.sin(a)]);
    }
    return this.with((m) => m.translate(0, 0, r).lathe(prof, segments, color));
  }

  /**
   * Ring (annulus) lying around z = 0, optionally sloped: inner edge at height zInner, outer edge at zOuter.
   * Used for stands, running tracks and the roundabout.
   */
  annulus(rInner, rOuter, color, { segments = 32, zInner = 0, zOuter = 0, thick = 0.3 } = {}) {
    return this.lathe([[rInner, zInner], [rOuter, zOuter], [rOuter, zOuter + thick], [rInner, zInner + thick]], segments, color);
  }

  /** Square-section tube along a polyline of local points (arches, cables). */
  tube(points, thick, color = this.color) {
    for (let i = 0; i + 1 < points.length; i++) this.beam(points[i], points[i + 1], thick, color);
    return this;
  }

  /** A hoop in the local x-z plane (a wheel rim): radius R, bar thickness `thick`. */
  hoop(R, thick, color, segments = 24) {
    const pts = Array.from({ length: segments + 1 }, (_, k) => {
      const a = (k / segments) * 2 * Math.PI;
      return [R * Math.cos(a), 0, R * Math.sin(a)];
    });
    return this.tube(pts, thick, color);
  }

  /**
   * Hip roof on a w x d rectangle (z = 0 is the eaves), rising to a ridge of length `ridge` along x at height h.
   * ridge = 0 gives a pyramid.
   */
  hipRoof(w, d, h, color, ridge = 0, { overhang = 0 } = {}) {
    const x = w / 2 + overhang, y = d / 2 + overhang;
    const rx = Math.min(ridge, 2 * x) / 2;
    const A = [-x, -y, 0], B = [x, -y, 0], C = [x, y, 0], D = [-x, y, 0];
    const E = [-rx, 0, h], F = [rx, 0, h];
    this.polygon([A, B, F, E], color, [0, -1, 0.6]);
    this.polygon([B, C, F], color, [1, 0, 0.6]);
    this.polygon([C, D, E, F], color, [0, 1, 0.6]);
    this.polygon([D, A, E], color, [-1, 0, 0.6]);
    this.polygon([A, D, C, B], color, [0, 0, -1]);
    return this;
  }

  /** Gable (saddle) roof with the ridge along x. */
  gableRoof(w, d, h, color, { overhang = 0 } = {}) {
    const x = w / 2 + overhang, y = d / 2 + overhang;
    const A = [-x, -y, 0], B = [x, -y, 0], C = [x, y, 0], D = [-x, y, 0];
    const E = [-x, 0, h], F = [x, 0, h];
    this.polygon([A, B, F, E], color, [0, -1, 0.7]);
    this.polygon([C, D, E, F], color, [0, 1, 0.7]);
    this.polygon([B, C, F], color, [1, 0, 0]);
    this.polygon([D, A, E], color, [-1, 0, 0]);
    this.polygon([A, D, C, B], color, [0, 0, -1]);
    return this;
  }

  /** Extrude a convex footprint (local [x, y] points) up to height h. */
  prism(footprint, h, color = this.color) {
    const n = footprint.length;
    let cx = 0, cy = 0;
    for (const [x, y] of footprint) { cx += x / n; cy += y / n; }
    for (let i = 0; i < n; i++) {
      const [x0, y0] = footprint[i];
      const [x1, y1] = footprint[(i + 1) % n];
      const ex = y1 - y0, ey = -(x1 - x0);
      const flip = ex * (x0 - cx) + ey * (y0 - cy) < 0 ? -1 : 1; // point away from the centre
      this.polygon([[x0, y0, 0], [x1, y1, 0], [x1, y1, h], [x0, y0, h]], color, [ex * flip, ey * flip, 0]);
    }
    this.polygon(footprint.map(([x, y]) => [x, y, h]), color, [0, 0, 1]);
    this.polygon(footprint.map(([x, y]) => [x, y, 0]), color, [0, 0, -1]);
    return this;
  }
}

exports.FLOATS_PER_VERTEX = FLOATS_PER_VERTEX;
exports.rgb = rgb;
exports.mix = mix;
exports.shade = shade;
exports.MeshBuilder = MeshBuilder;
},
"sim/core/figure.js": function (exports, __require) {
// Low-poly people for the 3D scene: runners with a running cycle, and cheering spectators. Pure geometry.
// A figure stands on z = 0, faces the compass heading given, and is about 1.75 m tall.
const __imp0 = __require("sim/core/mesh.js"); const { MeshBuilder, rgb, shade } = __imp0;

const SKIN_TONES = ['#e8b894', '#d9a27a', '#c68c63', '#f1c9a5', '#a8714b'];
const HAIR_COLORS = ['#1c1c1c', '#2b1d14', '#4a3222', '#111111', '#6b6b6b'];
const SHIRT_COLORS = [
  '#e53935', '#1e88e5', '#43a047', '#ffb300', '#8e24aa', '#00acc1', '#fb8c00', '#ec407a',
  '#5e35b1', '#26a69a', '#ffffff', '#212121', '#6d4c41', '#f4511e',
];
const SHORTS_COLORS = ['#212121', '#263238', '#37474f', '#1a237e', '#b71c1c', '#004d40'];

const LEG = { hipZ: 0.92, thigh: 0.45, shin: 0.45, hipX: 0.1 };
const ARM = { shoulderZ: 1.42, shoulderX: 0.25, upper: 0.28, fore: 0.27 };
const DEG = Math.PI / 180;

/**
 * Pose of a running cycle at phase (radians, one full cycle per 2 pi).
 * @param {number} amp 1 = running, about 0.5 = walking
 */
function runPose(phase, amp = 1) {
  const swingL = Math.sin(phase);
  const swingR = -swingL;
  const flex = (s, ph) => (12 + 70 * Math.max(0, Math.cos(ph)) ** 2) * amp + 8 * (1 - amp);
  return {
    thighL: 38 * amp * swingL,
    thighR: 38 * amp * swingR,
    kneeL: flex(swingL, phase),
    kneeR: flex(swingR, phase + Math.PI),
    armL: -34 * amp * swingL,
    armR: -34 * amp * swingR,
    elbow: 70 + 10 * amp,
    bob: 0.045 * amp * Math.abs(Math.cos(phase)),
    lean: 7 * amp,
  };
}

function limbs(mb, p, c, lod) {
  const noCaps = { top: false, bottom: false };
  const leg = (side, thigh, knee) =>
    mb.with((m) => {
      m.translate(side * LEG.hipX, 0, LEG.hipZ).rotateX(thigh);
      m.with(() => m.translate(0, 0, -LEG.thigh).box(0.15, 0.16, LEG.thigh, c.shorts, noCaps));
      if (lod === 'lite') {
        m.translate(0, 0, -LEG.thigh).rotateX(-knee * 0.5).translate(0, 0, -LEG.shin).box(0.12, 0.13, LEG.shin, c.skin, { top: false });
        return;
      }
      m.translate(0, 0, -LEG.thigh).rotateX(-knee);
      m.with(() => m.translate(0, 0, -LEG.shin).box(0.12, 0.13, LEG.shin, c.skin, noCaps));
      m.translate(0, 0, -LEG.shin).translate(0, 0.05, 0).box(0.12, 0.26, 0.07, c.shoe, { bottom: false });
    });
  leg(-1, p.thighL, p.kneeL);
  leg(1, p.thighR, p.kneeR);
  if (lod === 'lite') return;
  const arm = (side, swing) =>
    mb.with((m) => {
      m.translate(side * ARM.shoulderX, 0, ARM.shoulderZ).rotateX(swing);
      m.with(() => m.translate(0, 0, -ARM.upper).box(0.1, 0.1, ARM.upper, c.shirt, noCaps));
      m.translate(0, 0, -ARM.upper).rotateX(p.elbow);
      m.translate(0, 0, -ARM.fore).box(0.08, 0.08, ARM.fore, c.skin, { top: false });
    });
  arm(-1, p.armL);
  arm(1, p.armR);
}

/**
 * Append a runner to the mesh.
 * @param {MeshBuilder} mb
 * @param {{ x: number, y: number, z: number, headingDeg: number, phase: number, scale?: number, amp?: number,
 *           lod?: 'full'|'lite', colors: { shirt, shorts, skin, hair, shoe?, bib? } }} r
 */
function addRunner(mb, r) {
  const c = { shoe: '#f5f5f5', ...r.colors };
  const p = runPose(r.phase, r.amp ?? 1);
  const lod = r.lod ?? 'full';
  mb.with((m) => {
    m.translate(r.x, r.y, r.z).rotateZ(-r.headingDeg).scale(r.scale ?? 1);
    m.translate(0, 0, p.bob);
    limbs(m, p, c, lod);
    // upper body leans forward a little from the hips
    m.with(() => {
      m.translate(0, 0, LEG.hipZ).rotateX(p.lean);
      m.with(() => m.box(0.4, 0.22, 0.58, c.shirt, { bottom: false }));
      m.with(() => m.translate(0, 0, 0.62).box(0.2, 0.2, 0.22, c.skin));
      m.with(() => m.translate(0, 0, 0.78).box(0.21, 0.21, 0.07, c.hair, { bottom: false })); // hair or cap
      if (c.bib) m.with(() => m.translate(0, -0.115, 0.2).box(0.3, 0.02, 0.22, c.bib, { top: false, bottom: false }));
      if (c.bib && lod === 'full') m.with(() => m.translate(0, 0.115, 0.22).box(0.28, 0.02, 0.2, c.bib, { top: false, bottom: false }));
    });
  });
}

/**
 * A standing person with optional raised arms and a flag, kept to three or four boxes: the volunteers at the aid
 * stations. (The cheering crowds use addCheerer, which moves.)
 */
function addSpectator(mb, s) {
  const c = s.colors;
  const raise = s.arms ?? 'none'; // 'none' | 'both' | 'one'
  const open = { bottom: false };
  mb.with((m) => {
    m.translate(s.x, s.y, s.z).rotateZ(-s.headingDeg).scale(s.scale ?? 1);
    m.with(() => m.box(0.34, 0.2, 0.86, c.shorts, open));
    m.with(() => m.translate(0, 0, 0.86).box(0.42, 0.24, 0.58, c.shirt, open));
    m.with(() => m.translate(0, 0, 1.44).box(0.22, 0.22, 0.26, c.skin, { bottom: false }));
    if (raise !== 'none') {
      const wave = (s.wave ?? 0) * DEG;
      for (const side of raise === 'both' ? [-1, 1] : [1]) {
        m.with(() => m.translate(side * 0.26, 0, 1.3).rotateY(side * (28 + wave * 20)).box(0.09, 0.09, 0.55, c.skin, { bottom: false }));
      }
    }
    if (s.flag) {
      m.with(() => {
        m.translate(0.3, 0.05, 0.9).box(0.04, 0.04, 1.3, '#8a6a3a', open);
        m.translate(0.3, 0.05, 1.9).box(0.5, 0.03, 0.3, s.flag, { bottom: false });
      });
    }
  });
}

/** What a cheering spectator does. 'jump' hops, 'flag' and 'board' hold something up, the others only move their arms. */
const CHEER_POSES = ['wave', 'pump', 'jump', 'one', 'flag', 'board', 'idle'];
const BOARD_COLORS = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#ffffff', '#ec407a'];

/** Arm angles in degrees: 0 = straight up, 90 = out to the side, 180 = down. */
function cheerArms(pose, wave, pump) {
  switch (pose) {
    case 'wave': return { l: 30 + 26 * wave, r: 30 - 26 * wave };
    case 'pump': return { l: 14 + 38 * (1 - pump), r: 14 + 38 * (1 - pump) };
    case 'jump': return { l: 22 + 10 * wave, r: 22 - 10 * wave };
    case 'one': return { l: 172, r: 28 + 28 * wave };
    case 'flag': return { l: 172, r: 16 + 14 * wave };
    case 'board': return { l: 14, r: 14 };
    default: return { l: 170 + 4 * wave, r: 170 - 4 * wave };
  }
}

/**
 * A cheering spectator that moves: arms wave or pump, some hop, some hold a flag or a board.
 * `t` (animation time) and `phase` make every person different; the same t gives the same pose.
 * @param {MeshBuilder} mb
 * @param {{ x, y, z, headingDeg, scale?, pose?, phase?, t?, lod?: 'full'|'lite'|'micro', accent?: string,
 *           colors: { shirt, shorts, skin, hair } }} s accent: the colour of the flag or the board.
 *   lite: no hair. micro (far away): one box for the body, one for the head, a banner for a flag or a board.
 */
function addCheerer(mb, s) {
  const c = s.colors;
  const t = s.t ?? 0;
  const ph = s.phase ?? 0;
  const pose = s.pose ?? 'idle';
  const wave = Math.sin(t * 2 * Math.PI * 1.7 + ph);
  const pump = 0.5 + 0.5 * Math.sin(t * 2 * Math.PI * 1.3 + ph);
  const hop = pose === 'jump' ? Math.abs(Math.sin(t * Math.PI * 1.6 + ph)) * 0.42 : 0.03 * Math.abs(Math.sin(t * Math.PI * 2.2 + ph));
  const arms = cheerArms(pose, wave, pump);
  const open = { bottom: false };
  if (s.lod === 'micro') {
    mb.with((m) => {
      m.translate(s.x, s.y, s.z).rotateZ(-s.headingDeg).scale(s.scale ?? 1);
      m.translate(0, 0, hop);
      m.with(() => m.box(0.42, 0.24, 1.44, c.shirt, open));
      m.with(() => m.translate(0, 0, 1.44).box(0.22, 0.22, 0.3, c.skin, open));
      if (pose === 'flag' || pose === 'board') m.with(() => m.translate(0, 0.05, 1.75).rotateY(wave * 6).box(pose === 'board' ? 0.95 : 0.55, 0.04, 0.5, s.accent ?? '#e63946', open));
      else if (arms.l < 100 || arms.r < 100) m.with(() => m.translate(0, 0, 1.25).box(1.0, 0.1, 0.2, c.skin, open)); // the arms up, as one bar
    });
    return;
  }
  mb.with((m) => {
    m.translate(s.x, s.y, s.z).rotateZ(-s.headingDeg).scale(s.scale ?? 1);
    m.translate(0, 0, hop);
    m.with(() => m.box(0.34, 0.2, 0.86, c.shorts, open));
    m.with(() => m.translate(0, 0, 0.86).box(0.42, 0.24, 0.58, c.shirt, open));
    m.with(() => m.translate(0, 0, 1.44).box(0.22, 0.22, 0.26, c.skin, open));
    if (s.lod !== 'lite') m.with(() => m.translate(0, 0, 1.62).box(0.23, 0.23, 0.08, c.hair, open));
    for (const [side, angle] of [[-1, arms.l], [1, arms.r]]) {
      m.with(() => {
        m.translate(side * 0.26, 0, 1.3).rotateY(side * angle);
        m.box(0.09, 0.09, 0.55, c.skin, open);
        if (pose === 'flag' && side === 1) {
          m.translate(0, 0, 0.5).box(0.035, 0.035, 1.0, '#8a6a3a', open); // the staff, in the hand
          m.translate(0, 0, 1.0).rotateZ(wave * 14).translate(0.27, 0, -0.17).box(0.54, 0.02, 0.34, s.accent ?? '#e63946', open);
        }
      });
    }
    if (pose === 'board') {
      m.with(() => {
        m.translate(0, 0.06, 1.82).rotateY(wave * 3).box(0.95, 0.05, 0.55, s.accent ?? '#ffffff', open);
        m.translate(0, 0.03, 0.2).box(0.7, 0.05, 0.12, '#ffffff', open); // a stripe: no lettering, but it reads as a sign
      });
    }
  });
}

/** A pacer's balloon on a stick: a ball with a string, relative to the pacer. */
function addBalloon(mb, { x, y, z, color = '#ffd000', height = 2.9, scale = 1 }) {
  mb.with((m) => {
    m.translate(x, y, z).scale(scale);
    m.with(() => m.box(0.02, 0.02, height - 0.35, '#dddddd', { bottom: false }));
    m.translate(0, 0, height).sphere(0.42, color, 10, 5);
  });
}

/** Colours for a runner chosen by a small integer hash (stable). */
function pickColors(h, { bib = '#ffffff', shirtPool = SHIRT_COLORS } = {}) {
  const at = (arr, n) => arr[Math.abs(n) % arr.length];
  return {
    shirt: at(shirtPool, h),
    shorts: at(SHORTS_COLORS, h >> 3),
    skin: at(SKIN_TONES, h >> 5),
    hair: at(HAIR_COLORS, h >> 7),
    shoe: '#f5f5f5',
    bib,
  };
}



exports.SKIN_TONES = SKIN_TONES;
exports.HAIR_COLORS = HAIR_COLORS;
exports.SHIRT_COLORS = SHIRT_COLORS;
exports.SHORTS_COLORS = SHORTS_COLORS;
exports.runPose = runPose;
exports.addRunner = addRunner;
exports.addSpectator = addSpectator;
exports.CHEER_POSES = CHEER_POSES;
exports.BOARD_COLORS = BOARD_COLORS;
exports.addCheerer = addCheerer;
exports.addBalloon = addBalloon;
exports.pickColors = pickColors;
exports.rgb = rgb;
exports.shade = shade;
},
"sim/core/models.js": function (exports, __require) {
// Low-poly models of the landmarks, the aid stations and the start and finish gantries. Pure geometry.
// Every model is built in its own frame: x to the right of the front, y toward the front, z up, origin on the ground at
// the centre. The caller turns the frame so that the front faces the course.
const __imp0 = __require("sim/core/mesh.js"); const { rgb, shade } = __imp0;
const __imp1 = __require("sim/core/pack.js"); const { rng } = __imp1;
const __imp2 = __require("sim/core/figure.js"); const { addSpectator } = __imp2;
const __imp3 = __require("sim/core/scale.js"); const { FIGURE_SCALE } = __imp3;

const STONE = '#d9d4c8';
const WHITE = '#f5f3ee';
const GOLD_ROOF = '#dca92b';
const BRICK_RED = '#a65742';
const PALACE_RED = '#b3262d';

// --- big landmarks ---------------------------------------------------------------------------------------------------
function tower101(mb) {
  const GLASS = '#3fb0c4';
  const GOLD = '#c9a227';
  mb.box(110, 100, 26, '#d4cfc4');
  mb.translate(0, 0, 26);
  mb.taper(56, 56, 40, 40, 50, GLASS);
  mb.translate(0, 0, 50);
  for (let i = 0; i < 8; i++) {
    mb.taper(38, 38, 46, 46, 36, GLASS, { bottom: false });
    mb.translate(0, 0, 36);
    mb.box(47.5, 47.5, 3, GOLD, { bottom: false });
    mb.translate(0, 0, 3);
  }
  mb.taper(40, 40, 24, 24, 44, GLASS, { bottom: false });
  mb.translate(0, 0, 44);
  mb.box(24, 24, 16, GOLD);
  mb.translate(0, 0, 16);
  mb.frustum(2.2, 0.5, 58, '#cfd8dc', 8);
}

/** Sun Yat-sen Memorial Hall: a square hall with a double yellow hip roof on a wide platform. */
function hallSysm(mb) {
  mb.box(112, 100, 2.5, STONE);
  mb.with((m) => m.translate(0, 55, 0).box(34, 10, 2, STONE)); // front steps
  mb.translate(0, 0, 2.5);
  mb.box(66, 58, 16, WHITE);
  for (let i = -3; i <= 3; i++) mb.with((m) => m.translate(i * 9, 30.5, 0).box(2, 2, 16, '#c5bfae')); // front columns
  mb.translate(0, 0, 16);
  mb.hipRoof(74, 66, 7, GOLD_ROOF, 14, { overhang: 2 });
  mb.translate(0, 0, 6);
  mb.box(44, 38, 7, WHITE);
  mb.translate(0, 0, 7);
  mb.hipRoof(54, 48, 11, GOLD_ROOF, 18, { overhang: 2 });
}

/** Chiang Kai-shek Memorial Hall: white octagonal hall with a blue tiled roof, on a stepped white base. */
function hallCks(mb) {
  const BLUE = '#2d5fa8';
  mb.box(104, 104, 3, WHITE);
  mb.translate(0, 0, 3);
  mb.box(90, 90, 3, WHITE);
  mb.translate(0, 0, 3);
  mb.box(76, 76, 3, WHITE);
  mb.with((m) => m.translate(0, 40, 0).box(24, 14, 5, WHITE)); // front steps
  mb.translate(0, 0, 3);
  mb.box(58, 58, 22, WHITE);
  mb.translate(0, 0, 22);
  mb.annulus(0, 36, WHITE, { segments: 8, thick: 1.2 });
  mb.lathe([[0, 1.2], [37, 1.2], [25, 12], [0, 12]], 8, BLUE, { phase: 22.5 });
  mb.translate(0, 0, 12);
  mb.lathe([[0, 0], [22, 0], [13, 9], [0, 9]], 8, BLUE, { phase: 22.5 });
  mb.translate(0, 0, 9);
  mb.frustum(5, 0.6, 12, '#d4af37', 8);
}

/**
 * A city gate: stone base with a passage, a wooden hall and tiled hip roofs.
 * Front faces +y, the passage runs along y.
 */
function gate(mb, { w, d, baseH, hallH, tiers, roof }) {
  mb.box(w, d, baseH, '#b8ae98');
  mb.with((m) => m.translate(0, 0, 0).box(w * 0.28, d + 0.6, baseH * 0.68, '#2b2622')); // passage, seen through the base
  mb.with((m) => m.translate(0, 0, baseH - 0.4).box(w + 0.8, d + 0.8, 0.8, '#9a9078')); // string course
  mb.translate(0, 0, baseH);
  mb.box(w * 0.8, d * 0.72, hallH, '#8a3b2b');
  mb.translate(0, 0, hallH);
  for (let i = 0; i < tiers; i++) {
    const k = 1 - i * 0.28;
    mb.hipRoof(w * 0.98 * k, d * 0.9 * k, 3.2, roof, w * 0.5 * k, { overhang: 1.2 });
    mb.translate(0, 0, 3.2);
    if (i + 1 < tiers) {
      mb.box(w * 0.5, d * 0.45, 2.4, '#8a3b2b');
      mb.translate(0, 0, 2.4);
    }
  }
}
const gateJingfu = (mb) => gate(mb, { w: 17, d: 11, baseH: 8, hallH: 3.6, tiers: 2, roof: '#4b7f6d' });
const gateBeimen = (mb) => gate(mb, { w: 15, d: 11, baseH: 7.5, hallH: 4, tiers: 1, roof: '#5a6b58' });
const gateXiaonan = (mb) => gate(mb, { w: 13, d: 9, baseH: 6, hallH: 3.4, tiers: 1, roof: '#6a7a5e' });

/** Presidential Office Building: red brick block with a central tower. Front faces +y. */
function president(mb) {
  mb.box(122, 46, 22, BRICK_RED);
  mb.with((m) => m.translate(0, 0, 22).box(124, 48, 1.6, '#d8d0c0'));
  for (const sx of [-1, 1]) {
    mb.with((m) => m.translate(sx * 50, 4, 0).box(24, 54, 26, BRICK_RED).translate(0, 0, 26).hipRoof(26, 56, 6, '#6f6a62', 20));
  }
  mb.with((m) => {
    m.translate(0, 4, 23.6).box(22, 22, 40, BRICK_RED);
    m.translate(0, 0, 40).box(24, 24, 1.6, '#d8d0c0');
    m.translate(0, 0, 1.6).hipRoof(18, 18, 9, '#6f6a62', 0);
    m.translate(0, 0, 9).box(1.2, 1.2, 8, '#cfd8dc');
  });
  mb.with((m) => m.translate(0, 26, 0).box(30, 6, 12, '#cdbfa8').translate(0, 0, 12).gableRoof(32, 8, 4, '#6f6a62')); // portico
}

/** Grand Hotel: a red palace with yellow glazed roofs. Front faces +y. */
function grandHotel(mb) {
  mb.box(132, 58, 4, STONE);
  mb.translate(0, 0, 4);
  mb.box(106, 42, 24, PALACE_RED);
  for (let i = -8; i <= 8; i++) mb.with((m) => m.translate(i * 6, 21.8, 0).box(1.4, 1.2, 24, '#8d1b21'));
  mb.with((m) => m.translate(0, 0, 24).box(112, 48, 2, GOLD_ROOF));
  mb.translate(0, 0, 26);
  mb.hipRoof(118, 54, 9, GOLD_ROOF, 70, { overhang: 1 });
  mb.with((m) => {
    m.translate(0, 0, 4).box(56, 28, 14, PALACE_RED);
    m.translate(0, 0, 14).box(62, 34, 2, GOLD_ROOF);
    m.translate(0, 0, 2).hipRoof(70, 40, 16, GOLD_ROOF, 30, { overhang: 1 });
  });
  for (const sx of [-1, 1]) {
    mb.with((m) => {
      m.translate(sx * 50, 0, -22).box(24, 32, 16, PALACE_RED);
      m.translate(0, 0, 16).hipRoof(30, 38, 11, GOLD_ROOF, 10, { overhang: 1 });
    });
  }
}

/** Miramar Ferris wheel (100 m). The wheel stands in the x-z plane, seen from the front (+y). */
function wheel(mb) {
  const R = 50;
  const hub = 53;
  mb.with((m) => {
    m.translate(0, 0, hub);
    m.hoop(R, 1.3, '#e84a5f', 40);
    m.hoop(R - 5, 0.8, '#f3f3f3', 40);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 2 * Math.PI;
      m.beam([0, 0, 0], [(R - 5) * Math.cos(a), 0, (R - 5) * Math.sin(a)], 0.5, '#d9d9d9');
    }
    const cabs = ['#ff7043', '#42a5f5', '#66bb6a', '#ffca28', '#ab47bc', '#26c6da'];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * 2 * Math.PI;
      m.with(() => m.translate(R * Math.cos(a), 0, R * Math.sin(a) - 3.4).box(3.4, 3.2, 3.2, cabs[i % cabs.length]));
    }
    m.box(5, 4, 5, '#cfd8dc');
  });
  for (const sy of [-1, 1]) {
    mb.beam([0, sy * 4.5, hub], [-24, sy * 8, 0], 2.2, '#e0e0e0');
    mb.beam([0, sy * 4.5, hub], [24, sy * 8, 0], 2.2, '#e0e0e0');
  }
  mb.beam([-24, -8, 1], [24, -8, 1], 2, '#bdbdbd');
  mb.beam([-24, 8, 1], [24, 8, 1], 2, '#bdbdbd');
}

/** Rainbow Bridge: a red steel arch over a deck. x runs along the bridge. */
function archRainbow(mb, lm) {
  const L = lm?.lengthM ?? 165;
  const rise = Math.min(44, L * 0.27);
  const deckZ = 14;
  const arch = (s) => deckZ + rise * 4 * s * (1 - s);
  mb.with((m) => m.translate(0, 0, deckZ - 1.6).box(L + 12, 7, 1.6, '#9aa0a6'));
  const pts = Array.from({ length: 25 }, (_, k) => {
    const s = k / 24;
    return [-L / 2 + L * s, 0, arch(s)];
  });
  mb.tube(pts, 2.2, '#d7263d');
  for (let s = 0.06; s < 0.95; s += 0.055) {
    const x = -L / 2 + L * s;
    mb.beam([x, 0, deckZ], [x, 0, arch(s)], 0.4, '#e9e9e9');
  }
  for (const x of [-L / 6, L / 6]) mb.with((m) => m.translate(x, 0, 0).box(3.4, 6, deckZ - 1.6, '#bdbdbd'));
  for (const sx of [-1, 1]) mb.with((m) => m.translate(sx * (L / 2 + 6), 0, 0).box(6, 8, deckZ - 1.6, '#bdbdbd')); // abutments clear of the road under the south end
}

/** Taipei Arena: a low drum under a shallow dome. */
function domeArena(mb) {
  mb.cylinder(76, 10, '#c8cdd4', 36);
  mb.with((m) => m.translate(0, 0, 10).scale(1, 1, 0.34).dome(80, '#e6e9ee', 36, 6));
  mb.with((m) => m.translate(0, 0, 9.4).annulus(74, 80, '#aab0ba', { segments: 36, thick: 1.2 }));
}

/**
 * Taipei Stadium: an oval bowl with a red track and a green field. x runs along the long axis.
 * The end at +x has a gap in the stands: the course runs in through it to the finish on the track.
 */
function stadium(mb, lm) {
  const a = (lm?.lengthM ?? 210) / 2;
  const squash = (lm?.widthM ?? 162) / (lm?.lengthM ?? 210);
  const GAP = 15; // degrees each side of the +x end
  const N = 48;
  mb.scale(1, squash, 1);
  mb.cylinder(a * 0.44, 0.4, '#5f9e4a', 40);
  mb.annulus(a * 0.44, a * 0.6, '#b5483a', { segments: 40, thick: 0.45 });
  const rIn = a * 0.64;
  const rOut = a * 0.98;
  const zIn = 1;
  const zOut = 21;
  const at = (r, t, z) => [r * Math.cos(t), r * Math.sin(t), z];
  for (let i = 0; i < N; i++) {
    const t0 = (i / N) * 2 * Math.PI;
    const t1 = ((i + 1) / N) * 2 * Math.PI;
    const mid = (t0 + t1) / 2;
    const fromEnd = Math.abs(((mid * 180) / Math.PI + 180) % 360 - 180);
    if (fromEnd < GAP) continue;
    const cx = Math.cos(mid);
    const cy = Math.sin(mid);
    const slope = (zOut - zIn) / (rOut - rIn);
    mb.polygon([at(rIn, t0, zIn), at(rOut, t0, zOut), at(rOut, t1, zOut), at(rIn, t1, zIn)], i % 2 ? '#c5c8cc' : '#b9bdc2', [-cx * slope, -cy * slope, 1]);
    mb.polygon([at(rOut, t0, 0), at(rOut, t1, 0), at(rOut, t1, zOut), at(rOut, t0, zOut)], '#aeb2b8', [cx, cy, 0]);
    mb.polygon([at(rOut, t0, zOut), at(rOut, t1, zOut), at(rOut + 3, t1, zOut + 2), at(rOut + 3, t0, zOut + 2)], '#e8ebef', [0, 0, 1]); // roof rim
  }
  for (const sign of [-1, 1]) { // the two ends of the gap
    const t = (sign * GAP * Math.PI) / 180;
    const nx = -Math.sin(t) * sign;
    const ny = Math.cos(t) * sign;
    mb.polygon([at(rIn, t, zIn), at(rOut, t, zOut), at(rOut, t, 0), at(rIn, t, 0)], '#aeb2b8', [nx, ny, 0]);
  }
}

/** A gantry across the road: two pillars and a banner beam. x across the road, y along it. */
function arch(mb, { finish = false } = {}) {
  const c = finish ? '#1f9d8b' : '#e63946';
  for (const sx of [-1, 1]) mb.with((m) => m.translate(sx * 9, 0, 0).box(1.5, 1.5, 8.5, '#d0d0d0'));
  mb.with((m) => m.translate(0, 0, 8).box(20.5, 1.6, 2.2, c));
  mb.with((m) => m.translate(0, 0.9, 8.2).box(16, 0.3, 1.5, '#ffffff'));
  if (finish) {
    for (let i = 0; i < 20; i++) mb.with((m) => m.translate(-9.5 + i, 0, 10.2).box(1, 1.6, 0.7, i % 2 ? '#111111' : '#ffffff'));
  }
}

/** Ren-ai roundabout: a green island with trees and a monument. radiusM is the island, not the ring road. */
function roundabout(mb, lm) {
  const R = lm?.radiusM ?? 30;
  mb.cylinder(R, 0.5, '#8cc084', 32);
  mb.annulus(R, R + 1.2, '#d9d6cf', { segments: 32, thick: 0.6 });
  const rand = rng(77);
  for (let i = 0; i < 30; i++) {
    const a = rand() * Math.PI * 2;
    const r = (0.1 + rand() * 0.78) * R;
    const h = 6 + rand() * 5;
    mb.with((m) => {
      m.translate(Math.cos(a) * r, Math.sin(a) * r, 0).cylinder(0.35, 2, '#6b4f3a', 6);
      m.translate(0, 0, 1.6);
      if (i % 3) m.frustum(2.8 + rand() * 1.2, 0.3, h, '#3f7d4e', 8);
      else m.sphere(3, '#5d9b5f', 8, 4);
    });
  }
  mb.cylinder(1.2, 12, '#cfd0d2', 8);
  mb.with((m) => m.translate(0, 0, 12).sphere(1.8, '#d4af37', 8, 4));
}

/** Taipei City Hall: a podium with a tower. Front faces +y. */
function cityHall(mb) {
  mb.box(118, 62, 18, '#b9c4cf');
  mb.with((m) => m.translate(0, 0, 18).box(52, 40, 58, '#9fb1c0').translate(0, 0, 58).box(40, 30, 8, '#8497a8'));
  for (const sx of [-1, 1]) mb.with((m) => m.translate(sx * 42, 0, 18).box(30, 50, 10, '#a9b7c4'));
}

// --- markers and tents -----------------------------------------------------------------------------------------------
const PIN_COLORS = {
  bridge: '#4c6ef5', turnaround: '#e03131', floodgate: '#1c7ed6', viaduct: '#f76707', park: '#2f9e44',
  shrine: '#c92a2a', airport: '#7048e8', station: '#1098ad', museum: '#ae3ec9', hall: '#d6336c',
};
/** A pole with a ball: for the places that have a label but no model. */
function pin(mb, lm) {
  const c = PIN_COLORS[lm?.kind] ?? '#f08c00';
  mb.cylinder(0.5, 34, shade(c, 0.9), 6);
  mb.with((m) => m.translate(0, 0, 34).sphere(3.4, c, 10, 5));
}

/** Colours of an aid station by what the plan and the organiser give there (see aid-signs.js tone). */
const STAND_TONES = {
  plain: { skirt: '#1e88e5', flag: '#29b6f6', ball: '#29b6f6' },
  'official-gel': { skirt: '#f2a900', flag: '#ffc400', ball: '#ffc400' },
  'plan-gel': { skirt: '#e53935', flag: '#ff3d3d', ball: '#ff3d3d' },
};
// The stand is drawn as big as the figures beside it (scale.js): a real table is about 3 m long, 0.45 m deep, 0.9 m high.
const STAND = { scale: FIGURE_SCALE.chase.pack, lengthM: 3.0, depthM: 0.45, heightM: 0.9, volunteerX: 1.6, poleX: 2.1, poleM: 24, ballR: 2.4, boardM: 8 };
const VEST = ['#ff7043', '#ffd600', '#ff7043', '#ffd600'];

/**
 * One piece of an aid station: an open table (no roof: the contents show) with two volunteers behind it.
 * Local axes: +y along the route, +x to the right of the runner, the table is centred on x = 0, the road is on the -x side.
 * With `pole` set it also stands a tall pole with a board that faces the runners and a ball on top.
 * The pole, the board and the sign over it (signs.js) are what the runner sees from far away.
 */
function aidStand(mb, { tone = 'plain', pole = false, seed = 1 } = {}) {
  const c = STAND_TONES[tone] ?? STAND_TONES.plain;
  const S = STAND.scale;
  const L = STAND.lengthM * S;
  const D = STAND.depthM * S;
  const H = STAND.heightM * S;
  mb.with((m) => m.translate(0, 0, 0).box(D * 0.85, L, H - 0.35, c.skirt)); // skirt
  mb.with((m) => m.translate(0, 0, H - 0.35).box(D, L + 0.3, 0.35, '#fafafa')); // top
  const rand = rng(seed);
  const tints = ['#90caf9', '#ffffff', '#ffe082', '#a5d6a7'];
  for (let i = 0; i < 14; i++) {
    const y = -L / 2 + 0.6 + (i / 13) * (L - 1.2);
    mb.with((m) => m.translate((rand() - 0.5) * D * 0.5, y, H).box(0.5, 0.5, 0.7, tints[i % tints.length]));
  }
  for (const [i, y] of [-L * 0.28, L * 0.28].entries()) {
    addSpectator(mb, {
      x: STAND.volunteerX * S * 0.5 + 0.4, y, z: 0, headingDeg: 270, scale: S, arms: 'one', wave: (seed + i) % 3,
      colors: { shirt: VEST[(seed + i) % VEST.length], shorts: '#263238', skin: '#d9a27a', hair: '#1c1c1c' },
    });
  }
  if (pole) {
    mb.with((m) => m.translate(STAND.poleX * S * 0.5 + 0.9, 0, 0).box(0.6, 0.6, STAND.poleM, '#cfd2d6'));
    mb.with((m) => m.translate(STAND.poleX * S * 0.5 + 0.9 - STAND.boardM * 0.4, 0, STAND.poleM - 4.4).box(STAND.boardM, 0.45, 3.6, c.flag));
    mb.with((m) => m.translate(STAND.poleX * S * 0.5 + 0.9, 0, STAND.poleM).sphere(STAND.ballR, c.ball, 12, 6));
  }
}

// --- small landmarks ---------------------------------------------------------------------------------------------------
const WOOD = '#4a3426';

/** Red House Theater (Ximen): an octagonal red brick hall with a low cross wing behind it. Front faces +y. */
function redHouse(mb) {
  const BRICK = '#b0442e';
  mb.with((m) => m.translate(0, -14, 0).box(40, 12, 7, BRICK).translate(0, 0, 7).hipRoof(41, 13, 3, '#5b3a32', 30, { overhang: 0.5 }));
  mb.with((m) => m.rotateZ(22.5).cylinder(12.5, 10, BRICK, 8));
  mb.with((m) => m.translate(0, 0, 10).rotateZ(22.5).frustum(13.4, 4, 6, '#5b3a32', 8));
  mb.with((m) => m.translate(0, 0, 16).cylinder(1.3, 3, '#d8d0c0', 8));
  mb.with((m) => m.translate(0, 12.6, 0).box(8, 3, 7, '#c9b9a0')); // entrance porch, white wall and lintel
}

/** A white two-storey villa with a red tile hip roof (Spot Taipei). Front faces +y. */
function villaWhite(mb) {
  mb.box(17, 11, 9, '#f3efe6');
  mb.with((m) => m.translate(0, 0, 9).hipRoof(18.4, 12.4, 4.4, '#b5533c', 9, { overhang: 0.7 }));
  mb.with((m) => m.translate(0, 6.2, 0).box(9, 2.4, 4, '#e8e2d4')); // porch
  mb.with((m) => m.translate(0, 6.2, 4).box(9.6, 2.8, 0.5, '#b5533c'));
  for (const x of [-5, 0, 5]) mb.with((m) => m.translate(x, 5.6, 4.6).box(2, 0.3, 2.6, '#5b8fa8')); // windows
}

/** Taipei Story House: a Tudor style cottage, white walls with dark timber and a steep tiled roof. Front faces +y. */
function villaTudor(mb) {
  mb.box(14, 10, 8, '#f1ece0');
  for (const x of [-6.6, -3, 0, 3, 6.6]) mb.with((m) => m.translate(x, 5.05, 0).box(0.5, 0.3, 8, WOOD));
  for (const z of [3.8, 7.6]) mb.with((m) => m.translate(0, 5.05, z).box(14.2, 0.3, 0.5, WOOD));
  mb.with((m) => m.translate(0, 0, 8).gableRoof(15.4, 11.4, 5.5, '#7a4a3a', { overhang: 0.8 }));
  mb.with((m) => m.translate(-3.2, 4.2, 8).gableRoof(6, 5, 4.2, '#7a4a3a', { overhang: 0.5 })); // the front gable
  mb.with((m) => m.translate(5, 0, 8).box(1.6, 1.6, 7, '#8a5a46')); // chimney
}

/** A medical post: an open table with a red cross flag and a white board, volunteers behind. Front faces +y (the road). */
function medicalPost(mb) {
  const S = STAND.scale;
  const L = STAND.lengthM * S;
  const D = STAND.depthM * S;
  const H = STAND.heightM * S;
  mb.with((m) => m.translate(0, 0, 0).box(L, D * 0.85, H - 0.35, '#e8eef2')); // table skirt
  mb.with((m) => m.translate(0, 0, H - 0.35).box(L + 0.3, D, 0.35, '#fafafa'));
  mb.with((m) => m.translate(0, D * 0.43 + 0.05, H * 0.45).box(L * 0.5, 0.2, 1.3, '#e53935')); // a red band along the front
  for (const [i, x] of [-L * 0.3, L * 0.3].entries()) {
    addSpectator(mb, {
      x, y: -D * 0.5 - 0.9, z: 0, headingDeg: 0, scale: S, arms: i ? 'one' : 'none', wave: i,
      colors: { shirt: '#ffffff', shorts: '#263238', skin: '#d9a27a', hair: '#1c1c1c' },
    });
  }
  const poleX = L / 2 + 1.4;
  mb.with((m) => m.translate(poleX, 0, 0).box(0.8, 0.8, 22, '#cfd2d6')); // the pole and the board are what the runner sees from far away
  mb.with((m) => m.translate(poleX - 4.2, 0, 14.5).box(10, 0.5, 6.5, '#ffffff'));
  mb.with((m) => m.translate(poleX - 4.2, 0.35, 17.75).box(6.2, 0.3, 1.8, '#e53935')); // the cross
  mb.with((m) => m.translate(poleX - 4.2, 0.35, 17.75).box(1.8, 0.3, 5.6, '#e53935'));
}

const MODELS = {
  tower101, hall_sysm: hallSysm, hall_cks: hallCks, gate_jingfu: gateJingfu, gate_beimen: gateBeimen, gate_xiaonan: gateXiaonan,
  president, grand_hotel: grandHotel, wheel, arch_rainbow: archRainbow, dome_arena: domeArena, stadium,
  arch_start: (mb) => arch(mb), arch_finish: (mb) => arch(mb, { finish: true }), roundabout, city_hall: cityHall, pin,
  red_house: redHouse, villa_white: villaWhite, villa_tudor: villaTudor, medical_post: medicalPost,
};

/** How far from the viewer a model is still worth drawing, in metres. */
const CULL_M = {
  tower101: 4000, wheel: 2500, hall_sysm: 1200, hall_cks: 1200, president: 1200, grand_hotel: 1500, dome_arena: 1500, stadium: 1500,
  arch_rainbow: 1500, city_hall: 1500, roundabout: 800, gate_jingfu: 700, gate_beimen: 700, gate_xiaonan: 700,
  arch_start: 800, arch_finish: 800, pin: 700, red_house: 900, villa_white: 700, villa_tudor: 700, medical_post: 900,
};


exports.tower101 = tower101;
exports.hallSysm = hallSysm;
exports.hallCks = hallCks;
exports.gateJingfu = gateJingfu;
exports.gateBeimen = gateBeimen;
exports.gateXiaonan = gateXiaonan;
exports.president = president;
exports.grandHotel = grandHotel;
exports.wheel = wheel;
exports.archRainbow = archRainbow;
exports.domeArena = domeArena;
exports.stadium = stadium;
exports.arch = arch;
exports.roundabout = roundabout;
exports.cityHall = cityHall;
exports.pin = pin;
exports.STAND_TONES = STAND_TONES;
exports.STAND = STAND;
exports.aidStand = aidStand;
exports.redHouse = redHouse;
exports.villaWhite = villaWhite;
exports.villaTudor = villaTudor;
exports.medicalPost = medicalPost;
exports.MODELS = MODELS;
exports.CULL_M = CULL_M;
exports.rgb = rgb;
},
"sim/core/scene-statics.js": function (exports, __require) {
// All the meshes that never move: landmarks and aid stations. Pure geometry: gives { id, origin, vertices, cullM, topM }.
// (The crowds move: they are rebuilt every frame, see crowd-scene.js.)
const __imp0 = __require("sim/core/mesh.js"); const { MeshBuilder } = __imp0;
const __imp1 = __require("sim/core/models.js"); const { MODELS, CULL_M, aidStand, STAND } = __imp1;
const __imp2 = __require("sim/core/aid-signs.js"); const { stationSpec } = __imp2;
const __imp3 = __require("sim/core/geo.js"); const { localFrame } = __imp3;
const __imp4 = __require("sim/core/placement.js"); const { placeBesideRoute } = __imp4;

/** Where an aid station stands: three tables along the right edge of the running surface, just outside the ribbon (still on the deck at the viaduct). */
const AID_STAND = { lateralM: 7.1, spacingM: 15, count: 3 };
const GROUND = (lon, lat, alt = 0) => ({ lon, lat, alt });

function topOf(mb) {
  const v = mb.vertices();
  let top = 0;
  for (let i = 2; i < mb.count * 9; i += 9) top = Math.max(top, v[i]);
  return top;
}

/** One mesh per distinct landmark model position (two landmarks at the same spot share it). */
function landmarkMeshes(placed) {
  const byKey = new Map();
  const out = [];
  for (const lm of placed) {
    const key = `${lm.model}@${lm.lon},${lm.lat}`;
    if (byKey.has(key)) {
      byKey.get(key).landmarkIds.push(lm.id);
      continue;
    }
    const mb = new MeshBuilder(4096);
    mb.rotateZ(-lm.headingDeg);
    (MODELS[lm.model] ?? MODELS.pin)(mb, lm);
    const entry = {
      id: `lm:${lm.id}`,
      landmarkIds: [lm.id],
      origin: GROUND(lm.lon, lm.lat, lm.deckM),
      vertices: mb.toFloat32Array(),
      cullM: CULL_M[lm.model] ?? 1500,
      topM: topOf(mb),
    };
    byKey.set(key, entry);
    out.push(entry);
  }
  return out;
}

/** Open tables with a tall pole at every aid station, on the runner's right. */
function aidMeshes(route, stations) {
  return stations.map((s) => {
    const p = route.pointAt(s.km);
    const frame = localFrame([p.lon, p.lat]);
    const mb = new MeshBuilder(8192);
    const { tone } = stationSpec(s);
    for (let i = 0; i < AID_STAND.count; i++) {
      const km = s.km + ((i - (AID_STAND.count - 1) / 2) * AID_STAND.spacingM) / 1000;
      const at = placeBesideRoute(route, frame, km, AID_STAND.lateralM);
      mb.with((m) => {
        m.translate(at.x, at.y, at.z).rotateZ(-at.heading);
        aidStand(m, { tone, pole: i === 1, seed: s.km * 3 + i });
      });
    }
    return { id: `aid:${s.km}`, origin: GROUND(p.lon, p.lat, 0), vertices: mb.toFloat32Array(), cullM: 900, topM: STAND.poleM + STAND.ballR };
  });
}

/** Where the sign of each aid station hangs: just over the top of its pole. [{ km, lon, lat, alt }] */
function aidAnchors(route, stations) {
  return stations.map((s) => {
    const p = route.pointAt(s.km);
    const frame = localFrame([p.lon, p.lat]);
    const at = placeBesideRoute(route, frame, s.km, AID_STAND.lateralM);
    const [lon, lat] = frame.toLonLat([at.x, at.y]);
    return { km: s.km, lon, lat, alt: at.z + STAND.poleM + STAND.ballR + 0.5 };
  });
}

function buildStatics({ route, placed, stations }) {
  return [...landmarkMeshes(placed), ...aidMeshes(route, stations)];
}

exports.AID_STAND = AID_STAND;
exports.landmarkMeshes = landmarkMeshes;
exports.aidMeshes = aidMeshes;
exports.aidAnchors = aidAnchors;
exports.buildStatics = buildStatics;
},
"sim/core/player.js": function (exports, __require) {
// Playback state: where the runner is (as chip time), and whether it moves. Pure: the caller supplies dt.
const __imp0 = __require("sim/core/playback.js"); const { kmAtTime, chipSecAtKm, advanceRaceSec } = __imp0;
const __imp1 = __require("sim/core/geo.js"); const { clamp } = __imp1;

function createPlayer(plan, { speed = 60 } = {}) {
  const endSec = plan.profile.at(-1).cumChipSec;
  const endKm = plan.profile.at(-1).km;
  const state = { raceSec: 0, playing: false, holding: false, speed };

  const checkSpeed = (s) => {
    if (typeof s !== 'number' || !Number.isFinite(s) || s <= 0) throw new RangeError(`Invalid speed: ${s}`);
    return s;
  };
  checkSpeed(speed);

  return {
    state,
    get km() {
      return kmAtTime(plan, state.raceSec);
    },
    get atEnd() {
      return state.raceSec >= endSec;
    },
    setSpeed(s) {
      state.speed = checkSpeed(s);
    },
    /** Start playing. At the finish line this restarts from the start. */
    play() {
      if (state.raceSec >= endSec) state.raceSec = 0;
      state.playing = true;
    },
    pause() {
      state.playing = false;
    },
    togglePlay() {
      if (state.playing) this.pause();
      else this.play();
    },
    /** Run mode: while held, the runner advances even when paused. */
    hold(on) {
      state.holding = Boolean(on);
    },
    seekKm(km) {
      state.raceSec = chipSecAtKm(plan, clamp(km, 0, endKm));
    },
    seekSec(sec) {
      state.raceSec = clamp(sec, 0, endSec);
    },
    /** Advance by dtSec of wall-clock time. Returns true when the runner moved. */
    tick(dtSec) {
      if (!(state.playing || state.holding) || !(dtSec > 0)) return false;
      const before = state.raceSec;
      state.raceSec = advanceRaceSec(plan, state.raceSec, dtSec, state.speed);
      if (state.raceSec >= endSec) state.playing = false;
      return state.raceSec !== before;
    },
  };
}

exports.createPlayer = createPlayer;
},
"sim/core/style.js": function (exports, __require) {
// MapLibre style assembly: take the OpenFreeMap base style (JSON) and add the scene on top.
// Pure: JSON in, JSON out. The browser module fetches the base style and hands the result to MapLibre.
const __imp0 = __require("sim/core/scene-data.js"); const { featureCollection } = __imp0;
const __imp1 = __require("sim/core/palette.js"); const { FOG_COLOR } = __imp1;

const SCENE_SOURCES = ['sim-deck', 'sim-ribbon', 'sim-markers', 'sim-labels', 'sim-runner'];
const RUNNER_SOURCE = 'sim-runner';

const extrusionPaint = {
  'fill-extrusion-color': ['get', 'color'],
  'fill-extrusion-base': ['get', 'base'],
  'fill-extrusion-height': ['get', 'height'],
  'fill-extrusion-opacity': 1,
  'fill-extrusion-vertical-gradient': true,
};

const HIDDEN_PREFIXES = ['poi_', 'highway-shield', 'road_shield', 'road_one_way_arrow', 'airport'];

/**
 * Height expression for the 3D buildings near the course.
 * Within nearM of the course line a building is at most capM tall; from nearM to farM the cap
 * lifts smoothly; beyond farM the OSM height is used. A camera 50 m up then stays above every
 * building next to the road, and the ribbon is never hidden behind one.
 * Uses the MapLibre `distance` expression (metres to a GeoJSON line).
 * The same non-decreasing map applies to the base (field 'render_min_height'), so a building part
 * never ends up with its base above its top.
 */
function corridorHeightExpr({ line, nearM, farM, capM }, field = 'render_height') {
  const h = ['var', 'h'];
  const d = ['var', 'd'];
  const capped = ['min', h, capM];
  return [
    'let', 'd', ['distance', { type: 'LineString', coordinates: line }],
    'h', ['coalesce', ['get', field], 0],
    [
      'case',
      ['<', d, nearM], capped,
      ['<', d, farM], ['+', capped, ['*', ['max', 0, ['-', h, capM]], ['/', ['-', d, nearM], farM - nearM]]],
      h,
    ],
  ];
}

/** Distance (metres) from a building to a landmark's centre point under which the building is dropped (unless the point says otherwise). */
const HIDE_WITHIN_M = 2;

/**
 * Wrap a height expression so that buildings near a landmark point have height 0.
 * A landmark has its own 3D model: the plain extrusion of its OSM footprint would hide it.
 * @param {Array<[number, number] | [number, number, number]>} points [lon, lat] or [lon, lat, withinM]
 */
function hideAtPoints(expr, points, withinM = HIDE_WITHIN_M) {
  if (!points?.length) return expr;
  const groups = new Map(); // radius -> [[lon, lat]]
  for (const [lon, lat, r = withinM] of points) groups.set(r, [...(groups.get(r) ?? []), [lon, lat]]);
  const cases = [...groups].flatMap(([r, coordinates]) => [['<', ['distance', { type: 'MultiPoint', coordinates }], r], 0]);
  return ['case', ...cases, expr];
}

/**
 * @param {object} base OpenFreeMap style JSON (not modified)
 * @param {{ scene: { deck, ribbon, posts, labels, runner },
 *           terrain: { demUrl: string, exaggeration: number, maxzoom?: number } | null,
 *           corridor?: { line: number[][], nearM: number, farM: number, capM: number } | null,
 *           hideBuildingsAt?: number[][] }} opts hideBuildingsAt: [lon, lat] points; buildings containing one are flattened
 */
function buildStyle(base, { scene, terrain = null, corridor = null, hideBuildingsAt = [] }) {
  const style = structuredClone(base);
  style.layers = style.layers.map((l) =>
    HIDDEN_PREFIXES.some((p) => l.id.startsWith(p)) ? { ...l, layout: { ...l.layout, visibility: 'none' } } : l
  );

  // Buildings: solid, cooler grey so the coloured ribbon stands out.
  const b3d = style.layers.find((l) => l.id === 'building-3d');
  if (b3d) {
    b3d.paint = {
      ...b3d.paint,
      'fill-extrusion-color': '#cfd3d8',
      'fill-extrusion-opacity': 0.92,
      'fill-extrusion-vertical-gradient': true,
    };
    b3d.minzoom = 13;
    const heightOf = (prop, field) => (corridor ? corridorHeightExpr(corridor, field) : b3d.paint[prop]);
    b3d.paint['fill-extrusion-height'] = hideAtPoints(heightOf('fill-extrusion-height', 'render_height'), hideBuildingsAt);
    b3d.paint['fill-extrusion-base'] = hideAtPoints(heightOf('fill-extrusion-base', 'render_min_height'), hideBuildingsAt);
  }

  style.light = { anchor: 'map', color: '#ffffff', intensity: 0.5, position: [1.4, 215, 42] };
  style.sky = {
    'sky-color': '#8fc1ea',
    'sky-horizon-blend': 0.6,
    'horizon-color': '#eef4f9',
    'horizon-fog-blend': 0.7,
    'fog-color': FOG_COLOR,
    'fog-ground-blend': 0.35,
  };

  style.sources = {
    ...style.sources,
    'sim-deck': { type: 'geojson', data: scene.deck },
    'sim-ribbon': { type: 'geojson', data: scene.ribbon },
    'sim-markers': { type: 'geojson', data: scene.posts },
    'sim-labels': { type: 'geojson', data: scene.labels },
    [RUNNER_SOURCE]: { type: 'geojson', data: scene.runner ?? featureCollection([]) },
  };

  if (terrain) {
    // maxzoom: beyond it the tile server has no tiles (404); MapLibre then overscales the last level.
    const dem = { type: 'raster-dem', url: terrain.demUrl, ...(terrain.maxzoom ? { maxzoom: terrain.maxzoom } : {}) };
    style.sources['sim-dem'] = dem;
    style.sources['sim-hillshade-dem'] = { ...dem };
    style.terrain = { source: 'sim-dem', exaggeration: terrain.exaggeration };
    const at = style.layers.findIndex((l) => l.id === 'building');
    style.layers.splice(at < 0 ? style.layers.length : at, 0, {
      id: 'sim-hillshade',
      type: 'hillshade',
      source: 'sim-hillshade-dem',
      paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#4a5a45' },
    });
  }

  style.layers.push(
    { id: 'sim-deck', type: 'fill-extrusion', source: 'sim-deck', paint: extrusionPaint },
    { id: 'sim-ribbon', type: 'fill-extrusion', source: 'sim-ribbon', paint: extrusionPaint },
    { id: 'sim-markers', type: 'fill-extrusion', source: 'sim-markers', paint: extrusionPaint },
    { id: 'sim-runner', type: 'fill-extrusion', source: RUNNER_SOURCE, paint: extrusionPaint },
    {
      id: 'sim-labels',
      type: 'symbol',
      source: 'sim-labels',
      layout: {
        'text-field': ['get', 'text'],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['get', 'size'],
        'text-anchor': 'bottom',
        'text-offset': [0, -0.6],
        'text-allow-overlap': false,
        'text-pitch-alignment': 'viewport',
        'text-rotation-alignment': 'viewport',
        'symbol-sort-key': ['get', 'sort'],
      },
      paint: { 'text-color': '#111827', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
    }
  );
  return style;
}

exports.SCENE_SOURCES = SCENE_SOURCES;
exports.RUNNER_SOURCE = RUNNER_SOURCE;
exports.corridorHeightExpr = corridorHeightExpr;
exports.HIDE_WITHIN_M = HIDE_WITHIN_M;
exports.hideAtPoints = hideAtPoints;
exports.buildStyle = buildStyle;
},
"sim/core/minimap.js": function (exports, __require) {
// The minimap: the whole course as a small north-up drawing, and where the viewer is on it. Pure geometry: no DOM, no canvas.
//
// The course runs out and back along the same roads, so a point on the drawing can mean two km. Everything that goes
// from a point to a km (nearestKm) takes the current km and prefers the candidate that is closest to it.
// Progress is by km, never by screen position: the part of the route the viewer has run is the part with km <= the viewer's km.
const __imp0 = __require("sim/core/geo.js"); const { localFrame, clamp } = __imp0;

const SAMPLE_KM = 0.05; // one vertex of the drawn line every 50 m
const TICK_EVERY_KM = 5;
const LABEL = { h: 10, charW: 6, pad: 3, routeGapPx: 5.5 }; // a tick label is drawn about this big
const ARROW_LOOKAHEAD_KM = 0.06;
const LEG_SEPARATION_KM = 0.4; // two km under one point of the drawing that are this far apart are two legs of the course

/**
 * @param {object} p
 * @param {object} p.route createRoute() result
 * @param {(km: number) => string} p.sectionIdAt section id at km (for the colour of each stretch)
 * @param {Array<{ km: number, gel?: boolean }>} p.stations the aid stations
 * @param {{ maxW: number, maxH: number, pad?: number }} p.box the drawing fits in this box (px); the route keeps its shape
 * @returns {object} model: { w, h, samples, ticks (with the label position lx, ly), aid, markers, project, at, nearestKm, runs }
 */
function buildMinimap({ route, sectionIdAt, stations, box }) {
  const { maxW, maxH, pad = 8 } = box;
  const total = route.totalKm;
  const n = Math.ceil(total / SAMPLE_KM);
  const kms = Array.from({ length: n + 1 }, (_, i) => Math.min(total, i * SAMPLE_KM));
  const first = route.pointAt(0);
  const frame = localFrame([first.lon, first.lat]);
  const metres = kms.map((km) => {
    const p = route.pointAt(km);
    return frame.toXY([p.lon, p.lat]);
  });
  for (const p of route.points.filter((q) => ['start', 'finish', 'turnaround'].includes(q.kind))) metres.push(frame.toXY([p.lon, p.lat]));
  const xs = metres.map((m) => m[0]);
  const ys = metres.map((m) => m[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const scale = Math.min((maxW - 2 * pad) / spanX, (maxH - 2 * pad) / spanY); // px per metre
  const w = Math.round(spanX * scale + 2 * pad);
  const h = Math.round(spanY * scale + 2 * pad);
  const toPx = ([x, y]) => ({ x: pad + (x - minX) * scale, y: h - pad - (y - minY) * scale }); // north is up

  const project = (lon, lat) => toPx(frame.toXY([lon, lat]));
  const samples = kms.map((km, i) => ({ ...toPx(metres[i]), km, sectionId: sectionIdAt(Math.min(total, km + SAMPLE_KM / 2)) }));

  /** Position and direction of travel (radians, canvas angle: 0 = right, clockwise positive) at km. */
  function at(rawKm) {
    const km = clamp(rawKm, 0, total);
    const i = Math.min(n - 1, Math.floor(km / SAMPLE_KM));
    const a = samples[i];
    const b = samples[i + 1];
    const t = b.km > a.km ? (km - a.km) / (b.km - a.km) : 0;
    const here = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    // the heading looks a little ahead (and a little back at the end of the course), so a sharp corner does not spin the arrow
    const k0 = clamp(km - (km + ARROW_LOOKAHEAD_KM > total ? ARROW_LOOKAHEAD_KM : 0), 0, total);
    const k1 = clamp(k0 + ARROW_LOOKAHEAD_KM, 0, total);
    const p0 = pointOn(k0);
    const p1 = pointOn(k1);
    return { ...here, angleRad: Math.atan2(p1.y - p0.y, p1.x - p0.x) };
  }
  function pointOn(km) {
    const i = Math.min(n - 1, Math.floor(km / SAMPLE_KM));
    const a = samples[i];
    const b = samples[i + 1];
    const t = b.km > a.km ? (km - a.km) / (b.km - a.km) : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  // 5 km ticks, with the direction that points away from the middle of the drawing (where there is room for the label)
  const ticks = [];
  for (let km = 0; km <= total + 1e-9; km += TICK_EVERY_KM) {
    const p = at(km);
    const dir = { x: Math.cos(p.angleRad), y: Math.sin(p.angleRad) };
    let nx = -dir.y;
    let ny = dir.x;
    if (nx * (p.x - w / 2) + ny * (p.y - h / 2) < 0) {
      nx = -nx;
      ny = -ny;
    }
    ticks.push({ km, x: p.x, y: p.y, nx, ny, label: String(km) });
  }

  placeLabels(ticks, samples, w, h);

  const aid = stations.map((s) => ({ km: s.km, gel: Boolean(s.gel), ...pointOn(clamp(s.km, 0, total)) }));
  const MARK_LABEL = { start: '起', finish: '終', turnaround: '折' };
  const markers = route.points
    .filter((q) => MARK_LABEL[q.kind])
    .map((q) => ({ kind: q.kind, km: q.km, label: MARK_LABEL[q.kind], name: q.name ?? '', ...project(q.lon, q.lat) }));

  /**
   * The km at the point of the drawing nearest to (x, y), or null when the point is farther than maxPx from the line.
   * Among the stretches that are about as near as the nearest one (the course doubles back over itself), the one
   * whose km is closest to nearKm wins. `others` lists the km of the other legs under the same point (one per leg), so
   * that a second click on the same place can go to the other leg (see chooseKm).
   */
  function nearestKm(x, y, { nearKm = NaN, maxPx = 18, tolPx = 2.5 } = {}) {
    const hits = [];
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? clamp(((x - a.x) * dx + (y - a.y) * dy) / len2, 0, 1) : 0;
      const d = Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
      if (d < best) best = d;
      hits.push({ d, km: a.km + (b.km - a.km) * t });
    }
    if (!(best <= maxPx)) return null;
    const near = hits.filter((hit) => hit.d <= best + tolPx);
    const pick = Number.isFinite(nearKm) ? near.reduce((a, b) => (Math.abs(b.km - nearKm) < Math.abs(a.km - nearKm) ? b : a)) : near.reduce((a, b) => (b.d < a.d ? b : a));
    // one km per leg: the candidates 0.4 km or more apart are different legs (a leg of the course is hit by many neighbouring segments)
    const legs = [];
    for (const hit of [...near].sort((a, b) => a.d - b.d)) if (!legs.some((km) => Math.abs(km - hit.km) < LEG_SEPARATION_KM)) legs.push(hit.km);
    return { km: pick.km, distPx: pick.d, others: legs.filter((km) => Math.abs(km - pick.km) >= LEG_SEPARATION_KM).sort((a, b) => a - b) };
  }

  /**
   * The part of the line the viewer has run (km <= the viewer's km), as runs of one section colour each, ending exactly
   * at the viewer. Draw these solid, and the whole line dim underneath.
   * @returns {Array<{ sectionId: string, points: Array<{ x: number, y: number }> }>}
   */
  function runs(rawKm) {
    const km = clamp(rawKm, 0, total);
    const out = [];
    let current = null;
    for (let i = 0; i < n && samples[i].km < km; i++) {
      const a = samples[i];
      const end = samples[i + 1].km <= km ? samples[i + 1] : { ...pointOn(km), km };
      if (!current || current.sectionId !== a.sectionId) {
        current = { sectionId: a.sectionId, points: [{ x: a.x, y: a.y }] };
        out.push(current);
      }
      current.points.push({ x: end.x, y: end.y });
    }
    return out;
  }

  return { w, h, pad, scale, totalKm: total, samples, ticks, aid, markers, project, at, nearestKm, runs };
}

const labelBox = (t, x, y) => {
  const lw = LABEL.charW * t.label.length + LABEL.pad;
  return { x0: x - lw / 2, x1: x + lw / 2, y0: y - LABEL.h / 2, y1: y + LABEL.h / 2 };
};
const overlap = (a, b, gap = 1) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;

/** Distance from a point to the nearest vertex of the line (vertices are 50 m apart, so about 1 px at this scale). */
const routeDistance = (samples, x, y) => samples.reduce((m, s) => Math.min(m, Math.hypot(s.x - x, s.y - y)), Infinity);

/**
 * Give every tick a label position (lx, ly): beside the tick on either side of the line, not over another label,
 * not over the line, inside the drawing. The course doubles back, so some labels would meet without this.
 */
function placeLabels(ticks, samples, w, h) {
  const placed = [];
  for (const t of ticks) {
    const options = [];
    for (const dist of [11, 15, 19, 24]) {
      for (const side of [1, -1]) options.push({ x: t.x + side * t.nx * dist, y: t.y + side * t.ny * dist });
    }
    const usable = options
      .map((o) => ({ ...o, box: labelBox(t, o.x, o.y), gap: routeDistance(samples, o.x, o.y) }))
      .filter((o) => o.box.x0 >= 0 && o.box.x1 <= w && o.box.y0 >= 0 && o.box.y1 <= h && !placed.some((q) => overlap(o.box, q)));
    const pick = usable.find((o) => o.gap >= LABEL.routeGapPx) ?? usable.reduce((a, b) => (b.gap > (a?.gap ?? -1) ? b : a), null) ?? { ...options[0], box: labelBox(t, options[0].x, options[0].y) };
    t.lx = pick.x;
    t.ly = pick.y;
    placed.push(pick.box);
  }
}

/**
 * The km a click should go to. Normally the hit's own km (the leg nearest the viewer). When the viewer is already there
 * (within sameKm), the click means "the other leg": the next one up the course, and round to the first again.
 * @param {{ km: number, others: number[] }} hit from nearestKm()
 */
function chooseKm(hit, currentKm, sameKm = 0.15) {
  if (!hit.others.length || !(Math.abs(hit.km - currentKm) < sameKm)) return hit.km;
  const all = [hit.km, ...hit.others].sort((a, b) => a - b);
  return all[(all.indexOf(hit.km) + 1) % all.length];
}

exports.SAMPLE_KM = SAMPLE_KM;
exports.TICK_EVERY_KM = TICK_EVERY_KM;
exports.LABEL = LABEL;
exports.LEG_SEPARATION_KM = LEG_SEPARATION_KM;
exports.buildMinimap = buildMinimap;
exports.chooseKm = chooseKm;
},
"sim/core/fade.js": function (exports, __require) {
// Distance fade for everything we draw on top of the map (models, crowds, signs, labels). Pure functions.
//
// MapLibre draws the base map only up to its far plane: about 450 m ahead of the chase camera, 850 m in the high view.
// Beyond it there is no ground, no road and no building. A model drawn there would float over the sky, so every custom
// object fades out inside that distance. The band is a fraction of the far plane, which follows the pitch and the zoom.

/** The fade starts at this fraction of the far plane and is over at the end fraction. */
const __imp0 = __require("sim/core/geo.js"); const { smoothstep } = __imp0;

const FADE_START = 0.55;
const FADE_END = 0.86;

/** How much of the fog colour a fading object takes on: it hazes out like the map does toward its horizon. */
const HAZE_MAX = 0.6;

/**
 * @param {number} depth distance along the view axis (the w of the clip position)
 * @param {number} farZ the map's far plane, in the same unit
 * @returns {number} 1 = fully visible, 0 = gone
 */
function fadeAt(depth, farZ, start = FADE_START, end = FADE_END) {
  if (!(farZ > 0) || !Number.isFinite(depth)) return 1;
  return 1 - smoothstep(start * farZ, end * farZ, depth);
}

/** The distance in metres at which an object is gone, for a far plane of farZ pixels at this many metres per pixel. */
const goneAtM = (farZ, metresPerPx, end = FADE_END) => farZ * metresPerPx * end;

/**
 * After a jump the models wait for the tiles: reveal runs from 0 to 1 over rampSec once they are loaded.
 * @param {number} reveal current value
 * @param {number} dtSec
 * @param {boolean} ready the tiles around the camera are loaded
 */
function stepReveal(reveal, dtSec, ready, rampSec = 0.35) {
  if (!ready) return reveal;
  return Math.min(1, reveal + Math.max(0, dtSec) / rampSec);
}

exports.FADE_START = FADE_START;
exports.FADE_END = FADE_END;
exports.HAZE_MAX = HAZE_MAX;
exports.fadeAt = fadeAt;
exports.goneAtM = goneAtM;
exports.stepReveal = stepReveal;
},
"sim/core/spacing.js": function (exports, __require) {
// Keeps big figures from standing inside each other. Pure: positions in, the survivors out.
const __imp0 = __require("sim/core/scale.js"); const { SPACING } = __imp0;

/**
 * @typedef {{ alongM: number, lateralM: number, scale: number }} Spot  metres along the route and across it, drawn scale
 */

/** Two spots are too close when they fall inside each other's ellipse (stride along, shoulders across). */
function overlaps(a, b, unit = SPACING) {
  const sa = unit.alongM * (a.scale + b.scale) * 0.5;
  const sl = unit.lateralM * (a.scale + b.scale) * 0.5;
  return ((a.alongM - b.alongM) / sa) ** 2 + ((a.lateralM - b.lateralM) / sl) ** 2 < 1;
}

/**
 * Keep the items that fit, first come first kept. The order of `items` is the priority, so a pace group listed
 * first keeps its place and the order stays the same from frame to frame.
 * @param {Array<Spot>} items
 * @param {Array<Spot>} [keepOut] figures that are always there (the viewer)
 * @returns {Array<Spot>} the accepted items, in their order
 */
function separate(items, keepOut = [], unit = SPACING) {
  const kept = [...keepOut];
  const out = [];
  for (const it of items) {
    if (kept.some((k) => overlaps(it, k, unit))) continue;
    kept.push(it);
    out.push(it);
  }
  return out;
}

exports.overlaps = overlaps;
exports.separate = separate;
},
"sim/core/runner-scene.js": function (exports, __require) {
// The runners around the viewer as one mesh, rebuilt every frame: the viewer's own figure, the pack, the pace group.
// Pure geometry on top of the route: no DOM, no MapLibre.
const __imp0 = __require("sim/core/mesh.js"); const { MeshBuilder } = __imp0;
const __imp1 = __require("sim/core/figure.js"); const { addRunner, addBalloon, pickColors, SHIRT_COLORS } = __imp1;
const __imp2 = __require("sim/core/pack.js"); const { packAt, PACK_TABLES, WINDOW } = __imp2;
const __imp3 = __require("sim/core/placement.js"); const { placeBesideRoute } = __imp3;
const __imp4 = __require("sim/core/geo.js"); const { localFrame } = __imp4;
const __imp5 = __require("sim/core/palette.js"); const { RUNNER_COLORS } = __imp5;
const __imp6 = __require("sim/core/scale.js"); const { HALO_MAX_SCALE, HEAD_TOP_M } = __imp6;
const __imp7 = __require("sim/core/spacing.js"); const { separate } = __imp7;

const DEG = Math.PI / 180;
const STEP_HZ = 1.4; // leg cycles per second of animation time
const DEFAULTS = { maxRunners: 70, maxFull: 30, maxDistM: 200 };

/** The bib colour of each race: half marathon runners wear blue, so that they stand out in a full marathon field and the other way round. */
const RACE_BIB = { full: '#ffffff', half: '#2e7dd7' };
/** Stride speed of each pool, as a multiple of the viewer's. The pace group keeps its own bibs. */
const POOL_STYLE = {
  main: { speed: 1 },
  over: { speed: 1.12 },
  walk: { speed: 0.55 },
  slow: { speed: 0.85 },
  opp: { speed: 1 },
  pacer: { bib: '#ffd000', speed: 1 },
  'pace-follower': { bib: RACE_BIB.full, speed: 1 },
};
const WALKER_SHIRTS = ['#455a64', '#6d4c41', '#37474f', '#795548', '#546e7a'];
const PACER_SHIRT = '#ffd000';

const AID_ZONE_KM = 0.035; // runners keep off the tables this close to a station
const AID_TABLE_EDGE_M = 4.4; // the tables stand beyond this: runners at the table side move a little to the left

/** Runners near an aid station stay on the left of the tents. */
function squeezeAtAid(lateral, km, aidKms = []) {
  if (lateral <= AID_TABLE_EDGE_M || !aidKms.some((a) => Math.abs(km - a) < AID_ZONE_KM)) return lateral;
  return AID_TABLE_EDGE_M - (lateral - AID_TABLE_EDGE_M) * 0.5;
}

/**
 * @param {MeshBuilder} mb cleared and filled here
 * @param {object} p
 * @param {object} p.route
 * @param {number} p.km viewer position
 * @param {{ lon: number, lat: number }} p.origin ground point under the viewer: the mesh origin
 * @param {{ lon: number, lat: number }} p.camera where the camera is (for the nearest-first cap and the level of detail)
 * @param {object} p.pack from createPack()
 * @param {object} [p.tables] the race's pack tables (PACK_TABLES.full, the default, or .half)
 * @param {number} p.targetSec for the pace group
 * @param {number} p.animTime seconds of running animation
 * @param {number} [p.motion] 1 = running (default), 0 = standing still: how much of the stride everybody keeps (the finish)
 * @param {boolean} [p.showSelf] draw the viewer's own figure (false in first person)
 * @param {number} [p.selfScale] drawn size of the viewer's figure, as a multiple of a real runner (see scale.js)
 * @param {number} [p.packScale] the same for everybody else
 * @param {boolean} [p.halo] false: no ring on the road under the viewer
 * @param {number} [p.markerHeightM] above 0: an arrow over the viewer's head
 * @param {number[]} [p.aidKms] km of the aid stations
 * @returns {{ drawn: number, full: number, candidates: number, pacer: null | { lon, lat, alt }, self: null | { lon, lat, alt } }}
 *   self: the viewer's head top (alt) and feet (footAlt), for the "me" tag and for measuring the figure on screen
 */
function buildRunnerMesh(mb, p) {
  const { maxRunners, maxFull, maxDistM } = { ...DEFAULTS, ...p.limits };
  const tables = p.tables ?? PACK_TABLES.full;
  const frame = localFrame([p.origin.lon, p.origin.lat]);
  const [camX, camY] = frame.toXY([p.camera.lon, p.camera.lat]);
  mb.clear();

  // the viewer
  const self = placeBesideRoute(p.route, frame, p.km, 0);
  const selfPhase = p.animTime * STEP_HZ * 2 * Math.PI;
  const selfScale = p.selfScale ?? 1;
  if (p.showSelf !== false) {
    addRunner(mb, {
      x: self.x, y: self.y, z: self.z, headingDeg: self.heading, phase: selfPhase, amp: p.motion ?? 1, lod: 'full', scale: selfScale,
      colors: { shirt: RUNNER_COLORS.body, shorts: '#1a237e', skin: '#d9a27a', hair: '#1c1c1c', shoe: '#ffffff', bib: RACE_BIB[tables.race] },
    });
  }
  if (p.showSelf !== false && p.halo !== false) {
    mb.with((m) => {
      m.translate(self.x, self.y, self.z + 0.04).scale(Math.min(selfScale, HALO_MAX_SCALE));
      m.annulus(0.95, 1.3, RUNNER_COLORS.halo, { segments: 20, thick: 0.06 });
      if ((p.markerHeightM ?? 0) > 0) m.translate(0, 0, 2.15).lathe([[0, 0], [0.42, 0.85], [0, 0.85]], 10, RUNNER_COLORS.halo); // arrow over the head
    });
  }

  // the others, nearest to the camera first
  const packScale = p.packScale ?? 1;
  // Big figures need room: the pace group is listed first and keeps its place, then the pack in its fixed order.
  const all = packAt({ km: p.km, pack: p.pack, totalKm: p.route.totalKm, tables, targetSec: p.targetSec ?? 0, figureScale: packScale });
  const pacerFirst = [...all.filter((r) => r.pool === 'pacer' || r.pool === 'pace-follower'), ...all.filter((r) => r.pool !== 'pacer' && r.pool !== 'pace-follower')];
  const spots = pacerFirst.map((r) => ({ r, alongM: (r.kmAbs - p.km) * 1000, lateralM: squeezeAtAid(r.lateral, r.kmAbs, p.aidKms), scale: r.scale * packScale }));
  const viewer = p.showSelf !== false ? [{ alongM: 0, lateralM: 0, scale: selfScale }] : [];
  const list = separate(spots, viewer).map((s) => s.r);
  const placed = [];
  for (const r of list) {
    const pos = placeBesideRoute(p.route, frame, r.kmAbs, squeezeAtAid(r.lateral, r.kmAbs, p.aidKms));
    const d = Math.hypot(pos.x - camX, pos.y - camY);
    if (d > maxDistM && r.pool !== 'pacer') continue;
    placed.push({ r, pos, d });
  }
  placed.sort((a, b) => (a.r.pool === 'pacer' ? -1 : b.r.pool === 'pacer' ? 1 : a.d - b.d));
  let drawn = 0;
  let full = 0;
  let pacer = null;
  for (const { r, pos } of placed) {
    if (drawn >= maxRunners && r.pool !== 'pacer') break;
    const style = POOL_STYLE[r.pool];
    const colors = pickColors(r.hash, { bib: style.bib ?? RACE_BIB[r.race], shirtPool: r.pool === 'walk' ? WALKER_SHIRTS : SHIRT_COLORS });
    if (r.pool === 'pacer') colors.shirt = PACER_SHIRT;
    const lod = full < maxFull ? 'full' : 'lite';
    if (lod === 'full') full++;
    const phase = p.animTime * STEP_HZ * style.speed * r.cadence * 2 * Math.PI + r.phase0;
    addRunner(mb, {
      x: pos.x, y: pos.y, z: pos.z, headingDeg: pos.heading,
      phase, scale: r.scale * packScale * Math.min(1, 0.4 + r.presence * 0.6), amp: r.amp * (p.motion ?? 1), lod, colors,
    });
    if (r.pool === 'pacer') {
      addBalloon(mb, { x: pos.x, y: pos.y, z: pos.z, scale: packScale });
      if (!pacer) {
        const [lon, lat] = frame.toLonLat([pos.x, pos.y]);
        pacer = { lon, lat, z: pos.z };
      }
    }
    drawn++;
  }
  const [selfLon, selfLat] = frame.toLonLat([self.x, self.y]);
  return {
    drawn, full, candidates: list.length,
    pacer: pacer ? { lon: pacer.lon, lat: pacer.lat, alt: pacer.z + 4.3 * packScale } : null,
    self: p.showSelf !== false ? { lon: selfLon, lat: selfLat, alt: self.z + HEAD_TOP_M * selfScale, footAlt: self.z } : null,
  };
}



exports.STEP_HZ = STEP_HZ;
exports.DEFAULTS = DEFAULTS;
exports.RACE_BIB = RACE_BIB;
exports.squeezeAtAid = squeezeAtAid;
exports.buildRunnerMesh = buildRunnerMesh;
exports.WINDOW = WINDOW;
},
"sim/core/crowd-scene.js": function (exports, __require) {
// The cheering crowds around the viewer as one mesh, rebuilt every frame (like the runners): people near the camera
// move their arms, jump and hold flags; people farther away are simpler (no hair), the farthest are one box and a head.
// Pure geometry on the route.
//
// Everything is sized by the figure scale of the view, so the crowd is as big as the runners next to it, and it
// stands on the kerb beyond the ribbon (see lateralOf in crowd.js), never on the road.
const __imp0 = __require("sim/core/figure.js"); const { addCheerer, pickColors, SHIRT_COLORS } = __imp0;
const __imp1 = __require("sim/core/crowd.js"); const { crowdClusters, lateralOf, alongOf } = __imp1;
const __imp2 = __require("sim/core/geo.js"); const { localFrame } = __imp2;

const DEG = Math.PI / 180;

/** Where the level of detail changes, in multiples of the figure scale (a person is the same size on screen at the same multiple). */
const LOD = { fullM: 20, liteM: 45 };
/** How many people of each level one frame draws: nearest first, and a cluster that does not fit moves down a level. */
const BUDGET = { full: 80, lite: 130, micro: 280 };

/**
 * Index every cluster of the cheer spots on the route once.
 * @returns {{ clusters: Array, people: number, between: (fromKm: number, toKm: number) => Array }}
 */
function createCrowd(route, spots) {
  const clusters = spots
    .flatMap(crowdClusters)
    .map((c) => {
      const p = route.pointAt(c.km);
      return { ...c, lon: p.lon, lat: p.lat, z: p.deckM > 0.5 ? p.deckM : 0, headingDeg: route.bearingAhead(c.km, 0.015) };
    })
    .sort((a, b) => a.km - b.km);
  const lowerBound = (km) => {
    let lo = 0;
    let hi = clusters.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (clusters[mid].km < km) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return {
    clusters,
    people: clusters.reduce((n, c) => n + c.people.length, 0),
    /** The clusters with km in [fromKm, toKm]. */
    between(fromKm, toKm) {
      return clusters.slice(lowerBound(fromKm), lowerBound(toKm + 1e-9));
    },
  };
}

/**
 * Append the crowd near the viewer to a mesh (the runner mesh: call this after buildRunnerMesh).
 * @param {MeshBuilder} mb
 * @param {object} p
 * @param {object} p.crowd from createCrowd()
 * @param {{ lon, lat }} p.origin mesh origin (the ground under the viewer)
 * @param {{ lon, lat }} p.camera
 * @param {number} p.km viewer position
 * @param {number} p.scale figure scale of the view (the same as the pack's)
 * @param {number} p.animTime seconds of animation
 * @param {number} [p.maxDistM] clusters farther from the camera than this are not drawn (follows what the map shows)
 * @param {{ full, lite, micro }} [p.budget]
 * @returns {{ clusters: number, full: number, lite: number, micro: number }} people drawn at each level
 */
function buildCrowdMesh(mb, p) {
  const scale = p.scale ?? 1;
  const budget = { ...BUDGET, ...p.budget };
  const maxDist = p.maxDistM ?? 90 * scale;
  const out = { clusters: 0, full: 0, lite: 0, micro: 0 };
  const near = p.crowd.between(p.km - maxDist / 1000 - 0.03, p.km + maxDist / 1000 + 0.03);
  if (!near.length) return out;
  const frame = localFrame([p.origin.lon, p.origin.lat]);
  const [camX, camY] = frame.toXY([p.camera.lon, p.camera.lat]);
  const list = [];
  for (const c of near) {
    const [x, y] = frame.toXY([c.lon, c.lat]);
    const d = Math.hypot(x - camX, y - camY);
    if (d <= maxDist) list.push({ c, x, y, d });
  }
  list.sort((a, b) => a.d - b.d);
  const levels = [['full', LOD.fullM * scale], ['lite', LOD.liteM * scale], ['micro', Infinity]];
  for (const { c, x, y, d } of list) {
    const level = levels.find(([name, limit]) => d <= limit && out[name] + c.people.length <= budget[name])?.[0];
    if (!level) continue;
    out[level] += c.people.length;
    out.clusters++;
    const h = c.headingDeg * DEG;
    for (const person of c.people) {
      const along = alongOf(person.u, scale);
      const lat = lateralOf(c.sign, person.row, person.jit, scale);
      addCheerer(mb, {
        x: x + Math.sin(h) * along + Math.cos(h) * lat,
        y: y + Math.cos(h) * along - Math.sin(h) * lat,
        z: c.z,
        headingDeg: c.headingDeg + person.faceDeg,
        scale,
        pose: person.pose,
        phase: person.phase,
        t: p.animTime,
        lod: level,
        accent: person.accent,
        colors: pickColors(person.hash, { shirtPool: SHIRT_COLORS }),
      });
    }
  }
  return out;
}

exports.LOD = LOD;
exports.BUDGET = BUDGET;
exports.createCrowd = createCrowd;
exports.buildCrowdMesh = buildCrowdMesh;
},
"sim/core/fireworks.js": function (exports, __require) {
// The finish fireworks: a fixed show that is a pure function of time. No clock, no random numbers at run time, so the
// same position in the video (or the same seek) always gives the same sky. Pure functions.
//
// Positions are metres east, north and up from the centre of the show (the stadium, or the road past the finish line).
// A particle is 8 floats:
// x y z size r g b a (size is the diameter in metres; colour and alpha are for additive blending).
const __imp0 = __require("sim/core/pack.js"); const { rng } = __imp0;
const __imp1 = __require("sim/core/geo.js"); const { smoothstep } = __imp1;

const PARTICLE_FLOATS = 8;
const MAX_PARTICLES = 4200;

/**
 * The teaser: a few small bursts in the last leadKm before the finish line. Their age follows the km, not the clock.
 * The distances are counted back from the finish, so that every race has its teaser.
 */
const TEASER = { leadKm: 0.195, spanSec: 6 };
/** The km where the teaser starts on a course of totalKm. */
const teaserFromKm = (totalKm) => totalKm - TEASER.leadKm;

function needTotal(totalKm) {
  if (!(totalKm > TEASER.leadKm)) throw new RangeError('fireworks: totalKm (the length of the course) is required');
  return totalKm;
}

const TAU = Math.PI * 2;
const GRAVITY = 9.8;
const DRAG = 1.5; // per second
const RISE_SEC = 0.95;

const COLOR = {
  red: [1, 0.28, 0.22], gold: [1, 0.8, 0.28], green: [0.32, 1, 0.5], blue: [0.38, 0.62, 1],
  white: [1, 0.96, 0.9], pink: [1, 0.38, 0.78], violet: [0.72, 0.5, 1], orange: [1, 0.58, 0.18],
};

/**
 * One shell: it rises from the ground, bursts at (x, y, alt) and its sparks fall.
 * kind: peony (a ball), ring (a flat ring, tilted), willow (slow golden sparks that droop)
 */
const ALT = 0.74; // the whole show is a little lower than the numbers below say: the camera must see all of it
const shell = (launchT, x, y, alt, color, kind = 'peony', extra = {}) => ({
  launchT, x, y, alt: alt * ALT, color: COLOR[color], kind, count: 130, speed: 58, lifeSec: 2.6, size: 4.2, tilt: 0.5, ...extra,
});

/** The main show: nine groups of shells over about eight seconds, then the sparks fall. */
const SHOW_SHELLS = [
  shell(0.0, 0, 0, 96, 'red'),
  shell(0.9, -26, 10, 82, 'gold', 'willow', { count: 130, lifeSec: 3.0, speed: 46 }),
  shell(1.5, 32, -14, 108, 'blue'),
  shell(2.5, -42, -10, 118, 'green', 'ring', { count: 80, tilt: 0.7 }),
  shell(2.9, 16, 26, 90, 'pink'),
  shell(3.9, 0, 2, 132, 'white', 'peony', { count: 150, speed: 66, size: 4.8 }),
  shell(4.3, -36, 22, 102, 'orange', 'willow', { count: 130, lifeSec: 3.0, speed: 46 }),
  shell(4.7, 42, 6, 112, 'violet', 'ring', { count: 80, tilt: 0.35 }),
  // the finale: a volley
  shell(5.4, -20, -8, 78, 'red', 'peony', { count: 100 }),
  shell(5.6, 24, 12, 92, 'gold', 'peony', { count: 100 }),
  shell(5.8, -4, 28, 122, 'green', 'peony', { count: 100 }),
  shell(6.0, 38, -22, 100, 'blue', 'peony', { count: 100 }),
  shell(6.1, -38, 4, 106, 'pink', 'peony', { count: 100 }),
  shell(6.3, 0, 0, 128, 'gold', 'willow', { count: 180, lifeSec: 3.2, speed: 62, size: 4.8 }),
];

/** Small bursts for the teaser. at = how far along the lead-in (0 to 1) the shell is fired. */
const TEASER_SHELLS = [
  { at: 0.1, ...shell(0, -14, 8, 42, 'gold', 'peony', { count: 50, speed: 30, lifeSec: 2.0, size: 3.0 }) },
  { at: 0.36, ...shell(0, 16, -8, 48, 'red', 'peony', { count: 50, speed: 30, lifeSec: 2.0, size: 3.0 }) },
  { at: 0.6, ...shell(0, -6, 18, 44, 'blue', 'peony', { count: 56, speed: 32, lifeSec: 2.0, size: 3.0 }) },
  { at: 0.84, ...shell(0, 12, 6, 52, 'green', 'ring', { count: 48, speed: 32, lifeSec: 2.0, size: 3.0 }) },
];

/** When the last spark has gone out, in seconds from the start of the show. */
const SHOW_END_SEC = Math.max(...SHOW_SHELLS.map((s) => s.launchT + RISE_SEC + s.lifeSec));
/** How long the video holds on the finish: the whole show and a moment of quiet sky. */
const FINISH_HOLD_SEC = Math.ceil((SHOW_END_SEC + 0.8) * 2) / 2;

/** Teaser age in seconds for a shell at km (negative: not fired yet). */
const teaserAge = (km, at, finishT, totalKm) => {
  const p = Math.min(1, Math.max(0, (km - teaserFromKm(needTotal(totalKm))) / TEASER.leadKm));
  return (p - at) * TEASER.spanSec + (finishT ?? 0);
};

/**
 * How much the scene darkens for the show (0 = daylight, DUSK_MAX = dusk): the colours of the sparks only show against a
 * darker sky. It starts with the small bursts before the line, deepens as the show begins and lifts when the last spark is out.
 */
const DUSK_MAX = 0.58;
const TEASER_DUSK = 0.3;
function duskAt({ km, finishT = null, totalKm }) {
  const lead = smoothstep(teaserFromKm(needTotal(totalKm)), totalKm, km) * TEASER_DUSK;
  if (finishT === null || finishT === undefined) return lead;
  const deepen = Math.max(lead, DUSK_MAX * smoothstep(0, 1.4, finishT));
  return deepen * (1 - smoothstep(SHOW_END_SEC - 0.6, SHOW_END_SEC + 0.6, finishT));
}

/** The show is over: the page offers to play it again. */
const hasEnded = (finishT) => finishT !== null && finishT !== undefined && finishT > SHOW_END_SEC;

// ---------------------------------------------------------------------------------------------------------------

const scratch = new Float32Array(MAX_PARTICLES * PARTICLE_FLOATS);

/** Sparks of one shell: unit directions, fixed by the shell's position so that they never change between frames. */
const sparkCache = new Map();
function sparksOf(s) {
  const key = `${s.kind}:${s.count}:${s.x}:${s.y}:${s.alt}:${s.tilt}`;
  let list = sparkCache.get(key);
  if (list) return list;
  const rand = rng(Math.abs(Math.round(s.x * 31 + s.y * 17 + s.alt * 7 + s.count)) + 99);
  list = [];
  for (let i = 0; i < s.count; i++) {
    let dir;
    if (s.kind === 'ring') {
      const a = (i / s.count) * TAU;
      // a ring in a plane that is tilted around the east-west axis (and turned a little around the vertical)
      dir = [Math.cos(a), Math.sin(a) * Math.cos(s.tilt), Math.sin(a) * Math.sin(s.tilt)];
    } else {
      const z = 1 - (2 * (i + 0.5)) / s.count;
      const r = Math.sqrt(1 - z * z);
      const phi = i * 2.399963;
      dir = [r * Math.cos(phi), r * Math.sin(phi), z];
    }
    const k = s.kind === 'ring' ? 1 : 0.72 + 0.28 * rand();
    list.push({ dir, k, phase: rand() * TAU, tint: rand() });
  }
  sparkCache.set(key, list);
  return list;
}

function push(out, n, x, y, z, size, c, a) {
  if (n >= MAX_PARTICLES || a <= 0.004 || size <= 0) return n;
  const o = n * PARTICLE_FLOATS;
  out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = size; out[o + 4] = c[0]; out[o + 5] = c[1]; out[o + 6] = c[2]; out[o + 7] = a;
  return n + 1;
}

const mixWhite = (c, t) => [c[0] + (1 - c[0]) * t, c[1] + (1 - c[1]) * t, c[2] + (1 - c[2]) * t];

/** Position (relative to the burst) of a spark that left the burst point at velocity v, tau seconds ago: drag and gravity. */
function sparkAt(v, tau, willow) {
  const k = willow ? DRAG * 1.15 : DRAG;
  const g = willow ? GRAVITY * 1.1 : GRAVITY * 0.7;
  const e = (1 - Math.exp(-k * tau)) / k;
  return [v[0] * e, v[1] * e, v[2] * e - (g / k) * (tau - e)];
}

function addShell(out, n, s, age, scale = 1) {
  if (age < 0) return n;
  const rise = RISE_SEC;
  if (age < rise) {
    // the rocket going up, with a trail of dots
    const at = (a) => s.alt * (1 - (1 - Math.min(1, Math.max(0, a / rise))) ** 2);
    const wob = (a) => Math.sin(a * 9) * 0.5;
    n = push(out, n, s.x + wob(age), s.y, at(age), 1.9 * scale, [1, 0.95, 0.8], 1);
    for (let k = 1; k <= 8; k++) {
      const a = age - k * 0.045;
      if (a < 0) break;
      n = push(out, n, s.x + wob(a), s.y, at(a), 1.5 * scale * (1 - k / 11), [1, 0.62, 0.22], (1 - k / 9) * 0.85);
    }
    return n;
  }
  const tau = age - rise;
  if (tau > s.lifeSec) return n;
  const willow = s.kind === 'willow';
  const life = s.lifeSec;
  if (tau < 0.22) n = push(out, n, s.x, s.y, s.alt, 34 * scale * (1 - tau / 0.22), mixWhite(s.color, 0.6), 1 - tau / 0.22); // the flash
  const v0 = s.speed * (willow ? 0.8 : 1);
  for (const sp of sparksOf(s)) {
    const v = [sp.dir[0] * v0 * sp.k, sp.dir[1] * v0 * sp.k, sp.dir[2] * v0 * sp.k];
    const tint = willow ? [1, 0.78 + 0.1 * sp.tint, 0.3] : mixWhite(s.color, 0.25 * sp.tint);
    for (let trail = 0; trail < 3; trail++) {
      const t = tau - trail * 0.075;
      if (t < 0) break;
      const [dx, dy, dz] = sparkAt(v, t, willow);
      const fade = Math.max(0, 1 - t / life) ** 1.4 * (0.78 + 0.22 * Math.sin(t * 28 + sp.phase));
      const w = trail === 0 ? 1 : trail === 1 ? 0.5 : 0.26;
      n = push(out, n, s.x + dx, s.y + dy, s.alt + dz, s.size * scale * (1 - 0.45 * (t / life)) * (trail === 0 ? 1 : 0.75), tint, fade * w);
    }
  }
  return n;
}

/**
 * The sky at this moment.
 * @param {{ km: number, finishT: number | null, totalKm: number }} p km of the viewer; finishT = seconds since the runner
 *   reached the finish (null before); totalKm = the length of the course
 * @returns {{ data: Float32Array, count: number }} data is reused by the next call: use it before calling again
 */
function fireworksAt({ km, finishT = null, totalKm }) {
  let n = 0;
  if (km >= teaserFromKm(needTotal(totalKm))) {
    for (const t of TEASER_SHELLS) n = addShell(scratch, n, t, teaserAge(km, t.at, finishT, totalKm), 1);
  }
  if (finishT !== null && finishT >= 0) {
    for (const s of SHOW_SHELLS) n = addShell(scratch, n, s, finishT - s.launchT, 1);
  }
  return { data: scratch.subarray(0, n * PARTICLE_FLOATS), count: n };
}

exports.PARTICLE_FLOATS = PARTICLE_FLOATS;
exports.MAX_PARTICLES = MAX_PARTICLES;
exports.TEASER = TEASER;
exports.teaserFromKm = teaserFromKm;
exports.SHOW_SHELLS = SHOW_SHELLS;
exports.TEASER_SHELLS = TEASER_SHELLS;
exports.SHOW_END_SEC = SHOW_END_SEC;
exports.FINISH_HOLD_SEC = FINISH_HOLD_SEC;
exports.teaserAge = teaserAge;
exports.DUSK_MAX = DUSK_MAX;
exports.duskAt = duskAt;
exports.hasEnded = hasEnded;
exports.sparkAt = sparkAt;
exports.fireworksAt = fireworksAt;
},
"sim/core/finale.js": function (exports, __require) {
// The finish: when the runner has reached the finish line, and the camera that looks up at the fireworks.
// Pure functions. The show itself is in fireworks.js; all of it is a function of km and of the seconds since the finish.
// A course that ends in a stadium (the full marathon) shows the fireworks over it. A course that ends on a road (the half
// marathon) shows them over the road, a little past the finish line.
const __imp0 = __require("sim/core/geo.js"); const { localFrame, smoothstep } = __imp0;
const __imp1 = __require("sim/core/fireworks.js"); const { teaserFromKm } = __imp1;

/** The runner has reached the finish when km is this close to the end of the course. */
const FINISH_EPS_KM = 0.002;
const reachedFinish = (km, totalKm) => km >= totalKm - FINISH_EPS_KM;

/** A finish on a road has no stadium: the show is held over the road this far past the finish line. */
const ROAD_SHOW_AHEAD_M = 80;

/**
 * Where the finish show is held: over the stadium when the course ends in one, else over the road past the finish line.
 * @param {object} route createRoute() result
 * @param {{ lon: number, lat: number } | null} [stadium] the stadium landmark of the course, if it has one
 * @returns {{ lon: number, lat: number }}
 */
function showCentre(route, stadium = null) {
  if (stadium) return { lon: stadium.lon, lat: stadium.lat };
  const end = route.pointAt(route.totalKm);
  const bearing = (route.bearingAhead(Math.max(0, route.totalKm - 0.03), 0.03) * Math.PI) / 180;
  const [lon, lat] = localFrame([end.lon, end.lat]).toLonLat([Math.sin(bearing) * ROAD_SHOW_AHEAD_M, Math.cos(bearing) * ROAD_SHOW_AHEAD_M]);
  return { lon, lat };
}

/**
 * The sky camera: a point on the line from the show centre through the finish line, farther out and high, looking at the
 * sky over the show. The runner at the finish stands in the lower middle of the picture, the bursts above.
 */
const SKY = {
  backM: 86, // from the finish line, away from the show centre
  upM: 40, // camera height above the ground: over the rim of the stands (21 m), which would hide the runner from a lower camera
  targetUpM: 45, // where it looks, above the show centre: the camera looks almost level, so the runner stays above the caption strip
  fovDeg: 74, // wide: the runner at the line is in the picture, and the bursts reach 90 m up
  easeSec: 2.6, // from the follow camera to the sky camera, after the finish: it swings around the finish line
  leadTiltM: 7, // the follow camera looks this much higher (at its target) at the finish line than far from it, to see the small bursts
};

/**
 * How far the camera has turned toward the sky, as two numbers between 0 and 1.
 * lead: the follow camera tilts up a little in the last 195 m, where the small bursts begin.
 * show: after the finish, the camera swings around to the sky camera.
 * @param {{ km: number, totalKm: number, finishT: number | null }} p finishT = seconds since the finish (null before)
 */
function finaleState({ km, totalKm, finishT }) {
  return {
    lead: smoothstep(teaserFromKm(totalKm), totalKm, km),
    show: finishT === null || finishT === undefined ? 0 : smoothstep(0, SKY.easeSec, finishT),
  };
}

const lerp = (a, b, t) => a + (b - a) * t;
const TAU = 2 * Math.PI;

/** From one point to another on an arc around the origin (the shorter way round): radius and angle change evenly. */
function orbit(from, to, t) {
  const r0 = Math.hypot(from[0], from[1]);
  const r1 = Math.hypot(to[0], to[1]);
  const a0 = Math.atan2(from[1], from[0]);
  const turn = ((((Math.atan2(to[1], to[0]) - a0) % TAU) + 1.5 * TAU) % TAU) - Math.PI; // -pi .. pi
  const r = lerp(r0, r1, t);
  const a = a0 + turn * t;
  return [r * Math.cos(a), r * Math.sin(a)];
}

/**
 * The camera of the finale: the follow camera, tilted up a little near the line, then swung around the finish line to the
 * sky camera.
 * @param {{ camera: object, target: object }} rig from cameraFor(): { lon, lat, upM } each
 * @param {{ fovDeg: number }} view
 * @param {{ lead: number, show: number }} state finaleState()
 * @param {{ finish: { lon, lat }, centre: { lon, lat } }} place the finish line and the show centre (see showCentre)
 * @returns {{ camera: object, target: object, fovDeg: number }}
 */
function finaleCamera(rig, view, { lead, show }, { finish, centre }) {
  if (!(lead > 0) && !(show > 0)) return { camera: rig.camera, target: rig.target, fovDeg: view.fovDeg };
  const f = localFrame([finish.lon, finish.lat]);
  const xy = (p) => f.toXY([p.lon, p.lat]);
  const [sx, sy] = xy(centre);
  const len = Math.hypot(sx, sy) || 1;
  const skyCamera = [(-sx / len) * SKY.backM, (-sy / len) * SKY.backM];
  const tiltedTargetUp = rig.target.upM + SKY.leadTiltM * lead;
  const cam = orbit(xy(rig.camera), skyCamera, show);
  const [tx, ty] = xy(rig.target);
  const tgt = [lerp(tx, sx, show), lerp(ty, sy, show)];
  const place = ([x, y], upM) => {
    const [lon, lat] = f.toLonLat([x, y]);
    return { lon, lat, upM };
  };
  return {
    camera: place(cam, lerp(rig.camera.upM, SKY.upM, show)),
    target: place(tgt, lerp(tiltedTargetUp, SKY.targetUpM, show)),
    fovDeg: lerp(view.fovDeg, SKY.fovDeg, show),
  };
}

exports.FINISH_EPS_KM = FINISH_EPS_KM;
exports.reachedFinish = reachedFinish;
exports.ROAD_SHOW_AHEAD_M = ROAD_SHOW_AHEAD_M;
exports.showCentre = showCentre;
exports.SKY = SKY;
exports.finaleState = finaleState;
exports.finaleCamera = finaleCamera;
},
"sim/core/page-text.js": function (exports, __require) {
// Text of the page that depends on the race: the tab title and the icon. Pure.
const __imp0 = __require("src/race.js"); const { RACES, DEFAULT_RACE } = __imp0;

const TITLE = '2026 臺北馬拉松 3D 賽道模擬';

/** The full marathon keeps the plain title. The other race is named in it. */
const pageTitle = (race) => (race === DEFAULT_RACE || !RACES[race] ? TITLE : `2026 臺北馬拉松 ${RACES[race].label} 3D 賽道模擬`);

/** The tab icon: a blue square with the length of the course in km, rounded ("42", "21"). */
function faviconHref(distanceKm) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='7' fill='#0a5d8f'/><text x='16' y='22.5' font-family='sans-serif' font-size='16' font-weight='700' text-anchor='middle' fill='#fff'>${Math.round(distanceKm)}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

exports.pageTitle = pageTitle;
exports.faviconHref = faviconHref;
},
"sim/gl-util.js": function (exports, __require) {
// Small WebGL helpers shared by the passes of the models layer. Browser only.

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(`shader: ${gl.getShaderInfoLog(sh)}`);
  return sh;
}

/** A linked program from a vertex and a fragment shader source. */
function linkProgram(gl, vertexSrc, fragmentSrc) {
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexSrc));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentSrc));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`program: ${gl.getProgramInfoLog(program)}`);
  return program;
}

/**
 * main (64-bit, column major) x model(origin) -> 32-bit matrix.
 * The model matrix is built on the CPU in 64-bit floats, so the GPU only ever sees small numbers (no jitter at street level).
 * Model space: x east, y north, z up, in metres, around origin { lon, lat, alt? }.
 */
function modelMatrix(MercatorCoordinate, main, origin) {
  const c = MercatorCoordinate.fromLngLat({ lng: origin.lon, lat: origin.lat }, origin.alt ?? 0);
  const k = c.meterInMercatorCoordinateUnits();
  // mercator y runs south
  const m = [k, 0, 0, 0, 0, -k, 0, 0, 0, 0, k, 0, c.x, c.y, c.z, 1];
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let i = 0; i < 4; i++) sum += main[i * 4 + row] * m[col * 4 + i];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

exports.compile = compile;
exports.linkProgram = linkProgram;
exports.modelMatrix = modelMatrix;
},
"sim/points-pass.js": function (exports, __require) {
// Draws particles (the finish fireworks) as soft round points that add up to a glow. Browser only.
// Part of the models layer: it draws in the same pass, after the meshes, so the buildings hide what is behind them.
//
// A particle is PARTICLE_FLOATS floats: x y z (metres around the origin), size (diameter in metres), r g b, alpha.
// The size on screen comes from the projection itself: a length of one metre sideways to the view, at the particle,
// is measured in pixels, so the glow shrinks with distance like every other object.
const __imp0 = __require("sim/core/fireworks.js"); const { PARTICLE_FLOATS } = __imp0;
const __imp1 = __require("sim/gl-util.js"); const { linkProgram, modelMatrix } = __imp1;

const VERT = `#version 300 es
uniform mat4 u_mvp;
uniform vec3 u_right;   // one metre to the right of the view, in model space (east, north, up)
uniform vec2 u_viewport;
uniform float u_maxPx;
in vec3 a_pos;
in float a_size;
in vec4 a_color;
out vec4 v_color;
void main() {
  vec4 c0 = u_mvp * vec4(a_pos, 1.0);
  vec4 c1 = u_mvp * vec4(a_pos + u_right, 1.0);
  vec2 d = (c1.xy / c1.w - c0.xy / c0.w) * 0.5 * u_viewport;
  gl_Position = c0;
  gl_Position.z = min(gl_Position.z, gl_Position.w);
  gl_PointSize = clamp(a_size * length(d), 1.5, u_maxPx);
  v_color = a_color;
}`;

const FRAG = `#version 300 es
precision mediump float;
uniform float u_reveal;
in vec4 v_color;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - vec2(0.5)) * 2.0;
  if (r >= 1.0) discard;
  float glow = exp(-r * r * 3.2) * (1.0 - r * r); // a bright core with a soft edge
  vec3 rgb = v_color.rgb * (v_color.a * glow * u_reveal);
  outColor = vec4(rgb, 0.0);
}`;

// The dusk: one translucent dark triangle over the whole picture, drawn before the sparks, so they glow against it.
const DUSK_VERT = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); // (0,0) (2,0) (0,2): one triangle covers the screen
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const DUSK_FRAG = `#version 300 es
precision mediump float;
uniform float u_amount;
out vec4 outColor;
void main() {
  outColor = vec4(vec3(0.03, 0.05, 0.14) * u_amount, u_amount);
}`;

function createPointsPass({ MercatorCoordinate }) {
  let program = null;
  let duskProgram = null;
  let duskAmount = null;
  let vao = null;
  let vbo = null;
  let capacity = 0;
  let maxPx = 64;
  const uni = {};
  let drawn = 0;

  return {
    init(gl) {
      program = linkProgram(gl, VERT, FRAG);
      duskProgram = linkProgram(gl, DUSK_VERT, DUSK_FRAG);
      duskAmount = gl.getUniformLocation(duskProgram, 'u_amount');
      for (const name of ['u_mvp', 'u_right', 'u_viewport', 'u_maxPx', 'u_reveal']) uni[name] = gl.getUniformLocation(program, name);
      vao = gl.createVertexArray();
      vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const stride = PARTICLE_FLOATS * 4;
      for (const [name, size, offset] of [['a_pos', 3, 0], ['a_size', 1, 12], ['a_color', 4, 16]]) {
        const loc = gl.getAttribLocation(program, name);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
      }
      gl.bindVertexArray(null);
      maxPx = Math.min(256, gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1]);
    },

    /**
     * @param {{ main, origin, data, count, bearingDeg, reveal, fresh, dusk }} p
     * `data` is copied to the GPU when `fresh`; `dusk` (0 to 1) darkens the picture before the sparks are drawn.
     */
    draw(gl, { main, origin, data, count, bearingDeg, reveal, fresh, dusk = 0 }) {
      drawn = 0;
      if (!program) return;
      if (dusk > 0.001) {
        gl.useProgram(duskProgram);
        gl.uniform1f(duskAmount, dusk * reveal);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      if (!count) return;
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      if (fresh) {
        if (data.byteLength > capacity) {
          capacity = data.byteLength * 2;
          gl.bufferData(gl.ARRAY_BUFFER, capacity, gl.DYNAMIC_DRAW);
        }
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      }
      const b = (bearingDeg * Math.PI) / 180;
      gl.uniformMatrix4fv(uni.u_mvp, false, modelMatrix(MercatorCoordinate, main, origin));
      gl.uniform3f(uni.u_right, Math.cos(b), -Math.sin(b), 0);
      gl.uniform2f(uni.u_viewport, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform1f(uni.u_maxPx, maxPx);
      gl.uniform1f(uni.u_reveal, reveal);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE); // additive: overlapping sparks glow brighter
      gl.drawArrays(gl.POINTS, 0, count);
      gl.depthMask(true);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(null);
      drawn = count;
    },

    drawn: () => drawn,

    dispose(gl) {
      if (vao) gl.deleteVertexArray(vao);
      if (vbo) gl.deleteBuffer(vbo);
      if (program) gl.deleteProgram(program);
      if (duskProgram) gl.deleteProgram(duskProgram);
    },
  };
}

exports.createPointsPass = createPointsPass;
},
"sim/models-layer.js": function (exports, __require) {
// A MapLibre custom layer that draws flat-shaded low-poly meshes (landmarks, aid stations, crowds, the runners)
// and, on top of them, the finish fireworks as glowing points (points-pass.js).
// Browser only. It knows nothing about the course: it gets meshes in local metres plus a geographic origin.
//
// Precision: a mesh stores positions in metres relative to its own origin. The model matrix is built in
// 64-bit floats on the CPU (origin in Mercator units times the map's projection matrix), so the GPU only ever
// sees small numbers and nothing jitters at street level zoom.
const __imp0 = __require("sim/core/mesh.js"); const { FLOATS_PER_VERTEX } = __imp0;
const __imp1 = __require("sim/core/fade.js"); const { FADE_START, FADE_END, HAZE_MAX, fadeAt } = __imp1;
const __imp2 = __require("sim/core/palette.js"); const { FOG_COLOR } = __imp2;
const __imp3 = __require("sim/gl-util.js"); const { linkProgram, modelMatrix } = __imp3;
const __imp4 = __require("sim/points-pass.js"); const { createPointsPass } = __imp4;

const VERT = `#version 300 es
uniform mat4 u_mvp;
uniform vec3 u_light;
in vec3 a_pos;
in vec3 a_normal;
in vec3 a_color;
out vec3 v_color;
out float v_depth;
void main() {
  gl_Position = u_mvp * vec4(a_pos, 1.0);
  v_depth = gl_Position.w; // distance along the view axis: the fade in the fragment shader works on it
  // MapLibre's far plane lies only a few hundred metres ahead of a low camera. Whatever the fade leaves of an object
  // that reaches past it is squeezed onto the far plane instead of being clipped away.
  gl_Position.z = min(gl_Position.z, gl_Position.w);
  float lit = max(dot(normalize(a_normal), normalize(u_light)), 0.0);
  float sky = 0.5 + 0.5 * a_normal.z;
  v_color = a_color * (0.56 + 0.16 * sky + 0.38 * lit);
}`;

// Objects fade out before the map's far plane (see core/fade.js): the map has no ground, roads or buildings beyond it,
// and a model there would float over the sky. The fade is dithered (screen-door), not blended: it needs no sorting
// and writes depth like any opaque surface. u_reveal holds everything back after a jump until the tiles are in.
const FRAG = `#version 300 es
precision highp float;
uniform vec2 u_fade;
uniform vec3 u_fog;
uniform float u_haze;
uniform float u_reveal;
in vec3 v_color;
in float v_depth;
out vec4 outColor;
void main() {
  float vis = 1.0 - smoothstep(u_fade.x, u_fade.y, v_depth);
  float a = vis * u_reveal;
  if (a < 0.999) {
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (a <= n) discard;
  }
  vec3 c = mix(v_color, u_fog, (1.0 - vis) * u_haze);
  outColor = vec4(min(c, vec3(1.0)), 1.0);
}`;

const LIGHT = [0.35, -0.45, 0.82]; // from the south-east, high
const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const FOG = hexToRgb(FOG_COLOR);

/**
 * @param {{ maplibregl: object, id?: string, fade?: boolean }} cfg
 * @returns {{ layer: object, setDynamic, setStatics, setSparks, setReveal, setFocus, setAnchors, stats }}
 */
function createModelsLayer({ maplibregl, id = 'sim-models', fade = true }) {
  const { MercatorCoordinate } = maplibregl;
  const points = createPointsPass({ MercatorCoordinate });
  let sparks = null; // { origin, data, count, fresh }: the fireworks of the last frame
  let dusk = 0; // 0 to 1: how much the picture darkens for the show
  let program = null;
  let uMvp = null;
  let uLight = null;
  let uFade = null;
  let uFog = null;
  let uHaze = null;
  let uReveal = null;
  let reveal = 1; // 0 hides everything (after a jump, until the tiles are in), 1 shows it
  const attribs = {};
  let dynamic = null; // { origin, data, count, vao, vbo, capacity }
  const statics = new Map(); // id -> { origin, data, count, cullM, vao, vbo }
  let focus = null;
  let drawn = { meshes: 0, vertices: 0 };
  let anchors = []; // points to report in screen pixels: [{ id, lon, lat, alt }]
  let onProject = null;
  let view = null; // near and far clip distances of the last frame (for checks)
  let map = null;

  function makeVao(gl) {
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const stride = FLOATS_PER_VERTEX * 4;
    for (const [name, offset] of [['a_pos', 0], ['a_normal', 12], ['a_color', 24]]) {
      gl.enableVertexAttribArray(attribs[name]);
      gl.vertexAttribPointer(attribs[name], 3, gl.FLOAT, false, stride, offset);
    }
    gl.bindVertexArray(null);
    return { vao, vbo };
  }

  function upload(gl, mesh, usage) {
    if (!mesh.vao) Object.assign(mesh, makeVao(gl));
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data, usage);
    mesh.uploaded = true;
  }

  const matrixFor = (main, origin) => modelMatrix(MercatorCoordinate, main, origin);

  /** Screen position (CSS px) and depth of a point; null when it is behind the camera. */
  function project(main, a, canvas) {
    const c = MercatorCoordinate.fromLngLat({ lng: a.lon, lat: a.lat }, a.alt ?? 0);
    const x = main[0] * c.x + main[4] * c.y + main[8] * c.z + main[12];
    const y = main[1] * c.x + main[5] * c.y + main[9] * c.z + main[13];
    const w = main[3] * c.x + main[7] * c.y + main[11] * c.z + main[15];
    if (!(w > 0)) return null;
    return { x: (x / w * 0.5 + 0.5) * canvas.clientWidth, y: (0.5 - y / w * 0.5) * canvas.clientHeight, w };
  }

  const near = (origin) => {
    if (!focus) return true;
    const dx = (origin.lon - focus.lon) * 101000; // metres per degree at Taipei, close enough for culling
    const dy = (origin.lat - focus.lat) * 110574;
    return Math.hypot(dx, dy);
  };

  const layer = {
    id,
    type: 'custom',
    renderingMode: '3d',

    onAdd(m, gl) {
      map = m;
      program = linkProgram(gl, VERT, FRAG);
      points.init(gl);
      for (const name of ['a_pos', 'a_normal', 'a_color']) attribs[name] = gl.getAttribLocation(program, name);
      uMvp = gl.getUniformLocation(program, 'u_mvp');
      uLight = gl.getUniformLocation(program, 'u_light');
      uFade = gl.getUniformLocation(program, 'u_fade');
      uFog = gl.getUniformLocation(program, 'u_fog');
      uHaze = gl.getUniformLocation(program, 'u_haze');
      uReveal = gl.getUniformLocation(program, 'u_reveal');
    },

    render(gl, args) {
      const main = args.defaultProjectionData.mainMatrix;
      view = { nearZ: args.nearZ, farZ: args.farZ, fov: args.fov };
      gl.useProgram(program);
      gl.uniform3fv(uLight, LIGHT);
      // fade=false (URL parameter fade=0) is for comparing: it shows what the models did before the fade existed
      gl.uniform2f(uFade, fade ? args.farZ * FADE_START : 1e12, fade ? args.farZ * FADE_END : 2e12);
      gl.uniform3fv(uFog, FOG);
      gl.uniform1f(uHaze, HAZE_MAX);
      gl.uniform1f(uReveal, reveal);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.STENCIL_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      let meshes = 0;
      let vertices = 0;
      const ids = [];
      const draw = (mesh) => {
        gl.uniformMatrix4fv(uMvp, false, matrixFor(main, mesh.origin));
        gl.bindVertexArray(mesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
        meshes += 1;
        vertices += mesh.count;
      };
      for (const [id, mesh] of statics) {
        if (!mesh.count) continue;
        const d = near(mesh.origin);
        if (d !== true && d > mesh.cullM) continue;
        if (!mesh.uploaded) upload(gl, mesh, gl.STATIC_DRAW);
        draw(mesh);
        ids.push(id);
      }
      if (dynamic && dynamic.count) {
        if (dynamic.dirty) {
          upload(gl, dynamic, gl.DYNAMIC_DRAW);
          dynamic.dirty = false;
        }
        draw(dynamic);
      }
      gl.bindVertexArray(null);
      if (sparks?.count || dusk > 0.001) {
        points.draw(gl, { main, origin: sparks?.origin, data: sparks?.data, count: sparks?.count ?? 0, bearingDeg: map?.getBearing() ?? 0, reveal, fresh: sparks?.fresh, dusk });
        if (sparks) sparks.fresh = false;
      }
      drawn = { meshes, vertices, ids, sparks: points.drawn(), dusk };
      if (onProject) {
        onProject(anchors.map((a) => {
          const screen = project(main, a, gl.canvas);
          // fade: how much of the anchor is left at this distance (a label or a sign follows its model)
          return { ...a, screen: screen && { ...screen, fade: (fade ? fadeAt(screen.w, args.farZ) : 1) * reveal } };
        }));
      }
    },

    onRemove(_map, gl) {
      for (const m of [dynamic, ...statics.values()]) {
        if (m?.vao) {
          gl.deleteVertexArray(m.vao);
          gl.deleteBuffer(m.vbo);
        }
      }
      if (program) gl.deleteProgram(program);
      points.dispose(gl);
    },
  };

  return {
    layer,
    /** The mesh that changes every frame (runners). vertices must stay valid until the next call. */
    setDynamic(origin, vertices) {
      const count = vertices.length / FLOATS_PER_VERTEX;
      if (!dynamic) dynamic = { count: 0, dirty: false };
      dynamic.origin = origin;
      dynamic.data = vertices;
      dynamic.count = count;
      dynamic.dirty = true;
    },
    /**
     * The fireworks of this frame: particles of PARTICLE_FLOATS floats (see core/fireworks.js) in metres around origin.
     * The array may be reused by the caller after the next call: the layer copies it to the GPU at the next draw.
     */
    setSparks(origin, data, count) {
      if (!count) {
        if (sparks?.count) map?.triggerRepaint();
        sparks = null;
        return;
      }
      sparks = { origin, data, count, fresh: true };
    },
    /** Darken the whole picture (0 = daylight, 1 = black) under the fireworks: the sparks show against a darker sky. */
    setDusk(amount) {
      const v = Math.min(1, Math.max(0, amount));
      if (Math.abs(v - dusk) < 1e-4) return;
      dusk = v;
      map?.triggerRepaint();
    },
    /** Meshes that never change: [{ id, origin, vertices, cullM }]. Replaces the previous set. */
    setStatics(list) {
      statics.clear();
      for (const s of list) statics.set(s.id, { origin: s.origin, data: s.vertices, count: s.vertices.length / FLOATS_PER_VERTEX, cullM: s.cullM ?? 1500 });
    },
    /** 0 hides all the models (right after a jump, until the map tiles are in), 1 shows them. Repaints when it changes. */
    setReveal(value) {
      const v = Math.min(1, Math.max(0, value));
      if (v === reveal) return;
      reveal = v;
      map?.triggerRepaint();
    },
    /** Statics farther than their cullM from this point are not drawn. */
    setFocus(lon, lat) {
      focus = { lon, lat };
    },
    /** Report where anchors land on screen after every draw: callback receives [{ ...anchor, screen: { x, y, w } | null }]. */
    setAnchors(list, callback) {
      anchors = list;
      onProject = callback;
    },
    stats() {
      return { ...drawn, statics: statics.size, dynamicVertices: dynamic?.count ?? 0, view, reveal };
    },
  };
}

exports.createModelsLayer = createModelsLayer;
},
"data/course.json": function (exports, __require) {
exports.default = {"name":"2026 臺北馬拉松 全程馬拉松","raceDate":"2026-12-20","startClock":"06:30","weatherWindow":["06:00","10:00"],"distanceKm":42.195,"source":"research/02-course.md 第 2.2、3.2、3.3、4.3、5.2、6 節。0~38.6 km 由 2021 跑者軌跡推算（誤差約 ±0.1 km），38.6 km 後用幾何計算。補給站是 2026 官方供應表和路線圖（使用者在 2026-12-15 提供）","headingConvention":"行進方向的羅盤方位角，0 = 北，90 = 東","flagLabels":{"crowded":"擁擠","turn":"轉彎","sharpTurn":"急彎","uturn":"折返","climb":"上坡","descent":"下坡","exposed":"無遮蔽","narrow":"路窄","gpsPoor":"GPS 可能不準","halfMarathon":"與半馬同路"},"gradesNote":"坡度只採用第 3.2 節列出的主要上下坡，其他路段視為 0%。官方標高圖的小起伏（例如 10 km 的小凸起、28.1 km 水門短下坡）沒有放進模型","grades":[{"fromKm":0,"toKm":13.6,"gradePct":0,"riseM":0,"name":"平路"},{"fromKm":13.6,"toKm":14,"gradePct":2.5,"riseM":10,"name":"中山橋上橋"},{"fromKm":14,"toKm":15,"gradePct":-0.8,"riseM":-8,"name":"中山橋下橋到北安路"},{"fromKm":15,"toKm":20.4,"gradePct":0,"riseM":0,"name":"平路"},{"fromKm":20.4,"toKm":20.7,"gradePct":4,"riseM":12,"name":"環東匝道第一段"},{"fromKm":20.7,"toKm":21.4,"gradePct":0.571,"riseM":4,"name":"匝道後段"},{"fromKm":21.4,"toKm":22.6,"gradePct":-0.25,"riseM":-3,"name":"環東第一平台"},{"fromKm":22.6,"toKm":23.1,"gradePct":3,"riseM":15,"name":"環東第二段上坡（升到最高層）"},{"fromKm":23.1,"toKm":26,"gradePct":-0.19,"riseM":-5.5,"name":"環東高架平台"},{"fromKm":26,"toKm":26.5,"gradePct":-3.6,"riseM":-18,"name":"經貿一路匝道下坡"},{"fromKm":26.5,"toKm":42.195,"gradePct":0,"riseM":0,"name":"平路"}],"segments":[{"fromKm":0,"toKm":1.37,"road":"仁愛路四段","headingDeg":272,"gradePct":0,"notes":"起跑後直線。快車道加公車專用道，有貓眼石。人多，不要推擠","flags":["crowded","gpsPoor"]},{"fromKm":1.37,"toKm":1.45,"road":"仁愛敦南圓環","headingDeg":272,"gradePct":0,"notes":"繞圓環，小 S 彎","flags":["turn","crowded"]},{"fromKm":1.45,"toKm":4.5,"road":"仁愛路四段到一段","headingDeg":272,"gradePct":0,"notes":"林蔭大道，有樹蔭。2.5 km 穿過建國高架下方","flags":[]},{"fromKm":4.5,"toKm":4.56,"road":"景福門圓環（中山南路，逆向）","headingDeg":180,"gradePct":0,"notes":"左轉。第 1 次經過景福門","flags":["turn"]},{"fromKm":4.56,"toKm":5.29,"road":"信義路一段","headingDeg":120,"gradePct":0,"notes":"左轉進信義路。5 km 第 1 個水站，很擠","flags":["turn","crowded"]},{"fromKm":5.29,"toKm":5.63,"road":"杭州南路（逆向）","headingDeg":209,"gradePct":0,"notes":"右轉。全馬右轉愛國東路，半馬直行","flags":["turn"]},{"fromKm":5.63,"toKm":6.28,"road":"愛國東路","headingDeg":293,"gradePct":0,"notes":"右轉。中正紀念堂南側","flags":["turn"]},{"fromKm":6.28,"toKm":7.27,"road":"愛國西路","headingDeg":286,"gradePct":0,"notes":"直行過南門","flags":[]},{"fromKm":7.27,"toKm":8.39,"road":"中華路一段","headingDeg":14,"gradePct":0,"notes":"右轉。7.5 km 海綿站加廁所","flags":["turn"]},{"fromKm":8.39,"toKm":8.78,"road":"忠孝西路一段","headingDeg":90,"gradePct":0,"notes":"北門前右轉。臺北車站前，高樓多，GPS 可能飄","flags":["turn","gpsPoor"]},{"fromKm":8.78,"toKm":9.58,"road":"重慶南路一段","headingDeg":180,"gradePct":0,"notes":"右轉，往總統府","flags":["turn","gpsPoor"]},{"fromKm":9.58,"toKm":10.02,"road":"凱達格蘭大道（逆向）","headingDeg":101,"gradePct":0,"notes":"總統府前左轉。10 km 水站、醫護、廁所","flags":["turn"]},{"fromKm":10.02,"toKm":10.77,"road":"中山南路（逆向）","headingDeg":16,"gradePct":0,"notes":"景福門左轉。半馬從這裡併入，快的半馬跑者會從後面超車","flags":["turn","halfMarathon"]},{"fromKm":10.77,"toKm":11.56,"road":"中山北路一段","headingDeg":22,"gradePct":0,"notes":"11.06 km 穿過市民大道高架下","flags":["halfMarathon"]},{"fromKm":11.56,"toKm":12.85,"road":"中山北路二段","headingDeg":358,"gradePct":0,"notes":"12.5 km 海綿站。楓香林蔭","flags":["halfMarathon"]},{"fromKm":12.85,"toKm":13.9,"road":"中山北路三段","headingDeg":10,"gradePct":0.71,"notes":"13.6 km 起開始上橋。橋前有醫護站加廁所","flags":["halfMarathon"]},{"fromKm":13.9,"toKm":14.11,"road":"中山橋","headingDeg":47,"gradePct":0.77,"notes":"第一個明顯坡，橋頂約 14.0 km。橋北端有多層高架，GPS 可能短暫失準","flags":["climb","halfMarathon","gpsPoor"]},{"fromKm":14.11,"toKm":14.46,"road":"中山北路四段（快車道內側兩線）","headingDeg":32,"gradePct":-0.8,"notes":"下坡，右彎。全馬走快車道內側兩線","flags":["descent","turn","halfMarathon"]},{"fromKm":14.46,"toKm":15.7,"road":"北安路","headingDeg":83,"gradePct":-0.35,"notes":"右轉，緩下後平。15 km 水站加廁所","flags":["descent","turn","halfMarathon"]},{"fromKm":15.7,"toKm":16.87,"road":"明水路（逆向）","headingDeg":92,"gradePct":0,"notes":"16.2 km 穿過大直橋下","flags":["halfMarathon"]},{"fromKm":16.87,"toKm":18.3,"road":"樂群一路（逆向）","headingDeg":94,"gradePct":0,"notes":"17.5 km 醫護、海綿、廁所","flags":["halfMarathon"]},{"fromKm":18.3,"toKm":18.68,"road":"樂群一路東段","headingDeg":71,"gradePct":0,"notes":"微左，接堤頂大道","flags":["halfMarathon"]},{"fromKm":18.68,"toKm":19.2,"road":"堤頂大道二段","headingDeg":129,"gradePct":0,"notes":"大右彎，河堤內側道路","flags":["turn","halfMarathon"]},{"fromKm":19.2,"toKm":20.4,"road":"堤頂大道一段","headingDeg":179,"gradePct":0,"notes":"20 km 水站加廁所。半馬往南上麥帥一橋，全馬上環東匝道","flags":["halfMarathon"]},{"fromKm":20.4,"toKm":21.2,"road":"環東匝道（逆向）","headingDeg":170,"gradePct":1.86,"notes":"上坡。20.4~20.7 km 爬升約 12 m，之後緩上到 21.4 km","flags":["climb","exposed"]},{"fromKm":21.2,"toKm":21.55,"road":"匝道彎段","headingDeg":127,"gradePct":0.22,"notes":"第 3 層高架，大左彎。路面可能橫向傾斜","flags":["turn","exposed","gpsPoor"]},{"fromKm":21.55,"toKm":21.84,"road":"匝道併入環東","headingDeg":66,"gradePct":-0.25,"notes":"左彎，近平，微下","flags":["turn","exposed","gpsPoor"]},{"fromKm":21.84,"toKm":23,"road":"環東大道（逆向）","headingDeg":59,"gradePct":0.87,"notes":"22.5 km 海綿站加廁所。22.6~23.1 km 第二段上坡。冬季東北季風時是正逆風，沒有遮蔽","flags":["climb","exposed"]},{"fromKm":23,"toKm":23.5,"road":"環東大道","headingDeg":113,"gradePct":0.45,"notes":"右彎。全程最高點約 23.1~23.5 km","flags":["turn","exposed"]},{"fromKm":23.5,"toKm":24.9,"road":"環東大道","headingDeg":92,"gradePct":-0.19,"notes":"高架平台，微下","flags":["exposed"]},{"fromKm":24.9,"toKm":25.7,"road":"環東大道","headingDeg":54,"gradePct":-0.19,"notes":"左彎，微下。25 km 醫護、水站、廁所","flags":["turn","exposed"]},{"fromKm":25.7,"toKm":25.98,"road":"環東大道","headingDeg":90,"gradePct":-0.19,"notes":"右彎，微下","flags":["turn","exposed"]},{"fromKm":25.98,"toKm":26.55,"road":"經貿一路匝道（逆向）","headingDeg":139,"gradePct":-3.16,"notes":"下坡。26.0~26.5 km 下降約 18 m","flags":["descent","turn"]},{"fromKm":26.55,"toKm":26.8,"road":"經貿一路（逆向）","headingDeg":151,"gradePct":0,"notes":"大樓間，風小。26.8 km 全馬折返點","flags":["uturn"]},{"fromKm":26.8,"toKm":27.61,"road":"經貿一路（順向）","headingDeg":329,"gradePct":0,"notes":"與下匝道的跑者對向。27.5 km 海綿站加廁所","flags":["uturn"]},{"fromKm":27.61,"toKm":27.75,"road":"港東街","headingDeg":111,"gradePct":0,"notes":"右轉，急彎，會減速","flags":["sharpTurn","gpsPoor"]},{"fromKm":27.75,"toKm":28.17,"road":"港東街","headingDeg":137,"gradePct":0,"notes":"在環東高架正下方","flags":["gpsPoor"]},{"fromKm":28.17,"toKm":29,"road":"南湖左岸河濱","headingDeg":308,"gradePct":0,"notes":"基1號水門短下坡加急彎窄口，進河濱。車道窄、彎多","flags":["sharpTurn","narrow","gpsPoor"]},{"fromKm":29,"toKm":29.6,"road":"南湖左岸河濱","headingDeg":236,"gradePct":0,"notes":"左彎。29.3 km 穿過南湖大橋下","flags":["turn","narrow","gpsPoor"]},{"fromKm":29.6,"toKm":31.2,"road":"南湖左岸河濱","headingDeg":263,"gradePct":0,"notes":"30 km 水站加廁所。在環東高架下方，GPS 可能飄，可擋雨","flags":["narrow","gpsPoor"]},{"fromKm":31.2,"toKm":32.2,"road":"成美左岸河濱","headingDeg":237,"gradePct":0,"notes":"左彎。31.5 km 穿過成功橋下","flags":["turn","narrow"]},{"fromKm":32.2,"toKm":33.5,"road":"成美左岸河濱","headingDeg":253,"gradePct":0,"notes":"32.5 km 海綿站加廁所。33.3 km 彩虹橋","flags":["narrow"]},{"fromKm":33.5,"toKm":33.9,"road":"河道大彎","headingDeg":315,"gradePct":0,"notes":"右彎約 90°，由往西轉往北","flags":["turn","narrow"]},{"fromKm":33.9,"toKm":35.3,"road":"觀山河濱","headingDeg":348,"gradePct":0,"notes":"35 km 水站加廁所。35.3 km 穿過民權大橋下","flags":["narrow"]},{"fromKm":35.3,"toKm":36,"road":"觀山河濱","headingDeg":21,"gradePct":0,"notes":"微右","flags":["narrow"]},{"fromKm":36,"toKm":36.5,"road":"觀山河濱","headingDeg":349,"gradePct":0,"notes":"36.15 km 穿過國道 1 號下","flags":["narrow"]},{"fromKm":36.5,"toKm":36.75,"road":"河道彎","headingDeg":279,"gradePct":0,"notes":"左彎約 90°，進迎風河濱公園","flags":["turn","narrow"]},{"fromKm":36.75,"toKm":37.3,"road":"迎風河濱公園","headingDeg":236,"gradePct":0,"notes":"約 37.3 km 迎風折返點，180° 掉頭","flags":["uturn","narrow"]},{"fromKm":37.3,"toKm":37.9,"road":"迎風河濱公園（回程）","headingDeg":95,"gradePct":0,"notes":"37.5 km 海綿站加廁所","flags":["uturn","narrow"]},{"fromKm":37.9,"toKm":38.61,"road":"觀山河濱（回程）","headingDeg":180,"gradePct":0,"notes":"右彎約 90°，再穿過國道 1 號下","flags":["turn","narrow"]},{"fromKm":38.61,"toKm":40.15,"road":"塔悠路","headingDeg":175,"gradePct":0,"notes":"出基6號水門，右轉再馬上左轉，短上坡。40 km 水站、醫護、廁所","flags":["sharpTurn"]},{"fromKm":40.15,"toKm":41.96,"road":"南京東路五段到四段（逆向）","headingDeg":270,"gradePct":0,"notes":"右轉。半馬人潮在此並行，以分隔島分開。最後直線約 1.8 km","flags":["turn","halfMarathon"]},{"fromKm":41.96,"toKm":42.195,"road":"臺北田徑場","headingDeg":180,"gradePct":0,"notes":"左轉進場，上跑道到終點","flags":["turn"]}],"elevation":[{"km":0,"m":36},{"km":1,"m":35},{"km":2,"m":35},{"km":3,"m":33},{"km":5,"m":34.5},{"km":6,"m":37},{"km":8,"m":34},{"km":10,"m":41},{"km":12,"m":35},{"km":13,"m":36},{"km":14,"m":45.5},{"km":15,"m":39},{"km":16,"m":37.5},{"km":18,"m":40},{"km":20,"m":41.5},{"km":21,"m":54},{"km":22,"m":54},{"km":23.5,"m":68},{"km":24,"m":65},{"km":25,"m":65},{"km":26,"m":61},{"km":26.5,"m":42},{"km":28,"m":44},{"km":30,"m":42.5},{"km":31,"m":44},{"km":33,"m":41},{"km":35,"m":41},{"km":37,"m":39},{"km":39,"m":42},{"km":40,"m":42},{"km":42.195,"m":42}],"elevationNote":"2025 官方標高圖讀值，誤差 ±1 m。絕對高度偏高，只用相對值","aidStations":[{"km":5,"place":"中正紀念堂東北側（信義路一段附近）","water":true,"sports":true,"sponge":false,"gel":false,"salt":false,"food":[],"toilet":false,"medical":false},{"km":7.5,"place":"中華路一段（西門附近）","water":true,"sports":true,"sponge":true,"gel":false,"salt":false,"food":[],"toilet":true,"medical":false},{"km":10,"place":"凱達格蘭大道／景福門","water":true,"sports":true,"sponge":false,"gel":false,"salt":false,"food":["香蕉","小番茄","巧克力餅乾","捲心酥","花生巧克力牛軋糖","蘇打餅","梅乾","仙楂餅"],"toilet":true,"medical":true},{"km":12.5,"place":"中山北路二段","water":true,"sports":true,"sponge":true,"gel":false,"salt":false,"food":["香蕉","小番茄","花生巧克力牛軋糖","蘇打餅","梅乾","仙楂餅","郭元益造型餅乾"],"toilet":false,"medical":false},{"km":15,"place":"北安路（忠烈祠前）","water":true,"sports":true,"sponge":false,"gel":false,"salt":true,"food":["香蕉","小番茄","巧克力餅乾","方塊酥","花生巧克力牛軋糖","蘇打餅","梅乾","仙楂餅"],"toilet":true,"medical":false},{"km":17.5,"place":"樂群一路","water":true,"sports":true,"sponge":true,"gel":false,"salt":false,"food":[],"toilet":true,"medical":true},{"km":20,"place":"堤頂大道一段","water":true,"sports":true,"sponge":false,"gel":true,"salt":true,"food":["香蕉","小番茄","巧克力餅乾","方塊酥","捲心酥","花生巧克力牛軋糖","蘇打餅","煎餅","梅乾","仙楂餅"],"toilet":true,"medical":false},{"km":22.5,"place":"環東大道（高架上）","water":true,"sports":true,"sponge":true,"gel":false,"salt":false,"food":[],"toilet":true,"medical":false},{"km":25,"place":"環東大道（高架上）","water":true,"sports":true,"sponge":false,"gel":false,"salt":true,"food":["香蕉","小番茄","巧克力餅乾","方塊酥","捲心酥","花生巧克力牛軋糖","蘇打餅","煎餅","梅乾","仙楂餅"],"toilet":true,"medical":true},{"km":27.5,"place":"經貿一路回程／港東街","water":true,"sports":true,"sponge":true,"gel":false,"salt":false,"food":[],"toilet":true,"medical":false},{"km":30,"place":"南湖左岸河濱","water":true,"sports":true,"sponge":false,"gel":true,"salt":true,"food":["香蕉","小番茄","巧克力餅乾","方塊酥","捲心酥","花生巧克力牛軋糖","蘇打餅","煎餅","梅乾","仙楂餅"],"toilet":true,"medical":false},{"km":32.5,"place":"成美左岸河濱（彩虹橋東側）","water":true,"sports":true,"sponge":true,"gel":false,"salt":false,"food":[],"toilet":true,"medical":false},{"km":35,"place":"觀山河濱","water":true,"sports":true,"sponge":false,"gel":false,"salt":true,"food":["香蕉","小番茄","巧克力餅乾","方塊酥","捲心酥","花生巧克力牛軋糖","蘇打餅","煎餅","梅乾","仙楂餅"],"toilet":true,"medical":true},{"km":37.5,"place":"迎風狗運動公園（折返後）","water":true,"sports":true,"sponge":true,"gel":false,"salt":false,"food":[],"toilet":true,"medical":false},{"km":40,"place":"塔悠路，南京東路口前","water":true,"sports":true,"sponge":false,"gel":false,"salt":true,"food":["香蕉","小番茄","巧克力餅乾","捲心酥","蘇打餅","煎餅","梅乾","仙楂餅"],"toilet":true,"medical":false}],"aidStationsNote":"2026 官方「全/半程馬拉松組食物飲水供應表」與 2026 官方路線圖（docs/official/）。由圖示判讀，信心：中高。大會能量膠（Betery 能量果膠）只在 20、30 km（2025 年是 20、25、30 km）。鹽糖品牌是淨極勁。大會鼓勵跑者自備水杯。路線圖另外標出不在水站的醫護站：起點、中山橋前、環東過基隆河處、終點。35 km 水站旁的醫護圖示算在 35 km 站。補給站位置以現場實際擺設為準。","cutoffs":[{"no":1,"place":"凱達格蘭大道-中山南路（景福門圓環）","km":10,"clock":"08:03","fromGunSec":5580},{"no":2,"place":"中山北路-中山橋尾","km":14.1,"clock":"08:34","fromGunSec":7440},{"no":3,"place":"堤頂大道-環東堤頂出口","km":20.4,"clock":"09:24","fromGunSec":10440},{"no":4,"place":"全馬折返點","km":26.8,"clock":"10:14","fromGunSec":13440},{"no":5,"place":"基6號塔悠疏散門","km":38.6,"clock":"11:46","fromGunSec":18960},{"no":6,"place":"塔悠路（南京東路五段路口）","km":40,"clock":"11:57","fromGunSec":19620},{"no":7,"place":"臺北田徑場（終點）","km":42.195,"clock":"12:15","fromGunSec":20700}],"sections":[{"id":"city","name":"起跑與古城","fromKm":0,"toKm":10},{"id":"north","name":"中山北路到堤頂大道","fromKm":10,"toKm":20.4},{"id":"viaduct","name":"環東","fromKm":20.4,"toKm":26.5},{"id":"river","name":"折返與河濱","fromKm":26.5,"toKm":38.6},{"id":"finish","name":"塔悠路到終點","fromKm":38.6,"toKm":42.195}],"bottlenecks":[{"fromKm":0,"toKm":2,"issue":"人多。不要推擠。仁愛路有貓眼石","years":"2020–2025","confidence":"高"},{"fromKm":5,"toKm":5,"issue":"第一個水站幾乎一定壅擠","years":"2024、2025","confidence":"中"},{"fromKm":10,"toKm":20.4,"issue":"全馬與半馬共用路線。快的半馬跑者會從後面超車","years":"2025","confidence":"高"},{"fromKm":14.1,"toKm":15.7,"issue":"中山橋尾到北安路分流：全馬走快車道內側兩線，半馬走機慢車道","years":"2025、2026","confidence":"高"},{"fromKm":20.4,"toKm":25.98,"issue":"環東部分路面橫向傾斜。內側較平，但有貓眼石","years":"2023","confidence":"低"},{"fromKm":27.6,"toKm":28.17,"issue":"港東街急轉、基1 水門入口。急彎加窄口","years":null,"confidence":"低"},{"fromKm":28.2,"toKm":38.6,"issue":"河濱自行車道彎多、路窄，小心推擠","years":"2020、2023","confidence":"中"},{"fromKm":37.3,"toKm":37.3,"issue":"迎風折返點，180° 掉頭","years":"2025","confidence":"中"},{"fromKm":38.61,"toKm":38.61,"issue":"基6 水門出口：右轉再左轉","years":null,"confidence":"低"},{"fromKm":40,"toKm":40.15,"issue":"全馬與半馬匯集。工作人員會分流，但要小心相撞","years":"2020","confidence":"中"}],"keySectionId":"viaduct","band":{"marks":[{"km":20.4,"tag":"環東起"},{"km":26.5,"tag":"環東終"}],"shade":{"fromKm":20.4,"toKm":26.5,"label":"環東"},"minimalKms":[10,21.0975,30,40,42.195]}};
},
"data/params.json": function (exports, __require) {
exports.default = {"confidenceLevels":{"高":"多個大樣本或原始數據直接支持","中":"單一研究或需要換算","低":"推導、經驗取值或證據互相矛盾"},"pacing":{"watchFactor":{"value":1.008,"source":"docs/design.md 第 6 節；research/02-course.md 第 8.4 節（手錶通常顯示 42.5~42.6 km）","confidence":"中","note":"手錶配速 = 公里牌配速 ÷ 1.008"},"startFirstKmFactor":{"value":1.03,"source":"docs/plan.md 演算法第 2 點；research/02-course.md 第 4.3 節（0~2 km 人多）","confidence":"低","note":"第 1 公里的擁擠成本。經驗取值"},"startFirst5kFactor":{"value":1.01,"source":"research/01-pacing-science.md 表 B：0~5 km 目標配速 +0% 到 +2%（Smyth 2018、Dong 2026、Deaner 2019）","confidence":"中","note":"0~5 km 比均衡配速慢 1%。確切值是取值"},"speedCapPct":{"value":2,"source":"research/01-pacing-science.md 表 B：任一公里不快於目標配速 2%","confidence":"低","note":"我的取值"},"secondHalfSlowPct":{"value":1,"range":[0,3],"source":"research/01-pacing-science.md 表 B：計畫的前後半差 0%~3%（Deaner 2015 同組平均 7.6%）","confidence":"中","note":"預設後半慢 1%。模型調整線性疲勞的斜率，讓計畫的實際前後半差（含坡度、起跑和風）等於這個值"},"fatigueSlopeBound":{"value":0.1,"source":"實作取值","confidence":"低","note":"線性疲勞係數 1 + a ×（距離比例 − 0.5）的 |a| 上限。0.1 表示終點比起點慢最多約 10%。強風造成前後半差無法吻合時，用上限並顯示警告"},"goalStepPct":{"value":2,"source":"research/01-pacing-science.md 表 A：三檔目標間距 1.5%~2%","confidence":"低","note":"B 比 A 慢 2%，C 比 A 慢 4%"},"goalCheckpointsKm":{"value":[10,21.0975,25,30,35],"source":"docs/plan.md；research/01-pacing-science.md 表 C（25 km、30 km 檢查點，Smyth 2022、Billat 2020）","confidence":"中"},"targetRangeSec":{"value":[10800,20700],"source":"目標時間範圍 3:00~5:45。上限是終點關門時間：鳴槍後 5 小時 45 分（12:15，2026 秩序冊）","confidence":"高","note":"模型的適用範圍，不是生理數據"},"cutoffWarnSec":{"value":600,"source":"實作取值","confidence":"低","note":"計畫的大會時間離任一關門時間少於這個秒數時，顯示警告"},"defaultTargetSec":{"value":12450,"source":"docs/design.md 第 6 節：預設目標 3:27:30","confidence":"高","note":"輸入欄的預設值"},"defaultStartDelaySec":{"value":60,"source":"docs/design.md 第 6 節：起跑延遲預設 60 秒","confidence":"中","note":"輸入欄的預設值。用來換算大會時間"}},"grade":{"minettiCoefficients":{"value":[155.4,-30.4,-43.3,46.3,19.5,3.6],"source":"research/01-pacing-science.md 表 D：Minetti 2002，Cr(i) = 155.4i⁵ − 30.4i⁴ − 43.3i³ + 46.3i² + 19.5i + 3.6（J/kg/m）","confidence":"中","note":"係數由 i⁵ 到常數項。公式經二手來源確認"},"downhillBenefitFactor":{"value":0.5,"source":"research/01-pacing-science.md 表 D：下坡效益取 Minetti 值的 0.5~0.6（Strava、Townshend 2010）","confidence":"低","note":"折扣是經驗取值"},"maxAbsGradePct":{"value":6,"source":"research/01-pacing-science.md 表 D：只用於 ±6% 以內的路跑坡度","confidence":"低"}},"wind":{"thresholdMs":{"value":4,"source":"research/01-pacing-science.md 表 F：風速低於 4 m/s 不調整（Yamashita 2024）","confidence":"中"},"dragShare":{"value":0.011,"source":"research/01-pacing-science.md 表 F：無風時空氣阻力占比約 0.9%（範圍 0.9%~3%，Davies 1980、da Silva 2022）；逆風成本 = 占比 ×（(v+w)² − v²）/ v²","confidence":"低","note":"調校值 1.1%，在研究範圍 0.9%~3% 的下緣。選法：取讓 3:10~3:40 的正逆風 5 m/s 都至少慢 5% 的最小值（3:10 慢 5.0%、3:27:30 慢 5.6%、3:40 慢 6.1%），符合表 F「慢約 5%」和設計文件「效果要保守」。驗收檢查（風 5 m/s、風向 45°，21~26 km 比平均慢 5~13 秒/km，來自約 80 篇賽記）的結果：3:10 慢 8.8 秒，3:40 慢 10.7 秒，在範圍中間。占比 0.9%~3% 時這個檢查都通過（8.4~12 秒），所以賽記不能再縮小範圍。坡度本身讓這 6 公里慢約 6 秒/km"},"tailwindBenefitFactor":{"value":0.5,"source":"research/01-pacing-science.md 表 F：順風效益取逆風成本的 0.5 倍以下","confidence":"低","note":"順風時用同一公式算出的節省量乘 0.5。風速超過跑速時相對風速以 0 計"},"draftingShare":{"value":[0.5,0.7],"source":"research/01-pacing-science.md 表 F：跟跑擋掉的阻力比例（Schickhofer 2021、da Silva 2022）","confidence":"中","note":"只供說明，模型沒有使用"}},"temperature":{"optimumC":{"value":6,"source":"research/01-pacing-science.md 表 E：3:30 級男性最佳氣溫（El Helou 2012 表 S3）","confidence":"中"},"lossCoefficient":{"value":0.035,"source":"research/01-pacing-science.md 表 E：速度損失 % ≈ 0.035 ×（T − 6）²，T 為 6~26°C（由 El Helou 2012 表 S3 擬合）","confidence":"中","note":"T 超出 6~26°C 時夾到範圍內"},"validRangeC":{"value":[6,26],"source":"research/01-pacing-science.md 表 E","confidence":"中"},"baselineTempC":{"value":15,"source":"docs/design.md 第 6 節與第 12 節：使用者建立能力時的比賽氣溫，臺北 12 月常見值","confidence":"低","note":"使用者可以修改"},"relativeAdjustment":{"value":"（1 − 損失(基準)）/（1 − 損失(比賽)）","source":"research/01-pacing-science.md 表 E","confidence":"低","note":"推導值。只提醒，不改目標時間"}},"prediction":{"riegelK":{"value":1.06,"source":"research/01-pacing-science.md 第 8 節：Riegel 40~70 歲休閒跑者 1.05~1.06，Runner's World 計算器用 1.06","confidence":"高","note":"預測全馬平均偏快約 10 分鐘（Vickers 2016）。只作對照"},"vickersRiegelK":{"value":1.07,"source":"research/01-pacing-science.md 第 8 節：Vickers 2016 Model 1 內的 Riegel 指數","confidence":"高"},"vickersIntercept":{"value":0.16018617,"source":"research/01-pacing-science.md 表 A：Vickers & Vertosick 2016 補充資料","confidence":"高"},"vickersRiegelCoef":{"value":0.83076202,"source":"research/01-pacing-science.md 表 A","confidence":"高"},"vickersMileageCoef":{"value":0.06423826,"source":"research/01-pacing-science.md 表 A：乘以（週跑量英里 / 10）","confidence":"高"},"kmPerMile":{"value":1.609344,"source":"定義值","confidence":"高"},"reference":{"value":{"distanceM":21097.5,"param":"half","label":"半馬成績","minSec":3600,"maxSec":12600,"vickers":true},"source":"Vickers & Vertosick 2016 Model 1 用半馬成績和週跑量預測全馬","confidence":"高","note":"目標檢查用的參考成績"}},"fueling":{"carbPerHour":{"value":55,"range":[50,60],"source":"research/05-fueling-contingency.md 可參數化的補給規則 1：試過能量膠的跑者 50~60 g/h（Jeukendrup 2014）；docs/design.md 第 7 節使用者決定","confidence":"高","note":"目標算的是能量膠加運動飲料的碳水。輸入欄留空時，低於範圍下限 50 g/h 才加膠。有填自己的數值，就用那個值。使用者訓練時約 38 g/h。腸胃不適時退回訓練時的吃法"},"gelCarbG":{"value":22,"source":"research/05-fueling-contingency.md 可參數化的補給規則（gel_g 預設 22）","confidence":"中","note":"依實際產品修改"},"gelWindowKm":{"value":[5,37.5],"source":"docs/design.md 第 7 節：5 km 起每 2.5 km 一站，最後一包不晚於 37.5 km","confidence":"中","note":"固定節奏從第一個值開始。只有碳水不夠時才在其他水站加膠，加膠最晚到 37.5 km"},"gelEveryKm":{"value":5,"source":"research/05-fueling-contingency.md 3:30 跑者的實際排程：5、10、15…35 km 各 1 包","confidence":"中"},"sportsDrinkCarbPerStationG":{"value":6,"range":[5,9],"source":"research/05-fueling-contingency.md 運動飲料怎麼算：等滲運動飲料 5～7 g/100 ml，紙杯實際喝到約 80～150 ml","confidence":"低","note":"沒吃膠的水站喝運動飲料。紙杯的實際入口量是估計值"},"fluidMlPerHour":{"value":[400,600],"source":"research/05-fueling-contingency.md 可參數化的補給規則 4（體重 70 kg、出汗率 1.0 L/h 的例子）","confidence":"中","note":"硬規則：不可多於出汗量。賽後體重不可高於賽前"},"sodiumMgPerHour":{"value":[300,600],"source":"research/05-fueling-contingency.md 可參數化的補給規則 6","confidence":"中","note":"含膠與運動飲料。汗很鹹時用上限"},"caffeineMgPerKg":{"value":3,"range":[2,6],"source":"research/05-fueling-contingency.md 可參數化的補給規則 5","confidence":"高","note":"沒有試過就不要在比賽日使用"},"caffeineMaxMg":{"value":400,"source":"research/05-fueling-contingency.md 可參數化的補給規則 5","confidence":"高"},"caffeinePreRaceMgPerKg":{"value":2,"source":"research/05-fueling-contingency.md 可參數化的補給規則 5：賽前量上限 2 mg/kg，起跑前 45~60 分鐘","confidence":"中","note":"規則原文是取平常早上咖啡因量和 2 mg/kg 的較小值。沒有平常量的輸入，所以用上限"},"carbLoadGPerKgPerDay":{"value":[10,12],"source":"research/05-fueling-contingency.md 可參數化的補給規則 7：賽前 36~48 小時，可接受下限 8 g/kg","confidence":"高"},"breakfastGPerKg":{"value":[1.5,2.5],"source":"research/05-fueling-contingency.md 可參數化的補給規則 7：起跑前 3 小時吃 1.5~2.5 g/kg","confidence":"高"},"preRaceFluidMlPerKg":{"value":[5,10],"source":"research/05-fueling-contingency.md 可參數化的補給規則 7：起跑前 2~4 小時","confidence":"高"},"gelWithWater":{"value":true,"source":"research/05-fueling-contingency.md 第 1.6 節；docs/design.md 第 7 節","confidence":"中","note":"能量膠配水，不配運動飲料"}}};
},
"data/weather.json": function (exports, __require) {
exports.default = {"fetched_at":"2026-12-17T15:54:58+08:00","race_date":"2026-12-20","race_start_local":"06:30","timezone":"Asia/Taipei","source":"open-meteo forecast API (best_match), requested 25.04N 121.56E, grid 25.06N 121.52E elev 10 m; https://api.open-meteo.com/v1/forecast","units":{"temp_c":"degC","rh":"%","dew_point_c":"degC","wind_kmh":"km/h at 10 m","wind_dir_deg":"degrees, direction wind blows FROM","gust_kmh":"km/h","precip_prob":"%","precip_mm":"mm in preceding hour","cloud":"%"},"hourly":[{"time":"05:00","temp_c":15.3,"rh":98,"dew_point_c":15,"apparent_c":15.8,"wind_kmh":7.7,"wind_dir_deg":216,"wind_dir_compass":"SW","gust_kmh":17.6,"precip_prob":100,"precip_mm":0.4,"cloud":100},{"time":"06:00","temp_c":15.3,"rh":99,"dew_point_c":15.2,"apparent_c":16.1,"wind_kmh":6.1,"wind_dir_deg":220,"wind_dir_compass":"SW","gust_kmh":19.1,"precip_prob":100,"precip_mm":0.5,"cloud":100},{"time":"07:00","temp_c":15.2,"rh":94,"dew_point_c":14.3,"apparent_c":15.5,"wind_kmh":7.1,"wind_dir_deg":300,"wind_dir_compass":"WNW","gust_kmh":15.1,"precip_prob":100,"precip_mm":0.4,"cloud":100},{"time":"08:00","temp_c":14.9,"rh":90,"dew_point_c":13.3,"apparent_c":14.8,"wind_kmh":7.8,"wind_dir_deg":323,"wind_dir_compass":"NW","gust_kmh":16.6,"precip_prob":100,"precip_mm":0.3,"cloud":99},{"time":"09:00","temp_c":14.6,"rh":90,"dew_point_c":12.9,"apparent_c":14.5,"wind_kmh":6.8,"wind_dir_deg":302,"wind_dir_compass":"WNW","gust_kmh":16.9,"precip_prob":98,"precip_mm":0.3,"cloud":100},{"time":"10:00","temp_c":14.5,"rh":87,"dew_point_c":12.3,"apparent_c":13.8,"wind_kmh":9.3,"wind_dir_deg":333,"wind_dir_compass":"NNW","gust_kmh":22.7,"precip_prob":96,"precip_mm":0.3,"cloud":100},{"time":"11:00","temp_c":14.6,"rh":84,"dew_point_c":11.9,"apparent_c":13.9,"wind_kmh":8.3,"wind_dir_deg":333,"wind_dir_compass":"NNW","gust_kmh":22.7,"precip_prob":92,"precip_mm":0.2,"cloud":100}],"models":{"ecmwf_ifs025":[{"time":"05:00","temp_c":16.9,"rh":95,"dew_point_c":16.1,"wind_kmh":3.1,"wind_dir_deg":234,"gust_kmh":17.3,"precip_mm":0.33,"cloud":100},{"time":"06:00","temp_c":16.6,"rh":95,"dew_point_c":15.8,"wind_kmh":1.6,"wind_dir_deg":297,"gust_kmh":16.6,"precip_mm":1.4,"cloud":100},{"time":"07:00","temp_c":16.2,"rh":95,"dew_point_c":15.4,"wind_kmh":4.3,"wind_dir_deg":355,"gust_kmh":17.6,"precip_mm":1.4,"cloud":100},{"time":"08:00","temp_c":15.9,"rh":94,"dew_point_c":14.9,"wind_kmh":6.8,"wind_dir_deg":3,"gust_kmh":18.7,"precip_mm":1.4,"cloud":100},{"time":"09:00","temp_c":15.7,"rh":94,"dew_point_c":14.7,"wind_kmh":6.5,"wind_dir_deg":357,"gust_kmh":19.4,"precip_mm":3.73,"cloud":100},{"time":"10:00","temp_c":15.5,"rh":93,"dew_point_c":14.4,"wind_kmh":4.9,"wind_dir_deg":343,"gust_kmh":19.8,"precip_mm":3.73,"cloud":100},{"time":"11:00","temp_c":15.5,"rh":91,"dew_point_c":14,"wind_kmh":4,"wind_dir_deg":333,"gust_kmh":20.9,"precip_mm":3.73,"cloud":100}],"gfs_seamless":[{"time":"05:00","temp_c":16,"rh":87,"dew_point_c":13.8,"wind_kmh":5.9,"wind_dir_deg":14,"gust_kmh":16.2,"precip_mm":1,"cloud":100},{"time":"06:00","temp_c":15.8,"rh":87,"dew_point_c":13.6,"wind_kmh":6.5,"wind_dir_deg":19,"gust_kmh":15.8,"precip_mm":0.6,"cloud":100},{"time":"07:00","temp_c":15.8,"rh":88,"dew_point_c":13.8,"wind_kmh":7.1,"wind_dir_deg":24,"gust_kmh":15.5,"precip_mm":0.6,"cloud":100},{"time":"08:00","temp_c":15.7,"rh":89,"dew_point_c":13.9,"wind_kmh":7.4,"wind_dir_deg":29,"gust_kmh":15.1,"precip_mm":0.6,"cloud":100},{"time":"09:00","temp_c":15.6,"rh":89,"dew_point_c":13.8,"wind_kmh":7.5,"wind_dir_deg":35,"gust_kmh":14.8,"precip_mm":1.1,"cloud":100},{"time":"10:00","temp_c":15.5,"rh":89,"dew_point_c":13.7,"wind_kmh":7.4,"wind_dir_deg":39,"gust_kmh":14.8,"precip_mm":1.1,"cloud":100},{"time":"11:00","temp_c":15.4,"rh":89,"dew_point_c":13.6,"wind_kmh":6.6,"wind_dir_deg":41,"gust_kmh":13.7,"precip_mm":1.1,"cloud":100}],"icon_seamless":[{"time":"05:00","temp_c":17,"rh":91,"dew_point_c":15.5,"wind_kmh":2.1,"wind_dir_deg":239,"gust_kmh":5.4,"precip_mm":0.9,"cloud":98},{"time":"06:00","temp_c":16.7,"rh":90,"dew_point_c":15.1,"wind_kmh":2.3,"wind_dir_deg":309,"gust_kmh":18.7,"precip_mm":2.3,"cloud":99},{"time":"07:00","temp_c":16.4,"rh":87,"dew_point_c":14.2,"wind_kmh":5.2,"wind_dir_deg":344,"gust_kmh":18.7,"precip_mm":2.3,"cloud":99},{"time":"08:00","temp_c":16.2,"rh":85,"dew_point_c":13.7,"wind_kmh":7.6,"wind_dir_deg":352,"gust_kmh":18.7,"precip_mm":2.3,"cloud":100},{"time":"09:00","temp_c":16.3,"rh":84,"dew_point_c":13.5,"wind_kmh":7.2,"wind_dir_deg":354,"gust_kmh":11.9,"precip_mm":0.5,"cloud":100},{"time":"10:00","temp_c":16.4,"rh":84,"dew_point_c":13.6,"wind_kmh":5.8,"wind_dir_deg":360,"gust_kmh":11.9,"precip_mm":0.5,"cloud":100},{"time":"11:00","temp_c":16.5,"rh":83,"dew_point_c":13.6,"wind_kmh":4.7,"wind_dir_deg":9,"gust_kmh":11.9,"precip_mm":0.5,"cloud":100}],"jma_seamless":[{"time":"05:00","temp_c":18.4,"rh":95,"dew_point_c":17.6,"wind_kmh":8,"wind_dir_deg":5,"gust_kmh":null,"precip_mm":1.83,"cloud":100},{"time":"06:00","temp_c":18.1,"rh":94,"dew_point_c":17.1,"wind_kmh":6.7,"wind_dir_deg":16,"gust_kmh":null,"precip_mm":1.83,"cloud":100},{"time":"07:00","temp_c":17.9,"rh":93,"dew_point_c":16.8,"wind_kmh":6,"wind_dir_deg":25,"gust_kmh":null,"precip_mm":1.83,"cloud":99},{"time":"08:00","temp_c":17.8,"rh":93,"dew_point_c":16.6,"wind_kmh":5.7,"wind_dir_deg":35,"gust_kmh":null,"precip_mm":1.83,"cloud":98},{"time":"09:00","temp_c":17.7,"rh":93,"dew_point_c":16.6,"wind_kmh":5.4,"wind_dir_deg":37,"gust_kmh":null,"precip_mm":0.58,"cloud":98},{"time":"10:00","temp_c":17.7,"rh":93,"dew_point_c":16.5,"wind_kmh":5.4,"wind_dir_deg":37,"gust_kmh":null,"precip_mm":0.58,"cloud":98},{"time":"11:00","temp_c":17.7,"rh":93,"dew_point_c":16.6,"wind_kmh":5.7,"wind_dir_deg":35,"gust_kmh":null,"precip_mm":0.58,"cloud":98}],"ukmo_seamless":[{"time":"05:00","temp_c":17.9,"rh":91,"dew_point_c":16.4,"wind_kmh":6.8,"wind_dir_deg":27,"gust_kmh":21.2,"precip_mm":1,"cloud":100},{"time":"06:00","temp_c":17.7,"rh":91,"dew_point_c":16.2,"wind_kmh":7.2,"wind_dir_deg":27,"gust_kmh":21.6,"precip_mm":0.6,"cloud":99},{"time":"07:00","temp_c":17.5,"rh":91,"dew_point_c":16,"wind_kmh":7.2,"wind_dir_deg":26,"gust_kmh":21.2,"precip_mm":0.6,"cloud":98},{"time":"08:00","temp_c":17.4,"rh":91,"dew_point_c":15.9,"wind_kmh":7.6,"wind_dir_deg":26,"gust_kmh":22,"precip_mm":0.6,"cloud":97},{"time":"09:00","temp_c":17.6,"rh":90,"dew_point_c":15.9,"wind_kmh":9.4,"wind_dir_deg":25,"gust_kmh":25.9,"precip_mm":0.5,"cloud":95},{"time":"10:00","temp_c":17.9,"rh":88,"dew_point_c":15.9,"wind_kmh":11.9,"wind_dir_deg":25,"gust_kmh":31,"precip_mm":0.5,"cloud":92},{"time":"11:00","temp_c":18.1,"rh":87,"dew_point_c":15.9,"wind_kmh":13.7,"wind_dir_deg":24,"gust_kmh":34.2,"precip_mm":0.5,"cloud":91}],"gem_seamless":[{"time":"05:00","temp_c":15.1,"rh":98,"dew_point_c":14.8,"wind_kmh":13.3,"wind_dir_deg":4,"gust_kmh":34.6,"precip_mm":1.1,"cloud":92},{"time":"06:00","temp_c":15,"rh":98,"dew_point_c":14.7,"wind_kmh":13.7,"wind_dir_deg":6,"gust_kmh":36.4,"precip_mm":1.1,"cloud":92},{"time":"07:00","temp_c":14.8,"rh":97,"dew_point_c":14.3,"wind_kmh":14,"wind_dir_deg":7,"gust_kmh":37.8,"precip_mm":1.1,"cloud":92},{"time":"08:00","temp_c":14.7,"rh":97,"dew_point_c":14.2,"wind_kmh":14,"wind_dir_deg":9,"gust_kmh":38.5,"precip_mm":1.1,"cloud":92},{"time":"09:00","temp_c":14.6,"rh":97,"dew_point_c":14.1,"wind_kmh":14,"wind_dir_deg":12,"gust_kmh":38.2,"precip_mm":0.9,"cloud":92},{"time":"10:00","temp_c":14.7,"rh":96,"dew_point_c":14,"wind_kmh":14,"wind_dir_deg":16,"gust_kmh":37.1,"precip_mm":0.9,"cloud":92},{"time":"11:00","temp_c":14.7,"rh":96,"dew_point_c":14,"wind_kmh":14,"wind_dir_deg":19,"gust_kmh":35.6,"precip_mm":0.9,"cloud":92}]},"ensemble":{"source":"https://ensemble-api.open-meteo.com/v1/ensemble models=ecmwf_ifs025,gfs025","members_ecmwf":51,"members_gfs":31,"hourly":[{"time":"05:00","members":82,"temp_min":12.6,"temp_p10":14.5,"temp_median":16.15,"temp_p90":17.2,"temp_max":18.6,"wind_median_kmh":6.6,"wind_p90_kmh":20.1,"wind_max_kmh":24.9,"members_wet_ge_0p1mm":81,"members_wet_ge_1mm":23,"members_wind_from_NW_to_E":35},{"time":"06:00","members":82,"temp_min":12.2,"temp_p10":14,"temp_median":15.95,"temp_p90":17,"temp_max":18.4,"wind_median_kmh":6.65,"wind_p90_kmh":19.1,"wind_max_kmh":23.8,"members_wet_ge_0p1mm":78,"members_wet_ge_1mm":20,"members_wind_from_NW_to_E":40},{"time":"07:00","members":82,"temp_min":11.9,"temp_p10":14.2,"temp_median":15.9,"temp_p90":17,"temp_max":18.3,"wind_median_kmh":6.45,"wind_p90_kmh":18.6,"wind_max_kmh":21.3,"members_wet_ge_0p1mm":78,"members_wet_ge_1mm":20,"members_wind_from_NW_to_E":42},{"time":"08:00","members":82,"temp_min":11.7,"temp_p10":14.2,"temp_median":15.9,"temp_p90":17,"temp_max":18,"wind_median_kmh":7.05,"wind_p90_kmh":17.7,"wind_max_kmh":23.3,"members_wet_ge_0p1mm":78,"members_wet_ge_1mm":20,"members_wind_from_NW_to_E":53},{"time":"09:00","members":82,"temp_min":11.7,"temp_p10":14.1,"temp_median":15.9,"temp_p90":16.9,"temp_max":17.8,"wind_median_kmh":7.1,"wind_p90_kmh":17.4,"wind_max_kmh":23.5,"members_wet_ge_0p1mm":76,"members_wet_ge_1mm":17,"members_wind_from_NW_to_E":61},{"time":"10:00","members":82,"temp_min":11.9,"temp_p10":14,"temp_median":15.850000000000001,"temp_p90":17,"temp_max":18.1,"wind_median_kmh":8.05,"wind_p90_kmh":17.5,"wind_max_kmh":24.7,"members_wet_ge_0p1mm":76,"members_wet_ge_1mm":17,"members_wind_from_NW_to_E":71},{"time":"11:00","members":82,"temp_min":12.1,"temp_p10":14,"temp_median":15.75,"temp_p90":17.1,"temp_max":18.2,"wind_median_kmh":10.35,"wind_p90_kmh":17.8,"wind_max_kmh":25.3,"members_wet_ge_0p1mm":76,"members_wet_ge_1mm":17,"members_wind_from_NW_to_E":77}]},"cwa":{"issued":"2026-12-17","url":"https://www.cwa.gov.tw/V8/C/W/Town/Town.html?TID=6300200","date":"2026-12-20","xinyi":{"day":{"weather":"陰短暫陣雨","tmax":15,"tmin":14,"rh":84,"wind_ms":4,"wind_dir":"偏北風","precip_prob":null},"night":{"weather":"多雲短暫雨","tmax":14,"tmin":12,"rh":75,"wind_ms":4,"wind_dir":"東北風","precip_prob":null}},"songshan":{"day":{"weather":"陰短暫陣雨","tmax":15,"tmin":13,"rh":85,"wind_ms":4,"wind_dir":"偏北風","precip_prob":null},"night":{"weather":"多雲短暫雨","tmax":13,"tmin":12,"rh":79,"wind_ms":4,"wind_dir":"東北風","precip_prob":null}},"zhongshan":{"day":{"weather":"陰短暫陣雨","tmax":16,"tmin":14,"rh":82,"wind_ms":5,"wind_dir":"偏北風","precip_prob":null},"night":{"weather":"多雲短暫雨","tmax":14,"tmin":13,"rh":75,"wind_ms":5,"wind_dir":"東北風","precip_prob":null}},"xinyi_3hr":{"url":"https://www.cwa.gov.tw/V8/C/W/Town/MOD/3hr/6300200_3hr_PC.html","date":"2026-12-20","rows":[{"time":"06:00","temp_c":15,"apparent_c":15,"rh":90,"weather":"短暫陣雨","precip_prob":90,"wind_ms":2,"wind_dir":"西北風"},{"time":"09:00","temp_c":15,"apparent_c":15,"rh":88,"weather":"短暫雨","precip_prob":90,"wind_ms":3,"wind_dir":"西北風"},{"time":"12:00","temp_c":15,"apparent_c":14,"rh":84,"weather":"短暫雨","precip_prob":90,"wind_ms":3,"wind_dir":"偏北風"}]}},"climatology":{"source":"open-meteo archive API (ERA5 reanalysis), grid 25.06N 121.52E","period":"12/15-12/25, 2016-2025 (10 yr, 110 days)","window":"06:00-10:00 hourly values (n=550)","temp_c":{"mean":16.7,"min":7,"p10":12.9,"median":16.6,"p90":20.8,"max":25.8},"rh":{"mean":80.8,"min":47,"p10":64,"median":83,"p90":94,"max":100},"dew_point_c":{"mean":13.3,"min":0.5,"p10":7.7,"median":13.6,"p90":18,"max":22.1},"wind_kmh":{"mean":10.7,"min":0,"p10":2.9,"median":10.8,"p90":18.4,"max":25.1},"gust_kmh":{"mean":23.6,"min":3.2,"p10":9,"median":23.4,"p90":38.2,"max":55.1},"by_hour":{"06:00":{"temp_mean":15.4,"rh_mean":85,"wind_mean_kmh":8.5},"07:00":{"temp_mean":15.4,"rh_mean":85,"wind_mean_kmh":9},"08:00":{"temp_mean":16.6,"rh_mean":82,"wind_mean_kmh":10.1},"09:00":{"temp_mean":17.7,"rh_mean":77,"wind_mean_kmh":12.2},"10:00":{"temp_mean":18.5,"rh_mean":74,"wind_mean_kmh":13.7}},"wind_dir_freq_pct":{"ENE":34,"E":18,"NE":16,"NNE":6,"ESE":5,"W":3,"SE":2,"N":2,"WNW":2,"NNW":2,"WSW":2,"SSE":2,"SW":2,"SSW":1,"S":1,"NW":1},"rain_06_10":{"days":110,"days_ge_0p1mm":47,"days_ge_1mm":9,"days_ge_5mm":0,"max_mm":3.9},"temp_at_0600_distribution_days":{"lt_12":9,"12_to_15":36,"15_to_18":48,"ge_18":17}},"past_races":[{"date":"2019-12-15","date_confirmed_by_news":false,"temp_0600_c":17.8,"temp_0800_c":20.1,"temp_1000_c":22.6,"rh_0600":83,"rh_1000":68,"dew_point_0600_c":14.8,"wind_mean_kmh_06_10":17,"wind_dir_deg_06_10":103,"wind_dir_compass":"ESE","gust_max_kmh_06_10":40.3,"precip_mm_06_10":0,"cloud_mean_06_10":3},{"date":"2020-12-20","date_confirmed_by_news":true,"temp_0600_c":15.5,"temp_0800_c":16.1,"temp_1000_c":16.7,"rh_0600":86,"rh_1000":82,"dew_point_0600_c":13.1,"wind_mean_kmh_06_10":14.7,"wind_dir_deg_06_10":65,"wind_dir_compass":"ENE","gust_max_kmh_06_10":34.2,"precip_mm_06_10":0.4,"cloud_mean_06_10":100},{"date":"2021-12-19","date_confirmed_by_news":false,"temp_0600_c":14.3,"temp_0800_c":15.4,"temp_1000_c":18.1,"rh_0600":59,"rh_1000":47,"dew_point_0600_c":6.4,"wind_mean_kmh_06_10":13.9,"wind_dir_deg_06_10":80,"wind_dir_compass":"E","gust_max_kmh_06_10":42.1,"precip_mm_06_10":0,"cloud_mean_06_10":77},{"date":"2022-12-18","date_confirmed_by_news":false,"temp_0600_c":8.3,"temp_0800_c":8.4,"temp_1000_c":8.7,"rh_0600":58,"rh_1000":62,"dew_point_0600_c":0.5,"wind_mean_kmh_06_10":14,"wind_dir_deg_06_10":24,"wind_dir_compass":"NNE","gust_max_kmh_06_10":32.4,"precip_mm_06_10":0,"cloud_mean_06_10":99},{"date":"2023-12-17","date_confirmed_by_news":true,"temp_0600_c":11.7,"temp_0800_c":12.1,"temp_1000_c":13.7,"rh_0600":81,"rh_1000":74,"dew_point_0600_c":8.5,"wind_mean_kmh_06_10":15.9,"wind_dir_deg_06_10":65,"wind_dir_compass":"ENE","gust_max_kmh_06_10":40,"precip_mm_06_10":0.1,"cloud_mean_06_10":98},{"date":"2024-12-15","date_confirmed_by_news":true,"temp_0600_c":12.6,"temp_0800_c":13.3,"temp_1000_c":15.2,"rh_0600":91,"rh_1000":61,"dew_point_0600_c":11.2,"wind_mean_kmh_06_10":7.9,"wind_dir_deg_06_10":52,"wind_dir_compass":"NE","gust_max_kmh_06_10":30.2,"precip_mm_06_10":0,"cloud_mean_06_10":100},{"date":"2025-12-21","date_confirmed_by_news":true,"temp_0600_c":18.9,"temp_0800_c":19,"temp_1000_c":20.1,"rh_0600":89,"rh_1000":80,"dew_point_0600_c":17.1,"wind_mean_kmh_06_10":9.5,"wind_dir_deg_06_10":57,"wind_dir_compass":"ENE","gust_max_kmh_06_10":30.2,"precip_mm_06_10":1.1,"cloud_mean_06_10":98}],"other_sources":{"timeanddate":{"url":"https://www.timeanddate.com/weather/taiwan/taipei/hourly?hd=20261220","updated":"2026-12-15 03:42 Taipei","provider":"CustomWeather","hourly":[{"time":"05:00","temp_c":16,"rh":81,"wind_kmh":9,"precip_prob":31,"precip_mm":0.7},{"time":"06:00","temp_c":16,"rh":79,"wind_kmh":9,"precip_prob":31,"precip_mm":0.7},{"time":"07:00","temp_c":15,"rh":78,"wind_kmh":9,"precip_prob":32,"precip_mm":0.8},{"time":"08:00","temp_c":15,"rh":78,"wind_kmh":9,"precip_prob":32,"precip_mm":1},{"time":"09:00","temp_c":16,"rh":75,"wind_kmh":10,"precip_prob":32,"precip_mm":1.4},{"time":"10:00","temp_c":16,"rh":73,"wind_kmh":11,"precip_prob":36,"precip_mm":1.8},{"time":"11:00","temp_c":16,"rh":71,"wind_kmh":12,"precip_prob":36,"precip_mm":1.9}],"daily":{"high_c":17,"low_c":15,"text":"Heavy rain. Overcast.","precip_prob":76,"precip_mm":24.3,"wind_kmh":13}},"weather_com":null,"accuweather":null,"windy":null,"blocked_note":"weather.com returned HTTP 404/empty body, AccuWeather HTTP 403 Access Denied, Windy is JS-only; no numbers obtained"}};
},
"data/contingency.json": function (exports, __require) {
exports.default = {"source":"research/05-fueling-contingency.md 意外狀況決策表與第 2.7 節","items":[{"id":"cramp-warning","situation":"抽筋前兆","signs":"小腿或大腿跳動、發緊","action":"縮短步幅，提高步頻。跑 2~3 分鐘觀察","paceChange":"立刻慢 10~20 秒/km。A 目標改 B","stopIf":null,"confidence":"中"},{"id":"cramp-full","situation":"完全抽筋","signs":"肌肉鎖死，不能跑","action":"停到路邊，靜態伸展 20~30 秒，重複到鬆開（1~3 分鐘）。走 30~60 秒","paceChange":"慢 10~15 秒/km，2~3 km 不回原速。抽筋 3 次就改跑走","stopIf":"無法行走、疑似拉傷、合併意識混亂或嘔吐","confidence":"中（伸展是高）"},{"id":"fast-start","situation":"起跑太快","signs":"前 5 km 比計畫快 5 秒/km 以上，呼吸急促","action":"下一公里回到計畫配速","paceChange":"前 5 km 每公里快 10 秒以上時，到半程前每公里慢 3~5 秒","stopIf":null,"confidence":"中"},{"id":"behind-checkpoint","situation":"檢查點落後","signs":"10 km、半程、30 km 晚於計畫","action":"先看費力感。輕鬆才追","paceChange":"30 km 前每公里最多快 3 秒。追不回就降一級目標","stopIf":null,"confidence":"低~中"},{"id":"wall","situation":"撞牆前兆","signs":"同樣費力但每公里掉 10~15 秒、腿重、很餓、頭暈","action":"吃一包膠（20~30 g）配水。之後每站喝運動飲料","paceChange":"主動慢 20~30 秒/km。2~3 km 沒有好轉就改成跑 4 分鐘走 1 分鐘","stopIf":"站不穩、意識混亂、停下後仍暈或吐","confidence":"中"},{"id":"side-stitch","situation":"側腹痛","signs":"肋骨下緣局部尖銳痛","action":"深而慢地呼吸，按壓痛點，身體略前彎，伸展痛的一側","paceChange":"慢 15~20 秒/km，持續 2~3 分鐘。緩解後回到配速","stopIf":"痛不退，而且合併胸痛或呼吸困難","confidence":"中"},{"id":"nausea","situation":"噁心、腹脹","signs":"胃有水聲、想吐","action":"下一包膠延後 10~15 分鐘。只喝小口水","paceChange":"慢 10~15 秒/km 到緩解。之後吃半包膠配水","stopIf":"反覆嘔吐、嘔吐物帶血、合併頭痛與浮腫","confidence":"中"},{"id":"toilet","situation":"需要上廁所","signs":"強烈便意","action":"找最近的流動廁所，越早越好","paceChange":"損失 1~4 分鐘。每公里最多追 3 秒，追不回就降一級目標","stopIf":"血便、劇烈腹痛","confidence":"低"},{"id":"blister","situation":"水泡熱點","signs":"腳的某一點灼熱","action":"30 km 前到醫護站貼布或塗凡士林（1~2 分鐘）","paceChange":"不追時間","stopIf":"跑姿改變到關節痛","confidence":"低~中"},{"id":"chafing","situation":"磨擦","signs":"腋下、大腿內側、乳頭刺痛","action":"到醫護站要凡士林","paceChange":"不變","stopIf":null,"confidence":"低"},{"id":"shoelace","situation":"鞋帶鬆","signs":"鞋子變鬆、鞋帶甩動","action":"停到路邊綁好，打雙結（20~30 秒）","paceChange":"不追時間","stopIf":null,"confidence":"低"},{"id":"dropped-gel","situation":"掉了能量膠","signs":null,"action":"人多時不回頭撿。之後兩站各喝一杯運動飲料。備用膠提前吃","paceChange":"不變","stopIf":null,"confidence":"低"},{"id":"missed-station","situation":"錯過水站","signs":null,"action":"下一站拿兩杯（水和運動飲料）。不要一次喝下兩倍的量","paceChange":"不變","stopIf":null,"confidence":"低"},{"id":"watch-failure","situation":"手錶或 GPS 失效","signs":"配速亂跳、距離不準、黑屏","action":"改用配速手環、大會公里牌和手動分段。28~31.5 km 在高架下方，GPS 本來就不準","paceChange":"以公里牌為準，依費力感跑","stopIf":null,"confidence":"低"},{"id":"heat","situation":"熱壓力","signs":"同配速心率比平常高 5~10 下並持續上升、頭痛、發冷起雞皮疙瘩","action":"每站喝水，並把水淋在頭、頸、前臂。跑陰影側","paceChange":"慢 10~20 秒/km，降一級目標","stopIf":"意識混亂、步態不穩、暈厥、持續嘔吐","confidence":"高"},{"id":"cold-rain","situation":"冷雨、失溫","signs":"發抖停不下來、手指不靈活、講話含糊、動作笨拙","action":"只要能跑就繼續慢跑產熱。吃碳水。向醫護站要保溫毯。起跑前穿拋棄式雨衣，濕冷天戴薄手套，終點立刻換乾衣","paceChange":"不要改用走的，除非不得已","stopIf":"發抖停止但更冷、意識遲鈍、站不穩","confidence":"中"},{"id":"overhydration","situation":"喝太多水（低血鈉）","signs":"腹脹、手指腫、頭痛、噁心","action":"停止喝水。找醫護","paceChange":"改用走的到醫護站","stopIf":"意識混亂、嘔吐、抽搐","confidence":"高"},{"id":"cardiac","situation":"心臟紅旗","signs":"胸痛或胸悶、痛放射到手臂或下巴、心悸合併頭暈、快要暈倒","action":"立刻停下。叫醫護","paceChange":null,"stopIf":"一律停賽","confidence":"高"},{"id":"neuro","situation":"神經紅旗","signs":"意識混亂、步態蹣跚、講話含糊、抽搐","action":"立刻停下。叫醫護","paceChange":null,"stopIf":"一律停賽","confidence":"高"},{"id":"fall","situation":"跌倒","signs":"擦傷、撞擊","action":"移到路邊，檢查頭、手腕、膝蓋","paceChange":"走 30 秒再跑","stopIf":"撞到頭、頭暈、關節不能承重","confidence":"低"}]};
},
"data/strategy.json": function (exports, __require) {
exports.default = {"updated":"2026-12-15","headline":"前 20 公里存體力，環東放掉幾秒，河濱守住，最後 3.6 公里才用力。","principles":[{"title":"用均勻的體感強度跑，不用均勻的配速","text":"上坡和逆風的路段，配速自然變慢。下坡和順風的路段拿回來。逐公里表已經把這些算進去。","evidence":"Minetti 2002 的坡度能量成本。約 80 篇賽記點名環東是難點。3:10~3:40 跑者的賽記顯示環東每公里慢 5~13 秒。","confidence":"中"},{"title":"前 10 公里不可以快","text":"前 10 公里比自己全程均速快 5% 以上的跑者，撞牆率是 26.6%。其他跑者是 1.5%。第 1 公里因為人多而慢是正常的，不要在第 2~5 公里追回來。","evidence":"波士頓馬拉松資料（2026 論文）。Deaner 2015。","confidence":"中"},{"title":"計畫後半比前半慢一點","text":"同成績的男性跑者後半平均慢 7.6%。計畫設定為慢 1%。這已經比多數人均勻。不要計畫大幅度的後半加速。","evidence":"Deaner 2015。","confidence":"中"},{"title":"以公里牌為準，不以手錶距離為準","text":"手錶在這個賽道通常顯示 42.5~42.6 公里。手錶的平均配速要比公里牌配速快約 2~3 秒，才會準時到終點。每 5 公里用手環核對累計時間。","evidence":"多篇賽記的手錶距離。","confidence":"中"},{"title":"逆風路段跟在集團後面","text":"跟在別人後面可以擋掉 50%~70% 的空氣阻力。上環東匝道之前先找好集團。獨自頂風的跑者在賽記裡都說後悔。","evidence":"Schickhofer 2021、da Silva 2022。賽記共識。","confidence":"中"},{"title":"碳水從 5 公里開始吃，吃到 37.5 公里","text":"撞牆平均在 29.5 公里開始。能量膠要在那之前就持續補進去。每包都配水，不配運動飲料。","evidence":"Jeukendrup 2014。Smyth 2021。","confidence":"高"}],"fuelCaution":"計畫的碳水量是研究的建議（每小時 50~60 克，能量膠加運動飲料）。膠的節奏和訓練時一樣是每 5 公里一包，但從 5 公里就開始吃，中間的水站再喝運動飲料。所以總量比訓練時多（訓練時約每小時 38 克：60 分鐘第一包，之後每 5 公里一包）。腸胃出現脹氣、噁心或想吐時，跳過下一包，退回訓練時的吃法。","sections":{"city":{"name":"市區繞圈","headline":"忍住。這一段的工作是不犯錯。","points":["第 1 公里人多，會慢 5~15 秒。接受它。不要在人群裡左右穿插，那會多跑距離也多花力氣。","仁愛路有貓眼石。下雨時標線和人孔蓋會滑。","0~5 公里沒有水站。第一個水站在 5 公里，一定很擠。拿水站後段的桌子。","4.5~10 公里有 7 個轉彎。走內側最短路線。","8.4~8.8 公里（忠孝西路、臺北車站前）高樓多，手錶的即時配速可能亂跳。看圈平均配速。","10 公里檢查：累計時間比計畫快超過 30 秒，就是太快。立刻回到計畫配速。"]},"north":{"name":"中山北路到堤頂大道","headline":"穩定巡航。把補給吃好。","points":["10 公里起半馬跑者併入。快的半馬跑者會從後面超車。不要跟他們的速度。","13.6~14.0 公里上中山橋，爬升約 10 公尺。這一公里慢 5~10 秒是計畫內的。過橋後的下坡自然放開，不要衝。","14.1 公里後全馬走快車道內側兩線。","14.5~18.7 公里往東，路平。這是全場最容易維持配速的路段。","17.5~20 公里開始找集團。目標是和你配速相同的 4~8 人。上匝道前要跟好。","20 公里水站是上環東前最後一個有食物的站。這裡一定要喝到水。"]},"viaduct":{"name":"環東高架","headline":"全場最難的一段。放掉幾秒，留住腿。","points":["20.4~20.7 公里上匝道，坡度約 4%。縮小步幅，維持呼吸強度，不看配速。","22.6~23.1 公里是第二段上坡，升到最高層。最高點在 23.1~23.5 公里。","東北風時這一段是逆風或側逆風，完全沒有遮蔽。躲在集團後面。輪到你在前面時不要加速。","逐公里表在這一段已經放慢。照表跑，不要想維持平均配速。在這裡硬撐的跑者，把 34~38 公里的掉速歸因於此。","路面有橫向傾斜。靠內側比較平，但是有貓眼石。","26.0~26.5 公里下匝道，下降約 18 公尺。放鬆讓重力帶，步頻加快，不要煞車也不要衝。下雨時小心滑。","25 公里檢查：心率比 5~10 公里時高很多（同配速高 10 下以上），就改用 B 目標。"]},"river":{"name":"南港折返到河濱","headline":"比賽從這裡開始。守住配速，一公里一公里跑。","points":["26.8 公里是 180 度折返。27.6 公里和 28.2 公里（進水門）是急彎加窄口。減速通過，下雨時特別小心。","28.2~31.3 公里在高架下方，手錶距離可能會飄（依賽道位置推測，賽記沒有提到）。這一段以公里牌和手環為準。","29~33.5 公里往西南西。東北風時是順風，這是拿回時間的路段。但是不要快於計畫 5 秒以上。","河濱自行車道窄，掉速的跑者會擋路。提早看路線，超車走外側。","30 公里檢查：這是決定點。落後 A 目標超過 90 秒，就正式改成 B 目標。還在計畫內而且感覺可以，維持，不要加速。","33.9~36.5 公里轉向北。東北風時是側逆風。這是第二個難點，許多跑者說它比環東更難。抽筋和撞牆最常發生在 32~38 公里。","腿出現抽筋前兆時，立刻放慢 10~20 秒，縮小步幅。不要等到完全抽筋。","約 37.3 公里是迎風折返點，180 度掉頭。折返之後往東再往南，東北風時變成順風。","35 公里吃最後一包能量膠。40 公里不吃膠，吸收來不及。"]},"finish":{"name":"塔悠路到田徑場","headline":"剩 3.6 公里。現在才可以用完。","points":["38.6 公里出基6 水門：右轉再左轉，有一個短上坡。","塔悠路往南，東北風時是順風。賽記裡有人說這裡曾經逆風，那是南風的年份。","40 公里有計時鐘（賽記提到）。可以用它核對大會時間。這時可以算出最後 2.2 公里需要的配速。","40.15 公里右轉進南京東路，直線約 1.8 公里，又寬又直。半馬人潮在分隔島另一側。","還有力氣，從 40 公里開始每公里加快 5~10 秒。沒有力氣，維持配速就好，不要走。","最後左轉進臺北田徑場，終點在場內。"]}},"pacers":{"text":"依賽記，配速員大多照大會時間配速，常比目標早 1~2 分鐘到終點。這不是官方資訊。3:30 氣球約在大會時間 3:29 完賽。你的晶片時間還要再扣掉起跑延遲。跟著 3:30 氣球，晶片時間大約是 3:27~3:28。","tips":["集團裡很擠，水站很亂。跑在集團前方 10~20 公尺，可以先拿到水。","配速員的速度每年不同。有的年份前段偏快。每 5 公里用自己的手環核對，不要完全交給氣球。","2026 秩序冊只提到破三配速列車。其他時間的列車沒有公布。"],"confidence":"中"},"startZone":{"text":"成績以大會時間計算。B 區的起跑延遲約 11~60 秒，C 區約 40 秒~3 分鐘。C 區在 06:00~06:10 前進場，延遲約 1~1.5 分鐘。06:15 之後進場約 3 分鐘。","action":"06:05 前進起跑區，站在你的分區前段。","confidence":"中"},"finalWeek":[{"day":"12/15（二）~12/16（三）","text":"跑量是高峰週的 40%~50%。安排一次短的比賽配速刺激：3~4 趟 1 公里，或 4~5 公里比賽配速。"},{"day":"12/17（四）","text":"輕鬆跑或休息。今天起 21:00 前就寢。核對 2026 秩序冊的補給站和起跑分區。"},{"day":"12/18（五）","text":"開始肝醣超補：每天每公斤體重 10~12 克碳水，持續到週六。今晚的睡眠最重要。領物時走路量要少。"},{"day":"12/19（六）","text":"休息，或 20~30 分鐘輕鬆跑加 4 次 15 秒加速跑。繼續肝醣超補，低纖維。重新看一次天氣預報。準備裝備、別好號碼布、數好能量膠。14:00 後不喝咖啡因。"},{"day":"規則","text":"這一週不做新的肌力訓練，不跑長距離，不補課。不穿新鞋，不吃沒吃過的東西。"}],"raceMorning":[{"time":"03:15~03:30","text":"起床。喝 300~500 毫升水或運動飲料。"},{"time":"03:30~04:00","text":"早餐：每公斤體重 1.5~2.5 克碳水，低脂低纖維。吃平常長跑前吃的東西。"},{"time":"04:00~04:45","text":"第一次上廁所。塗凡士林、貼膠布、穿裝備、確認能量膠數量。"},{"time":"04:45~05:15","text":"出門到會場。捷運的首班車時間請看臺北捷運的公告。"},{"time":"05:15~05:30","text":"咖啡因每公斤體重 1.5~2 毫克（平常有喝才喝）。寄物。"},{"time":"05:30~05:50","text":"第二次上廁所。排隊時間要算進去。"},{"time":"05:50~06:05","text":"熱身：輕鬆慢跑 5~10 分鐘，動態活動，3~4 次 15 秒加速跑。熱身要短。"},{"time":"06:05~06:15","text":"進起跑區。穿拋棄式雨衣保暖。小口喝水，總量不超過 200 毫升。"},{"time":"06:30","text":"起跑。按下手錶。第 1 公里慢 5~15 秒是正常的。"}],"gear":{"always":["號碼布（晶片在背面）和別針或號碼帶","比賽鞋（跑過長距離的那一雙）和薄的合成纖維襪","能量膠：計畫包數再加 1 包備用","手錶充滿電。配速手環封好膠","凡士林或防磨膏：胸、腋下、大腿內側、腳趾","乳頭貼或膠布","寄物袋：整套乾衣物、乾襪、外套、毛巾"],"rain":["拋棄式輕便雨衣：起跑區穿，鳴槍前才脫","有帽簷的帽子：擋雨","凡士林加量。雨天磨擦更嚴重","薄手套（可選）：濕冷時手指會不靈活，撕能量膠會變難","能量膠放在不會被雨水泡滑的位置，例如腰帶的拉鍊袋","鞋帶打雙結","完賽後立刻換乾衣服。濕冷時完賽後最容易失溫"],"rainRunning":["標線、人孔蓋、金屬伸縮縫在下雨時很滑。轉彎前減速。","風險最高的地點：26.0~26.5 公里下匝道、27.6 公里急彎、28.2 公里進水門、37.3 公里折返、38.6 公里出水門。","河濱自行車道會積水。不要為了閃水坑而急轉。","雨天不會讓你變慢很多。冷才會。只要持續跑就能維持體溫。被迫走路時風險才升高。"]},"mental":["把比賽切成五段。每次只想目前這一段的工作。","30 公里之後只數下一個水站：每 2.5 公里一個小目標。","準備一句話給 33~38 公里用。例如「這一段每個人都難」。","注意力放在自己的動作：步頻、放鬆肩膀、呼吸。"],"gaps":["補給站內容來自 2026 官方供應表的圖示判讀。大會能量膠只在 20、30 公里。","3:30 跑者的起跑分區不明。請看號碼布。","補給站在道路哪一側不明。","運動飲料品牌不確定（可能是舒跑）。","風對配速的影響，各研究的估計相差 3 倍。","天氣預報是賽前 5 天的資料，需要在 12/19 更新。"]};
},
"data/half/course.json": function (exports, __require) {
exports.default = {"name":"2026 臺北馬拉松 半程馬拉松","raceDate":"2026-12-20","startClock":"07:00","weatherWindow":["07:00","09:00"],"distanceKm":21.0975,"source":"2026 秩序冊（第 13、17、29、38 頁）與 2026 簡章的半馬路線文字。research/08-half-marathon.md。與全馬同路的路段，坡度、方位和路況取自全馬資料（data/course.json）。半馬才有的路段（杭州南路折返、中山南路、堤頂大道南段、麥帥一橋）由 OpenStreetMap 量測。公里數誤差約 ±0.1 km，終點前誤差約 ±0.3 km","headingConvention":"行進方向的羅盤方位角，0 = 北，90 = 東","flagLabels":{"crowded":"擁擠","turn":"轉彎","sharpTurn":"急彎","uturn":"折返","climb":"上坡","descent":"下坡","exposed":"無遮蔽","narrow":"路窄","gpsPoor":"GPS 可能不準","fullMarathon":"與全馬同路"},"gradesNote":"坡度只採用中山橋和麥帥一橋兩個主要的坡，其他路段視為 0%。麥帥一橋沒有官方標高資料，高度約 9 m 是估計值，信心度低","grades":[{"fromKm":0,"toKm":10.65,"gradePct":0,"riseM":0,"name":"平路"},{"fromKm":10.65,"toKm":11.04,"gradePct":2.5,"riseM":10,"name":"中山橋上橋"},{"fromKm":11.04,"toKm":12.03,"gradePct":-0.8,"riseM":-8,"name":"中山橋下橋到北安路"},{"fromKm":12.03,"toKm":18.81,"gradePct":0,"riseM":0,"name":"平路"},{"fromKm":18.81,"toKm":19.11,"gradePct":3,"riseM":9,"name":"麥帥一橋上橋（估計）"},{"fromKm":19.11,"toKm":19.39,"gradePct":0,"riseM":0,"name":"麥帥一橋橋面"},{"fromKm":19.39,"toKm":19.69,"gradePct":-3,"riseM":-9,"name":"麥帥一橋下橋（估計）"},{"fromKm":19.69,"toKm":21.0975,"gradePct":0,"riseM":0,"name":"平路"}],"segments":[{"fromKm":0,"toKm":1.37,"road":"仁愛路四段","headingDeg":272,"gradePct":0,"notes":"起跑後直線。快車道加公車專用道，有貓眼石。半馬 19,000 人同一槍起跑，前 2 km 很擠","flags":["crowded","gpsPoor"]},{"fromKm":1.37,"toKm":1.45,"road":"仁愛敦南圓環","headingDeg":272,"gradePct":0,"notes":"繞圓環，小 S 彎","flags":["turn","crowded"]},{"fromKm":1.45,"toKm":4.5,"road":"仁愛路四段到一段","headingDeg":272,"gradePct":0,"notes":"林蔭大道，有樹蔭。2.5 km 穿過建國高架下方","flags":["crowded"]},{"fromKm":4.5,"toKm":4.56,"road":"景福門圓環（中山南路，逆向）","headingDeg":180,"gradePct":0,"notes":"左轉。第 1 次經過景福門","flags":["turn"]},{"fromKm":4.56,"toKm":5.29,"road":"信義路一段","headingDeg":120,"gradePct":0,"notes":"左轉進信義路。5 km 第 1 個水站，很擠","flags":["turn","crowded"]},{"fromKm":5.29,"toKm":5.81,"road":"杭州南路（逆向，往南）","headingDeg":209,"gradePct":0,"notes":"右轉。過金華街口後 180 度折返","flags":["turn"]},{"fromKm":5.81,"toKm":5.97,"road":"杭州南路（折返後往北）","headingDeg":29,"gradePct":0,"notes":"折返後往北，到愛國東路左轉","flags":["uturn","narrow"]},{"fromKm":5.97,"toKm":6.6,"road":"愛國東路","headingDeg":293,"gradePct":0,"notes":"左轉。中正紀念堂南側","flags":["turn"]},{"fromKm":6.6,"toKm":7.1,"road":"中山南路（往北）","headingDeg":13,"gradePct":0,"notes":"在南門右轉中山南路，經中正紀念堂西側到景福門。7.1 km 關門點","flags":["turn"]},{"fromKm":7.1,"toKm":7.86,"road":"中山南路（景福門以北，逆向）","headingDeg":16,"gradePct":0,"notes":"景福門之後全馬跑者也在這條路上（全馬約 10 km）。7.5 km 水站","flags":["fullMarathon"]},{"fromKm":7.86,"toKm":8.64,"road":"中山北路一段","headingDeg":22,"gradePct":0,"notes":"穿過市民大道高架下","flags":["fullMarathon"]},{"fromKm":8.64,"toKm":9.91,"road":"中山北路二段","headingDeg":358,"gradePct":0,"notes":"楓香林蔭","flags":["fullMarathon"]},{"fromKm":9.91,"toKm":10.95,"road":"中山北路三段","headingDeg":10,"gradePct":0.71,"notes":"10 km 水站。10.65 km 起開始上中山橋。橋前有醫護站","flags":["fullMarathon"]},{"fromKm":10.95,"toKm":11.15,"road":"中山橋","headingDeg":47,"gradePct":0.77,"notes":"第一個坡，橋頂約 11.0 km。11.1 km 關門點。橋北端有多層高架，GPS 可能短暫失準","flags":["climb","fullMarathon","gpsPoor","crowded"]},{"fromKm":11.15,"toKm":11.5,"road":"中山北路四段（機車專用道）","headingDeg":32,"gradePct":-0.8,"notes":"下坡，右彎。半馬走機車專用道，全馬走快車道內側","flags":["descent","turn","narrow"]},{"fromKm":11.5,"toKm":12.72,"road":"北安路（機慢車道）","headingDeg":83,"gradePct":-0.35,"notes":"右轉，緩下後平。12.5 km 水站","flags":["descent","turn","crowded"]},{"fromKm":12.72,"toKm":13.87,"road":"明水路（逆向）","headingDeg":92,"gradePct":0,"notes":"穿過大直橋下","flags":["fullMarathon"]},{"fromKm":13.87,"toKm":15.28,"road":"樂群一路（逆向）","headingDeg":94,"gradePct":0,"notes":"15 km 水站。賽記說到這裡人潮才散開","flags":["fullMarathon"]},{"fromKm":15.28,"toKm":15.66,"road":"樂群一路東段","headingDeg":71,"gradePct":0,"notes":"微左，接堤頂大道","flags":["fullMarathon"]},{"fromKm":15.66,"toKm":16.17,"road":"堤頂大道二段","headingDeg":129,"gradePct":0,"notes":"大右彎，河堤內側道路","flags":["turn","fullMarathon"]},{"fromKm":16.17,"toKm":17.36,"road":"堤頂大道一段","headingDeg":179,"gradePct":0,"notes":"穿過國道 1 號、民權大橋下。全馬在 17.36 km 上環東匝道，半馬直行","flags":["fullMarathon","exposed"]},{"fromKm":17.36,"toKm":18.6,"road":"堤頂大道一段（南段）","headingDeg":162,"gradePct":0,"notes":"17.5 km 水站。17.9 km 關門點（麥帥二橋匝道旁）","flags":["exposed"]},{"fromKm":18.6,"toKm":18.81,"road":"南京東路六段","headingDeg":255,"gradePct":0,"notes":"右轉南京東路六段，準備上麥帥一橋","flags":["turn"]},{"fromKm":18.81,"toKm":19.69,"road":"麥帥一橋","headingDeg":248,"gradePct":0,"notes":"上橋約 300 m，過基隆河後下橋。賽記中最常被提到的難點。坡度是估計值","flags":["climb","descent","exposed"]},{"fromKm":19.69,"toKm":21.0975,"road":"南京東路匝道、南京東路五段到四段","headingDeg":270,"gradePct":0,"notes":"下南京東路匝道，接南京東路五段。最後直線約 1.4 km。20 km 水站在南京東路五段。全馬跑者在另一側車道","flags":["turn","fullMarathon"]}],"elevation":[{"km":0,"m":36},{"km":1,"m":35},{"km":2,"m":35},{"km":3,"m":33},{"km":5,"m":34.5},{"km":6.6,"m":37},{"km":7.1,"m":38},{"km":8.97,"m":35},{"km":9.96,"m":36},{"km":10.95,"m":45.5},{"km":12.03,"m":39},{"km":13,"m":37.5},{"km":14.97,"m":40},{"km":16.96,"m":41.5},{"km":18.81,"m":41.5},{"km":19.11,"m":50.5},{"km":19.39,"m":50.5},{"km":19.69,"m":42},{"km":21.0975,"m":42}],"elevationNote":"全馬官方標高圖的讀值，換算到半馬公里。麥帥一橋的高度是估計值。只用相對值","aidStations":[{"km":5,"place":"中正紀念堂東北側（信義路一段附近）","water":true,"sports":true,"sponge":false,"gel":false,"salt":false,"food":[],"toilet":false,"medical":false},{"km":7.5,"place":"中山南路（景福門北側）","water":true,"sports":true,"sponge":true,"gel":false,"salt":false,"food":[],"toilet":null,"medical":false},{"km":10,"place":"中山北路三段","water":true,"sports":true,"sponge":true,"gel":false,"salt":false,"food":["香蕉","小番茄","花生巧克力牛軋糖","蘇打餅","梅乾","仙楂餅","郭元益造型餅乾"],"toilet":null,"medical":false},{"km":12.5,"place":"北安路（忠烈祠、大直橋附近）","water":true,"sports":true,"sponge":true,"gel":false,"salt":false,"food":[],"toilet":true,"medical":false},{"km":15,"place":"樂群一路（美麗華附近）","water":true,"sports":true,"sponge":false,"gel":false,"salt":false,"food":["香蕉","小番茄","巧克力餅乾","捲心酥","花生巧克力牛軋糖","蘇打餅","煎餅","梅乾","仙楂餅"],"toilet":true,"medical":true},{"km":17.5,"place":"堤頂大道一段","water":true,"sports":true,"sponge":true,"gel":false,"salt":false,"food":[],"toilet":true,"medical":false},{"km":20,"place":"南京東路五段","water":true,"sports":true,"sponge":false,"gel":false,"salt":false,"food":["香蕉","小番茄","巧克力餅乾","捲心酥","蘇打餅","煎餅","梅乾","仙楂餅"],"toilet":false,"medical":false}],"aidStationsNote":"2026 官方「半程馬拉松食物飲水供應表」與半馬路線圖（2026 秩序冊第 13、17 頁）。由圖示判讀，信心：中高。半馬沒有大會能量膠，也沒有鹽。每站都有水和運動飲料。大會鼓勵跑者自備水杯。路線圖另外標出不在水站的醫護站：起點、景福門、中山橋前、15 km、南京東路六段（上麥帥一橋前）、終點。補給站位置以現場實際擺設為準","cutoffs":[{"no":1,"place":"中山南路（景福門圓環）","km":7.1,"clock":"08:15","fromGunSec":4500},{"no":2,"place":"中山北路-中山橋尾","km":11.1,"clock":"08:49","fromGunSec":6540},{"no":3,"place":"堤頂大道-麥帥二橋匝道","km":17.9,"clock":"09:47","fromGunSec":10020},{"no":4,"place":"南京東路四段（終點）","km":21.0975,"clock":"10:00","fromGunSec":10800,"note":"限時 3 小時，從鳴槍算起（2026 簡章）。秩序冊的關門表沒有列終點"}],"cutoffsNote":"2026 秩序冊第 38 頁。秩序冊的時間比簡章晚 15 分鐘，給被人潮卡住、比較晚出發的跑者。關門時間從 07:00 鳴槍算起","sections":[{"id":"city","name":"起跑與古城","fromKm":0,"toKm":7.1},{"id":"north","name":"中山北路與中山橋","fromKm":7.1,"toKm":11.5},{"id":"dazhi","name":"大直到堤頂大道","fromKm":11.5,"toKm":18.6},{"id":"finish","name":"麥帥一橋到終點","fromKm":18.6,"toKm":21.0975}],"bottlenecks":[{"fromKm":0,"toKm":2,"issue":"半馬 19,000 人同一槍起跑。後段分區過起跑線要 7~15 分鐘。前 2 km 很擠，第 1 公里常慢 30 秒以上","years":"2023–2025","confidence":"高"},{"fromKm":5,"toKm":5,"issue":"第一個水站很擠。拿後段的桌子","years":"2024、2025","confidence":"中"},{"fromKm":5.81,"toKm":5.81,"issue":"杭州南路過金華街口後 180° 折返","years":"2025、2026","confidence":"高"},{"fromKm":7.1,"toKm":17.36,"issue":"與全馬同路。比較慢的全馬跑者在你前面，超車時看清楚再換位置","years":"2022–2025","confidence":"中"},{"fromKm":10.65,"toKm":11.5,"issue":"中山橋上人很多。橋尾之後半馬走機車專用道，路比較窄","years":"2024、2025","confidence":"中"},{"fromKm":11.5,"toKm":15.3,"issue":"人潮到樂群一路才散開","years":"2024","confidence":"中"},{"fromKm":18.81,"toKm":19.69,"issue":"麥帥一橋：最後 3 km 的上坡和下坡。賽記中最常被提到的難點","years":"2022–2025","confidence":"中"},{"fromKm":20.9,"toKm":21.0975,"issue":"終點前很擠。過線後還要排隊領完賽禮，約 20 分鐘","years":"2025","confidence":"低"}],"keySectionId":"finish","band":{"marks":[{"km":18.81,"tag":"上橋"},{"km":19.69,"tag":"下橋"}],"shade":{"fromKm":18.81,"toKm":19.69,"label":"麥帥一橋"},"minimalKms":[5,10,15,21.0975]}};
},
"data/half/params.json": function (exports, __require) {
exports.default = {"_note":"半馬的參數。只列和全馬不同的值，其他值用 data/params.json。每一個值整個取代全馬的同名參數（來源、信心度一起換）。研究：research/08-half-marathon.md。","pacing":{"defaultTargetSec":{"value":6000,"source":"輸入欄預設 1:40:00。常見的半馬目標，不是建議值","confidence":"高","note":"輸入欄的預設值"},"defaultStartDelaySec":{"value":180,"source":"research/08-half-marathon.md 第 2 節：半馬 19,000 人。B 區約 1~4 分鐘，C 區約 7~10 分鐘，D 區約 7~15 分鐘（2023~2025 賽記）","confidence":"低","note":"輸入欄的預設值。請依自己的分區修改"},"targetRangeSec":{"value":[3600,10800],"source":"模型的適用範圍 1:00~3:00。半馬 17.9 km 關門時間是鳴槍後 2 小時 47 分","confidence":"高","note":"模型的適用範圍，不是生理數據"},"secondHalfSlowPct":{"value":0.5,"range":[0,3],"source":"research/01-pacing-science.md：均勻或微負分段最快。半馬最後 3 km 有麥帥一橋，坡度已經另外計算","confidence":"中"},"startFirstKmFactor":{"value":1.05,"source":"research/08-half-marathon.md 第 2 節：半馬 19,000 人，賽記第 1 公里常慢 30 秒以上","confidence":"低","note":"第 1 公里的擁擠成本。經驗取值，比全馬的 1.03 大"},"startFirst5kFactor":{"value":1.015,"source":"research/08-half-marathon.md 第 2 節：擁擠到樂群一路才完全散開","confidence":"低"},"goalCheckpointsKm":{"value":[5,10,15],"source":"半馬的 A、B、C 核對點。15 km 之後只剩 6 km，換目標的意義不大","confidence":"中"}},"fueling":{"carbPerHour":{"value":30,"range":[30,60],"source":"research/08-half-marathon.md 第 4 節：Jeukendrup 2014，1~2 小時的比賽每小時最多 30 g，2~3 小時最多 60 g","confidence":"中","note":"目標算的是能量膠加運動飲料的碳水。輸入欄留空時，低於每小時 30 g 才加膠"},"gelWindowKm":{"value":[7.5,17.5],"source":"research/08-half-marathon.md 第 4 節：第一包約在 40~50 分鐘，最後一包不晚於 17.5 km","confidence":"中"},"gelEveryKm":{"value":7.5,"source":"7.5、15 km 各一包，都在水站","confidence":"中"},"carbLoadGPerKgPerDay":{"value":[7,10],"source":"research/08-half-marathon.md 第 4 節：Thomas 2016（ACSM），90 分鐘以下的比賽不需要肝醣超補，賽前 24~36 小時每天每公斤 7~12 g","confidence":"中"}},"prediction":{"reference":{"value":{"distanceM":10000,"param":"ten","label":"10 公里成績","minSec":1500,"maxSec":5400,"vickers":false},"source":"Riegel 公式從 10 公里成績推算半馬（k = 1.06）。Vickers 模型只適用全馬","confidence":"中","note":"目標檢查用的參考成績"}}};
},
"data/half/contingency.json": function (exports, __require) {
exports.default = {"source":"research/05-fueling-contingency.md 意外狀況決策表，改成半馬的距離（research/08-half-marathon.md）","items":[{"id":"cramp-warning","situation":"抽筋前兆","signs":"小腿或大腿跳動、發緊","action":"縮短步幅，提高步頻。跑 2~3 分鐘觀察","paceChange":"立刻慢 10~20 秒/km。A 目標改 B","stopIf":null,"confidence":"中"},{"id":"cramp-full","situation":"完全抽筋","signs":"肌肉鎖死，不能跑","action":"停到路邊，靜態伸展 20~30 秒，重複到鬆開（1~3 分鐘）。走 30~60 秒","paceChange":"慢 10~15 秒/km，2~3 km 不回原速。抽筋 3 次就改跑走","stopIf":"無法行走、疑似拉傷、合併意識混亂或嘔吐","confidence":"中（伸展是高）"},{"id":"fast-start","situation":"起跑太快","signs":"前 5 km 比計畫快 5 秒/km 以上，呼吸急促","action":"下一公里回到計畫配速","paceChange":"前 5 km 每公里快 10 秒以上時，到 10 km 前每公里慢 3~5 秒","stopIf":null,"confidence":"中"},{"id":"behind-checkpoint","situation":"檢查點落後","signs":"5 km、10 km、15 km 晚於計畫","action":"先看費力感。輕鬆才追","paceChange":"15 km 前每公里最多快 3 秒。追不回就降一級目標","stopIf":null,"confidence":"低~中"},{"id":"wall","situation":"能量不足","signs":"同樣費力但每公里掉 10~15 秒、腿重、很餓、頭暈","action":"吃一包膠配水。之後每站喝運動飲料","paceChange":"主動慢 15~20 秒/km。2 km 沒有好轉就改成跑走","stopIf":"站不穩、意識混亂、停下後仍暈或吐","confidence":"中"},{"id":"side-stitch","situation":"側腹痛","signs":"肋骨下緣局部尖銳痛","action":"深而慢地呼吸，按壓痛點，身體略前彎，伸展痛的一側","paceChange":"慢 15~20 秒/km，持續 2~3 分鐘。緩解後回到配速","stopIf":"痛不退，而且合併胸痛或呼吸困難","confidence":"中"},{"id":"nausea","situation":"噁心、腹脹","signs":"胃有水聲、想吐","action":"下一包膠延後 10~15 分鐘。只喝小口水","paceChange":"慢 10~15 秒/km 到緩解。之後吃半包膠配水","stopIf":"反覆嘔吐、嘔吐物帶血、合併頭痛與浮腫","confidence":"中"},{"id":"toilet","situation":"需要上廁所","signs":"強烈便意","action":"找最近的流動廁所，越早越好","paceChange":"損失 1~4 分鐘。每公里最多追 3 秒，追不回就降一級目標","stopIf":"血便、劇烈腹痛","confidence":"低"},{"id":"blister","situation":"水泡熱點","signs":"腳的某一點灼熱","action":"到醫護站貼布或塗凡士林（1~2 分鐘）","paceChange":"不追時間","stopIf":"跑姿改變到關節痛","confidence":"低~中"},{"id":"chafing","situation":"磨擦","signs":"腋下、大腿內側、乳頭刺痛","action":"到醫護站要凡士林","paceChange":"不變","stopIf":null,"confidence":"低"},{"id":"shoelace","situation":"鞋帶鬆","signs":"鞋子變鬆、鞋帶甩動","action":"停到路邊綁好，打雙結（20~30 秒）","paceChange":"不追時間","stopIf":null,"confidence":"低"},{"id":"dropped-gel","situation":"掉了能量膠","signs":null,"action":"人多時不回頭撿。之後兩站各喝一杯運動飲料。備用膠提前吃","paceChange":"不變","stopIf":null,"confidence":"低"},{"id":"missed-station","situation":"錯過水站","signs":null,"action":"下一站拿兩杯（水和運動飲料）。不要一次喝下兩倍的量","paceChange":"不變","stopIf":null,"confidence":"低"},{"id":"watch-failure","situation":"手錶或 GPS 失效","signs":"配速亂跳、距離不準、黑屏","action":"改用配速手環、大會公里牌和手動分段。中山橋北端有多層高架，GPS 會短暫失準","paceChange":"以公里牌為準，依費力感跑","stopIf":null,"confidence":"低"},{"id":"heat","situation":"熱壓力","signs":"同配速心率比平常高 5~10 下並持續上升、頭痛、發冷起雞皮疙瘩","action":"每站喝水，並把水淋在頭、頸、前臂。跑陰影側","paceChange":"慢 10~20 秒/km，降一級目標","stopIf":"意識混亂、步態不穩、暈厥、持續嘔吐","confidence":"高"},{"id":"cold-rain","situation":"冷雨、失溫","signs":"發抖停不下來、手指不靈活、講話含糊、動作笨拙","action":"只要能跑就繼續慢跑產熱。吃碳水。向醫護站要保溫毯。起跑前穿拋棄式雨衣，濕冷天戴薄手套，終點立刻換乾衣","paceChange":"不要改用走的，除非不得已","stopIf":"發抖停止但更冷、意識遲鈍、站不穩","confidence":"中"},{"id":"overhydration","situation":"喝太多水（低血鈉）","signs":"腹脹、手指腫、頭痛、噁心","action":"停止喝水。找醫護","paceChange":"改用走的到醫護站","stopIf":"意識混亂、嘔吐、抽搐","confidence":"高"},{"id":"cardiac","situation":"心臟紅旗","signs":"胸痛或胸悶、痛放射到手臂或下巴、心悸合併頭暈、快要暈倒","action":"立刻停下。叫醫護","paceChange":null,"stopIf":"一律停賽","confidence":"高"},{"id":"neuro","situation":"神經紅旗","signs":"意識混亂、步態蹣跚、講話含糊、抽搐","action":"立刻停下。叫醫護","paceChange":null,"stopIf":"一律停賽","confidence":"高"},{"id":"fall","situation":"跌倒","signs":"擦傷、撞擊","action":"移到路邊，檢查頭、手腕、膝蓋","paceChange":"走 30 秒再跑","stopIf":"撞到頭、頭暈、關節不能承重","confidence":"低"}]};
},
"data/half/strategy.json": function (exports, __require) {
exports.default = {"updated":"2026-12-17","headline":"前 2 公里接受人多，7~18 公里穩定巡航，麥帥一橋放掉幾秒，最後 1.2 公里直線才用力。","principles":[{"title":"用均勻的體感強度跑，不用均勻的配速","text":"中山橋和麥帥一橋上坡時，配速自然變慢。下坡時拿回來。逐公里表已經把這些算進去。","evidence":"Minetti 2002 的坡度能量成本。2022~2025 的半馬賽記最常提到的難點是麥帥一橋。","confidence":"中"},{"title":"前 5 公里不可以快","text":"半馬比全馬短，但起跑太快一樣會在後段付出代價。第 1 公里因為人多而慢是正常的，不要在第 2~5 公里追回來。","evidence":"Deaner 2015。半馬賽記：第 1 公里常慢 30 秒以上（19,000 人同一槍起跑）。","confidence":"中"},{"title":"計畫後半和前半差不多","text":"均勻或稍微負分段的成績最好。計畫設定後半慢 0.5%，而且最後 3 公里有麥帥一橋，所以 18~20 公里本來就會慢一點。","evidence":"research/01-pacing-science.md。","confidence":"中"},{"title":"以公里牌為準，不以手錶距離為準","text":"手錶在這個賽道通常顯示約 21.3 公里。手錶的平均配速要比公里牌配速快約 2~3 秒，才會準時到終點。每 5 公里用手環核對累計時間。","evidence":"2024 半馬賽記手錶 21.31 公里。多篇賽記提到手錶距離比較長。","confidence":"中"},{"title":"補給比全馬少，但要提早吃","text":"半馬約 1.5~2.5 小時。研究建議每小時最多 30~60 克碳水。大會不發能量膠，請自己帶。","evidence":"Jeukendrup 2014。2026 官方半馬供應表。","confidence":"中"}],"fuelCaution":"半馬沒有大會能量膠，也沒有鹽。計畫在 7.5、15 公里各吃一包，每包都配水。2 小時 30 分以上的目標才會多加一包。平常練跑沒有吃過膠的人，比賽日不要第一次吃，喝運動飲料就好。腸胃不適時跳過下一包。","sections":{"city":{"name":"起跑與古城","headline":"忍住。前 2 公里接受人多。","points":["半馬 19,000 人同一槍起跑。後段分區過起跑線要 7~15 分鐘。關門時間從 07:00 鳴槍算起。","第 1 公里人多，會慢 15~40 秒。接受它。不要在人群裡左右穿插，那會多跑距離也多花力氣。","仁愛路有貓眼石。下雨時標線和人孔蓋會滑。","0~5 公里沒有水站。第一個水站在 5 公里，一定很擠。拿水站後段的桌子。","5.8 公里在杭州南路過金華街口後 180 度折返。減速通過，走內側。","7.1 公里景福門是第一個關門點（08:15）。景福門之後全馬跑者也在同一條路上。"]},"north":{"name":"中山北路與中山橋","headline":"穩定巡航。和全馬跑者共用道路。","points":["7.1 公里起比較慢的全馬跑者在你前面。超車時先看清楚，再換位置。","7.5 公里吃第一包能量膠，配水。","10.65~11.0 公里上中山橋，爬升約 10 公尺。這一公里慢 5~10 秒是計畫內的。過橋後的下坡自然放開，不要衝。","11.1 公里中山橋尾是第二個關門點（08:49）。之後半馬走機車專用道，路比較窄。"]},"dazhi":{"name":"大直到堤頂大道","headline":"人潮散開。這是全場最容易維持配速的路段。","points":["北安路到樂群一路往東，路平。賽記說到樂群一路人潮才散開。","15 公里吃第二包能量膠，配水。","15 公里檢查：累計時間落後 A 目標超過 60 秒，就改成 B 目標。","堤頂大道往南，沒有遮蔽。有風時跟在別人後面。","17.36 公里全馬跑者往左上環東匝道。半馬直行。","17.9 公里麥帥二橋匝道旁是最後一個關門點（09:47）。"]},"finish":{"name":"麥帥一橋到終點","headline":"上橋放掉幾秒，下橋之後才用力。","points":["18.6 公里右轉南京東路六段，接著上麥帥一橋。上坡約 300 公尺。縮小步幅，維持呼吸強度，不看配速。","過基隆河之後下橋，接南京東路匝道。放鬆讓重力帶，步頻加快，不要衝。下雨時小心滑。","20 公里水站在南京東路五段。不吃膠，喝一口水就好。","南京東路最後直線約 1.4 公里。還有力氣，從 20 公里開始加快。全馬跑者在分隔島另一側。","終點在南京東路四段，健康路口之前。過線後繼續走，不要停在終點線上。"]}},"pacers":{"text":"2026 秩序冊只提到全馬的破三配速列車，沒有公布半馬的配速員。過去年份的半馬配速員照大會時間配速（賽記）。","tips":["有配速員時，跟著氣球也要每 5 公里用自己的手環核對。","氣球是大會時間。你的晶片時間還要扣掉起跑延遲。"],"confidence":"低"},"startZone":{"text":"成績以晶片時間計算，關門時間以大會時間（07:00 鳴槍）計算。賽記的起跑延遲：B 區約 1~4 分鐘，C 區約 7~10 分鐘，D 區約 7~15 分鐘。在「起跑延遲」欄填你預估的秒數。","action":"06:40 前進起跑區，站在你的分區前段。","confidence":"低"},"finalWeek":[{"day":"12/15（二）~12/16（三）","text":"跑量是高峰週的 50%~60%。安排一次短的比賽配速刺激：3~4 趟 1 公里。"},{"day":"12/17（四）","text":"輕鬆跑或休息。今天起 21:30 前就寢。核對 2026 秩序冊的補給站和起跑分區。"},{"day":"12/18（五）","text":"正常吃，碳水多一點。半馬不需要全馬的肝醣超補。領物時走路量要少。"},{"day":"12/19（六）","text":"休息，或 20 分鐘輕鬆跑加 4 次 15 秒加速跑。晚餐碳水多一點，低纖維。重新看一次天氣預報。準備裝備、別好號碼布、數好能量膠。"},{"day":"規則","text":"這一週不做新的肌力訓練，不跑長距離，不補課。不穿新鞋，不吃沒吃過的東西。"}],"raceMorning":[{"time":"04:00~04:15","text":"起床。喝 300~500 毫升水或運動飲料。"},{"time":"04:15~04:45","text":"早餐：每公斤體重 1~2 克碳水，低脂低纖維。吃平常長跑前吃的東西。"},{"time":"04:45~05:30","text":"第一次上廁所。塗凡士林、穿裝備、確認能量膠數量。"},{"time":"05:30~06:00","text":"出門到會場。捷運的首班車時間請看臺北捷運的公告。"},{"time":"06:00~06:25","text":"寄物（05:00~06:30，松智路、松壽路）。咖啡因每公斤體重 1.5~2 毫克（平常有喝才喝）。"},{"time":"06:25~06:40","text":"第二次上廁所。排隊時間要算進去。"},{"time":"06:40~06:55","text":"進起跑區。穿拋棄式雨衣保暖。小口喝水，總量不超過 200 毫升。熱身用原地動態活動代替慢跑。"},{"time":"07:00","text":"鳴槍。過起跑線時按下手錶。第 1 公里慢 15~40 秒是正常的。"},{"time":"完賽後","text":"領完賽禮後往西走。寄物在南京東路（捷運小巨蛋站 2 號出口到敦化北路）和敦化北路慢車道，08:30~10:30。近的捷運站是南京三民站和小巨蛋站。"}],"gear":{"always":["號碼布（晶片在背面）和別針或號碼帶","比賽鞋和薄的合成纖維襪","能量膠：計畫包數再加 1 包備用。大會不發膠","手錶充滿電。配速手環封好膠","凡士林或防磨膏：胸、腋下、大腿內側、腳趾","寄物袋：整套乾衣物、乾襪、外套、毛巾"],"rain":["拋棄式輕便雨衣：起跑區穿，鳴槍前才脫。不要丟在跑道上","有帽簷的帽子：擋雨","凡士林加量。雨天磨擦更嚴重","薄手套（可選）：濕冷時手指會不靈活，撕能量膠會變難","鞋帶打雙結","完賽後立刻換乾衣服。濕冷時完賽後最容易失溫"],"rainRunning":["標線、人孔蓋、金屬伸縮縫在下雨時很滑。轉彎前減速。","風險最高的地點：5.8 公里杭州南路折返、11.1~11.5 公里中山橋下橋右彎、19.4~19.7 公里麥帥一橋下橋和匝道。","雨天不會讓你變慢很多。冷才會。只要持續跑就能維持體溫。"]},"mental":["把比賽切成四段。每次只想目前這一段的工作。","15 公里之後只數下一個水站：每 2.5 公里一個小目標。","上麥帥一橋時只看前面 10 公尺的路面。橋頂就是最後的難點。","注意力放在自己的動作：步頻、放鬆肩膀、呼吸。"],"gaps":["補給站內容來自 2026 官方半馬供應表的圖示判讀。半馬沒有大會能量膠。","起跑分區的成績門檻沒有公布。請看號碼布。","麥帥一橋的坡度沒有官方資料，計畫用的是估計值（約 3%，約 9 公尺）。","終點線的確切位置沒有公布。計畫以量出來的 21.0975 公里為終點，誤差約 ±0.3 公里。","補給站在道路哪一側不明。","天氣預報需要在 12/19 更新。"]};
},
"src/domain/params.js": function (exports, __require) {
// Race parameters: the shared parameters (data/params.json) with the overrides of one race on top. Pure.

/**
 * Two-level merge: each group of the overlay (pacing, fueling, ...) replaces whole parameters in that group.
 * A parameter is an object with a value, a source and a confidence, so it is replaced as one piece:
 * the source of an overridden value never stays behind with a new value.
 * Keys of the overlay that start with "_" (notes for people) are left out.
 */
function mergeParams(base, overlay = {}) {
  const out = { ...base };
  for (const [group, params] of Object.entries(overlay)) {
    if (group.startsWith('_')) continue;
    if (params === null || typeof params !== 'object' || Array.isArray(params)) {
      out[group] = params;
      continue;
    }
    const merged = { ...(base[group] ?? {}) };
    for (const [key, param] of Object.entries(params)) if (!key.startsWith('_')) merged[key] = param;
    out[group] = merged;
  }
  return out;
}

exports.mergeParams = mergeParams;
},
"src/data.js": function (exports, __require) {
// All data files, one set for each race. The build script inlines these imports, so dist/index.html
// needs no network request (file:// would block one).
//   full: data/*.json
//   half: data/half/*.json, with data/half/params.json as overrides on top of data/params.json
// The weather is the same for both races.
const __imp0 = __require("data/course.json"); const course = __imp0.default;
const __imp1 = __require("data/params.json"); const params = __imp1.default;
const __imp2 = __require("data/weather.json"); const weather = __imp2.default;
const __imp3 = __require("data/contingency.json"); const contingency = __imp3.default;
const __imp4 = __require("data/strategy.json"); const strategy = __imp4.default;
const __imp5 = __require("data/half/course.json"); const halfCourse = __imp5.default;
const __imp6 = __require("data/half/params.json"); const halfParams = __imp6.default;
const __imp7 = __require("data/half/contingency.json"); const halfContingency = __imp7.default;
const __imp8 = __require("data/half/strategy.json"); const halfStrategy = __imp8.default;
const __imp9 = __require("src/domain/params.js"); const { mergeParams } = __imp9;
const __imp10 = __require("src/race.js"); const { DEFAULT_RACE, isRace } = __imp10;

const datasets = {
  full: { race: 'full', course, params, weather, contingency, strategy },
  half: { race: 'half', course: halfCourse, params: mergeParams(params, halfParams), weather, contingency: halfContingency, strategy: halfStrategy },
};

/** The data of one race. An unknown id gives the full marathon. */
const dataFor = (race) => datasets[isRace(race) ? race : DEFAULT_RACE];

/** The full marathon data (the default race). */
const data = datasets.full;

exports.datasets = datasets;
exports.dataFor = dataFor;
exports.data = data;
},
"src/domain/fuel-model.js": function (exports, __require) {
// Fueling plan from a race plan. Pure function over the plan and parsed course/params.
const __imp0 = __require("src/domain/pace-model.js"); const { timeAtKm } = __imp0;
const __imp1 = __require("src/domain/time.js"); const { formatClock } = __imp1;

const isPos = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;
const EPS = 1e-9;

/** Spread count gels evenly over candidate km values (inclusive ends), one per station. */
function spreadGels(candidates, count) {
  if (count <= 0) return [];
  if (count >= candidates.length) return [...candidates];
  if (count === 1) return [candidates.at(-1)];
  const first = candidates[0];
  const last = candidates.at(-1);
  const picked = [];
  for (let i = 0; i < count; i++) {
    const ideal = first + ((last - first) * i) / (count - 1);
    // Nearest unused station; ties go to the later one.
    const options = candidates.filter((km) => !picked.includes(km));
    picked.push(options.reduce((best, km) => (Math.abs(km - ideal) <= Math.abs(best - ideal) ? km : best)));
  }
  return picked.sort((a, b) => a - b);
}

/** Aid station km inside [fromKm, toKm]. */
const inWindow = (kms, fromKm, toKm) => kms.filter((km) => km >= fromKm - EPS && km <= toKm + EPS);

/** True when km lies on the every-`stepKm` rhythm that starts at fromKm. */
const onRhythm = (km, fromKm, stepKm) => {
  const n = (km - fromKm) / stepKm;
  return Math.abs(n - Math.round(n)) * stepKm < 1e-6;
};

/**
 * Gel stations: a fixed rhythm (one gel every gelEveryKm from the window start), plus fill gels
 * only when gels and sports drink together stay below the carb target.
 * Carbs of a gel set = gels × gelCarbG + (aid stations without a gel) × drinkCarbG.
 * Returns { gelKm, rhythmKm, fillKm, short } where short means even every window station is not enough.
 */
function pickGelStations({ stationKms, fromKm, toKm, everyKm, gelCarbG, drinkCarbG, targetG }) {
  const windowKm = inWindow(stationKms, fromKm, toKm);
  const rhythmKm = windowKm.filter((km) => onRhythm(km, fromKm, everyKm));
  const rest = windowKm.filter((km) => !rhythmKm.includes(km));
  const carbs = (gels) => gels * gelCarbG + (stationKms.length - gels) * drinkCarbG;
  for (let k = 0; k <= rest.length; k++) {
    if (carbs(rhythmKm.length + k) >= targetG - EPS) {
      const fillKm = spreadGels(rest, k);
      return { gelKm: [...rhythmKm, ...fillKm].sort((a, b) => a - b), rhythmKm, fillKm, short: false };
    }
  }
  return { gelKm: [...windowKm], rhythmKm, fillKm: [...rest], short: true };
}

/** Build the fuel plan. Weight-based numbers are null when weightKg is missing. */
function buildFuelPlan(plan, course, params) {
  const F = params.fueling;
  const inp = plan.inputs;
  const warnings = [];
  const hours = plan.targetSec / 3600;
  // Fill gels start below this g/h (gels + sports drink). Without the runner's own value, the
  // lower end of the research range: the 5 km rhythm already lands inside 50~60 g/h for most targets.
  const carbTargetIsDefault = inp.carbPerHour == null;
  const carbTargetPerHour = inp.carbPerHour ?? F.carbPerHour.range[0];
  const gelCarbG = inp.gelCarbG ?? F.gelCarbG.value;
  const drinkCarbPerStationG = F.sportsDrinkCarbPerStationG.value;
  if (!isPos(carbTargetPerHour) || !isPos(gelCarbG)) throw new RangeError('carbPerHour and gelCarbG must be positive');

  const [fromKm, toKm] = F.gelWindowKm.value;
  const stationKms = course.aidStations.map((a) => a.km);
  const { gelKm, rhythmKm, fillKm, short } = pickGelStations({
    stationKms,
    fromKm,
    toKm,
    everyKm: F.gelEveryKm.value,
    gelCarbG,
    drinkCarbG: drinkCarbPerStationG,
    targetG: carbTargetPerHour * hours,
  });
  if (short) {
    warnings.push(`就算 ${fromKm}～${toKm} km 的 ${gelKm.length} 個水站都吃膠，加上運動飲料也到不了每小時 ${carbTargetPerHour} g。計畫只排 ${gelKm.length} 包，請改用碳水較多的能量膠。`);
  }
  const gelCount = gelKm.length;
  const carbFromGelsPerHour = (gelCount * gelCarbG) / hours;
  const carbFromDrinkPerHour = ((stationKms.length - gelCount) * drinkCarbPerStationG) / hours;

  const startClock = course.startClock;
  const stations = course.aidStations.map((a) => {
    const etaChipSec = timeAtKm(plan, a.km);
    const gel = gelKm.includes(a.km);
    return {
      km: a.km,
      place: a.place,
      etaChipSec,
      clockTime: formatClock(startClock, etaChipSec + inp.startDelaySec),
      drink: gel && F.gelWithWater.value ? 'water' : 'sports',
      gel,
      official: a,
    };
  });

  const bw = isPos(inp.weightKg) ? inp.weightKg : null;
  const range = (perKg) => perKg.map((x) => Math.round(x * bw));
  let caffeineMg = null;
  if (bw) {
    const total = Math.round(Math.min(F.caffeineMgPerKg.value * bw, F.caffeineMaxMg.value));
    caffeineMg = { total, preRace: Math.min(total, Math.round(F.caffeinePreRaceMgPerKg.value * bw)) };
  }

  return {
    gelCount,
    carbPerHourActual: carbFromGelsPerHour + carbFromDrinkPerHour,
    carbFromGelsPerHour,
    carbFromDrinkPerHour,
    drinkCarbPerStationG,
    carbTargetPerHour,
    carbTargetIsDefault,
    gelKm,
    rhythmKm,
    fillKm,
    stations,
    caffeineMg,
    fluidMlPerHour: [...F.fluidMlPerHour.value],
    sodiumMgPerHour: [...F.sodiumMgPerHour.value],
    carbLoadGPerDay: bw ? range(F.carbLoadGPerKgPerDay.value) : null,
    breakfastCarbG: bw ? range(F.breakfastGPerKg.value) : null,
    warnings,
  };
}

exports.spreadGels = spreadGels;
exports.pickGelStations = pickGelStations;
exports.buildFuelPlan = buildFuelPlan;
},
"src/domain/band-config.js": function (exports, __require) {
// Custom wristband configuration: the choices a runner has, how they are read from raw strings
// (the form and the URL) and the error text for bad input. Pure functions, no DOM.
//
// A configuration is { rows, kms, columns, widthMm, notes }:
//   rows     which rows the band has: one of ROW_MODES
//   kms      the km values of a free list (used when rows is 'list', otherwise empty)
//   columns  the column ids that are on, in the fixed order of COLUMNS
//   widthMm  28 or 40
//   notes    what the note column may say: 'all' (places, plan checkpoints, uphills) or 'place' (place names only)
// The presets of the wristband view are fixed configurations of this same shape. The custom band always uses 'all'.

/** The full-marathon finish: the default for the largest km a free list may hold. A test keeps it equal to the course. */
const MARATHON_KM = 42.195;
// The most km values a free list may hold: one per km marker.
const MAX_LIST_ITEMS = 44;

/** Row sets: every km / every 5 km / key points / only gel aid stations / a list the runner types. */
const ROW_MODES = ['km', '5k', 'key', 'gel', 'list'];
const DEFAULT_ROWS = '5k';

/** Columns in print order. `code` is the letter used in the URL. */
const COLUMNS = [
  { id: 'km', code: 'k' },
  { id: 'timeA', code: 'a' },
  { id: 'timeB', code: 'b' },
  { id: 'pace', code: 'p' },
  { id: 'gel', code: 'g' },
  { id: 'note', code: 'n' },
];
const COLUMN_IDS = COLUMNS.map((c) => c.id);
const CODE_OF = Object.fromEntries(COLUMNS.map((c) => [c.id, c.code]));
const ID_OF = Object.fromEntries(COLUMNS.map((c) => [c.code, c.id]));
const DEFAULT_COLUMNS = ['km', 'timeA', 'gel'];

/** Band widths in mm, as strings (the form and URL values). */
const WIDTHS = ['28', '40'];
const DEFAULT_WIDTH = WIDTHS[0];

const ERR_COLUMNS_NEEDED = '「公里」和「A 時間」至少要開一個';
const ERR_COLUMNS_UNKNOWN = '欄位代碼不正確';
const ERR_LIST_BLANK = '請輸入公里數，用逗號隔開，例如 5, 10, 15, 20';

/** Column ids in canonical order -> URL code such as "kag". */
const columnsCode = (columns) => COLUMNS.filter((c) => columns.includes(c.id)).map((c) => c.code).join('');
const DEFAULT_COLUMNS_CODE = columnsCode(DEFAULT_COLUMNS);

/**
 * Column code text -> column ids. Letters may come in any order; repeats are fine.
 * @returns {{columns: string[]} | {error: string}}
 */
function parseColumns(text) {
  const letters = [...String(text ?? '').trim().toLowerCase()];
  if (letters.some((c) => !ID_OF[c])) return { error: ERR_COLUMNS_UNKNOWN };
  const columns = COLUMN_IDS.filter((id) => letters.includes(CODE_OF[id]));
  if (!columns.includes('km') && !columns.includes('timeA')) return { error: ERR_COLUMNS_NEEDED };
  return { columns };
}

const NUMBER = /^(\d+\.?\d*|\.\d+)$/;
// Commas (ASCII and full width), the enumeration comma, semicolons and spaces all separate values.
const SEPARATORS = /[,，、;；\s]+/;
const round3 = (x) => Number(x.toFixed(3));
// A value up to 50 m past the finish (for example 21.1 for 21.0975) means the finish.
const KM_TOLERANCE = 0.05;

/**
 * Free list text -> km values, sorted and without repeats. Every value must be above 0 and at most maxKm (the race distance).
 * @returns {{kms: number[]} | {error: string}} the error names the first bad value
 */
function parseKmList(text, maxKm = MARATHON_KM) {
  const parts = String(text ?? '').split(SEPARATORS).filter(Boolean);
  if (parts.length === 0) return { error: ERR_LIST_BLANK };
  const kms = [];
  for (const part of parts) {
    if (!NUMBER.test(part)) return { error: `「${part}」不是數字` };
    const km = round3(Number(part));
    if (km <= 0) return { error: `「${part}」要大於 0` };
    if (km > maxKm + KM_TOLERANCE) return { error: `「${part}」超過全程 ${maxKm} 公里` };
    kms.push(Math.min(km, maxKm));
  }
  const sorted = [...new Set(kms)].sort((a, b) => a - b);
  if (sorted.length > MAX_LIST_ITEMS) return { error: `最多 ${MAX_LIST_ITEMS} 個公里數，現在有 ${sorted.length} 個` };
  return { kms: sorted };
}

/** The list as it is written into a URL: sorted values joined with "_" (a character URLSearchParams keeps as it is). */
const encodeKmList = (kms) => kms.join('_');

/** A URL list value -> list text for the input box, or '' when it is not a valid list. */
function decodeKmList(urlValue, maxKm = MARATHON_KM) {
  const r = parseKmList(String(urlValue ?? '').replace(/_/g, ','), maxKm);
  return r.kms ? r.kms.join(', ') : '';
}

/**
 * Raw custom values (strings, as read from the form or the URL) -> the same values with every bad one
 * replaced by its default. Used when a link or the saved state is read: a bad value never raises an error.
 */
function normalizeCustomRaw(raw = {}, maxKm = MARATHON_KM) {
  const rows = ROW_MODES.includes(raw.bandRows) ? raw.bandRows : DEFAULT_ROWS;
  const listOk = parseKmList(raw.bandList, maxKm).kms;
  const cols = parseColumns(raw.bandCols).columns;
  return {
    bandRows: rows === 'list' && !listOk ? DEFAULT_ROWS : rows,
    bandList: listOk ? listOk.join(', ') : '',
    bandCols: cols ? columnsCode(cols) : DEFAULT_COLUMNS_CODE,
    bandWidth: WIDTHS.includes(String(raw.bandWidth)) ? String(raw.bandWidth) : DEFAULT_WIDTH,
  };
}

/** The columns that are drawn: with rows 'gel' every row is a gel row, so the gel column adds nothing. */
const effectiveColumns = (config) => (config.rows === 'gel' ? config.columns.filter((c) => c !== 'gel') : config.columns);

/**
 * Parsed view settings (the `view` object of the input schema) -> a configuration.
 * Missing or inconsistent values take their defaults, so any view gives a drawable configuration.
 */
function customConfig(view = {}) {
  const kms = Array.isArray(view.bandList) ? view.bandList : [];
  const wanted = ROW_MODES.includes(view.bandRows) ? view.bandRows : DEFAULT_ROWS;
  const columns = Array.isArray(view.bandCols) && view.bandCols.length ? COLUMN_IDS.filter((id) => view.bandCols.includes(id)) : [...DEFAULT_COLUMNS];
  return {
    rows: wanted === 'list' && kms.length === 0 ? DEFAULT_ROWS : wanted,
    kms: wanted === 'list' ? kms : [],
    columns,
    widthMm: Number(view.bandWidth) === 40 ? 40 : 28,
    notes: 'all',
  };
}

/** Is this raw state using the custom band (as the first or the second strip)? */
const usesCustom = (raw = {}) => raw.bandStyle === 'custom' || raw.bandStyle2 === 'custom';

exports.MARATHON_KM = MARATHON_KM;
exports.MAX_LIST_ITEMS = MAX_LIST_ITEMS;
exports.ROW_MODES = ROW_MODES;
exports.DEFAULT_ROWS = DEFAULT_ROWS;
exports.COLUMNS = COLUMNS;
exports.COLUMN_IDS = COLUMN_IDS;
exports.DEFAULT_COLUMNS = DEFAULT_COLUMNS;
exports.WIDTHS = WIDTHS;
exports.DEFAULT_WIDTH = DEFAULT_WIDTH;
exports.columnsCode = columnsCode;
exports.DEFAULT_COLUMNS_CODE = DEFAULT_COLUMNS_CODE;
exports.parseColumns = parseColumns;
exports.parseKmList = parseKmList;
exports.encodeKmList = encodeKmList;
exports.decodeKmList = decodeKmList;
exports.normalizeCustomRaw = normalizeCustomRaw;
exports.effectiveColumns = effectiveColumns;
exports.customConfig = customConfig;
exports.usesCustom = usesCustom;
},
"src/domain/input-schema.js": function (exports, __require) {
// User-input boundary: raw form strings -> buildPlan inputs, with Chinese error messages.
// Pure functions; no DOM. Raw values are always strings so a half-typed value can be kept and shown.
const __imp0 = __require("src/domain/time.js"); const { parseTime, formatTime } = __imp0;
const __imp1 = __require("src/domain/weather-effect.js"); const { courseWindow } = __imp1;
const __imp2 = __require("src/domain/band-config.js"); const { ROW_MODES, DEFAULT_ROWS, WIDTHS, DEFAULT_WIDTH, DEFAULT_COLUMNS_CODE, parseColumns, columnsCode, parseKmList, encodeKmList, decodeKmList, normalizeCustomRaw, usesCustom, MARATHON_KM } = __imp2;

// Wristband input: a view setting, never passed to buildPlan.
const DEFAULT_WRIST_MM = 170;
const WRIST_MIN_MM = 140;
const WRIST_MAX_MM = 220;

const isBlank = (s) => s === undefined || s === null || String(s).trim() === '';
const round = (x, d) => Number(x.toFixed(d));
const show = (x, d) => (typeof x === 'number' && Number.isFinite(x) ? String(round(x, d)) : '');

/**
 * Field specs and parsing for the given params and weather.
 * field: { key, param, group, kind: 'time'|'number'|'choice', target, required, min, max, default, forecast?, scope?, integer?, choices? }
 *  - param: short query-string name
 *  - target: key in the buildPlan inputs object, or in the view object when scope is 'view'
 *  - scope 'view': a display setting (the wristband wrist size and styles). parse returns it in `view`, not in `inputs`
 *  - kind 'choice': the value must be one of `choices` (strings). Used for the wristband styles.
 *  - kind 'flags': a column code such as "kag" (custom band columns). kind 'kmlist': a free list of km values.
 *  - when(raw): the field is only checked and only written to a query while this is true
 *  - forecast: true when the default comes from the forecast; a blank or unchanged value is then
 *    left out of the inputs, so buildPlan uses the full-precision forecast.
 * options.course: the course of the race. It gives the weather hours (weatherWindow) and the largest km of a band list.
 *  The default target time and start delay come from params.pacing, the reference race from params.prediction.reference.
 * options.bandStyles: ids of the wristband styles. Without them the style fields and the custom band fields are left out.
 *  The first id is the default style. The second style is optional: blank means "the same style twice".
 *  The custom band fields (rows, list, cols, bw) are view settings too. Their rules live in band-config.js.
 *
 * Reading a query (fromQuery, also the saved state) never raises an error: a value that is not valid, such as the
 * id of a style that no longer exists, is replaced by the default. parse (live form values) reports errors.
 */
function createInputSchema(params, weather, { bandStyles = [], course = null } = {}) {
  const win = courseWindow(weather, course);
  const maxKm = course?.distanceKm ?? MARATHON_KM;
  const ref = params.prediction.reference.value;
  const [minT, maxT] = params.pacing.targetRangeSec.value;
  const [minS, maxS] = params.pacing.secondHalfSlowPct.range;
  const F = params.fueling;

  const fields = [
    { key: 'targetTime', param: 't', group: 'goal', kind: 'time', target: 'targetSec', required: true, min: minT, max: maxT, default: formatTime(params.pacing.defaultTargetSec.value) },
    { key: 'startDelaySec', param: 'delay', group: 'goal', kind: 'number', target: 'startDelaySec', required: true, min: 0, max: 1800, default: String(params.pacing.defaultStartDelaySec.value) },
    { key: 'secondHalfSlowPct', param: 'slow', group: 'goal', kind: 'number', target: 'secondHalfSlowPct', required: true, min: minS, max: maxS, default: String(params.pacing.secondHalfSlowPct.value) },
    { key: 'baselineTempC', param: 'base', group: 'weather', kind: 'number', target: 'baselineTempC', required: true, min: -10, max: 40, default: String(params.temperature.baselineTempC.value) },
    { key: 'tempC', param: 'temp', group: 'weather', kind: 'number', target: 'tempC', forecast: true, min: -10, max: 45, default: show(win.tempC, 1) },
    { key: 'windMs', param: 'wind', group: 'weather', kind: 'number', target: 'windMs', forecast: true, min: 0, max: 25, default: show(win.windMs, 1) },
    { key: 'windFromDeg', param: 'dir', group: 'weather', kind: 'number', target: 'windFromDeg', forecast: true, min: 0, max: 360, default: show(win.windFromDeg, 0) },
    { key: 'weightKg', param: 'kg', group: 'runner', kind: 'number', target: 'weightKg', min: 30, max: 150, default: '' },
    // The reference race for the goal check: a half marathon for the full, a 10 km for the half. label names it.
    { key: 'refTime', param: ref.param, group: 'runner', kind: 'time', target: 'refSec', min: ref.minSec, max: ref.maxSec, default: '', label: ref.label },
    // Weekly km only feeds the Vickers model (full marathon).
    ...(ref.vickers ? [{ key: 'weeklyKm', param: 'wk', group: 'runner', kind: 'number', target: 'weeklyKm', min: 5, max: 250, default: '' }] : []),
    // Blank by default: the fuel model then adds gels only below the lower end of the research range.
    { key: 'carbPerHour', param: 'carb', group: 'fuel', kind: 'number', target: 'carbPerHour', min: 10, max: 120, default: '' },
    { key: 'gelCarbG', param: 'gel', group: 'fuel', kind: 'number', target: 'gelCarbG', required: true, min: 5, max: 80, default: String(F.gelCarbG.value) },
    { key: 'wristMm', param: 'wrist', group: 'band', kind: 'number', target: 'wristMm', scope: 'view', required: true, integer: true, min: WRIST_MIN_MM, max: WRIST_MAX_MM, default: String(DEFAULT_WRIST_MM) },
    ...(bandStyles.length
      ? [
          { key: 'bandStyle', param: 'style', group: 'band-style', kind: 'choice', target: 'bandStyle', scope: 'view', choices: [...bandStyles], default: bandStyles[0] },
          { key: 'bandStyle2', param: 'style2', group: 'band-style', kind: 'choice', target: 'bandStyle2', scope: 'view', choices: [...bandStyles], default: '' },
          { key: 'bandRows', param: 'rows', group: 'band-custom', kind: 'choice', target: 'bandRows', scope: 'view', choices: [...ROW_MODES], default: DEFAULT_ROWS, when: usesCustom },
          { key: 'bandList', param: 'list', group: 'band-custom', kind: 'kmlist', target: 'bandList', scope: 'view', default: '', when: (raw) => usesCustom(raw) && raw.bandRows === 'list' },
          { key: 'bandCols', param: 'cols', group: 'band-custom', kind: 'flags', target: 'bandCols', scope: 'view', default: DEFAULT_COLUMNS_CODE, when: usesCustom },
          { key: 'bandWidth', param: 'bw', group: 'band-custom', kind: 'choice', target: 'bandWidth', scope: 'view', choices: [...WIDTHS], default: DEFAULT_WIDTH, when: usesCustom },
        ]
      : []),
  ];

  const defaults = () => Object.fromEntries(fields.map((f) => [f.key, f.default]));

  function parseField(f, text) {
    if (f.kind === 'choice') {
      const v = String(text).trim();
      return f.choices.includes(v) ? { value: v } : { error: '請從列表中選一個樣式' };
    }
    if (f.kind === 'flags') {
      const r = parseColumns(text);
      return r.error ? r : { value: r.columns };
    }
    if (f.kind === 'kmlist') {
      const r = parseKmList(text, maxKm);
      return r.error ? r : { value: r.kms };
    }
    if (f.kind === 'time') {
      let sec;
      try {
        sec = parseTime(String(text));
      } catch {
        return { error: '請輸入時間，格式 h:mm:ss（例如 3:27:30）' };
      }
      if (sec < f.min || sec > f.max) return { error: `要在 ${formatTime(f.min)} 到 ${formatTime(f.max)} 之間` };
      return { value: sec };
    }
    const t = String(text).trim();
    const n = t === '' ? NaN : Number(t);
    if (!Number.isFinite(n)) return { error: '請輸入數字' };
    if (f.integer && !Number.isInteger(n)) return { error: '請輸入整數' };
    if (n < f.min || n > f.max) return { error: `要在 ${f.min} 到 ${f.max} 之間` };
    return { value: n };
  }

  /** raw -> { inputs, view, errors }. inputs and view are null when any field is invalid. */
  function parse(raw) {
    const inputs = {};
    const view = {};
    const errors = {};
    for (const f of fields) {
      if (f.when && !f.when(raw ?? {})) continue; // not in use: nothing to check
      const text = raw?.[f.key];
      // A column code or a list that is blank is wrong (nothing chosen), unless the value is missing altogether.
      const blankIsValue = (f.kind === 'flags' || f.kind === 'kmlist') && text !== undefined && text !== null;
      if (isBlank(text) && !blankIsValue) {
        if (f.required) errors[f.key] = f.kind === 'time' ? '請輸入時間，格式 h:mm:ss（例如 3:27:30）' : '請輸入數字';
        continue; // optional blank, or forecast field left blank
      }
      if (f.forecast && String(text).trim() === f.default) continue;
      const r = parseField(f, text);
      if (r.error) errors[f.key] = r.error;
      else (f.scope === 'view' ? view : inputs)[f.target] = r.value;
    }
    const ok = Object.keys(errors).length === 0;
    return { inputs: ok ? inputs : null, view: ok ? view : null, errors };
  }

  /** The short canonical text of a column code or a list (what a query carries), or null when it is not valid. */
  function canonical(f, text) {
    if (f.kind === 'flags') {
      const r = parseColumns(text);
      return r.columns ? columnsCode(r.columns) : null;
    }
    const r = parseKmList(text, maxKm);
    return r.kms ? encodeKmList(r.kms) : null;
  }

  /** Raw values -> query string with only the values that differ from the defaults. */
  function toQuery(raw) {
    const q = new URLSearchParams();
    for (const f of fields) {
      const v = raw?.[f.key];
      if (isBlank(v) || (f.kind === 'kmlist' && raw?.bandRows !== 'list')) continue;
      const text = f.kind === 'flags' || f.kind === 'kmlist' ? (canonical(f, v) ?? String(v).trim()) : String(v).trim();
      if (text !== f.default) q.set(f.param, text);
    }
    return q.toString();
  }

  /** A value read from a query, made valid: a bad choice, column code or list becomes the default. */
  function sanitize(f, text) {
    if (f.kind === 'choice') return f.choices.includes(text.trim()) ? text.trim() : f.default;
    if (f.kind === 'flags') return canonical(f, text) ?? f.default;
    if (f.kind === 'kmlist') return decodeKmList(text, maxKm);
    return text;
  }

  /** Query string -> partial raw values (known params only). Values that are not valid become the default. */
  function fromQuery(search) {
    const q = new URLSearchParams(search);
    const raw = {};
    for (const f of fields) if (q.has(f.param)) raw[f.key] = sanitize(f, q.get(f.param));
    if (!fields.some((f) => f.group === 'band-custom')) return raw;
    // Fields that depend on each other (rows 'list' needs a list) are settled together, for the keys the query named.
    const settled = normalizeCustomRaw({ ...defaults(), ...raw }, maxKm);
    for (const key of Object.keys(raw)) if (key in settled) raw[key] = settled[key];
    return raw;
  }

  return { fields, defaults, parse, toQuery, fromQuery, maxKm };
}

exports.DEFAULT_WRIST_MM = DEFAULT_WRIST_MM;
exports.WRIST_MIN_MM = WRIST_MIN_MM;
exports.WRIST_MAX_MM = WRIST_MAX_MM;
exports.createInputSchema = createInputSchema;
},
"src/views/wristband/style-ids.js": function (exports, __require) {
// The ids of the wristband styles, in display order. The id list lives apart from the style modules
// (styles/index.js) so that code which only needs to validate or carry a style id, like the 3D page keeping
// the inputs it passes back to the info page, does not load every style layout. A test keeps this list
// equal to the registry. A link that names a style that is not in the list (a removed one) gets the default.
const STYLE_IDS = ['key-points', 'every-km', 'minimal', 'custom'];
const DEFAULT_STYLE_ID = STYLE_IDS[0];
const CUSTOM_STYLE_ID = 'custom';

exports.STYLE_IDS = STYLE_IDS;
exports.DEFAULT_STYLE_ID = DEFAULT_STYLE_ID;
exports.CUSTOM_STYLE_ID = CUSTOM_STYLE_ID;
},
"src/persist.js": function (exports, __require) {
// Persist the raw input values in the URL query string and in localStorage, one set for each race.
// Every browser call is guarded: file:// pages and private mode can refuse storage or history changes.
const __imp0 = __require("src/race.js"); const { DEFAULT_RACE, isRace, withRace, withoutRace } = __imp0;

const PREFIX = 'taipei-marathon-2026';
const RACE_KEY = `${PREFIX}:race:v1`;

/** The storage key of one race. The full marathon keeps the key it had before the half existed. */
const storageKey = (race = DEFAULT_RACE) => (race === DEFAULT_RACE ? `${PREFIX}:inputs:v1` : `${PREFIX}:inputs:${race}:v1`);

function safeGet(storage, key) {
  try {
    return storage?.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function safeSet(storage, key, value) {
  try {
    storage?.setItem(key, value);
  } catch {
    /* storage unavailable: the URL still carries the state */
  }
}

/** The race the runner chose last time, or null. */
function loadRace(storage) {
  const id = safeGet(storage, RACE_KEY);
  return isRace(id) ? id : null;
}

/**
 * Raw values to start with: defaults, then the URL if it names any input, else the saved values of this race.
 * A shared link therefore never mixes in the sender's or the reader's saved values.
 */
function loadRaw(schema, { search = '', storage = null, race = DEFAULT_RACE } = {}) {
  const fromUrl = schema.fromQuery(withoutRace(search));
  const source = Object.keys(fromUrl).length ? fromUrl : schema.fromQuery(safeGet(storage, storageKey(race)));
  return { ...schema.defaults(), ...source };
}

/**
 * Save the non-default values of one race and remember the race. The URL gets the race (when it is not the full
 * marathon) and the inputs. `view` ('band' or '') is kept in the URL so a reload stays on that view.
 */
function saveRaw(schema, raw, { storage = null, history = null, location = null, view = '', race = DEFAULT_RACE } = {}) {
  const query = schema.toQuery(raw);
  safeSet(storage, storageKey(race), query);
  safeSet(storage, RACE_KEY, race);
  if (!history || !location) return;
  const q = new URLSearchParams(withRace(query, race));
  if (view) q.set('view', view);
  const qs = q.toString();
  try {
    history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
  } catch {
    /* some file:// contexts refuse replaceState */
  }
}

exports.storageKey = storageKey;
exports.loadRace = loadRace;
exports.loadRaw = loadRaw;
exports.saveRaw = saveRaw;
},
"sim/inputs.js": function (exports, __require) {
// Plan inputs for the sim: the same stored inputs and the same domain functions as the main page.
// The race (?race=half, else the race the runner chose last, else the full marathon) picks the data and the saved inputs.
// ?target=h:mm:ss (this page's own parameter) wins over the shared inputs. Browser only (reads storage).
const __imp0 = __require("src/data.js"); const { dataFor } = __imp0;
const __imp1 = __require("src/race.js"); const { pickRace, withRace } = __imp1;
const __imp2 = __require("src/domain/pace-model.js"); const { buildPlan } = __imp2;
const __imp3 = __require("src/domain/fuel-model.js"); const { buildFuelPlan } = __imp3;
const __imp4 = __require("src/domain/input-schema.js"); const { createInputSchema } = __imp4;
const __imp5 = __require("src/views/wristband/style-ids.js"); const { STYLE_IDS } = __imp5;
const __imp6 = __require("src/persist.js"); const { loadRaw, loadRace } = __imp6;

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * @returns {{ race: string, data: object, plan: object, fuel: object, notice: string, query: string }}
 *   race is 'full' or 'half' and data is dataFor(race): the course, params, weather and strategy of that race.
 *   notice is non-empty when an input was rejected and the defaults were used instead. query is the race and the inputs of the
 *   plan as a query string: the links to the info page carry it (the band style ids are in the schema only so that the style
 *   choice survives the round trip).
 */
function loadPlan(search = window.location.search) {
  const storage = safeStorage();
  const race = pickRace({ search, storedRace: loadRace(storage) });
  const data = dataFor(race);
  const schema = createInputSchema(data.params, data.weather, { bandStyles: STYLE_IDS, course: data.course });
  const raw = loadRaw(schema, { search, storage, race });
  const target = new URLSearchParams(search).get('target');
  if (target) raw.targetTime = target;

  let { inputs } = schema.parse(raw);
  let notice = '';
  if (!inputs) {
    notice = `輸入的目標時間或參數不正確，改用預設值（${schema.defaults().targetTime}）。`;
    inputs = schema.parse(schema.defaults()).inputs;
  }
  const plan = buildPlan(inputs, data.course, data.params, data.weather);
  const fuel = buildFuelPlan(plan, data.course, data.params);
  return { race, data, plan, fuel, notice, query: withRace(notice ? '' : schema.toQuery(raw), race) };
}

exports.loadPlan = loadPlan;
},
"sim/config.js": function (exports, __require) {
// External services and page settings. Nothing here needs an API key.

/** MapLibre GL JS, pinned. v6 ships only as an ES module (no global build). */
const MAPLIBRE_VERSION = '6.22.0';
const MAPLIBRE_JS = `https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.mjs`;
const MAPLIBRE_CSS = `https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css`;

/** OpenFreeMap "liberty": OpenMapTiles vector tiles from OpenStreetMap, with 3D building extrusions. */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

/** Mapterhorn terrain tiles (TileJSON; Terrarium-encoded, Taiwan 20 m). */
const TERRAIN_TILEJSON = 'https://tiles.mapterhorn.com/tilejson.json';
/** Mapterhorn has no tiles above z12 around Taipei (404): stop requesting there. Checked 2026-12-15. */
const TERRAIN_MAXZOOM = 12;

/**
 * The files the page fetches at run time, one set for each race (relative to sim/). The build copies every one of them into dist/.
 * The route is the geometry of the course, the landmarks and the cheer spots are placed along it by km.
 */
const RACE_FILES = {
  full: { route: '../data/route.geojson', landmarks: '../data/landmarks.json', cheer: '../data/cheer-spots.json' },
  half: { route: '../data/half/route.geojson', landmarks: '../data/half/landmarks.json', cheer: '../data/half/cheer-spots.json' },
};
/** The files of one race. An unknown id gives the full marathon (the default race, see src/race.js). */
const filesFor = (race) => RACE_FILES[race] ?? RACE_FILES.full;
/** Length of the "導覽" tour in video seconds when it plays on screen (the recorder passes its own). */
const TOUR_DURATION_SEC = 270;
/** The route is a GPS track that wobbles a few metres around the road: smooth it over +-30 m for drawing. */
const ROUTE_SMOOTH_M = 30;

/**
 * Buildings near the course are capped so the camera never ends up inside one (see corridorHeightExpr).
 * Real OSM heights apply beyond farM. Turn off with ?buildings=real.
 */
const BUILDING_CORRIDOR = { nearM: 70, farM: 180, capM: 24, lineEveryNthVertex: 3 };

const START_VIEW = { lon: 121.5624, lat: 25.0375 }; // the start line (the same for both races), used before the first frame
const DEFAULT_SPEED = 60;
const IDLE_TIMEOUT_MS = 60000;

/** Added to the attribution line. The tile sources add theirs: OpenFreeMap, © OpenMapTiles, OpenStreetMap, © Mapterhorn. */
const CUSTOM_ATTRIBUTION = ['<a href="https://maplibre.org/" target="_blank" rel="noopener">MapLibre</a>'];

exports.MAPLIBRE_VERSION = MAPLIBRE_VERSION;
exports.MAPLIBRE_JS = MAPLIBRE_JS;
exports.MAPLIBRE_CSS = MAPLIBRE_CSS;
exports.STYLE_URL = STYLE_URL;
exports.TERRAIN_TILEJSON = TERRAIN_TILEJSON;
exports.TERRAIN_MAXZOOM = TERRAIN_MAXZOOM;
exports.RACE_FILES = RACE_FILES;
exports.filesFor = filesFor;
exports.TOUR_DURATION_SEC = TOUR_DURATION_SEC;
exports.ROUTE_SMOOTH_M = ROUTE_SMOOTH_M;
exports.BUILDING_CORRIDOR = BUILDING_CORRIDOR;
exports.START_VIEW = START_VIEW;
exports.DEFAULT_SPEED = DEFAULT_SPEED;
exports.IDLE_TIMEOUT_MS = IDLE_TIMEOUT_MS;
exports.CUSTOM_ATTRIBUTION = CUSTOM_ATTRIBUTION;
},
"sim/map-loader.js": function (exports, __require) {
// Loads MapLibre GL JS (ES module from the CDN) and the OpenFreeMap base style. Browser only.
const __imp0 = __require("sim/config.js"); const { MAPLIBRE_JS, MAPLIBRE_CSS, STYLE_URL } = __imp0;

function addStylesheet(href) {
  if ([...document.styleSheets].some((s) => s.href === href)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.append(link);
}

async function loadMapLibre() {
  addStylesheet(MAPLIBRE_CSS);
  try {
    return await import(MAPLIBRE_JS);
  } catch (e) {
    throw new Error(`無法載入 MapLibre（${MAPLIBRE_JS}）。請確認網路連線。`, { cause: e });
  }
}

async function fetchBaseStyle() {
  const res = await fetch(STYLE_URL);
  if (!res.ok) throw new Error(`無法載入底圖樣式（HTTP ${res.status}）`);
  return res.json();
}

exports.loadMapLibre = loadMapLibre;
exports.fetchBaseStyle = fetchBaseStyle;
},
"sim/stage.js": function (exports, __require) {
// The 3D stage: a MapLibre map plus the camera and runner updates. Browser only.
// It takes plain camera-rig output and does the MapLibre calls; it knows nothing about plans or HUDs.
const __imp0 = __require("sim/core/scene-data.js"); const { buildRunner } = __imp0;
const __imp1 = __require("sim/core/style.js"); const { RUNNER_SOURCE } = __imp1;
const __imp2 = __require("sim/config.js"); const { CUSTOM_ATTRIBUTION, START_VIEW, IDLE_TIMEOUT_MS } = __imp2;

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

function createStage({ maplibregl, container, style, terrain, pixelRatio }) {
  const map = new maplibregl.Map({
    container,
    style,
    center: [START_VIEW.lon, START_VIEW.lat],
    zoom: 16,
    pitch: 70,
    maxPitch: 100, // the low view looks almost level
    maxZoom: 24,
    minZoom: 8,
    interactive: false, // the camera follows the runner; no mouse or touch panning
    attributionControl: false,
    fadeDuration: 0, // symbols and tiles appear at once: identical frames for identical state
    centerClampedToGround: false, // the look-at point sits on the deck, not on the terrain
    canvasContextAttributes: { antialias: true },
    ...(pixelRatio ? { pixelRatio } : {}),
  });
  map.addControl(new maplibregl.AttributionControl({ compact: false, customAttribution: CUSTOM_ATTRIBUTION }), 'bottom-right');

  const errors = [];
  map.on('error', (e) => errors.push(e.error?.message ?? String(e.error ?? e)));

  let lastGroundM = 0;
  let fov = null;

  /** Ground height under a point: terrain elevation when terrain is on and loaded, else the last known value. */
  function groundAt(lon, lat) {
    if (!terrain) return 0;
    const z = map.queryTerrainElevation([lon, lat]);
    if (Number.isFinite(z)) lastGroundM = z;
    return lastGroundM;
  }

  return {
    map,
    errors,
    get groundM() {
      return lastGroundM;
    },

    /** Resolves when the style is loaded and the first frame is drawn. */
    loaded: () =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('地圖載入逾時')), IDLE_TIMEOUT_MS);
        map.once('load', () => {
          clearTimeout(timer);
          resolve();
        });
      }),

    /** Camera from a camera-rig result: look from rig.camera to rig.target. */
    setCamera(rig, view) {
      if (fov !== view.fovDeg) {
        map.setVerticalFieldOfView(view.fovDeg);
        fov = view.fovDeg;
      }
      const ground = groundAt(rig.runner.lon, rig.runner.lat);
      const from = new maplibregl.LngLat(rig.camera.lon, rig.camera.lat);
      const to = new maplibregl.LngLat(rig.target.lon, rig.target.lat);
      map.jumpTo(map.calculateCameraOptionsFromTo(from, ground + rig.camera.upM, to, ground + rig.target.upM));
    },

    /** Lens shift in px: the look-at point moves to the middle of the padded area. */
    setPadding({ top, bottom }) {
      map.setPadding({ top, bottom, left: 0, right: 0 });
    },

    setRunner(runner, opts) {
      map.getSource(RUNNER_SOURCE)?.setData(opts.hidden ? { type: 'FeatureCollection', features: [] } : buildRunner(runner, opts));
    },

    /**
     * Resolve after the frame for the current camera is drawn: tiles loaded, no animation running.
     * Always schedules a repaint first, so it also resolves when nothing changed.
     */
    settle(timeoutMs = IDLE_TIMEOUT_MS) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          map.off('idle', onIdle);
          reject(new Error(`等候地圖繪製逾時（${timeoutMs} ms）`));
        }, timeoutMs);
        const onIdle = () => {
          clearTimeout(timer);
          map.off('idle', onIdle);
          nextFrame().then(resolve); // let the compositor present the frame before a screenshot
        };
        map.on('idle', onIdle);
        map.triggerRepaint();
      });
    },

    resize() {
      map.resize();
    },

    stats() {
      return {
        loaded: map.loaded(),
        tilesLoaded: map.areTilesLoaded(),
        // Vector tiles load in workers, so count what is drawn instead of watching the network.
        buildingsDrawn: map.queryRenderedFeatures({ layers: ['building-3d'] }).length,
        roadsDrawn: map.queryRenderedFeatures({ layers: ['road_trunk_primary', 'road_secondary_tertiary', 'road_minor'] }).length,
        errors: errors.slice(-5),
        zoom: map.getZoom(),
        pitch: map.getPitch(),
      };
    },
  };
}

exports.createStage = createStage;
},
"sim/hud.js": function (exports, __require) {
// Heads-up display: writes a HUD view-model into the page. Browser only; no plan arithmetic here.
const __imp0 = __require("sim/core/palette.js"); const { SECTION_COLORS, FALLBACK_SECTION_COLOR } = __imp0;

function createHud(root) {
  // A value can show in more than one place (the one-line values of a phone repeat the wide HUD's): every node with the name gets it.
  const all = (name) => [...root.querySelectorAll(`[data-hud="${name}"]`)];
  const names = ['km', 'road', 'section', 'chip', 'clock', 'pace', 'watch', 'grade', 'deck', 'aid', 'aidGel', 'aidItems', 'cheer', 'callout', 'headline', 'progress', 'notice', 'finish', 'finishChip', 'finishGun', 'finishClock', 'replay', 'roadShort'];
  const copies = Object.fromEntries(names.map((n) => [n, all(n)]));
  const nodes = Object.fromEntries(names.map((n) => [n, copies[n][0]]));
  const cache = new Map();
  const setText = (key, text) => {
    if (cache.get(key) === text) return;
    cache.set(key, text);
    for (const node of copies[key]) node.textContent = text;
  };

  return {
    /** @param {object} m buildHud() result; @param {Array} callouts active events */
    render(m, callouts) {
      setText('km', m.kmText);
      setText('road', m.road);
      setText('roadShort', m.roadShort);
      setText('section', m.sectionName);
      root.style.setProperty('--sec', SECTION_COLORS[m.sectionId] ?? FALLBACK_SECTION_COLOR);
      setText('chip', m.chipText);
      setText('clock', m.clockText);
      setText('pace', m.paceText);
      setText('watch', m.watchPaceText);
      setText('grade', m.gradeText);
      for (const node of copies.grade) node.dataset.slope = m.slope; // the phone row colours a climb and a descent
      setText('deck', m.deckText);
      nodes.deck.hidden = !m.deckText;
      setText('headline', m.headline);
      nodes.progress.style.width = `${(m.progress * 100).toFixed(2)}%`;

      if (m.nextAid) {
        setText('aid', `下一個水站 ${m.nextAid.km} 公里 · 還有 ${m.nextAid.distText} · 預計 ${m.nextAid.clockText}`);
        setText('aidGel', m.nextAid.text);
        setText('aidItems', m.nextAid.itemsText);
        nodes.aidGel.dataset.gel = m.nextAid.gel ? '1' : '0';
        nodes.aidGel.hidden = false;
      } else {
        setText('aid', '前方沒有水站，剩下的路直接跑到終點');
        setText('aidItems', '');
        nodes.aidGel.hidden = true;
      }

      const key = callouts.map((c) => `${c.kind}@${c.km}`).join('|');
      if (cache.get('callouts') !== key) {
        cache.set('callouts', key);
        nodes.callout.replaceChildren(
          ...callouts.map((c) => {
            const item = document.createElement('div');
            item.className = `callout-item kind-${c.kind}`;
            const title = document.createElement('b');
            title.textContent = c.title;
            item.append(title, ' ', c.text);
            return item;
          })
        );
        nodes.callout.hidden = callouts.length === 0;
      }
    },

    /** The "加油區" tag: text, or '' to hide it. */
    setCheer(text) {
      setText('cheer', text);
      nodes.cheer.hidden = !text;
    },

    /**
     * The finish banner (it takes the place of the aid and headline lines): a summary from finishSummary(), or null to hide it.
     * canReplay shows the "再放一次" button (the show has ended).
     */
    setFinish(summary, { canReplay = false } = {}) {
      root.classList.toggle('finished', Boolean(summary));
      nodes.finish.hidden = !summary;
      if (summary) {
        setText('finishChip', summary.chipText);
        setText('finishGun', summary.gunText);
        setText('finishClock', summary.clockText);
      }
      nodes.replay.hidden = !summary || !canReplay;
      root.classList.toggle('can-replay', Boolean(summary) && canReplay); // a phone shows the button in place of the link to the info page
    },

    /** Called when the viewer asks for the fireworks again. */
    onReplay(callback) {
      nodes.replay.addEventListener('click', callback);
    },

    setNotice(text) {
      setText('notice', text);
      nodes.notice.hidden = !text;
    },
  };
}

exports.createHud = createHud;
},
"src/site.js": function (exports, __require) {
// The site map shared by the info page and the 3D page: page ids, labels and the relative URLs
// between them. Pure functions, no DOM. Every URL is relative, because the site is served from a
// sub-path (https://sweslo17.github.io/taipei-marathon-2026/) and from file:// without a server root.
//
// Layout of the deployed folder: index.html (info page) and sim/index.html (3D page).

const SITE_TITLE = '2026 臺北馬拉松';
const REPO_URL = 'https://github.com/sweslo17/taipei-marathon-2026';
/** Base for links to files in the repo (research notes, articles). */
const REPO_BLOB = `${REPO_URL}/blob/main/`;

const PAGES = {
  info: { id: 'info', label: '配速與策略', path: 'index.html' },
  sim: { id: 'sim', label: '3D 試跑', path: 'sim/index.html' },
};
const PAGE_IDS = Object.keys(PAGES);

const dirOf = (p) => p.split('/').slice(0, -1);

/** Relative path from the page `from` to the page `to`. Same page: its own file name. */
function relativePath(from, to) {
  const a = dirOf(PAGES[from].path);
  const b = PAGES[to].path.split('/');
  let common = 0;
  while (common < a.length && common < b.length - 1 && a[common] === b[common]) common += 1;
  return [...Array(a.length - common).fill('..'), ...b.slice(common)].join('/');
}

/**
 * Merge a stored-inputs query string ("t=3:30:00&wrist=180") with extra parameters.
 * An extra parameter that is undefined, null or '' is left out, and an extra overrides the same name in the query.
 */
function mergeQuery(query = '', extra = {}) {
  const q = new URLSearchParams(String(query).replace(/^\?/, ''));
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined || v === null || v === '') q.delete(k);
    else q.set(k, String(v));
  }
  return q.toString();
}

/**
 * URL of page `to` as seen from page `from`, with the inputs query and extras, and an optional hash.
 * @param {string} from page id
 * @param {string} to page id
 * @param {{ query?: string, extra?: object, hash?: string }} [opts]
 */
function pageHref(from, to, { query = '', extra = {}, hash = '' } = {}) {
  const qs = mergeQuery(query, extra);
  return `${relativePath(from, to)}${qs ? `?${qs}` : ''}${hash ? `#${hash.replace(/^#/, '')}` : ''}`;
}

/** Link into the 3D page at a distance: sim/index.html?<inputs>&km=<km> (camera view optional). */
function simHref(from, { query = '', km, view } = {}) {
  const k = Number.isFinite(km) ? Number(km.toFixed(3)) : undefined;
  return pageHref(from, 'sim', { query, extra: { km: k, view } });
}

/** Link to the info page, optionally to one block (hash), carrying the inputs. */
function infoHref(from, { query = '', hash = '' } = {}) {
  return pageHref(from, 'info', { query, hash });
}

exports.SITE_TITLE = SITE_TITLE;
exports.REPO_URL = REPO_URL;
exports.REPO_BLOB = REPO_BLOB;
exports.PAGES = PAGES;
exports.PAGE_IDS = PAGE_IDS;
exports.relativePath = relativePath;
exports.mergeQuery = mergeQuery;
exports.pageHref = pageHref;
exports.simHref = simHref;
exports.infoHref = infoHref;
},
"src/views/site-bar.js": function (exports, __require) {
// The site bar shared by both pages: the site title and the two page tabs. Formatting only.
// Every href is relative (see ../site.js). refreshSiteLinks (site-links.js) adds the current inputs to them.
const __imp0 = __require("src/views/format.js"); const { esc } = __imp0;
const __imp1 = __require("src/site.js"); const { SITE_TITLE, PAGES, PAGE_IDS, pageHref } = __imp1;
const __imp2 = __require("src/race.js"); const { RACES, RACE_IDS, RACE_PARAM } = __imp2;

/** The site title. On the info page (the home page) it is plain text, on the other pages it links home. */
function renderSiteTitle(current, { query = '' } = {}) {
  if (current === 'info') return `<span class="site-title">${esc(SITE_TITLE)}</span>`;
  return `<a class="site-title" href="${esc(pageHref(current, 'info', { query }))}" data-site-tab="info">${esc(SITE_TITLE)}</a>`;
}

/** The two tabs. The tab of the page being shown is marked and is not a link: a tap on it must not reload the page. */
function renderSiteTabs(current, { query = '' } = {}) {
  const tabs = PAGE_IDS.map((id) =>
    id === current
      ? `<span data-site-tab="${esc(id)}" aria-current="page">${esc(PAGES[id].label)}</span>`
      : `<a href="${esc(pageHref(current, id, { query }))}" data-site-tab="${esc(id)}">${esc(PAGES[id].label)}</a>`
  ).join('');
  return `<nav class="site-tabs" aria-label="網站頁面">${tabs}</nav>`;
}

/** The bar of the info page: the title and the tabs. */
function renderSiteBar(current, { query = '' } = {}) {
  return `<div class="sitebar"><div class="sitebar-in">${renderSiteTitle(current, { query })}${renderSiteTabs(current, { query })}</div></div>`;
}

/**
 * The race switch (全馬 / 半馬) of a page. Each link opens the same page for that race, with the race named
 * explicitly (?race=full or ?race=half). The link wins over the race saved in the browser, and the page then loads
 * the inputs saved for that race. The race on the page is marked and is not a link.
 */
function renderRaceSwitch(page, race) {
  const items = RACE_IDS.map((id) => {
    const r = RACES[id];
    const text = `${esc(r.label)}<small>${esc(r.distanceText)}</small>`;
    return id === race
      ? `<span class="race-opt" data-race="${esc(id)}" aria-current="true">${text}</span>`
      : `<a class="race-opt" data-race="${esc(id)}" href="${esc(pageHref(page, page, { query: `${RACE_PARAM}=${id}` }))}">${text}</a>`;
  }).join('');
  return `<nav class="race-switch" aria-label="組別">${items}</nav>`;
}

exports.renderSiteTitle = renderSiteTitle;
exports.renderSiteTabs = renderSiteTabs;
exports.renderSiteBar = renderSiteBar;
exports.renderRaceSwitch = renderRaceSwitch;
},
"src/views/footer.js": function (exports, __require) {
// The footer text of the site: who made it, where the data comes from, the disclaimer. Used by the info page
// footer and by the "about" panel of the 3D page, so the wording lives in one place. Formatting only.
const __imp0 = __require("src/views/format.js"); const { esc } = __imp0;
const __imp1 = __require("src/site.js"); const { REPO_URL } = __imp1;

const LINKS = {
  osm: 'https://www.openstreetmap.org/copyright',
  openfreemap: 'https://openfreemap.org/',
  maplibre: 'https://maplibre.org/',
};

const link = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}</a>`;

/** Footer paragraphs as HTML (no wrapper element). */
function renderFooterParagraphs() {
  return [
    '<p><b>獨立跑者自製的工具，與賽事主辦單位沒有關係。</b>路線、補給與規則以大會 2026 秩序冊和現場公告為準。</p>',
    `<p>資料來源與致謝：地圖資料 © ${link(LINKS.osm, 'OpenStreetMap contributors')}，底圖 ${link(LINKS.openfreemap, 'OpenFreeMap')}，3D 顯示 ${link(LINKS.maplibre, 'MapLibre GL JS')}。賽道幾何由 2021 年一份公開的跑者 GPS 軌跡推導，半馬才有的路段由 OpenStreetMap 量測。補給站依主辦單位公布的 2026 供應表，現場實際擺設可能不同。</p>`,
    '<p>一般運動科學資訊，不是個人醫療建議。</p>',
    `<p>原始碼、資料和研究筆記：${link(REPO_URL, 'GitHub 倉庫')}</p>`,
  ].join('\n');
}

/** The info page footer element. `extra` is HTML for a page-specific line at the end. */
function renderFooter({ extra = '' } = {}) {
  return `<footer class="foot site-foot" id="about">\n${renderFooterParagraphs()}${extra ? `\n${extra}` : ''}\n</footer>`;
}

exports.renderFooterParagraphs = renderFooterParagraphs;
exports.renderFooter = renderFooter;
},
"sim/site-ui.js": function (exports, __require) {
// The site bar of the 3D page, built into the HUD so that the 3D view keeps its room.
//   wide screen: a row at the top of the HUD panel: title, the two tabs, the target, an "about" fold-out, and under them the
//                race switch (全馬 / 半馬; it comes after the tabs in the markup, the style moves it down a row).
//   phone: a small link to the other tab in the HUD bar, and the same row, race switch included, in the sheet of the "更多" button (see main.js).
// The markup comes from the shared site modules (../src/views, ../src/site.js), the same ones the info page uses.
// Not built in record mode. renderHudSite and renderHudPill are pure; mountSiteUi touches the DOM.
const __imp0 = __require("src/views/format.js"); const { esc, time } = __imp0;
const __imp1 = __require("src/views/site-bar.js"); const { renderSiteTitle, renderSiteTabs, renderRaceSwitch } = __imp1;
const __imp2 = __require("src/views/footer.js"); const { renderFooterParagraphs } = __imp2;
const __imp3 = __require("src/site.js"); const { infoHref } = __imp3;

/**
 * The row. `place` is 'top' (first child of the HUD, wide screens) or 'body' (the sheet of the controls, phones).
 * @param {{ targetSec: number, query: string, race: string }} ctx the target time of the plan, the race and the inputs as a
 *   query string (the race is in it, except for the full marathon). The links to the info page carry the query.
 * @param {'top'|'body'} place
 */
function renderHudSite({ targetSec, query, race }, place) {
  const target = `<a class="hud-target" href="${esc(infoHref('sim', { query, hash: 'inputs' }))}" data-info-hash="inputs" title="回到「輸入」修改目標時間">目標 <b>${esc(time(targetSec))}</b> <span aria-hidden="true">✎</span></a>`;
  const about = `<details class="hud-about"><summary>關於</summary><div class="hud-about-body">${renderFooterParagraphs()}</div></details>`;
  return `<div class="hud-site hud-site-${esc(place)}">${renderSiteTitle('sim', { query })}${renderSiteTabs('sim', { query })}${renderRaceSwitch('sim', race)}${target}${about}</div>`;
}

/** The link to the info page in the slim bar of a phone. */
function renderHudPill({ query }) {
  return `<a class="hud-pill" href="${esc(infoHref('sim', { query }))}" data-site-tab="info">配速策略</a>`;
}

/** Add the site bar to the HUD element (the markup is in index.html) and the phone row to the controls sheet. */
function mountSiteUi(hudEl, ctx, sheetEl) {
  const bar = hudEl.querySelector('[data-hud="bar"]');
  hudEl.insertAdjacentHTML('afterbegin', renderHudSite(ctx, 'top'));
  sheetEl.insertAdjacentHTML('beforeend', renderHudSite(ctx, 'body'));
  bar.insertAdjacentHTML('beforeend', renderHudPill(ctx));
}

exports.renderHudSite = renderHudSite;
exports.renderHudPill = renderHudPill;
exports.mountSiteUi = mountSiteUi;
},
"sim/labels.js": function (exports, __require) {
// Floating name labels over the map for the landmarks and the pace group. Browser only.
// The models layer reports where each anchor lands on screen; this module moves one small element per label.
// Labels that would sit on the HUD, the captions or the controls (or on each other) stay hidden.

const MAX_DEPTH_FADE = 1; // opacity fades with the depth w (in mercator-distance terms), see opacityFor
const MIN_FADE = 0.06; // a label this faint is hidden

function createLabels(root) {
  const nodes = new Map(); // id -> element
  let obstacles = []; // [{ left, top, right, bottom }] in CSS px

  const el = (item) => {
    let node = nodes.get(item.id);
    if (!node) {
      node = document.createElement('div');
      node.className = `label label-${item.kind ?? 'landmark'}`;
      node.textContent = item.text;
      root.append(node);
      nodes.set(item.id, node);
    }
    return node;
  };

  const hits = (box, o) => box.left < o.right && box.right > o.left && box.top < o.bottom && box.bottom > o.top;

  return {
    /** Rectangles that labels must stay out of (HUD, caption strip, controls). */
    setObstacles(rects) {
      obstacles = rects;
    },

    /**
     * @param {Array<{ id, text, kind, screen: { x, y, w } | null, priority?: number }>} items
     */
    update(items) {
      const keep = new Set(items.map((i) => i.id));
      for (const [id, node] of nodes) {
        if (!keep.has(id)) {
          node.remove();
          nodes.delete(id);
        }
      }
      const placed = [];
      const viewW = window.innerWidth;
      const viewH = window.innerHeight;
      for (const item of [...items].sort((a, b) => (a.priority ?? 5) - (b.priority ?? 5))) {
        const node = el(item);
        const s = item.screen;
        const fade = s?.fade ?? 1; // far landmarks fade with their models (see core/fade.js)
        let show = Boolean(s) && fade > MIN_FADE && s.x > 30 && s.x < viewW - 30 && s.y > 30 && s.y < viewH - 30;
        if (show) {
          node.style.opacity = fade < 1 ? fade.toFixed(2) : '';
          node.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -100%)`;
          const r = node.getBoundingClientRect();
          const box = { left: r.left - 4, right: r.right + 4, top: r.top - 2, bottom: r.bottom + 2 };
          show = !obstacles.some((o) => hits(box, o)) && !placed.some((p) => hits(box, p));
          if (show) placed.push(box);
        }
        node.style.visibility = show ? 'visible' : 'hidden';
      }
    },
  };
}



exports.createLabels = createLabels;
exports.MAX_DEPTH_FADE = MAX_DEPTH_FADE;
},
"sim/core/aid-icons.js": function (exports, __require) {
// The aid station icons as inline SVG (no images to load, no emoji fonts). Pure data: strings.
// Every icon is a 40 x 40 picture in a round badge, in the colours of the official route map legend.

const wrap = (ring, body) =>
  `<svg class="aid-ic" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.2" fill="#fff" stroke="${ring}" stroke-width="2.6"/>${body}</svg>`;

const ICONS = {
  water: wrap('#1e9be0', '<path d="M20 6.5C20 6.5 10.5 17.6 10.5 24a9.5 9.5 0 0 0 19 0C29.5 17.6 20 6.5 20 6.5z" fill="#1e9be0"/><path d="M15.2 24.5a5 5 0 0 0 3.6 4.7" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'),
  sports: wrap('#1e9be0', '<rect x="15.5" y="7" width="9" height="5" rx="1.5" fill="#1b6e3d"/><rect x="12.5" y="11" width="15" height="22" rx="3.5" fill="#2e9e5b"/><rect x="12.5" y="18" width="15" height="8" fill="#fff"/><rect x="15" y="20" width="10" height="4" rx="1" fill="#2e9e5b"/>'),
  sponge: wrap('#f5b800', '<rect x="8" y="12" width="24" height="17" rx="7" fill="#ffc928"/><circle cx="15" cy="18" r="2.1" fill="#e69b00"/><circle cx="24" cy="16.5" r="1.7" fill="#e69b00"/><circle cx="21" cy="23.5" r="2.3" fill="#e69b00"/><circle cx="28" cy="23" r="1.6" fill="#e69b00"/><circle cx="14" cy="25" r="1.4" fill="#e69b00"/>'),
  food: wrap('#f5b800', '<path d="M10.5 11.5c.6 11 8 19.5 20.5 17.5-5.8-.2-12.3-5-14-17.5z" fill="#ffd23f" stroke="#b78103" stroke-width="1.5" stroke-linejoin="round"/><path d="M10.5 11.5l3.2-2.4 1.3 3.2z" fill="#6b4a00"/>'),
  salt: wrap('#7aa0b8', '<rect x="9" y="19" width="14" height="14" rx="2" fill="#f4f7f9" stroke="#78909c" stroke-width="1.6"/><rect x="18" y="9" width="13" height="13" rx="2" fill="#fff" stroke="#78909c" stroke-width="1.6"/><path d="M12 24h8M21.5 14h7" stroke="#b0bec5" stroke-width="1.4" stroke-linecap="round"/>'),
  gel: wrap('#e08a00', '<path d="M13 8h14v2.2l-1.4 1.2 1.4 1.2V13l-1.4 1.2 1.4 1.2V31a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 13 31V15.4l1.4-1.2L13 13v-.4l1.4-1.2L13 10.2z" fill="#ffb300" stroke="#b36b00" stroke-width="1.3" stroke-linejoin="round"/><rect x="15" y="17" width="10" height="9" rx="1.5" fill="#fff"/><text x="20" y="24" text-anchor="middle" font-size="6.6" font-weight="800" fill="#b36b00" font-family="Arial,Helvetica,sans-serif">GEL</text>'),
  toilet: wrap('#1f9d55', '<rect x="6.5" y="6.5" width="27" height="27" rx="5" fill="#1f9d55"/><circle cx="14" cy="12.5" r="2.4" fill="#fff"/><rect x="11.6" y="16" width="4.8" height="11" rx="1.4" fill="#fff"/><circle cx="26.2" cy="12.5" r="2.4" fill="#fff"/><path d="M26.2 16l4 10.5h-8z" fill="#fff"/><rect x="24.8" y="25.5" width="2.8" height="4.5" fill="#fff"/><path d="M20 8v24" stroke="#1f9d55" stroke-width="1.5"/>'),
  medical: wrap('#e53935', '<rect x="16.7" y="8" width="6.6" height="24" rx="1.4" fill="#e53935"/><rect x="8" y="16.7" width="24" height="6.6" rx="1.4" fill="#e53935"/>'),
};

/** Icon markup for an item kind; an empty string for a kind without an icon. */
const iconFor = (kind) => ICONS[kind] ?? '';

exports.ICONS = ICONS;
exports.iconFor = iconFor;
},
"sim/core/sign-layout.js": function (exports, __require) {
// Where the big aid station sign goes on the screen. Pure geometry in CSS px: no DOM here.
// The sign wants to hang over its pole. When the pole top is behind the HUD or off the top of the screen, the sign
// moves sideways first, then down, then shrinks a little, and it always stays above the viewer's head tag.

const EDGE_PX = 8;
/** Room above the sign for its bob and its hop (see signs.js). */
const MOTION_PX = 16;
const SCALES = [1, 0.9, 0.8, 0.7];
/** How far below the limit the sign may reach when nothing fits above it. */
const LOWEST_SLACK_PX = 70;

const hits = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const boxOf = ({ x, y, w, h }) => ({ left: x - w / 2, right: x + w / 2, top: y - h, bottom: y });

/**
 * Move a box off the rectangles it hits: to the side first (the nearest free spot), else down under the rectangle.
 * The box is { x, y, w, h } with (x, y) the middle of its bottom edge. Returns { x, y, free }.
 */
function clearOf(box, obstacles, { viewW, lowestY }) {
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
function fitSign(want, { obstacles, viewW, lowestY, minTop = 0 }) {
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

exports.EDGE_PX = EDGE_PX;
exports.MOTION_PX = MOTION_PX;
exports.SCALES = SCALES;
exports.LOWEST_SLACK_PX = LOWEST_SLACK_PX;
exports.boxOf = boxOf;
exports.clearOf = clearOf;
exports.fitSign = fitSign;
},
"sim/signs.js": function (exports, __require) {
// The aid station signs over the map: a big one for the station the runner is going to, small ones for the next few
// (and for all 15 in the overview). Browser only. The pure side (what each station hands out, which is big or small) is
// in core/aid-signs.js, the pictures in core/aid-icons.js. The models layer reports where each pole top lands on screen.
//
// Size is in em, so a phone only changes the font size (sim.css). Motion comes from the animation clock that is
// given to update(), not from CSS animations: a recording has to show the same frame every time.
const __imp0 = __require("sim/core/aid-icons.js"); const { iconFor } = __imp0;
const __imp1 = __require("sim/core/aid-signs.js"); const { foodText } = __imp1;
const __imp2 = __require("sim/core/sign-layout.js"); const { fitSign } = __imp2;

const BOB_PX = 4;
const BOUNCE_PX = 11;

const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const icon = (kind) => {
  const holder = make('span', 'sign-ic');
  holder.innerHTML = iconFor(kind); // our own constant strings (core/aid-icons.js)
  return holder;
};

const hits = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

function buildBig(spec) {
  const root = make('div', 'sign sign-big');
  const body = make('div', 'sign-body');
  const refs = { body, eat: null, dist: null };
  // Row 1: the km badge, then the runner's own plan (loud: the gel to eat and the drink to take).
  const top = make('div', 'sign-top');
  top.append(make('span', 'sign-badge', `${spec.km}K`));
  if (spec.plan.gel) {
    refs.eat = make('span', 'sign-eat');
    refs.eat.append(icon('gel'), make('b', '', '吃膠！'));
    top.append(refs.eat);
  }
  top.append(make('span', `sign-drink sign-drink-${spec.plan.drink}`, spec.plan.drinkText));
  body.append(top);
  // Row 2: what the organiser hands out. The official gel cell has its own colour.
  const items = make('div', 'sign-items');
  for (const it of spec.items) {
    const cell = make('div', `sign-item sign-item-${it.kind}`);
    cell.append(icon(it.kind), make('span', '', it.label));
    items.append(cell);
  }
  body.append(items);
  const foot = make('div', 'sign-foot');
  refs.dist = make('span', 'sign-dist');
  foot.append(refs.dist);
  if (spec.food.length) foot.append(make('span', 'sign-food', `食物：${foodText(spec, 3)}`));
  body.append(foot);
  root.append(body);
  root.dataset.tone = spec.tone;
  return { root, refs };
}

function buildCompact(spec) {
  const root = make('div', 'sign sign-compact');
  const body = make('div', 'sign-body');
  body.append(make('span', 'sign-badge', `${spec.km}K`));
  const row = make('span', 'sign-row');
  for (const it of spec.items) row.append(icon(it.kind));
  body.append(row);
  if (spec.plan.gel) body.append(make('span', 'sign-eat-dot', '膠'));
  root.append(body);
  root.dataset.tone = spec.tone;
  return { root, refs: { body, eat: null, dist: null } };
}

function createSigns(rootEl) {
  const nodes = new Map(); // `${km}:${mode}` -> { root, refs, size, dist }
  let obstacles = []; // [{ left, top, right, bottom }] in CSS px
  let shownBoxes = [];
  window.addEventListener('resize', () => nodes.forEach((n) => (n.size = null)));

  const get = (item) => {
    const key = `${item.spec.km}:${item.mode}`;
    let n = nodes.get(key);
    if (!n) {
      n = { ...(item.mode === 'big' ? buildBig(item.spec) : buildCompact(item.spec)), size: null, dist: '', key };
      rootEl.append(n.root);
      nodes.set(key, n);
    }
    return n;
  };

  return {
    setObstacles(rects) {
      obstacles = rects;
    },

    /** The boxes of the signs that are shown now (CSS px): other labels keep out of them. */
    rects() {
      return shownBoxes;
    },

    /**
     * @param {Array<{ spec, mode: 'big' | 'compact', distText?: string, distKm?: number, screen: { x, y } | null }>} items
     * @param {number} t the animation clock in seconds (the same clock as the running figures)
     * @param {{ limitY?: number, minTop?: number }} [frame] limitY: the big sign stays above this screen height (above the viewer's head tag);
     *   minTop: its top edge stays under this screen height (under the HUD, on a phone)
     */
    update(items, t, { limitY, minTop } = {}) {
      const wanted = new Set(items.map((i) => `${i.spec.km}:${i.mode}`));
      for (const [key, n] of nodes) {
        if (!wanted.has(key)) {
          n.root.remove();
          nodes.delete(key);
        }
      }
      const viewW = window.innerWidth;
      const viewH = window.innerHeight;
      const placed = [];
      // The big sign first (it wins a crowded spot), then the small ones from the nearest.
      const order = [...items].sort((a, b) => (a.mode === 'big' ? -1 : 0) - (b.mode === 'big' ? -1 : 0) || (a.distKm ?? 0) - (b.distKm ?? 0));
      for (const item of order) {
        const n = get(item);
        if (n.refs.dist && n.dist !== (item.distText ?? '')) {
          n.dist = item.distText ?? '';
          n.refs.dist.textContent = n.dist;
          n.size = null; // the width changes with the text
        }
        const s = item.screen;
        const fade = s?.fade ?? 1; // a far sign fades with its pole (see core/fade.js)
        let show = Boolean(s) && fade > 0.06 && Number.isFinite(s.x) && Number.isFinite(s.y);
        let scale = 1;
        if (show) {
          if (!n.size) n.size = { w: n.root.offsetWidth, h: n.root.offsetHeight };
          let { w, h } = n.size;
          let x = s.x;
          let y = s.y;
          if (item.mode === 'big') {
            // Stays on screen: sideways first, then down, away from the HUD and the caption, and above the viewer's head.
            const spot = fitSign({ x, y, w, h }, { obstacles, viewW, lowestY: limitY ?? viewH * 0.55, minTop });
            ({ x, y, scale } = spot);
            w *= scale;
            h *= scale;
            show = y - h < viewH - 60;
          } else {
            show = x > 20 && x < viewW - 20 && y > h && y < viewH - 20;
          }
          const box = { left: x - w / 2 - 3, right: x + w / 2 + 3, top: y - h - 3, bottom: y + 3 };
          if (show) show = (item.mode === 'big' || !obstacles.some((o) => hits(box, o))) && !placed.some((p) => hits(box, p));
          if (show) {
            placed.push(box);
            const wobble = Math.sin(t * 2.3 + item.spec.km) * BOB_PX;
            n.root.style.opacity = fade < 1 ? fade.toFixed(2) : '';
            n.root.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
            n.refs.body.style.transform = `translateY(${(item.mode === 'big' ? wobble : wobble * 0.5).toFixed(1)}px)`;
            if (n.refs.eat) {
              const hop = Math.abs(Math.sin(t * 4.4));
              n.refs.eat.style.transform = `translateY(${(-hop * BOUNCE_PX).toFixed(1)}px) rotate(${(Math.sin(t * 3.1) * 2.5).toFixed(1)}deg) scale(${(1 + hop * 0.06).toFixed(3)})`;
            }
          }
        }
        n.root.style.visibility = show ? 'visible' : 'hidden';
      }
      shownBoxes = placed;
    },
  };
}

exports.createSigns = createSigns;
},
"sim/core/cue-icons.js": function (exports, __require) {
// The small pictures of the phone caption band, as inline SVG strings (no files to load, no emoji fonts). Pure data.
// Each is a 24 x 24 line drawing in the current text colour; the page puts it in a coloured round badge.

const svg = (body) =>
  `<svg class="cue-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const dot = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="0.7" fill="currentColor"/>`;

const CUE_ICONS = {
  gel: svg('<path d="M8.6 3.5h6.8l-.9 3.1.9 2.2v10.1a2 2 0 0 1-2 2h-2.8a2 2 0 0 1-2-2V8.8l.9-2.2z"/><path d="M10.2 12.5h3.6M10.2 15.5h3.6"/>'),
  drink: svg('<path d="M12 3.5s6 6.3 6 10.5a6 6 0 0 1-12 0c0-4.2 6-10.5 6-10.5z"/>'),
  climb: svg('<path d="M3 19l7-9 4 4 7-9"/><path d="M15.5 5H21v5.5"/>'),
  down: svg('<path d="M3 5l7 9 4-4 7 9"/><path d="M15.5 19H21v-5.5"/>'),
  turn: svg('<path d="M8 20.5V9.5a4 4 0 0 1 8 0V17"/><path d="M12.3 13.6l3.7 3.8 3.7-3.8"/>'),
  flag: svg('<path d="M6 21V4"/><path d="M6 4.5h11l-2.6 4 2.6 4H6"/>'),
  decision: svg('<path d="M12 21v-8"/><path d="M12 13L6.5 7.5"/><path d="M12 13l5.5-5.5"/><path d="M6.5 11V7.5H10"/><path d="M14 7.5h3.5V11"/>'),
  clock: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.2l3.4 2"/>'),
  pin: svg('<path d="M12 21s6.5-5.9 6.5-11a6.5 6.5 0 0 0-13 0c0 5.1 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.2"/>'),
  cheer: svg('<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>'),
  warn: svg(`<path d="M12 3.8l9.3 16.2H2.7z"/><path d="M12 10v4.3"/>${dot(12, 17.2)}`),
  note: svg(`<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/>${dot(12, 7.8)}`),
};

/** The picture for a cue icon name; the plain "note" picture for a name we do not know. */
const cueIcon = (name) => CUE_ICONS[name] ?? CUE_ICONS.note;

exports.CUE_ICONS = CUE_ICONS;
exports.cueIcon = cueIcon;
},
"sim/captions.js": function (exports, __require) {
// Running captions: the reminder for now and the next one with its distance. Browser only; the text comes from core/cues.js.
//   wide screens and recordings: the long text, in two lines of the panel (the "cap-wide" nodes).
//   phone: a fixed band (the "cap-band" nodes): the action in large type, then the next reminder with its distance chip.
//   The short wording, the tone and the icon come from core/cue-short.js. Nothing opens and nothing is cut with an ellipsis.
const __imp0 = __require("sim/core/cue-icons.js"); const { cueIcon } = __imp0;

function createCaptions(root) {
  const q = (n) => [...root.querySelectorAll(`[data-cap="${n}"]`)];
  const one = (n) => q(n)[0];
  const wide = { now: q('now'), dist: q('dist'), next: q('next'), nextRow: one('next-row') };
  const band = { icon: one('icon'), act: one('act'), chip: one('chip'), nextRow: one('nxt-row'), next: one('nxt') };
  const cache = new Map();
  const set = (key, list, text) => {
    if (cache.get(key) === text) return false;
    cache.set(key, text);
    for (const node of list) node.textContent = text;
    return true;
  };
  let layoutDirty = true;
  let announced = null; // the cue that the band shows: the flash plays when it changes
  window.addEventListener('resize', () => (layoutDirty = true));

  const onPhone = () => band.act.offsetParent !== null;

  /** The action takes the band when it needs two lines (the next line steps aside); the next line takes a shorter form when the whole text is too wide. */
  function fitBand(c) {
    root.classList.remove('two-line');
    if (band.act.offsetHeight > parseFloat(getComputedStyle(band.act).lineHeight) * 1.5) root.classList.add('two-line');
    if (c.next) {
      for (const form of [c.next.short, c.next.brief, c.next.bare]) {
        band.next.textContent = form;
        if (band.next.scrollWidth <= band.next.clientWidth + 1) break;
      }
    }
  }

  /** One flash of the tone colour when the cue changes (CSS keeps it still for people who ask for less motion). */
  function flash() {
    root.classList.remove('flash');
    void root.offsetWidth; // a new animation starts only after a style flush
    root.classList.add('flash');
  }

  return {
    /**
     * @param {{ now: object|null, next: object|null }} c captionAt() result
     * @param {{ section?: string }} [frame] section: the colour of the road section, the flash colour of an information cue
     */
    render(c, { section } = {}) {
      set('now', wide.now, c.now?.text ?? '');
      root.dataset.kind = c.now?.kind ?? '';
      set('dist', wide.dist, c.next?.distText ?? '');
      set('next', wide.next, c.next?.text ?? '');
      wide.nextRow.hidden = !c.next;

      if (section) root.style.setProperty('--sec', section);
      const tone = c.now?.tone ?? 'info';
      const icon = c.now?.icon ?? 'note';
      root.dataset.tone = tone;
      root.dataset.icon = icon;
      if (set('icon', [], icon)) band.icon.innerHTML = cueIcon(icon); // our own constant strings (core/cue-icons.js)
      const changed = set('act', [band.act], c.now?.short ?? '');
      set('chip', [band.chip], c.next?.distText ?? '');
      band.nextRow.hidden = !c.next;
      const nextKey = c.next ? `${c.next.short}|${c.next.distText.length}` : ''; // the chip gets wider or narrower as the distance changes: fit again
      const nextChanged = cache.get('nextKey') !== nextKey;
      cache.set('nextKey', nextKey);
      if (onPhone() && (changed || nextChanged || layoutDirty)) {
        fitBand(c);
        layoutDirty = false;
        if (changed && announced !== null) flash();
      }
      if (changed) announced = c.now?.short ?? '';
    },
    rect: () => root.getBoundingClientRect(),
  };
}

exports.createCaptions = createCaptions;
},
"sim/core/screen-class.js": function (exports, __require) {
// Which layout a screen gets, and how big the minimap is on it. Pure arithmetic on pixel numbers.
//
// A phone in portrait is narrow, a phone in landscape is short: both get the compact layout (a fixed HUD block on top, a fixed
// caption band and one control row at the bottom, the rest of the screen is the 3D view). Wider and taller screens get the full panels.

const COMPACT_MAX_WIDTH = 600;
const COMPACT_MAX_HEIGHT = 520;
/** The same test as a media query string (the page watches it; CSS uses the class the page sets). */
const COMPACT_MEDIA = `(max-width: ${COMPACT_MAX_WIDTH}px), (max-height: ${COMPACT_MAX_HEIGHT}px)`;
/** In the default state at least this share of the screen height stays free for the 3D view: a portrait phone 60%, a landscape phone 50%. */
const MIN_FREE_FRACTION = { portrait: 0.6, landscape: 0.5 };
/** The share that applies to a screen. */
const minFreeFraction = ({ width, height }) => (width > height ? MIN_FREE_FRACTION.landscape : MIN_FREE_FRACTION.portrait);

const isCompact = ({ width, height }) => width <= COMPACT_MAX_WIDTH || height <= COMPACT_MAX_HEIGHT;

/**
 * Where the captions go:
 * side: top right, wide screens. bottom: recordings. strip: a fixed two-line band over the control bar, portrait phones.
 * top: the same band beside the HUD, landscape phones.
 * @returns {'side' | 'bottom' | 'strip' | 'top'}
 */
function captionDock({ width, height, record = false }) {
  if (record) return 'bottom';
  if (!isCompact({ width, height })) return 'side';
  return width > COMPACT_MAX_WIDTH ? 'top' : 'strip';
}

/** The box (CSS px) the minimap drawing must fit in. Compact screens show it as a sheet when opened: bigger, so the taps can be exact. */
function minimapBox({ width, height, record = false }) {
  if (record) return { maxW: 250, maxH: 130 };
  if (isCompact({ width, height })) return { maxW: Math.max(150, Math.min(width - 32, 340)), maxH: Math.max(90, Math.min(190, height - 190)) };
  return { maxW: 300, maxH: 160 };
}

/** Share of the screen height that is the free band for the 3D view. */
const freeFraction = ({ height, bandTop, bandBottom }) => Math.max(0, bandBottom - bandTop) / height;

/**
 * Where in the free band the runner stands (0 top .. 1 bottom). The band of a phone is short, and the aid sign and the "我" tag
 * stand above the runner, so the runner stands lower: 0.72 in portrait, 0.85 in landscape (the band there is only 230 px).
 * Wide screens and recordings keep 0.62.
 */
function runnerInBand({ width, height, record = false }) {
  if (record || !isCompact({ width, height })) return 0.62;
  return width > COMPACT_MAX_WIDTH ? 0.85 : 0.72;
}

exports.COMPACT_MAX_WIDTH = COMPACT_MAX_WIDTH;
exports.COMPACT_MAX_HEIGHT = COMPACT_MAX_HEIGHT;
exports.COMPACT_MEDIA = COMPACT_MEDIA;
exports.MIN_FREE_FRACTION = MIN_FREE_FRACTION;
exports.minFreeFraction = minFreeFraction;
exports.isCompact = isCompact;
exports.captionDock = captionDock;
exports.minimapBox = minimapBox;
exports.freeFraction = freeFraction;
exports.runnerInBand = runnerInBand;
},
"sim/compact-ui.js": function (exports, __require) {
// Phone layout behaviour. On a phone (portrait or landscape) the HUD and the caption band are fixed: nothing opens over the picture.
// Only two things open on a tap, one at a time: the sheet of the "更多" button (scrubber, section jumps, site row) and the minimap panel.
// Browser only. Which screens are "compact" is decided in core/screen-class.js; the look is in sim.css (body.compact).
const __imp0 = __require("sim/core/screen-class.js"); const { COMPACT_MEDIA } = __imp0;

/** A panel that opens with a class on its root (the controls sheet). */
function classPanel(root, trigger, { openClass = 'open' } = {}) {
  return {
    trigger,
    isOpen: () => root.classList.contains(openClass),
    set(open) {
      root.classList.toggle(openClass, open);
      trigger?.setAttribute('aria-expanded', String(open));
    },
  };
}

/**
 * @param {{ panels: Record<string, { trigger?: HTMLButtonElement | null, isOpen: () => boolean, set: (open: boolean) => void }>,
 *           tapAway?: HTMLElement, onChange?: (compact: boolean) => void }} cfg
 *   A panel with a trigger button opens and closes with a tap on it; a panel without one (the minimap) calls opened(name) itself.
 */
function createCompactUi({ panels, tapAway, onChange }) {
  const query = window.matchMedia(COMPACT_MEDIA);
  const names = Object.keys(panels);

  const closeAll = (except) => {
    for (const name of names) if (name !== except && panels[name].isOpen()) panels[name].set(false);
  };
  const toggle = (name) => {
    const open = !panels[name].isOpen();
    closeAll(name);
    panels[name].set(open);
  };

  for (const name of names) panels[name].trigger?.addEventListener('click', () => query.matches && toggle(name));

  // a tap on the map, or Escape, puts everything away
  tapAway?.addEventListener('pointerdown', () => query.matches && closeAll());
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeAll());

  const apply = () => document.body.classList.toggle('compact', query.matches);
  apply();
  query.addEventListener('change', () => {
    closeAll();
    apply();
    onChange?.(query.matches);
  });

  return {
    compact: () => query.matches,
    /** A panel opened by its own button: close the others. */
    opened(name) {
      closeAll(name);
    },
    closeAll: () => closeAll(),
  };
}

exports.classPanel = classPanel;
exports.createCompactUi = createCompactUi;
},
"sim/controls.js": function (exports, __require) {
// On-screen controls and keyboard: play/pause, speed, view, scrubber, section jumps, hold-to-run.
// Browser only. It reports intents through callbacks and shows the state it is given.
const __imp0 = __require("sim/core/playback.js"); const { SPEEDS, nextSpeed } = __imp0;
const __imp1 = __require("sim/core/camera-rig.js"); const { VIEWS } = __imp1;
const __imp2 = __require("sim/core/palette.js"); const { SECTION_COLORS, FALLBACK_SECTION_COLOR } = __imp2;
const __imp3 = __require("sim/core/hud-model.js"); const { scrubText } = __imp3;

const RUN_KEYS = new Set(['ArrowUp', ' ', 'Spacebar']);
const isTyping = (t) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'range');

/**
 * @param {HTMLElement} root the #controls element (markup in index.html)
 * @param {{ sections: Array, totalKm: number, on: { togglePlay, setSpeed, setView, seek, hold, resetView } }} cfg
 *   setSpeed gets a number (plan playback ×N) or 'tour' (variable speed tour)
 */
function createControls(root, { sections, totalKm, on }) {
  const q = (s) => root.querySelector(s);
  const playBtn = q('[data-ctl="play"]');
  const scrub = q('[data-ctl="scrub"]');
  const speedBox = q('[data-ctl="speeds"]');
  const viewBox = q('[data-ctl="views"]');
  const jumpBox = q('[data-ctl="jumps"]');
  const runBtn = q('[data-ctl="run"]');
  const resetBtn = q('[data-ctl="reset-view"]');
  const speedCycle = q('[data-ctl="speed-cycle"]');
  const viewCycle = q('[data-ctl="view-cycle"]');
  const speedLabel = q('[data-ctl="speed-label"]');
  const viewLabel = q('[data-ctl="view-label"]');
  const moreBtn = q('[data-ctl="more"]');
  let speedNow = null;

  scrub.min = '0';
  scrub.max = String(totalKm);
  scrub.step = '0.005';
  q('[data-ctl="scrub-km"]').textContent = scrubText(0, totalKm); // the length of the course is the race's, not the page's

  const button = (text, attrs = {}) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    Object.assign(b.dataset, attrs);
    return b;
  };

  speedBox.replaceChildren(...SPEEDS.map((s) => button(`×${s}`, { speed: s })), button('導覽', { speed: 'tour' }));
  speedBox.lastChild.title = '變速導覽：一般路段快，特殊地點放慢';
  viewBox.replaceChildren(...Object.values(VIEWS).map((v) => button(v.label, { view: v.id })));
  jumpBox.replaceChildren(
    ...sections.map((s) => {
      const b = button(s.name, { km: s.fromKm });
      b.style.setProperty('--sec', SECTION_COLORS[s.id] ?? FALLBACK_SECTION_COLOR);
      b.title = `跳到 ${s.fromKm} 公里`;
      return b;
    })
  );

  playBtn.addEventListener('click', () => on.togglePlay());
  speedBox.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) on.setSpeed(b.dataset.speed === 'tour' ? 'tour' : Number(b.dataset.speed));
  });
  viewBox.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) on.setView(b.dataset.view);
  });
  jumpBox.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) on.seek(Number(b.dataset.km));
  });
  // Phones: one button for each, tapped round and round (the full rows are hidden there)
  speedCycle.addEventListener('click', () => on.setSpeed(nextSpeed(speedNow)));
  viewCycle.addEventListener('click', () => on.setView(null));
  scrub.addEventListener('input', () => on.seek(Number(scrub.value)));
  resetBtn.addEventListener('click', () => on.resetView());

  // Run mode: hold the button (touch or mouse) or ArrowUp / space.
  const release = () => on.hold(false);
  runBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    runBtn.setPointerCapture?.(e.pointerId);
    on.hold(true);
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) runBtn.addEventListener(ev, release);
  runBtn.addEventListener('contextmenu', (e) => e.preventDefault());

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
    if (RUN_KEYS.has(e.key)) {
      e.preventDefault(); // no page scroll, no button "click" from space, no range step from ArrowUp
      on.hold(true);
    } else if (e.key === 'p' || e.key === 'P') on.togglePlay();
    else if (e.key === 'v' || e.key === 'V') on.setView(null); // null = toggle
  });
  document.addEventListener('keyup', (e) => {
    if (RUN_KEYS.has(e.key)) {
      e.preventDefault();
      release();
    }
  });
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', release);

  const mark = (box, attr, value) => {
    for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset[attr] === String(value)));
  };

  return {
    /** The "更多" button (phones): it opens the scrubber and the section jumps as a sheet over the bar. */
    moreButton: moreBtn,
    /** @param {{ playing: boolean, holding: boolean, speed: number | 'tour', view: string, km: number, offsetActive: boolean }} s */
    sync(s) {
      playBtn.textContent = s.playing ? '暫停' : '播放';
      playBtn.setAttribute('aria-pressed', String(s.playing));
      runBtn.setAttribute('aria-pressed', String(s.holding));
      mark(speedBox, 'speed', s.speed);
      mark(viewBox, 'view', s.view);
      speedNow = s.speed;
      speedLabel.textContent = s.speed === 'tour' ? '導覽' : `×${s.speed}`;
      viewLabel.textContent = VIEWS[s.view]?.label ?? '';
      resetBtn.disabled = !s.offsetActive;
      scrub.value = String(s.km);
      q('[data-ctl="scrub-km"]').textContent = scrubText(s.km, totalKm);
    },
  };
}

exports.createControls = createControls;
},
"sim/camera-control.js": function (exports, __require) {
// Mouse, wheel, trackpad and touch control of the follow camera. Browser only.
// It turns pointer events into a view offset (core/view-offset.js) and reports it: it never moves the map itself.
// The follow loop applies the offset every frame, so there is one writer of the camera and nothing to fight.
//   wheel / trackpad pinch   zoom the follow distance
//   left drag (also ctrl-drag, right drag)   orbit around the runner and tilt
//   two fingers   pinch to zoom;  one finger   drag to orbit
//   double click / double tap   back to the default view
const __imp0 = __require("sim/core/view-offset.js"); const { orbit, zoomBy, wheelFactor, pinchFactor } = __imp0;

/**
 * @param {HTMLElement} el the map container: only events that start on it count, so dragging on the HUD, the
 *   controls or the minimap never moves the camera (those are separate elements above the map)
 * @param {{ getOffset: () => object, getView: () => object, onChange: (offset: object) => void, onReset: () => void }} cfg
 * @returns {{ destroy: () => void }}
 */
function createCameraControl(el, { getOffset, getView, onChange, onReset }) {
  const pointers = new Map(); // pointerId -> { x, y }
  let pending = null; // input of this animation frame: { dx, dy, zoom }
  let raf = 0;

  const flush = () => {
    raf = 0;
    if (!pending) return;
    const view = getView();
    let o = getOffset();
    if (pending.dx || pending.dy) o = orbit(o, { dxPx: pending.dx, dyPx: pending.dy }, view);
    if (pending.zoom !== 1) o = zoomBy(o, pending.zoom, view);
    pending = null;
    onChange(o);
  };
  // Many events can arrive per frame (a trackpad sends dozens): add them up and apply once.
  const queue = ({ dx = 0, dy = 0, zoom = 1 }) => {
    pending ??= { dx: 0, dy: 0, zoom: 1 };
    pending.dx += dx;
    pending.dy += dy;
    pending.zoom *= zoom;
    if (!raf) raf = requestAnimationFrame(flush);
  };

  const onMapControl = (e) => Boolean(e.target?.closest?.('.maplibregl-ctrl')); // the attribution links keep working
  const distance = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  const on = (type, fn, opts) => {
    el.addEventListener(type, fn, opts);
    return () => el.removeEventListener(type, fn, opts);
  };
  const offs = [
    on('wheel', (e) => {
      if (onMapControl(e)) return;
      e.preventDefault(); // no page zoom, no scroll
      queue({ zoom: wheelFactor(e) });
    }, { passive: false }),
    on('pointerdown', (e) => {
      if (onMapControl(e) || (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture?.(e.pointerId);
      el.classList.add('dragging');
    }),
    on('pointermove', (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const before = pointers.size === 2 ? distance() : 0;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) queue({ zoom: pinchFactor(before, distance()) });
      else if (pointers.size === 1) queue({ dx: e.clientX - prev.x, dy: e.clientY - prev.y });
    }),
    ...['pointerup', 'pointercancel'].map((type) =>
      on(type, (e) => {
        pointers.delete(e.pointerId);
        el.releasePointerCapture?.(e.pointerId);
        if (pointers.size === 0) el.classList.remove('dragging');
      })
    ),
    on('dblclick', (e) => {
      if (onMapControl(e)) return;
      onReset();
    }),
    on('contextmenu', (e) => e.preventDefault()), // a right drag orbits: no menu
  ];

  return {
    destroy() {
      for (const off of offs) off();
      if (raf) cancelAnimationFrame(raf);
    },
  };
}

exports.createCameraControl = createCameraControl;
},
"sim/minimap.js": function (exports, __require) {
// The minimap panel: the whole course on a canvas, the part already run solid and the rest dim, the viewer as a dot
// with an arrow. Browser only: the geometry (projection, ticks, nearest km) comes from core/minimap.js.
//
// A tap or click on the line seeks to that km; a tap on the header folds the panel to its header.
const __imp0 = __require("sim/core/minimap.js"); const { chooseKm } = __imp0;

const INK = '#cfd8e3';
const ME = '#c6ff00';
const MARK_COLORS = { start: '#00c853', finish: '#e53935', turnaround: '#ab47bc' };
const GEL_COLOR = '#ffc107';

/**
 * @param {HTMLElement} root the panel (see index.html)
 * @param {{ build: (box: object) => object, colors: Record<string, string>, fallbackColor: string,
 *           onSeek?: (km: number) => void, onToggle?: (collapsed: boolean) => void, interactive?: boolean }} cfg
 *   build(box) gives the core model for a box { maxW, maxH }; colors: section id -> colour
 */
function createMinimap(root, { build, colors, fallbackColor, onSeek, onToggle, interactive = true }) {
  const canvas = root.querySelector('[data-mm="canvas"]');
  const head = root.querySelector('[data-mm="toggle"]');
  const kmText = root.querySelector('[data-mm="km"]');
  const ctx = canvas.getContext('2d');
  let model = null;
  let boxKey = '';
  let km = 0;
  let hover = null; // { x, y, km }: where the pointer is on the line
  let drawnKey = '';
  let labelEvery = 1; // 1: every 5 km tick has a label, 2: every other one (small panels)
  let fullRuns = [];
  const colorOf = (id) => colors[id] ?? fallbackColor;

  function layout(box) {
    const key = `${box.maxW}x${box.maxH}@${window.devicePixelRatio || 1}`;
    if (key === boxKey) return;
    boxKey = key;
    model = build(box);
    fullRuns = model.runs(model.totalKm);
    labelEvery = box.maxW < 170 ? 2 : 1;
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = `${model.w}px`;
    canvas.style.height = `${model.h}px`;
    canvas.width = Math.round(model.w * dpr);
    canvas.height = Math.round(model.h * dpr);
    drawnKey = '';
  }

  function path(points) {
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  }

  function strokeRuns(runs, width, alpha) {
    ctx.lineWidth = width;
    ctx.globalAlpha = alpha;
    for (const run of runs) {
      if (run.points.length < 2) continue;
      ctx.strokeStyle = colorOf(run.sectionId);
      path(run.points);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function disc(x, y, r, fill, stroke, lineWidth = 1) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }

  function draw() {
    if (!model || root.classList.contains('collapsed')) return;
    const key = `${boxKey}|${km.toFixed(3)}|${hover ? hover.km.toFixed(2) : ''}`;
    if (key === drawnKey) return;
    drawnKey = key;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, model.w, model.h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    strokeRuns(fullRuns, 2.6, 0.42); // the whole course, dim
    // 5 km ticks
    ctx.font = '600 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.lineWidth = 1;
    model.ticks.forEach((t, i) => {
      ctx.beginPath();
      ctx.moveTo(t.x, t.y);
      ctx.lineTo(t.x + t.nx * 4.5, t.y + t.ny * 4.5);
      ctx.stroke();
      if (i % labelEvery === 0 && t.km > 0) ctx.fillText(t.label, t.lx, t.ly);
    });
    strokeRuns(model.runs(km), 3.6, 1); // what has been run, solid
    for (const a of model.aid) {
      if (a.gel) disc(a.x, a.y, 3.3, GEL_COLOR, '#1b1300', 1.1);
      else disc(a.x, a.y, 2.3, '#e8eef5', 'rgba(0,0,0,0.55)', 0.8);
    }
    ctx.font = '700 8px system-ui, "PingFang TC", "Noto Sans TC", sans-serif';
    for (const m of model.markers) {
      disc(m.x, m.y, 5.6, MARK_COLORS[m.kind] ?? '#fff', '#fff', 1);
      ctx.fillStyle = '#fff';
      ctx.fillText(m.label, m.x, m.y + 0.5);
    }
    if (hover) disc(hover.x, hover.y, 5, 'rgba(255,255,255,0.25)', '#fff', 1.4);

    const me = model.at(km);
    ctx.save();
    ctx.translate(me.x, me.y);
    ctx.rotate(me.angleRad);
    ctx.beginPath(); // the arrow: ahead of the dot
    ctx.moveTo(11, 0);
    ctx.lineTo(5.5, -4.2);
    ctx.lineTo(5.5, 4.2);
    ctx.closePath();
    ctx.fillStyle = ME;
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.2;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    disc(me.x, me.y, 7.5, 'rgba(198,255,0,0.28)');
    disc(me.x, me.y, 4.3, ME, '#111', 1.5);
  }

  const pointer = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * model.w) / r.width, y: ((e.clientY - r.top) * model.h) / r.height };
  };
  const hit = (e, maxPx) => {
    const { x, y } = pointer(e);
    const h = model.nearestKm(x, y, { nearKm: km, maxPx });
    return h && { ...model.at(h.km), km: h.km, hit: h };
  };

  if (interactive) {
    canvas.addEventListener('click', (e) => {
      const h = model && hit(e, e.pointerType === 'touch' ? 26 : 18);
      if (h) onSeek?.(chooseKm(h.hit, km));
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || !model) return;
      const h = hit(e, 14);
      hover = h ? { x: h.x, y: h.y, km: h.km } : null;
      kmText.textContent = hover ? `跳到 ${hover.km.toFixed(1)} 公里` : `${km.toFixed(1)} 公里`;
      draw();
    });
    canvas.addEventListener('pointerleave', () => {
      hover = null;
      kmText.textContent = `${km.toFixed(1)} 公里`;
      draw();
    });
    head.addEventListener('click', () => {
      setCollapsed(!root.classList.contains('collapsed'));
      onToggle?.(root.classList.contains('collapsed')); // the page closes its other panels when this one opens
    });
  } else {
    head.disabled = true;
  }

  function setCollapsed(on) {
    root.classList.toggle('collapsed', on);
    head.setAttribute('aria-expanded', String(!on));
    drawnKey = '';
    draw();
  }

  return {
    /** Size the drawing for this box; the model is rebuilt only when the box changes. */
    setBox(box) {
      layout(box);
      draw();
    },
    /** The viewer is at this km. */
    update(nextKm) {
      km = nextKm;
      if (!hover) kmText.textContent = `${km.toFixed(1)} 公里`;
      draw();
    },
    setCollapsed,
    isCollapsed: () => root.classList.contains('collapsed'),
    /** Pixel position of the panel (for the labels and signs to keep out). */
    rect: () => root.getBoundingClientRect(),
    /** Move the panel down from the top edge (CSS px); null puts it back at the top. */
    setTop(px) {
      if (px === null) root.style.removeProperty('--mm-top');
      else root.style.setProperty('--mm-top', `${Math.round(px)}px`);
    },
    /** Where km is on the screen (client px): for tests and for anything that wants to point at the line. */
    clientPointAt(atKm) {
      const r = canvas.getBoundingClientRect();
      const p = model.at(atKm);
      return { x: r.left + (p.x * r.width) / model.w, y: r.top + (p.y * r.height) / model.h };
    },
    model: () => model,
  };
}

exports.createMinimap = createMinimap;
},
"sim/main.js": function (exports, __require) {
// Composition root of the 3D course page (browser only).
// data + domain -> core (route, camera, HUD model) -> MapLibre stage + DOM HUD and controls.
//
// URL parameters: target=h:mm:ss  view=chase|overview|low  km=<start km>  speed=<1|10|30|60|120>
//                 mode=tour (variable speed tour; tourSec=<video seconds>)
//                 race=half (the half marathon; default: the last race chosen, else the full marathon)
//                 fade=0 (no distance fade: for comparing)  play=1 (start playing)  record=1 (no controls, for frame capture)  terrain=1 (hills and sky horizon from Mapterhorn; off by default, the coarse DEM steps the bridge decks)
const __imp0 = __require("sim/core/route-model.js"); const { createRoute } = __imp0;
const __imp1 = __require("sim/core/heading.js"); const { buildHeadingTable } = __imp1;
const __imp2 = __require("sim/core/camera-rig.js"); const { cameraFor, VIEWS, nextView, runnerScreenFraction } = __imp2;
const __imp3 = __require("sim/core/view-offset.js"); const { offsetView, DEFAULT_OFFSET, isDefault } = __imp3;
const __imp4 = __require("sim/core/layout-math.js"); const { lensShiftPadding } = __imp4;
const __imp5 = __require("sim/core/events.js"); const { buildEvents, activeEvents } = __imp5;
const __imp6 = __require("sim/core/hud-model.js"); const { buildHud, distanceText, finishSummary } = __imp6;
const __imp7 = __require("sim/core/landmarks.js"); const { placeLandmarks, withFinishArch, labelSet } = __imp7;
const __imp8 = __require("sim/core/crowd.js"); const { cheerAt } = __imp8;
const __imp9 = __require("sim/core/cues.js"); const { buildCues, captionAt, FINISH_CAPTION } = __imp9;
const __imp10 = __require("sim/core/tour.js"); const { buildPois, createTour, createTourPlayer, swingAt } = __imp10;
const __imp11 = __require("sim/core/scene-statics.js"); const { buildStatics, aidAnchors } = __imp11;
const __imp12 = __require("sim/core/aid-signs.js"); const { buildStationSpecs, signsFor, allCompact } = __imp12;
const __imp13 = __require("sim/core/player.js"); const { createPlayer } = __imp13;
const __imp14 = __require("sim/core/playback.js"); const { kmAtTime, chipSecAtKm, kmPerWallSec, SPEEDS } = __imp14;
const __imp15 = __require("sim/core/scene-data.js"); const { buildRibbon, buildDeck, buildMarkers, buildRunner } = __imp15;
const __imp16 = __require("sim/core/style.js"); const { buildStyle } = __imp16;
const __imp17 = __require("sim/core/minimap.js"); const { buildMinimap } = __imp17;
const __imp18 = __require("sim/core/palette.js"); const { SECTION_COLORS, FALLBACK_SECTION_COLOR } = __imp18;
const __imp19 = __require("sim/core/fade.js"); const { stepReveal, FADE_END } = __imp19;
const __imp20 = __require("sim/core/mesh.js"); const { MeshBuilder } = __imp20;
const __imp21 = __require("sim/core/pack.js"); const { createPack, PACK_TABLES } = __imp21;
const __imp22 = __require("sim/core/runner-scene.js"); const { buildRunnerMesh } = __imp22;
const __imp23 = __require("sim/core/crowd-scene.js"); const { createCrowd, buildCrowdMesh } = __imp23;
const __imp24 = __require("sim/core/fireworks.js"); const { fireworksAt, duskAt, hasEnded, FINISH_HOLD_SEC } = __imp24;
const __imp25 = __require("sim/core/finale.js"); const { reachedFinish, finaleState, finaleCamera, showCentre } = __imp25;
const __imp26 = __require("sim/core/page-text.js"); const { pageTitle, faviconHref } = __imp26;
const __imp27 = __require("sim/models-layer.js"); const { createModelsLayer } = __imp27;
const __imp28 = __require("src/domain/course.js"); const { sectionAt } = __imp28;
const __imp29 = __require("sim/inputs.js"); const { loadPlan } = __imp29;
const __imp30 = __require("sim/map-loader.js"); const { loadMapLibre, fetchBaseStyle } = __imp30;
const __imp31 = __require("sim/stage.js"); const { createStage } = __imp31;
const __imp32 = __require("sim/hud.js"); const { createHud } = __imp32;
const __imp33 = __require("sim/site-ui.js"); const { mountSiteUi } = __imp33;
const __imp34 = __require("sim/labels.js"); const { createLabels } = __imp34;
const __imp35 = __require("sim/signs.js"); const { createSigns } = __imp35;
const __imp36 = __require("sim/captions.js"); const { createCaptions } = __imp36;
const __imp37 = __require("sim/compact-ui.js"); const { createCompactUi, classPanel } = __imp37;
const __imp38 = __require("sim/core/screen-class.js"); const { captionDock, isCompact, minimapBox: minimapBoxFor, runnerInBand: runnerInBandFor } = __imp38;
const __imp39 = __require("sim/controls.js"); const { createControls } = __imp39;
const __imp40 = __require("sim/camera-control.js"); const { createCameraControl } = __imp40;
const __imp41 = __require("sim/minimap.js"); const { createMinimap } = __imp41;
const __imp42 = __require("sim/config.js"); const { filesFor, TOUR_DURATION_SEC, ROUTE_SMOOTH_M, BUILDING_CORRIDOR, TERRAIN_TILEJSON, TERRAIN_MAXZOOM, DEFAULT_SPEED, MAPLIBRE_VERSION } = __imp42;

const PHONE_CROWD_BUDGET = { full: 50, lite: 80, micro: 170 }; // people drawn per frame on a phone (a small screen shows less, and the upload is cheaper)
const CALLOUT_MIN_WINDOW_KM = 0.3;
const CALLOUT_SECONDS = 3.5; // a callout stays up at least this long on screen

const params = new URLSearchParams(window.location.search);
const record = params.get('record') === '1';
const tourSec = Number(params.get('tourSec')) > 0 ? Number(params.get('tourSec')) : TOUR_DURATION_SEC;
const terrainOn = params.get('terrain') === '1';
const capBuildings = params.get('buildings') !== 'real';
document.body.classList.toggle('record', record);

const statusEl = document.getElementById('status');
const setStatus = (text, isError = false) => {
  statusEl.textContent = text;
  statusEl.hidden = !text;
  statusEl.classList.toggle('error', isError);
};

/** Buildings within this distance of a landmark's centre are flattened: its model replaces them. */
const hideRadiusOf = (lm) => lm.hideRadiusM ?? (lm.lengthM && lm.widthM ? Math.min(60, Math.max(2, 0.3 * Math.min(lm.lengthM, lm.widthM))) : 2);

const LABEL_MAX_HEIGHT_M = 130;

async function fetchJson(url, what) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`無法載入${what}（HTTP ${res.status}）`);
  return res.json();
}

/** The route as [lon, lat] every nth vertex (and the last one), for the building-height corridor. */
function corridorLine(route, nth) {
  const line = route.coords.filter((_, i) => i % nth === 0).map(([lon, lat]) => [lon, lat]);
  const [lon, lat] = route.coords.at(-1);
  line.push([lon, lat]);
  return line;
}

async function boot() {
  setStatus('載入路線與配速計畫…');
  const { race, data, plan, fuel, notice, query } = loadPlan();
  const { course, strategy } = data;
  const files = filesFor(race);
  document.title = pageTitle(race);
  document.querySelector('link[rel="icon"]')?.setAttribute('href', faviconHref(course.distanceKm));
  // The half marathon has no organizer gel station: drop that legend item.
  const gelLegend = document.querySelector('[data-mm="gel-legend"]');
  if (gelLegend) gelLegend.hidden = !course.aidStations.some((a) => a.gel);
  const [routeJson, landmarkList, cheerData] = await Promise.all([
    fetchJson(files.route, '路線'),
    fetchJson(files.landmarks, '地標'),
    fetchJson(files.cheer, '加油區'),
  ]);
  const route = createRoute(routeJson, { smoothM: ROUTE_SMOOTH_M });
  const headings = buildHeadingTable(route);
  const stationSpecs = buildStationSpecs(fuel.stations);
  const events = buildEvents(course, route, stationSpecs);
  const gelKms = new Set(fuel.stations.filter((s) => s.gel).map((s) => s.km));
  const placed = placeLandmarks(withFinishArch(landmarkList, route), route);
  const cheerSpots = cheerData.spots;
  const cues = buildCues({
    race, strategy, course, fuel, plan, landmarks: placed, cheerSpots,
    turnarounds: route.points.filter((p) => p.kind === 'turnaround' || p.kind === 'floodgate'),
  });
  const tour = createTour(
    buildPois({
      course, points: route.points, gelKms: [...gelKms], landmarks: placed, cheerSpots,
      checkpointsKm: plan.goals.A.checkpoints.map((c) => c.km),
    }),
    { totalKm: course.distanceKm, durationSec: tourSec }
  );
  const aidKms = fuel.stations.map((s) => s.km);

  const startSpeed = SPEEDS.includes(Number(params.get('speed'))) ? Number(params.get('speed')) : DEFAULT_SPEED;
  const planPlayer = createPlayer(plan, { speed: startSpeed });
  const tourPlayer = createTourPlayer(tour);
  let mode = params.get('mode') === 'tour' ? 'tour' : 'plan';
  let player = mode === 'tour' ? tourPlayer : planPlayer;
  const startKm = Number(params.get('km'));
  if (params.has('km') && Number.isFinite(startKm)) player.seekKm(startKm);
  let swingForced = false; // the recorder asks for the tour camera swing in its frames
  let view = VIEWS[params.get('view')] ?? VIEWS.chase;
  let offset = DEFAULT_OFFSET; // the viewer's zoom / orbit / tilt on top of the view preset (never used while recording)
  /** The preset with the viewer's offset applied: what the follow loop actually uses. */
  const activeView = () => (record ? { ...view, yawDeg: 0 } : offsetView(view, offset));
  let recordRate = 0; // km per video second, set by seek() during frame capture

  setStatus('載入地圖…');
  const [maplibregl, baseStyle] = await Promise.all([loadMapLibre(), fetchBaseStyle()]);
  const markers = buildMarkers(route);
  const style = buildStyle(baseStyle, {
    scene: {
      deck: buildDeck(route),
      ribbon: buildRibbon(route, (km) => sectionAt(course, km).id),
      posts: markers.posts,
      labels: markers.labels,
      runner: buildRunner(route.pointAt(0), { beaconM: view.beaconM, bodyless: true }),
    },
    terrain: terrainOn ? { demUrl: TERRAIN_TILEJSON, exaggeration: 1, maxzoom: TERRAIN_MAXZOOM } : null,
    hideBuildingsAt: placed.filter((l) => l.hasModel && !['arch', 'bridge', 'roundabout'].includes(l.kind)).map((l) => [l.lon, l.lat, hideRadiusOf(l)]),
    corridor: capBuildings ? { ...BUILDING_CORRIDOR, line: corridorLine(route, BUILDING_CORRIDOR.lineEveryNthVertex) } : null,
  });
  const stage = createStage({
    maplibregl,
    container: document.getElementById('map'),
    style,
    terrain: terrainOn,
    pixelRatio: record ? 1 : undefined,
  });
  await stage.loaded();
  const models = createModelsLayer({ maplibregl, fade: params.get('fade') !== '0' });
  stage.map.addLayer(models.layer);
  // After a jump (scrubber, section button) the models wait until the map tiles around the new spot are in.
  let revealValue = record ? 1 : 0;
  let jumpPending = !record;
  let tilesReadyFrames = 0;
  models.setReveal(revealValue);
  const markJump = () => {
    if (record) return;
    revealValue = 0;
    jumpPending = true;
    tilesReadyFrames = 0;
    models.setReveal(0);
  };
  const showModels = () => {
    revealValue = 1;
    jumpPending = false;
    models.setReveal(1);
  };
  const statics = buildStatics({ route, placed, stations: fuel.stations });
  const crowd = createCrowd(route, cheerSpots);
  models.setStatics(statics);
  // The finish: fireworks over the stadium (full marathon) or over the road past the line (half marathon).
  // finishT = seconds since the runner reached the finish line (null before).
  const totalKm = course.distanceKm;
  const finishLine = route.pointAt(totalKm);
  const centre = showCentre(route, placed.find((l) => l.id === 'stadium'));
  const showOrigin = { lon: centre.lon, lat: centre.lat, alt: 0 };
  const packTables = PACK_TABLES[race];
  const finishInfo = finishSummary({ plan, course });
  let finishT = null;
  const RUN_STOP_SEC = 1.2; // the runners slow to a stop in this time after the line
  // A label hangs above its landmark, but never higher than a camera at street level can look: the 101 is 500 m tall.
  const labelHeightOf = (m) => Math.min(m.topM, LABEL_MAX_HEIGHT_M);
  const topOfLandmark = new Map(statics.filter((m) => m.landmarkIds).flatMap((m) => m.landmarkIds.map((id) => [id, labelHeightOf(m)])));
  const runnerMesh = new MeshBuilder(40000);
  const pack = createPack();
  let animTime = 0; // seconds of running animation: advances only while the viewer moves

  const hud = createHud(document.getElementById('hud'));
  if (!record) mountSiteUi(document.getElementById('hud'), { targetSec: plan.targetSec, query, race }, document.querySelector('[data-ctl="sheet"]')); // the site bar: not in a recording
  hud.setNotice(notice);
  hud.onReplay(() => window.sim.replayShow());
  const captionsEl = document.getElementById('captions');
  const captions = createCaptions(captionsEl);
  const labels = createLabels(document.getElementById('labels'));
  const signs = createSigns(document.getElementById('signs'));
  const anchorOfStation = new Map(aidAnchors(route, fuel.stations).map((a) => [a.km, a]));
  let labelItems = [];
  let meHeightPx = 0; // how tall the viewer's figure is on screen, for the size check (state().meHeightPx)
  let obstacleRects = []; // HUD, caption strip and controls on screen: labels and signs keep out
  const ME_TAG_PX = 40; // the "我" tag stands this high over the viewer's head
  models.setAnchors([], null);
  /** Put the viewer at km (the scrubber and the minimap): the models wait for the tiles of the new place. */
  const jumpToKm = (km) => {
    player.seekKm(km);
    markJump();
    renderFrame();
  };
  const controls = record
    ? null
    : createControls(document.getElementById('controls'), {
        sections: course.sections,
        totalKm: course.distanceKm,
        on: {
          togglePlay: () => {
            player.togglePlay();
            syncControls();
          },
          setSpeed: (s) => {
            if (s === 'tour') setMode('tour');
            else {
              setMode('plan');
              player.setSpeed(s);
            }
            syncControls();
          },
          setView: (id) => {
            view = id ? VIEWS[id] ?? view : nextView(view);
            offset = DEFAULT_OFFSET; // another preset starts from its own default
            markJump();
            applyLayout();
            renderFrame();
          },
          resetView: () => resetOffset(),
          seek: jumpToKm,
          hold: (on) => {
            player.hold(on);
            syncControls();
          },
        },
      });
  // The minimap: the whole course, north up. A tap on the line seeks (it prefers the km nearest the viewer where the course doubles back).
  const screen = () => ({ width: window.innerWidth, height: window.innerHeight, record });
  const compactNow = () => !record && isCompact(screen());
  const minimapBox = () => minimapBoxFor(screen());
  let ui = null; // the phone layout's panels (see compact-ui.js); not in a recording
  const minimap = createMinimap(document.getElementById('minimap'), {
    build: (box) => buildMinimap({ route, sectionIdAt: (km) => sectionAt(course, km).id, stations: fuel.stations, box }),
    colors: SECTION_COLORS,
    fallbackColor: FALLBACK_SECTION_COLOR,
    onSeek: jumpToKm,
    onToggle: (collapsed) => {
      if (!collapsed) ui?.opened('minimap');
      placeMinimap();
    },
    interactive: !record,
  });
  minimap.setBox(minimapBox());
  const hudEl = document.getElementById('hud');
  /** Under the caption strip on a wide screen, under the HUD on a portrait phone, in the corner in a landscape phone and when recording. */
  function placeMinimap() {
    if (record) return;
    const dock = captionDock(screen());
    const below = dock === 'side' || (dock === 'top' && !minimap.isCollapsed()); // the round button of a landscape phone sits in the corner, the opened panel under the strip
    minimap.setTop(below ? captionsEl.getBoundingClientRect().bottom + 8 : dock === 'strip' ? hudEl.getBoundingClientRect().bottom + 8 : null);
  }
  if (!record) {
    ui = createCompactUi({
      panels: {
        controls: classPanel(document.getElementById('controls'), controls.moreButton),
        minimap: { isOpen: () => !minimap.isCollapsed(), set: (open) => minimap.setCollapsed(!open) },
      },
      tapAway: document.getElementById('map'),
      onChange: (compact) => {
        minimap.setCollapsed(compact); // a phone starts with the minimap as a small button, a wide screen with the panel
        applyLayout();
        renderFrame();
      },
    });
    if (ui.compact()) minimap.setCollapsed(true);
  }
  const syncControls = () =>
    controls?.sync({
      playing: player.state.playing, holding: player.state.holding, speed: mode === 'tour' ? 'tour' : player.state.speed,
      view: view.id, km: player.km, offsetActive: !isDefault(offset),
    });

  // One frame per animation frame at most, however many pointer events arrive.
  let renderQueued = false;
  const requestRender = () => {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      renderFrame();
    });
  };
  const setOffset = (o) => {
    offset = o;
    requestRender();
  };
  const resetOffset = () => setOffset(DEFAULT_OFFSET);
  const cameraControl = record
    ? null
    : createCameraControl(document.getElementById('map'), { getOffset: () => offset, getView: () => view, onChange: setOffset, onReset: resetOffset });

  /** Switch between plan-paced playback (×N) and the variable-speed tour, keeping the position. */
  function setMode(next) {
    if (next === mode) return;
    const { km } = player;
    const wasPlaying = player.state.playing;
    player.pause();
    player.hold(false);
    mode = next;
    player = mode === 'tour' ? tourPlayer : planPlayer;
    player.seekKm(km);
    if (wasPlaying) player.play();
  }

  /** Window (km) in which a passed event stays on screen: longer when the runner is fast on screen. */
  function calloutWindowKm(km) {
    const moving = player.state.playing || player.state.holding;
    const rate = !moving ? recordRate : mode === 'tour' ? tour.speedAt(km) : kmPerWallSec(plan, km, player.state.speed);
    return Math.max(CALLOUT_MIN_WINDOW_KM, rate * CALLOUT_SECONDS);
  }

  /** The free band between the HUD and the controls, measured by applyLayout(); the lens shift is computed from it. */
  let band = null;
  let paddingKey = '';
  let bandForFinish = false; // the band was measured with the finish banner showing
  /** Keep the runner at one place in that band whatever the view and the offset are. */
  function updatePadding(eff) {
    if (!band) return;
    const frac = runnerScreenFraction(eff);
    const runnerInBand = runnerInBandFor(screen()); // a phone's band is short: the runner stands lower, so that the aid sign and the "我" tag fit above
    const key = `${frac.toFixed(4)}|${band.bandTop.toFixed(1)}|${band.bandBottom.toFixed(1)}|${band.H}|${runnerInBand}`;
    if (key === paddingKey) return;
    paddingKey = key;
    stage.setPadding(lensShiftPadding({ runnerFrac: frac, viewportH: band.H, bandTop: band.bandTop, bandBottom: band.bandBottom, runnerInBand }));
  }

  /**
   * Keep the runner in the free band between the HUD and the controls (they differ on phones and in record mode).
   * Only the slim bars count: a panel that opens over the picture (see compact-ui.js) must not move the camera.
   */
  function applyLayout() {
    const ctlEl = document.getElementById('controls');
    const H = window.innerHeight;
    const dock = captionDock(screen());
    const compact = compactNow();
    captionsEl.dataset.dock = dock;
    const callout = hudEl.querySelector('.callout');
    const calloutH = !compact && callout && !callout.hidden ? callout.offsetHeight + 8 : 0; // a callout must not move the camera
    let bandTop = hudEl.getBoundingClientRect().bottom - calloutH + 6;
    if (dock === 'top') bandTop = Math.max(bandTop, captionsEl.getBoundingClientRect().bottom + 6);
    // Recordings and portrait phones have the caption strip along the bottom: the runner stays above it.
    const capTop = captionsEl.getBoundingClientRect().top;
    const bandBottom = dock === 'bottom' || dock === 'strip' ? capTop - 6 : ctlEl.getBoundingClientRect().top - (dock === 'side' ? 30 : 8);
    band = { H, bandTop, bandBottom };
    minimap.setBox(minimapBox());
    placeMinimap();
    updatePadding(activeView());
  }

  function renderFrame() {
    const km = player.km;
    // The show clock counts only at the line (the loop below updates finishT a frame later after a scrub).
    const sinceFinish = reachedFinish(km, totalKm) ? finishT ?? 0 : null;
    const swingDeg = mode === 'tour' || swingForced ? swingAt(placed, km) : 0;
    const eff = activeView();
    updatePadding(eff); // before the camera: the look-at point is placed inside the padded area
    const follow = cameraFor({ route, headings, km, view: eff, swingDeg: swingDeg + eff.yawDeg });
    // Near the finish the camera tilts up, and after the line it swings around to look at the sky over the show
    // (unless the viewer steers or looks from above).
    const finale = isDefault(offset) && eff.id !== 'overview' ? finaleState({ km, totalKm, finishT: sinceFinish }) : { lead: 0, show: 0 };
    const sky = finaleCamera(follow, eff, finale, { finish: finishLine, centre });
    const rig = finale.lead > 0 || finale.show > 0 ? { ...follow, camera: sky.camera, target: sky.target } : follow;
    stage.setCamera(rig, { ...eff, fovDeg: sky.fovDeg });
    stage.setRunner(rig.runner, { beaconM: eff.beaconM, bodyless: true, hidden: !eff.beaconM });
    const origin = { lon: rig.runner.lon, lat: rig.runner.lat, alt: 0 };
    models.setFocus(origin.lon, origin.lat);
    runnerStats = buildRunnerMesh(runnerMesh, {
      route, km, origin, camera: rig.camera, pack, tables: packTables, targetSec: plan.targetSec, animTime, aidKms,
      selfScale: eff.selfScale ?? 1, packScale: eff.packScale ?? 1, markerHeightM: eff.markerM ?? 0, halo: eff.halo !== false,
      motion: sinceFinish === null ? 1 : Math.max(0, 1 - sinceFinish / RUN_STOP_SEC),
    });
    // The cheering crowds go into the same mesh: as big as the runners, and no farther away than the map shows.
    crowdStats = buildCrowdMesh(runnerMesh, { crowd, origin, camera: rig.camera, km, scale: eff.packScale ?? 1, animTime, maxDistM: visibleM, budget: compactNow() ? PHONE_CROWD_BUDGET : undefined });
    models.setDynamic(origin, runnerMesh.toFloat32Array());
    const sparks = fireworksAt({ km, finishT: sinceFinish, totalKm });
    models.setSparks(showOrigin, sparks.data, sparks.count);
    models.setDusk(duskAt({ km, finishT: sinceFinish, totalKm }));
    sparkCount = sparks.count;
    const hudModel = buildHud({ km, plan, fuel, course, strategy, deckM: rig.runner.deckM });
    hud.render(hudModel, activeEvents(events, km, { windowKm: calloutWindowKm(km) }));
    const spot = cheerAt(cheerSpots, km);
    hud.setCheer(spot ? `加油區 · ${spot.name}` : '');
    hud.setFinish(sinceFinish === null ? null : finishInfo, { canReplay: !record && hasEnded(sinceFinish) });
    if ((sinceFinish !== null) !== bandForFinish) {
      bandForFinish = sinceFinish !== null; // the panel is smaller at the finish: the free band for the camera is taller
      applyLayout();
    }
    captions.render(sinceFinish === null ? captionAt(cues, km, { fallback: hudModel.headline }) : FINISH_CAPTION, { section: SECTION_COLORS[hudModel.sectionId] ?? FALLBACK_SECTION_COLOR });
    updateLabels(km);
    minimap.update(km);
    syncControls();
  }

  /** Landmark names near km and the pace group's tag: where they are in 3D is reported back after the draw. */
  function updateLabels(km) {
    labelItems = labelSet(placed, km).map((lm) => ({
      id: lm.id, text: lm.name, kind: 'landmark', priority: lm.hasModel ? 1 : 3,
      lon: lm.lon, lat: lm.lat, alt: lm.deckM + Math.min(topOfLandmark.get(lm.id) ?? 30, 70) + 5,
    }));
    const pacer = runnerStats?.pacer;
    if (pacer) labelItems.push({ id: 'pacer', text: '配速員', kind: 'pacer', priority: 0, lon: pacer.lon, lat: pacer.lat, alt: pacer.alt });
    const me = runnerStats?.self;
    if (me && view.id !== 'low') labelItems.push({ id: 'me', text: '我', kind: 'me', priority: -1, lon: me.lon, lat: me.lat, alt: me.alt + 0.5 });
    if (me) labelItems.push({ id: 'me-head', kind: 'probe', lon: me.lon, lat: me.lat, alt: me.alt }, { id: 'me-foot', kind: 'probe', lon: me.lon, lat: me.lat, alt: me.footAlt });
    // The aid station signs: the big one for the next station, small ones for the stations after it (all of them from high up).
    const shown = view.id === 'overview' ? allCompact(stationSpecs) : signsFor(stationSpecs, km);
    const signItems = shown.map(({ spec, mode }) => {
      const a = anchorOfStation.get(spec.km);
      const dist = spec.km - km;
      return { id: `aid:${spec.km}`, kind: 'sign', spec, mode, distKm: Math.abs(dist), distText: dist > 0.01 ? `再 ${distanceText(dist)}` : '', lon: a.lon, lat: a.lat, alt: a.alt };
    });
    models.setAnchors([...labelItems, ...signItems], (projected) => {
      // The big sign stays above the viewer's head tag, and the landmark labels keep out of the signs.
      const screenOf = (id) => projected.find((p) => p.id === id)?.screen;
      const mine = screenOf('me');
      const head = screenOf('me-head');
      const foot = screenOf('me-foot');
      meHeightPx = head && foot ? foot.y - head.y : 0;
      const farZ = models.stats().view?.farZ;
      if (foot?.w > 0 && farZ) {
        const eff = activeView();
        visibleM = Math.min(1200, Math.max(60, (FADE_END * farZ * Math.hypot(eff.backM, eff.heightM)) / foot.w));
      }
      // On a phone the signs also stay under the HUD (the top of the free band).
      signs.update(projected.filter((p) => p.kind === 'sign'), animTime, { limitY: mine ? mine.y - ME_TAG_PX : undefined, minTop: compactNow() ? band?.bandTop : undefined });
      labels.setObstacles([...obstacleRects, ...signs.rects()]);
      labels.update(projected.filter((p) => p.kind !== 'sign' && p.kind !== 'probe'));
    });
    const rects = [hudEl, captionsEl, record ? null : document.getElementById('controls')]
      .filter(Boolean)
      .map((e) => e.getBoundingClientRect());
    placeMinimap();
    rects.push(minimap.rect()); // the labels and signs keep out of the minimap, too
    obstacleRects = rects;
    signs.setObstacles(rects);
  }

  let runnerStats = null;
  let crowdStats = null;
  let sparkCount = 0;
  let visibleM = 400; // how far from the camera the map is still drawn (metres): the crowds need no people beyond it
  const state = () => ({
    km: player.km,
    mode,
    raceSec: chipSecAtKm(plan, player.km),
    playing: player.state.playing,
    holding: player.state.holding,
    speed: player.state.speed,
    view: view.id,
    offset,
    finishT,
    sparks: sparkCount,
    camera: { backM: activeView().backM, heightM: activeView().heightM },
    meHeightPx,
    viewportH: window.innerHeight,
    band,
    compact: compactNow(),
  });

  /**
   * Put the runner at km and resolve once the frame is drawn (tiles loaded, map idle).
   * Deterministic: the frame depends only on km, the view and the plan.
   */
  async function seek(km, { kmPerSec = 0, animTime: t, swing = false, finishT: sinceFinish } = {}) {
    showModels(); // the caller waits for the map below, so the models need no waiting of their own
    player.pause();
    swingForced = swing;
    if (Number.isFinite(t)) animTime = t;
    player.seekKm(km);
    // seconds since the finish: the caller sets them (the recorder: from the video time), otherwise the show starts at the line
    finishT = sinceFinish !== undefined ? sinceFinish : reachedFinish(player.km, totalKm) ? 0 : null;
    recordRate = kmPerSec;
    renderFrame();
    await stage.settle();
    if (terrainOn) {
      // The camera height depends on the terrain height under the runner, known once the tiles are in.
      renderFrame();
      await stage.settle();
    }
    return state();
  }

  /** Tour frame at t video seconds: the km, the camera swing and the running animation all follow from t. */
  function seekTour(t, anim = t) {
    const km = tour.kmAtTime(t);
    // After the tour's end the video holds on the finish line for the whole show: the clock runs on past the tour.
    const sinceFinish = reachedFinish(km, totalKm) ? Math.max(0, t - tour.durationSec) : null;
    return seek(km, { kmPerSec: tour.speedAt(km), animTime: anim, swing: true, finishT: sinceFinish });
  }

  window.addEventListener('resize', () => {
    stage.resize();
    applyLayout();
    renderFrame();
  });

  renderFrame(); // fills the HUD, so that applyLayout() can measure it
  applyLayout();
  renderFrame();
  await stage.settle();
  showModels();
  setStatus('');

  if (!record) {
    if (params.get('play') === '1') player.play();
    let last = performance.now();
    let lastFinishT = finishT;
    const loop = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      let dirty = player.tick(dt);
      if (dirty) animTime += dt;
      // The show runs on its own clock once the runner is at the line, and it starts again when the runner is back there.
      const atLine = reachedFinish(player.km, totalKm);
      if (atLine && finishT === null) finishT = 0;
      else if (!atLine && finishT !== null) finishT = null;
      else if (finishT !== null && !hasEnded(finishT)) {
        finishT += dt;
        animTime += dt;
      }
      dirty ||= finishT !== lastFinishT;
      lastFinishT = finishT;
      if (dirty) renderFrame();
      if (jumpPending) {
        tilesReadyFrames = stage.map.areTilesLoaded() ? tilesReadyFrames + 1 : 0;
        if (tilesReadyFrames >= 3) jumpPending = false; // loaded for three frames in a row: the new tiles are drawn
      }
      if (!jumpPending && revealValue < 1) {
        revealValue = stepReveal(revealValue, dt, true);
        models.setReveal(revealValue);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  return {
    race,
    seek,
    seekTour,
    tourSec: tour.durationSec,
    state,
    totalKm: course.distanceKm,
    targetSec: plan.targetSec,
    timeAtKm: (km) => chipSecAtKm(plan, km),
    kmAtTime: (sec) => kmAtTime(plan, sec),
    profile: () => plan.profile,
    setView: (id) => {
      view = VIEWS[id] ?? view;
      offset = DEFAULT_OFFSET;
      applyLayout();
      renderFrame();
    },
    stage,
    models,
    runnerStats: () => runnerStats,
    crowdStats: () => crowdStats,
    visibleM: () => visibleM,
    finishHoldSec: FINISH_HOLD_SEC,
    minimapAt: (km) => minimap.clientPointAt(km),
    replay: () => {
      if (finishT === null) return false;
      finishT = 0;
      renderFrame();
      return true;
    },
    versions: { maplibre: MAPLIBRE_VERSION, terrain: terrainOn },
  };
}

// window.sim exists at once; ready resolves when style, tiles and route are loaded and the first frame is drawn.
const readyApp = boot();
readyApp.catch((e) => {
  console.error(e);
  setStatus(`無法顯示 3D 地圖：${e.message}`, true);
});

window.sim = {
  ready: readyApp.then(() => undefined),
  seek: async (km, opts) => (await readyApp).seek(km, opts),
  seekTour: async (t, anim) => (await readyApp).seekTour(t, anim),
  state: () => readyApp.then((a) => a.state()),
  kmAtTime: async (sec) => (await readyApp).kmAtTime(sec),
  timeAtKm: async (km) => (await readyApp).timeAtKm(km),
  profile: async () => (await readyApp).profile(),
  info: async () => {
    const a = await readyApp;
    return { race: a.race, totalKm: a.totalKm, targetSec: a.targetSec, tourSec: a.tourSec, finishHoldSec: a.finishHoldSec, versions: a.versions, stage: a.stage.stats(), models: a.models.stats(), runners: a.runnerStats(), crowd: a.crowdStats(), visibleM: a.visibleM() };
  },
  setView: async (id) => (await readyApp).setView(id),
  replayShow: async () => (await readyApp).replay(),
  minimapAt: async (km) => (await readyApp).minimapAt(km),
  map: null, // the MapLibre map, set when ready (for debugging)
};
readyApp.then((a) => {
  window.sim.map = a.stage.map;
});


}
};
var __cache = {};
function __require(id) {
  if (__cache[id]) return __cache[id];
  var exports = {};
  __cache[id] = exports;
  __defs[id](exports, __require);
  return exports;
}
__require("sim/main.js");
})();