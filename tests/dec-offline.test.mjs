// v1.70 · DEC-020/021/022: the game opens and plays with no network, and the simulation never calls the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { moduleGraph, shellList, swShell } from '../tools/modgraph.mjs';
import { simulate } from '../tools/sim.mjs';
import { Api } from '../src/net/api.js';
import { Game } from '../src/game/engine.js';
import { GAME } from '../src/data/balance.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('sw.js precaches every module the shell imports (static and dynamic), and every listed file exists', () => {
  const sw = swShell();
  assert.ok(sw, 'sw.js has its SHELL list');
  const want = shellList();
  const missing = want.filter((f) => !sw.includes(f)), extra = sw.filter((f) => !want.includes(f));
  assert.deepEqual(missing, [], 'run `node tools/modgraph.mjs --write` after adding a module');
  assert.deepEqual(extra, [], 'sw.js lists files the shell no longer uses');
  for (const f of sw) if (f !== './') assert.ok(existsSync(new URL('../' + f, import.meta.url)), f);
  const graph = moduleGraph();
  for (const f of ['src/main.js', 'src/core/migrate.js', 'src/ui/i18n.js', 'src/game/quality.js', 'src/game/engine.js', 'vendor/three.module.min.js']) assert.ok(graph.includes(f), f);
});

test('sw.js: network first with a cache fallback, API calls never cached, one bad file cannot empty the cache', () => {
  const sw = read('sw.js');
  assert.match(sw, /SHELL\.map\(\(u\) => c\.add\(u\)\.catch\(\(\) => \{\}\)\)/, 'files are cached one by one');
  assert.match(sw, /u\.pathname\.startsWith\('\/api\/'\)\) return;/);
  assert.match(sw, /e\.respondWith\(fetch\(r\)\.then\(/); assert.match(sw, /\.catch\(\(\) => caches\.match\(r/);
  assert.match(sw, /caches\.match\('index\.html'\)/, 'unknown pages fall back to the shell');
});

test('offline harness: a 30-wave run with fetch throwing finishes with no errors', () => {
  const realFetch = globalThis.fetch;
  let fetches = 0;
  globalThis.fetch = () => { fetches++; throw new TypeError('offline'); };
  try {
    const g = simulate({ seed: 'offline-30', mapId: 'meadow', keepLevel: 2, maxWave: 30 });
    assert.ok(g.wave > 30 || g.over, `the run went on (wave ${g.wave})`);
    assert.ok(g.wave >= 30, `reached wave 30 (got ${g.wave})`);
    assert.equal(fetches, 0, 'the run never reached for the network');
  } finally { globalThis.fetch = realFetch; }
});

test('Game.update never touches src/net/api.js: no per-frame network calls', () => {
  // statically: nothing the engine imports reaches the API module
  assert.ok(!moduleGraph('src/game/engine.js').includes('src/net/api.js'), 'the engine graph does not include the API');
  // and at run time: every Api method and fetch are spied on through a few waves
  const calls = [];
  const saved = {};
  for (const k of Object.getOwnPropertyNames(Api.prototype)) {
    const d = Object.getOwnPropertyDescriptor(Api.prototype, k);
    if (k === 'constructor' || typeof d.value !== 'function') continue;
    saved[k] = Api.prototype[k];
    Api.prototype[k] = function (...a) { calls.push(k); return saved[k].apply(this, a); };
  }
  const realFetch = globalThis.fetch;
  globalThis.fetch = (...a) => { calls.push('fetch'); return Promise.reject(new TypeError('offline')); };
  try {
    const g = new Game({ seed: 'no-net', mapId: 'meadow', bonus: { startGold: 400 } });
    while (g.boonOffer) g.chooseBoon(g.boonOffer[0]);
    for (let w = 0; w < 4 && !g.over; w++) {
      g.startWave();
      for (let i = 0; i < 60 * 90 && g.phase === 'wave' && !g.over; i++) g.update(GAME.step);
      while (g.boonOffer) g.chooseBoon(g.boonOffer[0]);
    }
    assert.ok(g.wave >= 4, 'waves were played');
    assert.deepEqual(calls, [], 'no API or fetch calls from the simulation');
  } finally {
    for (const [k, fn] of Object.entries(saved)) Api.prototype[k] = fn;
    globalThis.fetch = realFetch;
  }
});
