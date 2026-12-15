// Floating name labels over the map for the landmarks and the pace group. Browser only.
// The models layer reports where each anchor lands on screen; this module moves one small element per label.
// Labels that would sit on the HUD, the captions or the controls (or on each other) stay hidden.

const MAX_DEPTH_FADE = 1; // opacity fades with the depth w (in mercator-distance terms), see opacityFor
const MIN_FADE = 0.06; // a label this faint is hidden

export function createLabels(root) {
  const nodes = new Map(); // id -> element
  let obstacles = []; // [{ left, top, right, bottom }] in CSS px

  const el = (item) => {
    let node = nodes.get(item.id);
    if (!node) {
      node = document.createElement('div');
      node.className = `label label-${item.kind ?? 'landmark'}`;
      node.textContent = item.text;
      root.append(node);
      nodes.set(item.id, node);
    }
    return node;
  };

  const hits = (box, o) => box.left < o.right && box.right > o.left && box.top < o.bottom && box.bottom > o.top;

  return {
    /** Rectangles that labels must stay out of (HUD, caption strip, controls). */
    setObstacles(rects) {
      obstacles = rects;
    },

    /**
     * @param {Array<{ id, text, kind, screen: { x, y, w } | null, priority?: number }>} items
     */
    update(items) {
      const keep = new Set(items.map((i) => i.id));
      for (const [id, node] of nodes) {
        if (!keep.has(id)) {
          node.remove();
          nodes.delete(id);
        }
      }
      const placed = [];
      const viewW = window.innerWidth;
      const viewH = window.innerHeight;
      for (const item of [...items].sort((a, b) => (a.priority ?? 5) - (b.priority ?? 5))) {
        const node = el(item);
        const s = item.screen;
        const fade = s?.fade ?? 1; // far landmarks fade with their models (see core/fade.js)
        let show = Boolean(s) && fade > MIN_FADE && s.x > 30 && s.x < viewW - 30 && s.y > 30 && s.y < viewH - 30;
        if (show) {
          node.style.opacity = fade < 1 ? fade.toFixed(2) : '';
          node.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -100%)`;
          const r = node.getBoundingClientRect();
          const box = { left: r.left - 4, right: r.right + 4, top: r.top - 2, bottom: r.bottom + 2 };
          show = !obstacles.some((o) => hits(box, o)) && !placed.some((p) => hits(box, p));
          if (show) placed.push(box);
        }
        node.style.visibility = show ? 'visible' : 'hidden';
      }
    },
  };
}

export { MAX_DEPTH_FADE };
