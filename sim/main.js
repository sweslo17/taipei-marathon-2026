// Composition root of the 3D course page (browser only).
// data + domain -> core (route, camera, HUD model) -> MapLibre stage + DOM HUD and controls.
//
// URL parameters: target=h:mm:ss  view=chase|overview|low  km=<start km>  speed=<1|10|30|60|120>
//                 mode=tour (variable speed tour; tourSec=<video seconds>)
//                 race=half (the half marathon; default: the last race chosen, else the full marathon)
//                 fade=0 (no distance fade: for comparing)  play=1 (start playing)  record=1 (no controls, for frame capture)  terrain=1 (hills and sky horizon from Mapterhorn; off by default, the coarse DEM steps the bridge decks)
import { createRoute } from './core/route-model.js';
import { buildHeadingTable } from './core/heading.js';
import { cameraFor, VIEWS, nextView, runnerScreenFraction } from './core/camera-rig.js';
import { offsetView, DEFAULT_OFFSET, isDefault } from './core/view-offset.js';
import { lensShiftPadding } from './core/layout-math.js';
import { buildEvents, activeEvents } from './core/events.js';
import { buildHud, distanceText, finishSummary } from './core/hud-model.js';
import { placeLandmarks, withFinishArch, labelSet } from './core/landmarks.js';
import { cheerAt } from './core/crowd.js';
import { buildCues, captionAt, FINISH_CAPTION } from './core/cues.js';
import { buildPois, createTour, createTourPlayer, swingAt } from './core/tour.js';
import { buildStatics, aidAnchors } from './core/scene-statics.js';
import { buildStationSpecs, signsFor, allCompact } from './core/aid-signs.js';
import { createPlayer } from './core/player.js';
import { kmAtTime, chipSecAtKm, kmPerWallSec, SPEEDS } from './core/playback.js';
import { buildRibbon, buildDeck, buildMarkers, buildRunner } from './core/scene-data.js';
import { buildStyle } from './core/style.js';
import { buildMinimap } from './core/minimap.js';
import { SECTION_COLORS, FALLBACK_SECTION_COLOR } from './core/palette.js';
import { stepReveal, FADE_END } from './core/fade.js';
import { MeshBuilder } from './core/mesh.js';
import { createPack, PACK_TABLES } from './core/pack.js';
import { buildRunnerMesh } from './core/runner-scene.js';
import { createCrowd, buildCrowdMesh } from './core/crowd-scene.js';
import { fireworksAt, duskAt, hasEnded, FINISH_HOLD_SEC } from './core/fireworks.js';
import { reachedFinish, finaleState, finaleCamera, showCentre } from './core/finale.js';
import { pageTitle, faviconHref } from './core/page-text.js';
import { createModelsLayer } from './models-layer.js';
import { sectionAt } from '../src/domain/course.js';
import { loadPlan } from './inputs.js';
import { loadMapLibre, fetchBaseStyle } from './map-loader.js';
import { createStage } from './stage.js';
import { createHud } from './hud.js';
import { mountSiteUi } from './site-ui.js';
import { createLabels } from './labels.js';
import { createSigns } from './signs.js';
import { createCaptions } from './captions.js';
import { createCompactUi, classPanel } from './compact-ui.js';
import { captionDock, isCompact, minimapBox as minimapBoxFor, runnerInBand as runnerInBandFor } from './core/screen-class.js';
import { createControls } from './controls.js';
import { createCameraControl } from './camera-control.js';
import { createMinimap } from './minimap.js';
import { filesFor, TOUR_DURATION_SEC, ROUTE_SMOOTH_M, BUILDING_CORRIDOR, TERRAIN_TILEJSON, TERRAIN_MAXZOOM, DEFAULT_SPEED, MAPLIBRE_VERSION } from './config.js';

const PHONE_CROWD_BUDGET = { full: 50, lite: 80, micro: 170 }; // people drawn per frame on a phone (a small screen shows less, and the upload is cheaper)
const CALLOUT_MIN_WINDOW_KM = 0.3;
const CALLOUT_SECONDS = 3.5; // a callout stays up at least this long on screen

const params = new URLSearchParams(window.location.search);
const record = params.get('record') === '1';
const tourSec = Number(params.get('tourSec')) > 0 ? Number(params.get('tourSec')) : TOUR_DURATION_SEC;
const terrainOn = params.get('terrain') === '1';
const capBuildings = params.get('buildings') !== 'real';
document.body.classList.toggle('record', record);

const statusEl = document.getElementById('status');
const setStatus = (text, isError = false) => {
  statusEl.textContent = text;
  statusEl.hidden = !text;
  statusEl.classList.toggle('error', isError);
};

/** Buildings within this distance of a landmark's centre are flattened: its model replaces them. */
const hideRadiusOf = (lm) => lm.hideRadiusM ?? (lm.lengthM && lm.widthM ? Math.min(60, Math.max(2, 0.3 * Math.min(lm.lengthM, lm.widthM))) : 2);

const LABEL_MAX_HEIGHT_M = 130;

async function fetchJson(url, what) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`無法載入${what}（HTTP ${res.status}）`);
  return res.json();
}

/** The route as [lon, lat] every nth vertex (and the last one), for the building-height corridor. */
function corridorLine(route, nth) {
  const line = route.coords.filter((_, i) => i % nth === 0).map(([lon, lat]) => [lon, lat]);
  const [lon, lat] = route.coords.at(-1);
  line.push([lon, lat]);
  return line;
}

async function boot() {
  setStatus('載入路線與配速計畫…');
  const { race, data, plan, fuel, notice, query } = loadPlan();
  const { course, strategy } = data;
  const files = filesFor(race);
  document.title = pageTitle(race);
  document.querySelector('link[rel="icon"]')?.setAttribute('href', faviconHref(course.distanceKm));
  // The half marathon has no organizer gel station: drop that legend item.
  const gelLegend = document.querySelector('[data-mm="gel-legend"]');
  if (gelLegend) gelLegend.hidden = !course.aidStations.some((a) => a.gel);
  const [routeJson, landmarkList, cheerData] = await Promise.all([
    fetchJson(files.route, '路線'),
    fetchJson(files.landmarks, '地標'),
    fetchJson(files.cheer, '加油區'),
  ]);
  const route = createRoute(routeJson, { smoothM: ROUTE_SMOOTH_M });
  const headings = buildHeadingTable(route);
  const stationSpecs = buildStationSpecs(fuel.stations);
  const events = buildEvents(course, route, stationSpecs);
  const gelKms = new Set(fuel.stations.filter((s) => s.gel).map((s) => s.km));
  const placed = placeLandmarks(withFinishArch(landmarkList, route), route);
  const cheerSpots = cheerData.spots;
  const cues = buildCues({
    race, strategy, course, fuel, plan, landmarks: placed, cheerSpots,
    turnarounds: route.points.filter((p) => p.kind === 'turnaround' || p.kind === 'floodgate'),
  });
  const tour = createTour(
    buildPois({
      course, points: route.points, gelKms: [...gelKms], landmarks: placed, cheerSpots,
      checkpointsKm: plan.goals.A.checkpoints.map((c) => c.km),
    }),
    { totalKm: course.distanceKm, durationSec: tourSec }
  );
  const aidKms = fuel.stations.map((s) => s.km);

  const startSpeed = SPEEDS.includes(Number(params.get('speed'))) ? Number(params.get('speed')) : DEFAULT_SPEED;
  const planPlayer = createPlayer(plan, { speed: startSpeed });
  const tourPlayer = createTourPlayer(tour);
  let mode = params.get('mode') === 'tour' ? 'tour' : 'plan';
  let player = mode === 'tour' ? tourPlayer : planPlayer;
  const startKm = Number(params.get('km'));
  if (params.has('km') && Number.isFinite(startKm)) player.seekKm(startKm);
  let swingForced = false; // the recorder asks for the tour camera swing in its frames
  let view = VIEWS[params.get('view')] ?? VIEWS.chase;
  let offset = DEFAULT_OFFSET; // the viewer's zoom / orbit / tilt on top of the view preset (never used while recording)
  /** The preset with the viewer's offset applied: what the follow loop actually uses. */
  const activeView = () => (record ? { ...view, yawDeg: 0 } : offsetView(view, offset));
  let recordRate = 0; // km per video second, set by seek() during frame capture

  setStatus('載入地圖…');
  const [maplibregl, baseStyle] = await Promise.all([loadMapLibre(), fetchBaseStyle()]);
  const markers = buildMarkers(route);
  const style = buildStyle(baseStyle, {
    scene: {
      deck: buildDeck(route),
      ribbon: buildRibbon(route, (km) => sectionAt(course, km).id),
      posts: markers.posts,
      labels: markers.labels,
      runner: buildRunner(route.pointAt(0), { beaconM: view.beaconM, bodyless: true }),
    },
    terrain: terrainOn ? { demUrl: TERRAIN_TILEJSON, exaggeration: 1, maxzoom: TERRAIN_MAXZOOM } : null,
    hideBuildingsAt: placed.filter((l) => l.hasModel && !['arch', 'bridge', 'roundabout'].includes(l.kind)).map((l) => [l.lon, l.lat, hideRadiusOf(l)]),
    corridor: capBuildings ? { ...BUILDING_CORRIDOR, line: corridorLine(route, BUILDING_CORRIDOR.lineEveryNthVertex) } : null,
  });
  const stage = createStage({
    maplibregl,
    container: document.getElementById('map'),
    style,
    terrain: terrainOn,
    pixelRatio: record ? 1 : undefined,
  });
  await stage.loaded();
  const models = createModelsLayer({ maplibregl, fade: params.get('fade') !== '0' });
  stage.map.addLayer(models.layer);
  // After a jump (scrubber, section button) the models wait until the map tiles around the new spot are in.
  let revealValue = record ? 1 : 0;
  let jumpPending = !record;
  let tilesReadyFrames = 0;
  models.setReveal(revealValue);
  const markJump = () => {
    if (record) return;
    revealValue = 0;
    jumpPending = true;
    tilesReadyFrames = 0;
    models.setReveal(0);
  };
  const showModels = () => {
    revealValue = 1;
    jumpPending = false;
    models.setReveal(1);
  };
  const statics = buildStatics({ route, placed, stations: fuel.stations });
  const crowd = createCrowd(route, cheerSpots);
  models.setStatics(statics);
  // The finish: fireworks over the stadium (full marathon) or over the road past the line (half marathon).
  // finishT = seconds since the runner reached the finish line (null before).
  const totalKm = course.distanceKm;
  const finishLine = route.pointAt(totalKm);
  const centre = showCentre(route, placed.find((l) => l.id === 'stadium'));
  const showOrigin = { lon: centre.lon, lat: centre.lat, alt: 0 };
  const packTables = PACK_TABLES[race];
  const finishInfo = finishSummary({ plan, course });
  let finishT = null;
  const RUN_STOP_SEC = 1.2; // the runners slow to a stop in this time after the line
  // A label hangs above its landmark, but never higher than a camera at street level can look: the 101 is 500 m tall.
  const labelHeightOf = (m) => Math.min(m.topM, LABEL_MAX_HEIGHT_M);
  const topOfLandmark = new Map(statics.filter((m) => m.landmarkIds).flatMap((m) => m.landmarkIds.map((id) => [id, labelHeightOf(m)])));
  const runnerMesh = new MeshBuilder(40000);
  const pack = createPack();
  let animTime = 0; // seconds of running animation: advances only while the viewer moves

  const hud = createHud(document.getElementById('hud'));
  if (!record) mountSiteUi(document.getElementById('hud'), { targetSec: plan.targetSec, query, race }, document.querySelector('[data-ctl="sheet"]')); // the site bar: not in a recording
  hud.setNotice(notice);
  hud.onReplay(() => window.sim.replayShow());
  const captionsEl = document.getElementById('captions');
  const captions = createCaptions(captionsEl);
  const labels = createLabels(document.getElementById('labels'));
  const signs = createSigns(document.getElementById('signs'));
  const anchorOfStation = new Map(aidAnchors(route, fuel.stations).map((a) => [a.km, a]));
  let labelItems = [];
  let meHeightPx = 0; // how tall the viewer's figure is on screen, for the size check (state().meHeightPx)
  let obstacleRects = []; // HUD, caption strip and controls on screen: labels and signs keep out
  const ME_TAG_PX = 40; // the "我" tag stands this high over the viewer's head
  models.setAnchors([], null);
  /** Put the viewer at km (the scrubber and the minimap): the models wait for the tiles of the new place. */
  const jumpToKm = (km) => {
    player.seekKm(km);
    markJump();
    renderFrame();
  };
  const controls = record
    ? null
    : createControls(document.getElementById('controls'), {
        sections: course.sections,
        totalKm: course.distanceKm,
        on: {
          togglePlay: () => {
            player.togglePlay();
            syncControls();
          },
          setSpeed: (s) => {
            if (s === 'tour') setMode('tour');
            else {
              setMode('plan');
              player.setSpeed(s);
            }
            syncControls();
          },
          setView: (id) => {
            view = id ? VIEWS[id] ?? view : nextView(view);
            offset = DEFAULT_OFFSET; // another preset starts from its own default
            markJump();
            applyLayout();
            renderFrame();
          },
          resetView: () => resetOffset(),
          seek: jumpToKm,
          hold: (on) => {
            player.hold(on);
            syncControls();
          },
        },
      });
  // The minimap: the whole course, north up. A tap on the line seeks (it prefers the km nearest the viewer where the course doubles back).
  const screen = () => ({ width: window.innerWidth, height: window.innerHeight, record });
  const compactNow = () => !record && isCompact(screen());
  const minimapBox = () => minimapBoxFor(screen());
  let ui = null; // the phone layout's panels (see compact-ui.js); not in a recording
  const minimap = createMinimap(document.getElementById('minimap'), {
    build: (box) => buildMinimap({ route, sectionIdAt: (km) => sectionAt(course, km).id, stations: fuel.stations, box }),
    colors: SECTION_COLORS,
    fallbackColor: FALLBACK_SECTION_COLOR,
    onSeek: jumpToKm,
    onToggle: (collapsed) => {
      if (!collapsed) ui?.opened('minimap');
      placeMinimap();
    },
    interactive: !record,
  });
  minimap.setBox(minimapBox());
  const hudEl = document.getElementById('hud');
  /** Under the caption strip on a wide screen, under the HUD on a portrait phone, in the corner in a landscape phone and when recording. */
  function placeMinimap() {
    if (record) return;
    const dock = captionDock(screen());
    const below = dock === 'side' || (dock === 'top' && !minimap.isCollapsed()); // the round button of a landscape phone sits in the corner, the opened panel under the strip
    minimap.setTop(below ? captionsEl.getBoundingClientRect().bottom + 8 : dock === 'strip' ? hudEl.getBoundingClientRect().bottom + 8 : null);
  }
  if (!record) {
    ui = createCompactUi({
      panels: {
        controls: classPanel(document.getElementById('controls'), controls.moreButton),
        minimap: { isOpen: () => !minimap.isCollapsed(), set: (open) => minimap.setCollapsed(!open) },
      },
      tapAway: document.getElementById('map'),
      onChange: (compact) => {
        minimap.setCollapsed(compact); // a phone starts with the minimap as a small button, a wide screen with the panel
        applyLayout();
        renderFrame();
      },
    });
    if (ui.compact()) minimap.setCollapsed(true);
  }
  const syncControls = () =>
    controls?.sync({
      playing: player.state.playing, holding: player.state.holding, speed: mode === 'tour' ? 'tour' : player.state.speed,
      view: view.id, km: player.km, offsetActive: !isDefault(offset),
    });

  // One frame per animation frame at most, however many pointer events arrive.
  let renderQueued = false;
  const requestRender = () => {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      renderFrame();
    });
  };
  const setOffset = (o) => {
    offset = o;
    requestRender();
  };
  const resetOffset = () => setOffset(DEFAULT_OFFSET);
  const cameraControl = record
    ? null
    : createCameraControl(document.getElementById('map'), { getOffset: () => offset, getView: () => view, onChange: setOffset, onReset: resetOffset });

  /** Switch between plan-paced playback (×N) and the variable-speed tour, keeping the position. */
  function setMode(next) {
    if (next === mode) return;
    const { km } = player;
    const wasPlaying = player.state.playing;
    player.pause();
    player.hold(false);
    mode = next;
    player = mode === 'tour' ? tourPlayer : planPlayer;
    player.seekKm(km);
    if (wasPlaying) player.play();
  }

  /** Window (km) in which a passed event stays on screen: longer when the runner is fast on screen. */
  function calloutWindowKm(km) {
    const moving = player.state.playing || player.state.holding;
    const rate = !moving ? recordRate : mode === 'tour' ? tour.speedAt(km) : kmPerWallSec(plan, km, player.state.speed);
    return Math.max(CALLOUT_MIN_WINDOW_KM, rate * CALLOUT_SECONDS);
  }

  /** The free band between the HUD and the controls, measured by applyLayout(); the lens shift is computed from it. */
  let band = null;
  let paddingKey = '';
  let bandForFinish = false; // the band was measured with the finish banner showing
  /** Keep the runner at one place in that band whatever the view and the offset are. */
  function updatePadding(eff) {
    if (!band) return;
    const frac = runnerScreenFraction(eff);
    const runnerInBand = runnerInBandFor(screen()); // a phone's band is short: the runner stands lower, so that the aid sign and the "我" tag fit above
    const key = `${frac.toFixed(4)}|${band.bandTop.toFixed(1)}|${band.bandBottom.toFixed(1)}|${band.H}|${runnerInBand}`;
    if (key === paddingKey) return;
    paddingKey = key;
    stage.setPadding(lensShiftPadding({ runnerFrac: frac, viewportH: band.H, bandTop: band.bandTop, bandBottom: band.bandBottom, runnerInBand }));
  }

  /**
   * Keep the runner in the free band between the HUD and the controls (they differ on phones and in record mode).
   * Only the slim bars count: a panel that opens over the picture (see compact-ui.js) must not move the camera.
   */
  function applyLayout() {
    const ctlEl = document.getElementById('controls');
    const H = window.innerHeight;
    const dock = captionDock(screen());
    const compact = compactNow();
    captionsEl.dataset.dock = dock;
    const callout = hudEl.querySelector('.callout');
    const calloutH = !compact && callout && !callout.hidden ? callout.offsetHeight + 8 : 0; // a callout must not move the camera
    let bandTop = hudEl.getBoundingClientRect().bottom - calloutH + 6;
    if (dock === 'top') bandTop = Math.max(bandTop, captionsEl.getBoundingClientRect().bottom + 6);
    // Recordings and portrait phones have the caption strip along the bottom: the runner stays above it.
    const capTop = captionsEl.getBoundingClientRect().top;
    const bandBottom = dock === 'bottom' || dock === 'strip' ? capTop - 6 : ctlEl.getBoundingClientRect().top - (dock === 'side' ? 30 : 8);
    band = { H, bandTop, bandBottom };
    minimap.setBox(minimapBox());
    placeMinimap();
    updatePadding(activeView());
  }

  function renderFrame() {
    const km = player.km;
    // The show clock counts only at the line (the loop below updates finishT a frame later after a scrub).
    const sinceFinish = reachedFinish(km, totalKm) ? finishT ?? 0 : null;
    const swingDeg = mode === 'tour' || swingForced ? swingAt(placed, km) : 0;
    const eff = activeView();
    updatePadding(eff); // before the camera: the look-at point is placed inside the padded area
    const follow = cameraFor({ route, headings, km, view: eff, swingDeg: swingDeg + eff.yawDeg });
    // Near the finish the camera tilts up, and after the line it swings around to look at the sky over the show
    // (unless the viewer steers or looks from above).
    const finale = isDefault(offset) && eff.id !== 'overview' ? finaleState({ km, totalKm, finishT: sinceFinish }) : { lead: 0, show: 0 };
    const sky = finaleCamera(follow, eff, finale, { finish: finishLine, centre });
    const rig = finale.lead > 0 || finale.show > 0 ? { ...follow, camera: sky.camera, target: sky.target } : follow;
    stage.setCamera(rig, { ...eff, fovDeg: sky.fovDeg });
    stage.setRunner(rig.runner, { beaconM: eff.beaconM, bodyless: true, hidden: !eff.beaconM });
    const origin = { lon: rig.runner.lon, lat: rig.runner.lat, alt: 0 };
    models.setFocus(origin.lon, origin.lat);
    runnerStats = buildRunnerMesh(runnerMesh, {
      route, km, origin, camera: rig.camera, pack, tables: packTables, targetSec: plan.targetSec, animTime, aidKms,
      selfScale: eff.selfScale ?? 1, packScale: eff.packScale ?? 1, markerHeightM: eff.markerM ?? 0, halo: eff.halo !== false,
      motion: sinceFinish === null ? 1 : Math.max(0, 1 - sinceFinish / RUN_STOP_SEC),
    });
    // The cheering crowds go into the same mesh: as big as the runners, and no farther away than the map shows.
    crowdStats = buildCrowdMesh(runnerMesh, { crowd, origin, camera: rig.camera, km, scale: eff.packScale ?? 1, animTime, maxDistM: visibleM, budget: compactNow() ? PHONE_CROWD_BUDGET : undefined });
    models.setDynamic(origin, runnerMesh.toFloat32Array());
    const sparks = fireworksAt({ km, finishT: sinceFinish, totalKm });
    models.setSparks(showOrigin, sparks.data, sparks.count);
    models.setDusk(duskAt({ km, finishT: sinceFinish, totalKm }));
    sparkCount = sparks.count;
    const hudModel = buildHud({ km, plan, fuel, course, strategy, deckM: rig.runner.deckM });
    hud.render(hudModel, activeEvents(events, km, { windowKm: calloutWindowKm(km) }));
    const spot = cheerAt(cheerSpots, km);
    hud.setCheer(spot ? `加油區 · ${spot.name}` : '');
    hud.setFinish(sinceFinish === null ? null : finishInfo, { canReplay: !record && hasEnded(sinceFinish) });
    if ((sinceFinish !== null) !== bandForFinish) {
      bandForFinish = sinceFinish !== null; // the panel is smaller at the finish: the free band for the camera is taller
      applyLayout();
    }
    captions.render(sinceFinish === null ? captionAt(cues, km, { fallback: hudModel.headline }) : FINISH_CAPTION, { section: SECTION_COLORS[hudModel.sectionId] ?? FALLBACK_SECTION_COLOR });
    updateLabels(km);
    minimap.update(km);
    syncControls();
  }

  /** Landmark names near km and the pace group's tag: where they are in 3D is reported back after the draw. */
  function updateLabels(km) {
    labelItems = labelSet(placed, km).map((lm) => ({
      id: lm.id, text: lm.name, kind: 'landmark', priority: lm.hasModel ? 1 : 3,
      lon: lm.lon, lat: lm.lat, alt: lm.deckM + Math.min(topOfLandmark.get(lm.id) ?? 30, 70) + 5,
    }));
    const pacer = runnerStats?.pacer;
    if (pacer) labelItems.push({ id: 'pacer', text: '配速員', kind: 'pacer', priority: 0, lon: pacer.lon, lat: pacer.lat, alt: pacer.alt });
    const me = runnerStats?.self;
    if (me && view.id !== 'low') labelItems.push({ id: 'me', text: '我', kind: 'me', priority: -1, lon: me.lon, lat: me.lat, alt: me.alt + 0.5 });
    if (me) labelItems.push({ id: 'me-head', kind: 'probe', lon: me.lon, lat: me.lat, alt: me.alt }, { id: 'me-foot', kind: 'probe', lon: me.lon, lat: me.lat, alt: me.footAlt });
    // The aid station signs: the big one for the next station, small ones for the stations after it (all of them from high up).
    const shown = view.id === 'overview' ? allCompact(stationSpecs) : signsFor(stationSpecs, km);
    const signItems = shown.map(({ spec, mode }) => {
      const a = anchorOfStation.get(spec.km);
      const dist = spec.km - km;
      return { id: `aid:${spec.km}`, kind: 'sign', spec, mode, distKm: Math.abs(dist), distText: dist > 0.01 ? `再 ${distanceText(dist)}` : '', lon: a.lon, lat: a.lat, alt: a.alt };
    });
    models.setAnchors([...labelItems, ...signItems], (projected) => {
      // The big sign stays above the viewer's head tag, and the landmark labels keep out of the signs.
      const screenOf = (id) => projected.find((p) => p.id === id)?.screen;
      const mine = screenOf('me');
      const head = screenOf('me-head');
      const foot = screenOf('me-foot');
      meHeightPx = head && foot ? foot.y - head.y : 0;
      const farZ = models.stats().view?.farZ;
      if (foot?.w > 0 && farZ) {
        const eff = activeView();
        visibleM = Math.min(1200, Math.max(60, (FADE_END * farZ * Math.hypot(eff.backM, eff.heightM)) / foot.w));
      }
      // On a phone the signs also stay under the HUD (the top of the free band).
      signs.update(projected.filter((p) => p.kind === 'sign'), animTime, { limitY: mine ? mine.y - ME_TAG_PX : undefined, minTop: compactNow() ? band?.bandTop : undefined });
      labels.setObstacles([...obstacleRects, ...signs.rects()]);
      labels.update(projected.filter((p) => p.kind !== 'sign' && p.kind !== 'probe'));
    });
    const rects = [hudEl, captionsEl, record ? null : document.getElementById('controls')]
      .filter(Boolean)
      .map((e) => e.getBoundingClientRect());
    placeMinimap();
    rects.push(minimap.rect()); // the labels and signs keep out of the minimap, too
    obstacleRects = rects;
    signs.setObstacles(rects);
  }

  let runnerStats = null;
  let crowdStats = null;
  let sparkCount = 0;
  let visibleM = 400; // how far from the camera the map is still drawn (metres): the crowds need no people beyond it
  const state = () => ({
    km: player.km,
    mode,
    raceSec: chipSecAtKm(plan, player.km),
    playing: player.state.playing,
    holding: player.state.holding,
    speed: player.state.speed,
    view: view.id,
    offset,
    finishT,
    sparks: sparkCount,
    camera: { backM: activeView().backM, heightM: activeView().heightM },
    meHeightPx,
    viewportH: window.innerHeight,
    band,
    compact: compactNow(),
  });

  /**
   * Put the runner at km and resolve once the frame is drawn (tiles loaded, map idle).
   * Deterministic: the frame depends only on km, the view and the plan.
   */
  async function seek(km, { kmPerSec = 0, animTime: t, swing = false, finishT: sinceFinish } = {}) {
    showModels(); // the caller waits for the map below, so the models need no waiting of their own
    player.pause();
    swingForced = swing;
    if (Number.isFinite(t)) animTime = t;
    player.seekKm(km);
    // seconds since the finish: the caller sets them (the recorder: from the video time), otherwise the show starts at the line
    finishT = sinceFinish !== undefined ? sinceFinish : reachedFinish(player.km, totalKm) ? 0 : null;
    recordRate = kmPerSec;
    renderFrame();
    await stage.settle();
    if (terrainOn) {
      // The camera height depends on the terrain height under the runner, known once the tiles are in.
      renderFrame();
      await stage.settle();
    }
    return state();
  }

  /** Tour frame at t video seconds: the km, the camera swing and the running animation all follow from t. */
  function seekTour(t, anim = t) {
    const km = tour.kmAtTime(t);
    // After the tour's end the video holds on the finish line for the whole show: the clock runs on past the tour.
    const sinceFinish = reachedFinish(km, totalKm) ? Math.max(0, t - tour.durationSec) : null;
    return seek(km, { kmPerSec: tour.speedAt(km), animTime: anim, swing: true, finishT: sinceFinish });
  }

  window.addEventListener('resize', () => {
    stage.resize();
    applyLayout();
    renderFrame();
  });

  renderFrame(); // fills the HUD, so that applyLayout() can measure it
  applyLayout();
  renderFrame();
  await stage.settle();
  showModels();
  setStatus('');

  if (!record) {
    if (params.get('play') === '1') player.play();
    let last = performance.now();
    let lastFinishT = finishT;
    const loop = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      let dirty = player.tick(dt);
      if (dirty) animTime += dt;
      // The show runs on its own clock once the runner is at the line, and it starts again when the runner is back there.
      const atLine = reachedFinish(player.km, totalKm);
      if (atLine && finishT === null) finishT = 0;
      else if (!atLine && finishT !== null) finishT = null;
      else if (finishT !== null && !hasEnded(finishT)) {
        finishT += dt;
        animTime += dt;
      }
      dirty ||= finishT !== lastFinishT;
      lastFinishT = finishT;
      if (dirty) renderFrame();
      if (jumpPending) {
        tilesReadyFrames = stage.map.areTilesLoaded() ? tilesReadyFrames + 1 : 0;
        if (tilesReadyFrames >= 3) jumpPending = false; // loaded for three frames in a row: the new tiles are drawn
      }
      if (!jumpPending && revealValue < 1) {
        revealValue = stepReveal(revealValue, dt, true);
        models.setReveal(revealValue);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  return {
    race,
    seek,
    seekTour,
    tourSec: tour.durationSec,
    state,
    totalKm: course.distanceKm,
    targetSec: plan.targetSec,
    timeAtKm: (km) => chipSecAtKm(plan, km),
    kmAtTime: (sec) => kmAtTime(plan, sec),
    profile: () => plan.profile,
    setView: (id) => {
      view = VIEWS[id] ?? view;
      offset = DEFAULT_OFFSET;
      applyLayout();
      renderFrame();
    },
    stage,
    models,
    runnerStats: () => runnerStats,
    crowdStats: () => crowdStats,
    visibleM: () => visibleM,
    finishHoldSec: FINISH_HOLD_SEC,
    minimapAt: (km) => minimap.clientPointAt(km),
    replay: () => {
      if (finishT === null) return false;
      finishT = 0;
      renderFrame();
      return true;
    },
    versions: { maplibre: MAPLIBRE_VERSION, terrain: terrainOn },
  };
}

// window.sim exists at once; ready resolves when style, tiles and route are loaded and the first frame is drawn.
const readyApp = boot();
readyApp.catch((e) => {
  console.error(e);
  setStatus(`無法顯示 3D 地圖：${e.message}`, true);
});

window.sim = {
  ready: readyApp.then(() => undefined),
  seek: async (km, opts) => (await readyApp).seek(km, opts),
  seekTour: async (t, anim) => (await readyApp).seekTour(t, anim),
  state: () => readyApp.then((a) => a.state()),
  kmAtTime: async (sec) => (await readyApp).kmAtTime(sec),
  timeAtKm: async (km) => (await readyApp).timeAtKm(km),
  profile: async () => (await readyApp).profile(),
  info: async () => {
    const a = await readyApp;
    return { race: a.race, totalKm: a.totalKm, targetSec: a.targetSec, tourSec: a.tourSec, finishHoldSec: a.finishHoldSec, versions: a.versions, stage: a.stage.stats(), models: a.models.stats(), runners: a.runnerStats(), crowd: a.crowdStats(), visibleM: a.visibleM() };
  },
  setView: async (id) => (await readyApp).setView(id),
  replayShow: async () => (await readyApp).replay(),
  minimapAt: async (km) => (await readyApp).minimapAt(km),
  map: null, // the MapLibre map, set when ready (for debugging)
};
readyApp.then((a) => {
  window.sim.map = a.stage.map;
});
