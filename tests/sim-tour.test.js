import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPois, createTour, createTourPlayer, slownessAt, swingAt, swingAmplitude, POI_WEIGHTS } from '../sim/core/tour.js';
import { course, plan, route, placed, cheerData, gelKms } from './sim-fixtures.js';

const pois = buildPois({
  course, points: route.points, gelKms: [...gelKms], landmarks: placed, cheerSpots: cheerData.spots,
  checkpointsKm: plan.goals.A.checkpoints.map((c) => c.km),
});
const TOTAL = course.distanceKm;
const tour = (sec = 240) => createTour(pois, { totalKm: TOTAL, durationSec: sec });

test('video time maps to km: starts at 0, ends at the finish, never goes back', () => {
  const t = tour();
  assert.equal(t.kmAtTime(0), 0);
  assert.ok(Math.abs(t.kmAtTime(240) - TOTAL) < 1e-9);
  let prev = -1;
  for (let s = 0; s <= 240; s += 0.1) {
    const km = t.kmAtTime(s);
    assert.ok(km >= prev, `monotonic at ${s}`);
    prev = km;
  }
  assert.equal(t.kmAtTime(-5), 0);
  assert.equal(t.kmAtTime(999), TOTAL);
});

test('the total time equals the requested duration', () => {
  for (const sec of [20, 180, 240, 300]) {
    const t = tour(sec);
    assert.ok(Math.abs(t.timeAtKm(TOTAL) - sec) < 1e-6, `${sec}`);
    assert.equal(t.timeAtKm(0), 0);
    assert.equal(t.durationSec, sec);
  }
});

test('timeAtKm is the inverse of kmAtTime', () => {
  const t = tour();
  for (let km = 0; km <= TOTAL; km += 0.37) assert.ok(Math.abs(t.kmAtTime(t.timeAtKm(km)) - km) < 0.01, `km ${km}`);
});

test('the camera is slower near points of interest than on a plain stretch', () => {
  const t = tour();
  const plain = Math.max(...Array.from({ length: 200 }, (_, i) => t.speedAt(i * 0.2)));
  for (const p of pois) assert.ok(t.speedAt(p.km) < plain * 0.8, `${p.kind} ${p.label} at ${p.km}`);
  const named = (kind) => pois.filter((p) => p.kind === kind);
  for (const kind of ['start', 'finish', 'turnaround', 'gate', 'roundabout', 'model', 'gel']) assert.ok(named(kind).length > 0, kind);
  assert.ok(t.speedAt(0) < t.speedAt(3) / 3, 'slow at the start');
  assert.ok(t.speedAt(TOTAL) < t.speedAt(36) / 4, 'slow at the finish');
});

test('there is a point of interest for each thing the owner listed', () => {
  const near = (km, tol = 0.15) => pois.some((p) => Math.abs(p.km - km) <= tol);
  assert.ok(near(0) && near(TOTAL), 'start and finish');
  assert.ok(near(1.36), 'roundabout');
  for (const lm of placed.filter((l) => l.hasModel && l.kind !== 'arch')) assert.ok(near(lm.km, 0.01), `landmark ${lm.id}`);
  assert.ok(near(13.8, 0.3), 'bridge');
  assert.ok(near(20.55, 0.3) && near(26.25, 0.3), 'ramps');
  assert.ok(near(23.3, 0.3), 'viaduct top');
  assert.ok(near(26.8, 0.05) && near(37.319, 0.05), 'turnarounds');
  assert.ok(near(28.17, 0.05) && near(38.6, 0.05), 'flood gates');
  for (const km of gelKms) assert.ok(near(km, 0.01), `gel ${km}`);
  for (const c of plan.goals.A.checkpoints) assert.ok(near(c.km, 0.01), `checkpoint ${c.km}`);
  for (const s of cheerData.spots) assert.ok(near((s.fromKm + s.toKm) / 2, 0.01), `cheer ${s.id}`);
  assert.ok(near(TOTAL - 0.5, 0.01), 'final km');
});

test('speed changes smoothly: no jump between neighbouring metres', () => {
  const t = tour();
  let prev = t.speedAt(0);
  for (let km = 0.005; km <= TOTAL; km += 0.005) {
    const v = t.speedAt(km);
    assert.ok(Math.abs(v - prev) / Math.max(v, prev) < 0.12, `speed jump at ${km}: ${prev} -> ${v}`);
    prev = v;
  }
});

test('the tour is fast enough to finish and slow enough to see: bounded speeds for 180 to 300 s', () => {
  for (const sec of [180, 240, 300]) {
    const t = tour(sec);
    const speeds = Array.from({ length: 800 }, (_, i) => t.speedAt((i / 800) * TOTAL) * 1000); // m per video second
    assert.ok(Math.min(...speeds) > 12, `${sec}: slowest ${Math.min(...speeds)} m/s`);
    assert.ok(Math.max(...speeds) < 520, `${sec}: fastest ${Math.max(...speeds)} m/s`);
  }
});

test('slownessAt is 1 far from every point and above 1 near one', () => {
  assert.equal(slownessAt([], 5), 1);
  const one = [{ km: 5, weight: 4, sigmaKm: 0.1 }];
  assert.equal(slownessAt(one, 6), 1);
  assert.equal(slownessAt(one, 5), 5);
});

test('weights are positive; the start and the finish are the strongest slow points', () => {
  for (const [k, v] of Object.entries(POI_WEIGHTS)) assert.ok(v.w > 0 && v.sigmaKm > 0, k);
  assert.ok(POI_WEIGHTS.finish.w >= Math.max(...Object.entries(POI_WEIGHTS).filter(([k]) => k !== 'finish').map(([, v]) => v.w)));
});

test('createTour rejects a bad duration or length', () => {
  assert.throws(() => createTour(pois, { totalKm: TOTAL, durationSec: 0 }), RangeError);
  assert.throws(() => createTour(pois, { totalKm: 0, durationSec: 10 }), RangeError);
});

test('the camera swings toward a landmark on the side where it stands, and only near it', () => {
  const right = placed.find((l) => l.id === 'presidential-office');
  const left = placed.find((l) => l.id === 'grand-hotel');
  assert.ok(swingAt(placed, right.km) > 20, 'right side: clockwise');
  assert.ok(swingAt(placed, left.km) < -20, 'left side: counter-clockwise');
  assert.equal(swingAt(placed, 3.0), 0);
  assert.equal(swingAt(placed.filter((l) => l.kind === 'arch'), 0), 0, 'arches do not swing the camera');
  assert.equal(swingAt([], 5), 0);
});

test('a landmark farther from the road gets a bigger turn, within limits; the 101 behind the start gets a big one', () => {
  const amp = (id) => swingAmplitude(placed.find((l) => l.id === id));
  assert.ok(amp('north-gate') < amp('presidential-office') && amp('presidential-office') < amp('sysm-hall'));
  for (const lm of placed) assert.ok(swingAmplitude(lm) >= 14 && swingAmplitude(lm) <= 150, lm.id);
  assert.ok(amp('taipei-101') > 90, 'the tour opens looking back at the tower');
  assert.ok(swingAt(placed, 0) <= -110, 'the tour opens looking at the tower');
  assert.ok(Math.abs(swingAt(placed, 0.6)) < 40, 'and is turned back to the road by 600 m');
});

test('the swing is smooth along the course and bounded', () => {
  let prev = swingAt(placed, 0);
  for (let km = 0.01; km < TOTAL; km += 0.01) {
    const s = swingAt(placed, km);
    assert.ok(Math.abs(s - prev) < 5.5, `swing jump at ${km}: ${prev} -> ${s}`);
    assert.ok(Math.abs(s) <= 150);
    prev = s;
  }
});

test('the tour player has the plan player interface and follows the tour', () => {
  const t = tour(100);
  const p = createTourPlayer(t);
  assert.equal(p.km, 0);
  assert.equal(p.tick(1), false, 'paused: no movement');
  p.play();
  assert.equal(p.tick(10), true);
  assert.ok(Math.abs(p.km - t.kmAtTime(10)) < 1e-9);
  p.pause();
  p.hold(true);
  assert.equal(p.tick(5), true, 'holding moves while paused');
  p.hold(false);
  p.seekKm(20);
  assert.ok(Math.abs(p.km - 20) < 0.01);
  p.play();
  p.tick(1000);
  assert.ok(p.atEnd && !p.state.playing && Math.abs(p.km - TOTAL) < 1e-9);
  p.play();
  assert.equal(p.state.t, 0, 'play at the end restarts');
});
