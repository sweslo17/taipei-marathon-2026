// Shared helpers for the wristband tests.
import { course, params, weather } from './helpers.js';
import { buildPlan } from '../src/domain/pace-model.js';
import { buildFuelPlan } from '../src/domain/fuel-model.js';

export const TARGETS = [10800, 12450, 16200, 20700]; // 3:00:00, 3:27:30, 4:30:00, 5:45:00 (the finish cutoff)
export const WRISTS = Array.from({ length: 81 }, (_, i) => 140 + i);
export const KEY_WRISTS = [140, 150, 170, 200, 220];

/** Plan, fuel plan and the style context for a target and a wrist size. */
export function makeCtx(targetSec = 12450, wristMm = 170, extra = {}) {
  const plan = buildPlan({ targetSec, ...extra }, course, params, weather);
  const fuel = buildFuelPlan(plan, course, params);
  return { plan, fuel, course, wristMm };
}

/** Text items of a layout, in drawing order, optionally only one role. */
export const textsOf = (layout, role) => layout.items.filter((i) => i.type === 'text' && (!role || i.role === role));
export const stringsOf = (layout, role) => textsOf(layout, role).map((t) => t.text);
