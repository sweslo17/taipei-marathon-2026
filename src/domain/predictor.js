// Race time prediction from a reference result (Riegel, and Vickers & Vertosick 2016 Model 1 for the marathon).
// params.prediction.reference names the reference race: a half marathon for the full, a 10 km for the half.

const MARATHON_M = 42195;
const isPos = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;

/** Riegel: t2 = t1 · (d2/d1)^k. */
export const riegel = (t1Sec, d1M, d2M, k) => t1Sec * (d2M / d1M) ** k;

/**
 * Predict the race time from refSec (the reference result) and weeklyKm.
 * The Vickers model is for the marathon only (reference.vickers): it needs weeklyKm too.
 * Otherwise the prediction is Riegel alone.
 * @param {{ refSec?: number, weeklyKm?: number }} inputs
 * @param {object} P params.prediction
 * @param {number} [raceM] race distance in metres
 * @returns {{ method: 'vickers'|'riegel', predictedSec: number, riegelSec: number, vickersSec: number|null } | null}
 *   null when an input is missing or not valid
 */
export function predict({ refSec, weeklyKm }, P, raceM = MARATHON_M) {
  const ref = P.reference.value;
  if (!isPos(refSec)) return null;
  const riegelSec = riegel(refSec, ref.distanceM, raceM, P.riegelK.value);
  if (!ref.vickers) return { method: 'riegel', predictedSec: riegelSec, riegelSec, vickersSec: null };
  if (!isPos(weeklyKm)) return null;
  const vRiegel = MARATHON_M / riegel(refSec, ref.distanceM, MARATHON_M, P.vickersRiegelK.value);
  const miles = weeklyKm / P.kmPerMile.value;
  const vMarathon =
    P.vickersIntercept.value + P.vickersRiegelCoef.value * vRiegel + P.vickersMileageCoef.value * (miles / 10);
  const vickersSec = MARATHON_M / vMarathon;
  return { method: 'vickers', predictedSec: vickersSec, riegelSec, vickersSec };
}
