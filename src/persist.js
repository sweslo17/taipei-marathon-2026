// Persist the raw input values in the URL query string and in localStorage.
// Every browser call is guarded: file:// pages and private mode can refuse storage or history changes.

const KEY = 'taipei-marathon-2026:inputs:v1';

function safeGet(storage, key) {
  try {
    return storage?.getItem(key) ?? '';
  } catch {
    return '';
  }
}

/**
 * Raw values to start with: defaults, then the URL if it names any input, else localStorage.
 * A shared link therefore never mixes in the sender's or the reader's saved values.
 */
export function loadRaw(schema, { search = '', storage = null } = {}) {
  const fromUrl = schema.fromQuery(search);
  const source = Object.keys(fromUrl).length ? fromUrl : schema.fromQuery(safeGet(storage, KEY));
  return { ...schema.defaults(), ...source };
}

/** Save the non-default values. `view` ('band' or '') is kept in the URL so a reload stays on that view. */
export function saveRaw(schema, raw, { storage = null, history = null, location = null, view = '' } = {}) {
  const query = schema.toQuery(raw);
  try {
    storage?.setItem(KEY, query);
  } catch {
    /* storage unavailable: the URL still carries the state */
  }
  if (!history || !location) return;
  const q = new URLSearchParams(query);
  if (view) q.set('view', view);
  const qs = q.toString();
  try {
    history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
  } catch {
    /* some file:// contexts refuse replaceState */
  }
}
