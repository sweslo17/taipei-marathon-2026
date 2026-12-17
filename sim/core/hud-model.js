// HUD view-model: everything the heads-up display shows at one km, as plain values and strings.
// Pure: it reads the plan, the fuel plan and the course data; it never touches the DOM.
import { segmentAt, sectionAt, gradeAt } from '../../src/domain/course.js';
import { formatPace, formatTime, parseTime } from '../../src/domain/time.js';
import { signedPct } from '../../src/views/format.js';
import { chipSecAtKm } from './playback.js';
import { nextAidStation } from './lookup.js';
import { stationSpec, contentsLine, planText } from './aid-signs.js';
import { clamp } from './geo.js';

const DECK_SHOWN_MIN_M = 3; // below this the running surface is "at ground level"
/** A grade of this size (percent, up or down) is a climb or a descent worth a word: the grade cues and the colour of the grade on a phone. */
export const NOTABLE_GRADE_PCT = 2;

/** 'up' on a climb, 'down' on a descent, 'flat' otherwise. */
export const slopeOf = (gradePct) => (gradePct >= NOTABLE_GRADE_PCT ? 'up' : gradePct <= -NOTABLE_GRADE_PCT ? 'down' : 'flat');

/** "中山北路四段（快車道內側兩線）" -> "中山北路四段": the road without its note, for the one-line HUD of a phone. */
export const roadShortOf = (road) => road.replace(/（.*?）/g, '').trim() || road;

const pad2 = (n) => String(n).padStart(2, '0');

/** Seconds since midnight -> "HH:MM:SS" (wraps past 24 h). */
export function clockText(sec) {
  const t = Math.round(sec) % 86400;
  return `${pad2(Math.floor(t / 3600))}:${pad2(Math.floor((t % 3600) / 60))}:${pad2(t % 60)}`;
}

/** 350 m under a km, otherwise 1.2 km. Rounded to 10 m so the text does not flicker. */
export function distanceText(distKm) {
  return distKm < 1 ? `${Math.max(10, Math.round((distKm * 1000) / 10) * 10)} 公尺` : `${distKm.toFixed(1)} 公里`;
}

/** "12.3 / 21.0975 公里": the position of the scrubber and the length of the course. */
export const scrubText = (km, totalKm) => `${km.toFixed(1)} / ${totalKm} 公里`;

/**
 * The finish banner: the plan's finish time. Chip time runs from the start line, gun time from the starting gun
 * (the plan's start delay later: the walk from the pen to the line), and the clock is the time of day at the finish line.
 */
export function finishSummary({ plan, course }) {
  const chipSec = chipSecAtKm(plan, course.distanceKm);
  const delaySec = plan.inputs.startDelaySec;
  return {
    title: '完賽！',
    chipText: formatTime(chipSec),
    gunText: formatTime(chipSec + delaySec),
    delayText: formatTime(delaySec),
    clockText: clockText(parseTime(course.startClock) + delaySec + chipSec),
  };
}

/**
 * @param {{ km: number, plan: object, fuel: object, course: object, strategy: object, deckM?: number }} input
 *   deckM: running-surface height above ground at km (from the route); optional.
 */
export function buildHud({ km: rawKm, plan, fuel, course, strategy, deckM = 0 }) {
  const km = clamp(rawKm, 0, course.distanceKm);
  const row = plan.km[Math.min(Math.floor(km), plan.km.length - 1)];
  const section = sectionAt(course, km);
  const chipSec = chipSecAtKm(plan, km);
  const gunSec = parseTime(course.startClock) + plan.inputs.startDelaySec + chipSec;
  const grade = gradeAt(course, km);
  const aid = nextAidStation(fuel.stations, km);
  const spec = aid && stationSpec(aid.station);

  return {
    km,
    kmText: km.toFixed(2),
    progress: km / course.distanceKm,
    road: segmentAt(course, km).road,
    roadShort: roadShortOf(segmentAt(course, km).road),
    sectionId: section.id,
    sectionName: section.name,
    headline: strategy.sections[section.id]?.headline ?? '',
    paceText: formatPace(row.paceSec),
    watchPaceText: formatPace(row.watchPaceSec),
    chipText: formatTime(chipSec),
    clockText: clockText(gunSec),
    gradePct: grade,
    gradeText: signedPct(grade),
    slope: slopeOf(grade),
    deckM,
    deckText: deckM >= DECK_SHOWN_MIN_M ? `高架 +${Math.round(deckM)} 公尺` : '',
    nextAid: aid && {
      km: aid.station.km,
      place: aid.station.place,
      distText: distanceText(aid.distKm),
      gel: aid.gel,
      clockText: aid.station.clockTime,
      text: aid.gel ? `吃能量膠＋${spec.plan.drinkText}` : `不吃膠，${spec.plan.drinkText}`,
      planText: planText(spec),
      itemsText: contentsLine(spec),
      officialGel: spec.officialGel,
    },
  };
}
