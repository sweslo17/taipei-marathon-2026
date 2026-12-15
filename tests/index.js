// Entry for `node --test tests/`: Node 25 resolves the directory to this file.
// Imports every *.test.js so new test files run without edits here.
import { readdirSync } from 'node:fs';

const dir = new URL('./', import.meta.url);
for (const f of readdirSync(dir).filter((n) => n.endsWith('.test.js')).sort()) {
  await import(new URL(f, dir));
}
