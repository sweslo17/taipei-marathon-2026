import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPack, packAt, densityAt, interp, hasPacers, WINDOW, MAX_LATERAL_M, rng, pacerGroup } from '../sim/core/pack.js';

const TOTAL = 42.195;
const pack = createPack(2026);
const at = (km, targetSec = 12450) => packAt({ km, pack, totalKm: TOTAL, targetSec });
const count = (list, pool) => list.filter((r) => r.pool === pool).length;

test('the pack is a pure function of km: same km, same runners', () => {
  assert.deepEqual(at(12.3), at(12.3));
  assert.deepEqual(createPack(2026).main[5], pack.main[5]);
  assert.notDeepEqual(createPack(1).main[5], pack.main[5]);
});

test('the seeded generator is repeatable and in [0, 1)', () => {
  const a = rng(5);
  const b = rng(5);
  for (let i = 0; i < 100; i++) {
    const x = a();
    assert.equal(x, b());
    assert.ok(x >= 0 && x < 1);
  }
});

test('density by phase: very dense at the start, thinner later, sparse on the river', () => {
  const d = (km) => densityAt(km);
  assert.ok(d(0.5) > d(5) && d(5) > d(15) && d(15) > d(23) && d(23) > d(33));
  assert.ok(d(1) >= 0.45, 'very dense km 0 to 2');
  assert.ok(d(35) <= 0.03, 'sparse after 32');
  // runners actually drawn follow the density
  assert.ok(count(at(0.5), 'main') > 3 * count(at(23), 'main'));
  assert.ok(count(at(0.5), 'main') > 3 * count(at(33), 'main'));
});

test('every pool respects its km range', () => {
  for (let km = 0.1; km < 42; km += 0.37) {
    const list = at(km);
    if (km < 9.8 || km > 20.4) assert.equal(count(list, 'over'), 0, `no overtakers at ${km}`);
    if (km < 31.5 || km > 38.6) assert.equal(count(list, 'walk'), 0, `no walkers at ${km}`);
    if (km < 40.1 || km > 42.0) assert.equal(count(list, 'opp'), 0, `no opposite flow at ${km}`);
  }
  assert.ok(count(at(15), 'over') > 0, 'faster half marathon runners come from behind');
  assert.ok(count(at(35), 'walk') > 0, 'slower runners and walkers are overtaken');
  assert.ok(count(at(41), 'opp') > 0);
});

test('overtakers gain on the viewer as km grows; slower runners lose ground', () => {
  const along = (slot, km) => slot.a0 + slot.v * km * 1000;
  for (const slot of pack.over.slice(0, 10)) assert.ok(along(slot, 15.2) > along(slot, 15), 'overtaker');
  for (const slot of pack.walk.slice(0, 10)) assert.ok(along(slot, 34.2) < along(slot, 34), 'walker');
});

test('runners stay inside the window and the road; lateral offsets are bounded', () => {
  for (const km of [0.3, 5, 12, 23, 33, 41]) {
    for (const r of at(km)) {
      if (r.pool === 'pacer' || r.pool === 'pace-follower') continue;
      const off = (r.kmAbs - km) * 1000;
      assert.ok(off >= -WINDOW.behindM - 1e-6 && off <= WINDOW.aheadM + 1e-6, `${r.id} at ${off}`);
      if (r.pool === 'opp') assert.ok(r.lateral >= 10 && r.lateral <= 23);
      else assert.ok(Math.abs(r.lateral) <= MAX_LATERAL_M + 1e-9);
      assert.ok(r.presence > 0 && r.presence <= 1);
    }
  }
});

test('nobody is placed beyond the ends of the course', () => {
  for (const km of [0, 0.001, 42.19, 42.195]) {
    for (const r of at(km)) assert.ok(r.kmAbs >= 0 && r.kmAbs <= 42.195, `${km}: ${r.kmAbs}`);
  }
});

test('the pool sizes cap the number of candidates', () => {
  for (let km = 0; km <= 42; km += 1.5) assert.ok(at(km).length <= 340 + 90 + 50 + 120 + 11);
});

test('the pace group appears only when the target is within 3 minutes of 3:30:00', () => {
  assert.ok(hasPacers(12600) && hasPacers(12600 - 180) && hasPacers(12600 + 180));
  assert.ok(!hasPacers(12600 + 181) && !hasPacers(10800) && !hasPacers(14400));
  assert.ok(count(at(10, 12450), 'pacer') === 2);
  assert.equal(count(at(10, 10800), 'pacer'), 0);
});

test('the pace group runs a few metres ahead of the viewer, with a tight group behind it', () => {
  const group = pacerGroup(10, TOTAL);
  const pacers = group.filter((g) => g.pool === 'pacer');
  assert.equal(pacers.length, 2);
  for (const p of pacers) {
    const ahead = (p.kmAbs - 10) * 1000;
    assert.ok(ahead > 5 && ahead < 25, `pacer ${ahead} m ahead`);
  }
  assert.ok(group.filter((g) => g.pool === 'pace-follower').length >= 6);
});

test('interp is linear inside the table and 0 outside', () => {
  const t = [[0, 0], [10, 10]];
  assert.equal(interp(t, 5), 5);
  assert.equal(interp(t, -1), 0);
  assert.equal(interp(t, 11), 0);
});
