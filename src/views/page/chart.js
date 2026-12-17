// Elevation profile + pace-per-km chart as inline SVG. Shared x axis 0 to course length.
// Two layouts are drawn (compact for phones, wide for desktop); CSS shows one of them.
import { esc, km, pace, time, signedPct, isNum } from '../format.js';

const LAYOUTS = {
  compact: { id: 'compact', w: 360, padL: 38, padR: 10, secH: 20, titleH: 14, elevH: 76, laneH: 22, paceH: 128, axisH: 22, gap: 6, names: false, fs: 10 },
  wide: { id: 'wide', w: 880, padL: 58, padR: 18, secH: 24, titleH: 16, elevH: 110, laneH: 26, paceH: 176, axisH: 26, gap: 8, names: true, fs: 12 },
};

const f1 = (x) => Number(x.toFixed(1));

function niceRange(lo, hi, step) {
  return [Math.floor(lo / step) * step, Math.ceil(hi / step) * step];
}

function buildSvg(L, plan, fuel, course) {
  const total = course.distanceKm;
  const plotW = L.w - L.padL - L.padR;
  const x = (k) => f1(L.padL + (k / total) * plotW);

  const secTop = 2;
  const elevTop = secTop + L.secH + L.titleH;
  const elevBot = elevTop + L.elevH;
  const laneTop = elevBot + L.gap + L.titleH;
  const laneBot = laneTop + L.laneH;
  const paceTop = laneBot + L.gap + L.titleH;
  const paceBot = paceTop + L.paceH;
  const H = paceBot + L.axisH;
  const shadeTop = secTop;
  const shadeBot = paceBot;

  const out = [];
  const push = (s) => out.push(s);

  // Section shading and labels.
  course.sections.forEach((s, i) => {
    const x0 = x(s.fromKm);
    const x1 = x(s.toKm);
    push(`<rect class="sec sec-${i % 2 ? 'odd' : 'even'}${s.id === course.keySectionId ? ' sec-key' : ''}" x="${x0}" y="${shadeTop}" width="${f1(x1 - x0)}" height="${shadeBot - shadeTop}"/>`);
    const label = L.names && s.name.length * L.fs <= x1 - x0 - 6 ? `${i + 1} ${s.name}` : String(i + 1);
    push(`<text class="sec-label" x="${f1((x0 + x1) / 2)}" y="${secTop + L.secH - 6}" text-anchor="middle">${esc(label)}</text>`);
  });

  // Panel titles.
  push(`<text class="panel-title" x="${L.padL}" y="${elevTop - 4}">相對高度（m）</text>`);
  push(`<text class="panel-title" x="${L.padL}" y="${laneTop - 4}">水站（實心＝吃能量膠）</text>`);
  push(`<text class="panel-title" x="${L.padL}" y="${paceTop - 4}">每公里配速（公里牌，上方較快）</text>`);

  // Vertical grid every 5 km and x labels.
  for (let k = 0; k <= total; k += 5) {
    push(`<line class="grid" x1="${x(k)}" x2="${x(k)}" y1="${elevTop}" y2="${paceBot}"/>`);
    push(`<text class="tick" x="${x(k)}" y="${paceBot + 14}" text-anchor="middle">${k}</text>`);
  }
  push(`<text class="tick tick-unit" x="${L.w - L.padR}" y="${paceBot + L.axisH - 3}" text-anchor="end">km</text>`);

  // Elevation panel.
  const elev = course.elevation;
  const ms = elev.map((p) => p.m);
  const eLo = Math.floor(Math.min(...ms)) - 1;
  const eHi = Math.ceil(Math.max(...ms)) + 1;
  const ey = (m) => f1(elevBot - ((m - eLo) / (eHi - eLo)) * L.elevH);
  const line = elev.map((p) => `${x(p.km)} ${ey(p.m)}`).join(' L');
  push(`<path class="elev-area" d="M${x(elev[0].km)} ${elevBot} L${line} L${x(elev.at(-1).km)} ${elevBot} Z"/>`);
  push(`<path class="elev-line" d="M${line}"/>`);
  push(`<line class="axis" x1="${L.padL}" x2="${L.w - L.padR}" y1="${elevBot}" y2="${elevBot}"/>`);
  push(`<text class="tick" x="${L.padL - 5}" y="${elevTop + 8}" text-anchor="end">${eHi}</text>`);
  push(`<text class="tick" x="${L.padL - 5}" y="${elevBot}" text-anchor="end">${eLo}</text>`);

  // Aid-station lane.
  const midY = f1((laneTop + laneBot) / 2);
  push(`<line class="axis" x1="${L.padL}" x2="${L.w - L.padR}" y1="${midY}" y2="${midY}"/>`);
  for (const a of course.aidStations) {
    const gel = fuel.gelKm.includes(a.km);
    push(`<circle class="${gel ? 'gel-dot' : 'aid-dot'}" cx="${x(a.km)}" cy="${midY}" r="${gel ? 5 : 3.5}"><title>${esc(km(a.km))} km ${esc(a.place)}${gel ? '：吃能量膠' : ''}</title></circle>`);
  }

  // Pace panel.
  const paces = plan.km.map((r) => r.paceSec).concat(plan.avgPaceSec);
  const [pLo, pHi] = niceRange(Math.min(...paces) - 2, Math.max(...paces) + 2, 5);
  const tickStep = pHi - pLo > 60 ? 15 : 10;
  const py = (p) => f1(paceTop + ((p - pLo) / (pHi - pLo)) * L.paceH);
  for (let t = Math.ceil(pLo / tickStep) * tickStep; t <= pHi; t += tickStep) {
    push(`<line class="grid grid-h" x1="${L.padL}" x2="${L.w - L.padR}" y1="${py(t)}" y2="${py(t)}"/>`);
    push(`<text class="tick" x="${L.padL - 5}" y="${f1(py(t) + 3)}" text-anchor="end">${pace(t)}</text>`);
  }
  push(`<line class="avg-line" x1="${L.padL}" x2="${L.w - L.padR}" y1="${py(plan.avgPaceSec)}" y2="${py(plan.avgPaceSec)}"/>`);
  push(`<text class="avg-label" x="${L.w - L.padR}" y="${f1(py(plan.avgPaceSec) - 4)}" text-anchor="end">均速 ${pace(plan.avgPaceSec)}</text>`);
  let d = '';
  plan.km.forEach((r, i) => {
    const x0 = x(r.km - r.distKm);
    const x1 = x(r.km);
    d += i === 0 ? `M${x0} ${py(r.paceSec)}` : ` V${py(r.paceSec)}`;
    d += ` H${x1}`;
  });
  push(`<path class="pace-line" d="${d}"/>`);
  for (const r of plan.km) {
    const grade = isNum(r.gradePct) && Math.abs(r.gradePct) >= 0.05 ? `，坡度 ${signedPct(r.gradePct)}` : '';
    push(`<rect class="hit" x="${x(r.km - r.distKm)}" y="${paceTop}" width="${f1(x(r.km) - x(r.km - r.distKm))}" height="${L.paceH}"><title>第 ${esc(km(r.km))} 公里：${pace(r.paceSec)}/km（手錶 ${pace(r.watchPaceSec)}），累計 ${time(r.cumChipSec)}${grade}</title></rect>`);
  }
  push(`<line class="axis" x1="${L.padL}" x2="${L.w - L.padR}" y1="${paceBot}" y2="${paceBot}"/>`);

  return `<svg class="chart chart-${L.id}" viewBox="0 0 ${L.w} ${H}" role="img" aria-label="高度剖面、水站和每公里配速圖" preserveAspectRatio="xMidYMid meet">${out.join('')}</svg>`;
}

function legend(course) {
  const items = course.sections.map(
    (s, i) => `<li><span class="legend-no num">${i + 1}</span>${esc(s.name)}<span class="muted num"> ${esc(km(s.fromKm))}~${esc(km(s.toKm))} km</span></li>`
  );
  return `<ol class="legend">${items.join('')}</ol>`;
}

/** Chart block HTML: both layouts plus the section legend. */
export function render(plan, fuel, data) {
  const course = data.course;
  return `<figure class="chart-fig">
  ${buildSvg(LAYOUTS.compact, plan, fuel, course)}
  ${buildSvg(LAYOUTS.wide, plan, fuel, course)}
  <figcaption>${legend(course)}<p class="muted small">${esc(course.elevationNote)}。把游標移到圖上可看每公里的數字。</p></figcaption>
</figure>`;
}
