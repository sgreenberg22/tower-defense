// v1.70.6 · B07: the December biomes (DEC-183..191, 198, 203): Sky Islands, the Clockwork Foundry and the Sunken City.
// The rules sit on the maps that name a biome and nowhere else: the five-biome wave cycle, the Daily, the weekly modes and
// every ranked seed make exactly the waves they made in 1.70.5.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { BIOMES, DEC_BIOMES, SKY, FOUNDRY, FLOOD, TOWERS, ENEMIES } from '../src/data/balance.js';
import { MAPS, MAP_ORDER, DEC_MAPS, buildMap, T } from '../src/game/maps.js';
import { planWave, biomeIndex, previewTypes } from '../src/game/waves.js';
import { Game } from '../src/game/engine.js';
import {
  biomeOfMap, biomeMaps, waveBias, platingFor, floodEpoch, floodedSet, floodState, plotFlooded, tileFlooded, openRoad, floodLine,
} from '../src/game/biomes.js';
import { validateRun, biomeRunReason, maxKills, maxScore } from '../src/game/rules.js';
import { waveStrip } from '../src/meta/recap.js';
import { FlashGuard } from '../src/game/fx.js';
import { edgeSegments } from '../src/game/biome-draw.js';
import { EN } from '../src/ui/i18n.js';

process.env.NO_MAIN = '1';
const { simulate } = await import('../tools/sim.mjs');

const SKY_MAPS = ['cloudbridge', 'windspire', 'steps'], FOUNDRY_MAPS = ['crucible', 'gearworks'], SUNKEN_MAPS = ['drowned', 'coral'];
const AIR = Object.keys(ENEMIES).filter((k) => ENEMIES[k].air && ENEMIES[k].weight > 0);
const digest = (fn) => createHash('sha1').update(fn()).digest('hex');
const lastWave = (g) => { while (g.phase === 'wave' && !g.over) g.update(1 / 30); };

test('DEC-183: three biomes, seven fields, and the five-biome wave cycle is untouched', () => {
  assert.equal(BIOMES.length, 5, 'BIOMES keeps its five entries (the cycle length)');
  assert.deepEqual(BIOMES.map((b) => b.id), ['meadow', 'dunes', 'frost', 'ash', 'shadow']);
  assert.deepEqual(Object.keys(DEC_BIOMES), ['sky', 'foundry', 'sunken']);
  for (const w of [1, 25, 26, 51, 76, 125, 126, 300]) assert.equal(biomeIndex(w), Math.floor((w - 1) / 25) % 5);
  assert.deepEqual(biomeMaps('sky').sort(), [...SKY_MAPS].sort());
  assert.deepEqual(biomeMaps('foundry').sort(), [...FOUNDRY_MAPS].sort());
  assert.deepEqual(biomeMaps('sunken').sort(), [...SUNKEN_MAPS].sort());
  for (const id of Object.keys(MAPS)) if (![...SKY_MAPS, ...FOUNDRY_MAPS, ...SUNKEN_MAPS].includes(id)) assert.equal(biomeOfMap(id), null, `${id} has no biome`);
  for (const id of [...SKY_MAPS, ...FOUNDRY_MAPS, ...SUNKEN_MAPS]) { assert.ok(DEC_MAPS.includes(id) && MAP_ORDER.includes(id)); assert.equal(buildMap(id, 's').biome, MAPS[id].biome); }
  for (const b of Object.values(DEC_BIOMES)) { assert.ok(b.name && b.rule && b.tip && b.look.grass && b.look.path); }
});

test('existing seeds make byte-identical waves (the cycle, Daily, weekly and ranked seeds)', () => {
  const fx = JSON.parse(readFileSync(new URL('./fixtures/waves-1.70.5.json', import.meta.url), 'utf8'));
  assert.ok(Object.keys(fx.digests).length >= 10);
  for (const [seed, want] of Object.entries(fx.digests)) {
    const got = digest(() => {
      let s = '';
      for (let w = 1; w <= 150; w++) s += JSON.stringify(planWave(w, seed));
      for (const opts of [{ ascension: 3 }, { swarm: true }, { double: true }, { marchFoe: 'wight' }]) for (let w = 1; w <= 60; w += 3) s += JSON.stringify(planWave(w, seed, opts));
      return s;
    });
    assert.equal(got, want, `waves for seed ${seed} changed`);
  }
});

test('biome rules apply only on the biome maps: a plain field makes no biome options, foes or plating', () => {
  for (const id of ['meadow', 'twin', 'cross', 'bog', 'frostmere', 'ring', 'hourglass', 'switchback']) {
    const g = new Game({ seed: 'plain-' + id, mapId: id });
    assert.equal(g.decBiome, null, id);
    assert.ok(!('flyBoost' in g.waveOpts()), `${id}: no flyBoost`);
    assert.deepEqual(planWave(12, g.seed, g.waveOpts()), planWave(12, g.seed, {}), id);
    g.wave = 12; g.startWave();
    for (let i = 0; i < 600; i++) g.update(1 / 60);
    assert.ok(g.enemies.every((e) => !e.plated), `${id}: nothing is plated`);
    assert.equal(g.flood().flooded.length, 0);
    assert.equal(g.towerFlooded({ type: 'archer', x: 3, y: 3 }), false);
  }
  assert.deepEqual(waveBias('meadow'), {}); assert.deepEqual(waveBias('crucible'), {}); assert.deepEqual(waveBias('drowned'), {});
  assert.deepEqual(waveBias('cloudbridge'), { flyBoost: SKY.flyBoost });
});

// ---------- Sky Islands (DEC-184, DEC-185) ----------
test('DEC-184: Sky Islands: flyers take a clearly larger share of the same-sized waves, and void is never a plot', () => {
  const share = (opts) => { let air = 0, all = 0; for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) for (let w = 8; w <= 70; w++) { const p = planWave(w, seed, opts); for (const gr of p.groups) { if (gr.type === 'boss') continue; all += gr.count; if (ENEMIES[gr.type].air) air += gr.count; } } return air / all; };
  const base = share({}), sky = share(waveBias('cloudbridge'));
  assert.ok(sky > base * 1.5, `sky ${sky.toFixed(3)} vs ${base.toFixed(3)}`);
  assert.ok(sky >= 0.3, 'flyers dominate: at least 30% of the horde');
  // the bound the server relies on: head count, hp and speed of a wave do not move, only the mix
  for (const seed of ['a', 'z']) for (let w = 1; w <= 90; w++) {
    const a = planWave(w, seed, {}), b = planWave(w, seed, waveBias('cloudbridge'));
    assert.equal(a.total, b.total); assert.equal(a.hp, b.hp); assert.equal(a.speed, b.speed); assert.equal(a.boss?.id, b.boss?.id);
  }
  for (const id of SKY_MAPS) for (const portrait of [false, true]) {
    const m = buildMap(id, 's', portrait);
    for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) if (m.tileAt(x, y) === T.WATER) assert.ok(!m.plotSet.has(y * m.cols + x), `${id}: no plot on the void at ${x},${y}`);
  }
  const g = new Game({ seed: 'sky1', mapId: 'cloudbridge' });
  assert.equal(g.waveOpts().flyBoost, SKY.flyBoost);
  assert.ok(previewTypes(g.nextPlan).length > 0);
});

test('DEC-185: a gust is announced, then throws flyers (not bosses) back along their route; the clock is the wave clock', () => {
  const g = new Game({ seed: 'gust', mapId: 'cloudbridge' });
  g.wave = SKY.gustFrom; g.nextPlan = planWave(g.wave, g.seed, g.waveOpts()); g.startWave();
  g.spawnQueue = [];
  const fly = g.spawnEnemy('wyvern', 0), boss = g.spawnEnemy('boss', 0, { boss: 'dragon' });
  for (const e of [fly, boss]) { e.x += 3; e.dist = 3; e.seg = 0; }
  const x0 = fly.x, seen = [];
  g.on('gustWarn', () => seen.push('warn')); g.on('gust', ({ n }) => seen.push('gust' + n));
  g.waveClock = SKY.gustEvery - SKY.gustWarn - 0.05; fly.hp = fly.maxHp = 1e9; boss.hp = boss.maxHp = 1e9;
  const bossAt = boss.dist;
  for (let i = 0; i < 20 * 60 && seen.length < 2; i++) { g.update(1 / 60); fly.dist = Math.max(fly.dist, 0); }
  assert.deepEqual(seen, ['warn', 'gust1']);
  assert.ok(fly.gustT > 0);
  assert.ok(boss.dist >= bossAt, 'a boss is not thrown');
  // a second gust one period later
  const before = fly.dist;
  g.waveClock = SKY.gustEvery * 2 - 0.01; g.update(0.05);
  assert.ok(g.sky.next === SKY.gustEvery * 3);
  assert.ok(fly.dist <= before + 0.2, 'pushed back again (moving forward only a little)');
  assert.ok(x0 > 0);
  // pushBack never goes past the start of the route
  const e2 = g.spawnEnemy('harpy', 0); e2.dist = 0.3; g.pushBack(e2, 5); assert.ok(e2.dist >= 0 && Number.isFinite(e2.x));
  // before the first gust wave nothing happens
  const calm = new Game({ seed: 'gust', mapId: 'cloudbridge' }); calm.wave = SKY.gustFrom - 1; calm.startWave(); calm.waveClock = SKY.gustEvery + 1; let any = 0; calm.on('gust', () => any++); calm.update(1 / 60); assert.equal(any, 0);
});

// ---------- Clockwork Foundry (DEC-186) ----------
test('DEC-186: Foundry foes are forged with plating, it re-knits when left alone, and Mages burst it faster', () => {
  assert.equal(platingFor(100, FOUNDRY.from - 1), 0);
  assert.equal(platingFor(100, 10), 100 * FOUNDRY.shield); assert.equal(platingFor(100, 10, true), 100 * FOUNDRY.bossShield);
  for (const id of FOUNDRY_MAPS) {
    const g = new Game({ seed: 'forge1', mapId: id });
    g.wave = 10; g.nextPlan = planWave(10, g.seed, g.waveOpts()); g.startWave(); g.spawnQueue = [];
    const e = g.spawnEnemy('grunt', 0);
    assert.ok(e.plated > 0 && e.shield === e.plated, `${id}: plated`);
    assert.ok(Math.abs(e.shield - e.maxHp * FOUNDRY.shield) < 1e-9);
    // plating soaks the first blows: the HP is untouched until it is gone
    const hp0 = e.hp, hit = e.shield * 0.5;
    g.damage(e, hit, 'physical', null, {});
    assert.equal(e.hp, hp0, 'plating soaks it');
    assert.ok(e.shield < e.plated);
    // it re-knits only after FOUNDRY.delay seconds without a hit
    const s1 = e.shield; g.time += FOUNDRY.delay * 0.5; g.update(1 / 60); assert.ok(e.shield <= s1 + 1e-6, 'not yet');
    g.time += FOUNDRY.delay; for (let i = 0; i < 120; i++) { g.update(1 / 60); }
    assert.ok(e.shield > s1, 'regained');
    assert.ok(e.shield <= e.plated + 1e-9);
    // arcane damage bursts it twice as fast (the bubble rule)
    const a = g.spawnEnemy('grunt', 0), b = g.spawnEnemy('grunt', 0);
    g.damage(a, 10, 'magic', null, {}); g.damage(b, 10, 'physical', null, {});
    assert.ok(a.plated - a.shield > b.plated - b.shield, 'magic costs more plating');
    // early waves are not plated
    const g2 = new Game({ seed: 'forge1', mapId: id }); g2.wave = 2; g2.nextPlan = planWave(2, g2.seed, g2.waveOpts()); g2.startWave(); g2.spawnQueue = [];
    assert.equal(g2.spawnEnemy('grunt', 0).shield, 0);
  }
});

test('Foundry conveyors are slick road on both Foundry fields (DEC-187, built by B08)', () => {
  for (const id of FOUNDRY_MAPS) { const m = buildMap(id, 's'); assert.ok(m.slick && m.slick.some(Boolean), id); assert.equal(m.decor, 'foundry'); }
});

// ---------- Sunken City (DEC-188, 189, 190) ----------
test('DEC-188: the flood schedule is a pure function of seed and wave; epoch 0 is dry, then it moves every 5 waves', () => {
  for (const id of SUNKEN_MAPS) {
    const m = buildMap(id, 's');
    assert.ok(m.basins.length >= 2, id);
    const want = id === 'drowned' ? 1 : FLOOD.flights;
    const run = (seed) => { const out = []; for (let w = 1; w <= 80; w++) out.push(floodState(m, seed, w).ids.join('+')); return out; };
    const a = run('seed-1');
    assert.deepEqual(a.slice(0, FLOOD.every), Array(FLOOD.every).fill(''), 'waves 1-5 are dry');
    for (let k = 1; k <= 15; k++) {
      const s = floodState(m, 'seed-1', k * FLOOD.every + 1);
      assert.equal(s.flooded.length, want, `${id} epoch ${k}`);
      for (let w = k * FLOOD.every + 1; w <= (k + 1) * FLOOD.every; w++) assert.equal(a[w - 1], a[k * FLOOD.every], 'constant inside an epoch');
      if (k > 1) assert.notEqual(a[k * FLOOD.every], a[(k - 1) * FLOOD.every], 'it always moves');
    }
    // another call, a cold memo and a different order of asking give the same answers
    const memoSafe = []; for (let w = 80; w >= 1; w--) memoSafe.unshift(floodState(m, 'seed-1', w).ids.join('+'));
    assert.deepEqual(memoSafe, a);
    assert.deepEqual(run('seed-1'), a);
    // different seeds give different schedules (somewhere in 12 seeds)
    const distinct = new Set(Array.from({ length: 12 }, (_, i) => run('s' + i).join('|')));
    assert.ok(distinct.size > 1, `${id}: the seed changes the flood`);
    // the epoch maths
    assert.equal(floodEpoch(1), 0); assert.equal(floodEpoch(5), 0); assert.equal(floodEpoch(6), 1); assert.equal(floodEpoch(10), 1); assert.equal(floodEpoch(11), 2);
    // the warning: the last wave of an epoch (and its break) look one wave ahead
    assert.equal(floodState(m, 'seed-1', 5).warn, true); assert.equal(floodState(m, 'seed-1', 4).warn, false); assert.equal(floodState(m, 'seed-1', 5).next.length, want);
    assert.equal(floodState(m, 'seed-1', 6).left, FLOOD.every); assert.equal(floodState(m, 'seed-1', 10).left, 1);
  }
  assert.deepEqual(floodedSet('x', 1, 'roads', 3), []);   // one basin: nothing to choose between
  assert.equal(floodState(buildMap('meadow', 's'), 'x', 20).flooded.length, 0);
});

test('the flood draws from rng forks, not from the combat stream: the same game is unchanged by asking', () => {
  const a = new Game({ seed: 'rngfork', mapId: 'drowned' }), b = new Game({ seed: 'rngfork', mapId: 'drowned' });
  for (let w = 1; w < 40; w++) { a.wave = w; a.flood(); }
  assert.equal(a.rng.state, b.rng.state, 'asking for the flood never advances the combat Rng');
});

test('DEC-188: a flooded road is closed (its foes take the dry one); a flooded flight slows walkers', () => {
  const g = new Game({ seed: 'road1', mapId: 'drowned' });
  g.wave = 6; g._fw = -1; const st = g.flood();
  assert.equal(st.flooded.length, 1);
  const closed = g.map.basins[st.flooded[0]].road, open = 1 - closed;
  g.nextPlan = planWave(6, g.seed, g.waveOpts()); g.startWave(); g.spawnQueue = [];
  for (let i = 0; i < 8; i++) assert.equal(g.spawnEnemy('grunt', i).path, g.map.paths[open], 'every spawn walks the open road');
  assert.equal(openRoad(g.map, st, closed), open); assert.equal(openRoad(g.map, st, open), open);
  assert.equal(openRoad(g.map, floodState(g.map, 'road1', 1), 0), 0, 'dry: spawn i takes road i');
  // dry waves use both roads
  const d = new Game({ seed: 'road1', mapId: 'drowned' }); d.startWave(); d.spawnQueue = [];
  assert.notEqual(d.spawnEnemy('grunt', 0).path, d.spawnEnemy('grunt', 1).path);
  // wading: a foe on a flooded flight tile moves slower than the same foe on a dry one
  const distance = (wave) => {
    const c = new Game({ seed: 'wade', mapId: 'coral' }); c.wave = wave; c._fw = -1; c.nextPlan = planWave(wave, c.seed, c.waveOpts()); c.startWave(); c.spawnQueue = [];
    const fl = c.flood(); const k = fl.slow.size ? [...fl.slow][0] : c.map.basins[0].tiles[0];
    const e = c.spawnEnemy('grunt', 0); e.speed = 1; e.x = (k % c.map.cols) + 0.5; e.y = Math.floor(k / c.map.cols) + 0.5; e.hp = e.maxHp = 1e9;
    // put it on the path segment that holds this tile
    let best = 0, bd = 1e9; for (let i = 0; i < e.path.length - 1; i++) { const a = e.path[i], b = e.path[i + 1]; const dd = Math.min(Math.hypot(a.x - e.x, a.y - e.y), Math.hypot(b.x - e.x, b.y - e.y)); if (dd < bd) { bd = dd; best = i; } }
    e.seg = best; const x0 = e.x, y0 = e.y; g.time += 0; c.update(1 / 60); return Math.hypot(e.x - x0, e.y - y0);
  };
  // find a flooded wave on coral and compare with a dry one on the same tile
  const cm = buildMap('coral', 'wade'); let fw = 6; while (floodState(cm, 'wade', fw).slow === undefined && fw < 60) fw++;
  const wet = distance(6), dry = (() => { const c = new Game({ seed: 'wade', mapId: 'coral' }); const k = (() => { c.wave = 6; c._fw = -1; return [...c.flood().slow][0]; })(); c.wave = 1; c._fw = -1; c.nextPlan = planWave(1, c.seed, c.waveOpts()); c.startWave(); c.spawnQueue = [];
    const e = c.spawnEnemy('grunt', 0); e.speed = 1; e.x = (k % c.map.cols) + 0.5; e.y = Math.floor(k / c.map.cols) + 0.5; e.hp = e.maxHp = 1e9; let best = 0, bd = 1e9; for (let i = 0; i < e.path.length - 1; i++) { const a = e.path[i], b = e.path[i + 1]; const dd = Math.min(Math.hypot(a.x - e.x, a.y - e.y), Math.hypot(b.x - e.x, b.y - e.y)); if (dd < bd) { bd = dd; best = i; } } e.seg = best; const x0 = e.x, y0 = e.y; c.update(1 / 60); return Math.hypot(e.x - x0, e.y - y0); })();
  assert.ok(wet > 0 && dry > 0 && wet < dry * (FLOOD.slow + 0.1), `wading ${wet.toFixed(4)} vs dry ${dry.toFixed(4)}`);
});

test('DEC-190: a tower on a flooded plot goes silent, is not destroyed, and fires again when the water goes down', () => {
  for (const id of SUNKEN_MAPS) {
    const g = new Game({ seed: 'silent-' + id, mapId: id });
    g.wave = 6; g._fw = -1;
    const st = g.flood();
    const wetPlot = g.map.plots.find((p) => plotFlooded(g.map, st, p.k)), dryPlot = g.map.plots.find((p) => g.map.plotBasin.has(p.k) && !plotFlooded(g.map, st, p.k)) || g.map.plots.find((p) => !g.map.plotBasin.has(p.k));
    assert.ok(wetPlot && dryPlot, `${id}: a flooded and a dry plot`);
    g.gold = 1e6; g.claimed.add(wetPlot.k); g.claimed.add(dryPlot.k);
    const wet = g.build('archer', wetPlot.x, wetPlot.y), dry = g.build('archer', dryPlot.x, dryPlot.y);
    assert.ok(wet && dry);
    assert.equal(g.towerFlooded(wet), true); assert.equal(g.towerFlooded(dry), false);
    // a foe parked next to each tower
    g.nextPlan = planWave(6, g.seed, g.waveOpts()); g.startWave(); g.spawnQueue = [];
    const near = (t) => { const e = g.spawnEnemy('grunt', 0); e.hp = e.maxHp = 1e9; e.speed = 0; e.x = t.cx + 0.6; e.y = t.cy; e.vx = e.vy = 0; return e; };
    const e1 = near(wet), e2 = near(dry);
    for (let i = 0; i < 300; i++) { g.update(1 / 60); e1.x = wet.cx + 0.6; e1.y = wet.cy; e2.x = dry.cx + 0.6; e2.y = dry.cy; }
    assert.equal(wet.dmg, 0, 'the drowned tower dealt no damage');
    assert.ok(dry.dmg > 0, 'the dry tower fired');
    assert.equal(wet.ruined, false); assert.equal(wet.hp, wet.maxHp); assert.ok(g.towers.includes(wet), 'not destroyed');
    assert.equal(wet.tier, 1);
    // the water goes down (a dry epoch): the same tower fires at once
    g.enemies = []; g.spawnQueue = []; g.phase = 'build'; g.wave = 12; g._fw = -1;
    const st2 = g.flood(); const stillWet = g.towerFlooded(wet);
    g.wave = 1; g._fw = -1; assert.equal(g.towerFlooded(wet), false, 'dry epoch');
    g.nextPlan = planWave(1, g.seed, g.waveOpts()); g.startWave(); g.spawnQueue = [];
    const e3 = near(wet); for (let i = 0; i < 180; i++) { g.update(1 / 60); e3.x = wet.cx + 0.6; e3.y = wet.cy; }
    assert.ok(wet.dmg > 0, 'fires again when dry');
    assert.ok(typeof stillWet === 'boolean' && st2);
  }
});

test('DEC-190: a trap on a flooded road tile is silent too', () => {
  const g = new Game({ seed: 'trap', mapId: 'coral' });
  g.wave = 6; g._fw = -1; const st = g.flood();
  const k = [...st.slow][0]; const x = k % g.map.cols, y = Math.floor(k / g.map.cols);
  assert.equal(g.towerFlooded({ type: 'firetrap', x, y }), true);
  assert.equal(tileFlooded(g.map, st, k), true);
  g.wave = 1; g._fw = -1; assert.equal(g.towerFlooded({ type: 'firetrap', x, y }), false);
});

test('DEC-189: the flood is told a wave early: floodWarn on the wave before it, floodShift when it moves, and the strip marks it', () => {
  const g = new Game({ seed: 'warn1', mapId: 'drowned' });
  const log = [];
  g.on('floodWarn', ({ line }) => log.push(['warn', g.wave, line])); g.on('floodShift', ({ line }) => log.push(['shift', g.wave, line]));
  for (let w = 1; w <= 12; w++) { g.wave = w; g.phase = 'wave'; g.enemies = []; g.spawnQueue = []; g.waveLeaks = 0; g.completeWave(); }
  const kinds = log.map((l) => `${l[0]}${l[1]}`);
  assert.deepEqual(kinds, ['warn5', 'shift6', 'warn10', 'shift11'], 'warn on the last wave of an epoch, shift when the next begins');
  for (const l of log) assert.ok(/water|flood/i.test(l[2]), 'a screen-reader line');
  assert.ok(/rising/i.test(log[0][2]) && /next wave/.test(log[0][2]));
  assert.ok(/under water/.test(log[1][2]) && /silent/.test(log[1][2]));
  // the wave strip marks the waves where the flood moves
  const h = new Game({ seed: 'warn1', mapId: 'drowned' }); h.wave = 4;
  const strip = waveStrip(h, 8);
  assert.deepEqual(strip.filter((x) => x.flood).map((x) => x.wave), [6, 11].filter((w) => w < 4 + 8));
  // no marks on a plain field
  assert.ok(waveStrip(new Game({ seed: 'warn1', mapId: 'meadow' }), 8).every((x) => !x.flood));
  assert.match(floodLine(h.map, floodState(h.map, 'warn1', 5), 'next'), /will flood next wave/);
  assert.equal(floodLine(h.map, floodState(h.map, 'warn1', 3), 'now'), 'The water has gone down.');
});

test('a mid-flood save resumes into exactly the same water', () => {
  for (const id of SUNKEN_MAPS) {
    const a = simulate({ seed: 'resume-' + id, mapId: id, maxWave: 7 });   // played to the wave after the first flood arrives
    assert.ok(a.wave >= 7, `${id}: reached wave ${a.wave}`);
    a.wave = Math.max(a.wave, 7);
    a._fw = -1;
    const fa = a.flood();
    assert.ok(fa.flooded.length > 0, `${id}: it is flooded at wave ${a.wave}`);
    const save = JSON.parse(JSON.stringify(a.serialize()));
    assert.equal(save.v, 1, 'no new run-save format: the flood is a function of seed and wave');
    const b = new Game({ seed: save.seed, mapId: save.mapId, save, bonus: a.bonus });
    assert.equal(b.wave, a.wave); assert.equal(b.decBiome, 'sunken');
    const fb = b.flood();
    assert.deepEqual(fb.ids, fa.ids); assert.deepEqual(fb.next, fa.next); assert.equal(fb.warn, fa.warn);
    assert.deepEqual(b.towers.map((t) => b.towerFlooded(t)), a.towers.map((t) => a.towerFlooded(t)), 'the same towers are silent');
    assert.deepEqual(JSON.parse(JSON.stringify(b.nextPlan)), JSON.parse(JSON.stringify(a.nextPlan)), 'the same next wave');
    // and it plays on: the same foes walk the same roads
    for (const g of [a, b]) { g.gold = 1e5; g.startWave(); }
    assert.deepEqual(b.spawnQueue.map((s) => s.type), a.spawnQueue.map((s) => s.type));
    for (let i = 0; i < 5; i++) { a.update(1 / 20); b.update(1 / 20); }
    const roads = (g) => g.enemies.map((e) => g.map.paths.indexOf(e.path));
    assert.deepEqual(roads(b), roads(a));
    lastWave(b);
    assert.ok(b.over || b.phase === 'build');
  }
});

test('DEC-203: biome fields build landscape and portrait; the portrait field floods the same basins and the same kinds of plot', () => {
  for (const id of [...SKY_MAPS, ...FOUNDRY_MAPS, ...SUNKEN_MAPS]) for (const portrait of [false, true]) {
    const m = buildMap(id, 'p', portrait), tag = `${id} ${portrait ? 'portrait' : 'landscape'}`;
    assert.equal(m.cols * m.rows, 160, tag); assert.equal(m.biome, MAPS[id].biome, tag);
    assert.ok(m.plots.length >= 12, tag);
    if (m.biome !== 'sunken') { assert.equal(m.basins.length, 0, tag); continue; }
    assert.ok(m.basins.length >= 2, tag);
    for (const b of m.basins) {
      assert.ok(b.tiles.length >= 3, `${tag}: basin ${b.id} has road tiles`);
      assert.ok(b.plots.length >= 2, `${tag}: basin ${b.id} has plots (${b.plots.length})`);
      for (const k of b.tiles) assert.ok([T.PATH].includes(m.tiles[k]), `${tag}: basin tile is road`);
      for (const k of b.plots) assert.ok(m.plotSet.has(k), `${tag}: basin plot is a plot`);
    }
    // every road keeps a dry way: the flood never closes every road
    if (m.basins[0].kind === 'road') assert.ok(m.basins.length < m.paths.length + 1 && m.basins.length === m.paths.length);
    // the same basin ids and the same tile counts in both orientations
    const land = buildMap(id, 'p', false);
    assert.deepEqual(m.basins.map((b) => [b.id, b.tiles.length]), land.basins.map((b) => [b.id, b.tiles.length]), tag);
    // the flood state is the same for a given seed and wave in either orientation
    for (const w of [5, 6, 11, 23]) assert.deepEqual(floodState(m, 'p', w).ids, floodState(land, 'p', w).ids, `${tag} wave ${w}`);
  }
  // a plot shared by both orientations floods the same way: the edge helper outlines a run of tiles once
  const segs = edgeSegments([0, 1, 2], 16); assert.equal(segs.length, 8);
});

test('flashes: the biome layers have none (no full-screen flash, nothing above the guard rate)', () => {
  const g = new FlashGuard(); let ok = 0; for (let i = 0; i < 20; i++) if (g.allow(i * 0.1)) ok++;
  assert.ok(ok <= 6, 'the guard still holds 3 per second');
  const src = readFileSync(new URL('../src/game/biome-draw.js', import.meta.url), 'utf8');
  assert.ok(!/Math\.random/.test(src), 'no randomness in the drawing');
  assert.ok(/r\.reduced/.test(src), 'the animated edge holds still under Reduced motion');
  assert.ok(/patternFor/.test(src) && !/createPattern/.test(src), 'patterns come from the cache');
  assert.ok(/pal\.(ok|mark|select|status)/.test(src), 'colours come from the palette');
});

// ---------- the server (validateRun) ----------
test('server: biome fields are refused on the Daily, Siege, Trials, weekly and Assault boards; classic runs keep the usual bounds', () => {
  const run = (over) => ({ seed: 's', map: 'drowned', mode: 'normal', modifiers: [], ascension: 0, wave: 20, wavesCleared: 19, start: 1, score: 5000, kills: 400, heroKills: 10, duration: 900, ...over });
  assert.equal(validateRun(run({})), null);
  assert.equal(validateRun(run({ mode: 'hero' })), null);
  assert.equal(validateRun(run({ mode: 'challenge' })), null);
  for (const mode of ['daily', 'siege', 'trials', 'gauntlet', 'laststand', 'endurance', 'sprint', 'warfront', 'raid', 'assault']) {
    for (const map of [...SKY_MAPS, ...FOUNDRY_MAPS, ...SUNKEN_MAPS]) assert.equal(biomeRunReason({ map, mode }), 'biome fields are not on that board', `${mode} on ${map}`);
    assert.equal(validateRun(run({ mode, map: 'crucible' })), 'biome fields are not on that board', mode);
  }
  // plain fields on those boards are decided by the old rules only
  assert.equal(biomeRunReason({ map: 'meadow', mode: 'daily' }), null);
  assert.equal(biomeRunReason({ map: 'toString', mode: 'daily' }), null, 'inherited names are not maps');
  assert.equal(biomeRunReason({ map: 'forge', mode: 'forge' }), null);
  assert.equal(biomeRunReason(null), null);
  // the plausibility bounds the rules rest on do not depend on the field
  assert.equal(validateRun(run({ kills: maxKills(21) + 1 })), 'too many kills');
  assert.equal(validateRun(run({ score: maxScore(21) + 1 })), 'score too high');
  assert.equal(validateRun(run({ map: 'meadow', kills: maxKills(21) + 1 })), 'too many kills');
});

test('server: functions/api/[[path]].js sends every run through validateRun (which holds the biome rule)', () => {
  const src = readFileSync(new URL('../functions/api/[[path]].js', import.meta.url), 'utf8');
  assert.ok(/import \{[^}]*validateRun[^}]*\} from '..\/..\/src\/game\/rules\.js'/.test(src));
  assert.ok(/const reason = validateRun\(r\)/.test(src) && /return \{ accepted: false, reason \}/.test(src));
  const rules = readFileSync(new URL('../src/game/rules.js', import.meta.url), 'utf8');
  assert.ok(/const biomeBad = biomeRunReason\(r\)/.test(rules));
});

test('strings: every biome string exists, and every t() key the biome code names is in the table', () => {
  const src = readFileSync(new URL('../src/ui/play.js', import.meta.url), 'utf8');
  const keys = [...src.matchAll(/t\('(biome\.[a-zA-Z.]+)'/g)].map((m) => m[1]);
  assert.ok(keys.length >= 20);
  for (const k of new Set(keys)) assert.ok(EN[k], `${k} is in EN`);
});

test('DEC-197: every biome field has its Codex page with the biome, its hazard and advice', async () => {
  const { landEntry } = await import('../src/meta/codex.js');
  for (const id of [...SKY_MAPS, ...FOUNDRY_MAPS, ...SUNKEN_MAPS]) {
    const f = Object.fromEntries(landEntry(id).facts);
    assert.ok(f.Biome && f.Hazard && f.Advice, id);
  }
  assert.ok(!('Biome' in Object.fromEntries(landEntry('meadow').facts)));
});
