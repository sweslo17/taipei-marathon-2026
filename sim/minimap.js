// The minimap panel: the whole course on a canvas, the part already run solid and the rest dim, the viewer as a dot
// with an arrow. Browser only: the geometry (projection, ticks, nearest km) comes from core/minimap.js.
//
// A tap or click on the line seeks to that km; a tap on the header folds the panel to its header.
import { chooseKm } from './core/minimap.js';

const INK = '#cfd8e3';
const ME = '#c6ff00';
const MARK_COLORS = { start: '#00c853', finish: '#e53935', turnaround: '#ab47bc' };
const GEL_COLOR = '#ffc107';

/**
 * @param {HTMLElement} root the panel (see index.html)
 * @param {{ build: (box: object) => object, colors: Record<string, string>, fallbackColor: string,
 *           onSeek?: (km: number) => void, onToggle?: (collapsed: boolean) => void, interactive?: boolean }} cfg
 *   build(box) gives the core model for a box { maxW, maxH }; colors: section id -> colour
 */
export function createMinimap(root, { build, colors, fallbackColor, onSeek, onToggle, interactive = true }) {
  const canvas = root.querySelector('[data-mm="canvas"]');
  const head = root.querySelector('[data-mm="toggle"]');
  const kmText = root.querySelector('[data-mm="km"]');
  const ctx = canvas.getContext('2d');
  let model = null;
  let boxKey = '';
  let km = 0;
  let hover = null; // { x, y, km }: where the pointer is on the line
  let drawnKey = '';
  let labelEvery = 1; // 1: every 5 km tick has a label, 2: every other one (small panels)
  let fullRuns = [];
  const colorOf = (id) => colors[id] ?? fallbackColor;

  function layout(box) {
    const key = `${box.maxW}x${box.maxH}@${window.devicePixelRatio || 1}`;
    if (key === boxKey) return;
    boxKey = key;
    model = build(box);
    fullRuns = model.runs(model.totalKm);
    labelEvery = box.maxW < 170 ? 2 : 1;
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = `${model.w}px`;
    canvas.style.height = `${model.h}px`;
    canvas.width = Math.round(model.w * dpr);
    canvas.height = Math.round(model.h * dpr);
    drawnKey = '';
  }

  function path(points) {
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  }

  function strokeRuns(runs, width, alpha) {
    ctx.lineWidth = width;
    ctx.globalAlpha = alpha;
    for (const run of runs) {
      if (run.points.length < 2) continue;
      ctx.strokeStyle = colorOf(run.sectionId);
      path(run.points);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function disc(x, y, r, fill, stroke, lineWidth = 1) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }

  function draw() {
    if (!model || root.classList.contains('collapsed')) return;
    const key = `${boxKey}|${km.toFixed(3)}|${hover ? hover.km.toFixed(2) : ''}`;
    if (key === drawnKey) return;
    drawnKey = key;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, model.w, model.h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    strokeRuns(fullRuns, 2.6, 0.42); // the whole course, dim
    // 5 km ticks
    ctx.font = '600 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.lineWidth = 1;
    model.ticks.forEach((t, i) => {
      ctx.beginPath();
      ctx.moveTo(t.x, t.y);
      ctx.lineTo(t.x + t.nx * 4.5, t.y + t.ny * 4.5);
      ctx.stroke();
      if (i % labelEvery === 0 && t.km > 0) ctx.fillText(t.label, t.lx, t.ly);
    });
    strokeRuns(model.runs(km), 3.6, 1); // what has been run, solid
    for (const a of model.aid) {
      if (a.gel) disc(a.x, a.y, 3.3, GEL_COLOR, '#1b1300', 1.1);
      else disc(a.x, a.y, 2.3, '#e8eef5', 'rgba(0,0,0,0.55)', 0.8);
    }
    ctx.font = '700 8px system-ui, "PingFang TC", "Noto Sans TC", sans-serif';
    for (const m of model.markers) {
      disc(m.x, m.y, 5.6, MARK_COLORS[m.kind] ?? '#fff', '#fff', 1);
      ctx.fillStyle = '#fff';
      ctx.fillText(m.label, m.x, m.y + 0.5);
    }
    if (hover) disc(hover.x, hover.y, 5, 'rgba(255,255,255,0.25)', '#fff', 1.4);

    const me = model.at(km);
    ctx.save();
    ctx.translate(me.x, me.y);
    ctx.rotate(me.angleRad);
    ctx.beginPath(); // the arrow: ahead of the dot
    ctx.moveTo(11, 0);
    ctx.lineTo(5.5, -4.2);
    ctx.lineTo(5.5, 4.2);
    ctx.closePath();
    ctx.fillStyle = ME;
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.2;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    disc(me.x, me.y, 7.5, 'rgba(198,255,0,0.28)');
    disc(me.x, me.y, 4.3, ME, '#111', 1.5);
  }

  const pointer = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * model.w) / r.width, y: ((e.clientY - r.top) * model.h) / r.height };
  };
  const hit = (e, maxPx) => {
    const { x, y } = pointer(e);
    const h = model.nearestKm(x, y, { nearKm: km, maxPx });
    return h && { ...model.at(h.km), km: h.km, hit: h };
  };

  if (interactive) {
    canvas.addEventListener('click', (e) => {
      const h = model && hit(e, e.pointerType === 'touch' ? 26 : 18);
      if (h) onSeek?.(chooseKm(h.hit, km));
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || !model) return;
      const h = hit(e, 14);
      hover = h ? { x: h.x, y: h.y, km: h.km } : null;
      kmText.textContent = hover ? `跳到 ${hover.km.toFixed(1)} 公里` : `${km.toFixed(1)} 公里`;
      draw();
    });
    canvas.addEventListener('pointerleave', () => {
      hover = null;
      kmText.textContent = `${km.toFixed(1)} 公里`;
      draw();
    });
    head.addEventListener('click', () => {
      setCollapsed(!root.classList.contains('collapsed'));
      onToggle?.(root.classList.contains('collapsed')); // the page closes its other panels when this one opens
    });
  } else {
    head.disabled = true;
  }

  function setCollapsed(on) {
    root.classList.toggle('collapsed', on);
    head.setAttribute('aria-expanded', String(!on));
    drawnKey = '';
    draw();
  }

  return {
    /** Size the drawing for this box; the model is rebuilt only when the box changes. */
    setBox(box) {
      layout(box);
      draw();
    },
    /** The viewer is at this km. */
    update(nextKm) {
      km = nextKm;
      if (!hover) kmText.textContent = `${km.toFixed(1)} 公里`;
      draw();
    },
    setCollapsed,
    isCollapsed: () => root.classList.contains('collapsed'),
    /** Pixel position of the panel (for the labels and signs to keep out). */
    rect: () => root.getBoundingClientRect(),
    /** Move the panel down from the top edge (CSS px); null puts it back at the top. */
    setTop(px) {
      if (px === null) root.style.removeProperty('--mm-top');
      else root.style.setProperty('--mm-top', `${Math.round(px)}px`);
    },
    /** Where km is on the screen (client px): for tests and for anything that wants to point at the line. */
    clientPointAt(atKm) {
      const r = canvas.getBoundingClientRect();
      const p = model.at(atKm);
      return { x: r.left + (p.x * r.width) / model.w, y: r.top + (p.y * r.height) / model.h };
    },
    model: () => model,
  };
}
