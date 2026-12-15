// The small pictures of the phone caption band, as inline SVG strings (no files to load, no emoji fonts). Pure data.
// Each is a 24 x 24 line drawing in the current text colour; the page puts it in a coloured round badge.

const svg = (body) =>
  `<svg class="cue-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const dot = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="0.7" fill="currentColor"/>`;

export const CUE_ICONS = {
  gel: svg('<path d="M8.6 3.5h6.8l-.9 3.1.9 2.2v10.1a2 2 0 0 1-2 2h-2.8a2 2 0 0 1-2-2V8.8l.9-2.2z"/><path d="M10.2 12.5h3.6M10.2 15.5h3.6"/>'),
  drink: svg('<path d="M12 3.5s6 6.3 6 10.5a6 6 0 0 1-12 0c0-4.2 6-10.5 6-10.5z"/>'),
  climb: svg('<path d="M3 19l7-9 4 4 7-9"/><path d="M15.5 5H21v5.5"/>'),
  down: svg('<path d="M3 5l7 9 4-4 7 9"/><path d="M15.5 19H21v-5.5"/>'),
  turn: svg('<path d="M8 20.5V9.5a4 4 0 0 1 8 0V17"/><path d="M12.3 13.6l3.7 3.8 3.7-3.8"/>'),
  flag: svg('<path d="M6 21V4"/><path d="M6 4.5h11l-2.6 4 2.6 4H6"/>'),
  decision: svg('<path d="M12 21v-8"/><path d="M12 13L6.5 7.5"/><path d="M12 13l5.5-5.5"/><path d="M6.5 11V7.5H10"/><path d="M14 7.5h3.5V11"/>'),
  clock: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.2l3.4 2"/>'),
  pin: svg('<path d="M12 21s6.5-5.9 6.5-11a6.5 6.5 0 0 0-13 0c0 5.1 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.2"/>'),
  cheer: svg('<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>'),
  warn: svg(`<path d="M12 3.8l9.3 16.2H2.7z"/><path d="M12 10v4.3"/>${dot(12, 17.2)}`),
  note: svg(`<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/>${dot(12, 7.8)}`),
};

/** The picture for a cue icon name; the plain "note" picture for a name we do not know. */
export const cueIcon = (name) => CUE_ICONS[name] ?? CUE_ICONS.note;
