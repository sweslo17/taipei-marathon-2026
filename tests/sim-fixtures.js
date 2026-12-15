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
