// The wristband view: style cards, the printable sheet, the shared SVG renderer and the print CSS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { course, params, weather } from './helpers.js';
import { createInputSchema } from '../src/domain/input-schema.js';
import { render, renderToolbar, renderSheet, buildLayouts, pickStyles, updatePreviews, readStyleControls, writeStyleControls } from '../src/views/wristband/wristband.js';
import { renderBandSvg, totalLengthMm } from '../src/views/wristband/render.js';
import { makeLayout, text } from '../src/views/wristband/layout.js';
import { STYLES, STYLE_IDS } from '../src/views/wristband/styles/index.js';
import { TAB_MM } from '../src/views/wristband/geometry.js';
import { makeCtx } from './wristband-helpers.js';

const schema = createInputSchema(params, weather, { bandStyles: STYLE_IDS });
const raw = (over = {}) => ({ ...schema.defaults(), ...over });
const data = { course, params, weather, contingency: {}, strategy: {} };
const css = readFileSync(new URL('../src/views/wristband/wristband.css', import.meta.url), 'utf8');
const stylesDir = new URL('../src/views/wristband/styles/', import.meta.url);

const sheet = (view = {}, targetSec = 12450) => {
  const { plan, fuel } = makeCtx(targetSec);
  return render(plan, fuel, data, { wristMm: 170, ...view });
};
const figures = (html) => [...html.matchAll(/<figure class="band-fig" data-style="([^"]+)">/g)].map((m) => m[1]);

test('toolbar: one radio card per style, the chosen one checked, with name, who it suits, sizes and a preview slot', () => {
  const html = renderToolbar(schema, raw({ bandStyle: 'terrain' }));
  for (const s of STYLES) {
    assert.match(html, new RegExp(`<input type="radio" name="bandStyle" value="${s.id}"( checked)?>`));
    assert.ok(html.includes(s.name) && html.includes(s.bestFor) && html.includes(s.description), s.id);
    assert.ok(html.includes(`data-preview="${s.id}"`) && html.includes(`data-now="${s.id}"`), `${s.id} preview slots`);
    assert.ok(html.includes(`時間字 ${s.declared.minTimePt} pt 以上，最小字 ${s.declared.minPt} pt 以上`), `${s.id} states its smallest type`);
    assert.equal(html.includes(`寬 ${s.widthMm} mm（寬版）`), s.widthMm > 28, `${s.id} wide label`);
  }
  assert.equal([...html.matchAll(/type="radio"[^>]*checked/g)].length, 1);
  assert.match(html, /value="terrain" checked/);
});

test('toolbar: second-style select ("一頁印兩種"), the wrist field, both buttons and the print hint', () => {
  const html = renderToolbar(schema, raw({ bandStyle2: 'every-km' }));
  assert.match(html, /<select id="band-bandStyle2" name="bandStyle2"/);
  assert.match(html, /<option value="every-km" selected>/);
  assert.match(html, /一頁印兩種/);
  assert.match(html, /name="wristMm"/);
  assert.match(html, /data-action="print-band"/);
  assert.match(html, /data-action="close-band"/);
  assert.match(html, /<p class="band-hint">在 claude\.ai 內嵌頁面無法列印時，請改用網站版本或本機檔案<\/p>/);
  assert.match(html, /data-field="bandStyle"[\s\S]*field-error[\s\S]*data-field="bandStyle2"/, 'inline error slots for both style fields');
  assert.doesNotMatch(html, /NaN|undefined/);
});

test('sheet: the same style twice by default, two different styles when a second one is chosen', () => {
  assert.deepEqual(figures(sheet()), ['key-points', 'key-points']);
  assert.deepEqual(figures(sheet({ bandStyle: 'terrain' })), ['terrain', 'terrain']);
  assert.deepEqual(figures(sheet({ bandStyle: 'terrain', bandStyle2: 'stretches' })), ['terrain', 'stretches']);
  assert.deepEqual(figures(sheet({ bandStyle: 'nope', bandStyle2: 'nope2' })), ['key-points', 'key-points'], 'unknown ids fall back');
  assert.deepEqual(pickStyles({ bandStyle: 'minimal' }).map((s) => s.id), ['minimal', 'minimal']);
});

test('sheet: every strip is its style width by wrist-minus-6 plus 25 mm long, with a dashed overlap line and the glue text', () => {
  for (const wristMm of [140, 170, 220]) {
    for (const s of STYLES) {
      const html = sheet({ wristMm, bandStyle: s.id });
      const svgs = [...html.matchAll(/<svg class="band-svg"[^>]*width="([\d.]+)mm" height="([\d.]+)mm"/g)];
      assert.equal(svgs.length, 2, `${s.id} two strips`);
      for (const [, w, h] of svgs) {
        assert.equal(Number(w), s.widthMm);
        assert.ok(Math.abs(Number(h) - (wristMm - 6 + TAB_MM)) < 1e-6, `${s.id} wrist ${wristMm}: height ${h}`);
      }
      assert.equal([...html.matchAll(/data-part="tab-line"/g)].length, 2);
      assert.equal([...html.matchAll(/stroke-dasharray/g)].length, 2);
      assert.equal([...html.matchAll(/重疊黏貼處/g)].length, 2);
    }
  }
});

test('sheet: 100 mm calibration line, size summary, legends per style, delay note, no NaN', () => {
  const html = sheet({ bandStyle: 'terrain', bandStyle2: 'every-km', wristMm: 150 });
  assert.match(html, /class="calib-line"/);
  assert.match(html, /此線應為 100 mm/);
  assert.match(html, /手腕圍 150 mm：內容長 144 mm（手腕圍減 6 mm），加 25 mm 黏貼處，全長 169 mm/);
  assert.match(html, /地形圖版 28 mm、每公里完整版 40 mm（寬版）/);
  for (const id of ['terrain', 'every-km']) assert.ok(html.includes(STYLES.find((s) => s.id === id).legend));
  assert.match(html, /大會時間 = 晶片時間 \+ 60 秒/);
  assert.match(html, /<figcaption>地形圖版<\/figcaption>/);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
  assert.match(css, /\.calib-line\s*\{[^}]*width:\s*100mm/);
});

test('every strip and the calibration line fit one A4 page (two strips side by side, caption and line below)', () => {
  const A4 = { w: 210 - 16, h: 297 - 16 };
  for (const s of STYLES) {
    const layout = s.layout(makeCtx(12450, 220));
    assert.ok(2 * layout.widthMm + 10 <= A4.w, `${s.id} two strips are ${2 * layout.widthMm + 10} mm wide`);
    assert.ok(totalLengthMm(layout) + 8 + 6 + 8 + 5 + 4 <= A4.h, `${s.id} tallest strip plus caption and line`);
  }
  assert.match(css, /@page band\s*\{\s*size:\s*A4 portrait/);
});

test('one failing style does not stop the others, and the sheet still renders', () => {
  const { plan, fuel } = makeCtx();
  const original = console.error;
  console.error = () => {};
  try {
    const layouts = buildLayouts(plan, fuel, course, 500); // every style rejects a 500 mm wrist
    assert.ok(layouts.every((l) => l.layout === null && l.error));
    assert.match(renderSheet(plan, layouts, { wristMm: 500 }), /無法顯示/);
  } finally {
    console.error = original;
  }
  assert.ok(buildLayouts(plan, fuel, course, 170).every((l) => l.layout));
});

test('previews: every card slot gets an SVG miniature and the current type sizes', () => {
  const { plan, fuel } = makeCtx();
  const slots = new Map();
  const root = { querySelector: (sel) => { if (!slots.has(sel)) slots.set(sel, { innerHTML: '', textContent: '' }); return slots.get(sel); } };
  updatePreviews(root, buildLayouts(plan, fuel, course, 170));
  for (const s of STYLES) {
    assert.match(slots.get(`[data-preview="${s.id}"]`).innerHTML, /<svg class="band-svg band-svg-preview"/);
    assert.doesNotMatch(slots.get(`[data-preview="${s.id}"]`).innerHTML, /width="[\d.]+mm"/, 'a preview is sized in pixels');
    assert.match(slots.get(`[data-now="${s.id}"]`).textContent, /^目前：時間字 [\d.]+ pt，最小字 [\d.]+ pt，\d+ 列。$/);
  }
});

test('style controls: read the checked radio and the select, write them back', () => {
  const radios = STYLES.map((s) => ({ value: s.id, checked: s.id === 'every-km' }));
  const select = { value: 'terrain' };
  const root = {
    querySelector: (sel) => (sel === 'input[name="bandStyle"]:checked' ? radios.find((r) => r.checked) : sel === 'select[name="bandStyle2"]' ? select : null),
    querySelectorAll: () => radios,
  };
  assert.deepEqual(readStyleControls(root), { bandStyle: 'every-km', bandStyle2: 'terrain' });
  writeStyleControls(root, { bandStyle: 'minimal', bandStyle2: '' });
  assert.deepEqual(radios.filter((r) => r.checked).map((r) => r.value), ['minimal']);
  assert.equal(select.value, '');
  radios.forEach((r) => { r.checked = false; });
  assert.deepEqual(readStyleControls(root), { bandStyle2: '' }, 'no radio checked (a bad link): the raw value is kept by the caller');
});

test('a fifth style needs no change to the renderer: any Layout gets the same frame, tab and size', () => {
  const layout = makeLayout({
    styleId: 'fifth',
    widthMm: 34,
    contentMm: 150,
    items: [text({ x: 1, y: 1, w: 30, h: 6, text: '1:23:45', pt: 14, role: 'time' })],
    rowCount: 1,
  });
  const svg = renderBandSvg(layout, { label: 'fifth' });
  assert.match(svg, /width="34mm" height="175mm"/);
  assert.match(svg, /data-part="tab-line"/);
  assert.match(svg, /重疊黏貼處/);
  assert.equal(totalLengthMm(layout), 175);
  // The registry is the only list of styles. Style files do not import each other.
  for (const f of readdirSync(stylesDir).filter((n) => n.endsWith('.js') && n !== 'index.js')) {
    const src = readFileSync(new URL(f, stylesDir), 'utf8');
    assert.doesNotMatch(src, /from '\.\/(?!index)/, `${f} imports no sibling style`);
    assert.doesNotMatch(src, /from '\.\/index/, `${f} does not import the registry`);
  }
  assert.equal(STYLES.length, readdirSync(stylesDir).filter((n) => n.endsWith('.js') && n !== 'index.js').length, 'every style file is registered');
});

test('print CSS: exact colours, only the sheet is printed, the old HTML strip rules are gone', () => {
  assert.match(css, /print-color-adjust:\s*exact/);
  assert.match(css, /@media print[\s\S]*\.band-toolbar[\s\S]*display:\s*none/);
  assert.match(css, /\.band-svg\s*\{[^}]*font-variant-numeric:\s*tabular-nums/);
  assert.doesNotMatch(css, /\.band-row|\.band-content|\.band-tab\b/);
});
