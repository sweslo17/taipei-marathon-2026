import { test } from 'node:test';
import assert from 'node:assert/strict';
import { params, weather, liveWeather, nullWeather } from './helpers.js';
import { raceWindow, windFactor, tempEffect } from '../src/domain/weather-effect.js';

const W = params.wind;
const v = 42195 / 12450;

test('wind below threshold has no effect', () => {
  assert.equal(windFactor({ headingDeg: 60, windMs: 3.9, windFromDeg: 60, speedMs: v }, W), 1);
});

test('wind from the heading direction is a headwind (cost > 1)', () => {
  const head = windFactor({ headingDeg: 60, windMs: 5, windFromDeg: 60, speedMs: v }, W);
  const tail = windFactor({ headingDeg: 240, windMs: 5, windFromDeg: 60, speedMs: v }, W);
  const cross = windFactor({ headingDeg: 150, windMs: 5, windFromDeg: 60, speedMs: v }, W);
  assert.ok(head > 1);
  assert.ok(tail < 1);
  assert.ok(Math.abs(cross - 1) < 1e-9);
  // Tailwind benefit is smaller than headwind cost.
  assert.ok(head - 1 > 1 - tail);
});

test('full 5 m/s headwind is a few percent, not more than the research ceiling', () => {
  const head = windFactor({ headingDeg: 0, windMs: 5, windFromDeg: 0, speedMs: v }, W);
  assert.ok(head > 1.02 && head < 1.14, String(head));
});

test('strong tailwind faster than the runner stays bounded', () => {
  const f = windFactor({ headingDeg: 0, windMs: 8, windFromDeg: 180, speedMs: v }, W);
  assert.ok(f > 0.99 && f < 1, String(f));
});

test('missing wind data gives factor 1', () => {
  assert.equal(windFactor({ headingDeg: 0, windMs: null, windFromDeg: null, speedMs: v }, W), 1);
  assert.equal(windFactor({ headingDeg: 0, windMs: 6, windFromDeg: null, speedMs: v }, W), 1);
});

test('raceWindow averages 06:00 to 10:00 from weather.json', () => {
  const w = raceWindow(weather);
  assert.ok(w.tempC > 15 && w.tempC < 16.2, String(w.tempC));
  assert.ok(w.windMs > 1 && w.windMs < 3, String(w.windMs));
  // Northerly wind: direction near 0/360.
  assert.ok(w.windFromDeg > 340 || w.windFromDeg < 20, String(w.windFromDeg));
});

test('raceWindow tolerates null fields and missing weather', () => {
  assert.deepEqual(raceWindow(nullWeather), { tempC: null, windMs: null, windFromDeg: null });
  assert.deepEqual(raceWindow(undefined), { tempC: null, windMs: null, windFromDeg: null });
});

test('tempEffect: warmer than baseline is slower, equal is zero, null is null', () => {
  const T = params.temperature;
  const warm = tempEffect({ raceTempC: 20, baselineTempC: 15, targetSec: 12450 }, T);
  assert.ok(warm.pct > 0 && warm.sec > 0);
  assert.equal(warm.confidence, '低');
  const same = tempEffect({ raceTempC: 15, baselineTempC: 15, targetSec: 12450 }, T);
  assert.equal(same.pct, 0);
  const cool = tempEffect({ raceTempC: 10, baselineTempC: 15, targetSec: 12450 }, T);
  assert.ok(cool.pct < 0);
  assert.equal(tempEffect({ raceTempC: null, baselineTempC: 15, targetSec: 12450 }, T), null);
});

test('the live data/weather.json has the race window rows that raceWindow needs', () => {
  const w = raceWindow(liveWeather);
  assert.ok(Number.isFinite(w.tempC) && w.tempC > -5 && w.tempC < 40, String(w.tempC));
  assert.ok(Number.isFinite(w.windMs) && w.windMs >= 0, String(w.windMs));
  assert.ok(w.windFromDeg >= 0 && w.windFromDeg < 360, String(w.windFromDeg));
});
