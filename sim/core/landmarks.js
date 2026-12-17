// Landmarks along the course: checks, placement (which way each model faces) and the "near" set for labels.
// Pure functions. The data file is data/landmarks.json.
import { angleDiffDeg, normDeg } from './geo.js';
import { nearestCourse, bearingBetween } from './placement.js';

const REQUIRED = ['id', 'name', 'km', 'lon', 'lat', 'side', 'kind', 'model', 'source'];
/** Models that stand across or along the road and take their direction from the course, not from the footprint. */
const ACROSS_ROAD = new Set(['arch_start', 'arch_finish']);
/** Models with a long axis taken from the OSM footprint: local +x runs along axisDeg. */
const LONG_AXIS = new Set(['stadium', 'arch_rainbow']);
const MODELS_WITH_FRONT = new Set(['hall_sysm', 'hall_cks', 'gate_jingfu', 'gate_beimen', 'gate_xiaonan', 'president', 'grand_hotel', 'wheel', 'city_hall', 'red_house', 'villa_white', 'villa_tudor']);

/** Problems with the landmark list, as strings. An empty list means it is fine. */
export function validateLandmarks(list, totalKm) {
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
export function headingOf(lm, route) {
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
export function finishArchOf(route) {
  const end = route.pointAt(route.totalKm);
  return {
    id: 'finish-arch', name: '終點拱門', km: route.totalKm, lon: end.lon, lat: end.lat, side: 'right', distM: 0, kind: 'arch', model: 'arch_finish',
    source: 'route.geojson finish point',
  };
}

/** The list with a finish gantry on the finish line, unless the list has one already. The list stays sorted by km. */
export function withFinishArch(list, route) {
  return list.some((lm) => lm.model === 'arch_finish') ? list : [...list, finishArchOf(route)];
}

/** The list with a heading, a model flag and the real distance to the course on every entry. */
export function placeLandmarks(list, route) {
  return list.map((lm) => ({
    ...lm,
    headingDeg: headingOf(lm, route),
    hasModel: lm.model !== 'pin',
    deckM: lm.distM <= 15 ? route.pointAt(lm.km).deckM : 0,
  }));
}

export const LABEL_WINDOW = { behindKm: 0.2, aheadKm: 0.9 };

/**
 * Landmarks to label at km: ahead of the viewer first. Labels stay a little after a landmark passes.
 * Big far-off buildings (101, the wheel) are labelled for longer.
 */
export function labelSet(placed, km, { behindKm = LABEL_WINDOW.behindKm, aheadKm = LABEL_WINDOW.aheadKm, limit = 5 } = {}) {
  const far = (lm) => (lm.distM > 300 ? 1.6 : 1);
  return placed
    .filter((lm) => lm.name && lm.km - km <= aheadKm * far(lm) && km - lm.km <= behindKm * far(lm) && !lm.hideLabel)
    .sort((a, b) => Math.abs(a.km - km) - Math.abs(b.km - km))
    .slice(0, limit);
}
