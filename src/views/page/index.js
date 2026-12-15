// Page blocks in display order (docs/design.md section 8).
// Convention: every block module exports render(plan, fuel, data) -> HTML string.
// A block may also export renderStatic(...), HTML built once (the inputs form).
import * as inputs from './inputs.js';
import * as summary from './summary.js';
import * as strategy from './strategy.js';
import * as course from './course.js';
import * as sections from './sections.js';
import * as fueling from './fueling.js';
import * as contingency from './contingency.js';
import * as weather from './weather.js';
import * as prerace from './prerace.js';
import * as sources from './sources.js';

export const blocks = [
  { id: 'inputs', nav: '輸入', title: '輸入與目標檢查', module: inputs },
  { id: 'summary', nav: '摘要', title: '摘要', module: summary },
  { id: 'strategy', nav: '策略', title: '整體策略', module: strategy },
  { id: 'course', nav: '配速', title: '高度、配速與逐公里表', module: course },
  { id: 'sections', nav: '分段', title: '分段說明', module: sections },
  { id: 'fueling', nav: '補給', title: '補給計畫', module: fueling },
  { id: 'contingency', nav: '意外', title: '意外狀況', module: contingency },
  { id: 'weather', nav: '天氣', title: '天氣', module: weather },
  { id: 'prerace', nav: '賽前', title: '賽前時程', module: prerace },
  { id: 'sources', nav: '來源', title: '資料來源與缺口', module: sources },
];
