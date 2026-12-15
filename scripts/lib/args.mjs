// Tiny command line helpers shared by the scripts: `--name value` options and `--name` flags.
export function createArgs(argv = process.argv.slice(2)) {
  const at = (name) => argv.indexOf(`--${name}`);
  return {
    get(name, fallback) {
      const i = at(name);
      return i >= 0 && i + 1 < argv.length && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
    },
    number(name, fallback) {
      const raw = this.get(name, undefined);
      if (raw === undefined) return fallback;
      const n = Number(raw);
      if (!Number.isFinite(n)) throw new Error(`--${name} needs a number, got "${raw}"`);
      return n;
    },
    flag: (name) => at(name) >= 0,
  };
}
