// The style registry. Each style is a module with the same shape:
//   { id, name, description, bestFor, widthMm, declared: { minPt, minTimePt }, legend, layout(ctx) }
// layout({ plan, fuel, course, wristMm }) returns a Layout (see ../layout.js).
// To add a style: write styles/<id>.js, add it to STYLES below and its id to ../style-ids.js (a test checks they match).
import keyPoints from './key-points.js';
import everyKm from './every-km.js';
import stretches from './stretches.js';
import terrain from './terrain.js';
import minimal from './minimal.js';
import { STYLE_IDS, DEFAULT_STYLE_ID } from '../style-ids.js';

export const STYLES = [keyPoints, everyKm, stretches, terrain, minimal];
export { STYLE_IDS, DEFAULT_STYLE_ID };

/** The style with this id, or undefined. */
export const getStyle = (id) => STYLES.find((s) => s.id === id);
