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

const RHYTHM = [5, 10, 15, 20, 25, 30, 35];
const near = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;

test('3:27:30 default: 7 gels on the 5 km rhythm, carbs count gels plus sports drink', () => {
  const { fuel } = fuelFor({ targetSec: 12450, gelCarbG: 22 });
  assert.equal(fuel.gelCount, 7);
  assert.deepEqual(fuel.gelKm, RHYTHM);
  assert.deepEqual(fuel.rhythmKm, RHYTHM);
  assert.deepEqual(fuel.fillKm, []);
  const hours = 12450 / 3600;
  assert.equal(fuel.drinkCarbPerStationG, params.fueling.sportsDrinkCarbPerStationG.value);
  assert.ok(near(fuel.carbFromGelsPerHour, (7 * 22) / hours));
  assert.ok(near(fuel.carbFromDrinkPerHour, ((stationKms.length - 7) * fuel.drinkCarbPerStationG) / hours));
  assert.ok(near(fuel.carbPerHourActual, fuel.carbFromGelsPerHour + fuel.carbFromDrinkPerHour));
});

test('3:15, 3:30, 3:45 and 4:00 by default: the pure 5 km rhythm, at or above 50 g/h', () => {
  for (const targetSec of [11700, 12600, 13500, 14400]) {
    const { fuel } = fuelFor({ targetSec });
    assert.deepEqual(fuel.gelKm, RHYTHM, `target ${targetSec}`);
    assert.deepEqual(fuel.fillKm, []);
    assert.ok(fuel.carbPerHourActual >= params.fueling.carbPerHour.range[0], `target ${targetSec}`);
    assert.equal(fuel.carbTargetIsDefault, true);
  }
});

test('4:30 by default: fill gels on 2.5 km stations bring the total to 50 g/h or more', () => {
  const { fuel } = fuelFor({ targetSec: 16200 });
  assert.ok(fuel.fillKm.length > 0);
  for (const km of RHYTHM) assert.ok(fuel.gelKm.includes(km), `rhythm ${km} kept`);
  for (const km of fuel.fillKm) assert.ok(!RHYTHM.includes(km) && Number.isInteger(km / 2.5), `fill ${km}`);
  assert.equal(fuel.gelCount, RHYTHM.length + fuel.fillKm.length);
  assert.ok(fuel.carbPerHourActual >= 50 - 1e-9);
  assert.deepEqual(fuel.warnings, []);
});

test('own target of 60 g/h at 3:30 adds fill gels', () => {
  const { fuel } = fuelFor({ targetSec: 12600, carbPerHour: 60 });
  assert.equal(fuel.carbTargetIsDefault, false);
  assert.equal(fuel.carbTargetPerHour, 60);
  assert.ok(fuel.fillKm.length > 0);
  for (const km of RHYTHM) assert.ok(fuel.gelKm.includes(km));
  assert.ok(fuel.carbPerHourActual >= 60 - 1e-9);
});

test('a bigger gel (30 g) keeps the rhythm and adds nothing', () => {
  const { fuel } = fuelFor({ targetSec: 12600, gelCarbG: 30 });
  assert.deepEqual(fuel.gelKm, RHYTHM);
  assert.ok(near(fuel.carbFromGelsPerHour, (7 * 30) / 3.5));
});

test('every gel is on an aid station, never at 40 km, never after 37.5 km', () => {
  for (const targetSec of [10800, 11700, 12600, 13500, 14400, 15300, 16200]) {
    for (const carbPerHour of [undefined, 55, 60, 75]) {
      const { fuel } = fuelFor({ targetSec, carbPerHour });
      for (const km of fuel.gelKm) assert.ok(stationKms.includes(km), String(km));
      assert.ok(!fuel.gelKm.includes(40));
      assert.ok(Math.max(...fuel.gelKm) <= 37.5 && Math.min(...fuel.gelKm) >= 5);
      assert.equal(new Set(fuel.gelKm).size, fuel.gelKm.length);
      assert.ok(near(fuel.carbPerHourActual, fuel.carbFromGelsPerHour + fuel.carbFromDrinkPerHour));
    }
  }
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

test('a target that even every window station cannot reach is capped with a warning', () => {
  const { fuel } = fuelFor({ targetSec: 16200, carbPerHour: 90, gelCarbG: 20 });
  assert.equal(fuel.gelKm.length, 14);
  assert.equal(fuel.gelCount, fuel.gelKm.length);
  assert.ok(fuel.warnings.length > 0);
});

test('3:10 gives fewer gels than 4:30', () => {
  const a = fuelFor({ targetSec: 11400 }).fuel.gelCount;
  const b = fuelFor({ targetSec: 16200 }).fuel.gelCount;
  assert.ok(a < b);
});
