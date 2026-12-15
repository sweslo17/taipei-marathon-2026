// Keeps big figures from standing inside each other. Pure: positions in, the survivors out.
import { SPACING } from './scale.js';

/**
 * @typedef {{ alongM: number, lateralM: number, scale: number }} Spot  metres along the route and across it, drawn scale
 */

/** Two spots are too close when they fall inside each other's ellipse (stride along, shoulders across). */
export function overlaps(a, b, unit = SPACING) {
  const sa = unit.alongM * (a.scale + b.scale) * 0.5;
  const sl = unit.lateralM * (a.scale + b.scale) * 0.5;
  return ((a.alongM - b.alongM) / sa) ** 2 + ((a.lateralM - b.lateralM) / sl) ** 2 < 1;
}

/**
 * Keep the items that fit, first come first kept. The order of `items` is the priority, so a pace group listed
 * first keeps its place and the order stays the same from frame to frame.
 * @param {Array<Spot>} items
 * @param {Array<Spot>} [keepOut] figures that are always there (the viewer)
 * @returns {Array<Spot>} the accepted items, in their order
 */
export function separate(items, keepOut = [], unit = SPACING) {
  const kept = [...keepOut];
  const out = [];
  for (const it of items) {
    if (kept.some((k) => overlaps(it, k, unit))) continue;
    kept.push(it);
    out.push(it);
  }
  return out;
}
