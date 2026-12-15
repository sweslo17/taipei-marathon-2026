import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normDeg, angleDiffDeg, lerpAngleDeg, haversineM, bearingDeg, destination, localFrame, clamp,
} from '../sim/core/geo.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} ${a} vs ${b}`);

test('normDeg wraps into [0, 360)', () => {
  assert.equal(normDeg(0), 0);
  assert.equal(normDeg(360), 0);
  assert.equal(normDeg(-10), 350);
  assert.equal(normDeg(725), 5);
});

test('angleDiffDeg takes the shorter way round, in [-180, 180)', () => {
  assert.equal(angleDiffDeg(350, 10), 20);
  assert.equal(angleDiffDeg(10, 350), -20);
  assert.equal(angleDiffDeg(90, 90), 0);
  assert.equal(angleDiffDeg(0, 180), -180);
  assert.equal(angleDiffDeg(0, 179), 179);
  assert.equal(angleDiffDeg(720, 10), 10);
});

test('lerpAngleDeg crosses north instead of sweeping the long way', () => {
  near(lerpAngleDeg(350, 10, 0.5), 0, 1e-9);
  near(lerpAngleDeg(10, 350, 0.5), 0, 1e-9);
  near(lerpAngleDeg(0, 90, 0.25), 22.5, 1e-9);
  assert.equal(lerpAngleDeg(40, 40, 0.7), 40);
});

test('haversineM: one degree of latitude is about 111.2 km; symmetric', () => {
  near(haversineM([121, 25], [121, 26]), 111195, 50);
  const a = [121.5, 25.03];
  const b = [121.6, 25.07];
  assert.equal(haversineM(a, b), haversineM(b, a));
  assert.equal(haversineM(a, a), 0);
});

test('bearingDeg: north, east, south, west', () => {
  near(bearingDeg([121, 25], [121, 26]), 0, 1e-6);
  near(bearingDeg([121, 25], [122, 25]), 90, 0.5);
  near(bearingDeg([121, 25], [121, 24]), 180, 1e-6);
  near(bearingDeg([121, 25], [120, 25]), 270, 0.5);
});

test('destination goes the asked distance on the asked bearing', () => {
  const o = [121.55, 25.04];
  for (const b of [0, 45, 90, 200, 315]) {
    const p = destination(o, b, 250);
    near(haversineM(o, p), 250, 0.01, `dist ${b}`);
    near(angleDiffDeg(bearingDeg(o, p), b), 0, 0.01, `bearing ${b}`);
  }
});

test('localFrame: lon/lat <-> metres round trip, and metres match haversine', () => {
  const o = [121.55, 25.04];
  const f = localFrame(o);
  const p = [121.56, 25.05];
  const back = f.toLonLat(f.toXY(p));
  near(back[0], p[0], 1e-12);
  near(back[1], p[1], 1e-12);
  const [x, y] = f.toXY(p);
  near(Math.hypot(x, y), haversineM(o, p), 2);
});

test('clamp', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
  assert.equal(clamp(2, 0, 3), 2);
});
