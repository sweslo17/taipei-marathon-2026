// Low-poly people for the 3D scene: runners with a running cycle, and cheering spectators. Pure geometry.
// A figure stands on z = 0, faces the compass heading given, and is about 1.75 m tall.
import { MeshBuilder, rgb, shade } from './mesh.js';

export const SKIN_TONES = ['#e8b894', '#d9a27a', '#c68c63', '#f1c9a5', '#a8714b'];
export const HAIR_COLORS = ['#1c1c1c', '#2b1d14', '#4a3222', '#111111', '#6b6b6b'];
export const SHIRT_COLORS = [
  '#e53935', '#1e88e5', '#43a047', '#ffb300', '#8e24aa', '#00acc1', '#fb8c00', '#ec407a',
  '#5e35b1', '#26a69a', '#ffffff', '#212121', '#6d4c41', '#f4511e',
];
export const SHORTS_COLORS = ['#212121', '#263238', '#37474f', '#1a237e', '#b71c1c', '#004d40'];

const LEG = { hipZ: 0.92, thigh: 0.45, shin: 0.45, hipX: 0.1 };
const ARM = { shoulderZ: 1.42, shoulderX: 0.25, upper: 0.28, fore: 0.27 };
const DEG = Math.PI / 180;

/**
 * Pose of a running cycle at phase (radians, one full cycle per 2 pi).
 * @param {number} amp 1 = running, about 0.5 = walking
 */
export function runPose(phase, amp = 1) {
  const swingL = Math.sin(phase);
  const swingR = -swingL;
  const flex = (s, ph) => (12 + 70 * Math.max(0, Math.cos(ph)) ** 2) * amp + 8 * (1 - amp);
  return {
    thighL: 38 * amp * swingL,
    thighR: 38 * amp * swingR,
    kneeL: flex(swingL, phase),
    kneeR: flex(swingR, phase + Math.PI),
    armL: -34 * amp * swingL,
    armR: -34 * amp * swingR,
    elbow: 70 + 10 * amp,
    bob: 0.045 * amp * Math.abs(Math.cos(phase)),
    lean: 7 * amp,
  };
}

function limbs(mb, p, c, lod) {
  const noCaps = { top: false, bottom: false };
  const leg = (side, thigh, knee) =>
    mb.with((m) => {
      m.translate(side * LEG.hipX, 0, LEG.hipZ).rotateX(thigh);
      m.with(() => m.translate(0, 0, -LEG.thigh).box(0.15, 0.16, LEG.thigh, c.shorts, noCaps));
      if (lod === 'lite') {
        m.translate(0, 0, -LEG.thigh).rotateX(-knee * 0.5).translate(0, 0, -LEG.shin).box(0.12, 0.13, LEG.shin, c.skin, { top: false });
        return;
      }
      m.translate(0, 0, -LEG.thigh).rotateX(-knee);
      m.with(() => m.translate(0, 0, -LEG.shin).box(0.12, 0.13, LEG.shin, c.skin, noCaps));
      m.translate(0, 0, -LEG.shin).translate(0, 0.05, 0).box(0.12, 0.26, 0.07, c.shoe, { bottom: false });
    });
  leg(-1, p.thighL, p.kneeL);
  leg(1, p.thighR, p.kneeR);
  if (lod === 'lite') return;
  const arm = (side, swing) =>
    mb.with((m) => {
      m.translate(side * ARM.shoulderX, 0, ARM.shoulderZ).rotateX(swing);
      m.with(() => m.translate(0, 0, -ARM.upper).box(0.1, 0.1, ARM.upper, c.shirt, noCaps));
      m.translate(0, 0, -ARM.upper).rotateX(p.elbow);
      m.translate(0, 0, -ARM.fore).box(0.08, 0.08, ARM.fore, c.skin, { top: false });
    });
  arm(-1, p.armL);
  arm(1, p.armR);
}

/**
 * Append a runner to the mesh.
 * @param {MeshBuilder} mb
 * @param {{ x: number, y: number, z: number, headingDeg: number, phase: number, scale?: number, amp?: number,
 *           lod?: 'full'|'lite', colors: { shirt, shorts, skin, hair, shoe?, bib? } }} r
 */
export function addRunner(mb, r) {
  const c = { shoe: '#f5f5f5', ...r.colors };
  const p = runPose(r.phase, r.amp ?? 1);
  const lod = r.lod ?? 'full';
  mb.with((m) => {
    m.translate(r.x, r.y, r.z).rotateZ(-r.headingDeg).scale(r.scale ?? 1);
    m.translate(0, 0, p.bob);
    limbs(m, p, c, lod);
    // upper body leans forward a little from the hips
    m.with(() => {
      m.translate(0, 0, LEG.hipZ).rotateX(p.lean);
      m.with(() => m.box(0.4, 0.22, 0.58, c.shirt, { bottom: false }));
      m.with(() => m.translate(0, 0, 0.62).box(0.2, 0.2, 0.22, c.skin));
      m.with(() => m.translate(0, 0, 0.78).box(0.21, 0.21, 0.07, c.hair, { bottom: false })); // hair or cap
      if (c.bib) m.with(() => m.translate(0, -0.115, 0.2).box(0.3, 0.02, 0.22, c.bib, { top: false, bottom: false }));
      if (c.bib && lod === 'full') m.with(() => m.translate(0, 0.115, 0.22).box(0.28, 0.02, 0.2, c.bib, { top: false, bottom: false }));
    });
  });
}

/**
 * A standing person with optional raised arms and a flag, kept to three or four boxes: the volunteers at the aid
 * stations. (The cheering crowds use addCheerer, which moves.)
 */
export function addSpectator(mb, s) {
  const c = s.colors;
  const raise = s.arms ?? 'none'; // 'none' | 'both' | 'one'
  const open = { bottom: false };
  mb.with((m) => {
    m.translate(s.x, s.y, s.z).rotateZ(-s.headingDeg).scale(s.scale ?? 1);
    m.with(() => m.box(0.34, 0.2, 0.86, c.shorts, open));
    m.with(() => m.translate(0, 0, 0.86).box(0.42, 0.24, 0.58, c.shirt, open));
    m.with(() => m.translate(0, 0, 1.44).box(0.22, 0.22, 0.26, c.skin, { bottom: false }));
    if (raise !== 'none') {
      const wave = (s.wave ?? 0) * DEG;
      for (const side of raise === 'both' ? [-1, 1] : [1]) {
        m.with(() => m.translate(side * 0.26, 0, 1.3).rotateY(side * (28 + wave * 20)).box(0.09, 0.09, 0.55, c.skin, { bottom: false }));
      }
    }
    if (s.flag) {
      m.with(() => {
        m.translate(0.3, 0.05, 0.9).box(0.04, 0.04, 1.3, '#8a6a3a', open);
        m.translate(0.3, 0.05, 1.9).box(0.5, 0.03, 0.3, s.flag, { bottom: false });
      });
    }
  });
}

/** What a cheering spectator does. 'jump' hops, 'flag' and 'board' hold something up, the others only move their arms. */
export const CHEER_POSES = ['wave', 'pump', 'jump', 'one', 'flag', 'board', 'idle'];
export const BOARD_COLORS = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#ffffff', '#ec407a'];

/** Arm angles in degrees: 0 = straight up, 90 = out to the side, 180 = down. */
function cheerArms(pose, wave, pump) {
  switch (pose) {
    case 'wave': return { l: 30 + 26 * wave, r: 30 - 26 * wave };
    case 'pump': return { l: 14 + 38 * (1 - pump), r: 14 + 38 * (1 - pump) };
    case 'jump': return { l: 22 + 10 * wave, r: 22 - 10 * wave };
    case 'one': return { l: 172, r: 28 + 28 * wave };
    case 'flag': return { l: 172, r: 16 + 14 * wave };
    case 'board': return { l: 14, r: 14 };
    default: return { l: 170 + 4 * wave, r: 170 - 4 * wave };
  }
}

/**
 * A cheering spectator that moves: arms wave or pump, some hop, some hold a flag or a board.
 * `t` (animation time) and `phase` make every person different; the same t gives the same pose.
 * @param {MeshBuilder} mb
 * @param {{ x, y, z, headingDeg, scale?, pose?, phase?, t?, lod?: 'full'|'lite'|'micro', accent?: string,
 *           colors: { shirt, shorts, skin, hair } }} s accent: the colour of the flag or the board.
 *   lite: no hair. micro (far away): one box for the body, one for the head, a banner for a flag or a board.
 */
export function addCheerer(mb, s) {
  const c = s.colors;
  const t = s.t ?? 0;
  const ph = s.phase ?? 0;
  const pose = s.pose ?? 'idle';
  const wave = Math.sin(t * 2 * Math.PI * 1.7 + ph);
  const pump = 0.5 + 0.5 * Math.sin(t * 2 * Math.PI * 1.3 + ph);
  const hop = pose === 'jump' ? Math.abs(Math.sin(t * Math.PI * 1.6 + ph)) * 0.42 : 0.03 * Math.abs(Math.sin(t * Math.PI * 2.2 + ph));
  const arms = cheerArms(pose, wave, pump);
  const open = { bottom: false };
  if (s.lod === 'micro') {
    mb.with((m) => {
      m.translate(s.x, s.y, s.z).rotateZ(-s.headingDeg).scale(s.scale ?? 1);
      m.translate(0, 0, hop);
      m.with(() => m.box(0.42, 0.24, 1.44, c.shirt, open));
      m.with(() => m.translate(0, 0, 1.44).box(0.22, 0.22, 0.3, c.skin, open));
      if (pose === 'flag' || pose === 'board') m.with(() => m.translate(0, 0.05, 1.75).rotateY(wave * 6).box(pose === 'board' ? 0.95 : 0.55, 0.04, 0.5, s.accent ?? '#e63946', open));
      else if (arms.l < 100 || arms.r < 100) m.with(() => m.translate(0, 0, 1.25).box(1.0, 0.1, 0.2, c.skin, open)); // the arms up, as one bar
    });
    return;
  }
  mb.with((m) => {
    m.translate(s.x, s.y, s.z).rotateZ(-s.headingDeg).scale(s.scale ?? 1);
    m.translate(0, 0, hop);
    m.with(() => m.box(0.34, 0.2, 0.86, c.shorts, open));
    m.with(() => m.translate(0, 0, 0.86).box(0.42, 0.24, 0.58, c.shirt, open));
    m.with(() => m.translate(0, 0, 1.44).box(0.22, 0.22, 0.26, c.skin, open));
    if (s.lod !== 'lite') m.with(() => m.translate(0, 0, 1.62).box(0.23, 0.23, 0.08, c.hair, open));
    for (const [side, angle] of [[-1, arms.l], [1, arms.r]]) {
      m.with(() => {
        m.translate(side * 0.26, 0, 1.3).rotateY(side * angle);
        m.box(0.09, 0.09, 0.55, c.skin, open);
        if (pose === 'flag' && side === 1) {
          m.translate(0, 0, 0.5).box(0.035, 0.035, 1.0, '#8a6a3a', open); // the staff, in the hand
          m.translate(0, 0, 1.0).rotateZ(wave * 14).translate(0.27, 0, -0.17).box(0.54, 0.02, 0.34, s.accent ?? '#e63946', open);
        }
      });
    }
    if (pose === 'board') {
      m.with(() => {
        m.translate(0, 0.06, 1.82).rotateY(wave * 3).box(0.95, 0.05, 0.55, s.accent ?? '#ffffff', open);
        m.translate(0, 0.03, 0.2).box(0.7, 0.05, 0.12, '#ffffff', open); // a stripe: no lettering, but it reads as a sign
      });
    }
  });
}

/** A pacer's balloon on a stick: a ball with a string, relative to the pacer. */
export function addBalloon(mb, { x, y, z, color = '#ffd000', height = 2.9, scale = 1 }) {
  mb.with((m) => {
    m.translate(x, y, z).scale(scale);
    m.with(() => m.box(0.02, 0.02, height - 0.35, '#dddddd', { bottom: false }));
    m.translate(0, 0, height).sphere(0.42, color, 10, 5);
  });
}

/** Colours for a runner chosen by a small integer hash (stable). */
export function pickColors(h, { bib = '#ffffff', shirtPool = SHIRT_COLORS } = {}) {
  const at = (arr, n) => arr[Math.abs(n) % arr.length];
  return {
    shirt: at(shirtPool, h),
    shorts: at(SHORTS_COLORS, h >> 3),
    skin: at(SKIN_TONES, h >> 5),
    hair: at(HAIR_COLORS, h >> 7),
    shoe: '#f5f5f5',
    bib,
  };
}

export { rgb, shade };
