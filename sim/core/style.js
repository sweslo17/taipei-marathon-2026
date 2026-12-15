// MapLibre style assembly: take the OpenFreeMap base style (JSON) and add the scene on top.
// Pure: JSON in, JSON out. The browser module fetches the base style and hands the result to MapLibre.
import { featureCollection } from './scene-data.js';
import { FOG_COLOR } from './palette.js';

export const SCENE_SOURCES = ['sim-deck', 'sim-ribbon', 'sim-markers', 'sim-labels', 'sim-runner'];
export const RUNNER_SOURCE = 'sim-runner';

const extrusionPaint = {
  'fill-extrusion-color': ['get', 'color'],
  'fill-extrusion-base': ['get', 'base'],
  'fill-extrusion-height': ['get', 'height'],
  'fill-extrusion-opacity': 1,
  'fill-extrusion-vertical-gradient': true,
};

const HIDDEN_PREFIXES = ['poi_', 'highway-shield', 'road_shield', 'road_one_way_arrow', 'airport'];

/**
 * Height expression for the 3D buildings near the course.
 * Within nearM of the course line a building is at most capM tall; from nearM to farM the cap
 * lifts smoothly; beyond farM the OSM height is used. A camera 50 m up then stays above every
 * building next to the road, and the ribbon is never hidden behind one.
 * Uses the MapLibre `distance` expression (metres to a GeoJSON line).
 * The same non-decreasing map applies to the base (field 'render_min_height'), so a building part
 * never ends up with its base above its top.
 */
export function corridorHeightExpr({ line, nearM, farM, capM }, field = 'render_height') {
  const h = ['var', 'h'];
  const d = ['var', 'd'];
  const capped = ['min', h, capM];
  return [
    'let', 'd', ['distance', { type: 'LineString', coordinates: line }],
    'h', ['coalesce', ['get', field], 0],
    [
      'case',
      ['<', d, nearM], capped,
      ['<', d, farM], ['+', capped, ['*', ['max', 0, ['-', h, capM]], ['/', ['-', d, nearM], farM - nearM]]],
      h,
    ],
  ];
}

/** Distance (metres) from a building to a landmark's centre point under which the building is dropped (unless the point says otherwise). */
export const HIDE_WITHIN_M = 2;

/**
 * Wrap a height expression so that buildings near a landmark point have height 0.
 * A landmark has its own 3D model: the plain extrusion of its OSM footprint would hide it.
 * @param {Array<[number, number] | [number, number, number]>} points [lon, lat] or [lon, lat, withinM]
 */
export function hideAtPoints(expr, points, withinM = HIDE_WITHIN_M) {
  if (!points?.length) return expr;
  const groups = new Map(); // radius -> [[lon, lat]]
  for (const [lon, lat, r = withinM] of points) groups.set(r, [...(groups.get(r) ?? []), [lon, lat]]);
  const cases = [...groups].flatMap(([r, coordinates]) => [['<', ['distance', { type: 'MultiPoint', coordinates }], r], 0]);
  return ['case', ...cases, expr];
}

/**
 * @param {object} base OpenFreeMap style JSON (not modified)
 * @param {{ scene: { deck, ribbon, posts, labels, runner },
 *           terrain: { demUrl: string, exaggeration: number, maxzoom?: number } | null,
 *           corridor?: { line: number[][], nearM: number, farM: number, capM: number } | null,
 *           hideBuildingsAt?: number[][] }} opts hideBuildingsAt: [lon, lat] points; buildings containing one are flattened
 */
export function buildStyle(base, { scene, terrain = null, corridor = null, hideBuildingsAt = [] }) {
  const style = structuredClone(base);
  style.layers = style.layers.map((l) =>
    HIDDEN_PREFIXES.some((p) => l.id.startsWith(p)) ? { ...l, layout: { ...l.layout, visibility: 'none' } } : l
  );

  // Buildings: solid, cooler grey so the coloured ribbon stands out.
  const b3d = style.layers.find((l) => l.id === 'building-3d');
  if (b3d) {
    b3d.paint = {
      ...b3d.paint,
      'fill-extrusion-color': '#cfd3d8',
      'fill-extrusion-opacity': 0.92,
      'fill-extrusion-vertical-gradient': true,
    };
    b3d.minzoom = 13;
    const heightOf = (prop, field) => (corridor ? corridorHeightExpr(corridor, field) : b3d.paint[prop]);
    b3d.paint['fill-extrusion-height'] = hideAtPoints(heightOf('fill-extrusion-height', 'render_height'), hideBuildingsAt);
    b3d.paint['fill-extrusion-base'] = hideAtPoints(heightOf('fill-extrusion-base', 'render_min_height'), hideBuildingsAt);
  }

  style.light = { anchor: 'map', color: '#ffffff', intensity: 0.5, position: [1.4, 215, 42] };
  style.sky = {
    'sky-color': '#8fc1ea',
    'sky-horizon-blend': 0.6,
    'horizon-color': '#eef4f9',
    'horizon-fog-blend': 0.7,
    'fog-color': FOG_COLOR,
    'fog-ground-blend': 0.35,
  };

  style.sources = {
    ...style.sources,
    'sim-deck': { type: 'geojson', data: scene.deck },
    'sim-ribbon': { type: 'geojson', data: scene.ribbon },
    'sim-markers': { type: 'geojson', data: scene.posts },
    'sim-labels': { type: 'geojson', data: scene.labels },
    [RUNNER_SOURCE]: { type: 'geojson', data: scene.runner ?? featureCollection([]) },
  };

  if (terrain) {
    // maxzoom: beyond it the tile server has no tiles (404); MapLibre then overscales the last level.
    const dem = { type: 'raster-dem', url: terrain.demUrl, ...(terrain.maxzoom ? { maxzoom: terrain.maxzoom } : {}) };
    style.sources['sim-dem'] = dem;
    style.sources['sim-hillshade-dem'] = { ...dem };
    style.terrain = { source: 'sim-dem', exaggeration: terrain.exaggeration };
    const at = style.layers.findIndex((l) => l.id === 'building');
    style.layers.splice(at < 0 ? style.layers.length : at, 0, {
      id: 'sim-hillshade',
      type: 'hillshade',
      source: 'sim-hillshade-dem',
      paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#4a5a45' },
    });
  }

  style.layers.push(
    { id: 'sim-deck', type: 'fill-extrusion', source: 'sim-deck', paint: extrusionPaint },
    { id: 'sim-ribbon', type: 'fill-extrusion', source: 'sim-ribbon', paint: extrusionPaint },
    { id: 'sim-markers', type: 'fill-extrusion', source: 'sim-markers', paint: extrusionPaint },
    { id: 'sim-runner', type: 'fill-extrusion', source: RUNNER_SOURCE, paint: extrusionPaint },
    {
      id: 'sim-labels',
      type: 'symbol',
      source: 'sim-labels',
      layout: {
        'text-field': ['get', 'text'],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['get', 'size'],
        'text-anchor': 'bottom',
        'text-offset': [0, -0.6],
        'text-allow-overlap': false,
        'text-pitch-alignment': 'viewport',
        'text-rotation-alignment': 'viewport',
        'symbol-sort-key': ['get', 'sort'],
      },
      paint: { 'text-color': '#111827', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
    }
  );
  return style;
}
