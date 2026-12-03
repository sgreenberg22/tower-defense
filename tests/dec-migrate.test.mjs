// v1.70 · DEC-001..005: versioned saves. Every old-save fixture loads, migrates, round-trips save→load unchanged, and a
// corrupt save falls back to defaults. Run saves carry `v`; one from a newer release is cleared with a single notice.
// Fixtures (tests/fixtures/): the 1.69.2 files were written by the 1.69.2 code itself; the 1.66 and 1.60 files are those
// shapes with the later fields taken away. The 1.60 profile was last opened before v1.24, so it still holds the War
// Banner's training and tallies and lacks the hero outfit (what the old inline patches fixed on every load).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROFILE_VERSION, RUN_VERSION, migrate, migrateProfile, migrateRun, versionOf, PROFILE_STEPS } from '../src/core/migrate.js';
import { loadProfile, saveProfile, profileFrom, defaultProfile, saveRun, loadRun, clearRun, onRunDiscarded, SETTINGS_SCHEMA } from '../src/meta/profile.js';
import { DEFAULT_COSMETICS } from '../src/meta/achievements.js';
import { Game } from '../src/game/engine.js';

const fixture = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const PROFILES = ['profile-1.60', 'profile-1.66', 'profile-1.69.2', 'profile-1.70.0', 'profile-1.70.1', 'profile-1.70.4'];
// The one setting whose saved value changes shape on purpose (v1.70.2, DEC-064): on/off became a palette id.
const migratedSetting = (k, v) => (k === 'colorblind' && typeof v === 'boolean' ? (v ? 'deuteranopia' : 'off') : v);
const RUNS = ['run-1.60', 'run-1.66', 'run-1.69.2'];

function withStore(fn) {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
  try { return fn(store); } finally { if (prev) globalThis.localStorage = prev; else delete globalThis.localStorage; }
}

test('migrate: steps run in order from the save\'s own version, never touch the input, and stop at the target', () => {
  const steps = { 1: (o) => ({ ...o, a: 1 }), 2: (o) => ({ ...o, b: o.a + 1 }) };
  const src = { v: 1, x: 0 };
  const r = migrate(src, 3, steps);
  assert.deepEqual(r.obj, { v: 3, x: 0, a: 1, b: 2 }); assert.equal(r.from, 1); assert.equal(r.future, false);
  assert.deepEqual(src, { v: 1, x: 0 }, 'the input is left alone');
  assert.deepEqual(migrate({ v: 2, a: 5 }, 3, steps).obj, { v: 3, a: 5, b: 6 }, 'a v2 save skips step 1');
  assert.equal(migrate({ v: 4 }, 3, steps).future, true, 'a newer save is reported, not changed');
  assert.throws(() => migrate({ v: 1 }, 3, { 1: (o) => o }), /no migration step from v2/);
  assert.equal(versionOf({}), 1); assert.equal(versionOf({ v: 'x' }), 1); assert.equal(versionOf({ v: 0 }), 1); assert.equal(versionOf({ v: 2 }), 2);
  assert.equal(PROFILE_VERSION, 5); assert.ok(PROFILE_STEPS[1], 'profile has a v1→v2 step'); assert.ok(PROFILE_STEPS[2], 'and a v2→v3 step (v1.70.1 key bindings)');
  assert.ok(PROFILE_STEPS[3], 'and a v3→v4 step (v1.70.2 colourblind palettes)');
  assert.ok(PROFILE_STEPS[4], 'and a v4→v5 step (v1.70.5 forged codes)');
});

test('migrate: profile v1→v2 folds the old load-time patches (War Banner → Artillery, default cosmetics)', () => {
  const old = fixture('profile-1.60');
  const { obj: p, from } = migrateProfile(old);
  assert.equal(from, 1); assert.equal(p.v, PROFILE_VERSION);
  assert.equal(p.keep.train_banner, undefined); assert.equal(p.keep.train_artillery, 2, 'the higher training level carries over');
  assert.equal(p.stats.builtByTower.banner, undefined); assert.equal(p.stats.builtByTower.artillery, old.stats.builtByTower.artillery + 3);
  assert.equal(p.stats.dmgByTower.artillery, (old.stats.dmgByTower.artillery || 0) + 1200);
  for (const c of DEFAULT_COSMETICS) assert.ok(p.owned.includes(c), c);
  // a v2 profile is never patched again: the step is the only place this happens
  const again = migrateProfile({ ...p, keep: { ...p.keep, train_banner: 9 } }).obj;
  assert.equal(again.keep.train_banner, 9, 'v2 saves do not run the v1 step');
});

test('fixtures: every old profile loads, migrates to the current version and round-trips save→load unchanged', () => withStore((store) => {
  for (const name of PROFILES) {
    const old = fixture(name);
    store.set('bastion.profile.v1', JSON.stringify(old));
    const p = loadProfile({});
    assert.equal(p.v, PROFILE_VERSION, name);
    assert.equal(p.name, old.name, name); assert.equal(p.renown, old.renown, name); assert.equal(p.created, old.created, name);
    assert.deepEqual(p.best, { ...defaultProfile().best, ...old.best }, name + ': records kept');
    assert.equal(p.stats.runs, old.stats.runs, name);
    for (const k of Object.keys(SETTINGS_SCHEMA)) assert.ok(k in p.settings, `${name} gains setting ${k}`);
    for (const [k, v] of Object.entries(old.settings)) if (k in SETTINGS_SCHEMA) assert.deepEqual(p.settings[k], migratedSetting(k, v), `${name} keeps its ${k}`);
    saveProfile(p);
    const back = loadProfile({});
    assert.deepEqual(back, p, name + ' round-trips unchanged');
    assert.deepEqual(profileFrom(JSON.parse(JSON.stringify(back))), back, name + ' loads to itself');
  }
}));

test('a corrupt or missing profile falls back to a fresh one', () => withStore((store) => {
  for (const bad of ['{not json', '[]', 'null', '"text"', '42']) {
    store.set('bastion.profile.v1', bad);
    const p = loadProfile({});
    assert.equal(p.v, PROFILE_VERSION, bad); assert.equal(p.renown, 0, bad); assert.equal(p.stats.runs, 0, bad);
  }
  store.delete('bastion.profile.v1');
  assert.equal(loadProfile({}).renown, 0);
}));

test('a profile from a newer release keeps its data and its version (never downgraded)', () => withStore((store) => {
  store.set('bastion.profile.v1', JSON.stringify({ ...fixture('profile-1.69.2'), v: PROFILE_VERSION + 1, futureThing: { a: 1 } }));
  const p = loadProfile({});
  assert.equal(p.v, PROFILE_VERSION + 1); assert.deepEqual(p.futureThing, { a: 1 }); assert.equal(p.name, 'Fixture Fox');
}));

test('fixtures: every old run save loads into the engine, and saved runs carry the run version', () => withStore(() => {
  for (const name of RUNS) {
    const old = fixture(name);
    const { run, future } = migrateRun(old);
    assert.equal(future, false, name); assert.ok(run, name);
    const g = new Game({ seed: run.seed, mapId: run.mapId, mode: run.mode, save: run });
    assert.equal(g.wave, old.wave, name); assert.equal(g.gold, old.gold, name); assert.equal(g.towers.length, old.towers.length, name);
    for (let i = 0; i < 120; i++) g.update(1 / 60);   // and it plays on
    saveRun(g.serialize());
    const back = loadRun('main');
    assert.equal(back.v, RUN_VERSION, name + ' is saved with its version');
    clearRun('main');
  }
}));

test('a run save from a newer release is cleared, and the app hears about it once', () => withStore((store) => {
  const heard = [];
  const off = onRunDiscarded((slot) => heard.push(slot));
  try {
    store.set('bastion.run.v1', JSON.stringify({ ...fixture('run-1.69.2'), v: RUN_VERSION + 1 }));
    store.set('bastion.run.v1.gauntlet', JSON.stringify({ ...fixture('run-1.69.2'), mode: 'gauntlet', v: RUN_VERSION + 3 }));
    assert.equal(loadRun('main'), null);
    assert.equal(store.has('bastion.run.v1'), false, 'cleared');
    assert.equal(loadRun('main'), null); assert.deepEqual(heard, ['main'], 'a second look finds nothing and says nothing');
    assert.equal(loadRun('gauntlet'), null); assert.deepEqual(heard, ['main', 'gauntlet']);
    // a corrupt run save is simply no run (left in place, as before)
    store.set('bastion.run.v1', '{oops'); assert.equal(loadRun('main'), null); assert.equal(heard.length, 2);
    // an ordinary run save still opens
    store.set('bastion.run.v1', JSON.stringify(fixture('run-1.66')));
    assert.equal(loadRun('main').wave, fixture('run-1.66').wave);
  } finally { off(); }
}));
