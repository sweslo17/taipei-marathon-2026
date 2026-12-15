#!/usr/bin/env node
// Build data/route.geojson for the 2026 Taipei Marathon full course.
//
// Usage: node scripts/build-route.mjs <track2021.gpx> [out.geojson]
//
// Inputs
//   - A 2021 runner GPS track (GPX). It matches the 2026 course from 0 to 38.6 km.
//   - data/route-tail.json: OSM-derived anchors and the 38.6 km -> finish tail.
//   - data/course.json: aid stations, sections and the official elevation readings.
// Steps
//   parse GPX -> drop jitter and spikes -> smooth and resample (15 m) -> smooth
//   elevation (400 m) -> locate anchors -> cut at the 基6 gate -> append tail ->
//   piecewise-linear km through the anchors (total 42.195) -> deck height -> features.
// No dependencies. Downloaded GPX is parsed as text only.

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const TOTAL_KM = 42.195;
const GPS_SCALE = 0.9925; // research/02-course.md §2.1: GPS km × 0.9925 fits the official anchors
const RESAMPLE_M = 15;
const ELE_WINDOW_M = 400;
const TAIL_RISE_M = 2.5; // research §3.2 #12: exit gate onto 塔悠路, +2 to +3 m
const TAIL_RISE_LEN_M = 150;

// Elevated structures (research §2.2, §3.1). Deck height = running surface above a
// straight ground line between the two ends of the structure.
const STRUCTURES = [
  { name: '中山橋', fromKm: 13.6, toKm: 14.46 },
  { name: '環東高架', fromKm: 20.4, toKm: 26.55 },
];

// ---------- geometry ----------
const R = 6371008.8;
const RAD = Math.PI / 180;
export const haversine = (a, b) => {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const lerp = (a, b, t) => a + (b - a) * t;
const cumulative = (pts) => {
  const out = [0];
  for (let i = 1; i < pts.length; i++) out.push(out[i - 1] + haversine(pts[i - 1], pts[i]));
  return out;
};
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
const valueAt = (xs, ys, x) => {
  if (x <= xs[0]) return ys[0];
  if (x >= xs.at(-1)) return ys.at(-1);
  const i = lowerIndex(xs, x);
  return lerp(ys[i], ys[i + 1], (x - xs[i]) / (xs[i + 1] - xs[i]));
};

// ---------- GPX ----------
export function parseGpx(xml) {
  const pts = [];
  const re = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/g;
  for (let m; (m = re.exec(xml)); ) {
    const lat = Number(/\blat="([-\d.]+)"/.exec(m[1])?.[1]);
    const lon = Number(/\blon="([-\d.]+)"/.exec(m[1])?.[1]);
    const ele = /<ele>([-\d.]+)<\/ele>/.exec(m[2]);
    const time = /<time>([^<]+)<\/time>/.exec(m[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    pts.push({ lat, lon, ele: ele ? Number(ele[1]) : null, t: time ? Date.parse(time[1]) : null });
  }
  if (pts.length < 100) throw new Error(`GPX has only ${pts.length} track points`);
  return pts;
}

// Drop stationary jitter (< minMoveM from the last kept point) and spikes
// (implied speed above maxSpeed from the last kept point).
export function cleanTrack(pts, { minMoveM = 2, maxSpeed = 7 } = {}) {
  const kept = [pts[0]];
  let jitter = 0;
  let spikes = 0;
  for (const p of pts.slice(1)) {
    const last = kept.at(-1);
    const d = haversine(last, p);
    const dt = p.t && last.t ? (p.t - last.t) / 1000 : null;
    if (d < minMoveM) { jitter++; continue; }
    if (dt && d / dt > maxSpeed) { spikes++; continue; }
    kept.push(p);
  }
  return { pts: kept, jitter, spikes };
}

// Gaussian smoothing of positions over neighbouring points (removes GPS zigzag).
function smoothPositions(pts, sigma = 1.2, half = 3) {
  const w = Array.from({ length: 2 * half + 1 }, (_, k) => Math.exp(-((k - half) ** 2) / (2 * sigma * sigma)));
  return pts.map((p, i) => {
    let sw = 0, lat = 0, lon = 0;
    for (let k = -half; k <= half; k++) {
      const q = pts[i + k];
      if (!q) continue;
      const wk = w[k + half];
      sw += wk; lat += q.lat * wk; lon += q.lon * wk;
    }
    return { ...p, lat: lat / sw, lon: lon / sw };
  });
}

// Uniform resampling along the polyline; elevation is interpolated.
function resample(pts, stepM) {
  const cum = cumulative(pts);
  const out = [];
  for (let s = 0; s <= cum.at(-1); s += stepM) {
    const i = Math.min(lowerIndex(cum, s), pts.length - 2);
    const t = (s - cum[i]) / (cum[i + 1] - cum[i] || 1);
    const a = pts[i];
    const b = pts[i + 1];
    out.push({ lat: lerp(a.lat, b.lat, t), lon: lerp(a.lon, b.lon, t), ele: lerp(a.ele ?? b.ele, b.ele ?? a.ele, t) });
  }
  out.push({ ...pts.at(-1) });
  return out;
}

// Insert points so that no segment is longer than maxM.
function densify(pts, maxM) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const n = Math.ceil(haversine(a, b) / maxM);
    for (let k = 1; k <= n; k++) out.push({ lat: lerp(a.lat, b.lat, k / n), lon: lerp(a.lon, b.lon, k / n) });
  }
  return out;
}

// Centred moving average by distance.
function smoothByDistance(cumM, values, windowM) {
  const half = windowM / 2;
  let lo = 0, hi = 0, sum = 0, n = 0;
  return values.map((_, i) => {
    while (hi < values.length && cumM[hi] <= cumM[i] + half) { sum += values[hi++]; n++; }
    while (cumM[lo] < cumM[i] - half) { sum -= values[lo++]; n--; }
    return sum / n;
  });
}

// ---------- elevation checks (research §3.2) ----------
export function elevationProblems(km, ele) {
  const at = (k) => valueAt(km, ele, k);
  const maxIn = (a, b) => Math.max(...km.map((k, i) => (k >= a && k <= b ? ele[i] : -Infinity)));
  const minIn = (a, b) => Math.min(...km.map((k, i) => (k >= a && k <= b ? ele[i] : Infinity)));
  const top = km[ele.indexOf(Math.max(...ele))];
  const checks = [
    ['中山橋 bump ≥ +6 m at ~14.0 km', maxIn(13.8, 14.2) - at(13.5) >= 6],
    ['環東 ramp ≥ +8 m by 20.7 km', at(20.75) - at(20.4) >= 8],
    ['top level ≥ +20 m over 20.4 km by 23.1 km', maxIn(22.9, 23.3) - at(20.4) >= 20],
    ['highest point at 22.9-24.0 km', top >= 22.9 && top <= 24.0],
    ['drop ≥ 12 m over 26.0-26.6 km', at(25.95) - at(26.6) >= 12],
    ['riverside 28.5-38.4 km within 6 m', maxIn(28.5, 38.4) - minIn(28.5, 38.4) <= 6],
  ];
  return checks.filter(([, ok]) => !ok).map(([name]) => name);
}

// Fallback: official chart readings (course.json elevation), shifted to start at startEle.
function elevationFromCourse(course, km, startEle) {
  const xs = course.elevation.map((e) => e.km);
  const ys = course.elevation.map((e) => e.m - course.elevation[0].m + startEle);
  return km.map((k) => valueAt(xs, ys, k));
}

// ---------- anchors ----------
const nearestIndex = (line, kmEst, target, lo, hi) => {
  let best = -1, bestD = Infinity;
  for (let i = 0; i < line.length; i++) {
    if (kmEst[i] < lo || kmEst[i] > hi) continue;
    const d = haversine(line[i], target);
    if (d < bestD) { bestD = d; best = i; }
  }
  if (best < 0) throw new Error(`no track point in ${lo}-${hi} km`);
  return { index: best, offsetM: bestD };
};
const extremeIndex = (line, kmEst, lo, hi, score) => {
  let best = -1;
  for (let i = 0; i < line.length; i++) {
    if (kmEst[i] >= lo && kmEst[i] <= hi && (best < 0 || score(line[i]) > score(line[best]))) best = i;
  }
  return best;
};
const toPoint = ([lon, lat]) => ({ lat, lon });

// ---------- main build ----------
export function buildRoute({ gpxXml, tail, course, builtAt = new Date().toISOString() }) {
  const raw = parseGpx(gpxXml);
  const cleaned = cleanTrack(raw);
  const line = resample(smoothPositions(cleaned.pts), RESAMPLE_M);
  const cumGps = cumulative(line);
  // km estimate as on the raw track (raw length × 0.9925); smoothing shortens the line slightly.
  const estScale = (GPS_SCALE * cumulative(cleaned.pts).at(-1)) / cumGps.at(-1);
  const kmEst = cumGps.map((m) => (m * estScale) / 1000);
  const eleGps = smoothByDistance(cumGps, line.map((p) => p.ele), ELE_WINDOW_M);

  // Anchors on the GPS part. Windows use the 0.9925 estimate.
  const A = tail.anchors;
  const anchors = [
    { km: 10.0, name: A.jingfu.name, ...nearestIndex(line, kmEst, toPoint(A.jingfu.lonLat), 9.5, 10.6) },
    { km: 14.1, name: A.zhongshanBridgeEnd.name, ...nearestIndex(line, kmEst, toPoint(A.zhongshanBridgeEnd.lonLat), 13.6, 14.6) },
    { km: 20.4, name: A.rampFoot.name, ...nearestIndex(line, kmEst, toPoint(A.rampFoot.lonLat), 19.9, 20.9) },
    // Turnaround on 經貿一路: southernmost point of the out-and-back.
    { km: 26.8, name: '全馬折返點', index: extremeIndex(line, kmEst, 26.4, 27.2, (p) => -p.lat), offsetM: null },
  ];
  const gate = nearestIndex(line, kmEst, toPoint(A.gate.lonLat), 38.2, 39.0);
  const turn2Index = extremeIndex(line, kmEst, 36.9, 37.7, (p) => -p.lon); // 迎風 turnaround: westernmost

  // Elevation source: smoothed GPS if it shows the known structure, else the official chart.
  const gpsProblems = elevationProblems(kmEst, eleGps);
  const useGps = gpsProblems.length === 0;
  const eleBase = useGps ? eleGps : elevationFromCourse(course, kmEst, eleGps[0]);

  // Cut at the gate and append the tail (tail point 0 is the gate itself).
  const head = line.slice(0, gate.index + 1).map((p, i) => ({ lat: p.lat, lon: p.lon, ele: eleBase[i] }));
  const gateEle = eleBase[gate.index];
  const tailPts = densify(tail.points.map(toPoint), RESAMPLE_M);
  const tailCum = cumulative(tailPts);
  const pts = [...head];
  const rawM = [...cumGps.slice(0, gate.index + 1)];
  tailPts.forEach((p, j) => {
    const rise = Math.min(1, tailCum[j] / TAIL_RISE_LEN_M) * TAIL_RISE_M;
    rawM.push(rawM[gate.index] + haversine(head.at(-1), tailPts[0]) + tailCum[j]);
    pts.push({ ...p, ele: gateEle + rise });
  });
  const gateIdx = gate.index + 1;

  // Piecewise-linear km through the anchors, 0 at the start, 42.195 at the finish.
  const knots = [
    { i: 0, km: 0 },
    ...anchors.map((a) => ({ i: a.index, km: a.km })),
    { i: gateIdx, km: 38.6 },
    { i: pts.length - 1, km: TOTAL_KM },
  ];
  const km = new Array(pts.length);
  for (let k = 0; k < knots.length - 1; k++) {
    const a = knots[k];
    const b = knots[k + 1];
    const f = (b.km - a.km) / (rawM[b.i] - rawM[a.i]);
    for (let i = a.i; i <= b.i; i++) km[i] = a.km + (rawM[i] - rawM[a.i]) * f;
  }
  const segmentScale = knots.slice(1).map((b, k) => ({
    fromKm: knots[k].km,
    toKm: b.km,
    measuredKm: +((rawM[b.i] - rawM[knots[k].i]) / 1000).toFixed(3),
  }));

  // Deck height above local ground.
  const ele = pts.map((p) => p.ele);
  const deckM = km.map((k, i) => {
    const s = STRUCTURES.find((st) => k > st.fromKm && k < st.toKm);
    if (!s) return 0;
    const g = lerp(valueAt(km, ele, s.fromKm), valueAt(km, ele, s.toKm), (k - s.fromKm) / (s.toKm - s.fromKm));
    return Math.max(0, ele[i] - g);
  });

  const r1 = (x) => Math.round(x * 10) / 10;
  const coords = pts.map((p) => [+p.lon.toFixed(6), +p.lat.toFixed(6), r1(p.ele)]);
  const kmOut = km.map((k) => +k.toFixed(4));
  kmOut[kmOut.length - 1] = TOTAL_KM;

  // Point features: positions interpolated along the line.
  const pointAt = (k) => {
    const i = Math.min(lowerIndex(kmOut, k), coords.length - 2);
    const t = (k - kmOut[i]) / (kmOut[i + 1] - kmOut[i] || 1);
    const [a, b] = [coords[i], coords[i + 1]];
    return [+lerp(a[0], b[0], t).toFixed(6), +lerp(a[1], b[1], t).toFixed(6), r1(lerp(a[2], b[2], t))];
  };
  const feature = (k, props) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: pointAt(k) }, properties: { ...props, km: +k.toFixed(3) } });
  const points = [
    feature(0, { kind: 'start', name: '市民廣場（起點）' }),
    feature(TOTAL_KM, { kind: 'finish', name: '臺北田徑場（終點）' }),
    ...Array.from({ length: 42 }, (_, n) => feature(n + 1, { kind: 'km', name: `${n + 1} km` })),
    ...course.aidStations.map(({ km: k, ...rest }) => feature(k, { kind: 'aid', ...rest })),
    feature(26.8, { kind: 'turnaround', name: '全馬折返點（經貿一路）' }),
    feature(kmOut[turn2Index], { kind: 'turnaround', name: '迎風折返點' }),
    feature(28.17, { kind: 'floodgate', name: '基1號經貿疏散門' }),
    feature(38.6, { kind: 'floodgate', name: '基6號塔悠疏散門' }),
    ...course.sections.map((s) => feature(s.fromKm, { kind: 'section', id: s.id, name: s.name, fromKm: s.fromKm, toKm: s.toKm })),
  ];

  const lengthM = cumulative(pts).at(-1);
  const summary = {
    gpxPoints: raw.length,
    droppedJitter: cleaned.jitter,
    droppedSpikes: cleaned.spikes,
    vertices: coords.length,
    gpsLengthKm: +(cumGps.at(-1) / 1000).toFixed(3),
    measuredLengthKm: +(lengthM / 1000).toFixed(3),
    anchors: anchors.map((a) => ({
      km: a.km,
      name: a.name,
      gpsScaledKm: +kmEst[a.index].toFixed(3),
      offsetM: a.offsetM == null ? null : Math.round(a.offsetM),
    })).concat([{ km: 38.6, name: A.gate.name, gpsScaledKm: +kmEst[gate.index].toFixed(3), offsetM: Math.round(gate.offsetM) }]),
    segmentScale,
    secondTurnaroundKm: +kmOut[turn2Index].toFixed(3),
    elevationSource: useGps ? `GPS, ${ELE_WINDOW_M} m moving average` : 'course.json elevation (official chart)',
    gpsElevationProblems: gpsProblems,
  };

  const geojson = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: coords },
        properties: {
          name: course.name,
          totalKm: TOTAL_KM,
          km: kmOut,
          deckM: deckM.map(r1),
          eleNote: 'ele = running-surface elevation in m (GPS datum, relative values only). deckM = running surface above local ground (bridge and viaduct height).',
          elevationSource: summary.elevationSource,
          source: `0-38.6 km: 2021 runner GPS track (hiking.biji.co trail #1166554), jitter and spikes removed, resampled to ${RESAMPLE_M} m. 38.6 km-finish: data/route-tail.json (OpenStreetMap). km is piecewise linear through the official anchors 10.0 / 14.1 / 20.4 / 26.8 / 38.6 and ends at 42.195. Built by scripts/build-route.mjs.`,
          anchors: summary.anchors,
          builtAt,
        },
      },
      ...points,
    ],
  };
  return { geojson, summary };
}

// ---------- CLI ----------
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [gpxPath, outPath = new URL('data/route.geojson', ROOT).pathname] = process.argv.slice(2);
  if (!gpxPath) {
    console.error('usage: node scripts/build-route.mjs <track.gpx> [out.geojson]');
    process.exit(2);
  }
  const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, ROOT), 'utf8'));
  const { geojson, summary } = buildRoute({
    gpxXml: readFileSync(gpxPath, 'utf8'),
    tail: readJson('data/route-tail.json'),
    course: readJson('data/course.json'),
  });
  writeFileSync(outPath, JSON.stringify(geojson) + '\n');
  console.log(JSON.stringify(summary, null, 2));
  console.log(`wrote ${outPath}`);
}
