// Phone layout behaviour. On a phone (portrait or landscape) the HUD and the caption band are fixed: nothing opens over the picture.
// Only two things open on a tap, one at a time: the sheet of the "更多" button (scrubber, section jumps, site row) and the minimap panel.
// Browser only. Which screens are "compact" is decided in core/screen-class.js; the look is in sim.css (body.compact).
import { COMPACT_MEDIA } from './core/screen-class.js';

/** A panel that opens with a class on its root (the controls sheet). */
export function classPanel(root, trigger, { openClass = 'open' } = {}) {
  return {
    trigger,
    isOpen: () => root.classList.contains(openClass),
    set(open) {
      root.classList.toggle(openClass, open);
      trigger?.setAttribute('aria-expanded', String(open));
    },
  };
}

/**
 * @param {{ panels: Record<string, { trigger?: HTMLButtonElement | null, isOpen: () => boolean, set: (open: boolean) => void }>,
 *           tapAway?: HTMLElement, onChange?: (compact: boolean) => void }} cfg
 *   A panel with a trigger button opens and closes with a tap on it; a panel without one (the minimap) calls opened(name) itself.
 */
export function createCompactUi({ panels, tapAway, onChange }) {
  const query = window.matchMedia(COMPACT_MEDIA);
  const names = Object.keys(panels);

  const closeAll = (except) => {
    for (const name of names) if (name !== except && panels[name].isOpen()) panels[name].set(false);
  };
  const toggle = (name) => {
    const open = !panels[name].isOpen();
    closeAll(name);
    panels[name].set(open);
  };

  for (const name of names) panels[name].trigger?.addEventListener('click', () => query.matches && toggle(name));

  // a tap on the map, or Escape, puts everything away
  tapAway?.addEventListener('pointerdown', () => query.matches && closeAll());
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeAll());

  const apply = () => document.body.classList.toggle('compact', query.matches);
  apply();
  query.addEventListener('change', () => {
    closeAll();
    apply();
    onChange?.(query.matches);
  });

  return {
    compact: () => query.matches,
    /** A panel opened by its own button: close the others. */
    opened(name) {
      closeAll(name);
    },
    closeAll: () => closeAll(),
  };
}
