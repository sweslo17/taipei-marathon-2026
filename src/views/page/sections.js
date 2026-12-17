// Block e: one card per course section. Pace numbers come from plan.sections.
import { esc, km, pace, delta, badge, list } from '../format.js';
import { sectionAt } from '../../domain/course.js';
import { simLinkHtml } from '../site-links.js';

/** Bottlenecks whose start km falls inside the section. */
function bottlenecksFor(course, sec) {
  return (course.bottlenecks ?? []).filter((b) => sectionAt(course, b.fromKm).id === sec.id);
}

function bottleneck(b) {
  const where = b.toKm > b.fromKm ? `${km(b.fromKm)}~${km(b.toKm)} km` : `${km(b.fromKm)} km`;
  const years = b.years ? `<span class="muted">（${esc(b.years)}）</span>` : '';
  return `<li><span class="num strong">${esc(where)}</span>　${esc(b.issue)}${years} ${badge(b.confidence)} ${simLinkHtml({ km: b.fromKm, label: '3D', className: 'sim-link sim-link-small', title: `在 3D 中看 ${km(b.fromKm)} km` })}</li>`;
}

function card(sec, index, course, strategy) {
  const s = strategy.sections?.[sec.id];
  const bn = bottlenecksFor(course, sec);
  return `<article class="card section-card${sec.id === course.keySectionId ? ' is-key' : ''}" id="section-${esc(sec.id)}">
  <header>
    <h3><span class="legend-no num">${index + 1}</span>${esc(sec.name)}</h3>
    <p class="card-meta num">${esc(km(sec.fromKm))}~${esc(km(sec.toKm))} km　平均 <b>${esc(pace(sec.avgPaceSec))}</b>/km　比均速 <b>${esc(delta(sec.deltaVsAvgSec))}</b> 秒</p>
  </header>
  ${s?.headline ? `<p class="card-headline">${esc(s.headline)}</p>` : ''}
  <p class="card-actions">${simLinkHtml({ km: sec.fromKm, label: '在 3D 中看這一段', title: `從 ${km(sec.fromKm)} km 開始` })}</p>
  ${list(s?.points, 'points')}
  ${bn.length ? `<div class="bottlenecks"><h4>瓶頸與路況</h4><ul>${bn.map(bottleneck).join('')}</ul></div>` : ''}
</article>`;
}

export function render(plan, fuel, data) {
  const cards = plan.sections.map((sec, i) => card(sec, i, data.course, data.strategy)).join('');
  return `<div class="cards">${cards}</div>`;
}
