// One labelled text input with unit, help and an inline error slot. Shared by the page form
// and the wristband toolbar (which repeats the wrist field). Formatting only.
import { esc } from './format.js';
import { formatTime } from '../domain/time.js';

// Labels, units and help for each schema field key.
export const FIELD_LABELS = {
  targetTime: { label: '目標晶片時間', unit: 'h:mm:ss', help: '' },
  startDelaySec: { label: '起跑延遲', unit: '秒', help: '過起跑線前花的時間，用來換算大會時間' },
  secondHalfSlowPct: { label: '後半慢', unit: '%', help: '後半比前半慢多少，範圍 0~3' },
  baselineTempC: { label: '基準氣溫', unit: '°C', help: '你建立能力時的比賽氣溫' },
  tempC: { label: '比賽氣溫', unit: '°C', help: '' },
  windMs: { label: '風速', unit: 'm/s', help: '低於 4 m/s 不計入' },
  windFromDeg: { label: '風向', unit: '°', help: '風吹來的方向。0 北、90 東、180 南、270 西' },
  weightKg: { label: '體重', unit: 'kg', help: '' },
  refTime: { label: '參考成績', unit: 'h:mm:ss', help: '' },
  weeklyKm: { label: '週跑量', unit: 'km', help: '' },
  carbPerHour: { label: '碳水目標', unit: 'g/h', help: '' },
  gelCarbG: { label: '每包能量膠碳水', unit: 'g', help: '' },
  wristMm: { label: '手腕圍', unit: 'mm', help: '用紙條繞手腕一圈量，戴手錶的另一隻手' },
};

/**
 * Field HTML. `prefix` keeps element ids unique when a field appears twice (form: "f", toolbar: "band").
 * Both copies use the same name, so one change handler serves both.
 */
export function renderField(f, value, { prefix = 'f', fallbackHelp = '' } = {}) {
  const L = FIELD_LABELS[f.key];
  const label = f.label ?? L.label;
  const placeholder = f.forecast && f.default === '' ? '無預報，可手動輸入' : f.kind === 'time' ? 'h:mm:ss' : '';
  const range = f.key === 'targetTime' ? `範圍 ${formatTime(f.min)}~${formatTime(f.max)}` : '';
  const helpText = L.help || range || fallbackHelp;
  return `<div class="field" data-field="${esc(f.key)}">
  <label for="${prefix}-${esc(f.key)}">${esc(label)}</label>
  <div class="control">
    <input id="${prefix}-${esc(f.key)}" name="${esc(f.key)}" type="text" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="${prefix}-e-${esc(f.key)}">
    <span class="unit">${esc(L.unit)}</span>
  </div>
  ${helpText ? `<p class="help">${esc(helpText)}</p>` : ''}
  <p class="field-error" id="${prefix}-e-${esc(f.key)}" role="alert" hidden></p>
</div>`;
}

/** Show or clear the inline error of every field inside `root`. */
export function applyFieldErrors(root, errors) {
  for (const el of root.querySelectorAll('[data-field]')) {
    const msg = errors?.[el.dataset.field];
    const err = el.querySelector('.field-error');
    err.textContent = msg ?? '';
    err.hidden = !msg;
    for (const control of el.querySelectorAll('input, select')) control.setAttribute('aria-invalid', msg ? 'true' : 'false');
    el.classList.toggle('has-error', Boolean(msg));
    if (msg) el.closest('details')?.setAttribute('open', '');
  }
}
