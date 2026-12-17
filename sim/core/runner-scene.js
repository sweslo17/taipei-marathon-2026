// The runners around the viewer as one mesh, rebuilt every frame: the viewer's own figure, the pack, the pace group.
// Pure geometry on top of the route: no DOM, no MapLibre.
import { MeshBuilder } from './mesh.js';
import { addRunner, addBalloon, pickColors, SHIRT_COLORS } from './figure.js';
import { packAt, PACK_TABLES, WINDOW } from './pack.js';
import { placeBesideRoute } from './placement.js';
import { localFrame } from './geo.js';
import { RUNNER_COLORS } from './palette.js';
import { HALO_MAX_SCALE, HEAD_TOP_M } from './scale.js';
import { separate } from './spacing.js';

const DEG = Math.PI / 180;
export const STEP_HZ = 1.4; // leg cycles per second of animation time
export const DEFAULTS = { maxRunners: 70, maxFull: 30, maxDistM: 200 };

/** The bib colour of each race: half marathon runners wear blue, so that they stand out in a full marathon field and the other way round. */
export const RACE_BIB = { full: '#ffffff', half: '#2e7dd7' };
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
export function squeezeAtAid(lateral, km, aidKms = []) {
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
export function buildRunnerMesh(mb, p) {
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

export { WINDOW };
