// The 3D stage: a MapLibre map plus the camera and runner updates. Browser only.
// It takes plain camera-rig output and does the MapLibre calls; it knows nothing about plans or HUDs.
import { buildRunner } from './core/scene-data.js';
import { RUNNER_SOURCE } from './core/style.js';
import { CUSTOM_ATTRIBUTION, START_VIEW, IDLE_TIMEOUT_MS } from './config.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

export function createStage({ maplibregl, container, style, terrain, pixelRatio }) {
  const map = new maplibregl.Map({
    container,
    style,
    center: [START_VIEW.lon, START_VIEW.lat],
    zoom: 16,
    pitch: 70,
    maxPitch: 100, // the low view looks almost level
    maxZoom: 24,
    minZoom: 8,
    interactive: false, // the camera follows the runner; no mouse or touch panning
    attributionControl: false,
    fadeDuration: 0, // symbols and tiles appear at once: identical frames for identical state
    centerClampedToGround: false, // the look-at point sits on the deck, not on the terrain
    canvasContextAttributes: { antialias: true },
    ...(pixelRatio ? { pixelRatio } : {}),
  });
  map.addControl(new maplibregl.AttributionControl({ compact: false, customAttribution: CUSTOM_ATTRIBUTION }), 'bottom-right');

  const errors = [];
  map.on('error', (e) => errors.push(e.error?.message ?? String(e.error ?? e)));

  let lastGroundM = 0;
  let fov = null;

  /** Ground height under a point: terrain elevation when terrain is on and loaded, else the last known value. */
  function groundAt(lon, lat) {
    if (!terrain) return 0;
    const z = map.queryTerrainElevation([lon, lat]);
    if (Number.isFinite(z)) lastGroundM = z;
    return lastGroundM;
  }

  return {
    map,
    errors,
    get groundM() {
      return lastGroundM;
    },

    /** Resolves when the style is loaded and the first frame is drawn. */
    loaded: () =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('地圖載入逾時')), IDLE_TIMEOUT_MS);
        map.once('load', () => {
          clearTimeout(timer);
          resolve();
        });
      }),

    /** Camera from a camera-rig result: look from rig.camera to rig.target. */
    setCamera(rig, view) {
      if (fov !== view.fovDeg) {
        map.setVerticalFieldOfView(view.fovDeg);
        fov = view.fovDeg;
      }
      const ground = groundAt(rig.runner.lon, rig.runner.lat);
      const from = new maplibregl.LngLat(rig.camera.lon, rig.camera.lat);
      const to = new maplibregl.LngLat(rig.target.lon, rig.target.lat);
      map.jumpTo(map.calculateCameraOptionsFromTo(from, ground + rig.camera.upM, to, ground + rig.target.upM));
    },

    /** Lens shift in px: the look-at point moves to the middle of the padded area. */
    setPadding({ top, bottom }) {
      map.setPadding({ top, bottom, left: 0, right: 0 });
    },

    setRunner(runner, opts) {
      map.getSource(RUNNER_SOURCE)?.setData(opts.hidden ? { type: 'FeatureCollection', features: [] } : buildRunner(runner, opts));
    },

    /**
     * Resolve after the frame for the current camera is drawn: tiles loaded, no animation running.
     * Always schedules a repaint first, so it also resolves when nothing changed.
     */
    settle(timeoutMs = IDLE_TIMEOUT_MS) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          map.off('idle', onIdle);
          reject(new Error(`等候地圖繪製逾時（${timeoutMs} ms）`));
        }, timeoutMs);
        const onIdle = () => {
          clearTimeout(timer);
          map.off('idle', onIdle);
          nextFrame().then(resolve); // let the compositor present the frame before a screenshot
        };
        map.on('idle', onIdle);
        map.triggerRepaint();
      });
    },

    resize() {
      map.resize();
    },

    stats() {
      return {
        loaded: map.loaded(),
        tilesLoaded: map.areTilesLoaded(),
        // Vector tiles load in workers, so count what is drawn instead of watching the network.
        buildingsDrawn: map.queryRenderedFeatures({ layers: ['building-3d'] }).length,
        roadsDrawn: map.queryRenderedFeatures({ layers: ['road_trunk_primary', 'road_secondary_tertiary', 'road_minor'] }).length,
        errors: errors.slice(-5),
        zoom: map.getZoom(),
        pitch: map.getPitch(),
      };
    },
  };
}
