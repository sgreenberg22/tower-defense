// v1.70.5 · B08: the December fields (DEC-207..224, DEC-238), the chokepoint metric (DEC-220), the old fields and seeds left
// untouched, and the profile's forged-code list (save v4 → v5).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAPS, MAP_ORDER, DEC_MAPS, SEA_MAPS, buildMap, chokepoints, isBuildable, T } from '../src/game/maps.js';
import { hashStr } from '../src/core/rng.js';
import { planWave } from '../src/game/waves.js';
import { dailySetup } from '../src/game/rules.js';
import { weeklySetup, gauntletMap, SIEGE } from '../src/game/modes.js';
import { WARFRONT_MAPS } from '../src/game/living.js';
import { PLOTS } from '../src/data/balance.js';
import { Game } from '../src/game/engine.js';
import { PROFILE_VERSION, migrateProfile } from '../src/core/migrate.js';
import { loadProfile, saveProfile, profileFrom, defaultProfile, recordRun, rememberForge, FORGED_MAX } from '../src/meta/profile.js';
import { mapNotes } from '../src/meta/recap.js';
import { landEntry } from '../src/meta/codex.js';

process.env.NO_MAIN = '1';
const { simulate } = await import('../tools/sim.mjs');

const fixture = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
function withStore(fn) {
  const store = new Map(), prev = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
  try { return fn(store); } finally { if (prev) globalThis.localStorage = prev; else delete globalThis.localStorage; }
}
// Every tile of every road, as integer tiles, in order.
const roadTiles = (m, p) => { const out = []; for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1], dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y); let x = Math.floor(a.x), y = Math.floor(a.y); if (!i) out.push([x, y]); while (x !== Math.floor(b.x) || y !== Math.floor(b.y)) { x += dx; y += dy; out.push([x, y]); } } return out; };

test('ten December fields: listed once, in the picker, in no seeded rotation', () => {
  assert.equal(DEC_MAPS.length, 10);
  assert.equal(new Set(DEC_MAPS).size, 10);
  for (const id of DEC_MAPS) {
    assert.ok(MAPS[id], id); assert.ok(MAP_ORDER.includes(id), `${id} is in the picker`);
    assert.ok(!SEA_MAPS.includes(id));
    assert.ok(MAPS[id].unlock?.wave > 0 && /^Reach wave \d+ on any map$/.test(MAPS[id].unlock.label), `${id} has an unlock rule (DEC-224)`);
    assert.ok(!WARFRONT_MAPS.includes(id) && !SIEGE.maps.includes(id), `${id} stays out of the weekly and daily pools`);
  }
  // unlocks are spread out, in MAP_ORDER's order
  const waves = DEC_MAPS.map((id) => MAPS[id].unlock.wave);
  assert.deepEqual(waves, [...waves].sort((a, b) => a - b));
  assert.equal(new Set(waves).size, waves.length);
  // the Forge is a map id (so names and the Codex find it) but never a picker card
  assert.ok(MAPS.forge && MAPS.forge.generated && !MAP_ORDER.includes('forge'));
  for (let s = 1; s <= 12; s++) for (const d of ['2026-12-01', '2027-01-15', '2027-03-02']) assert.ok(!DEC_MAPS.includes(gauntletMap(s)) && !DEC_MAPS.includes(dailySetup(d).map));
});

test('each December field builds landscape and portrait: keep reachable, roads clean, plots in range, a chokepoint (DEC-221)', () => {
  for (const id of DEC_MAPS) {
    for (const portrait of [false, true]) {
      const m = buildMap(id, 's', portrait), tag = `${id} ${portrait ? 'portrait' : 'landscape'}`;
      assert.equal(m.cols * m.rows, 160, tag);
      assert.ok(m.plots.length >= 12 && m.plots.length <= PLOTS.max, `${tag}: ${m.plots.length} plots`);
      assert.equal(m.startPlots.length, PLOTS.open, tag);
      for (const p of m.plots) assert.ok(isBuildable(m, p.x, p.y) && [T.GRASS, T.HIGH].includes(m.tileAt(p.x, p.y)), `${tag}: plot on dry ground`);
      for (const p of m.paths) {
        const end = p[p.length - 1]; assert.equal(end.x, m.castle.x, tag); assert.equal(end.y, m.castle.y, tag);
        const tiles = roadTiles(m, p);
        for (const [x, y] of tiles) assert.ok([T.PATH, T.CASTLE].includes(m.tileAt(x, y)), `${tag}: road tile ${x},${y} is road`);
        const s = tiles[0]; assert.ok(s[0] === 0 || s[1] === 0 || s[0] === m.cols - 1 || s[1] === m.rows - 1 || id === 'windspire', `${tag}: spawns on an edge (the Windspire's is its spire)`);
        // a road never runs into itself
        const seen = new Set(); for (const [x, y] of tiles) { const k = y * m.cols + x; assert.ok(!seen.has(k), `${tag}: road crosses itself at ${x},${y}`); seen.add(k); }
      }
      // the keep is reachable over road from every spawn
      for (const sp of m.spawns) {
        const q = [[Math.floor(sp.x), Math.floor(sp.y)]], seen = new Set([q[0][1] * m.cols + q[0][0]]); let ok = false;
        while (q.length) { const [x, y] = q.pop(); if (m.tileAt(x, y) === T.CASTLE) { ok = true; break; } for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = m.tileAt(x + dx, y + dy), k = (y + dy) * m.cols + x + dx; if ((t === T.PATH || t === T.CASTLE) && !seen.has(k)) { seen.add(k); q.push([x + dx, y + dy]); } } }
        assert.ok(ok, `${tag}: keep reachable`);
      }
      if (m.mud) for (let i = 0; i < m.mud.length; i++) if (m.mud[i]) assert.equal(m.tiles[i], T.PATH, `${tag}: mud only on the road`);
      if (m.slick) for (let i = 0; i < m.slick.length; i++) if (m.slick[i]) assert.equal(m.tiles[i], T.PATH, `${tag}: slick only on the road`);
      const ch = chokepoints(m);
      assert.ok(ch.length >= 1, `${tag}: at least one chokepoint`);
      assert.ok(ch[0].plots >= 2, `${tag}: towers can reach the best chokepoint`);
    }
  }
});

test('each field is built round its own chokepoint, says where to hold (DEC-238), and wears its own look', () => {
  const want = { switchback: 'fold', hourglass: 'merge', crucible: 'fold', cloudbridge: 'neck', drowned: 'cross', gearworks: 'merge', ring: 'merge', coral: 'neck', windspire: 'fold', steps: 'neck' };
  const sigs = new Set(), looks = new Set();
  for (const id of DEC_MAPS) {
    const m = buildMap(id, 'preview'), ch = chokepoints(m), kinds = new Set(ch.map((c) => c.kind));
    assert.ok(kinds.has(want[id]), `${id} has a ${want[id]} (found ${[...kinds].join(', ')})`);
    assert.ok(/^Hold /.test(MAPS[id].choke) && MAPS[id].choke.length > 30, `${id} names its chokepoint`);
    assert.ok(MAPS[id].look && MAPS[id].decor, `${id} has a look and scenery`);
    looks.add(MAPS[id].look.grass);
    // no two fields share a layout: the shape of every road, its length and its kinds of chokepoint
    const sig = JSON.stringify([MAPS[id].paths.length, m.pathLen.map((l) => Math.round(l[l.length - 1])), [...kinds].sort()]);
    assert.ok(!sigs.has(sig), `${id} is not a reskin`); sigs.add(sig);
  }
  assert.equal(looks.size, DEC_MAPS.length, 'every field has its own ground colour');
  // the void, slag and sea are unbuildable like water; the Cloudbridge's bridge crosses the void with nothing beside it
  const cb = buildMap('cloudbridge', 'preview');
  for (let x = 5; x <= 10; x++) { assert.equal(cb.tileAt(x, 5), T.PATH); for (const y of [4, 6]) assert.ok(!isBuildable(cb, x, y), `void beside the bridge at ${x},${y}`); }
  // the Switchback's hill sees all three hairpins
  const sw = buildMap('switchback', 'preview'), hill = sw.plots.find((p) => p.x === 7 && p.y === 5);
  assert.ok(hill?.high, 'the hill inside the hairpins is a plot');
  for (const bend of [[[9, 2], [9, 3], [9, 4]], [[5, 4], [5, 5], [5, 6]], [[9, 6], [9, 7], [9, 8]]]) assert.ok(Math.min(...bend.map(([bx, by]) => Math.hypot(bx - 7, by - 5))) <= 2.5, 'within reach of each bend');
  // the Shepherd's Ring: the keep stands inside the ring, both roads walk the ring in opposite directions
  const ring = buildMap('ring', 'preview'), [a, b] = ring.paths;
  assert.ok(ring.castle.x > 3 && ring.castle.x < 12 && ring.castle.y > 1 && ring.castle.y < 8);
  assert.ok(a[2].x === 3.5 && a[3].x === 12.5 && b[2].x === 12.5 && b[3].x === 3.5, 'opposite directions along the top of the ring');
});

test('the chokepoint metric: kinds on known fields, none on a straight road, and towers must be able to reach one', () => {
  const kinds = (id) => new Set(chokepoints(buildMap(id, 'preview')).map((c) => c.kind));
  assert.ok(kinds('twin').has('merge'), 'Twin Rivers: the roads meet at the bridge');
  assert.ok(kinds('hamlet').has('fold'), 'Hamlet Hill: a switchback');
  assert.ok(kinds('coil').has('fold'), "Serpent's Coil: the loops");
  // a lone straight road across open grass has no chokepoint
  const flat = buildMap('meadow', 'preview'); flat.paths = [[{ x: 0.5, y: 4.5 }, { x: 15.5, y: 4.5 }]]; flat.castle = { x: 15.5, y: 4.5 };
  assert.equal(chokepoints(flat).length, 0);
  // every reported chokepoint is on the road, and the result is the same in portrait (transposed) form
  for (const id of [...DEC_MAPS, 'meadow', 'cross', 'hive']) {
    const L = chokepoints(buildMap(id, 'preview')), P = chokepoints(buildMap(id, 'preview', true));
    const m = buildMap(id, 'preview');
    for (const c of L) assert.equal(m.tileAt(c.x, c.y), T.PATH, `${id}: ${c.kind} at ${c.x},${c.y} is road`);
    assert.deepEqual(L.map((c) => c.kind).sort(), P.map((c) => c.kind).sort(), `${id}: same chokepoints in portrait`);
  }
});

test('a December field plays headless: foes walk the roads, the bot holds past wave 10, the slick and the mud work', () => {
  for (const id of ['gearworks', 'drowned', 'windspire']) {
    const g = simulate({ seed: 'dec-' + id, mapId: id, maxWave: 10 });
    assert.ok(g.wave >= 10, `${id}: reached wave ${g.wave}`);
    assert.ok(!g.over || g.wave > 10, id);
  }
  const g = new Game({ seed: 'slick', mapId: 'gearworks', startWave: 5 });
  assert.ok(g.map.slick.some(Boolean) && buildMap('drowned').mud.some(Boolean) && buildMap('coral').mud.some(Boolean));
});

test('the old fields and seeded runs are byte-identical to 1.70.1 (and 1.70.4): maps, Daily, weekly setups and waves 1-100', () => {
  // Digests taken from the 1.70.1 code (main before B08) with this same function.
  const mapDigest = (m) => hashStr(JSON.stringify([m.cols, m.rows, [...m.tiles], m.paths, m.plots.map((p) => p.k), m.startPlots, [...m.rally], m.mud ? [...m.mud] : 0, m.slick ? [...m.slick] : 0]));
  const BEFORE = { meadow: 649226537, wilds: 2066032732, twin: 2139163479, cross: 725539042, frontier: 2276033464, coil: 2901794001, bog: 3895113005, spine: 595951523, hive: 2895752698, fork: 2185318826, ravine: 1488014127, hamlet: 1851462259, frostmere: 3623812630, bridge: 848771454, mirror: 2204815085, cinder: 1153334297, harbour: 3546910095, cliffs: 581605978, rivermouth: 2828891977, skerry: 490185846 };
  for (const [id, want] of Object.entries(BEFORE)) {
    let s = ''; for (const seed of ['s', 'preview', 'daily-2026-12-01', 'sim0', 'weekly-x']) for (const pt of [false, true]) s += mapDigest(buildMap(id, seed, pt)) + ',';
    assert.equal(hashStr(s), want, `${id} is unchanged`);
  }
  let w = ''; for (const seed of ['daily-2026-12-01', 'daily-2026-11-20', 'sim0']) for (let i = 1; i <= 100; i++) w += JSON.stringify(planWave(i, seed));
  assert.equal(hashStr(w), 3893589660, 'waves 1-100 unchanged');
  assert.equal(hashStr(JSON.stringify(['2026-12-01', '2026-12-02', '2026-12-25', '2027-01-10'].map((d) => dailySetup(d)))), 737749581, 'Daily setups unchanged');
  assert.equal(hashStr(JSON.stringify(['warfront', 'endurance', 'laststand', 'sprint'].map((m) => weeklySetup(m, '2026-W49')))), 1630568352, 'weekly setups unchanged');
  // and a played Daily: the same towers, score and kills as 1.70.1's engine
  const run = (seed, mapId) => { const g = simulate({ seed, mapId, maxWave: 8 }), s = g.summary(); return hashStr(JSON.stringify([g.wave, s.score, s.kills, g.gold, g.towers.map((t) => [t.type, t.x, t.y, t.tier])])); };
  assert.equal(run('daily-2026-12-01', 'bridge'), 3602387694, 'Daily run unchanged');
  assert.equal(run('sim3', 'frontier'), 466982681, 'Frontier run unchanged');
});

test('the picker, the Codex and the recap know every December field', () => {
  for (const id of [...DEC_MAPS, 'forge']) {
    const e = landEntry(id);
    assert.equal(e.name, MAPS[id].name); assert.ok(e.facts.some(([k]) => k === 'Hold'), `${id}: the Codex says where to hold`);
    assert.ok(mapNotes(id).length > 10, id);
  }
});

test('save format: profile v4 → v5 adds `forged` (empty for every older save); the list is capped and cleaned', () => withStore((store) => {
  assert.equal(PROFILE_VERSION, 5);
  const v3 = fixture('profile-1.70.4');   // a v4 save, written by the 1.70.4 code (named v3 here for the old fixtures' sake)
  assert.equal(v3.v, 4); assert.ok(!('forged' in v3));
  const { obj, from } = migrateProfile(v3);
  assert.equal(from, 4); assert.equal(obj.v, 5); assert.deepEqual(obj.forged, []);
  assert.deepEqual(obj.settings, v3.settings, 'the 1.70.4 settings (keys, palette, text size) survive untouched');
  assert.equal(v3.forged, undefined, 'the input is not changed');
  for (const name of ['profile-1.60', 'profile-1.66', 'profile-1.69.2', 'profile-1.70.0', 'profile-1.70.1', 'profile-1.70.4']) {
    const old = fixture(name);
    store.set('bastion.profile.v1', JSON.stringify(old));
    const p = loadProfile({});
    assert.equal(p.v, 5, name); assert.deepEqual(p.forged, [], name);
    assert.deepEqual(p.best.wave, { ...defaultProfile().best.wave, ...old.best.wave }, name + ': records kept');
    saveProfile(p); assert.deepEqual(loadProfile({}), p, name + ' round-trips');
  }
  // junk in a v3 save is cleaned by the step, never trusted
  const dirty = migrateProfile({ ...v3, forged: [{ code: 'K3M9XQ2A', best: 12, at: 5 }, { code: 'nope' }, 'x', null, { code: 'ABCDEFGH', best: -4 }] }).obj.forged;
  assert.deepEqual(dirty, [{ code: 'K3M9XQ2A', best: 12, at: 5 }, { code: 'ABCDEFGH', best: 0, at: 0 }]);
  assert.deepEqual(profileFrom({ ...v3, forged: 'lots' }).forged, []);
  // remembering: newest first, best wave kept, capped
  const p = defaultProfile();
  rememberForge(p, 'AAAAAAA0', 10, 1); rememberForge(p, 'BBBBBBB0', 0, 2); rememberForge(p, 'AAAAAAA0', 4, 3);
  assert.deepEqual(p.forged.map((e) => [e.code, e.best]), [['AAAAAAA0', 10], ['BBBBBBB0', 0]]);
  for (let i = 0; i < 20; i++) rememberForge(p, String(i).padStart(8, '0'), i, 10 + i);
  assert.equal(p.forged.length, FORGED_MAX);
  rememberForge(p, 'bad code', 99); assert.ok(!p.forged.some((e) => e.code === 'bad code'));
}));

test('a forged run keeps its best wave in the Forge list, never in the classic records', () => {
  const p = defaultProfile();
  const run = { mode: 'forge', map: 'forge', seed: 'K3M9XQ2A', wave: 22, wavesCleared: 21, score: 4000, kills: 500, heroKills: 30, duration: 1500, start: 1, maxCombo: 3, killsByType: {}, dmgByTower: {}, builtByTower: {}, specs: [], modifiers: [], ascension: 0 };
  recordRun(p, run);
  assert.equal(p.best.wave.forge, undefined, 'no classic wave record');
  assert.equal(p.forged[0].code, 'K3M9XQ2A'); assert.equal(p.forged[0].best, 22);
  const r2 = recordRun(p, { ...run, wave: 30, wavesCleared: 29 });
  assert.ok(r2.records.includes('forge'), 'a better wave on the same field is a record');
});
