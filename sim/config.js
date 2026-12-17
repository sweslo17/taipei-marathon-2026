// External services and page settings. Nothing here needs an API key.

/** MapLibre GL JS, pinned. v6 ships only as an ES module (no global build). */
export const MAPLIBRE_VERSION = '6.22.0';
export const MAPLIBRE_JS = `https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.mjs`;
export const MAPLIBRE_CSS = `https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css`;

/** OpenFreeMap "liberty": OpenMapTiles vector tiles from OpenStreetMap, with 3D building extrusions. */
export const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

/** Mapterhorn terrain tiles (TileJSON; Terrarium-encoded, Taiwan 20 m). */
export const TERRAIN_TILEJSON = 'https://tiles.mapterhorn.com/tilejson.json';
/** Mapterhorn has no tiles above z12 around Taipei (404): stop requesting there. Checked 2026-12-15. */
export const TERRAIN_MAXZOOM = 12;

/**
 * The files the page fetches at run time, one set for each race (relative to sim/). The build copies every one of them into dist/.
 * The route is the geometry of the course, the landmarks and the cheer spots are placed along it by km.
 */
export const RACE_FILES = {
  full: { route: '../data/route.geojson', landmarks: '../data/landmarks.json', cheer: '../data/cheer-spots.json' },
  half: { route: '../data/half/route.geojson', landmarks: '../data/half/landmarks.json', cheer: '../data/half/cheer-spots.json' },
};
/** The files of one race. An unknown id gives the full marathon (the default race, see src/race.js). */
export const filesFor = (race) => RACE_FILES[race] ?? RACE_FILES.full;
/** Length of the "導覽" tour in video seconds when it plays on screen (the recorder passes its own). */
export const TOUR_DURATION_SEC = 270;
/** The route is a GPS track that wobbles a few metres around the road: smooth it over +-30 m for drawing. */
export const ROUTE_SMOOTH_M = 30;

/**
 * Buildings near the course are capped so the camera never ends up inside one (see corridorHeightExpr).
 * Real OSM heights apply beyond farM. Turn off with ?buildings=real.
 */
export const BUILDING_CORRIDOR = { nearM: 70, farM: 180, capM: 24, lineEveryNthVertex: 3 };

export const START_VIEW = { lon: 121.5624, lat: 25.0375 }; // the start line (the same for both races), used before the first frame
export const DEFAULT_SPEED = 60;
export const IDLE_TIMEOUT_MS = 60000;

/** Added to the attribution line. The tile sources add theirs: OpenFreeMap, © OpenMapTiles, OpenStreetMap, © Mapterhorn. */
export const CUSTOM_ATTRIBUTION = ['<a href="https://maplibre.org/" target="_blank" rel="noopener">MapLibre</a>'];
