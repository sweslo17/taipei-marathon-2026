// The minimap: the whole course as a small north-up drawing, and where the viewer is on it. Pure geometry: no DOM, no canvas.
//
// The course runs out and back along the same roads, so a point on the drawing can mean two km. Everything that goes
// from a point to a km (nearestKm) takes the current km and prefers the candidate that is closest to it.
// Progress is by km, never by screen position: the part of the route the viewer has run is the part with km <= the viewer's km.
import { localFrame, clamp } from './geo.js';

export const SAMPLE_KM = 0.05; // one vertex of the drawn line every 50 m
export const TICK_EVERY_KM = 5;
export const LABEL = { h: 10, charW: 6, pad: 3, routeGapPx: 5.5 }; // a tick label is drawn about this big
const ARROW_LOOKAHEAD_KM = 0.06;
export const LEG_SEPARATION_KM = 0.4; // two km under one point of the drawing that are this far apart are two legs of the course

/**
 * @param {object} p
 * @param {object} p.route createRoute() result
 * @param {(km: number) => string} p.sectionIdAt section id at km (for the colour of each stretch)
 * @param {Array<{ km: number, gel?: boolean }>} p.stations the aid stations
 * @param {{ maxW: number, maxH: number, pad?: number }} p.box the drawing fits in this box (px); the route keeps its shape
 * @returns {object} model: { w, h, samples, ticks (with the label position lx, ly), aid, markers, project, at, nearestKm, runs }
 */
export function buildMinimap({ route, sectionIdAt, stations, box }) {
  const { maxW, maxH, pad = 8 } = box;
  const total = route.totalKm;
  const n = Math.ceil(total / SAMPLE_KM);
  const kms = Array.from({ length: n + 1 }, (_, i) => Math.min(total, i * SAMPLE_KM));
  const first = route.pointAt(0);
  const frame = localFrame([first.lon, first.lat]);
  const metres = kms.map((km) => {
    const p = route.pointAt(km);
    return frame.toXY([p.lon, p.lat]);
  });
  for (const p of route.points.filter((q) => ['start', 'finish', 'turnaround'].includes(q.kind))) metres.push(frame.toXY([p.lon, p.lat]));
  const xs = metres.map((m) => m[0]);
  const ys = metres.map((m) => m[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const scale = Math.min((maxW - 2 * pad) / spanX, (maxH - 2 * pad) / spanY); // px per metre
  const w = Math.round(spanX * scale + 2 * pad);
  const h = Math.round(spanY * scale + 2 * pad);
  const toPx = ([x, y]) => ({ x: pad + (x - minX) * scale, y: h - pad - (y - minY) * scale }); // north is up

  const project = (lon, lat) => toPx(frame.toXY([lon, lat]));
  const samples = kms.map((km, i) => ({ ...toPx(metres[i]), km, sectionId: sectionIdAt(Math.min(total, km + SAMPLE_KM / 2)) }));

  /** Position and direction of travel (radians, canvas angle: 0 = right, clockwise positive) at km. */
  function at(rawKm) {
    const km = clamp(rawKm, 0, total);
    const i = Math.min(n - 1, Math.floor(km / SAMPLE_KM));
    const a = samples[i];
    const b = samples[i + 1];
    const t = b.km > a.km ? (km - a.km) / (b.km - a.km) : 0;
    const here = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    // the heading looks a little ahead (and a little back at the end of the course), so a sharp corner does not spin the arrow
    const k0 = clamp(km - (km + ARROW_LOOKAHEAD_KM > total ? ARROW_LOOKAHEAD_KM : 0), 0, total);
    const k1 = clamp(k0 + ARROW_LOOKAHEAD_KM, 0, total);
    const p0 = pointOn(k0);
    const p1 = pointOn(k1);
    return { ...here, angleRad: Math.atan2(p1.y - p0.y, p1.x - p0.x) };
  }
  function pointOn(km) {
    const i = Math.min(n - 1, Math.floor(km / SAMPLE_KM));
    const a = samples[i];
    const b = samples[i + 1];
    const t = b.km > a.km ? (km - a.km) / (b.km - a.km) : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  // 5 km ticks, with the direction that points away from the middle of the drawing (where there is room for the label)
  const ticks = [];
  for (let km = 0; km <= total + 1e-9; km += TICK_EVERY_KM) {
    const p = at(km);
    const dir = { x: Math.cos(p.angleRad), y: Math.sin(p.angleRad) };
    let nx = -dir.y;
    let ny = dir.x;
    if (nx * (p.x - w / 2) + ny * (p.y - h / 2) < 0) {
      nx = -nx;
      ny = -ny;
    }
    ticks.push({ km, x: p.x, y: p.y, nx, ny, label: String(km) });
  }

  placeLabels(ticks, samples, w, h);

  const aid = stations.map((s) => ({ km: s.km, gel: Boolean(s.gel), ...pointOn(clamp(s.km, 0, total)) }));
  const MARK_LABEL = { start: '起', finish: '終', turnaround: '折' };
  const markers = route.points
    .filter((q) => MARK_LABEL[q.kind])
    .map((q) => ({ kind: q.kind, km: q.km, label: MARK_LABEL[q.kind], name: q.name ?? '', ...project(q.lon, q.lat) }));

  /**
   * The km at the point of the drawing nearest to (x, y), or null when the point is farther than maxPx from the line.
   * Among the stretches that are about as near as the nearest one (the course doubles back over itself), the one
   * whose km is closest to nearKm wins. `others` lists the km of the other legs under the same point (one per leg), so
   * that a second click on the same place can go to the other leg (see chooseKm).
   */
  function nearestKm(x, y, { nearKm = NaN, maxPx = 18, tolPx = 2.5 } = {}) {
    const hits = [];
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? clamp(((x - a.x) * dx + (y - a.y) * dy) / len2, 0, 1) : 0;
      const d = Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
      if (d < best) best = d;
      hits.push({ d, km: a.km + (b.km - a.km) * t });
    }
    if (!(best <= maxPx)) return null;
    const near = hits.filter((hit) => hit.d <= best + tolPx);
    const pick = Number.isFinite(nearKm) ? near.reduce((a, b) => (Math.abs(b.km - nearKm) < Math.abs(a.km - nearKm) ? b : a)) : near.reduce((a, b) => (b.d < a.d ? b : a));
    // one km per leg: the candidates 0.4 km or more apart are different legs (a leg of the course is hit by many neighbouring segments)
    const legs = [];
    for (const hit of [...near].sort((a, b) => a.d - b.d)) if (!legs.some((km) => Math.abs(km - hit.km) < LEG_SEPARATION_KM)) legs.push(hit.km);
    return { km: pick.km, distPx: pick.d, others: legs.filter((km) => Math.abs(km - pick.km) >= LEG_SEPARATION_KM).sort((a, b) => a - b) };
  }

  /**
   * The part of the line the viewer has run (km <= the viewer's km), as runs of one section colour each, ending exactly
   * at the viewer. Draw these solid, and the whole line dim underneath.
   * @returns {Array<{ sectionId: string, points: Array<{ x: number, y: number }> }>}
   */
  function runs(rawKm) {
    const km = clamp(rawKm, 0, total);
    const out = [];
    let current = null;
    for (let i = 0; i < n && samples[i].km < km; i++) {
      const a = samples[i];
      const end = samples[i + 1].km <= km ? samples[i + 1] : { ...pointOn(km), km };
      if (!current || current.sectionId !== a.sectionId) {
        current = { sectionId: a.sectionId, points: [{ x: a.x, y: a.y }] };
        out.push(current);
      }
      current.points.push({ x: end.x, y: end.y });
    }
    return out;
  }

  return { w, h, pad, scale, totalKm: total, samples, ticks, aid, markers, project, at, nearestKm, runs };
}

const labelBox = (t, x, y) => {
  const lw = LABEL.charW * t.label.length + LABEL.pad;
  return { x0: x - lw / 2, x1: x + lw / 2, y0: y - LABEL.h / 2, y1: y + LABEL.h / 2 };
};
const overlap = (a, b, gap = 1) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;

/** Distance from a point to the nearest vertex of the line (vertices are 50 m apart, so about 1 px at this scale). */
const routeDistance = (samples, x, y) => samples.reduce((m, s) => Math.min(m, Math.hypot(s.x - x, s.y - y)), Infinity);

/**
 * Give every tick a label position (lx, ly): beside the tick on either side of the line, not over another label,
 * not over the line, inside the drawing. The course doubles back, so some labels would meet without this.
 */
function placeLabels(ticks, samples, w, h) {
  const placed = [];
  for (const t of ticks) {
    const options = [];
    for (const dist of [11, 15, 19, 24]) {
      for (const side of [1, -1]) options.push({ x: t.x + side * t.nx * dist, y: t.y + side * t.ny * dist });
    }
    const usable = options
      .map((o) => ({ ...o, box: labelBox(t, o.x, o.y), gap: routeDistance(samples, o.x, o.y) }))
      .filter((o) => o.box.x0 >= 0 && o.box.x1 <= w && o.box.y0 >= 0 && o.box.y1 <= h && !placed.some((q) => overlap(o.box, q)));
    const pick = usable.find((o) => o.gap >= LABEL.routeGapPx) ?? usable.reduce((a, b) => (b.gap > (a?.gap ?? -1) ? b : a), null) ?? { ...options[0], box: labelBox(t, options[0].x, options[0].y) };
    t.lx = pick.x;
    t.ly = pick.y;
    placed.push(pick.box);
  }
}

/**
 * The km a click should go to. Normally the hit's own km (the leg nearest the viewer). When the viewer is already there
 * (within sameKm), the click means "the other leg": the next one up the course, and round to the first again.
 * @param {{ km: number, others: number[] }} hit from nearestKm()
 */
export function chooseKm(hit, currentKm, sameKm = 0.15) {
  if (!hit.others.length || !(Math.abs(hit.km - currentKm) < sameKm)) return hit.km;
  const all = [hit.km, ...hit.others].sort((a, b) => a - b);
  return all[(all.indexOf(hit.km) + 1) % all.length];
}
