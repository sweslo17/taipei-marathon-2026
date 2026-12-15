import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitSign, clearOf, boxOf, EDGE_PX, MOTION_PX, SCALES, LOWEST_SLACK_PX } from '../sim/core/sign-layout.js';

const VIEW = { viewW: 1280, lowestY: 285 };
const HUD = { left: 8, top: 8, right: 448, bottom: 236 };
const PANEL = { left: 842, top: 8, right: 1272, bottom: 135 };
const hits = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

test('a sign that fits where its pole is stays there', () => {
  const r = fitSign({ x: 645, y: 260, w: 380, h: 150 }, { obstacles: [HUD, PANEL], ...VIEW });
  assert.deepEqual([r.x, r.y, r.scale, r.free], [645, 260, 1, true]);
});

test('a pole top above the screen moves the sign down, with room left for its hop', () => {
  const r = fitSign({ x: 640, y: -40, w: 420, h: 150 }, { obstacles: [HUD, PANEL], ...VIEW });
  const box = boxOf({ x: r.x, y: r.y, w: 420 * r.scale, h: 150 * r.scale });
  assert.ok(box.top >= EDGE_PX + MOTION_PX - 0.5, `top ${box.top}`);
  assert.equal(r.free, true);
});

test('a sign over the HUD moves sideways to the free gap between the HUD and the caption panel', () => {
  const r = fitSign({ x: 560, y: 200, w: 380, h: 140 }, { obstacles: [HUD, PANEL], ...VIEW });
  const box = boxOf({ x: r.x, y: r.y, w: 380 * r.scale, h: 140 * r.scale });
  assert.ok(!hits(box, HUD) && !hits(box, PANEL), JSON.stringify(box));
  assert.ok(r.free);
});

test('a sign wider than the free gap shrinks until it fits, but not below 70 percent', () => {
  const r = fitSign({ x: 640, y: 200, w: 470, h: 150 }, { obstacles: [HUD, PANEL], ...VIEW });
  assert.ok(r.scale < 1 && r.scale >= 0.7, `scale ${r.scale}`);
  const box = boxOf({ x: r.x, y: r.y, w: 470 * r.scale, h: 150 * r.scale });
  assert.ok(!hits(box, HUD) && !hits(box, PANEL));
  assert.deepEqual(SCALES, [...SCALES].sort((a, b) => b - a));
  assert.ok(Math.min(...SCALES) >= 0.7);
});

test('on a phone the HUD spans the width: the sign goes under it, above the viewer', () => {
  const phoneHud = { left: 6, top: 6, right: 384, bottom: 236 };
  const r = fitSign({ x: 195, y: 100, w: 300, h: 110 }, { obstacles: [phoneHud], viewW: 390, lowestY: 520 });
  const box = boxOf({ x: r.x, y: r.y, w: 300 * r.scale, h: 110 * r.scale });
  assert.ok(box.top >= phoneHud.bottom - 0.5, `top ${box.top}`);
  assert.ok(box.bottom <= 520 + 0.5);
  assert.ok(box.left >= 0 && box.right <= 390);
  assert.ok(r.free);
});

test('the sign never goes below the viewer head limit when there is room above it', () => {
  const r = fitSign({ x: 640, y: 500, w: 400, h: 140 }, { obstacles: [], ...VIEW });
  assert.ok(r.y <= VIEW.lowestY + 0.5, `${r.y}`);
});

test('when nothing fits, the answer says so and still gives a position on screen', () => {
  const wall = { left: 0, top: 0, right: 1280, bottom: 720 };
  const r = fitSign({ x: 640, y: 200, w: 400, h: 140 }, { obstacles: [wall], ...VIEW });
  assert.equal(r.free, false);
  assert.ok(Number.isFinite(r.x) && Number.isFinite(r.y));
});

test('clearOf leaves a free box alone and prefers the nearest side', () => {
  assert.deepEqual(clearOf({ x: 640, y: 260, w: 200, h: 100 }, [HUD], { viewW: 1280, lowestY: 285 }), { x: 640, y: 260, free: true });
  const r = clearOf({ x: 400, y: 200, w: 200, h: 100 }, [HUD], { viewW: 1280, lowestY: 285 });
  assert.ok(r.free && r.x >= HUD.right + EDGE_PX + 100 - 0.5);
});

test('when only a sliver is free above the viewer, the sign reaches a little lower rather than cover the HUD', () => {
  const phoneHud = { left: 19, top: 17, right: 371, bottom: 80 };
  const r = fitSign({ x: 250, y: -33, w: 338, h: 146 }, { obstacles: [phoneHud], viewW: 390, lowestY: 188 });
  const box = boxOf({ x: r.x, y: r.y, w: 338 * r.scale, h: 146 * r.scale });
  assert.ok(r.free, JSON.stringify(r));
  assert.ok(box.top >= phoneHud.bottom - 0.5, `the sign stays under the HUD line: ${box.top}`);
  assert.ok(box.bottom <= 188 + LOWEST_SLACK_PX + 0.5);
});

test('minTop: a pole top behind the HUD of a phone puts the whole sign under the HUD, and the default leaves the wide screens alone', () => {
  const phoneHud = { left: 8, top: 8, right: 312, bottom: 66 };
  const want = { x: 160, y: 30, w: 200, h: 80 };
  const frame = { obstacles: [phoneHud], viewW: 320, lowestY: 300 };
  const under = fitSign(want, { ...frame, minTop: 72 });
  assert.ok(boxOf({ x: under.x, y: under.y, w: want.w * under.scale, h: want.h * under.scale }).top >= 72 + MOTION_PX - 0.5, JSON.stringify(under));
  assert.ok(under.free);
  const plain = fitSign(want, frame);
  const defaultTop = EDGE_PX + MOTION_PX;
  assert.ok(boxOf({ x: plain.x, y: plain.y, w: want.w * plain.scale, h: want.h * plain.scale }).top >= defaultTop - 0.5);
  assert.deepEqual(fitSign(want, { ...frame, minTop: 0 }), plain, 'no minTop is the same as 0');
});
