// The cheering crowds around the viewer as one mesh, rebuilt every frame (like the runners): people near the camera
// move their arms, jump and hold flags; people farther away are simpler (no hair), the farthest are one box and a head.
// Pure geometry on the route.
//
// Everything is sized by the figure scale of the view, so the crowd is as big as the runners next to it, and it
// stands on the kerb beyond the ribbon (see lateralOf in crowd.js), never on the road.
import { addCheerer, pickColors, SHIRT_COLORS } from './figure.js';
import { crowdClusters, lateralOf, alongOf } from './crowd.js';
import { localFrame } from './geo.js';

const DEG = Math.PI / 180;

/** Where the level of detail changes, in multiples of the figure scale (a person is the same size on screen at the same multiple). */
export const LOD = { fullM: 20, liteM: 45 };
/** How many people of each level one frame draws: nearest first, and a cluster that does not fit moves down a level. */
export const BUDGET = { full: 80, lite: 130, micro: 280 };

/**
 * Index every cluster of the cheer spots on the route once.
 * @returns {{ clusters: Array, people: number, between: (fromKm: number, toKm: number) => Array }}
 */
export function createCrowd(route, spots) {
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
export function buildCrowdMesh(mb, p) {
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
