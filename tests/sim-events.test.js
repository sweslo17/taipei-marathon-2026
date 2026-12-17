import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEvents, activeEvents } from '../sim/core/events.js';
import { buildStationSpecs } from '../sim/core/aid-signs.js';
import { course, route, fuel } from './sim-fixtures.js';

const events = buildEvents(course, route);
const of = (kind) => events.filter((e) => e.kind === kind);

test('events are sorted by km and cover turnarounds, gates, bottlenecks and climb starts', () => {
  for (let i = 1; i < events.length; i++) assert.ok(events[i].km >= events[i - 1].km);
  assert.deepEqual(of('turnaround').map((e) => e.km), [26.8, 37.319]);
  assert.deepEqual(of('gate').map((e) => e.km), [28.17, 38.6]);
  assert.equal(of('bottleneck').length, course.bottlenecks.length);
  assert.deepEqual(of('climb').map((e) => e.km), [13.6, 20.4, 22.6]);
  assert.deepEqual(of('section').map((e) => e.km), [10, 20.4, 26.5, 38.6], 'the start line is not a section change');
  for (const e of events) assert.ok(e.title && e.text, `title and text at ${e.km}`);
});

test('a descent of 2% or more is called out too (the 26.0 km ramp)', () => {
  assert.deepEqual(of('descent').map((e) => e.km), [26]);
});

test('activeEvents: shown from the point onward for the window, newest first, at most two', () => {
  assert.deepEqual(activeEvents(events, 26.9, { windowKm: 0.3 }).map((e) => e.kind), ['turnaround']);
  assert.equal(activeEvents(events, 27.2, { windowKm: 0.3 }).length, 0, '0.4 km after the turnaround: gone');
  assert.ok(activeEvents(events, 26.79, { windowKm: 0.3 }).some((e) => e.kind === 'turnaround'), 'shown 10 m before (lead)');
  assert.equal(activeEvents(events, 26.7, { windowKm: 0.3 }).filter((e) => e.kind === 'turnaround').length, 0, 'not yet');
  const crowded = activeEvents(events, 20.45, { windowKm: 0.3, limit: 5 });
  assert.ok(crowded.length >= 2, 'section + climb + cutoff at 20.4');
  assert.equal(activeEvents(events, 20.45, { windowKm: 0.3 }).length, 2, 'default limit 2');
});

test('activeEvents: a wider window (fast playback) keeps an event up longer', () => {
  assert.equal(activeEvents(events, 27.2, { windowKm: 0.6 }).length > 0, true);
});

test('an aid station earns a callout with its plan and its contents when the specs are given', () => {
  const withAid = buildEvents(course, route, buildStationSpecs(fuel.stations));
  const aid = withAid.filter((e) => e.kind === 'aid');
  assert.equal(aid.length, 15);
  assert.equal(buildEvents(course, route).some((e) => e.kind === 'aid'), false, 'optional');
  const at20 = aid.find((e) => e.km === 20);
  assert.equal(at20.title, '20 公里水站');
  assert.match(at20.text, /喝水/, 'the plan gel at 20 km goes with water');
  assert.match(at20.text, /食物（香蕉/);
  assert.match(at20.text, /大會能量膠/);
  assert.ok(activeEvents(withAid, 20.05, { windowKm: 0.3 }).some((e) => e.kind === 'aid'), 'it shows just after the runner passes');
  for (let i = 1; i < withAid.length; i++) assert.ok(withAid[i].km >= withAid[i - 1].km);
});
