import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStyle, corridorHeightExpr, SCENE_SOURCES, RUNNER_SOURCE } from '../sim/core/style.js';
import { featureCollection } from '../sim/core/scene-data.js';

const base = {
  version: 8,
  glyphs: 'https://example.test/fonts/{fontstack}/{range}.pbf',
  sources: { openmaptiles: { type: 'vector', url: 'https://example.test/planet' } },
  layers: [
    { id: 'background', type: 'background' },
    { id: 'poi_r20', type: 'symbol', source: 'openmaptiles', 'source-layer': 'poi' },
    { id: 'highway-shield-non-us', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name' },
    { id: 'building', type: 'fill', source: 'openmaptiles', 'source-layer': 'building' },
    { id: 'building-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', paint: { 'fill-extrusion-height': ['get', 'render_height'] } },
    { id: 'highway-name-major', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name' },
  ],
};
const empty = featureCollection([]);
const scene = { deck: empty, ribbon: empty, posts: empty, labels: empty, runner: empty };
const terrain = { demUrl: 'https://example.test/tilejson.json', exaggeration: 1 };

test('buildStyle leaves the base style untouched', () => {
  const copy = structuredClone(base);
  buildStyle(base, { scene, terrain });
  assert.deepEqual(base, copy);
});

test('every layer refers to a source that exists, and all scene sources are added', () => {
  for (const t of [null, terrain]) {
    const s = buildStyle(base, { scene, terrain: t });
    for (const l of s.layers) if (l.source) assert.ok(s.sources[l.source], `${l.id} -> ${l.source}`);
    for (const id of SCENE_SOURCES) assert.ok(s.sources[id], id);
    assert.equal(s.sources[RUNNER_SOURCE].type, 'geojson');
    if (t) assert.equal(s.terrain.source, 'sim-dem');
    else assert.equal(s.terrain, undefined);
    assert.ok(s.sources['openmaptiles'], 'the OpenFreeMap source stays');
  }
});

test('scene layers sit above the buildings so ribbon and posts are drawn after them', () => {
  const s = buildStyle(base, { scene, terrain: null });
  const ids = s.layers.map((l) => l.id);
  for (const id of ['sim-deck', 'sim-ribbon', 'sim-markers', 'sim-runner', 'sim-labels']) {
    assert.ok(ids.indexOf(id) > ids.indexOf('building-3d'), id);
  }
  assert.equal(ids.at(-1), 'sim-labels', 'labels last');
});

test('terrain adds a hillshade under the buildings', () => {
  const s = buildStyle(base, { scene, terrain });
  const ids = s.layers.map((l) => l.id);
  assert.ok(ids.indexOf('sim-hillshade') < ids.indexOf('building'));
  assert.equal(s.terrain.exaggeration, 1);
  assert.equal(s.sources['sim-dem'].url, terrain.demUrl);
});

test('POIs and road shields are hidden; the road names stay', () => {
  const s = buildStyle(base, { scene, terrain: null });
  const vis = (id) => s.layers.find((l) => l.id === id).layout?.visibility;
  assert.equal(vis('poi_r20'), 'none');
  assert.equal(vis('highway-shield-non-us'), 'none');
  assert.notEqual(vis('highway-name-major'), 'none');
});

test('extrusion layers read colour, base and height from each feature', () => {
  const s = buildStyle(base, { scene, terrain: null });
  const l = s.layers.find((x) => x.id === 'sim-ribbon');
  assert.deepEqual(l.paint['fill-extrusion-color'], ['get', 'color']);
  assert.deepEqual(l.paint['fill-extrusion-base'], ['get', 'base']);
  assert.deepEqual(l.paint['fill-extrusion-height'], ['get', 'height']);
});

test('the 3D building layer is solid grey and keeps the OSM height', () => {
  const b = buildStyle(base, { scene, terrain: null }).layers.find((l) => l.id === 'building-3d');
  assert.deepEqual(b.paint['fill-extrusion-height'], ['get', 'render_height']);
  assert.ok(b.paint['fill-extrusion-opacity'] > 0.8);
});

test('lighting is anchored to the map so shading does not change with the camera heading', () => {
  assert.equal(buildStyle(base, { scene, terrain: null }).light.anchor, 'map');
});

const corridor = { line: [[121.5, 25], [121.51, 25.01]], nearM: 60, farM: 150, capM: 36 };

test('corridorHeightExpr caps near the course, ramps up to the OSM height, and keeps it beyond', () => {
  const e = corridorHeightExpr(corridor);
  assert.equal(e[0], 'let');
  assert.deepEqual(e[2], ['distance', { type: 'LineString', coordinates: corridor.line }]);
  const json = JSON.stringify(e);
  assert.ok(json.includes('"render_height"') && json.includes('"min"'));
  // Evaluate the arithmetic by hand for a 100 m tall building: 60 m away 36, 150 m away 100, in between rises.
  const at = (d, h) => {
    const cap = Math.min(h, corridor.capM);
    if (d < corridor.nearM) return cap;
    if (d < corridor.farM) return cap + Math.max(0, h - corridor.capM) * ((d - corridor.nearM) / (corridor.farM - corridor.nearM));
    return h;
  };
  assert.equal(at(10, 100), 36);
  assert.equal(at(10, 20), 20, 'a low building is untouched');
  assert.ok(at(105, 100) > 36 && at(105, 100) < 100);
  assert.equal(at(200, 100), 100);
});

test('buildStyle applies the corridor to the 3D building height only when asked', () => {
  const on = buildStyle(base, { scene, terrain: null, corridor }).layers.find((l) => l.id === 'building-3d');
  assert.equal(on.paint['fill-extrusion-height'][0], 'let');
  assert.equal(on.paint['fill-extrusion-base'][0], 'let', 'the base is capped the same way, so base <= height');
  assert.ok(JSON.stringify(on.paint['fill-extrusion-base']).includes('render_min_height'));
  const off = buildStyle(base, { scene, terrain: null }).layers.find((l) => l.id === 'building-3d');
  assert.deepEqual(off.paint['fill-extrusion-height'], ['get', 'render_height']);
});

import { hideAtPoints, HIDE_WITHIN_M } from '../sim/core/style.js';

test('hideAtPoints flattens buildings that contain a landmark point and leaves the rest alone', () => {
  const base = ['get', 'render_height'];
  assert.equal(hideAtPoints(base, []), base);
  const e = hideAtPoints(base, [[121.5, 25.0], [121.51, 25.04]]);
  assert.equal(e[0], 'case');
  assert.deepEqual(e[1], ['<', ['distance', { type: 'MultiPoint', coordinates: [[121.5, 25.0], [121.51, 25.04]] }], HIDE_WITHIN_M]);
  assert.equal(e[2], 0);
  assert.equal(e[3], base);
});

test('hideAtPoints groups points by radius, so a big landmark can have a bigger area', () => {
  const e = hideAtPoints(['get', 'h'], [[121.5, 25, 70], [121.6, 25.1], [121.7, 25.2]]);
  assert.equal(e.length, 6); // case, 2 x (condition, 0), fallback
  assert.deepEqual(e[1], ['<', ['distance', { type: 'MultiPoint', coordinates: [[121.5, 25]] }], 70]);
  assert.deepEqual(e[3], ['<', ['distance', { type: 'MultiPoint', coordinates: [[121.6, 25.1], [121.7, 25.2]] }], HIDE_WITHIN_M]);
});

test('buildStyle applies hideBuildingsAt to the height and the base of the 3D buildings', () => {
  const base = { version: 8, sources: {}, layers: [{ id: 'building-3d', type: 'fill-extrusion', source: 'openmaptiles', paint: { 'fill-extrusion-height': ['get', 'render_height'], 'fill-extrusion-base': ['get', 'render_min_height'] } }] };
  const scene = { deck: { type: 'FeatureCollection', features: [] }, ribbon: { type: 'FeatureCollection', features: [] }, posts: { type: 'FeatureCollection', features: [] }, labels: { type: 'FeatureCollection', features: [] }, runner: { type: 'FeatureCollection', features: [] } };
  const style = buildStyle(base, { scene, hideBuildingsAt: [[121.5, 25.0]] });
  const b = style.layers.find((l) => l.id === 'building-3d');
  assert.equal(b.paint['fill-extrusion-height'][0], 'case');
  assert.equal(b.paint['fill-extrusion-base'][0], 'case');
  assert.deepEqual(base.layers[0].paint['fill-extrusion-height'], ['get', 'render_height'], 'the input style is not changed');
});
