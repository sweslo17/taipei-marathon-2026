// Preset "key points": the 12 key points with one big cumulative time each. The default.
import { definePreset } from '../define-style.js';

export default definePreset({
  id: 'key-points',
  name: '關鍵點大字',
  purpose: '預設。12 個關鍵點，每點一個大字時間，標出吃膠。',
  config: { rows: 'key', kms: [], columns: ['km', 'timeA', 'gel', 'note'], widthMm: 28, notes: 'place' },
  declared: { minPt: 6, minTimePt: 15 },
});
