import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kmAtTime, chipSecAtKm, secPerKmAt, kmPerWallSec, advanceRaceSec, SPEEDS } from '../sim/core/playback.js';
import { createPlayer } from '../sim/core/player.js';
import { timeAtKm } from '../src/domain/pace-model.js';
import { plan, makePlan } from './sim-fixtures.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} ${a} vs ${b}`);

test('chipSecAtKm is the domain timeAtKm: 0 at the start, the target at the finish', () => {
  assert.equal(chipSecAtKm(plan, 0), 0);
  assert.equal(chipSecAtKm(plan, 42.195), plan.targetSec);
  assert.equal(chipSecAtKm(plan, 10), timeAtKm(plan, 10));
  assert.equal(chipSecAtKm(plan, 99), plan.targetSec, 'clamped past the finish');
  assert.equal(chipSecAtKm(plan, -3), 0);
});

test('kmAtTime inverts chipSecAtKm along the whole course', () => {
  for (let km = 0; km <= 42.195; km += 0.137) near(kmAtTime(plan, chipSecAtKm(plan, km)), km, 1e-6, `km ${km}`);
  assert.equal(kmAtTime(plan, 0), 0);
  assert.equal(kmAtTime(plan, -5), 0);
  assert.equal(kmAtTime(plan, plan.targetSec), 42.195);
  assert.equal(kmAtTime(plan, plan.targetSec + 500), 42.195);
});

test('kmAtTime rises strictly with time', () => {
  let prev = -1;
  for (let s = 0; s <= plan.targetSec; s += 97) {
    const km = kmAtTime(plan, s);
    assert.ok(km > prev, `sec ${s}`);
    prev = km;
  }
});

test('the plan drives the pace: the runner is slower on the viaduct climb than on the flat at km 17', () => {
  assert.ok(secPerKmAt(plan, 22.8) > secPerKmAt(plan, 17) + 2, 'climb to the top level');
  assert.ok(kmPerWallSec(plan, 22.8, 60) < kmPerWallSec(plan, 17, 60));
  // Whole km: the km row of the plan equals the 100 m profile average.
  const row = plan.km[16];
  near(secPerKmAt(plan, 16.5), row.paceSec, 1.5);
});

test('speed multiplier: at x60 one wall second covers 60 s of chip time', () => {
  near(kmPerWallSec(plan, 17, 60), 60 / secPerKmAt(plan, 17), 1e-12);
  assert.deepEqual(SPEEDS, [1, 10, 30, 60, 120]);
  assert.equal(advanceRaceSec(plan, 100, 2, 30), 160);
  assert.equal(advanceRaceSec(plan, 100, 2, 1), 102);
  assert.equal(advanceRaceSec(plan, plan.targetSec - 1, 5, 120), plan.targetSec, 'stops at the finish');
  assert.equal(advanceRaceSec(plan, 5, -10, 1), 0, 'never below zero');
});

test('createPlayer: paused until play; tick advances plan time; stops at the finish', () => {
  const p = createPlayer(plan, { speed: 60 });
  assert.equal(p.km, 0);
  assert.equal(p.tick(1), false, 'paused: no movement');
  p.play();
  assert.equal(p.tick(1), true);
  assert.equal(p.state.raceSec, 60);
  near(p.km, kmAtTime(plan, 60), 1e-12);
  p.seekKm(42.0);
  p.tick(10);
  assert.ok(p.atEnd);
  assert.equal(p.state.playing, false, 'playing stops at the finish');
  assert.equal(p.km, 42.195);
  p.play();
  assert.equal(p.state.raceSec, 0, 'play at the finish restarts from the start');
});

test('createPlayer: hold (run mode) advances while held, even paused, and stops on release', () => {
  const p = createPlayer(plan, { speed: 30 });
  p.hold(true);
  assert.equal(p.tick(2), true);
  assert.equal(p.state.raceSec, 60);
  p.hold(false);
  assert.equal(p.tick(2), false);
  assert.equal(p.state.raceSec, 60);
});

test('createPlayer: seekKm, seekSec and setSpeed validate and clamp', () => {
  const p = createPlayer(plan);
  p.seekKm(23);
  near(p.km, 23, 1e-6);
  p.seekKm(100);
  assert.equal(p.km, 42.195);
  p.seekSec(-4);
  assert.equal(p.state.raceSec, 0);
  p.setSpeed(120);
  assert.equal(p.state.speed, 120);
  assert.throws(() => p.setSpeed(0), RangeError);
  assert.throws(() => p.setSpeed(NaN), RangeError);
  assert.throws(() => createPlayer(plan, { speed: -1 }), RangeError);
});

test('another target time changes the mapping (km 21.0975 is later in a slower plan)', () => {
  const slow = makePlan(15000);
  assert.ok(chipSecAtKm(slow, 21.0975) > chipSecAtKm(plan, 21.0975));
  near(chipSecAtKm(slow, 42.195), 15000, 1e-6);
});
