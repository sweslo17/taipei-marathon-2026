// Preset "minimal": only 10 km, the half marathon, 30 km, 40 km and the finish, in the largest type.
import { definePreset } from '../define-style.js';

export default definePreset({
  id: 'minimal',
  name: '極簡大字版',
  purpose: '只看 5 個數字，字最大，寬版 40 mm。',
  config: { rows: 'list', kms: [10, 21.0975, 30, 40, 42.195], columns: ['km', 'timeA', 'note'], widthMm: 40, notes: 'place' },
  declared: { minPt: 6, minTimePt: 18 },
});
