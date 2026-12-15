import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateLandmarks, headingOf, placeLandmarks, labelSet } from '../sim/core/landmarks.js';
import { nearestCourse, placeBesideRoute } from '../sim/core/placement.js';
import { localFrame, angleDiffDeg, bearingDeg } from '../sim/core/geo.js';
import { route, landmarkList, placed } from './sim-fixtures.js';

test('the landmark file passes its checks and is sorted by km', () => {
  assert.deepEqual(validateLandmarks(landmarkList, route.totalKm), []);
});

test('every landmark has an OSM, course-file or official route map source and real coordinates near Taipei', () => {
  for (const lm of landmarkList) {
    assert.match(lm.source, /OSM|route\.geojson|course\.json|官方路線圖/, lm.id);
    assert.ok(lm.lon > 121.45 && lm.lon < 121.65 && lm.lat > 25 && lm.lat < 25.12, lm.id);
  }
});

test('each landmark is near the course, and its recorded distance and km are right', () => {
  const approx = new Set(['rainbow-bridge', 'songshan-airport', 'taipei-station']); // a bridge or an area: measured to the way or boundary
  for (const lm of landmarkList) {
    const n = nearestCourse(route, lm.lon, lm.lat, { stepKm: 0.002, fromKm: Math.max(0, lm.km - 1), toKm: Math.min(route.totalKm, lm.km + 1) });
    assert.ok(n.distM <= 700, `${lm.id} is ${n.distM} m from the course`);
    if (!approx.has(lm.id) && lm.distM <= 15) assert.ok(n.distM <= 15 + 3, `${lm.id}`);
    if (!approx.has(lm.id)) assert.ok(Math.abs(n.distM - lm.distM) <= 12, `${lm.id}: file says ${lm.distM} m, measured ${n.distM.toFixed(0)}`);
    assert.ok(Math.abs(n.km - lm.km) <= 0.35 || approx.has(lm.id), `${lm.id}: file km ${lm.km}, nearest ${n.km}`);
  }
});

test('the side matches which side of the course the landmark stands on', () => {
  for (const lm of landmarkList.filter((l) => l.distM >= 40)) {
    const n = nearestCourse(route, lm.lon, lm.lat, { stepKm: 0.002, fromKm: Math.max(0, lm.km - 1), toKm: Math.min(route.totalKm, lm.km + 1) });
    const heading = route.bearingAhead(n.km, 0.01);
    const toLm = bearingDeg([n.lon, n.lat], [lm.lon, lm.lat]);
    const right = angleDiffDeg(heading, toLm) > 0;
    assert.equal(lm.side, right ? 'right' : 'left', lm.id);
  }
});

test('the landmark list is the official route map set, and a few course features', () => {
  const official = ['台北101', '國父紀念館', '景福門', '中正紀念堂', '麗正門（南門）', '重熙門（小南門）', '西門紅樓', '總統府', '承恩門（北門）', '臺北車站', '光點臺北', '臺北市立美術館', '臺北故事館', '圓山大飯店', '忠烈祠', '大直橋', '美麗華百樂園（摩天輪）', '松山機場', '迎風狗運動公園', '彩虹橋', '南港展覽館', '臺北小巨蛋', '臺北田徑場', '起點拱門（市民廣場）', '終點拱門'];
  for (const n of official) assert.ok(landmarkList.some((l) => l.name === n), n);
  for (const gone of ['圓山公園（花博）', '南湖大橋', '成美橋', '民權大橋']) assert.ok(!landmarkList.some((l) => l.name === gone), `${gone} is not on the official map`);
  assert.ok(landmarkList.length >= 30);
});

test('the four stand-alone medical posts are landmarks of kind medical, with their basis and a model', () => {
  const posts = landmarkList.filter((l) => l.kind === 'medical');
  assert.equal(posts.length, 4);
  for (const p of posts) {
    assert.equal(p.basis, '官方路線圖，位置估計', p.id);
    assert.equal(p.model, 'medical_post');
    assert.match(p.source, /官方路線圖/);
  }
  const kms = posts.map((p) => p.km).sort((a, b) => a - b);
  assert.ok(kms[0] < 0.2 && Math.abs(kms[1] - 13.75) < 0.1 && Math.abs(kms[2] - 23.5) < 0.1 && kms[3] > 42, kms.join());
  const keelung = placed.find((l) => l.id === 'medical-keelung');
  assert.ok(keelung.deckM > 15, `the 環東 post stands on the deck: ${keelung.deckM} m`);
});

test('a medical post without the word estimate in its basis is a problem', () => {
  const bad = [{ ...landmarkList.find((l) => l.kind === 'medical'), basis: '官方路線圖' }];
  assert.ok(validateLandmarks(bad, route.totalKm).some((p) => /estimate/.test(p)));
});

test('arches take the direction of the road; the stadium is open toward the course', () => {
  const byId = (id) => placed.find((l) => l.id === id);
  const start = byId('start-arch');
  assert.ok(Math.abs(angleDiffDeg(start.headingDeg, route.bearingAhead(0, 0.01))) < 1);
  const finish = byId('finish-arch');
  assert.ok(Math.abs(angleDiffDeg(finish.headingDeg, route.bearingAhead(route.totalKm - 0.02, 0.01))) < 1);
  const st = byId('stadium');
  // local +x is the open end; +x points at compass heading + 90
  const openEnd = st.headingDeg + 90;
  const entry = route.pointAt(st.km - 0.15);
  const toEntry = bearingDeg([st.lon, st.lat], [entry.lon, entry.lat]);
  assert.ok(Math.abs(angleDiffDeg(openEnd, toEntry)) < 60, `open end ${openEnd}, entry ${toEntry}`);
});

test('buildings face the course', () => {
  for (const id of ['president', 'hall_cks', 'hall_sysm', 'grand_hotel'].map((m) => placed.find((l) => l.model === m).id)) {
    const lm = placed.find((l) => l.id === id);
    const n = nearestCourse(route, lm.lon, lm.lat, { fromKm: lm.km - 0.3, toKm: lm.km + 0.3 });
    const toRoad = bearingDeg([lm.lon, lm.lat], [n.lon, n.lat]);
    assert.ok(Math.abs(angleDiffDeg(lm.headingDeg, toRoad)) <= 90, `${id}: front ${lm.headingDeg}, road ${toRoad}`);
  }
});

test('the same gate passed twice has one place and two entries', () => {
  const gates = landmarkList.filter((l) => l.id.startsWith('jingfu-gate'));
  assert.equal(gates.length, 2);
  assert.equal(gates[0].lon, gates[1].lon);
  assert.ok(gates[1].km - gates[0].km > 4);
});

test('labels show for landmarks ahead and a little behind, at most 5', () => {
  const at = (km) => labelSet(placed, km).map((l) => l.id);
  assert.ok(at(9.2).includes('presidential-office'));
  assert.ok(!at(5).includes('presidential-office'));
  assert.ok(at(9.6).includes('presidential-office'), 'still shown just after passing');
  assert.ok(!at(12).includes('presidential-office'));
  for (let km = 0; km < 42; km += 0.3) assert.ok(labelSet(placed, km).length <= 5);
  assert.ok(at(17.0).includes('miramar-wheel'), 'the far wheel is labelled from a distance');
});

test('validateLandmarks reports a missing field and a duplicate id', () => {
  const bad = [{ ...landmarkList[0] }, { ...landmarkList[0] }, { ...landmarkList[1], source: '' }];
  const problems = validateLandmarks(bad, 42.195);
  assert.ok(problems.some((p) => /duplicate/.test(p)));
  assert.ok(problems.some((p) => /missing source/.test(p)));
});

test('placeBesideRoute puts a point to the right of the running direction', () => {
  const km = 5;
  const p = route.pointAt(km);
  const frame = localFrame([p.lon, p.lat]);
  const right = placeBesideRoute(route, frame, km, 8);
  const heading = route.bearingAhead(km, 0.015);
  const bearing = bearingDeg([p.lon, p.lat], frame.toLonLat([right.x, right.y]));
  assert.ok(Math.abs(angleDiffDeg(heading + 90, bearing)) < 1);
  assert.ok(Math.hypot(right.x, right.y) > 7.9 && Math.hypot(right.x, right.y) < 8.1);
});

test('placeLandmarks does not change the input', () => {
  const copy = JSON.stringify(landmarkList);
  placeLandmarks(landmarkList, route);
  assert.equal(JSON.stringify(landmarkList), copy);
});
