#!/usr/bin/env node
// Record the 3D course fly-through to an MP4, frame by frame: seek -> wait for the map to be idle -> screenshot.
// Every frame is complete before the next one starts, so the video has no dropped frames whatever the machine speed.
//
//   node scripts/record-sim.mjs [--duration 270] [--fps 30] [--width 1280] [--height 720]
//        [--out out/taipei-marathon-flythrough.mp4] [--mode tour|plan|distance] [--view chase|overview|low]
//        tour mode (default): the video is the variable-speed tour of --duration seconds, then the video holds on the
//        finish line for the whole fireworks show (FINISH_HOLD_SEC, about 11 s more). --tour-sec, --from-sec and --to-sec
//        record a window of the tour at its own pace; times past the tour's end are the hold (--to-sec 281.5 on a 270 s tour).
//        plan and distance modes: [--from 0] [--to <course length>] pick the km range.
//        [--race full|half (default full)] [--target 3:27:30] [--terrain 0|1] [--crf 18] [--gl default|swiftshader|metal|gl]
//        [--url http://host/sim/index.html] [--ffmpeg /path/to/ffmpeg]
//
// Needs Google Chrome (CHROME env var overrides the path) and ffmpeg (FFMPEG env var or --ffmpeg overrides the path).
// No npm package: the browser is driven with the DevTools protocol (scripts/lib/cdp.mjs).
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';
import { launchBrowser, Page } from './lib/cdp.mjs';
import { createArgs } from './lib/args.mjs';
import { RACE_PARAM, DEFAULT_RACE, RACES } from '../src/race.js';
import { chipSecAtKm, kmAtTime } from '../sim/core/playback.js';
import { RECORD_MODES, evenSize, frameCount, frameKms, kmPerVideoSec, tourFrameTimes } from '../sim/core/record-plan.js';
import { FINISH_HOLD_SEC } from '../sim/core/fireworks.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG_CANDIDATES = [process.env.FFMPEG, '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].filter(Boolean);
const JPEG_QUALITY = 95;

const args = createArgs();
const opts = {
  duration: args.number('duration', 270),
  fps: args.number('fps', 30),
  width: evenSize(args.number('width', 1280)),
  height: evenSize(args.number('height', 720)),
  from: args.number('from', 0),
  to: args.number('to', null), // null: the length of the race, which the page reports
  race: args.get('race', DEFAULT_RACE),
  out: path.resolve(ROOT, args.get('out', 'out/taipei-marathon-flythrough.mp4')),
  mode: args.get('mode', 'tour'),
  tourSec: args.number('tour-sec', 0),
  fromSec: args.number('from-sec', 0),
  toSec: args.number('to-sec', 0),
  view: args.get('view', 'chase'),
  target: args.get('target', ''),
  terrain: args.get('terrain', '0'),
  crf: args.number('crf', 21),
  gl: args.get('gl', 'default'),
  url: args.get('url', ''),
  ffmpeg: args.get('ffmpeg', ''),
};

function findFfmpeg(explicit) {
  const hit = [explicit, ...FFMPEG_CANDIDATES].filter(Boolean).find((p) => existsSync(p));
  return hit ?? 'ffmpeg'; // last resort: PATH
}

/** ffmpeg reading JPEG frames on stdin and writing H.264 to `file`. */
function startEncoder({ ffmpeg, fps, crf, file }) {
  const proc = spawn(
    ffmpeg,
    ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
      // Screenshots are full-range JPEG: convert to the limited-range BT.709 yuv420p that every player expects.
      '-vf', 'scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-movflags', '+faststart', file],
    { stdio: ['pipe', 'inherit', 'pipe'] }
  );
  let stderr = '';
  proc.stderr.on('data', (d) => (stderr += d));
  let failure = null;
  proc.stdin.on('error', (e) => (failure ??= e)); // EPIPE when ffmpeg exits early; the exit code explains why
  const exited = new Promise((resolve) => proc.on('close', (code) => resolve(code)));
  proc.on('error', (e) => (failure ??= e));
  return {
    /** Write one frame, waiting when the pipe is full so the memory use stays flat. */
    async write(buf) {
      if (failure) throw failure;
      if (!proc.stdin.write(buf)) await new Promise((resolve) => proc.stdin.once('drain', resolve));
    },
    async finish() {
      proc.stdin.end();
      const code = await exited;
      if (failure && code === 0) failure = null;
      if (code !== 0) throw new Error(`ffmpeg exited with code ${code}: ${stderr.trim().slice(-500)}`);
    },
    abort() {
      proc.kill('SIGKILL');
    },
  };
}

const fmtDuration = (sec) => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`;
};

async function main() {
  if (!Object.hasOwn(RACES, opts.race)) throw new Error(`--race must be one of ${Object.keys(RACES).join(', ')}`);
  if (!RECORD_MODES.includes(opts.mode)) throw new Error(`--mode must be one of ${RECORD_MODES.join(', ')}`);
  // Tour mode: the page builds a tour of tourSec seconds; the video shows the window [fromSec, toSec] of it.
  // The default window is the whole tour and the hold on the finish (the fireworks), which follows the tour's end.
  const tourSec = opts.tourSec || opts.duration;
  const windowSec = { from: opts.fromSec, to: opts.toSec || tourSec + FINISH_HOLD_SEC };
  const videoSec = opts.mode === 'tour' ? windowSec.to - windowSec.from : opts.duration;
  const frames = frameCount(videoSec, opts.fps);
  await mkdir(path.dirname(opts.out), { recursive: true });
  const partial = `${opts.out}.part.mp4`;

  const local = opts.url ? null : await startServer({ port: 0 });
  const base = opts.url || `${local.url}sim/index.html`;
  const query = new URLSearchParams({ record: '1', view: opts.view, terrain: opts.terrain, [RACE_PARAM]: opts.race });
  if (opts.mode === 'tour') query.set('tourSec', String(tourSec));
  if (opts.target) query.set('target', opts.target);
  const pageUrl = `${base}${base.includes('?') ? '&' : '?'}${query}`;

  const { cdp, close } = await launchBrowser({ gl: opts.gl });
  const encoder = startEncoder({ ffmpeg: findFfmpeg(opts.ffmpeg), fps: opts.fps, crf: opts.crf, file: partial });
  const started = Date.now();
  try {
    const page = await Page.open(cdp, { width: opts.width, height: opts.height, deviceScaleFactor: 1 });
    await page.goto(pageUrl);
    await page.eval('window.sim.ready');

    // Each frame is "seek this frame, then screenshot". The tour and the plan-paced modes differ only in how a frame is asked for.
    let frameCall;
    let describe;
    let kmOf;
    if (opts.mode === 'tour') {
      const times = tourFrameTimes({ frames, fromSec: windowSec.from, toSec: windowSec.to });
      frameCall = (i) => `window.sim.seekTour(${times[i]}, ${i / opts.fps})`;
      kmOf = (i) => times[i];
      describe = `tour ${tourSec} s, window ${windowSec.from} to ${windowSec.to} s`;
    } else {
      // The page owns the plan (target time, stored inputs), so take its profile instead of rebuilding the plan here.
      const planLike = { profile: await page.eval('window.sim.profile()') };
      const toKm = opts.to ?? (await page.eval('window.sim.info().then((i) => i.totalKm)'));
      const kms = frameKms({
        frames, fromKm: opts.from, toKm, mode: opts.mode,
        chipSecAtKm: (km) => chipSecAtKm(planLike, km),
        kmAtTime: (sec) => kmAtTime(planLike, sec),
      });
      frameCall = (i) => `window.sim.seek(${kms[i]}, { kmPerSec: ${kmPerVideoSec(kms, i, opts.fps)}, animTime: ${i / opts.fps} })`;
      kmOf = (i) => kms[i];
      describe = `km ${opts.from} to ${toKm}, mode ${opts.mode}, chip time ${fmtDuration(chipSecAtKm(planLike, toKm) - chipSecAtKm(planLike, opts.from))}`;
    }
    console.log(`recording ${frames} frames (${(frames / opts.fps).toFixed(1)} s at ${opts.fps} fps, ${opts.width}x${opts.height}), ${describe} -> ${opts.out}`);

    const progressEvery = Math.max(1, Math.round(frames / 20));
    for (let i = 0; i < frames; i++) {
      const state = await page.eval(frameCall(i));
      await encoder.write(await page.screenshot({ format: 'jpeg', quality: JPEG_QUALITY }));
      if ((i + 1) % progressEvery === 0 || i === frames - 1) {
        const elapsed = (Date.now() - started) / 1000;
        const eta = (elapsed / (i + 1)) * (frames - i - 1);
        console.log(`frame ${i + 1}/${frames}  ${opts.mode === 'tour' ? `t ${kmOf(i).toFixed(1)} s  km ${state.km.toFixed(2)}` : `km ${kmOf(i).toFixed(2)}`}  elapsed ${fmtDuration(elapsed)}  eta ${fmtDuration(eta)}`);
      }
    }

    const errors = page.errors();
    await encoder.finish();
    await rename(partial, opts.out);
    console.log(`done in ${fmtDuration((Date.now() - started) / 1000)}: ${opts.out}`);
    if (errors.length) {
      console.error(`page logged ${errors.length} console error(s):`);
      for (const e of errors.slice(0, 5)) console.error('  ', e.slice(0, 300));
      process.exitCode = 1;
    }
  } catch (e) {
    encoder.abort();
    await rm(partial, { force: true });
    throw e;
  } finally {
    await close();
    local?.server.close();
  }
}

main().then(
  () => process.exit(process.exitCode ?? 0),
  (e) => {
    console.error(`record failed: ${e.message}`);
    process.exit(1);
  }
);
