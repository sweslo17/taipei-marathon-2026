// All data files, one set for each race. The build script inlines these imports, so dist/index.html
// needs no network request (file:// would block one).
//   full: data/*.json
//   half: data/half/*.json, with data/half/params.json as overrides on top of data/params.json
// The weather is the same for both races.
import course from '../data/course.json' with { type: 'json' };
import params from '../data/params.json' with { type: 'json' };
import weather from '../data/weather.json' with { type: 'json' };
import contingency from '../data/contingency.json' with { type: 'json' };
import strategy from '../data/strategy.json' with { type: 'json' };
import halfCourse from '../data/half/course.json' with { type: 'json' };
import halfParams from '../data/half/params.json' with { type: 'json' };
import halfContingency from '../data/half/contingency.json' with { type: 'json' };
import halfStrategy from '../data/half/strategy.json' with { type: 'json' };
import { mergeParams } from './domain/params.js';
import { DEFAULT_RACE, isRace } from './race.js';

export const datasets = {
  full: { race: 'full', course, params, weather, contingency, strategy },
  half: { race: 'half', course: halfCourse, params: mergeParams(params, halfParams), weather, contingency: halfContingency, strategy: halfStrategy },
};

/** The data of one race. An unknown id gives the full marathon. */
export const dataFor = (race) => datasets[isRace(race) ? race : DEFAULT_RACE];

/** The full marathon data (the default race). */
export const data = datasets.full;
