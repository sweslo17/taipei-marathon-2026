import { test } from 'node:test';
import assert from 'node:assert/strict';
import { course, params, contingency } from './helpers.js';
import { buildPieces, gradeAt, sectionAt, segmentAt } from '../src/domain/course.js';

test('segments cover 0 to 42.195 km without gaps', () => {
  let prev = 0;
  for (const s of course.segments) {
    assert.ok(Math.abs(s.fromKm - prev) < 1e-9, `gap at ${prev}`);
    for (const f of ['road', 'headingDeg', 'gradePct', 'notes', 'flags']) assert.ok(f in s, f);
    prev = s.toKm;
  }
  assert.equal(prev, 42.195);
});

test('course has the five sections and the required lists', () => {
  assert.deepEqual(
    course.sections.map((s) => [s.fromKm, s.toKm]),
    [[0, 10], [10, 20.4], [20.4, 26.5], [26.5, 38.6], [38.6, 42.195]]
  );
  assert.equal(course.aidStations.length, 15);
  assert.ok(course.elevation.length > 20);
  assert.ok(course.cutoffs.length >= 6);
  assert.ok(course.bottlenecks.length > 0);
  for (const a of course.aidStations) {
    for (const f of ['km', 'place', 'water', 'sports', 'sponge', 'gel', 'salt', 'food', 'toilet', 'medical']) {
      assert.ok(f in a, `${a.km} ${f}`);
    }
  }
});

test('every param has value, source and confidence', () => {
  for (const group of Object.keys(params).filter((k) => k !== 'confidenceLevels')) {
    for (const [name, p] of Object.entries(params[group])) {
      assert.ok('value' in p && p.source && ['高', '中', '低'].includes(p.confidence), `${group}.${name}`);
    }
  }
});

test('contingency rows have the required fields and include cold rain and watch failure', () => {
  for (const c of contingency.items) {
    for (const f of ['id', 'situation', 'signs', 'action', 'paceChange', 'stopIf', 'confidence']) assert.ok(f in c, `${c.id} ${f}`);
  }
  const ids = contingency.items.map((c) => c.id);
  for (const id of ['cramp-full', 'behind-checkpoint', 'fast-start', 'wall', 'nausea', 'cold-rain', 'watch-failure']) {
    assert.ok(ids.includes(id), id);
  }
});

test('buildPieces cuts the course into 100 m pieces aligned to km marks', () => {
  const pieces = buildPieces(course);
  const total = pieces.reduce((s, p) => s + p.lenKm, 0);
  assert.ok(Math.abs(total - 42.195) < 1e-9);
  assert.equal(pieces.length, 422);
  assert.ok(Math.abs(pieces.at(-1).lenKm - 0.095) < 1e-9);
  for (const p of pieces) {
    assert.ok(p.lenKm <= 0.1 + 1e-9);
    assert.equal(Math.floor(p.fromKm + 1e-9), Math.floor(p.toKm - 1e-9), 'piece crosses a km mark');
  }
});

test('gradeAt, segmentAt and sectionAt look up by km', () => {
  assert.equal(gradeAt(course, 20.5), 4);
  assert.equal(gradeAt(course, 5), 0);
  assert.ok(gradeAt(course, 26.2) < -3);
  assert.equal(segmentAt(course, 22).headingDeg, 59);
  assert.equal(sectionAt(course, 22).id, 'viaduct');
  assert.equal(sectionAt(course, 42.195).id, 'finish');
  assert.equal(sectionAt(course, 0).id, 'city');
});
