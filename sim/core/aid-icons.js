// The aid station icons as inline SVG (no images to load, no emoji fonts). Pure data: strings.
// Every icon is a 40 x 40 picture in a round badge, in the colours of the official route map legend.

const wrap = (ring, body) =>
  `<svg class="aid-ic" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.2" fill="#fff" stroke="${ring}" stroke-width="2.6"/>${body}</svg>`;

export const ICONS = {
  water: wrap('#1e9be0', '<path d="M20 6.5C20 6.5 10.5 17.6 10.5 24a9.5 9.5 0 0 0 19 0C29.5 17.6 20 6.5 20 6.5z" fill="#1e9be0"/><path d="M15.2 24.5a5 5 0 0 0 3.6 4.7" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'),
  sports: wrap('#1e9be0', '<rect x="15.5" y="7" width="9" height="5" rx="1.5" fill="#1b6e3d"/><rect x="12.5" y="11" width="15" height="22" rx="3.5" fill="#2e9e5b"/><rect x="12.5" y="18" width="15" height="8" fill="#fff"/><rect x="15" y="20" width="10" height="4" rx="1" fill="#2e9e5b"/>'),
  sponge: wrap('#f5b800', '<rect x="8" y="12" width="24" height="17" rx="7" fill="#ffc928"/><circle cx="15" cy="18" r="2.1" fill="#e69b00"/><circle cx="24" cy="16.5" r="1.7" fill="#e69b00"/><circle cx="21" cy="23.5" r="2.3" fill="#e69b00"/><circle cx="28" cy="23" r="1.6" fill="#e69b00"/><circle cx="14" cy="25" r="1.4" fill="#e69b00"/>'),
  food: wrap('#f5b800', '<path d="M10.5 11.5c.6 11 8 19.5 20.5 17.5-5.8-.2-12.3-5-14-17.5z" fill="#ffd23f" stroke="#b78103" stroke-width="1.5" stroke-linejoin="round"/><path d="M10.5 11.5l3.2-2.4 1.3 3.2z" fill="#6b4a00"/>'),
  salt: wrap('#7aa0b8', '<rect x="9" y="19" width="14" height="14" rx="2" fill="#f4f7f9" stroke="#78909c" stroke-width="1.6"/><rect x="18" y="9" width="13" height="13" rx="2" fill="#fff" stroke="#78909c" stroke-width="1.6"/><path d="M12 24h8M21.5 14h7" stroke="#b0bec5" stroke-width="1.4" stroke-linecap="round"/>'),
  gel: wrap('#e08a00', '<path d="M13 8h14v2.2l-1.4 1.2 1.4 1.2V13l-1.4 1.2 1.4 1.2V31a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 13 31V15.4l1.4-1.2L13 13v-.4l1.4-1.2L13 10.2z" fill="#ffb300" stroke="#b36b00" stroke-width="1.3" stroke-linejoin="round"/><rect x="15" y="17" width="10" height="9" rx="1.5" fill="#fff"/><text x="20" y="24" text-anchor="middle" font-size="6.6" font-weight="800" fill="#b36b00" font-family="Arial,Helvetica,sans-serif">GEL</text>'),
  toilet: wrap('#1f9d55', '<rect x="6.5" y="6.5" width="27" height="27" rx="5" fill="#1f9d55"/><circle cx="14" cy="12.5" r="2.4" fill="#fff"/><rect x="11.6" y="16" width="4.8" height="11" rx="1.4" fill="#fff"/><circle cx="26.2" cy="12.5" r="2.4" fill="#fff"/><path d="M26.2 16l4 10.5h-8z" fill="#fff"/><rect x="24.8" y="25.5" width="2.8" height="4.5" fill="#fff"/><path d="M20 8v24" stroke="#1f9d55" stroke-width="1.5"/>'),
  medical: wrap('#e53935', '<rect x="16.7" y="8" width="6.6" height="24" rx="1.4" fill="#e53935"/><rect x="8" y="16.7" width="24" height="6.6" rx="1.4" fill="#e53935"/>'),
};

/** Icon markup for an item kind; an empty string for a kind without an icon. */
export const iconFor = (kind) => ICONS[kind] ?? '';
