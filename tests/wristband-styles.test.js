// Contract tests that every wristband style must pass, plus what each style puts on the strip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { course } from './helpers.js';
import { timeAtKm } from '../src/domain/pace-model.js';
import { formatTime, formatPace } from '../src/domain/time.js';
import { stretch, gradeMarks } from '../src/domain/plan-queries.js';
import { STYLES, STYLE_IDS, getStyle, DEFAULT_STYLE_ID } from '../src/views/wristband/styles/index.js';
import { checkLayout, makeLayout, text, fit } from '../src/views/wristband/layout.js';
import { contentLengthMm, MAX_BAND_WIDTH_MM, BAND_WIDTH_MM, ptToMm, textWidthMm } from '../src/views/wristband/geometry.js';
import { keyMarks, kmMarks, withTimes } from '../src/views/wristband/parts.js';
import { TARGETS, WRISTS, KEY_WRISTS, makeCtx, textsOf, stringsOf } from './wristband-helpers.js';

const fmt = formatTime;
const at = (ctx, km) => fmt(timeAtKm(ctx.plan, km));

test('registry: at least four styles with the same shape, unique ids, the first is the default', () => {
  assert.ok(STYLES.length >= 4);
  assert.deepEqual(STYLE_IDS, STYLES.map((s) => s.id), 'style-ids.js lists the registered styles in order');
  assert.equal(new Set(STYLE_IDS).size, STYLES.length);
  assert.equal(DEFAULT_STYLE_ID, STYLES[0].id);
  for (const s of STYLES) {
    for (const k of ['id', 'name', 'description', 'bestFor', 'legend']) assert.ok(typeof s[k] === 'string' && s[k].length > 0, `${s.id}.${k}`);
    assert.equal(typeof s.layout, 'function', `${s.id}.layout`);
    assert.ok(s.widthMm >= BAND_WIDTH_MM && s.widthMm <= MAX_BAND_WIDTH_MM, `${s.id} width ${s.widthMm}`);
    assert.ok(s.declared.minPt > 0 && s.declared.minTimePt >= s.declared.minPt, `${s.id} declared sizes`);
    assert.equal(getStyle(s.id), s);
  }
  assert.equal(getStyle('nope'), undefined);
});

test('the styles are clearly different: different row counts and at least one wide style and one 28 mm style', () => {
  const ctx = makeCtx();
  const counts = STYLES.map((s) => s.layout(ctx).rowCount);
  assert.equal(new Set(counts).size, counts.length, `row counts ${counts}`);
  assert.ok(STYLES.some((s) => s.widthMm === BAND_WIDTH_MM));
  assert.ok(STYLES.some((s) => s.widthMm > BAND_WIDTH_MM), 'a wide style is labelled as such by its width');
});

for (const style of STYLES) {
  test(`${style.id}: nothing clipped or overlapping for every wrist 140-220 mm and targets 3:00, 3:27:30, 4:30`, () => {
    for (const targetSec of TARGETS) {
      for (const wristMm of WRISTS) {
        const layout = style.layout(makeCtx(targetSec, wristMm));
        assert.deepEqual(checkLayout(layout), [], `target ${targetSec} wrist ${wristMm}`);
        assert.equal(layout.styleId, style.id);
        assert.equal(layout.widthMm, style.widthMm);
        assert.ok(Math.abs(layout.contentMm - (wristMm - 6)) < 1e-9, `content = wrist - 6 at ${wristMm}`);
      }
    }
  });

  test(`${style.id}: the declared minimum type sizes hold for every wrist and target`, () => {
    for (const targetSec of TARGETS) {
      for (const wristMm of KEY_WRISTS) {
        const layout = style.layout(makeCtx(targetSec, wristMm));
        assert.ok(layout.minPt >= style.declared.minPt, `minPt ${layout.minPt} < ${style.declared.minPt} (${targetSec}, ${wristMm})`);
        assert.ok(layout.minTimePt >= style.declared.minTimePt, `minTimePt ${layout.minTimePt} < ${style.declared.minTimePt} (${targetSec}, ${wristMm})`);
      }
    }
  });

  test(`${style.id}: every clock time on the strip is a plan time and the finish row shows the target`, () => {
    for (const targetSec of TARGETS) {
      const ctx = makeCtx(targetSec, 170);
      const layout = style.layout(ctx);
      const allowed = new Set([...ctx.plan.km.map((r) => fmt(r.cumChipSec)), ...keyMarks(course).map((m) => at(ctx, m.km))]);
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

// ---- what each style shows ----

test('key-points: 12 rows at the key marks, times from the plan, each gel km shown exactly once', () => {
  for (const targetSec of TARGETS) {
    const ctx = makeCtx(targetSec);
    const layout = getStyle('key-points').layout(ctx);
    const marks = keyMarks(course);
    assert.deepEqual(marks.map((m) => m.km), [5, 10, 15, 20, 20.4, 21.0975, 25, 26.5, 30, 35, 40, 42.195]);
    assert.equal(layout.rowCount, 12);
    assert.deepEqual(stringsOf(layout, 'time'), marks.map((m) => at(ctx, m.km)));
    assert.deepEqual(marks.filter((m) => m.tag).map((m) => m.tag), ['環東起', '半程', '環東終', '終點']);
    const rows = withTimes(marks, ctx.plan, ctx.fuel, course);
    assert.deepEqual(rows.flatMap((r) => r.gelKm).sort((a, b) => a - b), [...ctx.fuel.gelKm].sort((a, b) => a - b));
    assert.equal(stringsOf(layout, 'mark').filter((s) => s === '膠').length, rows.filter((r) => r.gelKm.length).length);
    assert.deepEqual(rows.filter((r) => r.inViaduct).map((r) => r.km), [20.4, 21.0975, 25, 26.5]);
  }
});

test('key-points: the time stays 17-18 pt from a 150 mm wrist up', () => {
  for (const wristMm of [150, 170, 200, 220]) {
    const t = getStyle('key-points').layout(makeCtx(12450, wristMm)).minTimePt;
    assert.ok(t >= 17 && t <= 18, `wrist ${wristMm}: ${t}`);
  }
});

test('every-km: 44 rows in two columns, every km 1-42 plus the half marathon and the finish, 9 pt or larger', () => {
  for (const targetSec of TARGETS) {
    const ctx = makeCtx(targetSec);
    const layout = getStyle('every-km').layout(ctx);
    assert.equal(layout.rowCount, 44);
    const marks = kmMarks(course);
    assert.equal(marks.length, 44);
    assert.deepEqual(stringsOf(layout, 'time'), marks.map((m) => at(ctx, m.km)));
    for (const r of ctx.plan.km.filter((k) => Number.isInteger(k.km))) {
      assert.ok(stringsOf(layout, 'time').includes(fmt(r.cumChipSec)), `km ${r.km} matches the per-km table`);
    }
    assert.ok(layout.minTimePt >= 9);
    const left = textsOf(layout, 'time').slice(0, 22);
    const right = textsOf(layout, 'time').slice(22);
    assert.ok(left.every((t) => t.x < 20) && right.every((t) => t.x >= 20), 'two columns');
    const labels = textsOf(layout, 'label').filter((t) => /^\d+$/.test(t.text) && Number(t.text) % 5 === 0);
    assert.ok(labels.every((t) => t.weight === 900), 'the 5 km rows are heavier');
    const bars = layout.items.filter((i) => i.type === 'rect' && i.fill === '#000' && i.w === 1);
    const rows = withTimes(marks, ctx.plan, ctx.fuel, course);
    assert.equal(bars.length, rows.filter((r) => r.gelKm.length).length, 'one gel bar per row with a gel');
  }
});

test('stretches: ten stretches, the viaduct on its own rows, end times and paces from the plan', () => {
  for (const targetSec of TARGETS) {
    const ctx = makeCtx(targetSec);
    const layout = getStyle('stretches').layout(ctx);
    const bounds = [0, 5, 10, 15, 20.4, 21.0975, 26.5, 30, 35, 40, 42.195];
    assert.equal(layout.rowCount, 10);
    const rows = bounds.slice(1).map((to, i) => stretch(ctx.plan, bounds[i], to));
    assert.deepEqual(stringsOf(layout, 'time'), rows.map((r) => fmt(r.endSec)));
    assert.deepEqual(stringsOf(layout, 'pace').filter((s) => !s.startsWith('牌')), rows.map((r) => formatPace(r.watchPaceSec)));
    assert.deepEqual(stringsOf(layout, 'pace').filter((s) => s.startsWith('牌')), rows.map((r) => `牌 ${formatPace(r.paceSec)}`));
    assert.ok(Math.abs(rows.reduce((s, r) => s + r.secs, 0) - ctx.plan.targetSec) < 1e-6, 'the stretches add up to the target');
    // The viaduct rows are shaded, the rest are not.
    const grey = layout.items.filter((i) => i.type === 'rect' && i.fill === '#d6d6d6');
    assert.equal(grey.length, 2);
  }
});

test('stretches: both the marker pace and the watch pace are on every row, the watch pace is the faster', () => {
  const ctx = makeCtx(12450);
  const layout = getStyle('stretches').layout(ctx);
  const watch = stringsOf(layout, 'pace').filter((s) => !s.startsWith('牌'));
  const marker = stringsOf(layout, 'pace').filter((s) => s.startsWith('牌')).map((s) => s.slice(2));
  assert.equal(watch.length, 10);
  assert.equal(marker.length, 10);
  const sec = (s) => Number(s.split(':')[0]) * 60 + Number(s.split(':')[1]);
  watch.forEach((w, i) => assert.ok(sec(w) <= sec(marker[i]), `${w} <= ${marker[i]}`));
});

test('terrain: anchors every 5 km with the half marathon, deltas and times from the plan, one gel dot per gel', () => {
  for (const targetSec of TARGETS) {
    const ctx = makeCtx(targetSec);
    const layout = getStyle('terrain').layout(ctx);
    const anchors = [5, 10, 15, 21.0975, 25, 30, 35, 40];
    const times = stringsOf(layout, 'time');
    assert.deepEqual(times, [...anchors.map((k) => at(ctx, k)), fmt(ctx.plan.targetSec)]);
    const sign = (x) => { const r = Math.round(x); return r === 0 ? '±0' : `${r > 0 ? '+' : '−'}${Math.abs(r)}`; };
    const stops = [0, ...anchors, course.distanceKm];
    const deltas = stops.slice(1).map((to, i) => `${sign(stretch(ctx.plan, stops[i], to).deltaVsAvgSec)}″`);
    assert.deepEqual(stringsOf(layout, 'pace'), deltas);
    assert.equal(layout.items.filter((i) => i.type === 'circle').length, ctx.fuel.gelKm.length);
    assert.ok(layout.minTimePt >= 11);
  }
});

test('terrain: one aid tick per aid station, one triangle per steep climb or descent, a profile polygon', () => {
  const ctx = makeCtx();
  const layout = getStyle('terrain').layout(ctx);
  const ticks = layout.items.filter((i) => i.type === 'line' && i.x1 < 2 && i.x2 < 2 && i.y1 === i.y2);
  assert.equal(ticks.length, course.aidStations.length);
  const tris = layout.items.filter((i) => i.type === 'poly' && i.points.length === 3);
  assert.equal(tris.length, gradeMarks(course, 2).length);
  assert.equal(layout.items.filter((i) => i.type === 'poly' && i.points.length > 10).length, 1);
  // The rows sit at their km on the same distance axis as the profile ticks.
  const ys = ticks.map((t) => t.y1);
  assert.ok(ys.every((y, i) => i === 0 || y > ys[i - 1]), 'aid ticks run down the strip in km order');
});

test('minimal: five rows (10 km, half marathon, 30 km, 40 km, finish), times 18 pt or larger', () => {
  for (const targetSec of TARGETS) {
    const ctx = makeCtx(targetSec);
    const layout = getStyle('minimal').layout(ctx);
    assert.equal(layout.rowCount, 5);
    assert.deepEqual(stringsOf(layout, 'time'), [10, 21.0975, 30, 40, 42.195].map((k) => at(ctx, k)));
    assert.deepEqual(stringsOf(layout, 'label'), ['10 km', '半程', '30 km', '40 km', '終點']);
    assert.ok(layout.minTimePt >= 18);
  }
});

test('contentLengthMm is the wrist minus 6 mm', () => {
  assert.equal(contentLengthMm(170), 164);
  assert.throws(() => contentLengthMm(139), RangeError);
});
