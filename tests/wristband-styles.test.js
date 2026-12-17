// Contract tests that every wristband style must pass, plus what each style puts on the strip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { course } from './helpers.js';
import { timeAtKm } from '../src/domain/pace-model.js';
import { formatTime, formatPace } from '../src/domain/time.js';
import { customConfig } from '../src/domain/band-config.js';
import { STYLES, STYLE_IDS, getStyle, DEFAULT_STYLE_ID, CUSTOM_STYLE_ID } from '../src/views/wristband/styles/index.js';
import { checkLayout, makeLayout, text, fit } from '../src/views/wristband/layout.js';
import { contentLengthMm, MAX_BAND_WIDTH_MM, BAND_WIDTH_MM, ptToMm, textWidthMm } from '../src/views/wristband/geometry.js';
import { markKms, rowsFor } from '../src/views/wristband/rows.js';
import { TARGETS, WRISTS, KEY_WRISTS, makeCtx as baseCtx, textsOf, stringsOf } from './wristband-helpers.js';

// Every style gets the same context; the custom style reads ctx.custom (here its defaults).
const makeCtx = (...args) => ({ ...baseCtx(...args), custom: customConfig({}) });
const PRESETS = STYLES.filter((s) => s.config);

const fmt = formatTime;
const at = (ctx, km) => fmt(timeAtKm(ctx.plan, km));

test('registry: the presets and the custom style, unique ids, the first is the default, removed styles are gone', () => {
  assert.deepEqual(STYLE_IDS, ['key-points', 'every-km', 'minimal', 'custom']);
  assert.deepEqual(STYLE_IDS, STYLES.map((s) => s.id), 'style-ids.js lists the registered styles in order');
  assert.equal(new Set(STYLE_IDS).size, STYLES.length);
  assert.equal(DEFAULT_STYLE_ID, 'key-points');
  assert.equal(CUSTOM_STYLE_ID, 'custom');
  for (const s of STYLES) {
    for (const k of ['id', 'name', 'purpose']) assert.ok(typeof s[k] === 'string' && s[k].length > 0, `${s.id}.${k}`);
    assert.ok(!s.purpose.includes('\n'), `${s.id}: the purpose is one line`);
    assert.equal(typeof s.layout, 'function', `${s.id}.layout`);
    assert.equal(typeof s.configFor, 'function', `${s.id}.configFor`);
    assert.equal(getStyle(s.id), s);
  }
  assert.deepEqual(PRESETS.map((s) => s.id), ['key-points', 'every-km', 'minimal'], 'the custom style has no fixed configuration');
  for (const s of PRESETS) {
    assert.ok(s.config.widthMm >= BAND_WIDTH_MM && s.config.widthMm <= MAX_BAND_WIDTH_MM, `${s.id} width ${s.config.widthMm}`);
    assert.ok(s.declared.minPt > 0 && s.declared.minTimePt >= s.declared.minPt, `${s.id} declared sizes`);
    assert.equal(s.configFor({}), s.config);
  }
  const ctx = makeCtx();
  assert.deepEqual(getStyle('custom').configFor(ctx), ctx.custom);
  for (const gone of ['terrain', 'stretches', 'nope']) assert.equal(getStyle(gone), undefined, gone);
});

test('the presets are clearly different: different row counts, and both a 28 mm and a wide strip', () => {
  const ctx = makeCtx();
  const counts = STYLES.map((s) => s.layout(ctx).rowCount);
  assert.equal(new Set(counts).size, counts.length, `row counts ${counts}`);
  assert.ok(PRESETS.some((s) => s.config.widthMm === BAND_WIDTH_MM));
  assert.ok(PRESETS.some((s) => s.config.widthMm > BAND_WIDTH_MM), 'a wide style is labelled as such by its width');
});

for (const style of STYLES) {
  test(`${style.id}: nothing clipped or overlapping for every wrist 140-220 mm and targets 3:00, 3:27:30, 4:30`, () => {
    for (const targetSec of TARGETS) {
      for (const wristMm of WRISTS) {
        const layout = style.layout(makeCtx(targetSec, wristMm));
        assert.deepEqual(checkLayout(layout), [], `target ${targetSec} wrist ${wristMm}`);
        assert.equal(layout.styleId, style.id);
        assert.equal(layout.widthMm, style.configFor(makeCtx()).widthMm);
        assert.ok(Math.abs(layout.contentMm - (wristMm - 6)) < 1e-9, `content = wrist - 6 at ${wristMm}`);
      }
    }
  });

  if (style.declared) {
    test(`${style.id}: the declared minimum type sizes hold for every wrist and target`, () => {
      for (const targetSec of TARGETS) {
        for (const wristMm of KEY_WRISTS) {
          const layout = style.layout(makeCtx(targetSec, wristMm));
          assert.ok(layout.minPt >= style.declared.minPt, `minPt ${layout.minPt} < ${style.declared.minPt} (${targetSec}, ${wristMm})`);
          assert.ok(layout.minTimePt >= style.declared.minTimePt, `minTimePt ${layout.minTimePt} < ${style.declared.minTimePt} (${targetSec}, ${wristMm})`);
        }
      }
    });
  }

  test(`${style.id}: every clock time on the strip is a plan time and the finish row shows the target`, () => {
    for (const targetSec of TARGETS) {
      const ctx = makeCtx(targetSec, 170);
      const layout = style.layout(ctx);
      const allowed = new Set([...ctx.plan.km.map((r) => fmt(r.cumChipSec)), ...markKms({ rows: 'key' }, course, ctx.fuel).map((km) => at(ctx, km))]);
      for (const t of stringsOf(layout, 'time')) assert.ok(allowed.has(t), `${t} is not a plan time`);
      assert.ok(stringsOf(layout, 'time').includes(fmt(ctx.plan.targetSec)), 'the finish time is on the strip');
      assert.equal(stringsOf(layout, 'head')[0], fmt(ctx.plan.targetSec), 'header target');
      const all = stringsOf(layout).join(' ');
      assert.ok(all.includes(fmt(ctx.plan.goals.B.targetSec)) && all.includes(fmt(ctx.plan.goals.C.targetSec)), 'B and C finish times in the footer');
    }
  });

  test(`${style.id}: the layout does not change with the start delay, and follows the target`, () => {
    const a = style.layout(makeCtx(12450, 170, { startDelaySec: 0 }));
    const b = style.layout(makeCtx(12450, 170, { startDelaySec: 300 }));
    assert.deepEqual(stringsOf(a, 'time'), stringsOf(b, 'time'));
    const fast = stringsOf(style.layout(makeCtx(10800, 170)), 'time');
    const slow = stringsOf(style.layout(makeCtx(16200, 170)), 'time');
    assert.notDeepEqual(fast, slow);
  });

  test(`${style.id}: rejects a wrist outside 140-220 mm`, () => {
    for (const w of [139, 221, NaN]) assert.throws(() => style.layout({ ...makeCtx(12450, 170), wristMm: w }), RangeError);
  });
}

test('checkLayout catches text that is too wide, too tall, outside the strip, or overlapping', () => {
  const make = (...items) => makeLayout({ styleId: 't', widthMm: 28, contentMm: 100, items });
  const cell = { x: 1, y: 1, w: 10, h: 5, pt: 12, text: '0:00:00' };
  assert.deepEqual(checkLayout(make(text({ ...cell, w: 20 }))), []);
  assert.match(checkLayout(make(text({ ...cell, w: 2 })))[0], /too wide/);
  assert.match(checkLayout(make(text({ ...cell, h: 1, w: 20 })))[0], /too tall/);
  assert.match(checkLayout(make(text({ ...cell, x: 20, w: 20 })))[0], /outside/);
  assert.match(checkLayout(make(text({ ...cell, w: 20 }), text({ ...cell, x: 3, w: 20, text: '1:11:11' })))[0], /overlap/);
  assert.throws(() => fit([{}], () => make(text({ ...cell, w: 2 }))), RangeError);
  assert.match(checkLayout(makeLayout({ styleId: 't', widthMm: 41, contentMm: 100, items: [] }))[0], /strip width/);
});

test('text width estimate is never narrower than Chrome measured (digits 0.65-0.675 em, CJK 1 em)', () => {
  const pt = 10;
  assert.ok(textWidthMm('0123456789', pt) >= 10 * 0.675 * ptToMm(pt));
  assert.ok(textWidthMm('半程', pt) >= 2 * ptToMm(pt));
  assert.ok(textWidthMm('0:00:00', pt) >= (5 * 0.675 + 2 * 0.25) * ptToMm(pt));
});

// ---- what each preset shows ----

const rowsOfPreset = (id, ctx) => rowsFor(getStyle(id).config, ctx.plan, ctx.fuel, course);

test('key-points: 12 rows at the key marks, times from the plan, each gel km shown exactly once', () => {
  for (const targetSec of TARGETS) {
    const ctx = makeCtx(targetSec);
    const layout = getStyle('key-points').layout(ctx);
    const rows = rowsOfPreset('key-points', ctx);
    assert.deepEqual(rows.map((r) => r.km), [5, 10, 15, 20, 20.4, 21.0975, 25, 26.5, 30, 35, 40, 42.195]);
    assert.equal(layout.rowCount, 12);
    assert.equal(layout.form, 'stacked');
    assert.deepEqual(stringsOf(layout, 'time'), rows.map((r) => at(ctx, r.km)));
    assert.deepEqual(rows.filter((r) => r.place).map((r) => r.place), ['環東起', '半程', '環東終', '終點']);
    assert.deepEqual(stringsOf(layout, 'label').filter((s) => ['環東起', '半程', '環東終', '終點', '檢查', '上坡'].includes(s)), ['環東起', '半程', '環東終', '終點'], 'place names only: no checkpoint or uphill notes on this preset');
    assert.deepEqual(rows.flatMap((r) => r.gelKm).sort((a, b) => a - b), [...ctx.fuel.gelKm].sort((a, b) => a - b));
    assert.equal(stringsOf(layout, 'mark').filter((s) => s === '膠').length, rows.filter((r) => r.gelKm.length).length);
    assert.deepEqual(rows.filter((r) => r.inViaduct).map((r) => r.km), [20.4, 21.0975, 25, 26.5]);
  }
});

test('key-points: the gel rows of 3:27:30 carry the planned gel km (5, 10, 15, 20, 25, 30, 35)', () => {
  const ctx = makeCtx(12450);
  const layout = getStyle('key-points').layout(ctx);
  const gelKm = rowsOfPreset('key-points', ctx).flatMap((r) => r.gelKm);
  assert.deepEqual(gelKm, [5, 10, 15, 20, 25, 30, 35]);
  assert.ok(!stringsOf(layout, 'label').some((t) => t.includes('·')), 'the 5 km rhythm puts one gel on each row');
  const slow = getStyle('key-points').layout(makeCtx(16200));
  assert.ok(stringsOf(slow, 'label').includes('5·7.5'), 'two gels on one row (4:30 fill gel) are listed together');
});

test('key-points: the time stays 17-18 pt from a 150 mm wrist up', () => {
  for (const wristMm of [150, 170, 200, 220]) {
    const t = getStyle('key-points').layout(makeCtx(12450, wristMm)).minTimePt;
    assert.ok(t >= 17 && t <= 18, `wrist ${wristMm}: ${t}`);
  }
});

test('every-km: 44 rows in two blocks, every km 1-42 plus the half marathon and the finish, 9 pt or larger', () => {
  for (const targetSec of TARGETS) {
    const ctx = makeCtx(targetSec);
    const layout = getStyle('every-km').layout(ctx);
    assert.equal(layout.rowCount, 44);
    assert.equal(layout.form, 'inline2');
    const rows = rowsOfPreset('every-km', ctx);
    assert.equal(rows.length, 44);
    assert.deepEqual(stringsOf(layout, 'time'), rows.map((r) => at(ctx, r.km)));
    for (const r of ctx.plan.km.filter((k) => Number.isInteger(k.km))) {
      assert.ok(stringsOf(layout, 'time').includes(fmt(r.cumChipSec)), `km ${r.km} matches the per-km table`);
    }
    assert.ok(layout.minTimePt >= 9);
    const left = textsOf(layout, 'time').slice(0, 22);
    const right = textsOf(layout, 'time').slice(22);
    assert.ok(left.every((t) => t.x < 20) && right.every((t) => t.x >= 20), 'two blocks');
    const labels = textsOf(layout, 'label').filter((t) => /^\d+$/.test(t.text) && Number(t.text) % 5 === 0);
    assert.ok(labels.length > 0 && labels.every((t) => t.weight === 900), 'the 5 km rows are heavier');
    const bars = layout.items.filter((i) => i.type === 'rect' && i.fill === '#000' && i.w === 1);
    assert.equal(bars.length, rows.filter((r) => r.gelKm.length).length, 'one gel bar per row with a gel');
    assert.deepEqual(stringsOf(layout, 'label').filter((s) => s === '半' || s === '終'), ['半', '終'], 'the half marathon and the finish are one character');
  }
});

test('minimal: five rows (10 km, half marathon, 30 km, 40 km, finish), times 18 pt or larger', () => {
  for (const targetSec of TARGETS) {
    const ctx = makeCtx(targetSec);
    const layout = getStyle('minimal').layout(ctx);
    assert.equal(layout.rowCount, 5);
    assert.deepEqual(stringsOf(layout, 'time'), [10, 21.0975, 30, 40, 42.195].map((k) => at(ctx, k)));
    assert.deepEqual(stringsOf(layout, 'label').filter((s) => s !== '半程' && s !== '終點'), ['10', '21.1', '30', '40', '42.195']);
    assert.deepEqual(stringsOf(layout, 'label').filter((s) => s === '半程' || s === '終點'), ['半程', '終點']);
    assert.ok(layout.minTimePt >= 18);
  }
});

test('custom: the default configuration is every 5 km with km, A time and gel marks on 28 mm', () => {
  const ctx = makeCtx(12450);
  const layout = getStyle('custom').layout(ctx);
  assert.equal(layout.widthMm, 28);
  assert.equal(layout.rowCount, 10);
  assert.deepEqual(stringsOf(layout, 'time'), [5, 10, 15, 20, 21.0975, 25, 30, 35, 40, 42.195].map((k) => at(ctx, k)));
  assert.equal(stringsOf(layout, 'timeB').length, 0);
});

test('custom and a preset are the same builder: the key-points configuration run as custom draws the same strip', () => {
  const ctx = makeCtx(12450);
  const asCustom = getStyle('custom').layout({ ...ctx, custom: getStyle('key-points').config });
  const preset = getStyle('key-points').layout(ctx);
  assert.deepEqual({ ...asCustom, styleId: 'key-points' }, { ...preset, step: asCustom.step });
});

test('contentLengthMm is the wrist minus 6 mm', () => {
  assert.equal(contentLengthMm(170), 164);
  assert.throws(() => contentLengthMm(139), RangeError);
});
