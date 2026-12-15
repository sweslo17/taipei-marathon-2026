// Block i: pre-race. Final week, race morning, gear, start zone, pacers, mental.
import { esc, badge, list } from '../format.js';

function dated(items, keyField) {
  if (!Array.isArray(items) || !items.length) return '';
  return `<dl class="timeline">${items
    .map((it) => `<div class="tl"><dt class="num">${esc(it[keyField])}</dt><dd>${esc(it.text)}</dd></div>`)
    .join('')}</dl>`;
}

export function render(plan, fuel, data) {
  const s = data.strategy;
  const zone = s.startZone;
  const pacers = s.pacers;
  return `<div class="prerace">
  <section class="pre-sub">
    <h3>最後一週</h3>
    ${dated(s.finalWeek, 'day')}
  </section>
  <section class="pre-sub">
    <h3>比賽早晨</h3>
    ${dated(s.raceMorning, 'time')}
  </section>
  <section class="pre-sub">
    <h3>裝備清單</h3>
    ${list(s.gear?.always, 'checklist')}
    <p class="muted small">下雨時再加的東西，在「天氣」區塊。</p>
  </section>
  ${
    zone
      ? `<section class="pre-sub"><h3>起跑區 ${badge(zone.confidence)}</h3><p>${esc(zone.text)}</p>${zone.action ? `<p class="action">${esc(zone.action)}</p>` : ''}</section>`
      : ''
  }
  ${
    pacers
      ? `<section class="pre-sub"><h3>配速員 ${badge(pacers.confidence)}</h3><p>${esc(pacers.text)}</p>${list(pacers.tips, 'points')}</section>`
      : ''
  }
  <section class="pre-sub">
    <h3>心理</h3>
    ${list(s.mental, 'points')}
  </section>
</div>`;
}
