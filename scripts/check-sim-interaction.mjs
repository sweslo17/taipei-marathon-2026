#!/usr/bin/env node
// Headless check of the 3D page: camera control and models after a jump (wheel zoom, drag orbit, touch, reset, no orbit
// from the HUD or the controls, no effect in record mode, models held back until the tiles are in), the minimap (it does
// not overlap the panels, a click seeks, a click where the course doubles back picks the km nearest the viewer, it folds)
// and the finish (banner, fireworks, replay button).
//   node scripts/check-sim-interaction.mjs [--gl default|swiftshader|metal|gl] [--shots dir]
// Starts its own server and its own Chrome (scripts/lib/cdp.mjs). Exit code 1 when a check fails.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { startServer } from './serve.mjs';
import { launchBrowser, Page } from './lib/cdp.mjs';
import { createArgs } from './lib/args.mjs';
import { freeFraction, minFreeFraction } from '../sim/core/screen-class.js';
import { SPEEDS, nextSpeed } from '../sim/core/playback.js';

const args = createArgs();
const shotsDir = args.get('shots', '');
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const local = await startServer({ port: 0 });
const { cdp, close } = await launchBrowser({ gl: args.get('gl', 'default') });
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const errsCheck = (page, what) => {
  const errs = page.errors();
  check(`no console errors on ${what}`, errs.length === 0, errs.slice(0, 2).join(' | '));
};
const fmt = (o) => `zoom ${o.zoom.toFixed(2)}, yaw ${o.yawDeg.toFixed(1)}, pitch ${o.pitchDeg.toFixed(1)}`;

async function open({ mobile = false, landscape = false, size: wh = null, query = '' } = {}) {
  const size = wh ? { width: wh[0], height: wh[1], mobile: true } : landscape ? { width: 844, height: 390, mobile: true } : mobile ? { width: 390, height: 844, mobile: true } : { width: 1280, height: 720 };
  const page = await Page.open(cdp, { ...size, deviceScaleFactor: 1 });
  await page.goto(`${local.url}sim/index.html?view=chase&terrain=0&km=9.6${query}`);
  await page.eval('window.sim.ready');
  await page.eval('window.sim.seek(9.6, { animTime: 0.35 })');
  return page;
}
const state = (page) => page.eval('window.sim.state()');
const settle = (page, ms = 400) => page.eval(`new Promise((r) => setTimeout(r, ${ms}))`);
const mouse = (page, type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
async function drag(page, from, to, { button = 'left', modifiers = 0 } = {}) {
  const buttons = button === 'right' ? 2 : 1;
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from[0], y: from[1] });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from[0], y: from[1], button, buttons, clickCount: 1, modifiers });
  for (let i = 1; i <= 6; i++) {
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from[0] + ((to[0] - from[0]) * i) / 6, y: from[1] + ((to[1] - from[1]) * i) / 6, button, buttons, modifiers });
  }
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to[0], y: to[1], button, buttons: 0, clickCount: 1, modifiers });
  await settle(page, 250);
}
const wheel = async (page, deltaY, x = 640, y = 300, modifiers = 0) => {
  await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY, modifiers });
  await settle(page, 120);
};
const shot = async (page, name) => {
  if (!shotsDir) return;
  await mkdir(shotsDir, { recursive: true });
  await writeFile(path.join(shotsDir, name), await page.screenshot());
};

try {
  // ---------------- desktop ----------------
  let page = await open();
  let s0 = await state(page);
  check('starts with the default view', near(s0.offset.zoom, 1) && near(s0.offset.yawDeg, 0) && near(s0.offset.pitchDeg, 0), fmt(s0.offset));
  const resetBtn = () => page.eval(`document.querySelector('[data-ctl="reset-view"]').disabled`);
  check('the reset button is disabled while the view is the default', (await resetBtn()) === true);

  await wheel(page, -300);
  await wheel(page, -300);
  let s1 = await state(page);
  check('wheel up zooms in', s1.offset.zoom < 0.8 && s1.camera.heightM < s0.camera.heightM, `${fmt(s1.offset)}, camera ${s1.camera.heightM.toFixed(1)} m up`);
  await shot(page, 'wheel-in.png');
  await wheel(page, 900);
  await wheel(page, 900);
  await wheel(page, 900);
  let s2 = await state(page);
  check('wheel down zooms out', s2.offset.zoom > 1.5 && s2.camera.heightM > s0.camera.heightM, `${fmt(s2.offset)}, camera ${s2.camera.heightM.toFixed(0)} m up`);
  await shot(page, 'wheel-out.png');
  for (let i = 0; i < 30; i++) await wheel(page, 800);
  const wide = await state(page);
  check('zoom out stops at a limit', wide.offset.zoom < 9 && wide.camera.heightM < 500, `${fmt(wide.offset)}, camera ${wide.camera.heightM.toFixed(0)} m up`);
  for (let i = 0; i < 40; i++) await wheel(page, -800);
  const close_ = await state(page);
  check('zoom in stops near first person', close_.camera.heightM >= 3.5 && close_.camera.heightM < 12, `camera ${close_.camera.heightM.toFixed(1)} m up, ${close_.camera.backM.toFixed(1)} m back`);
  await shot(page, 'zoom-in-limit.png');

  await page.eval('document.querySelector(\'[data-ctl="reset-view"]\').click()');
  await settle(page, 200);
  check('the reset button restores the default', near((await state(page)).offset.zoom, 1) && (await resetBtn()) === true);

  const kmBefore = (await state(page)).km;
  await drag(page, [640, 300], [760, 360]);
  let s3 = await state(page);
  check('left drag orbits and tilts', Math.abs(s3.offset.yawDeg) > 20 && Math.abs(s3.offset.pitchDeg) > 5, fmt(s3.offset));
  check('the drag does not move the runner along the course', near(s3.km, kmBefore, 1e-9), `km ${s3.km}`);
  check('the reset button is enabled after an orbit', (await resetBtn()) === false);
  await shot(page, 'orbit-right.png');
  await drag(page, [640, 300], [300, 300]);
  await drag(page, [640, 300], [300, 300]);
  const s3b = await state(page);
  check('a long drag wraps the yaw', s3b.offset.yawDeg >= -180 && s3b.offset.yawDeg <= 180, fmt(s3b.offset));
  await shot(page, 'orbit-far.png');

  await drag(page, [640, 300], [640, 360], { button: 'right' });
  const s4 = await state(page);
  check('right drag tilts and rotates too', s4.offset.pitchDeg !== s3b.offset.pitchDeg, fmt(s4.offset));
  await drag(page, [640, 300], [680, 280], { modifiers: 2 }); // ctrl
  check('ctrl drag works', (await state(page)).offset.yawDeg !== s4.offset.yawDeg);

  // the offset persists while the runner moves, and the loop does not undo it
  const held = (await state(page)).offset;
  await page.eval('document.querySelector(\'[data-ctl="play"]\').click()');
  await settle(page, 1500);
  const moving = await state(page);
  check('playback runs with the offset kept', moving.playing && moving.km > kmBefore + 0.02 && near(moving.offset.yawDeg, held.yawDeg) && near(moving.offset.zoom, held.zoom), `km ${moving.km.toFixed(3)}, ${fmt(moving.offset)}`);
  await drag(page, [640, 250], [700, 250]); // adjust while playing
  const adjusted = await state(page);
  check('a drag while playing still adjusts the view', Math.abs(adjusted.offset.yawDeg - moving.offset.yawDeg) > 5 && adjusted.km >= moving.km);
  await page.eval('document.querySelector(\'[data-ctl="play"]\').click()');

  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 700, y: 200, button: 'left', buttons: 1, clickCount: 2 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 700, y: 200, button: 'left', buttons: 0, clickCount: 2 });
  await settle(page, 250);
  const dbl = await state(page);
  check('double click resets the view', near(dbl.offset.zoom, 1) && near(dbl.offset.yawDeg, 0) && near(dbl.offset.pitchDeg, 0), fmt(dbl.offset));

  // dragging on the HUD, the caption strip or the controls must not orbit the map
  const boxes = await page.eval(`(() => { const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }; return { hud: r('#hud'), controls: r('#controls .row-jumps'), caption: r('#captions') }; })()`);
  for (const [name, at] of Object.entries(boxes)) {
    await page.eval('document.querySelector(\'[data-ctl="reset-view"]\').click()'); // each panel starts from the default view
    await settle(page, 150);
    await drag(page, at, [at[0] + 90, at[1] + 20]);
    await wheel(page, -400, at[0], at[1]);
    const st = await state(page);
    check(`dragging or scrolling on the ${name} does not move the camera`, near(st.offset.yawDeg, 0) && near(st.offset.zoom, 1) && near(st.offset.pitchDeg, 0), fmt(st.offset));
  }
  await page.eval(`(() => { const r = document.querySelector('[data-ctl="scrub"]'); r.value = '12'; r.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('the scrubber still seeks', Math.abs((await state(page)).km - 12) < 0.01);
  await page.close();

  // ---------------- jump: the models wait for the tiles ----------------
  page = await open();
  const seenReveal = [];
  await page.eval(`(() => { const r = document.querySelector('[data-ctl="scrub"]'); r.value = '30'; r.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  for (let i = 0; i < 40; i++) {
    seenReveal.push((await page.eval('window.sim.info()')).models.reveal);
    await settle(page, 60);
  }
  check('after a jump the models are held back, then shown', seenReveal.some((v) => v < 0.5) && seenReveal.at(-1) === 1, seenReveal.filter((_, i) => i % 5 === 0).map((v) => v.toFixed(2)).join(' '));
  // scrubbing quickly: many jumps in a row, then rest
  for (let k = 5; k <= 41; k += 4) {
    await page.eval(`(() => { const r = document.querySelector('[data-ctl="scrub"]'); r.value = '${k}'; r.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await settle(page, 40);
  }
  await settle(page, 2500);
  const rest = await page.eval('window.sim.info()');
  check('after quick scrubbing everything shows again', rest.models.reveal === 1 && (await state(page)).km > 40);
  await shot(page, 'after-scrub.png');
  const errs = page.errors();
  check('no console errors on the desktop page', errs.length === 0, errs.slice(0, 2).join(' | '));
  await page.close();


  // ---------------- minimap (desktop) ----------------
  page = await open();
  const rectOf = (sel) => page.eval(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; })()`);
  const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const clickAt = async (p) => {
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
    await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1 });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', buttons: 0, clickCount: 1 });
    await settle(page, 250);
  };
  const mm = await rectOf('#minimap');
  const others = { hud: await rectOf('#hud'), captions: await rectOf('#captions'), controls: await rectOf('#controls') };
  check('the minimap is on screen', mm.x0 >= 0 && mm.y0 >= 0 && mm.x1 <= 1280 && mm.y1 <= 720, JSON.stringify(mm));
  for (const [name, r] of Object.entries(others)) check(`the minimap does not overlap the ${name}`, !overlaps(mm, r), `${name} ${JSON.stringify(r)}`);
  check('the minimap leaves the attribution line free', mm.y1 < 700);
  await shot(page, 'minimap-desktop.png');
  const model = await page.eval(`(() => { const c = document.querySelector('#minimap canvas'); return { w: c.clientWidth, h: c.clientHeight, backing: c.width }; })()`);
  check('the canvas backing store matches the pixel ratio', model.backing === Math.round(model.w * 1), JSON.stringify(model));

  let here = await state(page);
  const at17 = await page.eval('window.sim.minimapAt(17)');
  await clickAt(at17);
  const jumped = await state(page);
  check('a click on the line seeks to that km', Math.abs(jumped.km - 17) < 0.4, `km ${jumped.km.toFixed(2)}`);
  check('the click does not tilt or zoom the camera', near(jumped.offset.zoom, 1) && near(jumped.offset.yawDeg, 0));
  // an empty spot of the drawing: the grid point farthest from the line
  const canvasRect = await rectOf('#minimap canvas');
  const linePoints = [];
  for (let km = 0; km <= 42.2; km += 0.25) linePoints.push(await page.eval(`window.sim.minimapAt(${km})`));
  let empty = { d: -1 };
  for (let x = canvasRect.x0 + 10; x < canvasRect.x1 - 10; x += 6) {
    for (let y = canvasRect.y0 + 10; y < canvasRect.y1 - 10; y += 6) {
      const d = Math.min(...linePoints.map((p) => Math.hypot(p.x - x, p.y - y)));
      if (d > empty.d) empty = { x, y, d };
    }
  }
  check('the drawing has room away from the line for this check', empty.d > 22, `${empty.d.toFixed(0)} px`);
  await clickAt(empty);
  check('a click away from the line does nothing', Math.abs((await state(page)).km - jumped.km) < 1e-9);

  // the course doubles back: about km 25.75 and km 29 are drawn on top of each other
  await page.eval('window.sim.seek(25.4, { animTime: 0.35 })');
  const spot = await page.eval('window.sim.minimapAt(25.75)');
  const other = await page.eval('window.sim.minimapAt(29)');
  check('two far apart kms are drawn within two pixels of each other', Math.hypot(spot.x - other.x, spot.y - other.y) < 2, `${Math.hypot(spot.x - other.x, spot.y - other.y).toFixed(2)} px`);
  await clickAt(spot);
  const nearFirst = await state(page);
  check('where the course doubles back, the click picks the km near the viewer (viewer at 25.4)', Math.abs(nearFirst.km - 25.75) < 1.2, `km ${nearFirst.km.toFixed(2)}`);
  await page.eval('window.sim.seek(29.3, { animTime: 0.35 })');
  await clickAt(spot);
  const nearSecond = await state(page);
  check('and the other km when the viewer is near that one (viewer at 29.3)', Math.abs(nearSecond.km - 29) < 1.2, `km ${nearSecond.km.toFixed(2)}`);
  await clickAt(spot);
  const flipped = await state(page);
  check('a second click on the same place goes to the other leg', Math.abs(flipped.km - 25.75) < 1.2, `km ${flipped.km.toFixed(2)}`);
  await clickAt(spot);
  check('and a third comes back', Math.abs((await state(page)).km - 29) < 1.2);

  await drag(page, [mm.x0 + 40, mm.y0 + 60], [mm.x0 + 120, mm.y0 + 90]);
  await wheel(page, -400, mm.x0 + 60, mm.y0 + 60);
  const idle = await state(page);
  check('dragging or scrolling on the minimap does not move the camera', near(idle.offset.zoom, 1) && near(idle.offset.yawDeg, 0) && near(idle.offset.pitchDeg, 0), fmt(idle.offset));

  await page.eval(`document.querySelector('#minimap [data-mm="toggle"]').click()`);
  const folded = await rectOf('#minimap');
  check('a tap on the header folds the panel to its header', folded.y1 - folded.y0 < 50 && (await page.eval(`getComputedStyle(document.querySelector('#minimap canvas')).display`)) === 'none', `height ${(folded.y1 - folded.y0).toFixed(0)}`);
  await shot(page, 'minimap-folded.png');
  await page.eval(`document.querySelector('#minimap [data-mm="toggle"]').click()`);
  const unfolded = await rectOf('#minimap');
  check('and unfolds it again', unfolded.y1 - unfolded.y0 > 100);

  // while the viewer runs, the minimap follows (same km as the HUD)
  await page.eval('window.sim.seek(5, { animTime: 0.35 })');
  const p5 = await page.eval('window.sim.minimapAt(5)');
  const p6 = await page.eval('window.sim.minimapAt(6)');
  check('the minimap reads the position of the viewer', Math.hypot(p5.x - p6.x, p5.y - p6.y) > 1);
  const kmText = await page.eval(`document.querySelector('#minimap [data-mm="km"]').textContent`);
  check('and shows the km in its header', kmText.includes('5.0'), kmText);
  errsCheck(page, 'the minimap page');
  await page.close();

  // ---------------- minimap (record mode: compact, nothing to click) ----------------
  page = await open({ query: '&record=1' });
  const mr = await rectOf('#minimap');
  const hr = await rectOf('#hud');
  const cr = await rectOf('#captions');
  check('record mode shows the minimap in the corner, clear of the HUD and the captions', mr.x0 > 640 && mr.y0 < 20 && !overlaps(mr, hr) && !overlaps(mr, cr), JSON.stringify(mr));
  check('and it is compact', mr.x1 - mr.x0 < 280 && mr.y1 - mr.y0 < 190, `${(mr.x1 - mr.x0).toFixed(0)} x ${(mr.y1 - mr.y0).toFixed(0)}`);
  check('and it takes no clicks', (await page.eval(`getComputedStyle(document.querySelector('#minimap')).pointerEvents`)) === 'none');
  await shot(page, 'minimap-record.png');
  await page.close();

  // ---------------- the compact layout: phones in portrait and in landscape ----------------
  // Nothing opens over the picture except the sheet of the "更多" button and the minimap panel: the HUD is one fixed block and the
  // reminder is one fixed band (the action in large type, then the next reminder with its distance).
  const shown = (page, sel) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return Boolean(e) && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0; })()`);
  const classOn = (page, sel, cls) => page.eval(`document.querySelector(${JSON.stringify(sel)}).classList.contains(${JSON.stringify(cls)})`);
  const open_ = (page) => page.eval(`({ hud: document.querySelector('#hud').classList.contains('open'), cap: document.querySelector('#captions').classList.contains('open'), ctl: document.querySelector('#controls').classList.contains('open'), mm: !document.querySelector('#minimap').classList.contains('collapsed') })`);
  const tapSel = (page, sel) => page.eval(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const textOf = (page, sel) => page.eval(`(document.querySelector(${JSON.stringify(sel)})?.textContent ?? '').replace(/\\s+/g, ' ').trim()`);
  const styleOf = (page, sel, prop, pseudo = null) => page.eval(`getComputedStyle(document.querySelector(${JSON.stringify(sel)}), ${JSON.stringify(pseudo)}).${prop}`);
  /** What is cut off in the band right now: the action (clipped by height) or the next line (clipped by width). */
  const clipped = (page) => page.eval(`(() => {
    const act = document.querySelector('.cap-act');
    const row = document.querySelector('.cap-nxt');
    const next = document.querySelector('.cap-nxt-text');
    const rowShown = getComputedStyle(row).display !== 'none' && !row.hidden;
    return { act: act.scrollHeight > act.clientHeight + 1, next: rowShown && next.scrollWidth > next.clientWidth + 1, brief: document.querySelector('.hud-brief').scrollWidth > document.querySelector('.hud-brief').clientWidth + 1 };
  })()`);
  const MM_BTN = '#minimap [data-mm="toggle"]';
  const MORE = '[data-ctl="more"]';

  for (const [label, opts, W, H, tag] of [
    ['portrait 390x844', { mobile: true }, 390, 844, 'phone'],
    ['portrait 320x568', { size: [320, 568] }, 320, 568, 'small'],
    ['landscape 844x390', { landscape: true }, 844, 390, 'landscape'],
  ]) {
    page = await open(opts);
    await page.eval('window.sim.seek(4.8, { animTime: 0.35 })');
    await settle(page, 500);
    const st = await state(page);
    const need = minFreeFraction({ width: W, height: H });
    const freeNow = freeFraction({ height: st.band.H, bandTop: st.band.bandTop, bandBottom: st.band.bandBottom });
    check(`${label}: the compact layout is on`, st.compact === true && (await classOn(page, 'body', 'compact')));
    check(`${label}: the 3D view keeps at least ${Math.round(need * 100)}% of the height free`, freeNow >= need, `${(freeNow * 100).toFixed(1)}%`);
    const hudR = await rectOf('#hud');
    const capR = await rectOf('#captions');
    const ctlR = await rectOf('#controls');
    const mmR = await rectOf('#minimap');
    check(`${label}: nothing is outside the screen`, [hudR, capR, ctlR, mmR].every((r) => r.x0 >= -0.5 && r.y0 >= -0.5 && r.x1 <= W + 0.5 && r.y1 <= H + 0.5), JSON.stringify({ hudR, capR, ctlR, mmR }));
    check(`${label}: the HUD, the caption band, the controls and the minimap button do not overlap`, !overlaps(hudR, capR) && !overlaps(hudR, ctlR) && !overlaps(hudR, mmR) && !overlaps(capR, ctlR) && !overlaps(capR, mmR) && !overlaps(ctlR, mmR), JSON.stringify({ hudR, capR, ctlR, mmR }));
    check(`${label}: the HUD is under 70 px, the caption band under 60 px, the controls under 64 px`, hudR.y1 - hudR.y0 < 70 && capR.y1 - capR.y0 < 60 && ctlR.y1 - ctlR.y0 < 64, `${(hudR.y1 - hudR.y0).toFixed(0)}, ${(capR.y1 - capR.y0).toFixed(0)}, ${(ctlR.y1 - ctlR.y0).toFixed(0)} px`);

    // the HUD: one fixed block. Row 1 km and road, row 2 target pace, watch pace, grade and chip time. Nothing opens.
    const brief = await textOf(page, '.hud-brief');
    check(`${label}: the HUD has the km and the road, then the target pace, the watch pace, the grade and the chip time`,
      (await textOf(page, '[data-hud="km"]')).includes('4.8') && (await textOf(page, '.road-short')).length > 1 && /目標.*\d:\d\d.*手錶.*\d:\d\d.*坡度.*%.*\d+:\d\d:\d\d/.test(brief), brief);
    check(`${label}: the road shows without its note, in one line`, !(await textOf(page, '.road-short')).includes('（') && (await shown(page, '.road-short')) && !(await shown(page, '.road')));
    check(`${label}: the link to the info page is small and in the bar`, (await shown(page, '.hud-pill')) && (await page.eval(`document.querySelector('.hud-pill').getBoundingClientRect().height`)) <= 32 && /index\.html/.test(await page.eval(`document.querySelector('.hud-pill').getAttribute('href')`)));
    check(`${label}: the rest of the HUD (stations, headline, deck) and the old open-and-close bits are gone`, !(await shown(page, '#hud .stats')) && !(await shown(page, '#hud .aid')) && !(await shown(page, '#hud .headline')) && !(await shown(page, '#hud .hud-body')) && (await page.eval(`!document.querySelector('.hud-caret') && !document.querySelector('.cap-line') && !document.querySelector('.cap-pill')`)));
    // the caption band: the action in large type, the next reminder with its distance
    check(`${label}: the caption band shows the short action with its icon, and the long caption is not shown`, (await shown(page, '.cap-band')) && !(await shown(page, '#captions .cap-wide')) && (await textOf(page, '.cap-act')) === '5K 水站：吃膠＋喝水' && (await shown(page, '.cap-badge svg')));
    check(`${label}: the action is 17 px or more, the next line 14 px or more`, parseFloat(await styleOf(page, '.cap-act', 'fontSize')) >= 17 && parseFloat(await styleOf(page, '.cap-nxt-text', 'fontSize')) >= 14 && parseFloat(await styleOf(page, '.cap-chip', 'fontSize')) >= 14);
    check(`${label}: the next line has the distance chip and the next reminder`, /^再 \d+ (公尺|公里)$/.test(await textOf(page, '.cap-chip')) && (await textOf(page, '.cap-nxt-text')).length > 3, `${await textOf(page, '.cap-chip')} | ${await textOf(page, '.cap-nxt-text')}`);
    check(`${label}: an urgent cue (eat the gel) has its own tone and icon`, (await page.eval(`document.querySelector('#captions').dataset.tone + '/' + document.querySelector('#captions').dataset.icon`)) === 'urgent/gel' && (await styleOf(page, '#captions', 'borderTopWidth')) === '2px');
    const nothingCut = await clipped(page);
    check(`${label}: nothing is cut off in the band or in the HUD row`, !nothingCut.act && !nothingCut.next && !nothingCut.brief, JSON.stringify(nothingCut));
    check(`${label}: the aid sign hangs under the HUD`, await page.eval(`(() => { const hud = document.querySelector('#hud').getBoundingClientRect().bottom; return [...document.querySelectorAll('.sign-big')].filter((e) => e.style.visibility === 'visible').every((e) => e.getBoundingClientRect().top >= hud); })()`));
    check(`${label}: the minimap is a small round button`, mmR.x1 - mmR.x0 <= 48 && mmR.y1 - mmR.y0 <= 48 && (await classOn(page, '#minimap', 'collapsed')), `${(mmR.x1 - mmR.x0).toFixed(0)} px`);
    check(`${label}: the scrubber and the section jumps are hidden, and the speed row and the view row are replaced by two buttons`, !(await shown(page, '[data-ctl="scrub"]')) && !(await shown(page, '[data-ctl="jumps"]')) && !(await shown(page, '[data-ctl="speeds"]')) && !(await shown(page, '[data-ctl="views"]')) && (await shown(page, '[data-ctl="speed-cycle"]')) && (await shown(page, '[data-ctl="view-cycle"]')) && (await shown(page, MORE)));
    await shot(page, `compact-${tag}-default.png`);

    // a tap on the HUD or on the caption band opens nothing
    await tapSel(page, '#hud [data-hud="bar"]');
    await tapSel(page, '.cap-band');
    const none = await open_(page);
    check(`${label}: a tap on the HUD or on the caption band opens nothing`, !none.hud && !none.cap && !none.ctl && !none.mm && !(await shown(page, '#hud .stats')), JSON.stringify(none));

    // the speed button and the view button go round
    const speed0 = (await state(page)).speed;
    const mode0 = (await state(page)).mode;
    const current = mode0 === 'tour' ? 'tour' : speed0;
    await tapSel(page, '[data-ctl="speed-cycle"]');
    await settle(page, 150);
    const speed1 = await state(page);
    check(`${label}: the speed button goes to the next speed`, (speed1.mode === 'tour' ? 'tour' : speed1.speed) === nextSpeed(current), `${current} -> ${speed1.mode === 'tour' ? 'tour' : speed1.speed}`);
    check(`${label}: and shows it`, (await page.eval(`document.querySelector('[data-ctl="speed-label"]').textContent`)) === (speed1.mode === 'tour' ? '導覽' : `×${speed1.speed}`));
    for (let i = 0; i < SPEEDS.length; i++) await tapSel(page, '[data-ctl="speed-cycle"]');
    await settle(page, 150);
    const speed2 = await state(page);
    check(`${label}: after all the speeds it is back to the first`, (speed2.mode === 'tour' ? 'tour' : speed2.speed) === current);
    const view0 = (await state(page)).view;
    await tapSel(page, '[data-ctl="view-cycle"]');
    await settle(page, 300);
    const view1 = await state(page);
    check(`${label}: the view button goes to the next view`, view1.view !== view0, `${view0} -> ${view1.view}`);
    check(`${label}: and the camera band stays`, near(view1.band.bandTop, st.band.bandTop, 0.5) && near(view1.band.bandBottom, st.band.bandBottom, 0.5));
    await tapSel(page, '[data-ctl="view-cycle"]');
    await tapSel(page, '[data-ctl="view-cycle"]');
    await settle(page, 300);
    check(`${label}: three taps bring the view round again`, (await state(page)).view === view0);

    // the sheet of "更多" opens by a tap; it has the scrubber, the section jumps, the reset button and the site row
    await tapSel(page, MORE);
    let o = await open_(page);
    check(`${label}: the "更多" button opens the sheet with the scrubber, the section jumps and the site row`, o.ctl && (await shown(page, '[data-ctl="scrub"]')) && (await shown(page, '[data-ctl="jumps"]')) && (await shown(page, '[data-ctl="reset-view"]')) && (await shown(page, '[data-ctl="sheet"] .hud-site-body')) && (await shown(page, '[data-ctl="sheet"] .hud-target')));
    await shot(page, `compact-${tag}-sheet.png`);
    const sheetR = await rectOf('[data-ctl="sheet"]');
    check(`${label}: the sheet is on the screen`, sheetR.x0 >= -0.5 && sheetR.x1 <= W + 0.5 && sheetR.y0 >= 0 && sheetR.y1 <= H);
    // the scrubber in the sheet seeks
    await page.eval(`(() => { const r = document.querySelector('[data-ctl="scrub"]'); r.value = '18'; r.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await settle(page, 300);
    check(`${label}: the scrubber in the sheet seeks`, Math.abs((await state(page)).km - 18) < 0.05);
    await tapSel(page, MM_BTN);
    o = await open_(page);
    check(`${label}: the minimap button opens the minimap and closes the sheet`, o.mm && !o.ctl);
    const mmOpen = await rectOf('#minimap');
    check(`${label}: the opened minimap is on the screen and clear of the HUD and the controls`, mmOpen.x0 >= 0 && mmOpen.x1 <= W && mmOpen.y1 <= H && !overlaps(mmOpen, hudR) && !overlaps(mmOpen, ctlR), JSON.stringify(mmOpen));
    await shot(page, `compact-${tag}-minimap.png`);
    const kmBefore = (await state(page)).km;
    const target = kmBefore > 30 ? 8 : 33;
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const pt = await page.eval(`window.sim.minimapAt(${target})`);
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x, y: pt.y, id: 0 }] });
    await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settle(page, 300);
    check(`${label}: a tap on the line of the opened minimap seeks`, Math.abs((await state(page)).km - target) < 1.2, `km ${(await state(page)).km.toFixed(2)} (wanted ${target})`);
    const open2 = await state(page);
    check(`${label}: opening the panels did not move the camera band`, near(open2.band.bandTop, st.band.bandTop, 0.5) && near(open2.band.bandBottom, st.band.bandBottom, 0.5), JSON.stringify(open2.band));

    // a tap on the map puts everything away
    await tapSel(page, MORE);
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: W * 0.4, y: hudR.y1 + 30, id: 0 }] }); // on the map, in the strip between the HUD and the open sheet
    await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settle(page, 200);
    o = await open_(page);
    check(`${label}: a tap on the map closes every panel`, !o.ctl && !o.mm, JSON.stringify(o));
    await tapSel(page, MORE);
    await tapSel(page, MORE);
    check(`${label}: a second tap on "更多" closes the sheet`, !(await open_(page)).ctl);

    // the cue changes: the band flashes once (and not at all for people who ask for less motion); a climb is urgent, with its own icon
    await page.eval(`(() => { window.__flashes = 0; document.querySelector('#captions').addEventListener('animationstart', (e) => { if (e.animationName === 'cap-flash') window.__flashes++; }); })()`);
    await page.eval('window.sim.seek(20.5, { animTime: 0.35 })');
    await settle(page, 200);
    check(`${label}: a new cue (the viaduct ramp) shows its short text, in the climb tone`, (await textOf(page, '.cap-act')) === '上匝道 0.3 公里：縮小步幅' && (await page.eval(`document.querySelector('#captions').dataset.tone + '/' + document.querySelector('#captions').dataset.icon`)) === 'urgent/climb');
    check(`${label}: and the band flashed once`, (await page.eval('window.__flashes')) === 1, `${await page.eval('window.__flashes')} flashes`);
    await page.eval('window.sim.seek(20.55, { animTime: 0.35 })');
    await settle(page, 200);
    check(`${label}: the same cue a few metres on does not flash again`, (await page.eval('window.__flashes')) === 1);
    check(`${label}: the grade shows in colour on a climb, and not on the flat`, (await page.eval(`document.querySelector('.hud-brief [data-hud="grade"]').dataset.slope`)) === 'up' && (await styleOf(page, '.hud-brief [data-hud="grade"]', 'color')) !== (await styleOf(page, '.hud-brief [data-hud="watch"]', 'color')));
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.eval('window.sim.seek(26.2, { animTime: 0.35 })');
    await settle(page, 200);
    check(`${label}: with reduced motion there is no flash animation, and the descent is not urgent`, (await styleOf(page, '#captions', 'animationName', '::after')) === 'none' && (await page.eval(`document.querySelector('#captions').dataset.tone`)) === 'info' && (await page.eval(`document.querySelector('.hud-brief [data-hud="grade"]').dataset.slope`)) === 'down');
    await page.send('Emulation.setEmulatedMedia', { features: [] });
    await shot(page, `compact-${tag}-descent.png`);

    // along the whole course: no action and no next line is cut off, the band keeps its place, the sign stays under the HUD
    let cut = 0;
    let moved = 0;
    let signOver = 0;
    let firstCut = '';
    const place0 = await rectOf('#captions');
    for (let km = 0.4; km < 42.1; km += 1.1) {
      await page.eval(`window.sim.seek(${km}, { animTime: 0.35 })`);
      const c = await clipped(page);
      if (c.act || c.next || c.brief) {
        cut++;
        firstCut ||= `${km.toFixed(1)} km: ${JSON.stringify(c)}`;
      }
      const r = await rectOf('#captions');
      if (Math.abs(r.y0 - place0.y0) > 0.5 || Math.abs(r.y1 - place0.y1) > 0.5) moved++;
      signOver += await page.eval(`(() => { const hud = document.querySelector('#hud').getBoundingClientRect().bottom; return [...document.querySelectorAll('.sign-big')].filter((e) => e.style.visibility === 'visible' && e.getBoundingClientRect().top < hud).length; })()`);
    }
    check(`${label}: along the whole course nothing is cut off`, cut === 0, firstCut || '39 positions');
    check(`${label}: and the caption band never moves, and no aid sign reaches the HUD`, moved === 0 && signOver === 0, `${moved} moves, ${signOver} signs`);
    errsCheck(page, `the ${label} page`);
    await page.close();
  }

  // the finish on a phone: the three times take the place of the values row, the picture is the show, the replay button takes the place of the link
  page = await open({ size: [320, 568] });
  await page.eval('window.sim.seek(42.195, { animTime: 0.35 })');
  await settle(page, 1200);
  const pfin = await state(page);
  const finHud = await rectOf('#hud');
  check('small phone: at the finish the HUD shows the three times and stays under 70 px', (await shown(page, '[data-hud="finish"]')) && /3:27:30.*3:28:30/.test(await textOf(page, '[data-hud="finish"]')) && finHud.y1 - finHud.y0 < 70, `${(finHud.y1 - finHud.y0).toFixed(0)} px`);
  check('small phone: and the 3D view still has 60% of the height', freeFraction({ height: pfin.band.H, bandTop: pfin.band.bandTop, bandBottom: pfin.band.bandBottom }) >= 0.6, `${(freeFraction({ height: pfin.band.H, bandTop: pfin.band.bandTop, bandBottom: pfin.band.bandBottom }) * 100).toFixed(1)}%`);
  check('small phone: the caption band congratulates, in the flag tone', (await textOf(page, '.cap-act')) === '抵達終點，完賽！' && (await page.eval(`document.querySelector('#captions').dataset.icon`)) === 'flag' && !(await shown(page, '.cap-nxt')));
  const finClip = await clipped(page);
  check('small phone: and nothing is cut off at the finish', !finClip.act && !finClip.brief && !(await page.eval(`(() => { const r = document.querySelector('.finish-times'); return r.scrollWidth > r.clientWidth + 1; })()`)));
  await shot(page, 'compact-small-finish.png');
  await settle(page, 11500);
  check('small phone: after the show the replay button takes the place of the link, in the same bar', (await shown(page, '[data-hud="replay"]')) && !(await shown(page, '.hud-pill')) && (await rectOf('#hud')).y1 - (await rectOf('#hud')).y0 < 70);
  await page.close();

  // a wide screen keeps the full panels
  page = await open();
  check('desktop: the compact layout is off and every panel is the full one', !(await classOn(page, 'body', 'compact')) && (await shown(page, '#hud .stats')) && (await shown(page, '#captions .cap-wide')) && !(await shown(page, '#captions .cap-band')) && !(await shown(page, '.hud-brief')) && (await shown(page, '[data-ctl="speeds"]')) && (await shown(page, '[data-ctl="jumps"]')) && !(await shown(page, '[data-ctl="more"]')) && !(await classOn(page, '#minimap', 'collapsed')));
  await page.close();

  // ---------------- the finish: banner, fireworks, replay ----------------
  page = await open();
  await page.eval('window.sim.seek(42.195, { animTime: 0.35 })');
  await settle(page, 600);
  const fin = await state(page);
  check('at the line the show starts', fin.finishT !== null && fin.finishT > 0 && fin.sparks > 0, `finishT ${fin.finishT?.toFixed(2)}, ${fin.sparks} particles`);
  const banner = await page.eval(`(() => { const el = document.querySelector('[data-hud="finish"]'); return { hidden: el.hidden, text: el.textContent.replace(/\\s+/g, ' ').trim(), finished: document.querySelector('#hud').classList.contains('finished') }; })()`);
  check('the finish banner shows the chip time and the gun time', !banner.hidden && banner.finished && banner.text.includes('3:27:30') && banner.text.includes('3:28:30'), banner.text);
  const replayHidden = await page.eval(`document.querySelector('[data-hud="replay"]').hidden`);
  check('the replay button waits until the show has ended', replayHidden === true);
  await shot(page, 'finish-show.png');
  await settle(page, 11500);
  const ended = await state(page);
  const replay = await page.eval(`(() => { const b = document.querySelector('[data-hud="replay"]'); return { hidden: b.hidden, text: b.textContent }; })()`);
  check('after the show the sky is empty and the replay button is there', ended.sparks === 0 && replay.hidden === false && replay.text === '再放一次', `sparks ${ended.sparks}, button ${replay.text}`);
  await page.eval(`document.querySelector('[data-hud="replay"]').click()`);
  await settle(page, 500);
  const again = await state(page);
  check('the replay button plays the show again from the start', again.finishT !== null && again.finishT < 2 && again.sparks > 0, `finishT ${again.finishT?.toFixed(2)}, ${again.sparks} particles`);
  const hiddenAgain = await page.eval(`document.querySelector('[data-hud="replay"]').hidden`);
  check('and the button hides again while it plays', hiddenAgain === true);
  await page.eval('window.sim.seek(40, { animTime: 0.35 })');
  await settle(page, 300);
  const back = await state(page);
  const gone = await page.eval(`document.querySelector('[data-hud="finish"]').hidden`);
  check('going back from the line hides the banner and the show', back.finishT === null && back.sparks === 0 && gone === true);
  await page.eval('window.sim.seek(42.05, { animTime: 0.35 })');
  const teaser = await state(page);
  check('the small bursts start before the line', teaser.finishT === null && teaser.sparks > 0, `${teaser.sparks} particles at km 42.05`);
  errsCheck(page, 'the finish page');
  await page.close();

  // ---------------- the finish in record mode is a function of the time given, nothing else ----------------
  page = await open({ query: '&record=1' });
  await page.eval('window.sim.seek(42.195, { animTime: 1, finishT: 4.5 })');
  const r1 = await state(page);
  await settle(page, 1500);
  await page.eval('window.sim.seek(42.195, { animTime: 1, finishT: 4.5 })');
  const r2 = await state(page);
  check('record mode: the show is at the time it was given, and the wall clock does not move it', r1.finishT === 4.5 && r2.finishT === 4.5 && r1.sparks === r2.sparks && r1.sparks > 200, `${r1.sparks} particles`);
  await shot(page, 'finish-record.png');
  await page.close();

  // ---------------- the half marathon: race switch, links, and a finish without a stadium ----------------
  page = await open({ query: '&race=half' });
  const halfSite = await page.eval(`(() => ({
    title: document.title,
    scrub: document.querySelector('[data-ctl="scrub-km"]')?.textContent ?? '',
    opts: [...document.querySelectorAll('#hud .race-opt')].map((e) => ({ race: e.dataset.race, current: e.getAttribute('aria-current'), tag: e.tagName, href: e.getAttribute('href') })),
    target: document.querySelector('#hud .hud-target')?.getAttribute('href'),
  }))()`);
  check('half: the title and the scrubber name the half marathon', /半馬/.test(halfSite.title) && /21\.0975/.test(halfSite.scrub), `${halfSite.title} | ${halfSite.scrub}`);
  check('half: the race switch marks the half, links to the full marathon, and the target link keeps the race', halfSite.opts.length === 2 && halfSite.opts.find((o) => o.race === 'half')?.current === 'true' && halfSite.opts.find((o) => o.race === 'full')?.href === 'index.html?race=full' && /\?race=half#inputs$/.test(halfSite.target ?? ''), JSON.stringify(halfSite.opts));
  await page.eval('window.sim.seek(21.0975, { animTime: 0.35 })');
  await settle(page, 600);
  const halfFin = await state(page);
  const halfBanner = await page.eval(`document.querySelector('[data-hud="finish"]').textContent.replace(/\\s+/g, ' ').trim()`);
  check('half: at the line the show starts and the banner has the half marathon times', halfFin.finishT !== null && halfFin.sparks > 0 && halfBanner.includes('1:40:00') && halfBanner.includes('1:43:00'), `${halfBanner}, ${halfFin.sparks} particles`);
  await page.eval('window.sim.seek(20.95, { animTime: 0.35 })');
  const halfTeaser = await state(page);
  check('half: the small bursts start 195 m before the line, not at km 42', halfTeaser.finishT === null && halfTeaser.sparks > 0, `${halfTeaser.sparks} particles at km 20.95`);
  await page.eval('window.sim.seek(12, { animTime: 0.35 })');
  check('half: far from the line the sky is empty', (await state(page)).sparks === 0);
  errsCheck(page, 'the half marathon page');
  await page.close();
  page = await open({ query: '&race=half', size: [390, 844] });
  const phoneOpts = await page.eval(`(async () => { document.querySelector('[data-ctl="more"]').click(); await new Promise((r) => setTimeout(r, 300)); return [...document.querySelectorAll('[data-ctl="sheet"] .race-opt')].map((e) => e.getBoundingClientRect().height); })()`);
  check('half: on a phone the race switch is in the sheet and each option is at least 44 px high', phoneOpts.length === 2 && phoneOpts.every((h) => h >= 44), phoneOpts.join(', '));
  await page.close();

  // ---------------- record mode ignores the offset ----------------
  page = await open({ query: '&record=1' });
  await wheel(page, -500);
  await drag(page, [640, 300], [740, 360]);
  const rec = await state(page);
  check('record mode ignores wheel and drag', near(rec.offset.zoom, 1) && near(rec.offset.yawDeg, 0));
  await page.close();

  // ---------------- phone: one finger orbits, two fingers pinch ----------------
  page = await open({ mobile: true });
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const touch = (type, points) => page.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', [[195, 330]]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [[195 + i * 12, 330 + i * 6]]);
  await touch('touchEnd', []);
  await settle(page, 300);
  const t1 = await state(page);
  check('one finger drag orbits', Math.abs(t1.offset.yawDeg) > 10, fmt(t1.offset));
  await touch('touchStart', [[150, 385], [240, 385]]); // below the minimap, which takes the touches on its own area
  for (let i = 1; i <= 6; i++) await touch('touchMove', [[150 - i * 10, 385], [240 + i * 10, 385]]);
  await touch('touchEnd', []);
  await settle(page, 300);
  const t2 = await state(page);
  check('pinch out zooms in', t2.offset.zoom < t1.offset.zoom * 0.8, fmt(t2.offset));
  await shot(page, 'phone-touch.png');
  await page.close();
} finally {
  await close();
  local.server.close();
}
const failed = results.filter((r) => !r).length;
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
