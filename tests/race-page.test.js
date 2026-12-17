// The info page for both races: every block and the wristband render for the full and the half marathon, the race
// switch, and no full-marathon-only text in the views of the half.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dataFor } from '../src/data.js';
import { RACES, RACE_IDS, withRace } from '../src/race.js';
import { buildPlan } from '../src/domain/pace-model.js';
import { buildFuelPlan } from '../src/domain/fuel-model.js';
import { createInputSchema } from '../src/domain/input-schema.js';
import { blocks } from '../src/views/page/index.js';
import { renderShell, pageTitle } from '../src/views/page/nav.js';
import { renderStatic } from '../src/views/page/inputs.js';
import { render as renderSummary } from '../src/views/page/summary.js';
import { render as renderFueling } from '../src/views/page/fueling.js';
import { render as renderWeather } from '../src/views/page/weather.js';
import { render as renderSources } from '../src/views/page/sources.js';
import { render as renderInputs } from '../src/views/page/inputs.js';
import { renderRaceSwitch } from '../src/views/site-bar.js';
import { refreshSiteLinks } from '../src/views/site-links.js';
import { halfwayLabel, esc } from '../src/views/format.js';
import { render as renderBand, renderToolbar, buildLayouts } from '../src/views/wristband/wristband.js';
import { renderCustomPanel } from '../src/views/wristband/custom-panel.js';
import { legendText } from '../src/views/wristband/legend.js';
import { markKms, rowsFor } from '../src/views/wristband/rows.js';
import { bandOf, DEFAULT_BAND } from '../src/views/wristband/band-course.js';
import { STYLES, STYLE_IDS, getStyle } from '../src/views/wristband/styles/index.js';
import { customConfig } from '../src/domain/band-config.js';
import { fieldHelp } from '../src/views/field.js';

const BAD = /NaN|undefined|Infinity|\bnull\b|\[object/;
// What the band field of data/half/course.json says (the shape is described in band-course.js).
const HALF_BAND = {
  marks: [
    { km: 18.81, tag: '上橋' },
    { km: 19.69, tag: '下橋' },
  ],
  shade: { fromKm: 18.81, toKm: 19.69, label: '麥帥一橋' },
  minimalKms: [5, 10, 15, 21.0975],
};

/** The data of a race, optionally with its course band replaced. */
const dataOf = (race, band) => {
  const d = dataFor(race);
  return band === undefined ? d : { ...d, course: { ...d.course, band } };
};
const targetOf = (race) => (race === 'half' ? 6000 : 12450);
const schemaOf = (d) => createInputSchema(d.params, d.weather, { bandStyles: STYLE_IDS, course: d.course });

function make(race, inputs = {}, data = dataOf(race)) {
  const plan = buildPlan({ targetSec: targetOf(race), ...inputs }, data.course, data.params, data.weather);
  const fuel = buildFuelPlan(plan, data.course, data.params);
  return { plan, fuel, data };
}

/** Every string value of a JSON object: the text that comes from the data files, not from the views. */
function stringsOf(value, out = new Set()) {
  if (typeof value === 'string') out.add(value);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) stringsOf(v, out);
  return out;
}
/** The HTML without the text of the data files (longest strings first, so a long text goes before its parts). */
function withoutDataText(html, data) {
  const texts = [...stringsOf(data)].filter((s) => s.length >= 2).sort((a, b) => b.length - a.length);
  return texts.reduce((h, s) => h.split(esc(s)).join(''), html);
}

const RACE_INPUTS = {
  full: [{}, { weightKg: 68, refSec: 5700, weeklyKm: 55 }, { windMs: 8, windFromDeg: 45 }],
  half: [{}, { weightKg: 68, refSec: 2700 }, { windMs: 8, windFromDeg: 45 }],
};

test('every page block renders for both races with no NaN, undefined or null text', () => {
  for (const race of RACE_IDS) {
    for (const extra of RACE_INPUTS[race]) {
      const { plan, fuel, data } = make(race, extra);
      for (const b of blocks) {
        const html = b.module.render(plan, fuel, data);
        assert.equal(typeof html, 'string', `${race} ${b.id}`);
        assert.doesNotMatch(html, BAD, `${race} ${b.id} ${JSON.stringify(extra)}`);
      }
    }
  }
});

test('the input form renders for both races: the fields of the schema, the reference race of the race, no bad text', () => {
  for (const race of RACE_IDS) {
    const d = dataFor(race);
    // The style fields are in the band toolbar, so the form's schema has none.
    const schema = createInputSchema(d.params, d.weather, { course: d.course });
    const html = renderStatic(schema, schema.defaults(), d);
    for (const f of schema.fields) assert.ok(html.includes(`name="${f.key}"`), `${race} ${f.key}`);
    assert.doesNotMatch(html, BAD, race);
  }
});

test('the form follows the race: the weather hours, the reference result, the weekly km, the gel help', () => {
  const full = dataFor('full');
  const half = dataFor('half');
  const fullForm = renderStatic(schemaOf(full), schemaOf(full).defaults(), full);
  const halfForm = renderStatic(schemaOf(half), schemaOf(half).defaults(), half);
  assert.match(fullForm, /預填 06:00~10:00 的預報平均/);
  assert.match(halfForm, /預填 07:00~09:00 的預報平均/);
  assert.match(fullForm, /選填：體重、半馬成績、週跑量/);
  assert.match(halfForm, /選填：體重、10 公里成績/);
  assert.doesNotMatch(halfForm, /週跑量|半馬成績|name="weeklyKm"/);
  assert.match(fullForm, /半馬成績加週跑量用來檢查目標/);
  assert.match(halfForm, /10 公里成績用來檢查目標/);
  // The help of the empty carb field comes from params: the target range, the gel rhythm and the gel window of the race.
  assert.match(fullForm, /留空時照研究建議（50~60 g\/h）：能量膠每 5 km 一包，在 5~37.5 km 之間，碳水低於 50 g\/h 才多加/);
  assert.match(halfForm, /留空時照研究建議（30~60 g\/h）：能量膠每 7.5 km 一包，在 7.5~17.5 km 之間，碳水低於 30 g\/h 才多加/);
  assert.equal(fieldHelp({ key: 'gelCarbG' }, full.params), '', 'only the carb field has such help');
  assert.equal(fieldHelp({ key: 'carbPerHour' }, undefined), '', 'without params there is no help');
});

test('goal check: Vickers for the full marathon, Riegel from a 10 km result for the half', () => {
  const f = make('full', { refSec: 5700, weeklyKm: 55 });
  const fullHtml = renderInputs(f.plan, f.fuel, f.data);
  assert.match(fullHtml, /Vickers 預測全馬約/);
  assert.match(fullHtml, /只看半馬時的 Riegel 預測約/);
  assert.match(fullHtml, /信心 高/);
  const h = make('half', { refSec: 2700 });
  assert.equal(h.plan.prediction.method, 'riegel');
  const halfHtml = renderInputs(h.plan, h.fuel, h.data);
  assert.match(halfHtml, /Riegel 預測半馬約/);
  assert.doesNotMatch(halfHtml, /Vickers|只看/);
  assert.match(halfHtml, /信心 中/, 'the lowest of the Riegel coefficient (高) and the 10 km reference (中)');
  assert.match(renderInputs(make('full').plan, f.fuel, f.data), /填入半馬成績和週跑量，這裡會用 Vickers 公式/);
  assert.match(renderInputs(make('half').plan, h.fuel, h.data), /填入10 公里成績，這裡會用 Riegel 公式/);
});

test('summary: the halfway point is named from the course (半馬 21.1 km in the full, 半程 10.5 km in the half)', () => {
  assert.equal(halfwayLabel(42.195), '半馬 21.1 km');
  assert.equal(halfwayLabel(21.0975), '半程 10.5 km');
  const f = make('full');
  assert.match(renderSummary(f.plan, f.fuel, f.data), /<th scope="row">半馬 21\.1 km<\/th>/);
  const h = make('half');
  const html = renderSummary(h.plan, h.fuel, h.data);
  assert.doesNotMatch(html, /半馬 21\.1|42\.5/);
  assert.match(html, /全程顯示約 21\.3 km/, 'the watch distance follows the course');
  // A checkpoint at the halfway point gets the halfway name.
  const withMid = { ...h.plan, goals: Object.fromEntries(Object.entries(h.plan.goals).map(([k, g]) => [k, { ...g, checkpoints: [...g.checkpoints, { km: 21.0975 / 2, cumChipSec: 3000 }] }])) };
  assert.match(renderSummary(withMid, h.fuel, h.data), /<th scope="row">半程 10\.5 km<\/th>/);
});

test('fueling: the caption names the stations with organizer gels, or says there are none', () => {
  const f = make('full');
  assert.match(renderFueling(f.plan, f.fuel, f.data), /<caption>[^<]*起跑 06:30）。能量膠自己帶。20、30 km 有大會能量膠，吃過同款的話可以拿來替代自己的膠。<\/caption>/);
  const h = make('half');
  const html = renderFueling(h.plan, h.fuel, h.data);
  assert.match(html, /<caption>[^<]*起跑 07:00）。大會沒有供應能量膠，要自己帶。<\/caption>/);
  assert.doesNotMatch(html, /20、30/);
  const course = { ...f.data.course, aidStations: f.data.course.aidStations.map((a) => ({ ...a, gel: a.km === 15 })) };
  assert.match(renderFueling(f.plan, f.fuel, { ...f.data, course }), /能量膠自己帶。15 km 有大會能量膠/);
});

test('weather: the hourly table runs from one hour before the window to its end, with the start time of the race', () => {
  const rows = (race) => {
    const { plan, fuel, data } = make(race);
    const html = renderWeather(plan, fuel, data);
    return { times: [...html.matchAll(/<th scope="row" class="num">(\d\d:\d\d)<\/th>/g)].map((m) => m[1]), html };
  };
  const full = rows('full');
  assert.deepEqual(full.times, ['05:00', '06:00', '07:00', '08:00', '09:00', '10:00']);
  assert.match(full.html, /起跑 06:30/);
  const half = rows('half');
  assert.deepEqual(half.times, ['06:00', '07:00', '08:00', '09:00']);
  assert.match(half.html, /起跑 07:00/, 'the half starts at 07:00 although weather.json names the full start');
  assert.doesNotMatch(half.html, /環東|河濱/);
});

test('sources: the half adds its research note and says the articles are about the full marathon', () => {
  const f = make('full');
  const fullHtml = renderSources(f.plan, f.fuel, f.data);
  assert.equal((fullHtml.match(/href="https:\/\/github\.com[^"]*research\//g) ?? []).length, 7);
  assert.doesNotMatch(fullHtml, /08-half-marathon|這三篇文章寫的是全馬/);
  const h = make('half');
  const halfHtml = renderSources(h.plan, h.fuel, h.data);
  assert.equal((halfHtml.match(/href="https:\/\/github\.com[^"]*research\//g) ?? []).length, 8);
  assert.match(halfHtml, /research\/08-half-marathon\.md/);
  assert.match(halfHtml, /這三篇文章寫的是全馬/);
  for (const a of ['01-course-and-pacing', '02-fueling-and-contingency', '03-the-tool']) assert.ok(halfHtml.includes(`articles/${a}.md`), `the link to ${a} stays`);
});

test('race switch: the race on the page is marked and is not a link, the other one links with ?race=', () => {
  const half = renderRaceSwitch('info', 'half');
  assert.match(half, /<span class="race-opt" data-race="half" aria-current="true">半馬<small>21\.0975 km<\/small><\/span>/);
  assert.match(half, /<a class="race-opt" data-race="full" href="index\.html\?race=full">全馬<small>42\.195 km<\/small><\/a>/);
  const full = renderRaceSwitch('info', 'full');
  assert.match(full, /<span class="race-opt" data-race="full" aria-current="true">/);
  assert.match(full, /<a class="race-opt" data-race="half" href="index\.html\?race=half">/);
  for (const html of [half, full]) {
    assert.equal((html.match(/aria-current/g) ?? []).length, 1);
    assert.equal((html.match(/<a /g) ?? []).length, 1);
    assert.doesNotMatch(html, /[?&](t|wrist|carb)=/, 'the switch carries the race only: each race keeps its own inputs');
  }
});

test('page shell: the header names the race and its start time and holds the switch; the title names the race', () => {
  for (const race of RACE_IDS) {
    const { course } = dataFor(race);
    const shell = renderShell(blocks, course, { race });
    const head = shell.slice(shell.indexOf('<header class="masthead">'), shell.indexOf('</header>'));
    assert.match(head, new RegExp(`<p class="eyebrow num">${course.raceDate}　<b class="eyebrow-race">${RACES[race].label}</b>　${course.startClock} 起跑</p>`));
    assert.ok(head.includes(esc(course.name)), `${race}: the name of the course`);
    assert.ok(head.includes(renderRaceSwitch('info', race)), `${race}: the race switch is in the header`);
    assert.match(pageTitle(race), new RegExp(`^2026 臺北馬拉松 ${RACES[race].label}配速策略$`));
  }
  assert.match(renderShell(blocks, dataFor('half').course, { race: 'half' }), /07:00 起跑/);
  assert.match(renderShell(blocks, dataFor('full').course), /全馬<\/b>　06:30 起跑/, 'the full marathon is the default race');
  assert.equal(pageTitle('nope'), pageTitle('full'));
});

test('links to the 3D page carry race=half on the half page and nothing extra on the full page', () => {
  const mk = (dataset) => {
    const attrs = {};
    return { dataset, setAttribute: (k, v) => { attrs[k] = v; }, attrs };
  };
  const refresh = (race, inputs) => {
    const tab = mk({ siteTab: 'sim' });
    const deep = mk({ simKm: '20' });
    const start = mk({ simKm: '' });
    const lists = { 'a[data-site-tab]': [tab], 'a[data-sim-km]': [deep, start], 'a[data-info-hash]': [] };
    refreshSiteLinks({ querySelectorAll: (sel) => lists[sel] ?? [] }, 'info', withRace(inputs, race));
    return { tab: tab.attrs.href, deep: deep.attrs.href, start: start.attrs.href };
  };
  assert.deepEqual(refresh('half', ''), { tab: 'sim/index.html?race=half', deep: 'sim/index.html?race=half&km=20', start: 'sim/index.html?race=half' });
  assert.deepEqual(refresh('half', 't=1%3A45%3A00'), { tab: 'sim/index.html?race=half&t=1%3A45%3A00', deep: 'sim/index.html?race=half&t=1%3A45%3A00&km=20', start: 'sim/index.html?race=half&t=1%3A45%3A00' });
  assert.deepEqual(refresh('full', 't=3%3A30%3A00'), { tab: 'sim/index.html?t=3%3A30%3A00', deep: 'sim/index.html?t=3%3A30%3A00&km=20', start: 'sim/index.html?t=3%3A30%3A00' });
});

test('the half page has no 環東 and no other full-marathon-only text of its own (the text of the data files is not counted)', () => {
  const { plan, fuel, data } = make('half', { weightKg: 68, refSec: 2700 });
  const schema = schemaOf(data);
  const pieces = [
    renderShell(blocks, data.course, { race: 'half' }),
    renderStatic(schema, schema.defaults(), data),
    ...blocks.map((b) => b.module.render(plan, fuel, data)),
    renderToolbar(schema, schema.defaults(), { course: data.course, race: 'half' }),
    renderBand(plan, fuel, data, { wristMm: 170 }),
  ];
  // The band field of the half course is added too: the legends and the labels then come from it.
  const banded = dataOf('half', HALF_BAND);
  pieces.push(renderToolbar(schema, schema.defaults(), { course: banded.course, race: 'half' }), renderBand(plan, fuel, banded, { wristMm: 170 }));
  const html = withoutDataText(pieces.join('\n'), data);
  // The race switch names the full marathon on purpose. Take it out, then look for the rest.
  // The article list is about the full marathon on purpose (the block says so on the half page).
  const rest = html
    .replace(/<nav class="race-switch"[\s\S]*?<\/nav>/g, '')
    .replace(/<b class="eyebrow-race">[^<]*<\/b>/g, '')
    .replace(/<h3>延伸閱讀<\/h3>[\s\S]*?<h3>/, '<h3>');
  for (const word of ['環東', '河濱', '42.195', '42.5', '半馬 21.1', '20、30', 'Vickers', '週跑量', '06:30', '06:00~10:00']) {
    assert.ok(!rest.includes(word), `the half page shows "${word}"`);
  }
  assert.doesNotMatch(rest, /半馬成績/);
  assert.doesNotMatch(rest, BAD);
});

// ---- the wristband ----

test('band-course: the course band, the full marathon fallback and the cut at the finish', () => {
  assert.deepEqual(bandOf(dataFor('full').course).marks.map((m) => [m.km, m.tag]), [[20.4, '環東起'], [26.5, '環東終']]);
  assert.deepEqual(bandOf({ distanceKm: 42.195 }).minimalKms, DEFAULT_BAND.minimalKms, 'no band field: the full marathon values');
  assert.deepEqual(dataFor('full').course.band, DEFAULT_BAND, 'the fallback is the same as data/course.json');
  assert.deepEqual(bandOf(undefined), bandOf({ distanceKm: 42.195 }));
  // A shorter course without a band field gets no marks and no shade, and only the km that are on it.
  const noBand = bandOf({ distanceKm: 21.0975 });
  assert.deepEqual(noBand.marks, []);
  assert.equal(noBand.shade, null);
  assert.deepEqual(noBand.minimalKms, [10, 21.0975]);
  const half = bandOf(dataOf('half', HALF_BAND).course);
  assert.deepEqual(half.marks, HALF_BAND.marks);
  assert.deepEqual(half.shade, HALF_BAND.shade);
  assert.deepEqual(half.minimalKms, [5, 10, 15, 21.0975]);
  // Entries past the finish are left out, marks are sorted, a shade past the finish is dropped.
  const cut = bandOf({ distanceKm: 21.0975, band: { marks: [{ km: 30, tag: 'x' }, { km: 19, tag: 'b' }, { km: 5, tag: 'a' }], shade: { fromKm: 20, toKm: 30, label: 's' }, minimalKms: [30, 15, 5] } });
  assert.deepEqual(cut.marks.map((m) => m.km), [5, 19]);
  assert.equal(cut.shade, null);
  assert.deepEqual(cut.minimalKms, [5, 15]);
  assert.equal(bandOf({ distanceKm: 21.0975, band: { shade: null, minimalKms: [] } }).shade, null);
});

test('every wristband style builds and the band view renders for both races, with and without the band field', () => {
  for (const race of RACE_IDS) {
    for (const band of [undefined, race === 'half' ? HALF_BAND : DEFAULT_BAND]) {
      const { plan, fuel, data } = make(race, {}, dataOf(race, band));
      const layouts = buildLayouts(plan, fuel, data.course, 170, customConfig({}));
      assert.equal(layouts.length, STYLES.length);
      for (const l of layouts) assert.ok(l.layout, `${race} ${l.style.id}: ${l.error}`);
      for (const second of ['', 'every-km', 'minimal', 'custom']) {
        for (const first of STYLE_IDS) {
          const html = renderBand(plan, fuel, data, { wristMm: 170, bandStyle: first, bandStyle2: second }, null);
          assert.doesNotMatch(html, BAD, `${race} ${first}+${second}`);
          assert.ok(html.includes('class="band-fig"'), `${race} ${first}+${second}`);
        }
      }
    }
  }
});

test('half band: the key points, the shaded rows, the minimal km and the legend come from course.band', () => {
  const { plan, fuel, data } = make('half', {}, dataOf('half', HALF_BAND));
  const config = getStyle('key-points').configFor({ course: data.course });
  assert.deepEqual(markKms(config, data.course, fuel), [5, 10, 10.54875, 15, 18.81, 19.69, 20, 21.0975]);
  const rows = rowsFor(config, plan, fuel, data.course);
  assert.deepEqual(rows.filter((r) => r.place).map((r) => [r.km, r.place]), [[10.54875, '半程'], [18.81, '上橋'], [19.69, '下橋'], [21.0975, '終點']]);
  assert.deepEqual(rows.filter((r) => r.inShade).map((r) => r.km), [18.81, 19.69]);
  assert.deepEqual(rows.flatMap((r) => r.gelKm).sort((a, b) => a - b), [...fuel.gelKm].sort((a, b) => a - b), 'every gel shows once');
  const minimal = getStyle('minimal').configFor({ course: data.course });
  assert.deepEqual(markKms(minimal, data.course, fuel), [5, 10, 15, 21.0975]);
  assert.deepEqual(getStyle('minimal').configFor({}).kms, DEFAULT_BAND.minimalKms, 'without a course the preset keeps its own km');
  const layout = getStyle('minimal').layout({ plan, fuel, course: data.course, wristMm: 170 });
  assert.equal(layout.rowCount, 4);
  const legend = legendText(config, layout, bandOf(data.course));
  assert.match(legend, /備註：半程、終點、麥帥一橋起訖、檢查點/);
  assert.match(legend, /灰底：麥帥一橋。$/);
  assert.doesNotMatch(legend, /環東/);
  assert.doesNotMatch(legendText(config, layout, bandOf({ distanceKm: 21.0975 })), /灰底|起訖/, 'no band field on a short course: no shade, no marks');
});

test('half band without the band field: no marks, no shade, no 環東 anywhere on the strip', () => {
  const made = make('half');
  const { plan, fuel } = made;
  const data = { ...made.data, course: { ...made.data.course, band: undefined } };
  const html = renderBand(plan, fuel, data, { wristMm: 170 }, null);
  assert.doesNotMatch(html, /環東|灰底/);
  const rows = rowsFor(getStyle('key-points').configFor({ course: data.course }), plan, fuel, data.course);
  assert.deepEqual(rows.map((r) => r.km), [5, 10, 10.54875, 15, 20, 21.0975]);
  assert.ok(rows.every((r) => !r.inShade));
});

test('custom band options name the course: the key marks, the note column, the example list, the largest km', () => {
  const halfData = dataOf('half', HALF_BAND);
  const schema = schemaOf(halfData);
  assert.equal(schema.maxKm, 21.0975);
  const half = renderCustomPanel({}, { band: bandOf(halfData.course), maxKm: schema.maxKm });
  assert.match(half, /關鍵點（每 5 公里、半程、麥帥一橋起訖、終點）/);
  assert.match(half, /備註（半程、麥帥一橋、檢查、上坡）/);
  assert.match(half, /placeholder="例如 5, 10, 15, 21\.1"/);
  assert.match(half, /0 到 21\.1 之間/);
  assert.doesNotMatch(half, /環東|42\.195/);
  const full = renderCustomPanel({});
  assert.match(full, /關鍵點（每 5 公里、半程、環東起訖、終點）/);
  assert.match(full, /備註（半程、環東、檢查、上坡）/);
  assert.match(full, /0 到 42\.195 之間/);
  const noShade = renderCustomPanel({}, { band: bandOf({ distanceKm: 21.0975 }), maxKm: 21.0975 });
  assert.match(noShade, /關鍵點（每 5 公里、半程、終點）/);
  assert.match(noShade, /備註（半程、檢查、上坡）/);
});

test('band toolbar names the race', () => {
  const d = dataFor('half');
  const html = renderToolbar(schemaOf(d), schemaOf(d).defaults(), { course: d.course, race: 'half' });
  assert.match(html, /<h2>配速手環<span class="band-race">半馬<\/span><\/h2>/);
  assert.match(renderToolbar(schemaOf(d), schemaOf(d).defaults()), /<h2>配速手環<\/h2>/, 'without a race the heading is as it was');
});
