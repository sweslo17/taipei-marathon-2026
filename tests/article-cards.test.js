// Social cards: the text line, the art from the course data, the page, and (when Chrome is there) the real layout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { course, params, weather, contingency } from './helpers.js';
import { buildPlan } from '../src/domain/pace-model.js';
import { artData, cardArt, profileMapper, CARD_W, CARD_H } from '../articles/tools/card-art.mjs';
import { cardHtml, raceLine, SERIES_LABEL, SAFE_MARGIN_PX } from '../articles/tools/card-html.mjs';
import { pngSize } from '../articles/tools/png.mjs';
import { CARDS } from '../articles/tools/card-content.mjs';
import { findChrome } from '../scripts/lib/cdp.mjs';

const IMAGES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../articles/images');
const plan = buildPlan({ targetSec: 12600 }, course, params, weather);
const data = artData(course, plan);
const count = (svg, cls) => (svg.match(new RegExp(`class="${cls}"`, 'g')) ?? []).length;
const CARD = { label: SERIES_LABEL, title: '賽道篇', subtitle: '42.195 公里逐段攻略與配速', dateLine: '12/20（日）06:30 起跑', siteLabel: 'sweslo17.github.io/taipei-marathon-2026', art: '<svg class="art"></svg>' };

test('card text: the race line is the date, the weekday and the start time', () => {
  assert.equal(raceLine({ raceDate: '2026-12-20', startClock: '06:30' }), '12/20（日）06:30 起跑');
  assert.equal(raceLine({ raceDate: '2026-12-21', startClock: '06:30' }), '12/21（一）06:30 起跑');
  assert.equal(raceLine({ raceDate: '2027-01-05', startClock: '07:00' }), '1/05（二）07:00 起跑');
  assert.equal(raceLine({ raceDate: course.raceDate, startClock: course.startClock }), '12/20（日）06:30 起跑');
});

test('card art data: three climbs, four section lines, fifteen aid stations with two gel stations, a pace for every km', () => {
  assert.equal(data.climbs.length, 3);
  assert.deepEqual(data.climbs.map((c) => c.fromKm), [13.6, 20.4, 22.6]);
  assert.deepEqual(data.boundaries, [10, 20.4, 26.5, 38.6]);
  assert.equal(data.aidStations.length, 15);
  assert.deepEqual(data.aidStations.filter((a) => a.gel).map((a) => a.km), [20, 30]);
  assert.equal(data.pace.length, plan.km.length);
  assert.equal(data.pace[0].fromKm, 0);
  assert.ok(Math.abs(data.pace.at(-1).toKm - course.distanceKm) < 1e-6);
});

test('card art: the profile maps km across the width and elevation between the two heights', () => {
  const m = profileMapper(data.elevation, data.distanceKm, { yLow: 500, yHigh: 400 });
  assert.equal(m.xAt(0), 0);
  assert.equal(m.xAt(data.distanceKm), CARD_W);
  const ms = data.elevation.map((e) => e.m);
  const lowKm = data.elevation.find((e) => e.m === Math.min(...ms)).km;
  const highKm = data.elevation.find((e) => e.m === Math.max(...ms)).km;
  assert.equal(m.yAt(lowKm), 500);
  assert.equal(m.yAt(highKm), 400);
  assert.ok(m.yAt(22.8) < m.yAt(10), 'the viaduct is higher than the city');
  const part = m.slice(13.6, 14);
  assert.deepEqual([part.length, part[0][0] < part[1][0]], [2, true]);
  assert.ok(m.slice(20, 23).length > 2, 'data points between the ends are kept');
  for (const [x, y] of m.all()) assert.ok(x >= 0 && x <= CARD_W && y >= 400 && y <= 500);
});

test('card art: each article has its own accent, drawn from the data', () => {
  const course1 = cardArt('course', data);
  assert.equal(count(course1, 'climb'), 3);
  assert.equal(count(course1, 'climb-mark'), 3);
  assert.equal(count(course1, 'gel'), 0);
  const fuel = cardArt('fuel', data);
  assert.equal(count(fuel, 'aid'), 13);
  assert.equal(count(fuel, 'gel'), 4, 'two gel stations, a halo and a dot each');
  assert.ok(count(fuel, 'rain') > 20);
  const tool = cardArt('tool', data);
  assert.equal(count(tool, 'pace'), 1);
  assert.equal(count(tool, 'tick'), 43);
  assert.equal(count(tool, 'climb') + count(tool, 'rain'), 0);
  for (const svg of [course1, fuel, tool]) {
    assert.match(svg, /^<svg class="art"/);
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
  }
  assert.notEqual(course1, fuel);
  assert.throws(() => cardArt('nope', data), /Unknown card art/);
});

test('card page: the text is escaped and in the page, the safe margin is at least 60 px, the title is large', () => {
  const html = cardHtml({ ...CARD, title: '賽道 & <篇>' });
  assert.match(html, /<h1>賽道 &amp; &lt;篇&gt;<\/h1>/);
  assert.ok(html.includes(`<p class="label">${SERIES_LABEL}</p>`));
  assert.ok(html.includes('42.195 公里逐段攻略與配速') && html.includes('12/20（日）06:30 起跑') && html.includes('sweslo17.github.io/taipei-marathon-2026'));
  assert.ok(SAFE_MARGIN_PX >= 60);
  assert.ok(Number(/h1 \{[^}]*font-size: (\d+)px/.exec(html)[1]) >= 64);
});

test('card page: without a cover the art is the background, with a cover the cover goes under a scrim', () => {
  const plain = cardHtml(CARD);
  assert.ok(plain.includes('<svg class="art"></svg>') && plain.includes('class="glow"') && !plain.includes('class="scrim"'));
  const covered = cardHtml({ ...CARD, coverUrl: 'file:///x/cover-01.png' });
  assert.ok(covered.includes('url("file:///x/cover-01.png")') && covered.includes('<div class="scrim">') && covered.includes('<div class="cover">'));
  assert.ok(!covered.includes('<svg'), 'the art is left out');
  assert.doesNotMatch(covered, /class="glow"/);
});

test('card files: each card on disk is exactly 1200 x 630, and the @2x file is twice that', () => {
  for (const id of ['01', '02', '03']) {
    const file = path.join(IMAGES, `card-${id}.png`);
    if (!existsSync(file)) continue; // made by node articles/tools/cards.mjs
    assert.deepEqual(pngSize(readFileSync(file)), { width: 1200, height: 630 }, `card-${id}.png`);
    const big = path.join(IMAGES, `card-${id}@2x.png`);
    if (existsSync(big)) assert.deepEqual(pngSize(readFileSync(big)), { width: 2400, height: 1260 }, `card-${id}@2x.png`);
  }
});

const chrome = (() => {
  try {
    return findChrome();
  } catch {
    return null;
  }
})();

test('card layout in Chrome: all text stays inside the safe area, nothing overflows, the PNG has the exact size', { skip: !chrome && 'no Chrome found' }, async () => {
  const { launchBrowser } = await import('../scripts/lib/cdp.mjs');
  const { withPage } = await import('../articles/tools/shoot.mjs');
  const { cdp, close } = await launchBrowser({ chrome });
  try {
    for (const card of CARDS) {
      const html = cardHtml({ ...card, label: SERIES_LABEL, dateLine: '12/20（日）06:30 起跑', siteLabel: 'sweslo17.github.io/taipei-marathon-2026', art: cardArt(card.art, data) });
      const { boxes, png } = await withPage(cdp, html, { width: CARD_W, height: CARD_H, deviceScaleFactor: 1 }, async (page) => ({
        boxes: await page.eval(`[...document.querySelectorAll('.label, h1, .sub, .date, .site')].map((e) => { const r = e.getBoundingClientRect(); return { cls: e.className || e.tagName, left: r.left, right: r.right, top: r.top, bottom: r.bottom, font: parseFloat(getComputedStyle(e).fontSize) }; })`),
        png: await page.screenshot(),
      }));
      assert.deepEqual(pngSize(png), { width: 1200, height: 630 });
      assert.equal(boxes.length, 5);
      for (const b of boxes) {
        assert.ok(b.left >= 60 && b.right <= CARD_W - 60 && b.top >= 60 && b.bottom <= CARD_H - 60, `card ${card.id} ${b.cls}: ${JSON.stringify(b)}`);
      }
      assert.ok(boxes.find((b) => b.cls === 'H1').font >= 64);
    }
  } finally {
    await close();
  }
});
