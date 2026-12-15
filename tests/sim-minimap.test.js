import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMinimap, chooseKm, SAMPLE_KM, TICK_EVERY_KM, LABEL, LEG_SEPARATION_KM } from '../sim/core/minimap.js';
import { sectionAt } from '../src/domain/course.js';
import { route, fuel, course } from './sim-fixtures.js';

const BOX = { maxW: 240, maxH: 150, pad: 9 };
const model = buildMinimap({ route, sectionIdAt: (km) => sectionAt(course, km).id, stations: fuel.stations, box: BOX });

test('the drawing fits the box, keeps the shape of the course (north up) and has a margin all round', () => {
  assert.ok(model.w <= BOX.maxW && model.h <= BOX.maxH, `${model.w} x ${model.h}`);
  assert.ok(model.w === BOX.maxW || model.h === BOX.maxH, 'it uses the whole box in one direction');
  for (const s of model.samples) {
    assert.ok(s.x >= model.pad - 0.5 && s.x <= model.w - model.pad + 0.5, `x ${s.x}`);
    assert.ok(s.y >= model.pad - 0.5 && s.y <= model.h - model.pad + 0.5, `y ${s.y}`);
  }
  // the course is about 11.5 km wide and 5 km high: the drawing has that aspect, whatever the box
  const aspect = (model.w - 2 * model.pad) / (model.h - 2 * model.pad);
  assert.ok(aspect > 2.1 && aspect < 2.5, `aspect ${aspect}`);
  const tall = buildMinimap({ route, sectionIdAt: () => 'x', stations: [], box: { maxW: 200, maxH: 400, pad: 4 } });
  assert.ok(Math.abs((tall.w - 8) / (tall.h - 8) - aspect) < 0.1, 'the same shape in another box');
});

test('north is up: a point farther north has a smaller y, a point farther east has a larger x', () => {
  const a = model.project(121.5, 25.03);
  const north = model.project(121.5, 25.06);
  const east = model.project(121.55, 25.03);
  assert.ok(north.y < a.y && Math.abs(north.x - a.x) < 1e-6);
  assert.ok(east.x > a.x && Math.abs(east.y - a.y) < 1e-6);
  // metres are the same in both directions: 0.01 degree east is 0.0114 times what 0.01 degree north is... compare real distances
  const dx = (east.x - a.x) / ((121.55 - 121.5) * 111320 * Math.cos((25.03 * Math.PI) / 180));
  const dy = (a.y - north.y) / ((25.06 - 25.03) * 110574);
  assert.ok(Math.abs(dx / dy - 1) < 0.01, `px per metre east ${dx}, north ${dy}`);
});

test('the line has a vertex every 50 m, from km 0 to the finish, each with the section of its stretch', () => {
  assert.equal(model.samples[0].km, 0);
  assert.equal(model.samples.at(-1).km, route.totalKm);
  for (let i = 1; i < model.samples.length; i++) assert.ok(model.samples[i].km - model.samples[i - 1].km <= SAMPLE_KM + 1e-9);
  const ids = new Set(model.samples.map((s) => s.sectionId));
  assert.deepEqual([...ids].sort(), course.sections.map((s) => s.id).sort());
  assert.equal(model.samples[0].sectionId, course.sections[0].id);
  assert.equal(model.samples.at(-2).sectionId, course.sections.at(-1).id);
});

test('5 km ticks: 0 to 40 with labels, on the line, with a direction that points away from the middle', () => {
  assert.deepEqual(model.ticks.map((t) => t.km), [0, 5, 10, 15, 20, 25, 30, 35, 40]);
  assert.equal(TICK_EVERY_KM, 5);
  for (const t of model.ticks) {
    assert.equal(t.label, String(t.km));
    const p = model.at(t.km);
    assert.ok(Math.hypot(p.x - t.x, p.y - t.y) < 1e-6);
    assert.ok(Math.abs(Math.hypot(t.nx, t.ny) - 1) < 1e-9, 'unit normal');
    assert.ok(t.nx * (t.x - model.w / 2) + t.ny * (t.y - model.h / 2) >= -1e-9, `tick ${t.km} points inward`);
  }
});

test('the aid stations: all of them, on the line at their km, the gel ones marked', () => {
  assert.equal(model.aid.length, fuel.stations.length);
  assert.equal(model.aid.length, 15);
  const gel = model.aid.filter((a) => a.gel).map((a) => a.km);
  assert.deepEqual(gel, fuel.stations.filter((s) => s.gel).map((s) => s.km));
  assert.ok(gel.length > 0 && gel.length < model.aid.length);
  for (const a of model.aid) {
    const p = model.at(a.km);
    assert.ok(Math.hypot(p.x - a.x, p.y - a.y) < 0.6, `station at ${a.km} is ${Math.hypot(p.x - a.x, p.y - a.y)} px off the line`);
  }
});

test('the start, the finish and the two turnarounds are marked', () => {
  const kinds = model.markers.map((m) => m.kind);
  assert.equal(kinds.filter((k) => k === 'start').length, 1);
  assert.equal(kinds.filter((k) => k === 'finish').length, 1);
  assert.equal(kinds.filter((k) => k === 'turnaround').length, 2);
  const start = model.markers.find((m) => m.kind === 'start');
  const p0 = model.at(0);
  assert.ok(Math.hypot(start.x - p0.x, start.y - p0.y) < 1.5);
  const finish = model.markers.find((m) => m.kind === 'finish');
  const pe = model.at(route.totalKm);
  assert.ok(Math.hypot(finish.x - pe.x, finish.y - pe.y) < 1.5);
  for (const m of model.markers) assert.ok(m.label.length === 1);
});

test('at(km): the viewer position moves along the line, and the arrow points the way the line goes', () => {
  let prev = model.at(0);
  for (let km = 0.1; km <= route.totalKm; km += 0.1) {
    const p = model.at(km);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.angleRad));
    assert.ok(Math.hypot(p.x - prev.x, p.y - prev.y) < 3, `a 100 m step is ${Math.hypot(p.x - prev.x, p.y - prev.y)} px at km ${km}`);
    prev = p;
  }
  // heading east along the first stretch: the line goes right, the arrow's angle is near 0 or the line's own direction
  const a = model.at(2);
  const b = model.at(2.2);
  const lineAngle = Math.atan2(b.y - a.y, b.x - a.x);
  const diff = Math.abs(Math.atan2(Math.sin(a.angleRad - lineAngle), Math.cos(a.angleRad - lineAngle)));
  assert.ok(diff < 0.6, `arrow ${a.angleRad} vs line ${lineAngle}`);
  assert.ok(Number.isFinite(model.at(route.totalKm).angleRad), 'also at the finish');
  assert.deepEqual(model.at(-5), model.at(0), 'km is clamped');
  assert.deepEqual(model.at(99), model.at(route.totalKm));
});

test('nearestKm: a click on the line gives its km, a click far from the line gives nothing', () => {
  for (const km of [1, 7.3, 15, 24.6, 33, 41]) {
    const p = model.at(km);
    const hit = model.nearestKm(p.x, p.y, { nearKm: km });
    assert.ok(hit, `km ${km}`);
    assert.ok(Math.abs(hit.km - km) < 0.3, `asked km ${km}, got ${hit.km}`);
    assert.ok(hit.distPx < 0.5);
  }
  assert.equal(model.nearestKm(-50, -50), null);
  assert.equal(model.nearestKm(model.w / 2, model.h + 80, { maxPx: 10 }), null);
  // a little off the line still hits
  const p = model.at(12);
  assert.ok(model.nearestKm(p.x + 3, p.y + 2, { nearKm: 12 }));
});

test('nearestKm on a stretch the course runs twice: the km closest to the viewer wins', () => {
  // find a pair of kms far apart that are drawn within 1.5 px of each other (the course doubles back: about km 25.5 and 29)
  let pair = null;
  for (let a = 0; a < 40 && !pair; a += 0.25) {
    const pa = model.at(a);
    for (let b = a + 3; b <= route.totalKm; b += 0.25) {
      const pb = model.at(b);
      if (Math.hypot(pa.x - pb.x, pa.y - pb.y) < 1.5) {
        pair = [a, b];
        break;
      }
    }
  }
  assert.ok(pair, 'the course has stretches that overlap on the drawing');
  const [a, b] = pair;
  const pa = model.at(a);
  const nearA = model.nearestKm(pa.x, pa.y, { nearKm: a + 0.5 });
  const nearB = model.nearestKm(pa.x, pa.y, { nearKm: b - 0.5 });
  assert.ok(Math.abs(nearA.km - a) < 1.5, `viewer near ${a}: got ${nearA.km}`);
  assert.ok(Math.abs(nearB.km - b) < 1.5, `viewer near ${b}: got ${nearB.km}`);
  assert.ok(Math.abs(nearA.km - nearB.km) >= 2.5, 'the two answers differ');
  // without a viewer km, the nearest point wins
  assert.ok(model.nearestKm(pa.x, pa.y));
});

test('runs: the solid part is the part with km up to the viewer, by km and not by place on the screen', () => {
  assert.deepEqual(model.runs(0), []);
  for (const km of [0.5, 9.99, 10, 21.3, 30, 42.195]) {
    const runs = model.runs(km);
    assert.ok(runs.length >= 1);
    const last = runs.at(-1).points.at(-1);
    const here = model.at(km);
    assert.ok(Math.hypot(last.x - here.x, last.y - here.y) < 1e-6, `the run ends at the viewer (${km})`);
    // consecutive runs join, and the section ids follow the course
    for (let i = 1; i < runs.length; i++) {
      const prevEnd = runs[i - 1].points.at(-1);
      assert.ok(Math.hypot(prevEnd.x - runs[i].points[0].x, prevEnd.y - runs[i].points[0].y) < 1e-6);
      assert.notEqual(runs[i].sectionId, runs[i - 1].sectionId);
    }
    assert.equal(runs[0].sectionId, 'city');
    assert.equal(runs.at(-1).sectionId, sectionAt(course, Math.max(0, km - 1e-6)).id);
  }
  // the points of a run at km 5 are a subset of the points at km 30: progress only grows
  const early = model.runs(5).flatMap((r) => r.points);
  const late = model.runs(30).flatMap((r) => r.points);
  for (let i = 0; i < early.length - 1; i++) assert.deepEqual(late[i], early[i]);
  // the number of points matches the km, not the position: km 30 has more than km 20, though the course doubles back
  const count = (km) => model.runs(km).reduce((n, r) => n + r.points.length, 0);
  assert.ok(count(30) > count(20) && count(20) > count(10));
});

test('the model is the same every time (no randomness, no clock)', () => {
  const again = buildMinimap({ route, sectionIdAt: (km) => sectionAt(course, km).id, stations: fuel.stations, box: BOX });
  assert.deepEqual(again.samples, model.samples);
  assert.deepEqual(again.ticks, model.ticks);
});

test('the tick labels do not overlap each other, stay inside the drawing, and keep off the line when there is room', () => {
  const sizes = [{ maxW: 300, maxH: 160, pad: 9 }, { maxW: 250, maxH: 130, pad: 8 }, { maxW: 156, maxH: 90, pad: 8 }];
  for (const box of sizes) {
    const m = buildMinimap({ route, sectionIdAt: (km) => sectionAt(course, km).id, stations: fuel.stations, box });
    const rects = m.ticks.map((t) => {
      assert.ok(Number.isFinite(t.lx) && Number.isFinite(t.ly), 'every tick has a label position');
      const lw = LABEL.charW * t.label.length + LABEL.pad;
      return { t, x0: t.lx - lw / 2, x1: t.lx + lw / 2, y0: t.ly - LABEL.h / 2, y1: t.ly + LABEL.h / 2 };
    });
    for (const r of rects) {
      assert.ok(r.x0 >= 0 && r.x1 <= m.w && r.y0 >= 0 && r.y1 <= m.h, `label ${r.t.label} is outside the ${m.w}x${m.h} drawing`);
      assert.ok(Math.hypot(r.t.lx - r.t.x, r.t.ly - r.t.y) <= 26, `label ${r.t.label} is far from its tick`);
    }
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0, `labels ${a.t.label} and ${b.t.label} overlap (${box.maxW} px box)`);
      }
    }
    const clear = rects.filter((r) => m.samples.every((s) => Math.hypot(s.x - r.t.lx, s.y - r.t.ly) >= LABEL.routeGapPx - 0.01)).length;
    assert.ok(clear >= rects.length - 3, `${clear} of ${rects.length} labels are clear of the line (${box.maxW} px box)`);
  }
});

test('nearestKm lists the other legs under the point, one km each; a single leg has none', () => {
  const single = model.at(2);
  assert.deepEqual(model.nearestKm(single.x, single.y, { nearKm: 2 }).others, []);
  const spot = model.at(25.75);
  const hit = model.nearestKm(spot.x, spot.y, { nearKm: 25.75 });
  assert.ok(hit.others.length >= 1, 'the doubled stretch has another leg');
  assert.ok(hit.others.some((km) => Math.abs(km - 29) < 1.5), `others ${hit.others}`);
  for (const km of hit.others) assert.ok(Math.abs(km - hit.km) >= LEG_SEPARATION_KM);
  assert.equal(new Set(hit.others.map((km) => km.toFixed(0))).size, hit.others.length, 'one per leg');
});

test('chooseKm: a click goes to the leg near the viewer; a second click on the same place goes to the next leg, round and round', () => {
  const hit = { km: 25.7, others: [29.05] };
  assert.equal(chooseKm(hit, 10), 25.7, 'the viewer is far away: the nearest leg');
  assert.equal(chooseKm(hit, 25.5), 25.7, 'the viewer is a little before it: go there');
  assert.equal(chooseKm(hit, 25.7), 29.05, 'the viewer is there already: the other leg');
  assert.equal(chooseKm({ km: 29.05, others: [25.7] }, 29.05), 25.7, 'and back again');
  assert.equal(chooseKm({ km: 5, others: [] }, 5), 5, 'one leg only: stay');
  const three = { km: 10, others: [20, 30] };
  assert.equal(chooseKm(three, 10), 20);
  assert.equal(chooseKm({ km: 20, others: [10, 30] }, 20), 30);
  assert.equal(chooseKm({ km: 30, others: [10, 20] }, 30), 10);
});
