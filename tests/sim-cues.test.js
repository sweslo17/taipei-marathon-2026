import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abbreviate, parseLeadingKm, buildCues, captionAt, rangeOfNote, MAX_NOW_CHARS, MAX_NEXT_CHARS } from '../sim/core/cues.js';
import { strategy, course, fuel, plan, placed, cheerData, turnarounds } from './sim-fixtures.js';

const cues = buildCues({ strategy, course, fuel, plan, landmarks: placed, cheerSpots: cheerData.spots, turnarounds });
const at = (km) => captionAt(cues, km, { fallback: '穩定巡航' });

test('a leading km or km range is parsed, and the text that needs it keeps it', () => {
  assert.deepEqual(parseLeadingKm('4.5~10 公里有 7 個轉彎。走內側最短路線。'), { fromKm: 4.5, toKm: 10, rest: '4.5~10 公里有 7 個轉彎。走內側最短路線。' });
  assert.deepEqual(parseLeadingKm('20.4~20.7 公里上匝道，坡度約 4%。'), { fromKm: 20.4, toKm: 20.7, rest: '上匝道，坡度約 4%。' });
  assert.equal(parseLeadingKm('約 37.3 公里是迎風折返點，180 度掉頭。').fromKm, 37.3);
  assert.equal(parseLeadingKm('40.15 公里右轉進南京東路').rest, '右轉進南京東路');
  assert.equal(parseLeadingKm('仁愛路有貓眼石。'), null);
  assert.equal(parseLeadingKm('第 1 公里人多'), null);
});

test('abbreviate cuts at sentence or clause ends and never exceeds the limit', () => {
  const long = '上匝道，坡度約 4%。縮小步幅，維持呼吸強度，不看配速。這是第三句很長很長很長的話。';
  assert.equal(abbreviate(long, 30), '上匝道，坡度約 4%。縮小步幅，維持呼吸強度，不看配速');
  assert.equal(abbreviate('短句。', 30), '短句。');
  for (const max of [8, 12, 20, 30, 52]) assert.ok(abbreviate(long, max).length <= max);
  assert.equal(abbreviate('一二三四五六七八九十', 5).length, 4);
});

test('cues come only from the existing data: strategy, bottlenecks, aid, grades, checkpoints, landmarks, cheer spots', () => {
  const kinds = new Set(cues.map((c) => c.kind));
  for (const k of ['strategy', 'general', 'bottleneck', 'aid', 'checkpoint', 'landmark', 'cheer', 'final', 'turnaround']) assert.ok(kinds.has(k), k);
  assert.ok(cues.length > 60);
  for (let i = 1; i < cues.length; i++) assert.ok(cues[i].km >= cues[i - 1].km, 'sorted by km');
});

test('every aid station has a cue that names its km, the plan (gel and drink) and what is on the table', () => {
  const aid = cues.filter((c) => c.kind === 'aid');
  assert.equal(aid.length, fuel.stations.length);
  const gelStation = fuel.stations.find((s) => s.gel);
  const text = aid.find((c) => c.stationKm === gelStation.km).text;
  assert.match(text, new RegExp(`^${gelStation.km} 公里水站`));
  assert.match(text, /吃膠＋喝(水|運動飲料)/);
  assert.match(text, /水|運動飲料/);
  const plain = fuel.stations.find((s) => !s.gel);
  assert.doesNotMatch(aid.find((c) => c.stationKm === plain.km).text, /吃膠/);
  assert.match(aid.find((c) => c.stationKm === plain.km).text, /喝(水|運動飲料)/);
});

test('the aid caption lists the official contents: gel only at 20 and 30 km, food where the table has food', () => {
  const textAt = (km) => cues.find((c) => c.kind === 'aid' && c.stationKm === km).text;
  assert.match(textAt(20), /大會能量膠/);
  assert.match(textAt(30), /大會能量膠/);
  assert.doesNotMatch(textAt(25), /大會能量膠/);
  assert.doesNotMatch(textAt(5), /食物|海綿|鹽糖/);
  assert.match(textAt(12.5), /海綿.*食物|食物.*海綿/);
  assert.match(textAt(15), /鹽糖/);
});

test('the aid caption comes 300 m before the table, stays over a landmark caption, and the next row counts to the table', () => {
  const c = cues.find((x) => x.kind === 'aid' && x.stationKm === 20);
  assert.ok(Math.abs(c.km - 19.7) < 1e-9 && c.endKm > 20);
  for (const km of [19.71, 19.85, 19.99]) {
    const { now } = captionAt(cues, km);
    assert.equal(now.kind, 'aid', `at ${km}: ${now.text}`);
    assert.match(now.text, /^20 公里水站/);
  }
  const before = captionAt(cues, 19.5);
  assert.notEqual(before.now.kind, 'aid');
  const next = [19.2, 19.5, 19.6].map((km) => captionAt(cues, km).next).find((n) => n?.kind === 'aid');
  assert.ok(next, 'the station shows up as the next cue');
  assert.ok(next.distKm > 0.3, `distance is to the table, not to the start of the caption: ${next.distKm}`);
});

test('goal checkpoints carry the A-goal time of the plan', () => {
  const cp21 = cues.find((c) => c.kind === 'checkpoint' && Math.abs(c.km - 21.0975) < 0.01);
  assert.ok(cp21, 'half way checkpoint');
  assert.match(cp21.text, /A 目標 1:\d\d:\d\d/);
  const ten = cues.find((c) => c.kind === 'strategy' && /檢查/.test(c.text) && Math.abs(c.km - 10) < 0.1);
  assert.match(ten.text, /A 目標 0:\d\d:\d\d/, 'the 10 km strategy check also shows the time');
});

test('the caption at the viaduct ramp is the ramp reminder; the next one is ahead with a distance', () => {
  const c = at(20.5);
  assert.match(c.now.text, /上匝道/);
  assert.ok(c.next.distKm > 0);
  assert.match(c.next.distText, /^再 \d+(\.\d)? (公尺|公里)$/);
});

test('the next reminder is always ahead of the viewer and never empty before the last one', () => {
  for (let km = 0; km < 41.9; km += 0.05) {
    const c = at(km);
    assert.ok(c.next, `a next cue at ${km}`);
    assert.ok(c.next.distKm > 0, `${km}: next is ahead`);
    assert.ok(c.next.text.length > 0 && c.next.text.length <= MAX_NEXT_CHARS, c.next.text);
  }
});

test('there is a reminder for now at every km, within the length limit', () => {
  for (let km = 0; km <= 42.195; km += 0.05) {
    const c = at(km);
    assert.ok(c.now && c.now.text.length > 0, `now at ${km}`);
    assert.ok(c.now.text.length <= Math.max(MAX_NOW_CHARS, '穩定巡航'.length), `${km}: ${c.now.text}`);
  }
});

test('the reminder for now is about the place: no first-km note at km 6, no gel note far from a gel', () => {
  for (let km = 2; km < 40; km += 0.25) assert.doesNotMatch(at(km).now.text, /第 1 公里人多/);
  assert.match(at(0.5).now.text, /人多|貓眼石|加油區|沒有水站/);
});

test('notes without a leading km are placed by the road, "第 N 公里" or "從 N 公里開始" they name', () => {
  const section = (id) => course.sections.find((s) => s.id === id);
  assert.deepEqual(rangeOfNote('第 1 公里人多', section('city'), course), { from: 0, to: 1 });
  assert.deepEqual(rangeOfNote('還有力氣，從 40 公里開始每公里加快', section('finish'), course), { from: 40, to: 42.195 });
  const road = rangeOfNote('仁愛路有貓眼石。', section('city'), course);
  assert.ok(road.from === 0 && road.to >= 4.4 && road.to <= 4.6);
  assert.deepEqual(rangeOfNote('腿出現抽筋前兆時', section('river'), course), { from: 26.5, to: 38.6 });
});

test('long km ranges rotate as notes instead of blocking the caption', () => {
  const seen = new Set();
  for (let km = 4.5; km < 10; km += 0.1) seen.add(at(km).now.text);
  assert.ok(seen.size >= 4, `${seen.size} different reminders in km 4.5 to 10`);
});

test('the last km says so', () => {
  assert.equal(at(41.5).now.kind, 'final');
});

test('with no cue for now, the fallback text is shown', () => {
  const none = captionAt([], 5, { fallback: '穩定巡航' });
  assert.deepEqual(none.now, { text: '穩定巡航', kind: 'general', short: '穩定巡航', brief: '穩定巡航', bare: '穩定巡航', tone: 'info', icon: 'note' });
  assert.equal(none.next, null);
});

test('a landmark name that has brackets does not get a second pair for its side', () => {
  const lizheng = cues.find((c) => c.landmarkId === 'lizheng-gate');
  assert.ok(lizheng, 'the south gate has a cue');
  assert.doesNotMatch(lizheng.text, /）（/);
  assert.match(lizheng.text, /^麗正門（南門），(左|右)側/);
  const plain = cues.find((c) => c.landmarkId === 'presidential-office');
  assert.match(plain.text, /^總統府（(左|右)側）$/);
});

test('the finish caption is a plain congratulation in the final style, with nothing after it', async () => {
  const { FINISH_CAPTION } = await import('../sim/core/cues.js');
  assert.ok(FINISH_CAPTION.now.text.includes('終點'));
  assert.equal(FINISH_CAPTION.now.kind, 'final');
  assert.equal(FINISH_CAPTION.next, null);
  assert.ok(FINISH_CAPTION.now.text.length <= 52);
});
