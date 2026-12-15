// Look-ups along the course: the next aid station. Pure functions.

const NEXT_EPS_KM = 0.005; // a station less than 5 m ahead counts as "here", not "next"

/**
 * The next aid station ahead of km, from fuel.stations ({ km, place, gel, drink, clockTime, ... }).
 * @returns {{ station: object, distKm: number, gel: boolean } | null} null after the last station
 */
export function nextAidStation(stations, km) {
  let best = null;
  for (const s of stations) {
    if (s.km > km + NEXT_EPS_KM && (best === null || s.km < best.km)) best = s;
  }
  return best ? { station: best, distKm: best.km - km, gel: Boolean(best.gel) } : null;
}

/** The nearest gel station ahead (or null), for a "next gel" hint. */
export function nextGelStation(stations, km) {
  return nextAidStation(stations.filter((s) => s.gel), km);
}
