// Which rows a band has and what each row carries: row sets, numbers from the plan, gels, notes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { course } from './helpers.js';
import { timeAtKm } from '../src/domain/pace-model.js';
import { stretch, goalSecAtKm } from '../src/domain/plan-queries.js';
import { markKms, rowsFor } from '../src/views/wristband/rows.js';
import { customConfig } from '../src/domain/band-config.js';
import { makeCtx, TARGETS } from './wristband-helpers.js';

const cfg = (over) => ({ ...customConfig({}), ...over });
const kmsOf = (config, ctx = makeCtx()) => markKms(config, course, ctx.fuel);
const rowsOf = (config, ctx = makeCtx()) => rowsFor(config, ctx.plan, ctx.fuel, course);

test('rows: every km lists km 1 to 42, the half marathon and the finish (44 rows)', () => {
  const kms = kmsOf(cfg({ rows: 'km' }));
  assert.equal(kms.length, 44);
  assert.deepEqual(kms.filter(Number.isInteger), Array.from({ length: 42 }, (_, i) => i + 1));
  assert.ok(kms.includes(21.0975) && kms.at(-1) === 42.195);
});

test('rows: every 5 km adds the half marathon and the finish (10 rows)', () => {
  assert.deepEqual(kmsOf(cfg({ rows: '5k' })), [5, 10, 15, 20, 21.0975, 25, 30, 35, 40, 42.195]);
});

test('rows: key points are the 12 rows of the key-points band', () => {
  assert.deepEqual(kmsOf(cfg({ rows: 'key' })), [5, 10, 15, 20, 20.4, 21.0975, 25, 26.5, 30, 35, 40, 42.195]);
});

test('rows: only gel aid stations follows the planned gel km of the fuel plan (3:27:30: 5, 10, 12.5, 17.5, 22.5, 25, 30, 32.5, 37.5)', () => {
  const ctx = makeCtx(12450);
  assert.deepEqual(kmsOf(cfg({ rows: 'gel' }), ctx), [5, 10, 12.5, 17.5, 22.5, 25, 30, 32.5, 37.5]);
  for (const targetSec of TARGETS) {
    const c = makeCtx(targetSec);
    assert.deepEqual(kmsOf(cfg({ rows: 'gel' }), c), [...c.fuel.gelKm].sort((a, b) => a - b), `target ${targetSec}`);
  }
  assert.deepEqual(rowsOf(cfg({ rows: 'gel' }), makeCtx(12450)).map((r) => r.gelKm), [[5], [10], [12.5], [17.5], [22.5], [25], [30], [32.5], [37.5]]);
});

test('rows: a free list is sorted and has no repeats; a km next to the half marathon or the finish snaps to it', () => {
  assert.deepEqual(kmsOf(cfg({ rows: 'list', kms: [30, 10, 21.1, 42.195, 42.19] })), [10, 21.0975, 30, 42.195]);
  assert.deepEqual(kmsOf(cfg({ rows: 'list', kms: [0.5, 41.9] })), [0.5, 41.9]);
  const rows = rowsOf(cfg({ rows: 'list', kms: [21.1, 42.195] }));
  assert.deepEqual(rows.map((r) => r.note), ['半程', '終點']);
});

test('every row number comes from the plan: A time, B time, watch pace of the stretch before the row', () => {
  for (const targetSec of TARGETS) {
    const ctx = makeCtx(targetSec);
    for (const rows of ['km', '5k', 'key', 'gel']) {
      const list = rowsOf(cfg({ rows }), ctx);
      list.forEach((r, i) => {
        const prev = i === 0 ? 0 : list[i - 1].km;
        assert.equal(r.sec, timeAtKm(ctx.plan, r.km));
        assert.equal(r.secB, goalSecAtKm(ctx.plan, 'B', r.km));
        assert.equal(r.paceSec, stretch(ctx.plan, prev, r.km).watchPaceSec);
      });
      assert.ok(Math.abs(list.at(-1)?.sec - ctx.plan.targetSec) < 1e-6 || rows === 'gel', `${rows}: the finish row is the target`);
    }
    // B at the plan's checkpoints is the B column of the plan's own goals table.
    const half = rowsOf(cfg({ rows: '5k' }), ctx).find((r) => r.place === '半程');
    const b = ctx.plan.goals.B.checkpoints.find((c) => c.km === 21.0975);
    assert.ok(Math.abs(half.secB - b.cumChipSec) < 1e-6);
  }
});

test('gels: every planned gel shows on exactly one row, whatever the row set', () => {
  for (const targetSec of TARGETS) {
    const ctx = makeCtx(targetSec);
    for (const config of [cfg({ rows: 'km' }), cfg({ rows: '5k' }), cfg({ rows: 'key' }), cfg({ rows: 'gel' }), cfg({ rows: 'list', kms: [12, 30] })]) {
      const shown = rowsOf(config, ctx).flatMap((r) => r.gelKm).sort((a, b) => a - b);
      assert.deepEqual(shown, [...ctx.fuel.gelKm].sort((a, b) => a - b), `${config.rows} at ${targetSec}`);
    }
  }
});

test('rows: the viaduct rows are flagged', () => {
  const rows = rowsOf(cfg({ rows: 'key' }));
  assert.deepEqual(rows.filter((r) => r.inViaduct).map((r) => r.km), [20.4, 21.0975, 25, 26.5]);
});

test('notes: place names, then plan checkpoints (檢查), then an uphill before the row (上坡), one per row', () => {
  const rows = rowsOf(cfg({ rows: 'key' }));
  const note = Object.fromEntries(rows.map((r) => [r.km, r.note]));
  assert.deepEqual(note, { 5: '', 10: '檢查', 15: '上坡', 20: '', 20.4: '環東起', 21.0975: '半程', 25: '檢查', 26.5: '環東終', 30: '檢查', 35: '檢查', 40: '', 42.195: '終點' });
  // 檢查 comes from the plan's own checkpoints.
  const checkKms = makeCtx().plan.goals.A.checkpoints.map((c) => c.km);
  assert.deepEqual(rows.filter((r) => r.note === '檢查').map((r) => r.km), checkKms.filter((k) => k !== 21.0975));
});

test('notes: every km marks the km where the climb starts, 13.6 km to 14 km is the first uphill', () => {
  const rows = rowsOf(cfg({ rows: 'km' }));
  assert.deepEqual(rows.filter((r) => r.note === '上坡').map((r) => r.km), [14, 21, 23]);
});

test("notes: 'place' keeps only the place names (the presets)", () => {
  const rows = rowsOf({ ...cfg({ rows: 'key' }), notes: 'place' });
  assert.deepEqual(rows.filter((r) => r.note).map((r) => r.note), ['環東起', '半程', '環東終', '終點']);
  assert.deepEqual(rows.filter((r) => r.place).map((r) => r.place), ['環東起', '半程', '環東終', '終點']);
});

test('an unknown row mode is rejected', () => {
  assert.throws(() => kmsOf({ rows: 'weekly' }), RangeError);
});
