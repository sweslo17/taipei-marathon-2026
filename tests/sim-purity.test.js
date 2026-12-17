// The pure sim modules (sim/core) must run in Node: no DOM, no MapLibre, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const dir = new URL('../sim/core/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.js'));

test('sim/core has the expected modules', () => {
  for (const f of ['geo', 'route-model', 'heading', 'playback', 'player', 'lookup', 'events', 'hud-model', 'camera-rig', 'layout-math', 'record-plan', 'scene-data', 'style', 'palette', 'mesh', 'figure', 'models', 'pack', 'runner-scene', 'placement', 'landmarks', 'crowd', 'scene-statics', 'cues', 'tour', 'scale', 'spacing', 'aid-icons', 'aid-signs', 'sign-layout', 'fade', 'view-offset', 'crowd-scene', 'fireworks', 'finale', 'minimap', 'screen-class', 'text-fit', 'cue-short', 'cue-icons', 'page-text']) {
    assert.ok(files.includes(`${f}.js`), f);
  }
});

test('no module in sim/core touches the DOM, window, fetch or MapLibre', () => {
  const banned = /\b(document|window|localStorage|navigator|requestAnimationFrame|fetch|XMLHttpRequest|maplibregl?)\b/;
  for (const f of files) {
    const code = readFileSync(new URL(f, dir), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
      .replace(/'[^'\n]*'/g, "''");
    assert.ok(!banned.test(code), `${f} uses a browser API`);
  }
});

test('sim/core imports only the domain, shared view formatting, the race ids and itself', () => {
  for (const f of files) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    for (const m of src.matchAll(/from\s+'([^']+)'/g)) {
      assert.ok(/^\.\/[a-z-]+\.js$/.test(m[1]) || /^\.\.\/\.\.\/src\/(domain\/[a-z-]+|views\/format|race)\.js$/.test(m[1]), `${f} imports ${m[1]}`);
    }
  }
});
