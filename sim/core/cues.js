// Running captions: the reminder for "now" and the next one with its distance, built from data we already have
// (strategy points, bottlenecks, aid stations and the fuel plan, grades, goal checkpoints, landmarks, cheer spots).
// Pure functions. The wording comes from the data files; this module only cuts and joins it.
import { formatTime } from '../../src/domain/time.js';
import { distanceText, NOTABLE_GRADE_PCT } from './hud-model.js';
import { stationSpec, captionText, planText } from './aid-signs.js';
import { abbreviate } from './text-fit.js';
import { phoneForm, plainForm } from './cue-short.js';

export { abbreviate };

export const PRIORITY = { turnaround: 0, final: 0, strategy: 1, bottleneck: 2, aid: 3, checkpoint: 4, grade: 5, landmark: 6, cheer: 7, general: 9 };
export const MAX_NOW_CHARS = 52;
export const MAX_NEXT_CHARS = 30;
const LONG_RANGE_KM = 1.5; // a km range longer than this is a "keep in mind" note, not a place
const AID_APPROACH_KM = 0.3; // the aid station caption starts this far before the table
const HOLD_KM = { min: 0.3, max: 0.9 }; // how long a place-bound cue stays as "now" after its start
const ROTATE_KM = 0.9; // a general note changes after this many km

const LEADING_KM = /^(?:約\s*)?(\d+(?:\.\d+)?)(?:\s*[~～–-]\s*(\d+(?:\.\d+)?))?\s*(?:公里|K|km)\s*/i;

/** Text that cannot stand without its km phrase ("14.1 公里後全馬走…", "26.8 公里是 180 度折返"). */
const NEEDS_KM_PHRASE = /^(後|起|是|有|在|往|轉向|的|開始|檢查|（)/;

/**
 * "26.0~26.5 公里下匝道，…" -> { fromKm: 26, toKm: 26.5, rest: "下匝道，…" }; null when the text has no leading km.
 * rest keeps the km phrase when the text would not read without it.
 */
export function parseLeadingKm(text) {
  const m = LEADING_KM.exec(text);
  if (!m) return null;
  const from = Number(m[1]);
  const to = m[2] === undefined ? from : Number(m[2]);
  const rest = text.slice(m[0].length).replace(/^[：:，,、]/, '');
  return { fromKm: from, toKm: Math.max(from, to), rest: NEEDS_KM_PHRASE.test(rest) ? text : rest };
}

const cue = (kind, km, endKm, text, extra = {}) => ({ kind, priority: PRIORITY[kind], km, endKm: Math.max(km, endKm), text, ...extra });

/** The stretch a note without a leading km applies to: a road it names, "第 N 公里", "從 N 公里開始", "最後", else its whole section. */
export function rangeOfNote(raw, section, course) {
  const first = /第\s*(\d+(?:\.\d+)?)\s*公里/.exec(raw);
  if (first) return { from: Math.max(section.fromKm, Number(first[1]) - 1), to: Math.min(section.toKm, Number(first[1])) };
  const from = /從\s*(\d+(?:\.\d+)?)\s*公里開始/.exec(raw);
  if (from) return { from: Number(from[1]), to: section.toKm };
  if (raw.startsWith('最後')) return { from: Math.max(section.fromKm, section.toKm - 1.2), to: section.toKm };
  const roadOf = (seg) => seg.road.replace(/[（(].*$/, '').replace(/[一二三四五六七八九十]段.*$/, '');
  const named = course.segments
    .filter((seg) => seg.toKm > section.fromKm && seg.fromKm < section.toKm)
    .map((seg) => ({ seg, base: roadOf(seg) }))
    .filter(({ base }) => base.length >= 3 && raw.includes(base));
  if (named.length) {
    const base = named.sort((a, b) => b.base.length - a.base.length)[0].base;
    const segs = named.filter((n) => n.base === base).map((n) => n.seg);
    return { from: Math.min(...segs.map((x) => x.fromKm)), to: Math.max(...segs.map((x) => x.toKm)) };
  }
  return { from: section.fromKm, to: section.toKm };
}

function strategyCues(strategy, course) {
  const out = [];
  for (const section of course.sections) {
    const points = strategy.sections?.[section.id]?.points ?? [];
    const general = [];
    for (const raw of points) {
      const lead = parseLeadingKm(raw);
      if (!lead || lead.fromKm < section.fromKm - 0.01 || lead.fromKm > section.toKm + 0.01) {
        general.push(raw);
        continue;
      }
      const long = lead.toKm - lead.fromKm > LONG_RANGE_KM;
      out.push(cue(long ? 'general' : 'strategy', lead.fromKm, lead.toKm, lead.rest || raw, { raw, fromKm: lead.fromKm, toKm: lead.toKm, section: section.id }));
    }
    for (const raw of general) {
      const { from, to } = rangeOfNote(raw, section, course);
      out.push(cue('general', from, to, raw, { raw, section: section.id }));
    }
  }
  return out;
}

/** "總統府（右側）"; a name that already has brackets gets a comma: "麗正門（南門），右側". */
const nameWithSide = (lm) => (/（/.test(lm.name) ? `${lm.name}，${sideText(lm)}` : `${lm.name}（${sideText(lm)}）`);
const sideText = (lm) => (lm.distM > 300 ? `${lm.side === 'left' ? '左' : '右'}側遠處` : `${lm.side === 'left' ? '左' : '右'}側`);

/**
 * All cues of the course, sorted by km.
 * @param {object} p
 * @param {object} p.strategy data/strategy.json
 * @param {object} p.course data/course.json
 * @param {object} p.fuel buildFuelPlan() result (stations with gel flags)
 * @param {object} p.plan buildPlan() result (goals with checkpoints)
 * @param {Array} [p.landmarks] placed landmarks; only those with a model become cues
 * @param {Array} [p.cheerSpots]
 * @param {Array} [p.turnarounds] route points of kind turnaround or floodgate ({ km, kind, name })
 * @param {string} [p.race] 'full' (default) or 'half': picks the curated short wording of the prose notes (cue-short.js)
 */
export function buildCues({ strategy, course, fuel, plan, landmarks = [], cheerSpots = [], turnarounds = [], race }) {
  const cues = strategyCues(strategy, course);
  const strategyAt = (km, tol) => cues.some((c) => c.kind === 'strategy' && Math.abs(c.km - km) <= tol);

  for (const b of course.bottlenecks) {
    if (strategyAt(b.fromKm, 0.25) && b.issue.length > 12 && b.toKm - b.fromKm > 3) continue;
    cues.push(cue('bottleneck', b.fromKm, b.toKm, `留意：${b.issue}`, { long: b.toKm - b.fromKm > LONG_RANGE_KM }));
  }
  for (const s of fuel.stations) {
    // The same contents as the sign over the station, and the caption comes before the table, so the runner can choose in time.
    cues.push(cue('aid', Math.max(0, s.km - AID_APPROACH_KM), s.km + 0.1, captionText(stationSpec(s)), { stationKm: s.km, gel: s.gel, planText: planText(stationSpec(s)), whole: true }));
  }
  const goal = plan.goals?.A;
  for (const c of goal?.checkpoints ?? []) {
    const timeText = formatTime(c.cumChipSec);
    const label = `A 目標 ${timeText}`;
    const km = Number(c.km.toFixed(1));
    const same = cues.find((x) => x.kind === 'strategy' && Math.abs(x.km - c.km) <= 0.05 && /檢查/.test(x.text));
    if (same) Object.assign(same, { text: `${km} 公里檢查點（${label}）：${same.text.replace(/^.*?檢查[：:]?/, '')}`, timeText });
    else cues.push(cue('checkpoint', c.km, c.km + 0.2, `${km} 公里檢查點：${label}`, { timeText }));
  }
  for (const g of course.grades) {
    if (Math.abs(g.gradePct) < NOTABLE_GRADE_PCT || strategyAt(g.fromKm, 0.25)) continue;
    cues.push(cue('grade', g.fromKm, g.toKm, `${g.gradePct > 0 ? '上坡' : '下坡'}：${g.name}，約 ${Math.abs(g.gradePct)}%`, { gradePct: g.gradePct, placeName: g.name }));
  }
  for (const t of turnarounds) {
    if (strategyAt(t.km, 0.6)) continue;
    cues.push(cue('turnaround', t.km - 0.05, t.km + 0.15, `${t.kind === 'turnaround' ? '折返點' : '水門'}：${t.name}`, { turnKind: t.kind, placeName: t.name }));
  }
  const total = course.distanceKm;
  cues.push(cue('final', total - 1, total, '最後 1 公里'));
  for (const lm of landmarks) {
    if (!lm.hasModel || lm.kind === 'arch' || lm.id === 'city-hall') continue;
    cues.push(cue('landmark', lm.km - 0.1, lm.km + 0.2, nameWithSide(lm), { landmarkId: lm.id, placeKm: lm.km }));
  }
  for (const s of cheerSpots) cues.push(cue('cheer', s.fromKm, Math.min(s.toKm, s.fromKm + 0.8), `加油區：${s.name}`, { cheerId: s.id }));

  for (const c of cues) Object.assign(c, phoneForm(c, race)); // short, brief, tone, icon: the phone caption band reads these
  return cues.sort((a, b) => a.km - b.km || a.priority - b.priority);
}

/** True when a cue is a place-bound reminder (not a long-range note that rotates). */
const isPlace = (c) => c.kind !== 'general' && !c.long;

function holdEnd(c) {
  return Math.min(Math.max(c.endKm, c.km + HOLD_KM.min), c.km + HOLD_KM.max);
}

/** The caption at the finish line, while the fireworks go off. */
export const FINISH_CAPTION = { now: { text: '抵達終點，恭喜完賽！', kind: 'final', short: '抵達終點，完賽！', brief: '抵達終點', bare: '抵達終點', tone: 'urgent', icon: 'flag' }, next: null };

/**
 * What to show at km.
 * @returns {{ now: { text, kind, short, tone, icon } | null, next: { text, kind, short, brief, bare, tone, icon, distKm, distText } | null }}
 *   text is the long form (wide screens); short, brief, tone and icon are for the phone band (see cue-short.js)
 */
export function captionAt(cues, km, { fallback = '' } = {}) {
  const active = cues.filter((c) => isPlace(c) && km >= c.km - 1e-9 && km <= holdEnd(c));
  active.sort((a, b) => b.km - a.km || a.priority - b.priority);
  // A recent cue wins, but when two start within 50 m the more important one wins.
  let now = active[0];
  if (now) now = active.filter((c) => now.km - c.km < 0.05).sort((a, b) => a.priority - b.priority)[0];
  // On the way to an aid station its contents stay up: the runner must be able to read them before the table.
  const aidNow = active.find((c) => c.kind === 'aid' && km <= c.stationKm + 0.02);
  if (aidNow) now = aidNow;

  if (!now) {
    const pool = cues.filter((c) => (c.kind === 'general' || c.long) && km >= c.km - 1e-9 && km <= c.endKm);
    if (pool.length) now = pool[Math.floor(km / ROTATE_KM) % pool.length];
  }

  const ahead = cues.find((c) => isPlace(c) && c.km > km + 0.01 && c !== now);
  const peers = ahead ? cues.filter((c) => isPlace(c) && Math.abs(c.km - ahead.km) < 0.02 && c.km > km + 0.01) : [];
  const nextCue = peers.sort((a, b) => a.priority - b.priority)[0];

  const nextText = (c) => (c.whole ? abbreviate(`${c.stationKm} 公里水站${c.gel ? '：吃膠' : ''}`, MAX_NEXT_CHARS) : abbreviate(c.text, MAX_NEXT_CHARS));
  const distOf = (c) => (c.stationKm ?? c.km) - km; // the distance to the place, not to the start of a caption that leads it
  const form = (c) => ({ short: c.short, tone: c.tone, icon: c.icon });
  return {
    now: now
      ? { text: now.whole ? now.text : abbreviate(now.text, MAX_NOW_CHARS), kind: now.kind, ...form(now) }
      : fallback
        ? { text: fallback, kind: 'general', ...plainForm(fallback) }
        : null,
    next: nextCue ? { text: nextText(nextCue), kind: nextCue.kind, ...form(nextCue), brief: nextCue.brief, bare: nextCue.bare, distKm: distOf(nextCue), distText: `再 ${distanceText(distOf(nextCue))}` } : null,
  };
}
