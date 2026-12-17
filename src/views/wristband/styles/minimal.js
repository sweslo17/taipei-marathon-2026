// Preset "minimal": a few km only, in the largest type. On the full marathon: 10 km, the half marathon, 30 km, 40 km and the finish.
// The km come from course.band.minimalKms (band-course.js), so each course has its own list.
import { definePreset } from '../define-style.js';
import { DEFAULT_BAND, bandOf } from '../band-course.js';

export default definePreset({
  id: 'minimal',
  name: '極簡大字版',
  purpose: '只看幾個關鍵數字，字最大，寬版 40 mm。',
  config: { rows: 'list', kms: DEFAULT_BAND.minimalKms, columns: ['km', 'timeA', 'note'], widthMm: 40, notes: 'place' },
  declared: { minPt: 6, minTimePt: 18 },
  forCourse: (config, course) => ({ ...config, kms: bandOf(course).minimalKms }),
});
