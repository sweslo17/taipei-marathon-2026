// Text of the page that depends on the race: the tab title and the icon. Pure.
import { RACES, DEFAULT_RACE } from '../../src/race.js';

const TITLE = '2026 臺北馬拉松 3D 賽道模擬';

/** The full marathon keeps the plain title. The other race is named in it. */
export const pageTitle = (race) => (race === DEFAULT_RACE || !RACES[race] ? TITLE : `2026 臺北馬拉松 ${RACES[race].label} 3D 賽道模擬`);

/** The tab icon: a blue square with the length of the course in km, rounded ("42", "21"). */
export function faviconHref(distanceKm) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='7' fill='#0a5d8f'/><text x='16' y='22.5' font-family='sans-serif' font-size='16' font-weight='700' text-anchor='middle' fill='#fff'>${Math.round(distanceKm)}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
