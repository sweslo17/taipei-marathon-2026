// The footer text of the site: who made it, where the data comes from, the disclaimer. Used by the info page
// footer and by the "about" panel of the 3D page, so the wording lives in one place. Formatting only.
import { esc } from './format.js';
import { REPO_URL } from '../site.js';

const LINKS = {
  osm: 'https://www.openstreetmap.org/copyright',
  openfreemap: 'https://openfreemap.org/',
  maplibre: 'https://maplibre.org/',
};

const link = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}</a>`;

/** Footer paragraphs as HTML (no wrapper element). */
export function renderFooterParagraphs() {
  return [
    '<p><b>獨立跑者自製的工具，與賽事主辦單位沒有關係。</b>路線、補給與規則以大會 2026 秩序冊和現場公告為準。</p>',
    `<p>資料來源與致謝：地圖資料 © ${link(LINKS.osm, 'OpenStreetMap contributors')}，底圖 ${link(LINKS.openfreemap, 'OpenFreeMap')}，3D 顯示 ${link(LINKS.maplibre, 'MapLibre GL JS')}。賽道幾何由 2021 年一份公開的跑者 GPS 軌跡推導，半馬才有的路段由 OpenStreetMap 量測。補給站依主辦單位公布的 2026 供應表，現場實際擺設可能不同。</p>`,
    '<p>一般運動科學資訊，不是個人醫療建議。</p>',
    `<p>原始碼、資料和研究筆記：${link(REPO_URL, 'GitHub 倉庫')}</p>`,
  ].join('\n');
}

/** The info page footer element. `extra` is HTML for a page-specific line at the end. */
export function renderFooter({ extra = '' } = {}) {
  return `<footer class="foot site-foot" id="about">\n${renderFooterParagraphs()}${extra ? `\n${extra}` : ''}\n</footer>`;
}
