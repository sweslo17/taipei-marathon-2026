// Heads-up display: writes a HUD view-model into the page. Browser only; no plan arithmetic here.
import { SECTION_COLORS, FALLBACK_SECTION_COLOR } from './core/palette.js';

export function createHud(root) {
  // A value can show in more than one place (the one-line values of a phone repeat the wide HUD's): every node with the name gets it.
  const all = (name) => [...root.querySelectorAll(`[data-hud="${name}"]`)];
  const names = ['km', 'road', 'section', 'chip', 'clock', 'pace', 'watch', 'grade', 'deck', 'aid', 'aidGel', 'aidItems', 'cheer', 'callout', 'headline', 'progress', 'notice', 'finish', 'finishChip', 'finishGun', 'finishClock', 'replay', 'roadShort'];
  const copies = Object.fromEntries(names.map((n) => [n, all(n)]));
  const nodes = Object.fromEntries(names.map((n) => [n, copies[n][0]]));
  const cache = new Map();
  const setText = (key, text) => {
    if (cache.get(key) === text) return;
    cache.set(key, text);
    for (const node of copies[key]) node.textContent = text;
  };

  return {
    /** @param {object} m buildHud() result; @param {Array} callouts active events */
    render(m, callouts) {
      setText('km', m.kmText);
      setText('road', m.road);
      setText('roadShort', m.roadShort);
      setText('section', m.sectionName);
      root.style.setProperty('--sec', SECTION_COLORS[m.sectionId] ?? FALLBACK_SECTION_COLOR);
      setText('chip', m.chipText);
      setText('clock', m.clockText);
      setText('pace', m.paceText);
      setText('watch', m.watchPaceText);
      setText('grade', m.gradeText);
      for (const node of copies.grade) node.dataset.slope = m.slope; // the phone row colours a climb and a descent
      setText('deck', m.deckText);
      nodes.deck.hidden = !m.deckText;
      setText('headline', m.headline);
      nodes.progress.style.width = `${(m.progress * 100).toFixed(2)}%`;

      if (m.nextAid) {
        setText('aid', `下一個水站 ${m.nextAid.km} 公里 · 還有 ${m.nextAid.distText} · 預計 ${m.nextAid.clockText}`);
        setText('aidGel', m.nextAid.text);
        setText('aidItems', m.nextAid.itemsText);
        nodes.aidGel.dataset.gel = m.nextAid.gel ? '1' : '0';
        nodes.aidGel.hidden = false;
      } else {
        setText('aid', '前方沒有水站，剩下的路直接跑到終點');
        setText('aidItems', '');
        nodes.aidGel.hidden = true;
      }

      const key = callouts.map((c) => `${c.kind}@${c.km}`).join('|');
      if (cache.get('callouts') !== key) {
        cache.set('callouts', key);
        nodes.callout.replaceChildren(
          ...callouts.map((c) => {
            const item = document.createElement('div');
            item.className = `callout-item kind-${c.kind}`;
            const title = document.createElement('b');
            title.textContent = c.title;
            item.append(title, ' ', c.text);
            return item;
          })
        );
        nodes.callout.hidden = callouts.length === 0;
      }
    },

    /** The "加油區" tag: text, or '' to hide it. */
    setCheer(text) {
      setText('cheer', text);
      nodes.cheer.hidden = !text;
    },

    /**
     * The finish banner (it takes the place of the aid and headline lines): a summary from finishSummary(), or null to hide it.
     * canReplay shows the "再放一次" button (the show has ended).
     */
    setFinish(summary, { canReplay = false } = {}) {
      root.classList.toggle('finished', Boolean(summary));
      nodes.finish.hidden = !summary;
      if (summary) {
        setText('finishChip', summary.chipText);
        setText('finishGun', summary.gunText);
        setText('finishClock', summary.clockText);
      }
      nodes.replay.hidden = !summary || !canReplay;
      root.classList.toggle('can-replay', Boolean(summary) && canReplay); // a phone shows the button in place of the link to the info page
    },

    /** Called when the viewer asks for the fireworks again. */
    onReplay(callback) {
      nodes.replay.addEventListener('click', callback);
    },

    setNotice(text) {
      setText('notice', text);
      nodes.notice.hidden = !text;
    },
  };
}
