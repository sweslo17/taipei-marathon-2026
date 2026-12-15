// Marathon time prediction from a half-marathon result (Riegel and Vickers & Vertosick 2016 Model 1).

const MARATHON_M = 42195;
const HALF_M = 21097.5;
const isPos = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;

/** Riegel: t2 = t1 · (d2/d1)^k. */
export const riegel = (t1Sec, d1M, d2M, k) => t1Sec * (d2M / d1M) ** k;

/**
 * Predict marathon time from halfSec and weeklyKm.
 * Returns { vickersSec, riegelSec } or null when an input is missing or invalid.
 */
export function predict({ halfSec, weeklyKm }, P) {
  if (!isPos(halfSec) || !isPos(weeklyKm)) return null;
  const riegelSec = riegel(halfSec, HALF_M, MARATHON_M, P.riegelK.value);
  const vRiegel = MARATHON_M / riegel(halfSec, HALF_M, MARATHON_M, P.vickersRiegelK.value);
  const miles = weeklyKm / P.kmPerMile.value;
  const vMarathon =
    P.vickersIntercept.value + P.vickersRiegelCoef.value * vRiegel + P.vickersMileageCoef.value * (miles / 10);
  return { vickersSec: MARATHON_M / vMarathon, riegelSec };
}
