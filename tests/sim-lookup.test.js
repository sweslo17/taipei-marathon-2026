import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextAidStation, nextGelStation } from '../sim/core/lookup.js';
import { fuel } from './sim-fixtures.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} ${a} vs ${b}`);

const stations = [
  { km: 5, gel: false },
  { km: 20, gel: true },
  { km: 25, gel: false },
];

test('nextAidStation: the nearest station ahead, with the distance and the gel flag', () => {
  const n = nextAidStation(stations, 18.5);
  assert.equal(n.station.km, 20);
  near(n.distKm, 1.5, 1e-12);
  assert.equal(n.gel, true);
  assert.equal(nextAidStation(stations, 0).station.km, 5);
  assert.equal(nextAidStation(stations, 0).gel, false);
});

test('nextAidStation: at a station the next one is returned; after the last there is none', () => {
  assert.equal(nextAidStation(stations, 20).station.km, 25, 'standing at 20 km: next is 25');
  assert.equal(nextAidStation(stations, 19.996).station.km, 25, 'within 5 m counts as here');
  assert.equal(nextAidStation(stations, 19.9).station.km, 20);
  assert.equal(nextAidStation(stations, 25), null);
  assert.equal(nextAidStation([], 3), null);
});

test('nextAidStation does not depend on the order of the list', () => {
  assert.equal(nextAidStation([...stations].reverse(), 6).station.km, 20);
});

test('nextGelStation skips stations without a gel', () => {
  assert.equal(nextGelStation(stations, 0).station.km, 20);
  assert.equal(nextGelStation(stations, 20), null);
});

test('real fuel plan: stations are found in km order and the gel flag comes from the plan', () => {
  let km = 0;
  const seen = [];
  for (;;) {
    const n = nextAidStation(fuel.stations, km);
    if (!n) break;
    seen.push(n.station.km);
    assert.equal(n.gel, fuel.gelKm.includes(n.station.km));
    km = n.station.km;
  }
  assert.deepEqual(seen, fuel.stations.map((s) => s.km).sort((a, b) => a - b));
  assert.ok(seen.length >= 15);
});
