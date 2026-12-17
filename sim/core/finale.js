// The finish: when the runner has reached the finish line, and the camera that looks up at the fireworks.
// Pure functions. The show itself is in fireworks.js; all of it is a function of km and of the seconds since the finish.
// A course that ends in a stadium (the full marathon) shows the fireworks over it. A course that ends on a road (the half
// marathon) shows them over the road, a little past the finish line.
import { localFrame, smoothstep } from './geo.js';
import { teaserFromKm } from './fireworks.js';

/** The runner has reached the finish when km is this close to the end of the course. */
export const FINISH_EPS_KM = 0.002;
export const reachedFinish = (km, totalKm) => km >= totalKm - FINISH_EPS_KM;

/** A finish on a road has no stadium: the show is held over the road this far past the finish line. */
export const ROAD_SHOW_AHEAD_M = 80;

/**
 * Where the finish show is held: over the stadium when the course ends in one, else over the road past the finish line.
 * @param {object} route createRoute() result
 * @param {{ lon: number, lat: number } | null} [stadium] the stadium landmark of the course, if it has one
 * @returns {{ lon: number, lat: number }}
 */
export function showCentre(route, stadium = null) {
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
export const SKY = {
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
export function finaleState({ km, totalKm, finishT }) {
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
export function finaleCamera(rig, view, { lead, show }, { finish, centre }) {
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
