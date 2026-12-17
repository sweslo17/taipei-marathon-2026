// Block j: sources and gaps. The research notes and the articles are files in the GitHub repository, so
// the links are absolute https URLs (see REPO_BLOB in ../../site.js): they work from the deployed site
// and from a local file, and no folder of research notes has to be published with the site.
import { esc, list } from '../format.js';
import { REPO_BLOB } from '../../site.js';
import { DEFAULT_RACE } from '../../race.js';

const NOTES = [
  { file: '01-pacing-science.md', title: '01 配速科學', about: '配速、坡度、風、氣溫的公式和證據' },
  { file: '02-course.md', title: '02 賽道', about: '路段、坡度、補給站、關門點' },
  { file: '03-runner-reports.md', title: '03 跑者賽記', about: '2022–2025 年的跑者實戰報告' },
  { file: '04-weather.md', title: '04 天氣', about: '預報、歷年同期天氣' },
  { file: '05-fueling-contingency.md', title: '05 補給與意外', about: '補給規則和意外狀況決策表' },
  { file: '06-tech-feasibility.md', title: '06 技術可行性', about: '手錶、匯出和 3D 的可行性' },
  { file: '07-wristband-layouts.md', title: '07 手環版型', about: '手環的版面研究和各版型的依據' },
  { file: '08-half-marathon.md', title: '08 半馬', about: '半馬的路線、補給站和配速參數', race: 'half' },
];

// The articles are about the full marathon: on another race the block says so.
const ARTICLE_RACE = 'full';

/** Articles of the series. They are written in articles/ and linked here once they are published. */
const ARTICLES = [
  { file: '01-course-and-pacing.md', title: '賽道篇', about: '42.195 公里逐段攻略與配速' },
  { file: '02-fueling-and-contingency.md', title: '補給與應變篇', about: '吃什麼、喝什麼、出狀況怎麼辦' },
  { file: '03-the-tool.md', title: '工具篇', about: '配速計算器、配速手環和 3D 試跑' },
];

const repoLink = (dir, n) => `<a href="${esc(`${REPO_BLOB}${dir}/${n.file}`)}" target="_blank" rel="noopener">${esc(n.title)}</a><span class="muted">　${esc(n.about)}</span>`;

export function render(plan, fuel, data) {
  const race = data.race ?? DEFAULT_RACE;
  // A note with a race is shown for that race only.
  const notes = NOTES.filter((n) => !n.race || n.race === race).map((n) => `<li>${repoLink('research', n)}</li>`).join('');
  const articles = ARTICLES.map((n) => `<li>${repoLink('articles', n)}</li>`).join('');
  const articleScope = race === ARTICLE_RACE ? '' : '<p class="note">這三篇文章寫的是全馬。半馬的路線、補給站和配速不一樣，請以這個頁面為準。</p>';
  return `<ul class="sources">${notes}</ul>
<p class="note">每個模型參數的來源和信心度，都在 <code>data/params.json</code>（半馬與全馬不同的參數在 <code>data/half/params.json</code>）。畫面上的「信心 高／中／低」就是從那裡來。衍生數字取所有輸入中最低的一級。</p>
<h3>延伸閱讀</h3>
${articleScope}<ul class="sources">${articles}</ul>
<h3>主要缺口</h3>
${list(data.strategy.gaps, 'points')}`;
}
