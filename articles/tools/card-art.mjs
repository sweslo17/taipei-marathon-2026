// The picture behind the text on a social card (1200 x 630): the real elevation profile of the course
// as a silhouette along the bottom, with a different accent for each article. Pure: data in, SVG text out.
//   course: the three climbs in coral, the five sections as dashed lines
//   fuel:   the 15 aid stations on the profile, the two gel stations in coral, light rain
//   tool:   a paper band with km ticks and the pace curve in coral, the profile as an outline
export const CARD_W = 1200;
export const CARD_H = 630;
export const PALETTE = {
  slateDeep: '#1b3045',
  slate: '#2c4a64',
  slateLight: '#4a6f8e',
  warmGrey: '#d9d2c7',
  warmWhite: '#f6f1e8',
  coral: '#ff7a5a',
};

const f1 = (n) => n.toFixed(1);
const pt = ([x, y]) => `${f1(x)},${f1(y)}`;

/** Which stretches of the course are climbs: the grade segments that rise at 2.5 % or more. */
const CLIMB_PCT = 2.5;

/**
 * What the art needs from the course data and the pace plan.
 * @param {object} course data/course.json
 * @param {{ km: {km:number, distKm:number, paceSec:number}[] }} plan a model run
 */
export function artData(course, plan) {
  return {
    distanceKm: course.distanceKm,
    elevation: course.elevation,
    climbs: course.grades.filter((g) => g.gradePct >= CLIMB_PCT).map((g) => ({ fromKm: g.fromKm, toKm: g.toKm })),
    boundaries: course.sections.slice(1).map((s) => s.fromKm),
    aidStations: course.aidStations.map((a) => ({ km: a.km, gel: !!a.gel })),
    pace: plan.km.map((r) => ({ fromKm: r.km - r.distKm, toKm: r.km, paceSec: r.paceSec })),
  };
}

/**
 * Maps the course into the card: km to x across the width, elevation to y between yLow (lowest point) and yHigh (highest point).
 * @param {{km:number, m:number}[]} elevation
 */
export function profileMapper(elevation, distanceKm, { yLow, yHigh, width = CARD_W }) {
  const ms = elevation.map((e) => e.m);
  const lo = Math.min(...ms);
  const hi = Math.max(...ms);
  const xAt = (km) => (km / distanceKm) * width;
  const mAt = (km) => {
    const i = elevation.findIndex((e) => e.km >= km);
    if (i <= 0) return elevation[0].m;
    const a = elevation[i - 1];
    const b = elevation[i];
    return a.m + ((b.m - a.m) * (km - a.km)) / (b.km - a.km);
  };
  const yAt = (km) => yLow - ((mAt(km) - lo) / (hi - lo)) * (yLow - yHigh);
  /** Points along the profile from fromKm to toKm: the ends and every data point between. */
  const slice = (fromKm, toKm) => [fromKm, ...elevation.map((e) => e.km).filter((k) => k > fromKm && k < toKm), toKm].map((k) => [xAt(k), yAt(k)]);
  return { xAt, yAt, slice, all: () => slice(0, distanceKm) };
}

const polyline = (pts, attrs) => `<polyline points="${pts.map(pt).join(' ')}" fill="none" ${attrs}/>`;
const area = (pts, fill) => `<polygon points="${[...pts.map(pt), `${CARD_W},${CARD_H}`, `0,${CARD_H}`].join(' ')}" fill="${fill}"/>`;

/** The profile as a filled silhouette: a flatter, paler copy of it behind, the main profile in front. */
function silhouette(elevation, distanceKm) {
  const back = profileMapper(elevation, distanceKm, { yLow: 500, yHigh: 430 });
  const main = profileMapper(elevation, distanceKm, { yLow: 530, yHigh: 392 });
  return {
    main,
    svg: [
      `<defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${PALETTE.slateLight}"/><stop offset="1" stop-color="${PALETTE.slate}"/></linearGradient></defs>`,
      area(back.all(), 'rgba(246,241,232,0.07)'),
      area(main.all(), 'url(#fill)'),
      polyline(main.all(), `stroke="${PALETTE.warmGrey}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" opacity="0.9"`),
    ].join('\n'),
  };
}

function courseArt(d) {
  const { main, svg } = silhouette(d.elevation, d.distanceKm);
  const dashes = d.boundaries
    .map((km) => `<line x1="${f1(main.xAt(km))}" y1="${f1(main.yAt(km) - 26)}" x2="${f1(main.xAt(km))}" y2="${CARD_H}" stroke="${PALETTE.warmWhite}" stroke-opacity="0.28" stroke-width="2" stroke-dasharray="3 9" stroke-linecap="round"/>`)
    .join('\n');
  const climbs = d.climbs
    .map((c) => {
      const pts = main.slice(c.fromKm, c.toKm);
      const top = Math.min(...pts.map((p) => p[1]));
      const mid = (main.xAt(c.fromKm) + main.xAt(c.toKm)) / 2;
      const half = Math.max(14, (main.xAt(c.toKm) - main.xAt(c.fromKm)) / 2);
      return [
        `<rect class="climb-band" x="${f1(mid - half)}" y="${f1(top)}" width="${f1(half * 2)}" height="${f1(CARD_H - top)}" fill="url(#glow)"/>`,
        polyline(pts, `class="climb" stroke="${PALETTE.coral}" stroke-width="10" stroke-linejoin="round" stroke-linecap="round"`),
        `<polygon class="climb-mark" points="${pt([mid, top - 16])} ${pt([mid - 11, top - 38])} ${pt([mid + 11, top - 38])}" fill="${PALETTE.coral}"/>`,
      ].join('\n');
    })
    .join('\n');
  const defs = `<defs><linearGradient id="glow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${PALETTE.coral}" stop-opacity="0.6"/><stop offset="1" stop-color="${PALETTE.coral}" stop-opacity="0.05"/></linearGradient></defs>`;
  return [svg, defs, dashes, climbs].join('\n');
}

/** Light rain: thin slanted strokes in the upper right. A fixed seed, so a rebuild gives the same card. */
function rain() {
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 46 }, () => {
    const x = 520 + next() * 760;
    const y = -20 + next() * 420;
    const len = 34 + next() * 36;
    return `<line class="rain" x1="${f1(x)}" y1="${f1(y)}" x2="${f1(x - len * 0.32)}" y2="${f1(y + len)}" stroke="${PALETTE.warmWhite}" stroke-opacity="${(0.07 + next() * 0.08).toFixed(2)}" stroke-width="2.5" stroke-linecap="round"/>`;
  }).join('\n');
}

function fuelArt(d) {
  const { main, svg } = silhouette(d.elevation, d.distanceKm);
  const stations = d.aidStations
    .map((a) => {
      const x = main.xAt(a.km);
      const y = main.yAt(a.km);
      return a.gel
        ? `<line x1="${f1(x)}" y1="${f1(y)}" x2="${f1(x)}" y2="${CARD_H}" stroke="${PALETTE.coral}" stroke-opacity="0.55" stroke-width="3"/>
<circle class="gel" cx="${f1(x)}" cy="${f1(y)}" r="22" fill="${PALETTE.coral}" fill-opacity="0.28"/>
<circle class="gel" cx="${f1(x)}" cy="${f1(y)}" r="12" fill="${PALETTE.coral}"/>`
        : `<line x1="${f1(x)}" y1="${f1(y)}" x2="${f1(x)}" y2="${CARD_H}" stroke="${PALETTE.warmWhite}" stroke-opacity="0.22" stroke-width="2"/>
<circle class="aid" cx="${f1(x)}" cy="${f1(y)}" r="7" fill="${PALETTE.warmWhite}"/>`;
    })
    .join('\n');
  return [rain(), svg, stations].join('\n');
}

function toolArt(d) {
  const profile = profileMapper(d.elevation, d.distanceKm, { yLow: 548, yHigh: 470 });
  const [bandTop, bandBottom] = [386, 508];
  const paces = d.pace.map((p) => p.paceSec);
  const lo = Math.min(...paces);
  const hi = Math.max(...paces);
  const yPace = (s) => bandBottom - 34 - ((hi - s) / (hi - lo)) * (bandBottom - 34 - (bandTop + 22)); // slower pace sits lower
  const step = d.pace.flatMap((p) => [[(p.fromKm / d.distanceKm) * 1080 + 60, yPace(p.paceSec)], [(p.toKm / d.distanceKm) * 1080 + 60, yPace(p.paceSec)]]);
  const ticks = Array.from({ length: Math.floor(d.distanceKm) + 1 }, (_, k) => {
    const x = (k / d.distanceKm) * 1080 + 60;
    const len = k % 5 === 0 ? 18 : 9;
    return `<line class="tick" x1="${f1(x)}" y1="${bandBottom}" x2="${f1(x)}" y2="${bandBottom - len}" stroke="${PALETTE.warmWhite}" stroke-opacity="${k % 5 === 0 ? 0.75 : 0.45}" stroke-width="2.5"/>`;
  }).join('\n');
  return [
    `<rect x="0" y="${CARD_H - 70}" width="${CARD_W}" height="70" fill="${PALETTE.slate}" opacity="0.35"/>`,
    polyline(profile.all(), `stroke="${PALETTE.warmGrey}" stroke-opacity="0.35" stroke-width="3" stroke-linejoin="round"`),
    `<rect x="60" y="${bandTop}" width="1080" height="${bandBottom - bandTop}" rx="14" fill="${PALETTE.warmWhite}" fill-opacity="0.09" stroke="${PALETTE.warmWhite}" stroke-opacity="0.4" stroke-width="2"/>`,
    ticks,
    polyline(step, `class="pace" stroke="${PALETTE.coral}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"`),
  ].join('\n');
}

const ARTS = { course: courseArt, fuel: fuelArt, tool: toolArt };

/** Soft paper grain over everything. */
const GRAIN = `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="11" result="n"/><feColorMatrix in="n" type="saturate" values="0"/></filter>
<rect width="${CARD_W}" height="${CARD_H}" filter="url(#grain)" opacity="0.09" style="mix-blend-mode: overlay"/>`;

/** @param {'course'|'fuel'|'tool'} kind @param {ReturnType<typeof artData>} data @returns {string} an <svg> element */
export function cardArt(kind, data) {
  if (!ARTS[kind]) throw new Error(`Unknown card art "${kind}". Use ${Object.keys(ARTS).join(', ')}.`);
  return `<svg class="art" xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}" aria-hidden="true">\n${ARTS[kind](data)}\n${GRAIN}\n</svg>`;
}
