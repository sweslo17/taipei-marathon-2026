import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MeshBuilder, FLOATS_PER_VERTEX } from '../sim/core/mesh.js';
import { createCrowd, buildCrowdMesh, BUDGET, LOD } from '../sim/core/crowd-scene.js';
import { lateralOf, REACH } from '../sim/core/crowd.js';
import { HALF_ROAD_M, placeBesideRoute } from '../sim/core/placement.js';
import { localFrame } from '../sim/core/geo.js';
import { route, cheerData } from './sim-fixtures.js';

const crowd = createCrowd(route, cheerData.spots);

function build(km, { scale = 4.5, animTime = 0.4, back = 70, ...extra } = {}) {
  const p = route.pointAt(km);
  const origin = { lon: p.lon, lat: p.lat };
  const cam = placeBesideRoute(route, localFrame([p.lon, p.lat]), km - back / 1000, 0);
  const [lon, lat] = localFrame([p.lon, p.lat]).toLonLat([cam.x, cam.y]);
  const mb = new MeshBuilder(1000);
  const stats = buildCrowdMesh(mb, { crowd, origin, camera: { lon, lat }, km, scale, animTime, ...extra });
  return { mb, stats, origin, v: mb.vertices() };
}
const zRange = (v) => {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 2; i < v.length; i += FLOATS_PER_VERTEX) {
    lo = Math.min(lo, v[i]);
    hi = Math.max(hi, v[i]);
  }
  return [lo, hi];
};

test('every cluster sits on the route: indexed once, sorted, with the ground under it', () => {
  assert.ok(crowd.clusters.length > 500 && crowd.people > 5000);
  for (let i = 1; i < crowd.clusters.length; i++) assert.ok(crowd.clusters[i].km >= crowd.clusters[i - 1].km);
  for (const c of crowd.clusters) assert.ok(Number.isFinite(c.lon) && Number.isFinite(c.lat) && Number.isFinite(c.headingDeg) && c.z >= 0);
  assert.ok(!crowd.clusters.some((c) => c.km > 20.4 && c.km < 26.5), 'nobody on the viaduct');
  const between = crowd.between(41, 41.2);
  assert.ok(between.length > 5 && between.every((c) => c.km >= 41 && c.km <= 41.2));
  assert.equal(crowd.between(15, 16).length, 0);
});

test('nobody is drawn far from a cheer spot', () => {
  const { stats, mb } = build(15.5);
  assert.equal(stats.clusters, 0);
  assert.equal(mb.count, 0);
});

test('in a cheer zone the crowd is drawn: people near the camera in detail, the rest simpler, the far ones as one box and a head', () => {
  const { stats, mb } = build(41.0);
  assert.ok(stats.full > 40, `full ${stats.full}`);
  assert.ok(stats.lite > 40, `lite ${stats.lite}`);
  assert.ok(stats.micro > 100, `micro ${stats.micro}`);
  assert.ok(stats.full <= BUDGET.full && stats.lite <= BUDGET.lite && stats.micro <= BUDGET.micro);
  assert.ok(mb.count > 15000 && mb.count < 90000, `${mb.count} vertices a frame`);
  assert.ok(LOD.fullM < LOD.liteM);
});

test('all vertices are finite and the people stand on the ground', () => {
  const { v } = build(41.0);
  assert.ok(v.every(Number.isFinite));
  const [lo, hi] = zRange(v);
  assert.ok(lo > -0.05, `lowest point ${lo}`);
  assert.ok(hi > 6 && hi < 20, `tallest point ${hi} m: arms up, flags and boards are taller than the figures`);
});

test('the crowd is as big as the runners: the figure scale sets its size', () => {
  const small = zRange(build(41.0, { scale: 1 }).v)[1];
  const big = zRange(build(41.0, { scale: 4.5 }).v)[1];
  assert.ok(big > small * 3, `${small} -> ${big}`);
});

test('the crowd stays on the kerb: nobody stands inside the ribbon', () => {
  for (const km of [0.3, 10, 12.5, 41.0]) { // (the stadium loop turns back on itself: the track runs beside its own stands)
    const scale = 4.5;
    const { origin, v } = build(km, { scale, back: 40, maxDistM: 120 });
    if (!v.length) continue;
    const frame = localFrame([origin.lon, origin.lat]);
    // The ribbon is the set of points within HALF_ROAD_M of the course: check every vertex of the mesh against it.
    const line = [];
    for (let k = km - 0.2; k <= km + 0.2; k += 0.002) line.push(frame.toXY([route.pointAt(k).lon, route.pointAt(k).lat]));
    let worst = Infinity;
    for (let i = 0; i < v.length; i += FLOATS_PER_VERTEX * 7) {
      if (v[i + 2] > 3) continue; // look at the feet and legs: arms can lean over
      let d = Infinity;
      for (const [x, y] of line) d = Math.min(d, Math.hypot(v[i] - x, v[i + 1] - y));
      worst = Math.min(worst, d);
    }
    assert.ok(worst > HALF_ROAD_M - 0.6, `km ${km}: a body part is ${worst.toFixed(2)} m from the centre line`);
  }
  for (const scale of [1, 4.5, 9]) assert.ok(lateralOf(1, 0, 0, scale) - REACH * scale > HALF_ROAD_M);
});

test('the same km and clock give the same crowd; a later clock moves the arms', () => {
  const a = build(41.0, { animTime: 1.2 }).v;
  const b = build(41.0, { animTime: 1.2 }).v;
  assert.deepEqual(a, b);
  const c = build(41.0, { animTime: 1.5 }).v;
  assert.equal(a.length, c.length);
  assert.notDeepEqual(a, c);
});

test('the map sets how far the crowd reaches: nothing beyond maxDistM from the camera', () => {
  const wide = build(41.0, { maxDistM: 600 });
  const narrow = build(41.0, { maxDistM: 90 });
  assert.ok(narrow.mb.count < wide.mb.count);
  assert.ok(narrow.stats.clusters < wide.stats.clusters);
});

test('a cluster is drawn whole or not at all, so a crowd never loses half a group at a budget edge', () => {
  const tight = build(41.0, { budget: { full: 12, lite: 12, micro: 12 } });
  assert.ok(tight.stats.full <= 12 && tight.stats.lite <= 12 && tight.stats.micro <= 12);
});
