// Preset "key points": every 5 km, the halfway point, the key marks of the course and the finish, one big cumulative time each. The default.
import { definePreset } from '../define-style.js';

export default definePreset({
  id: 'key-points',
  name: '關鍵點大字',
  purpose: '預設。只列關鍵點，每點一個大字時間，標出吃膠。',
  config: { rows: 'key', kms: [], columns: ['km', 'timeA', 'gel', 'note'], widthMm: 28, notes: 'place' },
  declared: { minPt: 6, minTimePt: 15 },
});
