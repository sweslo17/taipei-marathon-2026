import { test } from 'node:test';
import assert from 'node:assert/strict';
import { course, params, weather, nullWeather } from './helpers.js';
import { createInputSchema } from '../src/domain/input-schema.js';
import { buildPlan } from '../src/domain/pace-model.js';
import { loadRaw, saveRaw } from '../src/persist.js';

const schema = createInputSchema(params, weather);
const raw = (over = {}) => ({ ...schema.defaults(), ...over });

test('defaults parse to the documented default plan inputs', () => {
  const { inputs, errors } = schema.parse(schema.defaults());
  assert.deepEqual(errors, {});
  assert.equal(inputs.targetSec, 12450);
  assert.equal(inputs.startDelaySec, 60);
  assert.equal(inputs.secondHalfSlowPct, 1);
  assert.equal(inputs.baselineTempC, 15);
  assert.equal(inputs.carbPerHour, 55);
  assert.equal(inputs.gelCarbG, 22);
  // Untouched forecast fields are left out so buildPlan uses the full-precision forecast.
  assert.ok(!('tempC' in inputs) && !('windMs' in inputs) && !('windFromDeg' in inputs));
  assert.ok(!('weightKg' in inputs) && !('halfSec' in inputs) && !('weeklyKm' in inputs));
});

test('wrist size: default 170 mm, a view setting that never reaches the plan inputs', () => {
  assert.equal(schema.defaults().wristMm, '170');
  const { inputs, view, errors } = schema.parse(schema.defaults());
  assert.deepEqual(errors, {});
  assert.deepEqual(view, { wristMm: 170 });
  assert.ok(!('wristMm' in inputs), 'buildPlan inputs stay free of view settings');
  assert.equal(schema.parse(raw({ wristMm: '200' })).view.wristMm, 200);
  // The plan is identical whatever the wrist size.
  const a = buildPlan(schema.parse(raw({ wristMm: '140' })).inputs, course, params, weather);
  const b = buildPlan(schema.parse(raw({ wristMm: '220' })).inputs, course, params, weather);
  assert.deepEqual(a, b);
});

test('wrist size accepts 140 to 220 whole millimetres and rejects everything else', () => {
  for (const ok of ['140', '220', ' 175 ']) assert.deepEqual(schema.parse(raw({ wristMm: ok })).errors, {}, ok);
  for (const bad of ['139', '221', '170.5', 'abc', '', '-170']) {
    const { inputs, view, errors } = schema.parse(raw({ wristMm: bad }));
    assert.ok(errors.wristMm, `wrist=${bad}`);
    assert.equal(inputs, null);
    assert.equal(view, null);
  }
  assert.match(schema.parse(raw({ wristMm: '139' })).errors.wristMm, /140.*220/);
});

test('forecast fields are prefilled from the race window', () => {
  const d = schema.defaults();
  assert.equal(d.tempC, '15.5');
  assert.equal(d.windMs, '1.9');
  assert.equal(d.windFromDeg, '3');
});

test('invalid target time: blank, text, below 3:00, above 4:30 give an error and no inputs', () => {
  for (const bad of ['', '   ', 'abc', '2:30:00', '2:59:59', '4:30:01', '3:70:00', '3:27:75']) {
    const { inputs, errors } = schema.parse(raw({ targetTime: bad }));
    assert.equal(inputs, null, bad);
    assert.ok(errors.targetTime, `error for "${bad}"`);
    assert.doesNotMatch(errors.targetTime, /NaN|undefined/);
  }
});

test('range edges 3:00:00 and 4:30:00 are accepted and build a plan', () => {
  for (const t of ['3:00:00', '4:30:00', '3:10', ' 3:45:00 ']) {
    const { inputs, errors } = schema.parse(raw({ targetTime: t }));
    assert.deepEqual(errors, {}, t);
    assert.ok(buildPlan(inputs, course, params, weather).km.length === 43);
  }
});

test('number fields reject text and out-of-range values', () => {
  const cases = { startDelaySec: ['x', '-1', '1801'], secondHalfSlowPct: ['4', '-0.5', 'abc'], windMs: ['30', '-2'], windFromDeg: ['361'], weightKg: ['10', 'abc'], carbPerHour: ['', '0', '500'], gelCarbG: ['', 'x'], halfTime: ['abc', '0:30:00'], weeklyKm: ['1000'] };
  for (const [key, list] of Object.entries(cases)) {
    for (const bad of list) {
      const { inputs, errors } = schema.parse(raw({ [key]: bad }));
      assert.equal(inputs, null, `${key}=${bad}`);
      assert.ok(errors[key], `${key}=${bad}`);
    }
  }
});

test('overrides, optional values and blank forecast fields', () => {
  const { inputs, errors } = schema.parse(raw({ tempC: '20', windMs: '8', windFromDeg: '45', weightKg: '68', halfTime: '1:40:00', weeklyKm: '55', startDelaySec: '600' }));
  assert.deepEqual(errors, {});
  assert.equal(inputs.tempC, 20);
  assert.equal(inputs.windMs, 8);
  assert.equal(inputs.windFromDeg, 45);
  assert.equal(inputs.weightKg, 68);
  assert.equal(inputs.halfSec, 6000);
  assert.equal(inputs.weeklyKm, 55);
  assert.equal(inputs.startDelaySec, 600);
  const blank = schema.parse(raw({ tempC: '', windMs: '' }));
  assert.deepEqual(blank.errors, {});
  assert.ok(!('tempC' in blank.inputs));
});

test('every parsed input set builds a plan without NaN', () => {
  for (const over of [{ targetTime: '3:10:00' }, { targetTime: '3:45:00', windMs: '8', windFromDeg: '90' }, { startDelaySec: '0' }, { startDelaySec: '600' }]) {
    const { inputs } = schema.parse(raw(over));
    const plan = buildPlan(inputs, course, params, weather);
    assert.ok(plan.km.every((r) => Number.isFinite(r.paceSec) && Number.isFinite(r.cumGunSec)));
  }
});

test('with no forecast the weather defaults are blank and parse cleanly', () => {
  const s = createInputSchema(params, nullWeather);
  const d = s.defaults();
  assert.equal(d.tempC, '');
  assert.equal(d.windMs, '');
  const { inputs, errors } = s.parse(d);
  assert.deepEqual(errors, {});
  assert.equal(buildPlan(inputs, course, params, nullWeather).tempEffect, null);
});

test('query string keeps only non-default values and round-trips', () => {
  assert.equal(schema.toQuery(schema.defaults()), '');
  const r = raw({ targetTime: '3:10:00', windMs: '8', weightKg: '68' });
  const q = schema.toQuery(r);
  const back = schema.fromQuery(q);
  assert.deepEqual(back, { targetTime: '3:10:00', windMs: '8', weightKg: '68' });
  assert.deepEqual(schema.fromQuery('?unknown=1&t=abc&view=band'), { targetTime: 'abc' });
});

test('wrist size persists in the query string only when it differs from 170', () => {
  assert.equal(schema.toQuery(raw({ wristMm: '170' })), '');
  assert.equal(schema.toQuery(raw({ wristMm: '185' })), 'wrist=185');
  assert.deepEqual(schema.fromQuery('?wrist=185&view=band'), { wristMm: '185' });
});

test('wrist size is saved to the URL and localStorage and restored from either', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const urls = [];
  const history = { replaceState: (_s, _t, url) => urls.push(url) };
  const location = { pathname: '/dist/index.html', hash: '' };
  saveRaw(schema, raw({ wristMm: '185' }), { storage, history, location, view: 'band' });
  assert.equal(urls.at(-1), '/dist/index.html?wrist=185&view=band');
  // A reload with the URL restores it.
  assert.equal(loadRaw(schema, { search: '?wrist=185&view=band', storage: null }).wristMm, '185');
  // A reload without URL params restores it from storage.
  assert.equal(loadRaw(schema, { search: '', storage }).wristMm, '185');
  // Nothing saved: the default.
  assert.equal(loadRaw(schema, { search: '', storage: { getItem: () => null } }).wristMm, '170');
  // A bad value in the URL is kept raw so the form can show the error, and parse rejects it.
  const bad = loadRaw(schema, { search: '?wrist=99' });
  assert.equal(bad.wristMm, '99');
  assert.ok(schema.parse(bad).errors.wristMm);
});

// ---- wristband styles: view settings of kind 'choice' ----

const STYLE_IDS = ['key-points', 'every-km', 'terrain'];
const styled = createInputSchema(params, weather, { bandStyles: STYLE_IDS });
const sraw = (over = {}) => ({ ...styled.defaults(), ...over });

test('without style ids the schema has no style fields (the plan form is unchanged)', () => {
  assert.ok(!schema.fields.some((f) => f.kind === 'choice'));
  assert.ok(styled.fields.some((f) => f.key === 'bandStyle') && styled.fields.some((f) => f.key === 'bandStyle2'));
});

test('band style: the first id is the default, the second style is blank, both are view settings only', () => {
  assert.equal(styled.defaults().bandStyle, 'key-points');
  assert.equal(styled.defaults().bandStyle2, '');
  const { inputs, view, errors } = styled.parse(sraw());
  assert.deepEqual(errors, {});
  assert.deepEqual(view, { wristMm: 170, bandStyle: 'key-points' });
  assert.ok(!('bandStyle' in inputs) && !('bandStyle2' in inputs), 'buildPlan inputs stay free of view settings');
  const both = styled.parse(sraw({ bandStyle: 'terrain', bandStyle2: 'every-km' }));
  assert.deepEqual(both.view, { wristMm: 170, bandStyle: 'terrain', bandStyle2: 'every-km' });
  // The plan is identical whatever the style.
  const a = buildPlan(styled.parse(sraw({ bandStyle: 'terrain' })).inputs, course, params, weather);
  const b = buildPlan(styled.parse(sraw({ bandStyle: 'every-km' })).inputs, course, params, weather);
  assert.deepEqual(a.km, b.km);
});

test('band style: an unknown style is an error on that field and nothing else', () => {
  for (const bad of ['nope', 'KEY-POINTS', 'key-points ;']) {
    const { inputs, view, errors } = styled.parse(sraw({ bandStyle: bad }));
    assert.deepEqual(Object.keys(errors), ['bandStyle'], bad);
    assert.match(errors.bandStyle, /樣式/);
    assert.equal(inputs, null);
    assert.equal(view, null);
  }
  assert.deepEqual(Object.keys(styled.parse(sraw({ bandStyle2: 'zzz' })).errors), ['bandStyle2']);
  assert.deepEqual(styled.parse(sraw({ bandStyle2: ' terrain ' })).errors, {}, 'spaces are trimmed');
});

test('band style persists in the query string only when it differs from the default', () => {
  assert.equal(styled.toQuery(sraw()), '');
  assert.equal(styled.toQuery(sraw({ bandStyle: 'terrain' })), 'style=terrain');
  assert.equal(styled.toQuery(sraw({ bandStyle: 'terrain', bandStyle2: 'every-km', wristMm: '150' })), 'wrist=150&style=terrain&style2=every-km');
  assert.deepEqual(styled.fromQuery('?style=terrain&style2=every-km&view=band'), { bandStyle: 'terrain', bandStyle2: 'every-km' });
});

test('band style is saved to the URL and localStorage and restored from either', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const urls = [];
  const history = { replaceState: (_s, _t, url) => urls.push(url) };
  const location = { pathname: '/dist/index.html', hash: '' };
  saveRaw(styled, sraw({ bandStyle: 'terrain', bandStyle2: 'every-km' }), { storage, history, location, view: 'band' });
  assert.equal(urls.at(-1), '/dist/index.html?style=terrain&style2=every-km&view=band');
  assert.equal(loadRaw(styled, { search: '?style=terrain&style2=every-km&view=band' }).bandStyle2, 'every-km');
  assert.equal(loadRaw(styled, { search: '', storage }).bandStyle, 'terrain');
  assert.equal(loadRaw(styled, { search: '', storage: { getItem: () => null } }).bandStyle, 'key-points');
  // A bad value from the URL is kept raw, so the toolbar can show the error.
  const bad = loadRaw(styled, { search: '?style=nope' });
  assert.equal(bad.bandStyle, 'nope');
  assert.ok(styled.parse(bad).errors.bandStyle);
});
