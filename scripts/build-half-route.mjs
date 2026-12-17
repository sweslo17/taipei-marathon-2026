#!/usr/bin/env node
// Build the half-marathon geometry and the 3D overlays from the full course.
//
// Usage: node scripts/build-half-route.mjs
//
// Inputs
//   - data/route.geojson: the full course line (vertices with km, ele, deckM).
//   - data/route-tail.json: the marks on the full course tail (塔悠路/南京東路 junction).
//   - data/half/route-osm.json: the half-only road pieces (OpenStreetMap).
//   - data/half/course.json: half aid stations and sections (point features).
//   - data/landmarks.json, data/cheer-spots.json: the full-course overlays.
// Outputs
//   - data/half/route.geojson: the half line, km 0..21.0975, and point features.
//   - data/half/landmarks.json, data/half/cheer-spots.json: the overlays that are near the half line, with half km.
//
// The half line is cut from the full line where the courses share the road, and from route-osm.json elsewhere:
//   full 0 -> 杭州南路/愛國東路 corner | 杭州南路 out to 金華街 and back | full corner -> 麗正門 (愛國東路) |
//   中山南路 north to 景福門 | full 景福門 (10.0) -> 環東匝道口 (20.4) | 堤頂大道 south | 麥帥一橋 west |
//   full 塔悠路/南京東路 junction (40.15) -> west on 南京東路 until the line is 21.0975 km long.
// km is piecewise linear through the official anchors (景福門 7.1, 中山橋尾 11.1, 堤頂大道-麥帥二橋匝道 17.9).
// No dependencies.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOT = new URL('../', import.meta.url);
export const HALF_KM = 21.0975;
const STEP_M = 15;
const R = 6371008.8;
const RAD = Math.PI / 180;

// 麥帥一橋 deck: no surveyed profile. Estimate: up over the first 300 m, flat, down over the last 300 m.
// The bridge crosses the 基隆河 levee and the river. Peak height is a low-confidence estimate (research notes, half course).
export const BRIDGE_PEAK_M = 9;
const BRIDGE_RAMP_M = 300;

// Official anchors (2026 秩序冊 p.38). lonLat locates the anchor on the line.
const ANCHORS = {
  jingfu: { km: 7.1, name: '景福門（中山南路）' },
  zhongshanBridgeEnd: { km: 11.1, name: '中山北路-中山橋尾' },
  maishuai2Ramp: { km: 17.9, name: '堤頂大道-麥帥二橋匝道', lonLat: [121.57299, 25.06015] },
};

// ---------- geometry ----------
export const haversine = (a, b) => {
  const dLat = (b[1] - a[1]) * RAD;
  const dLon = (b[0] - a[0]) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const lerp = (a, b, t) => a + (b - a) * t;

/** Insert points so that no step is longer than maxM. Points are [lon, lat]. */
function densify(pts, maxM) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const n = Math.max(1, Math.ceil(haversine(a, b) / maxM));
    for (let k = 1; k <= n; k++) out.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
  }
  return out;
}

/** Index of the full-line vertex nearest to lonLat, among vertices with km in [lo, hi]. */
function nearestIndex(coords, km, lonLat, lo, hi) {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < coords.length; i++) {
    if (km[i] < lo || km[i] > hi) continue;
    const d = haversine(coords[i], lonLat);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (best < 0) throw new Error(`no full-course vertex in ${lo}-${hi} km`);
  return best;
}

// ---------- build ----------
/**
 * @returns {{ geojson: object, shared: Array<{fromFullKm:number,toFullKm:number,fromKm:number,toKm:number}>, summary: object }}
 *   shared: the ranges where the half runs on the full line, with the km on both courses (linear inside each range).
 */
export function buildHalfRoute({ full, tail, osm, course, builtAt = new Date().toISOString() }) {
  const line = full.features.find((f) => f.geometry.type === 'LineString');
  const C = line.geometry.coordinates;
  const K = line.properties.km;
  const D = line.properties.deckM;
  const P = osm.pieces;

  const iCorner = nearestIndex(C, K, P.hangzhouOut.points[0], 5, 6.2); // 杭州南路/愛國東路
  const iLizheng = nearestIndex(C, K, P.zhongshanSouth.points[0], 5.8, 7.5); // 愛國東路/中山南路 (麗正門)
  const iJingfu = K.findIndex((k) => k >= 10 - 1e-9); // the full anchor 景福門 10.0
  const iRamp = K.findIndex((k) => k >= 20.4 - 1e-9); // the full anchor 環東匝道口 20.4
  // 麥帥一橋 lands on 南京東路五段 west of 塔悠路 (about full km 40.4). Join the full line at the first vertex west of
  // the landing point, so that the line does not run back east to the 塔悠路 junction.
  const landing = P.maishuai1.points.at(-1);
  let iNanjing = nearestIndex(C, K, landing, 40, 41);
  while (C[iNanjing][0] > landing[0]) iNanjing++;

  // Vertices: [lon, lat, ele, deckM, tag]. tag names the piece, and full vertices keep their full km.
  const verts = [];
  const pushFull = (from, to, piece) => {
    for (let i = from; i <= to; i++) verts.push({ p: [C[i][0], C[i][1]], ele: C[i][2], deck: D[i], fullKm: K[i], piece });
  };
  const pushOsm = (pts, ele, piece, deckAt = () => 0) => {
    const dense = densify(pts, STEP_M);
    let s = 0;
    const total = dense.reduce((acc, p, i) => (i ? acc + haversine(dense[i - 1], p) : 0), 0);
    dense.forEach((p, i) => {
      if (i) s += haversine(dense[i - 1], p);
      const deck = deckAt(s, total);
      verts.push({ p, ele: (typeof ele === 'function' ? ele(s / total) : ele) + deck, deck, fullKm: null, piece });
    });
  };

  pushFull(0, iCorner, 'full-start');
  const cornerEle = C[iCorner][2];
  const out = P.hangzhouOut.points;
  pushOsm(out, cornerEle, 'hangzhou-out');
  pushOsm([...out].reverse(), cornerEle, 'hangzhou-back');
  pushFull(iCorner, iLizheng, 'full-aiguo');
  pushOsm(P.zhongshanSouth.points, C[iLizheng][2], 'zhongshan-south');
  pushFull(iJingfu, iRamp, 'full-north');
  const rampEle = C[iRamp][2];
  pushOsm(P.didingSouth.points, rampEle, 'diding-south');
  const nanjingEle = C[iNanjing][2];
  const bridgeDeck = (s, total) => BRIDGE_PEAK_M * Math.min(1, s / BRIDGE_RAMP_M, (total - s) / BRIDGE_RAMP_M);
  pushOsm(P.maishuai1.points, (t) => lerp(rampEle, nanjingEle, t), 'maishuai1', bridgeDeck);
  pushFull(iNanjing, C.length - 1, 'full-tail');

  // Drop repeated points, then measure.
  const pts = verts.filter((v, i) => i === 0 || haversine(verts[i - 1].p, v.p) > 0.5);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversine(pts[i - 1].p, pts[i].p));

  // Anchors on the half line.
  const firstOf = (piece) => pts.findIndex((v) => v.piece === piece);
  const iHalfJingfu = firstOf('full-north');
  const iHalfBridgeEnd = pts.findIndex((v) => v.piece === 'full-north' && v.fullKm >= 14.1 - 1e-9);
  const ramp2 = ANCHORS.maishuai2Ramp.lonLat;
  let iHalfRamp2 = -1;
  pts.forEach((v, i) => {
    if (v.piece !== 'diding-south') return;
    if (iHalfRamp2 < 0 || haversine(v.p, ramp2) < haversine(pts[iHalfRamp2].p, ramp2)) iHalfRamp2 = i;
  });
  const iHalfCorner = pts.findIndex((v) => v.piece === 'hangzhou-out') - 1;

  // km knots. 0..corner: same km as the full course. After 17.9: measured, so the line ends where it is 21.0975 long.
  const knots = [
    { i: 0, km: 0 },
    { i: iHalfCorner, km: pts[iHalfCorner].fullKm },
    { i: iHalfJingfu, km: ANCHORS.jingfu.km },
    { i: iHalfBridgeEnd, km: ANCHORS.zhongshanBridgeEnd.km },
    { i: iHalfRamp2, km: ANCHORS.maishuai2Ramp.km },
  ];
  const km = new Array(pts.length);
  for (let k = 0; k < knots.length - 1; k++) {
    const a = knots[k];
    const b = knots[k + 1];
    const f = (b.km - a.km) / (cum[b.i] - cum[a.i]);
    for (let i = a.i; i <= b.i; i++) km[i] = a.km + (cum[i] - cum[a.i]) * f;
  }
  const last = knots.at(-1);
  let end = pts.length - 1;
  for (let i = last.i + 1; i < pts.length; i++) {
    km[i] = last.km + (cum[i] - cum[last.i]) / 1000;
    if (km[i] >= HALF_KM) {
      end = i;
      break;
    }
  }
  if (km[end] < HALF_KM) throw new Error(`the half line is only ${km[end].toFixed(3)} km long`);
  // Cut the last step at exactly 21.0975 km.
  const t = (HALF_KM - km[end - 1]) / (km[end] - km[end - 1]);
  const a = pts[end - 1];
  const b = pts[end];
  const finish = {
    p: [lerp(a.p[0], b.p[0], t), lerp(a.p[1], b.p[1], t)],
    ele: lerp(a.ele, b.ele, t),
    deck: lerp(a.deck, b.deck, t),
    fullKm: a.fullKm == null ? null : lerp(a.fullKm, b.fullKm, t),
    piece: b.piece,
  };
  const used = [...pts.slice(0, end), finish];
  const kmUsed = [...km.slice(0, end), HALF_KM];

  // Shared ranges: consecutive full vertices, km linear inside each range.
  const shared = [];
  used.forEach((v, i) => {
    if (v.fullKm == null) return;
    const prev = shared.at(-1);
    const continues = prev && i > 0 && used[i - 1].fullKm != null && used[i - 1].piece === v.piece;
    if (continues) {
      prev.toFullKm = +v.fullKm.toFixed(4);
      prev.toKm = +kmUsed[i].toFixed(4);
    } else {
      shared.push({ fromFullKm: +v.fullKm.toFixed(4), toFullKm: +v.fullKm.toFixed(4), fromKm: +kmUsed[i].toFixed(4), toKm: +kmUsed[i].toFixed(4) });
    }
  });

  const r1 = (x) => Math.round(x * 10) / 10;
  const coords = used.map((v) => [+v.p[0].toFixed(6), +v.p[1].toFixed(6), r1(v.ele)]);
  const kmOut = kmUsed.map((k) => +k.toFixed(4));
  kmOut[kmOut.length - 1] = HALF_KM;

  const lowerIndex = (arr, x) => {
    let lo = 0;
    let hi = arr.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (arr[mid] <= x) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  const pointAt = (k) => {
    const i = Math.min(lowerIndex(kmOut, k), coords.length - 2);
    const f = (k - kmOut[i]) / (kmOut[i + 1] - kmOut[i] || 1);
    const [p, q] = [coords[i], coords[i + 1]];
    return [+lerp(p[0], q[0], f).toFixed(6), +lerp(p[1], q[1], f).toFixed(6), r1(lerp(p[2], q[2], f))];
  };
  const feature = (k, props) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: pointAt(k) }, properties: { ...props, km: +k.toFixed(3) } });
  const turnKm = kmOut[used.findIndex((v) => v.piece === 'hangzhou-back')];
  const points = [
    feature(0, { kind: 'start', name: '市民廣場（起點）' }),
    feature(HALF_KM, { kind: 'finish', name: '南京東路（半馬終點）' }),
    ...Array.from({ length: 21 }, (_, n) => feature(n + 1, { kind: 'km', name: `${n + 1} km` })),
    ...(course?.aidStations ?? []).map(({ km: k, ...rest }) => feature(k, { kind: 'aid', ...rest })),
    feature(turnKm, { kind: 'turnaround', name: '半馬折返點（杭州南路／金華街）' }),
    ...(course?.sections ?? []).map((s) => feature(s.fromKm, { kind: 'section', id: s.id, name: s.name, fromKm: s.fromKm, toKm: s.toKm })),
  ];

  const measured = (i, j) => +((cum[j] - cum[i]) / 1000).toFixed(3);
  const summary = {
    vertices: coords.length,
    turnaroundKm: +turnKm.toFixed(3),
    anchors: knots.slice(1).map((k) => ({ km: k.km, measuredKm: measured(0, k.i) })),
    finishLonLat: coords.at(-1).slice(0, 2),
    finishFullKm: finish.fullKm == null ? null : +finish.fullKm.toFixed(3),
    shared,
  };

  const geojson = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: coords },
        properties: {
          name: course?.name ?? '2026 臺北馬拉松 半程馬拉松',
          totalKm: HALF_KM,
          km: kmOut,
          deckM: used.map((v) => r1(v.deck)),
          eleNote: 'ele = running-surface elevation in m (GPS datum, relative values only). deckM = running surface above local ground (bridge and viaduct height).',
          source: `Cut from data/route.geojson where the half shares the full course, and from data/half/route-osm.json (OpenStreetMap) elsewhere. km is piecewise linear through the official anchors 7.1 / 11.1 / 17.9; after 17.9 km the line is measured, and the finish is where it reaches 21.0975 km. 麥帥一橋 deck height is an estimate (peak ${BRIDGE_PEAK_M} m). Built by scripts/build-half-route.mjs.`,
          anchors: summary.anchors,
          shared,
          builtAt,
        },
      },
      ...points,
    ],
  };
  return { geojson, shared, summary };
}

// ---------- overlays ----------
/** Half km for a full km, or null when the half does not run there. */
export function halfKmOf(shared, fullKm) {
  for (const r of shared) {
    if (fullKm >= r.fromFullKm - 1e-9 && fullKm <= r.toFullKm + 1e-9) {
      const span = r.toFullKm - r.fromFullKm;
      return span > 0 ? r.fromKm + ((fullKm - r.fromFullKm) / span) * (r.toKm - r.fromKm) : r.fromKm;
    }
  }
  return null;
}

/** Nearest point of a polyline to p: { km, distM, side } (side: left/right of the running direction). */
function project(coords, km, p) {
  let best = null;
  const lat0 = p[1] * RAD;
  const xy = (c) => [(c[0] - p[0]) * RAD * R * Math.cos(lat0), (c[1] - p[1]) * RAD * R];
  for (let i = 0; i < coords.length - 1; i++) {
    const a = xy(coords[i]);
    const b = xy(coords[i + 1]);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / len2));
    const qx = a[0] + t * dx;
    const qy = a[1] + t * dy;
    const d = Math.hypot(qx, qy);
    if (!best || d < best.distM) {
      // p is at the origin. Cross product of the direction and (p - q): positive = p on the left.
      const cross = dx * -qy - dy * -qx;
      best = { km: lerp(km[i], km[i + 1], t), distM: d, side: cross > 0 ? 'left' : 'right' };
    }
  }
  return best;
}

// Large models a runner sees from some distance: kept when they stand within SCENERY_M of the half line.
const SCENERY = new Set(['bridge', 'tower', 'building', 'gate']);
const SCENERY_M = 300;

/**
 * The landmarks the half runner passes: each full landmark is projected on the half line and kept when it is
 * about as close as on the full course. km, side and distM are recomputed.
 */
export function mapLandmarks(landmarks, halfGeo) {
  const line = halfGeo.features.find((f) => f.geometry.type === 'LineString');
  const coords = line.geometry.coordinates;
  const km = line.properties.km;
  const out = [];
  const seen = new Set();
  for (const l of landmarks) {
    if (l.kind === 'arch' && l.km > 0) continue; // the full finish arch is in the stadium
    if (l.kind === 'viaduct') continue; // a marker of a full-only climb
    const where = `${l.name}@${l.lon},${l.lat}`;
    if (seen.has(where)) continue; // the full course passes 景福門 twice, the half once
    const pr = project(coords, km, [l.lon, l.lat]);
    const near = Math.max(60, (l.distM ?? 0) * 1.5 + 40);
    const limit = SCENERY.has(l.kind) ? Math.max(near, SCENERY_M) : near;
    if (pr.distM > limit) continue;
    seen.add(where);
    out.push({ ...l, km: +pr.km.toFixed(3), side: l.distM === 0 ? l.side : pr.side, distM: Math.round(pr.distM) });
  }
  return out.sort((a, b) => a.km - b.km);
}

// A spot is kept when at least this much of it, and at least half of it, is on shared road.
const MIN_SPOT_KM = 0.1;
const MIN_SPOT_SHARE = 0.5;

/** The cheer spots on shared road, with half km. A spot that is only partly shared keeps the shared part. */
/** Spans of the full course (cheer spots or quiet zones) that are on shared road, with half km. Other spans are dropped. */
function mapSpans(spans, shared) {
  const out = [];
  const halfKm = (r, km) => Math.min(HALF_KM, +halfKmOf([r], km).toFixed(2));
  for (const s of spans ?? []) {
    for (const r of shared) {
      const lo = Math.max(s.fromKm, r.fromFullKm);
      const hi = Math.min(s.toKm, r.toFullKm);
      const point = s.fromKm === s.toKm && lo === hi;
      if (!point && (hi - lo < MIN_SPOT_KM || hi - lo < (s.toKm - s.fromKm) * MIN_SPOT_SHARE)) continue;
      out.push({ ...s, fromKm: halfKm(r, lo), toKm: halfKm(r, hi) });
      break;
    }
  }
  return out;
}

export function mapCheerSpots(doc, shared) {
  return {
    ...doc,
    note: `${doc.note} Half course: the spots and quiet zones of data/cheer-spots.json on shared road, with half km (scripts/build-half-route.mjs).`,
    spots: mapSpans(doc.spots, shared),
    quiet: mapSpans(doc.quiet, shared),
  };
}

// ---------- CLI ----------
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, ROOT), 'utf8'));
  const coursePath = new URL('data/half/course.json', ROOT);
  const { geojson, shared, summary } = buildHalfRoute({
    full: readJson('data/route.geojson'),
    tail: readJson('data/route-tail.json'),
    osm: readJson('data/half/route-osm.json'),
    course: existsSync(coursePath) ? JSON.parse(readFileSync(coursePath, 'utf8')) : null,
  });
  writeFileSync(new URL('data/half/route.geojson', ROOT), JSON.stringify(geojson) + '\n');
  writeFileSync(new URL('data/half/landmarks.json', ROOT), JSON.stringify(mapLandmarks(readJson('data/landmarks.json'), geojson), null, 1) + '\n');
  writeFileSync(new URL('data/half/cheer-spots.json', ROOT), JSON.stringify(mapCheerSpots(readJson('data/cheer-spots.json'), shared), null, 1) + '\n');
  console.log(JSON.stringify(summary, null, 2));
  console.log('wrote data/half/route.geojson, data/half/landmarks.json, data/half/cheer-spots.json');
}
