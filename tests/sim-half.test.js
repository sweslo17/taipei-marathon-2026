// The 3D page for the second race, the half marathon: the pure core runs on the half data (data/half/) and the full marathon
// behaves as before. The tables of the full marathon are checked in the other sim-*.test.js files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { half, plan as fullPlan, course as fullCourse, route as fullRoute, placed as fullPlaced } from './sim-fixtures.js';
import { loadPlan } from '../sim/inputs.js';
import { pageTitle, faviconHref } from '../sim/core/page-text.js';
import { renderHudSite, renderHudPill } from '../sim/site-ui.js';
import {
  createPack, packAt, densityAt, poolDensityAt, hasPacers, PACK_TABLES, DENSITY_KNOTS, OVERTAKER_KNOTS, WALKER_KNOTS, OPPOSITE_KNOTS, WINDOW,
} from '../sim/core/pack.js';
import { buildRunnerMesh, RACE_BIB } from '../sim/core/runner-scene.js';
import { MeshBuilder } from '../sim/core/mesh.js';
import { buildCues, captionAt } from '../sim/core/cues.js';
import { CURATED, curatedFor, sourceOf, ONE_LINE_EM, MAX_SHORT_EM } from '../sim/core/cue-short.js';
import { emWidth } from '../sim/core/text-fit.js';
import { buildEvents, activeEvents } from '../sim/core/events.js';
import { buildStationSpecs } from '../sim/core/aid-signs.js';
import { buildHud, finishSummary, scrubText } from '../sim/core/hud-model.js';
import { buildPois, createTour } from '../sim/core/tour.js';
import { showCentre, finaleState, finaleCamera, ROAD_SHOW_AHEAD_M, SKY } from '../sim/core/finale.js';
import { fireworksAt, duskAt, teaserFromKm, TEASER } from '../sim/core/fireworks.js';
import { cameraFor, VIEWS } from '../sim/core/camera-rig.js';
import { buildHeadingTable } from '../sim/core/heading.js';
import { bearingDeg, haversineM, localFrame, angleDiffDeg } from '../sim/core/geo.js';
import { withFinishArch, validateLandmarks, headingOf } from '../sim/core/landmarks.js';
import { validateCheerSpots } from '../sim/core/crowd.js';
import { SECTION_COLORS } from '../sim/core/palette.js';
import { buildMinimap } from '../sim/core/minimap.js';
import { buildStatics } from '../sim/core/scene-statics.js';
import { buildRibbon, buildDeck } from '../sim/core/scene-data.js';
import { sectionAt } from '../src/domain/course.js';

const { course, route, plan, fuel, strategy, placed, cheerData, turnarounds } = half;
const TOTAL = course.distanceKm;
const FULL_ONLY = /環東|河濱|田徑場|小巨蛋|水門|迎風|塔悠|42\.195/; // places and distances that only the full course has

// ---- the page: race, data, links ------------------------------------------------------------------------------------

test('the page loads the data of the race in the URL, the full marathon without one', () => {
  const none = loadPlan('');
  assert.equal(none.race, 'full');
  assert.equal(none.data.course.distanceKm, 42.195);
  assert.equal(none.query, '', 'the full marathon is the default: no race in the query');
  const h = loadPlan('?race=half');
  assert.equal(h.race, 'half');
  assert.equal(h.data.course.distanceKm, TOTAL);
  assert.equal(h.plan.km.length, 22, 'the plan is the half marathon plan');
  assert.equal(h.plan.targetSec, 6000);
  assert.ok(h.fuel.stations.length === 7);
});

test('the query of a half marathon page carries the race and the inputs, also when the inputs were rejected', () => {
  assert.equal(loadPlan('?race=half&target=1:45:00').plan.targetSec, 6300, '?target= wins over the saved inputs');
  assert.equal(loadPlan('?race=half&target=1:45:00').query, 'race=half&t=1%3A45%3A00');
  assert.equal(loadPlan('?t=1:50:00&race=half').plan.targetSec, 6600, 'the shared inputs of the info page work here');
  const bad = loadPlan('?race=half&target=zz');
  assert.match(bad.notice, /1:40:00/, 'the notice names the default of the half marathon');
  assert.equal(bad.query, 'race=half');
  assert.equal(loadPlan('?target=3:20:00').query, 't=3%3A20%3A00', 'the full marathon links stay as they were');
});

test('the site row has the race switch, and every link to the info page carries the race', () => {
  const html = renderHudSite({ targetSec: 6300, query: 'race=half', race: 'half' }, 'top');
  assert.match(html, /<nav class="race-switch"/);
  assert.match(html, /<span class="race-opt" data-race="half" aria-current="true">半馬/, 'the race on the page is marked and is not a link');
  assert.match(html, /<a class="race-opt" data-race="full" href="index\.html\?race=full">全馬/, 'the other race links to this page');
  for (const m of html.matchAll(/<a[^>]*href="(\.\.\/index\.html[^"]*)"/g)) assert.match(m[1], /\?race=half/, `a link to the info page: ${m[1]}`);
  assert.equal([...html.matchAll(/href="\.\.\/index\.html/g)].length, 3, 'the title, the info tab and the target time all link to the info page');
  assert.match(html, /class="hud-target" href="\.\.\/index\.html\?race=half#inputs"/);
  assert.match(renderHudPill({ query: 'race=half' }), /href="\.\.\/index\.html\?race=half"/);
  const sheet = renderHudSite({ targetSec: 6300, query: 'race=half', race: 'half' }, 'body');
  assert.match(sheet, /class="hud-site hud-site-body"/);
  assert.match(sheet, /<nav class="race-switch"/, 'the phone sheet has the switch too');
  const full = renderHudSite({ targetSec: 12450, query: '', race: 'full' }, 'top');
  assert.match(full, /<span class="race-opt" data-race="full" aria-current="true">全馬/);
  assert.match(full, /<a class="race-opt" data-race="half" href="index\.html\?race=half">半馬/);
  assert.doesNotMatch(full.replace(/data-race="half" href="index\.html\?race=half"/, ''), /race=half/, 'the full marathon page links stay without a race');
});

test('the tab title and the icon name the race', () => {
  assert.equal(pageTitle('full'), '2026 臺北馬拉松 3D 賽道模擬');
  assert.equal(pageTitle('half'), '2026 臺北馬拉松 半馬 3D 賽道模擬');
  assert.equal(pageTitle('nope'), pageTitle('full'));
  assert.match(decodeURIComponent(faviconHref(42.195)), />42<\/text>/);
  assert.match(decodeURIComponent(faviconHref(TOTAL)), />21<\/text>/);
  assert.match(faviconHref(TOTAL), /^data:image\/svg\+xml,/);
});

test('the scrubber text takes the length from the course', () => {
  assert.equal(scrubText(0, TOTAL), '0.0 / 21.0975 公里');
  assert.equal(scrubText(12.34, fullCourse.distanceKm), '12.3 / 42.195 公里');
});

// ---- the route ------------------------------------------------------------------------------------------------------

test('route model: the half route runs from the start to the finish, with the points of the half course', () => {
  assert.ok(Math.abs(route.totalKm - 21.0975) < 1e-9);
  assert.equal(route.pointsOfKind('start').length, 1);
  assert.equal(route.pointsOfKind('finish').length, 1);
  assert.equal(route.pointsOfKind('aid').length, 7);
  assert.deepEqual(route.pointsOfKind('turnaround').map((p) => p.km), [5.811]);
  assert.equal(route.pointsOfKind('floodgate').length, 0, 'the half has no flood gate');
  const finish = route.pointsOfKind('finish')[0];
  assert.ok(haversineM([finish.lon, finish.lat], [route.pointAt(TOTAL).lon, route.pointAt(TOTAL).lat]) < 5, 'the finish point is the end of the line');
  assert.ok(Math.abs(angleDiffDeg(bearingDeg(...[route.pointAt(TOTAL - 0.05), route.pointAt(TOTAL)].map((p) => [p.lon, p.lat])), 270)) < 8, 'it finishes heading west on Nanjing East Road');
});

test('route model: the bridge decks are raised, the Mai-shuai bridge to about 9 m, the Zhongshan bridge to about 6 m', () => {
  const peak = (from, to) => Math.max(...Array.from({ length: 81 }, (_, i) => route.pointAt(from + ((to - from) * i) / 80).deckM));
  assert.ok(Math.abs(peak(18.8, 19.7) - 9) < 0.2, `Mai-shuai ${peak(18.8, 19.7)}`);
  assert.ok(peak(10.6, 11.3) > 5 && peak(10.6, 11.3) < 7, `Zhongshan ${peak(10.6, 11.3)}`);
  assert.equal(route.pointAt(3).deckM, 0);
  assert.equal(route.pointAt(20.5).deckM, 0);
  const deck = buildDeck(route);
  assert.ok(deck.features.length > 20, 'the two bridges get a deck');
});

test('the ribbon of the half marathon is coloured in every section, and all four section ids have a colour', () => {
  const ribbon = buildRibbon(route, (km) => sectionAt(course, km).id);
  const ids = new Set(ribbon.features.map((f) => f.properties.sectionId));
  assert.deepEqual([...ids].sort(), ['city', 'dazhi', 'finish', 'north']);
  for (const f of ribbon.features) assert.equal(f.properties.color, SECTION_COLORS[f.properties.sectionId]);
  for (const c of [fullCourse, course]) for (const s of c.sections) assert.ok(SECTION_COLORS[s.id], `a colour for ${s.id}`);
  assert.equal(new Set(Object.values(SECTION_COLORS)).size, Object.keys(SECTION_COLORS).length, 'no two sections share a colour');
});

test('the minimap and the statics build from the half route', () => {
  const model = buildMinimap({ route, sectionIdAt: (km) => sectionAt(course, km).id, stations: fuel.stations, box: { maxW: 240, maxH: 150, pad: 9 } });
  assert.ok(Math.abs(model.totalKm - TOTAL) < 1e-9);
  assert.ok(model.samples.every((s) => Number.isFinite(s.x) && Number.isFinite(s.y)));
  assert.equal(model.aid.length, 7);
  const ids = buildStatics({ route, placed, stations: fuel.stations }).map((m) => m.id);
  assert.ok(ids.includes('lm:finish-arch') && ids.includes('lm:start-arch'));
  assert.ok(!ids.includes('lm:stadium'));
  assert.equal(ids.filter((id) => id.startsWith('aid:')).length, 7);
});

// ---- landmarks ------------------------------------------------------------------------------------------------------

test('the half landmark list has no finish arch in its file: the code puts one on the finish line', () => {
  const arch = placed.find((l) => l.model === 'arch_finish');
  assert.ok(arch && arch.id === 'finish-arch' && arch.kind === 'arch');
  assert.ok(Math.abs(arch.km - TOTAL) < 1e-9 && arch.distM === 0);
  const end = route.pointAt(TOTAL);
  assert.ok(haversineM([arch.lon, arch.lat], [end.lon, end.lat]) < 0.01);
  assert.ok(Math.abs(angleDiffDeg(arch.headingDeg, route.bearingAhead(TOTAL - 0.02, 0.01))) < 1, 'it stands across the road');
  assert.deepEqual(validateLandmarks(placed.map(({ headingDeg, hasModel, deckM, ...lm }) => lm), TOTAL), []);
  assert.equal(placed.at(-1).id, 'finish-arch', 'still sorted by km');
});

test('withFinishArch leaves a list that has a finish arch alone (the full marathon), and does not change the list it is given', () => {
  const fullList = fullPlaced.map(({ headingDeg, hasModel, deckM, ...lm }) => lm);
  assert.equal(withFinishArch(fullList, fullRoute), fullList);
  assert.equal(fullList.filter((l) => l.model === 'arch_finish').length, 1);
  const noArch = fullList.filter((l) => l.model !== 'arch_finish');
  const out = withFinishArch(noArch, fullRoute);
  assert.equal(out.length, noArch.length + 1);
  assert.equal(noArch.length, fullList.length - 1, 'the input list is not changed');
  assert.ok(Math.abs(angleDiffDeg(headingOf(out.at(-1), fullRoute), 180)) < 180);
});

test('the half cheer spots are inside the course (to 10 m) and none stands in a quiet zone of the half course', () => {
  // data/half/cheer-spots.json: the last spot ends at 21.1 km, and the file still lists the viaduct, which only the full course has.
  const quiet = (cheerData.quiet ?? []).filter((q) => q.fromKm < TOTAL);
  assert.deepEqual(validateCheerSpots({ spots: cheerData.spots, quiet }, TOTAL + 0.01).filter((p) => !/viaduct-quiet/.test(p)), []);
  assert.ok(cheerData.spots.every((s) => s.toKm <= TOTAL + 0.01));
});

// ---- the pack -------------------------------------------------------------------------------------------------------

const pack = createPack(2026);
const half3 = (km, targetSec = plan.targetSec) => packAt({ km, pack, totalKm: TOTAL, tables: PACK_TABLES.half, targetSec });
const count = (list, pool) => list.filter((r) => r.pool === pool).length;

test('half marathon pack: packed until 樂群一路 (about km 15), then it opens out, and fills up again at the finish', () => {
  const d = (km) => densityAt(km, PACK_TABLES.half);
  assert.ok(d(0.5) >= 0.55, 'very dense at the start: 19,000 runners on one gun');
  for (const km of [3, 6, 10, 14.9]) assert.ok(d(km) >= 0.2, `still dense at ${km}`);
  assert.ok(d(16) < 0.5 * d(14.9), 'the crowd thins after 樂群一路');
  assert.ok(d(18) < 0.1);
  assert.ok(d(21) > d(18), 'the last straight is crowded again');
  assert.ok(count(half3(0.5), 'main') > 2 * count(half3(18), 'main'));
  assert.ok(d(14) > d(5) * 0.5 && d(14) > 2 * d(17.5), 'dense to about 15 km, then sparse');
});

test('half marathon pack: slower full marathon runners share the road from km 7.1 to 17.36, and no earlier or later', () => {
  for (let km = 0.1; km < TOTAL; km += 0.23) {
    const slow = count(half3(km), 'slow');
    if (km < 7.1 || km > 17.36) assert.equal(slow, 0, `no full marathon runners at ${km}`);
  }
  assert.ok(count(half3(10), 'slow') > 0 && count(half3(15), 'slow') > 0);
  assert.equal(poolDensityAt('slow', 7.0, PACK_TABLES.half), 0);
  assert.equal(poolDensityAt('slow', 17.4, PACK_TABLES.half), 0);
  const along = (slot, km) => slot.a0 + slot.v * km * 1000;
  for (const slot of pack.slow.slice(0, 10)) assert.ok(along(slot, 10.2) < along(slot, 10), 'the viewer gains on them: they are slower');
});

test('half marathon pack: full marathon runners run on the other carriageway of 南京東路, from km 19.71', () => {
  for (let km = 0.1; km < TOTAL; km += 0.23) if (km < 19.71) assert.equal(count(half3(km), 'opp'), 0, `no opposite flow at ${km}`);
  assert.ok(count(half3(20.5), 'opp') > 0 && count(half3(21), 'opp') > 0);
  for (const r of half3(20.6).filter((x) => x.pool === 'opp')) assert.ok(r.lateral >= 10 && r.lateral <= 23, 'beyond the median');
});

test('half marathon pack: no overtakers from the half field, no walkers, no pace group', () => {
  for (let km = 0.1; km < TOTAL; km += 0.37) {
    const list = half3(km);
    assert.equal(count(list, 'over'), 0, `no overtaking half runners at ${km}`);
    assert.equal(count(list, 'walk'), 0);
    assert.equal(count(list, 'pacer') + count(list, 'pace-follower'), 0);
  }
  assert.equal(hasPacers(12600, PACK_TABLES.half), false, 'the half has no pacers, not even for a 3:30 target');
  assert.equal(count(half3(12, 12600), 'pacer'), 0);
  assert.equal(hasPacers(12600), true, 'the full marathon keeps its 3:30 group');
});

test('half marathon pack: nobody is placed past the finish, and the runners know their race', () => {
  for (const km of [0, 0.001, 20, 21.09, TOTAL]) for (const r of half3(km)) assert.ok(r.kmAbs >= 0 && r.kmAbs <= TOTAL, `${km}: ${r.kmAbs}`);
  const list = half3(10);
  assert.ok(list.filter((r) => r.pool === 'main').every((r) => r.race === 'half'));
  assert.ok(list.filter((r) => r.pool === 'slow').every((r) => r.race === 'full'));
  assert.ok(half3(20.6).filter((r) => r.pool === 'opp').every((r) => r.race === 'full'));
  const fullList = packAt({ km: 15, pack, totalKm: 42.195, tables: PACK_TABLES.full, targetSec: 12450 });
  assert.ok(fullList.filter((r) => r.pool === 'main' || r.pool === 'walk').every((r) => r.race === 'full'));
  assert.ok(fullList.filter((r) => r.pool === 'over').every((r) => r.race === 'half'), 'the half runners of the full marathon');
  assert.throws(() => packAt({ km: 1, pack, tables: PACK_TABLES.half }), /totalKm/, 'the length of the course is required');
});

test('the full marathon pack is as it was: the same tables, the same runners', () => {
  assert.equal(PACK_TABLES.full.density, DENSITY_KNOTS);
  assert.equal(PACK_TABLES.full.pools.over, OVERTAKER_KNOTS);
  assert.equal(PACK_TABLES.full.pools.walk, WALKER_KNOTS);
  assert.equal(PACK_TABLES.full.pools.opp, OPPOSITE_KNOTS);
  assert.deepEqual(DENSITY_KNOTS.at(-1), [42.195, 0.04]);
  assert.deepEqual(OPPOSITE_KNOTS, [[40.1, 0], [40.4, 0.2], [41.8, 0.2], [42.0, 0]]);
  assert.equal(densityAt(20.4), densityAt(20.4, PACK_TABLES.full));
  assert.deepEqual(Object.keys(pack), ['main', 'over', 'walk', 'opp', 'slow'], 'the new pool comes last: the others get the same random numbers');
  // a pool of the full marathon is drawn from the same traits whatever the tables
  const a = packAt({ km: 35, pack, totalKm: 42.195, targetSec: 12450 });
  assert.deepEqual(a, packAt({ km: 35, pack, totalKm: 42.195, tables: PACK_TABLES.full, targetSec: 12450 }));
  assert.ok(count(a, 'walk') > 0 && count(a, 'slow') === 0, 'no half marathon pool in the full marathon');
});

test('the runner mesh of the half marathon draws the pack, the other race in its own bib colour, and stands nobody past the line', () => {
  const origin = route.pointAt(12);
  const mb = new MeshBuilder(40000);
  const stats = buildRunnerMesh(mb, { route, km: 12, origin, camera: origin, pack, tables: PACK_TABLES.half, targetSec: plan.targetSec, animTime: 0.3 });
  assert.ok(stats.drawn > 10);
  assert.equal(stats.pacer, null);
  const end = route.pointAt(TOTAL);
  const atLine = buildRunnerMesh(new MeshBuilder(40000), { route, km: TOTAL, origin: end, camera: end, pack, tables: PACK_TABLES.half, targetSec: plan.targetSec, animTime: 0 });
  assert.ok(atLine.drawn > 0 && atLine.self);
  assert.notEqual(RACE_BIB.half, RACE_BIB.full);
});

// ---- cues and captions ----------------------------------------------------------------------------------------------

const cues = buildCues({ race: 'half', strategy, course, fuel, plan, landmarks: placed, cheerSpots: cheerData.spots, turnarounds });
const PROSE = new Set(['strategy', 'bottleneck', 'general']);
const numbersOf = (text) => text.match(/\d+(?:\.\d+)?/g) ?? [];

test('half cues: every note of the half strategy and every half bottleneck has exactly one curated short wording, and none is stale', () => {
  assert.ok(cues.length > 45);
  for (const c of cues.filter((x) => PROSE.has(x.kind))) assert.equal(curatedFor(c, 'half').length, 1, `entries for: ${sourceOf(c)}`);
  for (const e of CURATED.half) assert.ok(cues.some((c) => PROSE.has(c.kind) && sourceOf(c).startsWith(e.at)), `stale entry: ${e.at}`);
  assert.equal(new Set(CURATED.half.map((e) => e.at)).size, CURATED.half.length, 'the keys are unique');
});

test('half cues: the short forms fit the phone band, read as an action, and carry only numbers of their own source', () => {
  for (const c of cues) {
    assert.ok(c.short && c.brief && c.bare && ['urgent', 'info'].includes(c.tone) && c.icon, c.text);
    assert.doesNotMatch(c.short, /[{}]|undefined|NaN|…/, c.short);
    assert.ok(emWidth(c.short) <= MAX_SHORT_EM, `${c.short}: ${emWidth(c.short).toFixed(1)} em`);
    if (PROSE.has(c.kind)) assert.ok(c.short.length < (c.raw ?? c.text).length, `${c.short} vs ${c.text}`);
    const allowed = new Set([...numbersOf(c.text), ...numbersOf(c.raw ?? ''), String(Number(c.km.toFixed(1))), String(Number(c.endKm.toFixed(1))), (c.endKm - c.km).toFixed(1), ...numbersOf(c.timeText ?? '')]);
    if (c.stationKm !== undefined) allowed.add(String(Number(c.stationKm.toFixed(1))));
    for (const n of numbersOf(c.short)) assert.ok(allowed.has(n) || allowed.has(String(Number(n))), `${n} in "${c.short}" is not in "${c.text}"`);
  }
  assert.ok(cues.filter((c) => emWidth(c.short) > ONE_LINE_EM).length <= 4, 'only a few cues need a second line');
  for (const c of cues.filter((x) => x.tone === 'urgent' && x.kind !== 'strategy')) assert.ok(emWidth(c.short) <= ONE_LINE_EM, `urgent ${c.short}`);
});

test('half cues: the wording is the half wording (the same sentence has other numbers in the full marathon)', () => {
  const shortAt = (km, kind) => cues.find((c) => Math.abs(c.km - km) < 0.02 && c.kind === kind).short;
  assert.equal(shortAt(5.8, 'strategy'), '5.8K 180 度折返：減速走內側');
  assert.equal(shortAt(7.5, 'strategy'), '7.5K 吃第一包能量膠');
  assert.equal(shortAt(10.65, 'strategy'), '上橋 0.3 公里：慢一點沒關係');
  assert.equal(cues.find((c) => c.kind === 'strategy' && /^15 公里檢查/.test(c.raw)).short, '15K 決定點：落後 60 秒改 B');
  assert.equal(shortAt(18.6, 'strategy'), '右轉上麥帥一橋：縮小步幅');
  assert.equal(cues.find((c) => c.kind === 'general' && /第 1 公里人多/.test(c.raw)).short, '人多：慢 15~40 秒，別左右穿插');
  assert.equal(cues.find((c) => c.kind === 'aid' && c.stationKm === 7.5).short, '7.5K 水站：吃膠＋喝水');
  assert.deepEqual(cues.filter((c) => c.kind === 'aid').map((c) => c.stationKm), [5, 7.5, 10, 12.5, 15, 17.5, 20]);
});

test('half cues: nothing that only the full course has shows on the phone, and every cue is on the half course', () => {
  for (const c of cues) {
    assert.doesNotMatch(c.short, FULL_ONLY, c.short);
    assert.ok(c.km >= -0.35 && c.km <= TOTAL && c.endKm <= TOTAL + 1e-9, `${c.short} at ${c.km}`);
  }
  assert.equal(cues.filter((c) => c.kind === 'turnaround').length, 0, 'the 5.8 km turn is a strategy note; no flood gate');
  for (const c of cues.filter((x) => x.kind === 'landmark')) assert.ok(!/田徑場|小巨蛋|基\d|疏散門/.test(c.text), c.text);
  const last = cues.filter((c) => c.kind === 'final');
  assert.equal(last.length, 1);
  assert.ok(Math.abs(last[0].km - (TOTAL - 1)) < 1e-9);
});

test('half captions: always a short line for "now", and the next one is a place on the half course', () => {
  for (let km = 0; km <= TOTAL; km += 0.05) {
    const x = captionAt(cues, km, { fallback: '穩定巡航' });
    assert.ok(x.now.short && x.now.icon, `now at ${km}`);
    assert.doesNotMatch(x.now.short, FULL_ONLY);
    if (x.next) {
      assert.ok(x.next.short && x.next.distKm > 0 && x.next.distKm <= TOTAL, `next at ${km}`);
      assert.doesNotMatch(x.next.short, FULL_ONLY);
    }
  }
  assert.equal(captionAt(cues, 4.8).now.short, '5K 水站：喝運動飲料');
  assert.equal(captionAt(cues, 10.8).now.short, '上橋 0.3 公里：慢一點沒關係');
});

// ---- events ---------------------------------------------------------------------------------------------------------

test('half events: the 5.8 km turn, the two bridges, the four sections, the seven aid stations, and nothing of the full course', () => {
  const events = buildEvents(course, route, buildStationSpecs(fuel.stations));
  const of = (kind) => events.filter((e) => e.kind === kind);
  for (let i = 1; i < events.length; i++) assert.ok(events[i].km >= events[i - 1].km);
  assert.deepEqual(of('turnaround').map((e) => e.km), [5.811]);
  assert.deepEqual(of('gate'), []);
  assert.deepEqual(of('climb').map((e) => e.km), [10.65, 18.81]);
  assert.deepEqual(of('descent').map((e) => e.km), [19.39]);
  assert.deepEqual(of('section').map((e) => e.km), [7.1, 11.5, 18.6], 'the start line is not a section change');
  assert.equal(of('aid').length, 7);
  assert.equal(of('bottleneck').length, course.bottlenecks.length);
  for (const e of events) {
    assert.ok(e.title && e.text, `title and text at ${e.km}`);
    assert.ok(e.km <= TOTAL);
    if (e.kind !== 'bottleneck') assert.doesNotMatch(`${e.title} ${e.text}`, FULL_ONLY, `${e.kind} ${e.km}`); // a bottleneck is prose from the data
  }
  assert.ok(activeEvents(events, 5.9, { windowKm: 0.3 }).some((e) => e.kind === 'turnaround'));
  assert.ok(activeEvents(events, 18.85, { windowKm: 0.3 }).some((e) => e.kind === 'climb' && /麥帥一橋/.test(e.text)));
});

// ---- the HUD --------------------------------------------------------------------------------------------------------

const hud = (km) => buildHud({ km, plan, fuel, course, strategy, deckM: route.pointAt(km).deckM });

test('half HUD: the start, the bridge, the finish', () => {
  const start = hud(0);
  assert.equal(start.road, '仁愛路四段');
  assert.equal(start.sectionId, 'city');
  assert.equal(start.clockText, '07:03:00', '07:00 gun + 180 s start delay');
  assert.equal(start.nextAid.km, 5);
  assert.equal(start.headline, strategy.sections.city.headline);
  const bridge = hud(19.2);
  assert.equal(bridge.sectionId, 'finish');
  assert.equal(bridge.road, '麥帥一橋');
  assert.match(bridge.deckText, /^高架 \+\d+ 公尺$/);
  assert.equal(bridge.nextAid.km, 20);
  const wave = hud(11.0);
  assert.equal(wave.sectionId, 'north');
  assert.match(wave.deckText, /^高架 \+[56] 公尺$/);
  const end = hud(TOTAL);
  assert.equal(end.chipText, '1:45:00');
  assert.equal(end.sectionId, 'finish');
  assert.equal(end.nextAid, null);
  assert.equal(end.progress, 1);
  assert.equal(end.kmText, '21.10');
  for (let km = 0; km <= TOTAL; km += 0.5) for (const v of Object.values(hud(km))) assert.ok(!(typeof v === 'number' && Number.isNaN(v)), `a NaN at ${km}`);
});

test('half HUD: the finish banner is the plan time on the half marathon clock', () => {
  const f = finishSummary({ plan, course });
  assert.equal(f.chipText, '1:45:00');
  assert.equal(f.gunText, '1:48:00');
  assert.equal(f.clockText, '08:48:00', '07:00 gun + 3 min delay + 1:45:00');
  assert.notEqual(f.chipText, finishSummary({ plan: fullPlan, course: fullCourse }).chipText);
});

// ---- the tour -------------------------------------------------------------------------------------------------------

const pois = buildPois({
  course, points: route.points, gelKms: fuel.stations.filter((s) => s.gel).map((s) => s.km), landmarks: placed, cheerSpots: cheerData.spots,
  checkpointsKm: plan.goals.A.checkpoints.map((c) => c.km),
});

test('half tour: points of interest are the half course ones, and the climbs are bridges', () => {
  const kinds = (k) => pois.filter((p) => p.kind === k);
  assert.deepEqual(kinds('bridge').map((p) => p.label), ['中山橋上橋', '麥帥一橋上橋（估計）']);
  assert.deepEqual(kinds('descent').map((p) => p.label), ['麥帥一橋下橋（估計）']);
  assert.equal(kinds('ramp').length, 0, 'no viaduct ramp');
  assert.equal(kinds('gate').length, 0);
  assert.deepEqual(kinds('turnaround').map((p) => p.km), [5.811]);
  assert.deepEqual(kinds('gel').map((p) => p.km), [7.5, 15]);
  assert.equal(kinds('finish')[0].km, TOTAL);
  assert.ok(Math.abs(kinds('final')[0].km - (TOTAL - 0.5)) < 1e-9);
  for (const p of pois) assert.ok(p.km >= 0 && p.km <= TOTAL, `${p.kind} ${p.label}`);
});

test('half tour: it starts at the start, ends at the finish, and slows at the finish and the turn', () => {
  for (const sec of [60, 270]) {
    const t = createTour(pois, { totalKm: TOTAL, durationSec: sec });
    assert.equal(t.kmAtTime(0), 0);
    assert.ok(Math.abs(t.kmAtTime(sec) - TOTAL) < 1e-9);
    assert.ok(Math.abs(t.timeAtKm(TOTAL) - sec) < 1e-6);
    assert.ok(t.speedAt(TOTAL) < t.speedAt(13) / 4, 'slow at the finish');
    assert.ok(t.speedAt(5.811) < t.speedAt(3) / 2, 'slow at the turn');
    let prev = -1;
    for (let s = 0; s <= sec; s += 0.5) {
      assert.ok(t.kmAtTime(s) >= prev);
      prev = t.kmAtTime(s);
    }
  }
});

// ---- the finish -----------------------------------------------------------------------------------------------------

test('the finish show: no stadium, so it is held over the road, ROAD_SHOW_AHEAD_M past the line and along the road', () => {
  const c = showCentre(route, null);
  const end = route.pointAt(TOTAL);
  const f = localFrame([end.lon, end.lat]);
  const [x, y] = f.toXY([c.lon, c.lat]);
  assert.ok(Math.abs(Math.hypot(x, y) - ROAD_SHOW_AHEAD_M) < 0.01);
  const heading = (Math.atan2(x, y) * 180) / Math.PI;
  assert.ok(Math.abs(angleDiffDeg(heading, route.bearingAhead(TOTAL - 0.03, 0.03))) < 0.5, 'straight on along the road');
  const stadium = { lon: 121.56, lat: 25.05 };
  assert.deepEqual(showCentre(fullRoute, stadium), { lon: 121.56, lat: 25.05 }, 'a stadium course shows over the stadium');
  assert.deepEqual(showCentre(fullRoute, undefined), showCentre(fullRoute, null));
});

test('the finish camera of the half: a lead-in in the last 195 m, then the swing to the sky camera behind the line', () => {
  assert.ok(Math.abs(teaserFromKm(TOTAL) - (TOTAL - TEASER.leadKm)) < 1e-12);
  const at = (km, finishT = null) => finaleState({ km, totalKm: TOTAL, finishT });
  assert.deepEqual(at(18), { lead: 0, show: 0 });
  assert.deepEqual(at(TOTAL - 0.2), { lead: 0, show: 0 });
  assert.equal(at(TOTAL).lead, 1);
  assert.equal(at(TOTAL, SKY.easeSec).show, 1);
  const headings = buildHeadingTable(route);
  const rig = cameraFor({ route, headings, km: TOTAL, view: VIEWS.chase });
  const centre = showCentre(route, null);
  const finish = route.pointAt(TOTAL);
  const out = finaleCamera(rig, VIEWS.chase, { lead: 1, show: 1 }, { finish, centre });
  const f = localFrame([finish.lon, finish.lat]);
  const [cx, cy] = f.toXY([out.camera.lon, out.camera.lat]);
  const [sx, sy] = f.toXY([centre.lon, centre.lat]);
  assert.ok(Math.abs(Math.hypot(cx, cy) - SKY.backM) < 0.5, 'the camera stands backM from the line');
  assert.ok(cx * sx + cy * sy < 0, 'on the side away from the show');
  assert.equal(out.camera.upM, SKY.upM);
  assert.equal(out.fovDeg, SKY.fovDeg);
});

test('the fireworks of the half: nothing until 195 m before the line, a teaser on the way in, the show from the line', () => {
  const sky = (km, finishT = null) => fireworksAt({ km, finishT, totalKm: TOTAL });
  for (const km of [0, 10, 20, TOTAL - 0.21]) assert.equal(sky(km).count, 0, `km ${km}`);
  const teaser = [0.15, 0.1, 0.05, 0.01].map((back) => sky(TOTAL - back).count);
  assert.ok(teaser.some((n) => n > 0), `some teaser: ${teaser}`);
  assert.ok(Math.max(...teaser) < 400);
  assert.ok(sky(TOTAL, 4).count > 1000, 'the show');
  assert.equal(duskAt({ km: 15, finishT: null, totalKm: TOTAL }), 0);
  assert.ok(duskAt({ km: TOTAL, finishT: null, totalKm: TOTAL }) > 0.25, 'the light dims on the way in');
  assert.ok(Math.abs(duskAt({ km: TOTAL, finishT: 4, totalKm: TOTAL }) - 0.58) < 1e-9);
  assert.throws(() => fireworksAt({ km: 1, finishT: null }), /totalKm/);
  assert.throws(() => duskAt({ km: 1 }), /totalKm/);
});
