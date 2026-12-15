// A small bundler for this project's ES modules. No npm packages.
// Each module becomes a function in a registry; import and export statements are rewritten into
// __require calls and exports assignments, so the result is a classic script that runs from file://.
//
// Supported syntax (all the project uses):
//   import x from './a.js';  import { a, b as c } from './a.js';  import * as ns from './a.js';
//   import './a.js';  import data from './x.json' with { type: 'json' };
//   export function f / export const x / export class C / export default <expression> / export { a, b as c }
// Not supported (throws): bare specifiers, import cycles, import.meta, dynamic import() (unless runtimeImport
// allows import(variable)), export ... from,
// export of destructured bindings.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const FROM_IMPORT = /^import\s+([\w$\s{},*]+?)\s+from\s+(['"])([^'"\n]+)\2(?:\s+with\s*\{[^}]*\})?[ \t]*;?/gm;
const BARE_IMPORT = /^import\s+(['"])([^'"\n]+)\1[ \t]*;?/gm;
const DECL_EXPORT = /^export\s+(async\s+function\*?|function\*?|class|const|let|var)\s+([\w$]+)/gm;
const DEFAULT_EXPORT = /^export\s+default\s+/gm;
const LIST_EXPORT = /^export\s*\{([^}]*)\}(?!\s*from\b)\s*;?/gm; // `export { a } from` is left in place so the leftover check rejects it

function parseClause(clauseText) {
  let clause = clauseText;
  let named = [];
  let ns = null;
  const braces = /\{([^}]*)\}/.exec(clause);
  if (braces) {
    named = braces[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const [imported, local] = s.split(/\s+as\s+/);
        return { imported, local: local ?? imported };
      });
    clause = clause.replace(braces[0], ' ');
  }
  const star = /\*\s+as\s+([\w$]+)/.exec(clause);
  if (star) {
    ns = star[1];
    clause = clause.replace(star[0], ' ');
  }
  const def = clause.replace(/,/g, ' ').trim() || null;
  return { def, ns, named };
}

/** Resolve a relative specifier against the importing file. */
function resolveSpecifier(spec, fromFile) {
  if (!spec.startsWith('./') && !spec.startsWith('../')) {
    throw new Error(`Unsupported import "${spec}" in ${fromFile}: only relative paths are allowed (no dependencies)`);
  }
  if (!/\.(m?js|json)$/.test(spec)) throw new Error(`Import "${spec}" in ${fromFile} needs a .js or .json extension`);
  return path.resolve(path.dirname(fromFile), spec);
}

/** JSON text -> a JS literal that is safe inside an inline <script>. */
function jsonLiteral(text, file) {
  let value;
  try {
    value = JSON.parse(text);
  } catch (e) {
    throw new Error(`Invalid JSON in ${file}: ${e.message}`);
  }
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(new RegExp('\\u2028', 'g'), '\\u2028')
    .replace(new RegExp('\\u2029', 'g'), '\\u2029');
}

/** Transform one JS module. `idOf` maps an absolute path to its registry id. Returns { code, deps: [absolute paths] }. */
function transformModule(source, file, idOf, { runtimeImport }) {
  if (/\bimport\.meta\b/.test(source)) throw new Error(`import.meta is not supported (${file})`);
  // import(x) with a variable (a CDN URL known only at run time) can stay as it is. A literal path
  // would need bundling, which is not supported.
  const dynamic = runtimeImport ? /\bimport\s*\(\s*['"`]/ : /\bimport\s*\(/;
  if (dynamic.test(source)) throw new Error(`Dynamic import() is not supported (${file})`);
  const deps = [];
  const exportsOut = [];
  let n = 0;

  let code = source.replace(FROM_IMPORT, (m, clauseText, q, spec) => {
    const abs = resolveSpecifier(spec, file);
    deps.push(abs);
    const { def, ns, named } = parseClause(clauseText);
    const tmp = `__imp${n++}`;
    const lines = [`const ${tmp} = __require(${JSON.stringify(idOf(abs))});`];
    if (def) lines.push(`const ${def} = ${tmp}.default;`);
    if (ns) lines.push(`const ${ns} = ${tmp};`);
    if (named.length) lines.push(`const { ${named.map((b) => (b.imported === b.local ? b.imported : `${b.imported}: ${b.local}`)).join(', ')} } = ${tmp};`);
    return lines.join(' ');
  });
  code = code.replace(BARE_IMPORT, (m, q, spec) => {
    const abs = resolveSpecifier(spec, file);
    deps.push(abs);
    return `__require(${JSON.stringify(idOf(abs))});`;
  });

  code = code.replace(DECL_EXPORT, (m, kw, name) => {
    exportsOut.push([name, name]);
    return `${kw} ${name}`;
  });
  code = code.replace(LIST_EXPORT, (m, list) => {
    for (const item of list.split(',').map((s) => s.trim()).filter(Boolean)) {
      const [local, exported] = item.split(/\s+as\s+/);
      exportsOut.push([exported ?? local, local]);
    }
    return '';
  });
  code = code.replace(DEFAULT_EXPORT, 'exports.default = ');

  const leftover = /^(import|export)\b/m.exec(code);
  if (leftover) {
    const line = code.slice(leftover.index).split('\n', 1)[0];
    throw new Error(`Unsupported ${leftover[1]} statement in ${file}: ${line}`);
  }
  const tail = exportsOut.map(([exp, local]) => `exports.${exp} = ${local};`).join('\n');
  return { code: `${code}\n${tail}`, deps };
}

/**
 * Bundle entryFile and everything it imports into one classic script (an IIFE).
 * @param {string} entryFile absolute path
 * @param {{ rootDir?: string, readFile?: (file: string) => string, runtimeImport?: boolean }} [opts]
 *   runtimeImport: leave `import(variable)` calls in the code (they load a URL at run time). Default false.
 */
export function bundle(entryFile, { rootDir = process.cwd(), readFile = (f) => readFileSync(f, 'utf8'), runtimeImport = false } = {}) {
  const order = [];
  const state = new Map(); // file -> 'visiting' | 'done'
  const defs = new Map();

  const idOf = (f) => path.relative(rootDir, f).split(path.sep).join('/');

  const visit = (file, via) => {
    if (state.get(file) === 'done') return;
    if (state.get(file) === 'visiting') throw new Error(`Import cycle through ${file} (imported from ${via})`);
    state.set(file, 'visiting');
    const text = readFile(file);
    if (file.endsWith('.json')) {
      defs.set(file, `exports.default = ${jsonLiteral(text, file)};`);
    } else {
      const { code, deps } = transformModule(text, file, idOf, { runtimeImport });
      defs.set(file, code);
      for (const d of deps) visit(d, file);
    }
    state.set(file, 'done');
    order.push(file);
  };
  visit(path.resolve(entryFile), '(entry)');

  const body = order
    .map((f) => `${JSON.stringify(idOf(f))}: function (exports, __require) {\n${defs.get(f)}\n}`)
    .join(',\n');

  return `(function () {
"use strict";
var __defs = {
${body}
};
var __cache = {};
function __require(id) {
  if (__cache[id]) return __cache[id];
  var exports = {};
  __cache[id] = exports;
  __defs[id](exports, __require);
  return exports;
}
__require(${JSON.stringify(idOf(path.resolve(entryFile)))});
})();`;
}
