import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMPACT_MEDIA, MIN_FREE_FRACTION, captionDock, freeFraction, isCompact, minFreeFraction, minimapBox, runnerInBand } from '../sim/core/screen-class.js';
import { SPEEDS, nextSpeed } from '../sim/core/playback.js';

test('a phone in portrait and a phone in landscape are compact; a laptop and a tablet are not', () => {
  assert.equal(isCompact({ width: 390, height: 844 }), true);
  assert.equal(isCompact({ width: 844, height: 390 }), true);
  assert.equal(isCompact({ width: 667, height: 375 }), true);
  assert.equal(isCompact({ width: 600, height: 900 }), true);
  assert.equal(isCompact({ width: 1280, height: 720 }), false);
  assert.equal(isCompact({ width: 820, height: 1180 }), false);
  assert.equal(isCompact({ width: 1024, height: 768 }), false);
  assert.match(COMPACT_MEDIA, /max-width: 600px.*max-height: 520px/);
});

test('the caption strip: side on a wide screen, bottom in a recording, over the bar in portrait, beside the HUD in landscape', () => {
  assert.equal(captionDock({ width: 1280, height: 720 }), 'side');
  assert.equal(captionDock({ width: 1280, height: 720, record: true }), 'bottom');
  assert.equal(captionDock({ width: 390, height: 844 }), 'strip');
  assert.equal(captionDock({ width: 844, height: 390 }), 'top');
});

test('the minimap box: fixed on a wide screen and in a recording, fitted to the screen on a phone', () => {
  assert.deepEqual(minimapBox({ width: 1280, height: 720 }), { maxW: 300, maxH: 160 });
  assert.deepEqual(minimapBox({ width: 1280, height: 720, record: true }), { maxW: 250, maxH: 130 });
  const portrait = minimapBox({ width: 390, height: 844 });
  assert.ok(portrait.maxW <= 390 - 32 && portrait.maxW >= 300, JSON.stringify(portrait));
  const landscape = minimapBox({ width: 844, height: 390 });
  assert.ok(landscape.maxH <= 390 - 150, JSON.stringify(landscape));
  const small = minimapBox({ width: 320, height: 568 });
  assert.ok(small.maxW <= 320 - 32 + 1e-9 || small.maxW === 150, JSON.stringify(small));
});

test('freeFraction: the band over the screen height', () => {
  assert.equal(freeFraction({ height: 800, bandTop: 100, bandBottom: 500 }), 0.5);
  assert.equal(freeFraction({ height: 800, bandTop: 500, bandBottom: 100 }), 0, 'never negative');
  assert.deepEqual(MIN_FREE_FRACTION, { portrait: 0.6, landscape: 0.5 });
  assert.equal(minFreeFraction({ width: 390, height: 844 }), 0.6);
  assert.equal(minFreeFraction({ width: 320, height: 568 }), 0.6);
  assert.equal(minFreeFraction({ width: 844, height: 390 }), 0.5);
});

test('nextSpeed cycles through the speeds, then the tour, then the first again', () => {
  let s = SPEEDS[0];
  const seen = [s];
  for (let i = 0; i < SPEEDS.length; i++) seen.push((s = nextSpeed(s)));
  assert.deepEqual(seen, [...SPEEDS, 'tour']);
  assert.equal(nextSpeed('tour'), SPEEDS[0]);
  assert.equal(nextSpeed(7), SPEEDS[0], 'an unknown speed starts at the first');
});

test('runnerInBand: wide screens and recordings keep 0.62, a phone stands lower, a landscape phone lowest', () => {
  assert.equal(runnerInBand({ width: 1280, height: 720 }), 0.62);
  assert.equal(runnerInBand({ width: 390, height: 844, record: true }), 0.62);
  assert.equal(runnerInBand({ width: 1280, height: 720, record: true }), 0.62);
  assert.equal(runnerInBand({ width: 390, height: 844 }), 0.72);
  assert.equal(runnerInBand({ width: 844, height: 390 }), 0.85);
});
