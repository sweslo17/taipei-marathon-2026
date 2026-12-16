// Inline Markdown for the article subset: **bold**, *italic*, [text](url), `code`, and \ escapes.
// parseInline() makes a small tree, and the functions below read it. Pure, no dependencies.
//
// A marker that has no partner stays literal text. "**" and "*" open only before a non-space and
// close only after a non-space, so "2 * 3 * 4" is not italic.
import { esc } from './html.mjs';

const isSpace = (c) => c === undefined || /\s/.test(c);

/** Index of the closing marker at or after `from`, or -1. Skips code spans and escapes. */
function findClose(s, from, marker) {
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      i++;
    } else if (c === '`') {
      const end = s.indexOf('`', i + 1);
      if (end > 0) i = end;
    } else if (c === '*') {
      if (marker === '*' && s[i + 1] === '*') i++; // a bold run inside italic: pass over both stars
      else if (s.startsWith(marker, i) && !isSpace(s[i - 1]) && i > from) return i;
    }
  }
  return -1;
}

/** Index of the bracket that closes the one before `from`, or -1. Brackets nest. */
function findBalanced(s, from, open, close) {
  let depth = 1;
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === open) depth++;
    else if (s[i] === close && --depth === 0) return i;
  }
  return -1;
}

/** [text](url) at the "[" in position i: { end, node } or null. A title after the url is dropped. */
function parseLink(s, i) {
  const textEnd = findBalanced(s, i + 1, '[', ']');
  if (textEnd < 0 || s[textEnd + 1] !== '(') return null;
  const urlEnd = findBalanced(s, textEnd + 2, '(', ')');
  if (urlEnd < 0) return null;
  const href = s.slice(textEnd + 2, urlEnd).trim().split(/\s+/)[0];
  if (!href) return null;
  return { end: urlEnd + 1, node: { type: 'link', href, children: parseInline(s.slice(i + 1, textEnd)) } };
}

/** @returns {Array<{type:'text'|'code', value:string}|{type:'strong'|'em', children:Array}|{type:'link', href:string, children:Array}>} */
export function parseInline(s) {
  const nodes = [];
  let text = '';
  const flush = () => {
    if (text) nodes.push({ type: 'text', value: text });
    text = '';
  };
  const push = (node) => {
    flush();
    nodes.push(node);
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length && /[\\`*[\]()#!~_>-]/.test(s[i + 1])) {
      text += s[++i];
    } else if (c === '`') {
      const end = s.indexOf('`', i + 1);
      if (end > i + 1) {
        push({ type: 'code', value: s.slice(i + 1, end) });
        i = end;
      } else {
        text += c;
      }
    } else if (c === '[') {
      const link = parseLink(s, i);
      if (link) {
        push(link.node);
        i = link.end - 1;
      } else {
        text += c;
      }
    } else if (c === '*') {
      const marker = s[i + 1] === '*' ? '**' : '*';
      const close = isSpace(s[i + marker.length]) ? -1 : findClose(s, i + marker.length, marker);
      if (close < 0) {
        text += marker;
        i += marker.length - 1;
      } else {
        push({ type: marker === '**' ? 'strong' : 'em', children: parseInline(s.slice(i + marker.length, close)) });
        i = close + marker.length - 1;
      }
    } else {
      text += c;
    }
  }
  flush();
  return nodes;
}

/** The nodes as HTML: <strong>, <em>, <a href>, <code>. Text and attributes are escaped. */
export function renderInline(nodes) {
  return nodes
    .map((n) => {
      switch (n.type) {
        case 'text': return esc(n.value);
        case 'code': return `<code>${esc(n.value)}</code>`;
        case 'strong': return `<strong>${renderInline(n.children)}</strong>`;
        case 'em': return `<em>${renderInline(n.children)}</em>`;
        case 'link': return `<a href="${esc(n.href)}">${renderInline(n.children)}</a>`;
        default: throw new Error(`Unknown inline node ${n.type}`);
      }
    })
    .join('');
}

/** The nodes as plain text, without markup. */
export function inlineText(nodes) {
  return nodes.map((n) => (n.children ? inlineText(n.children) : n.value)).join('');
}

const URL_IN_TEXT = /https?:\/\/\S+/g;

/**
 * The first ASCII "~" in the text of the nodes, as a short excerpt around it, or null. A link address,
 * a code span and a bare URL in the text may keep it. Use the fullwidth tilde ～ for a range.
 */
export function findBareTilde(nodes) {
  for (const n of nodes) {
    if (n.type === 'code') continue;
    if (n.children) {
      const found = findBareTilde(n.children);
      if (found) return found;
    } else {
      const value = n.value.replace(URL_IN_TEXT, ' ');
      const at = value.indexOf('~');
      if (at >= 0) return value.slice(Math.max(0, at - 8), at + 9);
    }
  }
  return null;
}
