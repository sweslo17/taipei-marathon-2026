// What the wristband reads from the course: the key marks (with the short text printed in the note column),
// the shaded stretch and the km of the minimal band. They come from course.band:
//   { marks: [{ km, tag }], shade: { fromKm, toKm, label } | null, minimalKms: [km, ...] }
// A course without a band field gets the full marathon values, but only when it is long enough to hold all of them:
// a shorter course then gets no marks and no shade. A mark or a km past the finish is left out.
import { MARATHON_KM } from '../../domain/band-config.js';

const EPS = 1e-9;

/** The full marathon values (the course data before the band field existed). */
export const DEFAULT_BAND = {
  marks: [
    { km: 20.4, tag: '環東起' },
    { km: 26.5, tag: '環東終' },
  ],
  shade: { fromKm: 20.4, toKm: 26.5, label: '環東' },
  minimalKms: [10, 21.0975, 30, 40, 42.195],
};

const inside = (km, total) => Number.isFinite(km) && km > 0 && km <= total + EPS;

/**
 * The band values of a course, cleaned: marks sorted by km, nothing past the finish.
 * @returns {{ marks: {km: number, tag: string}[], shade: {fromKm: number, toKm: number, label: string} | null, minimalKms: number[] }}
 */
export function bandOf(course) {
  const total = course?.distanceKm ?? MARATHON_KM;
  const given = course?.band;
  const source = given ?? (total >= MARATHON_KM - EPS ? DEFAULT_BAND : { minimalKms: DEFAULT_BAND.minimalKms });
  const shade = source.shade;
  const kms = (source.minimalKms?.length ? source.minimalKms : DEFAULT_BAND.minimalKms).filter((k) => inside(k, total));
  return {
    marks: (source.marks ?? []).filter((m) => inside(m.km, total) && m.tag).sort((a, b) => a.km - b.km),
    shade: shade && shade.fromKm >= 0 && shade.toKm > shade.fromKm && inside(shade.toKm, total) ? shade : null,
    minimalKms: [...kms].sort((a, b) => a - b),
  };
}

/** The shaded stretch as { fromKm, toKm }, or null. */
export const shadeRange = (course) => {
  const s = bandOf(course).shade;
  return s ? { fromKm: s.fromKm, toKm: s.toKm } : null;
};

/** The name of the key marks in a legend or a label: "環東起訖", or the tags themselves when there is no shaded stretch. "" for none. */
export function markNames(band) {
  if (band.shade?.label) return `${band.shade.label}起訖`;
  return band.marks.map((m) => m.tag).join('、');
}
