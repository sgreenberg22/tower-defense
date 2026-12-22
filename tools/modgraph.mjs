// The shell's module graph (v1.70, DEC-020): every file src/main.js reaches through static and dynamic imports.
// sw.js precaches this list so the game opens offline even if the first visit ended before the worker took control.
// Usage: node tools/modgraph.mjs          prints the list
//        node tools/modgraph.mjs --write  rewrites the SHELL list in sw.js (run it after adding a module)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, normalize } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const IMPORT_RE = /(?:^|[;\s})])(?:import|export)\s[^'"`;]*?\sfrom\s*['"]([^'"]+)['"]|(?:^|[;\s})])import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/gm;

// Relative paths (from the repo root) of every module reachable from `entry`, sorted.
export function moduleGraph(entry = 'src/main.js') {
  const seen = new Set(), todo = [normalize(entry)];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    if (f.startsWith('vendor/')) continue;   // vendored libraries are leaves
    const src = readFileSync(join(root, f), 'utf8');
    for (const m of src.matchAll(IMPORT_RE)) {
      const spec = m[1] || m[2] || m[3];
      if (!spec || !spec.startsWith('.')) continue;
      todo.push(normalize(relative(root, join(root, dirname(f), spec))));
    }
  }
  return [...seen].sort();
}

// The static files besides modules that the shell needs to open.
export const SHELL_STATIC = ['./', 'index.html', 'css/style.css', 'css/polish.css', 'css/theme.css', 'vendor/fonts/baloo-2-latin-wght-normal.woff2', 'vendor/fonts/baloo-2-latin-ext-wght-normal.woff2', 'vendor/fonts/grenze-gotisch-latin-wght-normal.woff2', 'vendor/fonts/grenze-gotisch-latin-ext-wght-normal.woff2', 'icons/manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon.svg'];
export const shellList = () => [...SHELL_STATIC, ...moduleGraph()];

// The list as sw.js holds it, between its SHELL markers.
export function swShell(src = readFileSync(join(root, 'sw.js'), 'utf8')) {
  const m = /\/\/ SHELL:start\n([\s\S]*?)\/\/ SHELL:end/.exec(src);
  if (!m) return null;
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const list = shellList();
  if (process.argv.includes('--write')) {
    const p = join(root, 'sw.js'), src = readFileSync(p, 'utf8');
    const lines = [];
    for (let i = 0; i < list.length; i += 4) lines.push('  ' + list.slice(i, i + 4).map((x) => `'${x}'`).join(', ') + ',');
    const out = src.replace(/\/\/ SHELL:start\n[\s\S]*?\/\/ SHELL:end/, `// SHELL:start\n${lines.join('\n')}\n// SHELL:end`);
    if (out === src && !swShell(src)) { console.error('sw.js has no SHELL markers'); process.exit(1); }
    writeFileSync(p, out);
    console.log(`sw.js: ${list.length} shell files`);
  } else console.log(list.join('\n'));
}
