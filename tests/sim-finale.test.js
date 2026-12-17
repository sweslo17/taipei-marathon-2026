import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finaleState, finaleCamera, reachedFinish, SKY, FINISH_EPS_KM } from '../sim/core/finale.js';
import { cameraFor, VIEWS } from '../sim/core/camera-rig.js';
import { SHOW_SHELLS } from '../sim/core/fireworks.js';
import { localFrame } from '../sim/core/geo.js';
import { finishSummary } from '../sim/core/hud-model.js';
import { route, placed, plan, course } from './sim-fixtures.js';
import { buildHeadingTable } from '../sim/core/heading.js';

const TOTAL = course.distanceKm;
const headings = buildHeadingTable(route);
const stadium = placed.find((l) => l.id === 'stadium');
const finish = route.pointAt(TOTAL);

test('reaching the finish: the last couple of metres count, earlier does not', () => {
  assert.ok(reachedFinish(TOTAL, TOTAL) && reachedFinish(TOTAL - FINISH_EPS_KM / 2, TOTAL));
  assert.ok(!reachedFinish(TOTAL - 0.05, TOTAL) && !reachedFinish(40, TOTAL));
});

test('the camera state: nothing on the road, a lead-in tilt in the last 195 m, the swing after the finish', () => {
  const at = (km, finishT = null) => finaleState({ km, totalKm: TOTAL, finishT });
  assert.deepEqual(at(20), { lead: 0, show: 0 });
  assert.deepEqual(at(41.99), { lead: 0, show: 0 });
  assert.equal(at(TOTAL).lead, 1);
  assert.equal(at(TOTAL).show, 0);
  assert.equal(at(TOTAL, 0).show, 0, 'the swing starts at the line, not before');
  assert.equal(at(TOTAL, SKY.easeSec).show, 1);
  assert.equal(at(TOTAL, 9).show, 1);
});

test('the camera state only grows while the runner runs in and the show starts (no swing back)', () => {
  let lead = -1;
  for (let km = 41.9; km <= TOTAL; km += 0.005) {
    const s = finaleState({ km, totalKm: TOTAL, finishT: null });
    assert.ok(s.lead >= lead - 1e-12, `km ${km}`);
    lead = s.lead;
  }
  let show = -1;
  for (let t = 0; t <= 4; t += 0.1) {
    const s = finaleState({ km: TOTAL, totalKm: TOTAL, finishT: t });
    assert.ok(s.show >= show - 1e-12, `t ${t}`);
    show = s.show;
  }
});

const follow = (km) => cameraFor({ route, headings, km, view: VIEWS.chase });
const NONE = { lead: 0, show: 0 };
const dist = (f, a, b) => {
  const [ax, ay] = f.toXY([a.lon, a.lat]);
  const [bx, by] = f.toXY([b.lon, b.lat]);
  return Math.hypot(ax - bx, ay - by);
};

test('state 0 leaves the follow camera alone', () => {
  const rig = follow(TOTAL);
  const out = finaleCamera(rig, VIEWS.chase, NONE, { finish, centre: stadium });
  assert.equal(out.camera, rig.camera);
  assert.equal(out.target, rig.target);
  assert.equal(out.fovDeg, VIEWS.chase.fovDeg);
});

test('the lead-in only tilts the camera up: the camera stays where it is, the target rises by leadTiltM', () => {
  const rig = follow(TOTAL);
  const out = finaleCamera(rig, VIEWS.chase, { lead: 1, show: 0 }, { finish, centre: stadium });
  const f = localFrame([finish.lon, finish.lat]);
  assert.ok(dist(f, out.camera, rig.camera) < 0.01 && out.camera.upM === rig.camera.upM, 'the camera does not move');
  assert.ok(dist(f, out.target, rig.target) < 0.01);
  assert.ok(Math.abs(out.target.upM - rig.target.upM - SKY.leadTiltM) < 1e-9);
  assert.equal(out.fovDeg, VIEWS.chase.fovDeg);
});

test('show 1: a wide camera high behind the finish line looking up at the sky over the stadium', () => {
  const rig = follow(TOTAL);
  const out = finaleCamera(rig, VIEWS.chase, { lead: 1, show: 1 }, { finish, centre: stadium });
  const f = localFrame([finish.lon, finish.lat]);
  const [cx, cy] = f.toXY([out.camera.lon, out.camera.lat]);
  const [tx, ty] = f.toXY([out.target.lon, out.target.lat]);
  const [sx, sy] = f.toXY([stadium.lon, stadium.lat]);
  assert.ok(Math.abs(Math.hypot(cx, cy) - SKY.backM) < 0.5, 'the camera stands backM from the line');
  assert.ok(Math.abs(tx - sx) < 0.5 && Math.abs(ty - sy) < 0.5, 'it looks at the stadium centre');
  assert.equal(out.camera.upM, SKY.upM);
  assert.equal(out.target.upM, SKY.targetUpM);
  assert.equal(out.fovDeg, SKY.fovDeg);
  // the finish line is between the camera and the stadium: all three on one line, the line in front of the camera
  const cross = cx * sy - cy * sx;
  assert.ok(Math.abs(cross) < 0.5 * Math.hypot(sx, sy), `collinear: ${cross}`);
  assert.ok((sx - cx) * (0 - cx) + (sy - cy) * (0 - cy) > 0, 'the finish line is in front of the camera');
  assert.ok(out.target.upM > out.camera.upM, 'it looks up, not down');
});

test('the swing goes around the finish line: the camera never comes closer to the line than the nearer end of the arc', () => {
  const rig = follow(TOTAL);
  const f = localFrame([finish.lon, finish.lat]);
  const radius = (show) => {
    const out = finaleCamera(rig, VIEWS.chase, { lead: 1, show }, { finish, centre: stadium });
    const [x, y] = f.toXY([out.camera.lon, out.camera.lat]);
    return Math.hypot(x, y);
  };
  const r0 = radius(0);
  for (let show = 0; show <= 1.0001; show += 0.05) {
    const r = radius(show);
    assert.ok(r > Math.min(r0, SKY.backM) - 1, `show ${show.toFixed(2)}: the camera is ${r.toFixed(1)} m from the line`);
    assert.ok(Number.isFinite(r));
  }
  // and it moves a little at a time (no jump between two neighbouring frames)
  let prev = null;
  for (let show = 0; show <= 1.0001; show += 0.02) {
    const out = finaleCamera(rig, VIEWS.chase, { lead: 1, show }, { finish, centre: stadium });
    if (prev) assert.ok(dist(f, out.camera, prev) < 8, `a step of ${dist(f, out.camera, prev).toFixed(1)} m`);
    prev = out.camera;
  }
});

test('the blend is smooth: halfway in height and in view angle, and every value is finite', () => {
  const rig = follow(TOTAL);
  const half = finaleCamera(rig, VIEWS.chase, { lead: 1, show: 0.5 }, { finish, centre: stadium });
  assert.ok(Math.abs(half.camera.upM - (rig.camera.upM + SKY.upM) / 2) < 1e-9);
  assert.ok(Math.abs(half.fovDeg - (VIEWS.chase.fovDeg + SKY.fovDeg) / 2) < 1e-9);
  for (const v of [half.camera.lon, half.camera.lat, half.target.lon, half.target.lat]) assert.ok(Number.isFinite(v));
});

test('the picture holds the runner at the line and the whole show: bursts over the stadium, the viewer below', () => {
  const rig = follow(TOTAL);
  const out = finaleCamera(rig, VIEWS.chase, { lead: 1, show: 1 }, { finish, centre: stadium });
  const f = localFrame([finish.lon, finish.lat]);
  const [cx, cy] = f.toXY([out.camera.lon, out.camera.lat]);
  const [tx, ty] = f.toXY([out.target.lon, out.target.lat]);
  const horiz = Math.hypot(tx - cx, ty - cy);
  const pitch = Math.atan2(out.target.upM - out.camera.upM, horiz); // the axis, above the horizontal
  const half = (SKY.fovDeg / 2) * (Math.PI / 180);
  const offAxis = (alt, dist) => Math.atan2(alt - out.camera.upM, dist) - pitch;
  const alts = SHOW_SHELLS.map((s) => s.alt);
  // a burst spreads about 30 m around its centre: take the bursts' highest and lowest points
  for (const alt of [Math.min(...alts) - 25, Math.max(...alts) + 30]) {
    assert.ok(Math.abs(offAxis(alt, horiz)) < half, `a spark at ${alt.toFixed(0)} m is ${((offAxis(alt, horiz) * 180) / Math.PI).toFixed(1)} degrees from the axis (limit ${SKY.fovDeg / 2})`);
  }
  // the viewer at the finish line: head (a big figure is about 11 m tall) and knees, at the distance of the line
  const lineDist = Math.hypot(cx, cy);
  for (const alt of [3, 11]) assert.ok(Math.abs(offAxis(alt, lineDist)) < half, `the viewer at ${alt} m is outside the picture`); // knees and head (the feet may touch the bottom edge)
});

test('the finish banner: the plan finish chip time and the gun time (chip time plus the start delay)', () => {
  const s = finishSummary({ plan, course });
  assert.equal(s.chipText, '3:27:30');
  assert.equal(s.gunText, '3:28:30');
  assert.equal(s.delayText, '0:01:00');
  assert.equal(s.clockText, '09:58:30'); // 06:30 start clock + 1:00 delay + 3:27:30
  assert.ok(s.title.includes('完賽'));
});
