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

/** Aid station km inside [fromKm, toKm]. */
const inWindow = (kms, fromKm, toKm) => kms.filter((km) => km >= fromKm - EPS && km <= toKm + EPS);

/** True when km lies on the every-`stepKm` rhythm that starts at fromKm. */
const onRhythm = (km, fromKm, stepKm) => {
  const n = (km - fromKm) / stepKm;
  return Math.abs(n - Math.round(n)) * stepKm < 1e-6;
};

/**
 * Gel stations: a fixed rhythm (one gel every gelEveryKm from the window start), plus fill gels
 * only when gels and sports drink together stay below the carb target.
 * Carbs of a gel set = gels × gelCarbG + (aid stations without a gel) × drinkCarbG.
 * Returns { gelKm, rhythmKm, fillKm, short } where short means even every window station is not enough.
 */
export function pickGelStations({ stationKms, fromKm, toKm, everyKm, gelCarbG, drinkCarbG, targetG }) {
  const windowKm = inWindow(stationKms, fromKm, toKm);
  const rhythmKm = windowKm.filter((km) => onRhythm(km, fromKm, everyKm));
  const rest = windowKm.filter((km) => !rhythmKm.includes(km));
  const carbs = (gels) => gels * gelCarbG + (stationKms.length - gels) * drinkCarbG;
  for (let k = 0; k <= rest.length; k++) {
    if (carbs(rhythmKm.length + k) >= targetG - EPS) {
      const fillKm = spreadGels(rest, k);
      return { gelKm: [...rhythmKm, ...fillKm].sort((a, b) => a - b), rhythmKm, fillKm, short: false };
    }
  }
  return { gelKm: [...windowKm], rhythmKm, fillKm: [...rest], short: true };
}

/** Build the fuel plan. Weight-based numbers are null when weightKg is missing. */
export function buildFuelPlan(plan, course, params) {
  const F = params.fueling;
  const inp = plan.inputs;
  const warnings = [];
  const hours = plan.targetSec / 3600;
  // Fill gels start below this g/h (gels + sports drink). Without the runner's own value, the
  // lower end of the research range: the 5 km rhythm already lands inside 50~60 g/h for most targets.
  const carbTargetIsDefault = inp.carbPerHour == null;
  const carbTargetPerHour = inp.carbPerHour ?? F.carbPerHour.range[0];
  const gelCarbG = inp.gelCarbG ?? F.gelCarbG.value;
  const drinkCarbPerStationG = F.sportsDrinkCarbPerStationG.value;
  if (!isPos(carbTargetPerHour) || !isPos(gelCarbG)) throw new RangeError('carbPerHour and gelCarbG must be positive');

  const [fromKm, toKm] = F.gelWindowKm.value;
  const stationKms = course.aidStations.map((a) => a.km);
  const { gelKm, rhythmKm, fillKm, short } = pickGelStations({
    stationKms,
    fromKm,
    toKm,
    everyKm: F.gelEveryKm.value,
    gelCarbG,
    drinkCarbG: drinkCarbPerStationG,
    targetG: carbTargetPerHour * hours,
  });
  if (short) {
    warnings.push(`就算 ${fromKm}～${toKm} km 的 ${gelKm.length} 個水站都吃膠，加上運動飲料也到不了每小時 ${carbTargetPerHour} g。計畫只排 ${gelKm.length} 包，請改用碳水較多的能量膠。`);
  }
  const gelCount = gelKm.length;
  const carbFromGelsPerHour = (gelCount * gelCarbG) / hours;
  const carbFromDrinkPerHour = ((stationKms.length - gelCount) * drinkCarbPerStationG) / hours;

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
    carbPerHourActual: carbFromGelsPerHour + carbFromDrinkPerHour,
    carbFromGelsPerHour,
    carbFromDrinkPerHour,
    drinkCarbPerStationG,
    carbTargetPerHour,
    carbTargetIsDefault,
    gelKm,
    rhythmKm,
    fillKm,
    stations,
    caffeineMg,
    fluidMlPerHour: [...F.fluidMlPerHour.value],
    sodiumMgPerHour: [...F.sodiumMgPerHour.value],
    carbLoadGPerDay: bw ? range(F.carbLoadGPerKgPerDay.value) : null,
    breakfastCarbG: bw ? range(F.breakfastGPerKg.value) : null,
    warnings,
  };
}
