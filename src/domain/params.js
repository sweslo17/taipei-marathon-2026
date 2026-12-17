// Race parameters: the shared parameters (data/params.json) with the overrides of one race on top. Pure.

/**
 * Two-level merge: each group of the overlay (pacing, fueling, ...) replaces whole parameters in that group.
 * A parameter is an object with a value, a source and a confidence, so it is replaced as one piece:
 * the source of an overridden value never stays behind with a new value.
 * Keys of the overlay that start with "_" (notes for people) are left out.
 */
export function mergeParams(base, overlay = {}) {
  const out = { ...base };
  for (const [group, params] of Object.entries(overlay)) {
    if (group.startsWith('_')) continue;
    if (params === null || typeof params !== 'object' || Array.isArray(params)) {
      out[group] = params;
      continue;
    }
    const merged = { ...(base[group] ?? {}) };
    for (const [key, param] of Object.entries(params)) if (!key.startsWith('_')) merged[key] = param;
    out[group] = merged;
  }
  return out;
}
