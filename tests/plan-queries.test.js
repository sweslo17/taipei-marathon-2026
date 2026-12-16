import { test } from 'node:test';
import assert from 'node:assert/strict';
import { course, params, weather } from './helpers.js';
import { buildPlan, timeAtKm } from '../src/domain/pace-model.js';
import { avgWatchPaceSec, stretch, gradeMarks, elevationAt, goalSecAtKm } from '../src/domain/plan-queries.js';

const plan = (targetSec) => buildPlan({ targetSec }, course, params, weather);

test('avgWatchPaceSec is the marker pace divided by the watch factor', () => {
  const p = plan(12450);
  assert.ok(Math.abs(avgWatchPaceSec(p) - p.avgPaceSec / 1.008) < 1e-9);
  assert.ok(avgWatchPaceSec(p) < p.avgPaceSec);
});

test('stretch: pace, watch pace and delta come from the plan profile', () => {
  const p = plan(12450);
  const s = stretch(p, 5, 10);
  assert.equal(s.lengthKm, 5);
  assert.ok(Math.abs(s.startSec - timeAtKm(p, 5)) < 1e-9 && Math.abs(s.endSec - timeAtKm(p, 10)) < 1e-9);
  assert.ok(Math.abs(s.paceSec * 5 - s.secs) < 1e-9);
  assert.ok(Math.abs(s.watchPaceSec - s.paceSec / p.watchFactor) < 1e-9);
  assert.ok(Math.abs(s.deltaVsAvgSec - (s.paceSec - p.avgPaceSec)) < 1e-9);
});

test('stretch: the whole race has the average pace and zero delta, and stretches add up', () => {
  for (const targetSec of [10800, 12450, 16200]) {
    const p = plan(targetSec);
    const all = stretch(p, 0, course.distanceKm);
    assert.ok(Math.abs(all.paceSec - p.avgPaceSec) < 1e-6);
    assert.ok(Math.abs(all.deltaVsAvgSec) < 1e-6);
    const cuts = [0, 5, 10, 20.4, 26.5, 40, course.distanceKm];
    let sum = 0;
    for (let i = 1; i < cuts.length; i++) sum += stretch(p, cuts[i - 1], cuts[i]).secs;
    assert.ok(Math.abs(sum - p.targetSec) < 1e-6);
  }
});

test('stretch: the climb onto the viaduct is slower than the race average pace', () => {
  const p = plan(12450);
  assert.ok(stretch(p, 20.4, 21.0975).deltaVsAvgSec > 5);
});

test('stretch rejects an empty or reversed range', () => {
  const p = plan(12450);
  assert.throws(() => stretch(p, 10, 10), RangeError);
  assert.throws(() => stretch(p, 10, 5), RangeError);
});

test('gradeMarks: the steep ramps of course.grades, with direction, from 2 percent up', () => {
  const marks = gradeMarks(course, 2);
  assert.deepEqual(marks.map((m) => [m.fromKm, m.toKm, m.dir]), [[13.6, 14, 'up'], [20.4, 20.7, 'up'], [22.6, 23.1, 'up'], [26, 26.5, 'down']]);
  assert.ok(marks.every((m) => Math.abs(m.gradePct) >= 2));
  assert.ok(gradeMarks(course, 5).length === 0);
  assert.ok(gradeMarks(course, 0.5).length > marks.length - 1);
});

test('gradeMarks merges touching ranges that go the same way', () => {
  const c = { grades: [{ fromKm: 0, toKm: 1, gradePct: 3 }, { fromKm: 1, toKm: 3, gradePct: 6 }, { fromKm: 3, toKm: 4, gradePct: -3 }, { fromKm: 5, toKm: 6, gradePct: -3 }] };
  const m = gradeMarks(c, 2);
  assert.equal(m.length, 3);
  assert.deepEqual([m[0].fromKm, m[0].toKm, m[0].gradePct], [0, 3, 5]);
});

test('elevationAt interpolates between course points and clamps at the ends', () => {
  assert.equal(elevationAt(course, 0), course.elevation[0].m);
  assert.equal(elevationAt(course, 99), course.elevation.at(-1).m);
  const a = course.elevation[10];
  const b = course.elevation[11];
  assert.ok(Math.abs(elevationAt(course, (a.km + b.km) / 2) - (a.m + b.m) / 2) < 1e-9);
  assert.equal(elevationAt(course, a.km), a.m);
});

test('goalSecAtKm: goal A is the plan profile, B and C scale it like plan.goals, the finish is the goal target', () => {
  const p = plan(12450);
  for (const km of [1, 10, 21.0975, 30, 42.195]) assert.ok(Math.abs(goalSecAtKm(p, 'A', km) - timeAtKm(p, km)) < 1e-9);
  for (const g of ['A', 'B', 'C']) {
    for (const c of p.goals[g].checkpoints) assert.ok(Math.abs(goalSecAtKm(p, g, c.km) - c.cumChipSec) < 1e-6, `${g} ${c.km}`);
    assert.ok(Math.abs(goalSecAtKm(p, g, course.distanceKm) - p.goals[g].targetSec) < 1e-6, `${g} finish`);
  }
  assert.throws(() => goalSecAtKm(p, 'D', 10), RangeError);
});
