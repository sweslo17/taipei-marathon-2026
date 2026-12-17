import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCues, captionAt, FINISH_CAPTION } from '../sim/core/cues.js';
import { CURATED, ONE_LINE_EM, MAX_SHORT_EM, bareOf, briefOf, curatedFor, fillTokens, kmText, phoneForm, plainForm, sourceOf } from '../sim/core/cue-short.js';
import { CUE_ICONS, cueIcon } from '../sim/core/cue-icons.js';
import { emWidth } from '../sim/core/text-fit.js';
import { formatTime } from '../src/domain/time.js';
import { strategy, course, fuel, plan, placed, cheerData, turnarounds } from './sim-fixtures.js';

const cues = buildCues({ race: 'full', strategy, course, fuel, plan, landmarks: placed, cheerSpots: cheerData.spots, turnarounds });
const PROSE = new Set(['strategy', 'bottleneck', 'general']); // the kinds whose short wording is curated
const numbersOf = (text) => text.match(/\d+(?:\.\d+)?/g) ?? [];

test('every cue has a short form, a tone and an icon', () => {
  assert.ok(cues.length > 60);
  for (const c of cues) {
    assert.ok(typeof c.short === 'string' && c.short.length > 0, `short of ${c.text}`);
    assert.ok(c.brief.length > 0 && c.short.startsWith(c.brief), `brief of ${c.short}`);
    assert.ok(c.bare.length > 0 && c.bare.length <= c.brief.length && emWidth(c.bare) <= emWidth(c.short), `bare of ${c.short}`);
    assert.ok(['urgent', 'info'].includes(c.tone), c.short);
    assert.ok(c.icon in CUE_ICONS, `${c.short}: icon ${c.icon}`);
    assert.doesNotMatch(c.short, /[{}]|undefined|NaN/, `a token was not filled: ${c.short}`);
  }
});

test('every short form fits the two-line band of a 320 px phone, and the ones that matter most fit on one line', () => {
  for (const c of cues) assert.ok(emWidth(c.short) <= MAX_SHORT_EM, `${c.short}: ${emWidth(c.short).toFixed(1)} em`);
  const wide = cues.filter((c) => emWidth(c.short) > ONE_LINE_EM);
  assert.ok(wide.length <= 4, `${wide.length} cues need a second line: ${wide.map((c) => c.short).join(' / ')}`);
  for (const c of cues.filter((x) => x.tone === 'urgent' && x.kind !== 'strategy')) assert.ok(emWidth(c.short) <= ONE_LINE_EM, `urgent ${c.short}`);
  assert.ok(MAX_SHORT_EM <= 2 * ONE_LINE_EM);
});

test('a short form is shorter than the long text it stands for, and never has an ellipsis', () => {
  for (const c of cues) {
    assert.doesNotMatch(c.short, /…|\.\.\./, c.short);
    if (PROSE.has(c.kind) || c.kind === 'aid') assert.ok(c.short.length < (c.raw ?? c.text).length, `${c.short} vs ${c.text}`);
  }
});

test('every note of the strategy and every bottleneck has exactly one curated short wording, and the table has no stale entry', () => {
  for (const c of cues.filter((x) => PROSE.has(x.kind))) {
    const hits = curatedFor(c, 'full');
    assert.equal(hits.length, 1, `${hits.length} entries for: ${sourceOf(c)}`);
  }
  for (const e of CURATED.full) assert.ok(cues.some((c) => PROSE.has(c.kind) && sourceOf(c).startsWith(e.at)), `stale entry: ${e.at}`);
  assert.equal(new Set(CURATED.full.map((e) => e.at)).size, CURATED.full.length, 'the keys are unique');
});

test('the numbers in a short form are the cue numbers or the numbers of its own source sentence', () => {
  for (const c of cues) {
    const allowed = new Set([...numbersOf(c.text), ...numbersOf(c.raw ?? ''), kmText(c.km), kmText(c.endKm), (c.endKm - c.km).toFixed(1), ...numbersOf(c.timeText ?? '')]);
    if (c.stationKm !== undefined) allowed.add(kmText(c.stationKm));
    for (const n of numbersOf(c.short)) assert.ok(allowed.has(n) || allowed.has(String(Number(n))), `${n} in "${c.short}" is not in "${c.text}"`);
  }
});

test('aid stations: the short form names the km and the plan, and it is urgent exactly when the plan takes a gel', () => {
  for (const s of fuel.stations) {
    const c = cues.find((x) => x.kind === 'aid' && x.stationKm === s.km);
    assert.match(c.short, new RegExp(`^${kmText(s.km)}K 水站：`));
    assert.equal(/吃膠＋/.test(c.short), Boolean(s.gel));
    assert.match(c.short, /喝(水|運動飲料)$/);
    assert.equal(c.tone, s.gel ? 'urgent' : 'info');
    assert.equal(c.icon, s.gel ? 'gel' : 'drink');
  }
  assert.equal(cues.find((c) => c.kind === 'aid' && c.stationKm === 5).short, '5K 水站：吃膠＋喝水');
});

test('checkpoints: the time in the short form is the A goal time of the plan', () => {
  const withTime = cues.filter((c) => c.timeText);
  assert.ok(withTime.length >= 4);
  for (const c of withTime) {
    const cp = plan.goals.A.checkpoints.find((x) => Math.abs(x.km - c.km) < 0.05);
    assert.ok(cp, `a plan checkpoint at ${c.km}`);
    assert.equal(c.timeText, formatTime(cp.cumChipSec));
    if (c.kind === 'checkpoint' || curatedFor(c, 'full')[0]?.short.includes('{time}')) assert.ok(c.short.includes(c.timeText), c.short); // the decision point has its own wording: no time
  }
  assert.match(cues.find((c) => c.kind === 'checkpoint').short, /^\d+(\.\d)?K 檢查點：目標 \d:\d\d:\d\d$/);
});

test('the urgent cues are the gel, the climbs, the sharp turns and the decision point; the rest are information', () => {
  const at = (km, kind) => cues.find((c) => Math.abs(c.km - km) < 0.02 && (!kind || c.kind === kind));
  assert.deepEqual([at(13.6).tone, at(13.6).icon], ['urgent', 'climb']);
  assert.deepEqual([at(20.4, 'strategy').tone, at(20.4, 'strategy').icon], ['urgent', 'climb']);
  assert.deepEqual([at(22.6).tone, at(22.6).icon], ['urgent', 'climb']);
  assert.deepEqual([at(26.8).tone, at(26.8).icon], ['urgent', 'turn']);
  assert.deepEqual([at(30, 'strategy').tone, at(30, 'strategy').icon], ['urgent', 'decision']);
  assert.deepEqual([at(37.3, 'strategy').tone, at(37.3, 'strategy').icon], ['urgent', 'turn']);
  assert.deepEqual([at(35, 'strategy').tone, at(35, 'strategy').icon], ['urgent', 'gel']);
  assert.deepEqual([at(41.2, 'final').tone, at(41.2, 'final').icon], ['urgent', 'flag']);
  assert.equal(at(26.0, 'strategy').tone, 'info', 'a descent is not urgent');
  assert.equal(at(26.0, 'strategy').icon, 'down');
  for (const c of cues.filter((x) => ['landmark', 'cheer', 'checkpoint', 'general'].includes(x.kind))) assert.equal(c.tone, 'info', c.short);
  assert.ok(cues.filter((c) => c.tone === 'urgent').length < cues.length / 3, 'urgent stays rare, so that it stands out');
});

test('the examples of the brief: the short forms read as an action', () => {
  const shortAt = (km, kind) => cues.find((c) => Math.abs(c.km - km) < 0.02 && c.kind === kind).short;
  assert.equal(shortAt(30, 'strategy'), '30K 決定點：落後 90 秒改 B');
  assert.equal(shortAt(20.4, 'strategy'), '上匝道 0.3 公里：縮小步幅');
  assert.equal(shortAt(5, 'bottleneck'), '第一個水站很擠');
});

test('grade cues and turnaround cues come from their own fields', () => {
  const up = phoneForm({ kind: 'grade', km: 10, endKm: 10.5, gradePct: 4, placeName: '某匝道', text: 'x' });
  assert.deepEqual(up, { short: '上坡 0.5 公里：某匝道', brief: '上坡 0.5 公里', bare: '上坡 0.5 公里', tone: 'urgent', icon: 'climb' });
  const down = phoneForm({ kind: 'grade', km: 10, endKm: 10.4, gradePct: -3, placeName: '某下坡', text: 'x' });
  assert.deepEqual([down.tone, down.icon, down.short], ['info', 'down', '下坡 0.4 公里：某下坡']);
  assert.equal(phoneForm({ kind: 'turnaround', turnKind: 'turnaround', km: 1, endKm: 1, text: 'x' }).short, '折返點：180 度掉頭');
  assert.equal(phoneForm({ kind: 'turnaround', turnKind: 'floodgate', km: 1, endKm: 1, text: 'x' }).tone, 'urgent');
});

test('an uncurated note is cut to a short line, never left long', () => {
  const f = phoneForm({ kind: 'general', km: 1, endKm: 2, text: '這是一句沒有人寫過短版的很長很長很長很長的提醒。第二句。', raw: '這是一句沒有人寫過短版的很長很長很長很長的提醒。第二句。' });
  assert.ok(f.short.length <= 14);
  assert.deepEqual([f.tone, f.icon], ['info', 'note']);
  assert.deepEqual(plainForm('穩定巡航。把補給吃好。'), { short: '穩定巡航。把補給吃好。', brief: '穩定巡航。把補給吃好。', bare: '穩定巡航。把補給吃好。', tone: 'info', icon: 'note' });
});

test('tokens, the brief and the width measure', () => {
  assert.equal(fillTokens('{km}K {time}：{len} {end}', { km: 10, endKm: 10.5, timeText: '0:48:36' }), '10K 0:48:36：0.5 10.5');
  assert.equal(fillTokens('{time}', { km: 1, endKm: 1 }), '{time}', 'a token that cannot be filled stays visible');
  assert.equal(kmText(7.5), '7.5');
  assert.equal(kmText(21.0975), '21.1');
  assert.equal(kmText(30), '30');
  assert.equal(briefOf('30K 決定點：落後 90 秒改 B'), '30K 決定點');
  assert.equal(briefOf('第一個水站很擠'), '第一個水站很擠');
  assert.equal(briefOf('醫護站（中山橋前），右側'), '醫護站（中山橋前）');
  assert.equal(bareOf('醫護站（中山橋前）'), '醫護站');
  assert.equal(bareOf('（x）'), '（x）', 'never empty');
  assert.equal(briefOf('：x'), '：x', 'a head of one character is not a brief');
  assert.equal(emWidth('上匝道'), 3);
  assert.ok(emWidth('30K') > 1.5 && emWidth('30K') < 2.2);
  assert.ok(emWidth('0:48:36') < emWidth('一二三四五六七'));
});

test('captionAt hands the phone form of both lines on', () => {
  const c = captionAt(cues, 4.5);
  assert.equal(c.now.short.length > 0, true);
  assert.deepEqual(Object.keys(c.now).sort(), ['icon', 'kind', 'short', 'text', 'tone']);
  assert.deepEqual(Object.keys(c.next).sort(), ['bare', 'brief', 'distKm', 'distText', 'icon', 'kind', 'short', 'text', 'tone']);
  const aid = captionAt(cues, 4.8);
  assert.equal(aid.now.short, '5K 水站：吃膠＋喝水');
  assert.equal(aid.now.tone, 'urgent');
  assert.match(aid.now.text, /^5 公里水站｜/, 'the long text is unchanged');
  const ramp = captionAt(cues, 20.5);
  assert.equal(ramp.now.short, '上匝道 0.3 公里：縮小步幅');
  for (let km = 0; km <= 42.195; km += 0.05) {
    const x = captionAt(cues, km, { fallback: '穩定巡航' });
    assert.ok(x.now.short && x.now.icon in CUE_ICONS, `now at ${km}`);
    if (x.next) assert.ok(x.next.short && x.next.brief && x.next.icon in CUE_ICONS, `next at ${km}`);
  }
});

test('the finish caption has a phone form, and an unknown icon name gives the note icon', () => {
  assert.deepEqual([FINISH_CAPTION.now.short, FINISH_CAPTION.now.tone, FINISH_CAPTION.now.icon], ['抵達終點，完賽！', 'urgent', 'flag']);
  assert.ok(FINISH_CAPTION.now.short.length < FINISH_CAPTION.now.text.length);
  assert.equal(cueIcon('no-such-icon'), CUE_ICONS.note);
  for (const svg of Object.values(CUE_ICONS)) assert.match(svg, /^<svg class="cue-ic" viewBox="0 0 24 24"/);
});
