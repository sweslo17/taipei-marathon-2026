// A page that lists the parts of the articles to replace after a change, each with its own copy button. Pure.
//
// Source format (articles/updates/<name>.md):
//   # Page title
//   Free intro text (optional, Markdown subset).
//   <!-- PART: where the part goes and what to do -->
//   Markdown of the part, as it stands in the article now.
//   <!-- PART: ... -->
//   ...
// Each part goes through the same Markdown subset as the articles (md-html.mjs), so a part pastes into Medium the
// same way the whole article does.
import { markdownToHtml } from './md-html.mjs';
import { esc } from './html.mjs';
import { pageShell } from './paste-page.mjs';

const PART = /^<!-- PART: (.+?) -->$/;

/** Split an update source into its title, intro and parts. @returns {{ title: string, intro: string, parts: {label:string, md:string}[] }} */
export function splitUpdate(md) {
  const lines = md.split('\n');
  const t = lines.findIndex((l) => l.startsWith('# '));
  if (t < 0) throw new Error('an update page needs a "# " title line');
  const title = lines[t].slice(2).trim();
  const parts = [];
  const intro = [];
  for (const line of lines.slice(t + 1)) {
    const m = PART.exec(line.trim());
    if (m) parts.push({ label: m[1], lines: [] });
    else (parts.length ? parts.at(-1).lines : intro).push(line);
  }
  if (!parts.length) throw new Error('an update page needs at least one "<!-- PART: ... -->" line');
  return { title, intro: intro.join('\n').trim(), parts: parts.map((p) => ({ label: p.label, md: p.lines.join('\n').trim() })) };
}

/** A Markdown fragment (no title) as HTML. The renderer needs one h1, so a stand-in is added and taken off again. */
function fragmentHtml(md, imageBase) {
  if (!md) return '';
  const STAND_IN = '<h1>x</h1>';
  const { html } = markdownToHtml(`# x\n\n${md}\n`, { imageBase });
  return html.replace(STAND_IN, '').trim();
}

const COPY_SCRIPT = `(function () {
  function select(node) {
    var range = document.createRange();
    range.selectNodeContents(node);
    var selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }
  function richCopy(node) {
    if (!(navigator.clipboard && navigator.clipboard.write && window.ClipboardItem)) return Promise.resolve(false);
    var item = new ClipboardItem({
      'text/html': new Blob(['<meta charset="utf-8">' + node.innerHTML], { type: 'text/html' }),
      'text/plain': new Blob([node.innerText], { type: 'text/plain' })
    });
    return navigator.clipboard.write([item]).then(function () { return true; }, function () { return false; });
  }
  document.querySelectorAll('button[data-part]').forEach(function (button) {
    button.addEventListener('click', function () {
      var node = document.getElementById(button.getAttribute('data-part'));
      var status = button.nextElementSibling;
      select(node);
      richCopy(node).then(function (done) {
        var ok = done;
        if (!ok) { try { ok = document.execCommand('copy'); } catch (e) { ok = false; } }
        status.textContent = ok ? '已複製' : '請按 Ctrl+C（Mac 按 Cmd+C）';
      });
    });
  });
})();`;

/**
 * The update page.
 * @param {string} md the update source
 * @param {{ imageBase: string }} opts
 * @returns {{ title: string, html: string }}
 */
export function updatePage(md, { imageBase }) {
  const { title, intro, parts } = splitUpdate(md);
  const items = parts
    .map(
      (p, i) => `<section class="part">
<h2 class="label">${i + 1}. ${esc(p.label)}</h2>
<p class="tools"><button type="button" data-part="part-${i + 1}">複製這一段</button> <span class="status" role="status"></span></p>
<article id="part-${i + 1}">
${fragmentHtml(p.md, imageBase)}
</article>
</section>`
    )
    .join('\n');
  const body = `<main>
<h1>${esc(title)}</h1>
${fragmentHtml(intro, imageBase)}
${items}
</main>
<script>
${COPY_SCRIPT}
</script>`;
  return { title, html: pageShell({ title, body }) };
}
