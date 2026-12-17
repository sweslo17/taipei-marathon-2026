// Temperature and wind effects. Pure functions over parsed params.json / weather.json.

const RAD = Math.PI / 180;
const CONFIDENCE_ORDER = ['低', '中', '高'];
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

/** Lowest of the given confidence labels (高/中/低). */
export function lowestConfidence(...labels) {
  return labels.reduce((lo, c) =>
    CONFIDENCE_ORDER.indexOf(c) < CONFIDENCE_ORDER.indexOf(lo) ? c : lo
  );
}

const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/**
 * Race-window means from weather.json hourly rows between fromTime and toTime (inclusive).
 * windFromDeg is a vector mean (meteorological: direction the wind comes FROM).
 * Null fields are skipped. Returns nulls when nothing is usable.
 */
/** The hours of the race window when a course gives none (the full marathon: 06:00 to 10:00). */
export const DEFAULT_WEATHER_WINDOW = ['06:00', '10:00'];

/** The race-window hours of a course: course.weatherWindow, or DEFAULT_WEATHER_WINDOW. */
export const weatherWindowOf = (course) => (course?.weatherWindow?.length === 2 ? course.weatherWindow : DEFAULT_WEATHER_WINDOW);

/** raceWindow over the hours of one race. */
export const courseWindow = (weather, course) => raceWindow(weather, ...weatherWindowOf(course));

export function raceWindow(weather, fromTime = DEFAULT_WEATHER_WINDOW[0], toTime = DEFAULT_WEATHER_WINDOW[1]) {
  const rows = (weather?.hourly ?? []).filter((h) => h.time >= fromTime && h.time <= toTime);
  const tempC = mean(rows.map((h) => h.temp_c).filter(isNum));
  const windRows = rows.filter((h) => isNum(h.wind_kmh));
  const windMs = windRows.length ? mean(windRows.map((h) => h.wind_kmh / 3.6)) : null;

  let windFromDeg = null;
  const dirRows = windRows.filter((h) => isNum(h.wind_dir_deg));
  if (dirRows.length) {
    // Speed-weighted unit vectors; fall back to equal weights when all calm.
    const w = (h) => (h.wind_kmh > 0 ? h.wind_kmh : 1);
    const x = dirRows.reduce((s, h) => s + w(h) * Math.sin(h.wind_dir_deg * RAD), 0);
    const y = dirRows.reduce((s, h) => s + w(h) * Math.cos(h.wind_dir_deg * RAD), 0);
    windFromDeg = (Math.atan2(x, y) / RAD + 360) % 360;
  }
  return { tempC, windMs, windFromDeg };
}

/**
 * Pace multiplier from wind for one piece of road.
 * Headwind component h = w·cos(windFrom − heading). Extra cost = dragShare·((v+h)² − v²)/v².
 * Tailwind savings are scaled by tailwindBenefitFactor. Below thresholdMs the factor is 1.
 */
export function windFactor({ headingDeg, windMs, windFromDeg, speedMs }, windParams) {
  if (!isNum(windMs) || !isNum(windFromDeg) || windMs < windParams.thresholdMs.value) return 1;
  const v = speedMs;
  const h = windMs * Math.cos((windFromDeg - headingDeg) * RAD);
  const rel = Math.max(0, v + h);
  const delta = (windParams.dragShare.value * (rel * rel - v * v)) / (v * v);
  return delta >= 0 ? 1 + delta : 1 + windParams.tailwindBenefitFactor.value * delta;
}

/** Speed loss fraction at tempC (El Helou fit, clamped to the valid range). */
function speedLoss(tempC, T) {
  const [lo, hi] = T.validRangeC.value;
  const t = Math.min(hi, Math.max(lo, tempC));
  return (T.lossCoefficient.value * (t - T.optimumC.value) ** 2) / 100;
}

/**
 * Estimated race-time change at raceTempC versus baselineTempC. Reminder only.
 * Returns null when either temperature is missing.
 */
export function tempEffect({ raceTempC, baselineTempC, targetSec }, T) {
  if (!isNum(raceTempC) || !isNum(baselineTempC)) return null;
  const ratio = (1 - speedLoss(baselineTempC, T)) / (1 - speedLoss(raceTempC, T));
  const pct = (ratio - 1) * 100;
  return {
    raceTempC,
    baselineTempC,
    pct,
    sec: (targetSec * pct) / 100,
    confidence: lowestConfidence(
      T.lossCoefficient.confidence,
      T.relativeAdjustment.confidence,
      T.baselineTempC.confidence
    ),
  };
}
