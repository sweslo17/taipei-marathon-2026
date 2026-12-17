// The site bar of the 3D page, built into the HUD so that the 3D view keeps its room.
//   wide screen: a row at the top of the HUD panel: title, the two tabs, the target, an "about" fold-out, and under them the
//                race switch (全馬 / 半馬; it comes after the tabs in the markup, the style moves it down a row).
//   phone: a small link to the other tab in the HUD bar, and the same row, race switch included, in the sheet of the "更多" button (see main.js).
// The markup comes from the shared site modules (../src/views, ../src/site.js), the same ones the info page uses.
// Not built in record mode. renderHudSite and renderHudPill are pure; mountSiteUi touches the DOM.
import { esc, time } from '../src/views/format.js';
import { renderSiteTitle, renderSiteTabs, renderRaceSwitch } from '../src/views/site-bar.js';
import { renderFooterParagraphs } from '../src/views/footer.js';
import { infoHref } from '../src/site.js';

/**
 * The row. `place` is 'top' (first child of the HUD, wide screens) or 'body' (the sheet of the controls, phones).
 * @param {{ targetSec: number, query: string, race: string }} ctx the target time of the plan, the race and the inputs as a
 *   query string (the race is in it, except for the full marathon). The links to the info page carry the query.
 * @param {'top'|'body'} place
 */
export function renderHudSite({ targetSec, query, race }, place) {
  const target = `<a class="hud-target" href="${esc(infoHref('sim', { query, hash: 'inputs' }))}" data-info-hash="inputs" title="回到「輸入」修改目標時間">目標 <b>${esc(time(targetSec))}</b> <span aria-hidden="true">✎</span></a>`;
  const about = `<details class="hud-about"><summary>關於</summary><div class="hud-about-body">${renderFooterParagraphs()}</div></details>`;
  return `<div class="hud-site hud-site-${esc(place)}">${renderSiteTitle('sim', { query })}${renderSiteTabs('sim', { query })}${renderRaceSwitch('sim', race)}${target}${about}</div>`;
}

/** The link to the info page in the slim bar of a phone. */
export function renderHudPill({ query }) {
  return `<a class="hud-pill" href="${esc(infoHref('sim', { query }))}" data-site-tab="info">配速策略</a>`;
}

/** Add the site bar to the HUD element (the markup is in index.html) and the phone row to the controls sheet. */
export function mountSiteUi(hudEl, ctx, sheetEl) {
  const bar = hudEl.querySelector('[data-hud="bar"]');
  hudEl.insertAdjacentHTML('afterbegin', renderHudSite(ctx, 'top'));
  sheetEl.insertAdjacentHTML('beforeend', renderHudSite(ctx, 'body'));
  bar.insertAdjacentHTML('beforeend', renderHudPill(ctx));
}
