import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MeshBuilder, FLOATS_PER_VERTEX } from '../sim/core/mesh.js';
import { createPack } from '../sim/core/pack.js';
import { buildRunnerMesh, squeezeAtAid, DEFAULTS } from '../sim/core/runner-scene.js';
import { surfaceHeightAt } from '../sim/core/scene-data.js';
import { route } from './sim-fixtures.js';

const pack = createPack();
const mb = new MeshBuilder(40000);
const build = (km, extra = {}) => {
  const p = route.pointAt(km);
  const info = buildRunnerMesh(mb, { route, km, origin: p, camera: p, pack, targetSec: 12450, animTime: 1.3, ...extra });
  return { info, v: mb.vertices() };
};
const zRange = (v, count) => {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < count; i++) {
    lo = Math.min(lo, v[i * FLOATS_PER_VERTEX + 2]);
    hi = Math.max(hi, v[i * FLOATS_PER_VERTEX + 2]);
  }
  return [lo, hi];
};

test('the scene is finite and capped at the maximum number of runners', () => {
  for (const km of [0.3, 5, 14, 23, 33, 41.5]) {
    const { info, v } = build(km);
    assert.ok(info.drawn <= DEFAULTS.maxRunners + 11, `${km}: ${info.drawn}`);
    assert.ok(info.full <= DEFAULTS.maxFull);
    assert.ok(v.every(Number.isFinite), `${km} has a NaN`);
    assert.ok(mb.count > 0);
  }
});

test('the start is crowded, the viaduct is thin', () => {
  const open = { limits: { maxRunners: 1000, maxDistM: 400 } }; // no cap: compare what the pack holds
  assert.ok(build(0.5, open).info.drawn > 3 * build(23, open).info.drawn);
});

test('the viewer stands on the ribbon, also on the viaduct deck', () => {
  for (const km of [0.3, 14, 23.3]) {
    const p = route.pointAt(km);
    const { v } = build(km);
    const [lo] = zRange(v, mb.count);
    const top = surfaceHeightAt(route, km);
    assert.ok(lo >= -0.01, `nothing below the ground at ${km}`);
    assert.ok(top >= p.deckM + 0.8, 'surface is above the deck');
  }
  const deck = surfaceHeightAt(route, 23.3);
  assert.ok(deck > 15, `viaduct top is ${deck} m up`);
  const { v } = build(23.3);
  const [, hi] = zRange(v, mb.count);
  assert.ok(hi > deck, 'figures are drawn at deck height, not at the ground');
});

test('runners farther than the distance limit are not drawn', () => {
  const p = route.pointAt(0.5);
  const near = buildRunnerMesh(mb, { route, km: 0.5, origin: p, camera: p, pack, targetSec: 0, animTime: 0 }).drawn;
  const far = route.pointAt(5);
  const none = buildRunnerMesh(mb, { route, km: 0.5, origin: p, camera: far, pack, targetSec: 0, animTime: 0 }).drawn;
  assert.ok(near > 20 && none <= 1);
});

test('the pace group has a tag position only when the target is near 3:30', () => {
  assert.ok(build(10).info.pacer);
  const p = route.pointAt(10);
  const off = buildRunnerMesh(mb, { route, km: 10, origin: p, camera: p, pack, targetSec: 10800, animTime: 0 });
  assert.equal(off.pacer, null);
  const tag = build(10).info.pacer;
  assert.ok(tag.alt > surfaceHeightAt(route, 10) + 3);
});

test('the animation follows animTime, not km', () => {
  const a = build(5, { animTime: 0 }).v.slice();
  const b = build(5, { animTime: 0.1 }).v;
  assert.notDeepEqual(Array.from(a), Array.from(b));
  assert.deepEqual(Array.from(build(5, { animTime: 0.1 }).v), Array.from(b));
});

test('motion 0 stops the stride: the same figures, standing, and the same clock gives the same standing figure', () => {
  const run = build(5, { animTime: 0.3 }).v.slice();
  const stand0 = build(5, { animTime: 0.3, motion: 0 }).v.slice();
  const stand1 = build(5, { animTime: 0.9, motion: 0 }).v.slice();
  assert.equal(run.length, stand0.length, 'nobody disappears');
  assert.notDeepEqual(Array.from(run), Array.from(stand0));
  assert.deepEqual(Array.from(stand0), Array.from(stand1), 'standing figures do not move with the clock');
  assert.deepEqual(Array.from(build(5, { animTime: 0.3, motion: 1 }).v), Array.from(run), 'motion 1 is the default');
});

test('without the self figure only the others are drawn', () => {
  const p = route.pointAt(20);
  const withSelf = buildRunnerMesh(mb, { route, km: 20, origin: p, camera: p, pack, targetSec: 0, animTime: 0 }).drawn;
  const count = mb.count;
  buildRunnerMesh(mb, { route, km: 20, origin: p, camera: p, pack, targetSec: 0, animTime: 0, showSelf: false });
  assert.ok(mb.count < count);
  assert.ok(withSelf >= 0);
});

test('runners squeeze left of the tables near an aid station only', () => {
  assert.equal(squeezeAtAid(4.9, 10.01, [10]) < 4.4, true);
  assert.equal(squeezeAtAid(-3, 10.01, [10]), -3);
  assert.equal(squeezeAtAid(2, 10.01, [10]), 2);
  assert.equal(squeezeAtAid(4.5, 10.5, [10]), 4.5);
  assert.equal(squeezeAtAid(4.5, 10.01, []), 4.5);
});

test('big figures do not stand inside each other: the pack is thinned to fit, the viewer keeps its place', () => {
  const small = build(0.5, { limits: { maxRunners: 1000, maxDistM: 400 } }).info.drawn;
  const big = build(0.5, { packScale: 4.5, selfScale: 6, limits: { maxRunners: 1000, maxDistM: 400 } }).info.drawn;
  assert.ok(big < small * 0.5, `${big} big figures vs ${small} small ones`);
  assert.ok(big > 15, 'but the start is still a crowd');
});

test('figures keep their feet on the deck after scaling', () => {
  const deck = surfaceHeightAt(route, 23.3);
  const alone = build(23.3, { packScale: 4.5, selfScale: 6, targetSec: 0, limits: { maxRunners: 0 } });
  const [lo, hi] = zRange(alone.v, mb.count);
  assert.ok(lo >= deck - 0.05 && lo <= deck + 0.9, `the viewer's feet ${lo} vs the surface ${deck}`);
  assert.ok(hi - lo > 6 * 1.7, 'and the figure is drawn big');
  const crowd = build(23.3, { packScale: 4.5, selfScale: 6, targetSec: 0 });
  const [low] = zRange(crowd.v, mb.count);
  assert.ok(low >= deck - 5, `the pack stands on the sloping deck, not below it: ${low}`);
});

test('the viewer reports a point above its head, higher for a bigger figure', () => {
  const a = build(5, { selfScale: 1 }).info.self;
  const b = build(5, { selfScale: 6 }).info.self;
  assert.ok(a && b && b.alt - a.alt > 5 * 1.5);
  assert.equal(build(5, { selfScale: 1, showSelf: false }).info.self, null);
});
