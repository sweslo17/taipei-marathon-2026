#!/usr/bin/env node
// Draws the article charts as plain SVG from data/ and the project's model.
//   node articles/tools/charts.mjs
// Output: articles/images/*.svg (light background, Chinese labels, system fonts).
import path from 'node:path';
import {
  MAIN_TARGET, NE_WIND, course, weather, run, formatTime, formatPace, signed, km,
  COLORS, text, rect, line, svgDoc, writeOut, scale, IMAGES_DIR,
} from './lib.mjs';

const SECTION_SHORT = ['市區', '中山北路到堤頂', '環東高架', '折返與河濱', '塔悠路到終點'];
const out = (name, svg) => writeOut(path.join(IMAGES_DIR, name), svg);
const main = run(MAIN_TARGET.sec);
const fetched = weather.fetched_at.slice(0, 16).replace('T', ' ');

/** Section bands with labels across a plot area. */
function sectionBands(x, top, bottom, { labels = true, labelY = top + 18 } = {}) {
  return course.sections
    .map((s, i) => {
      const x0 = x(s.fromKm);
      const x1 = x(s.toKm);
      const band = rect(x0, top, x1 - x0, bottom - top, COLORS.sections[i]);
      const label = labels
        ? text((x0 + x1) / 2, labelY, SECTION_SHORT[i], { size: 14, fill: COLORS.sectionInk[i], anchor: 'middle', weight: 600 })
        : '';
      return band + label;
    })
    .join('\n');
}

function kmAxis(x, y, ticks = [0, 5, 10, 15, 20, 25, 30, 35, 40, 42.195]) {
  return ticks
    .map((t) => line(x(t), y, x(t), y + 5, COLORS.muted) + text(x(t), y + 20, t === 42.195 ? '42.195' : String(t), { size: 12, fill: COLORS.muted, anchor: 'middle' }))
    .join('\n');
}

// ---------- 1. Elevation profile with sections and climbs ----------
function elevation() {
  const W = 1200, H = 520, L = 70, R = 30, T = 70, B = 90;
  const x = scale(0, course.distanceKm, L, W - R);
  const base = course.elevation[0].m;
  const rel = course.elevation.map((e) => ({ km: e.km, d: e.m - base }));
  const y = scale(-6, 44, H - B, T + 20);
  const pts = rel.map((e) => `${x(e.km).toFixed(1)},${y(e.d).toFixed(1)}`).join(' ');
  const area = `<polygon points="${x(0).toFixed(1)},${y(-6).toFixed(1)} ${pts} ${x(course.distanceKm).toFixed(1)},${y(-6).toFixed(1)}" fill="#dbe7f1"/>`;
  const yTicks = [0, 10, 20, 30].map((v) => line(L, y(v), W - R, y(v), COLORS.grid) + text(L - 8, y(v) + 4, `${v > 0 ? '+' : ''}${v}`, { size: 12, fill: COLORS.muted, anchor: 'end' })).join('\n');
  const marks = [
    { from: 13.6, to: 14.0, label: '① 中山橋 +10 m', dy: -40 },
    { from: 20.4, to: 20.7, label: '② 環東匝道 +12 m（約 4%）', dy: -70, anchor: 'end' },
    { from: 22.6, to: 23.1, label: '③ 第二段上坡 +15 m', dy: -40, anchor: 'end' },
    { from: 26.0, to: 26.5, label: '下匝道 −18 m', dy: -40, anchor: 'start', color: COLORS.line },
  ];
  const elevAt = (k) => {
    const i = rel.findIndex((e) => e.km >= k);
    if (i <= 0) return rel[0].d;
    const a = rel[i - 1], b = rel[i];
    return a.d + ((b.d - a.d) * (k - a.km)) / (b.km - a.km);
  };
  const markSvg = marks.map((m) => {
    const c = m.color ?? COLORS.accent;
    const top = Math.max(elevAt(m.from), elevAt(m.to));
    const yy = y(top) + m.dy;
    return [
      rect(x(m.from), y(top), Math.max(4, x(m.to) - x(m.from)), y(-6) - y(top), c, ' opacity="0.25"'),
      line(x((m.from + m.to) / 2), y(top) - 4, x((m.from + m.to) / 2), yy + 4, c, 1),
      text(x((m.from + m.to) / 2) + (m.anchor === 'end' ? -4 : m.anchor === 'start' ? 4 : 0), yy, m.label, { size: 13, fill: c, anchor: m.anchor ?? 'middle', weight: 600 }),
    ].join('\n');
  }).join('\n');
  const body = [
    text(L, 32, '2026 臺北馬拉松全馬：高度剖面與五個路段', { size: 22, weight: 700 }),
    text(L, 54, '相對起點的高度（公尺）。三段真正的上坡都在 13~23 km，其餘近乎平路', { size: 14, fill: COLORS.muted }),
    sectionBands(x, T + 20, H - B, { labelY: T + 42 }),
    yTicks,
    area,
    `<polyline points="${pts}" fill="none" stroke="${COLORS.line}" stroke-width="2.5"/>`,
    markSvg,
    line(L, H - B, W - R, H - B, COLORS.muted),
    kmAxis(x, H - B),
    text((L + W - R) / 2, H - B + 42, '距離（km）', { size: 13, fill: COLORS.muted, anchor: 'middle' }),
    text(L, H - 18, '資料：2025 官方標高圖讀值（誤差約 ±1 m，只看相對值）；上下坡位置由 2021 跑者軌跡推算（約 ±0.1 km）。示意圖，非官方圖。', { size: 12, fill: COLORS.muted }),
  ].join('\n');
  out('elevation-sections.svg', svgDoc({ width: W, height: H, title: '高度剖面與五個路段', desc: '臺北馬拉松全馬高度剖面，標出五個路段與中山橋、環東匝道、環東第二段上坡三個主要上坡，以及 26 公里的下匝道。', body }));
}

// ---------- 2. Per-km pace for the main target ----------
function paceCurve() {
  const W = 1200, H = 560, L = 80, R = 30, T = 80, B = 100;
  const plan = main.plan;
  const x = scale(0, course.distanceKm, L, W - R);
  const avg = plan.avgPaceSec;
  const lo = avg - 12, hi = avg + 26;
  const y = scale(lo, hi, H - B, T + 30);
  const steps = [];
  plan.km.forEach((r) => {
    const from = r.km - r.distKm;
    steps.push(`${x(from).toFixed(1)},${y(r.paceSec).toFixed(1)}`, `${x(r.km).toFixed(1)},${y(r.paceSec).toFixed(1)}`);
  });
  const ticks = [];
  for (let s = Math.ceil(lo / 5) * 5; s <= hi; s += 5) {
    ticks.push(line(L, y(s), W - R, y(s), COLORS.grid) + text(L - 8, y(s) + 4, formatPace(s), { size: 12, fill: COLORS.muted, anchor: 'end' }));
  }
  const notes = [
    { k: 1, label: '第 1 km 擁擠' },
    { k: 14, label: '中山橋' },
    { k: 21, label: '環東匝道' },
    { k: 23, label: '第二段上坡' },
  ].map(({ k, label }) => {
    const r = plan.km.find((q) => q.km === k);
    const first = k === 1;
    const cx = first ? x(0) + 6 : x(k - 0.5);
    return text(cx, y(r.paceSec) - 10, `${label} ${formatPace(r.paceSec)}`, { size: 13, fill: COLORS.accent, anchor: first ? 'start' : 'middle', weight: 600 });
  }).join('\n');
  const body = [
    text(L, 32, `目標 ${MAIN_TARGET.label}（晶片）的逐公里配速：模型輸出`, { size: 22, weight: 700 }),
    text(L, 56, `越往上越慢。虛線是全程平均 ${formatPace(avg)}/km（公里牌）。手錶上的平均配速約 ${formatPace(avg / plan.watchFactor)}`, { size: 14, fill: COLORS.muted }),
    sectionBands(x, T + 20, H - B, { labelY: T + 42 }),
    ticks.join('\n'),
    line(L, y(avg), W - R, y(avg), COLORS.ink, 1.5, ' stroke-dasharray="6 5"'),
    `<polyline points="${steps.join(' ')}" fill="none" stroke="${COLORS.line}" stroke-width="2.5"/>`,
    notes,
    line(L, H - B, W - R, H - B, COLORS.muted),
    kmAxis(x, H - B),
    text((L + W - R) / 2, H - B + 42, '距離（km）', { size: 13, fill: COLORS.muted, anchor: 'middle' }),
    text(L, H - 30, `計算：坡度成本（Minetti 2002，下坡效益打五折）、第 1 km 擁擠、前 5 km 慢 1%、後半慢 1%，解到總時間剛好 ${formatTime(MAIN_TARGET.sec)}。`, { size: 12, fill: COLORS.muted }),
    text(L, H - 12, `天氣：${fetched} 預報，06~10 時平均風速 ${plan.inputs.windMs.toFixed(1)} m/s，低於 4 m/s，所以沒有加入風的影響。預報更新後數字可能改變。`, { size: 12, fill: COLORS.muted }),
  ].join('\n');
  out('pace-curve-330.svg', svgDoc({ width: W, height: H, title: `目標 ${MAIN_TARGET.label} 逐公里配速`, desc: `模型算出的 ${MAIN_TARGET.label} 逐公里配速。多數公里在平均配速附近，中山橋、環東匝道和環東第二段上坡明顯變慢。`, body }));
}

// ---------- 3. Aid stations matrix ----------
function aidStations() {
  const st = course.aidStations;
  const gelKm = new Set(main.fuel.gelKm);
  const rows = [
    { label: '水＋運動飲料', has: (a) => a.water && a.sports },
    { label: '海綿', has: (a) => a.sponge },
    { label: '香蕉等食物', has: (a) => a.food.length > 0 },
    { label: '鹽糖', has: (a) => a.salt },
    { label: '大會能量膠', has: (a) => a.gel, color: COLORS.accent },
    { label: '廁所', has: (a) => a.toilet },
    { label: '醫護', has: (a) => a.medical },
    { label: `${MAIN_TARGET.label} 計畫：自備膠`, has: (a) => gelKm.has(a.km), color: COLORS.line, sep: true },
  ];
  const W = 1200, L = 200, R = 30, T = 100, rowH = 44;
  const H = T + rowH * rows.length + 110;
  const colW = (W - L - R) / st.length;
  const cx = (i) => L + colW * (i + 0.5);
  const parts = [
    text(30, 36, '2026 官方補給站：每站有什麼', { size: 22, weight: 700 }),
    text(30, 60, '5 km 起每 2.5 km 一站，共 15 站。大會能量膠只在 20、30 km。最後一列是模型為目標 3:30 排的自備膠位置', { size: 14, fill: COLORS.muted }),
  ];
  st.forEach((a, i) => {
    if (i % 2 === 0) parts.push(rect(L + colW * i, T - 26, colW, rowH * rows.length + 26, '#f6f8fa'));
    parts.push(text(cx(i), T - 8, km(a.km), { size: 14, anchor: 'middle', weight: 700 }));
  });
  parts.push(text(L - 14, T - 8, 'km', { size: 13, fill: COLORS.muted, anchor: 'end' }));
  rows.forEach((r, j) => {
    const yy = T + rowH * j + rowH / 2;
    if (r.sep) parts.push(line(30, T + rowH * j, W - R, T + rowH * j, COLORS.muted, 1, ' stroke-dasharray="4 4"'));
    parts.push(text(L - 14, yy + 5, r.label, { size: 14, anchor: 'end', weight: r.sep ? 700 : 400, fill: r.color ?? COLORS.ink }));
    st.forEach((a, i) => {
      if (r.has(a)) parts.push(`<circle cx="${cx(i).toFixed(1)}" cy="${yy.toFixed(1)}" r="9" fill="${r.color ?? COLORS.ink}"/>`);
      else parts.push(`<circle cx="${cx(i).toFixed(1)}" cy="${yy.toFixed(1)}" r="3" fill="${COLORS.grid}"/>`);
    });
  });
  const by = T + rowH * rows.length;
  parts.push(text(30, by + 34, '0~5 km 沒有水站。食物包含香蕉、小番茄、餅乾類等，各站品項不同。', { size: 13, fill: COLORS.muted }));
  parts.push(text(30, by + 56, '資料：2026 官方「食物飲水供應表」與路線圖，由圖示判讀（信心：中高）。補給站位置以現場擺設為準。大會請跑者自備水杯，是否另備紙杯請看秩序冊。', { size: 12, fill: COLORS.muted }));
  parts.push(text(30, by + 76, '本圖為獨立整理，非官方圖表。', { size: 12, fill: COLORS.muted }));
  out('aid-stations.svg', svgDoc({ width: W, height: H, title: '2026 官方補給站內容', desc: '15 個補給站的供應項目矩陣：每站都有水和運動飲料，海綿在 x.5 公里站，食物和鹽糖在整數站，大會能量膠只在 20 與 30 公里。另標出目標 3:30 的自備能量膠位置。', body: parts.join('\n') }));
}

// ---------- 4. A/B/C checkpoints ----------
function abc() {
  const g = main.plan.goals;
  const names = ['A', 'B', 'C'];
  const head = ['檢查點', ...names.map((n) => `${n}：${formatTime(g[n].targetSec)}`)];
  const rows = g.A.checkpoints.map((c, i) => [
    c.km === 21.0975 ? '半程 21.1 km' : `${km(c.km)} km`,
    ...names.map((n) => formatTime(g[n].checkpoints[i].cumChipSec)),
  ]);
  const W = 1000, L = 40, T = 110, rowH = 52;
  const colW = [220, 240, 240, 240];
  const H = T + rowH * (rows.length + 1) + 150;
  const parts = [
    text(L, 38, `A／B／C 三檔目標的檢查點（目標 ${MAIN_TARGET.label}，晶片時間）`, { size: 22, weight: 700 }),
    text(L, 64, '起跑前寫在手環上。賽中只查表，不心算。30 km 是決定點', { size: 14, fill: COLORS.muted }),
  ];
  let xx = L;
  const colX = colW.map((w0) => { const v = xx; xx += w0; return v; });
  parts.push(rect(L, T - 34, xx - L, rowH, '#eef2f6'));
  head.forEach((h, i) => {
    parts.push(text(colX[i] + 16, T - 6, h, { size: 17, weight: 700 }));
  });
  rows.forEach((r, j) => {
    const yy = T + rowH * (j + 1);
    const hot = r[0].startsWith('30');
    if (hot) parts.push(rect(L, yy - 34, xx - L, rowH, '#fbeee6'));
    parts.push(line(L, yy - 34, xx, yy - 34, COLORS.grid));
    r.forEach((c, i) => parts.push(text(colX[i] + 16, yy - 2, c, { size: 18, weight: i === 0 || hot ? 700 : 400, fill: hot && i ? COLORS.accent : COLORS.ink, extra: ' font-variant-numeric="tabular-nums"' })));
  });
  const by = T + rowH * (rows.length + 1) - 10;
  [
    '30 km 落後 A 超過 90 秒：正式改成 B。還在計畫內而且感覺可以：維持，不要加速。',
    '一個事件（抽筋、嘔吐、廁所超過 2 分鐘、撞牆前兆）降一級。降級後不再升回去，除非 37 km 後仍有餘力。',
    'B、C 是 A 的檢查點時間乘上 1.02、1.04（模型設定，間距是經驗取值，信心度低）。',
  ].forEach((s, i) => parts.push(text(L, by + 30 + i * 24, s, { size: 14, fill: i === 2 ? COLORS.muted : COLORS.ink })));
  out('abc-checkpoints-330.svg', svgDoc({ width: W, height: H, title: 'A/B/C 檢查點', desc: `目標 ${MAIN_TARGET.label} 的 A、B、C 三檔在 10 公里、半程、25、30、35 公里的累計晶片時間，並說明 30 公里的決定規則。`, body: parts.join('\n') }));
}

// ---------- 5. Wind scenario on the five sections ----------
function windSections() {
  const windy = run(MAIN_TARGET.sec, NE_WIND);
  const a = main.plan.sections.map((s) => s.deltaVsAvgSec);
  const b = windy.plan.sections.map((s) => s.deltaVsAvgSec);
  const W = 1000, H = 540, L = 90, R = 30, T = 100, B = 150;
  const y = scale(-8, 12, H - B, T);
  const groupW = (W - L - R) / a.length;
  const bw = 46;
  const parts = [
    text(L - 50, 36, `風對五段配速的影響（目標 ${MAIN_TARGET.label}，模型輸出）`, { size: 22, weight: 700 }),
    text(L - 50, 60, '每段平均配速比全程平均慢（正）或快（負）幾秒。總時間不變，風只改變時間花在哪裡', { size: 14, fill: COLORS.muted }),
  ];
  for (let v = -8; v <= 12; v += 4) {
    parts.push(line(L, y(v), W - R, y(v), v === 0 ? COLORS.muted : COLORS.grid, v === 0 ? 1.5 : 1));
    parts.push(text(L - 10, y(v) + 4, `${v > 0 ? '+' : ''}${v} 秒`, { size: 12, fill: COLORS.muted, anchor: 'end' }));
  }
  a.forEach((va, i) => {
    const gx = L + groupW * i + groupW / 2;
    const bar = (v, dx, fill) => {
      const y0 = y(0), y1 = y(v);
      return rect(gx + dx, Math.min(y0, y1), bw, Math.abs(y1 - y0), fill) +
        text(gx + dx + bw / 2, v >= 0 ? y1 - 6 : y1 + 16, signed(v, 1), { size: 13, anchor: 'middle', weight: 600 });
    };
    parts.push(bar(va, -bw - 3, '#8fb3d1'));
    parts.push(bar(b[i], 3, COLORS.accent));
    parts.push(text(gx, H - B + 24, SECTION_SHORT[i], { size: 14, anchor: 'middle', weight: 600, fill: COLORS.sectionInk[i] }));
  });
  const ly = H - B + 56;
  parts.push(rect(L, ly - 12, 16, 16, '#8fb3d1'), text(L + 24, ly + 2, `目前預報（${fetched}，風速 < 4 m/s：只算坡度）`, { size: 13 }));
  parts.push(rect(L, ly + 14, 16, 16, COLORS.accent), text(L + 24, ly + 28, '假設東北風 5 m/s（18 km/h，約是過去 10 年 12 月中下旬清晨風速的第 90 百分位）', { size: 13 }));
  parts.push(text(L - 50, H - 14, '風的成本參數信心度低：各研究對空氣阻力的估計相差約 3 倍。模型取保守值，東北風 5 m/s 時環東慢的秒數落在賽記描述的「每公里慢 5~13 秒」之內。', { size: 12, fill: COLORS.muted }));
  out('wind-sections-330.svg', svgDoc({ width: W, height: H, title: '風對五段配速的影響', desc: `目標 ${MAIN_TARGET.label}：無風預報下環東比平均慢約 5 秒，東北風 5 m/s 時慢約 9 秒；河濱與終點段在東北風時略快。`, body: parts.join('\n') }));
}

elevation();
paceCurve();
aidStations();
abc();
windSections();
