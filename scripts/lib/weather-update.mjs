// Pure helpers for scripts/update-weather.mjs: build the open-meteo request, turn its answer into the
// rows of data/weather.json, and put the rows into the file text. No network and no file access here.
//
// The request and the hours are the ones documented in research/04-weather.md, part D:
// open-meteo forecast API, best_match model, 25.04 N 121.56 E, hours 05:00 to 11:00 of race day.

export const LATITUDE = 25.04;
export const LONGITUDE = 121.56;
export const FIRST_HOUR = 5;
export const LAST_HOUR = 11;
export const API_URL = 'https://api.open-meteo.com/v1/forecast';

/** open-meteo variable -> key in a weather.json row, in the order the file lists them. */
export const FIELDS = [
  ['temperature_2m', 'temp_c'],
  ['relative_humidity_2m', 'rh'],
  ['dew_point_2m', 'dew_point_c'],
  ['apparent_temperature', 'apparent_c'],
  ['wind_speed_10m', 'wind_kmh'],
  ['wind_direction_10m', 'wind_dir_deg'],
  ['wind_gusts_10m', 'gust_kmh'],
  ['precipitation_probability', 'precip_prob'],
  ['precipitation', 'precip_mm'],
  ['cloud_cover', 'cloud'],
];

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

/** 16-point compass name of a bearing in degrees (the direction the wind blows from). */
export const compass = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

/** The request URL for one day. */
export function buildUrl(date, timezone = 'Asia/Taipei') {
  const q = new URLSearchParams({
    latitude: String(LATITUDE),
    longitude: String(LONGITUDE),
    hourly: FIELDS.map(([name]) => name).join(','),
    timezone,
    start_date: date,
    end_date: date,
  });
  return `${API_URL}?${q}`;
}

/**
 * The weather.json rows from an open-meteo answer.
 * @throws {Error} when the answer has no hourly data, a wrong date, or a missing temperature or wind
 */
export function toRows(api, date) {
  const h = api?.hourly;
  if (!h || !Array.isArray(h.time)) throw new Error(`open-meteo gave no hourly data${api?.reason ? `: ${api.reason}` : ''}`);
  const rows = [];
  for (let hour = FIRST_HOUR; hour <= LAST_HOUR; hour += 1) {
    const stamp = `${date}T${String(hour).padStart(2, '0')}:00`;
    const i = h.time.indexOf(stamp);
    if (i < 0) throw new Error(`open-meteo has no row for ${stamp}`);
    const row = { time: stamp.slice(11) };
    for (const [name, key] of FIELDS) {
      const v = h[name]?.[i];
      row[key] = typeof v === 'number' && Number.isFinite(v) ? v : null; // a model can leave rain probability empty
    }
    if (row.temp_c === null || row.wind_kmh === null || row.wind_dir_deg === null) throw new Error(`open-meteo row ${row.time} lacks temperature or wind`);
    // The file lists the compass name right after the bearing.
    const { wind_dir_deg: deg, ...rest } = row;
    const ordered = {};
    for (const [k, v] of Object.entries(rest)) {
      ordered[k] = v;
      if (k === 'wind_kmh') {
        ordered.wind_dir_deg = deg;
        ordered.wind_dir_compass = compass(deg);
      }
    }
    rows.push(ordered);
  }
  return rows;
}

/** fetched_at as the file writes it: Taipei time with an explicit +08:00 offset. */
export function taipeiStamp(date = new Date()) {
  return `${new Date(date.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 19)}+08:00`;
}

/**
 * Put new rows and a new fetched_at into the text of weather.json. Only those two values change: every other
 * byte stays, so the diff shows just the forecast. The top-level "hourly" array is the one indented by two spaces.
 */
export function updateWeatherText(text, rows, fetchedAt) {
  const hourly = /^  "hourly": \[[\s\S]*?^  \]/m;
  const stamp = /^  "fetched_at": "[^"]*"/m;
  if (!hourly.test(text) || !stamp.test(text)) throw new Error('data/weather.json has no top-level "hourly" array or "fetched_at"');
  const body = JSON.stringify(rows, null, 2).replace(/\n/g, '\n  '); // nested one level
  return text.replace(hourly, () => `  "hourly": ${body}`).replace(stamp, () => `  "fetched_at": "${fetchedAt}"`);
}
