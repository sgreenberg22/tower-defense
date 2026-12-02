// v1.70.3 · B08: the Forge's seeded generator (DEC-225..229), share codes (DEC-227), the ?map= link (DEC-230), challenge
// links (DEC-231) and the server rule that keeps forged fields off the ranked boards (DEC-234).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { forgeField, forgeDef, forgeCheck, forgeNumber, forgeCode, rollCode, prettyCode, generatedRunReason, FORGE, DIFF_NAMES, _forge } from '../src/game/mapgen.js';
import { buildMap, buildMapFrom, chokepoints, isGeneratedMap, MAPS, T, COLS, ROWS } from '../src/game/maps.js';
import { shortCode, parseShortCode, seedCode, hashStr } from '../src/core/rng.js';
import { validateRun } from '../src/game/rules.js';
import { isLocalMode, ALL_MODES } from '../src/game/modes.js';
import { runSlot } from '../src/meta/profile.js';
import { makeD1, call } from './helpers/d1.mjs';
import { onRequest } from '../functions/api/[[path]].js';

process.env.NO_MAIN = '1';
const { simulate, sweepCode } = await import('../tools/sim.mjs');

const digest = (m) => hashStr(JSON.stringify([[...m.tiles], m.paths, m.plots.map((p) => p.k), m.startPlots, m.mud ? [...m.mud] : 0, m.slick ? [...m.slick] : 0, m.look, m.decor]));
const codeOf = (i) => shortCode(Math.imul(i + 7, 2246822519) >>> 0);

test('1,000 seeds: every forged field is valid: keep reachable, ≥ 12 plots, a chokepoint, roads in band (DEC-226)', () => {
  const styles = {}, kinds = {};
  let fallbacks = 0;
  for (let i = 0; i < 1000; i++) {
    const code = codeOf(i), f = forgeField(code);
    styles[f.style] = (styles[f.style] || 0) + 1;
    if (f.attempt < 0) fallbacks++;
    const res = forgeCheck(f.def, code);   // the accepted draft passes the checks again, from scratch
    assert.ok(res.ok, `${code}: ${res.reasons.join(', ')}`);
    const m = buildMap('forge', code);
    assert.ok(m.plots.length >= 10, `${code}: ${m.plots.length} plots`);
    assert.ok(m.plots.length >= FORGE.minPlots && m.plots.length <= FORGE.maxPlots, code);
    const ch = chokepoints(m);
    assert.ok(ch.length >= 1, `${code}: a chokepoint`);
    for (const c of ch) kinds[c.kind] = (kinds[c.kind] || 0) + 1;
    for (const p of m.paths) {
      const end = p[p.length - 1]; assert.equal(end.x, m.castle.x); assert.equal(end.y, m.castle.y);
      const len = m.pathLen[m.paths.indexOf(p)].at(-1);
      assert.ok(len >= (m.paths.length > 1 ? FORGE.minLenMulti : FORGE.minLen) && len <= FORGE.maxLen, `${code}: road length ${len}`);
      assert.ok(Math.hypot(p[0].x - m.castle.x, p[0].y - m.castle.y) >= FORGE.minFly, `${code}: flyers fly far enough`);
    }
    assert.ok(f.report.stars >= 1 && f.report.stars <= 5 && DIFF_NAMES.includes(f.report.difficulty));
  }
  assert.equal(fallbacks, 0, 'no code needs the fallback layouts');
  for (const s of FORGE.styles) assert.ok(styles[s] >= 80, `style ${s} turns up (${styles[s]})`);
  for (const k of ['merge', 'split', 'fold']) assert.ok(kinds[k] > 0, `chokepoint kind ${k} turns up`);
});

test('the fallback layouts pass the same checks, so a code can never come back empty', async () => {
  const { Rng } = await import('../src/core/rng.js');
  for (const [i, paths] of _forge.FALLBACK.entries()) {
    for (let seed = 1; seed <= 25; seed++) {
      const def = { name: 'x', paths, ..._forge.dress(new Rng(seed).fork('fallback'), paths, 'fallback') };
      const res = forgeCheck(def, 'fb' + i);
      assert.deepEqual(res.reasons.filter((r) => r !== 'too few hills'), [], `fallback ${i} seed ${seed}: ${res.reasons}`);
      assert.ok(res.map.plots.length >= FORGE.minPlots && chokepoints(res.map).length >= 1);
    }
  }
});

test('a share code round-trips to the identical field, in both orientations, even after the cache is cleared (DEC-227)', () => {
  for (let i = 0; i < 60; i++) {
    const code = codeOf(i * 13);
    assert.equal(code.length, 8); assert.equal(forgeCode(code), code); assert.equal(shortCode(parseShortCode(code)), code);
    const a = [digest(buildMap('forge', code)), digest(buildMap('forge', code, true))];
    _forge.clearCache();
    const b = [digest(buildMap('forge', code)), digest(buildMap('forge', code, true))];
    assert.deepEqual(a, b, code);
    // the same code typed sloppily (lower case, a space, O for 0, I/L for 1) is the same field
    const sloppy = prettyCode(code).toLowerCase().replace(/0/g, 'o').replace(/1/g, 'l');
    assert.equal(forgeNumber(sloppy), forgeNumber(code));
    assert.equal(digest(buildMap('forge', sloppy)), digest(buildMap('forge', code)), 'the field reads the code, not the text');
  }
  // codes are not all the same field
  assert.ok(new Set(Array.from({ length: 30 }, (_, i) => digest(buildMap('forge', codeOf(i))))).size >= 29);
  // a malformed code still gives a field (its text is hashed) and any seed text has a code
  assert.equal(parseShortCode('HELLO'), null); assert.ok(buildMap('forge', 'HELLO').plots.length >= 12);
  assert.equal(forgeCode('daily-2026-12-01'), seedCode('daily-2026-12-01'));
  // a rolled code is a valid code, and the roll uses the menu's randomness only
  let k = 0; const fake = () => [0.25, 0.75][k++ % 2];
  assert.equal(rollCode(fake), shortCode(Math.floor(0.25 * 4294967296))); assert.ok(parseShortCode(rollCode()) !== null);
});

test('the generator draws only from its seed: no clock, no Math.random, the same draft across a fresh fork', () => {
  const src = readFileSync(new URL('../src/game/mapgen.js', import.meta.url), 'utf8').replace(/\/\/[^\n]*/g, '');
  assert.ok(!/Math\.random\s*\(/.test(src.replace(/rand = Math\.random/, '')), 'only rollCode may default to Math.random');
  assert.ok(!/Date\.now|new Date|performance\.now|fetch\(/.test(src));
  const orig = Math.random; Math.random = () => { throw new Error('Math.random used'); };
  try { _forge.clearCache(); for (let i = 0; i < 20; i++) forgeField(codeOf(i)); } finally { Math.random = orig; }
});

test('the preview: difficulty score, chokepoint and facts are there and sensible (DEC-229)', () => {
  const stars = new Set();
  for (let i = 0; i < 200; i++) {
    const r = forgeField(codeOf(i)).report;
    stars.add(r.stars);
    assert.ok(r.top && r.top.plots >= 1); assert.ok(r.plots >= 12 && r.minLen >= 20 && r.routes >= 1 && r.routes <= 2);
  }
  assert.ok(stars.size >= 3, `the score spreads (${[...stars]})`);
  // a hard draft scores above a kind one: short fast roads vs a long folded road with hills
  const kind = forgeCheck({ paths: [[[0, 1], [10, 1], [10, 3], [2, 3], [2, 5], [10, 5], [10, 7], [15, 7]]], high: [[5, 2], [7, 4], [5, 6], [12, 6], [1, 2]], rocks: [], water: [], mud: [[3, 1], [4, 1]] }, 'k');
  const hard = forgeCheck({ paths: [[[0, 1], [6, 1], [6, 4], [15, 4]], [[0, 8], [6, 8], [6, 4], [15, 4]]], high: [], rocks: [], water: [], slick: [[1, 1], [2, 1], [3, 1], [1, 8], [2, 8], [3, 8]] }, 'h');
  assert.ok(kind.report && hard.report, 'both build and are scored');
  assert.ok(kind.ok, kind.reasons.join()); assert.ok(!hard.ok && hard.reasons.includes('road too short'), 'the hard one is refused');
  assert.ok(kind.report.raw < hard.report.raw, 'the kind field scores lower');
});

test('the 50-seed sim sweep uses fixed codes, and a forged field plays headless to wave 10 (DEC-233)', () => {
  assert.equal(sweepCode(0), shortCode(2654435761)); assert.notEqual(sweepCode(0), sweepCode(1));
  const g = simulate({ seed: sweepCode(3), mapId: 'forge', maxWave: 10, extra: { mode: 'forge' } });
  assert.ok(g.wave >= 10, `reached ${g.wave}`);
  assert.equal(g.map.name, `The Forge · ${sweepCode(3)}`);
  assert.equal(digest(g.map), digest(buildMap('forge', sweepCode(3))), 'the run plays the previewed field');
});

test('the forge mode: local (its own save slot), documented, unranked; forged maps never in another mode (DEC-234)', () => {
  assert.ok(isLocalMode('forge') && ALL_MODES.includes('forge')); assert.equal(runSlot('forge'), 'forge');
  assert.ok(isGeneratedMap('forge') && !isGeneratedMap('frontier') && !isGeneratedMap('meadow'));
  assert.equal(generatedRunReason({ map: 'forge', mode: 'forge' }), null);
  for (const mode of ['normal', 'daily', 'challenge', 'frontier', 'march', 'gauntlet', 'warfront', 'sprint', 'endurance', 'laststand', 'hero', 'bossrush']) assert.equal(generatedRunReason({ map: 'forge', mode }), 'forged maps are unranked', mode);
  assert.equal(generatedRunReason({ map: 'meadow', mode: 'forge' }), 'bad map');
  assert.equal(generatedRunReason({ map: 'meadow', mode: 'normal' }), null);
  const run = { mode: 'forge', map: 'forge', seed: 'K3M9XQ2A', wave: 20, wavesCleared: 19, score: 3000, kills: 500, heroKills: 20, duration: 1200, start: 1, modifiers: [], ascension: 0 };
  assert.equal(validateRun(run), null);
});

test('server: a forged-map run is refused on every ranked path and accepted as an unranked Realm run (DEC-234)', async () => {
  const env = { DB: makeD1() };
  const a = (await call(onRequest, env, 'POST', 'register', { body: { name: 'Forge Fern' }, ip: '7.7.7.7' })).data;
  const post = async (o) => { env.DB.raw.exec('DELETE FROM rate'); return call(onRequest, env, 'POST', 'runs', { token: a.token, body: { v: '1', modifiers: [], ascension: 0, start: 1, heroKills: 10, bossDmg: 0, wave: 20, wavesCleared: 19, score: 3000, kills: 500, duration: 1200, ...o } }); };
  for (const mode of ['normal', 'challenge', 'frontier', 'gauntlet']) {
    const r = await post({ mode, map: 'forge', seed: 'K3M9XQ2A' });
    assert.equal(r.data.accepted, false, mode); assert.equal(r.data.reason, 'forged maps are unranked', mode);
  }
  let r = await post({ mode: 'forge', map: 'meadow', seed: 'K3M9XQ2A' });
  assert.equal(r.data.accepted, false); assert.equal(r.data.reason, 'bad map');
  r = await post({ mode: 'forge', map: 'forge', seed: 'K3M9XQ2A' });
  assert.equal(r.data.accepted, true, r.data.reason);
  assert.equal(r.data.ranks?.wave, undefined, 'no wave rank');
  assert.equal(r.data.realm.added.kills, 500, 'it feeds the Realm');
  const lb = async (board) => (await call(onRequest, env, 'GET', `leaderboard?board=${board}&scope=global&period=all`, { token: a.token })).data;
  for (const b of ['wave', 'score', 'hero']) assert.equal((await lb(b)).rows.length, 0, `${b} board untouched`);
  const runs = env.DB.raw.prepare("SELECT COUNT(*) AS n FROM runs WHERE map = 'forge'").get().n;
  assert.equal(runs, 1, 'only the accepted run is stored');
});

test('the Forge UI module: codes typed loosely, the share link, and the string table (DEC-228, DEC-230)', async () => {
  const src = readFileSync(new URL('../src/ui/forge.js', import.meta.url), 'utf8');
  const { EN } = await import('../src/ui/i18n.js');
  for (const k of [...src.matchAll(/\bt\('([\w.]+)'/g)].map((m) => m[1]).filter((k) => !k.endsWith('.'))) assert.ok(EN[k], `string ${k}`);
  for (const s of [...FORGE.styles, 'fallback']) assert.ok(EN['forge.style.' + s], s);
  for (const k of ['merge', 'split', 'cross', 'neck', 'fold']) assert.ok(EN['choke.' + k], k);
  // everything on the screen is a button or the labelled code field (touch and keyboard)
  assert.match(src, /'aria-label': t\('forge\.code'\)/);
  assert.match(src, /e\.key === 'Enter'/); assert.match(src, /e\.key === 'r' \|\| e\.key === 'R'/);
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /\[\?&\]map=/, 'main.js reads ?map=');
  assert.ok(MAPS.forge.desc.includes('offline'));
  // the module's pure helpers (no DOM needed to import it)
  const { readCode, forgeLink } = await import('../src/ui/forge.js');
  const code = codeOf(5);
  assert.equal(readCode(prettyCode(code).toLowerCase()), code);
  assert.equal(readCode(code.slice(0, 7) + (code[7] === 'A' ? 'B' : 'A')), null, 'a typo is caught by the check character');
  assert.equal(forgeLink(code, { origin: 'https://x.test', pathname: '/' }), `https://x.test/?map=${code}`);
});
