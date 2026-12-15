import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStatics, landmarkMeshes, aidMeshes, aidAnchors, AID_STAND } from '../sim/core/scene-statics.js';
import { route, placed, fuel, gelKms, cheerData, course } from './sim-fixtures.js';

const statics = buildStatics({ route, placed, stations: fuel.stations, gelKms, cheerSpots: cheerData.spots });

test('statics are finite meshes with a geographic origin and a cull distance', () => {
  assert.ok(statics.length > 40);
  const ids = new Set();
  for (const m of statics) {
    assert.ok(!ids.has(m.id), `duplicate ${m.id}`);
    ids.add(m.id);
    assert.ok(m.vertices instanceof Float32Array && m.vertices.length % 27 === 0, m.id);
    assert.ok(m.vertices.every(Number.isFinite), m.id);
    assert.ok(Number.isFinite(m.origin.lon) && Number.isFinite(m.origin.lat), m.id);
    assert.ok(m.cullM > 0 && m.topM > 0);
  }
});

test('one mesh per place: the gate passed twice is built once and serves both entries', () => {
  const lm = landmarkMeshes(placed);
  const gate = lm.filter((m) => m.landmarkIds.includes('jingfu-gate-a'));
  assert.equal(gate.length, 1);
  assert.deepEqual(gate[0].landmarkIds.sort(), ['jingfu-gate-a', 'jingfu-gate-b']);
  assert.equal(lm.flatMap((m) => m.landmarkIds).length, placed.length, 'every landmark is covered');
});

test('the 101 mesh reaches 500 m, the pins are shorter, labels can use the top', () => {
  const lm = landmarkMeshes(placed);
  const top = (id) => lm.find((m) => m.landmarkIds.includes(id)).topM;
  assert.ok(top('taipei-101') > 480);
  assert.ok(top('taipei-station') < 60);
});

test('every aid station has its open tables and a pole, standing on the running surface edge', () => {
  const aid = aidMeshes(route, fuel.stations);
  assert.equal(aid.length, course.aidStations.length);
  assert.equal(AID_STAND.count, 3);
  for (const m of aid) {
    assert.ok(m.vertices.length / 9 > 3 * 150, `${m.id} has ${m.vertices.length / 9} vertices`);
    assert.ok(m.topM > 22, `${m.id} pole top ${m.topM}`);
  }
});

test('the sign anchors hang over the pole of every station, on the deck at the viaduct stations', () => {
  const anchors = aidAnchors(route, fuel.stations);
  assert.equal(anchors.length, 15);
  for (const a of anchors) assert.ok(Number.isFinite(a.lon) && Number.isFinite(a.lat) && a.alt > 22, `${a.km}`);
  const alt = (km) => anchors.find((a) => a.km === km).alt;
  assert.ok(alt(22.5) > alt(5) + 8, 'the viaduct stations stand on the deck');
  assert.ok(alt(25) > alt(22.5) + 8, 'and the deck at 25 km is higher still');
});

test('the crowds are not static meshes: they move, so they are built every frame', () => {
  assert.ok(!statics.some((m) => m.id.startsWith('crowd:')));
});

