// Target time -> per-km plan. The returned plan is the single source for every view and export.
import { buildPieces, meanOver, sectionAt } from './course.js';
import { courseWindow, windFactor, tempEffect } from './weather-effect.js';
import { predict } from './predictor.js';

const EPS = 1e-9;
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

// Quantize seconds to 1/1024 s so chip + delay - chip is exact in floating point.
const q = (sec) => Math.round(sec * 1024) / 1024;

/** Minetti 2002 cost ratio Cr(i)/Cr(0); downhill benefit scaled, grade clamped. */
export function gradeFactor(gradePct, G) {
  const lim = G.maxAbsGradePct.value;
  const i = Math.min(lim, Math.max(-lim, gradePct)) / 100;
  const c = G.minettiCoefficients.value;
  const cr = c.reduce((acc, k) => acc * i + k, 0);
  const ratio = cr / c.at(-1);
  return ratio >= 1 ? ratio : 1 - G.downhillBenefitFactor.value * (1 - ratio);
}

/** Linear fatigue factor at fraction x of the course for slope a. */
export const fatigueFactor = (x, a) => 1 + a * (x - 0.5);

function resolveInputs(inputs, params, weather, course) {
  const P = params.pacing;
  const { targetSec } = inputs;
  const [minT, maxT] = P.targetRangeSec.value;
  if (!isNum(targetSec) || targetSec < minT || targetSec > maxT) {
    throw new RangeError(`targetSec must be ${minT}-${maxT}: ${targetSec}`);
  }
  const startDelaySec = inputs.startDelaySec ?? P.defaultStartDelaySec?.value ?? 60;
  if (!isNum(startDelaySec) || startDelaySec < 0) throw new RangeError(`Invalid startDelaySec: ${startDelaySec}`);
  const secondHalfSlowPct = inputs.secondHalfSlowPct ?? P.secondHalfSlowPct.value;
  const [minS, maxS] = P.secondHalfSlowPct.range;
  if (!isNum(secondHalfSlowPct) || secondHalfSlowPct < minS || secondHalfSlowPct > maxS) {
    throw new RangeError(`secondHalfSlowPct must be ${minS}-${maxS}: ${secondHalfSlowPct}`);
  }
  // undefined -> forecast; explicit null -> no data.
  const win = courseWindow(weather, course);
  const pick = (k) => (inputs[k] !== undefined ? inputs[k] : win[k]);
  return {
    ...inputs,
    targetSec,
    startDelaySec,
    secondHalfSlowPct,
    tempC: pick('tempC'),
    windMs: pick('windMs'),
    windFromDeg: pick('windFromDeg'),
    baselineTempC: inputs.baselineTempC ?? params.temperature.baselineTempC.value,
    gelCarbG: inputs.gelCarbG ?? params.fueling.gelCarbG.value,
  };
}

/** Per-piece cost multipliers without fatigue (grade × wind × start). */
function baseCosts(pieces, inp, params, totalKm) {
  const P = params.pacing;
  const speedMs = (totalKm * 1000) / inp.targetSec;
  return pieces.map((p) => {
    let c = gradeFactor(p.gradePct, params.grade);
    c *= windFactor({ headingDeg: p.headingDeg, windMs: inp.windMs, windFromDeg: inp.windFromDeg, speedMs }, params.wind);
    if (p.midKm < 1) c *= P.startFirstKmFactor.value;
    if (p.midKm < 5) c *= P.startFirst5kFactor.value;
    return c;
  });
}

/**
 * Solve km split times so they sum to targetSec, with no km faster than capPace.
 * Capped km are fixed at the cap; the base pace is re-solved for the rest until stable.
 */
function solveKmTimes(kmCost, kmDist, targetSec, capPace) {
  const fixed = new Array(kmCost.length).fill(null);
  for (;;) {
    let fixedSec = 0;
    let freeCost = 0;
    kmCost.forEach((c, k) => (fixed[k] === null ? (freeCost += c) : (fixedSec += fixed[k])));
    const base = (targetSec - fixedSec) / freeCost;
    let changed = false;
    kmCost.forEach((c, k) => {
      if (fixed[k] === null && (base * c) / kmDist[k] < capPace) {
        fixed[k] = capPace * kmDist[k];
        changed = true;
      }
    });
    if (!changed) return kmCost.map((c, k) => fixed[k] ?? base * c);
  }
}

// Linear interpolation of cumulative chip time on a [{km, cumChipSec}] profile.
function interp(prof, km) {
  if (km <= 0) return 0;
  if (km >= prof.at(-1).km) return prof.at(-1).cumChipSec;
  let lo = 0;
  let hi = prof.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (prof[mid].km <= km) lo = mid;
    else hi = mid;
  }
  const a = prof[lo];
  const b = prof[hi];
  return a.cumChipSec + ((b.cumChipSec - a.cumChipSec) * (km - a.km)) / (b.km - a.km);
}

/** Chip time at distance km, interpolated on plan.profile (100 m resolution). */
export const timeAtKm = (plan, km) => interp(plan.profile, km);

function buildProfile(pieces, pieceSec, quantize) {
  const prof = [{ km: 0, cumChipSec: 0 }];
  let cum = 0;
  pieces.forEach((p, j) => {
    cum += pieceSec[j];
    prof.push({ km: p.toKm, cumChipSec: quantize ? q(cum) : cum });
  });
  return prof;
}

/** Piece times for fatigue slope a: cost-weighted, capped per km, summing to targetSec. */
function solvePieces(pieces, base, a, totalKm, targetSec, capPace) {
  const costs = pieces.map((p, j) => base[j] * fatigueFactor(p.midKm / totalKm, a));
  const nKm = pieces.at(-1).kmIndex + 1;
  const kmCost = new Array(nKm).fill(0);
  const kmDist = new Array(nKm).fill(0);
  pieces.forEach((p, j) => {
    kmCost[p.kmIndex] += costs[j] * p.lenKm;
    kmDist[p.kmIndex] += p.lenKm;
  });
  const kmSec = solveKmTimes(kmCost, kmDist, targetSec, capPace);
  // Spread each km's time over its pieces in proportion to cost.
  return pieces.map((p, j) => (kmSec[p.kmIndex] * costs[j] * p.lenKm) / kmCost[p.kmIndex]);
}

/**
 * Find the fatigue slope whose realized second/first half ratio is 1 + slowPct/100
 * (bisection; the ratio rises with the slope). Returns { pieceSec, slope, clamped }.
 */
function calibrateFatigue(pieces, base, totalKm, targetSec, capPace, slowPct, bound) {
  const halfKm = totalKm / 2;
  const want = 1 + slowPct / 100;
  const run = (a) => {
    const pieceSec = solvePieces(pieces, base, a, totalKm, targetSec, capPace);
    const first = interp(buildProfile(pieces, pieceSec, false), halfKm);
    return { pieceSec, ratio: (targetSec - first) / first };
  };
  let lo = -bound;
  let hi = bound;
  if (run(lo).ratio > want) return { ...run(lo), slope: lo, clamped: true };
  if (run(hi).ratio < want) return { ...run(hi), slope: hi, clamped: true };
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (run(mid).ratio < want) lo = mid;
    else hi = mid;
  }
  const slope = (lo + hi) / 2;
  return { ...run(slope), slope, clamped: false };
}

function kmRows(course, profile, inp, watchFactor) {
  const rows = [];
  const stationKm = course.aidStations.map((a) => a.km);
  const cutoffKm = course.cutoffs.map((c) => c.km);
  const nKm = Math.ceil(course.distanceKm - EPS);
  for (let k = 0; k < nKm; k++) {
    const fromKm = k;
    const toKm = Math.min(k + 1, course.distanceKm);
    // km marks are profile nodes, so these are exact node values.
    const prevCum = interp(profile, fromKm);
    const cumChipSec = interp(profile, toKm);
    const splitSec = cumChipSec - prevCum;
    const distKm = toKm - fromKm;
    const paceSec = splitSec / distKm;
    const overlapping = course.segments.filter((s) => s.toKm > fromKm + EPS && s.fromKm < toKm - EPS);
    const main = overlapping.reduce((best, s) =>
      Math.min(toKm, s.toKm) - Math.max(fromKm, s.fromKm) > Math.min(toKm, best.toKm) - Math.max(fromKm, best.fromKm) ? s : best
    );
    const flags = new Set(overlapping.flatMap((s) => s.flags));
    const inKm = (x) => x > fromKm + EPS && x <= toKm + EPS;
    if (stationKm.some(inKm)) flags.add('aid');
    if (cutoffKm.some(inKm)) flags.add('cutoff');
    rows.push({
      km: k + 1 > course.distanceKm ? course.distanceKm : k + 1,
      distKm,
      paceSec,
      watchPaceSec: paceSec / watchFactor,
      splitSec,
      cumChipSec,
      cumGunSec: cumChipSec + inp.startDelaySec,
      gradePct: meanOver(course.grades, fromKm, toKm, 'gradePct'),
      headingDeg: main.headingDeg,
      sectionId: sectionAt(course, (fromKm + toKm) / 2).id,
      flags: [...flags],
    });
  }
  return rows;
}

function buildWarnings(inp, params, temp, prediction) {
  const w = [];
  const threshold = params.wind.thresholdMs.value;
  if (!isNum(inp.tempC)) w.push('沒有比賽氣溫資料，無法估計氣溫的影響。');
  if (isNum(inp.windMs) && inp.windMs >= threshold && !isNum(inp.windFromDeg)) {
    w.push(`風速 ${inp.windMs.toFixed(1)} m/s 但沒有風向，計畫沒有計算風的影響。`);
  } else if (isNum(inp.windMs) && inp.windMs >= threshold) {
    w.push(`風速 ${inp.windMs.toFixed(1)} m/s，計畫已加入風的影響。風的參數信心度低。`);
  }
  if (temp && temp.pct >= 1) {
    w.push(`比賽氣溫比基準氣溫高，估計慢約 ${temp.pct.toFixed(1)}%（信心度${temp.confidence}）。目標時間沒有自動調整。`);
  }
  if (prediction && inp.targetSec < prediction.predictedSec) {
    const min = Math.round((prediction.predictedSec - inp.targetSec) / 60);
    const model = prediction.method === 'vickers' ? 'Vickers' : 'Riegel';
    w.push(`目標比 ${model} 預測快約 ${min} 分鐘。目標偏積極。`);
  }
  return w;
}

/**
 * Warnings for the cutoffs: the tightest cutoff (gun time) for goal A, and for goal C when only C misses one.
 * @returns {string[]}
 */
export function cutoffWarnings(plan, course, params) {
  const cutoffs = course.cutoffs ?? [];
  if (!cutoffs.length) return [];
  const delay = plan.inputs.startDelaySec;
  const warnSec = params.pacing.cutoffWarnSec.value;
  const tightest = (ratio) => cutoffs
    .map((c) => ({ c, marginSec: c.fromGunSec - (timeAtKm(plan, c.km) * ratio + delay) }))
    .reduce((a, b) => (b.marginSec < a.marginSec ? b : a));
  const where = ({ c }) => `${c.km} km 關門點（${c.clock}）`;
  const a = tightest(1);
  if (a.marginSec < 0) {
    return [`照這個目標和起跑延遲，會在 ${where(a)}關門後約 ${Math.ceil(-a.marginSec / 60)} 分鐘才到。請把目標時間調快，或減少起跑延遲。`];
  }
  const w = [];
  if (a.marginSec < warnSec) {
    const min = Math.floor(a.marginSec / 60);
    w.push(`離 ${where(a)}只剩${min < 1 ? '不到 1' : `約 ${min}`} 分鐘。`);
  }
  const c = tightest(plan.goals.C.targetSec / plan.targetSec);
  if (c.marginSec < 0) w.push(`退到 C 目標時，會超過 ${where(c)}。`);
  return w;
}

/** The 5 km marks below the finish, the halfway point and the finish, in order: 5, 10, ..., 21.0975, ..., 40, 42.195. */
export function checkMarks(totalKm) {
  const marks = [];
  for (let k = 5; k < totalKm - EPS; k += 5) marks.push(k);
  marks.push(totalKm / 2, totalKm);
  return [...new Set(marks)].sort((a, b) => a - b);
}

/** Build the race plan. Throws RangeError on invalid targetSec, startDelaySec or secondHalfSlowPct. */
export function buildPlan(inputs, course, params, weather) {
  const inp = resolveInputs(inputs ?? {}, params, weather, course);
  const P = params.pacing;
  const totalKm = course.distanceKm;
  const watchFactor = P.watchFactor.value;
  const avgPaceSec = inp.targetSec / totalKm;
  const capPace = avgPaceSec * (1 - P.speedCapPct.value / 100);

  const pieces = buildPieces(course);
  const base = baseCosts(pieces, inp, params, totalKm);
  const fatigue = calibrateFatigue(
    pieces, base, totalKm, inp.targetSec, capPace, inp.secondHalfSlowPct, P.fatigueSlopeBound.value
  );
  const profile = buildProfile(pieces, fatigue.pieceSec, true);
  profile[profile.length - 1].cumChipSec = q(inp.targetSec);

  const plan = { inputs: inp, targetSec: inp.targetSec, avgPaceSec, watchFactor, profile };
  plan.km = kmRows(course, profile, inp, watchFactor);

  const at = (km) => q(timeAtKm(plan, km));
  const halfKm = totalKm / 2;
  const fiveKMarks = checkMarks(totalKm);
  plan.fiveK = fiveKMarks.map((km) => {
    const prev = Math.floor((km - EPS) / 5) * 5;
    const cumChipSec = at(km);
    return { km, cumChipSec, cumGunSec: cumChipSec + inp.startDelaySec, avgPaceSec: (cumChipSec - at(prev)) / (km - prev) };
  });

  plan.sections = course.sections.map((s) => {
    const sec = timeAtKm(plan, s.toKm) - timeAtKm(plan, s.fromKm);
    const pace = sec / (s.toKm - s.fromKm);
    return { id: s.id, name: s.name, fromKm: s.fromKm, toKm: s.toKm, avgPaceSec: pace, deltaVsAvgSec: pace - avgPaceSec };
  });

  const firstSec = timeAtKm(plan, halfKm);
  plan.halves = { firstSec, secondSec: inp.targetSec - firstSec };

  const step = P.goalStepPct.value / 100;
  const checkpointsKm = P.goalCheckpointsKm.value;
  plan.goals = Object.fromEntries(
    ['A', 'B', 'C'].map((name, i) => {
      const ratio = 1 + step * i;
      return [name, {
        targetSec: inp.targetSec * ratio,
        checkpoints: checkpointsKm.map((km) => ({ km, cumChipSec: timeAtKm(plan, km) * ratio })),
      }];
    })
  );

  plan.tempEffect = tempEffect(
    { raceTempC: inp.tempC, baselineTempC: inp.baselineTempC, targetSec: inp.targetSec },
    params.temperature
  );
  plan.prediction = predict({ refSec: inp.refSec, weeklyKm: inp.weeklyKm }, params.prediction, totalKm * 1000);
  plan.warnings = [...buildWarnings(inp, params, plan.tempEffect, plan.prediction), ...cutoffWarnings(plan, course, params)];
  if (fatigue.clamped) plan.warnings.push('坡度和風的影響太大，前後半差無法完全符合設定值。');
  return plan;
}
