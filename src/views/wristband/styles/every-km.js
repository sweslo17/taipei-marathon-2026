// Preset "every km": a time at every km marker, in two blocks side by side on a wide strip.
import { definePreset } from '../define-style.js';

export default definePreset({
  id: 'every-km',
  name: '每公里完整版',
  purpose: '每個公里牌都對時間，寬版 40 mm，字較小。',
  config: { rows: 'km', kms: [], columns: ['km', 'timeA', 'gel'], widthMm: 40, notes: 'place' },
  declared: { minPt: 6, minTimePt: 9 },
});
