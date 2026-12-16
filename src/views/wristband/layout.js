// Layout primitives, the layout checker and the size fitter shared by every wristband style.
//
// A style turns the plan into a Layout: a flat list of items placed in mm inside the content box
// (0..widthMm by 0..contentMm). The renderer draws the items. checkLayout finds clipped or
// overlapping items, so every style gets the same checks and the same "does it fit" test.
// fit() takes candidate sizes, the most generous first, and keeps the first one that passes.
import { ptToMm, textWidthMm, MAX_BAND_WIDTH_MM } from './geometry.js';

const TOL = 1e-6;
// Two text boxes closer than this (mm) count as touching.
const TEXT_GAP_MM = 0.05;

/**
 * A text cell. The text sits inside the box x, y, w, h: aligned left (start), right (end) or centre
 * (middle), and centred vertically. h must be at least one line high (ptToMm(pt)).
 * role: 'time' cumulative clock time of goal A on a row, 'timeB' the same for goal B, 'pace' a pace or pace delta,
 *       'label' km or place name,
 *       'mark' a symbol on a solid block, 'head' the target time in the header, 'fine' other header and footer text.
 * bg: fills the whole box behind the text (a solid block).
 */
export function text({ x, y, w, h, text: s, pt, weight = 800, align = 'start', fill = '#000', bg, role = 'label', spacingEm = 0 }) {
  return { type: 'text', x, y, w, h, text: String(s), pt, weight, align, fill, bg, role, spacingEm };
}

/** Filled rectangle. */
export const rect = ({ x, y, w, h, fill = '#000' }) => ({ type: 'rect', x, y, w, h, fill });

/** Horizontal or vertical rule from (x1, y1) to (x2, y2). */
export const line = ({ x1, y1, x2, y2, sw = 0.2, stroke = '#000', dash }) => ({ type: 'line', x1, y1, x2, y2, sw, stroke, dash });

/** Closed polygon through [x, y] points. */
export const poly = ({ points, fill = '#000', stroke, sw = 0.2 }) => ({ type: 'poly', points, fill, stroke, sw });

/** Circle. */
export const circle = ({ cx, cy, r, fill = '#fff', stroke = '#000', sw = 0.3 }) => ({ type: 'circle', cx, cy, r, fill, stroke, sw });

/** Bounding box [x0, y0, x1, y1] of any item. */
function boundsOf(it) {
  switch (it.type) {
    case 'line': {
      // Butt caps: the stroke widens the line sideways only.
      const hw = it.sw / 2;
      const dx = it.y1 === it.y2 ? 0 : hw;
      const dy = it.x1 === it.x2 ? 0 : hw;
      return [Math.min(it.x1, it.x2) - dx, Math.min(it.y1, it.y2) - dy, Math.max(it.x1, it.x2) + dx, Math.max(it.y1, it.y2) + dy];
    }
    case 'poly': {
      const xs = it.points.map((p) => p[0]);
      const ys = it.points.map((p) => p[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }
    case 'circle':
      return [it.cx - it.r, it.cy - it.r, it.cx + it.r, it.cy + it.r];
    default:
      return [it.x, it.y, it.x + it.w, it.y + it.h];
  }
}

/** Width in mm the text needs. */
const textNeedMm = (t) => textWidthMm(t.text, t.pt, t.spacingEm);

/** Box [x0, y0, x1, y1] the glyphs occupy inside their cell (the cell itself for a solid block). */
function inkBox(t) {
  if (t.bg) return [t.x, t.y, t.x + t.w, t.y + t.h];
  const w = Math.min(textNeedMm(t), t.w);
  const x0 = t.align === 'end' ? t.x + t.w - w : t.align === 'middle' ? t.x + (t.w - w) / 2 : t.x;
  const lineH = ptToMm(t.pt);
  const y0 = t.y + (t.h - lineH) / 2;
  return [x0, y0, x0 + w, y0 + lineH];
}

const overlaps = (a, b, gap) => a[0] < b[2] + gap && b[0] < a[2] + gap && a[1] < b[3] + gap && b[1] < a[3] + gap;

const CLOCK_ROLES = new Set(['time', 'timeB']);

/**
 * Build a Layout from items. minPt is the smallest type on the strip, minTimePt the smallest clock time.
 * `meta` carries extra facts about how the strip was built (see band-builder.js) and is copied onto the Layout.
 */
export function makeLayout({ styleId, widthMm, contentMm, items, rowCount = 0, meta = {} }) {
  const texts = items.filter((i) => i.type === 'text');
  const min = (list) => (list.length ? Math.min(...list.map((t) => t.pt)) : Infinity);
  return {
    ...meta,
    styleId,
    widthMm,
    contentMm,
    items,
    rowCount,
    minPt: min(texts),
    minTimePt: min(texts.filter((t) => CLOCK_ROLES.has(t.role))),
  };
}

/**
 * Find what would be clipped or garbled: items outside the content box, text wider or taller than
 * its cell, and text boxes that overlap each other. Returns a list of messages (empty is good).
 */
export function checkLayout(layout) {
  const problems = [];
  const { widthMm: W, contentMm: C } = layout;
  if (!(W > 0 && W <= MAX_BAND_WIDTH_MM)) problems.push(`strip width ${W} mm is not within 0-${MAX_BAND_WIDTH_MM} mm`);
  const texts = [];
  for (const it of layout.items) {
    const [x0, y0, x1, y1] = boundsOf(it);
    if (![x0, y0, x1, y1].every(Number.isFinite)) problems.push(`non-finite item ${it.type}`);
    if (x0 < -TOL || y0 < -TOL || x1 > W + TOL || y1 > C + TOL) {
      problems.push(`${it.type} outside the strip${it.text ? ` "${it.text}"` : ''}: ${[x0, y0, x1, y1].map((v) => v.toFixed(2)).join(',')}`);
    }
    if (it.type !== 'text') continue;
    if (textNeedMm(it) > it.w + TOL) problems.push(`text too wide "${it.text}": needs ${textNeedMm(it).toFixed(2)} mm, cell ${it.w.toFixed(2)} mm`);
    if (ptToMm(it.pt) > it.h + TOL) problems.push(`text too tall "${it.text}": needs ${ptToMm(it.pt).toFixed(2)} mm, cell ${it.h.toFixed(2)} mm`);
    texts.push({ it, box: inkBox(it) });
  }
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      if (overlaps(texts[i].box, texts[j].box, -TEXT_GAP_MM)) {
        problems.push(`texts overlap: "${texts[i].it.text}" and "${texts[j].it.text}"`);
      }
    }
  }
  return problems;
}

/**
 * A strip cannot be made. reason 'size': no size step gives a Layout that checkLayout accepts (too much content
 * for the strip). reason 'empty': the configuration has no rows.
 */
export class FitError extends RangeError {
  constructor(message, reason = 'size') {
    super(message);
    this.reason = reason;
  }
}

/**
 * Try the size steps from the most generous to the tightest. `build(step)` returns a Layout.
 * Returns the first Layout that checkLayout accepts, with its step number.
 * @throws {FitError} when no step fits
 */
export function fit(steps, build, what = 'layout') {
  let last = [];
  for (let i = 0; i < steps.length; i++) {
    const layout = build(steps[i]);
    last = checkLayout(layout);
    if (last.length === 0) return { ...layout, step: i };
  }
  throw new FitError(`no ${what} fits: ${last.slice(0, 3).join('; ')}`);
}
