// All data files in one object. The build script inlines these imports, so dist/index.html
// needs no network request (file:// would block one).
import course from '../data/course.json' with { type: 'json' };
import params from '../data/params.json' with { type: 'json' };
import weather from '../data/weather.json' with { type: 'json' };
import contingency from '../data/contingency.json' with { type: 'json' };
import strategy from '../data/strategy.json' with { type: 'json' };

export const data = { course, params, weather, contingency, strategy };
