// Block structure of the article Markdown subset, and the check that the text stays inside it.
//
// The subset: one "#" title, "##", "###", paragraphs, **bold**, *italic*, [text](url), "> quote",
// flat "-" and "1." lists, "![caption](images/x.png)" alone on a line, "---", fenced code blocks,
// and HTML comments (dropped). parseMarkdown() returns the blocks and every problem it found,
// with the source line number. It does not stop at the first problem. Pure, no dependencies.
import { parseInline, findBareTilde } from './md-inline.mjs';

export class MarkdownError extends Error {
  /** @param {{line:number, message:string}[]} problems */
  constructor(problems) {
    super(problems.map((p) => `line ${p.line}: ${p.message}`).join('\n'));
    this.name = 'MarkdownError';
    this.problems = problems;
  }
}

const FENCE = /^```/;
const FENCE_END = /^```\s*$/;
const HEADING = /^(#{1,6})\s+(\S.*)$/;
const RULE = /^-{3,}\s*$/;
const QUOTE = /^ {0,3}>/;
const LIST_ITEM = /^(\s*)([-*+]|(\d{1,9})[.)])\s+(\S.*)$/;
const IMAGE = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)\s*$/;
const INLINE_IMAGE = /!\[[^\]]*\]\(/;
const TABLE_ROW = /^\s*\|/;
const TABLE_RULE = /^\s*:?-+:?(\s*\|\s*:?-+:?)+\s*\|?\s*$/; // the --|-- row under a header
const IMAGE_SRC = /^images\/[^\s]+\.(png|jpe?g|gif|webp)$/i;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}　-〿＀-￯]/u;

const isBlank = (t) => t.trim() === '';
const isTableLine = (t) => TABLE_ROW.test(t) || TABLE_RULE.test(t);

/** Join the lines of one paragraph. A line break between two CJK characters leaves no space. */
export function joinLines(lines) {
  return lines
    .map((l) => l.trim())
    .reduce((acc, l) => (acc === '' ? l : `${acc}${CJK.test(acc.at(-1)) && CJK.test(l[0]) ? '' : ' '}${l}`), '');
}

/** The source lines without HTML comments (a comment may span lines). Fenced code is left as written. */
function dropComments(source, report) {
  const out = [];
  let inFence = false;
  let commentFrom = 0; // line number where the open comment began, or 0
  source.forEach((raw, k) => {
    const n = k + 1;
    if (inFence || (!commentFrom && FENCE.test(raw))) {
      inFence = inFence ? !FENCE_END.test(raw) : true;
      return out.push({ n, text: raw });
    }
    let text = raw;
    let kept = '';
    for (;;) {
      if (commentFrom) {
        const end = text.indexOf('-->');
        if (end < 0) {
          text = '';
          break;
        }
        text = text.slice(end + 3);
        commentFrom = 0;
      }
      const start = text.indexOf('<!--');
      if (start < 0) break;
      kept += text.slice(0, start);
      text = text.slice(start + 4);
      commentFrom = n;
    }
    out.push({ n, text: kept + text });
  });
  if (commentFrom) report(commentFrom, 'An HTML comment is not closed (no "-->").');
  return out;
}

/** Does this line start a list, when it also interrupts a paragraph? An ordered list may interrupt only at 1. */
const startsList = (t) => {
  const m = LIST_ITEM.exec(t);
  return !!m && m[1] === '' && (m[3] === undefined || Number(m[3]) === 1);
};
const startsBlock = (t) => FENCE.test(t) || HEADING.test(t) || RULE.test(t) || QUOTE.test(t) || IMAGE.test(t) || isTableLine(t) || startsList(t);

function parseBlocks(lines, ctx) {
  const { report, inline } = ctx;
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const { n, text } = lines[i];
    if (isBlank(text)) {
      i++;
    } else if (FENCE.test(text)) {
      const body = [];
      i++;
      while (i < lines.length && !FENCE_END.test(lines[i].text)) body.push(lines[i++].text);
      if (i >= lines.length) report(n, 'A code block is not closed (no closing ```).');
      i++;
      blocks.push({ type: 'code', text: body.join('\n') });
    } else if (isTableLine(text)) {
      report(n, 'Markdown tables are not allowed. Put the table in articles/tables-src/ and use its image.');
      while (i < lines.length && isTableLine(lines[i].text)) i++;
    } else if (HEADING.test(text)) {
      const [, hashes, title] = HEADING.exec(text);
      if (hashes.length > 3) report(n, `Headings deeper than ### are not allowed ("${hashes}").`);
      blocks.push({ type: 'heading', level: hashes.length, line: n, inline: inline(title.trim(), n) });
      i++;
    } else if (RULE.test(text)) {
      blocks.push({ type: 'rule' });
      i++;
    } else if (QUOTE.test(text)) {
      const inner = [];
      while (i < lines.length && QUOTE.test(lines[i].text)) {
        inner.push({ n: lines[i].n, text: lines[i].text.replace(/^ {0,3}>\s?/, '') });
        i++;
      }
      if (ctx.inQuote) report(n, 'A quote inside a quote is not allowed.');
      blocks.push({ type: 'quote', blocks: parseBlocks(inner, { ...ctx, inQuote: true }) });
    } else if (IMAGE.test(text)) {
      const [, alt, src] = IMAGE.exec(text);
      if (!/^https?:\/\//.test(src) && !IMAGE_SRC.test(src)) {
        const hint = /\.svg$/i.test(src) ? ' Medium does not accept SVG: use the PNG next to it.' : '';
        report(n, `An image must be images/<name>.png (or jpg, gif, webp): "${src}".${hint}`);
      }
      inline(alt, n); // the caption becomes visible text too
      blocks.push({ type: 'image', alt, src, line: n });
      i++;
    } else if (LIST_ITEM.test(text)) {
      i = parseList(lines, i, blocks, ctx);
    } else {
      const para = [];
      const first = n;
      while (i < lines.length && !isBlank(lines[i].text) && (para.length === 0 || !startsBlock(lines[i].text))) para.push(lines[i++].text);
      const joined = joinLines(para);
      if (INLINE_IMAGE.test(joined)) report(first, 'An image must stand alone on its own line.');
      blocks.push({ type: 'paragraph', inline: inline(joined, first) });
    }
  }
  return blocks;
}

/** A flat list starting at lines[start]. Pushes the list block and returns the index after it. */
function parseList(lines, start, blocks, ctx) {
  const ordered = /^\s*\d/.test(lines[start].text);
  const items = [];
  let i = start;
  while (i < lines.length) {
    const { n, text } = lines[i];
    const m = LIST_ITEM.exec(text);
    if (m && m[1] !== '') {
      ctx.report(n, 'A nested list is not allowed. Make it a flat list or separate paragraphs.');
      i++;
    } else if (m && /\d/.test(m[2][0]) === ordered) {
      items.push({ n, parts: [m[4]] });
      i++;
    } else if (isBlank(text)) {
      let j = i;
      while (j < lines.length && isBlank(lines[j].text)) j++;
      const next = j < lines.length ? LIST_ITEM.exec(lines[j].text) : null;
      if (!next || (next[1] === '' && /\d/.test(next[2][0]) !== ordered)) break;
      i = j; // the same list goes on after a blank line (or a nested item follows: reported above)
    } else if (m || startsBlock(text) || items.length === 0) {
      break;
    } else {
      items.at(-1).parts.push(text); // a wrapped line of the item
      i++;
    }
  }
  if (items.length) blocks.push({ type: 'list', ordered, items: items.map((it) => ctx.inline(joinLines(it.parts), it.n)) });
  return i;
}

/**
 * @param {string} md
 * @returns {{ blocks: object[], problems: {line:number, message:string}[] }}
 */
export function parseMarkdown(md) {
  const problems = [];
  const report = (line, message) => problems.push({ line, message });
  const inline = (text, n) => {
    const nodes = parseInline(text);
    const tilde = findBareTilde(nodes);
    if (tilde) report(n, `An ASCII "~" outside a URL or code ("${tilde}"). Use the fullwidth ～ for a range.`);
    return nodes;
  };
  const lines = dropComments(md.replace(/\r\n?/g, '\n').split('\n'), report);
  const blocks = parseBlocks(lines, { report, inline, inQuote: false });
  const titles = blocks.filter((b) => b.type === 'heading' && b.level === 1);
  if (titles.length === 0) report(1, 'The article has no "# title" line.');
  for (const extra of titles.slice(1)) report(extra.line, 'A second "# " title. Only one # heading is allowed; use ## for sections.');
  problems.sort((a, b) => a.line - b.line);
  return { blocks, problems };
}

/** Every image source in the blocks, in order (images inside quotes too). */
export function imageSources(blocks) {
  return blocks.flatMap((b) => (b.type === 'image' ? [b.src] : b.type === 'quote' ? imageSources(b.blocks) : []));
}
