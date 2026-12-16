// The config-driven builder: column toggles, widths, the fitter and its limit, readability, and a sweep of
// configurations over wrist sizes and targets (nothing clipped, nothing overlapping).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { course } from './helpers.js';
import { formatTime, formatPace } from '../src/domain/time.js';
import { stretch, goalSecAtKm } from '../src/domain/plan-queries.js';
import { customConfig, ROW_MODES, COLUMN_IDS } from '../src/domain/band-config.js';
import { buildBand, MIN_PT, MAX_PT } from '../src/views/wristband/band-builder.js';
import { checkLayout, FitError } from '../src/views/wristband/layout.js';
import { rowsFor } from '../src/views/wristband/rows.js';
import { readability, fitSummary } from '../src/views/wristband/custom-panel.js';
import { buildLayouts } from '../src/views/wristband/wristband.js';
import { makeCtx, WRISTS, TARGETS, stringsOf, textsOf } from './wristband-helpers.js';

const cfg = (over = {}) => ({ ...customConfig({}), ...over });
const build = (over, ctx = makeCtx(), id = 'custom') => buildBand(ctx, cfg(over), { styleId: id });
const fmt = formatTime;

test('columns: every column is drawn when it is on and left out when it is off', () => {
  const ctx = makeCtx(12450);
  const rows = rowsFor(cfg({ rows: 'key' }), ctx.plan, ctx.fuel, course);
  const all = ['km', 'timeA', 'timeB', 'pace', 'gel', 'note'];
  const withCols = (columns, extra = {}) => build({ rows: 'key', columns, widthMm: 40, ...extra }, ctx);

  const full = withCols(all);
  assert.deepEqual(stringsOf(full, 'time'), rows.map((r) => fmt(r.sec)), 'A times');
  assert.deepEqual(stringsOf(full, 'timeB'), rows.map((r) => fmt(r.secB)), 'B times');
  assert.deepEqual(stringsOf(full, 'pace').filter((s) => /^\d+:\d\d$/.test(s)), rows.map((r) => formatPace(r.paceSec)), 'paces');
  assert.ok(stringsOf(full, 'label').includes('20.4') && stringsOf(full, 'label').includes('環東起'));
  assert.ok(stringsOf(full, 'mark').includes('膠'));

  const without = (id) => withCols(all.filter((c) => c !== id));
  assert.equal(stringsOf(without('timeA'), 'time').length, 0);
  assert.equal(stringsOf(without('timeB'), 'timeB').length, 0);
  assert.equal(stringsOf(without('pace'), 'pace').filter((s) => /^\d+:\d\d$/.test(s)).length, 0);
  assert.equal(stringsOf(without('gel'), 'mark').length, 0);
  assert.ok(!stringsOf(without('note'), 'label').some((s) => ['環東起', '半程', '終點', '檢查', '上坡'].includes(s)));
  assert.ok(!stringsOf(without('km'), 'label').includes('20.4'));
});

test('columns: the time of goal B and the pace are the plan numbers, not a second calculation', () => {
  const ctx = makeCtx(12450);
  const layout = build({ rows: '5k', columns: ['km', 'timeA', 'timeB', 'pace'], widthMm: 40 }, ctx);
  const rows = rowsFor(cfg({ rows: '5k' }), ctx.plan, ctx.fuel, course);
  assert.deepEqual(stringsOf(layout, 'timeB'), rows.map((r) => fmt(goalSecAtKm(ctx.plan, 'B', r.km))));
  assert.equal(stringsOf(layout, 'timeB').at(-1), fmt(ctx.plan.goals.B.targetSec), 'the finish row is the B target');
  const paces = rows.map((r, i) => formatPace(stretch(ctx.plan, i === 0 ? 0 : rows[i - 1].km, r.km).watchPaceSec));
  assert.deepEqual(stringsOf(layout, 'pace').filter((s) => /^\d+:\d\d$/.test(s)), paces);
  // A column that shows two or more values has headings.
  assert.deepEqual(textsOf(layout).filter((t) => t.y < 25 && ['A', 'B', '配速'].includes(t.text)).map((t) => t.text), ['A', 'B', '配速']);
});

test('width: 28 mm and 40 mm', () => {
  assert.equal(build({ widthMm: 28 }).widthMm, 28);
  assert.equal(build({ widthMm: 40 }).widthMm, 40);
});

test('the fitter keeps the largest type: the 40 mm band is never smaller than the 28 mm band, fewer rows are never smaller', () => {
  for (const rows of ROW_MODES.filter((m) => m !== 'list')) {
    const a = build({ rows, widthMm: 28, columns: ['km', 'timeA'] });
    const b = build({ rows, widthMm: 40, columns: ['km', 'timeA'] });
    assert.ok(b.mainPt >= a.mainPt, `${rows}: ${b.mainPt} >= ${a.mainPt}`);
  }
  const five = build({ rows: '5k', columns: ['km', 'timeA'] }).mainPt;
  const every = build({ rows: 'km', columns: ['km', 'timeA'], widthMm: 40 }).mainPt;
  assert.ok(five > every);
  assert.ok(five <= MAX_PT);
  // An extra column cannot make the type bigger.
  assert.ok(build({ rows: '5k', columns: ['km', 'timeA', 'timeB'] }).mainPt <= five);
});

test('the layout reports its main type size: the times are drawn at that size', () => {
  for (const over of [{}, { rows: 'km', widthMm: 40 }, { rows: 'key', columns: ['km', 'timeA', 'timeB', 'pace'], widthMm: 40 }, { rows: 'list', kms: [10, 25], columns: ['km', 'timeA', 'timeB'] }]) {
    const layout = build(over);
    const times = textsOf(layout, 'time');
    assert.ok(times.length > 0);
    assert.ok(times.every((t) => t.pt === layout.mainPt), JSON.stringify(over));
    assert.ok(layout.mainPt >= MIN_PT && layout.mainPt <= MAX_PT);
  }
});

test('fit limit: too many rows and columns for the strip raise a FitError instead of shrinking below the minimum', () => {
  const everything = { rows: 'km', columns: COLUMN_IDS, widthMm: 28 };
  assert.throws(() => build(everything), (e) => e instanceof FitError && e instanceof RangeError && e.reason === 'size');
  assert.throws(() => build({ rows: 'km', columns: ['km', 'timeA', 'timeB', 'pace'], widthMm: 28 }), FitError);
  // The same rows with fewer columns, or on the wide strip, fit at a size that is still at least the minimum.
  assert.ok(build({ rows: 'km', columns: ['km', 'timeA'], widthMm: 28 }).mainPt >= MIN_PT);
  assert.ok(build({ rows: 'km', columns: ['km', 'timeA', 'timeB'], widthMm: 40 }).mainPt >= MIN_PT);
  // A short wrist has less room: the limit comes sooner (every km on a 140 mm wrist cannot keep 7 pt).
  const tight = { rows: 'km', columns: ['km', 'timeA', 'gel'], widthMm: 28 };
  assert.ok(build(tight, makeCtx(12450, 220)).mainPt >= build(tight, makeCtx(12450, 170)).mainPt);
  assert.throws(() => build(tight, makeCtx(12450, 140)), FitError);
});

test('fit limit in the view: the entry has no layout, says "size", and the message suggests fewer rows or columns', () => {
  const ctx = makeCtx(12450);
  const entries = buildLayouts(ctx.plan, ctx.fuel, course, 170, cfg({ rows: 'km', columns: COLUMN_IDS, widthMm: 28 }));
  const custom = entries.find((e) => e.style.id === 'custom');
  assert.equal(custom.layout, null);
  assert.equal(custom.failure.kind, 'size');
  const s = fitSummary(custom);
  assert.equal(s.level, 'fail');
  assert.match(s.text, /放不下/);
  assert.match(s.text, new RegExp(`${MIN_PT} pt`));
  assert.match(s.text, /減少列數或欄位/);
  assert.match(s.text, /寬度改成 40 mm/);
  assert.doesNotMatch(fitSummary({ ...custom, config: { ...custom.config, widthMm: 40 } }).text, /寬度改成/, 'already wide: no advice to widen');
  assert.ok(entries.filter((e) => e.style.id !== 'custom').every((e) => e.layout), 'the presets still draw');
});

test('no rows: gel rows with no planned gel raise an empty FitError with its own message', () => {
  const ctx = makeCtx(12450);
  const none = { ...ctx, fuel: { ...ctx.fuel, gelKm: [] } };
  assert.throws(() => build({ rows: 'gel' }, none), (e) => e instanceof FitError && e.reason === 'empty');
  const entries = buildLayouts(none.plan, none.fuel, course, 170, cfg({ rows: 'gel' }));
  assert.match(fitSummary(entries.find((e) => e.style.id === 'custom')).text, /沒有排吃膠的水站/);
});

test('readability: 14 pt and up is clear, 10 to 14 pt needs a slow look, below 10 pt is hard to read', () => {
  assert.deepEqual([readability(26), readability(14)].map((r) => r.hint), ['跑步時看得清楚', '跑步時看得清楚']);
  assert.deepEqual([readability(13.5), readability(10)].map((r) => r.hint), ['要放慢看', '要放慢看']);
  assert.deepEqual([readability(9.5), readability(7)].map((r) => r.hint), ['跑步時很難讀', '跑步時很難讀']);
  assert.deepEqual([readability(14).level, readability(12).level, readability(9).level], ['good', 'slow', 'hard']);
  const ctx = makeCtx(12450);
  const entry = (over) => buildLayouts(ctx.plan, ctx.fuel, course, 170, cfg(over)).find((e) => e.style.id === 'custom');
  const s = fitSummary(entry({ rows: '5k', columns: ['km', 'timeA'] }));
  assert.equal(s.level, 'good');
  assert.match(s.text, /^字級 \d+(\.\d)? pt：跑步時看得清楚。共 10 列，寬 28 mm。$/);
  assert.equal(fitSummary(entry({ rows: 'km', columns: ['km', 'timeA'], widthMm: 40 })).level, 'hard');
});

test('arrangements: few rows with several values put each value on its own line, many rows use two blocks', () => {
  assert.equal(build({ rows: 'list', kms: [10, 25, 30, 35], columns: ['km', 'timeA', 'timeB', 'pace'] }).form, 'stacked-lines');
  assert.equal(build({ rows: 'key', columns: ['km', 'timeA', 'gel', 'note'] }).form, 'stacked');
  assert.equal(build({ rows: 'km', columns: ['km', 'timeA', 'gel'], widthMm: 40 }).form, 'inline2');
  assert.equal(build({ rows: 'km', columns: ['km', 'timeA', 'gel'], widthMm: 28 }).form, 'inline');
});

test('an unknown wrist or row mode is not hidden by the fitter', () => {
  assert.throws(() => buildBand({ ...makeCtx(), wristMm: 139 }, cfg(), { styleId: 'custom' }), (e) => e instanceof RangeError && !(e instanceof FitError));
  assert.throws(() => build({ rows: 'weekly' }), RangeError);
});

test('sweep: every row set and column set on both widths, wrists 140 to 220 mm, three targets: nothing clipped or overlapping, or a FitError', () => {
  const columnSets = [['km', 'timeA'], ['km', 'timeA', 'gel', 'note'], ['km', 'timeA', 'timeB'], ['timeA'], ['km'], ['km', 'timeA', 'timeB', 'pace', 'gel', 'note'], ['km', 'pace', 'note']];
  let built = 0;
  let refused = 0;
  for (const targetSec of TARGETS) {
    for (const wristMm of [140, 150, 170, 200, 220]) {
      const ctx = makeCtx(targetSec, wristMm);
      for (const rows of ROW_MODES) {
        for (const columns of columnSets) {
          for (const widthMm of [28, 40]) {
            const config = cfg({ rows, kms: rows === 'list' ? [5, 10, 12.5, 21.1, 25, 30, 35, 42.195] : [], columns, widthMm });
            let layout;
            try {
              layout = buildBand(ctx, config, { styleId: 'custom' });
            } catch (e) {
              assert.ok(e instanceof FitError, `${rows} ${columns} ${widthMm}: ${e.message}`);
              refused += 1;
              continue;
            }
            built += 1;
            assert.deepEqual(checkLayout(layout), [], `${rows} ${columns} ${widthMm} wrist ${wristMm}`);
            assert.ok(layout.mainPt >= MIN_PT);
            assert.equal(layout.widthMm, widthMm);
            assert.ok(Math.abs(layout.contentMm - (wristMm - 6)) < 1e-9);
          }
        }
      }
    }
  }
  assert.ok(built > 500 && refused > 0, `${built} built, ${refused} refused`);
});

test('sweep: all wrists 140 to 220 mm for a list with every column', () => {
  for (const wristMm of WRISTS) {
    const layout = buildBand(makeCtx(12450, wristMm), cfg({ rows: 'list', kms: [10, 21.1, 30], columns: COLUMN_IDS, widthMm: 40 }), { styleId: 'custom' });
    assert.deepEqual(checkLayout(layout), [], `wrist ${wristMm}`);
  }
});
