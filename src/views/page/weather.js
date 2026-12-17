// Block h: weather. Race-window hourly table, forecast time, temperature effect, rain gear.
import { esc, num, signedPct, delta, badge, list, isNum, DASH } from '../format.js';
import { weatherWindowOf } from '../../domain/weather-effect.js';

// The hourly table starts one hour before the race window (the time to get to the start) and ends with the window.
const LEAD_HOURS = 1;

const hourBefore = (clock, hours) => `${String(Math.max(0, Number(clock.slice(0, 2)) - hours)).padStart(2, '0')}${clock.slice(2)}`;

/** [from, to] clock texts of the hourly table of a course. */
function tableHours(course) {
  const [from, to] = weatherWindowOf(course);
  return [hourBefore(from, LEAD_HOURS), to];
}

const cell = (v, d = 0) => (isNum(v) ? esc(num(v, d)) : DASH);

function hourRow(h) {
  const sub = (v, label, d = 0, suffix = '') => (isNum(v) ? `<span class="th-sub">${label}${esc(num(v, d))}${suffix}</span>` : '');
  return `<tr>
  <th scope="row" class="num">${esc(h.time)}</th>
  <td class="num">${cell(h.temp_c, 1)}${sub(h.apparent_c, '體感 ', 1)}</td>
  <td class="num">${cell(h.rh)}</td>
  <td class="num">${cell(h.wind_kmh)}${sub(h.gust_kmh, '陣風 ')}</td>
  <td class="num">${h.wind_dir_compass ? esc(h.wind_dir_compass) : DASH}${sub(h.wind_dir_deg, '', 0, '°')}</td>
  <td class="num">${cell(h.precip_prob)}${isNum(h.precip_prob) ? '%' : ''}${sub(h.precip_mm, '', 1, ' mm')}</td>
</tr>`;
}

/** "2026-12-15T10:44:06+08:00" -> "2026-12-15 10:44（台北時間）". Unparsable text is shown as is. */
function fetchedAt(w) {
  const t = w?.fetched_at;
  if (!t) return '無資料';
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(t);
  return m ? `${m[1]} ${m[2]}（${w.timezone === 'Asia/Taipei' ? '台北時間' : esc(w.timezone ?? '')}）` : esc(t);
}

function tempEffect(plan, params) {
  const t = plan.tempEffect;
  if (!t) return `<div class="effect"><h3>氣溫對配速的影響</h3><p><b>無資料</b>。沒有比賽氣溫，無法估計。</p></div>`;
  const dir = t.pct >= 0.05 ? '慢' : t.pct <= -0.05 ? '快' : '差不多';
  return `<div class="effect"><h3>氣溫對配速的影響 ${badge(t.confidence)}</h3>
  <p>比賽氣溫 <b class="num">${esc(num(t.raceTempC, 1))}°C</b>，基準 <span class="num">${esc(num(t.baselineTempC, 1))}°C</span>。估計全程${esc(dir)}
  <b class="num">${esc(signedPct(t.pct))}</b>（約 <span class="num">${esc(delta(t.sec))}</span> 秒）。這只是提醒，目標時間沒有自動調整。</p></div>`;
}

function windNote(plan, params) {
  const { windMs, windFromDeg } = plan.inputs;
  const thr = params.wind.thresholdMs.value;
  if (!isNum(windMs)) return `<p class="muted">風：<b>無資料</b>。</p>`;
  const used = windMs >= thr && isNum(windFromDeg);
  return `<p class="muted">計畫使用的風：<span class="num">${esc(num(windMs, 1))} m/s</span>${isNum(windFromDeg) ? `，從 <span class="num">${esc(num(windFromDeg, 0))}°</span> 吹來` : ''}。${used ? '已依各路段的行進方向加入配速。' : `低於 ${esc(String(thr))} m/s，風沒有計入配速。`} ${badge(params.wind.dragShare.confidence)}</p>`;
}

function cwaLine(w) {
  const d = w?.cwa?.xinyi?.day;
  if (!d || !d.weather) return '';
  const temp = isNum(d.tmin) && isNum(d.tmax) ? `${esc(String(d.tmin))}~${esc(String(d.tmax))}°C` : '';
  const wind = d.wind_dir || isNum(d.wind_ms) ? `${esc(d.wind_dir ?? '')}${isNum(d.wind_ms) ? ` ${esc(String(d.wind_ms))} m/s` : ''}` : '';
  return `<p class="muted">中央氣象署（信義區，${esc(w.cwa.date ?? '')} 白天，${esc(w.cwa.issued ?? '')} 發布）：${esc(d.weather)} ${temp} ${wind}</p>`;
}

export function render(plan, fuel, data) {
  const w = data.weather;
  const [from, to] = tableHours(data.course);
  const rows = (w?.hourly ?? []).filter((h) => h.time >= from && h.time <= to);
  const table = rows.length
    ? `<div class="table-wrap" tabindex="0" role="region" aria-label="比賽時段逐時預報">
<table class="tbl weather">
  <caption>比賽時段逐時預報（${esc(w.race_date ?? '')}，起跑 ${esc(data.course?.startClock ?? w.race_start_local ?? '')}）。雨量是前一小時的量。</caption>
  <thead><tr><th scope="col">時間</th><th scope="col">氣溫<span class="th-sub">°C</span></th><th scope="col">濕度<span class="th-sub">%</span></th><th scope="col">風速<span class="th-sub">km/h</span></th><th scope="col">風向<span class="th-sub">吹來</span></th><th scope="col">降雨<span class="th-sub">% / mm</span></th></tr></thead>
  <tbody>${rows.map(hourRow).join('')}</tbody>
</table>
</div>`
    : `<p class="note"><b>無資料</b>。沒有比賽時段的逐時預報。</p>`;
  const gear = data.strategy.gear ?? {};
  return `<p class="muted">預報資料時間：<b class="num">${fetchedAt(w)}</b>。預報會變，賽前一天更新 data/weather.json 後重新建置。</p>
${table}
${cwaLine(w)}
${tempEffect(plan, data.params)}
${windNote(plan, data.params)}
<div class="rain">
  <h3>下雨的準備</h3>
  ${list(gear.rain, 'checklist')}
  ${gear.rainRunning?.length ? `<h4>雨中跑法</h4>${list(gear.rainRunning, 'points')}` : ''}
</div>`;
}
