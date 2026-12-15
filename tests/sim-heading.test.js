import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smoothAngles, buildHeadingTable, headingAt, maxHeadingStep } from '../sim/core/heading.js';
import { angleDiffDeg } from '../sim/core/geo.js';
import { route } from './sim-fixtures.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} ${a} vs ${b}`);

test('smoothAngles: a constant target stays put', () => {
  const out = smoothAngles(new Array(50).fill(123), 0.01, 0.06);
  for (const h of out) near(h, 123, 1e-9);
});

test('smoothAngles: a 90 degree step is approached smoothly, monotonically, without overshoot', () => {
  const targets = [...new Array(20).fill(0), ...new Array(200).fill(90)];
  const out = smoothAngles(targets, 0.01, 0.06);
  let prev = out[19];
  near(prev, 0, 1e-9);
  for (let i = 20; i < out.length; i++) {
    assert.ok(out[i] >= prev - 1e-9 && out[i] <= 90 + 1e-9, `step ${i}`);
    assert.ok(out[i] - prev < 90 * (1 - Math.exp(-0.01 / 0.06)) + 1e-9, 'one step moves at most the filter fraction');
    prev = out[i];
  }
  assert.ok(out[20] < 20, 'does not snap on the first step');
  near(out.at(-1), 90, 0.01);
});

test('smoothAngles: 350 -> 10 crosses north (shortest arc), never via 180', () => {
  const out = smoothAngles([...new Array(5).fill(350), ...new Array(100).fill(10)], 0.01, 0.05);
  for (const h of out) assert.ok(h >= 349.999 || h <= 10.001, `heading ${h}`);
});

test('smoothAngles: a U-turn (180 degrees) swings round over many steps, never jumping', () => {
  const out = smoothAngles([...new Array(10).fill(0), ...new Array(300).fill(180)], 0.01, 0.06);
  let prev = out[9];
  let steps = 0;
  for (let i = 10; i < out.length; i++) {
    const d = Math.abs(angleDiffDeg(prev, out[i]));
    assert.ok(d < 40, `jump of ${d} at ${i}`);
    if (d > 0.5) steps++;
    prev = out[i];
  }
  assert.ok(steps > 20);
  near(Math.abs(angleDiffDeg(out.at(-1), 180)), 0, 0.5);
});

test('smoothAngles with turnScaleDeg: a U-turn swings at a lower peak rate than plain smoothing, and still arrives', () => {
  const targets = [...new Array(10).fill(0), ...new Array(600).fill(180)];
  const peak = (out) => {
    let m = 0;
    for (let i = 1; i < out.length; i++) m = Math.max(m, Math.abs(angleDiffDeg(out[i - 1], out[i])));
    return m;
  };
  const plain = smoothAngles(targets, 0.01, 0.07);
  const adaptive = smoothAngles(targets, 0.01, 0.07, 0, { turnScaleDeg: 60 });
  assert.ok(peak(adaptive) < peak(plain) * 0.5, `${peak(adaptive)} vs ${peak(plain)}`);
  near(Math.abs(angleDiffDeg(adaptive.at(-1), 180)), 0, 0.5);
});

test('headingAt interpolates between table entries and clamps at both ends', () => {
  const table = { stepKm: 0.01, values: Float64Array.from([0, 10, 20]) };
  near(headingAt(table, 0.005), 5, 1e-9);
  near(headingAt(table, 0.015), 15, 1e-9);
  assert.equal(headingAt(table, -1), 0);
  assert.equal(headingAt(table, 5), 20);
  const wrap = { stepKm: 0.01, values: Float64Array.from([350, 10]) };
  near(headingAt(wrap, 0.005), 0, 1e-9);
});

test('heading table of the real route: one entry per 10 m, no step above 12 degrees, start heading west', () => {
  const t = buildHeadingTable(route);
  assert.equal(t.stepKm, 0.01);
  assert.ok(t.values.length >= Math.floor(route.totalKm / 0.01) + 2);
  assert.ok(maxHeadingStep(t) < 12, `max step ${maxHeadingStep(t)}`);
  near(angleDiffDeg(headingAt(t, 0.1), 272), 0, 15, 'west along 仁愛路');
});

test('heading is a pure function of km: seeking gives the same value as before', () => {
  const t1 = buildHeadingTable(route);
  const t2 = buildHeadingTable(route);
  for (const km of [0, 3.3, 14, 26.8, 37.3, 42.195]) assert.equal(headingAt(t1, km), headingAt(t2, km));
});

test('real route: the camera heading turns through the two U-turns in a smooth swing', () => {
  const t = buildHeadingTable(route);
  for (const km of [26.8, 37.319]) {
    const before = headingAt(t, km - 0.15);
    const after = headingAt(t, km + 0.4);
    assert.ok(Math.abs(angleDiffDeg(before, after)) > 100, `turn at ${km}`);
    let prev = headingAt(t, km - 0.15);
    for (let k = km - 0.15; k <= km + 0.4; k += 0.005) {
      const h = headingAt(t, k);
      assert.ok(Math.abs(angleDiffDeg(prev, h)) < 8, `jump at ${k}`);
      prev = h;
    }
  }
});
