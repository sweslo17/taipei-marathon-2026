// Low-poly models of the landmarks, the aid stations and the start and finish gantries. Pure geometry.
// Every model is built in its own frame: x to the right of the front, y toward the front, z up, origin on the ground at
// the centre. The caller turns the frame so that the front faces the course.
import { rgb, shade } from './mesh.js';
import { rng } from './pack.js';
import { addSpectator } from './figure.js';
import { FIGURE_SCALE } from './scale.js';

const STONE = '#d9d4c8';
const WHITE = '#f5f3ee';
const GOLD_ROOF = '#dca92b';
const BRICK_RED = '#a65742';
const PALACE_RED = '#b3262d';

// --- big landmarks ---------------------------------------------------------------------------------------------------
export function tower101(mb) {
  const GLASS = '#3fb0c4';
  const GOLD = '#c9a227';
  mb.box(110, 100, 26, '#d4cfc4');
  mb.translate(0, 0, 26);
  mb.taper(56, 56, 40, 40, 50, GLASS);
  mb.translate(0, 0, 50);
  for (let i = 0; i < 8; i++) {
    mb.taper(38, 38, 46, 46, 36, GLASS, { bottom: false });
    mb.translate(0, 0, 36);
    mb.box(47.5, 47.5, 3, GOLD, { bottom: false });
    mb.translate(0, 0, 3);
  }
  mb.taper(40, 40, 24, 24, 44, GLASS, { bottom: false });
  mb.translate(0, 0, 44);
  mb.box(24, 24, 16, GOLD);
  mb.translate(0, 0, 16);
  mb.frustum(2.2, 0.5, 58, '#cfd8dc', 8);
}

/** Sun Yat-sen Memorial Hall: a square hall with a double yellow hip roof on a wide platform. */
export function hallSysm(mb) {
  mb.box(112, 100, 2.5, STONE);
  mb.with((m) => m.translate(0, 55, 0).box(34, 10, 2, STONE)); // front steps
  mb.translate(0, 0, 2.5);
  mb.box(66, 58, 16, WHITE);
  for (let i = -3; i <= 3; i++) mb.with((m) => m.translate(i * 9, 30.5, 0).box(2, 2, 16, '#c5bfae')); // front columns
  mb.translate(0, 0, 16);
  mb.hipRoof(74, 66, 7, GOLD_ROOF, 14, { overhang: 2 });
  mb.translate(0, 0, 6);
  mb.box(44, 38, 7, WHITE);
  mb.translate(0, 0, 7);
  mb.hipRoof(54, 48, 11, GOLD_ROOF, 18, { overhang: 2 });
}

/** Chiang Kai-shek Memorial Hall: white octagonal hall with a blue tiled roof, on a stepped white base. */
export function hallCks(mb) {
  const BLUE = '#2d5fa8';
  mb.box(104, 104, 3, WHITE);
  mb.translate(0, 0, 3);
  mb.box(90, 90, 3, WHITE);
  mb.translate(0, 0, 3);
  mb.box(76, 76, 3, WHITE);
  mb.with((m) => m.translate(0, 40, 0).box(24, 14, 5, WHITE)); // front steps
  mb.translate(0, 0, 3);
  mb.box(58, 58, 22, WHITE);
  mb.translate(0, 0, 22);
  mb.annulus(0, 36, WHITE, { segments: 8, thick: 1.2 });
  mb.lathe([[0, 1.2], [37, 1.2], [25, 12], [0, 12]], 8, BLUE, { phase: 22.5 });
  mb.translate(0, 0, 12);
  mb.lathe([[0, 0], [22, 0], [13, 9], [0, 9]], 8, BLUE, { phase: 22.5 });
  mb.translate(0, 0, 9);
  mb.frustum(5, 0.6, 12, '#d4af37', 8);
}

/**
 * A city gate: stone base with a passage, a wooden hall and tiled hip roofs.
 * Front faces +y, the passage runs along y.
 */
function gate(mb, { w, d, baseH, hallH, tiers, roof }) {
  mb.box(w, d, baseH, '#b8ae98');
  mb.with((m) => m.translate(0, 0, 0).box(w * 0.28, d + 0.6, baseH * 0.68, '#2b2622')); // passage, seen through the base
  mb.with((m) => m.translate(0, 0, baseH - 0.4).box(w + 0.8, d + 0.8, 0.8, '#9a9078')); // string course
  mb.translate(0, 0, baseH);
  mb.box(w * 0.8, d * 0.72, hallH, '#8a3b2b');
  mb.translate(0, 0, hallH);
  for (let i = 0; i < tiers; i++) {
    const k = 1 - i * 0.28;
    mb.hipRoof(w * 0.98 * k, d * 0.9 * k, 3.2, roof, w * 0.5 * k, { overhang: 1.2 });
    mb.translate(0, 0, 3.2);
    if (i + 1 < tiers) {
      mb.box(w * 0.5, d * 0.45, 2.4, '#8a3b2b');
      mb.translate(0, 0, 2.4);
    }
  }
}
export const gateJingfu = (mb) => gate(mb, { w: 17, d: 11, baseH: 8, hallH: 3.6, tiers: 2, roof: '#4b7f6d' });
export const gateBeimen = (mb) => gate(mb, { w: 15, d: 11, baseH: 7.5, hallH: 4, tiers: 1, roof: '#5a6b58' });
export const gateXiaonan = (mb) => gate(mb, { w: 13, d: 9, baseH: 6, hallH: 3.4, tiers: 1, roof: '#6a7a5e' });

/** Presidential Office Building: red brick block with a central tower. Front faces +y. */
export function president(mb) {
  mb.box(122, 46, 22, BRICK_RED);
  mb.with((m) => m.translate(0, 0, 22).box(124, 48, 1.6, '#d8d0c0'));
  for (const sx of [-1, 1]) {
    mb.with((m) => m.translate(sx * 50, 4, 0).box(24, 54, 26, BRICK_RED).translate(0, 0, 26).hipRoof(26, 56, 6, '#6f6a62', 20));
  }
  mb.with((m) => {
    m.translate(0, 4, 23.6).box(22, 22, 40, BRICK_RED);
    m.translate(0, 0, 40).box(24, 24, 1.6, '#d8d0c0');
    m.translate(0, 0, 1.6).hipRoof(18, 18, 9, '#6f6a62', 0);
    m.translate(0, 0, 9).box(1.2, 1.2, 8, '#cfd8dc');
  });
  mb.with((m) => m.translate(0, 26, 0).box(30, 6, 12, '#cdbfa8').translate(0, 0, 12).gableRoof(32, 8, 4, '#6f6a62')); // portico
}

/** Grand Hotel: a red palace with yellow glazed roofs. Front faces +y. */
export function grandHotel(mb) {
  mb.box(132, 58, 4, STONE);
  mb.translate(0, 0, 4);
  mb.box(106, 42, 24, PALACE_RED);
  for (let i = -8; i <= 8; i++) mb.with((m) => m.translate(i * 6, 21.8, 0).box(1.4, 1.2, 24, '#8d1b21'));
  mb.with((m) => m.translate(0, 0, 24).box(112, 48, 2, GOLD_ROOF));
  mb.translate(0, 0, 26);
  mb.hipRoof(118, 54, 9, GOLD_ROOF, 70, { overhang: 1 });
  mb.with((m) => {
    m.translate(0, 0, 4).box(56, 28, 14, PALACE_RED);
    m.translate(0, 0, 14).box(62, 34, 2, GOLD_ROOF);
    m.translate(0, 0, 2).hipRoof(70, 40, 16, GOLD_ROOF, 30, { overhang: 1 });
  });
  for (const sx of [-1, 1]) {
    mb.with((m) => {
      m.translate(sx * 50, 0, -22).box(24, 32, 16, PALACE_RED);
      m.translate(0, 0, 16).hipRoof(30, 38, 11, GOLD_ROOF, 10, { overhang: 1 });
    });
  }
}

/** Miramar Ferris wheel (100 m). The wheel stands in the x-z plane, seen from the front (+y). */
export function wheel(mb) {
  const R = 50;
  const hub = 53;
  mb.with((m) => {
    m.translate(0, 0, hub);
    m.hoop(R, 1.3, '#e84a5f', 40);
    m.hoop(R - 5, 0.8, '#f3f3f3', 40);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 2 * Math.PI;
      m.beam([0, 0, 0], [(R - 5) * Math.cos(a), 0, (R - 5) * Math.sin(a)], 0.5, '#d9d9d9');
    }
    const cabs = ['#ff7043', '#42a5f5', '#66bb6a', '#ffca28', '#ab47bc', '#26c6da'];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * 2 * Math.PI;
      m.with(() => m.translate(R * Math.cos(a), 0, R * Math.sin(a) - 3.4).box(3.4, 3.2, 3.2, cabs[i % cabs.length]));
    }
    m.box(5, 4, 5, '#cfd8dc');
  });
  for (const sy of [-1, 1]) {
    mb.beam([0, sy * 4.5, hub], [-24, sy * 8, 0], 2.2, '#e0e0e0');
    mb.beam([0, sy * 4.5, hub], [24, sy * 8, 0], 2.2, '#e0e0e0');
  }
  mb.beam([-24, -8, 1], [24, -8, 1], 2, '#bdbdbd');
  mb.beam([-24, 8, 1], [24, 8, 1], 2, '#bdbdbd');
}

/** Rainbow Bridge: a red steel arch over a deck. x runs along the bridge. */
export function archRainbow(mb, lm) {
  const L = lm?.lengthM ?? 165;
  const rise = Math.min(44, L * 0.27);
  const deckZ = 14;
  const arch = (s) => deckZ + rise * 4 * s * (1 - s);
  mb.with((m) => m.translate(0, 0, deckZ - 1.6).box(L + 12, 7, 1.6, '#9aa0a6'));
  const pts = Array.from({ length: 25 }, (_, k) => {
    const s = k / 24;
    return [-L / 2 + L * s, 0, arch(s)];
  });
  mb.tube(pts, 2.2, '#d7263d');
  for (let s = 0.06; s < 0.95; s += 0.055) {
    const x = -L / 2 + L * s;
    mb.beam([x, 0, deckZ], [x, 0, arch(s)], 0.4, '#e9e9e9');
  }
  for (const x of [-L / 6, L / 6]) mb.with((m) => m.translate(x, 0, 0).box(3.4, 6, deckZ - 1.6, '#bdbdbd'));
  for (const sx of [-1, 1]) mb.with((m) => m.translate(sx * (L / 2 + 6), 0, 0).box(6, 8, deckZ - 1.6, '#bdbdbd')); // abutments clear of the road under the south end
}

/** Taipei Arena: a low drum under a shallow dome. */
export function domeArena(mb) {
  mb.cylinder(76, 10, '#c8cdd4', 36);
  mb.with((m) => m.translate(0, 0, 10).scale(1, 1, 0.34).dome(80, '#e6e9ee', 36, 6));
  mb.with((m) => m.translate(0, 0, 9.4).annulus(74, 80, '#aab0ba', { segments: 36, thick: 1.2 }));
}

/**
 * Taipei Stadium: an oval bowl with a red track and a green field. x runs along the long axis.
 * The end at +x has a gap in the stands: the course runs in through it to the finish on the track.
 */
export function stadium(mb, lm) {
  const a = (lm?.lengthM ?? 210) / 2;
  const squash = (lm?.widthM ?? 162) / (lm?.lengthM ?? 210);
  const GAP = 15; // degrees each side of the +x end
  const N = 48;
  mb.scale(1, squash, 1);
  mb.cylinder(a * 0.44, 0.4, '#5f9e4a', 40);
  mb.annulus(a * 0.44, a * 0.6, '#b5483a', { segments: 40, thick: 0.45 });
  const rIn = a * 0.64;
  const rOut = a * 0.98;
  const zIn = 1;
  const zOut = 21;
  const at = (r, t, z) => [r * Math.cos(t), r * Math.sin(t), z];
  for (let i = 0; i < N; i++) {
    const t0 = (i / N) * 2 * Math.PI;
    const t1 = ((i + 1) / N) * 2 * Math.PI;
    const mid = (t0 + t1) / 2;
    const fromEnd = Math.abs(((mid * 180) / Math.PI + 180) % 360 - 180);
    if (fromEnd < GAP) continue;
    const cx = Math.cos(mid);
    const cy = Math.sin(mid);
    const slope = (zOut - zIn) / (rOut - rIn);
    mb.polygon([at(rIn, t0, zIn), at(rOut, t0, zOut), at(rOut, t1, zOut), at(rIn, t1, zIn)], i % 2 ? '#c5c8cc' : '#b9bdc2', [-cx * slope, -cy * slope, 1]);
    mb.polygon([at(rOut, t0, 0), at(rOut, t1, 0), at(rOut, t1, zOut), at(rOut, t0, zOut)], '#aeb2b8', [cx, cy, 0]);
    mb.polygon([at(rOut, t0, zOut), at(rOut, t1, zOut), at(rOut + 3, t1, zOut + 2), at(rOut + 3, t0, zOut + 2)], '#e8ebef', [0, 0, 1]); // roof rim
  }
  for (const sign of [-1, 1]) { // the two ends of the gap
    const t = (sign * GAP * Math.PI) / 180;
    const nx = -Math.sin(t) * sign;
    const ny = Math.cos(t) * sign;
    mb.polygon([at(rIn, t, zIn), at(rOut, t, zOut), at(rOut, t, 0), at(rIn, t, 0)], '#aeb2b8', [nx, ny, 0]);
  }
}

/** A gantry across the road: two pillars and a banner beam. x across the road, y along it. */
export function arch(mb, { finish = false } = {}) {
  const c = finish ? '#1f9d8b' : '#e63946';
  for (const sx of [-1, 1]) mb.with((m) => m.translate(sx * 9, 0, 0).box(1.5, 1.5, 8.5, '#d0d0d0'));
  mb.with((m) => m.translate(0, 0, 8).box(20.5, 1.6, 2.2, c));
  mb.with((m) => m.translate(0, 0.9, 8.2).box(16, 0.3, 1.5, '#ffffff'));
  if (finish) {
    for (let i = 0; i < 20; i++) mb.with((m) => m.translate(-9.5 + i, 0, 10.2).box(1, 1.6, 0.7, i % 2 ? '#111111' : '#ffffff'));
  }
}

/** Ren-ai roundabout: a green island with trees and a monument. radiusM is the island, not the ring road. */
export function roundabout(mb, lm) {
  const R = lm?.radiusM ?? 30;
  mb.cylinder(R, 0.5, '#8cc084', 32);
  mb.annulus(R, R + 1.2, '#d9d6cf', { segments: 32, thick: 0.6 });
  const rand = rng(77);
  for (let i = 0; i < 30; i++) {
    const a = rand() * Math.PI * 2;
    const r = (0.1 + rand() * 0.78) * R;
    const h = 6 + rand() * 5;
    mb.with((m) => {
      m.translate(Math.cos(a) * r, Math.sin(a) * r, 0).cylinder(0.35, 2, '#6b4f3a', 6);
      m.translate(0, 0, 1.6);
      if (i % 3) m.frustum(2.8 + rand() * 1.2, 0.3, h, '#3f7d4e', 8);
      else m.sphere(3, '#5d9b5f', 8, 4);
    });
  }
  mb.cylinder(1.2, 12, '#cfd0d2', 8);
  mb.with((m) => m.translate(0, 0, 12).sphere(1.8, '#d4af37', 8, 4));
}

/** Taipei City Hall: a podium with a tower. Front faces +y. */
export function cityHall(mb) {
  mb.box(118, 62, 18, '#b9c4cf');
  mb.with((m) => m.translate(0, 0, 18).box(52, 40, 58, '#9fb1c0').translate(0, 0, 58).box(40, 30, 8, '#8497a8'));
  for (const sx of [-1, 1]) mb.with((m) => m.translate(sx * 42, 0, 18).box(30, 50, 10, '#a9b7c4'));
}

// --- markers and tents -----------------------------------------------------------------------------------------------
const PIN_COLORS = {
  bridge: '#4c6ef5', turnaround: '#e03131', floodgate: '#1c7ed6', viaduct: '#f76707', park: '#2f9e44',
  shrine: '#c92a2a', airport: '#7048e8', station: '#1098ad', museum: '#ae3ec9', hall: '#d6336c',
};
/** A pole with a ball: for the places that have a label but no model. */
export function pin(mb, lm) {
  const c = PIN_COLORS[lm?.kind] ?? '#f08c00';
  mb.cylinder(0.5, 34, shade(c, 0.9), 6);
  mb.with((m) => m.translate(0, 0, 34).sphere(3.4, c, 10, 5));
}

/** Colours of an aid station by what the plan and the organiser give there (see aid-signs.js tone). */
export const STAND_TONES = {
  plain: { skirt: '#1e88e5', flag: '#29b6f6', ball: '#29b6f6' },
  'official-gel': { skirt: '#f2a900', flag: '#ffc400', ball: '#ffc400' },
  'plan-gel': { skirt: '#e53935', flag: '#ff3d3d', ball: '#ff3d3d' },
};
// The stand is drawn as big as the figures beside it (scale.js): a real table is about 3 m long, 0.45 m deep, 0.9 m high.
export const STAND = { scale: FIGURE_SCALE.chase.pack, lengthM: 3.0, depthM: 0.45, heightM: 0.9, volunteerX: 1.6, poleX: 2.1, poleM: 24, ballR: 2.4, boardM: 8 };
const VEST = ['#ff7043', '#ffd600', '#ff7043', '#ffd600'];

/**
 * One piece of an aid station: an open table (no roof: the contents show) with two volunteers behind it.
 * Local axes: +y along the route, +x to the right of the runner, the table is centred on x = 0, the road is on the -x side.
 * With `pole` set it also stands a tall pole with a board that faces the runners and a ball on top.
 * The pole, the board and the sign over it (signs.js) are what the runner sees from far away.
 */
export function aidStand(mb, { tone = 'plain', pole = false, seed = 1 } = {}) {
  const c = STAND_TONES[tone] ?? STAND_TONES.plain;
  const S = STAND.scale;
  const L = STAND.lengthM * S;
  const D = STAND.depthM * S;
  const H = STAND.heightM * S;
  mb.with((m) => m.translate(0, 0, 0).box(D * 0.85, L, H - 0.35, c.skirt)); // skirt
  mb.with((m) => m.translate(0, 0, H - 0.35).box(D, L + 0.3, 0.35, '#fafafa')); // top
  const rand = rng(seed);
  const tints = ['#90caf9', '#ffffff', '#ffe082', '#a5d6a7'];
  for (let i = 0; i < 14; i++) {
    const y = -L / 2 + 0.6 + (i / 13) * (L - 1.2);
    mb.with((m) => m.translate((rand() - 0.5) * D * 0.5, y, H).box(0.5, 0.5, 0.7, tints[i % tints.length]));
  }
  for (const [i, y] of [-L * 0.28, L * 0.28].entries()) {
    addSpectator(mb, {
      x: STAND.volunteerX * S * 0.5 + 0.4, y, z: 0, headingDeg: 270, scale: S, arms: 'one', wave: (seed + i) % 3,
      colors: { shirt: VEST[(seed + i) % VEST.length], shorts: '#263238', skin: '#d9a27a', hair: '#1c1c1c' },
    });
  }
  if (pole) {
    mb.with((m) => m.translate(STAND.poleX * S * 0.5 + 0.9, 0, 0).box(0.6, 0.6, STAND.poleM, '#cfd2d6'));
    mb.with((m) => m.translate(STAND.poleX * S * 0.5 + 0.9 - STAND.boardM * 0.4, 0, STAND.poleM - 4.4).box(STAND.boardM, 0.45, 3.6, c.flag));
    mb.with((m) => m.translate(STAND.poleX * S * 0.5 + 0.9, 0, STAND.poleM).sphere(STAND.ballR, c.ball, 12, 6));
  }
}

// --- small landmarks ---------------------------------------------------------------------------------------------------
const WOOD = '#4a3426';

/** Red House Theater (Ximen): an octagonal red brick hall with a low cross wing behind it. Front faces +y. */
export function redHouse(mb) {
  const BRICK = '#b0442e';
  mb.with((m) => m.translate(0, -14, 0).box(40, 12, 7, BRICK).translate(0, 0, 7).hipRoof(41, 13, 3, '#5b3a32', 30, { overhang: 0.5 }));
  mb.with((m) => m.rotateZ(22.5).cylinder(12.5, 10, BRICK, 8));
  mb.with((m) => m.translate(0, 0, 10).rotateZ(22.5).frustum(13.4, 4, 6, '#5b3a32', 8));
  mb.with((m) => m.translate(0, 0, 16).cylinder(1.3, 3, '#d8d0c0', 8));
  mb.with((m) => m.translate(0, 12.6, 0).box(8, 3, 7, '#c9b9a0')); // entrance porch, white wall and lintel
}

/** A white two-storey villa with a red tile hip roof (Spot Taipei). Front faces +y. */
export function villaWhite(mb) {
  mb.box(17, 11, 9, '#f3efe6');
  mb.with((m) => m.translate(0, 0, 9).hipRoof(18.4, 12.4, 4.4, '#b5533c', 9, { overhang: 0.7 }));
  mb.with((m) => m.translate(0, 6.2, 0).box(9, 2.4, 4, '#e8e2d4')); // porch
  mb.with((m) => m.translate(0, 6.2, 4).box(9.6, 2.8, 0.5, '#b5533c'));
  for (const x of [-5, 0, 5]) mb.with((m) => m.translate(x, 5.6, 4.6).box(2, 0.3, 2.6, '#5b8fa8')); // windows
}

/** Taipei Story House: a Tudor style cottage, white walls with dark timber and a steep tiled roof. Front faces +y. */
export function villaTudor(mb) {
  mb.box(14, 10, 8, '#f1ece0');
  for (const x of [-6.6, -3, 0, 3, 6.6]) mb.with((m) => m.translate(x, 5.05, 0).box(0.5, 0.3, 8, WOOD));
  for (const z of [3.8, 7.6]) mb.with((m) => m.translate(0, 5.05, z).box(14.2, 0.3, 0.5, WOOD));
  mb.with((m) => m.translate(0, 0, 8).gableRoof(15.4, 11.4, 5.5, '#7a4a3a', { overhang: 0.8 }));
  mb.with((m) => m.translate(-3.2, 4.2, 8).gableRoof(6, 5, 4.2, '#7a4a3a', { overhang: 0.5 })); // the front gable
  mb.with((m) => m.translate(5, 0, 8).box(1.6, 1.6, 7, '#8a5a46')); // chimney
}

/** A medical post: an open table with a red cross flag and a white board, volunteers behind. Front faces +y (the road). */
export function medicalPost(mb) {
  const S = STAND.scale;
  const L = STAND.lengthM * S;
  const D = STAND.depthM * S;
  const H = STAND.heightM * S;
  mb.with((m) => m.translate(0, 0, 0).box(L, D * 0.85, H - 0.35, '#e8eef2')); // table skirt
  mb.with((m) => m.translate(0, 0, H - 0.35).box(L + 0.3, D, 0.35, '#fafafa'));
  mb.with((m) => m.translate(0, D * 0.43 + 0.05, H * 0.45).box(L * 0.5, 0.2, 1.3, '#e53935')); // a red band along the front
  for (const [i, x] of [-L * 0.3, L * 0.3].entries()) {
    addSpectator(mb, {
      x, y: -D * 0.5 - 0.9, z: 0, headingDeg: 0, scale: S, arms: i ? 'one' : 'none', wave: i,
      colors: { shirt: '#ffffff', shorts: '#263238', skin: '#d9a27a', hair: '#1c1c1c' },
    });
  }
  const poleX = L / 2 + 1.4;
  mb.with((m) => m.translate(poleX, 0, 0).box(0.8, 0.8, 22, '#cfd2d6')); // the pole and the board are what the runner sees from far away
  mb.with((m) => m.translate(poleX - 4.2, 0, 14.5).box(10, 0.5, 6.5, '#ffffff'));
  mb.with((m) => m.translate(poleX - 4.2, 0.35, 17.75).box(6.2, 0.3, 1.8, '#e53935')); // the cross
  mb.with((m) => m.translate(poleX - 4.2, 0.35, 17.75).box(1.8, 0.3, 5.6, '#e53935'));
}

export const MODELS = {
  tower101, hall_sysm: hallSysm, hall_cks: hallCks, gate_jingfu: gateJingfu, gate_beimen: gateBeimen, gate_xiaonan: gateXiaonan,
  president, grand_hotel: grandHotel, wheel, arch_rainbow: archRainbow, dome_arena: domeArena, stadium,
  arch_start: (mb) => arch(mb), arch_finish: (mb) => arch(mb, { finish: true }), roundabout, city_hall: cityHall, pin,
  red_house: redHouse, villa_white: villaWhite, villa_tudor: villaTudor, medical_post: medicalPost,
};

/** How far from the viewer a model is still worth drawing, in metres. */
export const CULL_M = {
  tower101: 4000, wheel: 2500, hall_sysm: 1200, hall_cks: 1200, president: 1200, grand_hotel: 1500, dome_arena: 1500, stadium: 1500,
  arch_rainbow: 1500, city_hall: 1500, roundabout: 800, gate_jingfu: 700, gate_beimen: 700, gate_xiaonan: 700,
  arch_start: 800, arch_finish: 800, pin: 700, red_house: 900, villa_white: 700, villa_tudor: 700, medical_post: 900,
};
export { rgb };
