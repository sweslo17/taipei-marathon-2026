// Pace wristband print view: a style selector (cards with live miniatures), the options of the custom band
// and the printable sheet. The styles (styles/*.js) decide what goes on a strip. This file only picks styles,
// draws the cards and the sheet, and formats text. Every number comes from the plan through the styles.
import { DEFAULT_WRIST_MM } from '../../domain/input-schema.js';
import { customConfig } from '../../domain/band-config.js';
import { esc, num, time } from '../format.js';
import { renderField } from '../field.js';
import { CLEARANCE_MM, TAB_MM } from './geometry.js';
import { renderBandSvg, totalLengthMm } from './render.js';
import { FitError } from './layout.js';
import { legendText } from './legend.js';
import { bandOf } from './band-course.js';
import { RACES } from '../../race.js';
import { renderCustomPanel, readCustomControls, writeCustomControls, syncCustomPanel } from './custom-panel.js';
import { STYLES, DEFAULT_STYLE_ID, CUSTOM_STYLE_ID, getStyle } from './styles/index.js';

const CALIBRATION_TEXT = '此線應為 100 mm；列印時選擇 100% 比例';
const SAME_STYLE = '';

function cardHtml(style, checked) {
  return `<label class="style-card" data-style-card="${esc(style.id)}">
  <input type="radio" name="bandStyle" value="${esc(style.id)}"${checked ? ' checked' : ''}>
  <span class="style-face">
    <span class="style-preview" data-preview="${esc(style.id)}" aria-hidden="true"></span>
    <span class="style-name">${esc(style.name)}</span>
    <span class="style-purpose">${esc(style.purpose)}</span>
    <span class="style-now" data-now="${esc(style.id)}"></span>
  </span>
</label>`;
}

/**
 * Static part of the band view, built once so typing in the wrist field is never interrupted.
 * `raw` holds the raw input strings. The preview slots stay empty until updatePreviews fills them.
 * course: the course of the race (its band values name the key marks in the custom options). race: the race id, named in the heading.
 */
export function renderToolbar(schema, raw, { course = null, race = null } = {}) {
  const wrist = schema.fields.find((x) => x.key === 'wristMm');
  const raceTag = RACES[race] ? `<span class="band-race">${esc(RACES[race].label)}</span>` : '';
  const chosen = raw?.bandStyle ?? DEFAULT_STYLE_ID;
  const second = raw?.bandStyle2 ?? SAME_STYLE;
  return `<div class="band-toolbar">
  <h2>配速手環${raceTag}</h2>
  <p>A4 直式，列印比例選 100%（不要選「符合頁面」）。印完量校正線，要剛好 100 mm。沿外框裁下，兩條一樣，可以一條備用。</p>
  <div class="band-wrist">${renderField(wrist, raw?.[wrist.key] ?? wrist.default, { prefix: 'band' })}</div>
  <div class="style-picker" data-field="bandStyle">
    <fieldset class="style-set">
      <legend>手環樣式</legend>
      <div class="style-cards">${STYLES.map((s) => cardHtml(s, s.id === chosen)).join('')}</div>
    </fieldset>
    <p class="field-error" id="band-e-bandStyle" role="alert" hidden></p>
  </div>
  ${renderCustomPanel(raw, { band: bandOf(course), maxKm: schema.maxKm })}
  <div class="style-second field" data-field="bandStyle2">
    <label for="band-bandStyle2">一頁印兩種</label>
    <select id="band-bandStyle2" name="bandStyle2" aria-describedby="band-e-bandStyle2">
      <option value="${SAME_STYLE}"${second === SAME_STYLE ? ' selected' : ''}>不用，兩條都印上面選的樣式</option>
      ${STYLES.map((s) => `<option value="${esc(s.id)}"${second === s.id ? ' selected' : ''}>第二條改印：${esc(s.name)}</option>`).join('')}
    </select>
    <p class="help">選了之後，左邊印上面選的樣式，右邊印這裡選的樣式。</p>
    <p class="field-error" id="band-e-bandStyle2" role="alert" hidden></p>
  </div>
  <div class="band-actions">
    <button type="button" class="btn btn-accent" data-action="print-band">列印</button>
    <button type="button" class="btn" data-action="close-band">返回網頁</button>
  </div>
  <p class="band-hint">在 claude.ai 內嵌頁面無法列印時，請改用網站版本或本機檔案</p>
</div>`;
}

/** What a failed style tells the view: why, as a kind the text can be chosen by. */
const failureOf = (e) => ({ kind: e instanceof FitError ? e.reason : 'other', message: e.message });

/**
 * Layout of every style for the current plan. A style that fails keeps its failure, the others still show.
 * `custom` is the configuration of the custom style (customConfig(view)).
 */
export function buildLayouts(plan, fuel, course, wristMm, custom = customConfig()) {
  const ctx = { plan, fuel, course, wristMm, custom };
  return STYLES.map((style) => {
    const config = style.configFor(ctx);
    try {
      return { style, config, layout: style.layout(ctx) };
    } catch (e) {
      if (!(e instanceof FitError)) console.error(`band style ${style.id} failed`, e);
      return { style, config, layout: null, error: e.message, failure: failureOf(e) };
    }
  });
}

/** The two styles on the sheet. An unknown or blank second style means the same style twice. */
export function pickStyles(view = {}) {
  const first = getStyle(view.bandStyle) ?? getStyle(DEFAULT_STYLE_ID);
  const second = view.bandStyle2 ? (getStyle(view.bandStyle2) ?? first) : first;
  return [first, second];
}

function figureHtml(entry) {
  if (!entry.layout) {
    const why = entry.failure?.kind === 'size' ? '，內容太多放不下，請看上方的說明' : entry.failure?.kind === 'empty' ? '，沒有任何一列' : '';
    return `<p class="note error">「${esc(entry.style.name)}」無法顯示${why}。</p>`;
  }
  return `<figure class="band-fig" data-style="${esc(entry.style.id)}">${renderBandSvg(entry.layout, { label: `配速手環：${entry.style.name}` })}<figcaption>${esc(entry.style.name)}</figcaption></figure>`;
}

const widthText = (e) => `${e.style.name} ${num(e.layout?.widthMm ?? e.config.widthMm)} mm`;

function sizeLine(wristMm, entries) {
  const first = entries[0];
  const content = first.layout ? first.layout.contentMm : wristMm - CLEARANCE_MM;
  const total = first.layout ? totalLengthMm(first.layout) : content + TAB_MM;
  return `手腕圍 ${esc(String(wristMm))} mm：內容長 ${num(content, 1)} mm（手腕圍減 ${CLEARANCE_MM} mm），加 ${TAB_MM} mm 黏貼處，全長 ${num(total, 1)} mm。寬度：${esc(entries.map(widthText).join('、'))}。`;
}

/** The printable sheet and its screen-only notes. `layouts` comes from buildLayouts. `course` names the marks in the legends. */
export function renderSheet(plan, layouts, view = {}, course = null) {
  const wristMm = view.wristMm ?? DEFAULT_WRIST_MM;
  const picked = pickStyles(view);
  const entries = picked.map((style) => layouts.find((l) => l.style.id === style.id));
  const distinct = [...new Set(entries.map((e) => e.style.id))].map((id) => entries.find((e) => e.style.id === id));
  const delay = Math.round(plan.inputs.startDelaySec);
  const band = bandOf(course);
  const legends = distinct
    .filter((e) => e.layout)
    .map((e) => `<p class="band-legend"><b>${esc(e.style.name)}：</b>${esc(legendText(e.config, e.layout, band))}</p>`)
    .join('');
  return `<p class="band-size">${sizeLine(wristMm, distinct)}</p>
${legends}
<p class="band-legend">時間都是累計晶片時間，A 目標是 ${esc(time(plan.targetSec))}。表尾是 B、C 目標的完賽時間。大會時間約等於晶片時間加上你設定的起跑延遲（${esc(String(delay))} 秒）。</p>
<div class="band-sheet">
  <div class="band-pair">${entries.map(figureHtml).join('')}</div>
  <div class="band-calib">
    <div class="calib-line" aria-hidden="true"></div>
    <p>${CALIBRATION_TEXT}</p>
  </div>
</div>`;
}

const nowText = (layout) => `寬 ${num(layout.widthMm)} mm，${layout.rowCount} 列，時間字 ${num(layout.mainPt)} pt`;

/**
 * Fill the miniature and the size line of every card, and bring the custom options up to date.
 * `root` is the band view element. `state` says whether the custom style is on the sheet and which rows it has.
 */
export function updatePreviews(root, layouts, state = {}) {
  for (const { style, layout, failure } of layouts) {
    const slot = root.querySelector(`[data-preview="${style.id}"]`);
    const now = root.querySelector(`[data-now="${style.id}"]`);
    if (slot) slot.innerHTML = layout ? renderBandSvg(layout, { label: `${style.name} 預覽`, preview: true }) : '';
    if (now) now.textContent = layout ? nowText(layout) : failure?.kind === 'size' ? '放不下，請減少列或欄位' : '無法顯示';
  }
  syncCustomPanel(root, { inUse: Boolean(state.inUse), rows: state.rows, entry: layouts.find((l) => l.style.id === CUSTOM_STYLE_ID) ?? null });
}

/** Read the style controls in the band toolbar. Only controls that exist and hold a value are returned. */
export function readStyleControls(root) {
  const out = {};
  const checked = root.querySelector('input[name="bandStyle"]:checked');
  if (checked) out.bandStyle = checked.value;
  const second = root.querySelector('select[name="bandStyle2"]');
  if (second) out.bandStyle2 = second.value;
  return { ...out, ...readCustomControls(root) };
}

/** Set the style controls from raw values (used by reset and when a link names a style). */
export function writeStyleControls(root, raw) {
  const want = raw?.bandStyle ?? DEFAULT_STYLE_ID;
  for (const r of root.querySelectorAll('input[name="bandStyle"]')) r.checked = r.value === want;
  const second = root.querySelector('select[name="bandStyle2"]');
  if (second) second.value = raw?.bandStyle2 ?? SAME_STYLE;
  writeCustomControls(root, raw);
}

/**
 * Plan-dependent part of the band view. Fills the cards and the custom options and returns the sheet HTML.
 * Calling it again after any change keeps the radios and the select (they are static).
 */
export function render(plan, fuel, data, view = {}, root = null) {
  const wristMm = view.wristMm ?? DEFAULT_WRIST_MM;
  const custom = customConfig(view);
  const layouts = buildLayouts(plan, fuel, data.course, wristMm, custom);
  if (root) {
    // The panel follows the controls, not the last valid view: a list box that was just opened must stay open.
    const live = readStyleControls(root);
    const styles = [live.bandStyle ?? view.bandStyle, live.bandStyle2 ?? view.bandStyle2];
    updatePreviews(root, layouts, { inUse: styles.includes(CUSTOM_STYLE_ID), rows: live.bandRows ?? custom.rows });
  }
  return renderSheet(plan, layouts, view, data.course);
}
