// Route model: the course geometry from data/route.geojson, addressed by km.
// Pure functions over parsed GeoJSON: no DOM, no MapLibre.
import { bearingDeg, haversineM, clamp, localFrame } from './geo.js';

const MIN_CHORD_M = 1; // a bearing from points closer than this is meaningless

/**
 * Smooth a [lon, lat, ele] polyline with a triangular kernel of +-halfWindowM metres along the path.
 * The kernel shrinks toward both ends, so the first and last vertex stay where they are.
 * A GPS-derived line wobbles a few metres either side of the road; this takes that out of the drawn ribbon.
 */
export function smoothCoords(coords, halfWindowM) {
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
export function createRoute(geojson, { smoothM = 0 } = {}) {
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
