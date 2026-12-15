// All the meshes that never move: landmarks and aid stations. Pure geometry: gives { id, origin, vertices, cullM, topM }.
// (The crowds move: they are rebuilt every frame, see crowd-scene.js.)
import { MeshBuilder } from './mesh.js';
import { MODELS, CULL_M, aidStand, STAND } from './models.js';
import { stationSpec } from './aid-signs.js';
import { localFrame } from './geo.js';
import { placeBesideRoute } from './placement.js';

/** Where an aid station stands: three tables along the right edge of the running surface, just outside the ribbon (still on the deck at the viaduct). */
export const AID_STAND = { lateralM: 7.1, spacingM: 15, count: 3 };
const GROUND = (lon, lat, alt = 0) => ({ lon, lat, alt });

function topOf(mb) {
  const v = mb.vertices();
  let top = 0;
  for (let i = 2; i < mb.count * 9; i += 9) top = Math.max(top, v[i]);
  return top;
}

/** One mesh per distinct landmark model position (two landmarks at the same spot share it). */
export function landmarkMeshes(placed) {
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
export function aidMeshes(route, stations) {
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
export function aidAnchors(route, stations) {
  return stations.map((s) => {
    const p = route.pointAt(s.km);
    const frame = localFrame([p.lon, p.lat]);
    const at = placeBesideRoute(route, frame, s.km, AID_STAND.lateralM);
    const [lon, lat] = frame.toLonLat([at.x, at.y]);
    return { km: s.km, lon, lat, alt: at.z + STAND.poleM + STAND.ballR + 0.5 };
  });
}

export function buildStatics({ route, placed, stations }) {
  return [...landmarkMeshes(placed), ...aidMeshes(route, stations)];
}
