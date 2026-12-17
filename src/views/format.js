// Formatting helpers shared by the page blocks. Formatting only: no pace or fuel arithmetic here.
import { formatTime, formatPace } from '../domain/time.js';

export const DASH = '—';
export const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escape text for HTML content and attribute values. */
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** h:mm:ss, or a dash for a missing value. */
export const time = (sec) => (isNum(sec) ? formatTime(sec) : DASH);

/** h:mm rounded to the minute, for estimates that must not look exact. */
export const timeToMinute = (sec) => (isNum(sec) ? formatTime(Math.round(sec / 60) * 60).replace(/:00$/, '') : DASH);

/** m:ss per km, or a dash. */
export const pace = (sec) => (isNum(sec) ? formatPace(sec) : DASH);

/** Signed whole seconds with a real minus sign: +5, −3, ±0. */
export function delta(sec) {
  if (!isNum(sec)) return DASH;
  const r = Math.round(sec);
  if (r === 0) return '±0';
  return `${r > 0 ? '+' : '−'}${Math.abs(r)}`;
}

/** Number with at most `digits` decimals, or a dash. */
export const num = (x, digits = 1) => (isNum(x) ? String(Number(x.toFixed(digits))) : DASH);

/** Signed percent with one decimal: +0.4%, −1.0%. Zero is shown without a sign. */
export function signedPct(x, digits = 1) {
  if (!isNum(x)) return DASH;
  const v = Number(x.toFixed(digits));
  if (v === 0) return '0%';
  return `${v > 0 ? '+' : '−'}${Math.abs(v)}%`;
}

/** Distance in km with just enough decimals: 5, 20.4, 21.1 (for 21.0975), 42.195. */
export function km(n) {
  if (!isNum(n)) return DASH;
  for (let d = 0; d <= 3; d++) {
    if (Math.abs(Number(n.toFixed(d)) - n) < 0.003) return String(Number(n.toFixed(d)));
  }
  return String(Number(n.toFixed(3)));
}

// The half marathon distance. A halfway point at this distance is called 半馬, any other halfway point 半程.
const HALF_MARATHON_KM = 21.0975;

/** The name of the halfway point of a race of totalKm: "半馬 21.1 km" in the full marathon, "半程 10.5 km" in the half. */
export function halfwayLabel(totalKm) {
  const mid = totalKm / 2;
  return `${Math.abs(mid - HALF_MARATHON_KM) < 0.01 ? '半馬' : '半程'} ${num(mid, 1)} km`;
}

/** "a~b" range text from a two-number array, or a dash. */
export const range = (r, digits = 0) =>
  Array.isArray(r) && r.length === 2 && r.every(isNum) ? `${num(r[0], digits)}~${num(r[1], digits)}` : DASH;

/** Confidence class for 高/中/低 and mixed labels such as "低~中": the lowest level wins. */
export function confidenceClass(level) {
  const s = String(level ?? '');
  if (s.includes('低')) return 'low';
  if (s.includes('中')) return 'mid';
  if (s.includes('高')) return 'high';
  return 'none';
}

/** Small confidence badge. Returns an empty string when there is no level. */
export function badge(level) {
  if (!level) return '';
  return `<span class="badge badge-${confidenceClass(level)}" title="信心度：${esc(level)}">信心 ${esc(level)}</span>`;
}

/** <ul> from a list of plain strings. */
export const list = (items, cls = '') =>
  Array.isArray(items) && items.length
    ? `<ul${cls ? ` class="${cls}"` : ''}>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`
    : '';

/** Local label text for flags that plan rows carry but course.flagLabels does not name. */
export const EXTRA_FLAG_LABELS = { aid: '水站', cutoff: '關門點' };
