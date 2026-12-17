// The half marathon: race selection, saved inputs for each race, parameter overrides, the half course data,
// the half route geometry and the plan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pickRace, withRace, withoutRace, raceInQuery } from '../src/race.js';
import { loadRaw, saveRaw, loadRace, storageKey } from '../src/persist.js';
import { mergeParams } from '../src/domain/params.js';
import { datasets, dataFor } from '../src/data.js';
import { createInputSchema } from '../src/domain/input-schema.js';
import { buildPlan, timeAtKm, checkMarks } from '../src/domain/pace-model.js';
import { buildFuelPlan } from '../src/domain/fuel-model.js';
import { predict } from '../src/domain/predictor.js';
import { buildHalfRoute, halfKmOf, HALF_KM } from '../scripts/build-half-route.mjs';

const json = (rel) => JSON.parse(readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8'));
const half = dataFor('half');
const full = dataFor('full');

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
};

test('race: the URL wins, then the saved race, then the full marathon', () => {
  assert.equal(pickRace({ search: '?race=half' }), 'half');
  assert.equal(pickRace({ search: '?race=full', storedRace: 'half' }), 'full');
  assert.equal(pickRace({ search: '', storedRace: 'half' }), 'half');
  assert.equal(pickRace({ search: '?race=ultra', storedRace: 'nope' }), 'full');
  // A shared full link (inputs, no race) opens the full marathon, also after the runner last chose the half.
  assert.equal(pickRace({ search: '?t=3%3A00%3A00', storedRace: 'half' }), 'full');
  assert.equal(pickRace({ search: '?race=ultra&t=1', storedRace: 'half' }), 'full');
  assert.equal(raceInQuery('t=3:30:00'), null);
});

test('race: queries carry the half, never the full (old links stay the same)', () => {
  assert.equal(withRace('t=1%3A45%3A00', 'half'), 'race=half&t=1%3A45%3A00');
  assert.equal(withRace('t=3%3A30%3A00', 'full'), 't=3%3A30%3A00');
  assert.equal(withRace('race=half&t=3%3A30%3A00', 'full'), 't=3%3A30%3A00');
  assert.equal(withoutRace('race=half&t=1%3A45%3A00'), 't=1%3A45%3A00');
});

test('persist: each race keeps its own inputs, and the full keeps its old key', () => {
  assert.equal(storageKey('full'), 'taipei-marathon-2026:inputs:v1');
  const storage = memoryStorage();
  const fs = createInputSchema(full.params, full.weather, { course: full.course });
  const hs = createInputSchema(half.params, half.weather, { course: half.course });
  saveRaw(fs, { ...fs.defaults(), targetTime: '3:20:00' }, { storage, race: 'full' });
  saveRaw(hs, { ...hs.defaults(), targetTime: '1:35:00' }, { storage, race: 'half' });
  assert.equal(loadRace(storage), 'half');
  assert.equal(loadRaw(fs, { storage, race: 'full' }).targetTime, '3:20:00');
  assert.equal(loadRaw(hs, { storage, race: 'half' }).targetTime, '1:35:00');
  // A URL with inputs wins over the saved values; the race parameter itself is not an input.
  assert.equal(loadRaw(hs, { search: '?race=half&t=1:50:00', storage, race: 'half' }).targetTime, '1:50:00');
  assert.equal(loadRaw(hs, { search: '?race=half', storage, race: 'half' }).targetTime, '1:35:00');
});

test('persist: the URL of the half page names the race', () => {
  const hs = createInputSchema(half.params, half.weather, { course: half.course });
  let url = '';
  const history = { replaceState: (_s, _t, u) => { url = u; } };
  saveRaw(hs, { ...hs.defaults(), targetTime: '1:35:00' }, { storage: null, history, location: { pathname: '/index.html', hash: '' }, race: 'half' });
  assert.match(url, /^\/index\.html\?race=half&t=1%3A35%3A00$/);
});

test('mergeParams: an override replaces the whole parameter and leaves the rest', () => {
  const base = { pacing: { a: { value: 1, source: 'x' }, b: { value: 2 } }, wind: { c: { value: 3 } } };
  const out = mergeParams(base, { _note: 'ignored', pacing: { a: { value: 9 }, _x: 1 } });
  assert.deepEqual(out.pacing, { a: { value: 9 }, b: { value: 2 } });
  assert.equal(out.wind, base.wind);
  assert.ok(!('_note' in out));
  assert.equal(base.pacing.a.value, 1, 'the base is not changed');
});

test('half data: params keep every shared parameter and take the half overrides', () => {
  assert.equal(half.params.pacing.defaultTargetSec.value, 6000);
  assert.equal(half.params.pacing.watchFactor, full.params.pacing.watchFactor);
  assert.deepEqual(half.params.fueling.gelWindowKm.value, [7.5, 17.5]);
  assert.equal(half.params.prediction.reference.value.vickers, false);
  assert.equal(half.weather, full.weather, 'one forecast for both races');
});

test('half course: segments, grades and sections cover 0 to 21.0975 km without gaps', () => {
  const c = half.course;
  assert.equal(c.distanceKm, HALF_KM);
  assert.equal(c.startClock, '07:00');
  for (const key of ['segments', 'grades', 'sections']) {
    const items = c[key];
    assert.equal(items[0].fromKm, 0, key);
    assert.equal(items.at(-1).toKm, HALF_KM, key);
    for (let i = 1; i < items.length; i++) assert.equal(items[i].fromKm, items[i - 1].toKm, `${key} ${i}`);
  }
  for (const s of c.segments) for (const f of s.flags) assert.ok(c.flagLabels[f], `flag ${f} has a label`);
});

test('half course: the official aid stations, no organizer gels, and the official cutoffs', () => {
  const c = half.course;
  assert.deepEqual(c.aidStations.map((a) => a.km), [5, 7.5, 10, 12.5, 15, 17.5, 20]);
  assert.ok(c.aidStations.every((a) => a.water && a.sports && !a.gel));
  assert.deepEqual(c.cutoffs.map((x) => [x.km, x.clock]), [[7.1, '08:15'], [11.1, '08:49'], [17.9, '09:47'], [HALF_KM, '10:00']]);
  for (const x of c.cutoffs) {
    const [h, m] = x.clock.split(':').map(Number);
    assert.equal(x.fromGunSec, (h * 60 + m - 7 * 60) * 60, `${x.km} km: fromGunSec matches the clock and 07:00`);
  }
});

test('half strategy: one section text for every course section', () => {
  for (const s of half.course.sections) assert.ok(half.strategy.sections[s.id], s.id);
});

test('half route: the build gives a 21.0975 km line through the anchors, from the full line and the OSM pieces', () => {
  const { geojson, shared, summary } = buildHalfRoute({
    full: json('data/route.geojson'),
    tail: json('data/route-tail.json'),
    osm: json('data/half/route-osm.json'),
    course: half.course,
    builtAt: 'test',
  });
  const line = geojson.features[0];
  assert.equal(line.properties.km.at(-1), HALF_KM);
  assert.equal(line.properties.km.length, line.geometry.coordinates.length);
  for (let i = 1; i < line.properties.km.length; i++) assert.ok(line.properties.km[i] > line.properties.km[i - 1]);
  // The anchors land where the measured line puts them, within 250 m.
  for (const a of summary.anchors) assert.ok(Math.abs(a.km - a.measuredKm) < 0.25, `${a.km}: ${a.measuredKm}`);
  // Shared road: the start is the same as the full course, and 景福門 is 10.0 on the full and 7.1 on the half.
  assert.equal(halfKmOf(shared, 3), 3);
  assert.equal(halfKmOf(shared, 10), 7.1);
  assert.equal(halfKmOf(shared, 30), null);
  // 麥帥一橋 is raised, the turnaround is a point feature.
  assert.ok(Math.max(...line.properties.deckM.filter((_, i) => line.properties.km[i] > 18)) > 5);
  assert.equal(geojson.features.filter((f) => f.properties.kind === 'turnaround').length, 1);
  assert.equal(geojson.features.filter((f) => f.properties.kind === 'aid').length, half.course.aidStations.length);
});

test('half route: the committed file matches the build', () => {
  const committed = json('data/half/route.geojson').features[0].properties;
  const { geojson } = buildHalfRoute({ full: json('data/route.geojson'), tail: json('data/route-tail.json'), osm: json('data/half/route-osm.json'), course: half.course });
  assert.deepEqual(committed.km, geojson.features[0].properties.km, 'run node scripts/build-half-route.mjs');
});

test('half plan: the per-km times add up to the target, and the checks use the half distances', () => {
  const schema = createInputSchema(half.params, half.weather, { course: half.course });
  assert.equal(schema.defaults().targetTime, '1:40:00');
  assert.equal(schema.defaults().startDelaySec, '180');
  assert.ok(schema.fields.some((f) => f.key === 'refTime' && f.param === 'ten'));
  assert.ok(!schema.fields.some((f) => f.key === 'weeklyKm'));
  const plan = buildPlan({ targetSec: 6300 }, half.course, half.params, half.weather);
  assert.equal(plan.km.length, 22);
  assert.ok(Math.abs(plan.km.reduce((s, r) => s + r.splitSec, 0) - 6300) < 1);
  assert.deepEqual(plan.fiveK.map((f) => f.km), [5, 10, HALF_KM / 2, 15, 20, HALF_KM]);
  assert.ok(Math.abs(plan.halves.firstSec - timeAtKm(plan, HALF_KM / 2)) < 1e-6);
  assert.deepEqual(plan.goals.A.checkpoints.map((c) => c.km), [5, 10, 15]);
  // The km with the climb of 麥帥一橋 (18~19) is slower than a flat km nearby (17).
  const pace = (k) => plan.km[k - 1].paceSec;
  assert.ok(pace(19) > pace(17) + 3, `km 19 ${pace(19)} vs km 17 ${pace(17)}`);
});

test('half fuel: gels at 7.5 and 15 km, one more only for slow targets, never after 17.5 km', () => {
  const fuel = (t) => buildFuelPlan(buildPlan({ targetSec: t }, half.course, half.params, half.weather), half.course, half.params);
  assert.deepEqual(fuel(6000).gelKm, [7.5, 15]);
  assert.deepEqual(fuel(5400).gelKm, [7.5, 15]);
  const slow = fuel(9900);
  assert.equal(slow.gelKm.length, 3);
  assert.ok(slow.gelKm.every((k) => k <= 17.5));
});

test('checkMarks: 5 km marks, the halfway point and the finish', () => {
  assert.deepEqual(checkMarks(42.195), [5, 10, 15, 20, 21.0975, 25, 30, 35, 40, 42.195]);
  assert.deepEqual(checkMarks(HALF_KM), [5, 10, 10.54875, 15, 20, HALF_KM]);
});

test('predict: the half uses Riegel from a 10 km result, without weekly km', () => {
  const p = predict({ refSec: 45 * 60 }, half.params.prediction, HALF_KM * 1000);
  assert.equal(p.method, 'riegel');
  assert.equal(p.vickersSec, null);
  assert.ok(p.predictedSec > 99 * 60 && p.predictedSec < 101 * 60, String(p.predictedSec));
  assert.equal(predict({ refSec: 5700 }, full.params.prediction), null, 'the full needs weekly km for Vickers');
});

test('datasets: the two races share nothing by mistake', () => {
  assert.notEqual(datasets.full.course, datasets.half.course);
  assert.notEqual(datasets.full.strategy, datasets.half.strategy);
  assert.equal(dataFor('unknown'), datasets.full);
});
