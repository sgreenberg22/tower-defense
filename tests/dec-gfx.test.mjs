// v1.70.4 · B10 Graphics: damage stages, impact particles and their pools, the Light budget, the day/night curve, and
// the promise that none of it touches the simulation (DEC-262–DEC-284).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { castleStage, towerStage, towerLook, stageFor, CASTLE_STAGES, TOWER_STAGES, CASTLE_LOOK } from '../src/game/damage-stages.js';
import { drawCastleBody, drawPalisade, drawCastleDamage, setGlowMaker } from '../src/game/castle-art.js';
import { FX, IMPACT_CAP, PART_CAP, SCORCH_CAP, IMPACT_KINDS, IMPACT_STYLE, impactKind, MUZZLE } from '../src/game/fx.js';
import { hourForWave, sampleDay, DayClock, KEYS, DAY_WAVES, NIGHT_FLOOR } from '../src/game/daynight.js';
import { qualityCaps } from '../src/game/quality.js';
import { DEC_FLAGS } from '../src/data/balance.js';
import { PALETTES } from '../src/ui/palette.js';
import { SETTINGS_SCHEMA, normalizeSettings } from '../src/meta/profile.js';
import { EN } from '../src/ui/i18n.js';
import { Rng } from '../src/core/rng.js';
import { Game } from '../src/game/engine.js';
import { simulate } from '../tools/sim.mjs';
import { moduleGraph } from '../tools/modgraph.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const seeded = (s = 'fx') => { const r = new Rng('gfx-test').fork(s); return () => r.next(); };

// A recording stand-in for a CanvasRenderingContext2D: every method is a no-op that counts itself.
function fakeCtx() {
  const calls = {};
  const grad = { addColorStop() {} };
  return new Proxy({ calls }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad;
      return (...a) => { calls[k] = (calls[k] || 0) + 1; return a; };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}

// ---------- DEC-268/270/271/272: stages ----------
test('castle stage is 0–3 at 75/50/25% HP; towers 0–2 at 50/25%', () => {
  assert.deepEqual(CASTLE_STAGES, [0.75, 0.5, 0.25]); assert.deepEqual(TOWER_STAGES, [0.5, 0.25]);
  const at = (f) => castleStage(f * 100, 100);
  assert.equal(at(1), 0); assert.equal(at(0.76), 0);
  assert.equal(at(0.75), 1); assert.equal(at(0.51), 1);
  assert.equal(at(0.5), 2); assert.equal(at(0.26), 2);
  assert.equal(at(0.25), 3); assert.equal(at(0.01), 3); assert.equal(at(0), 3); assert.equal(castleStage(-5, 100), 3);
  assert.equal(castleStage(10, 0), 0, 'no keep (max 0): whole'); assert.equal(stageFor(NaN), 0); assert.equal(stageFor(undefined), 0);
  assert.equal(towerStage(100, 100), 0); assert.equal(towerStage(50, 100), 1); assert.equal(towerStage(25, 100), 2); assert.equal(towerStage(0, 100), 2);
  // each stage adds to the last
  for (let s = 1; s < 4; s++) { assert.ok(CASTLE_LOOK[s].cracks > CASTLE_LOOK[s - 1].cracks); assert.ok(CASTLE_LOOK[s].smoke >= CASTLE_LOOK[s - 1].smoke); }
  assert.equal(CASTLE_LOOK[3].fire > 0, true); assert.equal(CASTLE_LOOK[2].fire, 0); assert.equal(CASTLE_LOOK[2].merlonDown, true); assert.equal(CASTLE_LOOK[1].merlonDown, false);
  assert.deepEqual(towerLook(0), { soot: 0, tilt: 0, smoke: 0 });
  assert.ok(towerLook(1).soot > 0 && towerLook(1).tilt === 0); assert.ok(Math.abs(towerLook(2, 1).tilt) > 0 && towerLook(2, 1).tilt === -towerLook(2, 2).tilt, 'neighbours lean apart');
});

test('2D keep and palisade draw every stage headless, each stage drawing more than the last', () => {
  setGlowMaker(() => ({ getContext: () => fakeCtx() }));
  const sk = { wall: '#cfc8b6', wall2: '#a79f8c', roof: '#a8323a', flag: '#f2b33d' };
  const strokes = [];
  for (let stage = 0; stage <= 3; stage++) {
    const ctx = fakeCtx();
    drawCastleBody(ctx, { ts: 40, s: 44, sk, T: 1.5, dmg: 0, stage });
    drawPalisade(ctx, { ts: 40, s: 44 }, [1, 0.7, 0.45, 0.2][stage]);
    strokes.push((ctx.calls.stroke || 0) + (ctx.calls.fill || 0) + (ctx.calls.drawImage || 0));
  }
  for (let i = 1; i < 4; i++) assert.ok(strokes[i] > strokes[i - 1], `stage ${i} draws more (${strokes.join(', ')})`);
  // fire only at stage 3 (its glow is a cached sprite: drawImage, no gradient per frame)
  const c2 = fakeCtx(); drawCastleDamage(c2, { ts: 40, s: 44, T: 0 }, 2);
  const c3 = fakeCtx(); drawCastleDamage(c3, { ts: 40, s: 44, T: 0, still: true }, 3);
  assert.equal(c2.calls.drawImage || 0, 0); assert.ok(c3.calls.drawImage >= 2);
  // an old caller passing only dmg still gets a stage
  const old = fakeCtx(), whole = fakeCtx(); drawCastleBody(old, { ts: 40, s: 44, sk, T: 0, dmg: 0.8 }); drawCastleBody(whole, { ts: 40, s: 44, sk, T: 0, dmg: 0 }); assert.ok(old.calls.stroke > whole.calls.stroke);
});

test('the renderers use the shared stages in 2D and 3D', () => {
  const r = read('src/game/render.js'), r3 = read('src/game/render3d.js'), m = read('src/game/models3d.js');
  assert.match(r, /const stage = castleStage\(game\.castle\.hp, game\.castle\.maxHp\);/);
  assert.match(r, /towerLook\(towerStage\(t\.hp, t\.maxHp\), t\.uid\)/);
  assert.match(m, /const st = castleStage\(game\.castle\.hp, game\.castle\.maxHp\)/);
  assert.match(m, /p\.cracks1\.visible = st >= 1; p\.cracks2\.visible = st >= 2; p\.rubble\.visible = st >= 2; p\.merlon\.visible = st < 2; p\.fire\.visible = st >= 3;/);
  assert.match(r3, /tickCastle\(this\.castleModel, game, this\.time, this\.castleSk, this\.reduced\);/, 'the 3D flames hold still with Reduced motion');
  assert.match(r, /const tint = e\.flash > 0 && !corpse && this\.reduced;/, 'DEC-277: Reduced motion swaps the hit flash for an outline');
});

// ---------- DEC-265/267/283/284: impact particles and pools ----------
test('impact kinds: physical sparks, fire embers, magic motes, frost shards, poison drops — each its own shape', () => {
  assert.deepEqual(IMPACT_KINDS, ['physical', 'fire', 'magic', 'frost', 'poison']);
  assert.equal(new Set(IMPACT_KINDS.map((k) => IMPACT_STYLE[k].shape)).size, 5, 'shape tells the type, not colour alone');
  assert.equal(impactKind({ type: 'physical' }), 'physical'); assert.equal(impactKind({ type: 'fire' }), 'fire');
  assert.equal(impactKind({ type: 'magic' }), 'magic'); assert.equal(impactKind({ type: 'storm' }), 'magic');
  assert.equal(impactKind({ tower: 'frost' }), 'frost'); assert.equal(impactKind({ type: 'physical', tower: 'venom' }), 'poison'); assert.equal(impactKind({ poison: true }), 'poison');
  assert.equal(impactKind(), 'physical');
  for (const k of IMPACT_KINDS) { assert.ok(IMPACT_STYLE[k].size <= 0.07, `${k} stays small`); assert.ok(IMPACT_STYLE[k].life <= 0.5, `${k} is brief`); }
  // colours come from the palette: a colourblind palette changes the tint
  const fx = new FX(); fx.rand = seeded(); fx.pal = PALETTES.tritanopia;
  fx.impact(1, 1, 'fire'); assert.ok(fx.imps.some((p) => p.color === PALETTES.tritanopia.dmg.fire));
});

test('Light budget: at most 60 impact particles and never more 2D particles in all than 1.70.2 (140)', () => {
  assert.equal(IMPACT_CAP.low, 60); assert.equal(PART_CAP.low, 140);
  const fx = new FX(); fx.rand = seeded(); fx.setQuality('low', 'on');
  for (let i = 0; i < 400; i++) { fx.impact(i % 9, 3, IMPACT_KINDS[i % 5], 2); fx.burst(2, 2, 6, { color: '#fff' }); }
  assert.ok(fx.imps.length <= 60, `impacts ${fx.imps.length}`); assert.ok(fx.live <= 140, `total ${fx.live}`);
  for (let i = 0; i < 400; i++) fx.burst(2, 2, 6, { color: '#fff' });
  assert.ok(fx.live <= 140);
  // Auto turns impacts off on Light (Light costs no more than before) and on with Balanced and Full; Off is off everywhere
  const a = new FX(); a.setQuality('low'); assert.equal(a.impacts, false); assert.equal(a.impact(1, 1, 'fire'), 0); assert.equal(a.decals, false);
  a.setQuality('med'); assert.equal(a.impacts, true); a.setQuality('high', 'off'); assert.equal(a.impacts, false);
  const f = new FX(); f.rand = seeded(); f.setQuality('high');
  for (let i = 0; i < 400; i++) f.impact(1, 1, 'physical', 2);
  assert.ok(f.imps.length <= IMPACT_CAP.high);
});

test('pools reuse: a steady stream of effects stops allocating, and the live lists are compacted in place', () => {
  const fx = new FX(); fx.rand = seeded(); fx.setQuality('high');
  const imps = fx.imps, parts = fx.parts, texts = fx.texts;
  let n = 0;
  const frame = () => { for (let i = 0; i < 6; i++) fx.impact(i, 2, IMPACT_KINDS[i % 5]); fx.burst(3, 3, 4, { color: '#fff' }); fx.text((n++ % 10), 4, '12'); fx.ring(1, 1, 1, '#fff'); fx.update(1 / 60); };
  for (let i = 0; i < 120; i++) frame();       // warm up
  const made = fx.stats.made;
  for (let i = 0; i < 600; i++) frame();       // ten more seconds
  assert.ok(fx.stats.made - made <= 8, `next to no new particle objects once warm (${fx.stats.made - made})`);
  assert.ok(fx.stats.reused > 1000);
  assert.equal(fx.imps, imps); assert.equal(fx.parts, parts); assert.equal(fx.texts, texts);   // the same arrays: no per-frame allocation
  fx.clear(); assert.equal(fx.imps.length + fx.parts.length + fx.texts.length, 0);
  assert.ok(fx.free.imps.length > 0, 'cleared items wait in the free list');
});

test('Reduced motion: a third of the impact particles, slower, and no muzzle flashes', () => {
  const a = new FX(); a.rand = seeded(); a.setQuality('high');
  const b = new FX(); b.rand = seeded(); b.setQuality('high'); b.reduced = true;
  const na = a.impact(1, 1, 'physical'), nb = b.impact(1, 1, 'physical');
  assert.ok(nb >= 1 && nb < na, `${nb} < ${na}`);
  const sp = (fx) => Math.max(...fx.imps.map((p) => Math.hypot(p.vx, p.vy + IMPACT_STYLE.physical.lift)));
  assert.ok(sp(b) < sp(a));
  assert.equal(b.muzzle(1, 1, 0, 'cannon'), false); assert.equal(a.muzzle(1, 1, 0, 'cannon'), true);
  assert.equal(a.muzzle(1, 1, 0, 'archer'), false, 'only the powder guns');
  assert.deepEqual(Object.keys(MUZZLE), ['gatling', 'cannon', 'artillery']);
  for (const m of Object.values(MUZZLE)) assert.ok(m.r < 3, 'a muzzle flash is never a big flash');
});

test('scorch marks: capped at 40, the oldest gives way, a new wave clears them, none on Light', () => {
  const fx = new FX(); fx.rand = seeded(); fx.setQuality('med');
  for (let i = 0; i < 100; i++) fx.scorch(i, 1, 0.8);
  assert.equal(fx.scorches.length, SCORCH_CAP); assert.equal(SCORCH_CAP, 40);
  assert.equal(fx.scorches[0].x, 60, 'the oldest went first');
  fx.clearScorch(); assert.equal(fx.scorches.length, 0);
  fx.setQuality('low'); fx.scorch(1, 1); assert.equal(fx.scorches.length, 0);
  const play = read('src/ui/play.js');
  assert.match(play, /fx\.clearScorch\(\); this\.renderer\.fx3\?\.clearScorch\?\.\(\);/);
  assert.match(read('src/game/fx3d.js'), /opacity: 0\.9 \}\), 40\);/, '3D scorch pool holds 40');
});

test('Impact effects setting (DEC-284): in the schema, clamped, with strings, in the Display tab', () => {
  assert.deepEqual(SETTINGS_SCHEMA.impactFx, { type: 'enum', def: 'auto', values: ['auto', 'on', 'off'] });
  assert.equal(normalizeSettings({}).impactFx, 'auto'); assert.equal(normalizeSettings({ impactFx: 'loud' }).impactFx, 'auto');
  for (const k of ['gfx.impacts', 'gfx.impacts.auto', 'gfx.impacts.on', 'gfx.impacts.off', 'gfx.impacts.auto.hint', 'gfx.impacts.on.hint', 'gfx.impacts.off.hint']) assert.ok(EN[k], k);
  assert.match(read('src/ui/screens.js'), /seg\(t\('gfx\.impacts'\), 'impactFx'/);
  assert.match(read('src/main.js'), /fx\.setQuality\(s\.quality, s\.impactFx\)/);
});

test('3D impacts and torches are gated by caps.decExtras; impacts go to one view only', () => {
  const play = read('src/ui/play.js');
  assert.match(play, /if \(fx3\) \{ if \(this\.renderer\.caps\.decExtras\) fx3\.impact\(x, y, k, power\); return; \}/);
  const r3 = read('src/game/render3d.js');
  assert.match(r3, /if \(caps\.decExtras && D\.night > 0\.02 && !this\.isWall\)/);
  assert.equal(DEC_FLAGS.extras3d, true, 'B10 switches the December 3D extras on (Full only)');
  for (const q of ['low', 'med']) assert.equal(qualityCaps(q).decExtras, false);
  assert.equal(qualityCaps('high', { reduced: true }).decExtras, false);
});

// ---------- DEC-262/263/264: day and night ----------
test('day/night curve: wave hours, warm dawn and dusk, blue readable night, smooth everywhere', () => {
  assert.equal(DAY_WAVES, 8);
  const hrs = Array.from({ length: 9 }, (_, i) => hourForWave(i + 1));
  assert.ok(Math.abs(hrs[8] - hrs[0]) < 1e-9, 'a day is eight waves');
  for (const h of hrs) assert.ok(h >= 0 && h < 1);
  const at = (t) => sampleDay(t, { col: [0, 0, 0], fog: [0, 0, 0] });
  const noon = at(0.35); assert.equal(noon.sun, 1); assert.equal(noon.amb, 1); assert.equal(noon.night, 0); assert.equal(noon.fogAmt, 0);
  const dusk = at(0.68), dawn = at(0.0), night = at(0.85);
  assert.ok(dusk.col[0] > dusk.col[2] + 0.3 && dawn.col[0] > dawn.col[2] + 0.3, 'dawn and dusk are warm');
  assert.ok(night.col[2] > night.col[0], 'night is moonlight blue'); assert.equal(night.night, 1);
  // readable at all hours: the night never drops below its floors, and no hour jumps from the one before
  let prev = at(0);
  for (let i = 1; i <= 1000; i++) {
    const s = at(i / 1000);
    assert.ok(s.sun >= NIGHT_FLOOR.sun && s.amb >= NIGHT_FLOOR.amb, `t=${i / 1000}`);
    assert.ok(Math.abs(s.sun - prev.sun) < 0.02 && Math.abs(s.col[0] - prev.col[0]) < 0.03, `smooth at ${i / 1000}`);
    prev = { sun: s.sun, col: [...s.col] };
  }
  assert.equal(KEYS[0].col, KEYS[KEYS.length - 1].col, 'the day closes on itself');
  // the clock eases forwards to the next wave's hour and never sweeps back through the day
  const c = new DayClock();
  assert.equal(c.step(5, 0.016), hourForWave(5));
  let t = c.t, back = 0;
  for (let i = 0; i < 60 * 10; i++) { const n = c.step(6, 1 / 60); let d = n - t; d -= Math.floor(d); if (d > 0.5) back++; t = n; }
  assert.equal(back, 0); assert.ok(Math.abs(c.t - hourForWave(6)) < 1e-6, 'arrived within ten seconds');
  c.step(7, 0.1); assert.ok(c.t !== hourForWave(7), 'it eases rather than jumping');
  const j = new DayClock(); j.step(2, 0.016); assert.equal(j.step(7, 0.016), hourForWave(7), 'a long skip jumps instead of spinning round');
});

test('day/night is off on Light and Balanced and with Reduced motion, never in Night Siege, and no engine reads it', () => {
  for (const q of ['low', 'med']) assert.equal(qualityCaps(q).dayNight, false);
  assert.equal(qualityCaps('high').dayNight, true); assert.equal(qualityCaps('high', { reduced: true }).dayNight, false);
  const r3 = read('src/game/render3d.js');
  assert.match(r3, /if \(!caps\.dayNight \|\| game\.night\) \{/);
  assert.match(r3, /this\.dayNight\(game, dt, caps\);/);
  for (const f of ['src/game/engine.js', 'src/game/waves.js', 'src/game/modes.js']) {
    const g = moduleGraph(f);
    for (const m of ['src/game/daynight.js', 'src/game/damage-stages.js', 'src/game/fx.js', 'src/game/fx3d.js']) assert.ok(!g.includes(m), `${f} does not reach ${m}`);
  }
  for (const f of ['src/game/daynight.js', 'src/game/damage-stages.js', 'src/game/fx.js']) assert.ok(!/settings\.reducedMotion/.test(read(f)), `${f} asks motionReduced(), not the raw setting`);
});

// ---------- determinism: effects and pooling never change the simulation ----------
const fingerprint = (g) => JSON.stringify({ wave: g.wave, score: g.score, gold: Math.round(g.gold), hp: g.castle.hp, kills: g.summary().kills, towers: g.towers.map((t) => t.type + t.x + ',' + t.y + ':' + t.tier).join('|'), dmg: Math.round(g.summary().dmgTotal) });

test('a seeded run gives identical results with every effect on and off (effects draw from rng.fork(\'fx\'), never the sim)', () => {
  const plain = fingerprint(simulate({ seed: 'gfx-det', mapId: 'meadow', maxWave: 14 }));
  // the same run with the play screen's effects attached to every event, pooled particles updating every step
  const update = Game.prototype.update;
  let hooked = 0;
  Game.prototype.update = function (dt) {
    if (!this._fx) {
      const fx = this._fx = new FX(); fx.setQuality('high', 'on');
      const r = new Rng('gfx-det').fork('fx'); fx.rand = () => r.next();
      this.on('impact', (e) => { fx.impact(e.x, e.y, impactKind(e), e.crit ? 1.5 : 1); if (e.splash) fx.scorch(e.x, e.y, e.splash); });
      this.on('hit', (e) => fx.text(e.enemy.x, e.enemy.y, String(Math.round(e.dmg))));
      this.on('shoot', ({ tower }) => fx.muzzle(tower.cx, tower.cy, tower.aim ?? 0, tower.type));
      this.on('waveStart', () => fx.clearScorch());
      hooked++;
    }
    update.call(this, dt);
    this._fx.update(dt);
  };
  let withFx, fxMade;
  try { const g = simulate({ seed: 'gfx-det', mapId: 'meadow', maxWave: 14 }); withFx = fingerprint(g); fxMade = g._fx.stats.made + g._fx.stats.reused; }
  finally { Game.prototype.update = update; }
  assert.ok(hooked >= 1 && fxMade > 100, 'the effects really ran');
  assert.equal(withFx, plain);
});

test('in-place projectile compaction steps the same shots in the same order as the old copy-and-filter', () => {
  const now = fingerprint(simulate({ seed: 'proj-det', mapId: 'twin', maxWave: 12, hero: true }));
  const mine = Game.prototype.updateProjectiles;
  Game.prototype.updateProjectiles = function (dt) { const keep = []; for (const p of this.projectiles) if (this.stepProjectile(p, dt)) keep.push(p); this.projectiles = keep; };   // 1.70.2
  let old;
  try { old = fingerprint(simulate({ seed: 'proj-det', mapId: 'twin', maxWave: 12, hero: true })); } finally { Game.prototype.updateProjectiles = mine; }
  assert.equal(now, old);
  assert.match(read('src/game/engine.js'), /list\.length = w;\n    this\.projectiles = list;/);
});

// ---------- 3D, exercised in Node (three.js needs no WebGL to build models and pools) ----------
test('3D keep: cracks, the fallen merlon and fire follow the same stages; Fx3D impacts and torches pool', async () => {
  const THREE = await import('../vendor/three.module.min.js');
  const { makeKit, buildCastle, tickCastle } = await import('../src/game/models3d.js');
  const { Fx3D } = await import('../src/game/fx3d.js');
  const kit = makeKit(THREE), sk = { wall: '#cfc8b6', wall2: '#a79f8c', roof: '#a8323a', flag: '#f2b33d' };
  const m = buildCastle(kit, sk);
  const seen = [100, 70, 45, 20].map((hp) => { tickCastle(m, { wall: { hp, maxHp: 100 }, castle: { hp, maxHp: 100 } }, 1, sk, true); const p = m.p; return [m.stage, p.cracks1.visible, p.cracks2.visible, p.merlon.visible, p.rubble.visible, p.fire.visible]; });
  assert.deepEqual(seen, [[0, false, false, true, false, false], [1, true, false, true, false, false], [2, true, true, false, true, false], [3, true, true, false, true, true]]);
  assert.ok(m.p.stakes.some((s) => s.rotation.z !== 0), 'the palisade leans at a quarter');
  const fx = new Fx3D(THREE, new THREE.Scene(), kit);
  for (const k of IMPACT_KINDS) fx.impact(1, 1, k, 1.5);
  assert.ok(fx.spark.list.length && fx.fire.list.length && fx.motes.list.length && fx.shards.list.length);
  const list = fx.spark.list; fx.update(1); assert.equal(fx.spark.list, list, 'pools are compacted in place'); assert.equal(list.length, 0);
  fx.particleScale = 0.25; const before = fx.spark.list.length; for (let i = 0; i < 8; i++) fx.impact(1, 1, 'physical'); assert.ok(fx.spark.list.length - before <= 8, 'Reduced motion keeps a quarter');
  fx.torches([{ x: 1, y: 1, z: 1, r: 1 }, { x: 2, y: 1, z: 2, r: 1 }], 0.9, 1, false); assert.equal(fx.tFlame.mesh.count, 2);
  fx.torches([{ x: 1, y: 1, z: 1, r: 1 }], 0, 1, false); assert.equal(fx.tFlame.mesh.count, 0, 'no torches by day');
  fx.torchesOff(); fx.clearScorch(); assert.equal(fx.scorch.list.length, 0);
});

test('3D day/night pass: multiplies the biome light, warms dusk, restores it when switched off, torches only with the extras', async () => {
  const { loadThree, Renderer3D } = await import('../src/game/render3d.js');
  const THREE = await loadThree();
  const sun = new THREE.DirectionalLight('#fff3dc', 2), hemi = new THREE.HemisphereLight('#ffffff', '#445533', 1), amb = new THREE.AmbientLight('#ffffff', 0.8);
  sun.target.position.set(8, 0, 6); sun.position.set(-4, 24, 15);
  const F = { color: new THREE.Color('#aabbcc'), sun: 2, hemi: 1, amb: 0.8, sunColor: sun.color.clone() };
  const calls = [];
  const self = { fogBase: F, sun, hemi, amb, scene: { fog: { color: F.color.clone() } }, sunHome: sun.position.clone(), isWall: false, time: 0,
    fx3: { torches: (l, n) => calls.push(['on', l.length, n]), torchesOff: () => calls.push(['off']) }, liftOf: () => 0 };
  self.torchAt = Renderer3D.prototype.torchAt.bind(self);
  const game = { wave: 6, night: false, towers: [{ type: 'archer', cx: 3, cy: 3 }, { type: 'mage', cx: 5, cy: 3, ruined: true }], map: { castle: { x: 8, y: 9 } } };
  const run = (caps, g = game) => { sun.intensity = F.sun; hemi.intensity = F.hemi; self.scene.fog.color.copy(F.color); Renderer3D.prototype.dayNight.call(self, g, 1 / 60, caps); };
  run({ dayNight: true, decExtras: false });                         // wave 6: dusk
  assert.ok(sun.intensity < F.sun && sun.intensity >= F.sun * NIGHT_FLOOR.sun - 1e-9);
  assert.ok(sun.color.r > sun.color.b + 0.2, 'a warm dusk sun'); assert.ok(amb.intensity < F.amb);
  assert.deepEqual(calls.pop(), ['off'], 'no torches without the December extras');
  run({ dayNight: true, decExtras: true }, { ...game, wave: 7 });       // a new wave: the clock eases towards night, torches light
  const on = calls.pop(); assert.equal(on[0], 'on'); assert.equal(on[1], 3, 'one live tower and two gate torches'); assert.ok(on[2] > 0);
  run({ dayNight: false, decExtras: true });                         // switched off (Balanced, Light or Reduced motion)
  assert.equal(amb.intensity, F.amb); assert.equal(sun.intensity, F.sun); assert.ok(sun.color.equals(F.sunColor)); assert.ok(sun.position.equals(self.sunHome));
  amb.intensity = 0.3; run({ dayNight: true, decExtras: true }, { ...game, night: true }); assert.equal(amb.intensity, 0.3, 'Night Siege keeps its own light');
});
