// v1.70.2 · B03 Accessibility & readability (DEC-061..091): colourblind palettes with patterns and shapes, text size,
// high contrast, reduced motion everywhere, screen-reader labels and announcements, tooltips, the flash guard, focus
// rings and the Hints setting. Pure parts are tested directly; DOM and canvas wiring by source contract.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CB_MODES, cbMode, PALETTES, paletteFor, OKABE_ITO, THREAT_STYLE, DMG_STYLE, STATUS_STYLE, BAR_STYLE, PATTERN_TILES, threatClass, dmgKind, hpBand,
  patternFor, setTileMaker, contrast, readsOn, fieldTokens, barTokens, HALO,
} from '../src/ui/palette.js';
import { TEXT_SIZES, textScale, hintOn, HINT_LEVELS, motionReduced, applyA11y } from '../src/ui/a11y.js';
import { ANNOUNCE, castleStep, Announcer, castleLine, bossLine } from '../src/ui/announce.js';
import { iconOnly, tipText } from '../src/ui/tips.js';
import { FLASH, FlashGuard, FX } from '../src/game/fx.js';
import { keepParticle } from '../src/game/fx3d.js';
import { qualityCaps } from '../src/game/quality.js';
import { BIOMES } from '../src/data/balance.js';
import { SETTINGS_SCHEMA, profileFrom, normalizeSettings } from '../src/meta/profile.js';
import { PROFILE_VERSION, migrateProfile } from '../src/core/migrate.js';
import { EN, t } from '../src/ui/i18n.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const fixture = (n) => JSON.parse(read(`tests/fixtures/${n}.json`));

// ---------- DEC-061 / 064: palettes ----------
test('palettes: Off plus three colourblind palettes built on Okabe-Ito; old on/off values map to a palette', () => {
  assert.deepEqual(CB_MODES, ['off', 'deuteranopia', 'protanopia', 'tritanopia']);
  assert.deepEqual(SETTINGS_SCHEMA.colorblind.values, CB_MODES);
  for (const m of CB_MODES) { assert.equal(paletteFor(m).id, m); assert.equal(paletteFor(m).cb, m !== 'off'); }
  assert.equal(cbMode(true), 'deuteranopia', 'the old switch, on'); assert.equal(cbMode(false), 'off'); assert.equal(cbMode('nope'), 'off'); assert.equal(cbMode(undefined), 'off');
  const oi = new Set(Object.values(OKABE_ITO).map((c) => c.toLowerCase()));
  for (const k of ['hpHigh', 'hpMid', 'hpLow']) assert.ok(oi.has(PALETTES.deuteranopia[k].toLowerCase()), `deuteranopia ${k} is an Okabe-Ito colour`);
  // every palette has every token the renderers read
  const keys = (o) => Object.keys(o).sort();
  for (const m of CB_MODES) {
    assert.deepEqual(keys(PALETTES[m]), keys(PALETTES.off), m);
    for (const g of ['threat', 'dmg', 'status']) assert.deepEqual(keys(PALETTES[m][g]), keys(PALETTES.off[g]), `${m}.${g}`);
  }
  // the classic look is unchanged in Off
  assert.equal(PALETTES.off.hpHigh, '#7fb24a'); assert.equal(PALETTES.off.boss, '#d9473b'); assert.equal(PALETTES.off.track, '#5a2a2a'); assert.equal(PALETTES.off.dmg.physical, '#ffdcd6');
  // within a palette the three health bands are different colours
  for (const m of CB_MODES) assert.equal(new Set([PALETTES[m].hpHigh, PALETTES[m].hpMid, PALETTES[m].hpLow]).size, 3, m);
});

// ---------- DEC-066: contrast and unique patterns ----------
test('contrast: every colourblind token reads 3:1 on every biome ground (directly or over its dark halo), bars 3:1 on their track', () => {
  assert.ok(Math.abs(contrast('#000000', '#ffffff') - 21) < 0.01); assert.equal(contrast('#777777', '#777777'), 1);
  for (const m of CB_MODES.filter((x) => x !== 'off')) {
    const P = PALETTES[m];
    for (const [name, col] of Object.entries(fieldTokens(P))) {
      for (const b of BIOMES) for (const ground of [b.grass, b.grass2, b.path, b.path2]) {
        assert.ok(readsOn(col, ground), `${m} ${name} ${col} on ${b.id} ${ground}: ${contrast(col, ground).toFixed(2)} (halo ${contrast(col, HALO).toFixed(2)} / ${contrast(HALO, ground).toFixed(2)})`);
      }
      assert.ok(contrast(col, HALO) >= 3, `${m} ${name} on its halo`);
    }
    for (const [name, col] of Object.entries(barTokens(P))) assert.ok(contrast(col, P.track) >= 3, `${m} ${name} on the bar track: ${contrast(col, P.track).toFixed(2)}`);
  }
});

test('patterns and shapes: unique per class in every table, and each one has a tile', () => {
  const uniq = (vals, what) => { const v = vals.filter((x) => x !== 'none'); assert.equal(new Set(v).size, v.length, what + ' share a pattern'); };
  uniq(Object.values(THREAT_STYLE).map((s) => s.pattern), 'threat classes');
  uniq(Object.values(THREAT_STYLE).map((s) => s.ring), 'threat rings');
  uniq(Object.values(DMG_STYLE).map((s) => s.pattern), 'damage types');
  uniq(Object.values(DMG_STYLE).map((s) => s.glyph).filter(Boolean), 'damage glyphs');
  uniq(Object.values(BAR_STYLE), 'health bands');
  uniq(Object.values(STATUS_STYLE).map((d) => DMG_STYLE[d].pattern), 'statuses');
  for (const id of [...Object.values(THREAT_STYLE).map((s) => s.pattern), ...Object.values(DMG_STYLE).map((s) => s.pattern), ...Object.values(BAR_STYLE)]) if (id !== 'none') assert.equal(typeof PATTERN_TILES[id], 'function', id);
  assert.equal(threatClass({ boss: true, air: true }), 'boss'); assert.equal(threatClass({ air: true }), 'air'); assert.equal(threatClass({ def: { armored: true } }), 'armour'); assert.equal(threatClass({ armor: 40 }), 'armour'); assert.equal(threatClass({ armor: 5 }), 'ground');
  assert.equal(dmgKind('magic'), 'magic'); assert.equal(dmgKind('storm'), 'magic'); assert.equal(dmgKind('fire'), 'fire'); assert.equal(dmgKind('poison'), 'poison'); assert.equal(dmgKind('physical'), 'physical'); assert.equal(dmgKind('true'), 'physical');
  assert.equal(hpBand(0.8), 'high'); assert.equal(hpBand(0.5), 'mid'); assert.equal(hpBand(0.26), 'mid'); assert.equal(hpBand(0.25), 'low');
});

test('patterns are made once per canvas and colour, then reused (no per-frame allocation)', () => {
  let tiles = 0;
  const tileCtx = () => ({ fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {} });
  setTileMaker(() => { tiles++; return { getContext: tileCtx }; });
  let made = 0;
  const ctx = { createPattern: () => ({ id: ++made }) }, ctx2 = { createPattern: () => ({ id: ++made }) };
  const a = patternFor(ctx, 'dots', '#fff');
  for (let i = 0; i < 500; i++) assert.equal(patternFor(ctx, 'dots', '#fff'), a, 'the same pattern every frame');
  assert.equal(made, 1); assert.equal(tiles, 1);
  patternFor(ctx, 'diag', '#fff'); patternFor(ctx, 'dots', '#000'); patternFor(ctx2, 'dots', '#fff');
  assert.equal(made, 4, 'one per id, colour and canvas');
  assert.equal(patternFor(ctx, 'none', '#fff'), null); assert.equal(patternFor(null, 'dots', '#fff'), null);
  // the renderers call patternFor (cached) and never createPattern themselves
  for (const f of ['src/game/render.js', 'src/game/render3d.js']) assert.ok(!/createPattern/.test(read(f)), f);
});

test('renderers read the palette: 2D bars, statuses, class rings and range rings; 3D selection, ghost and bars (DEC-061/062/065)', () => {
  const r = read('src/game/render.js'), r3 = read('src/game/render3d.js');
  assert.match(r, /set colorblind\(v\) \{ this\._cb = cbMode\(v\); this\.pal = paletteFor\(this\._cb\); \}/);
  assert.match(r, /patternFor\(ctx, BAR_STYLE\[band\], 'rgba\(0,0,0,0\.55\)'\)/, 'bars: banded colours plus a pattern');
  assert.match(r, /drawClassRing\(ctx, cls,/, 'a ring shape per foe class');
  assert.match(r, /DMG_STYLE\[STATUS_STYLE\[st\]\]\.pattern/, 'statuses patterned by damage type');
  assert.match(r, /ctx\.strokeStyle = ok \? P\.ok : P\.bad/, 'range ring');
  assert.ok(!/this\.colorblind \?/.test(r) && !/this\.colorblind \?/.test(r3), 'no boolean colourblind checks are left');
  assert.match(r3, /extends Renderer/, '3D bars, statuses and rings are the 2D ones, drawn over the models');
  assert.match(r3, /g\.strokeStyle = this\.pal\.select/); assert.match(r3, /g\.strokeStyle = this\.pal\.bad/); assert.match(r3, /ctx\.fillStyle = this\.pal\.boss/);
  assert.match(r3, /this\.pal\.cb && \(e\.shred > 0 \|\| threatClass\(e\) !== 'ground'\)/, '3D draws the overlay for class rings too');
  // DEC-063: the placement ghost has a tick or a cross as well as its colour, in 2D and 3D
  assert.match(r, /export function drawPlotGlyph/); assert.match(r, /drawPlotGlyph\(ctx, ts, this\.ghost\.x, this\.ghost\.y, this\.ghost\.ok, this\.pal\)/);
  assert.match(r3, /drawPlotGlyph\(g, ts, this\.ghost\.x, this\.ghost\.y, true, this\.pal\)/);
  // damage numbers: palette colour and a type glyph; the engine says the type (presentation only)
  const play = read('src/ui/play.js');
  assert.match(play, /const glyph = P\.cb && DMG_STYLE\[kind\]\.glyph/);
  assert.match(read('src/game/engine.js'), /this\.emit\('hit', \{ enemy: e, dmg: total, crit: o\.crit, hero: o\.hero, headshot: o\.headshot, type \}\)/);
  // every place that hands the setting to a renderer passes the palette id, never a boolean
  for (const f of ['src/ui/attract.js', 'src/ui/howto.js']) assert.ok(!/!!profile\.settings\.colorblind/.test(read(f)), f);
  // the wave strip: shapes already, and patterns in the colourblind palettes
  const css = read('css/polish.css');
  for (const k of ['boss', 'air', 'armour']) assert.match(css, new RegExp(`\\[data-colorblind\\] \\.wave-strip \\.ws\\.${k} \\{[^}]*background: (repeating|radial)`), k);
  assert.match(read('css/style.css'), /\[data-colorblind="tritanopia"\]/);
});

// ---------- save format ----------
test('save format: profile v3 → v4 turns the Colorblind switch into a palette (true → deuteranopia), and the new settings get defaults', () => {
  assert.ok(PROFILE_VERSION >= 4, 'v4 is where the palettes arrived (v1.70.5 moved on to v5)');
  const v3 = fixture('profile-1.70.1');
  assert.equal(v3.v, 3); assert.equal(v3.settings.colorblind, true);
  const { obj, from } = migrateProfile(v3);
  assert.equal(from, 3); assert.equal(obj.v, PROFILE_VERSION); assert.equal(obj.settings.colorblind, 'deuteranopia');
  assert.equal(v3.settings.colorblind, true, 'the input is not changed');
  assert.deepEqual(obj.settings.keys, v3.settings.keys, 'the 1.70.1 key bindings are kept');
  assert.equal(migrateProfile({ ...v3, settings: { ...v3.settings, colorblind: false } }).obj.settings.colorblind, 'off');
  assert.equal(migrateProfile({ ...v3, settings: { ...v3.settings, colorblind: 'tritanopia' } }).obj.settings.colorblind, 'tritanopia');
  assert.equal(migrateProfile({ ...v3, settings: { ...v3.settings, colorblind: 7 } }).obj.settings.colorblind, 'off');
  assert.equal(migrateProfile({ v: 3 }).obj.settings.colorblind, 'off', 'no settings at all');
  const p = profileFrom(v3);
  assert.equal(p.settings.colorblind, 'deuteranopia'); assert.equal(p.settings.reducedMotion, true); assert.deepEqual(p.settings.keys, { pause: ['o'], speed: ['g'] });
  assert.equal(p.settings.textSize, 'normal'); assert.equal(p.settings.highContrast, false); assert.equal(p.settings.hints, 'all'); assert.equal(p.settings.dmgSize, 'medium');
  // every older fixture: on → deuteranopia, off → off
  for (const [name, want] of [['profile-1.60', 'deuteranopia'], ['profile-1.66', 'off'], ['profile-1.69.2', 'off'], ['profile-1.70.0', 'off']]) assert.equal(profileFrom(fixture(name)).settings.colorblind, want, name);
  // a v4 save loads to itself; junk clamps
  assert.deepEqual(profileFrom(JSON.parse(JSON.stringify(p))), p);
  const s = normalizeSettings({ colorblind: true, textSize: 'huge', highContrast: 'yes', hints: 'many', dmgSize: 3 });
  assert.equal(s.colorblind, 'off', 'a bare boolean in a current save is not a palette'); assert.equal(s.textSize, 'normal'); assert.equal(s.highContrast, false); assert.equal(s.hints, 'all'); assert.equal(s.dmgSize, 'medium');
});

// ---------- DEC-067 / 068: text size and high contrast ----------
test('text size scales every rem font size by --text-scale, separately from Interface size', () => {
  assert.deepEqual(TEXT_SIZES, { normal: 1, large: 1.15, larger: 1.3 }); assert.equal(textScale('large'), 1.15); assert.equal(textScale('x'), 1);
  for (const f of ['css/style.css', 'css/polish.css']) {
    const css = read(f);
    const bare = [...css.matchAll(/font-size:\s*[0-9.]+rem/g), ...css.matchAll(/font:\s*(?:italic |normal )?(?:\d+ )?[0-9.]+rem/g)];
    assert.equal(bare.length, 0, `${f}: every rem font size goes through --text-scale (${bare.slice(0, 3).map((m) => m[0])})`);
  }
  assert.match(read('css/style.css'), /--text-scale: 1;/);
  assert.match(read('css/style.css'), /font-size: calc\(16px \* var\(--ui-scale\)\)/, 'Interface size still scales the whole page');
  const props = {}, root = { dataset: {}, style: { setProperty: (k, v) => { props[k] = v; } } };
  applyA11y(root, { textSize: 'larger', highContrast: true, colorblind: 'protanopia', reducedMotion: false }, { matchMedia: () => ({ matches: false }) });
  assert.equal(props['--text-scale'], '1.3'); assert.equal(root.dataset.textSize, 'larger'); assert.equal(root.dataset.contrast, 'high'); assert.equal(root.dataset.colorblind, 'protanopia'); assert.equal(root.dataset.reducedMotion, 'false');
  applyA11y(root, { textSize: 'weird', colorblind: true }, {});
  assert.equal(props['--text-scale'], '1'); assert.equal(root.dataset.colorblind, 'deuteranopia'); assert.equal(root.dataset.contrast, 'normal');
  assert.match(read('src/main.js'), /applyA11y\(root, s\)/);
});

test('high contrast: brighter text on solid panels, at least 7:1 for text and 4.5:1 for secondary text', () => {
  const css = read('css/polish.css');
  const block = /:root\[data-contrast="high"\] \{([^}]*)\}/.exec(css)[1];
  const v = (name) => new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(block)[1];
  for (const bg of ['enamel', 'enamel-2', 'enamel-3', 'night']) {
    assert.ok(contrast(v('text'), v(bg)) >= 7, `text on ${bg}`);
    assert.ok(contrast(v('muted'), v(bg)) >= 4.5, `muted on ${bg}`);
  }
  for (const sel of ['#hud', '.toast', '.btn', '.hud-stat', '.bar']) assert.ok(css.includes(`:root[data-contrast="high"] ${sel}`), sel);
});

// ---------- DEC-069 / 070 / 071: reduced motion ----------
test('reduced motion: the setting or the device; every JS animation asks motionReduced(), CSS stops the rest', () => {
  assert.equal(motionReduced({ reducedMotion: true }, {}), true);
  assert.equal(motionReduced({ reducedMotion: false }, { matchMedia: (q) => ({ matches: q === '(prefers-reduced-motion: reduce)' }) }), true, 'the device asks');
  assert.equal(motionReduced({ reducedMotion: false }, { matchMedia: () => ({ matches: false }) }), false);
  assert.equal(motionReduced({}, { matchMedia() { throw new Error('x'); } }), false);
  // nobody reads the raw setting to decide on an animation any more (the settings toggle and a11y.js are the only readers)
  for (const f of ['src/ui/play.js', 'src/ui/screens.js', 'src/ui/season.js', 'src/ui/supplies.js', 'src/ui/ambient.js', 'src/ui/assault.js', 'src/ui/realm-tour.js', 'src/ui/howto.js', 'src/ui/attract.js', 'src/main.js']) {
    const src = read(f).replace(/toggle\('Reduced motion', 'reducedMotion'/g, '');
    assert.ok(!/settings\.reducedMotion|s\.reducedMotion/.test(src), `${f} asks motionReduced()`);
  }
  const play = read('src/ui/play.js');
  assert.match(play, /hurtFlash\(k = 0\.6\) \{\n\s+if \(motionReduced\(this\.p\.settings\)\) return;/, 'no red edge pulse');
  assert.match(play, /motionReduced\(this\.p\.settings\) \|\| document\.hidden/, 'no flying coins');
  assert.match(read('src/ui/screens.js'), /if \(m && !motionReduced\(p\.settings\)\) countUp\(/, 'DEC-070: no count-up on the summary');
  const css = read('css/polish.css');
  assert.match(css, /\[data-reduced-motion="true"\] \*, \[data-reduced-motion="true"\] \*::before, \[data-reduced-motion="true"\] \*::after \{ animation: none !important; transition: none !important; \}/, 'banners do not slide, nothing animates');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\[data-reduced-motion="true"\] \* \{ scroll-behavior: auto !important; \}/);
});

test('reduced motion in 3D: no camera shake, a quarter of the particles, no day/night sweep (DEC-071)', () => {
  const on = qualityCaps('high', { reduced: true }), off = qualityCaps('high');
  assert.equal(on.cameraShake, false); assert.equal(on.particleScale, 0.25); assert.equal(on.dayNight, false);
  assert.equal(off.cameraShake, true); assert.equal(off.particleScale, 1); assert.equal(off.dayNight, true);
  assert.equal(qualityCaps('low').dayNight, false, 'Light never sweeps either');
  let kept = 0; for (let n = 1; n <= 400; n++) if (keepParticle(n, 0.25)) kept++;
  assert.equal(kept, 100, 'a quarter');
  for (let n = 1; n <= 50; n++) assert.equal(keepParticle(n, 1), true);
  const r3 = read('src/game/render3d.js'), fx3 = read('src/game/fx3d.js');
  assert.match(r3, /const \[shx, shy\] = caps\.cameraShake \? fx\.shakeOffset\(\) : \[0, 0\];/);
  assert.match(r3, /this\.fx3\.particleScale = caps\.particleScale;/);
  assert.match(fx3, /if \(this\.sparse && !keepParticle\(/);
  assert.match(fx3, /\[this\.fire, this\.smoke, this\.debris, this\.spark, this\.motes, this\.notes, this\.rubble\]\) \{ p\.sparse = true;/);
  // 2D: the shake never starts
  const fx = new FX(); fx.reduced = true; fx.shake(0.5, 1); assert.deepEqual(fx.shakeOffset(), [0, 0]);
});

// ---------- DEC-072 / 073: screen readers ----------
test('announcements: keep health at 75/50/25% and boss arrivals, at most one every 3 seconds, the newest (and a boss first) kept', () => {
  assert.equal(ANNOUNCE.gap, 3); assert.deepEqual(ANNOUNCE.castleSteps, [75, 50, 25]);
  assert.equal(castleStep(1, 0.8), null); assert.equal(castleStep(0.8, 0.75), 75); assert.equal(castleStep(0.76, 0.4), 50, 'a big hit says the lowest step crossed');
  assert.equal(castleStep(0.9, 0.2), 25); assert.equal(castleStep(0.5, 0.6), null, 'healing says nothing'); assert.equal(castleStep(0.5, 0.5), null);
  assert.equal(castleStep(0.6, 0.76), null); assert.equal(castleStep(0.76, 0.74), 75, 'healed past a step and fell again: said again');
  let now = 10; const timers = [];
  const el = { textContent: '' };
  const a = new Announcer(el, { now: () => now, schedule: (fn, ms) => { timers.push({ fn, at: now + ms / 1000 }); return timers.length; }, cancel: () => {} });
  const run = () => { for (const tm of timers.splice(0)) { now = Math.max(now, tm.at); tm.fn(); } };
  assert.equal(a.say(castleLine(75)), true); assert.equal(el.textContent, 'Keep at 75 percent health');
  now = 10.5; assert.equal(a.say(castleLine(50)), false, 'too soon: waits');
  now = 11; assert.equal(a.say(bossLine('The Lich'), 2), false);
  now = 11.2; a.say(castleLine(25), 1);   // a lower priority line does not push the boss out
  assert.equal(el.textContent, 'Keep at 75 percent health');
  run();
  assert.equal(now, 13); assert.equal(el.textContent, 'Boss arriving: The Lich', 'the waiting boss line, three seconds after the last');
  assert.deepEqual(a.said, ['Keep at 75 percent health', 'Boss arriving: The Lich'], 'never two inside three seconds');
  now = 20; assert.equal(a.say(castleLine(25)), true);
  a.stop(); assert.equal(el.textContent, '');
  // a stream of 100 lines over 9 seconds says at most 4
  const b = new Announcer(null, { now: () => now, schedule: (fn, ms) => { timers.push({ fn, at: now + ms / 1000 }); return 1; }, cancel: () => {} });
  now = 100; for (let i = 0; i < 100; i++) { now = 100 + i * 0.09; b.say('line ' + i); for (const tm of timers.slice()) if (tm.at <= now) { timers.splice(timers.indexOf(tm), 1); tm.fn(); } }
  assert.ok(b.said.length <= 4, String(b.said.length));
  for (let i = 1; i < b.said.length; i++) assert.notEqual(b.said[i], b.said[i - 1]);
});

test('the run wires the announcer and labels the HUD for screen readers (DEC-072/073)', () => {
  const html = read('index.html'), play = read('src/ui/play.js');
  assert.match(html, /<div id="sr-alerts" class="sr-only" aria-live="polite" aria-atomic="true"><\/div>/);
  assert.match(play, /this\.sr = new Announcer\(document\.getElementById\('sr-alerts'\)\)/);
  assert.match(play, /const step = castleStep\(this\.castleSeen \?\? 1, f\); this\.castleSeen = f;/);
  assert.match(play, /this\.sr\.say\(bossLine\(/);
  assert.match(play, /this\.sr\?\.stop\(\);/, 'nothing is said after the run ends');
});

// ---------- DEC-075: tooltips ----------
test('tooltips: icon-only controls get their name on keyboard focus, long press or tap', () => {
  for (const s of ['❚❚', '⟲', '✕', '🔇', '⛁ 120', '120', '★3', '', '⚔ 4']) assert.equal(iconOnly(s), true, s);
  for (const s of ['Start wave', '🌄 3D Hero', 'Auto', 'Ok', 'Sí', 'Ελ']) assert.equal(iconOnly(s), false, s);
  const el = (tag, attrs, text) => ({ tagName: tag.toUpperCase(), textContent: text, getAttribute: (k) => attrs[k] ?? null });
  assert.equal(tipText(el('button', { 'aria-label': 'Pause menu' }, '❚❚')), 'Pause menu');
  assert.equal(tipText(el('button', { title: 'Close' }, '✕')), 'Close');
  assert.equal(tipText(el('button', { 'aria-label': 'Start the wave' }, 'Start wave')), null, 'a worded button needs no tip');
  assert.equal(tipText(el('div', { 'data-tip': 'Gold' }, '⛁ 5')), 'Gold');
  assert.equal(tipText(el('div', { 'aria-label': 'x' }, '⛁')), null, 'not a control');
  assert.equal(tipText(el('div', { role: 'menuitem', 'aria-label': 'Archer Tower, 70' }, '70')), 'Archer Tower, 70');
  const tips = read('src/ui/tips.js');
  assert.match(tips, /matches\(':focus-visible'\)/, 'keyboard focus shows it');
  assert.match(tips, /e\.pointerType === 'mouse'/, 'mouse keeps the title tooltip; touch holds');
  assert.match(tips, /if \(swallow\) \{ swallow = false; e\.preventDefault\(\); e\.stopPropagation\(\); return; \}/, 'a long press does not also press');
  assert.match(tips, /setAttribute\('role', 'tooltip'\)/); assert.match(tips, /aria-describedby/);
  assert.match(tips, /e\.key === 'Escape'/);
  assert.match(read('src/main.js'), /installTips\(\);/);
  assert.match(read('src/ui/play.js'), /'data-tip': t\('tip\.gold'\), tabindex: '0'/, 'the gold counter can be reached and tapped');
});

// ---------- DEC-082: photosensitivity ----------
test('flash guard: never more than three big flashes in any second (WCAG 2.3.1)', () => {
  assert.equal(FLASH.maxPerSec, 3);
  const g = new FlashGuard();
  let ok = 0; for (let i = 0; i < 20; i++) if (g.allow(i * 0.05)) ok++;
  assert.equal(ok, 3, 'twenty in one second: three');
  assert.equal(g.allow(1.0), true, 'a new second');
  // any window of one second, across a long stream at 60 per second
  const g2 = new FlashGuard(), at = [];
  for (let i = 0; i < 600; i++) if (g2.allow(i / 60)) at.push(i / 60);
  for (let i = 3; i < at.length; i++) assert.ok(at[i] - at[i - 3] >= 1 - 1e-9, `flash ${i} is a second after flash ${i - 3}`);
  // FX: big flashes are rate-limited, small ones (a cannon shell's spark) are not
  const fx = new FX();
  for (let i = 0; i < 10; i++) fx.flash(5, 5, 16, '#fff');
  assert.equal(fx.flashes.length, 3);
  for (let i = 0; i < 10; i++) fx.flash(5, 5, 0.6, '#fff');
  assert.equal(fx.flashes.length, 13);
  fx.update(1.01); for (let i = 0; i < 10; i++) fx.flash(5, 5, 4, '#fff');
  assert.equal(fx.flashes.filter((f) => f.r === 4).length, 3, 'three more in the next second');
  assert.ok(fx.flashes.every((f) => f.life >= 0.3), 'and none is a quick blink');
  const play = read('src/ui/play.js');
  assert.match(play, /if \(!this\.vigGuard\.allow\(performance\.now\(\) \/ 1000\)\) return;/, 'the red edge pulse');
  assert.match(read('src/game/fx3d.js'), /if \(!this\.flashGuard\.allow\(performance\.now\(\) \/ 1000\)\) return;/, 'the 3D lightning flare');
});

// ---------- DEC-089: focus rings ----------
test('every button, card and focusable element shows a focus ring for the keyboard', () => {
  const css = read('css/style.css');
  assert.match(css, /:where\(button, a, \[role="button"\], \[role="tab"\], \[role="menuitem"\], \[tabindex\], input, select, textarea, summary, \.card, \.plaque, \.mode-tile\):focus-visible \{ outline: 3px solid var\(--focus, #ffd666\); outline-offset: 2px; box-shadow: 0 0 0 6px rgba\(0, 0, 0, \.85\); \}/);
  // nothing switches a button's ring off
  for (const f of ['css/style.css', 'css/polish.css']) for (const m of read(f).matchAll(/([^{}]+)\{[^}]*outline:\s*(none|0)[;\s}]/g)) {
    const sel = m[1].trim();
    assert.ok(!/(^|,\s*)(button|\.btn|\.tbtn|\.abil|\.qb-btn|\.opt)\b[^,]*:focus/.test(sel), `${f}: ${sel}`);
  }
  assert.ok(contrast('#ffd666', '#000000') >= 3, 'the ring against its dark edge');
});

// ---------- DEC-091: hints ----------
test('Hints: Off, Some (only marks on the field) and All (default), shared by every hint', () => {
  assert.deepEqual(HINT_LEVELS, ['off', 'some', 'all']); assert.equal(SETTINGS_SCHEMA.hints.def, 'all', '1.70.1 showed every hint');
  assert.equal(hintOn({ hints: 'all' }), true); assert.equal(hintOn({ hints: 'all' }, 'field'), true);
  assert.equal(hintOn({ hints: 'some' }), false); assert.equal(hintOn({ hints: 'some' }, 'field'), true);
  assert.equal(hintOn({ hints: 'off' }), false); assert.equal(hintOn({ hints: 'off' }, 'field'), false);
  assert.equal(hintOn({}), true); assert.equal(hintOn(null, 'field'), true);
  const r = read('src/game/render.js'), r3 = read('src/game/render3d.js'), play = read('src/ui/play.js');
  assert.match(r, /if \(this\.hints !== 'off'\) drawPathFlow/); assert.match(r, /if \(this\.hints !== 'off'\) for \(const t of game\.towers\) if \(upgradeReady/);
  assert.match(r3, /if \(this\.hints !== 'off'\) drawPathFlow/); assert.match(r3, /this\.hints !== 'off' && upgradeReady/);
  for (const k of ['seenTips.has(id) && hintOn(', 'heldHinted && hintOn(', 'cursorHinted && hintOn(', "if (hintOn(this.p.settings)) kids.push(h('span', { class: 'tip' }"]) assert.ok(play.includes(k), k);
  assert.match(play, /'colorblind', 'hints', 'noWeatherFx'/, 'switching views keeps the setting');
  assert.match(read('src/main.js'), /r\.hints = s\.hints;/);
});

// ---------- settings screen ----------
test('Accessibility tab: palette, text size, high contrast, reduced motion, hints and damage number size; strings through t()', () => {
  const sc = read('src/ui/screens.js');
  const access = sc.slice(sc.indexOf('access: () => ['), sc.indexOf('account: () => ['));
  for (const k of ['colorblind', 'textSize', 'highContrast', 'reducedMotion', 'hints', 'dmgSize', 'bigControls', 'shake']) assert.match(access, new RegExp(`'${k}'`), k);
  assert.match(access, /seg\(t\('a11y\.colorblind'\), 'colorblind', CB_OPTS/);
  for (const k of Object.keys(EN).filter((x) => x.startsWith('a11y.') || x.startsWith('sr.') || x.startsWith('tip.'))) assert.notEqual(t(k), k);
  for (const m of CB_MODES) { assert.ok(EN['a11y.cb.' + m]); assert.ok(EN['a11y.cb.' + m + '.hint']); }
  for (const v of ['off', 'some', 'all']) { assert.ok(EN['a11y.hints.' + v]); assert.ok(EN['a11y.hints.' + v + '.hint']); }
  for (const v of ['normal', 'large', 'larger']) assert.ok(EN['a11y.text.' + v]);
  for (const v of SETTINGS_SCHEMA.dmgSize.values) assert.ok(EN['a11y.dmg.' + v]);
  assert.match(read('src/ui/play.js'), /const DMG_SIZE = \{ small: 0\.8, medium: 1, large: 1\.3 \};/);
});

test('new modules are precached for offline play', () => {
  const sw = read('sw.js');
  for (const m of ['src/ui/palette.js', 'src/ui/a11y.js', 'src/ui/announce.js', 'src/ui/tips.js']) assert.ok(sw.includes(m), m);
});
