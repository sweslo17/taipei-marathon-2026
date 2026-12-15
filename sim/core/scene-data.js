// GeoJSON for the 3D scene, built from the route: ribbon, viaduct deck and piers, marker posts, runner.
// Every polygon carries { color, base, height } in metres above the ground (fill-extrusion).
// Pure functions: no DOM, no MapLibre.
import { localFrame, destination, bearingDeg } from './geo.js';
import { SECTION_COLORS, FALLBACK_SECTION_COLOR, MARKER_COLORS, RUNNER_COLORS, DECK_COLOR, PIER_COLOR } from './palette.js';

export const RIBBON = { halfWidthM: 6, thicknessM: 0.8, liftBaseM: 0.25, liftSpanM: 0.9, miterLimit: 1.6 };
export const DECK = { minDeckM: 3, rampMinM: 0.3, halfWidthM: 9.5, slabM: 2.4, pierEveryKm: 0.04, pierHalfM: 1.2 };
export const POST_SIDE_OFFSET_M = 9;

/** Marker post dimensions by style: half width, height, optional cap box { half, height } on top. */
export const POSTS = {
  km: { half: 0.5, height: 13 },
  km5: { half: 0.8, height: 34, cap: { half: 2.0, height: 2.6 } },
  turnaround: { half: 1.4, height: 46, cap: { half: 5, height: 7 } },
  gate: { half: 1.2, height: 34, cap: { half: 3.2, height: 5 } },
  start: { half: 1.2, height: 18, cap: { half: 3, height: 3 } }, // the gantry across the road is the main shape
  finish: { half: 1.2, height: 18, cap: { half: 3, height: 3 } },
};

const round6 = (x) => Math.round(x * 1e6) / 1e6;
const ll = ([lon, lat]) => [round6(lon), round6(lat)];
const polygon = (ring, properties) => ({
  type: 'Feature',
  properties,
  geometry: { type: 'Polygon', coordinates: [ring.map(ll)] },
});
export const featureCollection = (features) => ({ type: 'FeatureCollection', features });

/** Closed square ring of half-size s metres around [lon, lat]. */
function squareRing(center, half) {
  const frame = localFrame(center);
  return [[-half, -half], [half, -half], [half, half], [-half, half], [-half, -half]].map((xy) => frame.toLonLat(xy));
}

/** Closed regular n-gon ring of radius r metres around [lon, lat]. */
function discRing(center, r, n = 14) {
  const frame = localFrame(center);
  const ring = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    ring.push(frame.toLonLat([r * Math.cos(a), r * Math.sin(a)]));
  }
  ring.push(ring[0]);
  return ring;
}

/**
 * One quad per route segment, offset +-halfWidth from the centre line with mitred joins at the
 * vertices (neighbouring quads share their edge, so there are no gaps on bends).
 * build(i, ring) returns the feature for segment i, or null to skip it.
 */
export function stripFeatures(route, halfWidthM, build, miterLimit = RIBBON.miterLimit) {
  const frame = localFrame(route.coords[0]);
  const xy = route.coords.map(frame.toXY);
  const n = xy.length;
  const segNormal = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = xy[i + 1][0] - xy[i][0];
    const dy = xy[i + 1][1] - xy[i][1];
    const len = Math.hypot(dx, dy);
    segNormal.push(len > 1e-6 ? [-dy / len, dx / len] : null);
  }
  const offsetAt = (i) => {
    const a = i > 0 ? segNormal[i - 1] : null;
    const b = i < n - 1 ? segNormal[i] : null;
    const only = a ?? b;
    if (!only) return [0, 0];
    if (!a || !b) return [only[0] * halfWidthM, only[1] * halfWidthM];
    const sx = a[0] + b[0];
    const sy = a[1] + b[1];
    const sl = Math.hypot(sx, sy);
    if (sl < 1e-6) return [b[0] * halfWidthM, b[1] * halfWidthM]; // a full U-turn: no mitre
    const nx = sx / sl;
    const ny = sy / sl;
    const scale = halfWidthM / Math.max(nx * b[0] + ny * b[1], 1 / miterLimit);
    return [nx * scale, ny * scale];
  };
  const offsets = xy.map((_, i) => offsetAt(i));
  const features = [];
  for (let i = 0; i < n - 1; i++) {
    if (!segNormal[i]) continue;
    const [p0, p1] = [xy[i], xy[i + 1]];
    const [o0, o1] = [offsets[i], offsets[i + 1]];
    const ring = [
      [p0[0] + o0[0], p0[1] + o0[1]],
      [p1[0] + o1[0], p1[1] + o1[1]],
      [p1[0] - o1[0], p1[1] - o1[1]],
      [p0[0] - o0[0], p0[1] - o0[1]],
    ];
    ring.push(ring[0]);
    const f = build(i, ring.map(frame.toLonLat));
    if (f) features.push(f);
  }
  return features;
}

/** Later parts of the course sit a little higher, so overlapping out-and-back legs do not flicker. */
const liftAt = (route, km) => RIBBON.liftBaseM + RIBBON.liftSpanM * (km / route.totalKm);

/** Height of the running surface (top of the ribbon) above the ground at km. Runners and tents stand on it. */
export const surfaceHeightAt = (route, km) => route.pointAt(km).deckM + liftAt(route, km) + RIBBON.thicknessM;

/** Segment i: mean km and mean deck height of its two ends. */
function segmentInfo(route, i) {
  return { km: (route.km[i] + route.km[i + 1]) / 2, deck: (route.deckM[i] + route.deckM[i + 1]) / 2 };
}

/**
 * The coloured running ribbon. Colour by section; raised by the deck height on bridges and viaducts.
 * @param {(km: number) => string} sectionIdAt
 */
export function buildRibbon(route, sectionIdAt) {
  return featureCollection(
    stripFeatures(route, RIBBON.halfWidthM, (i, ring) => {
      const { km, deck } = segmentInfo(route, i);
      const base = deck + liftAt(route, km);
      const sectionId = sectionIdAt(km);
      return polygon(ring, {
        sectionId,
        color: SECTION_COLORS[sectionId] ?? FALLBACK_SECTION_COLOR,
        base,
        height: base + RIBBON.thicknessM,
        km,
      });
    })
  );
}

/**
 * The viaduct and bridge deck under the ribbon, with piers down to the ground.
 * Where the deck is lower than minDeckM (the approach ramps) the slab is solid down to the ground.
 */
export function buildDeck(route) {
  const slabs = stripFeatures(route, DECK.halfWidthM, (i, ring) => {
    const { km, deck } = segmentInfo(route, i);
    if (deck < DECK.rampMinM) return null;
    const top = deck + liftAt(route, km);
    const base = deck < DECK.minDeckM ? 0 : top - DECK.slabM;
    return polygon(ring, { color: DECK_COLOR, base, height: top, kind: deck < DECK.minDeckM ? 'ramp' : 'slab' });
  });
  const piers = [];
  const first = Math.ceil(route.km[0] / DECK.pierEveryKm);
  for (let k = first * DECK.pierEveryKm; k <= route.totalKm; k += DECK.pierEveryKm) {
    const p = route.pointAt(k);
    if (p.deckM < DECK.minDeckM + 0.5) continue;
    const top = p.deckM + liftAt(route, k) - DECK.slabM;
    piers.push(polygon(squareRing([p.lon, p.lat], DECK.pierHalfM), { color: PIER_COLOR, base: 0, height: top + 0.1, kind: 'pier' }));
  }
  return featureCollection([...slabs, ...piers]);
}

/** Style key of a route point, or null for points that get no post (section starts). */
export function postStyle(point) {
  switch (point.kind) {
    case 'km':
      return point.km % 5 === 0 ? 'km5' : 'km';
    case 'aid':
      return null; // the aid stations have their own stand and sign (aid-signs.js, scene-statics.js)
    case 'turnaround':
      return 'turnaround';
    case 'floodgate':
      return 'gate';
    case 'start':
      return 'start';
    case 'finish':
      return 'finish';
    default:
      return null;
  }
}

function labelOf(point, style) {
  switch (style) {
    case 'km':
    case 'km5':
      return String(point.km);
    case 'turnaround':
      return '折返';
    case 'gate':
      return '水門';
    case 'start':
      return '起點';
    case 'finish':
      return '終點';
    default:
      return '';
  }
}

/**
 * Marker posts (fill-extrusion polygons) and their text labels (points).
 * Posts stand beside the course on the runner's right. On a viaduct they stand on the deck.
 */
export function buildMarkers(route) {
  const posts = [];
  const labels = [];
  for (const pt of route.points) {
    const style = postStyle(pt);
    if (!style) continue;
    const spec = POSTS[style];
    const color = style === 'km' ? MARKER_COLORS.km : MARKER_COLORS[style];
    const onRoute = route.pointAt(pt.km);
    const here = [onRoute.lon, onRoute.lat];
    const ahead = route.pointAt(pt.km + 0.01);
    const behind = route.pointAt(pt.km - 0.01);
    const heading = bearingDeg([behind.lon, behind.lat], [ahead.lon, ahead.lat]);
    const at = destination(here, heading + 90, POST_SIDE_OFFSET_M);
    const base = onRoute.deckM;
    posts.push(polygon(squareRing(at, spec.half), { color, base, height: base + spec.height, kind: style }));
    if (spec.cap) {
      posts.push(
        polygon(squareRing(at, spec.cap.half), {
          color,
          base: base + spec.height - spec.cap.height,
          height: base + spec.height,
          kind: style,
        })
      );
    }
    labels.push({
      type: 'Feature',
      properties: { text: labelOf(pt, style), kind: style, size: style === 'km' ? 12 : style === 'km5' ? 17 : 14, sort: style === 'km' ? 9 : 1 },
      geometry: { type: 'Point', coordinates: ll(at) },
    });
  }
  return { posts: featureCollection(posts), labels: featureCollection(labels) };
}

/**
 * The runner: a halo disc on the course and a body, plus a tall beacon when beaconM > 0
 * (useful from a high camera, in the way of a low one). Rebuilt every frame: 2 or 3 small polygons.
 */
export function buildRunner({ lon, lat, deckM }, { beaconM = 0, bodyless = false } = {}) {
  const c = [lon, lat];
  const features = bodyless ? [] : [
    polygon(discRing(c, 9, 18), { color: RUNNER_COLORS.halo, base: deckM + 2.1, height: deckM + 2.7 }),
    polygon(discRing(c, 2.2, 10), { color: RUNNER_COLORS.body, base: deckM + 2.1, height: deckM + 9 }),
  ];
  if (beaconM > 0) features.push(polygon(discRing(c, 0.7, 8), { color: RUNNER_COLORS.beacon, base: deckM + (bodyless ? 7 : 9), height: deckM + 9 + beaconM }));
  return featureCollection(features);
}
