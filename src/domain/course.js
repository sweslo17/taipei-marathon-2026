// Course lookups and the 100 m piece grid. Pure functions over parsed course.json.

const EPS = 1e-9;

// Item whose [fromKm, toKm) contains km. The last item also contains its end.
function findRange(items, km) {
  const hit = items.find((it) => km >= it.fromKm - EPS && km < it.toKm - EPS);
  return hit ?? items.at(-1);
}

export const segmentAt = (course, km) => findRange(course.segments, km);
export const sectionAt = (course, km) => findRange(course.sections, km);

/** Grade in percent at km, from course.grades (falls back to segments). */
export function gradeAt(course, km) {
  return findRange(course.grades ?? course.segments, km).gradePct;
}

/** Length-weighted mean of `field` over [fromKm, toKm) for range items. */
export function meanOver(items, fromKm, toKm, field) {
  let acc = 0;
  for (const it of items) {
    const lo = Math.max(fromKm, it.fromKm);
    const hi = Math.min(toKm, it.toKm);
    if (hi > lo) acc += (hi - lo) * it[field];
  }
  return acc / (toKm - fromKm);
}

/**
 * Cut the course into pieces of at most stepKm, aligned to whole km marks.
 * Each piece takes grade and heading at its midpoint.
 */
export function buildPieces(course, stepKm = 0.1) {
  const total = course.distanceKm;
  const pieces = [];
  for (let k = 0; k < total - EPS; k++) {
    const kmEnd = Math.min(k + 1, total);
    const steps = Math.ceil((kmEnd - k) / stepKm - EPS);
    for (let i = 0; i < steps; i++) {
      const fromKm = k + i * stepKm;
      // Last piece ends exactly on the km mark.
      const toKm = i === steps - 1 ? kmEnd : k + (i + 1) * stepKm;
      const midKm = (fromKm + toKm) / 2;
      pieces.push({
        fromKm,
        toKm,
        lenKm: toKm - fromKm,
        midKm,
        kmIndex: k,
        gradePct: gradeAt(course, midKm),
        headingDeg: segmentAt(course, midKm).headingDeg,
      });
    }
  }
  return pieces;
}
