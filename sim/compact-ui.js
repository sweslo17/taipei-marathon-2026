// Phone layout behaviour. On a phone (portrait or landscape) the HUD, the captions, the controls and the minimap show as slim
// bars and open on a tap, one at a time, so that the 3D view keeps most of the screen. Browser only.
// Which screens are "compact" is decided in core/screen-class.js; the look is in sim.css (body.compact).
import { COMPACT_MEDIA } from './core/screen-class.js';

/** A panel that opens with a class on its root (the HUD, the caption strip, the controls). */
export function classPanel(root, trigger, { openClass = 'open', label } = {}) {
  return {
    trigger,
    label,
    isOpen: () => root.classList.contains(openClass),
    set(open) {
      root.classList.toggle(openClass, open);
      trigger?.setAttribute('aria-expanded', String(open));
    },
  };
}

/**
 * @param {{ panels: Record<string, { trigger?: HTMLElement | null, label?: string, isOpen: () => boolean, set: (open: boolean) => void }>,
 *           tapAway?: HTMLElement, onChange?: (compact: boolean) => void }} cfg
 *   A panel with a trigger opens and closes with a tap on it; a panel without one (the minimap) calls opened(name) itself.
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

  for (const name of names) {
    const { trigger } = panels[name];
    if (!trigger) continue;
    trigger.addEventListener('click', (e) => {
      if (!query.matches || e.target.closest('a, button:not([data-ctl="more"])')) return; // only a tap on the bar itself (a button or a link inside it has its own job)
      toggle(name);
    });
    trigger.addEventListener('keydown', (e) => {
      if (query.matches && trigger.getAttribute('role') === 'button' && (e.key === 'Enter' || e.key === ' ') && !e.target.closest('a')) {
        e.preventDefault();
        e.stopPropagation(); // a space on the bar must not start the run
        toggle(name);
      }
    });
  }

  // a tap on the map, or Escape, puts everything away
  tapAway?.addEventListener('pointerdown', () => query.matches && closeAll());
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeAll());

  const apply = () => {
    document.body.classList.toggle('compact', query.matches);
    for (const name of names) {
      const { trigger, label } = panels[name];
      if (!trigger || trigger.tagName === 'BUTTON') continue;
      if (query.matches) {
        trigger.setAttribute('role', 'button');
        trigger.setAttribute('tabindex', '0');
        trigger.setAttribute('aria-expanded', String(panels[name].isOpen()));
        if (label) trigger.title = label;
      } else {
        for (const a of ['role', 'tabindex', 'aria-expanded', 'title']) trigger.removeAttribute(a);
      }
    }
  };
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
