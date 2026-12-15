// Playback state: where the runner is (as chip time), and whether it moves. Pure: the caller supplies dt.
import { kmAtTime, chipSecAtKm, advanceRaceSec } from './playback.js';
import { clamp } from './geo.js';

export function createPlayer(plan, { speed = 60 } = {}) {
  const endSec = plan.profile.at(-1).cumChipSec;
  const endKm = plan.profile.at(-1).km;
  const state = { raceSec: 0, playing: false, holding: false, speed };

  const checkSpeed = (s) => {
    if (typeof s !== 'number' || !Number.isFinite(s) || s <= 0) throw new RangeError(`Invalid speed: ${s}`);
    return s;
  };
  checkSpeed(speed);

  return {
    state,
    get km() {
      return kmAtTime(plan, state.raceSec);
    },
    get atEnd() {
      return state.raceSec >= endSec;
    },
    setSpeed(s) {
      state.speed = checkSpeed(s);
    },
    /** Start playing. At the finish line this restarts from the start. */
    play() {
      if (state.raceSec >= endSec) state.raceSec = 0;
      state.playing = true;
    },
    pause() {
      state.playing = false;
    },
    togglePlay() {
      if (state.playing) this.pause();
      else this.play();
    },
    /** Run mode: while held, the runner advances even when paused. */
    hold(on) {
      state.holding = Boolean(on);
    },
    seekKm(km) {
      state.raceSec = chipSecAtKm(plan, clamp(km, 0, endKm));
    },
    seekSec(sec) {
      state.raceSec = clamp(sec, 0, endSec);
    },
    /** Advance by dtSec of wall-clock time. Returns true when the runner moved. */
    tick(dtSec) {
      if (!(state.playing || state.holding) || !(dtSec > 0)) return false;
      const before = state.raceSec;
      state.raceSec = advanceRaceSec(plan, state.raceSec, dtSec, state.speed);
      if (state.raceSec >= endSec) state.playing = false;
      return state.raceSec !== before;
    },
  };
}
