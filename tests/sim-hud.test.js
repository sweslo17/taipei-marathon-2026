import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHud, clockText, distanceText, slopeOf, NOTABLE_GRADE_PCT } from '../sim/core/hud-model.js';
import { plan, fuel, course, strategy, route } from './sim-fixtures.js';

const hud = (km) => buildHud({ km, plan, fuel, course, strategy, deckM: route.pointAt(km).deckM });

test('clockText wraps past midnight and pads', () => {
  assert.equal(clockText(6 * 3600 + 30 * 60), '06:30:00');
  assert.equal(clockText(25 * 3600 + 5), '01:00:05');
});

test('distanceText: metres under a km (rounded to 10), km above', () => {
  assert.equal(distanceText(0.354), '350 公尺');
  assert.equal(distanceText(0.001), '10 公尺');
  assert.equal(distanceText(1.24), '1.2 公里');
});

test('HUD at the start: 0:00:00 chip, clock is gun + start delay, first road and section', () => {
  const h = hud(0);
  assert.equal(h.kmText, '0.00');
  assert.equal(h.chipText, '0:00:00');
  assert.equal(h.clockText, '06:31:00'); // 06:30 gun + 60 s delay
  assert.equal(h.road, '仁愛路四段');
  assert.equal(h.sectionId, 'city');
  assert.equal(h.sectionName, '起跑與古城');
  assert.equal(h.headline, strategy.sections.city.headline);
  assert.equal(h.nextAid.km, 5);
  assert.equal(h.nextAid.gel, fuel.gelKm.includes(5));
});

test('HUD at the finish: chip time is the target and there is no next aid station', () => {
  const h = hud(42.195);
  assert.equal(h.chipText, '3:27:30');
  assert.equal(h.sectionId, 'finish');
  assert.equal(h.nextAid, null);
  assert.equal(h.progress, 1);
});

test('HUD paces come from the plan row of the current km; the watch pace is faster than the marker pace', () => {
  const h = hud(17.3);
  const row = plan.km[17];
  assert.match(h.paceText, /^\d:\d\d$/);
  assert.match(h.watchPaceText, /^\d:\d\d$/);
  assert.ok(row.watchPaceSec < row.paceSec);
  assert.equal(hud(5).paceText, hud(5.9).paceText, 'same km row');
});

test('HUD on the viaduct: section, road, slower pace, gradient, deck height and the gel station ahead', () => {
  const h = hud(22.8);
  assert.equal(h.sectionId, 'viaduct');
  assert.equal(h.road, '環東大道（逆向）');
  assert.match(h.gradeText, /^\+3%$/); // 22.6 - 23.1 second climb, 3 %
  assert.match(h.deckText, /^高架 \+\d+ 公尺$/);
  assert.equal(h.nextAid.km, 25);
  assert.equal(h.nextAid.gel, true, 'the plan has a gel at 25 km');
  assert.equal(h.nextAid.text, '吃能量膠＋喝水');
  assert.match(h.nextAid.itemsText, /水、運動飲料/);
  const flat = hud(17.3);
  const toSec = (t) => Number(t.split(':')[0]) * 60 + Number(t.split(':')[1]);
  assert.ok(toSec(h.paceText) > toSec(flat.paceText), 'viaduct km is slower than a flat km');
  assert.equal(flat.deckText, '');
});

test('HUD gel flag follows the fuel plan, not the official gel stations', () => {
  assert.equal(hud(19.2).nextAid.km, 20);
  assert.equal(hud(19.2).nextAid.gel, true, 'the plan gel at 20 km is also an official gel station');
  assert.equal(hud(19.2).nextAid.text, '吃能量膠＋喝水');
  assert.equal(hud(19.2).nextAid.officialGel, true);
  assert.match(hud(19.2).nextAid.itemsText, /大會能量膠/);
  assert.equal(hud(24).nextAid.officialGel, false, 'no official gel at 25 km');
  assert.equal(hud(24).nextAid.gel, true, 'the plan eats a gel at 25 km all the same');
  assert.equal(hud(21).nextAid.km, 22.5);
  assert.equal(hud(21).nextAid.gel, false);
  assert.equal(hud(21).nextAid.text, '不吃膠，喝運動飲料');
  for (const s of fuel.stations) assert.equal(hud(s.km - 0.5).nextAid.gel, s.gel, `station ${s.km}`);
});

test('HUD clamps km outside the course', () => {
  assert.equal(hud(-3).kmText, '0.00');
  assert.equal(hud(50).kmText, '42.20');
});

test('HUD chip time rises with km and clock time follows chip time', () => {
  const parse = (t) => t.split(':').reduce((a, x) => a * 60 + Number(x), 0);
  let prev = -1;
  for (let km = 0; km <= 42; km += 3) {
    const h = hud(km);
    assert.ok(parse(h.chipText) > prev);
    prev = parse(h.chipText);
    assert.equal(parse(h.clockText), 6 * 3600 + 30 * 60 + 60 + parse(h.chipText));
  }
});

test('slope: a climb or a descent of 2 percent or more is named, the rest is flat', () => {
  assert.equal(NOTABLE_GRADE_PCT, 2);
  assert.deepEqual([slopeOf(4), slopeOf(2), slopeOf(1.99), slopeOf(0), slopeOf(-1.99), slopeOf(-2), slopeOf(-3.6)], ['up', 'up', 'flat', 'flat', 'flat', 'down', 'down']);
  assert.equal(hud(20.5).slope, 'up', 'the viaduct ramp');
  assert.equal(hud(26.2).slope, 'down', 'the way down');
  assert.equal(hud(10).slope, 'flat');
});
