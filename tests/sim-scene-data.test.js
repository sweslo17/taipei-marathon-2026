import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRibbon, buildDeck, buildMarkers, buildRunner, postStyle, stripFeatures, RIBBON, DECK, POSTS,
} from '../sim/core/scene-data.js';
import { SECTION_COLORS, MARKER_COLORS } from '../sim/core/palette.js';
import { sectionAt } from '../src/domain/course.js';
import { haversineM, localFrame } from '../sim/core/geo.js';
import { route, course } from './sim-fixtures.js';

const sectionIdAt = (km) => sectionAt(course, km).id;
const ribbon = buildRibbon(route, sectionIdAt);
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} ${a} vs ${b}`);
const centroid = (f) => {
  const ring = f.geometry.coordinates[0].slice(0, -1);
  return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
};
const atKm = (fc, km) => fc.features.find((f) => Math.abs(f.properties.km - km) < 0.02);

test('ribbon: one closed 4-corner polygon per route segment, all numbers finite', () => {
  assert.ok(ribbon.features.length > 2800);
  for (const f of ribbon.features) {
    assert.equal(f.geometry.type, 'Polygon');
    const ring = f.geometry.coordinates[0];
    assert.equal(ring.length, 5);
    assert.deepEqual(ring[0], ring[4]);
    for (const c of ring) assert.ok(c.every(Number.isFinite));
    const { base, height } = f.properties;
    assert.ok(Number.isFinite(base) && height > base);
  }
});

test('ribbon: each quad is centred on its segment and about 2 x half-width wide', () => {
  const frame = localFrame(route.coords[0]);
  for (let i = 100; i < 2800; i += 97) {
    const f = ribbon.features.find((x) => Math.abs(x.properties.km - (route.km[i] + route.km[i + 1]) / 2) < 1e-9);
    if (!f) continue;
    const mid = [(route.coords[i][0] + route.coords[i + 1][0]) / 2, (route.coords[i][1] + route.coords[i + 1][1]) / 2];
    assert.ok(haversineM(centroid(f), mid) < 1.5, `quad ${i}`);
    const ring = f.geometry.coordinates[0].map(frame.toXY);
    const w = Math.hypot(ring[0][0] - ring[3][0], ring[0][1] - ring[3][1]);
    assert.ok(w > RIBBON.halfWidthM * 1.5 && w < RIBBON.halfWidthM * 2 * RIBBON.miterLimit + 0.1, `width ${w}`);
  }
});

test('ribbon: coloured by section', () => {
  for (const [km, id] of [[3, 'city'], [15, 'north'], [23, 'viaduct'], [32, 'river'], [40, 'finish']]) {
    assert.equal(atKm(ribbon, km).properties.sectionId, id);
    assert.equal(atKm(ribbon, km).properties.color, SECTION_COLORS[id]);
  }
});

test('ribbon: raised by the deck height on the viaduct and 中山橋, at ground level elsewhere', () => {
  assert.ok(atKm(ribbon, 23.3).properties.base > 20, 'top of the viaduct');
  assert.ok(atKm(ribbon, 22.0).properties.base > 8);
  assert.ok(atKm(ribbon, 14.0).properties.base > 3, '中山橋');
  for (const km of [1, 9, 18, 30, 41]) assert.ok(atKm(ribbon, km).properties.base < 2, `km ${km}`);
  assert.ok(atKm(ribbon, 41).properties.base > atKm(ribbon, 1).properties.base, 'later legs sit a little higher');
});

test('ribbon: neighbouring quads share their edge, so a bend has no gap', () => {
  const a = ribbon.features[300].geometry.coordinates[0];
  const b = ribbon.features[301].geometry.coordinates[0];
  assert.ok(haversineM(a[1], b[0]) < 0.2 && haversineM(a[2], b[3]) < 0.2);
});

test('stripFeatures skips zero-length segments and can return nothing', () => {
  const r = {
    coords: [[121.5, 25, 0], [121.5, 25, 0], [121.501, 25, 0]],
    km: [0, 0.1, 0.2],
    deckM: [0, 0, 0],
  };
  assert.equal(stripFeatures(r, 5, (i, ring) => ({ i, ring })).length, 1);
  assert.equal(stripFeatures(r, 5, () => null).length, 0);
});

test('deck: slabs, solid ramps and piers only where the route is raised', () => {
  const deck = buildDeck(route);
  const of = (kind) => deck.features.filter((f) => f.properties.kind === kind);
  assert.ok(deck.features.length > 300);
  assert.ok(of('slab').length > 200 && of('ramp').length > 10 && of('pier').length > 100);
  for (const f of of('slab')) {
    assert.ok(f.properties.base > 0 && f.properties.height > f.properties.base, 'hollow slab above the ground');
  }
  for (const f of of('ramp')) assert.equal(f.properties.base, 0, 'an approach ramp is solid down to the ground');
  for (const f of of('pier')) {
    assert.equal(f.properties.base, 0);
    assert.ok(f.properties.height > 0.5);
    const c = centroid(f);
    let ok = false;
    for (let k = 13.5; k <= 26.6; k += 0.02) {
      const q = route.pointAt(k);
      if (q.deckM >= DECK.minDeckM && haversineM(c, [q.lon, q.lat]) < 1.5) { ok = true; break; }
    }
    assert.ok(ok, 'pier is on the raised part of the route');
  }
  // Nothing on flat ground: every deck feature is near a raised point of the route.
  for (const f of deck.features) {
    const c = centroid(f);
    let near1 = false;
    for (let k = 13.4; k <= 26.7; k += 0.01) {
      const q = route.pointAt(k);
      if (q.deckM >= 0.3 && haversineM(c, [q.lon, q.lat]) < 14) { near1 = true; break; }
    }
    assert.ok(near1, 'deck feature near a raised part of the route');
  }
  // The deck reaches the top level of the viaduct.
  assert.ok(Math.max(...of('slab').map((f) => f.properties.height)) > 22);
});

test('postStyle: km every km, bigger every 5; aid stations get no post (they have their own stand and sign)', () => {
  assert.equal(postStyle({ kind: 'km', km: 7 }), 'km');
  assert.equal(postStyle({ kind: 'km', km: 10 }), 'km5');
  assert.equal(postStyle({ kind: 'aid', km: 25 }), null);
  assert.equal(postStyle({ kind: 'aid', km: 20 }), null);
  assert.equal(postStyle({ kind: 'floodgate', km: 28.17 }), 'gate');
  assert.equal(postStyle({ kind: 'turnaround', km: 26.8 }), 'turnaround');
  assert.equal(postStyle({ kind: 'section', km: 10 }), null);
});

test('markers: posts and labels for every km, turnaround, gate, start and finish', () => {
  const { posts, labels } = buildMarkers(route);
  const kinds = (k) => posts.features.filter((f) => f.properties.kind === k && f.properties.height - f.properties.base >= POSTS[k].height - 0.01);
  assert.equal(kinds('km').length + kinds('km5').length, 42, '1..42 km');
  assert.equal(kinds('km5').length, 8, '5 10 15 20 25 30 35 40');
  assert.equal(kinds('gel').length + kinds('aid').length, 0, 'no posts at the aid stations');
  assert.equal(kinds('turnaround').length, 2);
  assert.equal(kinds('gate').length, 2);
  assert.equal(kinds('start').length, 1);
  assert.equal(kinds('finish').length, 1);
  assert.equal(labels.features.length, 42 + 2 + 2 + 2);
  const texts = labels.features.map((f) => f.properties.text);
  assert.ok(texts.includes('5') && texts.includes('42') && texts.includes('起點') && texts.includes('終點') && texts.includes('折返'));
  assert.ok(!texts.some((t) => t.startsWith('水站')), 'the station names are on the 3D signs');
});

test('markers: colours by kind, posts on the viaduct stand on the deck', () => {
  const { posts } = buildMarkers(route);
  const col = (k) => posts.features.find((f) => f.properties.kind === k).properties.color;
  assert.equal(col('turnaround'), MARKER_COLORS.turnaround);
  const on = posts.features.filter((f) => f.properties.kind === 'km5' && f.properties.base > 10);
  assert.ok(on.length >= 2, 'km 25 (and 20-26) markers stand on the deck: base is the deck height');
});

test('markers: posts stand beside the route (about 9 m), not on the ribbon', () => {
  const { posts } = buildMarkers(route);
  const f = posts.features.find((p) => p.properties.kind === 'start');
  const start = route.pointAt(0);
  const d = haversineM(centroid(f), [start.lon, start.lat]);
  near(d, 9, 1.5);
});

test('runner: halo disc and body, raised by the deck height; a beacon only when asked for', () => {
  const r = buildRunner({ lon: 121.5, lat: 25, deckM: 20 });
  assert.equal(r.features.length, 2);
  for (const f of r.features) {
    assert.ok(f.properties.base >= 20 && f.properties.height > f.properties.base);
    assert.deepEqual(f.geometry.coordinates[0][0], f.geometry.coordinates[0].at(-1));
  }
  const tall = buildRunner({ lon: 121.5, lat: 25, deckM: 20 }, { beaconM: 100 });
  assert.equal(tall.features.length, 3);
  assert.ok(tall.features[2].properties.height - tall.features[2].properties.base >= 100);
  const flat = buildRunner({ lon: 121.5, lat: 25, deckM: 0 });
  assert.ok(flat.features[0].properties.base < 3);
});
