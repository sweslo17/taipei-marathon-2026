// The site bar shared by both pages: the site title and the two page tabs. Formatting only.
// Every href is relative (see ../site.js). refreshSiteLinks (site-links.js) adds the current inputs to them.
import { esc } from './format.js';
import { SITE_TITLE, PAGES, PAGE_IDS, pageHref } from '../site.js';
import { RACES, RACE_IDS, RACE_PARAM } from '../race.js';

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

/**
 * The race switch (全馬 / 半馬) of a page. Each link opens the same page for that race, with the race named
 * explicitly (?race=full or ?race=half). The link wins over the race saved in the browser, and the page then loads
 * the inputs saved for that race. The race on the page is marked and is not a link.
 */
export function renderRaceSwitch(page, race) {
  const items = RACE_IDS.map((id) => {
    const r = RACES[id];
    const text = `${esc(r.label)}<small>${esc(r.distanceText)}</small>`;
    return id === race
      ? `<span class="race-opt" data-race="${esc(id)}" aria-current="true">${text}</span>`
      : `<a class="race-opt" data-race="${esc(id)}" href="${esc(pageHref(page, page, { query: `${RACE_PARAM}=${id}` }))}">${text}</a>`;
  }).join('');
  return `<nav class="race-switch" aria-label="組別">${items}</nav>`;
}
