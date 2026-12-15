// The aid station signs over the map: a big one for the station the runner is going to, small ones for the next few
// (and for all 15 in the overview). Browser only. The pure side (what each station hands out, which is big or small) is
// in core/aid-signs.js, the pictures in core/aid-icons.js. The models layer reports where each pole top lands on screen.
//
// Size is in em, so a phone only changes the font size (sim.css). Motion comes from the animation clock that is
// given to update(), not from CSS animations: a recording has to show the same frame every time.
import { iconFor } from './core/aid-icons.js';
import { foodText } from './core/aid-signs.js';
import { fitSign } from './core/sign-layout.js';

const BOB_PX = 4;
const BOUNCE_PX = 11;

const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const icon = (kind) => {
  const holder = make('span', 'sign-ic');
  holder.innerHTML = iconFor(kind); // our own constant strings (core/aid-icons.js)
  return holder;
};

const hits = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

function buildBig(spec) {
  const root = make('div', 'sign sign-big');
  const body = make('div', 'sign-body');
  const refs = { body, eat: null, dist: null };
  // Row 1: the km badge, then the runner's own plan (loud: the gel to eat and the drink to take).
  const top = make('div', 'sign-top');
  top.append(make('span', 'sign-badge', `${spec.km}K`));
  if (spec.plan.gel) {
    refs.eat = make('span', 'sign-eat');
    refs.eat.append(icon('gel'), make('b', '', '吃膠！'));
    top.append(refs.eat);
  }
  top.append(make('span', `sign-drink sign-drink-${spec.plan.drink}`, spec.plan.drinkText));
  body.append(top);
  // Row 2: what the organiser hands out. The official gel cell has its own colour.
  const items = make('div', 'sign-items');
  for (const it of spec.items) {
    const cell = make('div', `sign-item sign-item-${it.kind}`);
    cell.append(icon(it.kind), make('span', '', it.label));
    items.append(cell);
  }
  body.append(items);
  const foot = make('div', 'sign-foot');
  refs.dist = make('span', 'sign-dist');
  foot.append(refs.dist);
  if (spec.food.length) foot.append(make('span', 'sign-food', `食物：${foodText(spec, 3)}`));
  body.append(foot);
  root.append(body);
  root.dataset.tone = spec.tone;
  return { root, refs };
}

function buildCompact(spec) {
  const root = make('div', 'sign sign-compact');
  const body = make('div', 'sign-body');
  body.append(make('span', 'sign-badge', `${spec.km}K`));
  const row = make('span', 'sign-row');
  for (const it of spec.items) row.append(icon(it.kind));
  body.append(row);
  if (spec.plan.gel) body.append(make('span', 'sign-eat-dot', '膠'));
  root.append(body);
  root.dataset.tone = spec.tone;
  return { root, refs: { body, eat: null, dist: null } };
}

export function createSigns(rootEl) {
  const nodes = new Map(); // `${km}:${mode}` -> { root, refs, size, dist }
  let obstacles = []; // [{ left, top, right, bottom }] in CSS px
  let shownBoxes = [];
  window.addEventListener('resize', () => nodes.forEach((n) => (n.size = null)));

  const get = (item) => {
    const key = `${item.spec.km}:${item.mode}`;
    let n = nodes.get(key);
    if (!n) {
      n = { ...(item.mode === 'big' ? buildBig(item.spec) : buildCompact(item.spec)), size: null, dist: '', key };
      rootEl.append(n.root);
      nodes.set(key, n);
    }
    return n;
  };

  return {
    setObstacles(rects) {
      obstacles = rects;
    },

    /** The boxes of the signs that are shown now (CSS px): other labels keep out of them. */
    rects() {
      return shownBoxes;
    },

    /**
     * @param {Array<{ spec, mode: 'big' | 'compact', distText?: string, distKm?: number, screen: { x, y } | null }>} items
     * @param {number} t the animation clock in seconds (the same clock as the running figures)
     * @param {{ limitY?: number, minTop?: number }} [frame] limitY: the big sign stays above this screen height (above the viewer's head tag);
     *   minTop: its top edge stays under this screen height (under the HUD, on a phone)
     */
    update(items, t, { limitY, minTop } = {}) {
      const wanted = new Set(items.map((i) => `${i.spec.km}:${i.mode}`));
      for (const [key, n] of nodes) {
        if (!wanted.has(key)) {
          n.root.remove();
          nodes.delete(key);
        }
      }
      const viewW = window.innerWidth;
      const viewH = window.innerHeight;
      const placed = [];
      // The big sign first (it wins a crowded spot), then the small ones from the nearest.
      const order = [...items].sort((a, b) => (a.mode === 'big' ? -1 : 0) - (b.mode === 'big' ? -1 : 0) || (a.distKm ?? 0) - (b.distKm ?? 0));
      for (const item of order) {
        const n = get(item);
        if (n.refs.dist && n.dist !== (item.distText ?? '')) {
          n.dist = item.distText ?? '';
          n.refs.dist.textContent = n.dist;
          n.size = null; // the width changes with the text
        }
        const s = item.screen;
        const fade = s?.fade ?? 1; // a far sign fades with its pole (see core/fade.js)
        let show = Boolean(s) && fade > 0.06 && Number.isFinite(s.x) && Number.isFinite(s.y);
        let scale = 1;
        if (show) {
          if (!n.size) n.size = { w: n.root.offsetWidth, h: n.root.offsetHeight };
          let { w, h } = n.size;
          let x = s.x;
          let y = s.y;
          if (item.mode === 'big') {
            // Stays on screen: sideways first, then down, away from the HUD and the caption, and above the viewer's head.
            const spot = fitSign({ x, y, w, h }, { obstacles, viewW, lowestY: limitY ?? viewH * 0.55, minTop });
            ({ x, y, scale } = spot);
            w *= scale;
            h *= scale;
            show = y - h < viewH - 60;
          } else {
            show = x > 20 && x < viewW - 20 && y > h && y < viewH - 20;
          }
          const box = { left: x - w / 2 - 3, right: x + w / 2 + 3, top: y - h - 3, bottom: y + 3 };
          if (show) show = (item.mode === 'big' || !obstacles.some((o) => hits(box, o))) && !placed.some((p) => hits(box, p));
          if (show) {
            placed.push(box);
            const wobble = Math.sin(t * 2.3 + item.spec.km) * BOB_PX;
            n.root.style.opacity = fade < 1 ? fade.toFixed(2) : '';
            n.root.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
            n.refs.body.style.transform = `translateY(${(item.mode === 'big' ? wobble : wobble * 0.5).toFixed(1)}px)`;
            if (n.refs.eat) {
              const hop = Math.abs(Math.sin(t * 4.4));
              n.refs.eat.style.transform = `translateY(${(-hop * BOUNCE_PX).toFixed(1)}px) rotate(${(Math.sin(t * 3.1) * 2.5).toFixed(1)}deg) scale(${(1 + hop * 0.06).toFixed(3)})`;
            }
          }
        }
        n.root.style.visibility = show ? 'visible' : 'hidden';
      }
      shownBoxes = placed;
    },
  };
}
