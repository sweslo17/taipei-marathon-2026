// Mouse, wheel, trackpad and touch control of the follow camera. Browser only.
// It turns pointer events into a view offset (core/view-offset.js) and reports it: it never moves the map itself.
// The follow loop applies the offset every frame, so there is one writer of the camera and nothing to fight.
//   wheel / trackpad pinch   zoom the follow distance
//   left drag (also ctrl-drag, right drag)   orbit around the runner and tilt
//   two fingers   pinch to zoom;  one finger   drag to orbit
//   double click / double tap   back to the default view
import { orbit, zoomBy, wheelFactor, pinchFactor } from './core/view-offset.js';

/**
 * @param {HTMLElement} el the map container: only events that start on it count, so dragging on the HUD, the
 *   controls or the minimap never moves the camera (those are separate elements above the map)
 * @param {{ getOffset: () => object, getView: () => object, onChange: (offset: object) => void, onReset: () => void }} cfg
 * @returns {{ destroy: () => void }}
 */
export function createCameraControl(el, { getOffset, getView, onChange, onReset }) {
  const pointers = new Map(); // pointerId -> { x, y }
  let pending = null; // input of this animation frame: { dx, dy, zoom }
  let raf = 0;

  const flush = () => {
    raf = 0;
    if (!pending) return;
    const view = getView();
    let o = getOffset();
    if (pending.dx || pending.dy) o = orbit(o, { dxPx: pending.dx, dyPx: pending.dy }, view);
    if (pending.zoom !== 1) o = zoomBy(o, pending.zoom, view);
    pending = null;
    onChange(o);
  };
  // Many events can arrive per frame (a trackpad sends dozens): add them up and apply once.
  const queue = ({ dx = 0, dy = 0, zoom = 1 }) => {
    pending ??= { dx: 0, dy: 0, zoom: 1 };
    pending.dx += dx;
    pending.dy += dy;
    pending.zoom *= zoom;
    if (!raf) raf = requestAnimationFrame(flush);
  };

  const onMapControl = (e) => Boolean(e.target?.closest?.('.maplibregl-ctrl')); // the attribution links keep working
  const distance = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  const on = (type, fn, opts) => {
    el.addEventListener(type, fn, opts);
    return () => el.removeEventListener(type, fn, opts);
  };
  const offs = [
    on('wheel', (e) => {
      if (onMapControl(e)) return;
      e.preventDefault(); // no page zoom, no scroll
      queue({ zoom: wheelFactor(e) });
    }, { passive: false }),
    on('pointerdown', (e) => {
      if (onMapControl(e) || (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture?.(e.pointerId);
      el.classList.add('dragging');
    }),
    on('pointermove', (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const before = pointers.size === 2 ? distance() : 0;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) queue({ zoom: pinchFactor(before, distance()) });
      else if (pointers.size === 1) queue({ dx: e.clientX - prev.x, dy: e.clientY - prev.y });
    }),
    ...['pointerup', 'pointercancel'].map((type) =>
      on(type, (e) => {
        pointers.delete(e.pointerId);
        el.releasePointerCapture?.(e.pointerId);
        if (pointers.size === 0) el.classList.remove('dragging');
      })
    ),
    on('dblclick', (e) => {
      if (onMapControl(e)) return;
      onReset();
    }),
    on('contextmenu', (e) => e.preventDefault()), // a right drag orbits: no menu
  ];

  return {
    destroy() {
      for (const off of offs) off();
      if (raf) cancelAnimationFrame(raf);
    },
  };
}
