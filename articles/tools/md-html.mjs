// The Markdown subset as HTML for pasting into an editor such as Medium.
// Only semantic elements: h1-h3, p, strong, em, a, blockquote, ul/ol/li, figure/img/figcaption, hr, pre.
// No tables, no divs, no inline styles, no classes. Pure.
import { esc } from './html.mjs';
import { renderInline, inlineText } from './md-inline.mjs';
import { parseMarkdown, imageSources, MarkdownError } from './md-blocks.mjs';

/** An image path in the article becomes an absolute URL, so the editor can fetch it on paste. */
export const absoluteUrl = (src, base) => new URL(src, base).href;

const tag = (name, inner) => `<${name}>${inner}</${name}>`;

function renderBlock(block, base) {
  switch (block.type) {
    case 'heading': return tag(`h${block.level}`, renderInline(block.inline));
    case 'paragraph': return tag('p', renderInline(block.inline));
    case 'rule': return '<hr>';
    case 'code': return tag('pre', esc(block.text));
    case 'image': {
      const img = `<img src="${esc(absoluteUrl(block.src, base))}" alt="${esc(block.alt)}">`;
      return tag('figure', block.alt ? `${img}${tag('figcaption', esc(block.alt))}` : img);
    }
    case 'quote': return `<blockquote>\n${renderBlocks(block.blocks, base)}\n</blockquote>`;
    case 'list': {
      const items = block.items.map((item) => tag('li', renderInline(item))).join('\n');
      return `<${block.ordered ? 'ol' : 'ul'}>\n${items}\n</${block.ordered ? 'ol' : 'ul'}>`;
    }
    default: throw new Error(`Unknown block ${block.type}`);
  }
}

const renderBlocks = (blocks, base) => blocks.map((b) => renderBlock(b, base)).join('\n');

/**
 * @param {string} md the article
 * @param {{ imageBase: string }} opts the absolute URL that relative image paths resolve against
 * @returns {{ title: string, html: string, images: string[] }} the plain-text title, the article body (the h1 included),
 *   and the image paths as written in the article
 * @throws {MarkdownError} when the text leaves the subset
 */
export function markdownToHtml(md, { imageBase }) {
  const { blocks, problems } = parseMarkdown(md);
  if (problems.length) throw new MarkdownError(problems);
  const title = inlineText(blocks.find((b) => b.type === 'heading' && b.level === 1).inline);
  return { title, html: renderBlocks(blocks, imageBase), images: imageSources(blocks) };
}
