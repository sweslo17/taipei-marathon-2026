// The HTML pages for pasting an article into an editor (Medium, 運動視界). Pure: text in, text out.
//
// A paste page has a small header with the copy button, and the article in an <article> element
// after it. Select inside <article> and the header stays out. The header and the style sheet are
// not part of the article, so the article body keeps only semantic elements.
import { esc, FONT } from './html.mjs';

const CSS = `
  body { margin: 0; color: #1f2933; background: #fff; font: 18px/1.85 ${FONT}; }
  header { position: sticky; top: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 12px max(16px, calc((100% - 700px) / 2)); background: #eef2f6; border-bottom: 1px solid #d3dbe2; font-size: 15px; line-height: 1.5; }
  header p { margin: 0; flex: 1 1 280px; }
  button { font: inherit; font-weight: 700; padding: 8px 18px; color: #fff; background: #c2410c; border: 0; border-radius: 6px; cursor: pointer; }
  #status { flex-basis: 100%; min-height: 1.5em; }
  #status.fail { color: #b42318; }
  article, main { max-width: 700px; margin: 0 auto; padding: 24px 16px 96px; }
  h1 { font-size: 1.7rem; line-height: 1.4; }
  h2 { font-size: 1.4rem; line-height: 1.5; margin-top: 2.2em; }
  h3 { font-size: 1.15rem; margin-top: 1.8em; }
  blockquote { margin: 1.4em 0; padding: 0.1em 1em; border-left: 4px solid #1f5f8b; color: #3e4c59; }
  figure { margin: 1.6em 0; }
  img { max-width: 100%; height: auto; }
  figcaption { font-size: 0.85rem; color: #5f6b76; margin-top: 6px; }
  pre { overflow-x: auto; padding: 12px; background: #f4f6f8; font-size: 0.85rem; line-height: 1.5; }
  hr { border: 0; border-top: 1px solid #d3dbe2; margin: 2em 0; }
  a { color: #0a5d8f; }
  .part { margin-top: 2.4em; border-top: 2px solid #d3dbe2; }
  .part .label { font-size: 1rem; color: #c2410c; margin-top: 1em; }
  .part .tools { margin: 0.4em 0; font-size: 15px; }
  .part article { max-width: none; margin: 0; padding: 0 0 0 14px; border-left: 3px solid #eef2f6; }
`;

/** The copy button: the article goes to the clipboard as HTML and plain text. Falls back to a selection copy. */
const COPY_SCRIPT = `(function () {
  var article = document.querySelector('article');
  var status = document.getElementById('status');
  function say(text, ok) { status.textContent = text; status.className = ok ? 'ok' : 'fail'; }
  function selectArticle() {
    var range = document.createRange();
    range.selectNodeContents(article);
    var selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }
  function copyAsRichText() {
    if (!(navigator.clipboard && navigator.clipboard.write && window.ClipboardItem)) return Promise.resolve(false);
    var item = new ClipboardItem({
      'text/html': new Blob(['<meta charset="utf-8">' + article.innerHTML], { type: 'text/html' }),
      'text/plain': new Blob([article.innerText], { type: 'text/plain' })
    });
    return navigator.clipboard.write([item]).then(function () { return true; }, function () { return false; });
  }
  function copyBySelection() {
    selectArticle();
    try { return document.execCommand('copy'); } catch (e) { return false; }
  }
  document.getElementById('copy').addEventListener('click', function () {
    selectArticle(); // the article stays selected, so Ctrl+C (Cmd+C on a Mac) works too
    copyAsRichText().then(function (done) {
      var ok = done || copyBySelection();
      say(ok ? '已複製。到編輯器的新文章按貼上。' : '複製失敗。文章已全選，請按 Ctrl+C（Mac 按 Cmd+C）。', ok);
    });
  });
})();`;

/** The page around a body: head, style sheet, noindex. */
export const pageShell = ({ title, body }) => `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<style>${CSS}</style>
</head>
<body>
${body}
</body>
</html>
`;

/**
 * One article as a paste page.
 * @param {{ title: string, bodyHtml: string }} article the plain-text title and the article body (h1 included)
 */
export function pastePage({ title, bodyHtml }) {
  return pageShell({
    title: `${title}（貼上用）`,
    body: `<header>
<p>按「複製全文」，再到 Medium 的新文章貼上。貼完後檢查圖片都有進來。</p>
<button type="button" id="copy">複製全文</button>
<span id="status" role="status"></span>
</header>
<article>
${bodyHtml}
</article>
<script>
${COPY_SCRIPT}
</script>`,
  });
}

/** The list page. Each entry links to its paste page by a relative address. @param {{ href: string, title: string }[]} entries */
export function indexPage(entries) {
  const items = entries.map((e) => `<li><a href="${esc(e.href)}">${esc(e.title)}</a></li>`).join('\n');
  return pageShell({
    title: '貼到 Medium 的文章頁面',
    body: `<main>
<h1>貼到 Medium 的文章頁面</h1>
<p>開一篇，按「複製全文」，再到 Medium 的新文章貼上。也可以用 Medium 的「Import a story」，貼上該篇的網址。</p>
<ol>
${items}
</ol>
</main>`,
  });
}
