// Shared wristband geometry and text metrics. Pure functions, mm and pt.
//
// Every strip is `widthMm` wide and (wrist - CLEARANCE_MM) long, plus a blank TAB_MM glue tab.
// The default width is 28 mm. A style may declare a wider strip, up to MAX_BAND_WIDTH_MM.
import { WRIST_MIN_MM, WRIST_MAX_MM } from '../../domain/input-schema.js';

export const BAND_WIDTH_MM = 28;
export const MAX_BAND_WIDTH_MM = 40;
export const TAB_MM = 25;
export const CLEARANCE_MM = 6;
const MM_PER_PT = 25.4 / 72;

export const ptToMm = (pt) => pt * MM_PER_PT;

/** Printed content length for a wrist circumference. @throws {RangeError} outside the allowed wrist range */
export function contentLengthMm(wristMm) {
  if (!Number.isFinite(wristMm) || wristMm < WRIST_MIN_MM || wristMm > WRIST_MAX_MM) {
    throw new RangeError(`wrist must be ${WRIST_MIN_MM}-${WRIST_MAX_MM} mm: ${wristMm}`);
  }
  return wristMm - CLEARANCE_MM;
}

// Glyph widths in em for heavy system-ui text (measured in Chrome on macOS at weights 700-900, then
// rounded up by about 4 percent, so other fonts come out narrower than the estimate). Full-width
// (CJK) characters are 1 em.
const EM = { digit: 0.7, sign: 0.7, colon: 0.27, dot: 0.27, space: 0.21, slash: 0.33, upper: 0.7, lower: 0.62, percent: 0.96, second: 0.48, dash: 0.63, arrow: 1, cjk: 1, other: 0.7 };

function emOf(ch) {
  const c = ch.codePointAt(0);
  if (ch >= '0' && ch <= '9') return EM.digit;
  if (ch === '+' || ch === '−' || ch === '±') return EM.sign;
  if (ch === ':') return EM.colon;
  if (ch === '.' || ch === '·' || ch === ',') return EM.dot;
  if (ch === ' ') return EM.space;
  if (ch === '/') return EM.slash;
  if (ch === '%') return EM.percent;
  if (ch === '″' || ch === '′') return EM.second;
  if (ch === '–' || ch === '—' || ch === '-') return EM.dash;
  if (ch === '→') return EM.arrow;
  if (ch >= 'A' && ch <= 'Z') return EM.upper;
  if (ch >= 'a' && ch <= 'z') return EM.lower;
  if (c >= 0x2e80) return EM.cjk;
  return EM.other;
}

/** Estimated width in mm of `text` set at `pt`, with an optional letter spacing in em. */
export function textWidthMm(text, pt, spacingEm = 0) {
  let em = 0;
  let n = 0;
  for (const ch of String(text)) {
    em += emOf(ch);
    n += 1;
  }
  return (em + spacingEm * n) * ptToMm(pt);
}
