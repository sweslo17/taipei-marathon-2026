import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fadeAt, stepReveal, goneAtM, FADE_START, FADE_END } from '../sim/core/fade.js';

test('an object is whole near the camera, gone before the far plane, and fades smoothly in between', () => {
  const far = 1948;
  assert.equal(fadeAt(0, far), 1);
  assert.equal(fadeAt(far * FADE_START, far), 1);
  assert.equal(fadeAt(far * FADE_END, far), 0);
  assert.equal(fadeAt(far, far), 0, 'nothing is drawn at the far plane: no map there');
  let last = 1;
  for (let d = far * FADE_START; d <= far * FADE_END; d += far / 100) {
    const f = fadeAt(d, far);
    assert.ok(f <= last + 1e-12, 'never brighter farther away');
    last = f;
  }
  assert.ok(fadeAt(far * (FADE_START + FADE_END) / 2, far) > 0.4 && fadeAt(far * (FADE_START + FADE_END) / 2, far) < 0.6);
});

test('the band follows the far plane: a low camera with a far horizon fades later', () => {
  assert.ok(fadeAt(1700, 71813) === 1, 'the low view keeps a far landmark');
  assert.ok(fadeAt(1700, 1948) === 0, 'the chase view drops it: there is no map out there');
});

test('bad input keeps the object visible instead of hiding everything', () => {
  assert.equal(fadeAt(100, 0), 1);
  assert.equal(fadeAt(NaN, 1000), 1);
});

test('gone-at distance in metres: the chase view loses a landmark about 400 m away', () => {
  const m = goneAtM(1948, 0.229);
  assert.ok(m > 350 && m < 420, `${m}`);
});

test('reveal waits for the tiles, then ramps to 1', () => {
  assert.equal(stepReveal(0, 0.5, false), 0);
  assert.ok(Math.abs(stepReveal(0, 0.175, true) - 0.5) < 1e-9);
  assert.equal(stepReveal(0.9, 1, true), 1);
  assert.equal(stepReveal(1, 0.1, true), 1);
});
