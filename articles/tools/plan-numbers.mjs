#!/usr/bin/env node
// Runs the project's pace and fuel model for the article targets and writes every number the
// articles quote to articles/tools/plan-numbers.md (Markdown) and plan-numbers.json.
// Re-run after data/weather.json is refreshed:  node articles/tools/plan-numbers.mjs
import path from 'node:path';
import {
  TARGETS, MAIN_TARGET, NE_WIND, course, weather, run, timeAtKm, formatTime, formatPace,
  signed, km, writeOut, TOOLS_DIR,
} from './lib.mjs';

const HALF = 21.0975;
const out = [];
const json = { generatedFrom: { weatherFetchedAt: weather.fetched_at }, targets: {} };
const p = (s = '') => out.push(s);
const table = (head, rows) => {
  p(`| ${head.join(' | ')} |`);
  p(`|${head.map(() => '---').join('|')}|`);
  rows.forEach((r) => p(`| ${r.join(' | ')} |`));
  p();
};

const runs = TARGETS.map((t) => ({ t, ...run(t.sec) }));
const w = runs[0].plan.inputs;

p('# 模型輸出：文章用的數字');
p();
p(`由 \`articles/tools/plan-numbers.mjs\` 產生。模型：\`src/domain/pace-model.js\` buildPlan、\`fuel-model.js\` buildFuelPlan。`);
p(`天氣：data/weather.json，抓取時間 ${weather.fetched_at}。06:00~10:00 平均：氣溫 ${w.tempC.toFixed(1)}°C，風速 ${w.windMs.toFixed(1)} m/s，風向 ${w.windFromDeg.toFixed(0)}°。`);
p(`風速低於 4 m/s，模型的風係數是 1（只有坡度、起跑擁擠和計畫的後半慢 1%）。起跑延遲用預設 60 秒。`);
p();

// 1. Section paces
p('## 1. 五段平均配速（公里牌配速；括號是比全程平均快或慢幾秒）');
p();
table(
  ['路段', ...TARGETS.map((t) => t.label)],
  [
    ['全程平均', ...runs.map((r) => formatPace(r.plan.avgPaceSec))],
    ...course.sections.map((s, i) => [
      `${s.name}（${km(s.fromKm)}~${km(s.toKm)} km）`,
      ...runs.map((r) => `${formatPace(r.plan.sections[i].avgPaceSec)}（${signed(r.plan.sections[i].deltaVsAvgSec)}）`),
    ]),
    ['手錶平均配速（÷1.008）', ...runs.map((r) => formatPace(r.plan.avgPaceSec / r.plan.watchFactor))],
  ]
);

// 2. Cumulative chip time at section ends
p('## 2. 各段終點的累計晶片時間');
p();
table(
  ['位置', ...TARGETS.map((t) => t.label)],
  course.sections.map((s) => [
    `${km(s.toKm)} km`,
    ...runs.map((r) => formatTime(timeAtKm(r.plan, s.toKm))),
  ])
);
table(
  ['前後半', ...TARGETS.map((t) => t.label)],
  [
    ['前半', ...runs.map((r) => formatTime(r.plan.halves.firstSec))],
    ['後半', ...runs.map((r) => formatTime(r.plan.halves.secondSec))],
  ]
);

// 3. Five-km splits
p('## 3. 每 5 km 累計時間（晶片／大會，大會 = 晶片 + 60 秒）');
p();
table(
  ['km', ...TARGETS.map((t) => t.label)],
  runs[0].plan.fiveK.map((f, i) => [
    f.km === HALF ? '半程' : km(f.km),
    ...runs.map((r) => `${formatTime(r.plan.fiveK[i].cumChipSec)}／${formatTime(r.plan.fiveK[i].cumGunSec)}`),
  ])
);

// 4. A/B/C
p('## 4. A／B／C 檢查點（B = A 慢 2%，C = A 慢 4%，晶片時間）');
p();
for (const r of runs) {
  p(`### ${r.t.label}`);
  p();
  const g = r.plan.goals;
  table(
    ['檢查點', `A ${formatTime(g.A.targetSec)}`, `B ${formatTime(g.B.targetSec)}`, `C ${formatTime(g.C.targetSec)}`],
    g.A.checkpoints.map((c, i) => [
      c.km === HALF ? '半程' : `${km(c.km)} km`,
      formatTime(c.cumChipSec), formatTime(g.B.checkpoints[i].cumChipSec), formatTime(g.C.checkpoints[i].cumChipSec),
    ])
  );
}

// 5. Gels
p('## 5. 能量膠（每 5 km 一包，每包 22 g，未吃膠的水站喝運動飲料，低於 50 g/h 才加膠）');
p();
table(
  ['目標', '包數', '膠 g/h', '運動飲料 g/h（估計）', '合計 g/h', '吃膠的水站（km）', '加膠（km）'],
  runs.map((r) => [
    r.t.label, r.fuel.gelCount, r.fuel.carbFromGelsPerHour.toFixed(1), r.fuel.carbFromDrinkPerHour.toFixed(1),
    r.fuel.carbPerHourActual.toFixed(1), r.fuel.gelKm.map(km).join('、'), r.fuel.fillKm.map(km).join('、') || '—',
  ])
);

// 6. Key km for the main target
const main = runs.find((r) => r.t === MAIN_TARGET);
p(`## 6. ${MAIN_TARGET.label} 的關鍵公里`);
p();
const kmRow = (n) => main.plan.km.find((r) => r.km === n);
const sorted = [...main.plan.km.filter((r) => r.distKm === 1)].sort((a, b) => a.paceSec - b.paceSec);
table(
  ['公里', '配速', '比平均', '原因'],
  [
    [1, '起跑擁擠'], [14, '中山橋上橋'], [21, '環東匝道 4%'], [23, '環東第二段上坡'], [27, '下匝道後'],
  ].map(([n, why]) => {
    const r = kmRow(n);
    return [`第 ${n} km`, formatPace(r.paceSec), signed(r.paceSec - main.plan.avgPaceSec), why];
  })
);
p(`最快一公里：第 ${sorted[0].km} km ${formatPace(sorted[0].paceSec)}。最慢一公里：第 ${sorted.at(-1).km} km ${formatPace(sorted.at(-1).paceSec)}。`);
p();
const vs = (a, b) => timeAtKm(main.plan, b) - timeAtKm(main.plan, a);
p(`5~10 km 用時 ${formatTime(vs(5, 10))}，20~25 km 用時 ${formatTime(vs(20, 25))}，差 ${Math.round(vs(20, 25) - vs(5, 10))} 秒。`);
p();

// 7. Wind scenario
const windy = run(MAIN_TARGET.sec, NE_WIND);
p(`## 7. 風的情境（${MAIN_TARGET.label}）：預報（風速 < 4 m/s）對比東北風 5 m/s`);
p();
table(
  ['路段', '預報', '東北風 5 m/s'],
  course.sections.map((s, i) => [
    s.name,
    `${formatPace(main.plan.sections[i].avgPaceSec)}（${signed(main.plan.sections[i].deltaVsAvgSec, 1)}）`,
    `${formatPace(windy.plan.sections[i].avgPaceSec)}（${signed(windy.plan.sections[i].deltaVsAvgSec, 1)}）`,
  ])
);
for (const r of runs) {
  const wr = run(r.t.sec, NE_WIND);
  const v = (pl) => pl.sections.find((s) => s.id === 'viaduct').deltaVsAvgSec;
  p(`- ${r.t.label}：環東比平均 ${signed(v(r.plan), 1)} 秒（預報）／${signed(v(wr.plan), 1)} 秒（東北風 5 m/s）`);
}
p();

// 8. Station ETA for the main target
p(`## 8. ${MAIN_TARGET.label} 的水站預計時間（時鐘時間，含起跑延遲 60 秒）`);
p();
table(
  ['km', '時鐘', '喝', '能量膠'],
  main.fuel.stations.map((s) => [km(s.km), s.clockTime, s.drink === 'water' ? '水' : '運動飲料', s.gel ? '吃' : ''])
);

writeOut(path.join(TOOLS_DIR, 'plan-numbers.md'), out.join('\n'));

for (const r of runs) {
  json.targets[r.t.label] = {
    avgPace: formatPace(r.plan.avgPaceSec),
    watchPace: formatPace(r.plan.avgPaceSec / r.plan.watchFactor),
    sections: r.plan.sections.map((s) => ({ id: s.id, pace: formatPace(s.avgPaceSec), deltaSec: +s.deltaVsAvgSec.toFixed(1) })),
    halves: { first: formatTime(r.plan.halves.firstSec), second: formatTime(r.plan.halves.secondSec) },
    gels: {
      count: r.fuel.gelCount, km: r.fuel.gelKm, fillKm: r.fuel.fillKm,
      gPerHour: +r.fuel.carbPerHourActual.toFixed(1),
      gelGPerHour: +r.fuel.carbFromGelsPerHour.toFixed(1),
      drinkGPerHour: +r.fuel.carbFromDrinkPerHour.toFixed(1),
    },
  };
}
writeOut(path.join(TOOLS_DIR, 'plan-numbers.json'), `${JSON.stringify(json, null, 2)}\n`);
