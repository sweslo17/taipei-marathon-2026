// Plan inputs for the sim: the same stored inputs and the same domain functions as the main page.
// The race (?race=half, else the race the runner chose last, else the full marathon) picks the data and the saved inputs.
// ?target=h:mm:ss (this page's own parameter) wins over the shared inputs. Browser only (reads storage).
import { dataFor } from '../src/data.js';
import { pickRace, withRace } from '../src/race.js';
import { buildPlan } from '../src/domain/pace-model.js';
import { buildFuelPlan } from '../src/domain/fuel-model.js';
import { createInputSchema } from '../src/domain/input-schema.js';
import { STYLE_IDS } from '../src/views/wristband/style-ids.js';
import { loadRaw, loadRace } from '../src/persist.js';

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * @returns {{ race: string, data: object, plan: object, fuel: object, notice: string, query: string }}
 *   race is 'full' or 'half' and data is dataFor(race): the course, params, weather and strategy of that race.
 *   notice is non-empty when an input was rejected and the defaults were used instead. query is the race and the inputs of the
 *   plan as a query string: the links to the info page carry it (the band style ids are in the schema only so that the style
 *   choice survives the round trip).
 */
export function loadPlan(search = window.location.search) {
  const storage = safeStorage();
  const race = pickRace({ search, storedRace: loadRace(storage) });
  const data = dataFor(race);
  const schema = createInputSchema(data.params, data.weather, { bandStyles: STYLE_IDS, course: data.course });
  const raw = loadRaw(schema, { search, storage, race });
  const target = new URLSearchParams(search).get('target');
  if (target) raw.targetTime = target;

  let { inputs } = schema.parse(raw);
  let notice = '';
  if (!inputs) {
    notice = `輸入的目標時間或參數不正確，改用預設值（${schema.defaults().targetTime}）。`;
    inputs = schema.parse(schema.defaults()).inputs;
  }
  const plan = buildPlan(inputs, data.course, data.params, data.weather);
  const fuel = buildFuelPlan(plan, data.course, data.params);
  return { race, data, plan, fuel, notice, query: withRace(notice ? '' : schema.toQuery(raw), race) };
}
