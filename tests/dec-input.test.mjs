// v1.70.1 · B02 Controls & input (DEC-031..051): the keymap, rebinding, the plot cursor, keyboard hero fire, dialogs that
// trap and return focus, and the gamepad. The mapping from a key or a pad to an action is pure, so it is driven here in
// Node with plain objects: a keyboard-only run and a controller-only run play real waves headless.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ACTIONS, ACTION_BY_ID, TOWER_KEYS, ART_DEFAULTS, keyName, keyBase, actionsFor, actionFor, resolveKeymap, normalizeKeys,
  rebind, unbind, resetAction, conflicts, conflictOf, keyLabel, actionLabel, isTypingTarget, MAX_KEYS,
} from '../src/ui/keys.js';
import { cursorTiles, cursorStart, cursorStep, runAction, nextTarget, targetsByUrgency, buildRefusal, cycleTower } from '../src/ui/cursor.js';
import { PadReader, PAD, readPad, heldIntents, padIntents, pauseOnPadLoss, rumbleSpec, rumble, focusStep, PAD_TUNE } from '../src/ui/input.js';
import { returnTarget, pickIndex, trapTarget } from '../src/ui/focus.js';
import { captureDecision } from '../src/ui/rebind.js';
import { buzz, setHaptics, setRumble } from '../src/ui/haptics.js';
import { drawCursorRings } from '../src/game/render.js';
import { Game } from '../src/game/engine.js';
import { GAME, TOWER_ORDER, ART_KEYS, TOWERS } from '../src/data/balance.js';
import { loadProfile, saveProfile, profileFrom, SETTINGS_SCHEMA } from '../src/meta/profile.js';
import { migrateProfile, PROFILE_VERSION } from '../src/core/migrate.js';
import { t, EN } from '../src/ui/i18n.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const fixture = (n) => JSON.parse(read(`tests/fixtures/${n}.json`));
const key = (k, mods = {}) => ({ key: k, ...mods });
function withStore(fn) {
  const store = new Map(), prev = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  try { return fn(store); } finally { if (prev) globalThis.localStorage = prev; else delete globalThis.localStorage; }
}

// ---------- DEC-031 / DEC-049: the keymap ----------
test('keymap: key events are named the same way on every layout-independent key', () => {
  assert.equal(keyName(key(' ')), 'space'); assert.equal(keyName(key('Escape')), 'escape'); assert.equal(keyName(key('Esc')), 'escape');
  assert.equal(keyName(key('Q', { shiftKey: true })), 'q', 'Shift on a letter is the letter');
  assert.equal(keyName(key('?', { shiftKey: true })), '?');
  assert.equal(keyName(key('Tab', { shiftKey: true })), 'shift+tab');
  assert.equal(keyName(key('ArrowLeft', { shiftKey: true })), 'shift+arrowleft');
  assert.equal(keyName(key('z', { ctrlKey: true })), 'ctrl+z'); assert.equal(keyName(key('z', { metaKey: true })), 'ctrl+z');
  assert.equal(keyName(key('Z', { ctrlKey: true, shiftKey: true })), 'ctrl+shift+z');
  assert.equal(keyName(key('Shift', { shiftKey: true })), 'shift'); assert.equal(keyName(key('Control', { ctrlKey: true })), 'ctrl');
  assert.equal(keyName({}), ''); assert.equal(keyName(null), '');
  assert.equal(keyBase('shift+arrowup'), 'arrowup'); assert.equal(keyBase('ctrl++'), '+'); assert.equal(keyBase('q'), 'q');
  assert.equal(keyLabel('space'), 'Space'); assert.equal(keyLabel('ctrl+z'), 'Ctrl+Z'); assert.equal(keyLabel('arrowleft'), '←'); assert.equal(keyLabel('shift+tab'), 'Shift+Tab'); assert.equal(keyLabel("'"), "'");
});

test('DEC-049: the default keymap is the 1.69 fixed keys, and has no clashes', () => {
  const v169 = {
    ' ': 'startWave', Escape: 'cancel', p: 'pause', b: 'foeGuide', y: 'hero', h: 'help', '?': 'help', n: 'mute', f: 'speed',
    u: 'upgrade', s: 'sell', r: 'repair', w: 'war', g: 'garrison', d: 'deploy', a: 'auto', m: 'max',
  };
  for (const [k, a] of Object.entries(v169)) assert.equal(actionFor(key(k), {}), a, k);
  assert.equal(actionFor(key('z', { ctrlKey: true }), {}), 'undo');
  // castle arts Q E Z X C V (ART_KEYS), also with Shift held as 1.69 allowed; V is the sixth art and, with no sixth art, the view
  assert.deepEqual(ART_DEFAULTS.map((k) => k.toUpperCase()), ART_KEYS);
  ART_KEYS.forEach((k, i) => { assert.equal(actionFor(key(k.toLowerCase()), {}), 'art' + (i + 1)); assert.equal(actionFor(key(k, { shiftKey: true }), {}), 'art' + (i + 1)); });
  assert.deepEqual(actionsFor(key('v'), {}), ['art6', 'view']);
  // one key per tower, in build-bar order (the 1.69 HOTKEYS)
  assert.deepEqual(TOWER_KEYS, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', '[', ']', ';', "'", ',', '.']);
  assert.ok(TOWER_KEYS.length >= TOWER_ORDER.length);
  TOWER_KEYS.forEach((k, i) => assert.equal(actionFor(key(k), {}), 'tower' + (i + 1)));
  // arrows: the plot cursor (and looking round in the wall view); Shift+arrows turn the 3D view; Space also fires mid-wave
  assert.equal(actionFor(key('ArrowLeft'), {}), 'left'); assert.equal(actionFor(key('ArrowUp'), {}), 'up');
  assert.equal(actionFor(key('ArrowLeft', { shiftKey: true }), {}), 'turnLeft'); assert.equal(actionFor(key('ArrowDown', { shiftKey: true }), {}), 'turnReset');
  assert.deepEqual(actionsFor(key(' '), {}), ['startWave', 'fire']); assert.equal(actionFor(key(' ', { shiftKey: true }), {}), 'startWave', 'Shift+Space still starts the wave');
  assert.equal(actionFor(key('Enter'), {}), 'confirm'); assert.deepEqual(actionsFor(key('Tab'), {}), ['target', 'nextTower']); assert.equal(actionFor(key('Tab', { shiftKey: true }), {}), 'prevTower');
  // the Warrior's keys (1.69 warrior.js): WASD or arrows, J or Space, K, L or Shift, I, Q/E
  const war = { w: 'wUp', ArrowUp: 'wUp', s: 'wDown', ArrowDown: 'wDown', a: 'wLeft', ArrowLeft: 'wLeft', d: 'wRight', ArrowRight: 'wRight', ' ': 'wAttack', j: 'wAttack', k: 'wSkill', l: 'wDodge', Shift: 'wDodge', i: 'wFury', q: 'wTurnLeft', e: 'wTurnRight' };
  for (const [k, a] of Object.entries(war)) assert.equal(actionFor(key(k, k === 'Shift' ? { shiftKey: true } : {}), {}, 'warrior'), a, 'warrior ' + k);
  assert.equal(actionFor(key('p'), {}, 'warrior'), null, 'P falls through to the battle (pause)');
  assert.deepEqual(conflicts({}), [], 'no two actions of one context share a key unless they are meant to');
  // every action has words for the help list and the rebind screen
  for (const a of ACTIONS) { const l = actionLabel(a.id); assert.ok(l && !l.startsWith('key.'), a.id); }
  assert.match(actionLabel('tower1'), new RegExp(TOWERS[TOWER_ORDER[0]].name));
  for (const g of ['cursor', 'battle', 'arts', 'towers', 'view', 'warrior']) assert.ok(EN['keys.group.' + g], g);
});

test('DEC-032/049: rebinding — conflicts are refused, unbinding and resets work, and junk never loads', () => {
  let o = {};
  const r1 = rebind(o, 'pause', 0, 'o');
  assert.ok(r1.ok); o = r1.keys; assert.deepEqual(o, { pause: ['o'] });
  assert.equal(actionFor(key('o'), o), 'pause'); assert.equal(actionFor(key('p'), o), null, 'the old key is free');
  const clash = rebind(o, 'pause', 0, 'u');
  assert.equal(clash.ok, false); assert.equal(clash.conflict, 'upgrade', 'U already upgrades');
  assert.equal(conflictOf(o, 'speed', 'o'), 'pause');
  assert.equal(rebind(o, 'view', 0, 'v').ok, true, 'V may be shared by the view and the sixth art');
  assert.equal(rebind(o, 'wAttack', 0, 'p').ok, true, 'the Warrior section is checked on its own');
  assert.equal(rebind(o, 'nope', 0, 'k').ok, false); assert.equal(rebind(o, 'pause', 0, '').ok, false); assert.equal(rebind(o, 'pause', 0, 'Q').ok, false, 'key names are lower case');
  // a second key, then back to the defaults
  const two = rebind(o, 'pause', 1, 'p'); assert.deepEqual(two.keys.pause, ['o', 'p']);
  assert.deepEqual(rebind(o, 'pause', 0, 'p').keys, {}, 'a list equal to the defaults is not stored');
  assert.deepEqual(unbind(o, 'pause', 0), { pause: [] }); assert.equal(actionFor(key('o'), unbind(o, 'pause', 0)), null);
  assert.deepEqual(resetAction(o, 'pause'), {});
  // at most MAX_KEYS keys
  let m = {}; for (const k of ['f9', 'f10', 'f11', 'f12']) { const r = rebind(m, 'confirm', 9, k); if (r.ok) m = r.keys; }
  assert.equal(resolveKeymap(m).confirm.length, MAX_KEYS);
  assert.deepEqual(o, { pause: ['o'] }, 'rebind never changes its input');
  // cleaning: unknown actions, bad lists and bad key names are dropped
  assert.deepEqual(normalizeKeys({ pause: ['o', 'o', 7, 'BAD', ''], bogus: ['x'], speed: 'f', sell: [1, 2] }), { pause: ['o'] });
  for (const bad of [null, 1, 'x', [], undefined]) assert.deepEqual(normalizeKeys(bad), {});
  assert.deepEqual(normalizeKeys({ pause: [] }), { pause: [] }, 'an empty list means "no key"');
  // the rebind screen's capture: Esc cancels, Backspace/Delete clears, a bare modifier waits for the key it goes with
  assert.deepEqual(captureDecision('escape'), { cancel: true }); assert.deepEqual(captureDecision('backspace'), { clear: true }); assert.deepEqual(captureDecision('delete'), { clear: true });
  assert.equal(captureDecision('shift').wait, true); assert.equal(captureDecision('ctrl').mod, 'ctrl'); assert.deepEqual(captureDecision('k'), { key: 'k' });
});

test('DEC-032: rebinds persist in settings.keys across save and load', () => withStore(() => {
  assert.equal(SETTINGS_SCHEMA.keys.type, 'keys');
  const p = loadProfile({});
  assert.deepEqual(p.settings.keys, {});
  p.settings.keys = rebind(p.settings.keys, 'wSkill', 0, 'o').keys;
  p.settings.keys = rebind(p.settings.keys, 'speed', 1, 'shift+arrowright').ok ? p.settings.keys : p.settings.keys;
  saveProfile(p);
  const back = loadProfile({});
  assert.deepEqual(back.settings.keys, { wSkill: ['o'] });
  assert.equal(actionFor(key('o'), back.settings.keys, 'warrior'), 'wSkill');
  assert.equal(actionFor(key('k'), back.settings.keys, 'warrior'), null);
  // a default profile's keymap is its own object (never a shared default that one player's edit would change)
  assert.notEqual(loadProfile({}).settings.keys, loadProfile({}).settings.keys);
}));

test('save format: profile v2 → v3 adds settings.keys; the 1.70.0 and older fixtures load with the default keys', () => withStore((store) => {
  assert.ok(PROFILE_VERSION >= 3, 'v3 added the keys; later steps (v1.70.3: forged codes) build on it');
  const v2 = fixture('profile-1.70.0');
  assert.equal(v2.v, 2); assert.ok(!('keys' in v2.settings));
  const { obj, from } = migrateProfile(v2);
  assert.equal(from, 2); assert.equal(obj.v, PROFILE_VERSION); assert.deepEqual(obj.settings.keys, {});
  assert.deepEqual(v2.settings.keys, undefined, 'the input is not changed');
  for (const name of ['profile-1.60', 'profile-1.66', 'profile-1.69.2', 'profile-1.70.0']) {
    store.set('bastion.profile.v1', JSON.stringify(fixture(name)));
    const p = loadProfile({});
    assert.equal(p.v, PROFILE_VERSION, name); assert.deepEqual(p.settings.keys, {}, name);
    assert.deepEqual(resolveKeymap(p.settings.keys), resolveKeymap({}), name + ' plays with the 1.69 keys');
  }
  assert.equal(profileFrom(v2).settings.quality, 'med'); assert.equal(profileFrom(v2).settings.stickyBuild, true);
  // a v2 save carrying a stray keys value (hand-edited, or from a test build) is cleaned, not trusted
  assert.deepEqual(profileFrom({ ...v2, settings: { ...v2.settings, keys: 'qwerty' } }).settings.keys, {});
  assert.deepEqual(profileFrom({ ...v2, v: 3, settings: { ...v2.settings, keys: { pause: ['o'], evil: ['x'] } } }).settings.keys, { pause: ['o'] });
}));

test('text boxes keep their keys: the battle and the Warrior ignore keys typed into them', () => {
  assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'text' }), true); assert.equal(isTypingTarget({ tagName: 'INPUT' }), true);
  assert.equal(isTypingTarget({ tagName: 'input', type: 'search' }), true); assert.equal(isTypingTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(isTypingTarget({ tagName: 'SELECT' }), true); assert.equal(isTypingTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' }), false); assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'range' }), false);
  assert.equal(isTypingTarget({ tagName: 'BUTTON' }), false); assert.equal(isTypingTarget(null), false); assert.equal(isTypingTarget(document_body()), false);
  const play = read('src/ui/play.js'), war = read('src/ui/warrior.js');
  assert.match(play, /if \(isTypingTarget\(e\.target\) \|\| isTypingTarget\(document\.activeElement\)\) return;/);
  assert.match(war, /isTypingTarget\(e\.target\)\) return;/);
  // DEC-033: the Warrior reads its own section of the same keymap
  assert.match(war, /actionFor\(e, this\.s\.p\.settings\?\.keys, 'warrior'\)/);
  assert.doesNotMatch(war, /const KEYS = \{ w: 1/, 'no fixed Warrior key table left');
  assert.doesNotMatch(play, /const HOTKEYS = /, 'no fixed tower key table left in the battle');
});
function document_body() { return { tagName: 'BODY' }; }

// ---------- DEC-034 / DEC-035: the plot cursor ----------
test('DEC-034: the cursor starts on the free plot nearest the keep and steps plot to plot in the pressed direction', () => {
  const g = new Game({ seed: 'cur-1', mapId: 'meadow' });
  const tiles = cursorTiles(g);
  assert.equal(tiles.length, g.map.plots.length);
  const s = cursorStart(g);
  assert.ok(g.plotOpen(s.x, s.y) && !g.towerAt(s.x, s.y));
  // a step always lands on a plot ahead of the press, or stays put at the edge
  for (const from of tiles) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const to = cursorStep(tiles, from, dx, dy);
    assert.ok(tiles.some((p) => p.x === to.x && p.y === to.y));
    if (to.x !== from.x || to.y !== from.y) assert.ok((to.x - from.x) * dx + (to.y - from.y) * dy > 0);
  }
  // every plot can be reached from the start with the arrows alone
  const seen = new Set([`${s.x},${s.y}`]), todo = [s];
  while (todo.length) { const p = todo.pop(); for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = cursorStep(tiles, p, ...d), k = `${n.x},${n.y}`; if (!seen.has(k)) { seen.add(k); todo.push(n); } } }
  assert.equal(seen.size, tiles.length, 'no plot is out of reach');
  // a trap picked: the cursor walks the road instead
  const road = cursorTiles(g, true);
  assert.ok(road.length > 10 && road.every((p) => g.map.tileAt(p.x, p.y) === g.map.tileAt(road[0].x, road[0].y)));
  // the refusal words match a tap's
  const ruin = g.map.plots.find((p) => g.isRuin(p.x, p.y));
  assert.equal(buildRefusal(g, 'archer', ruin.x, ruin.y), 'Claim this ruin first');
  assert.equal(buildRefusal(g, 'archer', s.x, s.y), null);
  g.gold = 0; assert.equal(buildRefusal(g, 'archer', s.x, s.y), 'Not enough gold');
});

test('DEC-034/036: Enter builds the picked tower at the cursor, Enter on a tower selects it, U upgrades, S sells, Tab changes tower', () => {
  const g = new Game({ seed: 'cur-2', mapId: 'meadow', bonus: { startGold: 600 } });
  const st = { cursor: null, placing: null, selected: null, target: null, sticky: false };
  assert.equal(runAction(g, st, 'confirm').did, 'move', 'the first Enter brings the cursor out');
  const at = { ...st.cursor };
  assert.deepEqual(runAction(g, st, 'confirm'), { did: 'menu', x: at.x, y: at.y }, 'Enter on an empty plot with nothing picked offers its towers');
  assert.equal(runAction(g, st, 'tower1').id, 'archer');
  assert.equal(runAction(g, st, 'nextTower').id, cycleTower(g, 'archer', 1)); assert.equal(runAction(g, st, 'prevTower').id, 'archer');
  const b = runAction(g, st, 'confirm');
  assert.equal(b.did, 'build'); assert.equal(g.towerAt(at.x, at.y), b.tower); assert.equal(st.placing, null, 'placing ends after one build'); assert.equal(st.selected, b.tower);
  assert.equal(runAction(g, st, 'confirm').did, 'select');
  const tier = b.tower.tier;
  assert.equal(runAction(g, st, 'upgrade').did, 'upgrade'); assert.equal(b.tower.tier, tier + 1);
  // sticky build keeps the tower picked
  st.sticky = true; runAction(g, st, 'tower1'); runAction(g, st, 'right');
  if (!g.towerAt(st.cursor.x, st.cursor.y) && g.plotOpen(st.cursor.x, st.cursor.y)) { assert.equal(runAction(g, st, 'confirm').did, 'build'); assert.equal(st.placing, 'archer'); }
  // building on a tower is refused with words, not silence
  st.cursor = at; const no = runAction(g, st, 'confirm'); assert.equal(no.did, 'cant'); assert.equal(no.why, 'A tower stands here');
  st.placing = null;
  const s = runAction(g, st, 'sell'); assert.equal(s.did, 'sell'); assert.equal(s.tower, b.tower, 'S works on the tower under the cursor');
  // a ruin asks to be claimed
  const ruin = g.map.plots.find((p) => g.isRuin(p.x, p.y)); st.cursor = { x: ruin.x, y: ruin.y };
  assert.equal(runAction(g, st, 'confirm').did, 'claim');
});

test('DEC-035: the cursor and the target are drawn as still rings, in both views', () => {
  const calls = [];
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (...a) => calls.push([k, ...a])), set: (o, k, v) => { calls.push(['set', k, v]); return true; } });
  drawCursorRings(ctx, 40, { x: 3, y: 4 }, { x: 5, y: 5, size: 0.5, dead: false });
  const first = JSON.stringify(calls); calls.length = 0;
  drawCursorRings(ctx, 40, { x: 3, y: 4 }, { x: 5, y: 5, size: 0.5, dead: false });
  assert.equal(JSON.stringify(calls), first, 'the same picture every frame: no pulse');
  assert.ok(first.includes('arc'));
  calls.length = 0; drawCursorRings(ctx, 40, null, null); assert.equal(calls.length, 0, 'nothing drawn without a cursor');
  const src = read('src/game/render.js');
  const fn = src.slice(src.indexOf('export function drawCursorRings'));
  assert.doesNotMatch(fn.slice(0, fn.indexOf('\n}\n')), /time|Math\.sin|performance|Date\.now|Math\.random/, 'still: nothing in it moves with time');
  assert.match(src, /drawCursorRings\(ctx, ts, this\.cursor, this\.mark\);/);
  assert.match(read('src/game/render3d.js'), /drawCursorRings\(g, ts, this\.cursor, this\.mark\);/);
  assert.match(read('src/ui/play.js'), /this\.renderer\.cursor = this\.ks\.cursor && !this\.renderer\.isWall/);
});

// ---------- DEC-037: keyboard hero fire ----------
test('DEC-037: Tab targets the foe nearest the gate (again: the next), Space fires at it, a held Space charges', () => {
  const g = new Game({ seed: 'fire-1', mapId: 'meadow', bonus: { startGold: 400 } });
  while (g.boonOffer) g.chooseBoon(g.boonOffer[0]);
  const st = { cursor: null, placing: null, selected: null, target: null };
  assert.equal(runAction(g, st, 'fire').did, 'none', 'no shot between waves');
  assert.equal(runAction(g, st, 'target').did, 'none');
  g.startWave();
  for (let i = 0; i < 60 * 12 && targetsByUrgency(g).length < 2; i++) g.update(GAME.step);
  const list = targetsByUrgency(g);
  assert.ok(list.length >= 2);
  const c = g.map.castle, dist = (e) => Math.hypot(e.x - c.x, e.y - c.y);
  for (let i = 1; i < list.length; i++) assert.ok(dist(list[i - 1]) <= dist(list[i]));
  assert.equal(runAction(g, st, 'target').foe, list[0]);
  assert.equal(runAction(g, st, 'target').foe, list[1], 'Tab again: the next foe');
  assert.equal(nextTarget(g, list[list.length - 1]), list[0], 'and round again');
  g.weapon.ammo = Math.max(1, g.weapon.ammo);
  const shots = g.stats.shots ?? 0, fired = [];
  const real = g.heroFire.bind(g); g.heroFire = (x, y, charge, r) => { fired.push(charge); return real(x, y, charge, r); };
  const out = runAction(g, st, 'fire', { charge: 0.8 });
  assert.equal(out.did, 'fire'); assert.deepEqual(fired, [0.8], 'the held charge goes with the shot');
  assert.ok((g.stats.shots ?? shots) >= shots);
  const play = read('src/ui/play.js');
  assert.match(play, /this\.charge = \{ x: p\.x, y: p\.y, t0: performance\.now\(\), kb: true \}/, 'Space down starts a charge');
  assert.match(play, /window\.addEventListener\('keyup'/, 'letting go fires');
  assert.match(play, /case 'target': if \(this\.placing \|\| g\.phase !== 'wave' \|\| g\.over \|\| !this\.focusFree\(\)\) return false;/, 'Tab still walks the buttons when one has the focus');
});

// ---------- DEC-051: a keyboard-only run ----------
test('DEC-051: a keyboard-only run (cursor, build, upgrade, sell, start wave) clears wave 3 headless', () => {
  const g = new Game({ seed: 'kb-only', mapId: 'meadow' });
  const st = { cursor: null, placing: null, selected: null, target: null, sticky: false };
  const keys = {};   // default bindings
  const log = [];
  const press = (k, mods) => {
    const acts = actionsFor(key(k, mods), keys, 'battle');
    for (const a of acts) {
      if (a === 'startWave') { if (g.phase !== 'build') continue; log.push(a); return g.startWave(); }
      if (a === 'fire' || a === 'target') continue;
      const out = runAction(g, st, a);
      if (out.did === 'sell') { log.push('sell'); return g.sell(out.tower); }
      if (out.did !== 'none') { log.push(out.did); return out; }
    }
    return null;
  };
  // walk the cursor to a plot with the arrow keys only (the shortest run of presses)
  const ARROWS = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
  const goTo = (x, y) => {
    if (!st.cursor) press('ArrowUp');
    const tiles = cursorTiles(g), k = (p) => `${p.x},${p.y}`, prev = new Map([[k(st.cursor), null]]), todo = [st.cursor];
    while (todo.length) { const p = todo.shift(); if (p.x === x && p.y === y) break; for (const [name, d] of Object.entries(ARROWS)) { const n = cursorStep(tiles, p, ...d); if (!prev.has(k(n))) { prev.set(k(n), [p, name]); todo.push(n); } } }
    const path = []; for (let at = `${x},${y}`; prev.get(at); at = k(prev.get(at)[0])) path.unshift(prev.get(at)[1]);
    for (const name of path) press(name);
    assert.deepEqual(st.cursor, { x, y }, 'the arrows reach the plot');
  };
  // a boon offer is a dialog of choices: 1 moves to the first, Enter takes it
  const boons = () => { while (g.boonOffer) { const i = pickIndex('1', g.boonOffer.length); g.chooseBoon(g.boonOffer[i]); } };
  // fill every free open plot it can afford, walking the cursor with the arrows
  const fill = () => {
    for (let n = 0; n < 40 && g.gold >= g.buildCost('archer'); n++) {
      if (st.cursor && g.plotOpen(st.cursor.x, st.cursor.y) && !g.towerAt(st.cursor.x, st.cursor.y)) { press('1'); press('Enter'); continue; }
      press(['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'][n % 4]);
    }
  };
  boons();
  press('ArrowUp');   // the cursor comes out
  fill();
  // build one more, then sell it again with S
  const before = g.towers.length;
  if (before) { goTo(g.towers[0].x, g.towers[0].y); assert.ok(press('s')); assert.equal(g.towers.length, before - 1); press('1'); press('Enter'); }
  assert.ok(g.towers.length >= 2, 'towers were built from the keyboard');
  for (let w = 1; w <= 3; w++) {
    assert.ok(press(' '), `Space starts wave ${w}`);
    for (let i = 0; i < 60 * 240 && g.phase === 'wave' && !g.over; i++) g.update(GAME.step);
    assert.ok(!g.over, `wave ${w} held`);
    boons();
    // between waves: upgrade what it can with U, then build with the rest
    for (const t of [...g.towers]) if (g.gold >= g.upgradeCost(t) && t.tier < 3) { goTo(t.x, t.y); press('u'); }
    fill();
  }
  assert.ok(g.wave >= 4 && !g.over, 'wave 3 cleared');
  for (const want of ['move', 'build', 'upgrade', 'sell', 'startWave']) assert.ok(log.includes(want), want);
});

// ---------- DEC-040 / DEC-041 / DEC-050: the gamepad ----------
function fakePad() {
  const pad = { index: 0, id: 'Test pad (STANDARD GAMEPAD)', connected: true, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
  const press = (b, on = true) => { pad.buttons[b] = { pressed: on, value: on ? 1 : 0 }; };
  return { pad, press };
}

test('gamepad: buttons and the left stick become intents; a press fires once and a held direction repeats', () => {
  const { pad, press } = fakePad();
  assert.equal(readPad(null), null); assert.equal(readPad({ connected: false }), null);
  press(PAD.A); pad.axes[0] = -0.9;
  const held = heldIntents(readPad(pad));
  assert.ok(held.has('confirm') && held.has('left'));
  pad.axes[0] = 0.3; assert.ok(!heldIntents(readPad(pad)).has('left'), 'inside the dead zone');
  const rep = {};
  assert.deepEqual(padIntents(new Set(), new Set(['right']), 0, rep), ['right']);
  assert.deepEqual(padIntents(new Set(['right']), new Set(['right']), PAD_TUNE.delay - 1, rep), [], 'no repeat before the delay');
  assert.deepEqual(padIntents(new Set(['right']), new Set(['right']), PAD_TUNE.delay, rep), ['right']);
  assert.deepEqual(padIntents(new Set(['right']), new Set(['right']), PAD_TUNE.delay + PAD_TUNE.every, rep), ['right']);
  assert.deepEqual(padIntents(new Set(['confirm']), new Set(['confirm']), 99999, rep), [], 'A never repeats');
  assert.deepEqual(padIntents(new Set(['right']), new Set(), 99999, rep), []); assert.deepEqual(rep, {});
  // in a dialog, the D-pad walks its buttons (wrapping)
  const [a, b, c] = ['a', 'b', 'c'].map((n) => ({ n }));
  assert.equal(focusStep([a, b, c], b, 'down'), c); assert.equal(focusStep([a, b, c], c, 'right'), a); assert.equal(focusStep([a, b, c], a, 'up'), c);
  assert.equal(focusStep([a, b, c], 'x', 'down'), a); assert.equal(focusStep([], a, 'down'), null);
});

test('DEC-050: a mocked navigator.getGamepads moves the cursor, builds and pauses', () => {
  const { pad, press } = fakePad();
  let pads = [null, null, null, null];
  const nav = { getGamepads: () => pads };
  const reader = new PadReader(nav);
  assert.equal(reader.live, false); assert.deepEqual(reader.poll(0), [], 'no controller seen: nothing is read');
  pads = [pad, null, null, null]; reader.connected();
  const g = new Game({ seed: 'pad-1', mapId: 'meadow' });
  const st = { cursor: null, placing: null, selected: null, target: null, sticky: false };
  let paused = false, now = 0;
  const step = () => { now += 16; for (const it of reader.poll(now)) { if (it === 'pause') paused = true; else if (it === 'startWave') g.startWave(); else runAction(g, st, it); } };
  press(PAD.RIGHT); step(); press(PAD.RIGHT, false); step();
  assert.ok(st.cursor, 'the D-pad brings the cursor out');
  const first = { ...st.cursor };
  press(PAD.DOWN); step(); press(PAD.DOWN, false); step();
  assert.ok(st.cursor.x !== first.x || st.cursor.y !== first.y || cursorStep(cursorTiles(g), first, 0, 1).y === first.y, 'and moves it');
  // RT picks a tower, A builds it at the cursor
  st.cursor = cursorStart(g);
  press(PAD.RT); step(); press(PAD.RT, false); step();
  assert.equal(st.placing, 'archer');
  const n = g.towers.length;
  press(PAD.A); step(); press(PAD.A, false); step();
  assert.equal(g.towers.length, n + 1, 'A built a tower'); assert.ok(g.towerAt(st.cursor.x, st.cursor.y));
  // X upgrades the tower under the cursor
  g.gold += 500; const t0 = g.towerAt(st.cursor.x, st.cursor.y).tier;
  press(PAD.X); step(); press(PAD.X, false); step();
  assert.equal(g.towerAt(st.cursor.x, st.cursor.y).tier, t0 + 1);
  // Back starts the wave, Start pauses
  press(PAD.BACK); step(); press(PAD.BACK, false); step();
  assert.equal(g.phase, 'wave');
  press(PAD.START); step();
  assert.equal(paused, true);
  assert.equal(reader.used, true);
  // the pad goes away mid-wave: the run pauses (only if it was in use, and only mid-wave)
  pads = [null]; assert.equal(reader.disconnected(), true); assert.equal(reader.live, false);
  assert.equal(pauseOnPadLoss({ phase: 'wave', paused: false, over: false, used: true }), true);
  assert.equal(pauseOnPadLoss({ phase: 'build', paused: false, over: false, used: true }), false);
  assert.equal(pauseOnPadLoss({ phase: 'wave', paused: true, over: false, used: true }), false);
  assert.equal(pauseOnPadLoss({ phase: 'wave', paused: false, over: false, used: false }), false, 'a pad that was never pressed pauses nothing');
  // a broken getGamepads never throws into the frame loop
  assert.deepEqual(new PadReader({ getGamepads() { throw new Error('x'); } }).poll(0), []);
  assert.deepEqual(new PadReader(undefined).poll(0), []);
});

test('DEC-040: the battle polls the controller from its own frame loop only, and lets go of it when the run ends', () => {
  const play = read('src/ui/play.js');
  assert.match(play, /if \(this\.pad\) for \(const it of this\.pad\.poll\(t\)\) this\.padIntent\(it\);/);
  assert.match(play, /window\.addEventListener\('gamepadconnected'/); assert.match(play, /window\.addEventListener\('gamepaddisconnected'/);
  assert.match(play, /setRumble\(null\); this\.pad = null;/, 'destroy() drops the controller');
  for (const f of ['src/main.js', 'src/ui/home.js', 'src/ui/screens.js']) assert.doesNotMatch(read(f), /getGamepads/, f + ' never polls a pad');
});

test('DEC-044: the controller rumbles with the haptic events, and only with Vibration on', () => {
  const got = [];
  const gp = { vibrationActuator: { type: 'dual-rumble', playEffect: (type, o) => { got.push([type, o.duration]); return Promise.resolve(); } } };
  assert.equal(rumble(gp, 'boss'), true); assert.equal(got[0][0], 'dual-rumble'); assert.equal(got[0][1], rumbleSpec('boss').duration);
  assert.equal(rumble({}, 'boss'), false); assert.equal(rumble(gp, 'nonsense'), false);
  const kinds = [];
  setRumble((k) => kinds.push(k));
  try {
    setHaptics(true); buzz('build'); assert.deepEqual(kinds, ['build']);
    setHaptics(false); buzz('boss'); assert.deepEqual(kinds, ['build'], 'Vibration off: no rumble');
  } finally { setHaptics(true); setRumble(null); }
});

// ---------- DEC-038 / DEC-039: dialogs ----------
test('DEC-039: every dialog traps Tab and hands focus back to its opener, or to the dialog beneath when the opener is gone', () => {
  const live = (n) => ({ n, isConnected: true, focus() {} });
  const opener = live('opener'), under = live('under');
  assert.equal(returnTarget([opener, under]), opener);
  assert.equal(returnTarget([{ ...opener, isConnected: false }, under]), under, 'an opener that left with its dialog: the dialog on top');
  assert.equal(returnTarget([null, { ...under, disabled: true }]), null);
  assert.equal(returnTarget([]), null);
  const list = ['a', 'b', 'c'];
  assert.equal(trapTarget(list, 'c', false), 'a'); assert.equal(trapTarget(list, 'a', true), 'c');
  const dom = read('src/ui/dom.js');
  assert.match(dom, /new MutationObserver\(/, 'a dialog removed without close() still returns focus');
  assert.match(dom, /if \(done\) return; done = true;/, 'close() runs once');
  // the only aria-modal dialogs in the game are made by modal(), so all of them trap and return focus
  const files = ['src/main.js', ...['play', 'screens', 'home', 'warrior', 'commander', 'assault', 'dominion', 'local', 'modes', 'world', 'realm', 'season', 'howto', 'tutorial', 'profile', 'codex', 'loadout', 'works', 'together', 'supplies', 'prestige', 'hubs', 'living', 'herocontrols', 'install', 'update'].map((f) => `src/ui/${f}.js`)];
  for (const f of files) { let src; try { src = read(f); } catch { continue; } assert.doesNotMatch(src, /'aria-modal'/, f); }
});

test('DEC-038: in a dialog of choices, 1–9 move to a choice and Enter takes it', () => {
  assert.equal(pickIndex('1', 3), 0); assert.equal(pickIndex('3', 3), 2); assert.equal(pickIndex('4', 3), null);
  assert.equal(pickIndex('0', 3), null); assert.equal(pickIndex('a', 3), null); assert.equal(pickIndex('Enter', 3), null);
  const dom = read('src/ui/dom.js'), play = read('src/ui/play.js');
  assert.match(dom, /box\.querySelectorAll\('\[data-pick\]'\)/);
  assert.match(dom, /picks\[i\]\.focus\(/, 'a digit only moves the focus: Enter (or a tap) takes the choice');
  // boons, draft cards and encounter answers are marked as choices
  for (const fn of ['showBoons()', 'showDraft()', 'showEncounter(force = false)']) {
    const body = play.slice(play.indexOf('  ' + fn + ' {'), play.indexOf('\n  }\n', play.indexOf('  ' + fn + ' {')));
    assert.match(body, /'data-pick': true/, fn);
  }
});

test('DEC-055: the in-run key list is built from the keymap, so rebound keys show as bound', () => {
  const play = read('src/ui/play.js');
  const help = play.slice(play.indexOf('  showHelp() {'), play.indexOf('  onGameOver('));
  assert.match(help, /resolveKeymap\(this\.p\.settings\.keys\)/);
  assert.match(help, /actionLabel\(a\.id\)/);
  assert.doesNotMatch(help, /K\('Space'|K\('U'|K\('P'/, 'no fixed key letters left');
  assert.match(help, /t\('pad\.help'\)/);
});

test('the rebind screen sits in Settings › Controls, and new strings come through t()', () => {
  const sc = read('src/ui/screens.js');
  const controls = sc.slice(sc.indexOf('    controls: () => ['), sc.indexOf('    access: () => ['));
  assert.match(controls, /keyBindingsSection\(app\)/);
  assert.match(sc, /keysUi\?\.stopCapture\(\)/, 'leaving the tab or closing Settings stops listening for a key');
  const rb = read('src/ui/rebind.js');
  assert.match(rb, /window\.addEventListener\('keydown', onDown, true\)/, 'the capture comes before the dialog\'s Esc');
  assert.match(rb, /if \(!wrap\.isConnected\) \{ stop\(\); return; \}/, 'a capture never outlives its screen');
  for (const k of ['keys.title', 'keys.intro', 'keys.press', 'keys.conflict', 'keys.reset', 'pad.help', 'pad.lost', 'cursor.hint', 'cursor.menu']) assert.notEqual(t(k), k, k);
  assert.match(t('keys.conflict', { key: 'U', other: 'Upgrade' }), /U is already used by “Upgrade”/);
});

test('DEC-056 (already in 1.69): right-click backs out of placing, and a middle-drag turns the 3D view', () => {
  const play = read('src/ui/play.js');
  assert.match(play, /cv\.addEventListener\('contextmenu', \(e\) => \{ e\.preventDefault\(\); this\.cancel\(false\); \}/);
  assert.match(play, /if \(e\.button === 1 && this\.renderer\.setYaw\) \{ orbitX = e\.clientX;/);
  assert.match(play, /if \(orbitX != null && \(e\.buttons & 4\)\) \{ orbitBy\(e\.clientX - orbitX\)/);
});
