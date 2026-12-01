// v1.70 · DEC-016/017/018: three Graphics steps, what each may turn on, and the December feature flags.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { qualityCaps, QUALITY_STEPS, QUALITY_HINT } from '../src/game/quality.js';
import { DEC_FLAGS, decOn } from '../src/data/balance.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ALL_ON = Object.fromEntries(Object.keys(DEC_FLAGS).map((k) => [k, true]));

test('graphics: three steps, Light, Balanced and Full, each with a hint', () => {
  assert.deepEqual(QUALITY_STEPS, [['low', 'Light'], ['med', 'Balanced'], ['high', 'Full']]);
  for (const [id] of QUALITY_STEPS) assert.ok(QUALITY_HINT[id]);
});

test('Light and Balanced never enable shadows, weather particles or December 3D extras (even with every flag on)', () => {
  for (const q of ['low', 'med']) for (const reduced of [false, true]) for (const lowPower of [false, true]) {
    const c = qualityCaps(q, { reduced, lowPower, flags: ALL_ON });
    assert.equal(c.shadows, false, `${q} shadows`); assert.equal(c.weatherFx, false, `${q} weather`); assert.equal(c.decExtras, false, `${q} extras`);
    assert.equal(c.lighting2D, false, `${q} 2D lighting pass`);
  }
  assert.equal(qualityCaps('med').detail, true, 'Balanced keeps the scenery detail'); assert.equal(qualityCaps('low').detail, false);
  assert.equal(qualityCaps('med').ambient2D, true); assert.equal(qualityCaps('low').ambient2D, false);
});

test('Full turns things on, but Reduced motion and low-power mode still win', () => {
  const full = qualityCaps('high', { flags: ALL_ON });
  assert.ok(full.shadows && full.weatherFx && full.decExtras && full.lighting2D && full.detail);
  assert.equal(qualityCaps('high', { reduced: true, flags: ALL_ON }).shadows, false);
  assert.equal(qualityCaps('high', { reduced: true, flags: ALL_ON }).weatherFx, false);
  assert.equal(qualityCaps('high', { reduced: true, flags: ALL_ON }).decExtras, false);
  assert.equal(qualityCaps('high', { lowPower: true, flags: ALL_ON }).shadows, false);
  assert.equal(qualityCaps('high', { lowPower: true, flags: ALL_ON }).decExtras, false);
  assert.equal(qualityCaps('high', { lowPower: true }).weatherDensity, 0.35);
  assert.equal(qualityCaps('high', { flags: {} }).decExtras, false, 'extras stay dark until their flag is on');
  assert.equal(qualityCaps('nonsense').quality, 'high'); assert.equal(qualityCaps(undefined).quality, 'high');
});

test('the 3D renderer asks qualityCaps for shadows and weather particles (no string checks left)', () => {
  const r3 = read('src/game/render3d.js');
  assert.match(r3, /get caps\(\) \{ return qualityCaps\(this\.quality, \{ reduced: this\.reduced, lowPower: this\.lowPower \}\); \}/);
  assert.match(r3, /const shOn = this\.caps\.shadows;/); assert.match(r3, /this\.R\.shadowMap\.enabled = this\.caps\.shadows;/);
  assert.match(r3, /!this\.caps\.weatherFx \? 'off'/);
  assert.ok(!/this\.quality !== 'low' && !this\.reduced/.test(r3), 'the old shadow test is gone');
  const w = read('src/game/weather3d.js');
  assert.match(w, /quality === 'off' \? 0 :/, "'off' draws no particles");
});

test('December flags: every flag is a boolean and unknown ids read as off', () => {
  assert.ok(Object.keys(DEC_FLAGS).length >= 1);
  for (const [k, v] of Object.entries(DEC_FLAGS)) assert.equal(typeof v, 'boolean', k);
  assert.equal(decOn('extras3d'), DEC_FLAGS.extras3d); assert.equal(decOn('nope'), false); assert.equal(decOn('toString'), false, 'no prototype keys');
  assert.equal(decOn('x', { x: true }), true); assert.equal(decOn('x', { x: 1 }), false, 'only true counts'); assert.equal(decOn('x', null), false);
});
