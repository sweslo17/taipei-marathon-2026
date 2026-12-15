import { test } from 'node:test';
import assert from 'node:assert/strict';
import { course, params, weather } from './helpers.js';
import { buildPlan } from '../src/domain/pace-model.js';
import { buildFuelPlan } from '../src/domain/fuel-model.js';

const fuelFor = (inputs) => {
  const plan = buildPlan(inputs, course, params, weather);
  return { plan, fuel: buildFuelPlan(plan, course, params) };
};
const stationKms = course.aidStations.map((a) => a.km);

test('3:27:30, 55 g/h, 22 g: 9 gels on water stations, last at or before 37.5 km', () => {
  const { fuel } = fuelFor({ targetSec: 12450, carbPerHour: 55, gelCarbG: 22 });
  assert.equal(fuel.gelCount, 9);
  assert.equal(fuel.gelKm.length, 9);
  for (const km of fuel.gelKm) assert.ok(stationKms.includes(km), String(km));
  assert.ok(Math.max(...fuel.gelKm) <= 37.5);
  assert.ok(Math.min(...fuel.gelKm) >= 5);
  assert.equal(new Set(fuel.gelKm).size, 9);
  assert.ok(Math.abs(fuel.carbPerHourActual - (9 * 22) / (12450 / 3600)) < 1e-9);
});

test('stations: gel stations take water, every station has eta and clock time', () => {
  const { plan, fuel } = fuelFor({ targetSec: 12450, startDelaySec: 60 });
  assert.equal(fuel.stations.length, course.aidStations.length);
  for (const s of fuel.stations) {
    assert.ok(['water', 'sports'].includes(s.drink));
    if (s.gel) assert.equal(s.drink, 'water');
    assert.equal(s.gel, fuel.gelKm.includes(s.km));
    assert.ok(s.etaChipSec > 0 && s.etaChipSec < plan.targetSec);
    assert.match(s.clockTime, /^\d\d:\d\d$/);
    assert.ok(s.official && s.official.place);
  }
  // 5 km at about 25 min chip + 60 s delay after 06:30.
  assert.match(fuel.stations[0].clockTime, /^06:5\d$/);
});

test('caffeine needs weight', () => {
  assert.equal(fuelFor({ targetSec: 12450 }).fuel.caffeineMg, null);
  assert.equal(fuelFor({ targetSec: 12450 }).fuel.carbLoadGPerDay, null);
  assert.equal(fuelFor({ targetSec: 12450 }).fuel.breakfastCarbG, null);
  const { fuel } = fuelFor({ targetSec: 12450, weightKg: 68 });
  assert.equal(fuel.caffeineMg.total, 204);
  assert.ok(fuel.caffeineMg.preRace <= fuel.caffeineMg.total);
  assert.deepEqual(fuel.carbLoadGPerDay, [680, 816]);
  assert.deepEqual(fuel.breakfastCarbG, [102, 170]);
});

test('fluid and sodium ranges', () => {
  const { fuel } = fuelFor({ targetSec: 12450 });
  assert.deepEqual(fuel.fluidMlPerHour, [400, 600]);
  assert.deepEqual(fuel.sodiumMgPerHour, [300, 600]);
});

test('gel count above station count is capped with a warning', () => {
  const { fuel } = fuelFor({ targetSec: 16200, carbPerHour: 90, gelCarbG: 20 });
  assert.ok(fuel.gelKm.length <= 14);
  assert.equal(fuel.gelCount, fuel.gelKm.length);
  assert.ok(fuel.warnings.length > 0);
});

test('3:10 gives fewer gels than 4:00', () => {
  const a = fuelFor({ targetSec: 11400 }).fuel.gelCount;
  const b = fuelFor({ targetSec: 14400 }).fuel.gelCount;
  assert.ok(a < b);
});
