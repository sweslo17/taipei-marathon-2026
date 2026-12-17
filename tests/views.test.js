import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { course, params, weather, nullWeather, contingency } from './helpers.js';
import { buildPlan } from '../src/domain/pace-model.js';
import { buildFuelPlan } from '../src/domain/fuel-model.js';
import { formatTime, formatPace } from '../src/domain/time.js';
import { createInputSchema } from '../src/domain/input-schema.js';
import { blocks } from '../src/views/page/index.js';
import { renderStatic } from '../src/views/page/inputs.js';
import { render as renderSummary } from '../src/views/page/summary.js';
import { render as renderChart } from '../src/views/page/chart.js';
import { render as renderTable } from '../src/views/page/km-table.js';
import { render as renderSections } from '../src/views/page/sections.js';
import { render as renderFueling } from '../src/views/page/fueling.js';
import { render as renderContingency } from '../src/views/page/contingency.js';
import { render as renderWeather } from '../src/views/page/weather.js';
import { render as renderInputs } from '../src/views/page/inputs.js';
import { render as renderStrategy } from '../src/views/page/strategy.js';
import { renderShell } from '../src/views/page/nav.js';
import { esc, km, delta } from '../src/views/format.js';

const strategy = JSON.parse(readFileSync(new URL('../data/strategy.json', import.meta.url), 'utf8'));
const baseData = { course, params, weather, contingency, strategy };
const BAD = /NaN|undefined|Infinity|\bnull\b|\[object/;

function make(inputs = {}, data = baseData) {
  const plan = buildPlan({ targetSec: 12450, ...inputs }, data.course, data.params, data.weather);
  const fuel = buildFuelPlan(plan, data.course, data.params);
  return { plan, fuel, data };
}
const count = (html, re) => (html.match(re) ?? []).length;

test('every block renders for 3:10, 3:27:30 and 3:45 with no NaN, undefined or null text', () => {
  for (const targetSec of [11400, 12450, 13500]) {
    for (const extra of [{}, { weightKg: 68, halfSec: 5700, weeklyKm: 55 }, { windMs: 8, windFromDeg: 45 }, { startDelaySec: 0 }, { startDelaySec: 600 }]) {
      const { plan, fuel, data } = make({ targetSec, ...extra });
      for (const b of blocks) {
        const html = b.module.render(plan, fuel, data);
        assert.equal(typeof html, 'string', b.id);
        assert.doesNotMatch(html, BAD, `${b.id} @${targetSec} ${JSON.stringify(extra)}`);
      }
    }
  }
});

test('blocks are in the design order and have unique ids', () => {
  assert.deepEqual(blocks.map((b) => b.id), ['inputs', 'summary', 'strategy', 'course', 'sections', 'fueling', 'contingency', 'weather', 'prerace', 'sources']);
  assert.equal(new Set(blocks.map((b) => b.id)).size, blocks.length);
  const shell = renderShell(blocks, course);
  for (const b of blocks) assert.ok(shell.includes(`href="#${b.id}"`) && shell.includes(`id="${b.id}"`), b.id);
});

test('the input form renders every field, and with a null forecast too', () => {
  for (const w of [weather, nullWeather]) {
    const schema = createInputSchema(params, w);
    const html = renderStatic(schema, schema.defaults());
    for (const f of schema.fields) assert.ok(html.includes(`name="${f.key}"`), f.key);
    assert.doesNotMatch(html, BAD);
  }
});

test('summary shows target, marker pace, watch pace, halves and A/B/C checkpoints', () => {
  const { plan, fuel, data } = make();
  const html = renderSummary(plan, fuel, data);
  assert.ok(html.includes('3:27:30'));
  assert.ok(html.includes(formatPace(plan.avgPaceSec)));
  assert.ok(html.includes(formatPace(plan.avgPaceSec / plan.watchFactor)));
  assert.ok(html.includes(formatTime(plan.halves.firstSec)) && html.includes(formatTime(plan.halves.secondSec)));
  for (const g of ['A', 'B', 'C']) for (const c of plan.goals[g].checkpoints) assert.ok(html.includes(formatTime(c.cumChipSec)), `${g} ${c.km}`);
  assert.ok(html.includes(formatTime(plan.goals.B.targetSec)));
});

test('chart draws both layouts with finite coordinates, 5 sections, and gel and aid markers', () => {
  const { plan, fuel, data } = make();
  const html = renderChart(plan, fuel, data);
  assert.equal(count(html, /<svg /g), 2);
  assert.equal(count(html, /class="sec sec-/g), 2 * course.sections.length);
  assert.equal(count(html, /class="gel-dot"/g), 2 * fuel.gelKm.length);
  assert.equal(count(html, /class="aid-dot"/g), 2 * (course.aidStations.length - fuel.gelKm.length));
  assert.equal(count(html, /class="hit"/g), 2 * plan.km.length);
  assert.doesNotMatch(html, BAD);
  for (const m of html.matchAll(/ d="([^"]+)"/g)) assert.doesNotMatch(m[1], /[A-Za-z]{2,}/);
});

test('per-km table has 43 rows in 5 section groups with the plan numbers', () => {
  const { plan, fuel, data } = make({ startDelaySec: 600 });
  const html = renderTable(plan, fuel, data);
  assert.equal(count(html, /class="km-row/g), 43);
  assert.equal(count(html, /class="group"/g), 5);
  for (const r of plan.km) {
    assert.ok(html.includes(formatTime(r.cumChipSec)) && html.includes(formatTime(r.cumGunSec)), `km ${r.km}`);
    assert.ok(html.includes(formatPace(r.paceSec)) && html.includes(formatPace(r.watchPaceSec)));
  }
  for (const s of plan.sections) assert.ok(html.includes(s.name) && html.includes(`${delta(s.deltaVsAvgSec)} 秒`), s.id);
});

test('section cards: 5 cards with headlines, points and every bottleneck once', () => {
  const { plan, fuel, data } = make();
  const html = renderSections(plan, fuel, data);
  assert.equal(count(html, /class="card section-card/g), 5);
  for (const s of plan.sections) {
    const st = strategy.sections[s.id];
    assert.ok(st, `strategy.sections.${s.id} exists`);
    assert.ok(html.includes(esc(st.headline)), s.id);
    for (const pt of st.points) assert.ok(html.includes(esc(pt)), pt.slice(0, 20));
  }
  assert.equal(count(html, /<li><span class="num strong">/g), course.bottlenecks.length);
});

test('a section without strategy text still renders', () => {
  const { plan, fuel, data } = make();
  const html = renderSections(plan, fuel, { ...data, strategy: { sections: {} } });
  assert.equal(count(html, /class="card section-card/g), 5);
  assert.doesNotMatch(html, BAD);
});

test('fueling: station rows, gel marks and totals follow the fuel plan', () => {
  const { plan, fuel, data } = make({ weightKg: 68 });
  const html = renderFueling(plan, fuel, data);
  assert.equal(count(html, /<tbody class="station/g), fuel.stations.length);
  assert.equal(count(html, /class="gel-yes"/g), fuel.gelCount);
  for (const s of fuel.stations) assert.ok(html.includes(s.clockTime) && html.includes(esc(s.place)), String(s.km));
  assert.ok(html.includes('204'), 'caffeine total for 68 kg');
  assert.doesNotMatch(html, /請輸入體重/);
  const split = `膠 ${Math.round(fuel.carbFromGelsPerHour)} g＋運動飲料約 ${Math.round(fuel.carbFromDrinkPerHour)} g（飲料是估計值）。目標 50～60 g/h`;
  assert.ok(html.includes(split), 'the carb total shows gels and sports drink apart');
});

test('fueling: an own carb target and its fill gels are named', () => {
  const { plan, fuel, data } = make({ carbPerHour: 60 });
  const html = renderFueling(plan, fuel, data);
  assert.ok(fuel.fillKm.length > 0);
  assert.ok(html.includes('目標 60 g/h'));
  assert.ok(html.includes(`另在 ${fuel.fillKm.map(String).join('、')} km 加膠`));
});

test('fueling: missing weight shows 請輸入體重 for exactly the three weight-based totals', () => {
  const { plan, fuel, data } = make();
  const html = renderFueling(plan, fuel, data);
  assert.equal(count(html, /class="need">請輸入體重/g), 3);
  assert.equal(count(html, /class="gel-yes"/g), 7);
  assert.ok(html.includes('400~600') && html.includes('300~600'));
  assert.doesNotMatch(html, BAD);
});

test('fueling: warnings from the fuel plan are shown', () => {
  const { plan, fuel, data } = make({ carbPerHour: 120, gelCarbG: 10 });
  assert.ok(fuel.warnings.length > 0);
  const html = renderFueling(plan, fuel, data);
  for (const w of fuel.warnings) assert.ok(html.includes(esc(w)));
});

test('contingency: one card per item with situation, signs, action, pace change, stop and confidence', () => {
  const { plan, fuel, data } = make();
  const html = renderContingency(plan, fuel, data);
  assert.equal(count(html, /class="card contingency/g), contingency.items.length);
  for (const c of contingency.items) {
    for (const f of ['situation', 'signs', 'action', 'paceChange']) assert.ok(html.includes(esc(c[f])), `${c.id}.${f}`);
    if (c.stopIf) assert.ok(html.includes(esc(c.stopIf)));
    assert.ok(html.includes(esc(c.confidence)));
  }
});

test('weather: race-window rows 05:00-10:00, fetch time, temp effect and rain gear', () => {
  const { plan, fuel, data } = make();
  const html = renderWeather(plan, fuel, data);
  const times = [...html.matchAll(/<th scope="row" class="num">(\d\d:\d\d)<\/th>/g)].map((m) => m[1]);
  assert.deepEqual(times, ['05:00', '06:00', '07:00', '08:00', '09:00', '10:00']);
  assert.ok(html.includes('2026-12-15 10:44'));
  assert.ok(plan.tempEffect && html.includes(`${plan.tempEffect.raceTempC.toFixed(1)}°C`));
  for (const item of strategy.gear.rain) assert.ok(html.includes(esc(item)));
});

test('weather: every hourly field null shows dashes, 無資料 for the temp effect, and still renders', () => {
  const { plan, fuel, data } = make({}, { ...baseData, weather: nullWeather });
  assert.equal(plan.tempEffect, null);
  const html = renderWeather(plan, fuel, data);
  assert.ok(html.includes('無資料'));
  assert.ok(html.includes('—'));
  assert.doesNotMatch(html, BAD);
  for (const b of blocks) assert.doesNotMatch(b.module.render(plan, fuel, data), BAD, b.id);
});

test('weather: a missing weather file does not break the block', () => {
  const { plan, fuel, data } = make({}, { ...baseData, weather: { hourly: [] } });
  const html = renderWeather(plan, fuel, data);
  assert.ok(html.includes('無資料'));
  assert.doesNotMatch(html, BAD);
});

test('inputs feedback lists plan warnings and the Vickers check only when present', () => {
  const none = make();
  assert.doesNotMatch(renderInputs(none.plan, none.fuel, none.data), /Vickers 預測全馬/);
  const withPred = make({ targetSec: 11400, halfSec: 5700, weeklyKm: 55 });
  const html = renderInputs(withPred.plan, withPred.fuel, withPred.data);
  assert.ok(withPred.plan.prediction);
  assert.match(html, /Vickers 預測全馬約/);
  for (const w of withPred.plan.warnings) assert.ok(html.includes(esc(w)));
});

test('strategy block shows headline, principles with confidence, and the fuel caution', () => {
  const { plan, fuel, data } = make();
  const html = renderStrategy(plan, fuel, data);
  assert.ok(html.includes(esc(strategy.headline)));
  assert.equal(count(html, /class="principle"/g), strategy.principles.length);
  assert.ok(html.includes(esc(strategy.fuelCaution)));
  assert.match(html, /信心 [高中低]/);
});

test('text from data is escaped', () => {
  const evil = { ...strategy, headline: '<script>alert(1)</script>', principles: [{ title: '<img src=x onerror=1>', text: 'a&b', evidence: '"q"', confidence: '中' }] };
  const { plan, fuel, data } = make({}, { ...baseData, strategy: evil });
  const html = renderStrategy(plan, fuel, data);
  assert.doesNotMatch(html, /<script|<img/);
  assert.ok(html.includes('&lt;script&gt;') && html.includes('a&amp;b'));
});

test('km formatting', () => {
  assert.equal(km(5), '5');
  assert.equal(km(20.4), '20.4');
  assert.equal(km(21.0975), '21.1');
  assert.equal(km(42.195), '42.195');
  assert.equal(km(25.98), '25.98');
  assert.equal(km(NaN), '—');
});
