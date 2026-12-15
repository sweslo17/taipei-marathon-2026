import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cameraFor, VIEWS, nextView, runnerScreenFraction } from '../sim/core/camera-rig.js';
import { lensShiftPadding } from '../sim/core/layout-math.js';
import { buildHeadingTable } from '../sim/core/heading.js';
import { haversineM, bearingDeg, angleDiffDeg } from '../sim/core/geo.js';
import { route } from './sim-fixtures.js';

const headings = buildHeadingTable(route);
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} ${a} vs ${b}`);
const rig = (km, view = VIEWS.chase) => cameraFor({ route, headings, km, view });

test('the chase camera sits behind the runner and above the running surface, looking ahead', () => {
  for (const km of [0.5, 8, 14, 26.9, 33, 41.5]) {
    const r = rig(km);
    const runner = [r.runner.lon, r.runner.lat];
    near(haversineM(runner, [r.camera.lon, r.camera.lat]), VIEWS.chase.backM, 0.05, `back ${km}`);
    near(haversineM(runner, [r.target.lon, r.target.lat]), VIEWS.chase.aheadM, 0.05, `ahead ${km}`);
    // The bearing camera -> target is the camera heading, so the runner is in front of the lens.
    near(angleDiffDeg(bearingDeg([r.camera.lon, r.camera.lat], [r.target.lon, r.target.lat]), r.heading), 0, 0.05);
    near(angleDiffDeg(bearingDeg([r.camera.lon, r.camera.lat], runner), r.heading), 0, 0.05);
    assert.ok(r.camera.upM > r.target.upM + 20, 'looking down at the course');
  }
});

test('on the viaduct the camera rises with the deck', () => {
  const ground = rig(15);
  const top = rig(23.4);
  assert.ok(top.camera.upM - ground.camera.upM > 15, `${top.camera.upM} vs ${ground.camera.upM}`);
  assert.ok(top.camera.upM > 40);
  assert.ok(top.runner.deckM > 20);
});

test('the overview is higher and farther back than the chase view and has a narrower lens', () => {
  const c = rig(10, VIEWS.chase);
  const o = rig(10, VIEWS.overview);
  assert.ok(o.camera.upM > c.camera.upM * 4);
  assert.ok(VIEWS.overview.backM > VIEWS.chase.backM);
  assert.ok(VIEWS.overview.fovDeg < VIEWS.chase.fovDeg);
  assert.equal(o.heading, c.heading, 'same heading in both views');
});

test('camera path is smooth in km: no jump above 14 m between 5 m steps of the runner (chase view)', () => {
  let prev = rig(0);
  for (let km = 0.005; km <= route.totalKm; km += 0.005) {
    const cur = rig(km);
    const d = haversineM([prev.camera.lon, prev.camera.lat], [cur.camera.lon, cur.camera.lat]);
    assert.ok(d < 14, `km ${km.toFixed(3)} jumped ${d.toFixed(1)} m`);
    prev = cur;
  }
});

test('views carry labels for the toggle', () => {
  assert.equal(VIEWS.chase.label, '跟跑');
  assert.equal(VIEWS.overview.label, '高空');
});

test('runnerScreenFraction: below the centre line, between 0.5 and 1, in both views', () => {
  for (const v of Object.values(VIEWS)) {
    const f = runnerScreenFraction(v);
    assert.ok(f > 0.5 && f < 1, `${v.id}: ${f}`);
  }
  // Looking straight at the runner puts it on the centre line.
  const onAxis = { ...VIEWS.chase, aheadM: 0, targetUpM: 3 };
  near(runnerScreenFraction(onAxis), 0.5, 1e-9);
  // Looking farther ahead pushes the runner lower on the screen.
  assert.ok(runnerScreenFraction({ ...VIEWS.chase, aheadM: 300 }) > runnerScreenFraction({ ...VIEWS.chase, aheadM: 50 }));
});

test('lensShiftPadding moves the picture so the runner lands in the free band', () => {
  // 720 px high, HUD to 180, controls from 540; the runner at 75 % (540 px) must move up to the band.
  const p = lensShiftPadding({ runnerFrac: 0.75, viewportH: 720, bandTop: 180, bandBottom: 510, runnerInBand: 0.6 });
  assert.equal(p.top, 0);
  const shift = -p.bottom / 2;
  near(540 + shift, 180 + 330 * 0.6, 1, 'runner y after the shift');
  // A runner above the band moves down through top padding.
  const q = lensShiftPadding({ runnerFrac: 0.3, viewportH: 720, bandTop: 180, bandBottom: 510, runnerInBand: 0.6 });
  assert.equal(q.bottom, 0);
  assert.ok(q.top > 0);
  // Already in place: no padding.
  assert.deepEqual(lensShiftPadding({ runnerFrac: 0.5, viewportH: 720, bandTop: 0, bandBottom: 720, runnerInBand: 0.5 }), { top: 0, bottom: 0 });
  // Never more than 80 % of the viewport.
  assert.ok(lensShiftPadding({ runnerFrac: 0.99, viewportH: 100, bandTop: 0, bandBottom: 10 }).bottom <= 80);
});

test('the low view sits just behind and above the runner, near eye height, and looks almost level', () => {
  const low = VIEWS.low;
  assert.ok(low && low.heightM >= 3.5 && low.heightM < 5 && low.backM < 10 && low.fovDeg > 56, 'above the near plane, below a rooftop');
  const r = rig(8, low);
  near(haversineM([r.runner.lon, r.runner.lat], [r.camera.lon, r.camera.lat]), low.backM, 0.05);
  const dipDeg = (Math.atan((r.camera.upM - r.target.upM) / (low.aheadM + low.backM)) * 180) / Math.PI;
  assert.ok(dipDeg > 0 && dipDeg < 3, `looks almost level: ${dipDeg.toFixed(2)} deg down`);
  const f = runnerScreenFraction(low);
  assert.ok(f > 0.5 && f < 1, `runner in the lower half: ${f}`);
});

test('nextView cycles chase, overview, low and back', () => {
  assert.equal(nextView(VIEWS.chase).id, 'overview');
  assert.equal(nextView(VIEWS.overview).id, 'low');
  assert.equal(nextView(VIEWS.low).id, 'chase');
});

test('a swing turns the camera around the runner toward the side, and keeps the runner in front of the lens', () => {
  const plain = cameraFor({ route, headings, km: 9.5, view: VIEWS.chase });
  const swung = cameraFor({ route, headings, km: 9.5, view: VIEWS.chase, swingDeg: 25 });
  near(angleDiffDeg(plain.heading, swung.heading), 25, 0.01, 'heading');
  const runner = [swung.runner.lon, swung.runner.lat];
  near(haversineM(runner, [swung.camera.lon, swung.camera.lat]), VIEWS.chase.backM, 0.05);
  near(angleDiffDeg(bearingDeg([swung.camera.lon, swung.camera.lat], runner), swung.heading), 0, 0.05);
  assert.equal(plain.runner.lon, swung.runner.lon);
});
