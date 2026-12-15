import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MeshBuilder, FLOATS_PER_VERTEX } from '../sim/core/mesh.js';
import { runPose, addRunner, addSpectator, addCheerer, addBalloon, pickColors } from '../sim/core/figure.js';

const colors = pickColors(12345, { bib: '#ffffff' });
const bounds = (mb) => {
  const v = mb.vertices();
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mb.count; i++) {
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], v[i * FLOATS_PER_VERTEX + k]);
      hi[k] = Math.max(hi[k], v[i * FLOATS_PER_VERTEX + k]);
    }
  }
  return { lo, hi };
};
const runner = (over = {}) => {
  const mb = new MeshBuilder();
  addRunner(mb, { x: 0, y: 0, z: 0, headingDeg: 0, phase: 0.7, colors, ...over });
  return mb;
};

test('the running cycle swings the legs in opposite phase and repeats every 2 pi', () => {
  for (const phase of [0, 0.5, 1.7, 3, 5]) {
    const p = runPose(phase);
    assert.ok(Math.abs(p.thighL + p.thighR) < 1e-9, 'legs are mirrored');
    assert.ok(Math.abs(p.armL + p.armR) < 1e-9, 'arms are mirrored');
    const q = runPose(phase + 2 * Math.PI);
    for (const k of Object.keys(p)) assert.ok(Math.abs(p[k] - q[k]) < 1e-9, k);
  }
  assert.ok(runPose(1).kneeL >= 0 && runPose(4).kneeR >= 0, 'knees bend one way');
});

test('walking swings less than running', () => {
  assert.ok(Math.abs(runPose(1.2, 0.5).thighL) < Math.abs(runPose(1.2, 1).thighL));
});

test('a runner is about 1.75 m tall and narrow, standing on its z', () => {
  const { lo, hi } = bounds(runner({ z: 10 }));
  assert.ok(lo[2] >= 9.99 && lo[2] < 10.2, `feet at ${lo[2]}`);
  const height = hi[2] - 10;
  assert.ok(height > 1.55 && height < 2.0, `height ${height}`);
  assert.ok(hi[0] - lo[0] < 1.2 && hi[1] - lo[1] < 1.4);
});

test('the figure scales, and its stride follows the compass heading', () => {
  assert.ok(bounds(runner({ scale: 2 })).hi[2] > 3.2, 'scaled');
  const extent = (b) => [b.hi[0] - b.lo[0], b.hi[1] - b.lo[1]];
  const [nx, ny] = extent(bounds(runner({ headingDeg: 0, phase: Math.PI / 2 })));
  const [ex, ey] = extent(bounds(runner({ headingDeg: 90, phase: Math.PI / 2 })));
  assert.ok(ny > nx, `facing north the stride is along y (${nx}, ${ny})`);
  assert.ok(ex > ey, `facing east the stride is along x (${ex}, ${ey})`);
});

test('the lite level of detail has fewer vertices', () => {
  assert.ok(runner({ lod: 'lite' }).count < runner({ lod: 'full' }).count * 0.7);
});

test('a bib panel is drawn only when there is a bib colour', () => {
  const withBib = runner({ colors: { ...colors, bib: '#2e7dd7' } });
  const without = runner({ colors: { ...colors, bib: undefined } });
  assert.ok(withBib.count > without.count);
  const v = withBib.vertices();
  let found = false;
  for (let i = 0; i < withBib.count; i++) {
    if (Math.abs(v[i * 9 + 6] - 0x2e / 255) < 1e-3 && Math.abs(v[i * 9 + 8] - 0xd7 / 255) < 1e-3) found = true;
  }
  assert.ok(found, 'bib colour is in the mesh');
});

test('a volunteer is cheap and stands on the ground; raised arms and flags add boxes', () => {
  const make = (extra) => {
    const mb = new MeshBuilder();
    addSpectator(mb, { x: 0, y: 0, z: 0, headingDeg: 0, colors, ...extra });
    return mb;
  };
  const plain = make({ arms: 'none' });
  assert.ok(plain.count <= 120, `plain spectator ${plain.count} vertices`);
  assert.ok(make({ arms: 'both' }).count > plain.count);
  assert.ok(make({ arms: 'none', flag: '#ff0000' }).count > plain.count);
  const { lo, hi } = bounds(plain);
  assert.equal(lo[2], 0);
  assert.ok(hi[2] > 1.5 && hi[2] < 1.9);
});

test('a cheering spectator is cheap, stands on the ground, and the poses differ', () => {
  const make = (extra) => {
    const mb = new MeshBuilder();
    addCheerer(mb, { x: 0, y: 0, z: 0, headingDeg: 0, colors, ...extra });
    return mb;
  };
  const idle = make({ pose: 'idle' });
  assert.ok(idle.count <= 200, `idle spectator ${idle.count} vertices`);
  assert.ok(make({ pose: 'idle', lod: 'lite' }).count < idle.count, 'the far version has fewer vertices');
  assert.ok(make({ pose: 'flag' }).count > idle.count, 'a flag adds boxes');
  assert.ok(make({ pose: 'board' }).count > idle.count, 'a board adds boxes');
  const { lo, hi } = bounds(idle);
  assert.ok(Math.abs(lo[2]) < 0.05, `feet at ${lo[2]}`);
  assert.ok(hi[2] > 1.6 && hi[2] < 1.95, `height ${hi[2]}`);
  // raised arms reach higher than hanging ones
  assert.ok(bounds(make({ pose: 'wave' })).hi[2] > hi[2] + 0.1 || bounds(make({ pose: 'wave' })).hi[2] > 1.7);
});

test('a cheering spectator moves: the arms change with the clock, a jumper leaves the ground, the clock is the only source', () => {
  const at = (pose, t, phase = 0) => {
    const mb = new MeshBuilder();
    addCheerer(mb, { x: 0, y: 0, z: 0, headingDeg: 0, colors, pose, t, phase });
    return mb.toFloat32Array();
  };
  assert.notDeepEqual(at('wave', 0.1), at('wave', 0.3), 'arms wave');
  assert.deepEqual(at('wave', 0.3), at('wave', 0.3), 'same clock, same pose');
  assert.notDeepEqual(at('wave', 0.3, 0), at('wave', 0.3, 2), 'the phase makes people differ');
  const jumpLow = (() => { const mb = new MeshBuilder(); addCheerer(mb, { x: 0, y: 0, z: 0, headingDeg: 0, colors, pose: 'jump', t: 0, phase: 0 }); return bounds(mb).lo[2]; })();
  let highest = 0;
  for (let t = 0; t < 1; t += 0.05) {
    const mb = new MeshBuilder();
    addCheerer(mb, { x: 0, y: 0, z: 0, headingDeg: 0, colors, pose: 'jump', t, phase: 0 });
    highest = Math.max(highest, bounds(mb).lo[2]);
  }
  assert.ok(highest > 0.25 && highest < 0.5, `a jump lifts the feet by up to ${highest} m (${jumpLow} at the start)`);
});

test('a balloon floats above the pacer', () => {
  const mb = new MeshBuilder();
  addBalloon(mb, { x: 0, y: 0, z: 0 });
  const { hi } = bounds(mb);
  assert.ok(hi[2] > 3.3 && hi[2] < 4, `top at ${hi[2]}`);
});

test('pickColors is stable and varied', () => {
  assert.deepEqual(pickColors(77), pickColors(77));
  const shirts = new Set(Array.from({ length: 60 }, (_, i) => pickColors(i * 97).shirt));
  assert.ok(shirts.size >= 8);
});
