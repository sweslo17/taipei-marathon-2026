// Cutting text to a size, and measuring it. Pure: no DOM, so the limits can be tested.

/** Cut a long sentence at sentence or clause ends so that it fits max characters. */
export function abbreviate(text, max) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const pieces = clean.split(/(?<=[。；！？])/).filter(Boolean);
  let out = '';
  for (const piece of pieces) {
    if ((out + piece).length > max) break;
    out += piece;
  }
  if (!out) {
    const clauses = pieces[0].split(/(?<=[，、])/).filter(Boolean);
    for (const clause of clauses) {
      if ((out + clause).length > max) break;
      out += clause;
    }
  }
  if (!out) out = clean.slice(0, max - 1);
  return out.replace(/[，、；：\s]+$/, '').replace(/。$/, '');
}

/**
 * The width of a text in em, for bold UI type: a Chinese character or a full-width mark is 1 em, a digit or a letter a little
 * more than half of that. It is a safe estimate (a little wide), used to keep the phone captions inside two lines.
 */
export function emWidth(text) {
  let w = 0;
  for (const ch of text) {
    if (ch.codePointAt(0) >= 0x2e00) w += 1;
    else if (ch === ' ') w += 0.3;
    else if (/[0-9]/.test(ch)) w += 0.6;
    else if (/[A-Z]/.test(ch)) w += 0.7;
    else if (/[a-z]/.test(ch)) w += 0.6;
    else w += 0.45; // . : ~ % and the like
  }
  return w;
}
