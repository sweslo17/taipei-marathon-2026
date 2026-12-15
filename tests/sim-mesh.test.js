import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MeshBuilder, FLOATS_PER_VERTEX } from '../sim/core/mesh.js';

const tris = (mb) => {
  const v = mb.vertices();
  const out = [];
  for (let i = 0; i < mb.count; i += 3) {
    const at = (k) => Array.from(v.slice((i + k) * FLOATS_PER_VERTEX, (i + k) * FLOATS_PER_VERTEX + 9));
    out.push([at(0), at(1), at(2)]);
  }
  return out;
};
const centroid = (t) => [0, 1, 2].map((k) => (t[0][k] + t[1][k] + t[2][k]) / 3);

/** For a convex solid around `inside`: every stored normal must point away from it. */
function assertOutward(mb, inside, label) {
  for (const t of tris(mb)) {
    const c = centroid(t);
    const n = t[0].slice(3, 6);
    const dot = n.reduce((s, x, k) => s + x * (c[k] - inside[k]), 0);
    assert.ok(dot > 0, `${label}: a normal points inward`);
    assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-6, `${label}: normal is not unit length`);
  }
}

test('a box has 12 triangles, stands on z = 0 and has outward unit normals', () => {
  const mb = new MeshBuilder();
  mb.box(2, 4, 6, '#ff0000');
  assert.equal(mb.count, 36);
  const zs = tris(mb).flatMap((t) => t.map((p) => p[2]));
  assert.equal(Math.min(...zs), 0);
  assert.equal(Math.max(...zs), 6);
  assertOutward(mb, [0, 0, 3], 'box');
});

test('open boxes drop their caps', () => {
  const mb = new MeshBuilder();
  mb.box(1, 1, 1, '#fff', { bottom: false, top: false });
  assert.equal(mb.count, 24);
});

test('taper, frustum and dome have outward normals', () => {
  for (const [name, fn, inside] of [
    ['taper', (m) => m.taper(10, 10, 4, 4, 8, '#fff'), [0, 0, 3]],
    ['frustum', (m) => m.frustum(5, 2, 10, '#fff', 12), [0, 0, 3]],
    ['dome', (m) => m.dome(5, '#fff', 12, 4), [0, 0, 0.1]],
    ['sphere', (m) => m.sphere(2, '#fff', 10, 5), [0, 0, 2]],
  ]) {
    const mb = new MeshBuilder();
    fn(mb);
    assert.ok(mb.count > 0, name);
    assertOutward(mb, inside, name);
  }
});

test('transforms move and turn what is drawn; with() restores them', () => {
  const mb = new MeshBuilder();
  mb.with((m) => m.translate(10, 0, 0).box(2, 2, 2, '#fff'));
  mb.box(2, 2, 2, '#fff'); // back at the origin
  const xs = tris(mb).map((t) => centroid(t)[0]);
  assert.ok(xs.slice(0, 12).every((x) => x > 8), 'moved box');
  assert.ok(xs.slice(12).every((x) => Math.abs(x) < 2), 'restored transform');
  // rotateZ turns counter-clockwise seen from above: +x goes to +y
  const r = new MeshBuilder();
  r.rotateZ(90).box(2, 2, 2, '#fff');
  const p = r.point(1, 0, 0);
  assert.ok(Math.abs(p[0]) < 1e-9 && Math.abs(p[1] - 1) < 1e-9);
});

test('the buffer grows, clear() empties it and toFloat32Array() is a copy', () => {
  const mb = new MeshBuilder(8);
  for (let i = 0; i < 50; i++) mb.box(1, 1, 1, '#fff');
  assert.equal(mb.count, 50 * 36);
  const copy = mb.toFloat32Array();
  assert.equal(copy.length, 50 * 36 * FLOATS_PER_VERTEX);
  mb.clear();
  assert.equal(mb.count, 0);
  assert.equal(copy.length, 50 * 36 * FLOATS_PER_VERTEX);
});

test('colours are written as 0..1 rgb', () => {
  const mb = new MeshBuilder();
  mb.box(1, 1, 1, '#ff8000');
  const v = mb.vertices();
  assert.ok(Math.abs(v[6] - 1) < 1e-6 && Math.abs(v[7] - 128 / 255) < 1e-6 && v[8] === 0);
});

test('hoop, tube, annulus, prism and roofs produce finite geometry', () => {
  const mb = new MeshBuilder();
  mb.hoop(10, 1, '#fff', 16);
  mb.tube([[0, 0, 0], [5, 0, 5], [10, 0, 0]], 1, '#fff');
  mb.annulus(2, 5, '#fff', { segments: 12 });
  mb.prism([[-1, -1], [1, -1], [1, 1], [-1, 1]], 3, '#fff');
  mb.hipRoof(10, 8, 3, '#fff', 4);
  mb.gableRoof(10, 8, 3, '#fff');
  mb.beam([0, 0, 0], [3, 4, 5], 0.5, '#fff');
  assert.ok(mb.count > 100);
  assert.ok(mb.vertices().every(Number.isFinite));
});
