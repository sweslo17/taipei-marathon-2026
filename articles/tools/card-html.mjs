// One social card (1200 x 630) as an HTML page. Pure: the text, the art and the cover in, HTML out.
//
// Layout: the series label at the top, the big title, one sub-line, and a bottom line with the race date and the site
// address. All text sits at least 60 px from each edge, because Facebook and 運動視界 crop the thumbnail.
// With a cover image the cover fills the card under a dark scrim. Without one, the art is the background.
import { esc, FONT } from './html.mjs';
import { CARD_W, CARD_H, PALETTE } from './card-art.mjs';

export const SERIES_LABEL = '2026 臺北馬拉松賽前指南';
export const SAFE_MARGIN_PX = 72; // text starts this far from the left, right and top edges; the bottom line ends this far from the bottom edge
const WEEKDAYS = '日一二三四五六';

/** "12/20（日）06:30 起跑" from "2026-12-20" and "06:30". */
export function raceLine({ raceDate, startClock }) {
  const [y, m, d] = raceDate.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}/${String(d).padStart(2, '0')}（${weekday}）${startClock} 起跑`;
}

/**
 * @param {{ label: string, title: string, subtitle: string, dateLine: string, siteLabel: string,
 *           art: string, coverUrl?: string }} card art is an <svg> text; coverUrl is a file or http address of the cover image
 */
export function cardHtml({ label, title, subtitle, dateLine, siteLabel, art, coverUrl }) {
  const m = SAFE_MARGIN_PX;
  const background = coverUrl
    ? `<div class="cover"></div>\n<div class="scrim"></div>`
    : `<div class="glow"></div>\n${art}\n<div class="floor"></div>`;
  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<title>${esc(label)}｜${esc(title)}</title>
<style>
  html, body { margin: 0; width: ${CARD_W}px; height: ${CARD_H}px; overflow: hidden; background: ${PALETTE.slateDeep}; }
  .card { position: relative; width: ${CARD_W}px; height: ${CARD_H}px; overflow: hidden; font-family: ${FONT}; color: ${PALETTE.warmWhite};
          background: linear-gradient(160deg, #1b3045 0%, #22405a 55%, #2b4c66 100%); }
  .card > * { position: absolute; }
  .cover { inset: 0; background: ${coverUrl ? `url("${esc(coverUrl)}")` : 'none'} center / cover no-repeat; }
  .scrim { inset: 0; background: linear-gradient(90deg, rgba(14, 25, 37, 0.88) 0%, rgba(14, 25, 37, 0.75) 55%, rgba(14, 25, 37, 0.32) 100%), linear-gradient(0deg, rgba(14, 25, 37, 0.85) 0%, rgba(14, 25, 37, 0) 45%); }
  .glow { inset: 0; background: radial-gradient(ellipse 620px 300px at 960px 450px, rgba(255, 140, 100, 0.34), rgba(255, 140, 100, 0) 72%); }
  .art { inset: 0; }
  .floor { left: 0; right: 0; bottom: 0; height: 190px; background: linear-gradient(0deg, rgba(14, 25, 37, 0.88) 0%, rgba(14, 25, 37, 0) 100%); }
  .label { left: ${m}px; top: ${m - 8}px; margin: 0; display: flex; align-items: center; gap: 16px; font-size: 30px; line-height: 1.3; letter-spacing: 0.06em; color: ${PALETTE.warmGrey}; }
  .label::before { content: ""; width: 56px; height: 6px; border-radius: 3px; background: ${PALETTE.coral}; }
  h1 { left: ${m}px; top: 106px; margin: 0; font-size: 136px; line-height: 1.15; font-weight: 800; letter-spacing: 0.02em; white-space: nowrap; }
  .sub { left: ${m}px; top: 276px; margin: 0; font-size: 54px; line-height: 1.3; font-weight: 600; color: #e9e3d8; white-space: nowrap; }
  .foot { left: ${m}px; right: ${m}px; bottom: ${m - 12}px; margin: 0; display: flex; justify-content: space-between; align-items: baseline; }
  .date { font-size: 36px; font-weight: 700; color: ${PALETTE.coral}; }
  .site { font-size: 24px; color: ${PALETTE.warmGrey}; }
</style>
</head>
<body>
<div class="card">
${background}
<p class="label">${esc(label)}</p>
<h1>${esc(title)}</h1>
<p class="sub">${esc(subtitle)}</p>
<p class="foot"><span class="date">${esc(dateLine)}</span><span class="site">${esc(siteLabel)}</span></p>
</div>
</body>
</html>
`;
}
