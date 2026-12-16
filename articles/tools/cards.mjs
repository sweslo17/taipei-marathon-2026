#!/usr/bin/env node
// Renders the three social cards: an image WITH the article title, for the Facebook post and the 運動視界 thumbnail.
// (The Medium cover is a separate picture with no text: articles/images/cover-0N.png.)
//   node articles/tools/cards.mjs
// Writes articles/images/card-01.png, card-02.png, card-03.png at exactly 1200 x 630 px, and card-0N@2x.png at 2400 x 1260 px.
// If articles/images/cover-0N.png exists, it is the background under a dark scrim. If not, the art is drawn from the
// elevation profile of the course. Run it again after the covers exist.
// The text is the same as in the AI prompts in articles/IMAGES.md, so this is the fallback when an AI tool writes a character wrongly.
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { course, run, MAIN_TARGET } from './lib.mjs';
import { IMAGES_DIR, ROOT, SITE_LABEL } from './locations.mjs';
import { artData, cardArt, CARD_W, CARD_H } from './card-art.mjs';
import { cardHtml, raceLine, SERIES_LABEL } from './card-html.mjs';
import { CARDS } from './card-content.mjs';
import { withBrowser, shootViewport } from './shoot.mjs';
import { pngSize } from './png.mjs';

const data = artData(course, run(MAIN_TARGET.sec).plan);
const dateLine = raceLine({ raceDate: course.raceDate, startClock: course.startClock });
const rel = (p) => path.relative(ROOT, p);

await withBrowser(async (cdp) => {
  for (const card of CARDS) {
    const coverFile = path.join(IMAGES_DIR, `cover-${card.id}.png`);
    const coverUrl = existsSync(coverFile) ? pathToFileURL(coverFile).href : undefined;
    const html = cardHtml({ ...card, label: SERIES_LABEL, dateLine, siteLabel: SITE_LABEL, art: cardArt(card.art, data), coverUrl });
    for (const scale of [1, 2]) {
      const png = await shootViewport(cdp, html, { width: CARD_W, height: CARD_H, scale });
      const { width, height } = pngSize(png);
      if (width !== CARD_W * scale || height !== CARD_H * scale) throw new Error(`card ${card.id}: got ${width} x ${height}, expected ${CARD_W * scale} x ${CARD_H * scale}`);
      const file = path.join(IMAGES_DIR, `card-${card.id}${scale === 2 ? '@2x' : ''}.png`);
      writeFileSync(file, png);
      console.log(`wrote ${rel(file)} (${width} x ${height} px, ${coverUrl ? 'cover-' + card.id + '.png behind the text' : `${card.art} art`})`);
    }
  }
});
