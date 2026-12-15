// Block g: contingency decision table as cards (readable on a phone).
import { esc, badge } from '../format.js';

function row(label, text, cls = '') {
  return `<div class="kv ${cls}"><dt>${esc(label)}</dt><dd>${esc(text)}</dd></div>`;
}

function card(c) {
  return `<article class="card contingency" id="cont-${esc(c.id)}">
  <header><h3>${esc(c.situation)}</h3>${badge(c.confidence)}</header>
  <dl>
    ${row('徵兆', c.signs)}
    ${row('立即動作', c.action)}
    ${row('配速調整', c.paceChange)}
    ${row('停賽條件', c.stopIf ?? '無特別的停賽條件', c.stopIf ? 'kv-stop' : 'kv-none')}
  </dl>
</article>`;
}

export function render(plan, fuel, data) {
  const items = data.contingency?.items ?? [];
  return `<div class="cards cards-cont">${items.map(card).join('')}</div>
${data.contingency?.source ? `<p class="muted small">來源：${esc(data.contingency.source)}</p>` : ''}`;
}
