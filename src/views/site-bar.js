// The site bar shared by both pages: the site title and the two page tabs. Formatting only.
// Every href is relative (see ../site.js). refreshSiteLinks (site-links.js) adds the current inputs to them.
import { esc } from './format.js';
import { SITE_TITLE, PAGES, PAGE_IDS, pageHref } from '../site.js';

/** The site title. On the info page (the home page) it is plain text, on the other pages it links home. */
export function renderSiteTitle(current, { query = '' } = {}) {
  if (current === 'info') return `<span class="site-title">${esc(SITE_TITLE)}</span>`;
  return `<a class="site-title" href="${esc(pageHref(current, 'info', { query }))}" data-site-tab="info">${esc(SITE_TITLE)}</a>`;
}

/** The two tabs. The tab of the page being shown is marked and is not a link: a tap on it must not reload the page. */
export function renderSiteTabs(current, { query = '' } = {}) {
  const tabs = PAGE_IDS.map((id) =>
    id === current
      ? `<span data-site-tab="${esc(id)}" aria-current="page">${esc(PAGES[id].label)}</span>`
      : `<a href="${esc(pageHref(current, id, { query }))}" data-site-tab="${esc(id)}">${esc(PAGES[id].label)}</a>`
  ).join('');
  return `<nav class="site-tabs" aria-label="網站頁面">${tabs}</nav>`;
}

/** The bar of the info page: the title and the tabs. */
export function renderSiteBar(current, { query = '' } = {}) {
  return `<div class="sitebar"><div class="sitebar-in">${renderSiteTitle(current, { query })}${renderSiteTabs(current, { query })}</div></div>`;
}
