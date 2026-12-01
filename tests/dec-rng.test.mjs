// v1.70 · DEC-008..012: deterministic sub-streams, helpers, share codes, and no Math.random in the simulation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Rng, seedFor, shortCode, parseShortCode, seedCode, hashStr } from '../src/core/rng.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const draws = (r, n) => Array.from({ length: n }, () => r.next());

test('rng: the same seed and label give an identical 10k-draw sequence', () => {
  const a = new Rng('daily-2026-12-01').fork('mapgen'), b = new Rng('daily-2026-12-01').fork('mapgen');
  assert.deepEqual(draws(a, 10000), draws(b, 10000));
  const c = new Rng(seedFor('weekly', '2026-W49')), d = new Rng(seedFor('weekly', '2026-W49'));
  assert.deepEqual(draws(c, 10000), draws(d, 10000));
  // pinned: the generator itself must never change under a ranked seed
  const p = new Rng('pin');
  assert.deepEqual(draws(p, 3).map((x) => Math.round(x * 1e9)), draws(new Rng(hashStr('pin')), 3).map((x) => Math.round(x * 1e9)));
});

test('rng.fork: independent sub-streams that never disturb the parent', () => {
  const plain = new Rng('run-7'), forked = new Rng('run-7');
  assert.deepEqual(draws(forked, 50), draws(plain, 50));
  const f1 = forked.fork('factions'); draws(f1, 500); forked.fork('shop'); forked.fork('floods');
  assert.deepEqual(draws(forked, 1000), draws(plain, 1000), 'the parent continues as if no fork happened');
  const r = new Rng('run-7');
  const x = draws(r.fork('mapgen'), 20), y = draws(r.fork('factions'), 20), z = draws(r.fork('mapgen'), 20);
  assert.notDeepEqual(x, y, 'different labels, different streams');
  assert.deepEqual(x, z, 'same label at the same point, same stream');
  r.next();
  assert.notDeepEqual(draws(r.fork('mapgen'), 20), x, 'a fork follows where the parent is');
  assert.notDeepEqual(draws(new Rng('run-7').fork('mapgen'), 20), draws(new Rng('run-8').fork('mapgen'), 20));
});

test('rng helpers: int, weighted and shuffle', () => {
  const r = new Rng('helpers');
  const seen = new Set();
  for (let i = 0; i < 2000; i++) { const v = r.int(3, 7); assert.ok(Number.isInteger(v) && v >= 3 && v <= 7); seen.add(v); }
  assert.equal(seen.size, 5, 'both ends are reachable');
  // weighted: [item, weight] pairs, objects with weight, and the old weightFn form (unchanged)
  const counts = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < 6000; i++) counts[r.weighted([['a', 1], ['b', 2], ['c', 0]])]++;
  assert.equal(counts.c, 0, 'weight 0 never comes up'); assert.ok(counts.b > counts.a * 1.6 && counts.b < counts.a * 2.5, JSON.stringify(counts));
  const objs = [{ id: 'x', weight: 1 }, { id: 'y', weight: 3 }];
  assert.ok(objs.includes(r.weighted(objs)));
  assert.equal(r.weighted([['only', -5], ['real', 1]]), 'real', 'negative weights count as zero');
  assert.equal(new Rng('w').weighted([1, 2, 3], (n) => n), new Rng('w').weighted([1, 2, 3], (n) => n));
  assert.equal(r.weighted([]), undefined);
  const arr = Array.from({ length: 30 }, (_, i) => i), sh = new Rng('s').shuffle([...arr]);
  assert.deepEqual([...sh].sort((a, b) => a - b), arr); assert.notDeepEqual(sh, arr);
  assert.deepEqual(new Rng('s').shuffle([...arr]), sh, 'deterministic');
});

test('share codes: 8 Crockford base32 characters with a check character, forgiving to read', () => {
  for (const n of [0, 1, 31, 32, 123456789, 0x7fffffff, 0xffffffff]) {
    const c = shortCode(n);
    assert.match(c, /^[0-9A-HJKMNP-TV-Z]{8}$/, c); assert.equal(parseShortCode(c), n >>> 0);
  }
  const r = new Rng('codes');
  for (let i = 0; i < 2000; i++) { const n = Math.floor(r.next() * 0x100000000); assert.equal(parseShortCode(shortCode(n)), n); }
  const c = shortCode(987654321);
  assert.equal(parseShortCode(c.toLowerCase()), 987654321, 'any case');
  assert.equal(parseShortCode(c.slice(0, 4) + '-' + c.slice(4)), 987654321, 'dashes ignored');
  assert.equal(parseShortCode(' ' + c + ' '), 987654321);
  assert.equal(parseShortCode(shortCode(1).replace(/1/g, 'I')), 1, 'I reads as 1'); assert.equal(parseShortCode(shortCode(0).replace(/0/g, 'o')), 0, 'O reads as 0');
  // every single-character typo is caught by the check character
  let caught = 0, total = 0;
  for (let i = 0; i < 7; i++) for (const ch of '0123456789ABCDEFGHJKMNPQRSTVWXYZ') { if (ch === c[i]) continue; total++; if (parseShortCode(c.slice(0, i) + ch + c.slice(i + 1)) === null) caught++; }
  assert.equal(caught, total, `${caught}/${total} single-character typos caught`);
  for (const bad of ['', 'ABC', 'ABCDEFGHJ', 'UUUUUUUU', null, undefined, 42, 'ZZZZZZZZ']) assert.equal(parseShortCode(bad), null, String(bad));
  assert.equal(seedCode('daily-2026-12-01'), shortCode(hashStr('daily-2026-12-01'))); assert.equal(seedCode(77), shortCode(77));
});

// Presentation modules may use Math.random (sparks, shake, sounds): they never change what happens in a run.
const PRESENTATION = new Set(['audio.js', 'fx.js', 'fx3d.js', 'render.js', 'render3d.js', 'weather3d.js', 'castle-art.js', 'scenery.js', 'sprites.js', 'troop-sprites.js', 'units3d.js', 'models3d.js', 'champion-draw.js', 'hints-draw.js', 'draw-util.js']);
test('no Math.random in simulation code: engine, waves, modes and every other src/game rules module', () => {
  for (const f of ['engine.js', 'waves.js', 'modes.js']) assert.ok(!PRESENTATION.has(f));
  const files = readdirSync(new URL('../src/game/', import.meta.url)).filter((f) => f.endsWith('.js') && !PRESENTATION.has(f));
  assert.ok(files.includes('engine.js') && files.includes('waves.js') && files.includes('modes.js'));
  for (const f of files) {
    const src = read('src/game/' + f).replace(/\/\/.*$/gm, '');
    assert.ok(!/Math\.random\s*\(/.test(src), `src/game/${f} uses Math.random: draw from the run's Rng (src/core/rng.js) instead`);
  }
  // rng.js itself uses it only for brand-new seeds
  const rng = read('src/core/rng.js').replace(/\/\/.*$/gm, '');
  assert.equal((rng.match(/Math\.random/g) || []).length, 1); assert.match(rng, /export function randomSeed\(\) \{\n\s+return Math\.floor\(Math\.random\(\)/);
});
