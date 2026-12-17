// Custom wristband configuration: the choices a runner has, how they are read from raw strings
// (the form and the URL) and the error text for bad input. Pure functions, no DOM.
//
// A configuration is { rows, kms, columns, widthMm, notes }:
//   rows     which rows the band has: one of ROW_MODES
//   kms      the km values of a free list (used when rows is 'list', otherwise empty)
//   columns  the column ids that are on, in the fixed order of COLUMNS
//   widthMm  28 or 40
//   notes    what the note column may say: 'all' (places, plan checkpoints, uphills) or 'place' (place names only)
// The presets of the wristband view are fixed configurations of this same shape. The custom band always uses 'all'.

/** The full-marathon finish: the default for the largest km a free list may hold. A test keeps it equal to the course. */
export const MARATHON_KM = 42.195;
// The most km values a free list may hold: one per km marker.
export const MAX_LIST_ITEMS = 44;

/** Row sets: every km / every 5 km / key points / only gel aid stations / a list the runner types. */
export const ROW_MODES = ['km', '5k', 'key', 'gel', 'list'];
export const DEFAULT_ROWS = '5k';

/** Columns in print order. `code` is the letter used in the URL. */
export const COLUMNS = [
  { id: 'km', code: 'k' },
  { id: 'timeA', code: 'a' },
  { id: 'timeB', code: 'b' },
  { id: 'pace', code: 'p' },
  { id: 'gel', code: 'g' },
  { id: 'note', code: 'n' },
];
export const COLUMN_IDS = COLUMNS.map((c) => c.id);
const CODE_OF = Object.fromEntries(COLUMNS.map((c) => [c.id, c.code]));
const ID_OF = Object.fromEntries(COLUMNS.map((c) => [c.code, c.id]));
export const DEFAULT_COLUMNS = ['km', 'timeA', 'gel'];

/** Band widths in mm, as strings (the form and URL values). */
export const WIDTHS = ['28', '40'];
export const DEFAULT_WIDTH = WIDTHS[0];

const ERR_COLUMNS_NEEDED = '「公里」和「A 時間」至少要開一個';
const ERR_COLUMNS_UNKNOWN = '欄位代碼不正確';
const ERR_LIST_BLANK = '請輸入公里數，用逗號隔開，例如 5, 10, 15, 20';

/** Column ids in canonical order -> URL code such as "kag". */
export const columnsCode = (columns) => COLUMNS.filter((c) => columns.includes(c.id)).map((c) => c.code).join('');
export const DEFAULT_COLUMNS_CODE = columnsCode(DEFAULT_COLUMNS);

/**
 * Column code text -> column ids. Letters may come in any order; repeats are fine.
 * @returns {{columns: string[]} | {error: string}}
 */
export function parseColumns(text) {
  const letters = [...String(text ?? '').trim().toLowerCase()];
  if (letters.some((c) => !ID_OF[c])) return { error: ERR_COLUMNS_UNKNOWN };
  const columns = COLUMN_IDS.filter((id) => letters.includes(CODE_OF[id]));
  if (!columns.includes('km') && !columns.includes('timeA')) return { error: ERR_COLUMNS_NEEDED };
  return { columns };
}

const NUMBER = /^(\d+\.?\d*|\.\d+)$/;
// Commas (ASCII and full width), the enumeration comma, semicolons and spaces all separate values.
const SEPARATORS = /[,，、;；\s]+/;
const round3 = (x) => Number(x.toFixed(3));
// A value up to 50 m past the finish (for example 21.1 for 21.0975) means the finish.
const KM_TOLERANCE = 0.05;

/**
 * Free list text -> km values, sorted and without repeats. Every value must be above 0 and at most maxKm (the race distance).
 * @returns {{kms: number[]} | {error: string}} the error names the first bad value
 */
export function parseKmList(text, maxKm = MARATHON_KM) {
  const parts = String(text ?? '').split(SEPARATORS).filter(Boolean);
  if (parts.length === 0) return { error: ERR_LIST_BLANK };
  const kms = [];
  for (const part of parts) {
    if (!NUMBER.test(part)) return { error: `「${part}」不是數字` };
    const km = round3(Number(part));
    if (km <= 0) return { error: `「${part}」要大於 0` };
    if (km > maxKm + KM_TOLERANCE) return { error: `「${part}」超過全程 ${maxKm} 公里` };
    kms.push(Math.min(km, maxKm));
  }
  const sorted = [...new Set(kms)].sort((a, b) => a - b);
  if (sorted.length > MAX_LIST_ITEMS) return { error: `最多 ${MAX_LIST_ITEMS} 個公里數，現在有 ${sorted.length} 個` };
  return { kms: sorted };
}

/** The list as it is written into a URL: sorted values joined with "_" (a character URLSearchParams keeps as it is). */
export const encodeKmList = (kms) => kms.join('_');

/** A URL list value -> list text for the input box, or '' when it is not a valid list. */
export function decodeKmList(urlValue, maxKm = MARATHON_KM) {
  const r = parseKmList(String(urlValue ?? '').replace(/_/g, ','), maxKm);
  return r.kms ? r.kms.join(', ') : '';
}

/**
 * Raw custom values (strings, as read from the form or the URL) -> the same values with every bad one
 * replaced by its default. Used when a link or the saved state is read: a bad value never raises an error.
 */
export function normalizeCustomRaw(raw = {}, maxKm = MARATHON_KM) {
  const rows = ROW_MODES.includes(raw.bandRows) ? raw.bandRows : DEFAULT_ROWS;
  const listOk = parseKmList(raw.bandList, maxKm).kms;
  const cols = parseColumns(raw.bandCols).columns;
  return {
    bandRows: rows === 'list' && !listOk ? DEFAULT_ROWS : rows,
    bandList: listOk ? listOk.join(', ') : '',
    bandCols: cols ? columnsCode(cols) : DEFAULT_COLUMNS_CODE,
    bandWidth: WIDTHS.includes(String(raw.bandWidth)) ? String(raw.bandWidth) : DEFAULT_WIDTH,
  };
}

/** The columns that are drawn: with rows 'gel' every row is a gel row, so the gel column adds nothing. */
export const effectiveColumns = (config) => (config.rows === 'gel' ? config.columns.filter((c) => c !== 'gel') : config.columns);

/**
 * Parsed view settings (the `view` object of the input schema) -> a configuration.
 * Missing or inconsistent values take their defaults, so any view gives a drawable configuration.
 */
export function customConfig(view = {}) {
  const kms = Array.isArray(view.bandList) ? view.bandList : [];
  const wanted = ROW_MODES.includes(view.bandRows) ? view.bandRows : DEFAULT_ROWS;
  const columns = Array.isArray(view.bandCols) && view.bandCols.length ? COLUMN_IDS.filter((id) => view.bandCols.includes(id)) : [...DEFAULT_COLUMNS];
  return {
    rows: wanted === 'list' && kms.length === 0 ? DEFAULT_ROWS : wanted,
    kms: wanted === 'list' ? kms : [],
    columns,
    widthMm: Number(view.bandWidth) === 40 ? 40 : 28,
    notes: 'all',
  };
}

/** Is this raw state using the custom band (as the first or the second strip)? */
export const usesCustom = (raw = {}) => raw.bandStyle === 'custom' || raw.bandStyle2 === 'custom';
