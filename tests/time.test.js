import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTime, formatTime, formatPace, formatClock } from '../src/domain/time.js';

test('parseTime parses h:mm:ss and h:mm', () => {
  assert.equal(parseTime('3:27:30'), 12450);
  assert.equal(parseTime(' 3:10:00 '), 11400);
  assert.equal(parseTime('3:45'), 13500);
});

test('parseTime rejects invalid input with RangeError', () => {
  for (const bad of ['abc', '', '   ', '3:60:00', '3:27:75', '-3:00:00', '3::00', null, undefined, NaN, '3:27:30:1']) {
    assert.throws(() => parseTime(bad), RangeError, String(bad));
  }
});

test('formatTime', () => {
  assert.equal(formatTime(12450), '3:27:30');
  assert.equal(formatTime(12449.6), '3:27:30');
  assert.equal(formatTime(59), '0:00:59');
  assert.equal(formatTime(-61), '-0:01:01');
});

test('formatPace', () => {
  assert.equal(formatPace(295.1), '4:55');
  assert.equal(formatPace(299.6), '5:00');
  assert.equal(formatPace(60), '1:00');
});

test('formatClock adds seconds to a start clock', () => {
  assert.equal(formatClock('06:30', 0), '06:30');
  assert.equal(formatClock('06:30', 12450 + 60), '09:58');
});

test('formatters never return NaN text', () => {
  for (const f of [formatTime, formatPace]) {
    assert.throws(() => f(NaN), RangeError);
  }
});
