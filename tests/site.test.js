import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relativePath, mergeQuery, pageHref, simHref, infoHref, PAGES, PAGE_IDS, REPO_BLOB } from '../src/site.js';

test('relative paths between the two pages never start with a slash', () => {
  assert.equal(relativePath('info', 'sim'), 'sim/index.html');
  assert.equal(relativePath('sim', 'info'), '../index.html');
  assert.equal(relativePath('info', 'info'), 'index.html');
  assert.equal(relativePath('sim', 'sim'), 'index.html');
  for (const a of PAGE_IDS) for (const b of PAGE_IDS) assert.ok(!relativePath(a, b).startsWith('/'), `${a}->${b}`);
  assert.deepEqual(PAGE_IDS, ['info', 'sim']);
  assert.ok(PAGES.info.label && PAGES.sim.label);
});

test('mergeQuery: extras override, empty extras are dropped, the leading ? is accepted', () => {
  assert.equal(mergeQuery('', {}), '');
  assert.equal(mergeQuery('t=3:30:00', { km: 12 }), 't=3%3A30%3A00&km=12');
  assert.equal(mergeQuery('?t=3:30:00&km=5', { km: 12 }), 't=3%3A30%3A00&km=12');
  assert.equal(mergeQuery('t=3:30:00&km=5', { km: undefined, view: '' }), 't=3%3A30%3A00');
  assert.equal(mergeQuery('', { km: 0 }), 'km=0', 'zero is a real value');
});

test('pageHref and its shortcuts carry the inputs and the extras', () => {
  assert.equal(pageHref('info', 'sim'), 'sim/index.html');
  assert.equal(pageHref('sim', 'info', { query: 't=3:30:00', hash: 'inputs' }), '../index.html?t=3%3A30%3A00#inputs');
  assert.equal(simHref('info', { query: 'wrist=180', km: 20.4 }), 'sim/index.html?wrist=180&km=20.4');
  assert.equal(simHref('info', { km: 21.0975 }), 'sim/index.html?km=21.098', 'distances are rounded to the metre');
  assert.equal(simHref('info', { km: 0 }), 'sim/index.html?km=0');
  assert.equal(simHref('info', { km: NaN }), 'sim/index.html');
  assert.equal(simHref('info', { km: 5, view: 'overview' }), 'sim/index.html?km=5&view=overview');
  assert.equal(infoHref('sim', { hash: '#inputs' }), '../index.html#inputs');
  assert.equal(infoHref('sim', { query: 't=4:00:00' }), '../index.html?t=4%3A00%3A00');
});

test('repo links point at the main branch of the repository', () => {
  assert.equal(REPO_BLOB, 'https://github.com/sweslo17/taipei-marathon-2026/blob/main/');
});

// ---- shared views ----
import { renderSiteBar, renderSiteTabs, renderSiteTitle } from '../src/views/site-bar.js';
import { simLinkHtml, refreshSiteLinks } from '../src/views/site-links.js';
import { renderFooter, renderFooterParagraphs } from '../src/views/footer.js';

test('site bar: the title and two tabs, the current tab is marked and is not a link, all hrefs relative', () => {
  const info = renderSiteBar('info');
  assert.match(info, /<span class="site-title">2026 臺北馬拉松<\/span>/);
  assert.match(info, /<span data-site-tab="info" aria-current="page">配速與策略<\/span>/);
  assert.match(info, /<a href="sim\/index\.html" data-site-tab="sim">3D 試跑<\/a>/);
  const sim = renderSiteTabs('sim', { query: 't=3:30:00' });
  assert.match(sim, /<a href="\.\.\/index\.html\?t=3%3A30%3A00" data-site-tab="info">配速與策略<\/a>/);
  assert.match(sim, /<span data-site-tab="sim" aria-current="page">3D 試跑<\/span>/);
  assert.match(renderSiteTitle('sim', { query: 'wrist=180' }), /<a class="site-title" href="\.\.\/index\.html\?wrist=180" data-site-tab="info">2026 臺北馬拉松<\/a>/);
  assert.doesNotMatch(info + sim, /href="\//);
});

test('simLinkHtml: a deep link with its km in a data attribute', () => {
  assert.match(simLinkHtml({ km: 20.4, label: '3D' }), /^<a class="sim-link" href="sim\/index\.html\?km=20\.4" data-sim-km="20\.4">3D<\/a>$/);
  assert.match(simLinkHtml({ label: '開始 3D 試跑', className: 'btn' }), /href="sim\/index\.html" data-sim-km="">開始/);
  assert.match(simLinkHtml({ km: 5, view: 'overview', label: 'x', title: 't"q' }), /data-sim-view="overview" title="t&quot;q"/);
});

test('refreshSiteLinks rewrites tabs, deep links and info links so they carry the inputs', () => {
  const mk = (data) => {
    const attrs = {};
    return { dataset: data, setAttribute: (k, v) => { attrs[k] = v; }, attrs };
  };
  const tab = mk({ siteTab: 'sim' });
  const deep = mk({ simKm: '21.0975' });
  const top = mk({ simKm: '' });
  const back = mk({ infoHash: 'inputs' });
  const lists = { 'a[data-site-tab]': [tab], 'a[data-sim-km]': [deep, top], 'a[data-info-hash]': [back] };
  const root = { querySelectorAll: (sel) => lists[sel] ?? [] };
  refreshSiteLinks(root, 'info', 't=3:30:00');
  assert.equal(tab.attrs.href, 'sim/index.html?t=3%3A30%3A00');
  assert.equal(deep.attrs.href, 'sim/index.html?t=3%3A30%3A00&km=21.098');
  assert.equal(top.attrs.href, 'sim/index.html?t=3%3A30%3A00');
  refreshSiteLinks(root, 'sim', 'wrist=180');
  assert.equal(back.attrs.href, '../index.html?wrist=180#inputs');
  assert.equal(tab.attrs.href, 'index.html?wrist=180');
});

test('footer: not affiliated, credits, course source, aid station caveat, disclaimer, repo link', () => {
  const html = renderFooter();
  for (const s of ['與賽事主辦單位沒有關係', 'OpenStreetMap contributors', 'OpenFreeMap', 'MapLibre', '2021 年一份公開的跑者 GPS 軌跡', '2026 供應表', '現場實際擺設可能不同', '一般運動科學資訊，不是個人醫療建議', 'https://github.com/sweslo17/taipei-marathon-2026']) {
    assert.ok(html.includes(s), s);
  }
  assert.match(html, /^<footer class="foot site-foot" id="about">/);
  assert.equal(renderFooterParagraphs().includes('<footer'), false);
  assert.doesNotMatch(html, /href="\.\.?\//, 'no repo-relative links');
});

// ---- the site bar inside the 3D page's HUD (sim/site-ui.js) ----
import { renderHudSite, renderHudPill } from '../sim/site-ui.js';

test('HUD site row: title, tabs (the current one is not a link), the target linked to the inputs block, an about fold-out', () => {
  const html = renderHudSite({ targetSec: 12450, query: 't=3%3A27%3A30&wrist=180' }, 'top');
  assert.match(html, /^<div class="hud-site hud-site-top">/);
  assert.match(html, /<a class="site-title" href="\.\.\/index\.html\?t=3%3A27%3A30&amp;wrist=180"/);
  assert.match(html, /<span data-site-tab="sim" aria-current="page">3D 試跑<\/span>/);
  assert.match(html, /<a class="hud-target" href="\.\.\/index\.html\?t=3%3A27%3A30&amp;wrist=180#inputs" data-info-hash="inputs"[^>]*>目標 <b>3:27:30<\/b> <span aria-hidden="true">✎<\/span><\/a>/);
  assert.match(html, /<details class="hud-about"><summary>關於<\/summary>/);
  assert.ok(html.includes('與賽事主辦單位沒有關係') && html.includes('不是個人醫療建議'));
  const body = renderHudSite({ targetSec: 11400, query: '' }, 'body');
  assert.match(body, /^<div class="hud-site hud-site-body">/);
  assert.ok(body.includes('href="../index.html#inputs"') && body.includes('目標 <b>3:10:00</b>'));
  assert.doesNotMatch(html, /(?:href|src)="\//);
});

test('HUD pill: a link to the info page with the inputs; without inputs a plain link', () => {
  assert.equal(renderHudPill({ query: 't=4%3A00%3A00' }), '<a class="hud-pill" href="../index.html?t=4%3A00%3A00" data-site-tab="info">配速策略</a>');
  assert.equal(renderHudPill({ query: '' }), '<a class="hud-pill" href="../index.html" data-site-tab="info">配速策略</a>');
});
