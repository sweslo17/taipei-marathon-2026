// Block c: overall strategy. Headline, principles with evidence and confidence, fuel caution.
import { esc, badge } from '../format.js';

function principle(p, i) {
  return `<li class="principle">
  <div class="principle-head"><span class="principle-no num">${i + 1}</span><h3>${esc(p.title)}</h3>${badge(p.confidence)}</div>
  <p>${esc(p.text)}</p>
  ${p.evidence ? `<p class="evidence"><span class="k">依據</span>${esc(p.evidence)}</p>` : ''}
</li>`;
}

export function render(plan, fuel, data) {
  const s = data.strategy;
  return `<p class="headline">${esc(s.headline)}</p>
<ol class="principles">${(s.principles ?? []).map(principle).join('')}</ol>
${s.fuelCaution ? `<aside class="callout"><h3>補給量要留意</h3><p>${esc(s.fuelCaution)}</p></aside>` : ''}`;
}
