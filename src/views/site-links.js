// Cross-page links. A link into the other page carries the current inputs as a query string, so the other page
// shows the same plan even when localStorage is unavailable. Browser DOM only: the URLs come from ../site.js.
import { esc } from './format.js';
import { pageHref, simHref, infoHref } from '../site.js';

/**
 * A link into the 3D page at a distance. The inputs are added later by refreshSiteLinks.
 * @param {{ km?: number, view?: string, label: string, className?: string, title?: string }} o
 */
export function simLinkHtml({ km, view, label, className = 'sim-link', title = '' }) {
  const attrs = [`class="${esc(className)}"`, `href="${esc(simHref('info', { km, view }))}"`];
  if (Number.isFinite(km)) attrs.push(`data-sim-km="${esc(String(km))}"`);
  else attrs.push('data-sim-km=""');
  if (view) attrs.push(`data-sim-view="${esc(view)}"`);
  if (title) attrs.push(`title="${esc(title)}"`);
  return `<a ${attrs.join(' ')}>${esc(label)}</a>`;
}

/**
 * Rewrite every cross-page link inside `root` so it carries `query` (the stored inputs, as a query string).
 *   a[data-site-tab="info|sim"]       the tabs
 *   a[data-sim-km]                    a deep link into the 3D page (data-sim-view: camera view, optional)
 *   a[data-info-hash]                 a link to a block of the info page (value: the block id, '' for the top)
 * @param {ParentNode} root
 * @param {'info'|'sim'} current the page that holds the links
 * @param {string} query
 */
export function refreshSiteLinks(root, current, query) {
  for (const a of root.querySelectorAll('a[data-site-tab]')) a.setAttribute('href', pageHref(current, a.dataset.siteTab, { query }));
  for (const a of root.querySelectorAll('a[data-sim-km]')) {
    const km = a.dataset.simKm === '' ? undefined : Number(a.dataset.simKm);
    a.setAttribute('href', simHref(current, { query, km, view: a.dataset.simView }));
  }
  for (const a of root.querySelectorAll('a[data-info-hash]')) a.setAttribute('href', infoHref(current, { query, hash: a.dataset.infoHash }));
}
