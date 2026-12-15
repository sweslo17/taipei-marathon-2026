// Block j: sources and gaps. The research notes and the articles are files in the GitHub repository, so
// the links are absolute https URLs (see REPO_BLOB in ../../site.js): they work from the deployed site
// and from a local file, and no folder of research notes has to be published with the site.
import { esc, list } from '../format.js';
import { REPO_BLOB } from '../../site.js';

const NOTES = [
  { file: '01-pacing-science.md', title: '01 配速科學', about: '配速、坡度、風、氣溫的公式和證據' },
  { file: '02-course.md', title: '02 賽道', about: '路段、坡度、補給站、關門點' },
  { file: '03-runner-reports.md', title: '03 跑者賽記', about: '2022–2025 年的跑者實戰報告' },
  { file: '04-weather.md', title: '04 天氣', about: '預報、歷年同期天氣' },
  { file: '05-fueling-contingency.md', title: '05 補給與意外', about: '補給規則和意外狀況決策表' },
  { file: '06-tech-feasibility.md', title: '06 技術可行性', about: '手錶、匯出和 3D 的可行性' },
  { file: '07-wristband-layouts.md', title: '07 手環版型', about: '手環的版面研究和五種樣式的依據' },
];

/** Articles of the series. They are written in articles/ and linked here once they are published. */
const ARTICLES = [
  { file: '01-course-and-pacing.md', title: '賽道篇', about: '42.195 公里逐段攻略與配速' },
  { file: '02-fueling-and-contingency.md', title: '補給與應變篇', about: '吃什麼、喝什麼、出狀況怎麼辦' },
  { file: '03-the-tool.md', title: '工具篇', about: '配速計算器、配速手環和 3D 試跑' },
];

const repoLink = (dir, n) => `<a href="${esc(`${REPO_BLOB}${dir}/${n.file}`)}" target="_blank" rel="noopener">${esc(n.title)}</a><span class="muted">　${esc(n.about)}</span>`;

export function render(plan, fuel, data) {
  const notes = NOTES.map((n) => `<li>${repoLink('research', n)}</li>`).join('');
  const articles = ARTICLES.map((n) => `<li>${repoLink('articles', n)}</li>`).join('');
  return `<ul class="sources">${notes}</ul>
<p class="note">每個模型參數的來源和信心度，都在 <code>data/params.json</code>。畫面上的「信心 高／中／低」就是從那裡來。衍生數字取所有輸入中最低的一級。</p>
<h3>延伸閱讀</h3>
<ul class="sources">${articles}</ul>
<h3>主要缺口</h3>
${list(data.strategy.gaps, 'points')}`;
}
