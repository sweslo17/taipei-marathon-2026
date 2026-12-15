import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VIEWS, cameraFor, runnerScreenFraction } from '../sim/core/camera-rig.js';
import {
  DEFAULT_OFFSET, LIMITS, isDefault, clampOffset, orbit, zoomBy, wheelFactor, pinchFactor, figureScaleFor, offsetView,
  YAW_PER_PX, PITCH_PER_PX,
} from '../sim/core/view-offset.js';
import { buildHeadingTable } from '../sim/core/heading.js';
import { route } from './sim-fixtures.js';

const headings = buildHeadingTable(route);

const chase = VIEWS.chase;
const camDist = (v) => Math.hypot(v.backM, v.heightM - (v.chestM ?? 3));

test('no offset leaves the preset exactly as it is', () => {
  const v = offsetView(chase, DEFAULT_OFFSET);
  for (const k of ['backM', 'heightM', 'aheadM', 'targetUpM', 'fovDeg', 'selfScale', 'packScale']) assert.equal(v[k], chase[k], k);
  assert.equal(v.yawDeg, 0);
  assert.ok(isDefault(DEFAULT_OFFSET));
  assert.ok(isDefault({ zoom: 1, yawDeg: 0, pitchDeg: 0 }));
  assert.ok(!isDefault({ zoom: 1.2, yawDeg: 0, pitchDeg: 0 }));
});

test('zoom scales the rig around the runner and keeps its angle', () => {
  const near = offsetView(chase, { zoom: 0.5, yawDeg: 0, pitchDeg: 0 });
  const far = offsetView(chase, { zoom: 3, yawDeg: 0, pitchDeg: 0 });
  assert.ok(Math.abs(camDist(near) - camDist(chase) * 0.5) < 1e-6);
  assert.ok(Math.abs(camDist(far) - camDist(chase) * 3) < 1e-6);
  const angle = (v) => Math.atan2(v.heightM - 3, v.backM);
  assert.ok(Math.abs(angle(near) - angle(chase)) < 1e-9);
  assert.ok(far.aheadM > chase.aheadM && near.aheadM < chase.aheadM);
});

test('zoom has limits: near first person, and a high overview', () => {
  const closest = offsetView(chase, clampOffset({ zoom: 1e-6, yawDeg: 0, pitchDeg: 0 }, chase));
  const widest = offsetView(chase, clampOffset({ zoom: 1e6, yawDeg: 0, pitchDeg: 0 }, chase));
  assert.ok(camDist(closest) >= LIMITS.minDistM - 0.5, `${camDist(closest)}`);
  assert.ok(closest.heightM >= LIMITS.minCamHeightM - 1e-9, 'the camera stays above the near-plane height');
  assert.ok(camDist(widest) <= LIMITS.maxDistM + 1);
  assert.ok(camDist(widest) > 300, 'far enough to see the neighbourhood');
  // the same limits in metres for every preset, so a high preset cannot be zoomed out to the moon
  for (const v of Object.values(VIEWS)) assert.ok(camDist(offsetView(v, { zoom: 1e6, yawDeg: 0, pitchDeg: 0 })) <= LIMITS.maxDistM + 1, v.id);
});

test('pitch raises and lowers the camera on its circle around the runner', () => {
  const up = offsetView(chase, { zoom: 1, yawDeg: 0, pitchDeg: 30 });
  const down = offsetView(chase, { zoom: 1, yawDeg: 0, pitchDeg: -20 });
  assert.ok(up.heightM > chase.heightM && up.backM < chase.backM);
  assert.ok(down.heightM < chase.heightM && down.backM > chase.backM);
  assert.ok(Math.abs(camDist(up) - camDist(chase)) < 1e-6, 'the distance does not change with the tilt');
  const flat = offsetView(chase, { zoom: 1, yawDeg: 0, pitchDeg: LIMITS.pitchMinDeg });
  assert.ok(flat.heightM >= LIMITS.minCamHeightM - 1e-9);
  const overhead = offsetView(chase, { zoom: 1, yawDeg: 0, pitchDeg: LIMITS.pitchMaxDeg });
  assert.ok(overhead.backM > 0 && overhead.heightM > chase.heightM);
});

test('orbit: dragging right turns the camera one way, left the other; dragging down raises it', () => {
  const a = orbit(DEFAULT_OFFSET, { dxPx: 100, dyPx: 0 }, chase);
  const b = orbit(DEFAULT_OFFSET, { dxPx: -100, dyPx: 0 }, chase);
  assert.ok(Math.abs(a.yawDeg - 100 * YAW_PER_PX) < 1e-9 && Math.abs(b.yawDeg + 100 * YAW_PER_PX) < 1e-9);
  const c = orbit(DEFAULT_OFFSET, { dxPx: 0, dyPx: 60 }, chase);
  assert.ok(Math.abs(c.pitchDeg - 60 * PITCH_PER_PX) < 1e-9);
  assert.equal(orbit(DEFAULT_OFFSET, { dxPx: 0, dyPx: 1e5 }, chase).pitchDeg, LIMITS.pitchMaxDeg);
  assert.equal(orbit(DEFAULT_OFFSET, { dxPx: 0, dyPx: -1e5 }, chase).pitchDeg, LIMITS.pitchMinDeg);
});

test('yaw wraps, so a long drag never leaves the offset far from the default', () => {
  const o = clampOffset({ zoom: 1, yawDeg: 350, pitchDeg: 0 }, chase);
  assert.ok(Math.abs(o.yawDeg - -10) < 1e-9);
  assert.ok(Math.abs(clampOffset({ zoom: 1, yawDeg: -190, pitchDeg: 0 }, chase).yawDeg - 170) < 1e-9);
  assert.ok(Math.abs(offsetView(chase, { zoom: 1, yawDeg: 90, pitchDeg: 0 }).yawDeg - 90) < 1e-9);
});

test('wheel: scrolling down zooms out, up zooms in; a pinch is finer than a notch', () => {
  assert.ok(wheelFactor({ deltaY: 100 }) > 1 && wheelFactor({ deltaY: -100 }) < 1);
  assert.ok(Math.abs(wheelFactor({ deltaY: 100 }) * wheelFactor({ deltaY: -100 }) - 1) < 1e-9, 'symmetric');
  assert.ok(wheelFactor({ deltaY: 100 }) < 1.2, 'one notch is not a lurch');
  assert.ok(wheelFactor({ deltaY: 4, ctrlKey: true }) > wheelFactor({ deltaY: 4 }), 'pinch deltas are small, so they count more');
  assert.ok(wheelFactor({ deltaY: 3, deltaMode: 1 }) > wheelFactor({ deltaY: 3 }), 'line mode counts lines, not pixels');
  assert.ok(wheelFactor({ deltaY: 1e9 }) < 5, 'a runaway delta is capped');
  assert.equal(zoomBy(DEFAULT_OFFSET, 1e9, chase).zoom, clampOffset({ zoom: 1e9, yawDeg: 0, pitchDeg: 0 }, chase).zoom);
});

test('pinch: fingers apart zoom in, together zoom out', () => {
  assert.ok(pinchFactor(100, 200) < 1);
  assert.ok(pinchFactor(200, 100) > 1);
  assert.equal(pinchFactor(0, 100), 1);
});

test('figures stay readable far away and sane close up', () => {
  assert.equal(figureScaleFor(6, 1), 6);
  assert.ok(figureScaleFor(6, 6) > 6 && figureScaleFor(6, 6) < 6 * 6, 'grow, but less than the distance');
  assert.ok(figureScaleFor(6, 0.1) >= 1 && figureScaleFor(6, 0.1) < 6);
  assert.equal(figureScaleFor(1, 0.1), 1, 'the first-person preset never shrinks below real size');
});

test('the camera follows the runner whatever the offset: the km, and so the runner, do not change', () => {
  for (const off of [DEFAULT_OFFSET, { zoom: 2.5, yawDeg: 120, pitchDeg: 30 }, { zoom: 0.1, yawDeg: -70, pitchDeg: -20 }]) {
    const v = offsetView(chase, off);
    const rig = cameraFor({ route, headings, km: 9.6, view: v, swingDeg: v.yawDeg });
    const plain = cameraFor({ route, headings, km: 9.6, view: chase });
    assert.deepEqual(rig.runner, plain.runner);
  }
});

test('the yaw turns the camera around the runner: 180 degrees puts it in front, looking back', () => {
  const v = offsetView(chase, { zoom: 1, yawDeg: 180, pitchDeg: 0 });
  const front = cameraFor({ route, headings, km: 9.6, view: v, swingDeg: v.yawDeg });
  const back = cameraFor({ route, headings, km: 9.6, view: chase });
  const d = (a, b) => Math.hypot((a.lon - b.lon) * 101000, (a.lat - b.lat) * 110574);
  assert.ok(d(front.camera, back.camera) > 2 * chase.backM * 0.9, 'the camera is on the other side of the runner');
  assert.ok(Math.abs(d(front.camera, front.runner) - chase.backM) < 1, 'at the same distance');
});

test('the runner stays at a steady place on screen: the lens shift is computed from the offset view', () => {
  const f0 = runnerScreenFraction(chase);
  const f1 = runnerScreenFraction(offsetView(chase, { zoom: 3, yawDeg: 0, pitchDeg: 20 }));
  assert.ok(Number.isFinite(f0) && Number.isFinite(f1));
  assert.ok(f1 > 0 && f1 < 1);
});

test('a preset keeps its other fields (beacon, marker, halo, chest)', () => {
  const v = offsetView(VIEWS.low, { zoom: 2, yawDeg: 10, pitchDeg: 5 });
  for (const k of ['id', 'label', 'fovDeg', 'beaconM', 'markerM', 'halo', 'chestM', 'targetUpM']) assert.equal(v[k], VIEWS.low[k], k);
});

test('the arrow over the viewer goes away when the camera is close', () => {
  assert.equal(offsetView(chase, { zoom: 0.2, yawDeg: 0, pitchDeg: 0 }).markerM, 0);
  assert.equal(offsetView(chase, { zoom: 2, yawDeg: 0, pitchDeg: 0 }).markerM, chase.markerM);
});
