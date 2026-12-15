// Running captions: the reminder for now and the next one with its distance. Browser only; the text comes from core/cues.js.
export function createCaptions(root) {
  // The text shows twice: in the full panel and in the one-line strip of a phone. Every node with the name gets it.
  const q = (n) => [...root.querySelectorAll(`[data-cap="${n}"]`)];
  const nodes = { now: q('now'), dist: q('dist'), next: q('next'), nextRow: q('next-row')[0] };
  const cache = new Map();
  const set = (key, list, text) => {
    if (cache.get(key) === text) return;
    cache.set(key, text);
    for (const node of list) node.textContent = text;
  };
  return {
    /** @param {{ now: {text,kind}|null, next: {text,kind,distText}|null }} c */
    render(c) {
      set('now', nodes.now, c.now?.text ?? '');
      root.dataset.kind = c.now?.kind ?? '';
      set('dist', nodes.dist, c.next?.distText ?? '');
      set('next', nodes.next, c.next?.text ?? '');
      nodes.nextRow.hidden = !c.next;
    },
    /** The strip of a phone: a tap opens the full text over it. */
    line: root.querySelector('[data-cap="line"]'),
    rect: () => root.getBoundingClientRect(),
  };
}
