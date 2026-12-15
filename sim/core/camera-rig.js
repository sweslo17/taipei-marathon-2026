// Camera placement for a runner position. Pure geometry: no MapLibre calls.
// All heights are metres above the ground under the runner; the map layer adds the terrain height.
import { destination } from './geo.js';
import { headingAt } from './heading.js';
import { FIGURE_SCALE } from './scale.js';

/**
 * Camera presets.
 *  backM / heightM: how far behind and how high above the running surface the camera sits.
 *  aheadM / targetUpM: where it looks (ahead along the heading, above the running surface).
 *  fovDeg: vertical field of view. beaconM: height of the beacon above the runner (0 = none).
 */
export const VIEWS = {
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
export const nextView = (view) => {
  const ids = Object.keys(VIEWS);
  return VIEWS[ids[(ids.indexOf(view.id) + 1) % ids.length]];
};

/**
 * @returns {{ runner, camera, target, heading }}
 *   runner: { lon, lat, deckM }; camera / target: { lon, lat, upM } (upM = metres above ground);
 *   heading: smoothed compass heading in degrees (the camera bearing).
 */
export function cameraFor({ route, headings, km, view, swingDeg = 0 }) {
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

export const RUNNER_CHEST_M = 3; // the runner marker is read at about this height above the running surface

/**
 * Where the runner appears on screen, as a fraction of the viewport height (0 = top, 1 = bottom),
 * with no lens shift. The camera looks at the target point, so the runner sits below the centre line.
 */
export function runnerScreenFraction(view) {
  const axis = Math.atan2(view.heightM - view.targetUpM, view.backM + view.aheadM); // angle below horizontal
  const toRunner = Math.atan2(view.heightM - (view.chestM ?? RUNNER_CHEST_M), view.backM);
  return 0.5 + (0.5 * Math.tan(toRunner - axis)) / Math.tan((view.fovDeg * Math.PI) / 360);
}
