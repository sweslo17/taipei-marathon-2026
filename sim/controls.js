// On-screen controls and keyboard: play/pause, speed, view, scrubber, section jumps, hold-to-run.
// Browser only. It reports intents through callbacks and shows the state it is given.
import { SPEEDS, nextSpeed } from './core/playback.js';
import { VIEWS } from './core/camera-rig.js';
import { SECTION_COLORS, FALLBACK_SECTION_COLOR } from './core/palette.js';
import { scrubText } from './core/hud-model.js';

const RUN_KEYS = new Set(['ArrowUp', ' ', 'Spacebar']);
const isTyping = (t) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'range');

/**
 * @param {HTMLElement} root the #controls element (markup in index.html)
 * @param {{ sections: Array, totalKm: number, on: { togglePlay, setSpeed, setView, seek, hold, resetView } }} cfg
 *   setSpeed gets a number (plan playback ×N) or 'tour' (variable speed tour)
 */
export function createControls(root, { sections, totalKm, on }) {
  const q = (s) => root.querySelector(s);
  const playBtn = q('[data-ctl="play"]');
  const scrub = q('[data-ctl="scrub"]');
  const speedBox = q('[data-ctl="speeds"]');
  const viewBox = q('[data-ctl="views"]');
  const jumpBox = q('[data-ctl="jumps"]');
  const runBtn = q('[data-ctl="run"]');
  const resetBtn = q('[data-ctl="reset-view"]');
  const speedCycle = q('[data-ctl="speed-cycle"]');
  const viewCycle = q('[data-ctl="view-cycle"]');
  const speedLabel = q('[data-ctl="speed-label"]');
  const viewLabel = q('[data-ctl="view-label"]');
  const moreBtn = q('[data-ctl="more"]');
  let speedNow = null;

  scrub.min = '0';
  scrub.max = String(totalKm);
  scrub.step = '0.005';
  q('[data-ctl="scrub-km"]').textContent = scrubText(0, totalKm); // the length of the course is the race's, not the page's

  const button = (text, attrs = {}) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    Object.assign(b.dataset, attrs);
    return b;
  };

  speedBox.replaceChildren(...SPEEDS.map((s) => button(`×${s}`, { speed: s })), button('導覽', { speed: 'tour' }));
  speedBox.lastChild.title = '變速導覽：一般路段快，特殊地點放慢';
  viewBox.replaceChildren(...Object.values(VIEWS).map((v) => button(v.label, { view: v.id })));
  jumpBox.replaceChildren(
    ...sections.map((s) => {
      const b = button(s.name, { km: s.fromKm });
      b.style.setProperty('--sec', SECTION_COLORS[s.id] ?? FALLBACK_SECTION_COLOR);
      b.title = `跳到 ${s.fromKm} 公里`;
      return b;
    })
  );

  playBtn.addEventListener('click', () => on.togglePlay());
  speedBox.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) on.setSpeed(b.dataset.speed === 'tour' ? 'tour' : Number(b.dataset.speed));
  });
  viewBox.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) on.setView(b.dataset.view);
  });
  jumpBox.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) on.seek(Number(b.dataset.km));
  });
  // Phones: one button for each, tapped round and round (the full rows are hidden there)
  speedCycle.addEventListener('click', () => on.setSpeed(nextSpeed(speedNow)));
  viewCycle.addEventListener('click', () => on.setView(null));
  scrub.addEventListener('input', () => on.seek(Number(scrub.value)));
  resetBtn.addEventListener('click', () => on.resetView());

  // Run mode: hold the button (touch or mouse) or ArrowUp / space.
  const release = () => on.hold(false);
  runBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    runBtn.setPointerCapture?.(e.pointerId);
    on.hold(true);
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) runBtn.addEventListener(ev, release);
  runBtn.addEventListener('contextmenu', (e) => e.preventDefault());

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
    if (RUN_KEYS.has(e.key)) {
      e.preventDefault(); // no page scroll, no button "click" from space, no range step from ArrowUp
      on.hold(true);
    } else if (e.key === 'p' || e.key === 'P') on.togglePlay();
    else if (e.key === 'v' || e.key === 'V') on.setView(null); // null = toggle
  });
  document.addEventListener('keyup', (e) => {
    if (RUN_KEYS.has(e.key)) {
      e.preventDefault();
      release();
    }
  });
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', release);

  const mark = (box, attr, value) => {
    for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset[attr] === String(value)));
  };

  return {
    /** The "更多" button (phones): it opens the scrubber and the section jumps as a sheet over the bar. */
    moreButton: moreBtn,
    /** @param {{ playing: boolean, holding: boolean, speed: number | 'tour', view: string, km: number, offsetActive: boolean }} s */
    sync(s) {
      playBtn.textContent = s.playing ? '暫停' : '播放';
      playBtn.setAttribute('aria-pressed', String(s.playing));
      runBtn.setAttribute('aria-pressed', String(s.holding));
      mark(speedBox, 'speed', s.speed);
      mark(viewBox, 'view', s.view);
      speedNow = s.speed;
      speedLabel.textContent = s.speed === 'tour' ? '導覽' : `×${s.speed}`;
      viewLabel.textContent = VIEWS[s.view]?.label ?? '';
      resetBtn.disabled = !s.offsetActive;
      scrub.value = String(s.km);
      q('[data-ctl="scrub-km"]').textContent = scrubText(s.km, totalKm);
    },
  };
}
