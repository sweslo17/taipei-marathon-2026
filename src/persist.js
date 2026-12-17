// Persist the raw input values in the URL query string and in localStorage, one set for each race.
// Every browser call is guarded: file:// pages and private mode can refuse storage or history changes.
import { DEFAULT_RACE, isRace, withRace, withoutRace } from './race.js';

const PREFIX = 'taipei-marathon-2026';
const RACE_KEY = `${PREFIX}:race:v1`;

/** The storage key of one race. The full marathon keeps the key it had before the half existed. */
export const storageKey = (race = DEFAULT_RACE) => (race === DEFAULT_RACE ? `${PREFIX}:inputs:v1` : `${PREFIX}:inputs:${race}:v1`);

function safeGet(storage, key) {
  try {
    return storage?.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function safeSet(storage, key, value) {
  try {
    storage?.setItem(key, value);
  } catch {
    /* storage unavailable: the URL still carries the state */
  }
}

/** The race the runner chose last time, or null. */
export function loadRace(storage) {
  const id = safeGet(storage, RACE_KEY);
  return isRace(id) ? id : null;
}

/**
 * Raw values to start with: defaults, then the URL if it names any input, else the saved values of this race.
 * A shared link therefore never mixes in the sender's or the reader's saved values.
 */
export function loadRaw(schema, { search = '', storage = null, race = DEFAULT_RACE } = {}) {
  const fromUrl = schema.fromQuery(withoutRace(search));
  const source = Object.keys(fromUrl).length ? fromUrl : schema.fromQuery(safeGet(storage, storageKey(race)));
  return { ...schema.defaults(), ...source };
}

/**
 * Save the non-default values of one race and remember the race. The URL gets the race (when it is not the full
 * marathon) and the inputs. `view` ('band' or '') is kept in the URL so a reload stays on that view.
 */
export function saveRaw(schema, raw, { storage = null, history = null, location = null, view = '', race = DEFAULT_RACE } = {}) {
  const query = schema.toQuery(raw);
  safeSet(storage, storageKey(race), query);
  safeSet(storage, RACE_KEY, race);
  if (!history || !location) return;
  const q = new URLSearchParams(withRace(query, race));
  if (view) q.set('view', view);
  const qs = q.toString();
  try {
    history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
  } catch {
    /* some file:// contexts refuse replaceState */
  }
}
