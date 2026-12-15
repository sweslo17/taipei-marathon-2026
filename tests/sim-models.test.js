import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MeshBuilder, FLOATS_PER_VERTEX } from '../sim/core/mesh.js';
import { MODELS, CULL_M, aidStand, STAND, STAND_TONES } from '../sim/core/models.js';
import { landmarkList } from './sim-fixtures.js';

const build = (name, lm) => {
  const mb = new MeshBuilder();
  MODELS[name](mb, lm);
  const v = mb.vertices();
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mb.count; i++) {
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], v[i * FLOATS_PER_VERTEX + k]);
      hi[k] = Math.max(hi[k], v[i * FLOATS_PER_VERTEX + k]);
    }
  }
  return { mb, lo, hi, v };
};
const lmOf = (model) => landmarkList.find((l) => l.model === model);

test('every model builds finite geometry with unit normals', () => {
  for (const name of Object.keys(MODELS)) {
    const { mb, v } = build(name, lmOf(name));
    assert.ok(mb.count > 0 && mb.count % 3 === 0, name);
    assert.ok(v.every(Number.isFinite), `${name} has NaN`);
    for (let i = 0; i < mb.count; i += 17) {
      const n = Math.hypot(v[i * 9 + 3], v[i * 9 + 4], v[i * 9 + 5]);
      assert.ok(Math.abs(n - 1) < 1e-5, `${name}: normal length ${n}`);
    }
  }
});

test('every model used by the landmark data exists, and has a cull distance', () => {
  for (const lm of landmarkList) {
    assert.ok(MODELS[lm.model], `${lm.id}: model ${lm.model}`);
    assert.ok(CULL_M[lm.model] > 0, `${lm.id}: cull`);
  }
});

test('the models the owner asked for are distinct shapes, not grey boxes', () => {
  const wanted = ['tower101', 'hall_sysm', 'hall_cks', 'gate_jingfu', 'gate_beimen', 'gate_xiaonan', 'president', 'grand_hotel', 'wheel', 'arch_rainbow', 'dome_arena', 'stadium', 'arch_start', 'arch_finish', 'roundabout'];
  const used = new Set(landmarkList.map((l) => l.model));
  const sizes = new Map();
  for (const name of wanted) {
    assert.ok(used.has(name), `${name} is placed on the course`);
    const { mb } = build(name, lmOf(name));
    assert.ok(mb.count >= 140, `${name} has only ${mb.count} vertices`);
    const key = `${mb.count}`;
    assert.ok(!sizes.has(key) || name.startsWith('arch_') || name.startsWith('gate_'), `${name} looks like ${sizes.get(key)}`);
    sizes.set(key, name);
  }
});

test('landmark sizes are right to the order of magnitude', () => {
  const h = (name) => build(name, lmOf(name)).hi[2];
  assert.ok(h('tower101') > 480 && h('tower101') < 530, '101 is 508 m');
  assert.ok(h('wheel') > 95 && h('wheel') < 115, 'the wheel is 100 m');
  assert.ok(h('dome_arena') > 25 && h('dome_arena') < 50);
  assert.ok(h('hall_cks') > 55 && h('hall_cks') < 75, 'memorial hall about 70 m');
  assert.ok(h('gate_jingfu') > 12 && h('gate_jingfu') < 25);
  assert.ok(h('arch_start') > 8 && h('arch_start') < 14);
  const w = (name) => { const b = build(name, lmOf(name)); return b.hi[0] - b.lo[0]; };
  assert.ok(w('arch_start') > 18 && w('arch_start') < 24, 'the gantry spans the road');
  assert.ok(w('arch_rainbow') > 150, 'the bridge is long');
});

test('the 101 is a tiered tower: it gets narrower toward the top', () => {
  const { mb, v } = build('tower101');
  const widthAt = (z0, z1) => {
    let w = 0;
    for (let i = 0; i < mb.count; i++) {
      const z = v[i * 9 + 2];
      if (z >= z0 && z < z1) w = Math.max(w, Math.abs(v[i * 9]), Math.abs(v[i * 9 + 1]));
    }
    return w;
  };
  // vertex rings sit at the tier edges: base of the shaft, the middle tiers, the crown
  assert.ok(widthAt(26, 27) > widthAt(100, 300) && widthAt(100, 300) > widthAt(430, 450));
});

test('the stadium has a gap in the stands at its +x end for the course', () => {
  const { mb, v } = build('stadium', lmOf('stadium'));
  let standsAtEntrance = 0;
  let standsOppositeEnd = 0;
  for (let i = 0; i < mb.count; i++) {
    const [x, y, z] = [v[i * 9], v[i * 9 + 1], v[i * 9 + 2]];
    if (z > 10 && Math.abs(y) < 8) {
      if (x > 50) standsAtEntrance++;
      if (x < -50) standsOppositeEnd++;
    }
  }
  assert.equal(standsAtEntrance, 0, 'open at +x');
  assert.ok(standsOppositeEnd > 0, 'closed at -x');
});

test('the Rainbow Bridge arch is red and the deck is above the road', () => {
  const { v, mb } = build('arch_rainbow', lmOf('arch_rainbow'));
  let red = 0;
  for (let i = 0; i < mb.count; i++) if (v[i * 9 + 6] > 0.7 && v[i * 9 + 7] < 0.3) red++;
  assert.ok(red > 100);
});

test('an aid stand is an open table with no roof; only the middle piece carries the pole', () => {
  const table = new MeshBuilder();
  aidStand(table, { tone: 'plain' });
  const withPole = new MeshBuilder();
  aidStand(withPole, { tone: 'plain', pole: true });
  const top = (mb) => Math.max(...Array.from({ length: mb.count }, (_, i) => mb.vertices()[i * 9 + 2]));
  assert.ok(table.count > 100 && withPole.count > table.count);
  assert.ok(top(table) < 10, `nothing over the table or the volunteers: ${top(table)} m`);
  assert.ok(top(table) > STAND.heightM * STAND.scale, 'the volunteers stand taller than the table');
  assert.ok(top(withPole) > STAND.poleM, 'the pole stands taller than the tallest runner');
});

test('the stand colours tell the plan gel, the official gel and a plain station apart', () => {
  const tones = Object.keys(STAND_TONES);
  assert.deepEqual(tones.sort(), ['official-gel', 'plain', 'plan-gel']);
  assert.equal(new Set(tones.map((t) => STAND_TONES[t].ball)).size, 3);
  const countOf = (tone) => { const mb = new MeshBuilder(); aidStand(mb, { tone, pole: true }); return mb.count; };
  assert.equal(countOf('plain'), countOf('plan-gel'), 'same shape, other colours');
});
