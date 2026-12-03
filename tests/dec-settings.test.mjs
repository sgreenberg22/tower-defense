// v1.70 · DEC-006/007/013/014/015: the settings schema, clamping on load, the first-run Reduced motion default, and the
// tabbed settings dialog (touch: every tab is a button; keyboard: arrows, Home and End move between tabs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SETTINGS_SCHEMA, defaultSettings, normalizeSettings, clampSetting, defaultProfile, loadProfile, profileFrom, prefersReducedMotion } from '../src/meta/profile.js';
import { settingsTabKey } from '../src/ui/screens.js';
import { t, EN, useStrings } from '../src/ui/i18n.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const fixture = (n) => JSON.parse(read(`tests/fixtures/${n}.json`));

test('settings: the schema is complete and its defaults are valid values of their own type', () => {
  for (const [k, sp] of Object.entries(SETTINGS_SCHEMA)) {
    assert.ok(['num', 'bool', 'enum', 'str', 'keys'].includes(sp.type), k);
    assert.deepEqual(clampSetting(sp, sp.def), sp.def, `${k}: default survives clamping`);
    if (sp.type === 'num') assert.ok(sp.min <= sp.def && sp.def <= sp.max, k);
  }
  assert.deepEqual(defaultProfile().settings, defaultSettings());
  // every setting the game reads is in the table (so loading never drops a live one)
  const src = ['src/ui/play.js', 'src/ui/screens.js', 'src/ui/herocontrols.js', 'src/ui/commander.js', 'src/ui/warrior.js', 'src/ui/dominion.js', 'src/main.js', 'src/ui/ambient.js', 'src/meta/events.js'].map(read).join('\n');
  const used = new Set([...src.matchAll(/(?<!['\w])settings\??\.([a-zA-Z]\w*)/g)].map((m) => m[1]));
  for (const k of ['speed', 'theme']) used.add(k);
  for (const k of used) assert.ok(k in SETTINGS_SCHEMA, `settings.${k} is in SETTINGS_SCHEMA`);
  assert.deepEqual(SETTINGS_SCHEMA.quality.values, ['low', 'med', 'high'], 'Light, Balanced, Full');
});

test('settings: out-of-range values clamp, wrong types and unknown choices go back to the default, unknown keys are dropped', () => {
  const s = normalizeSettings({ master: 3, sfx: -1, music: '0.5', muted: 'yes', quality: 'ultra', dmgNumbers: 'all', uiScale: 9, view3d: 2.6, speed: 0, cmdPrio: 'nope', theme: 'x'.repeat(200), bogus: 1, __proto__x: 2 });
  assert.equal(s.master, 1); assert.equal(s.sfx, 0); assert.equal(s.music, SETTINGS_SCHEMA.music.def);
  assert.equal(s.muted, SETTINGS_SCHEMA.muted.def); assert.equal(s.quality, 'high'); assert.equal(s.dmgNumbers, 'all');
  assert.equal(s.uiScale, 1.3); assert.equal(s.view3d, 3, 'integers round'); assert.equal(s.speed, 1); assert.equal(s.cmdPrio, 'aim'); assert.equal(s.theme, 'auto');
  assert.ok(!('bogus' in s) && !('__proto__x' in s));
  assert.deepEqual(Object.keys(s).sort(), Object.keys(SETTINGS_SCHEMA).sort());
  for (const bad of [null, undefined, 'str', 7, []]) assert.deepEqual(normalizeSettings(bad), defaultSettings());
  assert.equal(normalizeSettings({ master: NaN }).master, 0.8); assert.equal(normalizeSettings({ master: Infinity }).master, 0.8);
});

test('settings: a v1 save gains every new setting at its default and keeps the ones it had', () => {
  const old = fixture('profile-1.60');
  const p = profileFrom(old);
  // (colorblind was true/false until v1.70.2: true is now the 'deuteranopia' palette, see tests/dec-a11y.test.mjs)
  for (const [k, sp] of Object.entries(SETTINGS_SCHEMA)) assert.deepEqual(p.settings[k], k === 'colorblind' ? (old.settings[k] ? 'deuteranopia' : 'off') : k in old.settings ? old.settings[k] : sp.def, k);
  // a saved Balanced choice survives
  assert.equal(profileFrom({ ...old, settings: { ...old.settings, quality: 'med' } }).settings.quality, 'med');
});

test('first run only: Reduced motion follows the device, and never overrides a saved choice', () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const wants = { matchMedia: (q) => ({ matches: q === '(prefers-reduced-motion: reduce)' }) };
  const doesnt = { matchMedia: () => ({ matches: false }) };
  try {
    assert.equal(prefersReducedMotion(wants), true); assert.equal(prefersReducedMotion(doesnt), false);
    assert.equal(prefersReducedMotion({}), false, 'no matchMedia: off'); assert.equal(prefersReducedMotion({ matchMedia() { throw new Error('x'); } }), false);
    assert.equal(loadProfile(wants).settings.reducedMotion, true, 'a new player who asked the device for less motion gets it');
    assert.equal(loadProfile(doesnt).settings.reducedMotion, false);
    store.set('bastion.profile.v1', JSON.stringify(fixture('profile-1.69.2')));   // saved: reducedMotion false
    assert.equal(loadProfile(wants).settings.reducedMotion, false, 'a saved choice wins');
    store.set('bastion.profile.v1', JSON.stringify(fixture('profile-1.66')));     // saved: reducedMotion true
    assert.equal(loadProfile(doesnt).settings.reducedMotion, true);
  } finally { delete globalThis.localStorage; }
});

test('settings dialog: five real tabs, keyboard-navigable, with the accessibility toggles gathered in one tab', () => {
  assert.equal(settingsTabKey('ArrowRight', 0, 5), 1); assert.equal(settingsTabKey('ArrowRight', 4, 5), 0, 'wraps');
  assert.equal(settingsTabKey('ArrowLeft', 0, 5), 4); assert.equal(settingsTabKey('ArrowDown', 2, 5), 3); assert.equal(settingsTabKey('ArrowUp', 2, 5), 1);
  assert.equal(settingsTabKey('Home', 3, 5), 0); assert.equal(settingsTabKey('End', 1, 5), 4); assert.equal(settingsTabKey('a', 1, 5), null); assert.equal(settingsTabKey('Enter', 1, 5), null);
  const sc = read('src/ui/screens.js');
  const body = sc.slice(sc.indexOf('export function settingsModal'), sc.indexOf('export function settingsTabKey'));
  assert.match(sc, /SETTINGS_TABS = \[\['sound', 'Sound'\], \['display', 'Display'\], \['controls', 'Controls'\], \['access', 'Accessibility'\], \['account', 'Account'\]\]/);
  assert.match(body, /role: 'tablist'/); assert.match(body, /role: 'tab'/); assert.match(body, /role: 'tabpanel'/);
  assert.match(body, /'aria-controls'/); assert.match(body, /setAttribute\('aria-selected'/); assert.match(body, /'aria-labelledby'/);
  assert.match(body, /onclick: \(\) => show\(id\)/, 'a tap opens a tab');
  assert.match(body, /tabs\.addEventListener\('keydown'/, 'the keys move between tabs');
  assert.match(body, /tabIndex = on \? 0 : -1/, 'roving tabindex: Tab enters the strip once');
  const access = body.slice(body.indexOf('access: () => ['), body.indexOf('account: () => ['));
  for (const k of ['reducedMotion', 'colorblind', 'bigControls', 'shake']) assert.match(access, new RegExp(`'${k}'`), `${k} is in Accessibility`);
  assert.match(body, /seg\('Graphics', 'quality', QUALITY_STEPS, QUALITY_HINT\)/);
  // the strings of the new tabs come through t()
  for (const [id] of [['sound'], ['display'], ['controls'], ['access'], ['account']]) assert.notEqual(t('settings.tab.' + id), 'settings.tab.' + id);
});

test('t(): keyed English, {vars} filled, unknown keys come back as themselves, a swapped table falls back to English', () => {
  assert.equal(t('settings.tab.access'), 'Accessibility');
  assert.equal(t('nope.key'), 'nope.key');
  EN['test.vars'] = 'Wave {n} of {m}';
  assert.equal(t('test.vars', { n: 3, m: 10 }), 'Wave 3 of 10'); assert.equal(t('test.vars', { n: 3 }), 'Wave 3 of {m}');
  useStrings({ 'settings.tab.sound': 'Son' });
  assert.equal(t('settings.tab.sound'), 'Son'); assert.equal(t('settings.tab.display'), 'Display');
  useStrings(null); delete EN['test.vars'];
  assert.equal(t('settings.tab.sound'), 'Sound');
  // every t('…') key used in the source exists
  for (const f of ['src/ui/screens.js', 'src/main.js']) for (const m of read(f).matchAll(/\bt\('([\w.]+)'\)/g)) assert.ok(m[1] in EN, `${f}: ${m[1]}`);
});
