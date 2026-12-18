import { test } from 'node:test';
import assert from 'node:assert/strict';
import { course, params, weather, nullWeather, meanPace } from './helpers.js';
import { buildPlan, timeAtKm } from '../src/domain/pace-model.js';

const plan = (inputs, w = weather) => buildPlan(inputs, course, params, w);
const sum = (a) => a.reduce((s, x) => s + x, 0);

function assertCap(p) {
  for (const r of p.km) {
    assert.ok(r.paceSec >= p.avgPaceSec * 0.98 - 0.01, `km ${r.km}: ${r.paceSec} < cap`);
  }
}

test('splits sum to target for 3:10, 3:27:30, 3:45', () => {
  for (const targetSec of [11400, 12450, 13500]) {
    const p = plan({ targetSec });
    assert.ok(Math.abs(sum(p.km.map((r) => r.splitSec)) - targetSec) < 1);
    assert.equal(p.km.length, 43);
    assert.ok(Math.abs(p.km.at(-1).cumChipSec - targetSec) < 1);
    assert.ok(Math.abs(p.km.at(-1).distKm - 0.195) < 1e-9);
    assertCap(p);
  }
});

test('plan has the documented shape', () => {
  const p = plan({ targetSec: 12450 });
  assert.equal(p.targetSec, 12450);
  assert.equal(p.watchFactor, 1.008);
  assert.ok(Math.abs(p.avgPaceSec - 12450 / 42.195) < 1e-9);
  const r = p.km[20];
  for (const f of ['km', 'distKm', 'paceSec', 'watchPaceSec', 'splitSec', 'cumChipSec', 'cumGunSec', 'gradePct', 'headingDeg', 'sectionId', 'flags']) {
    assert.ok(f in r, f);
  }
  assert.ok(Math.abs(r.watchPaceSec - r.paceSec / 1.008) < 1e-9);
  assert.deepEqual(p.fiveK.map((f) => f.km), [5, 10, 15, 20, 21.0975, 25, 30, 35, 40, 42.195]);
  assert.deepEqual(p.sections.map((s) => s.id), course.sections.map((s) => s.id));
  assert.ok(Math.abs(p.halves.firstSec + p.halves.secondSec - 12450) < 1e-6);
  assert.ok(Math.abs(p.goals.B.targetSec - 12450 * 1.02) < 1e-6);
  assert.ok(Math.abs(p.goals.C.targetSec - 12450 * 1.04) < 1e-6);
  assert.deepEqual(p.goals.A.checkpoints.map((c) => c.km), [10, 21.0975, 25, 30, 35]);
  assert.ok(p.goals.B.checkpoints[0].cumChipSec > p.goals.A.checkpoints[0].cumChipSec);
  assert.ok(Array.isArray(p.warnings));
});

test('gun time = chip time + start delay for delays 0 and 600', () => {
  for (const startDelaySec of [0, 600]) {
    const p = plan({ targetSec: 12450, startDelaySec });
    for (const r of p.km) assert.equal(r.cumGunSec - r.cumChipSec, startDelaySec);
    for (const r of p.fiveK) assert.equal(r.cumGunSec - r.cumChipSec, startDelaySec);
    assert.ok(Math.abs(p.km.at(-1).cumChipSec - 12450) < 1);
  }
});

test('no wind, 3:27:30: km 21 (ramp) slower than average, km 27 (descent) faster', () => {
  const p = plan({ targetSec: 12450, windMs: 0, windFromDeg: 0 });
  assert.ok(p.km[20].paceSec > p.avgPaceSec, `km21 ${p.km[20].paceSec}`);
  assert.ok(p.km[26].paceSec < p.avgPaceSec, `km27 ${p.km[26].paceSec}`);
});

test('wind 5 m/s from 45°: km 21-26 is 5-13 s/km slower than average (3:10 and 3:40)', () => {
  for (const targetSec of [11400, 13200]) {
    const p = plan({ targetSec, windMs: 5, windFromDeg: 45 });
    const delta = meanPace(p, 21, 26) - p.avgPaceSec;
    assert.ok(delta >= 5 && delta <= 13, `${targetSec}: ${delta.toFixed(2)}`);
  }
});

test('wind 8 m/s from any direction: total and cap still hold', () => {
  for (const windFromDeg of [0, 90, 180, 270]) {
    const p = plan({ targetSec: 12450, windMs: 8, windFromDeg });
    assert.ok(Math.abs(p.km.at(-1).cumChipSec - 12450) < 1, String(windFromDeg));
    assertCap(p);
  }
});

test('secondHalfSlowPct = 1: halves ratio between 1.005 and 1.03', () => {
  const p = plan({ targetSec: 12450, secondHalfSlowPct: 1 });
  const ratio = p.halves.secondSec / p.halves.firstSec;
  assert.ok(ratio >= 1.005 && ratio <= 1.03, String(ratio));
});

test('tempC = null gives tempEffect null and a normal plan', () => {
  const p = plan({ targetSec: 12450, tempC: null });
  assert.equal(p.tempEffect, null);
  assert.equal(p.km.length, 43);
});

test('weather.json with null fields: plan still builds, tempEffect null', () => {
  const p = plan({ targetSec: 12450 }, nullWeather);
  assert.equal(p.tempEffect, null);
  assert.ok(Math.abs(p.km.at(-1).cumChipSec - 12450) < 1);
});

test('default inputs read temperature from weather.json', () => {
  const p = plan({ targetSec: 12450 });
  assert.ok(p.tempEffect && p.tempEffect.raceTempC > 15 && p.tempEffect.raceTempC < 16.2);
  assert.equal(p.tempEffect.baselineTempC, 15);
});

test('targetSec outside 3:00-5:45 or not a number throws RangeError', () => {
  for (const targetSec of [10799, 20701, NaN, undefined, '12450']) {
    assert.throws(() => plan({ targetSec }), RangeError, String(targetSec));
  }
  assert.throws(() => plan({ targetSec: 12450, secondHalfSlowPct: 5 }), RangeError);
  assert.throws(() => plan({ targetSec: 12450, startDelaySec: -1 }), RangeError);
});

test('prediction: Vickers slower than Riegel when refSec and weeklyKm are given', () => {
  const p = plan({ targetSec: 12450, refSec: 5700, weeklyKm: 60 });
  assert.ok(p.prediction.vickersSec > p.prediction.riegelSec);
  assert.equal(plan({ targetSec: 12450 }).prediction, null);
});

test('timeAtKm interpolates the plan', () => {
  const p = plan({ targetSec: 12450 });
  assert.equal(timeAtKm(p, 0), 0);
  assert.ok(Math.abs(timeAtKm(p, 42.195) - 12450) < 1e-6);
  assert.ok(Math.abs(timeAtKm(p, 10) - p.km[9].cumChipSec) < 1e-6);
  const mid = timeAtKm(p, 10.5);
  assert.ok(mid > p.km[9].cumChipSec && mid < p.km[10].cumChipSec);
});

test('the full target range ends at the finish cutoff (5:45 from the gun)', () => {
  const finish = course.cutoffs.at(-1);
  assert.equal(params.pacing.targetRangeSec.value[1], finish.fromGunSec);
  const plan = buildPlan({ targetSec: finish.fromGunSec, startDelaySec: 0 }, course, params, weather);
  assert.equal(plan.km.at(-1).cumChipSec, finish.fromGunSec);
  assert.throws(() => buildPlan({ targetSec: finish.fromGunSec + 1 }, course, params, weather), RangeError);
});

test('cutoff warnings: none at 4:30, a miss when the start delay pushes 5:45 past the finish cutoff', () => {
  const at = (targetSec, startDelaySec) =>
    buildPlan({ targetSec, startDelaySec }, course, params, weather).warnings.filter((w) => w.includes('關門'));
  assert.deepEqual(at(16200, 60), []);
  const miss = at(20700, 120);
  assert.equal(miss.length, 1);
  assert.match(miss[0], /42\.195 km 關門點（12:15）關門後約 2 分鐘/);
  const tight = at(19800, 600);
  assert.ok(tight.some((w) => /只剩約 \d+ 分鐘/.test(w)), tight.join(' | '));
  assert.ok(tight.some((w) => w.startsWith('退到 C 目標')), tight.join(' | '));
});
