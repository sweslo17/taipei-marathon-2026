// The phone form of a cue: one short action line, a tone (urgent or not) and an icon name. Pure.
//
// The long text of a cue (core/cues.js) stays for wide screens. A phone has a caption band of two lines, so it reads the
// short form: it must be readable in a glance, and it is never cut with an ellipsis.
//
// One source for both forms:
//   - Cues that come from numbers (aid stations, checkpoints, grades, turnarounds, landmarks, cheer spots) get their short
//     text from the same fields as the long text, so the numbers cannot differ.
//   - The notes in data/strategy.json and the bottlenecks in data/course.json (and their half marathon twins in data/half/)
//     are prose. Their short wording is the CURATED table of the race, keyed by the start of the source sentence. A number
//     that varies is a token ({km} {end} {len} {time}), filled in from the cue. A fixed number that the sentence itself has
//     (30 seconds, 90 seconds) is written in the short text, and tests/sim-cue-short.test.js checks that it occurs in the
//     source sentence. A sentence that both races say, with the same numbers, shares one entry.
import { abbreviate } from './text-fit.js';
import { DEFAULT_RACE } from '../../src/race.js';

/** At 320 px one line holds about 14 em of bold 17 px type; the band holds two lines. */
export const ONE_LINE_EM = 14.5;
export const MAX_SHORT_EM = 26;
/** A cue that has no curated wording is cut to this many characters (the tests make sure that none of the real cues needs it). */
export const FALLBACK_CHARS = 14;

/** 7.5, 21.1, 26: no trailing zero. */
export const kmText = (km) => String(Number(km.toFixed(1)));
export const BRIEF_SEPARATOR = /[：，]/;

const T = (at, short, opts = {}) => ({ at, short, ...opts });
const URGENT = { urgent: true };

// Entries that both races share (the same sentence, the same numbers).
const NO_AID_BEFORE_5 = T('0~5 公里沒有水站', '{end}K 前沒水站：到站拿後段桌', { icon: 'drink' });
const CAT_EYES = T('仁愛路有貓眼石', '仁愛路有貓眼石：雨天路面滑', { icon: 'warn' });

/** Curated short wording of the full marathon, in course order. `at` is the start of the source sentence (after "留意：" for a bottleneck). */
const FULL = [
  T('人多。不要推擠', '人多：不要推擠', { icon: 'warn' }),
  NO_AID_BEFORE_5,
  T('第 1 公里人多', '人多：慢 5~15 秒，不要左右穿插', { icon: 'warn' }),
  CAT_EYES,
  T('4.5~10 公里有 7 個轉彎', '{km}~{end}K 有 7 個轉彎：走內側', { icon: 'turn' }),
  T('第一個水站幾乎一定壅擠', '第一個水站很擠', { icon: 'warn' }),
  T('8.4~8.8 公里（忠孝西路', '高樓多：看圈平均配速', { icon: 'warn' }),
  T('10 公里檢查', '{km}K 檢查 {time}：太快就放慢', { icon: 'clock' }),
  T('10 公里起半馬跑者併入', '半馬跑者併入：不跟他們的速度', { icon: 'warn' }),
  T('13.6~14.0 公里上中山橋', '上橋 {len} 公里：慢一點沒關係', { ...URGENT, icon: 'climb' }),
  T('14.1 公里後全馬走快車道', '全馬走快車道內側兩線'),
  T('中山橋尾到北安路分流', '橋尾分流：全馬走快車道內側', { icon: 'warn' }),
  T('14.5~18.7 公里往東，路平', '路平：最容易維持配速'),
  T('17.5~20 公里開始找集團', '找 4~8 人集團：上匝道前跟好'),
  T('20 公里水站是上環東前', '最後有食物的水站：一定喝水', { icon: 'drink' }),
  T('20.4~20.7 公里上匝道', '上匝道 {len} 公里：縮小步幅', { ...URGENT, icon: 'climb' }),
  T('東北風時這一段是逆風', '逆風沒遮蔽：躲在集團後面'),
  T('逐公里表在這一段已經放慢', '照逐公里表跑：不追平均配速'),
  T('路面有橫向傾斜', '路面傾斜：靠內側，小心貓眼石', { icon: 'warn' }),
  T('22.6~23.1 公里是第二段上坡', '第二段上坡 {len} 公里：升到最高層', { ...URGENT, icon: 'climb' }),
  T('25 公里檢查', '{km}K 檢查 {time}：心率高改 B', { icon: 'clock' }),
  T('26.0~26.5 公里下匝道', '下匝道 {len} 公里：放鬆，不要衝', { icon: 'down' }),
  T('河濱自行車道窄', '河濱道窄：提早看路，外側超車', { icon: 'warn' }),
  T('腿出現抽筋前兆', '抽筋前兆：放慢 10~20 秒', { icon: 'warn' }),
  T('26.8 公里是 180 度折返', '{km}K 180 度折返：減速通過', { ...URGENT, icon: 'turn' }),
  T('港東街急轉', '急彎加窄口：減速通過', { ...URGENT, icon: 'turn' }),
  T('河濱自行車道彎多', '河濱道彎多路窄：小心推擠', { icon: 'warn' }),
  T('28.2~31.3 公里在高架下方', '高架下：手錶會飄，看公里牌', { icon: 'warn' }),
  T('29~33.5 公里往西南西', '順風段：不要快過計畫 5 秒'),
  T('30 公里檢查', '{km}K 決定點：落後 90 秒改 B', { ...URGENT, icon: 'decision' }),
  T('33.9~36.5 公里轉向北', '轉向北：側逆風，第二個難點', { icon: 'warn' }),
  T('約 37.3 公里是迎風折返點', '{km}K 迎風折返：180 度掉頭', { ...URGENT, icon: 'turn' }),
  T('迎風折返點，180°', '折返點：180 度掉頭', { ...URGENT, icon: 'turn' }),
  T('35 公里吃最後一包能量膠', '{km}K 吃最後一包能量膠', { ...URGENT, icon: 'gel' }),
  T('38.6 公里出基6 水門', '出水門：右轉再左轉，短上坡', { ...URGENT, icon: 'turn' }),
  T('基6 水門出口', '出水門：右轉再左轉', { ...URGENT, icon: 'turn' }),
  T('塔悠路往南', '塔悠路往南：東北風時順風'),
  T('40 公里有計時鐘', '{km}K 有計時鐘：核對大會時間', { icon: 'clock' }),
  T('全馬與半馬匯集', '全馬半馬匯集：小心相撞', { icon: 'warn' }),
  T('還有力氣，從 40 公里開始', '有力氣：每公里加快 5~10 秒'),
  T('40.15 公里右轉進南京東路', '右轉進南京東路：直線 1.8 公里', { icon: 'turn' }),
  T('最後左轉進臺北田徑場', '左轉進田徑場：終點在場內', { icon: 'turn' }),
];

/** Curated short wording of the half marathon, in course order. */
const HALF = [
  T('半馬 19,000 人同一槍起跑。後段分區過起跑線要 7~15 分鐘。前', '前 2 公里很擠：慢 30 秒正常', { icon: 'warn' }),
  T('半馬 19,000 人同一槍起跑。後段分區過起跑線要 7~15 分鐘。關門', '後段分區過起跑線要 7~15 分鐘', { icon: 'clock' }),
  NO_AID_BEFORE_5,
  T('第 1 公里人多，會慢 15~40 秒', '人多：慢 15~40 秒，別左右穿插', { icon: 'warn' }),
  CAT_EYES,
  T('第一個水站很擠', '第一個水站很擠：拿後段桌', { icon: 'warn' }),
  T('5.8 公里在杭州南路過金華街口後 180 度折返', '{km}K 180 度折返：減速走內側', { ...URGENT, icon: 'turn' }),
  T('杭州南路過金華街口後 180°', '180 度折返：減速通過', { ...URGENT, icon: 'turn' }),
  T('7.1 公里景福門是第一個關門點', '{km}K 第一個關門點 08:15', { icon: 'clock' }),
  T('7.1 公里起比較慢的全馬跑者', '全馬跑者同路：超車先看清楚', { icon: 'warn' }),
  T('7.5 公里吃第一包能量膠', '{km}K 吃第一包能量膠', { ...URGENT, icon: 'gel' }),
  T('10.65~11.0 公里上中山橋', '上橋 {len} 公里：慢一點沒關係', { ...URGENT, icon: 'climb' }),
  T('中山橋上人很多', '橋上人多：橋尾後機車道較窄', { icon: 'warn' }),
  T('11.1 公里中山橋尾是第二個關門點', '{km}K 第二個關門點 08:49', { icon: 'clock' }),
  T('人潮到樂群一路才散開', '人多：到樂群一路才散開', { icon: 'warn' }),
  T('北安路到樂群一路往東，路平', '路平：到樂群一路人潮才散開'),
  T('15 公里吃第二包能量膠', '{km}K 吃第二包能量膠', { ...URGENT, icon: 'gel' }),
  T('15 公里檢查', '{km}K 決定點：落後 60 秒改 B', { ...URGENT, icon: 'decision' }),
  T('堤頂大道往南，沒有遮蔽', '沒遮蔽：有風跟在別人後面'),
  T('17.36 公里全馬跑者往左上', '全馬往左上匝道：半馬直行', { icon: 'turn' }),
  T('17.9 公里麥帥二橋匝道旁', '{km}K 最後關門點 09:47', { icon: 'clock' }),
  T('18.6 公里右轉南京東路六段', '右轉上麥帥一橋：縮小步幅', { ...URGENT, icon: 'climb' }),
  T('終點在南京東路四段', '終點在健康路口前：過線繼續走', { icon: 'flag' }),
  T('麥帥一橋：最後 3 km', '麥帥一橋：最後的難點，別硬衝', { icon: 'climb' }),
  T('過基隆河之後下橋', '下橋：放鬆讓重力帶，不要衝', { icon: 'down' }),
  T('20 公里水站在南京東路五段', '不吃膠：喝一口水就好', { icon: 'drink' }),
  T('南京東路最後直線約 1.4 公里', '最後直線：有力氣就加快'),
  T('終點前很擠', '終點前很擠：過線繼續走', { icon: 'warn' }),
];

/** Curated short wording by race. */
export const CURATED = { full: FULL, half: HALF };

/** The sentence a curated entry is matched against. */
export const sourceOf = (cue) => (cue.raw ?? cue.text).replace(/^留意：/, '');

/** The curated entries of a race that match a cue (one for every real cue: the tests check it). */
export const curatedFor = (cue, race = DEFAULT_RACE) => (CURATED[race] ?? CURATED[DEFAULT_RACE]).filter((e) => sourceOf(cue).startsWith(e.at));

const TOKENS = {
  '{km}': (c) => kmText(c.km),
  '{end}': (c) => kmText(c.endKm),
  '{len}': (c) => (c.endKm - c.km).toFixed(1),
  '{time}': (c) => c.timeText,
};

/** Fill the tokens of a curated short text from the cue. A token that the cue cannot fill is left in place (the tests catch it). */
export const fillTokens = (template, cue) => Object.entries(TOKENS).reduce((s, [token, value]) => s.replaceAll(token, () => value(cue) ?? token), template);

const ICON_BY_KIND = { aid: 'drink', checkpoint: 'clock', grade: 'climb', turnaround: 'turn', final: 'flag', landmark: 'pin', cheer: 'cheer', bottleneck: 'warn' };

/** "30K 決定點：落後 90 秒改 B" -> "30K 決定點": the first part, for the next line when the whole text is too wide. */
export function briefOf(short) {
  const head = short.split(BRIEF_SEPARATOR)[0];
  return head.length >= 2 ? head : short;
}

/** The brief without a bracket note ("醫護站（中山橋前）" -> "醫護站"): the last form of the next line. */
export const bareOf = (brief) => brief.replace(/（.*?）/g, '').trim() || brief;

/** The short text, tone and icon of a cue by its kind. */
function formOf(cue, race) {
  switch (cue.kind) {
    case 'aid':
      return { short: `${kmText(cue.stationKm)}K 水站：${cue.planText}`, urgent: cue.gel, icon: cue.gel ? 'gel' : 'drink' };
    case 'checkpoint':
      return { short: `${kmText(cue.km)}K 檢查點：目標 ${cue.timeText}`, icon: 'clock' };
    case 'grade': {
      const up = cue.gradePct > 0;
      return { short: `${up ? '上坡' : '下坡'} ${(cue.endKm - cue.km).toFixed(1)} 公里：${cue.placeName}`, urgent: up, icon: up ? 'climb' : 'down' };
    }
    case 'turnaround':
      return { short: cue.turnKind === 'turnaround' ? '折返點：180 度掉頭' : '進水門：減速通過', urgent: true, icon: 'turn' };
    case 'final':
      return { short: cue.text, urgent: true, icon: 'flag' };
    case 'landmark':
    case 'cheer':
      return { short: cue.text, icon: ICON_BY_KIND[cue.kind] };
    default: {
      // strategy, bottleneck, general: the curated wording, or (never for the real data) a cut of the long text
      const [entry] = curatedFor(cue, race);
      if (entry) return { short: fillTokens(entry.short, cue), urgent: Boolean(entry.urgent), icon: entry.icon ?? ICON_BY_KIND[cue.kind] ?? 'note' };
      return { short: abbreviate(sourceOf(cue), FALLBACK_CHARS), icon: ICON_BY_KIND[cue.kind] ?? 'note' };
    }
  }
}

/**
 * @param {object} cue a cue of core/cues.js with the fields its kind needs (see buildCues)
 * @param {string} [race] 'full' or 'half': the prose of each race has its own curated wording
 * @returns {{ short: string, brief: string, bare: string, tone: 'urgent' | 'info', icon: string }}
 *   brief and bare are the shorter forms of the next line, for a screen where the short form does not fit beside the distance
 */
export function phoneForm(cue, race = DEFAULT_RACE) {
  const { short, urgent = false, icon } = formOf(cue, race);
  const brief = briefOf(short);
  return { short, brief, bare: bareOf(brief), tone: urgent ? 'urgent' : 'info', icon };
}

/** The form of a line that is not a cue (the section headline that shows when no cue is active, the finish line). */
export const plainForm = (text, { tone = 'info', icon = 'note' } = {}) => {
  const short = abbreviate(text, FALLBACK_CHARS);
  const brief = briefOf(short);
  return { short, brief, bare: bareOf(brief), tone, icon };
};
