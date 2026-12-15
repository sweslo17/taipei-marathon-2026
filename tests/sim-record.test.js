import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameCount, frameKms, kmPerVideoSec, evenSize, RECORD_MODES, tourFrameTimes } from '../sim/core/record-plan.js';
import { chipSecAtKm, kmAtTime } from '../sim/core/playback.js';
import { createArgs } from '../scripts/lib/args.mjs';
import { plan } from './sim-fixtures.js';

const sched = (over = {}) =>
  frameKms({
    frames: 601, fromKm: 0, toKm: 42.195, mode: 'plan',
    chipSecAtKm: (km) => chipSecAtKm(plan, km), kmAtTime: (s) => kmAtTime(plan, s), ...over,
  });

test('frameCount: duration x fps, never below 2', () => {
  assert.equal(frameCount(180, 30), 5400);
  assert.equal(frameCount(20, 30), 600);
  assert.equal(frameCount(0.01, 30), 2);
  assert.throws(() => frameCount(0, 30), RangeError);
  assert.throws(() => frameCount(10, -1), RangeError);
});

test('frameKms plan mode: first and last frame at the range ends, km never goes back', () => {
  const kms = sched();
  assert.equal(kms.length, 601);
  assert.equal(kms[0], 0);
  assert.equal(kms.at(-1), 42.195);
  for (let i = 1; i < kms.length; i++) assert.ok(kms[i] >= kms[i - 1], `frame ${i}`);
});

test('frameKms plan mode: video time is linear in chip time', () => {
  const kms = sched();
  const total = chipSecAtKm(plan, 42.195);
  for (const i of [100, 300, 500]) {
    assert.ok(Math.abs(chipSecAtKm(plan, kms[i]) - (total * i) / 600) < 0.01, `frame ${i}`);
  }
});

test('frameKms distance mode: constant km per frame; a sub-range stays inside the range', () => {
  const kms = sched({ mode: 'distance', frames: 11, fromKm: 10, toKm: 20 });
  kms.forEach((k, i) => assert.ok(Math.abs(k - (10 + i)) < 1e-9));
  const part = sched({ frames: 50, fromKm: 20.4, toKm: 26.5 });
  assert.ok(part.every((k) => k >= 20.4 && k <= 26.5));
});

test('frameKms rejects bad input', () => {
  assert.throws(() => sched({ mode: 'bogus' }), RangeError);
  assert.throws(() => sched({ frames: 1 }), RangeError);
  assert.throws(() => sched({ fromKm: 5, toKm: 5 }), RangeError);
  assert.deepEqual(RECORD_MODES, ['tour', 'plan', 'distance']);
});

test('kmPerVideoSec: speed from the neighbours, 0 for a single frame', () => {
  const kms = [0, 0.1, 0.2, 0.3];
  assert.ok(Math.abs(kmPerVideoSec(kms, 1, 30) - 3) < 1e-9);
  assert.ok(Math.abs(kmPerVideoSec(kms, 0, 30) - 3) < 1e-9);
  assert.equal(kmPerVideoSec([5], 0, 30), 0);
});

test('evenSize rounds down to an even number', () => {
  assert.equal(evenSize(1280), 1280);
  assert.equal(evenSize(721), 720);
  assert.equal(evenSize(1), 2);
});

test('createArgs: options, numbers and flags', () => {
  const a = createArgs(['--duration', '20', '--mobile', '--out', 'x.mp4', '--bad', 'abc']);
  assert.equal(a.number('duration', 180), 20);
  assert.equal(a.number('fps', 30), 30);
  assert.equal(a.get('out', 'y'), 'x.mp4');
  assert.equal(a.get('missing', 'dflt'), 'dflt');
  assert.equal(a.flag('mobile'), true);
  assert.equal(a.get('mobile', 'no'), 'no', 'a flag has no value');
  assert.throws(() => a.number('bad', 1), /needs a number/);
});

test('tourFrameTimes runs from the start of the window to its end in equal steps', () => {
  const t = tourFrameTimes({ frames: 601, fromSec: 0, toSec: 20 });
  assert.equal(t.length, 601);
  assert.equal(t[0], 0);
  assert.equal(t.at(-1), 20);
  for (let i = 1; i < t.length; i++) assert.ok(Math.abs(t[i] - t[i - 1] - 20 / 600) < 1e-9);
  assert.deepEqual(tourFrameTimes({ frames: 3, fromSec: 10, toSec: 14 }), [10, 12, 14]);
});

test('tourFrameTimes rejects a window that is empty or too short', () => {
  assert.throws(() => tourFrameTimes({ frames: 1, fromSec: 0, toSec: 5 }), RangeError);
  assert.throws(() => tourFrameTimes({ frames: 10, fromSec: 5, toSec: 5 }), RangeError);
});

test('the tour mode is not a km schedule: frameKms refuses it', () => {
  assert.throws(() => frameKms({ frames: 10, fromKm: 0, toKm: 1, mode: 'tour', chipSecAtKm: () => 0, kmAtTime: () => 0 }), RangeError);
});
