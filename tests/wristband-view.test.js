// The wristband view: style cards, the printable sheet, the shared SVG renderer and the print CSS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { course, params, weather } from './helpers.js';
import { createInputSchema } from '../src/domain/input-schema.js';
import { render, renderToolbar, renderSheet, buildLayouts, pickStyles, updatePreviews, readStyleControls, writeStyleControls } from '../src/views/wristband/wristband.js';
import { renderCustomPanel, syncCustomPanel } from '../src/views/wristband/custom-panel.js';
import { customConfig } from '../src/domain/band-config.js';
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

test('toolbar: one radio card per style, the chosen one checked, with name, one line on what it is for and a preview slot', () => {
  const html = renderToolbar(schema, raw({ bandStyle: 'minimal' }));
  for (const s of STYLES) {
    assert.match(html, new RegExp(`<input type="radio" name="bandStyle" value="${s.id}"( checked)?>`));
    assert.ok(html.includes(s.name) && html.includes(s.purpose), s.id);
    assert.ok(html.includes(`data-preview="${s.id}"`) && html.includes(`data-now="${s.id}"`), `${s.id} preview slots`);
  }
  assert.equal([...html.matchAll(/type="radio"[^>]*checked/g)].filter((m) => m[0].includes('bandStyle')).length, 1);
  assert.match(html, /value="minimal" checked/);
  assert.doesNotMatch(html, /地形|terrain|stretches|分段配速/);
  assert.equal([...html.matchAll(/class="style-card"/g)].length, 4);
});

test('toolbar: second-style select ("一頁印兩種") offers every style including custom, the wrist field, both buttons and the print hint', () => {
  const html = renderToolbar(schema, raw({ bandStyle2: 'every-km' }));
  assert.match(html, /<select id="band-bandStyle2" name="bandStyle2"/);
  assert.match(html, /<option value="every-km" selected>/);
  assert.match(html, /<option value="custom">第二條改印：自訂<\/option>/);
  assert.match(html, /一頁印兩種/);
  assert.match(html, /name="wristMm"/);
  assert.match(html, /data-action="print-band"/);
  assert.match(html, /data-action="close-band"/);
  assert.match(html, /<p class="band-hint">在 claude\.ai 內嵌頁面無法列印時，請改用網站版本或本機檔案<\/p>/);
  assert.match(html, /data-field="bandStyle"[\s\S]*field-error[\s\S]*data-field="bandStyle2"/, 'inline error slots for both style fields');
  assert.doesNotMatch(html, /NaN|undefined/);
});

test('custom panel: rows, list, one checkbox per column, the two widths, an error slot per field, hidden until the custom band is used', () => {
  const html = renderCustomPanel(raw());
  assert.match(html, /<fieldset class="custom-panel" data-custom-panel hidden>/);
  for (const m of ['km', '5k', 'key', 'gel', 'list']) assert.match(html, new RegExp(`<option value="${m}"`));
  assert.match(html, /<option value="5k" selected>/, 'default rows');
  assert.equal([...html.matchAll(/type="checkbox" name="bandCol" value="(\w+)"( checked)?/g)].map((m) => `${m[1]}${m[2] ?? ''}`).join(), 'km checked,timeA checked,timeB,pace,gel checked,note');
  assert.match(html, /name="bandWidth" value="28" checked/);
  assert.match(html, /name="bandWidth" value="40"/);
  assert.match(html, /name="bandList"/);
  for (const k of ['bandRows', 'bandList', 'bandCols', 'bandWidth']) {
    assert.match(html, new RegExp(`data-field="${k}"`), k);
    assert.match(html, new RegExp(`id="band-e-${k}"`), `${k} error slot`);
  }
  assert.match(html, /data-custom-fit/);
  const set = renderCustomPanel(raw({ bandRows: 'list', bandList: '10, 30', bandCols: 'kab', bandWidth: '40' }));
  assert.match(set, /<option value="list" selected>/);
  assert.match(set, /value="10, 30"/);
  assert.match(set, /value="timeB" checked/);
  assert.match(set, /name="bandWidth" value="40" checked/);
  assert.doesNotMatch(renderCustomPanel(raw({ bandList: '"><script>' })), /<script>/, 'the list text is escaped');
});

test('sheet: the same style twice by default, two different styles when a second one is chosen', () => {
  assert.deepEqual(figures(sheet()), ['key-points', 'key-points']);
  assert.deepEqual(figures(sheet({ bandStyle: 'minimal' })), ['minimal', 'minimal']);
  assert.deepEqual(figures(sheet({ bandStyle: 'minimal', bandStyle2: 'every-km' })), ['minimal', 'every-km']);
  assert.deepEqual(figures(sheet({ bandStyle: 'nope', bandStyle2: 'nope2' })), ['key-points', 'key-points'], 'unknown ids fall back');
  assert.deepEqual(figures(sheet({ bandStyle: 'terrain', bandStyle2: 'stretches' })), ['key-points', 'key-points'], 'removed styles fall back');
  assert.deepEqual(pickStyles({ bandStyle: 'minimal' }).map((s) => s.id), ['minimal', 'minimal']);
  assert.deepEqual(pickStyles({ bandStyle: 'terrain' }).map((s) => s.id), ['key-points', 'key-points']);
});

test('sheet: the custom band as the first or the second strip, drawn from the view settings', () => {
  const view = { bandStyle: 'custom', bandRows: 'list', bandList: [10, 25, 30], bandCols: ['km', 'timeA', 'timeB'], bandWidth: '40' };
  assert.deepEqual(figures(sheet(view)), ['custom', 'custom']);
  assert.deepEqual(figures(sheet({ ...view, bandStyle: 'key-points', bandStyle2: 'custom' })), ['key-points', 'custom']);
  const html = sheet({ ...view, bandStyle: 'key-points', bandStyle2: 'custom' });
  const widths = [...html.matchAll(/<svg class="band-svg"[^>]*width="([\d.]+)mm"/g)].map((m) => Number(m[1]));
  assert.deepEqual(widths, [28, 40]);
  assert.match(html, /關鍵點大字 28 mm、自訂 40 mm/);
  assert.match(html, /<figcaption>自訂<\/figcaption>/);
  assert.match(html, /<b>自訂：<\/b>A 欄：A 目標的累計晶片時間。B 欄：B 目標的累計晶片時間。/);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
  // A view without custom settings still draws the default custom band.
  assert.deepEqual(figures(sheet({ bandStyle: 'custom' })), ['custom', 'custom']);
});

test('sheet: a custom band that does not fit says so instead of drawing a smaller one', () => {
  const view = { bandStyle: 'key-points', bandStyle2: 'custom', bandRows: 'km', bandCols: ['km', 'timeA', 'timeB', 'pace', 'gel', 'note'], bandWidth: '28' };
  const html = sheet(view);
  assert.deepEqual(figures(html), ['key-points']);
  assert.match(html, /<p class="note error">「自訂」無法顯示，內容太多放不下，請看上方的說明。<\/p>/);
});

test('sheet: every strip is its style width by wrist-minus-6 plus 25 mm long, with a dashed overlap line and the glue text', () => {
  for (const wristMm of [140, 170, 220]) {
    for (const s of STYLES) {
      const html = sheet({ wristMm, bandStyle: s.id });
      const svgs = [...html.matchAll(/<svg class="band-svg"[^>]*width="([\d.]+)mm" height="([\d.]+)mm"/g)];
      assert.equal(svgs.length, 2, `${s.id} two strips`);
      for (const [, w, h] of svgs) {
        assert.equal(Number(w), s.configFor({ custom: customConfig({}) }).widthMm);
        assert.ok(Math.abs(Number(h) - (wristMm - 6 + TAB_MM)) < 1e-6, `${s.id} wrist ${wristMm}: height ${h}`);
      }
      assert.equal([...html.matchAll(/data-part="tab-line"/g)].length, 2);
      assert.equal([...html.matchAll(/stroke-dasharray/g)].length, 2);
      assert.equal([...html.matchAll(/重疊黏貼處/g)].length, 2);
    }
  }
});

test('sheet: 100 mm calibration line, size summary, legends per style, delay note, no NaN', () => {
  const html = sheet({ bandStyle: 'minimal', bandStyle2: 'every-km', wristMm: 150 });
  assert.match(html, /class="calib-line"/);
  assert.match(html, /此線應為 100 mm/);
  assert.match(html, /手腕圍 150 mm：內容長 144 mm（手腕圍減 6 mm），加 25 mm 黏貼處，全長 169 mm/);
  assert.match(html, /寬度：極簡大字版 40 mm、每公里完整版 40 mm。/);
  assert.match(html, /<b>極簡大字版：<\/b>時間：A 目標的累計晶片時間。備註：/);
  assert.match(html, /<b>每公里完整版：<\/b>時間：A 目標的累計晶片時間。黑條：到下一列之前要吃能量膠。灰底：環東。/);
  assert.match(html, /大會時間約等於晶片時間加上你設定的起跑延遲（60 秒）/);
  assert.match(html, /時間都是累計晶片時間，A 目標是 3:27:30/);
  assert.match(html, /<figcaption>極簡大字版<\/figcaption>/);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
  assert.match(css, /\.calib-line\s*\{[^}]*width:\s*100mm/);
});

test('the key-points legend explains the gel block, the notes and the grey rows', () => {
  const html = sheet({ bandStyle: 'key-points' });
  assert.match(html, /黑底「膠」：到下一列之前要吃能量膠，後面的數字是公里（放不下時只留黑底）。/);
  assert.match(html, /備註：半程、終點、環東起訖、檢查點/);
  assert.match(html, /灰底：環東。/);
});

test('every strip and the calibration line fit one A4 page (two strips side by side, caption and line below)', () => {
  const A4 = { w: 210 - 16, h: 297 - 16 };
  for (const s of STYLES) {
    const layout = s.layout({ ...makeCtx(12450, 220), custom: customConfig({}) });
    assert.ok(2 * layout.widthMm + 10 <= A4.w, `${s.id} two strips are ${2 * layout.widthMm + 10} mm wide`);
    assert.ok(totalLengthMm(layout) + 8 + 6 + 8 + 5 + 4 <= A4.h, `${s.id} tallest strip plus caption and line`);
  }
  for (const widthMm of [28, 40]) assert.ok(2 * widthMm + 10 <= A4.w, `a custom ${widthMm} mm pair`);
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

/** A small stand-in for the DOM: slots found by selector, so the view code runs without a browser. */
function fakeRoot() {
  const slots = new Map();
  const slot = (sel) => {
    if (!slots.has(sel)) slots.set(sel, { innerHTML: '', textContent: '', hidden: false, dataset: {}, disabled: false, title: '' });
    return slots.get(sel);
  };
  return { slots, slot, querySelector: slot, querySelectorAll: () => [] };
}

test('previews: every card slot gets an SVG miniature and the current size line; the custom options follow the state', () => {
  const { plan, fuel } = makeCtx();
  const root = fakeRoot();
  updatePreviews(root, buildLayouts(plan, fuel, course, 170), { inUse: true, rows: 'list' });
  for (const s of STYLES) {
    assert.match(root.slots.get(`[data-preview="${s.id}"]`).innerHTML, /<svg class="band-svg band-svg-preview"/);
    assert.doesNotMatch(root.slots.get(`[data-preview="${s.id}"]`).innerHTML, /width="[\d.]+mm"/, 'a preview is sized in pixels');
    assert.match(root.slots.get(`[data-now="${s.id}"]`).textContent, /^寬 (28|40) mm，\d+ 列，時間字 [\d.]+ pt$/);
  }
  assert.equal(root.slots.get('[data-now="key-points"]').textContent, '寬 28 mm，12 列，時間字 18 pt');
  assert.equal(root.slots.get('[data-custom-panel]').hidden, false);
  assert.equal(root.slots.get('[data-field="bandList"]').hidden, false);
  assert.match(root.slots.get('[data-custom-fit]').textContent, /^字級 [\d.]+ pt：/);
  const level = root.slots.get('[data-custom-fit]').dataset.level;
  assert.ok(['good', 'slow', 'hard'].includes(level));
  // Not in use: the panel is hidden; a row set other than the free list hides the list box and the gel rows drop the gel checkbox.
  const off = fakeRoot();
  updatePreviews(off, buildLayouts(plan, fuel, course, 170), { inUse: false, rows: 'gel' });
  assert.equal(off.slots.get('[data-custom-panel]').hidden, true);
  assert.equal(off.slots.get('[data-field="bandList"]').hidden, true);
  assert.equal(off.slots.get('input[name="bandCol"][value="gel"]').disabled, true);
});

/** A fake band toolbar with the controls the view reads and writes. */
function fakeControls({ style = 'every-km', style2 = 'minimal', rows = '5k', list = '', cols = ['km', 'timeA', 'gel'], width = '28' } = {}) {
  const radios = STYLES.map((s) => ({ value: s.id, checked: s.id === style }));
  const second = { value: style2 };
  const rowsSelect = { value: rows };
  const listInput = { value: list };
  const checks = ['km', 'timeA', 'timeB', 'pace', 'gel', 'note'].map((id) => ({ value: id, checked: cols.includes(id) }));
  const widths = ['28', '40'].map((w) => ({ value: w, checked: w === width }));
  const root = {
    radios, second, rowsSelect, listInput, checks, widths,
    querySelector: (sel) => ({
      'input[name="bandStyle"]:checked': radios.find((r) => r.checked),
      'select[name="bandStyle2"]': second,
      'select[name="bandRows"]': rowsSelect,
      'input[name="bandList"]': listInput,
      'input[name="bandWidth"]:checked': widths.find((w) => w.checked),
    })[sel] ?? null,
    querySelectorAll: (sel) => ({ 'input[name="bandStyle"]': radios, 'input[name="bandCol"]': checks, 'input[name="bandWidth"]': widths })[sel] ?? [],
  };
  return root;
}

test('style controls: read the checked radio, the select and the custom controls, write them back', () => {
  const root = fakeControls({ rows: 'list', list: '10, 30', cols: ['km', 'timeB', 'timeA'], width: '40' });
  assert.deepEqual(readStyleControls(root), { bandStyle: 'every-km', bandStyle2: 'minimal', bandRows: 'list', bandList: '10, 30', bandCols: 'kab', bandWidth: '40' });
  writeStyleControls(root, { bandStyle: 'custom', bandStyle2: '', bandRows: 'key', bandList: '', bandCols: 'kp', bandWidth: '28' });
  assert.deepEqual(root.radios.filter((r) => r.checked).map((r) => r.value), ['custom']);
  assert.equal(root.second.value, '');
  assert.equal(root.rowsSelect.value, 'key');
  assert.deepEqual(root.checks.filter((c) => c.checked).map((c) => c.value), ['km', 'pace']);
  assert.deepEqual(root.widths.filter((w) => w.checked).map((w) => w.value), ['28']);
  // Reset to the defaults of the schema.
  writeStyleControls(root, schema.defaults());
  assert.deepEqual(root.radios.filter((r) => r.checked).map((r) => r.value), ['key-points']);
  assert.deepEqual(root.checks.filter((c) => c.checked).map((c) => c.value), ['km', 'timeA', 'gel']);
  root.radios.forEach((r) => { r.checked = false; });
  assert.equal(readStyleControls(root).bandStyle, undefined, 'no radio checked (a bad link): the raw value is kept by the caller');
  assert.equal(readStyleControls(fakeControls({ cols: [] })).bandCols, '', 'no column checked is read as an empty code, which the schema reports');
});

test('syncCustomPanel with no panel in the root does nothing', () => {
  syncCustomPanel({ querySelector: () => null }, { inUse: true, rows: 'key', entry: null });
});

test('a new style needs no change to the renderer: any Layout gets the same frame, tab and size', () => {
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
  assert.deepEqual(readdirSync(stylesDir).filter((n) => /terrain|stretches/.test(n)), [], 'the removed styles are gone');
});

test('print CSS: exact colours, only the sheet is printed, the old HTML strip rules are gone', () => {
  assert.match(css, /print-color-adjust:\s*exact/);
  assert.match(css, /@media print[\s\S]*\.band-toolbar[\s\S]*display:\s*none/);
  assert.match(css, /\.band-svg\s*\{[^}]*font-variant-numeric:\s*tabular-nums/);
  assert.doesNotMatch(css, /\.band-row|\.band-content|\.band-tab\b/);
});

test('phone layout: the cards and the options wrap, nothing in the toolbar scrolls sideways, and no terrain rules are left', () => {
  assert.match(css, /\.style-cards\s*\{[^}]*display:\s*grid/);
  assert.doesNotMatch(css, /\.style-cards\s*\{[^}]*overflow-x:\s*auto/);
  assert.match(css, /\.custom-checks\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(css, /\.custom-panel\[hidden\]\s*\{\s*display:\s*none/);
  assert.doesNotMatch(css, /style-best|style-desc|style-floor/);
});
