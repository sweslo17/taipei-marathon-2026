// User-input boundary: raw form strings -> buildPlan inputs, with Chinese error messages.
// Pure functions; no DOM. Raw values are always strings so a half-typed value can be kept and shown.
import { parseTime, formatTime } from './time.js';
import { courseWindow } from './weather-effect.js';
import {
  ROW_MODES, DEFAULT_ROWS, WIDTHS, DEFAULT_WIDTH, DEFAULT_COLUMNS_CODE,
  parseColumns, columnsCode, parseKmList, encodeKmList, decodeKmList, normalizeCustomRaw, usesCustom, MARATHON_KM,
} from './band-config.js';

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
 *  - kind 'flags': a column code such as "kag" (custom band columns). kind 'kmlist': a free list of km values.
 *  - when(raw): the field is only checked and only written to a query while this is true
 *  - forecast: true when the default comes from the forecast; a blank or unchanged value is then
 *    left out of the inputs, so buildPlan uses the full-precision forecast.
 * options.course: the course of the race. It gives the weather hours (weatherWindow) and the largest km of a band list.
 *  The default target time and start delay come from params.pacing, the reference race from params.prediction.reference.
 * options.bandStyles: ids of the wristband styles. Without them the style fields and the custom band fields are left out.
 *  The first id is the default style. The second style is optional: blank means "the same style twice".
 *  The custom band fields (rows, list, cols, bw) are view settings too. Their rules live in band-config.js.
 *
 * Reading a query (fromQuery, also the saved state) never raises an error: a value that is not valid, such as the
 * id of a style that no longer exists, is replaced by the default. parse (live form values) reports errors.
 */
export function createInputSchema(params, weather, { bandStyles = [], course = null } = {}) {
  const win = courseWindow(weather, course);
  const maxKm = course?.distanceKm ?? MARATHON_KM;
  const ref = params.prediction.reference.value;
  const [minT, maxT] = params.pacing.targetRangeSec.value;
  const [minS, maxS] = params.pacing.secondHalfSlowPct.range;
  const F = params.fueling;

  const fields = [
    { key: 'targetTime', param: 't', group: 'goal', kind: 'time', target: 'targetSec', required: true, min: minT, max: maxT, default: formatTime(params.pacing.defaultTargetSec.value) },
    { key: 'startDelaySec', param: 'delay', group: 'goal', kind: 'number', target: 'startDelaySec', required: true, min: 0, max: 1800, default: String(params.pacing.defaultStartDelaySec.value) },
    { key: 'secondHalfSlowPct', param: 'slow', group: 'goal', kind: 'number', target: 'secondHalfSlowPct', required: true, min: minS, max: maxS, default: String(params.pacing.secondHalfSlowPct.value) },
    { key: 'baselineTempC', param: 'base', group: 'weather', kind: 'number', target: 'baselineTempC', required: true, min: -10, max: 40, default: String(params.temperature.baselineTempC.value) },
    { key: 'tempC', param: 'temp', group: 'weather', kind: 'number', target: 'tempC', forecast: true, min: -10, max: 45, default: show(win.tempC, 1) },
    { key: 'windMs', param: 'wind', group: 'weather', kind: 'number', target: 'windMs', forecast: true, min: 0, max: 25, default: show(win.windMs, 1) },
    { key: 'windFromDeg', param: 'dir', group: 'weather', kind: 'number', target: 'windFromDeg', forecast: true, min: 0, max: 360, default: show(win.windFromDeg, 0) },
    { key: 'weightKg', param: 'kg', group: 'runner', kind: 'number', target: 'weightKg', min: 30, max: 150, default: '' },
    // The reference race for the goal check: a half marathon for the full, a 10 km for the half. label names it.
    { key: 'refTime', param: ref.param, group: 'runner', kind: 'time', target: 'refSec', min: ref.minSec, max: ref.maxSec, default: '', label: ref.label },
    // Weekly km only feeds the Vickers model (full marathon).
    ...(ref.vickers ? [{ key: 'weeklyKm', param: 'wk', group: 'runner', kind: 'number', target: 'weeklyKm', min: 5, max: 250, default: '' }] : []),
    // Blank by default: the fuel model then adds gels only below the lower end of the research range.
    { key: 'carbPerHour', param: 'carb', group: 'fuel', kind: 'number', target: 'carbPerHour', min: 10, max: 120, default: '' },
    { key: 'gelCarbG', param: 'gel', group: 'fuel', kind: 'number', target: 'gelCarbG', required: true, min: 5, max: 80, default: String(F.gelCarbG.value) },
    { key: 'wristMm', param: 'wrist', group: 'band', kind: 'number', target: 'wristMm', scope: 'view', required: true, integer: true, min: WRIST_MIN_MM, max: WRIST_MAX_MM, default: String(DEFAULT_WRIST_MM) },
    ...(bandStyles.length
      ? [
          { key: 'bandStyle', param: 'style', group: 'band-style', kind: 'choice', target: 'bandStyle', scope: 'view', choices: [...bandStyles], default: bandStyles[0] },
          { key: 'bandStyle2', param: 'style2', group: 'band-style', kind: 'choice', target: 'bandStyle2', scope: 'view', choices: [...bandStyles], default: '' },
          { key: 'bandRows', param: 'rows', group: 'band-custom', kind: 'choice', target: 'bandRows', scope: 'view', choices: [...ROW_MODES], default: DEFAULT_ROWS, when: usesCustom },
          { key: 'bandList', param: 'list', group: 'band-custom', kind: 'kmlist', target: 'bandList', scope: 'view', default: '', when: (raw) => usesCustom(raw) && raw.bandRows === 'list' },
          { key: 'bandCols', param: 'cols', group: 'band-custom', kind: 'flags', target: 'bandCols', scope: 'view', default: DEFAULT_COLUMNS_CODE, when: usesCustom },
          { key: 'bandWidth', param: 'bw', group: 'band-custom', kind: 'choice', target: 'bandWidth', scope: 'view', choices: [...WIDTHS], default: DEFAULT_WIDTH, when: usesCustom },
        ]
      : []),
  ];

  const defaults = () => Object.fromEntries(fields.map((f) => [f.key, f.default]));

  function parseField(f, text) {
    if (f.kind === 'choice') {
      const v = String(text).trim();
      return f.choices.includes(v) ? { value: v } : { error: '請從列表中選一個樣式' };
    }
    if (f.kind === 'flags') {
      const r = parseColumns(text);
      return r.error ? r : { value: r.columns };
    }
    if (f.kind === 'kmlist') {
      const r = parseKmList(text, maxKm);
      return r.error ? r : { value: r.kms };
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
      if (f.when && !f.when(raw ?? {})) continue; // not in use: nothing to check
      const text = raw?.[f.key];
      // A column code or a list that is blank is wrong (nothing chosen), unless the value is missing altogether.
      const blankIsValue = (f.kind === 'flags' || f.kind === 'kmlist') && text !== undefined && text !== null;
      if (isBlank(text) && !blankIsValue) {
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

  /** The short canonical text of a column code or a list (what a query carries), or null when it is not valid. */
  function canonical(f, text) {
    if (f.kind === 'flags') {
      const r = parseColumns(text);
      return r.columns ? columnsCode(r.columns) : null;
    }
    const r = parseKmList(text, maxKm);
    return r.kms ? encodeKmList(r.kms) : null;
  }

  /** Raw values -> query string with only the values that differ from the defaults. */
  function toQuery(raw) {
    const q = new URLSearchParams();
    for (const f of fields) {
      const v = raw?.[f.key];
      if (isBlank(v) || (f.kind === 'kmlist' && raw?.bandRows !== 'list')) continue;
      const text = f.kind === 'flags' || f.kind === 'kmlist' ? (canonical(f, v) ?? String(v).trim()) : String(v).trim();
      if (text !== f.default) q.set(f.param, text);
    }
    return q.toString();
  }

  /** A value read from a query, made valid: a bad choice, column code or list becomes the default. */
  function sanitize(f, text) {
    if (f.kind === 'choice') return f.choices.includes(text.trim()) ? text.trim() : f.default;
    if (f.kind === 'flags') return canonical(f, text) ?? f.default;
    if (f.kind === 'kmlist') return decodeKmList(text, maxKm);
    return text;
  }

  /** Query string -> partial raw values (known params only). Values that are not valid become the default. */
  function fromQuery(search) {
    const q = new URLSearchParams(search);
    const raw = {};
    for (const f of fields) if (q.has(f.param)) raw[f.key] = sanitize(f, q.get(f.param));
    if (!fields.some((f) => f.group === 'band-custom')) return raw;
    // Fields that depend on each other (rows 'list' needs a list) are settled together, for the keys the query named.
    const settled = normalizeCustomRaw({ ...defaults(), ...raw }, maxKm);
    for (const key of Object.keys(raw)) if (key in settled) raw[key] = settled[key];
    return raw;
  }

  return { fields, defaults, parse, toQuery, fromQuery, maxKm };
}
