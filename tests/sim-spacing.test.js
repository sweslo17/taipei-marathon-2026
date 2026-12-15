import { test } from 'node:test';
import assert from 'node:assert/strict';
import { separate, overlaps } from '../sim/core/spacing.js';
import { SPACING, FIGURE_SCALE, scalesFor } from '../sim/core/scale.js';

const at = (alongM, lateralM, scale = 1) => ({ alongM, lateralM, scale });

test('two figures too close overlap, two apart do not', () => {
  assert.ok(overlaps(at(0, 0), at(0.3, 0.2)));
  assert.ok(!overlaps(at(0, 0), at(3, 0)));
  assert.ok(!overlaps(at(0, 0), at(0, 2)));
});

test('the room a figure needs grows with its drawn scale', () => {
  assert.ok(!overlaps(at(0, 0, 1), at(1.5, 0, 1)));
  assert.ok(overlaps(at(0, 0, 4.5), at(1.5, 0, 4.5)));
});

test('the first figure in the list is kept, the later ones that overlap it are dropped', () => {
  const out = separate([at(0, 0), at(0.2, 0.1), at(5, 0)]);
  assert.deepEqual(out.map((o) => o.alongM), [0, 5]);
});

test('nobody stands on a figure that is always there', () => {
  assert.deepEqual(separate([at(0.5, 0.2)], [at(0, 0)]), []);
  assert.equal(separate([at(20, 0)], [at(0, 0)]).length, 1);
});

test('the result is the same for the same input', () => {
  const items = Array.from({ length: 40 }, (_, i) => at((i * 7) % 23, ((i * 3) % 9) - 4, 4.5));
  assert.deepEqual(separate(items), separate(items));
  const kept = separate(items);
  for (let i = 0; i < kept.length; i++) for (let j = i + 1; j < kept.length; j++) assert.ok(!overlaps(kept[i], kept[j]));
});

test('scale constants: the viewer is the biggest, the others about three quarters of it, first person is life size', () => {
  for (const id of ['chase', 'overview']) {
    const s = scalesFor(id);
    const ratio = s.pack / s.self;
    assert.ok(ratio >= 0.7 && ratio <= 0.8, `${id}: ${ratio}`);
  }
  assert.deepEqual(FIGURE_SCALE.low, { self: 1, pack: 1 });
  assert.ok(SPACING.alongM > 0 && SPACING.lateralM > 0);
  assert.deepEqual(scalesFor('unknown'), FIGURE_SCALE.chase);
});
