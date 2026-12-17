// Block f: fueling. Per-station table and totals, all from the fuel plan.
import { esc, km, time, range, badge, isNum } from '../format.js';
import { simLinkHtml } from '../site-links.js';

const NEED_WEIGHT = '<span class="need">請輸入體重</span>';
const NEED_WEIGHT_HINT = '在上方「輸入」展開選填欄位';

function offered(o) {
  const parts = [];
  if (o.water) parts.push('水');
  if (o.sports) parts.push('運動飲料');
  if (o.sponge) parts.push('海綿');
  if (o.salt) parts.push('鹽');
  if (o.gel) parts.push('大會能量膠');
  const food = Array.isArray(o.food) && o.food.length ? `食物 ${o.food.length} 項：${o.food.slice(0, 3).join('、')}${o.food.length > 3 ? '…' : ''}` : '';
  const extra = [];
  if (o.toilet) extra.push('廁所');
  if (o.medical) extra.push('醫護');
  return [parts.join('、'), food, extra.join('、')].filter(Boolean).join('　');
}

function stationRows(fuel) {
  return fuel.stations
    .map((s) => {
      const drink = s.drink === 'water' ? '水' : '運動飲料';
      return `<tbody class="station${s.gel ? ' has-gel' : ''}">
  <tr class="main">
    <th scope="row" class="num">${esc(km(s.km))}<span class="unit"> km</span></th>
    <td class="num clock">${esc(s.clockTime)}<span class="th-sub">晶片 ${esc(time(s.etaChipSec))}</span></td>
    <td class="drink">${esc(drink)}</td>
    <td class="gel">${s.gel ? '<span class="gel-yes">吃膠</span>' : '<span class="gel-no">—</span>'}</td>
  </tr>
  <tr class="sub"><td colspan="4"><span class="place">${esc(s.place)}</span>${offered(s.official) ? `<span class="offer">大會供應：${esc(offered(s.official))}</span>` : ''}${simLinkHtml({ km: s.km, label: '3D', className: 'sim-link sim-link-small', title: `在 3D 中看 ${km(s.km)} km 的水站` })}</td></tr>
</tbody>`;
    })
    .join('');
}

function total(label, value, conf, sub = '') {
  return `<div class="total"><span class="stat-label">${esc(label)}</span><span class="stat-value num">${value}</span>${sub ? `<span class="stat-sub">${sub}</span>` : ''}${badge(conf)}</div>`;
}

/** The sentence on the gels the organizer gives: where they are (course.aidStations[].gel), or that there are none. */
function officialGels(course) {
  const kms = (course.aidStations ?? []).filter((a) => a.gel).map((a) => a.km);
  if (!kms.length) return '大會沒有供應能量膠，要自己帶。';
  return `能量膠自己帶。${kms.map(km).join('、')} km 有大會能量膠，吃過同款的話可以拿來替代自己的膠。`;
}

/** "膠 44 g＋運動飲料約 14 g（飲料是估計值）。目標 50～60 g/h". */
export function carbSplit(fuel, F) {
  const g = (x) => (isNum(x) ? String(Math.round(x)) : '—');
  const target = fuel.carbTargetIsDefault ? `${F.carbPerHour.range[0]}～${F.carbPerHour.range[1]}` : String(fuel.carbTargetPerHour);
  const fill = fuel.fillKm?.length ? `。碳水不夠，另在 ${fuel.fillKm.map(km).join('、')} km 加膠` : '';
  return `膠 ${g(fuel.carbFromGelsPerHour)} g＋運動飲料約 ${g(fuel.carbFromDrinkPerHour)} g（飲料是估計值）。目標 ${target} g/h${fill}`;
}

export function render(plan, fuel, data) {
  const F = data.params.fueling;
  const gels = fuel.gelKm.map(km).join('、');
  const caf = fuel.caffeineMg;
  const totals = [
    total('能量膠', `${esc(String(fuel.gelCount))}<small> 包</small>`, F.gelCarbG.confidence, `每 ${esc(String(F.gelEveryKm.value))} km 一包，在 ${esc(gels || '—')} km`),
    total('碳水', `${esc(isNum(fuel.carbPerHourActual) ? String(Math.round(fuel.carbPerHourActual)) : '—')}<small> g/h</small>`, F.carbPerHour.confidence, esc(carbSplit(fuel, F))),
    total('水分', `${esc(range(fuel.fluidMlPerHour))}<small> ml/h</small>`, F.fluidMlPerHour.confidence),
    total('鈉', `${esc(range(fuel.sodiumMgPerHour))}<small> mg/h</small>`, F.sodiumMgPerHour.confidence),
    total('咖啡因', caf ? `${esc(String(caf.total))}<small> mg</small>` : NEED_WEIGHT, F.caffeineMgPerKg.confidence, caf ? `${esc(String(F.caffeineMgPerKg.value))} mg/kg，其中賽前 ${esc(String(caf.preRace))} mg` : `${esc(String(F.caffeineMgPerKg.value))} mg/kg。${NEED_WEIGHT_HINT}`),
    total('肝醣超補', fuel.carbLoadGPerDay ? `${esc(range(fuel.carbLoadGPerDay))}<small> g/天</small>` : NEED_WEIGHT, F.carbLoadGPerKgPerDay.confidence, `每公斤體重 ${esc(range(F.carbLoadGPerKgPerDay.value))} g，日期見賽前時程${fuel.carbLoadGPerDay ? '' : `。${NEED_WEIGHT_HINT}`}`),
    total('早餐碳水', fuel.breakfastCarbG ? `${esc(range(fuel.breakfastCarbG))}<small> g</small>` : NEED_WEIGHT, F.breakfastGPerKg.confidence, `每公斤體重 ${esc(range(F.breakfastGPerKg.value, 1))} g${fuel.breakfastCarbG ? '' : `。${NEED_WEIGHT_HINT}`}`),
  ].join('');
  const warns = (fuel.warnings ?? []).length ? `<ul class="notes">${fuel.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : '';
  return `<div class="totals">${totals}</div>
${warns}
<div class="table-wrap" tabindex="0" role="region" aria-label="補給逐站表">
<table class="tbl stations">
  <caption>逐站補給。時間是預計經過時間（大會時鐘，起跑 ${esc(data.course.startClock)}）。${esc(officialGels(data.course))}</caption>
  <thead><tr><th scope="col">公里</th><th scope="col">預計時間</th><th scope="col">喝</th><th scope="col">膠</th></tr></thead>
  ${stationRows(fuel)}
</table>
</div>
${data.strategy.fuelCaution ? `<aside class="callout"><h3>補給量要留意</h3><p>${esc(data.strategy.fuelCaution)}</p></aside>` : ''}`;
}
