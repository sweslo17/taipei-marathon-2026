import { test } from 'node:test';
import assert from 'node:assert/strict';
import { params } from './helpers.js';
import { predict } from '../src/domain/predictor.js';

const P = params.prediction;

test('Vickers Model 1 matches the research table (1:35:00, 64 km/week -> 3:30:09)', () => {
  const r = predict({ halfSec: 5700, weeklyKm: 64.3738 }, P);
  assert.ok(Math.abs(r.vickersSec - (3 * 3600 + 30 * 60 + 9)) < 3, String(r.vickersSec));
  // Riegel k=1.06 from the same table: 3:18:04.
  assert.ok(Math.abs(r.riegelSec - (3 * 3600 + 18 * 60 + 4)) < 3, String(r.riegelSec));
});

test('Vickers is slower than Riegel for typical inputs', () => {
  const r = predict({ halfSec: 5880, weeklyKm: 60 }, P);
  assert.ok(r.vickersSec > r.riegelSec);
});

test('predict returns null when an input is missing or invalid', () => {
  assert.equal(predict({ halfSec: 5700 }, P), null);
  assert.equal(predict({ weeklyKm: 60 }, P), null);
  assert.equal(predict({ halfSec: NaN, weeklyKm: 60 }, P), null);
  assert.equal(predict({ halfSec: 5700, weeklyKm: -1 }, P), null);
});
