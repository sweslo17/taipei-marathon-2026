// Renders an HTML text in headless Chrome and returns a PNG. Shared by tables.mjs and cards.mjs.
// The page is written to a temporary file and opened from file://, so it may show local images.
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchBrowser, Page } from '../../scripts/lib/cdp.mjs';

/** Run fn(cdp) with a headless Chrome, and close the browser afterwards. */
export async function withBrowser(fn) {
  const { cdp, close } = await launchBrowser();
  try {
    return await fn(cdp);
  } finally {
    await close();
  }
}

/** Open html in a new tab of the given size and scale, wait for the fonts, run fn(page), close the tab. */
export async function withPage(cdp, html, viewport, fn) {
  const dir = await mkdtemp(path.join(tmpdir(), 'article-shot-'));
  const file = path.join(dir, 'page.html');
  const page = await Page.open(cdp, viewport);
  try {
    await writeFile(file, html);
    await page.goto(pathToFileURL(file).href);
    await page.eval('document.fonts.ready.then(() => true)');
    return await fn(page);
  } finally {
    await page.close();
    await rm(dir, { recursive: true, force: true });
  }
}

/** The whole viewport as a PNG: width × height CSS pixels, times scale. */
export function shootViewport(cdp, html, { width, height, scale = 1 }) {
  return withPage(cdp, html, { width, height, deviceScaleFactor: scale }, (page) => page.screenshot());
}

/**
 * One element as a PNG, at the size it has in the page, times scale. The element must sit at the top left of the page.
 * @returns {Promise<{ png: Buffer, width: number, height: number }>} width and height in CSS pixels
 */
export function shootElement(cdp, html, { selector, scale = 2, viewportWidth = 1400 }) {
  return withPage(cdp, html, { width: viewportWidth, height: 1000, deviceScaleFactor: scale }, async (page) => {
    const box = await page.eval(
      `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { width: Math.ceil(r.width), height: Math.ceil(r.height) }; })()`
    );
    await page.setViewport({ width: Math.max(viewportWidth, box.width), height: box.height, deviceScaleFactor: scale });
    const png = await page.screenshot({ clip: { x: 0, y: 0, width: box.width, height: box.height, scale: 1 } });
    return { png, ...box };
  });
}
