// The options of the custom band in the band toolbar: the HTML, reading and writing the controls, the
// readability hint and the "does it fit" message. Formatting and DOM access only: the rules for what a
// valid choice is live in domain/band-config.js, and the strip itself is built by band-builder.js.
import { esc, num, km } from '../format.js';
import {
  ROW_MODES, COLUMNS, WIDTHS, DEFAULT_COLUMNS, DEFAULT_ROWS, DEFAULT_WIDTH, MARATHON_KM, parseColumns, columnsCode,
} from '../../domain/band-config.js';
import { MIN_PT } from './band-builder.js';
import { bandOf, markNames } from './band-course.js';

// How many km of the minimal band the list box shows as an example.
const EXAMPLE_KMS = 4;

/** The labels of the row choices. The key points name the marks of the course. */
const rowLabels = (band) => ({
  km: '每公里（加半程、終點）',
  '5k': '每 5 公里（加半程、終點）',
  key: `關鍵點（每 5 公里、半程、${markNames(band) ? `${markNames(band)}、` : ''}終點）`,
  gel: '只列有吃膠的水站',
  list: '自己輸入公里數',
});
const columnLabels = (band) => ({
  km: '公里',
  timeA: 'A 目標累計時間',
  timeB: 'B 目標累計時間',
  pace: '這一段配速',
  gel: '吃膠標記',
  note: `備註（半程、${band.shade ? `${band.shade.label}、` : ''}檢查、上坡）`,
});
/** An example for the list box: the first km of the minimal band, so every value is on this course. */
const listPlaceholder = (band) => `例如 ${band.minimalKms.slice(0, EXAMPLE_KMS).map(km).join(', ')}`;

// Readability of the main type (times), by size in pt.
const READABILITY = [
  { minPt: 14, level: 'good', hint: '跑步時看得清楚' },
  { minPt: 10, level: 'slow', hint: '要放慢看' },
  { minPt: 0, level: 'hard', hint: '跑步時很難讀' },
];

/** The readability level and hint for a main type size: 14 pt and up, 10 to 14 pt, below 10 pt. */
export const readability = (pt) => READABILITY.find((r) => pt >= r.minPt);

/**
 * The line shown next to the options: the type size reached and what it means, or why nothing fits.
 * @param {{layout: object|null, config: object, failure?: {kind: string}}} entry from buildLayouts
 * @returns {{level: 'good'|'slow'|'hard'|'fail', text: string}}
 */
export function fitSummary(entry) {
  if (entry.layout) {
    const { level, hint } = readability(entry.layout.mainPt);
    return { level, text: `字級 ${num(entry.layout.mainPt)} pt：${hint}。共 ${entry.layout.rowCount} 列，寬 ${num(entry.layout.widthMm)} mm。` };
  }
  if (entry.failure?.kind === 'empty') {
    const why = entry.config.rows === 'gel' ? '計畫裡沒有排吃膠的水站' : '沒有任何一列';
    return { level: 'fail', text: `這個設定${why}。請改選其他列。` };
  }
  if (entry.failure?.kind === 'size') {
    const wider = entry.config.widthMm < 40 ? '，或把寬度改成 40 mm' : '';
    return { level: 'fail', text: `放不下：字級縮到 ${MIN_PT} pt 也排不進這條手環，所以不印。請減少列數或欄位（例如改每 5 公里、關掉 B 時間或配速）${wider}。` };
  }
  return { level: 'fail', text: '無法產生這個設定。' };
}

const field = (key, body, cls = '') => `<div class="field ${cls}" data-field="${key}">${body}<p class="field-error" id="band-e-${key}" role="alert" hidden></p></div>`;

/**
 * The options block. `raw` holds the raw values (strings). It stays hidden until the custom band is in use.
 * band: bandOf(course). maxKm: the race distance (the largest km a list may hold). Both default to the full marathon.
 */
export function renderCustomPanel(raw, { band = bandOf(), maxKm = MARATHON_KM } = {}) {
  const ROW_LABELS = rowLabels(band);
  const COLUMN_LABELS = columnLabels(band);
  const rowsNow = ROW_MODES.includes(raw?.bandRows) ? raw.bandRows : DEFAULT_ROWS;
  const cols = parseColumns(raw?.bandCols).columns ?? DEFAULT_COLUMNS;
  const width = WIDTHS.includes(String(raw?.bandWidth)) ? String(raw.bandWidth) : DEFAULT_WIDTH;
  return `<fieldset class="custom-panel" data-custom-panel hidden>
  <legend>自訂手環</legend>
  <div class="custom-grid">
    <div class="custom-left">
      ${field('bandRows', `<label for="band-bandRows">列</label>
      <select id="band-bandRows" name="bandRows">${ROW_MODES.map((m) => `<option value="${m}"${m === rowsNow ? ' selected' : ''}>${esc(ROW_LABELS[m])}</option>`).join('')}</select>`)}
      ${field('bandList', `<label for="band-bandList">公里數（用逗號隔開）</label>
      <input id="band-bandList" name="bandList" type="text" value="${esc(raw?.bandList ?? '')}" placeholder="${esc(listPlaceholder(band))}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="band-e-bandList">
      <p class="help">0 到 ${esc(km(maxKm))} 之間，會自動排序。</p>`)}
      <fieldset class="custom-width" data-field="bandWidth">
        <legend>寬度</legend>
        <div class="custom-checks">${WIDTHS.map((w) => `<label class="custom-check"><input type="radio" name="bandWidth" value="${w}"${w === width ? ' checked' : ''}> ${w} mm${w === '40' ? '（寬版）' : ''}</label>`).join('')}</div>
        <p class="field-error" id="band-e-bandWidth" role="alert" hidden></p>
      </fieldset>
    </div>
    <fieldset class="custom-cols" data-field="bandCols">
      <legend>欄位</legend>
      <div class="custom-checks">${COLUMNS.map((c) => `<label class="custom-check"><input type="checkbox" name="bandCol" value="${c.id}"${cols.includes(c.id) ? ' checked' : ''}> ${esc(COLUMN_LABELS[c.id])}</label>`).join('')}</div>
      <p class="field-error" id="band-e-bandCols" role="alert" hidden></p>
    </fieldset>
  </div>
  <p class="custom-fit" data-custom-fit role="status"></p>
  <p class="help">字級由程式算：在這條手環放得下的最大字。第二條也可以選自訂，兩條會一樣。</p>
</fieldset>`;
}

/** Read the custom controls. Only controls that exist are returned. */
export function readCustomControls(root) {
  const out = {};
  const rows = root.querySelector('select[name="bandRows"]');
  if (rows) out.bandRows = rows.value;
  const list = root.querySelector('input[name="bandList"]');
  if (list) out.bandList = list.value;
  const checks = [...(root.querySelectorAll('input[name="bandCol"]') ?? [])];
  if (checks.length) out.bandCols = columnsCode(checks.filter((c) => c.checked).map((c) => c.value));
  const width = root.querySelector('input[name="bandWidth"]:checked');
  if (width) out.bandWidth = width.value;
  return out;
}

/** Set the custom controls from raw values (used by reset). */
export function writeCustomControls(root, raw) {
  const rows = root.querySelector('select[name="bandRows"]');
  if (rows) rows.value = raw?.bandRows ?? DEFAULT_ROWS;
  const list = root.querySelector('input[name="bandList"]');
  if (list) list.value = raw?.bandList ?? '';
  const cols = parseColumns(raw?.bandCols).columns ?? DEFAULT_COLUMNS;
  for (const c of root.querySelectorAll('input[name="bandCol"]') ?? []) c.checked = cols.includes(c.value);
  const width = WIDTHS.includes(String(raw?.bandWidth)) ? String(raw.bandWidth) : DEFAULT_WIDTH;
  for (const r of root.querySelectorAll('input[name="bandWidth"]') ?? []) r.checked = r.value === width;
}

/**
 * Update the panel to the current state: shown only when the custom band is in use, the list box only for
 * the free-list rows, the gel checkbox off (and said so) when every row is a gel row, and the fit line.
 * @param {object} root the band view element
 * @param {{inUse: boolean, rows: string, entry: object|null}} state
 */
export function syncCustomPanel(root, { inUse, rows, entry }) {
  const panel = root.querySelector('[data-custom-panel]');
  if (!panel) return;
  panel.hidden = !inUse;
  const list = root.querySelector('[data-field="bandList"]');
  if (list) list.hidden = rows !== 'list';
  const gel = root.querySelector('input[name="bandCol"][value="gel"]');
  if (gel) {
    gel.disabled = rows === 'gel';
    gel.title = rows === 'gel' ? '每一列都是吃膠的水站，不用再標' : '';
  }
  const fit = root.querySelector('[data-custom-fit]');
  if (fit && entry) {
    const s = fitSummary(entry);
    fit.textContent = s.text;
    fit.dataset.level = s.level;
  }
}
