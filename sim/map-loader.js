// Loads MapLibre GL JS (ES module from the CDN) and the OpenFreeMap base style. Browser only.
import { MAPLIBRE_JS, MAPLIBRE_CSS, STYLE_URL } from './config.js';

function addStylesheet(href) {
  if ([...document.styleSheets].some((s) => s.href === href)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.append(link);
}

export async function loadMapLibre() {
  addStylesheet(MAPLIBRE_CSS);
  try {
    return await import(MAPLIBRE_JS);
  } catch (e) {
    throw new Error(`無法載入 MapLibre（${MAPLIBRE_JS}）。請確認網路連線。`, { cause: e });
  }
}

export async function fetchBaseStyle() {
  const res = await fetch(STYLE_URL);
  if (!res.ok) throw new Error(`無法載入底圖樣式（HTTP ${res.status}）`);
  return res.json();
}
