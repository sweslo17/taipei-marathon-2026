#!/usr/bin/env node
// Screenshots of the 3D course page at given km positions, plus a console-error and tile report.
//   node scripts/shoot-sim.mjs --km 0.5,14,23 --out shots [--width 1280 --height 720] [--view chase|overview]
//        [--terrain 0|1 (default 0)] [--gl default|swiftshader|metal|gl] [--mobile] [--swing] [--url http://...]
//        [--race full|half (default full)]
//   --race picks the race. It adds race=<id> to the page URL and picks km positions that fit the course.
//   --swing turns the camera toward landmarks like the tour does.
//   --finish-t 0.5,4.5 shows the finish fireworks at these seconds after the finish line (use with --km at the finish).
// Starts its own static server unless --url is given. Exits 1 on console errors or a blank frame.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { startServer } from './serve.mjs';
import { launchBrowser, Page } from './lib/cdp.mjs';
import { createArgs } from './lib/args.mjs';
import { RACE_PARAM, DEFAULT_RACE, RACES } from '../src/race.js';

const DEFAULT_KMS = { full: '0.5,14,23,27,33,37.3,41.5', half: '0.3,5.8,11,19.2,21.0' };

const args = createArgs();
const arg = (name, fallback) => args.get(name, fallback);
const flag = (name) => args.flag(name);

const race = arg('race', DEFAULT_RACE);
if (!Object.hasOwn(RACES, race)) throw new Error(`--race must be one of ${Object.keys(RACES).join(', ')}`);
const kms = arg('km', DEFAULT_KMS[race]).split(',').map(Number);
const width = Number(arg('width', 1280));
const height = Number(arg('height', 720));
const outDir = path.resolve(arg('out', 'shots'));
const view = arg('view', 'chase');
const gl = arg('gl', 'default');
const terrain = arg('terrain', '0');
const mobile = flag('mobile');
const record = arg('record', '0');
const extra = arg('query', '');
const swing = flag('swing');
const finishTs = arg('finish-t', '').split(',').filter(Boolean).map(Number); // seconds since the finish line; none: the page decides

await mkdir(outDir, { recursive: true });
const local = arg('url') ? null : await startServer({ port: 0 });
const base = arg('url') ?? `${local.url}sim/index.html`;
const { cdp, close } = await launchBrowser({ gl });
let code = 0;
try {
  const page = await Page.open(cdp, { width, height, mobile, deviceScaleFactor: 1 });
  const url = `${base}${base.includes('?') ? '&' : '?'}view=${view}&terrain=${terrain}&record=${record}&${RACE_PARAM}=${race}${extra ? `&${extra}` : ''}`;
  const t0 = Date.now();
  await page.goto(url);
  await page.eval('window.sim.ready');
  console.log(`ready in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log('info', JSON.stringify(await page.eval('window.sim.info()')));
  const shots = kms.flatMap((km) => (finishTs.length ? finishTs : [undefined]).map((ft) => ({ km, ft })));
  for (const { km, ft } of shots) {
    const t = Date.now();
    const st = await page.eval(`window.sim.seek(${km}, { swing: ${swing}, animTime: 0.35${ft === undefined ? '' : `, finishT: ${ft}`} })`);
    const png = await page.screenshot();
    const file = path.join(outDir, `${race === DEFAULT_RACE ? '' : `${race}-`}km-${String(km).replace('.', '_')}${ft === undefined ? '' : `-fw${String(ft).replace('.', '_')}`}-${width}x${height}${mobile ? '-mobile' : ''}${view === 'chase' ? '' : `-${view}`}${swing ? '-swing' : ''}.png`);
    await writeFile(file, png);
    console.log(`km ${km}: ${file} (${(png.length / 1024).toFixed(0)} KB, ${Date.now() - t} ms)`);
    if (st?.meHeightPx) console.log(`  viewer figure: ${st.meHeightPx.toFixed(0)} px = ${((100 * st.meHeightPx) / st.viewportH).toFixed(1)} % of the screen height`);
    if (png.length < 20000) {
      console.error(`  frame looks blank (${png.length} bytes)`);
      code = 1;
    }
  }
  const errs = page.errors();
  const tiles = page.requestStats(/tiles\.openfreemap\.org\/planet\/.*\.pbf/);
  const dem = page.requestStats(/tiles\.mapterhorn\.com\/.*\.webp/);
  const glyphs = page.requestStats(/tiles\.openfreemap\.org\/fonts\//);
  console.log(`vector tiles: ${tiles.ok}/${tiles.total} ok; terrain tiles: ${dem.ok}/${dem.total} ok; glyph ranges: ${glyphs.ok}/${glyphs.total} ok`);
  for (const f of [...tiles.failed, ...dem.failed, ...glyphs.failed]) console.log('  failed', JSON.stringify(f));
  console.log(`console errors: ${errs.length}`);
  for (const e of errs) console.log('  ', e.slice(0, 300));
  if (errs.length) code = 1;
  console.log('final info', JSON.stringify(await page.eval('window.sim.info()')));
} catch (e) {
  console.error(e);
  code = 1;
} finally {
  await close();
  local?.server.close();
}
process.exit(code);
