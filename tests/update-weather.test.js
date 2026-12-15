import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compass, buildUrl, toRows, taipeiStamp, updateWeatherText, FIELDS } from '../scripts/lib/weather-update.mjs';

const TEXT = readFileSync(new URL('../data/weather.json', import.meta.url), 'utf8');
const FILE = JSON.parse(TEXT);

/** An open-meteo answer for one day: 24 hourly values per variable, built from f(variable, hour). */
function api(date, f) {
  const hourly = { time: Array.from({ length: 24 }, (_, h) => `${date}T${String(h).padStart(2, '0')}:00`) };
  for (const [name] of FIELDS) hourly[name] = Array.from({ length: 24 }, (_, h) => f(name, h));
  return { hourly };
}

test('compass: 16 points, wraps at north, matches every row of the stored forecast', () => {
  assert.equal(compass(0), 'N');
  assert.equal(compass(359), 'N');
  assert.equal(compass(90), 'E');
  assert.equal(compass(225), 'SW');
  assert.equal(compass(-45), 'NW');
  for (const h of FILE.hourly) assert.equal(compass(h.wind_dir_deg), h.wind_dir_compass, h.time);
});

test('buildUrl: the request documented in research/04-weather.md part D', () => {
  const url = new URL(buildUrl('2026-12-20', 'Asia/Taipei'));
  assert.equal(`${url.origin}${url.pathname}`, 'https://api.open-meteo.com/v1/forecast');
  assert.equal(url.searchParams.get('latitude'), '25.04');
  assert.equal(url.searchParams.get('longitude'), '121.56');
  assert.equal(url.searchParams.get('timezone'), 'Asia/Taipei');
  assert.equal(url.searchParams.get('start_date'), '2026-12-20');
  assert.equal(url.searchParams.get('end_date'), '2026-12-20');
  assert.equal(url.searchParams.get('hourly'), 'temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation_probability,precipitation,cloud_cover');
});

test('toRows: hours 05:00 to 11:00, the keys and their order of the stored rows', () => {
  const rows = toRows(api('2026-12-20', (name, h) => h + (name === 'wind_direction_10m' ? 200 : 0.5)), '2026-12-20');
  assert.deepEqual(rows.map((r) => r.time), ['05:00', '06:00', '07:00', '08:00', '09:00', '10:00', '11:00']);
  assert.deepEqual(Object.keys(rows[0]), Object.keys(FILE.hourly[0]));
  assert.equal(rows[1].temp_c, 6.5);
  assert.equal(rows[1].wind_dir_deg, 206);
  assert.equal(rows[1].wind_dir_compass, 'SSW');
});

test('toRows: a null rain probability stays null, a missing temperature or an empty answer throws', () => {
  const rows = toRows(api('2026-12-20', (name) => (name === 'precipitation_probability' ? null : 10)), '2026-12-20');
  assert.equal(rows[0].precip_prob, null);
  assert.throws(() => toRows(api('2026-12-20', (name) => (name === 'temperature_2m' ? null : 10)), '2026-12-20'), /lacks temperature or wind/);
  assert.throws(() => toRows({ error: true, reason: 'out of range' }, '2026-12-20'), /no hourly data: out of range/);
  assert.throws(() => toRows(api('2026-12-19', () => 1), '2026-12-20'), /no row for 2026-12-20T05:00/);
});

test('taipeiStamp: Taipei wall time with a +08:00 offset', () => {
  assert.equal(taipeiStamp(new Date('2026-12-15T02:44:06Z')), '2026-12-15T10:44:06+08:00');
  assert.equal(taipeiStamp(new Date('2026-12-15T17:00:00Z')), '2026-12-16T01:00:00+08:00');
});

test('updateWeatherText: replaces hourly and fetched_at and nothing else', () => {
  const rows = toRows(api('2026-12-20', (name, h) => (name === 'wind_direction_10m' ? 90 : h)), '2026-12-20');
  const out = updateWeatherText(TEXT, rows, '2026-12-18T09:00:00+08:00');
  const next = JSON.parse(out);
  assert.equal(next.fetched_at, '2026-12-18T09:00:00+08:00');
  assert.deepEqual(next.hourly, rows);
  for (const k of Object.keys(FILE)) if (k !== 'hourly' && k !== 'fetched_at') assert.deepEqual(next[k], FILE[k], k);
  assert.deepEqual(Object.keys(next), Object.keys(FILE), 'same key order');
  // Same text before and after the replaced parts, so a diff shows only the forecast.
  const cut = (t) => t.replace(/^  "hourly": \[[\s\S]*?^  \]/m, '').replace(/^  "fetched_at": "[^"]*"/m, '');
  assert.equal(cut(out), cut(TEXT));
  // Running it again with the same data changes nothing.
  assert.equal(updateWeatherText(out, rows, '2026-12-18T09:00:00+08:00'), out);
  assert.throws(() => updateWeatherText('{}', rows, 'x'), /no top-level/);
});

test('updateWeatherText: the stored rows round-trip through the rows format', () => {
  const same = updateWeatherText(TEXT, FILE.hourly, FILE.fetched_at);
  assert.deepEqual(JSON.parse(same), FILE);
});
