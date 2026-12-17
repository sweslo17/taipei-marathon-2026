// The pack of runners around the viewer: who is where, as a pure function of the viewer's km.
// Nothing here moves by itself: every runner has fixed traits and an offset from the viewer that is a function of km
// (so a seek to any km always shows the same pack, and the pack follows a fast tour as well as a slow run).
//
// Offsets are metres along the route relative to the viewer, wrapped inside a window. A runner who is a little faster
// than the viewer drifts forward and wraps from the front edge of the window to the back edge, far out of sight.

import { SPACING } from './scale.js';

export const WINDOW = { behindM: 140, aheadM: 170 };
export const MAX_LATERAL_M = 5; // the ribbon is 12 m wide

// Each race has its own tables (PACK_TABLES): how dense the field is along the course, and which other runners share the road.

/** Runners per metre of route, by km (linear between the knots). All lanes together. Full marathon. */
export const DENSITY_KNOTS = [
  [0, 0.55], [1.5, 0.5], [2.5, 0.36], [6, 0.26], [9.5, 0.2], [10.5, 0.14], [20, 0.1], [20.4, 0.055], [27, 0.04],
  [31, 0.03], [32, 0.022], [38.6, 0.014], [40.1, 0.016], [40.3, 0.03], [42.195, 0.04],
];
/** Faster half marathon runners who overtake the viewer (km 10 to 20.4). */
export const OVERTAKER_KNOTS = [[9.8, 0], [10.3, 0.05], [20, 0.05], [20.4, 0]];
/** Slow runners and walkers that the viewer overtakes (km 32 to 38.6). */
export const WALKER_KNOTS = [[31.5, 0], [32.5, 0.016], [37.5, 0.016], [38.6, 0]];
/** Half marathon finishers on the other carriageway of Nanjing East Road (km 40.15 to the stadium). */
export const OPPOSITE_KNOTS = [[40.1, 0], [40.4, 0.2], [41.8, 0.2], [42.0, 0]];

/**
 * The half marathon field: 19,000 runners on one start gun, so it stays packed until the course opens out on 樂群一路
 * (about km 15; a runner report: "到了樂群一路才不必說抱歉借過"), then thins, and fills up again toward the finish.
 */
export const HALF_DENSITY_KNOTS = [
  [0, 0.6], [1.5, 0.55], [2.5, 0.44], [6, 0.34], [11, 0.27], [15, 0.2], [15.7, 0.1], [18, 0.07], [20.5, 0.09], [21.0975, 0.16],
];
/** Slower full marathon runners on the same road (the full course shares 中山北路 to 堤頂大道, half km 7.1 to 17.36). */
export const HALF_SLOW_KNOTS = [[7.1, 0], [7.6, 0.035], [17, 0.035], [17.36, 0]];
/** Full marathon runners on the other carriageway of Nanjing East Road (half km 19.71 to the finish). */
export const HALF_OPPOSITE_KNOTS = [[19.71, 0], [20.0, 0.12], [21, 0.12], [21.0975, 0.06]];

/**
 * The tables of each race.
 *   density: runners of the viewer's own race
 *   pools: the other pools by km (a pool without knots is empty in that race)
 *   runs: which race the runners of a pool run, when it is not the viewer's own
 *   pacers: the pace group (null: the race has none)
 */
export const PACK_TABLES = {
  full: {
    race: 'full',
    density: DENSITY_KNOTS,
    pools: { over: OVERTAKER_KNOTS, walk: WALKER_KNOTS, opp: OPPOSITE_KNOTS },
    runs: { over: 'half', opp: 'half' },
    pacers: { targetSec: 3.5 * 3600, toleranceSec: 180 },
  },
  half: {
    race: 'half',
    density: HALF_DENSITY_KNOTS,
    pools: { slow: HALF_SLOW_KNOTS, opp: HALF_OPPOSITE_KNOTS },
    runs: { slow: 'full', opp: 'full' },
    pacers: null, // the 2026 order book names no half marathon pacers
  },
};

export const POOL_SIZES = { main: 340, over: 90, walk: 50, opp: 120, slow: 70 };

/** Linear interpolation in a [km, value] table; 0 outside. */
export function interp(knots, km) {
  if (km < knots[0][0] || km > knots.at(-1)[0]) return 0;
  for (let i = 1; i < knots.length; i++) {
    if (km <= knots[i][0]) {
      const [k0, v0] = knots[i - 1];
      const [k1, v1] = knots[i];
      return v0 + ((v1 - v0) * (km - k0)) / (k1 - k0);
    }
  }
  return knots.at(-1)[1];
}

/** Density of the main pack (the table holds values from km 0 on, so clamp to its ends). */
export const densityAt = (km, tables = PACK_TABLES.full) => interp(tables.density, Math.min(Math.max(km, 0), tables.density.at(-1)[0]));

/** Runners per metre of one pool at km in a race. */
export const poolDensityAt = (pool, km, tables) => (pool === 'main' ? densityAt(km, tables) : tables.pools[pool] ? interp(tables.pools[pool], km) : 0);

/** mulberry32: a small seeded random generator. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const wrap = (x, lo, hi) => lo + ((((x - lo) % (hi - lo)) + (hi - lo)) % (hi - lo));

/** Fixed traits of every candidate runner. Same seed, same pack. */
export function createPack(seed = 2026) {
  const rand = rng(seed);
  const make = (pool, n, trait) =>
    Array.from({ length: n }, (_, i) => ({
      id: `${pool}${i}`,
      pool,
      rank: (i + rand() * 0.9) / n, // spread evenly: a density of d switches on the first d * n slots
      hash: Math.floor(rand() * 1e9),
      phase0: rand() * Math.PI * 2,
      cadence: 0.92 + rand() * 0.2,
      scale: 0.93 + rand() * 0.14,
      a0: -WINDOW.behindM + rand() * (WINDOW.behindM + WINDOW.aheadM),
      ...trait(rand),
    }));
  return {
    main: make('main', POOL_SIZES.main, (r) => ({ lateral: (r() * 2 - 1) * MAX_LATERAL_M, v: (r() * 2 - 1) * 0.007, amp: 1 })),
    over: make('over', POOL_SIZES.over, (r) => ({ lateral: (r() * 2 - 1) * MAX_LATERAL_M, v: 0.045 + r() * 0.06, amp: 1.1 })),
    walk: make('walk', POOL_SIZES.walk, (r) => ({ lateral: (r() > 0.5 ? 1 : -1) * (2.8 + r() * 2.2), v: -(0.03 + r() * 0.07), amp: 0.5 })),
    opp: make('opp', POOL_SIZES.opp, (r) => ({ lateral: 11 + r() * 11, v: (r() * 2 - 1) * 0.01, amp: 1 })),
    slow: make('slow', POOL_SIZES.slow, (r) => ({ lateral: (r() * 2 - 1) * MAX_LATERAL_M, v: -(0.04 + r() * 0.12), amp: 0.85 })), // after the others: their values do not change
  };
}

/** The pace group (配速員) is shown when the target is within the race's tolerance of its pacer time (full: 3:30:00). */
export const hasPacers = (targetSec, tables = PACK_TABLES.full) =>
  Boolean(tables.pacers) && Math.abs(targetSec - tables.pacers.targetSec) <= tables.pacers.toleranceSec;

/**
 * Runners to draw around the viewer at km.
 * @param {object} p
 * @param {number} p.totalKm length of the course: nobody stands beyond its ends
 * @param {object} [p.tables] the race's tables (PACK_TABLES.full or .half)
 * @returns {Array<{ id, pool, race, kmAbs, lateral, scale, presence, hash, phase0, cadence, amp }>} presence is 0..1 (fades in and out);
 *   race is the race the runner runs ('full' or 'half')
 */
export function packAt({ km, pack, totalKm, tables = PACK_TABLES.full, targetSec = 0, figureScale = 1 }) {
  if (!(totalKm > 0)) throw new RangeError('packAt: totalKm is required');
  const out = [];
  const span = WINDOW.behindM + WINDOW.aheadM;
  for (const [pool, slots] of Object.entries(pack)) {
    const perM = poolDensityAt(pool, km, tables);
    if (perM <= 0) continue;
    const frac = (perM * span) / slots.length;
    for (const s of slots) {
      const presence = Math.min(1, Math.max(0, (frac - s.rank) * slots.length / 6));
      if (presence <= 0) continue;
      const off = wrap(s.a0 + s.v * km * 1000, -WINDOW.behindM, WINDOW.aheadM);
      const kmAbs = km + off / 1000;
      if (kmAbs < 0.002 || kmAbs > totalKm - 0.002) continue;
      out.push({ id: s.id, pool, race: tables.runs[pool] ?? tables.race, kmAbs, lateral: s.lateral, scale: s.scale, presence, hash: s.hash, phase0: s.phase0, cadence: s.cadence, amp: s.amp });
    }
  }
  if (hasPacers(targetSec, tables)) out.push(...pacerGroup(km, totalKm, figureScale).map((g) => ({ ...g, race: tables.race })));
  return out;
}

/**
 * Two pacers with balloons ahead of the viewer and a small group of runners tucked behind them, in rows.
 * The group is laid out for figures of drawn size `figureScale`, so big figures do not stand inside each other.
 */
export function pacerGroup(km, totalKm, figureScale = 1) {
  const base = { scale: 1, presence: 1, cadence: 1, amp: 1 };
  const at = (rel) => Math.min(Math.max(km + rel / 1000, 0.002), totalKm - 0.002);
  const side = Math.max(1.3, SPACING.lateralM * figureScale * 1.15); // across the road, between neighbours
  const row = Math.max(2.2, SPACING.alongM * figureScale * 1.2); // along the road, between rows
  const front = 8 + 3 * row; // the pacers stand this far ahead of the viewer: three rows fit behind them
  const group = [
    { id: 'pacer-a', pool: 'pacer', relM: front, lateral: -side / 2, hash: 4242, phase0: 0.4 },
    { id: 'pacer-b', pool: 'pacer', relM: front + 0.5, lateral: side / 2, hash: 4243, phase0: 2.9 },
  ];
  const r = rng(99);
  for (let i = 0; i < 9; i++) {
    const rowIndex = Math.floor(i / 3) + 1;
    group.push({
      id: `pace-f${i}`, pool: 'pace-follower', relM: front - rowIndex * row + (r() - 0.5) * row * 0.2,
      lateral: ((i % 3) - 1) * side + (r() - 0.5) * side * 0.15, hash: 5000 + i * 17, phase0: r() * 6.28,
    });
  }
  return group.map((g) => ({ ...base, ...g, kmAbs: at(g.relM) }));
}
