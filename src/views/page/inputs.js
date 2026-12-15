// Block a: inputs and target check.
// renderStatic builds the form once (so typing never loses focus).
// render fills the plan-dependent feedback: warnings and the Vickers check.
import { esc, badge, timeToMinute, time } from '../format.js';
import { renderField, applyFieldErrors } from '../field.js';

const GROUPS = [
  { id: 'goal', title: '目標', hint: '' },
  { id: 'weather', title: '氣溫與風（預報預填，可覆寫）', hint: '氣溫、風速、風向預填 06:00~10:00 的預報平均。改掉就是覆寫，清空就回到預報。' },
  { id: 'runner', title: '選填：體重、半馬成績、週跑量', hint: '體重用來算咖啡因和肝醣超補。半馬成績加週跑量用來檢查目標。' },
  { id: 'fuel', title: '補給：碳水目標與每包能量膠', hint: '' },
  { id: 'band', title: '手環：手腕圍', hint: '' },
];

/** Static form HTML. schema comes from createInputSchema, raw is the current raw values. */
export function renderStatic(schema, raw) {
  const noForecast = schema.fields.filter((f) => f.forecast).every((f) => f.default === '');
  const groups = GROUPS.map((g) => {
    const fields = schema.fields.filter((f) => f.group === g.id);
    const body = `${g.hint ? `<p class="help group-hint">${esc(g.hint)}</p>` : ''}<div class="fields">${fields.map((f) => renderField(f, raw?.[f.key] ?? f.default, { fallbackHelp: f.forecast && noForecast ? '沒有預報資料' : '' })).join('')}</div>`;
    if (g.id === 'goal') {
      return `<fieldset class="group group-${g.id}"><legend>${esc(g.title)}</legend>${body}</fieldset>`;
    }
    // Secondary groups fold away to keep the first screen short; they open when they hold a changed value.
    const changed = fields.some((f) => (raw?.[f.key] ?? f.default) !== f.default);
    return `<details class="group group-${g.id}" data-group="${g.id}"${changed ? ' open' : ''}><summary>${esc(g.title)}</summary>${body}</details>`;
  }).join('');
  return `<form class="inputs" id="input-form" novalidate autocomplete="off">
  <div class="form-status" id="form-status" role="status" hidden></div>
  ${groups}
  <div class="form-actions">
    <button type="button" class="btn" data-action="reset-inputs">重設為預設值</button>
    <span class="help">輸入會存在網址和這台裝置。複製網址就能分享同一份計畫。</span>
  </div>
</form>`;
}

/** Show or clear inline errors and the status line on the form already in the DOM. */
export function showErrors(root, errors, plan) {
  const form = root.querySelector('#input-form');
  if (!form) return;
  applyFieldErrors(form, errors);
  const status = form.querySelector('#form-status');
  const n = Object.keys(errors ?? {}).filter((k) => k !== 'general').length;
  const general = errors?.general;
  if (n > 0 || general) {
    const head = general ? `無法產生計畫：${general}` : `有 ${n} 個欄位需要修正。`;
    status.textContent = `${head}下方仍顯示上一次有效的計畫（目標 ${time(plan?.targetSec)}）。`;
    status.hidden = false;
  } else {
    status.textContent = '';
    status.hidden = true;
  }
}

/**
 * Collect raw string values from the form. A field that is not in the form (the wristband styles live
 * in the band toolbar) keeps its value from `previous`.
 */
export function readRaw(root, schema, previous = {}) {
  const form = root.querySelector('#input-form');
  return Object.fromEntries(schema.fields.map((f) => [f.key, form.elements[f.key]?.value ?? previous[f.key] ?? '']));
}

/** Write raw values back into the form (used by reset). */
export function writeRaw(root, schema, raw) {
  const form = root.querySelector('#input-form');
  for (const f of schema.fields) if (form.elements[f.key]) form.elements[f.key].value = raw[f.key] ?? '';
}

function predictionNote(plan, data) {
  const p = plan.prediction;
  const conf = data?.params?.prediction?.vickersIntercept?.confidence;
  if (!p) {
    return '<p class="note muted">填入半馬成績和週跑量，這裡會用 Vickers 公式檢查目標是否合理。</p>';
  }
  const verdict = plan.targetSec < p.vickersSec ? '目標比預測快，偏積極。' : '目標沒有比預測快。';
  return `<div class="check">
  <h3>目標檢查 ${badge(conf)}</h3>
  <p>Vickers 預測全馬約 <b class="num">${esc(timeToMinute(p.vickersSec))}</b>（只看半馬時的 Riegel 預測約 <span class="num">${esc(timeToMinute(p.riegelSec))}</span>）。${esc(verdict)}</p>
</div>`;
}

/** Plan-dependent feedback under the form. */
export function render(plan, fuel, data) {
  const warnings = (plan.warnings ?? []).length
    ? `<ul class="notes">${plan.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`
    : `<p class="note muted">目前沒有警示。</p>`;
  return `<div class="feedback">${warnings}${predictionNote(plan, data)}</div>`;
}

