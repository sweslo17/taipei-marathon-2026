// The style registry. Each style comes from define-style.js and has the same shape:
//   { id, name, purpose, config | null, declared | null, configFor(ctx), layout(ctx) }
// layout({ plan, fuel, course, wristMm, custom }) returns a Layout (see ../layout.js).
// To add a preset: write styles/<id>.js, add it to STYLES below and its id to ../style-ids.js (a test checks they match).
import keyPoints from './key-points.js';
import everyKm from './every-km.js';
import minimal from './minimal.js';
import custom from './custom.js';
import { STYLE_IDS, DEFAULT_STYLE_ID, CUSTOM_STYLE_ID } from '../style-ids.js';

export const STYLES = [keyPoints, everyKm, minimal, custom];
export { STYLE_IDS, DEFAULT_STYLE_ID, CUSTOM_STYLE_ID };

/** The style with this id, or undefined. */
export const getStyle = (id) => STYLES.find((s) => s.id === id);
