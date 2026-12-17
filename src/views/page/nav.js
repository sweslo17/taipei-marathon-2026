// Sticky in-page navigation and the page shell.
import { esc } from '../format.js';
import { renderSiteBar, renderRaceSwitch } from '../site-bar.js';
import { renderFooter } from '../footer.js';
import { SITE_TITLE } from '../../site.js';
import { RACES, DEFAULT_RACE } from '../../race.js';

/** The document title: the site, the race and what the page is. */
export const pageTitle = (race = DEFAULT_RACE) => `${SITE_TITLE} ${RACES[race]?.label ?? RACES[DEFAULT_RACE].label}配速策略`;

/**
 * Page header + sticky nav + empty block containers. blocks come from page/index.js.
 * The header names the race and its start time and holds the race switch, so a first visit shows at once which plan this is.
 */
export function renderShell(blocks, course, { race = DEFAULT_RACE } = {}) {
  const links = blocks.map((b) => `<a href="#${esc(b.id)}" data-nav="${esc(b.id)}">${esc(b.nav)}</a>`).join('');
  const sections = blocks
    .map(
      (b) => `<section class="block" id="${esc(b.id)}" aria-labelledby="h-${esc(b.id)}">
  <h2 id="h-${esc(b.id)}">${esc(b.title)}</h2>
  <div class="block-static" data-static="${esc(b.id)}"></div>
  <div class="block-body" data-block="${esc(b.id)}"></div>
</section>`
    )
    .join('');
  return `${renderSiteBar('info')}
<header class="masthead">
  <p class="eyebrow num">${esc(course.raceDate)}　<b class="eyebrow-race">${esc(RACES[race]?.label ?? '')}</b>　${esc(course.startClock)} 起跑</p>
  <h1>${esc(course.name)}<span class="h1-sub">配速策略</span></h1>
  ${renderRaceSwitch('info', race)}
</header>
<nav class="topnav" aria-label="頁面區塊">
  <div class="nav-links">${links}</div>
  <button type="button" class="btn btn-accent" data-action="open-band">列印手環</button>
</nav>
<main class="page">${sections}</main>
${renderFooter({ extra: '<p class="muted small">所有數字來自 data/ 裡的資料和 src/domain/ 的模型。頁面載入後不會向其他網站要資料。</p>' })}`;
}

/** Highlight the nav link of the block nearest the top. Safe to call once after the shell exists. */
export function bindNav(root) {
  const links = new Map([...root.querySelectorAll('[data-nav]')].map((a) => [a.dataset.nav, a]));
  const blocks = [...root.querySelectorAll('section.block')];
  const nav = root.querySelector('.topnav');
  // Jump in script: a smooth anchor scroll is cancelled when another element scrolls into view on the way.
  root.addEventListener('click', (ev) => {
    const link = ev.target.closest?.('[data-nav]');
    const target = link && blocks.find((blk) => blk.id === link.dataset.nav);
    if (!target) return;
    ev.preventDefault();
    const offset = (nav?.getBoundingClientRect().height ?? 0) + 8;
    const top = target.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
  });
  if (!('IntersectionObserver' in window) || !links.size) return;
  const visible = new Set();
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) (e.isIntersecting ? visible.add(e.target.id) : visible.delete(e.target.id));
      const current = blocks.find((b) => visible.has(b.id));
      for (const [id, a] of links) {
        if (current && id === current.id) {
          a.setAttribute('aria-current', 'true');
          centerLink(a);
        } else a.removeAttribute('aria-current');
      }
    },
    { rootMargin: '-56px 0px -60% 0px' }
  );
  blocks.forEach((b) => io.observe(b));
}

/** Keep the current link visible by scrolling only the link strip, never the page. */
function centerLink(a) {
  const strip = a.parentElement;
  if (!strip?.scrollTo) return;
  const left = a.offsetLeft - strip.offsetLeft - (strip.clientWidth - a.offsetWidth) / 2;
  strip.scrollTo({ left: Math.max(0, left), behavior: 'instant' });
}
