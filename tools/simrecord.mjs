// Records a balance sim against a December entry (v1.70, DEC-024): runs tools/sim.mjs --json and appends one dated row
// to docs/sim/RESULTS.md, so every balance change keeps its evidence next to the code.
// Usage: node tools/simrecord.mjs DEC-0NN [sim args…] [--note "what changed"]
//   e.g. node tools/simrecord.mjs DEC-101 6 meadow --hero --note "Alchemist tower added"
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
export const RESULTS = join(root, 'docs/sim/RESULTS.md');
export const HEADER = '# Balance sim results\n\nOne row per recorded run of `tools/sim.mjs`, appended by `node tools/simrecord.mjs DEC-0NN [sim args] --note "…"`. Newest last. Do not edit rows by hand.\n\n| Date | Entry | Version | Args | Runs | Waves | Avg | Min | Max | Note |\n|---|---|---|---|---|---|---|---|---|---|\n';

const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
export function formatRow(result, { id, date = new Date(), args = [], note = '' }) {
  if (!/^DEC-\d{3}$/.test(id || '')) throw new Error('entry id must look like DEC-001');
  const day = date.toISOString().slice(0, 10);
  return `| ${day} | ${id} | ${cell(result.version)} | \`${cell(args.join(' ') || '(defaults)')}\` | ${result.runs} | ${cell(result.waves.join(', '))} | ${result.avg} | ${result.min} | ${result.max} | ${cell(note)} |\n`;
}
// Appends a row, creating the log with its header the first time. Returns the file's new text.
export function appendRow(row, file = RESULTS) {
  const before = existsSync(file) ? readFileSync(file, 'utf8') : HEADER;
  const text = (before.endsWith('\n') ? before : before + '\n') + row;
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, text);
  return text;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const argv = process.argv.slice(2);
  const id = argv.shift();
  const ni = argv.indexOf('--note');
  const note = ni >= 0 ? argv.splice(ni, 2)[1] || '' : '';
  const simArgs = argv.filter((a) => a !== '--json');
  const r = spawnSync(process.execPath, [join(root, 'tools/sim.mjs'), ...simArgs, '--json'], { encoding: 'utf8', maxBuffer: 1 << 24 });
  if (r.status) { console.error(r.stderr); process.exit(r.status); }
  const line = r.stdout.trim().split('\n').pop();
  const result = JSON.parse(line);
  const row = formatRow(result, { id, args: simArgs, note });
  appendRow(row);
  process.stdout.write(row);
}
