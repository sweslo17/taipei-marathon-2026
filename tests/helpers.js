// Shared test fixtures: parsed data files.
import { readFileSync } from 'node:fs';

const load = (name) =>
  JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));

export const course = load('course.json');
export const params = load('params.json');
// A frozen copy of the 2026-12-15 forecast: the tests must not change when data/weather.json is refreshed.
export const weather = JSON.parse(readFileSync(new URL('./fixtures/weather.json', import.meta.url), 'utf8'));
// The live forecast file, for structure checks only.
export const liveWeather = load('weather.json');
export const contingency = load('contingency.json');

// Weather with every hourly field set to null.
export const nullWeather = {
  ...weather,
  hourly: weather.hourly.map((h) =>
    Object.fromEntries(Object.entries(h).map(([k, v]) => [k, k === 'time' ? v : null]))
  ),
};

export const meanPace = (plan, fromKm, toKm) => {
  const rows = plan.km.filter((r) => r.km >= fromKm && r.km <= toKm);
  const sec = rows.reduce((s, r) => s + r.splitSec, 0);
  const dist = rows.reduce((s, r) => s + r.distKm, 0);
  return sec / dist;
};
