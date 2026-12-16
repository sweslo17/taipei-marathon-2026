// The config-driven band builder: one strip from a configuration (domain/band-config.js), the plan and the
// wrist size. Every wristband style, the presets and the custom band, is a configuration run through here.
//
// Rows come from rows.js. Four arrangements place them:
//   stacked        two lines per row: small km, note and gel mark on top, the big values (time, pace) side by side below
//   stacked-lines  the same, with each value on its own line and a small label (A, B, 配速) in front (few rows, two or more values)
//   inline         one line per row, all columns side by side
//   inline2        like inline, with the rows split into two blocks side by side (for many rows)
// The fitter measures every arrangement at every type size and keeps the largest size that fits the band
// length and width. Nothing below MIN_PT is drawn: the builder throws a FitError instead of shrinking further.
import { contentLengthMm, ptToMm, textWidthMm } from './geometry.js';
import { text, line, rect, makeLayout, fit, FitError } from './layout.js';
import { HEAD_TIERS, FOOT_HEIGHTS, headerItems, footerItems, solidBlock, kmLabel, VIADUCT_GREY, RULE_GREY } from './parts.js';
import { rowsFor, TAG } from './rows.js';
import { effectiveColumns } from '../../domain/band-config.js';
import { time, pace } from '../format.js';

/** The largest and the smallest type of the main text (times and paces), in pt. */
export const MAX_PT = 26;
export const MIN_PT = 7;
const PT_STEP = 0.5;

const GAP = 0.8; // between items on a stacked line
const GAP_INLINE = 0.4; // least gap between inline columns
const PAD_X = 1.4; // stacked rows: edge to text
const GEL_PAD = 1.6;
const GEL_BLOCK_H = 0.7;
const BAR_X = 0.5;
const BAR_W = 1;
const BAR_PAD_L = 2.1; // inline rows with a gel bar: edge to the first column
const HEADING_MM = 3.2;
const HEADING_PT = 6.5;
const ROW_RULE = 0.2;
const THIN_RULE = 0.15;
const FIVE_KM_RULE = 0.45;
// With this many rows the band counts as dense: the 5 km rows get a heavier rule and type.
const DENSE_ROWS = 20;
// Gel marks switch from a "膠" block to a thin bar below this main type size.
const GEL_BLOCK_MIN_PT = 10;

const VALUE_COLUMNS = ['timeA', 'timeB', 'pace'];
const VALUE = {
  timeA: { text: (r) => time(r.sec), weight: 800, role: 'time', spacingEm: -0.02, heading: 'A' },
  timeB: { text: (r) => time(r.secB), weight: 700, role: 'timeB', spacingEm: -0.02, heading: 'B' },
  pace: { text: (r) => pace(r.paceSec), weight: 700, role: 'pace', spacingEm: 0, heading: '配速' },
};
const ABBREV = { [TAG.half]: '半', [TAG.finish]: '終' };

const halfStep = (x) => Math.round(x * 2) / 2;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const maxWidth = (rows, get, pt, spacingEm = 0) => rows.reduce((m, r) => Math.max(m, textWidthMm(get(r), pt, spacingEm)), 0);
const gelText = (r) => r.gelKm.map(kmLabel).join('·');

/**
 * Secondary type sizes derived from the main size: the km on a stacked line, notes, gel marks.
 * The km is 64 percent of the main size, but never much smaller than the values: a small row key is hard to find.
 */
const secondaryPt = (p) => clamp(Math.max(Math.floor(p * 0.64 * 2) / 2, Math.min(p, 10)), 6.5, 16.5);
const notePtOf = (ps) => clamp(halfStep(ps * 0.7), 6.5, 9);
const gelPtOf = (ps) => clamp(halfStep(ps * 0.78), 7, 10);

/** Everything about the strip that does not depend on the type size. */
function makeSpec(ctx, config, rows, tierIndex, headings) {
  const cols = new Set(effectiveColumns(config));
  const vals = VALUE_COLUMNS.filter((id) => cols.has(id));
  const tier = HEAD_TIERS[tierIndex];
  const footH = FOOT_HEIGHTS[tierIndex];
  const C = contentLengthMm(ctx.wristMm);
  const headingH = headings && vals.length >= 2 ? HEADING_MM : 0;
  const bodyTop = tier.h + headingH;
  return { plan: ctx.plan, W: config.widthMm, C, rows, cols, vals, tier, footH, headingH, bodyTop, bodyH: C - footH - bodyTop, dense: rows.length >= DENSE_ROWS };
}

const rowRule = (x1, x2, y, sw = ROW_RULE, stroke = RULE_GREY) => line({ x1, y1: y, x2, y2: y, sw, stroke });

/** Column headings ("A", "B", "配速") above the value columns. `slots` are { id, x, w }. */
function headingItems(spec, slots) {
  if (spec.headingH === 0) return [];
  const y = spec.tier.h + 0.3;
  return slots.map((s) => text({ x: s.x, y, w: s.w, h: spec.headingH - 0.6, text: VALUE[s.id].heading, pt: HEADING_PT, weight: 700, align: 'middle', role: 'fine' }));
}

// ---------------------------------------------------------------------------------------------------
// stacked and stacked-lines

const stackedArrangement = (perLine) => ({
  id: perLine ? 'stacked-lines' : 'stacked',
  // Column headings sit above side-by-side values; one value per line carries its own label instead.
  headings: !perLine,

  /** Geometry at main size pt, or null when the rows do not fit at that size. */
  measure(spec, pt) {
    const { W, rows, cols, vals } = spec;
    if (vals.length === 0 || (perLine && vals.length < 2) || !(cols.has('km') || cols.has('note') || cols.has('gel'))) return null;
    const ps = secondaryPt(pt);
    const notePt = notePtOf(ps);
    const gelPt = gelPtOf(ps);
    const lines = perLine ? vals.length : 1;
    const rowH = spec.bodyH / rows.length;
    const free = rowH - lines * ptToMm(pt) - ptToMm(ps);
    if (free < 0.4) return null;
    const avail = W - 2 * PAD_X;
    const slots = perLine ? this.lineSlots(spec, pt, ps, avail) : this.sideSlots(spec, pt, avail);
    if (!slots) return null;
    const gelBlockW = textWidthMm('膠', gelPt) + GEL_PAD;
    for (const r of rows) {
      const km = cols.has('km') ? textWidthMm(r.label, ps) : 0;
      const note = cols.has('note') && r.note ? textWidthMm(r.note, notePt) : 0;
      const gel = cols.has('gel') && r.gelKm.length ? gelBlockW : 0;
      const right = note + gel + (note && gel ? GAP : 0);
      if (km + (km && right ? GAP : 0) + right > avail) return null;
    }
    // The lines sit in the row: no gap between them when the row is tight, spread out and centred when it is roomy.
    const gap = free <= 1.6 ? 0 : Math.min((free - 1.6) / lines, 3);
    return { form: perLine ? 'stacked-lines' : 'stacked', pt, ps, notePt, gelPt, gelBlockW, rowH, pad: (free - lines * gap) / 2, gap, slots, gelAs: 'block' };
  },

  /** All values on one line: one slot each, sharing the width (a single value starts at the left edge). */
  sideSlots(spec, pt, avail) {
    const { rows, vals } = spec;
    const needs = vals.map((id) => maxWidth(rows, VALUE[id].text, pt, VALUE[id].spacingEm));
    const sum = needs.reduce((a, b) => a + b, 0);
    if (sum + (vals.length - 1) * GAP > avail) return null;
    const extra = (avail - sum) / vals.length;
    let x = PAD_X;
    return vals.map((id, i) => {
      const slot = { id, line: 0, x, w: needs[i] + extra, align: vals.length === 1 ? 'start' : 'middle' };
      x += slot.w;
      return slot;
    });
  },

  /** One value per line: a small label on the left, the value filling the rest of the line and ending at the right edge. */
  lineSlots(spec, pt, ps, avail) {
    const { rows, vals } = spec;
    const labelPt = clamp(halfStep(ps * 0.9), 6.5, 12);
    const labelW = Math.max(...vals.map((id) => textWidthMm(VALUE[id].heading, labelPt)));
    const x = PAD_X + labelW + GAP;
    const slots = vals.map((id, line) => ({ id, line, x, w: avail - labelW - GAP, align: 'end', labelPt, labelW }));
    return slots.every((s) => maxWidth(rows, VALUE[s.id].text, pt, VALUE[s.id].spacingEm) <= s.w) ? slots : null;
  },

  draw(spec, g) {
    const { W, cols, rows } = spec;
    const pMm = ptToMm(g.pt);
    const psMm = ptToMm(g.ps);
    const items = headingItems(spec, g.slots);
    rows.forEach((r, i) => {
      const y0 = spec.bodyTop + i * g.rowH;
      if (r.inViaduct) items.push(rect({ x: 0, y: y0, w: W, h: g.rowH, fill: VIADUCT_GREY }));
      items.push(rowRule(0, W, y0 + g.rowH));
      const y1 = y0 + g.pad;
      let left = PAD_X;
      if (cols.has('km')) {
        const w = textWidthMm(r.label, g.ps);
        items.push(text({ x: PAD_X, y: y1, w, h: psMm, text: r.label, pt: g.ps, weight: 800, role: 'label' }));
        left += w + GAP;
      }
      items.push(...this.lineOneRight(spec, g, r, y1, left));
      for (const s of g.slots) {
        const v = VALUE[s.id];
        const y = y1 + psMm + g.gap * (s.line + 1) + pMm * s.line;
        if (s.labelW) items.push(text({ x: PAD_X, y, w: s.labelW, h: pMm, text: v.heading, pt: s.labelPt, weight: 700, role: 'fine' }));
        items.push(text({ x: s.x, y, w: s.w, h: pMm, text: v.text(r), pt: g.pt, weight: v.weight, align: s.align, role: v.role, spacingEm: v.spacingEm }));
      }
    });
    return items;
  },

  /** Right part of line one, from the right edge leftwards: gel km, gel block, note. The gel km is dropped when the line is full. */
  lineOneRight(spec, g, r, y, leftLimit) {
    const { W, cols } = spec;
    const hasGel = cols.has('gel') && r.gelKm.length > 0;
    const hasNote = cols.has('note') && r.note !== '';
    const build = (withGelKm) => {
      const out = [];
      let right = W - PAD_X;
      if (hasGel) {
        if (withGelKm) {
          const w = textWidthMm(gelText(r), g.notePt);
          out.push(text({ x: right - w, y, w, h: ptToMm(g.ps), text: gelText(r), pt: g.notePt, weight: 800, align: 'end', role: 'label' }));
          right -= w + GAP;
        }
        const bh = ptToMm(g.gelPt) + GEL_BLOCK_H;
        out.push(solidBlock({ x: right - g.gelBlockW, y: y + (ptToMm(g.ps) - bh) / 2, w: g.gelBlockW, h: bh, text: '膠', pt: g.gelPt }));
        right -= g.gelBlockW + GAP;
      }
      if (hasNote) {
        const w = textWidthMm(r.note, g.notePt);
        out.push(text({ x: right - w, y, w, h: ptToMm(g.ps), text: r.note, pt: g.notePt, weight: 700, align: 'end', role: 'label' }));
        right -= w + GAP;
      }
      return { out, left: right + GAP };
    };
    const full = build(true);
    return hasGel && full.left < leftLimit + GAP ? build(false).out : full.out;
  },
});

// ---------------------------------------------------------------------------------------------------
// inline (one block) and inline2 (two blocks)

const inlineArrangement = (blocks) => ({
  id: blocks === 1 ? 'inline' : 'inline2',
  headings: true,

  measure(spec, pt) {
    const { W, rows, cols, vals } = spec;
    const per = Math.ceil(rows.length / blocks);
    const rowH = spec.bodyH / per;
    if (ptToMm(pt) > rowH - 0.2) return null;
    const notePt = Math.max(6, halfStep(pt * 0.75));
    const gelAs = pt >= GEL_BLOCK_MIN_PT ? 'block' : 'bar';
    const gelPt = Math.max(6.5, halfStep(pt * 0.8));
    const blockW = W / blocks;
    const withBar = cols.has('gel') && gelAs === 'bar';
    const padL = withBar ? BAR_PAD_L : blocks === 2 ? 0.8 : 1.2;
    const padR = blocks === 2 ? 0.5 : 1.2;
    // km labels: the full text first, then 半 and 終 for the half marathon and the finish.
    for (const abbrev of cols.has('km') ? [false, true] : [false]) {
      const parts = [];
      if (cols.has('km')) parts.push({ id: 'km', w: maxWidth(rows, (r) => kmText(r, abbrev), pt), align: 'start' });
      for (const id of vals) parts.push({ id, w: maxWidth(rows, VALUE[id].text, pt, VALUE[id].spacingEm), align: 'end' });
      if (cols.has('gel') && gelAs === 'block') parts.push({ id: 'gel', w: textWidthMm('膠', gelPt) + GEL_PAD, align: 'middle' });
      if (cols.has('note')) parts.push({ id: 'note', w: maxWidth(rows, (r) => r.note, notePt), align: 'start' });
      if (parts.length === 0) return null;
      const sum = parts.reduce((a, c) => a + c.w, 0);
      const avail = blockW - padL - padR;
      if (sum + (parts.length - 1) * GAP_INLINE > avail) continue;
      const gap = parts.length > 1 ? (avail - sum) / (parts.length - 1) : 0;
      let x = padL;
      for (const c of parts) {
        c.x = x;
        x += c.w + gap;
      }
      if (parts.length === 1) parts[0].w = avail;
      return { form: blocks === 1 ? 'inline' : 'inline2', pt, notePt, gelPt, gelAs, rowH, per, blockW, abbrev, parts };
    }
    return null;
  },

  draw(spec, g) {
    const { cols, rows } = spec;
    const items = [];
    for (let b = 0; b < blocks; b++) {
      items.push(...headingItems(spec, g.parts.filter((c) => VALUE[c.id]).map((c) => ({ id: c.id, x: b * g.blockW + c.x, w: c.w }))));
    }
    rows.forEach((r, i) => {
      const x0 = Math.floor(i / g.per) * g.blockW;
      const y0 = spec.bodyTop + (i % g.per) * g.rowH;
      const five = spec.dense && Number.isInteger(r.km) && r.km % 5 === 0;
      if (r.inViaduct) items.push(rect({ x: x0, y: y0, w: g.blockW, h: g.rowH, fill: VIADUCT_GREY }));
      items.push(five ? rowRule(x0, x0 + g.blockW, y0 + g.rowH, FIVE_KM_RULE, '#000') : rowRule(x0, x0 + g.blockW, y0 + g.rowH, spec.dense ? THIN_RULE : ROW_RULE));
      if (cols.has('gel') && g.gelAs === 'bar' && r.gelKm.length) items.push(rect({ x: x0 + BAR_X, y: y0 + 0.4, w: BAR_W, h: g.rowH - 0.8, fill: '#000' }));
      for (const c of g.parts) {
        const cell = this.cell(c, r, g, x0, y0, five);
        if (cell) items.push(cell);
      }
    });
    for (let b = 1; b < blocks; b++) items.push(line({ x1: b * g.blockW, y1: spec.tier.h, x2: b * g.blockW, y2: spec.C - spec.footH, sw: 0.3, stroke: '#000' }));
    return items;
  },

  /** One cell of one row, or null when the row has nothing there (no gel, no note). */
  cell(c, r, g, x0, y0, five) {
    const x = x0 + c.x;
    const h = g.rowH;
    const base = { x, y: y0, w: c.w, h, align: c.align };
    if (c.id === 'km') return text({ ...base, text: kmText(r, g.abbrev), pt: g.pt, weight: five ? 900 : 700, role: 'label' });
    if (c.id === 'gel') {
      if (!r.gelKm.length) return null;
      const bh = ptToMm(g.gelPt) + GEL_BLOCK_H;
      return solidBlock({ x, y: y0 + (h - bh) / 2, w: c.w, h: bh, text: '膠', pt: g.gelPt });
    }
    if (c.id === 'note') return r.note ? text({ ...base, text: r.note, pt: g.notePt, weight: 700, role: 'label' }) : null;
    const v = VALUE[c.id];
    return text({ ...base, text: v.text(r), pt: g.pt, weight: five ? 900 : v.weight, role: v.role, spacingEm: v.spacingEm });
  },
});

/** The km text of a row: the km, or one character for the half marathon and the finish when `abbrev`. */
const kmText = (r, abbrev) => (abbrev && ABBREV[r.place] ? ABBREV[r.place] : r.label);

// Preference when two arrangements give the same size: the simpler one first.
const ARRANGEMENTS = [inlineArrangement(1), inlineArrangement(2), stackedArrangement(false), stackedArrangement(true)];

/** Every (arrangement, header tier, type size) that fits by measure, best first: size, then header size, then arrangement. */
function candidates(ctx, config, rows) {
  const out = [];
  HEAD_TIERS.forEach((_, tierIndex) => {
    ARRANGEMENTS.forEach((arrangement, order) => {
      const spec = makeSpec(ctx, config, rows, tierIndex, arrangement.headings);
      for (let pt = MAX_PT; pt >= MIN_PT; pt -= PT_STEP) {
        const geometry = arrangement.measure(spec, pt);
        if (geometry) out.push({ arrangement, spec, geometry, pt, tierIndex, order });
      }
    });
  });
  return out.sort((a, b) => b.pt - a.pt || a.tierIndex - b.tierIndex || a.order - b.order);
}

/**
 * Build the Layout of a configuration for the plan, the fuel plan, the course and a wrist size.
 * ctx: { plan, fuel, course, wristMm }. The Layout carries mainPt (the size of the times), form and gelAs.
 * @throws {RangeError} for a wrist outside the allowed range
 * @throws {FitError} when there are no rows, or the rows do not fit at MIN_PT
 */
export function buildBand(ctx, config, { styleId }) {
  const rows = rowsFor(config, ctx.plan, ctx.fuel, ctx.course);
  contentLengthMm(ctx.wristMm); // a bad wrist raises RangeError before anything else
  if (rows.length === 0) throw new FitError('no rows', 'empty');
  const steps = candidates(ctx, config, rows);
  return fit(
    steps,
    ({ arrangement, spec, geometry, pt, tierIndex }) => {
      const items = [
        ...headerItems(ctx.plan, spec.W, HEAD_TIERS[tierIndex]),
        ...arrangement.draw(spec, geometry),
        ...footerItems(ctx.plan, spec.W, spec.C, spec.footH),
      ];
      return makeLayout({
        styleId,
        widthMm: spec.W,
        contentMm: spec.C,
        items,
        rowCount: rows.length,
        meta: { mainPt: pt, form: geometry.form, gelAs: geometry.gelAs, columns: [...spec.cols] },
      });
    },
    `${styleId} band`
  );
}
