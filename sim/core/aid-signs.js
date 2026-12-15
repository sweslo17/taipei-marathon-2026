// What stands at an aid station, as plain values and short Chinese text: the sign over the station, the HUD line and
// the caption all read from here, so they list the same things. Pure.
//
// Two sources are kept apart on purpose:
//   official: what the organiser hands out (data/course.json aidStations: water, sports, sponge, salt, gel, food, toilet, medical)
//   plan:     what the runner's own plan does there (fuel.stations[].gel = take a gel, .drink = what to drink)

/** Items in the order they are shown. `official` items come from course.json. */
export const ITEMS = [
  { kind: 'water', label: '水' },
  { kind: 'sports', label: '運動飲料' },
  { kind: 'sponge', label: '海綿' },
  { kind: 'food', label: '食物' },
  { kind: 'salt', label: '鹽糖' },
  { kind: 'gel', label: '大會能量膠' },
  { kind: 'toilet', label: '廁所' },
  { kind: 'medical', label: '醫護' },
];

const DRINK_LABEL = { water: '喝水', sports: '喝運動飲料' };

const has = (o, kind) => (kind === 'food' ? (o.food?.length ?? 0) > 0 : Boolean(o[kind]));

/**
 * @param {object} station one of fuel.stations: { km, place, gel, drink, official: { water, sports, sponge, gel, salt, food[], toilet, medical } }
 * @returns {{ km, place, items: Array<{ kind, label }>, food: string[], officialGel: boolean, plan: { gel: boolean, drink: string, drinkText: string }, tone: string }}
 *   tone: 'plan-gel' (the plan takes a gel here), 'official-gel' (the organiser gives one, the plan does not), 'plain'
 */
export function stationSpec(station) {
  const o = station.official ?? {};
  const items = ITEMS.filter((it) => has(o, it.kind)).map((it) => ({ ...it }));
  const drink = station.drink === 'water' ? 'water' : 'sports';
  const planGel = Boolean(station.gel);
  const officialGel = Boolean(o.gel);
  return {
    km: station.km,
    place: station.place,
    items,
    food: [...(o.food ?? [])],
    officialGel,
    plan: { gel: planGel, drink, drinkText: DRINK_LABEL[drink] },
    tone: planGel ? 'plan-gel' : officialGel ? 'official-gel' : 'plain',
  };
}

export const buildStationSpecs = (stations) => stations.map(stationSpec);

/** "水、運動飲料、海綿、食物、鹽糖、大會能量膠、廁所、醫護" */
export const itemsText = (spec) => spec.items.map((i) => i.label).join('、');

/** The food list, as short as it can be: "香蕉、小番茄 等 8 種". */
export function foodText(spec, max = 3) {
  if (!spec.food.length) return '';
  return spec.food.length <= max ? spec.food.join('、') : `${spec.food.slice(0, max).join('、')} 等 ${spec.food.length} 種`;
}

/** What the runner's own plan does at this station: "吃膠＋喝水". */
export const planText = (spec) => (spec.plan.gel ? `吃膠＋${spec.plan.drinkText}` : spec.plan.drinkText);

/** One line for the HUD and the caption: "水、運動飲料、食物（香蕉、小番茄 等 8 種）、大會能量膠". */
export function contentsLine(spec, { foodMax = 3 } = {}) {
  return spec.items.map((i) => (i.kind === 'food' ? `食物（${foodText(spec, foodMax)}）` : i.label)).join('、');
}

/** The caption strip: "20 公里水站｜喝運動飲料｜水、運動飲料、食物、鹽糖、大會能量膠、廁所". */
export const captionText = (spec) => `${spec.km} 公里水站｜${planText(spec)}｜${itemsText(spec)}`;

/** The callout when the runner passes: a title and a text (the full contents, with the food named). */
export const calloutOf = (spec) => ({ title: `${spec.km} 公里水站`, text: `${planText(spec)}。${contentsLine(spec, { foodMax: 4 })}` });

/**
 * Which stations get a sign and how big: the first station ahead inside bigAheadKm (and just passed, inside bigBehindKm)
 * is shown in full, the next ones inside compactAheadKm are small. Everything else is not shown.
 * @returns {Array<{ spec, mode: 'big' | 'compact' }>}
 */
export function signsFor(specs, km, { bigAheadKm = 0.45, bigBehindKm = 0.1, compactAheadKm = 1.0, maxCompact = 2 } = {}) {
  const out = [];
  let big = false;
  let compact = 0;
  for (const spec of [...specs].sort((a, b) => a.km - b.km)) {
    const d = spec.km - km;
    if (d < -bigBehindKm || d > compactAheadKm) continue;
    if (!big && d <= bigAheadKm) {
      out.push({ spec, mode: 'big' });
      big = true;
    } else if (compact < maxCompact && d > 0) {
      out.push({ spec, mode: 'compact' });
      compact++;
    }
  }
  return out;
}

/** Every station in compact form (the overview). */
export const allCompact = (specs) => specs.map((spec) => ({ spec, mode: 'compact' }));
