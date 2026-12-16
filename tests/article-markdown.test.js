// The Markdown subset of the articles: inline text, block structure, the problems it reports, and the HTML it makes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInline, renderInline, inlineText, findBareTilde } from '../articles/tools/md-inline.mjs';
import { parseMarkdown, joinLines, MarkdownError } from '../articles/tools/md-blocks.mjs';
import { markdownToHtml, absoluteUrl } from '../articles/tools/md-html.mjs';

const BASE = 'https://example.test/site/articles/';
const html = (md) => markdownToHtml(`# T\n\n${md}`, { imageBase: BASE }).html.replace(/^<h1>T<\/h1>\n?/, '');
const problems = (md) => parseMarkdown(md).problems;
const withTitle = (md) => `# T\n\n${md}`;

test('inline: bold, italic, link and code, with the text escaped', () => {
  const r = (s) => renderInline(parseInline(s));
  assert.equal(r('a **b** *c* [d](https://x.test/p?a=1&b=2) `e<f>`'), 'a <strong>b</strong> <em>c</em> <a href="https://x.test/p?a=1&amp;b=2">d</a> <code>e&lt;f&gt;</code>');
  assert.equal(r('1 < 2 & "q"'), '1 &lt; 2 &amp; &quot;q&quot;');
  assert.equal(r('**a *b* c**'), '<strong>a <em>b</em> c</strong>');
  assert.equal(r('*a **b** c*'), '<em>a <strong>b</strong> c</em>');
  assert.equal(r('[**a** b](u)'), '<a href="u"><strong>a</strong> b</a>');
  assert.equal(r('**[a](u)**'), '<strong><a href="u">a</a></strong>');
});

test('inline: a marker without a partner, or around a space, stays literal', () => {
  const r = (s) => renderInline(parseInline(s));
  assert.equal(r('2 * 3 * 4'), '2 * 3 * 4');
  assert.equal(r('a ** b'), 'a ** b');
  assert.equal(r('**open'), '**open');
  assert.equal(r('[no link] (x)'), '[no link] (x)');
  assert.equal(r('[a](u'), '[a](u');
  assert.equal(r('\\*not italic\\*'), '*not italic*');
  assert.equal(r('`**x**`'), '<code>**x**</code>');
  assert.equal(r('[a](https://x.test/w_(b))'), '<a href="https://x.test/w_(b)">a</a>');
});

test('inline: plain text of a tree, and the title in it', () => {
  assert.equal(inlineText(parseInline('**賽道篇**：[逐段](u) *攻略*')), '賽道篇：逐段 攻略');
});

test('inline: an ASCII tilde is found in text, but not in a URL, a link address or code', () => {
  assert.equal(findBareTilde(parseInline('5~10 km')), '5~10 km');
  assert.equal(findBareTilde(parseInline('a **b~c** d')), 'b~c');
  assert.equal(findBareTilde(parseInline('[x~y](u)')), 'x~y');
  assert.equal(findBareTilde(parseInline('see https://example.test/~user now')), null);
  assert.equal(findBareTilde(parseInline('[docs](https://example.test/~user)')), null);
  assert.equal(findBareTilde(parseInline('use `a~b`')), null);
  assert.equal(findBareTilde(parseInline('5～10 km')), null, 'the fullwidth tilde is fine');
});

test('blocks: headings, paragraphs, rule, and a line break inside a paragraph', () => {
  assert.equal(
    html('## 一\n\n### 二\n\n第一行\n第二行 next\nline\n\n---\n\n後'),
    '<h2>一</h2>\n<h3>二</h3>\n<p>第一行第二行 next line</p>\n<hr>\n<p>後</p>'
  );
  assert.equal(joinLines(['中文', '接續']), '中文接續');
  assert.equal(joinLines(['中文', 'abc']), '中文 abc');
  assert.equal(joinLines(['abc', 'def']), 'abc def');
});

test('blocks: flat lists, ordered and unordered, with wrapped lines and blank lines between items', () => {
  assert.equal(html('- 一\n- 二\n  續行\n\n- 三'), '<ul>\n<li>一</li>\n<li>二續行</li>\n<li>三</li>\n</ul>');
  assert.equal(html('1. a\n2. b'), '<ol>\n<li>a</li>\n<li>b</li>\n</ol>');
  assert.equal(html('- a\n1. b'), '<ul>\n<li>a</li>\n</ul>\n<ol>\n<li>b</li>\n</ol>');
  assert.equal(html('文字\n- a\n- b'), '<p>文字</p>\n<ul>\n<li>a</li>\n<li>b</li>\n</ul>', 'a list may follow a paragraph line');
  assert.equal(html('*斜體整行*\n\n**粗體整行**'), '<p><em>斜體整行</em></p>\n<p><strong>粗體整行</strong></p>');
});

test('blocks: a quote holds paragraphs and lists', () => {
  assert.equal(
    html('> **系列文章**\n> 1. 一\n> 2. [二](https://x.test)\n>\n> 後記'),
    '<blockquote>\n<p><strong>系列文章</strong></p>\n<ol>\n<li>一</li>\n<li><a href="https://x.test">二</a></li>\n</ol>\n<p>後記</p>\n</blockquote>'
  );
});

test('blocks: an image alone on its line becomes figure, img and figcaption with an absolute src', () => {
  assert.equal(
    html('![圖 1：高度 <剖面>](images/elevation.png)'),
    `<figure><img src="${BASE}images/elevation.png" alt="圖 1：高度 &lt;剖面&gt;"><figcaption>圖 1：高度 &lt;剖面&gt;</figcaption></figure>`
  );
  assert.equal(html('![](images/a.png)'), `<figure><img src="${BASE}images/a.png" alt=""></figure>`);
  assert.equal(html('![x](https://cdn.test/a.png)'), '<figure><img src="https://cdn.test/a.png" alt="x"><figcaption>x</figcaption></figure>');
  assert.equal(absoluteUrl('images/tables/表.png', BASE), `${BASE}images/tables/%E8%A1%A8.png`);
});

test('blocks: a fenced code block keeps its text, comments and tildes, and is escaped', () => {
  assert.equal(html('```\na ~ b <i>\n<!-- keep -->\n# not a heading\n```'), '<pre>a ~ b &lt;i&gt;\n&lt;!-- keep --&gt;\n# not a heading</pre>');
  assert.equal(html('```js\nlet x = 1;\n```\n\n後'), '<pre>let x = 1;</pre>\n<p>後</p>');
});

test('blocks: HTML comments are dropped, also across lines and inside a line', () => {
  assert.equal(html('<!-- one -->\n甲<!-- two -->乙\n\n<!-- three\nlines\n-->\n丙'), '<p>甲乙</p>\n<p>丙</p>');
  assert.equal(problems(withTitle('<!-- open\nstill')).length, 1);
  assert.match(problems(withTitle('<!-- open\nstill'))[0].message, /not closed/);
});

test('blocks: the ASCII tilde passes in code and URLs and reaches the page as the same character', () => {
  const out = html('網址 https://example.test/~u 和 `a~b` 與 [x](https://example.test/~v)。\n\n```\n~~x~~\n```');
  assert.match(out, /https:\/\/example\.test\/~u/);
  assert.match(out, /<code>a~b<\/code>/);
  assert.match(out, /href="https:\/\/example\.test\/~v"/);
  assert.match(out, /<pre>~~x~~<\/pre>/);
  assert.doesNotMatch(out, /<del|<s>|<strike/);
});

test('check: a Markdown table is a problem, with the line number', () => {
  const ps = problems(withTitle('文\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n後'));
  assert.equal(ps.length, 1);
  assert.equal(ps[0].line, 5);
  assert.match(ps[0].message, /table/i);
  assert.equal(problems(withTitle('a | b\n--|--\n1 | 2')).length, 1, 'a table without outer pipes');
  assert.equal(problems(withTitle('> | a |\n> |---|')).length, 1, 'a table inside a quote');
  assert.deepEqual(problems(withTitle('文字 | 管線 | 在文中')), [], 'a pipe in text is fine');
});

test('check: a nested list is a problem', () => {
  assert.match(problems(withTitle('- a\n  - b'))[0].message, /nested list/i);
  assert.match(problems(withTitle('1. a\n   - b'))[0].message, /nested list/i);
  assert.match(problems(withTitle('- a\n\n  - b'))[0].message, /nested list/i);
  assert.deepEqual(problems(withTitle('- a\n- b\n\n1. c')), []);
});

test('check: a heading deeper than ### is a problem, and so is a second # or none', () => {
  assert.match(problems(withTitle('#### x'))[0].message, /deeper than ###/);
  assert.match(problems('## only\n')[0].message, /no "# title"/);
  assert.match(problems('# a\n\n# b')[0].message, /second/);
  assert.deepEqual(problems(withTitle('## a\n\n### b')), []);
  assert.deepEqual(problems(withTitle('#hashtag')), [], '"#" without a space is text');
});

test('check: an ASCII tilde outside a URL or code is a problem, and the excerpt shows where', () => {
  const [p] = problems(withTitle('賽道 5~10 km'));
  assert.equal(p.line, 3);
  assert.match(p.message, /"~"/);
  assert.match(p.message, /5~10/);
  assert.equal(problems(withTitle('- 項目 3~4')).length, 1);
  assert.equal(problems(withTitle('> 引用 3~4')).length, 1);
  assert.equal(problems(withTitle('## 標題 3~4')).length, 1);
  assert.equal(problems(withTitle('![圖 3~4](images/a.png)')).length, 1, 'the caption is text');
  assert.deepEqual(problems(withTitle('賽道 5～10 km')), []);
});

test('check: an image must be a PNG-like file under images/ and stand alone', () => {
  assert.match(problems(withTitle('![x](images/a.svg)'))[0].message, /Medium does not accept SVG/);
  assert.match(problems(withTitle('![x](../a.png)'))[0].message, /images\/<name>\.png/);
  assert.match(problems(withTitle('文字 ![x](images/a.png) 文字'))[0].message, /stand alone/);
  assert.deepEqual(problems(withTitle('![x](images/tables/01-a.PNG)')), []);
});

test('check: an unclosed code block and a quote inside a quote are problems', () => {
  assert.match(problems(withTitle('```\ncode'))[0].message, /not closed/);
  assert.match(problems(withTitle('> a\n> > b'))[0].message, /quote inside a quote/);
});

test('check: every problem is reported, in line order, and markdownToHtml throws them all', () => {
  const md = '# a\n\n#### b\n\n| t |\n|---|\n\n5~6\n';
  const ps = problems(md);
  assert.deepEqual(ps.map((p) => p.line), [3, 5, 8]);
  assert.throws(() => markdownToHtml(md, { imageBase: BASE }), (e) => e instanceof MarkdownError && e.problems.length === 3 && /line 5/.test(e.message));
});

test('html: the body uses only the allowed elements and carries no class, style or div', () => {
  const md = withTitle('## h2\n\n### h3\n\n段 **b** *i* [a](https://x.test)\n\n> q\n\n- u\n\n1. o\n\n![c](images/a.png)\n\n---\n\n```\ncode\n```');
  const out = markdownToHtml(md, { imageBase: BASE }).html;
  const tags = new Set([...out.matchAll(/<\/?([a-z0-9]+)/g)].map((m) => m[1]));
  assert.deepEqual([...tags].sort(), ['a', 'blockquote', 'em', 'figcaption', 'figure', 'h1', 'h2', 'h3', 'hr', 'img', 'li', 'ol', 'p', 'pre', 'strong', 'ul']);
  assert.doesNotMatch(out, /\sclass=|\sstyle=|<div|<table/);
});

test('html: the title is the plain text of the # line, the images are listed as written', () => {
  const r = markdownToHtml('# **賽道篇**：攻略\n\n![a](images/a.png)\n\n> ![b](images/tables/b.png)', { imageBase: BASE });
  assert.equal(r.title, '賽道篇：攻略');
  assert.deepEqual(r.images, ['images/a.png', 'images/tables/b.png']);
  assert.match(r.html, /^<h1><strong>賽道篇<\/strong>：攻略<\/h1>/);
});

test('html: Windows line endings give the same result', () => {
  const md = '# T\n\n段一\n\n- a\n- b\n';
  assert.equal(markdownToHtml(md.replace(/\n/g, '\r\n'), { imageBase: BASE }).html, markdownToHtml(md, { imageBase: BASE }).html);
});
