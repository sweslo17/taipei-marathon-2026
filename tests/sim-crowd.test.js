import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateCheerSpots, isEvidence, cheerAt, crowdClusters, SIZE_SPEC, KERB_M, ROWS, lateralOf, alongOf, REACH } from '../sim/core/crowd.js';
import { HALF_ROAD_M } from '../sim/core/placement.js';
import { CHEER_POSES } from '../sim/core/figure.js';
import { cheerData, route } from './sim-fixtures.js';

const spots = cheerData.spots;

test('the cheer-spot file passes its checks', () => {
  assert.deepEqual(validateCheerSpots(cheerData, route.totalKm), []);
});

test('every spot names its basis: a research line or "推測"', () => {
  for (const s of spots) assert.ok(isEvidence(s) || s.basis === '推測', `${s.id}: ${s.basis}`);
  assert.ok(spots.some(isEvidence), 'some spots come from the runner reports');
  assert.ok(spots.some((s) => s.basis === '推測'), 'the plausible defaults are marked as guesses');
});

test('an evidence basis points at a real line of the research file', () => {
  const lines = readFileSync(new URL('../research/03-runner-reports.md', import.meta.url), 'utf8').split('\n');
  for (const s of spots.filter(isEvidence)) {
    const refs = [...s.basis.matchAll(/03-runner-reports\.md:(\d+)/g)].map((m) => Number(m[1]));
    assert.ok(refs.length > 0, `${s.id}: names the research file and a line`);
    for (const n of refs) assert.ok(n >= 1 && n <= lines.length && lines[n - 1].trim().length > 0, `${s.id}: line ${n}`);
  }
});

test('the viaduct has no crowd, as the research says', () => {
  for (const s of spots) assert.ok(s.toKm <= 20.4 || s.fromKm >= 26.5, `${s.id} is on the viaduct`);
  for (const km of [21, 23, 25, 26]) assert.equal(cheerAt(spots, km), null);
  assert.ok(cheerData.quiet.length >= 1);
});

test('the crowd stands off the road, on the kerb, outside the ribbon, at every figure size', () => {
  for (const scale of [1, 4.5, 6.5, 9]) {
    for (const row of [0, 1, 2]) {
      for (const jit of [0, 0.5, 1]) {
        for (const sign of [-1, 1]) {
          const lat = lateralOf(sign, row, jit, scale);
          assert.equal(Math.sign(lat), sign);
          // the nearest edge of the body (shoulder, or a raised hand) is beyond the ribbon's edge
          assert.ok(Math.abs(lat) - REACH * scale >= HALF_ROAD_M + 0.4, `scale ${scale} row ${row}: ${lat}`);
        }
      }
    }
  }
  assert.ok(KERB_M > HALF_ROAD_M);
  for (const s of spots) {
    for (const c of crowdClusters(s)) {
      if (s.side) assert.equal(c.sign, s.side === 'right' ? 1 : -1);
      for (const p of c.people) assert.ok(p.row >= 0 && p.row < ROWS);
    }
  }
});

test('a row is farther out than the one in front of it, and the whole crowd grows with the figures', () => {
  assert.ok(lateralOf(1, 1, 0, 4.5) > lateralOf(1, 0, 0, 4.5));
  assert.ok(lateralOf(1, 2, 0, 4.5) > lateralOf(1, 1, 0, 4.5));
  assert.ok(lateralOf(1, 0, 0, 6.5) > lateralOf(1, 0, 0, 4.5));
  assert.ok(alongOf(2, 4.5) > alongOf(1, 4.5) && alongOf(1, 6.5) > alongOf(1, 4.5));
});

test('people face the road', () => {
  const [c] = crowdClusters(spots[0]);
  for (const p of c.people) {
    // on the right they face left (-90 from the running direction); on the left they face right (+90)
    assert.ok(Math.sign(p.faceDeg) === -c.sign, `${p.faceDeg} on side ${c.sign}`);
  }
});

test('a bigger size gives more people per km and denser clusters', () => {
  const people = (size) => crowdClusters({ id: `t${size}`, size, side: 'right', fromKm: 0, toKm: 0.5 }).reduce((n, c) => n + c.people.length, 0);
  assert.ok(people(1) < people(2) && people(2) < people(3));
  assert.ok(SIZE_SPEC[3].everyM < SIZE_SPEC[1].everyM);
  // dense: a big crowd has more than two people per metre of kerb, on both sides together
  const big = { id: 'big', size: 3, side: null, fromKm: 0, toKm: 0.5 };
  assert.ok(crowdClusters(big).reduce((n, c) => n + c.people.length, 0) / 500 > 2);
});

test('the clusters are in km order, inside the spot, and stand on both sides when the side is unknown', () => {
  for (const s of spots) {
    const cs = crowdClusters(s);
    assert.ok(cs.length > 3, s.id);
    for (let i = 1; i < cs.length; i++) assert.ok(cs[i].km >= cs[i - 1].km, `${s.id} sorted`);
    for (const c of cs) assert.ok(c.km >= s.fromKm - 1e-9 && c.km <= s.toKm + 1e-9, `${s.id} ${c.km}`);
    if (!s.side) assert.deepEqual([...new Set(cs.map((c) => c.sign))].sort(), [-1, 1], s.id);
    assert.equal(new Set(cs.map((c) => c.id)).size, cs.length, `${s.id}: unique ids`);
  }
});

test('the crowd is lively: several poses, and each person has their own phase', () => {
  const people = spots.flatMap((s) => crowdClusters(s)).flatMap((c) => c.people);
  const poses = new Set(people.map((p) => p.pose));
  for (const pose of ['wave', 'pump', 'jump', 'flag', 'board']) assert.ok(poses.has(pose), pose);
  assert.ok([...poses].every((p) => CHEER_POSES.includes(p)));
  assert.ok(new Set(people.slice(0, 200).map((p) => p.phase.toFixed(2))).size > 150);
  const moving = people.filter((p) => p.pose !== 'idle').length / people.length;
  assert.ok(moving > 0.9, `${moving} of the people move`);
});

test('a crowd is the same every time', () => {
  assert.deepEqual(crowdClusters(spots[1]), crowdClusters(spots[1]));
});

test('the HUD tag finds the spot the viewer is in', () => {
  assert.equal(cheerAt(spots, 0.2)?.id, 'start-crowd');
  assert.equal(cheerAt(spots, 41)?.id, 'nanjing-east');
  assert.equal(cheerAt(spots, 15), null);
});
