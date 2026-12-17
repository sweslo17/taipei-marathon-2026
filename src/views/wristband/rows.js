// Rows of a wristband: which km values a band lists, and what each row carries.
//
// A row is { km, label, place, note, sec, secB, paceSec, gelKm, inShade }. Every number comes from the plan
// (cumulative times, stretch pace) or the fuel plan (gel km); this file only picks km values and attaches them.
// The builder (band-builder.js) lays the rows out. The configuration is described in domain/band-config.js.
import { timeAtKm } from '../../domain/pace-model.js';
import { stretch, goalSecAtKm, gradeMarks } from '../../domain/plan-queries.js';
import { inRange, kmLabel } from './parts.js';
import { bandOf, shadeRange } from './band-course.js';

const EPS = 1e-9;
// Marks closer than this (km) count as the same place.
const SAME_PLACE_KM = 0.05;
// Climbs at least this steep (percent) get the uphill note.
const UPHILL_PCT = 2;
const EVERY_KM = 1;
const EVERY_FIVE_KM = 5;

/** The names of the two places every course has. The other marks (the start and end of a bridge or a viaduct) come from course.band. */
export const TAG = { half: '半程', finish: '終點' };
const NOTE = { check: '檢查', uphill: '上坡' };

const total = (course) => course.distanceKm;
const half = (course) => course.distanceKm / 2;

function multiples(step, course) {
  const out = [];
  for (let k = step; k < total(course) - EPS; k += step) out.push(k);
  return out;
}

/** Sort km values and merge the ones at the same place (the first one stays). */
function mergeKms(kms) {
  const out = [];
  for (const km of [...kms].sort((a, b) => a - b)) {
    if (out.length === 0 || km - out.at(-1) >= SAME_PLACE_KM) out.push(km);
  }
  return out;
}

/** A typed km that is within a few metres of the half marathon or the finish is that place exactly. */
function snap(km, course) {
  for (const place of [half(course), total(course)]) if (Math.abs(km - place) < SAME_PLACE_KM) return place;
  return km;
}

/**
 * The km values of a band. rows is one of ROW_MODES (domain/band-config.js).
 * 'gel' lists the planned gel km of the fuel plan. 'list' lists config.kms (km values the runner typed).
 */
export function markKms(config, course, fuel) {
  const named = [half(course), total(course)];
  switch (config.rows) {
    case 'km':
      return mergeKms([...multiples(EVERY_KM, course), ...named]);
    case '5k':
      return mergeKms([...multiples(EVERY_FIVE_KM, course), ...named]);
    case 'key':
      return mergeKms([...multiples(EVERY_FIVE_KM, course), ...named, ...bandOf(course).marks.map((m) => m.km)]);
    case 'gel':
      return mergeKms(fuel.gelKm);
    case 'list':
      return mergeKms(config.kms.map((km) => snap(km, course)));
    default:
      throw new RangeError(`unknown rows mode: ${config.rows}`);
  }
}

/**
 * Gels that belong to each mark: the gels from that mark up to (not including) the next mark.
 * Gels before the first mark go to the first mark, so every planned gel shows on exactly one row.
 */
function assignGels(kms, gelKm) {
  return kms.map((k, i) => {
    const next = kms[i + 1];
    return gelKm.filter((g) => (i === 0 || g >= k - EPS) && (next === undefined || g < next - EPS));
  });
}

/** The name of the place a row is at (finish, halfway, or a key mark of course.band), or ''. */
function placeOf(km, course) {
  const at = (place) => Math.abs(km - place) < SAME_PLACE_KM;
  if (at(total(course))) return TAG.finish;
  if (at(half(course))) return TAG.half;
  return bandOf(course).marks.find((m) => at(m.km))?.tag ?? '';
}

/** A plan checkpoint at this row, else an uphill in the stretch before it, else ''. */
function extraNoteOf(km, prevKm, { checkpointKms, climbs }) {
  if (checkpointKms.some((k) => Math.abs(km - k) < SAME_PLACE_KM)) return NOTE.check;
  if (climbs.some((c) => c.fromKm > prevKm + EPS && c.fromKm <= km + EPS)) return NOTE.uphill;
  return '';
}

/**
 * Rows for the km values. paceSec is the watch pace of the stretch from the previous row (the start for the
 * first row) to this row. secB is the cumulative time of goal B. gelKm lists the gels due before the next row.
 * place is the name of the place (半程, 終點, or a mark of course.band such as 環東起). note is the place, or with extraNotes also a plan
 * checkpoint (檢查) or an uphill before the row (上坡): one short text per row.
 */
function buildRows(kms, plan, fuel, course, { extraNotes = true } = {}) {
  const shade = shadeRange(course);
  const ctx = {
    course,
    checkpointKms: plan.goals.A.checkpoints.map((c) => c.km),
    climbs: gradeMarks(course, UPHILL_PCT).filter((g) => g.dir === 'up'),
  };
  const gels = assignGels(kms, fuel.gelKm);
  return kms.map((km, i) => {
    const prevKm = i === 0 ? 0 : kms[i - 1];
    const place = placeOf(km, course);
    return {
      km,
      label: kmLabel(km),
      place,
      note: place || (extraNotes ? extraNoteOf(km, prevKm, ctx) : ''),
      sec: timeAtKm(plan, km),
      secB: goalSecAtKm(plan, 'B', km),
      paceSec: stretch(plan, prevKm, km).watchPaceSec,
      gelKm: gels[i],
      inShade: inRange(shade, km),
    };
  });
}

/** Rows of a configuration: markKms, then buildRows. config.notes 'place' keeps the notes to place names. */
export const rowsFor = (config, plan, fuel, course) =>
  buildRows(markKms(config, course, fuel), plan, fuel, course, { extraNotes: config.notes !== 'place' });
