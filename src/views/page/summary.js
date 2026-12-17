// Block b: summary strip. Target, marker pace, watch pace, halves, A/B/C goals.
import { esc, time, pace, km, num, badge, halfwayLabel } from '../format.js';
import { avgWatchPaceSec } from '../../domain/plan-queries.js';
import { simLinkHtml } from '../site-links.js';

const GOAL_NAMES = ['A', 'B', 'C'];

function stat(label, value, sub = '', cls = '') {
  return `<div class="stat ${cls}"><span class="stat-label">${esc(label)}</span><span class="stat-value num">${value}</span>${sub ? `<span class="stat-sub">${sub}</span>` : ''}</div>`;
}

function goalsTable(plan, data) {
  const step = data.params.pacing.goalStepPct.value;
  const head = GOAL_NAMES.map((g, i) => `<th scope="col">${g}${i ? `<span class="th-sub">+${num(step * i, 1)}%</span>` : '<span class="th-sub">輸入值</span>'}</th>`).join('');
  const halfKm = data.course.distanceKm / 2;
  const marks = plan.goals.A.checkpoints.map((c, i) => {
    const label = Math.abs(c.km - halfKm) < 0.01 ? halfwayLabel(data.course.distanceKm) : `${km(c.km)} km`;
    const cells = GOAL_NAMES.map((g) => `<td class="num">${esc(time(plan.goals[g].checkpoints[i]?.cumChipSec))}</td>`).join('');
    return `<tr><th scope="row">${esc(label)}</th>${cells}</tr>`;
  });
  const finish = GOAL_NAMES.map((g) => `<td class="num strong">${esc(time(plan.goals[g].targetSec))}</td>`).join('');
  return `<table class="tbl goals">
  <caption>A／B／C 目標的檢查點（晶片時間）</caption>
  <thead><tr><th scope="col">檢查點</th>${head}</tr></thead>
  <tbody>${marks.join('')}<tr class="finish"><th scope="row">終點 ${esc(km(plan.km.at(-1).km))} km</th>${finish}</tr></tbody>
</table>`;
}

/** @returns {string} HTML */
export function render(plan, fuel, data) {
  const last = plan.km.at(-1);
  const watchPct = `${num((plan.watchFactor - 1) * 100, 1)}%`;
  const conf = data.params.pacing.watchFactor.confidence;
  const delay = plan.inputs.startDelaySec;
  const watchKm = num(data.course.distanceKm * plan.watchFactor, 1); // what the watch shows at the finish
  return `<div class="stats">
  ${stat('目標晶片時間', esc(time(plan.targetSec)), `大會時間 ${esc(time(last.cumGunSec))}（起跑延遲 ${esc(String(Math.round(delay)))} 秒）`, 'stat-main')}
  ${stat('公里牌均速', `${esc(pace(plan.avgPaceSec))}<small>/km</small>`, '照公里牌算，手環用這個')}
  ${stat('手錶均速', `${esc(pace(avgWatchPaceSec(plan)))}<small>/km</small>`, '手錶上看的配速')}
  ${stat('前半 / 後半', `${esc(time(plan.halves.firstSec))}<span class="slash"> / </span>${esc(time(plan.halves.secondSec))}`, `設定後半慢 ${esc(String(plan.inputs.secondHalfSlowPct))}%`)}
</div>
<p class="note">手錶在這個賽道通常多量約 ${esc(watchPct)}（全程顯示約 ${esc(watchKm)} km），所以手錶配速 = 公里牌配速 ÷ ${esc(String(plan.watchFactor))}，比公里牌快幾秒才會準時過每個公里牌。${badge(conf)}</p>
${goalsTable(plan, data)}
<p class="note muted">B、C 是 A 目標的整條曲線等比放慢。落後 A 目標時用它們決定下一個目標，細節見「意外狀況」。</p>
<div class="sim-cta">${simLinkHtml({ label: '開始 3D 試跑', className: 'btn btn-accent btn-large', title: '用目前的計畫，在 3D 地圖上跑一遍全程' })}<span class="muted small">用你現在的目標時間，在 3D 賽道上跑一遍：看每一段的路況、水站和該吃膠的地方。</span></div>`;
}
