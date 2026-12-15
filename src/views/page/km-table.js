// Per-km table grouped by section. Every number comes from plan.km / plan.sections.
import { esc, km, pace, time, delta, signedPct, isNum, EXTRA_FLAG_LABELS } from '../format.js';

// Flags shown in the notes column. turn / climb / descent are left out: the grade column covers
// climbs and descents, and turns are too frequent to be useful in a table.
const SHOWN_FLAGS = ['crowded', 'sharpTurn', 'uturn', 'exposed', 'narrow', 'gpsPoor'];

function notes(row, course, fuel) {
  const parts = [];
  if (isNum(row.gradePct) && Math.abs(row.gradePct) >= 0.05) parts.push(`<span class="grade num">${esc(signedPct(row.gradePct))}</span>`);
  for (const f of SHOWN_FLAGS) {
    if (row.flags.includes(f)) parts.push(`<span class="flag">${esc(course.flagLabels?.[f] ?? f)}</span>`);
  }
  if (row.flags.includes('aid')) {
    const gels = fuel.gelKm.filter((g) => g > row.km - row.distKm && g <= row.km + 1e-9);
    parts.push(`<span class="flag flag-aid">${esc(EXTRA_FLAG_LABELS.aid)}${gels.length ? `・膠 ${esc(gels.map(km).join('、'))}` : ''}</span>`);
  }
  if (row.flags.includes('cutoff')) {
    const cut = course.cutoffs.find((c) => c.km > row.km - row.distKm && c.km <= row.km + 1e-9);
    parts.push(`<span class="flag flag-cut">${esc(EXTRA_FLAG_LABELS.cutoff)}${cut ? ` ${esc(cut.clock)}` : ''}</span>`);
  }
  return parts.join(' ');
}

function groupRow(sec, index) {
  return `<tr class="group"><th colspan="6" scope="colgroup">
  <span class="group-name"><span class="legend-no num">${index + 1}</span>${esc(sec.name)}</span>
  <span class="group-meta num">${esc(km(sec.fromKm))}~${esc(km(sec.toKm))} km　平均 ${esc(pace(sec.avgPaceSec))}/km（比均速 ${esc(delta(sec.deltaVsAvgSec))} 秒）</span>
</th></tr>`;
}

function kmRow(r, course, fuel) {
  const five = Math.abs(r.km / 5 - Math.round(r.km / 5)) < 1e-9;
  return `<tr class="km-row${five ? ' is-5k' : ''}">
  <th scope="row" class="num">${esc(km(r.km))}</th>
  <td class="num pace">${esc(pace(r.paceSec))}</td>
  <td class="num watch">${esc(pace(r.watchPaceSec))}</td>
  <td class="num chip">${esc(time(r.cumChipSec))}</td>
  <td class="num gun">${esc(time(r.cumGunSec))}</td>
  <td class="notes-cell">${notes(r, course, fuel)}</td>
</tr>`;
}

export function render(plan, fuel, data) {
  const course = data.course;
  const body = plan.sections
    .map((sec, i) => {
      const rows = plan.km.filter((r) => r.sectionId === sec.id);
      return `<tbody>${groupRow(sec, i)}${rows.map((r) => kmRow(r, course, fuel)).join('')}</tbody>`;
    })
    .join('');
  return `<div class="table-wrap" tabindex="0" role="region" aria-label="逐公里配速表，可左右捲動">
<table class="tbl km-table">
  <caption>逐公里配速表。公里牌配速給手環用，手錶配速 = 公里牌配速 ÷ ${esc(String(plan.watchFactor))}。時間都是累計到該公里牌。</caption>
  <thead><tr>
    <th scope="col">公里</th><th scope="col">配速<span class="th-sub">公里牌</span></th><th scope="col">配速<span class="th-sub">手錶</span></th>
    <th scope="col">晶片<span class="th-sub">累計</span></th><th scope="col">大會<span class="th-sub">累計</span></th><th scope="col">坡度・備註</th>
  </tr></thead>
  ${body}
</table>
</div>`;
}
