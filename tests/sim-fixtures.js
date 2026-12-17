// Shared fixtures for the sim-*.test.js files: real data files, the default plan and its fuel plan.
import { readFileSync } from 'node:fs';
import { course, params, weather } from './helpers.js';
import { buildPlan } from '../src/domain/pace-model.js';
import { buildFuelPlan } from '../src/domain/fuel-model.js';
import { createRoute } from '../sim/core/route-model.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));

export const routeGeoJson = load('route.geojson');
export const strategy = load('strategy.json');
export { course, params, weather };

export const makePlan = (targetSec = 12450) => buildPlan({ targetSec }, course, params, weather);
export const plan = makePlan();
export const fuel = buildFuelPlan(plan, course, params);
export const route = createRoute(routeGeoJson);
export const gelKms = new Set(fuel.stations.filter((s) => s.gel).map((s) => s.km));

// v2 data
import { placeLandmarks } from '../sim/core/landmarks.js';
export const landmarkList = load('landmarks.json');
export const cheerData = load('cheer-spots.json');
export const placed = placeLandmarks(landmarkList, route);
export const turnarounds = route.points.filter((p) => p.kind === 'turnaround' || p.kind === 'floodgate');

// The half marathon: its own data files (data/half/), the params of the full marathon with the half overrides on top,
// and the same frozen weather. A fixture set has the same names as the full one above, plus `race` and `tables`.
import { readFileSync as read } from 'node:fs';
import { mergeParams } from '../src/domain/params.js';
import { withFinishArch } from '../sim/core/landmarks.js';
import { PACK_TABLES } from '../sim/core/pack.js';

const loadHalf = (name) => JSON.parse(read(new URL(`../data/half/${name}`, import.meta.url), 'utf8'));

export function halfFixtures(targetSec = 6300) {
  const halfCourse = loadHalf('course.json');
  const halfParams = mergeParams(params, loadHalf('params.json'));
  const halfPlan = buildPlan({ targetSec }, halfCourse, halfParams, weather);
  const halfRoute = createRoute(loadHalf('route.geojson'));
  return {
    race: 'half',
    tables: PACK_TABLES.half,
    course: halfCourse,
    params: halfParams,
    strategy: loadHalf('strategy.json'),
    plan: halfPlan,
    fuel: buildFuelPlan(halfPlan, halfCourse, halfParams),
    route: halfRoute,
    placed: placeLandmarks(withFinishArch(loadHalf('landmarks.json'), halfRoute), halfRoute),
    cheerData: loadHalf('cheer-spots.json'),
    turnarounds: halfRoute.points.filter((p) => p.kind === 'turnaround' || p.kind === 'floodgate'),
  };
}
export const half = halfFixtures();
