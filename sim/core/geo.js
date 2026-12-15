// Geometry helpers on [lon, lat] pairs. Pure functions: no DOM, no MapLibre.

export const EARTH_RADIUS_M = 6371008.8;
const RAD = Math.PI / 180;
/** Metres per degree of latitude (spherical earth, same radius as the haversine below). */
export const M_PER_DEG_LAT = EARTH_RADIUS_M * RAD;

/** Metres per degree of longitude at a latitude. */
export const mPerDegLon = (latDeg) => M_PER_DEG_LAT * Math.cos(latDeg * RAD);

/** Angle in degrees -> [0, 360). */
export const normDeg = (d) => ((d % 360) + 360) % 360;

/** Signed shortest turn from `from` to `to`, in [-180, 180). Exactly opposite headings give -180. */
export const angleDiffDeg = (from, to) => ((((to - from) % 360) + 540) % 360) - 180;

/** Move from angle `a` toward `b` by fraction t along the shorter arc. Result in [0, 360). */
export const lerpAngleDeg = (a, b, t) => normDeg(a + angleDiffDeg(a, b) * t);

/** Great-circle distance in metres. */
export function haversineM([lon1, lat1], [lon2, lat2]) {
  const h =
    Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 +
    Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(((lon2 - lon1) * RAD) / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Initial compass bearing from a to b in degrees (0 = north, 90 = east). */
export function bearingDeg([lon1, lat1], [lon2, lat2]) {
  const y = Math.sin((lon2 - lon1) * RAD) * Math.cos(lat2 * RAD);
  const x =
    Math.cos(lat1 * RAD) * Math.sin(lat2 * RAD) -
    Math.sin(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.cos((lon2 - lon1) * RAD);
  return normDeg(Math.atan2(y, x) / RAD);
}

/** Point reached from `from` after distM metres on a bearing (great circle). */
export function destination([lon, lat], bearing, distM) {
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
export function localFrame([lon0, lat0]) {
  const kx = mPerDegLon(lat0);
  return {
    toXY: ([lon, lat]) => [(lon - lon0) * kx, (lat - lat0) * M_PER_DEG_LAT],
    toLonLat: ([x, y]) => [lon0 + x / kx, lat0 + y / M_PER_DEG_LAT],
  };
}

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/** 0 below a, 1 above b, a smooth S curve between (a >= b is a step at b). */
export function smoothstep(a, b, x) {
  if (!(b > a)) return x >= b ? 1 : 0;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
