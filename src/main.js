// Composition root (browser only): inputs -> buildPlan -> buildFuelPlan -> blocks.
import { dataFor } from './data.js';
import { buildPlan } from './domain/pace-model.js';
import { buildFuelPlan } from './domain/fuel-model.js';
import { createInputSchema } from './domain/input-schema.js';
import { blocks } from './views/page/index.js';
import { renderShell, bindNav, pageTitle } from './views/page/nav.js';
import { readRaw, writeRaw, showErrors } from './views/page/inputs.js';
import { render as renderBand, renderToolbar as renderBandToolbar, readStyleControls, writeStyleControls } from './views/wristband/wristband.js';
import { STYLE_IDS } from './views/wristband/style-ids.js';
import { applyFieldErrors } from './views/field.js';
import { refreshSiteLinks } from './views/site-links.js';
import { loadRaw, saveRaw, loadRace } from './persist.js';
import { pickRace, withRace } from './race.js';

const DEBOUNCE_MS = 180;

// inputs go to the model; view settings (wrist size, band styles) only reach the wristband view.
// d is the data of the race on the page (dataFor).
function compute(inputs, view, d) {
  const plan = buildPlan(inputs, d.course, d.params, d.weather);
  const fuel = buildFuelPlan(plan, d.course, d.params);
  return { plan, fuel, view };
}

/** Render one block; a failing block shows a message and leaves the rest of the page alone. */
function safeRender(block, plan, fuel, d) {
  try {
    return block.module.render(plan, fuel, d);
  } catch (e) {
    console.error(`block ${block.id} failed`, e);
    return '<p class="note error">這個區塊無法顯示。其他區塊不受影響。</p>';
  }
}

function boot() {
  const root = document.getElementById('app');
  const bandRoot = document.getElementById('band-view');
  const storage = safeStorage();
  // The URL names the race first, then the race the runner chose last time, then the full marathon.
  const race = pickRace({ search: window.location.search, storedRace: loadRace(storage) });
  const d = dataFor(race);
  document.title = pageTitle(race);
  const schema = createInputSchema(d.params, d.weather, { bandStyles: STYLE_IDS, course: d.course });
  const env = { storage, history: window.history, location: window.location, race };
  const params = new URLSearchParams(window.location.search);

  let raw = loadRaw(schema, { search: window.location.search, storage, race });
  let view = params.get('view') === 'band' ? 'band' : '';
  let current = null; // last valid { plan, fuel, view }
  let validQuery = withRace('', race); // the inputs of `current` and the race as a query string; links to the 3D page carry it
  let timer = null;

  root.innerHTML = renderShell(blocks, d.course, { race });
  bandRoot.innerHTML = `${renderBandToolbar(schema, raw, { course: d.course, race })}<div id="band-dynamic"></div>`;
  const bandDynamic = bandRoot.querySelector('#band-dynamic');
  for (const b of blocks) {
    if (typeof b.module.renderStatic === 'function') {
      root.querySelector(`[data-static="${b.id}"]`).innerHTML = b.module.renderStatic(schema, raw, d);
    }
  }

  function update() {
    const { inputs, view: viewInputs, errors } = schema.parse(raw);
    if (inputs) {
      try {
        current = compute(inputs, viewInputs, d);
        validQuery = withRace(schema.toQuery(raw), race);
        saveRaw(schema, raw, { ...env, view });
      } catch (e) {
        errors.general = e instanceof RangeError ? e.message : '未知錯誤';
        console.error('plan failed', e);
      }
    }
    if (!current) {
      const defaults = schema.parse(schema.defaults());
      current = compute(defaults.inputs, defaults.view, d);
    }
    const { plan, fuel, view: viewSettings } = current;
    for (const b of blocks) root.querySelector(`[data-block="${b.id}"]`).innerHTML = safeRender(b, plan, fuel, d);
    bandDynamic.innerHTML = renderBand(plan, fuel, d, viewSettings, bandRoot);
    refreshSiteLinks(root, 'info', validQuery);
    showErrors(root, errors, plan);
    applyFieldErrors(bandRoot, errors);
  }

  function setView(next) {
    view = next;
    document.body.classList.toggle('view-band', view === 'band');
    saveRaw(schema, raw, { ...env, view });
  }

  // The wrist field exists twice (form and band toolbar). Keep both copies equal.
  const wristFields = () => [...document.querySelectorAll('input[name="wristMm"]')];
  function syncWrist(value) {
    for (const el of wristFields()) if (el.value !== value) el.value = value;
  }

  function readFrom(target) {
    if (target.name === 'wristMm') syncWrist(target.value);
    // The style controls live in the band toolbar, outside the form.
    raw = { ...readRaw(root, schema, raw), ...readStyleControls(bandRoot) };
  }

  const isField = (e) => e.target.closest('#input-form') || e.target.closest('.band-toolbar');
  document.addEventListener('input', (e) => {
    if (!isField(e)) return;
    readFrom(e.target);
    clearTimeout(timer);
    timer = setTimeout(update, DEBOUNCE_MS);
  });
  document.addEventListener('change', (e) => {
    if (!isField(e)) return;
    readFrom(e.target);
    clearTimeout(timer);
    update();
  });
  document.addEventListener('click', (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    if (action === 'reset-inputs') {
      raw = schema.defaults();
      writeRaw(root, schema, raw);
      syncWrist(raw.wristMm);
      writeStyleControls(bandRoot, raw);
      update();
    } else if (action === 'open-band') {
      setView('band');
      window.scrollTo(0, 0);
    } else if (action === 'close-band') {
      setView('');
    } else if (action === 'print-band') {
      window.print();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && view === 'band') setView('');
  });

  bindNav(root);
  update();
  document.body.classList.toggle('view-band', view === 'band');
}

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

if (typeof document !== 'undefined') boot();
