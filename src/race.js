// The two races of the event: the full marathon and the half marathon. Pure functions, no DOM.
// Both pages read the race from the URL (?race=half) or from the last race the runner chose.
// The full marathon is the default, so every link made before the half existed still opens the full marathon.

export const RACE_PARAM = 'race';
export const DEFAULT_RACE = 'full';

export const RACES = {
  full: { id: 'full', label: '全馬', name: '全程馬拉松', distanceText: '42.195 km' },
  half: { id: 'half', label: '半馬', name: '半程馬拉松', distanceText: '21.0975 km' },
};
export const RACE_IDS = Object.keys(RACES);

export const isRace = (id) => RACE_IDS.includes(id);

/** The race the query names, or null. */
export function raceInQuery(search = '') {
  const id = new URLSearchParams(String(search).replace(/^\?/, '')).get(RACE_PARAM);
  return isRace(id) ? id : null;
}

/**
 * The race to show: the race the URL names, then the last race the runner chose, then the full marathon.
 * A URL with parameters but no race is a full marathon link (full links leave the race out, and every link from
 * before the half marathon has no race). So it opens the full marathon, also for a runner who last chose the half.
 */
export function pickRace({ search = '', storedRace = null } = {}) {
  const named = raceInQuery(search);
  if (named) return named;
  if (new URLSearchParams(String(search).replace(/^\?/, '')).size > 0) return DEFAULT_RACE;
  return isRace(storedRace) ? storedRace : DEFAULT_RACE;
}

/** A query with the race in it. The full marathon is the default, so it is left out: old links stay as they were. */
export function withRace(query = '', race = DEFAULT_RACE) {
  const q = new URLSearchParams(String(query).replace(/^\?/, ''));
  q.delete(RACE_PARAM);
  const rest = q.toString();
  if (race === DEFAULT_RACE || !isRace(race)) return rest;
  return rest ? `${RACE_PARAM}=${race}&${rest}` : `${RACE_PARAM}=${race}`;
}

/** The query without the race parameter (the input schema reads the rest). */
export function withoutRace(query = '') {
  const q = new URLSearchParams(String(query).replace(/^\?/, ''));
  q.delete(RACE_PARAM);
  return q.toString();
}
