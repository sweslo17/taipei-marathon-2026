// Course events that earn a short on-screen callout when the runner passes them. Pure functions.

// Lower number = shown first when several events sit at the same km.
import { calloutOf } from './aid-signs.js';

const PRIORITY = { turnaround: 0, gate: 1, aid: 1.5, bottleneck: 2, climb: 3, descent: 4, section: 5 };

const CLIMB_MIN_PCT = 2;

/**
 * Events from course.json (bottlenecks, grades, sections), the route's turnaround / flood gate points and the aid stations.
 * @param {Array} [stationSpecs] aid-signs.js specs: each station earns a callout with its contents
 * @returns {Array<{ km: number, kind: string, title: string, text: string }>} sorted by km
 */
export function buildEvents(course, route, stationSpecs = []) {
  const events = [];
  for (const p of route.points) {
    if (p.kind === 'turnaround') events.push({ km: p.km, kind: 'turnaround', title: '折返點', text: p.name });
    if (p.kind === 'floodgate') events.push({ km: p.km, kind: 'gate', title: '水門', text: p.name });
  }
  for (const spec of stationSpecs) events.push({ km: spec.km, kind: 'aid', ...calloutOf(spec) });
  for (const b of course.bottlenecks) events.push({ km: b.fromKm, kind: 'bottleneck', title: '留意', text: b.issue });
  for (const g of course.grades) {
    if (g.gradePct >= CLIMB_MIN_PCT) events.push({ km: g.fromKm, kind: 'climb', title: '上坡開始', text: `${g.name}，坡度約 ${g.gradePct}%` });
    else if (g.gradePct <= -CLIMB_MIN_PCT) events.push({ km: g.fromKm, kind: 'descent', title: '下坡開始', text: `${g.name}，坡度約 ${g.gradePct}%` });
  }
  for (const s of course.sections.slice(1)) events.push({ km: s.fromKm, kind: 'section', title: '進入新路段', text: s.name });
  return events.sort((a, b) => a.km - b.km || PRIORITY[a.kind] - PRIORITY[b.kind]);
}

/**
 * Events to show at km: those the runner reached within the last windowKm (and those up to leadKm ahead).
 * Newest first, at most `limit`.
 */
export function activeEvents(events, km, { windowKm = 0.3, leadKm = 0.02, limit = 2 } = {}) {
  return events
    .filter((e) => e.km <= km + leadKm && e.km > km - windowKm)
    .sort((a, b) => b.km - a.km || PRIORITY[a.kind] - PRIORITY[b.kind])
    .slice(0, limit);
}
