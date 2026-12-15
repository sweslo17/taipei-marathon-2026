// Fueling plan from a race plan. Pure function over the plan and parsed course/params.
import { timeAtKm } from './pace-model.js';
import { formatClock } from './time.js';

const isPos = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;
const EPS = 1e-9;

/** Spread count gels evenly over candidate km values (inclusive ends), one per station. */
export function spreadGels(candidates, count) {
  if (count <= 0) return [];
  if (count >= candidates.length) return [...candidates];
  if (count === 1) return [candidates.at(-1)];
  const first = candidates[0];
  const last = candidates.at(-1);
  const picked = [];
  for (let i = 0; i < count; i++) {
    const ideal = first + ((last - first) * i) / (count - 1);
    // Nearest unused station; ties go to the later one.
    const options = candidates.filter((km) => !picked.includes(km));
    picked.push(options.reduce((best, km) => (Math.abs(km - ideal) <= Math.abs(best - ideal) ? km : best)));
  }
  return picked.sort((a, b) => a - b);
}

/** Build the fuel plan. Weight-based numbers are null when weightKg is missing. */
export function buildFuelPlan(plan, course, params) {
  const F = params.fueling;
  const inp = plan.inputs;
  const warnings = [];
  const hours = plan.targetSec / 3600;
  const carbPerHour = inp.carbPerHour ?? F.carbPerHour.value;
  const gelCarbG = inp.gelCarbG ?? F.gelCarbG.value;
  if (!isPos(carbPerHour) || !isPos(gelCarbG)) throw new RangeError('carbPerHour and gelCarbG must be positive');

  const [fromKm, toKm] = F.gelWindowKm.value;
  const candidates = course.aidStations
    .map((a) => a.km)
    .filter((km) => km >= fromKm - EPS && km <= toKm + EPS);
  let gelCount = Math.ceil((carbPerHour * hours) / gelCarbG - EPS);
  if (gelCount > candidates.length) {
    warnings.push(`需要 ${gelCount} 包能量膠，但 ${fromKm}~${toKm} km 只有 ${candidates.length} 個水站。計畫只排 ${candidates.length} 包，請改用碳水較多的能量膠。`);
    gelCount = candidates.length;
  }
  const gelKm = spreadGels(candidates, gelCount);

  const startClock = course.startClock;
  const stations = course.aidStations.map((a) => {
    const etaChipSec = timeAtKm(plan, a.km);
    const gel = gelKm.includes(a.km);
    return {
      km: a.km,
      place: a.place,
      etaChipSec,
      clockTime: formatClock(startClock, etaChipSec + inp.startDelaySec),
      drink: gel && F.gelWithWater.value ? 'water' : 'sports',
      gel,
      official: a,
    };
  });

  const bw = isPos(inp.weightKg) ? inp.weightKg : null;
  const range = (perKg) => perKg.map((x) => Math.round(x * bw));
  let caffeineMg = null;
  if (bw) {
    const total = Math.round(Math.min(F.caffeineMgPerKg.value * bw, F.caffeineMaxMg.value));
    caffeineMg = { total, preRace: Math.min(total, Math.round(F.caffeinePreRaceMgPerKg.value * bw)) };
  }

  return {
    gelCount,
    carbPerHourActual: (gelCount * gelCarbG) / hours,
    gelKm,
    stations,
    caffeineMg,
    fluidMlPerHour: [...F.fluidMlPerHour.value],
    sodiumMgPerHour: [...F.sodiumMgPerHour.value],
    carbLoadGPerDay: bw ? range(F.carbLoadGPerKgPerDay.value) : null,
    breakfastCarbG: bw ? range(F.breakfastGPerKg.value) : null,
    warnings,
  };
}
