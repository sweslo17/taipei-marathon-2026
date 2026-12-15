// Links between the info page and the 3D page, and the sources block: what the page blocks render.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { course, params, weather, contingency } from './helpers.js';
import { buildPlan } from '../src/domain/pace-model.js';
import { buildFuelPlan } from '../src/domain/fuel-model.js';
import { render as renderSummary } from '../src/views/page/summary.js';
import { render as renderSections } from '../src/views/page/sections.js';
import { render as renderFueling } from '../src/views/page/fueling.js';
import { render as renderSources } from '../src/views/page/sources.js';
import { renderShell } from '../src/views/page/nav.js';
import { blocks } from '../src/views/page/index.js';

const strategy = JSON.parse(readFileSync(new URL('../data/strategy.json', import.meta.url), 'utf8'));
const data = { course, params, weather, contingency, strategy };
const plan = buildPlan({ targetSec: 12450 }, course, params, weather);
const fuel = buildFuelPlan(plan, course, params);
const deepLinks = (html) => [...html.matchAll(/<a [^>]*data-sim-km="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m) => ({ km: m[1], label: m[2], html: m[0] }));

test('summary: one prominent start button that opens the 3D page', () => {
  const links = deepLinks(renderSummary(plan, fuel, data));
  assert.equal(links.length, 1);
  assert.equal(links[0].label, '開始 3D 試跑');
  assert.match(links[0].html, /class="btn btn-accent btn-large"/);
  assert.match(links[0].html, /href="sim\/index\.html"/);
  assert.equal(links[0].km, '');
});

test('sections: each of the five cards links to its first km, each bottleneck has a small 3D link', () => {
  const html = renderSections(plan, fuel, data);
  const links = deepLinks(html);
  const cards = links.filter((l) => l.label === '在 3D 中看這一段');
  assert.equal(cards.length, plan.sections.length);
  assert.equal(plan.sections.length, 5);
  assert.deepEqual(cards.map((l) => Number(l.km)), plan.sections.map((s) => s.fromKm));
  const small = links.filter((l) => l.label === '3D');
  assert.equal(small.length, (course.bottlenecks ?? []).length);
  assert.deepEqual(small.map((l) => Number(l.km)).sort((a, b) => a - b), course.bottlenecks.map((b) => b.fromKm).sort((a, b) => a - b));
  for (const l of links) assert.match(l.html, /href="sim\/index\.html(\?km=[\d.]+)?"/);
});

test('fueling: every aid station row has a 3D link at its km', () => {
  const links = deepLinks(renderFueling(plan, fuel, data));
  assert.equal(links.length, fuel.stations.length);
  assert.deepEqual(links.map((l) => Number(l.km)), fuel.stations.map((s) => s.km));
});

test('sources: research notes 01-07 and the three articles link to the repository on GitHub, none to a parent folder', () => {
  const html = renderSources(plan, fuel, data);
  const base = 'https://github.com/sweslo17/taipei-marathon-2026/blob/main/';
  for (const f of ['research/01-pacing-science.md', 'research/06-tech-feasibility.md', 'research/07-wristband-layouts.md', 'articles/01-course-and-pacing.md', 'articles/02-fueling-and-contingency.md', 'articles/03-the-tool.md']) {
    assert.ok(html.includes(`href="${base}${f}"`), f);
  }
  assert.match(html, /<h3>延伸閱讀<\/h3>/);
  assert.doesNotMatch(html, /href="\.\.\//);
  assert.equal((html.match(/href="https:\/\/github\.com[^"]*research\//g) ?? []).length, 7);
});

test('page shell: the site bar is first, the footer carries the credits, no link starts with a slash', () => {
  const shell = renderShell(blocks, course);
  assert.ok(shell.trimStart().startsWith('<div class="sitebar">'));
  assert.match(shell, /href="sim\/index\.html" data-site-tab="sim">3D 試跑</);
  assert.match(shell, /<footer class="foot site-foot" id="about">/);
  assert.match(shell, /OpenStreetMap contributors/);
  assert.doesNotMatch(shell, /(?:href|src)="\//);
});
