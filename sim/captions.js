// Running captions: the reminder for now and the next one with its distance. Browser only; the text comes from core/cues.js.
//   wide screens and recordings: the long text, in two lines of the panel (the "cap-wide" nodes).
//   phone: a fixed band (the "cap-band" nodes): the action in large type, then the next reminder with its distance chip.
//   The short wording, the tone and the icon come from core/cue-short.js. Nothing opens and nothing is cut with an ellipsis.
import { cueIcon } from './core/cue-icons.js';

export function createCaptions(root) {
  const q = (n) => [...root.querySelectorAll(`[data-cap="${n}"]`)];
  const one = (n) => q(n)[0];
  const wide = { now: q('now'), dist: q('dist'), next: q('next'), nextRow: one('next-row') };
  const band = { icon: one('icon'), act: one('act'), chip: one('chip'), nextRow: one('nxt-row'), next: one('nxt') };
  const cache = new Map();
  const set = (key, list, text) => {
    if (cache.get(key) === text) return false;
    cache.set(key, text);
    for (const node of list) node.textContent = text;
    return true;
  };
  let layoutDirty = true;
  let announced = null; // the cue that the band shows: the flash plays when it changes
  window.addEventListener('resize', () => (layoutDirty = true));

  const onPhone = () => band.act.offsetParent !== null;

  /** The action takes the band when it needs two lines (the next line steps aside); the next line takes a shorter form when the whole text is too wide. */
  function fitBand(c) {
    root.classList.remove('two-line');
    if (band.act.offsetHeight > parseFloat(getComputedStyle(band.act).lineHeight) * 1.5) root.classList.add('two-line');
    if (c.next) {
      for (const form of [c.next.short, c.next.brief, c.next.bare]) {
        band.next.textContent = form;
        if (band.next.scrollWidth <= band.next.clientWidth + 1) break;
      }
    }
  }

  /** One flash of the tone colour when the cue changes (CSS keeps it still for people who ask for less motion). */
  function flash() {
    root.classList.remove('flash');
    void root.offsetWidth; // a new animation starts only after a style flush
    root.classList.add('flash');
  }

  return {
    /**
     * @param {{ now: object|null, next: object|null }} c captionAt() result
     * @param {{ section?: string }} [frame] section: the colour of the road section, the flash colour of an information cue
     */
    render(c, { section } = {}) {
      set('now', wide.now, c.now?.text ?? '');
      root.dataset.kind = c.now?.kind ?? '';
      set('dist', wide.dist, c.next?.distText ?? '');
      set('next', wide.next, c.next?.text ?? '');
      wide.nextRow.hidden = !c.next;

      if (section) root.style.setProperty('--sec', section);
      const tone = c.now?.tone ?? 'info';
      const icon = c.now?.icon ?? 'note';
      root.dataset.tone = tone;
      root.dataset.icon = icon;
      if (set('icon', [], icon)) band.icon.innerHTML = cueIcon(icon); // our own constant strings (core/cue-icons.js)
      const changed = set('act', [band.act], c.now?.short ?? '');
      set('chip', [band.chip], c.next?.distText ?? '');
      band.nextRow.hidden = !c.next;
      const nextKey = c.next ? `${c.next.short}|${c.next.distText.length}` : ''; // the chip gets wider or narrower as the distance changes: fit again
      const nextChanged = cache.get('nextKey') !== nextKey;
      cache.set('nextKey', nextKey);
      if (onPhone() && (changed || nextChanged || layoutDirty)) {
        fitBand(c);
        layoutDirty = false;
        if (changed && announced !== null) flash();
      }
      if (changed) announced = c.now?.short ?? '';
    },
    rect: () => root.getBoundingClientRect(),
  };
}
