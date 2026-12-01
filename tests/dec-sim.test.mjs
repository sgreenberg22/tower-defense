// v1.70 · DEC-023/024: the balance sim speaks JSON, and tools/simrecord.mjs keeps a dated log in docs/sim/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { simResult } from '../tools/sim.mjs';
import { formatRow, appendRow, HEADER, RESULTS } from '../tools/simrecord.mjs';
import { VERSION } from '../src/data/balance.js';

const root = new URL('..', import.meta.url).pathname;

test('sim --json prints one parseable line with the waves, average and version', () => {
  const r = spawnSync(process.execPath, [join(root, 'tools/sim.mjs'), '2', 'meadow', '--max=4', '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines.length, 1, 'only the JSON line');
  const j = JSON.parse(lines[0]);
  assert.equal(j.tool, 'sim'); assert.equal(j.version, VERSION); assert.equal(j.map, 'meadow'); assert.equal(j.runs, 2);
  assert.equal(j.waves.length, 2); assert.ok(j.min <= j.avg && j.avg <= j.max);
  // without --json the text summary is unchanged
  const t = spawnSync(process.execPath, [join(root, 'tools/sim.mjs'), '1', 'meadow', '--max=3'], { encoding: 'utf8' });
  assert.match(t.stdout, /^map=meadow hero=false troops=true keep=0 start=1 runs=1 waves reached: \d+ \| avg [\d.]+ \| [\d.]+s\n$/);
});

test('simResult sorts, averages and rounds', () => {
  const r = simResult({ map: 'twin', waves: [40, 31, 35], seconds: 2.345 });
  assert.deepEqual(r.waves, [31, 35, 40]); assert.equal(r.avg, 35.3); assert.equal(r.min, 31); assert.equal(r.max, 40); assert.equal(r.seconds, 2.3);
  assert.deepEqual(simResult({ map: 'x', waves: [] }).waves, []);
});

test('simrecord: one dated row per entry, appended under a header, pipes escaped', () => {
  const res = simResult({ map: 'meadow', hero: true, waves: [45, 48, 53] });
  const row = formatRow(res, { id: 'DEC-024', date: new Date('2026-12-01T12:00:00Z'), args: ['6', 'meadow', '--hero'], note: 'baseline | no change' });
  assert.equal(row, `| 2026-12-01 | DEC-024 | ${VERSION} | \`6 meadow --hero\` | 3 | 45, 48, 53 | 48.7 | 45 | 53 | baseline \\| no change |\n`);
  assert.throws(() => formatRow(res, { id: 'TX-11' }), /DEC-001/);
  const file = join(mkdtempSync(join(tmpdir(), 'simrec-')), 'sub', 'RESULTS.md');
  appendRow(row, file); const text = appendRow(row.replace('DEC-024', 'DEC-025'), file);
  assert.ok(text.startsWith(HEADER)); assert.equal(text.split('\n').filter((l) => l.startsWith('| 2026')).length, 2);
  assert.equal(readFileSync(file, 'utf8'), text);
  assert.ok(existsSync(RESULTS), 'docs/sim/RESULTS.md is in the repo');
  assert.ok(readFileSync(RESULTS, 'utf8').startsWith(HEADER.split('\n')[0]));
});
