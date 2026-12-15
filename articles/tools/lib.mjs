// Shared helpers for the article tools: load the project data, run the project's own model,
// format numbers, and build plain SVG. No dependencies. Reads data/ and src/ but never writes there.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

export const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const ARTICLES_DIR = path.resolve(TOOLS_DIR, '..');
export const ROOT = path.resolve(ARTICLES_DIR, '..');
export const IMAGES_DIR = path.join(ARTICLES_DIR, 'images');

const loadJson = (name) => JSON.parse(readFileSync(path.join(ROOT, 'data', name), 'utf8'));
export const course = loadJson('course.json');
export const params = loadJson('params.json');
export const weather = loadJson('weather.json');

const domain = (file) => import(pathToFileURL(path.join(ROOT, 'src', 'domain', file)).href);
const { buildPlan, timeAtKm } = await domain('pace-model.js');
const { buildFuelPlan } = await domain('fuel-model.js');
const { formatTime, formatPace } = await domain('time.js');
export { buildPlan, timeAtKm, buildFuelPlan, formatTime, formatPace };

/** Targets used in the articles. 4:00 is inside the model range (3:00-4:30). */
export const TARGETS = [
  { label: '3:15', sec: 3 * 3600 + 15 * 60 },
  { label: '3:30', sec: 3 * 3600 + 30 * 60 },
  { label: '3:45', sec: 3 * 3600 + 45 * 60 },
  { label: '4:00', sec: 4 * 3600 },
];
export const MAIN_TARGET = TARGETS[1];

/** Model run with the stored forecast (inputs left undefined), or with a wind override. */
export function run(targetSec, extra = {}) {
  const plan = buildPlan({ targetSec, ...extra }, course, params, weather);
  const fuel = buildFuelPlan(plan, course, params);
  return { plan, fuel };
}

/** Wind scenario used for the "if the NE monsoon blows" comparison (the model's own acceptance test). */
export const NE_WIND = { windMs: 5, windFromDeg: 45 };

export const signed = (x, digits = 0) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(digits)}`;
export const km = (x) => (Number.isInteger(x) ? String(x) : String(+x.toFixed(2)));

// ---------- SVG ----------

export const FONT = "-apple-system, 'PingFang TC', 'Noto Sans TC', 'Microsoft JhengHei', 'Heiti TC', sans-serif";
export const COLORS = {
  ink: '#1f2933',
  muted: '#5f6b76',
  grid: '#e3e7eb',
  bg: '#ffffff',
  line: '#1f5f8b',
  accent: '#c2410c',
  sections: ['#eef4fa', '#f3f7ee', '#fbeee6', '#eef3f8', '#f6f1fa'],
  sectionInk: ['#2d5d86', '#4d6b2e', '#a3461a', '#2f5b80', '#6b4a86'],
};

export const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function text(x, y, s, { size = 14, fill = COLORS.ink, anchor = 'start', weight = 400, extra = '' } = {}) {
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-weight="${weight}"${extra}>${esc(s)}</text>`;
}

export function rect(x, y, w, h, fill, extra = '') {
  return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}"${extra}/>`;
}

export function line(x1, y1, x2, y2, stroke, width = 1, extra = '') {
  return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-width="${width}"${extra}/>`;
}

export function svgDoc({ width, height, title, desc, body }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="t d" font-family="${esc(FONT)}">
<title id="t">${esc(title)}</title>
<desc id="d">${esc(desc)}</desc>
${rect(0, 0, width, height, COLORS.bg)}
${body}
</svg>
`;
}

export function writeOut(file, content) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
  console.log(`wrote ${path.relative(ROOT, file)}`);
}

/** Linear scale. */
export const scale = (d0, d1, r0, r1) => (v) => r0 + ((v - d0) * (r1 - r0)) / (d1 - d0);
