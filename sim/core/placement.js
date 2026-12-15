// Where things stand relative to the course. Pure geometry on the route model.
import { localFrame, bearingDeg } from './geo.js';
import { surfaceHeightAt } from './scene-data.js';

const DEG = Math.PI / 180;
export const HALF_ROAD_M = 6; // the ribbon is 12 m wide

/**
 * A spot beside the course in a flat frame (east, north metres from frame's origin).
 * @param {number} lateralM metres to the right of the running direction (negative = left)
 * @returns {{ x, y, z, heading }} z is the running surface when on the road, otherwise the deck or the ground (0)
 */
export function placeBesideRoute(route, frame, km, lateralM, { aheadKm = 0.015 } = {}) {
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
export function nearestCourse(route, lon, lat, { stepKm = 0.005, fromKm = 0, toKm = route.totalKm } = {}) {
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

export const bearingBetween = (from, to) => bearingDeg([from.lon, from.lat], [to.lon, to.lat]);
