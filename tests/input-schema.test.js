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
  assert.ok(!('carbPerHour' in inputs), 'blank carb target: the fuel model uses its default rule');
  assert.equal(inputs.gelCarbG, 22);
  // Untouched forecast fields are left out so buildPlan uses the full-precision forecast.
  assert.ok(!('tempC' in inputs) && !('windMs' in inputs) && !('windFromDeg' in inputs));
  assert.ok(!('weightKg' in inputs) && !('refSec' in inputs) && !('weeklyKm' in inputs));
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

test('invalid target time: blank, text, below 3:00, above 5:45 give an error and no inputs', () => {
  for (const bad of ['', '   ', 'abc', '2:30:00', '2:59:59', '5:45:01', '3:70:00', '3:27:75']) {
    const { inputs, errors } = schema.parse(raw({ targetTime: bad }));
    assert.equal(inputs, null, bad);
    assert.ok(errors.targetTime, `error for "${bad}"`);
    assert.doesNotMatch(errors.targetTime, /NaN|undefined/);
  }
});

test('range edges 3:00:00 and 5:45:00 are accepted and build a plan', () => {
  for (const t of ['3:00:00', '4:30:00', '5:45:00', '3:10', ' 3:45:00 ']) {
    const { inputs, errors } = schema.parse(raw({ targetTime: t }));
    assert.deepEqual(errors, {}, t);
    assert.ok(buildPlan(inputs, course, params, weather).km.length === 43);
  }
});

test('number fields reject text and out-of-range values', () => {
  const cases = { startDelaySec: ['x', '-1', '1801'], secondHalfSlowPct: ['4', '-0.5', 'abc'], windMs: ['30', '-2'], windFromDeg: ['361'], weightKg: ['10', 'abc'], carbPerHour: ['0', '500', 'x'], gelCarbG: ['', 'x'], refTime: ['abc', '0:30:00'], weeklyKm: ['1000'] };
  for (const [key, list] of Object.entries(cases)) {
    for (const bad of list) {
      const { inputs, errors } = schema.parse(raw({ [key]: bad }));
      assert.equal(inputs, null, `${key}=${bad}`);
      assert.ok(errors[key], `${key}=${bad}`);
    }
  }
});

test('overrides, optional values and blank forecast fields', () => {
  const { inputs, errors } = schema.parse(raw({ tempC: '20', windMs: '8', windFromDeg: '45', weightKg: '68', refTime: '1:40:00', weeklyKm: '55', startDelaySec: '600' }));
  assert.deepEqual(errors, {});
  assert.equal(inputs.tempC, 20);
  assert.equal(inputs.windMs, 8);
  assert.equal(inputs.windFromDeg, 45);
  assert.equal(inputs.weightKg, 68);
  assert.equal(inputs.refSec, 6000);
  assert.equal(inputs.weeklyKm, 55);
  assert.equal(inputs.startDelaySec, 600);
  const carb = schema.parse(raw({ carbPerHour: '60' }));
  assert.equal(carb.inputs.carbPerHour, 60);
  assert.equal(schema.toQuery(raw({ carbPerHour: '60' })), 'carb=60');
  assert.deepEqual(schema.fromQuery('?carb=60'), { carbPerHour: '60' });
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

// Terrain and stretches were removed styles: a link or saved state that still names one must not break.
const STYLE_IDS = ['key-points', 'every-km', 'minimal', 'custom'];
const styled = createInputSchema(params, weather, { bandStyles: STYLE_IDS });
const sraw = (over = {}) => ({ ...styled.defaults(), ...over });

test('without style ids the schema has no style fields (the plan form is unchanged)', () => {
  assert.ok(!schema.fields.some((f) => f.kind === 'choice'));
  assert.ok(!schema.fields.some((f) => f.group === 'band-custom'));
  assert.ok(styled.fields.some((f) => f.key === 'bandStyle') && styled.fields.some((f) => f.key === 'bandStyle2'));
  assert.deepEqual(styled.fields.filter((f) => f.group === 'band-custom').map((f) => f.param), ['rows', 'list', 'cols', 'bw']);
});

test('band style: the first id is the default, the second style is blank, both are view settings only', () => {
  assert.equal(styled.defaults().bandStyle, 'key-points');
  assert.equal(styled.defaults().bandStyle2, '');
  const { inputs, view, errors } = styled.parse(sraw());
  assert.deepEqual(errors, {});
  assert.deepEqual(view, { wristMm: 170, bandStyle: 'key-points' }, 'custom settings are left out while the custom band is not in use');
  assert.ok(!('bandStyle' in inputs) && !('bandStyle2' in inputs) && !('bandRows' in inputs), 'buildPlan inputs stay free of view settings');
  const both = styled.parse(sraw({ bandStyle: 'minimal', bandStyle2: 'every-km' }));
  assert.deepEqual(both.view, { wristMm: 170, bandStyle: 'minimal', bandStyle2: 'every-km' });
  // The plan is identical whatever the style.
  const a = buildPlan(styled.parse(sraw({ bandStyle: 'minimal' })).inputs, course, params, weather);
  const b = buildPlan(styled.parse(sraw({ bandStyle: 'every-km' })).inputs, course, params, weather);
  assert.deepEqual(a.km, b.km);
});

test('band style: an unknown style in the form is an error on that field and nothing else', () => {
  for (const bad of ['nope', 'KEY-POINTS', 'key-points ;', 'terrain', 'stretches']) {
    const { inputs, view, errors } = styled.parse(sraw({ bandStyle: bad }));
    assert.deepEqual(Object.keys(errors), ['bandStyle'], bad);
    assert.match(errors.bandStyle, /樣式/);
    assert.equal(inputs, null);
    assert.equal(view, null);
  }
  assert.deepEqual(Object.keys(styled.parse(sraw({ bandStyle2: 'zzz' })).errors), ['bandStyle2']);
  assert.deepEqual(styled.parse(sraw({ bandStyle2: ' minimal ' })).errors, {}, 'spaces are trimmed');
});

test('band style persists in the query string only when it differs from the default', () => {
  assert.equal(styled.toQuery(sraw()), '');
  assert.equal(styled.toQuery(sraw({ bandStyle: 'minimal' })), 'style=minimal');
  assert.equal(styled.toQuery(sraw({ bandStyle: 'minimal', bandStyle2: 'every-km', wristMm: '150' })), 'wrist=150&style=minimal&style2=every-km');
  assert.deepEqual(styled.fromQuery('?style=minimal&style2=every-km&view=band'), { bandStyle: 'minimal', bandStyle2: 'every-km' });
});

test('a removed style in a link or in the saved state falls back to the default without an error', () => {
  for (const removed of ['terrain', 'stretches', 'nope', '']) {
    const raw = loadRaw(styled, { search: `?style=${removed}&style2=${removed}&view=band` });
    assert.equal(raw.bandStyle, 'key-points', `style=${removed}`);
    assert.equal(raw.bandStyle2, '', `style2=${removed}`);
    assert.deepEqual(styled.parse(raw).errors, {}, `no error for ${removed}`);
  }
  // The saved state of an older version names terrain: the next load starts on the default style.
  const storage = { getItem: () => 'wrist=150&style=terrain&style2=stretches' };
  const raw = loadRaw(styled, { search: '', storage });
  assert.equal(raw.bandStyle, 'key-points');
  assert.equal(raw.wristMm, '150', 'the other saved values stay');
  assert.deepEqual(styled.parse(raw).errors, {});
  // A link that only carries a removed style is still a link: the saved state of the reader is not mixed in.
  assert.equal(loadRaw(styled, { search: '?style=terrain', storage: { getItem: () => 'wrist=200' } }).wristMm, '170');
});

test('band style is saved to the URL and localStorage and restored from either', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const urls = [];
  const history = { replaceState: (_s, _t, url) => urls.push(url) };
  const location = { pathname: '/dist/index.html', hash: '' };
  saveRaw(styled, sraw({ bandStyle: 'minimal', bandStyle2: 'every-km' }), { storage, history, location, view: 'band' });
  assert.equal(urls.at(-1), '/dist/index.html?style=minimal&style2=every-km&view=band');
  assert.equal(loadRaw(styled, { search: '?style=minimal&style2=every-km&view=band' }).bandStyle2, 'every-km');
  assert.equal(loadRaw(styled, { search: '', storage }).bandStyle, 'minimal');
  assert.equal(loadRaw(styled, { search: '', storage: { getItem: () => null } }).bandStyle, 'key-points');
});

// ---- the custom band: rows, list, cols, bw ----

const custom = (over = {}) => sraw({ bandStyle: 'custom', ...over });

test('custom band: defaults, and the settings only count while the custom band is on the sheet', () => {
  assert.deepEqual([styled.defaults().bandRows, styled.defaults().bandList, styled.defaults().bandCols, styled.defaults().bandWidth], ['5k', '', 'kag', '28']);
  const { view, errors } = styled.parse(custom());
  assert.deepEqual(errors, {});
  assert.deepEqual(view, { wristMm: 170, bandStyle: 'custom', bandRows: '5k', bandCols: ['km', 'timeA', 'gel'], bandWidth: '28' });
  // As the second strip it counts too.
  assert.ok(styled.parse(sraw({ bandStyle2: 'custom' })).view.bandCols);
  // A bad value is ignored while another style is chosen.
  assert.deepEqual(styled.parse(sraw({ bandCols: '' })).errors, {});
});

test('custom band: a URL round trip reproduces the configuration, in a short canonical form', () => {
  const raw = custom({ bandRows: 'list', bandList: '30, 10.5 ，21.1 5', bandCols: 'bak', bandWidth: '40' });
  const query = styled.toQuery(raw);
  assert.equal(query, 'style=custom&rows=list&list=5_10.5_21.1_30&cols=kab&bw=40', 'sorted list, columns in print order');
  const back = loadRaw(styled, { search: `?${query}` });
  assert.deepEqual(styled.parse(back).view, styled.parse(raw).view);
  assert.deepEqual(styled.parse(back).view, { wristMm: 170, bandStyle: 'custom', bandRows: 'list', bandList: [5, 10.5, 21.1, 30], bandCols: ['km', 'timeA', 'timeB'], bandWidth: '40' });
  assert.equal(styled.toQuery(styled.fromQuery(`?${query}`)), query, 'the same query comes out again');
  // Defaults are left out; a list is left out when the rows are not the free list.
  assert.equal(styled.toQuery(custom()), 'style=custom');
  assert.equal(styled.toQuery(custom({ bandRows: 'key', bandList: '5, 10' })), 'style=custom&rows=key');
});

test('custom band: bad values in a link fall back to the defaults without an error', () => {
  const cases = [
    ['?style=custom&rows=weekly', { bandRows: '5k' }],
    ['?style=custom&cols=xyz', { bandCols: 'kag' }],
    ['?style=custom&cols=pgn', { bandCols: 'kag' }],
    ['?style=custom&bw=33', { bandWidth: '28' }],
    ['?style=custom&rows=list&list=abc', { bandRows: '5k', bandList: '' }],
    ['?style=custom&rows=list&list=5_99', { bandRows: '5k', bandList: '' }],
    ['?style=custom&rows=list', { bandRows: '5k' }],
  ];
  for (const [search, want] of cases) {
    const raw = loadRaw(styled, { search });
    for (const [k, v] of Object.entries(want)) assert.equal(raw[k], v, `${search} -> ${k}`);
    assert.deepEqual(styled.parse(raw).errors, {}, search);
  }
});

test('custom band: live form values report clear errors in Chinese', () => {
  const list = (text) => styled.parse(custom({ bandRows: 'list', bandList: text })).errors.bandList;
  assert.match(list(''), /請輸入公里數/);
  assert.match(list('5, abc'), /「abc」不是數字/);
  assert.match(list('0, 5'), /「0」要大於 0/);
  assert.match(list('5, 42.3'), /「42.3」超過全程 42.195 公里/);
  assert.equal(list('5, 10, 42.195'), undefined);
  assert.match(styled.parse(custom({ bandCols: 'pgn' })).errors.bandCols, /「公里」和「A 時間」至少要開一個/);
  assert.match(styled.parse(custom({ bandCols: '' })).errors.bandCols, /至少要開一個/);
  assert.equal(styled.parse(custom({ bandCols: 'a' })).errors.bandCols, undefined, 'the A time alone is allowed');
  assert.equal(styled.parse(custom({ bandCols: 'k' })).errors.bandCols, undefined, 'the km alone is allowed');
  assert.ok(styled.parse(custom({ bandWidth: '30' })).errors.bandWidth);
  // The list box is only checked for the free-list rows.
  assert.deepEqual(styled.parse(custom({ bandRows: 'key', bandList: 'abc' })).errors, {});
});
