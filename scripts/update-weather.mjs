#!/usr/bin/env node
// Refresh the race-day forecast in data/weather.json from open-meteo (best_match model). No dependencies.
//   node scripts/update-weather.mjs [--file data/weather.json] [--dry-run]
// It rewrites only "hourly" (05:00 to 11:00 of race day) and "fetched_at". The other sections of the file (model
// comparison, ensemble, CWA, climate, past races) are research notes: update them by hand (research/04-weather.md, part D).
// open-meteo serves forecasts up to 16 days ahead: before that it answers with an error and the file stays as it is.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createArgs } from './lib/args.mjs';
import { buildUrl, toRows, taipeiStamp, updateWeatherText } from './lib/weather-update.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function main() {
  const args = createArgs();
  const file = path.resolve(ROOT, args.get('file', 'data/weather.json'));
  const dryRun = args.flag('dry-run');
  const text = readFileSync(file, 'utf8');
  const { race_date: date, timezone } = JSON.parse(text);

  const url = buildUrl(date, timezone);
  console.log(`GET ${url}`);
  const res = await fetch(url);
  const api = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`open-meteo answered HTTP ${res.status}${api?.reason ? `: ${api.reason}` : ''}`);

  const rows = toRows(api, date);
  for (const r of rows) console.log(`  ${r.time}  ${r.temp_c} C  rh ${r.rh}%  wind ${r.wind_kmh} km/h from ${r.wind_dir_deg} (${r.wind_dir_compass})  gust ${r.gust_kmh}  rain ${r.precip_mm} mm, ${r.precip_prob ?? '-'}%`);
  if (dryRun) return console.log('dry run: nothing written');
  writeFileSync(file, updateWeatherText(text, rows, taipeiStamp()));
  console.log(`updated ${path.relative(process.cwd(), file)}`);
}

main().catch((e) => {
  console.error(`update-weather failed: ${e.message}`);
  process.exit(1);
});
