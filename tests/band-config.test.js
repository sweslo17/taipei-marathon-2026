// The custom wristband configuration: the free km list, the column code, defaults and fallbacks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { course } from './helpers.js';
import {
  MARATHON_KM, MAX_LIST_ITEMS, ROW_MODES, COLUMNS, WIDTHS, DEFAULT_COLUMNS, DEFAULT_COLUMNS_CODE,
  parseKmList, parseColumns, columnsCode, encodeKmList, decodeKmList, normalizeCustomRaw, effectiveColumns, customConfig,
} from '../src/domain/band-config.js';

test('the finish distance of the list limit is the course distance', () => {
  assert.equal(MARATHON_KM, course.distanceKm);
});

test('free list: commas, full-width commas and spaces separate; values are sorted and not repeated', () => {
  assert.deepEqual(parseKmList('30, 10，21.1、5;10 5.0'), { kms: [5, 10, 21.1, 30] });
  assert.deepEqual(parseKmList('42.195'), { kms: [42.195] });
  assert.deepEqual(parseKmList(' .5 , 12.3456 '), { kms: [0.5, 12.346] }, 'rounded to the metre');
  assert.deepEqual(parseKmList('5,'), { kms: [5] }, 'a trailing comma is harmless');
});

test('free list: every bad input has an error text in Chinese that names the value', () => {
  const err = (t) => parseKmList(t).error;
  assert.match(err(''), /請輸入公里數/);
  assert.match(err('  ,, '), /請輸入公里數/);
  assert.match(err('5, ten'), /「ten」不是數字/);
  assert.match(err('5, 1e1'), /「1e1」不是數字/);
  assert.match(err('-3'), /「-3」不是數字/);
  assert.match(err('5km'), /「5km」不是數字/);
  assert.match(err('0'), /「0」要大於 0/);
  assert.match(err('0.0001'), /要大於 0/, 'rounds to 0');
  assert.match(err('42.3'), /「42.3」超過全程 42.195 公里/);
  assert.deepEqual(parseKmList('21.1', 21.0975).kms, [21.0975], 'up to 50 m past the finish means the finish');
  assert.match(err('100'), /超過全程/);
  const many = Array.from({ length: MAX_LIST_ITEMS + 1 }, (_, i) => (i + 1) / 2).join(',');
  assert.match(err(many), /最多 44 個/);
  for (const t of ['', 'x', '0', '43']) assert.equal(parseKmList(t).kms, undefined);
});

test('free list in a URL: "_" joins the values, and decoding gives the list text again', () => {
  assert.equal(encodeKmList([5, 10, 21.1]), '5_10_21.1');
  assert.equal(decodeKmList('5_10_21.1'), '5, 10, 21.1');
  assert.equal(decodeKmList('5_x'), '', 'a bad list becomes blank');
  assert.equal(decodeKmList(undefined), '');
});

test('columns: letters in any order become the canonical order; km and the A time cannot both be off', () => {
  assert.deepEqual(parseColumns('nbpagk').columns, ['km', 'timeA', 'timeB', 'pace', 'gel', 'note']);
  assert.deepEqual(parseColumns('KA').columns, ['km', 'timeA']);
  assert.deepEqual(parseColumns('a').columns, ['timeA']);
  assert.deepEqual(parseColumns('k').columns, ['km']);
  for (const bad of ['', 'bpgn', 'b']) assert.match(parseColumns(bad).error, /「公里」和「A 時間」至少要開一個/, bad);
  assert.match(parseColumns('kax').error, /欄位代碼不正確/);
  assert.equal(columnsCode(['pace', 'km']), 'kp');
  assert.equal(DEFAULT_COLUMNS_CODE, columnsCode(DEFAULT_COLUMNS));
  assert.deepEqual(COLUMNS.map((c) => c.code), ['k', 'a', 'b', 'p', 'g', 'n'], 'the codes are part of the URL: they must stay');
});

test('normalizeCustomRaw replaces every bad value by its default and keeps good ones', () => {
  assert.deepEqual(normalizeCustomRaw({}), { bandRows: '5k', bandList: '', bandCols: 'kag', bandWidth: '28' });
  assert.deepEqual(normalizeCustomRaw({ bandRows: 'list', bandList: '30,10', bandCols: 'pak', bandWidth: '40' }), { bandRows: 'list', bandList: '10, 30', bandCols: 'kap', bandWidth: '40' });
  assert.equal(normalizeCustomRaw({ bandRows: 'list', bandList: '' }).bandRows, '5k', 'the free list without a list');
  assert.equal(normalizeCustomRaw({ bandRows: 'list', bandList: '5, 50' }).bandRows, '5k');
  assert.equal(normalizeCustomRaw({ bandRows: 'x', bandCols: 'q', bandWidth: '41' }).bandWidth, '28');
  for (const rows of ROW_MODES.filter((m) => m !== 'list')) assert.equal(normalizeCustomRaw({ bandRows: rows }).bandRows, rows);
  assert.deepEqual(WIDTHS, ['28', '40']);
});

test('customConfig: view settings give a drawable configuration, and gaps take the defaults', () => {
  assert.deepEqual(customConfig({}), { rows: '5k', kms: [], columns: ['km', 'timeA', 'gel'], widthMm: 28, notes: 'all' });
  assert.deepEqual(customConfig({ bandRows: 'list', bandList: [10, 30], bandCols: ['pace', 'km'], bandWidth: '40' }), { rows: 'list', kms: [10, 30], columns: ['km', 'pace'], widthMm: 40, notes: 'all' });
  assert.equal(customConfig({ bandRows: 'list', bandList: [] }).rows, '5k');
  assert.deepEqual(customConfig({ bandRows: 'key', bandList: [10] }).kms, [], 'the list only counts for the free-list rows');
  assert.equal(customConfig({ bandWidth: 'wide' }).widthMm, 28);
  assert.deepEqual(customConfig({ bandCols: [] }).columns, DEFAULT_COLUMNS);
});

test('effectiveColumns: with only gel rows the gel column adds nothing and is dropped', () => {
  assert.deepEqual(effectiveColumns({ rows: 'gel', columns: ['km', 'timeA', 'gel'] }), ['km', 'timeA']);
  assert.deepEqual(effectiveColumns({ rows: 'key', columns: ['km', 'timeA', 'gel'] }), ['km', 'timeA', 'gel']);
});
