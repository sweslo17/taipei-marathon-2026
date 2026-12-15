// User-input boundary: raw form strings -> buildPlan inputs, with Chinese error messages.
// Pure functions; no DOM. Raw values are always strings so a half-typed value can be kept and shown.
import { parseTime, formatTime } from './time.js';
import { raceWindow } from './weather-effect.js';

export const DEFAULT_TARGET_SEC = 12450; // 3:27:30, docs/design.md section 6
export const DEFAULT_START_DELAY_SEC = 60;
// Wristband input: a view setting, never passed to buildPlan.
export const DEFAULT_WRIST_MM = 170;
export const WRIST_MIN_MM = 140;
export const WRIST_MAX_MM = 220;

const isBlank = (s) => s === undefined || s === null || String(s).trim() === '';
const round = (x, d) => Number(x.toFixed(d));
const show = (x, d) => (typeof x === 'number' && Number.isFinite(x) ? String(round(x, d)) : '');

/**
 * Field specs and parsing for the given params and weather.
 * field: { key, param, group, kind: 'time'|'number'|'choice', target, required, min, max, default, forecast?, scope?, integer?, choices? }
 *  - param: short query-string name
 *  - target: key in the buildPlan inputs object, or in the view object when scope is 'view'
 *  - scope 'view': a display setting (the wristband wrist size and styles). parse returns it in `view`, not in `inputs`
 *  - kind 'choice': the value must be one of `choices` (strings). Used for the wristband styles.
 *  - forecast: true when the default comes from the forecast; a blank or unchanged value is then
 *    left out of the inputs, so buildPlan uses the full-precision forecast.
 * options.bandStyles: ids of the wristband styles. Without them the two style fields are left out.
 *  The first id is the default style. The second style is optional: blank means "the same style twice".
 */
export function createInputSchema(params, weather, { bandStyles = [] } = {}) {
  const win = raceWindow(weather);
  const [minT, maxT] = params.pacing.targetRangeSec.value;
  const [minS, maxS] = params.pacing.secondHalfSlowPct.range;
  const F = params.fueling;

  const fields = [
    { key: 'targetTime', param: 't', group: 'goal', kind: 'time', target: 'targetSec', required: true, min: minT, max: maxT, default: formatTime(DEFAULT_TARGET_SEC) },
    { key: 'startDelaySec', param: 'delay', group: 'goal', kind: 'number', target: 'startDelaySec', required: true, min: 0, max: 1800, default: String(DEFAULT_START_DELAY_SEC) },
    { key: 'secondHalfSlowPct', param: 'slow', group: 'goal', kind: 'number', target: 'secondHalfSlowPct', required: true, min: minS, max: maxS, default: String(params.pacing.secondHalfSlowPct.value) },
    { key: 'baselineTempC', param: 'base', group: 'weather', kind: 'number', target: 'baselineTempC', required: true, min: -10, max: 40, default: String(params.temperature.baselineTempC.value) },
    { key: 'tempC', param: 'temp', group: 'weather', kind: 'number', target: 'tempC', forecast: true, min: -10, max: 45, default: show(win.tempC, 1) },
    { key: 'windMs', param: 'wind', group: 'weather', kind: 'number', target: 'windMs', forecast: true, min: 0, max: 25, default: show(win.windMs, 1) },
    { key: 'windFromDeg', param: 'dir', group: 'weather', kind: 'number', target: 'windFromDeg', forecast: true, min: 0, max: 360, default: show(win.windFromDeg, 0) },
    { key: 'weightKg', param: 'kg', group: 'runner', kind: 'number', target: 'weightKg', min: 30, max: 150, default: '' },
    { key: 'halfTime', param: 'half', group: 'runner', kind: 'time', target: 'halfSec', min: 3600, max: 12600, default: '' },
    { key: 'weeklyKm', param: 'wk', group: 'runner', kind: 'number', target: 'weeklyKm', min: 5, max: 250, default: '' },
    { key: 'carbPerHour', param: 'carb', group: 'fuel', kind: 'number', target: 'carbPerHour', required: true, min: 10, max: 120, default: String(F.carbPerHour.value) },
    { key: 'gelCarbG', param: 'gel', group: 'fuel', kind: 'number', target: 'gelCarbG', required: true, min: 5, max: 80, default: String(F.gelCarbG.value) },
    { key: 'wristMm', param: 'wrist', group: 'band', kind: 'number', target: 'wristMm', scope: 'view', required: true, integer: true, min: WRIST_MIN_MM, max: WRIST_MAX_MM, default: String(DEFAULT_WRIST_MM) },
    ...(bandStyles.length
      ? [
          { key: 'bandStyle', param: 'style', group: 'band-style', kind: 'choice', target: 'bandStyle', scope: 'view', choices: [...bandStyles], default: bandStyles[0] },
          { key: 'bandStyle2', param: 'style2', group: 'band-style', kind: 'choice', target: 'bandStyle2', scope: 'view', choices: [...bandStyles], default: '' },
        ]
      : []),
  ];

  const defaults = () => Object.fromEntries(fields.map((f) => [f.key, f.default]));

  function parseField(f, text) {
    if (f.kind === 'choice') {
      const v = String(text).trim();
      return f.choices.includes(v) ? { value: v } : { error: '請從列表中選一個樣式' };
    }
    if (f.kind === 'time') {
      let sec;
      try {
        sec = parseTime(String(text));
      } catch {
        return { error: '請輸入時間，格式 h:mm:ss（例如 3:27:30）' };
      }
      if (sec < f.min || sec > f.max) return { error: `要在 ${formatTime(f.min)} 到 ${formatTime(f.max)} 之間` };
      return { value: sec };
    }
    const t = String(text).trim();
    const n = t === '' ? NaN : Number(t);
    if (!Number.isFinite(n)) return { error: '請輸入數字' };
    if (f.integer && !Number.isInteger(n)) return { error: '請輸入整數' };
    if (n < f.min || n > f.max) return { error: `要在 ${f.min} 到 ${f.max} 之間` };
    return { value: n };
  }

  /** raw -> { inputs, view, errors }. inputs and view are null when any field is invalid. */
  function parse(raw) {
    const inputs = {};
    const view = {};
    const errors = {};
    for (const f of fields) {
      const text = raw?.[f.key];
      if (isBlank(text)) {
        if (f.required) errors[f.key] = f.kind === 'time' ? '請輸入時間，格式 h:mm:ss（例如 3:27:30）' : '請輸入數字';
        continue; // optional blank, or forecast field left blank
      }
      if (f.forecast && String(text).trim() === f.default) continue;
      const r = parseField(f, text);
      if (r.error) errors[f.key] = r.error;
      else (f.scope === 'view' ? view : inputs)[f.target] = r.value;
    }
    const ok = Object.keys(errors).length === 0;
    return { inputs: ok ? inputs : null, view: ok ? view : null, errors };
  }

  /** Raw values -> query string with only the values that differ from the defaults. */
  function toQuery(raw) {
    const q = new URLSearchParams();
    for (const f of fields) {
      const v = raw?.[f.key];
      if (!isBlank(v) && String(v).trim() !== f.default) q.set(f.param, String(v).trim());
    }
    return q.toString();
  }

  /** Query string -> partial raw values (known params only). */
  function fromQuery(search) {
    const q = new URLSearchParams(search);
    const raw = {};
    for (const f of fields) if (q.has(f.param)) raw[f.key] = q.get(f.param);
    return raw;
  }

  return { fields, defaults, parse, toQuery, fromQuery };
}
