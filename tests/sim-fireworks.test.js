import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fireworksAt, hasEnded, teaserAge, teaserFromKm, sparkAt, duskAt, DUSK_MAX, PARTICLE_FLOATS, MAX_PARTICLES, SHOW_SHELLS, SHOW_END_SEC, FINISH_HOLD_SEC, TEASER, TEASER_SHELLS,
} from '../sim/core/fireworks.js';

const TOTAL = 42.195;
const snap = (p) => Array.from(p.data);
const sky = (finishT, km = TOTAL) => fireworksAt({ km, finishT, totalKm: TOTAL });

test('before the teaser there is nothing in the sky', () => {
  for (const km of [0, 10, 41.9, 41.999]) assert.equal(sky(null, km).count, 0, `km ${km}`);
});

test('the teaser: a few small bursts while the runner enters the stadium, and only as far as the line', () => {
  assert.ok(TEASER.leadKm === 0.195 && teaserFromKm(TOTAL) === 42.0, 'the full marathon teaser is as it was: from km 42.0 to the line');
  assert.ok(TEASER_SHELLS.length >= 3 && TEASER_SHELLS.length <= 6);
  const counts = [42.0, 42.05, 42.1, 42.15, 42.19].map((km) => sky(null, km).count);
  assert.ok(counts.some((c) => c > 0), `some teaser: ${counts}`);
  assert.ok(Math.max(...counts) < 400, `a teaser stays small: ${Math.max(...counts)} particles`);
  // each teaser shell is smaller than a show shell
  assert.ok(Math.max(...TEASER_SHELLS.map((s) => s.count)) < Math.min(...SHOW_SHELLS.map((s) => s.count)));
  assert.ok(Math.max(...TEASER_SHELLS.map((s) => s.alt)) < Math.min(...SHOW_SHELLS.map((s) => s.alt)) + 1);
});

test('the teaser follows the km, not a clock: the same km gives the same sky', () => {
  assert.deepEqual(snap(sky(null, 42.12)), snap(sky(null, 42.12)));
  assert.ok(teaserAge(42.1, 0.38, null, TOTAL) > teaserAge(42.05, 0.38, null, TOTAL));
});

test('the show is long enough and lasts about eight to ten seconds of bursts, then it ends', () => {
  assert.ok(SHOW_END_SEC >= 8 && SHOW_END_SEC <= 11, `ends at ${SHOW_END_SEC}`);
  assert.ok(FINISH_HOLD_SEC >= SHOW_END_SEC && FINISH_HOLD_SEC <= SHOW_END_SEC + 2, `the video holds ${FINISH_HOLD_SEC} s`);
  assert.equal(sky(SHOW_END_SEC + 0.1).count, 0, 'the last spark is out');
  assert.ok(!hasEnded(null) && !hasEnded(0) && !hasEnded(SHOW_END_SEC - 0.1) && hasEnded(SHOW_END_SEC + 0.1));
});

test('the sky is busy during the show and never over the particle budget', () => {
  let max = 0;
  const busy = [];
  for (let t = 0; t <= SHOW_END_SEC; t += 0.1) {
    const n = sky(t).count;
    max = Math.max(max, n);
    if (n > 150) busy.push(t);
  }
  assert.ok(max <= MAX_PARTICLES, `${max} particles`);
  assert.ok(max > 800, `the peak is ${max}`);
  assert.ok(busy.length > 0.8 * (SHOW_END_SEC / 0.1) * 0.8, 'the sky is rarely empty');
  // a phone draws at most a couple of thousand points: cheap
  assert.ok(max * PARTICLE_FLOATS * 4 < 100000);
});

test('bursts have several colours, rising trails and falling sparks', () => {
  const colours = new Set();
  for (let t = 0; t <= SHOW_END_SEC; t += 0.25) {
    const p = sky(t);
    for (let i = 0; i < p.count; i += 9) {
      const o = i * PARTICLE_FLOATS;
      colours.add([p.data[o + 4], p.data[o + 5], p.data[o + 6]].map((c) => Math.round(c * 4)).join(','));
    }
  }
  assert.ok(colours.size >= 7, `${colours.size} colours`);
  // rising: the first shell goes up before it bursts
  const first = SHOW_SHELLS[0];
  const heightAt = (t) => {
    const p = sky(t);
    let top = -Infinity;
    for (let i = 0; i < p.count; i++) top = Math.max(top, p.data[i * PARTICLE_FLOATS + 2]);
    return top;
  };
  assert.ok(heightAt(0.3) > 5 && heightAt(0.3) < heightAt(0.8), 'the rocket climbs');
  assert.ok(heightAt(0.8) < first.alt + 1, 'and stops climbing at the burst height');
  // falling: a spark thrown straight up slows, turns and drops below where it started
  const z = (tau) => sparkAt([0, 0, 40], tau, false)[2];
  assert.ok(z(0.5) > z(0.1) && z(1.2) > 0, 'it rises first');
  assert.ok(z(2.5) < z(1.2) && z(3.5) < z(2.5), 'then it falls');
  assert.ok(sparkAt([30, 0, 0], 2, false)[0] < 30 * 2, 'the drag slows it sideways');
  assert.ok(sparkAt([0, 0, 0], 2, true)[2] < sparkAt([0, 0, 0], 2, false)[2], 'willow sparks droop more');
});

test('every particle is finite, inside the sky above the stadium, and its colour and alpha are in range', () => {
  for (let t = 0; t <= SHOW_END_SEC; t += 0.2) {
    const p = sky(t);
    assert.ok(p.count <= MAX_PARTICLES);
    for (let i = 0; i < p.count; i++) {
      const o = i * PARTICLE_FLOATS;
      const [x, y, z, size, r, g, b, a] = Array.from(p.data.subarray(o, o + PARTICLE_FLOATS));
      for (const v of [x, y, z, size, r, g, b, a]) assert.ok(Number.isFinite(v), `t ${t} #${i}`);
      assert.ok(Math.abs(x) < 220 && Math.abs(y) < 220, `t ${t}: (${x}, ${y})`);
      assert.ok(z > -2 && z < 200, `t ${t}: height ${z}`);
      assert.ok(size > 0 && size < 40);
      assert.ok(r >= 0 && r <= 1 && g >= 0 && g <= 1 && b >= 0 && b <= 1 && a > 0 && a <= 1.0001);
    }
  }
});

test('deterministic: the same time gives the same sky, whatever was asked before (seek order does not matter)', () => {
  const a = snap(sky(4.4));
  sky(1.0);
  sky(9.0);
  sky(null, 42.1);
  assert.deepEqual(snap(sky(4.4)), a);
  const order1 = [2.5, 6.1].map((t) => snap(sky(t)));
  const order2 = [6.1, 2.5].map((t) => snap(sky(t))).reverse();
  assert.deepEqual(order1, order2);
});

test('the show can be played again: the same clock from zero gives the same first frame', () => {
  assert.deepEqual(snap(sky(0)), snap(sky(0)));
  assert.deepEqual(snap(sky(0.7)), snap(sky(0.7)));
  assert.ok(sky(0.7).count > 0);
});

test('the scene darkens for the show, lightly before the line and fully during it, and it is daylight again at the end', () => {
  assert.equal(duskAt({ km: 30, finishT: null, totalKm: TOTAL }), 0);
  assert.equal(duskAt({ km: 41.99, finishT: null, totalKm: TOTAL }), 0);
  const before = duskAt({ km: TOTAL, finishT: null, totalKm: TOTAL });
  assert.ok(before > 0.1 && before < DUSK_MAX, `at the line ${before}`);
  assert.ok(Math.abs(duskAt({ km: TOTAL, finishT: 0, totalKm: TOTAL }) - before) < 1e-9, 'no jump at the line');
  assert.ok(Math.abs(duskAt({ km: TOTAL, finishT: 4, totalKm: TOTAL }) - DUSK_MAX) < 1e-9, 'full dusk in the middle of the show');
  assert.ok(duskAt({ km: TOTAL, finishT: FINISH_HOLD_SEC, totalKm: TOTAL }) < 0.05, 'the video ends in daylight');
  assert.equal(duskAt({ km: TOTAL, finishT: SHOW_END_SEC + 2, totalKm: TOTAL }), 0);
  for (let t = 0; t < 1.4; t += 0.1) assert.ok(duskAt({ km: TOTAL, finishT: t + 0.1, totalKm: TOTAL }) >= duskAt({ km: TOTAL, finishT: t, totalKm: TOTAL }) - 1e-12, 'it deepens without a step');
});
