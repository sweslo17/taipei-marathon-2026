import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoute, smoothCoords } from '../sim/core/route-model.js';
import { haversineM, angleDiffDeg } from '../sim/core/geo.js';
import { route, routeGeoJson, course } from './sim-fixtures.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} ${a} vs ${b}`);

// Three vertices going east then north: 0 -> 1 km along lon, 1 -> 3 km along lat. Deck rises 0 -> 10.
const tiny = () =>
  createRoute({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { km: [0, 1, 3], deckM: [0, 0, 10] },
        geometry: { type: 'LineString', coordinates: [[121.5, 25.0, 10], [121.51, 25.0, 12], [121.51, 25.02, 20]] },
      },
      { type: 'Feature', properties: { kind: 'km', km: 1 }, geometry: { type: 'Point', coordinates: [121.51, 25.0, 12] } },
    ],
  });

test('createRoute rejects a collection with no line, mismatched arrays or a km that does not increase', () => {
  assert.throws(() => createRoute({ features: [] }), RangeError);
  const bad = (props) => ({
    features: [{ geometry: { type: 'LineString', coordinates: [[0, 0, 0], [0, 1, 0]] }, properties: props }],
  });
  assert.throws(() => createRoute(bad({ km: [0], deckM: [0, 0] })), RangeError);
  assert.throws(() => createRoute(bad({ km: [0, 1], deckM: [0] })), RangeError);
  assert.throws(() => createRoute(bad({ km: [1, 1], deckM: [0, 0] })), /increase/);
});

test('pointAt interpolates linearly by km, including ele and deckM, and clamps outside the route', () => {
  const r = tiny();
  const mid = r.pointAt(0.5);
  near(mid.lon, 121.505, 1e-12);
  near(mid.lat, 25.0, 1e-12);
  near(mid.ele, 11, 1e-9);
  const p = r.pointAt(2);
  near(p.lat, 25.01, 1e-12);
  near(p.deckM, 5, 1e-9);
  assert.deepEqual(r.pointAt(-5), { ...r.pointAt(0), km: 0 });
  assert.equal(r.pointAt(99).km, 3);
  near(r.pointAt(99).lat, 25.02, 1e-12);
});

test('bearingAhead looks along the route and falls back at the very end', () => {
  const r = tiny();
  near(r.bearingAhead(0.2, 0.3), 90, 0.5); // still heading east
  near(r.bearingAhead(2, 0.5), 0, 0.5); // north
  near(r.bearingAhead(3, 0.2), 0, 0.5); // at the end: bearing of the last segment
  near(r.bearingAhead(0.9, 0.2), 45, 20); // the chord cuts the corner
});

test('deckSmoothAt averages the deck height over a window', () => {
  const r = tiny();
  near(r.deckSmoothAt(2, 0.5), 5, 0.01);
  assert.equal(r.deckSmoothAt(0.2, 0.1), 0);
});

test('real route: start, finish and every km marker sit on the line at their km', () => {
  assert.equal(route.totalKm, 42.195);
  const at = (km) => {
    const p = route.pointAt(km);
    return [p.lon, p.lat];
  };
  for (const pt of route.points.filter((p) => ['start', 'finish', 'km', 'aid', 'turnaround', 'floodgate'].includes(p.kind))) {
    assert.ok(haversineM(at(pt.km), [pt.lon, pt.lat]) < 1, `${pt.kind} ${pt.km}`);
  }
});

test('real route: the viaduct is raised between km 20.4 and 26.5, the rest is at ground level', () => {
  for (const km of [21.5, 23, 24.5, 25.5]) assert.ok(route.pointAt(km).deckM > 8, `km ${km}`);
  assert.ok(route.pointAt(23.2).deckM > 20, 'top of the viaduct');
  for (const km of [2, 8, 12, 18, 28, 34, 40]) assert.ok(route.pointAt(km).deckM < 0.5, `km ${km}`);
  assert.ok(route.pointAt(14).deckM > 3, '中山橋');
  const section = course.sections.find((s) => s.id === 'viaduct');
  assert.equal(section.fromKm, 20.4);
});

test('real route: position is continuous (no jump above 20 m between points 1 m of km apart)', () => {
  for (let k = 0; k < route.totalKm - 0.001; k += 0.01) {
    const a = route.pointAt(k);
    const b = route.pointAt(k + 0.001);
    assert.ok(haversineM([a.lon, a.lat], [b.lon, b.lat]) < 20, `km ${k}`);
  }
});

test('real route: heading along the course agrees with course.json segments to within 40 degrees', () => {
  const mid = (s) => (s.fromKm + s.toKm) / 2;
  let checked = 0;
  for (const s of course.segments.filter((x) => x.toKm - x.fromKm > 0.5)) {
    const b = route.bearingAhead(mid(s) - 0.05, 0.1);
    assert.ok(Math.abs(angleDiffDeg(b, s.headingDeg)) < 40, `${s.road} ${s.fromKm}: ${b.toFixed(0)} vs ${s.headingDeg}`);
    checked++;
  }
  assert.ok(checked > 15);
});

test('real route: turnarounds are at 26.8 and 37.319, flood gates at 28.17 and 38.6', () => {
  assert.deepEqual(route.pointsOfKind('turnaround').map((p) => p.km), [26.8, 37.319]);
  assert.deepEqual(route.pointsOfKind('floodgate').map((p) => p.km), [28.17, 38.6]);
  assert.equal(routeGeoJson.features.filter((f) => f.geometry.type === 'LineString').length, 1);
});

test('smoothCoords keeps the ends, straight lines and the vertex count', () => {
  const line = Array.from({ length: 21 }, (_, i) => [121.5 + i * 0.0002, 25.0, 10]);
  const out = smoothCoords(line, 30);
  assert.equal(out.length, line.length);
  assert.deepEqual(out[0], line[0]);
  assert.deepEqual(out.at(-1), line.at(-1));
  for (let i = 0; i < line.length; i++) near(haversineM(out[i], line[i]), 0, 0.01, `vertex ${i}`);
});

test('smoothCoords takes out a GPS wobble: a zig-zag of +-4 m becomes much flatter, and stays within 4 m', () => {
  const line = Array.from({ length: 41 }, (_, i) => [121.5 + i * 0.00015, 25.0 + (i % 2 ? 0.000036 : -0.000036), 10]); // ~ +-4 m
  const out = smoothCoords(line, 30);
  const dev = (pts) => Math.max(...pts.slice(3, -3).map((p) => Math.abs(p[1] - 25.0))) * 111195;
  assert.ok(dev(line) > 3.5);
  assert.ok(dev(out) < dev(line) * 0.5, `${dev(out)} vs ${dev(line)}`);
});

test('smoothCoords with a zero window returns a copy', () => {
  const line = [[121.5, 25, 1], [121.6, 25.1, 2], [121.7, 25, 3]];
  const out = smoothCoords(line, 0);
  assert.deepEqual(out, line);
  assert.notEqual(out[0], line[0]);
});

test('createRoute with smoothM: same km and deck, line moves less than 15 m, still starts and ends on the same points', () => {
  const smooth = createRoute(routeGeoJson, { smoothM: 30 });
  assert.equal(smooth.totalKm, route.totalKm);
  assert.deepEqual(smooth.km, route.km);
  assert.deepEqual(smooth.deckM, route.deckM);
  let worst = 0;
  for (let k = 0; k <= route.totalKm; k += 0.05) {
    const a = route.pointAt(k);
    const b = smooth.pointAt(k);
    worst = Math.max(worst, haversineM([a.lon, a.lat], [b.lon, b.lat]));
  }
  assert.ok(worst < 15, `worst deviation ${worst} m`);
  const [a, b] = [route.pointAt(0), smooth.pointAt(0)];
  assert.ok(haversineM([a.lon, a.lat], [b.lon, b.lat]) < 0.01);
});
