import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, stationSpec, buildStationSpecs, itemsText, foodText, planText, contentsLine, signsFor, allCompact } from '../sim/core/aid-signs.js';
import { ICONS, iconFor } from '../sim/core/aid-icons.js';
import { fuel, course } from './sim-fixtures.js';

const specs = buildStationSpecs(fuel.stations);
const at = (km) => specs.find((s) => s.km === km);

test('there is one spec per station, from the official table in course.json', () => {
  assert.equal(specs.length, 15);
  assert.deepEqual(specs.map((s) => s.km), course.aidStations.map((a) => a.km));
});

test('the contents come from the official table: 5 km has water and sports drink only', () => {
  assert.deepEqual(at(5).items.map((i) => i.kind), ['water', 'sports']);
  assert.equal(itemsText(at(5)), '水、運動飲料');
});

test('7.5 and 12.5 km have a sponge, 12.5 km has food, 15 km has salt candy', () => {
  assert.ok(at(7.5).items.some((i) => i.kind === 'sponge'));
  assert.ok(at(12.5).items.some((i) => i.kind === 'sponge') && at(12.5).items.some((i) => i.kind === 'food'));
  assert.ok(at(15).items.some((i) => i.kind === 'salt'));
  assert.ok(!at(12.5).items.some((i) => i.kind === 'salt'));
});

test('the official gel is at 20 and 30 km only; the plan gel is a different thing', () => {
  const official = specs.filter((s) => s.officialGel).map((s) => s.km);
  assert.deepEqual(official, [20, 30]);
  assert.ok(!at(25).officialGel && !at(25).items.some((i) => i.kind === 'gel'), 'no official gel at 25 km');
  assert.equal(at(20).items.at(-1).kind !== 'gel', true, 'toilet or medical may follow');
  assert.ok(at(20).items.some((i) => i.kind === 'gel' && i.label === '大會能量膠'));
  const plan = specs.filter((s) => s.plan.gel).map((s) => s.km);
  assert.deepEqual(plan, fuel.gelKm, 'the plan gels are fuel.gelKm');
});

test('the tone separates the plan gel, the official gel and a plain station', () => {
  for (const s of specs) {
    const want = s.plan.gel ? 'plan-gel' : s.officialGel ? 'official-gel' : 'plain';
    assert.equal(s.tone, want, `${s.km}`);
  }
  assert.ok(new Set(specs.map((s) => s.tone)).size >= 2);
});

test('the drink tag follows fuel.stations[].drink', () => {
  for (const [i, st] of fuel.stations.entries()) {
    assert.equal(specs[i].plan.drink, st.drink === 'water' ? 'water' : 'sports');
    assert.equal(specs[i].plan.drinkText, st.drink === 'water' ? '喝水' : '喝運動飲料');
  }
  const gelStation = specs.find((s) => s.plan.gel);
  assert.equal(planText(gelStation), `吃膠＋${gelStation.plan.drinkText}`);
  assert.equal(planText({ plan: { gel: false, drinkText: '喝運動飲料' } }), '喝運動飲料');
});

test('toilet and medical flags are kept', () => {
  assert.ok(at(10).items.some((i) => i.kind === 'toilet') && at(10).items.some((i) => i.kind === 'medical'));
  assert.ok(!at(5).items.some((i) => i.kind === 'toilet'));
});

test('the food list is short on a sign and full in the spec', () => {
  assert.equal(at(5).food.length, 0);
  assert.equal(foodText(at(5)), '');
  assert.ok(at(20).food.length >= 8);
  assert.match(foodText(at(20)), /^香蕉、小番茄、巧克力餅乾 等 \d+ 種$/);
  assert.equal(foodText({ food: ['香蕉', '小番茄'] }), '香蕉、小番茄');
});

test('the contents line is plain text and names the food', () => {
  const line = contentsLine(at(20));
  assert.match(line, /^水、運動飲料/);
  assert.match(line, /食物（香蕉/);
  assert.match(line, /大會能量膠/);
  assert.equal(contentsLine(at(5)), '水、運動飲料');
});

test('every item kind has an icon, and an icon is inline SVG without outside links', () => {
  for (const it of ITEMS) {
    const svg = iconFor(it.kind);
    assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), it.kind);
    assert.ok(!/https?:|href=|<image|<img/i.test(svg), `${it.kind} loads nothing`);
  }
  assert.equal(iconFor('nothing'), '');
  assert.equal(Object.keys(ICONS).length, ITEMS.length);
});

test('signsFor: the next station ahead is big, a far one is not shown, a near second one is small', () => {
  assert.deepEqual(signsFor(specs, 4.8).map((x) => [x.spec.km, x.mode]), [[5, 'big']]);
  assert.deepEqual(signsFor(specs, 2.0), [], '3 km away: nothing yet');
  const close = [{ km: 10, plan: {}, items: [] }, { km: 10.6, plan: {}, items: [] }];
  assert.deepEqual(signsFor(close, 9.8).map((x) => [x.spec.km, x.mode]), [[10, 'big'], [10.6, 'compact']]);
});

test('signsFor: a station just passed stays big for a moment, then the sign is gone until the next one is near', () => {
  assert.equal(signsFor(specs, 5.05)[0].spec.km, 5);
  assert.equal(signsFor(specs, 5.05)[0].mode, 'big');
  assert.deepEqual(signsFor(specs, 5.2), []);
  assert.equal(signsFor(specs, 7.2)[0].spec.km, 7.5);
  assert.deepEqual(signsFor(specs, 41), []);
});

test('the overview shows all 15 stations in compact form', () => {
  const all = allCompact(specs);
  assert.equal(all.length, 15);
  assert.ok(all.every((x) => x.mode === 'compact'));
});
