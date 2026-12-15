// The finish: when the runner has reached the finish line, and the camera that looks up at the fireworks.
// Pure functions. The show itself is in fireworks.js; all of it is a function of km and of the seconds since the finish.
import { localFrame, smoothstep } from './geo.js';
import { TEASER } from './fireworks.js';

/** The runner has reached the finish when km is this close to the end of the course. */
export const FINISH_EPS_KM = 0.002;
export const reachedFinish = (km, totalKm) => km >= totalKm - FINISH_EPS_KM;

/**
 * The sky camera: a point on the line from the stadium through the finish line, farther out and high, looking at the
 * sky over the stadium. The runner at the finish stands in the lower middle of the picture, the bursts above.
 */
export const SKY = {
  backM: 86, // from the finish line, away from the stadium
  upM: 40, // camera height above the ground: over the rim of the stands (21 m), which would hide the runner from a lower camera
  targetUpM: 45, // where it looks, above the stadium centre: the camera looks almost level, so the runner stays above the caption strip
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
    lead: smoothstep(TEASER.fromKm, totalKm, km),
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
 * @param {{ finish: { lon, lat }, stadium: { lon, lat } }} place
 * @returns {{ camera: object, target: object, fovDeg: number }}
 */
export function finaleCamera(rig, view, { lead, show }, { finish, stadium }) {
  if (!(lead > 0) && !(show > 0)) return { camera: rig.camera, target: rig.target, fovDeg: view.fovDeg };
  const f = localFrame([finish.lon, finish.lat]);
  const xy = (p) => f.toXY([p.lon, p.lat]);
  const [sx, sy] = xy(stadium);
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
