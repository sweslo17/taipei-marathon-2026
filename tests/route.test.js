import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { course } from './helpers.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));
const route = load('route.geojson');
const tail = load('route-tail.json');
const line = route.features.find((f) => f.geometry.type === 'LineString');
const coords = line.geometry.coordinates;
const { km, deckM } = line.properties;
const points = route.features.filter((f) => f.geometry.type === 'Point');

const RAD = Math.PI / 180;
const dist = ([lon1, lat1], [lon2, lat2]) => {
  const h = Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 +
    Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(((lon2 - lon1) * RAD) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(h));
};
const bearing = ([lon1, lat1], [lon2, lat2]) => {
  const y = Math.sin((lon2 - lon1) * RAD) * Math.cos(lat2 * RAD);
  const x = Math.cos(lat1 * RAD) * Math.sin(lat2 * RAD) - Math.sin(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.cos((lon2 - lon1) * RAD);
  return (Math.atan2(y, x) / RAD + 360) % 360;
};
const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const indexAt = (k) => km.findIndex((x) => x >= k);
const posAt = (k) => coords[indexAt(k)];

test('route: one LineString with km, deckM and [lon, lat, ele] per vertex', () => {
  assert.equal(route.type, 'FeatureCollection');
  assert.equal(km.length, coords.length);
  assert.equal(deckM.length, coords.length);
  for (const c of coords) assert.ok(c.length === 3 && c.every(Number.isFinite));
  for (let i = 1; i < km.length; i++) assert.ok(km[i] >= km[i - 1], `km not monotonic at ${i}`);
  assert.equal(line.properties.totalKm, 42.195);
  assert.ok(line.properties.source && line.properties.builtAt);
});

test('route: total 42.195 km by the km array, haversine length within 1.5 %', () => {
  assert.ok(Math.abs(km.at(-1) - 42.195) <= 0.001);
  assert.equal(km[0], 0);
  let m = 0;
  for (let i = 1; i < coords.length; i++) m += dist(coords[i - 1], coords[i]);
  assert.ok(Math.abs(m / 1000 - 42.195) / 42.195 < 0.015, `line ${m / 1000} km`);
});

test('route: no two consecutive vertices more than 100 m apart', () => {
  for (let i = 1; i < coords.length; i++) {
    assert.ok(dist(coords[i - 1], coords[i]) <= 100, `gap at km ${km[i]}`);
  }
});

test('route: anchors 景福門 10.0, 基6 gate 38.6, finish at 臺北田徑場', () => {
  const { jingfu, gate, stadium } = tail.anchors;
  assert.ok(dist(posAt(10.0), jingfu.lonLat) < 150, '景福門');
  assert.ok(dist(posAt(38.6), gate.lonLat) < 150, '基6 gate');
  assert.ok(dist(coords.at(-1), stadium.lonLat) < 200, 'finish');
  // OSM check values: 景福門 ≈ 25.0390, 121.5176; 臺北田徑場 ≈ 25.0496, 121.5518.
  assert.ok(dist(jingfu.lonLat, [121.5176, 25.039]) < 50);
  assert.ok(dist(stadium.lonLat, [121.5518, 25.0496]) < 50);
});

test('route: 26.8 km is the eastern turnaround (heading reverses within ±200 m)', () => {
  const before = bearing(posAt(26.6), posAt(26.8));
  const after = bearing(posAt(26.8), posAt(27.0));
  assert.ok(angleDiff(before, after) > 135, `before ${before} after ${after}`);
  const maxLon = Math.max(...coords.map((c) => c[0]));
  assert.ok(posAt(26.8)[0] > maxLon - 0.005, 'turnaround is in the easternmost part of the course');
});

test('route: headings match course.json on 0-4.5, 14.5-18.7 and 40.2-41.9 km within 25°', () => {
  for (const [from, to] of [[0, 4.5], [14.5, 18.7], [40.2, 41.9]]) {
    for (const s of course.segments) {
      const a = Math.max(from, s.fromKm);
      const b = Math.min(to, s.toKm);
      if (b - a < 0.05) continue;
      const h = bearing(posAt(a), posAt(b));
      assert.ok(angleDiff(h, s.headingDeg) <= 25, `${s.road} ${a}-${b}: route ${h.toFixed(0)}° vs ${s.headingDeg}°`);
    }
  }
});

test('route: elevation shows 中山橋 and the 環東 viaduct, deckM only on structures', () => {
  const ele = (k) => posAt(k)[2];
  const deck = (k) => deckM[indexAt(k)];
  assert.ok(Math.max(ele(13.9), ele(14.0), ele(14.1)) - ele(13.5) >= 6, '中山橋 bump');
  assert.ok(ele(20.75) - ele(20.4) >= 8, '環東 ramp');
  assert.ok(ele(23.3) - ele(26.6) >= 15, 'drop to 經貿一路');
  for (const k of [5, 10, 17, 30, 35, 41]) assert.equal(deck(k), 0, `deck at ${k}`);
  assert.ok(deck(14.0) > 4, '中山橋 deck');
  assert.ok(deck(23.5) >= 20 && deck(23.5) <= 30, `環東 top deck ${deck(23.5)}`);
});

test('route: point features for start, finish, km 1-42, aid stations, turnarounds, gates, sections', () => {
  const kinds = (k) => points.filter((p) => p.properties.kind === k);
  assert.equal(kinds('start').length, 1);
  assert.equal(kinds('finish').length, 1);
  assert.deepEqual(kinds('km').map((p) => p.properties.km), Array.from({ length: 42 }, (_, i) => i + 1));
  assert.deepEqual(kinds('aid').map((p) => p.properties.km), course.aidStations.map((a) => a.km));
  for (const a of kinds('aid')) assert.ok('place' in a.properties && 'gel' in a.properties && 'sponge' in a.properties);
  const turns = kinds('turnaround').map((p) => p.properties.km);
  assert.equal(turns.length, 2);
  assert.ok(turns.includes(26.8) && turns.some((k) => Math.abs(k - 37.3) < 0.2));
  assert.deepEqual(kinds('floodgate').map((p) => p.properties.km), [28.17, 38.6]);
  assert.deepEqual(kinds('section').map((p) => p.properties.id), course.sections.map((s) => s.id));
  for (const p of points) {
    const i = indexAt(p.properties.km);
    const near = Math.min(dist(p.geometry.coordinates, coords[Math.max(0, i - 1)]), dist(p.geometry.coordinates, coords[i]));
    assert.ok(near < 20, `${p.properties.kind} ${p.properties.km} off the line`);
  }
});
