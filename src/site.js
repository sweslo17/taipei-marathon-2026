// The site map shared by the info page and the 3D page: page ids, labels and the relative URLs
// between them. Pure functions, no DOM. Every URL is relative, because the site is served from a
// sub-path (https://sweslo17.github.io/taipei-marathon-2026/) and from file:// without a server root.
//
// Layout of the deployed folder: index.html (info page) and sim/index.html (3D page).

export const SITE_TITLE = '2026 臺北馬拉松';
export const REPO_URL = 'https://github.com/sweslo17/taipei-marathon-2026';
/** Base for links to files in the repo (research notes, articles). */
export const REPO_BLOB = `${REPO_URL}/blob/main/`;

export const PAGES = {
  info: { id: 'info', label: '配速與策略', path: 'index.html' },
  sim: { id: 'sim', label: '3D 試跑', path: 'sim/index.html' },
};
export const PAGE_IDS = Object.keys(PAGES);

const dirOf = (p) => p.split('/').slice(0, -1);

/** Relative path from the page `from` to the page `to`. Same page: its own file name. */
export function relativePath(from, to) {
  const a = dirOf(PAGES[from].path);
  const b = PAGES[to].path.split('/');
  let common = 0;
  while (common < a.length && common < b.length - 1 && a[common] === b[common]) common += 1;
  return [...Array(a.length - common).fill('..'), ...b.slice(common)].join('/');
}

/**
 * Merge a stored-inputs query string ("t=3:30:00&wrist=180") with extra parameters.
 * An extra parameter that is undefined, null or '' is left out, and an extra overrides the same name in the query.
 */
export function mergeQuery(query = '', extra = {}) {
  const q = new URLSearchParams(String(query).replace(/^\?/, ''));
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined || v === null || v === '') q.delete(k);
    else q.set(k, String(v));
  }
  return q.toString();
}

/**
 * URL of page `to` as seen from page `from`, with the inputs query and extras, and an optional hash.
 * @param {string} from page id
 * @param {string} to page id
 * @param {{ query?: string, extra?: object, hash?: string }} [opts]
 */
export function pageHref(from, to, { query = '', extra = {}, hash = '' } = {}) {
  const qs = mergeQuery(query, extra);
  return `${relativePath(from, to)}${qs ? `?${qs}` : ''}${hash ? `#${hash.replace(/^#/, '')}` : ''}`;
}

/** Link into the 3D page at a distance: sim/index.html?<inputs>&km=<km> (camera view optional). */
export function simHref(from, { query = '', km, view } = {}) {
  const k = Number.isFinite(km) ? Number(km.toFixed(3)) : undefined;
  return pageHref(from, 'sim', { query, extra: { km: k, view } });
}

/** Link to the info page, optionally to one block (hash), carrying the inputs. */
export function infoHref(from, { query = '', hash = '' } = {}) {
  return pageHref(from, 'info', { query, hash });
}
