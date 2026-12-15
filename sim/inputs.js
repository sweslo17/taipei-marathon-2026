// Plan inputs for the sim: the same stored inputs and the same domain functions as the main page.
// ?target=h:mm:ss (this page's own parameter) wins over the shared inputs. Browser only (reads storage).
import { data } from '../src/data.js';
import { buildPlan } from '../src/domain/pace-model.js';
import { buildFuelPlan } from '../src/domain/fuel-model.js';
import { createInputSchema } from '../src/domain/input-schema.js';
import { STYLE_IDS } from '../src/views/wristband/style-ids.js';
import { loadRaw } from '../src/persist.js';

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * @returns {{ plan: object, fuel: object, notice: string, query: string }} notice is non-empty when an input was
 *   rejected and the defaults were used instead. query is the inputs of the plan as a query string: the links
 *   to the info page carry it (the band style ids are in the schema only so that the style choice survives the round trip).
 */
export function loadPlan(search = window.location.search) {
  const schema = createInputSchema(data.params, data.weather, { bandStyles: STYLE_IDS });
  const raw = loadRaw(schema, { search, storage: safeStorage() });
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
  return { plan, fuel, notice, query: notice ? '' : schema.toQuery(raw) };
}
