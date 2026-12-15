// Time parsing and formatting. Pure functions.

const TIME_RE = /^(\d+):(\d{1,2})(?::(\d{1,2}))?$/;

/** "h:mm:ss" or "h:mm" -> seconds. Throws RangeError on invalid input. */
export function parseTime(text) {
  if (typeof text !== 'string') throw new RangeError(`Invalid time: ${text}`);
  const m = TIME_RE.exec(text.trim());
  if (!m) throw new RangeError(`Invalid time: ${text}`);
  const [h, mm, ss = 0] = [m[1], m[2], m[3]].map((x) => (x === undefined ? undefined : Number(x)));
  if (mm > 59 || ss > 59) throw new RangeError(`Invalid time: ${text}`);
  return h * 3600 + mm * 60 + ss;
}

function assertFinite(sec) {
  if (typeof sec !== 'number' || !Number.isFinite(sec)) throw new RangeError(`Invalid seconds: ${sec}`);
}

const pad = (n) => String(n).padStart(2, '0');

/** Seconds -> "h:mm:ss", rounded to the nearest second. */
export function formatTime(sec) {
  assertFinite(sec);
  const sign = sec < 0 ? '-' : '';
  const t = Math.round(Math.abs(sec));
  return `${sign}${Math.floor(t / 3600)}:${pad(Math.floor((t % 3600) / 60))}:${pad(t % 60)}`;
}

/** Seconds per km -> "m:ss", rounded to the nearest second. */
export function formatPace(secPerKm) {
  assertFinite(secPerKm);
  const t = Math.round(Math.abs(secPerKm));
  return `${secPerKm < 0 ? '-' : ''}${Math.floor(t / 60)}:${pad(t % 60)}`;
}

/** Start clock "HH:MM" plus elapsed seconds -> "HH:MM" (rounded down to the minute). */
export function formatClock(startClock, elapsedSec) {
  assertFinite(elapsedSec);
  const [h, m] = startClock.split(':').map(Number);
  const total = Math.floor((h * 3600 + m * 60 + elapsedSec) / 60);
  return `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`;
}
