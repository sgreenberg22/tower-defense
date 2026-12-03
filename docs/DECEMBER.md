# December update — v1.70.0 · Phase 1 backlog

**Goal.** Ship one coherent December release for Bastion Siege: new content (biomes, factions, towers, maps), new modes, clearer in-run information, real accessibility (keyboard, gamepad, colourblind patterns, text size), a weekly Renown shop, and the groundwork for replays and clan wars — without breaking a single save or a phone frame budget.

**Ground rules** (every entry obeys them):

- No build step and no new runtime dependencies: plain ES modules, Canvas 2D, the vendored three.js under `vendor/`.
- Saves are versioned and tested: any shape change goes through `src/core/migrate.js` (DEC-001) with an old-save fixture test.
- Determinism: Daily, weekly and seeded runs draw only from `src/core/rng.js` (`Rng`, `seedFor`, new `fork`); no `Math.random` in sim code.
- Balance lives in `src/data/balance.js`. Every new tower, foe, biome, map or mode records a `tools/sim.mjs` / `tools/modesim.mjs` result in `docs/sim/`.
- Any new ranked board gets server validation in `functions/api/[[path]].js` (`validateModeRun` style) and a smoke test in `tests/api.smoke.mjs`.
- Phones first: 45 fps target on a mid phone; 3D extras sit behind the Graphics setting (Light / Balanced / Full) and Reduced motion.
- Offline must work: the shell is cached by `sw.js`; nothing new needs the network to play. No per-frame network calls, no D1 writes per tick.

**Definition of done** (per entry): works with touch **and** keyboard; no console errors; has a test under `tests/`; balance changes have a recorded sim; old saves load; offline works; no per-frame network; no D1 writes per tick. Anything that cannot meet this was cut or reduced to a spike document (live co-op: DEC entry "Live co-op spike"; server re-simulation: "replay spike").

**Columns.** Status `DUPLICATE-of X` means the entry *is* open item X in `IMPROVEMENTS.md` (not re-proposed). Tier MUST = needed for 1.70.0; STRETCH = ship if the batch has room. Size S ≈ ≤½ day, M ≈ 1–2 days, L ≈ 3+ days.

## What already exists (checked in the source, 1.69.2)

Do not rebuild these. December entries extend them where noted.

| Area | Suggested idea | What the code already has | Where |
|---|---|---|---|
| Towers | Alchemist | **No Alchemist tower.** "Alchemist's Flasks" is a hero *weapon* (fire/acid/frost in turn, Keep unlock `unlock_flasks`) and "A Traveling Alchemist" is a run *encounter* (+15% weapon damage). | `src/data/balance.js` (KEEP `unlock_flasks`), `src/game/engine.js` (flask effects), `src/game/living.js` (ENCOUNTERS.alchemist), `src/ui/herocontrols.js` |
| Towers | Lighthouse | **No Lighthouse tower.** "Rivermouth Lighthouse" is a Sea Siege map with a lighthouse plot; achievement "Keeper of the Light". | `src/game/maps.js` (`rivermouth`), `src/meta/achievements.js` |
| Towers | Bell Tower | **No Bell Tower.** "Bell of Thunder" is a hero *weapon* (cone toll, stun); `Fx3D.bell` draws its cone. | `src/data/balance.js` WEAPONS.bell, `src/game/engine.js` `bellToll`, `src/game/fx3d.js` |
| Towers | Siege Golem | **No movable tower.** "Stone Golem" is a foe (400 HP tank). Towers cannot move today. | `src/data/balance.js` ENEMIES.golem |
| Towers | Roster | 18 towers: archer, cannon, mage, flak, mint, firetrap, ballista, barracks, catapult, artillery, tesla, frost, obelisk, venom, sanctum, gatling, voidwell, trebuchet (DESIGN.md still says 13). Caps in `TOWER_CAP`. | `TOWER_ORDER` in `src/data/balance.js`; `TOWER_CAP` in `src/game/modes.js` |
| Heroes | Ranger / Mage / Engineer with cooldown abilities | Warrior mode has **4 classes with cooldown skills + fury**: Knight (Shield Charge/Whirlwind), Berserker (Leap Slam/Bloodrage), **Ranger** (Volley/Arrow Storm), **Battlemage** (Frost Nova/Meteor Storm). Commander mode has 3 doctrines with Ultimates and aimed commands. Castle arts already include Arrow Rain (volley), Field Repairs (mend) and Meteor on cooldowns. **Engineer** exists only as a Garrison troop and as Commander's auto-builders, not a hero class. | `src/game/champion.js` `CHAMP_CLASSES`; `src/game/commander.js` `DOCTRINES`; `ABILITIES` in `src/data/balance.js`; `TROOPS.engineer` |
| Modes | Boss Rush | **Exists** as a local mode with its own `bossrush` board. | `BOSSRUSH` in `src/game/modes.js`; `EXTRA.bossrush` in `src/ui/local.js`; board list in `functions/api/[[path]].js` |
| Modes | Blind Siege (fog of war) | **Fog of War** run modifier (`MODIFIERS.fog`, ×1.3 score) and **Night Siege** mode (towers only see lit foes) already exist; `Game.isVisible` handles it. Blind Siege below is a thin mode on top, not a new fog system. | `src/data/balance.js` MODIFIERS.fog; `src/game/engine.js` `isVisible`; `NIGHT` in `src/game/modes.js` |
| Modes | Mirror | No Mirror mode. "Mirror Vale" is a map (keep in the middle, three sides) and "Mirror Mage" is a foe. | `src/game/maps.js` `mirror`; ENEMIES.mirror |
| Modes | Practice | No sandbox (CL-32 open). Weekly modes on non-weekly maps already run as unranked "practice", and Sprint shows a Practice tag. | `src/game/modes.js` `modeSeedFor`; `src/ui/modes.js` |
| Modes | Others present | Local modes: hero, siege (Daily Siege), bossrush, draft, night, duo, sudden, boonstorm, trials (10), assault, raid, conquest, blitz, dominion, warrior, warlord, warassault, seasiege. Ranked: warfront, gauntlet, endurance, laststand, sprint (4 levels). | `LOCAL_MODES`, `MODE_IDS` in `src/game/modes.js` |
| Levels | Hand-made maps / generator | 20 maps: 14 hand-made land (meadow, twin, cross, coil, bog, spine, hive, fork, ravine, hamlet, frostmere, bridge, mirror, cinder), 2 **seeded procedural** (The Frontier, The Wilds), 4 sea. No share *codes* for generated maps; friend challenge links carry seed+map. | `src/game/maps.js` MAPS, `buildMap`; `challengeCard` in `src/ui/screens.js` |
| Biomes | Sky Islands / Foundry / Sunken City | None of these. Five wave biomes cycle every 25 waves (Meadow, Dunes, Frostlands, Ashlands, Shadowfen) with weather hazards (sandstorm, blizzard, meteors, stealth). Changing that cycle would change every ranked seed, so December biomes attach to maps instead. | `BIOMES`, `WEATHER` in `src/data/balance.js` |
| Factions | Faction rosters + bosses | No factions. Closest: `THREATS` themed groups (Shield Wall, Underground, Phantom March, Raiding Party, Warband, Siege Engines, Stone Flight…), weekly `WARLORDS` with twists, and 11 bosses (Warlord, Titan, Dragon, Lich, Hydra, Frost Giant, Pit Fiend, Wraith King, Beastmaster, Great Trebuchet, Elder Oak). | `THREATS`, `BOSSES` in `src/data/balance.js`; `WARLORDS` in `src/game/living.js` |
| Graphics | Day/night, damage stages | No day/night cycle (Night Siege is a static night). 2D castle has **two** damage stages (cracks at >30% lost, rubble at >60%); 3D only adds smoke above 50% lost. Graphics setting is Light/Full (2 steps); 3D already honours Reduced motion for shadows/weather. | `src/game/castle-art.js` ~l.145; `src/game/render3d.js` ~l.616; `settings.quality` |
| Settings | Accessibility | Settings: master/sfx/music/mute, Graphics, Damage numbers, Interface size (`uiScale` 0.85–1.3), Realm theme, Screen shake, Vibration, **Reduced motion**, **Colorblind palette** (boolean; only recolours health bars and the slow tint), Keep building, **Large controls**, Dominion turn warning. No text size, high contrast, per-category audio, gamepad or rebinding. Keyboard shortcuts exist but are fixed (Space, P, B, V, Y, arrows, H/?, N, F, U, S, R, W, G, D, A, M; arts Q E Z X C V). | `defaultProfile` in `src/meta/profile.js`; `settingsModal` in `src/ui/screens.js`; `onKey` in `src/ui/play.js` ~l.2125 |
| Saves | Versioned saves | Profile carries `v: 1` but there is **no migration framework**: `loadProfile` merges defaults and patches a few fields inline (Banner→Artillery). Run saves `bastion.run.v1` have no version field. | `src/meta/profile.js` `loadProfile`, `saveRun` |
| Meta | Renown shop, skins, themes | Cosmetics catalog: 25 castle styles, 21 tower styles (`skin`), 24 trails, 23 kill effects, 11 hero outfits, sold at **fixed** prices in the Keep's Wardrobe branch; 16 Realm themes (6 seasonal). **No weekly rotating shop.** | `COSMETICS` in `src/meta/achievements.js`; KEEP wardrobe in `src/data/balance.js`; `THEME_CATALOG` in `src/data/events.js` |
| Meta | Season Road | Exists (v1.69): monthly 30-tier track, Season XP from every mode, Laurels past tier 30, titles. No weekly challenges or cosmetic tier rewards. | `src/meta/season.js`, `src/ui/season.js` |
| Events | Winter Watch | "Frostfair" seasonal event already runs Dec 10–Jan 3 with castle/trail/kill/skin rewards and a winter theme. No snowball weapon or frozen paths. | `EVENTS` in `src/data/events.js` |
| Social | Clan wars / replays | Clans, World Siege, Daily Rally, friends, gifts exist. No clan wars, no input recording or replay anywhere. | `functions/api/[[path]].js`, `src/ui/world.js` |
| A11y | Screen reader | Polite `aria-live` regions for wave banner and toasts (UX-05 done), dialogs named, a11y source-contract tests exist; gamepad support: none (`getGamepads` absent). | `index.html`, `tests/a11y.test.mjs` |

## Backlog

437 entries: 266 NEW, 171 DUPLICATE (of open IMPROVEMENTS items), 150 MUST, 287 STRETCH.

| ID | Theme | Description | Files (likely) | Size | Deps | Status | Tier | Batch |
|---|---|---|---|---|---|---|---|---|
| DEC-001 | Foundation | Save-schema versioning: `src/core/migrate.js` with ordered `v→v+1` steps; profile goes v1→v2 | `src/core/migrate.js`, `src/meta/profile.js`, `tests/dec-migrate.test.mjs` | L | — | DUPLICATE-of TX-11 | MUST ✓ | B01 |
| DEC-002 | Foundation | Fold the ad-hoc `loadProfile` patches (War Banner→Artillery, default cosmetics) into migration step 1→2 | `src/core/migrate.js`, `src/meta/profile.js` | M | DEC-001 | NEW | MUST ✓ | B01 |
| DEC-003 | Foundation | Run saves (`bastion.run.v1` and slots) carry `v`; unknown future versions are discarded with one calm toast | `src/meta/profile.js`, `src/core/migrate.js`, `src/main.js` | M | DEC-001 | NEW | MUST ✓ | B01 |
| DEC-004 | Foundation | Old-save fixtures: profiles and run saves captured from 1.60, 1.66 and 1.69.2 shapes | `tests/fixtures/`, `tests/dec-migrate.test.mjs` | S | DEC-001 | NEW | MUST ✓ | B01 |
| DEC-005 | Foundation | Test: every fixture loads, migrates, round-trips save→load unchanged, and a corrupt save falls back to defaults | `tests/dec-migrate.test.mjs` | S | DEC-004 | NEW | MUST ✓ | B01 |
| DEC-006 | Foundation | Settings schema table (key, type, default, min/max) replaces the inline defaults; values clamped on load | `src/meta/profile.js` | M | DEC-001 | NEW | MUST ✓ | B01 |
| DEC-007 | Foundation | Test: out-of-range or unknown settings clamp to defaults; v1 saves gain every new December setting | `tests/dec-settings.test.mjs` | S | DEC-006 | NEW | MUST ✓ | B01 |
| DEC-008 | Foundation | `rng.js`: `Rng.fork(label)` gives independent deterministic sub-streams (mapgen, factions, shop, floods) | `src/core/rng.js`, `tests/dec-rng.test.mjs` | S | — | NEW | MUST ✓ | B01 |
| DEC-009 | Foundation | `rng.js`: `int(lo,hi)`, `weighted(list)`, `shuffle(arr)` helpers on `Rng` with unit tests | `src/core/rng.js`, `tests/dec-rng.test.mjs` | S | — | NEW | MUST ✓ | B01 |
| DEC-010 | Foundation | Determinism test: same seed+label gives an identical 10k-draw sequence; forks do not disturb the parent stream | `tests/dec-rng.test.mjs` | S | DEC-008 | NEW | MUST ✓ | B01 |
| DEC-011 | Foundation | Grep-test: no `Math.random` in sim code paths of `src/game/engine.js`/`waves.js`/`modes.js` (presentation whitelist) | `tests/dec-rng.test.mjs`, `src/game/engine.js` | M | DEC-010 | NEW | MUST ✓ | B01 |
| DEC-012 | Foundation | `rng.js`: 8-char Crockford base32 short codes with a check char for seeds and generated maps | `src/core/rng.js`, `tests/dec-rng.test.mjs` | S | — | NEW | MUST ✓ | B01 |
| DEC-013 | Foundation | Settings modal split into tabs: Sound, Display, Controls, Accessibility, Account (touch + keyboard tabs) | `src/ui/screens.js`, `css/style.css` | M | DEC-006 | NEW | MUST ✓ | B01 |
| DEC-014 | Foundation | Accessibility tab gathers existing toggles (Reduced motion, Colorblind, Large controls, Screen shake) | `src/ui/screens.js` | S | DEC-013 | NEW | MUST ✓ | B01 |
| DEC-015 | Foundation | First run only: default Reduced motion from `prefers-reduced-motion`; never overrides a saved choice | `src/meta/profile.js`, `src/main.js` | S | DEC-006 | NEW | MUST ✓ | B01 |
| DEC-016 | Foundation | Graphics setting gains three steps (Light, Balanced, Full); all new 3D extras gate on Full | `src/ui/screens.js`, `src/game/render3d.js`, `src/meta/profile.js` | M | DEC-006 | NEW | MUST ✓ | B01 |
| DEC-017 | Foundation | Test: Light/Balanced never enable shadows, weather particles or December 3D extras | `tests/dec-quality.test.mjs` | S | DEC-016 | NEW | MUST ✓ | B01 |
| DEC-018 | Foundation | `DEC_FLAGS` feature-flag table in `balance.js` so unfinished December content ships dark | `src/data/balance.js` | S | — | NEW | MUST ✓ | B01 |
| DEC-019 | Foundation | Content contract test: every tower/foe/boss id has name, desc, 2D sprite, 3D fallback and codex entry | `tests/content.test.mjs` | M | — | NEW | MUST ✓ | B01 |
| DEC-020 | Foundation | Test: `sw.js` precache list plus network-first fallback cover every module the shell imports | `sw.js`, `tests/dec-offline.test.mjs` | S | — | NEW | MUST ✓ | B01 |
| DEC-021 | Foundation | Offline harness: 30-wave engine run with `fetch` stubbed to throw finishes with no errors | `tests/dec-offline.test.mjs` | S | — | NEW | MUST ✓ | B01 |
| DEC-022 | Foundation | Test: `Game.step` never touches `src/net/api.js` (spy) — no per-frame network calls | `tests/dec-offline.test.mjs` | S | — | NEW | MUST ✓ | B01 |
| DEC-023 | Foundation | `tools/sim.mjs --json` emits a machine-readable result for recording | `tools/sim.mjs` | S | — | NEW | MUST ✓ | B01 |
| DEC-024 | Foundation | `docs/sim/` results log + `tools/simrecord.mjs` that appends a dated row per DEC entry | `tools/simrecord.mjs`, `docs/sim/` | S | DEC-023 | NEW | MUST ✓ | B01 |
| DEC-025 | Foundation | Balance report across all towers, bosses and modes, written as a markdown table | `tools/sim.mjs`, `tools/modesim.mjs` | M | DEC-023 | DUPLICATE-of TX-02 | STRETCH (deferred: needs a multi-mode sweep harness past the 8-slot limit and long sim runs; not done in B01) | B01 |
| DEC-026 | Foundation | Headless frame-time probe at wave 40, recorded as a trend (45 fps phone budget), not a gate | `tools/fps.mjs` | M | — | DUPLICATE-of TX-04 | STRETCH (deferred: needs a Chrome-driven frame probe on a software renderer; not done in B01) | B01 |
| DEC-027 | Foundation | Long-press version: debug panel with seed, wave, fps and last 20 events for bug reports | `src/ui/screens.js`, `src/ui/play.js` | M | — | DUPLICATE-of TX-16 | STRETCH (deferred: new in-run UI (long-press panel + event log); left out to keep B01 to foundations) | B01 |
| DEC-028 | Foundation | `docs/MODES.md` lists every mode, board id, seed rule and validation; a test fails on a missing mode id | `docs/MODES.md`, `tests/modes.test.mjs` | S | — | DUPLICATE-of TX-19 | MUST ✓ | B01 |
| DEC-029 | Foundation | README note: how to add a mode, a tower or a foe, with the file list | `README.md` | S | — | DUPLICATE-of TX-20 | STRETCH ✓ | B01 |
| DEC-030 | Foundation | `t()` string helper (no translation yet); all new December UI strings go through it | `src/ui/i18n.js` | M | — | DUPLICATE-of UX-19 | STRETCH ✓ | B01 |
| DEC-031 | Controls | `src/ui/keys.js`: central action→key map replaces the fixed switch at `play.js` onKey | `src/ui/keys.js`, `src/ui/play.js` | M | DEC-006 | NEW | MUST ✓ | B02 |
| DEC-032 | Controls | Rebind screen in Settings › Controls with conflict detection; stored in `settings.keys` | `src/ui/keys.js`, `src/ui/screens.js` | M | DEC-031, DEC-013 | DUPLICATE-of CL-24 | MUST ✓ | B02 |
| DEC-033 | Controls | Warrior keys (WASD, J, K, L, I, Q/E) use the same keymap and rebind screen | `src/ui/keys.js`, `src/ui/warrior.js` | S | DEC-032 | DUPLICATE-of WR-20 | MUST ✓ | B02 |
| DEC-034 | Controls | Keyboard plot cursor: arrows move between plots, Enter builds, U upgrades, S sells | `src/ui/play.js`, `src/ui/keys.js` | L | DEC-031 | DUPLICATE-of CL-25 | MUST ✓ | B02 |
| DEC-035 | Controls | Draw the plot cursor in 2D and 3D as a still ring (no pulse) | `src/game/render.js`, `src/game/render3d.js` | S | DEC-034 | NEW | MUST ✓ | B02 |
| DEC-036 | Controls | Build menu: 1–9 pick a tower, Tab/Shift+Tab cycle, Enter places at the cursor | `src/ui/play.js` | S | DEC-034 | NEW | STRETCH ✓ | B02 |
| DEC-037 | Controls | Keyboard hero fire: Tab targets nearest foe, Space fires, hold Space to charge | `src/ui/play.js`, `src/ui/keys.js` | M | DEC-031 | NEW | MUST ✓ | B02 |
| DEC-038 | Controls | Boon, Draft and encounter modals: 1/2/3 select, Enter confirms | `src/ui/play.js` | S | DEC-031 | NEW | STRETCH ✓ | B02 |
| DEC-039 | Controls | Every modal traps focus and returns it to the opener (extend `src/ui/focus.js`) | `src/ui/focus.js`, `src/ui/dom.js` | S | — | NEW | MUST ✓ | B02 |
| DEC-040 | Controls | `src/ui/input.js`: Gamepad API polled in the run loop only while a run is active | `src/ui/input.js`, `src/ui/play.js` | L | DEC-031 | DUPLICATE-of CL-26 | MUST ✓ | B02 |
| DEC-041 | Controls | Gamepad mapping: D-pad cursor, A build, X upgrade, Y sell, Start pause, LB/RB speed | `src/ui/input.js` | M | DEC-040, DEC-034 | DUPLICATE-of CL-26 | MUST ✓ | B02 |
| DEC-042 | Controls | Gamepad navigates menus via DOM focus order (A = click, B = back) | `src/ui/input.js`, `src/ui/focus.js` | M | DEC-040 | NEW | STRETCH (deferred: the D-pad, A and B work in every dialog during a run; menus outside a run are not read (the pad is polled only in the run loop, by DEC-040)) | B02 |
| DEC-043 | Controls | Gamepad in Warrior: left stick moves, right stick aims, triggers for skill and fury | `src/ui/input.js`, `src/ui/warrior.js` | M | DEC-040 | NEW | STRETCH (deferred: Warrior stick/aim on a pad needs camera tuning on real hardware; not done in B02) | B02 |
| DEC-044 | Controls | Gamepad rumble via `vibrationActuator`, obeying the Vibration setting | `src/ui/input.js`, `src/ui/haptics.js` | S | DEC-040 | NEW | STRETCH ✓ | B02 |
| DEC-045 | Controls | Button hints switch between touch, keyboard and gamepad glyphs by last input used | `src/ui/input.js`, `src/ui/play.js` | M | DEC-040 | NEW | STRETCH (deferred: glyph sets for three input kinds touch every HUD hint; not done in B02) | B02 |
| DEC-046 | Controls | Gamepad disconnect mid-wave pauses the run with a calm banner | `src/ui/input.js`, `src/ui/play.js` | S | DEC-040 | NEW | STRETCH ✓ | B02 |
| DEC-047 | Controls | Stick sensitivity and dead-zone sliders; left-handed layout toggle | `src/ui/warrior.js`, `src/ui/screens.js` | M | DEC-013 | DUPLICATE-of WR-17 | STRETCH (deferred: new Warrior input settings; not done in B02) | B02 |
| DEC-048 | Controls | Warrior camera: recenter button, look-ahead toggle, high-camera option | `src/ui/warrior.js`, `src/game/render3d.js` | M | — | DUPLICATE-of WR-18 | STRETCH (deferred: Warrior camera options need 3D tuning on phones; not done in B02) | B02 |
| DEC-049 | Controls | Test: default keymap equals the 1.69 fixed keys; rebinds persist; conflicts rejected | `tests/dec-input.test.mjs` | S | DEC-032 | NEW | MUST ✓ | B02 |
| DEC-050 | Controls | Test: mocked `navigator.getGamepads` moves the cursor, builds and pauses | `tests/dec-input.test.mjs` | S | DEC-041 | NEW | MUST ✓ | B02 |
| DEC-051 | Controls | Test: keyboard-only run (cursor, build, upgrade, sell, start wave) clears wave 3 headless | `tests/dec-input.test.mjs` | S | DEC-034 | NEW | MUST ✓ | B02 |
| DEC-052 | Controls | One-handed portrait layout: HUD controls reachable by thumb | `src/ui/play.js`, `css/polish.css` | M | — | DUPLICATE-of UX-08 | STRETCH (deferred: a HUD re-layout needs phone testing on real devices; not done in B02) | B02 |
| DEC-053 | Controls | Commander aim assist: snap Volley/Firebomb to the densest cluster in the tap radius | `src/ui/commander.js` | M | — | DUPLICATE-of CM-05 | STRETCH (deferred: Commander aim assist needs phone play-testing; not done in B02) | B02 |
| DEC-054 | Controls | Haptics intensity setting (Off/Light/Strong) | `src/ui/haptics.js`, `src/ui/screens.js` | S | DEC-013 | DUPLICATE-of UX-09 | STRETCH (deferred: an intensity setting changes the haptics module for all events; not done in B02) | B02 |
| DEC-055 | Controls | Help overlay (H/?) lists current bindings generated from the keymap | `src/ui/play.js`, `src/ui/keys.js` | S | DEC-031 | NEW | STRETCH ✓ | B02 |
| DEC-056 | Controls | Right-click cancels placement; middle-drag turns the 3D camera | `src/ui/play.js` | S | — | NEW | STRETCH ✓ (already in 1.69; test added) | B02 |
| DEC-057 | Controls | Test: with Large controls on, every in-run control is at least 44 px | `tests/phone.test.mjs` | S | — | NEW | STRETCH (deferred: needs a layout-measuring browser test of every in-run control; not done in B02) | B02 |
| DEC-058 | Controls | Hold-to-repeat upgrade (touch long-press / key repeat), capped at affordable tiers | `src/ui/play.js` | S | DEC-031 | NEW | STRETCH (deferred: hold-to-repeat upgrade needs touch long-press tuning; not done in B02) | B02 |
| DEC-059 | Controls | Warlord command groups 1–4 (long-press/Ctrl to save, tap chip to recall) | `src/ui/commander.js`, `src/game/commander.js` | M | DEC-031 | DUPLICATE-of WL-01 | STRETCH (deferred: Warlord command groups are Warlord-mode work; not done in B02) | B02 |
| DEC-060 | Controls | Warlord attack-move (tap-hold destination) | `src/game/commander.js` | M | — | DUPLICATE-of WL-24 | STRETCH (deferred: Warlord attack-move is Warlord-mode work; not done in B02) | B02 |
| DEC-061 | A11y | `src/ui/palette.js`: Okabe-Ito tokens for foe rings, damage text, wave strip, health bars | `src/ui/palette.js`, `src/game/render.js` | M | DEC-014 | DUPLICATE-of UX-01 | MUST ✓ | B03 |
| DEC-062 | A11y | Pattern overlays (stripes, dots, cross-hatch) encode damage type and threat class, not colour alone | `src/ui/palette.js`, `src/game/render.js`, `src/ui/play.js` | M | DEC-061 | NEW | MUST ✓ | B03 |
| DEC-063 | A11y | Placement ghost shows ✓/✕ glyph plus colour for valid/invalid plots | `src/game/render.js`, `src/game/render3d.js` | S | DEC-061 | NEW | STRETCH ✓ | B03 |
| DEC-064 | A11y | Colourblind setting becomes a choice: Off, Deuteranopia, Protanopia, Tritanopia | `src/ui/palette.js`, `src/ui/screens.js`, `src/meta/profile.js` | M | DEC-061, DEC-001 | NEW | STRETCH ✓ | B03 |
| DEC-065 | A11y | 3D health bars, selection and range rings read the same palette tokens | `src/game/render3d.js`, `src/game/units3d.js` | S | DEC-061 | NEW | MUST ✓ | B03 |
| DEC-066 | A11y | Test: each palette ≥3:1 contrast against every biome ground; pattern ids unique per class | `tests/dec-a11y.test.mjs` | S | DEC-062 | NEW | MUST ✓ | B03 |
| DEC-067 | A11y | Text size setting that scales HUD text separately from `uiScale` | `css/style.css`, `src/ui/screens.js`, `src/main.js` | M | DEC-014 | DUPLICATE-of UX-02 | MUST ✓ | B03 |
| DEC-068 | A11y | High-contrast toggle for text and HUD | `css/style.css`, `css/polish.css`, `src/ui/screens.js` | M | DEC-014 | DUPLICATE-of UX-07 | MUST ✓ | B03 |
| DEC-069 | A11y | Reduced-motion audit: every animation respects the setting and `prefers-reduced-motion` | `css/style.css`, `css/polish.css`, `src/ui/play.js` | M | DEC-015 | DUPLICATE-of UX-04 | MUST ✓ | B03 |
| DEC-070 | A11y | Reduced motion: no count-ups, banner slides or wave-strip scrolling | `src/ui/screens.js`, `src/ui/play.js` | S | DEC-069 | NEW | STRETCH ✓ | B03 |
| DEC-071 | A11y | Reduced motion in 3D: no camera shake, particles ×0.25, no day/night sweep | `src/game/render3d.js`, `src/game/fx3d.js` | S | DEC-069 | NEW | MUST ✓ | B03 |
| DEC-072 | A11y | Screen-reader labels on build menu, tower card, gold/castle/wave counters | `src/ui/play.js` | M | — | NEW | MUST ✓ | B03 |
| DEC-073 | A11y | Live region announces castle HP at 75/50/25% and boss arrival (throttled ≤1 per 3 s) | `src/ui/play.js`, `index.html` | S | DEC-072 | NEW | MUST ✓ | B03 |
| DEC-074 | A11y | "Describe the field" button: text summary of roads, towers and next threats | `src/ui/play.js`, `src/game/autobuild.js` | M | DEC-072 | NEW | STRETCH (deferred: a spoken field summary needs a describer over roads, towers and threats; not done in B03) | B03 |
| DEC-075 | A11y | Tooltips on every icon-only control; keyboard-focusable, tap to show | `src/ui/dom.js`, `src/ui/play.js`, `css/style.css` | M | — | DUPLICATE-of UX-12 | MUST ✓ | B03 |
| DEC-076 | A11y | Source-contract tests for every new aria-label string | `tests/a11y.test.mjs` | S | DEC-072 | DUPLICATE-of TX-13 | MUST ✓ | B03 |
| DEC-077 | A11y | Boss-line subtitles in a larger size | `src/ui/play.js`, `css/style.css` | S | DEC-067 | DUPLICATE-of UX-11 | STRETCH (deferred: boss lines are banners; they grow with Text size, but a separate larger subtitle style was not done in B03) | B03 |
| DEC-078 | A11y | Per-category volume (music, effects, alerts) and a mono option | `src/game/audio.js`, `src/ui/screens.js` | M | DEC-013 | DUPLICATE-of UX-10 | STRETCH (deferred: per-category volume and mono need an audio bus split in audio.js; not done in B03) | B03 |
| DEC-079 | A11y | Distinct audio cues for wave start, boss, breach and low castle in the alerts category | `src/game/audio.js` | S | DEC-078 | NEW | STRETCH (deferred: depends on DEC-078 (alerts category); not done in B03) | B03 |
| DEC-080 | A11y | Damage-number size option (Small/Medium/Large) | `src/ui/play.js`, `src/ui/screens.js` | S | DEC-014 | NEW | STRETCH ✓ | B03 |
| DEC-081 | A11y | Safe-area insets honoured on every fixed element | `css/polish.css`, `tests/phone.test.mjs` | S | — | DUPLICATE-of UX-25 | STRETCH (deferred: needs a layout-measuring browser test of every fixed element; not done in B03) | B03 |
| DEC-082 | A11y | Photosensitivity guard: no full-screen flash more than 3 per second; test the FX rates | `src/game/fx.js`, `src/game/fx3d.js`, `tests/dec-a11y.test.mjs` | S | — | NEW | MUST ✓ | B03 |
| DEC-083 | A11y | Preload fonts; silent system-font fallback without a flash | `index.html`, `css/style.css` | S | — | DUPLICATE-of TX-09 | STRETCH (deferred: the fonts come from Google Fonts with display=swap; self-hosting them for a preload is a separate change; not done in B03) | B03 |
| DEC-084 | A11y | Number style option: 12.3k vs 12,345 | `src/ui/dom.js`, `src/ui/screens.js` | S | DEC-014 | NEW | STRETCH (deferred: a number-style option touches every fmt() caller; not done in B03) | B03 |
| DEC-085 | A11y | 0.5× game speed for accessibility; the run is flagged unranked and skips submission | `src/ui/play.js`, `src/game/engine.js`, `src/main.js` | M | DEC-014 | NEW | STRETCH (deferred: 0.5× speed must be flagged unranked and kept out of every board submission; not done in B03) | B03 |
| DEC-086 | A11y | Hero reticle size and tap tolerance options | `src/ui/herocontrols.js`, `src/ui/play.js` | S | DEC-014 | NEW | STRETCH (deferred: reticle size and tap tolerance need phone play-testing; not done in B03) | B03 |
| DEC-087 | A11y | Failed network calls: one calm toast with retry; static `/api/health` 404 shows "offline" once | `src/net/api.js`, `src/main.js` | S | — | DUPLICATE-of UX-17 | STRETCH (deferred: network-error toasts with retry touch api.js and every caller; not done in B03) | B03 |
| DEC-088 | A11y | Static loading skeletons for the Keep and the boards | `src/ui/screens.js`, `css/style.css` | S | — | DUPLICATE-of UX-18 | STRETCH (deferred: loading skeletons for the Keep and boards; not done in B03) | B03 |
| DEC-089 | A11y | Visible focus ring on every button and card (`:focus-visible`) | `css/style.css`, `css/polish.css` | S | — | NEW | MUST ✓ | B03 |
| DEC-090 | A11y | README Accessibility section listing every option and default | `README.md` | S | DEC-014 | NEW | STRETCH ✓ | B03 |
| DEC-091 | A11y | Hints setting: Off/Some/All, shared by every December hint | `src/ui/screens.js`, `src/meta/profile.js` | S | DEC-014 | NEW | MUST ✓ | B03 |
| DEC-092 | UX | Engine: rolling 10 s DPS per tower, gold/min and leaks per wave (no per-frame allocation) | `src/game/engine.js` | M | — | NEW | MUST | B04 |
| DEC-093 | UX | In-run stats panel toggle: DPS, gold/min, leaks/wave, tower efficiency | `src/ui/statspanel.js`, `src/ui/play.js` | M | DEC-092 | DUPLICATE-of CL-17 | MUST | B04 |
| DEC-094 | UX | Test: stats panel totals equal engine totals over a 10-wave headless run | `tests/dec-ux.test.mjs` | S | DEC-093 | NEW | MUST | B04 |
| DEC-095 | UX | Tower comparison in the build menu: two towers side by side (DPS, range, cost) | `src/ui/play.js` | M | — | DUPLICATE-of CL-20 | MUST | B04 |
| DEC-096 | UX | Build menu sort/filter by cost and role, plus a "recommended" badge from `threatProfile` | `src/ui/play.js`, `src/game/autobuild.js` | M | — | DUPLICATE-of CL-21 | MUST | B04 |
| DEC-097 | UX | Test: recommendations for air-heavy, armour-heavy and boss fixtures pick a valid answer | `tests/dec-ux.test.mjs` | S | DEC-096 | NEW | MUST | B04 |
| DEC-098 | UX | "Why did my tower miss?" note: dodged shell, flyer out of ground-only reach | `src/game/engine.js`, `src/ui/play.js` | M | DEC-091 | DUPLICATE-of CL-22 | MUST | B04 |
| DEC-099 | UX | Test: miss reasons emitted for dodge, out-of-range and air-vs-ground-only | `tests/dec-ux.test.mjs` | S | DEC-098 | NEW | MUST | B04 |
| DEC-100 | UX | Synergy table in `balance.js` (Frost+Tesla, Venom+Catapult, Banner+any, ...) with codex page | `src/data/balance.js`, `src/meta/codex.js` | S | — | NEW | MUST | B04 |
| DEC-101 | UX | Synergy hint: faint still line between adjacent towers that interact, plus a one-line tip | `src/game/render.js`, `src/game/hints-draw.js` | M | DEC-100, DEC-091 | DUPLICATE-of CL-23 | MUST | B04 |
| DEC-102 | UX | Test: synergy detection on fixture layouts, no line when hints are Off | `tests/dec-ux.test.mjs` | S | DEC-101 | NEW | MUST | B04 |
| DEC-103 | UX | Quiet "Saved" tick after each wave (design: in the wave chip, not the HUD) | `src/ui/play.js` | S | — | DUPLICATE-of CL-18 | STRETCH | B04 |
| DEC-104 | UX | Modifier presets: save and name a combination for one-tap replay | `src/ui/screens.js`, `src/meta/profile.js` | S | — | DUPLICATE-of CL-29 | STRETCH | B04 |
| DEC-105 | UX | Tower card shows effective DPS against the next wave's armour/MR mix | `src/ui/play.js`, `src/game/rules.js` | S | DEC-092 | NEW | MUST | B04 |
| DEC-106 | UX | "Show all ranges" toggle with path-coverage shading | `src/game/render.js`, `src/ui/play.js` | S | — | NEW | STRETCH | B04 |
| DEC-107 | UX | Air/ground icons on every tower in the build menu and card | `src/ui/play.js` | S | — | NEW | STRETCH | B04 |
| DEC-108 | UX | After a breach, a still marker shows where the foe got through (fades in 3 s) | `src/game/render.js` | S | — | NEW | STRETCH | B04 |
| DEC-109 | UX | Tap the wave preview: each foe lists its counters (from `counters.js`) | `src/ui/play.js`, `src/game/counters.js` | S | — | NEW | STRETCH | B04 |
| DEC-110 | UX | Upgrade button shows before → after numbers | `src/ui/play.js` | S | — | NEW | STRETCH | B04 |
| DEC-111 | UX | Sell button states the refund rule (100% this break, 70% after) | `src/ui/play.js` | S | — | NEW | STRETCH | B04 |
| DEC-112 | UX | Idle-tower marker for towers that never fired last wave | `src/game/render.js`, `src/game/engine.js` | S | DEC-092 | NEW | STRETCH | B04 |
| DEC-113 | UX | Sprint summary: damage by tower with "wasted gold" | `src/ui/screens.js` | S | DEC-092 | DUPLICATE-of SP-10 | STRETCH | B04 |
| DEC-114 | UX | Resume mid-wave (needs run-save v2 migration) | `src/meta/profile.js`, `src/game/engine.js`, `src/core/migrate.js` | L | DEC-003 | DUPLICATE-of CL-19 | STRETCH | B04 |
| DEC-115 | UX | Keep: before/after preview per node | `src/ui/screens.js` | M | — | DUPLICATE-of MT-02 | STRETCH | B04 |
| DEC-116 | UX | Keep search and filter (branch, affordable, unbought) | `src/ui/screens.js` | S | — | DUPLICATE-of MT-01 | STRETCH | B04 |
| DEC-117 | UX | Progress bars on locked achievements | `src/ui/screens.js`, `src/meta/achievements.js` | S | — | DUPLICATE-of MT-10 | STRETCH | B04 |
| DEC-118 | UX | Sprint wave-10 boss banner shows HP scaled by `hpScale` | `src/ui/play.js` | S | — | DUPLICATE-of SP-09 | STRETCH | B04 |
| DEC-119 | UX | Gauntlet intermission tip line in the 12 s break | `src/ui/play.js` | S | — | DUPLICATE-of GA-10 | STRETCH | B04 |
| DEC-120 | UX | Last Stand kills-per-wave counter | `src/ui/play.js` | S | — | DUPLICATE-of LS-02 | STRETCH | B04 |
| DEC-121 | UX | First-run flow: name, one-screen intro, first run, ≤3 taps | `src/main.js`, `src/ui/home.js` | M | — | DUPLICATE-of UX-15 | MUST | B04 |
| DEC-122 | UX | Newcomer home: Continue, New run, More | `src/ui/home.js` | M | DEC-121 | DUPLICATE-of UX-16 | STRETCH | B04 |
| DEC-123 | UX | Adaptive difficulty: read-only "why this wave" line | `src/meta/adaptive.js`, `src/ui/play.js` | S | — | DUPLICATE-of MT-25 | STRETCH | B04 |
| DEC-124 | Content | Bell Tower data: global slow pulse once per wave (−30% speed for 3 s), cost 170, cap 1 | `src/data/balance.js` | M | DEC-018 | NEW | MUST | B05 |
| DEC-125 | Content | Engine: Bell pulse fires N s into each wave; stacks under the existing slow cap | `src/game/engine.js` | M | DEC-124 | NEW | MUST | B05 |
| DEC-126 | Content | Bell Tower 2D sprite, 3D model and a still toll ring (a flash-free ring under Reduced motion) | `src/game/sprites.js`, `src/game/models3d.js`, `src/game/fx3d.js` | M | DEC-124 | NEW | MUST | B05 |
| DEC-127 | Content | Bell specs: Carillon (two pulses) / Thunder Bell (pulse deals magic damage) | `src/data/balance.js`, `src/game/engine.js` | M | DEC-125 | NEW | STRETCH | B05 |
| DEC-128 | Content | Sim: Bell Tower on meadow, hive, fork at keep 0/2 — recorded in docs/sim | `tools/sim.mjs`, `docs/sim/` | S | DEC-125, DEC-024 | NEW | MUST | B05 |
| DEC-129 | Content | Alchemist tower data: debuff cloud (+15% damage taken); kills inside pay +1 gold (no tower exists today, only the weapon) | `src/data/balance.js` | M | DEC-018 | NEW | MUST | B05 |
| DEC-130 | Content | Engine: Alchemist cloud as a pooled area effect; gold bonus capped per wave | `src/game/engine.js`, `src/game/economy.js` | M | DEC-129 | NEW | MUST | B05 |
| DEC-131 | Content | Alchemist 2D sprite, 3D model, cloud tint that respects colourblind patterns | `src/game/sprites.js`, `src/game/models3d.js`, `src/game/fx3d.js` | M | DEC-129, DEC-062 | NEW | MUST | B05 |
| DEC-132 | Content | Alchemist specs: Transmuter (gold) / Corroder (armour shred) | `src/data/balance.js`, `src/game/engine.js` | M | DEC-130 | NEW | STRETCH | B05 |
| DEC-133 | Content | Sim: Alchemist gold yield vs Mint over 40 waves — recorded | `tools/sim.mjs`, `docs/sim/` | S | DEC-130, DEC-024 | NEW | MUST | B05 |
| DEC-134 | Content | Lighthouse tower data: reveals stealth and burrowed foes in radius, extends Fog/Night vision | `src/data/balance.js` | M | DEC-018 | NEW | MUST | B05 |
| DEC-135 | Content | Engine: `isVisible` and stealth checks honour Lighthouse radius | `src/game/engine.js` | M | DEC-134 | NEW | MUST | B05 |
| DEC-136 | Content | Lighthouse 2D sprite, 3D model and a still beam (no sweep under Reduced motion) | `src/game/sprites.js`, `src/game/models3d.js`, `src/game/render3d.js` | M | DEC-134 | NEW | MUST | B05 |
| DEC-137 | Content | Lighthouse specs: Beacon (+radius) / Signal Fire (towers in beam +10% range) | `src/data/balance.js`, `src/game/engine.js` | M | DEC-135 | NEW | STRETCH | B05 |
| DEC-138 | Content | Sim: Lighthouse on Shadowfen waves and Night Siege — recorded | `tools/sim.mjs`, `tools/modesim.mjs`, `docs/sim/` | S | DEC-135, DEC-024 | NEW | MUST | B05 |
| DEC-139 | Content | Siege Golem data: a tower you move to any free plot once per break | `src/data/balance.js` | M | DEC-018 | NEW | MUST | B05 |
| DEC-140 | Content | Engine: `moveTower` in build phase only, deterministic, refuses during waves | `src/game/engine.js` | M | DEC-139 | NEW | MUST | B05 |
| DEC-141 | Content | Golem move UI: drag on touch; M then plot cursor on keyboard; A/D-pad on gamepad | `src/ui/play.js` | M | DEC-140, DEC-034 | NEW | MUST | B05 |
| DEC-142 | Content | Siege Golem 2D sprite and 3D model with a walk between plots | `src/game/sprites.js`, `src/game/models3d.js`, `src/game/units3d.js` | M | DEC-139 | NEW | STRETCH | B05 |
| DEC-143 | Content | Golem specs: Juggernaut (blocks road) / Bombard (splash) | `src/data/balance.js`, `src/game/engine.js` | M | DEC-140 | NEW | STRETCH | B05 |
| DEC-144 | Content | Sim: Golem with a reposition bot on gauntlet maps — recorded | `tools/sim.mjs`, `docs/sim/` | S | DEC-140, DEC-024 | NEW | MUST | B05 |
| DEC-145 | Content | `TOWER_ORDER`, `TOWER_CAP`, `SIEGE_COST` entries for the four towers | `src/data/balance.js`, `src/game/modes.js` | S | DEC-124, DEC-129, DEC-134, DEC-139 | NEW | MUST | B05 |
| DEC-146 | Content | Tests: each new tower acts headless, respects its cap and specs, and sells/refunds correctly | `tests/dec-towers.test.mjs` | M | DEC-145 | NEW | MUST | B05 |
| DEC-147 | Content | Codex and counters entries for the four towers | `src/meta/codex.js`, `src/game/counters.js` | S | DEC-145 | NEW | STRETCH | B05 |
| DEC-148 | Content | Keep unlock nodes (Towers branch) and in-run unlock waves | `src/data/balance.js` | S | DEC-145 | NEW | STRETCH | B05 |
| DEC-149 | Content | `autobuild.js` and Commander engineers know the four towers | `src/game/autobuild.js`, `src/game/commander.js` | M | DEC-145 | NEW | STRETCH | B05 |
| DEC-150 | Content | Mastery star perks for the four towers | `src/data/balance.js` | M | DEC-145 | NEW | STRETCH | B05 |
| DEC-151 | Content | One achievement per new tower | `src/meta/achievements.js` | S | DEC-145 | NEW | STRETCH | B05 |
| DEC-152 | Content | Siege Trials t11–t12 built around Bell and Lighthouse | `src/game/modes.js` | M | DEC-145 | NEW | STRETCH | B05 |
| DEC-153 | Content | Run saves with a December tower load in 1.69 shape (ignored) and 1.70 shape (restored); test | `src/meta/profile.js`, `tests/dec-migrate.test.mjs` | S | DEC-145, DEC-003 | NEW | MUST | B05 |
| DEC-154 | Content | `src/game/factions.js`: Undead, Beastmen, Clockwork rosters (reusing wight, wraith, warg, berserker, golem) | `src/game/factions.js` | M | DEC-008 | NEW | MUST | B06 |
| DEC-155 | Content | `waves.js`: faction weighting only on December biomes/maps; classic biome cycle unchanged | `src/game/waves.js`, `src/game/factions.js` | M | DEC-154 | NEW | MUST | B06 |
| DEC-156 | Content | Test: existing seeds produce byte-identical waves 1–100 after the faction change | `tests/waves.test.mjs` | S | DEC-155 | NEW | MUST | B06 |
| DEC-157 | Content | Undead foe Ghoul: fast, heals 10% on each nearby kill | `src/data/balance.js`, `src/game/engine.js` | M | DEC-154 | NEW | MUST | B06 |
| DEC-158 | Content | Undead foe Bonecaller: raises two Skeletons on death | `src/data/balance.js`, `src/game/engine.js` | M | DEC-154 | NEW | MUST | B06 |
| DEC-159 | Content | Skeleton summon (low HP, no bounty) for the Bonecaller | `src/data/balance.js` | S | DEC-158 | NEW | STRETCH | B06 |
| DEC-160 | Content | Beastmen foe Minotaur: charges, knocks back garrison troops | `src/data/balance.js`, `src/game/engine.js` | M | DEC-154 | NEW | MUST | B06 |
| DEC-161 | Content | Beastmen foe Centaur Archer: shoots towers while moving | `src/data/balance.js`, `src/game/engine.js` | M | DEC-154 | NEW | STRETCH | B06 |
| DEC-162 | Content | Beastmen foe Gnoll Pack: groups of 5 that speed up when one dies | `src/data/balance.js`, `src/game/engine.js` | M | DEC-154 | NEW | STRETCH | B06 |
| DEC-163 | Content | Clockwork foe Clockwork Knight: shield regenerates between waves | `src/data/balance.js`, `src/game/engine.js` | M | DEC-154 | NEW | MUST | B06 |
| DEC-164 | Content | Clockwork flyer Gear Drone: low HP, comes in swarms | `src/data/balance.js` | S | DEC-154 | NEW | STRETCH | B06 |
| DEC-165 | Content | Clockwork foe Steam Tank: armour drops as it overheats | `src/data/balance.js`, `src/game/engine.js` | M | DEC-154 | NEW | STRETCH | B06 |
| DEC-166 | Content | Faction boss The Bone Tyrant (Undead): raises fallen as Skeletons, magic-resistant | `src/data/balance.js`, `src/game/engine.js` | L | DEC-157, DEC-158 | NEW | MUST | B06 |
| DEC-167 | Content | Faction boss The Horned King (Beastmen): war-horn speeds nearby foes | `src/data/balance.js`, `src/game/engine.js` | L | DEC-160 | NEW | MUST | B06 |
| DEC-168 | Content | Faction boss The Brass Colossus (Clockwork): shield phases every 25% HP | `src/data/balance.js`, `src/game/engine.js` | L | DEC-163 | NEW | MUST | B06 |
| DEC-169 | Content | `BOSS_DESC` lines and banners for the three faction bosses | `src/data/balance.js`, `src/ui/play.js` | S | DEC-166, DEC-167, DEC-168 | NEW | MUST | B06 |
| DEC-170 | Content | 2D sprites for 8 new foes and 3 bosses | `src/game/sprites.js` | L | DEC-154 | NEW | MUST | B06 |
| DEC-171 | Content | 3D models for new foes and bosses (simple box rigs; Light quality uses sprites) | `src/game/units3d.js`, `src/game/models3d.js` | L | DEC-170 | NEW | STRETCH | B06 |
| DEC-172 | Content | Sim: each faction roster on its biome map, waves 1–60 — recorded | `tools/sim.mjs`, `docs/sim/` | S | DEC-155, DEC-024 | NEW | MUST | B06 |
| DEC-173 | Content | Tests: every new foe ability fires headless; bosses enrage after 180 s like the rest | `tests/dec-factions.test.mjs` | M | DEC-166, DEC-167, DEC-168 | NEW | MUST | B06 |
| DEC-174 | Content | Wave preview names the faction with its icon and a counter tip | `src/ui/play.js` | S | DEC-155 | NEW | STRETCH | B06 |
| DEC-175 | Content | Bestiary/codex pages for the three factions | `src/meta/codex.js`, `src/ui/codex.js` | S | DEC-154 | NEW | STRETCH | B06 |
| DEC-176 | Content | `counters.js` answers for each new foe | `src/game/counters.js` | S | DEC-154 | NEW | STRETCH | B06 |
| DEC-177 | Content | Boss Rush (exists) adds the three faction bosses to its cycle | `src/game/modes.js`, `src/game/engine.js` | S | DEC-169 | NEW | STRETCH | B06 |
| DEC-178 | Content | Warfront: a weekly warlord may lead a faction host | `src/game/living.js` | M | DEC-154 | NEW | STRETCH | B06 |
| DEC-179 | Content | Faction achievements: defeat each faction boss | `src/meta/achievements.js` | S | DEC-169 | NEW | STRETCH | B06 |
| DEC-180 | Content | Frostfair (Dec 10–Jan 3, exists): Winter Watch snowball hero weapon unlocked during the event | `src/data/balance.js`, `src/data/events.js` | M | DEC-018 | NEW | STRETCH | B06 |
| DEC-181 | Content | Frostfair: frozen-path tiles (existing slick rule) on event runs only | `src/game/maps.js`, `src/data/events.js` | S | DEC-180 | NEW | STRETCH | B06 |
| DEC-182 | Content | Sim: snowball weapon vs Longbow — recorded | `tools/sim.mjs`, `docs/sim/` | S | DEC-180, DEC-024 | NEW | STRETCH | B06 |
| DEC-183 | Content | `BIOMES` gains sky, foundry, sunken entries used by map `biome` field only (wave cycle untouched) | `src/data/balance.js`, `src/game/maps.js` | M | DEC-018 | NEW | MUST ✓ (a separate `DEC_BIOMES` table, because adding to `BIOMES` would lengthen the five-biome wave cycle; each field names its biome in the map `biome` field) | B07 |
| DEC-184 | Content | Sky Islands: void tiles (not buildable), flyer weight ×1.5 via Undead/flyer mix | `src/game/maps.js`, `src/game/waves.js` | M | DEC-183 | NEW | MUST ✓ (void is the B08 water tiles, never a plot; flyers weigh ×4 via `opts.flyBoost`, so they are about 37% of a horde against 16%; head count and hp unchanged) | B07 |
| DEC-185 | Content | Sky Islands hazard: telegraphed gusts push flyers 1 tile back every 20 s | `src/game/engine.js` | M | DEC-184 | NEW | STRETCH ✓ (a gust every 20 s of wave time from wave 6, announced 2.5 s ahead) | B07 |
| DEC-186 | Content | Clockwork Foundry: Clockwork foes regain shields between waves | `src/game/engine.js`, `src/game/factions.js` | M | DEC-183, DEC-163 | NEW | MUST ✓ (the Clockwork roster is the unbuilt factions batch (B06), so existing foes get Foundry plating: a bubble shield of 22% of HP forged at the gate, re-knitting when unhit; no new foes) | B07 |
| DEC-187 | Content | Foundry conveyor tiles speed walkers ×1.3 (reuses slick-road rule) | `src/game/maps.js`, `src/game/engine.js` | S | DEC-186 | NEW | STRETCH ✓ (already built by B08: conveyors are slick road ×1.3 on Crucible and Gearworks; B07 adds a test) | B07 |
| DEC-188 | Content | Sunken City: every 5 waves the flood switches which road is open (seeded schedule) | `src/game/maps.js`, `src/game/engine.js` | L | DEC-183, DEC-008 | NEW | MUST ✓ (Drowned Plaza closes one road at a time; Coral Stairs drowns 2 of 4 flights; epoch 0 dry, then every 5 waves; pure function of seed and wave via `Rng.fork`) | B07 |
| DEC-189 | Content | Flood telegraph: next flood shown one wave early on the wave strip and field | `src/ui/play.js`, `src/game/render.js` | M | DEC-188 | NEW | MUST ✓ (`floodWarn` on the last wave of an epoch: chip, wave-strip ≈ mark, dashed hatched outline on the field, banner, screen-reader line) | B07 |
| DEC-190 | Content | Towers on flooded plots go silent (not destroyed); test | `src/game/engine.js`, `tests/dec-biomes.test.mjs` | S | DEC-188 | NEW | MUST ✓ (silent, not destroyed; traps on flooded road tiles too) | B07 |
| DEC-191 | Content | 2D ground palettes and tiles for the three biomes | `src/game/render.js`, `src/data/balance.js` | M | DEC-183 | NEW | MUST ✓ (the fields' own palettes and tiles came with B08's `look`/`decor`; B07 adds the flood layer, plating rings and gust arrows, all palette-driven and pattern-coded) | B07 |
| DEC-192 | Content | 3D terrain: floating islands and void edges (Full quality: clouds) | `src/game/render3d.js`, `src/game/scenery.js` | M | DEC-183, DEC-016 | NEW | STRETCH ✓ (floating island undersides and drifting cloud puffs, Full graphics only) | B07 |
| DEC-193 | Content | 3D terrain: foundry floor, pipes, furnace glow (Full only) | `src/game/render3d.js`, `src/game/scenery.js` | M | DEC-183, DEC-016 | NEW | STRETCH ✓ (pipes and furnace glow on a slow sine, Full graphics only) | B07 |
| DEC-194 | Content | 3D terrain: water plane over drowned roads, raised causeways | `src/game/render3d.js`, `src/game/scenery.js` | M | DEC-183, DEC-016 | NEW | STRETCH ✓ (water over flooded basins at every Graphics step; raised causeways on Full) | B07 |
| DEC-195 | Content | Biome weather: sky wind streaks, foundry sparks, sunken rain (Full only, off with Reduced motion) | `src/game/weather3d.js` | M | DEC-192 | NEW | STRETCH (deferred: biome particles in `weather3d.js` would need the 3D weather rig tuned on a real phone; not done in B07) | B07 |
| DEC-196 | Content | Biome ambient loops (offline cached, muted by default like all sound) | `src/game/audio.js` | S | DEC-183 | NEW | STRETCH (deferred: ambient loops need audio assets or a synthesis pass that cannot be judged headless; not done in B07) | B07 |
| DEC-197 | Content | Codex pages for the three biomes and their hazards | `src/meta/codex.js` | S | DEC-183 | NEW | STRETCH ✓ (the biome, its hazard and advice are facts on each field's Codex page) | B07 |
| DEC-198 | Content | Tests: biome rules deterministic per seed; flood schedule identical across runs | `tests/dec-biomes.test.mjs` | M | DEC-188, DEC-186, DEC-184 | NEW | MUST ✓ (`tests/dec-biomes.test.mjs`: determinism, identical existing waves, flood schedule, mid-flood save, silent towers) | B07 |
| DEC-199 | Content | Sim: one map per biome, waves 1–60 at keep 0/2 — recorded | `tools/sim.mjs`, `docs/sim/` | S | DEC-198, DEC-024 | NEW | MUST ✓ (50 runs per biome map at keep 0 plus keep 2, `docs/sim/RESULTS.md`; every map within 20% of Meadow) | B07 |
| DEC-200 | Content | Biome map unlocks (reach wave 30/40/50 on any map) | `src/game/maps.js` | S | DEC-183 | NEW | STRETCH (deferred: the fields already unlock at waves 16 to 48 by B08's DEC-224 rules; no separate 30/40/50 gate) | B07 |
| DEC-201 | Content | Realm themes: Sky, Foundry, Sunken looks unlocked by a biome milestone | `src/data/events.js`, `src/ui/themes.js` | S | DEC-183 | NEW | STRETCH (deferred: Realm themes are B12 cosmetics work; not done in B07) | B07 |
| DEC-202 | Content | Biome → faction mapping (Sky: Undead flyers, Foundry: Clockwork, Sunken: Beastmen) | `src/game/factions.js`, `src/game/maps.js` | S | DEC-154, DEC-183 | NEW | STRETCH (deferred: needs the factions batch (B06), which is not built) | B07 |
| DEC-203 | Content | Portrait (transposed) layouts verified for biome-specific tiles | `src/game/maps.js`, `tests/dec-biomes.test.mjs` | S | DEC-183 | NEW | MUST ✓ (portrait builds, same basins, same flood, plots on dry ground) | B07 |
| DEC-204 | Content | Frame-time probe on each biome at Balanced quality; record | `tools/fps.mjs` | S | DEC-026, DEC-192 | NEW | STRETCH (deferred: `tools/fps.mjs` needs a real Chrome frame probe on hardware; the headless software renderer says nothing about a phone) | B07 |
| DEC-205 | Content | Biome achievements (hold wave 30 in each) | `src/meta/achievements.js` | S | DEC-183 | NEW | STRETCH (deferred: achievements were left to a later meta batch; not done in B07) | B07 |
| DEC-206 | Content | Season Road XP bonus week for a featured biome (data only) | `src/meta/season.js` | S | DEC-183 | NEW | STRETCH (deferred: Season Road data is B12 work; not done in B07) | B07 |
| DEC-207 | Levels | Map Cloudbridge (Sky): one narrow sky bridge is the only chokepoint; flyers cut across void | `src/game/maps.js` | M | DEC-183 | NEW | MUST ✓ (layout and sky look; B07 biome rules attach when DEC-183 lands) | B08 |
| DEC-208 | Levels | Map Windspire (Sky): road spirals round a central pillar; inner plots see three loops | `src/game/maps.js` | M | DEC-183 | NEW | MUST ✓ | B08 |
| DEC-209 | Levels | Map Floating Steps (Sky): three short islands joined by two bridges, two chokepoints in series | `src/game/maps.js` | M | DEC-183 | NEW | STRETCH ✓ | B08 |
| DEC-210 | Levels | Map Gearworks (Foundry): two conveyor roads merge at a single gate before the keep | `src/game/maps.js` | M | DEC-183 | NEW | MUST ✓ (conveyors are slick road, drawn as belts) | B08 |
| DEC-211 | Levels | Map Crucible (Foundry): road U-turns around a furnace island; island plots cover both legs | `src/game/maps.js` | M | DEC-183 | NEW | MUST ✓ | B08 |
| DEC-212 | Levels | Map Piston Row (Foundry): three parallel lanes funnel into one hall | `src/game/maps.js` | M | DEC-183 | NEW | STRETCH (deferred: three parallel lanes into one hall is the Dragon's Spine and Cinder Road layout again; a reskin, cut by the B08 design bar) | B08 |
| DEC-213 | Levels | Map Drowned Plaza (Sunken): two roads alternate under the flood; centre plaza chokepoint | `src/game/maps.js` | M | DEC-183 | NEW | MUST ✓ (layout, crossing plaza and flooded streets as mud; the alternating flood is B07's DEC-188) | B08 |
| DEC-214 | Levels | Map Tidegate (Sunken): a lock gate splits the road; flood decides the side | `src/game/maps.js` | M | DEC-183 | NEW | STRETCH (deferred: the lock gate needs B07's flood rule, DEC-188, which is not merged) | B08 |
| DEC-215 | Levels | Map Coral Stairs (Sunken): stepped causeway with high-ground plots at each landing | `src/game/maps.js` | M | DEC-183 | NEW | STRETCH ✓ | B08 |
| DEC-216 | Levels | Map Switchback Pass: triple switchback; one hill plot sees all three bends | `src/game/maps.js` | M | — | NEW | MUST ✓ | B08 |
| DEC-217 | Levels | Map Hourglass: two wide approaches pinch into one 1-tile neck at mid-field | `src/game/maps.js` | M | — | NEW | MUST ✓ | B08 |
| DEC-218 | Levels | Map Shepherd's Ring: road loops round the keep once; inner ring plots vs outer | `src/game/maps.js` | M | — | NEW | STRETCH ✓ | B08 |
| DEC-219 | Levels | Map Fjord Watch: long road along a fjord with a single ford crossing | `src/game/maps.js` | M | — | NEW | STRETCH (deferred: a long road with one river crossing repeats King's Bridge and Bogwater Ford; no distinct chokepoint left for it) | B08 |
| DEC-220 | Levels | `chokepoints(map)` metric (min-cut tiles near path) exported for tests and the generator | `src/game/maps.js` | M | — | NEW | MUST ✓ | B08 |
| DEC-221 | Levels | Tests: each new map builds landscape+portrait, keep reachable, ≥1 distinct chokepoint, plot count in range | `tests/dec-maps.test.mjs` | M | DEC-220, DEC-207 | NEW | MUST ✓ | B08 |
| DEC-222 | Levels | Sim: every new map, 6 runs at keep 0 and 2 — recorded; no map >20% off Meadow median wave | `tools/sim.mjs`, `docs/sim/` | M | DEC-221, DEC-024 | NEW | MUST ✓ | B08 |
| DEC-223 | Levels | `mapThumb` previews and map-picker cards for the 13 maps | `src/ui/screens.js` | S | DEC-221 | NEW | MUST ✓ (10 fields) | B08 |
| DEC-224 | Levels | Unlock rules for the 13 maps (`unlock` field) and `MAP_ORDER` placement | `src/game/maps.js` | S | DEC-221 | NEW | STRETCH ✓ | B08 |
| DEC-225 | Levels | `src/game/mapgen.js`: seeded generator (path walk, plots, hills, rocks) using `Rng.fork('map')` | `src/game/mapgen.js`, `src/core/rng.js` | L | DEC-008, DEC-220 | NEW | MUST ✓ | B08 |
| DEC-226 | Levels | Generator validity: 1,000 seeds all reachable, ≥10 plots, ≥1 chokepoint, path length in band | `tests/dec-mapgen.test.mjs` | M | DEC-225 | NEW | MUST ✓ | B08 |
| DEC-227 | Levels | Generated maps share as 8-char short codes; code → identical map offline | `src/game/mapgen.js`, `src/core/rng.js` | M | DEC-225, DEC-012 | NEW | MUST ✓ | B08 |
| DEC-228 | Levels | "Forge a map" screen: enter code or roll, preview, play (touch + keyboard) | `src/ui/screens.js`, `src/main.js` | M | DEC-227 | NEW | MUST ✓ | B08 |
| DEC-229 | Levels | Generator difficulty score (path length, chokepoints, high ground) shown on the preview | `src/game/mapgen.js` | S | DEC-225 | NEW | STRETCH ✓ | B08 |
| DEC-230 | Levels | `?map=CODE` link opens the forge with the map, works offline | `src/main.js` | S | DEC-227 | NEW | STRETCH ✓ | B08 |
| DEC-231 | Levels | Friend challenge links carry a generated-map code | `src/ui/screens.js`, `src/meta/recap.js` | S | DEC-230 | NEW | STRETCH ✓ | B08 |
| DEC-232 | Levels | Generator option: biome (classic five + three December) chosen from the code | `src/game/mapgen.js` | S | DEC-225, DEC-183 | NEW | STRETCH (deferred: the three December biomes are B07 (DEC-183); the Forge instead picks one of seven looks from the code, and the wave biome cycle is untouched) | B08 |
| DEC-233 | Levels | Sim: 50 generated seeds — wave spread recorded; outliers rejected by the validator | `tools/sim.mjs`, `docs/sim/` | S | DEC-226, DEC-024 | NEW | MUST ✓ | B08 |
| DEC-234 | Levels | Server: accept generated-map runs only on unranked boards (validator rejects ranked submits) | `functions/api/[[path]].js` | S | DEC-227 | NEW | MUST ✓ | B08 |
| DEC-235 | Levels | Gauntlet stage-clear map preview with thumbnail | `src/ui/play.js`, `src/ui/screens.js` | M | DEC-223 | DUPLICATE-of GA-01 | STRETCH (deferred: GA-01 needs a new Gauntlet stage-clear screen; Gauntlet UI is outside the map work) | B08 |
| DEC-236 | Levels | Gauntlet map pool adds the non-biome December maps (behind a date flag) | `src/game/modes.js` | S | DEC-222 | NEW | STRETCH (deferred: changes a ranked rotation; kept out so every ranked seed stays byte-identical in 1.70.5) | B08 |
| DEC-237 | Levels | Weekly modes rotate the new maps in from a `WEEKLY_DEC_FROM` key, old weeks unchanged | `src/game/modes.js`, `tests/modes.test.mjs` | S | DEC-222 | NEW | STRETCH (deferred: same reason as DEC-236; weekly pools are unchanged) | B08 |
| DEC-238 | Levels | Map description line names its chokepoint ("Hold the neck at mid-field") | `src/game/maps.js` | S | DEC-221 | NEW | STRETCH ✓ | B08 |
| DEC-239 | Modes | Practice mode: unlimited gold, no board, no Renown, no Season XP; entry in `modes.js` `LOCAL_MODES` | `src/game/modes.js`, `src/ui/local.js`, `src/game/engine.js` | M | DEC-018 | DUPLICATE-of CL-32 | MUST | B09 |
| DEC-240 | Modes | Practice guard: run never calls submit; summary says "Practice"; test | `src/main.js`, `tests/dec-modes.test.mjs` | S | DEC-239 | NEW | MUST | B09 |
| DEC-241 | Modes | Practice tools: jump to wave N, spawn a chosen foe, toggle castle invulnerable | `src/ui/play.js`, `src/game/engine.js` | M | DEC-239 | NEW | STRETCH | B09 |
| DEC-242 | Modes | Practice: rewind to the start of the last build phase | `src/game/engine.js`, `src/meta/profile.js` | M | DEC-239 | NEW | STRETCH | B09 |
| DEC-243 | Modes | Blind Siege: fog of war (existing `mod.fog`), no wave preview, Lighthouse sight; entry in `modes.js` | `src/game/modes.js`, `src/ui/local.js`, `src/game/engine.js` | M | DEC-135 | NEW | MUST | B09 |
| DEC-244 | Modes | Blind Siege local best and Season XP; no ranked board yet | `src/ui/local.js`, `src/meta/season.js` | S | DEC-243 | NEW | MUST | B09 |
| DEC-245 | Modes | Mode sim: Blind Siege vs Classic on 3 maps — recorded | `tools/modesim.mjs`, `docs/sim/` | S | DEC-243, DEC-024 | NEW | MUST | B09 |
| DEC-246 | Modes | Mirror Siege: every tower you build is copied to its mirror plot; foes ×2; entry in `modes.js` | `src/game/modes.js`, `src/ui/local.js`, `src/game/engine.js` | M | — | NEW | STRETCH | B09 |
| DEC-247 | Modes | Mirror plot pairs for Mirror Vale, Hourglass, Crossroads (data) | `src/game/maps.js` | S | DEC-246, DEC-217 | NEW | STRETCH | B09 |
| DEC-248 | Modes | Mode sim: Mirror Siege — recorded | `tools/modesim.mjs`, `docs/sim/` | S | DEC-247, DEC-024 | NEW | STRETCH | B09 |
| DEC-249 | Modes | Boss Rush (exists): per-boss split times on the summary | `src/ui/screens.js`, `src/ui/local.js` | S | — | NEW | STRETCH | B09 |
| DEC-250 | Modes | Tests: new mode ids in `LOCAL_MODES`; `validateModeRun` rejects practice; docs/MODES.md updated | `tests/modes.test.mjs` | S | DEC-239, DEC-243 | NEW | MUST | B09 |
| DEC-251 | Modes | Custom Siege: pick map, modifiers and a rule (Blind/Mirror), always unranked | `src/ui/screens.js`, `src/game/modes.js` | M | DEC-243, DEC-246 | NEW | STRETCH | B09 |
| DEC-252 | Modes | Daily Siege uses Blind rules one day a week (seeded); server validates the flag | `src/game/modes.js`, `functions/api/[[path]].js` | M | DEC-243 | NEW | STRETCH | B09 |
| DEC-253 | Modes | Seed-of-the-day for Classic with its own board | `src/game/modes.js`, `functions/api/[[path]].js` | M | — | DUPLICATE-of SO-11 | STRETCH | B09 |
| DEC-254 | Modes | Hardcore Endurance board (no free repairs) | `src/game/modes.js`, `functions/api/[[path]].js` | M | — | DUPLICATE-of EN-11 | STRETCH | B09 |
| DEC-255 | Modes | Warlord Hard board | `src/game/living.js`, `functions/api/[[path]].js` | M | — | DUPLICATE-of WF-12 | STRETCH | B09 |
| DEC-256 | Modes | Sprint practice local best per map | `src/ui/modes.js` | S | — | DUPLICATE-of SP-13 | STRETCH | B09 |
| DEC-257 | Modes | Blitz practice on a non-weekly seed | `src/ui/assault.js` | S | — | DUPLICATE-of BZ-06 | STRETCH | B09 |
| DEC-258 | Modes | Conquest: replay a conquered province for practice | `src/ui/assault.js` | S | — | DUPLICATE-of CQ-07 | STRETCH | B09 |
| DEC-259 | Modes | Conquest retreat keeps partial supply | `src/game/assault.js` | S | — | DUPLICATE-of CQ-04 | STRETCH | B09 |
| DEC-260 | Modes | More Modes screen cards for Practice, Blind, Mirror with best lines | `src/ui/local.js` | S | DEC-239, DEC-243, DEC-246 | NEW | STRETCH | B09 |
| DEC-261 | Modes | Season XP rules for the new modes (Practice gives none) | `src/meta/season.js`, `tests/season-road.test.mjs` | S | DEC-239 | NEW | MUST | B09 |
| DEC-262 | Graphics | 3D day/night cycle per wave (sun angle and colour lerp) — visual only, Full quality | `src/game/render3d.js` | M | DEC-016 | NEW | MUST ✓ | B10 |
| DEC-263 | Graphics | Night half of the cycle: moonlight and tower torches; never changes targeting (unlike Night Siege) | `src/game/render3d.js` | M | DEC-262 | NEW | STRETCH ✓ | B10 |
| DEC-264 | Graphics | Test: day/night off at Light/Balanced and with Reduced motion; no engine reads it | `tests/dec-gfx.test.mjs` | S | DEC-262 | NEW | MUST ✓ | B10 |
| DEC-265 | Graphics | Impact particles by damage type (physical sparks, fire embers, magic motes, frost shards) in 2D | `src/game/fx.js` | M | — | NEW | MUST ✓ | B10 |
| DEC-266 | Graphics | Impact particles in 3D using pooled instanced meshes (`Fx3D` pools) | `src/game/fx3d.js` | M | DEC-265 | NEW | STRETCH ✓ | B10 |
| DEC-267 | Graphics | Object pooling for projectiles and floating text; sim results must stay identical | `src/game/engine.js`, `src/game/fx.js` | M | — | DUPLICATE-of TX-05 | MUST ✓ | B10 |
| DEC-268 | Graphics | Castle damage stages at 75/50/25% HP in 2D (today: two stages at 30%/60% lost) | `src/game/castle-art.js` | M | — | NEW | MUST ✓ | B10 |
| DEC-269 | Graphics | Castle damage stages in 3D: cracks, fallen merlon, fire (today: smoke above 50%) | `src/game/render3d.js`, `src/game/models3d.js` | M | DEC-268 | NEW | MUST ✓ | B10 |
| DEC-270 | Graphics | Wall/palisade damage stages match the castle thresholds | `src/game/castle-art.js`, `src/game/render3d.js` | S | DEC-268 | NEW | STRETCH ✓ | B10 |
| DEC-271 | Graphics | Tower damage visuals at 50%/25% HP (soot, tilt) | `src/game/render.js`, `src/game/render3d.js` | S | — | NEW | STRETCH ✓ | B10 |
| DEC-272 | Graphics | Test: stage function returns 0–3 at the thresholds; draw path exercised headless | `tests/dec-gfx.test.mjs` | S | DEC-268 | NEW | MUST ✓ | B10 |
| DEC-273 | Graphics | Lazy-load 3D modules only when a 3D view starts | `src/ui/play.js`, `src/game/render3d.js` | M | — | DUPLICATE-of TX-08 | STRETCH (deferred: play.js and assault.js use Renderer3D for instanceof checks throughout; three.js itself already loads lazily (loadThree). Splitting the 3D modules out needs that refactor and a device check; not done in B10) | B10 |
| DEC-274 | Graphics | Cull off-screen draws on the 32×20 Warrior map | `src/game/render3d.js` | S | — | DUPLICATE-of TX-07 | STRETCH (deferred: culling on the Warrior map needs 3D profiling on a phone, and headless Chrome has no WebGL; not done in B10) | B10 |
| DEC-275 | Graphics | 3D foam wake and 1.5 s sinking fade for ships | `src/game/render3d.js`, `src/game/naval.js` | M | — | DUPLICATE-of SS-16 | STRETCH (deferred: a ship's wake and sinking fade need 3D tuning on Sea Siege maps that cannot be checked without WebGL; not done in B10) | B10 |
| DEC-276 | Graphics | Summary share image (canvas → PNG) with download | `src/ui/screens.js` | M | — | DUPLICATE-of UX-20 | STRETCH (deferred: a share image is a new summary-screen feature (canvas to PNG, download and share), not an in-run effect; not done in B10) | B10 |
| DEC-277 | Graphics | Hit flash on foes replaced by an outline tint under Reduced motion | `src/game/render.js` | S | DEC-069 | NEW | STRETCH ✓ | B10 |
| DEC-278 | Graphics | Boss entrance: 1 s camera ease in 3D (skipped with Reduced motion) | `src/game/render3d.js` | S | — | NEW | STRETCH (deferred: a boss camera ease has to agree with the chase, wall and keyboard-aim cameras and cannot be checked without WebGL; not done in B10) | B10 |
| DEC-279 | Graphics | Muzzle flashes for Gatling, Cannon, Artillery in 2D | `src/game/fx.js` | S | DEC-265 | NEW | STRETCH ✓ | B10 |
| DEC-280 | Graphics | Persistent scorch decals capped at 40, cleared each wave | `src/game/render.js`, `src/game/fx3d.js` | S | DEC-265 | NEW | STRETCH ✓ | B10 |
| DEC-281 | Graphics | Frame-time record with all December effects at Full on a 2019 phone profile | `tools/fps.mjs` | S | DEC-266, DEC-262 | NEW | STRETCH (deferred: the 2D probe ships (tools/fps.mjs, 4x CPU, 390x844); a 3D record at Full needs WebGL and a 2019 phone) | B10 |
| DEC-282 | Graphics | Frostfair: snow on castle and towers in 3D during the event | `src/game/render3d.js`, `src/game/weather3d.js` | S | DEC-180 | NEW | STRETCH (deferred: needs DEC-180 (Frostfair Winter Watch, B06 factions), not built yet) | B10 |
| DEC-283 | Graphics | Light quality budget: max 60 live 2D particles; test | `src/game/fx.js`, `tests/dec-gfx.test.mjs` | S | DEC-265 | NEW | MUST ✓ | B10 |
| DEC-284 | Graphics | Settings: "Impact effects" toggle (default on at Full) | `src/ui/screens.js` | S | DEC-265 | NEW | STRETCH ✓ | B10 |
| DEC-285 | Graphics | Sunken City water ripples (2D cached, 3D shader-free) | `src/game/render.js`, `src/game/render3d.js` | S | DEC-194 | NEW | STRETCH (deferred: needs DEC-194 (Sunken City, B07 biomes), not built yet) | B10 |
| DEC-286 | Graphics | Foundry furnace light flicker obeys the flash guard | `src/game/render3d.js` | S | DEC-193, DEC-082 | NEW | STRETCH (deferred: needs DEC-193 (Clockwork Foundry, B07 biomes), not built yet) | B10 |
| DEC-287 | Heroes | Hero classes for Classic Hero Mode: Ranger, Engineer, Mage as a passive + one cooldown ability | `src/ui/herocontrols.js`, `src/game/engine.js`, `src/data/balance.js` | L | DEC-018 | NEW | STRETCH | B11 |
| DEC-288 | Heroes | Ranger: Volley (5 arrows, cd 20 s) — distinct from the Arrow Rain castle art (no stacking) | `src/data/balance.js`, `src/game/engine.js` | M | DEC-287 | NEW | STRETCH | B11 |
| DEC-289 | Heroes | Engineer: Instant Repair (one tower to full, cd 40 s); Mend art excluded when picked | `src/data/balance.js`, `src/game/engine.js` | M | DEC-287 | NEW | STRETCH | B11 |
| DEC-290 | Heroes | Mage: Meteor (cd 60 s) — Meteor art excluded when picked | `src/data/balance.js`, `src/game/engine.js` | M | DEC-287 | NEW | STRETCH | B11 |
| DEC-291 | Heroes | Class picker on the Hero Mode setup with ability ring (still, thin) | `src/ui/screens.js`, `src/ui/herocontrols.js` | M | DEC-287 | NEW | STRETCH | B11 |
| DEC-292 | Heroes | `settings`/profile field `heroClass` via migration; old saves default to none | `src/meta/profile.js`, `src/core/migrate.js` | S | DEC-287, DEC-001 | NEW | STRETCH | B11 |
| DEC-293 | Heroes | Sim: each class in Hero Mode, 6 runs — recorded | `tools/sim.mjs`, `docs/sim/` | S | DEC-288, DEC-289, DEC-290, DEC-024 | NEW | STRETCH | B11 |
| DEC-294 | Heroes | Tests: cooldowns tick in sim time; abilities deterministic; art exclusions apply | `tests/dec-heroes.test.mjs` | S | DEC-287 | NEW | STRETCH | B11 |
| DEC-295 | Heroes | Warrior class Duelist | `src/game/champion.js`, `src/ui/warrior.js` | L | — | DUPLICATE-of WR-13 | STRETCH | B11 |
| DEC-296 | Heroes | Warrior class Priest/Warden | `src/game/champion.js` | L | — | DUPLICATE-of WR-14 | STRETCH | B11 |
| DEC-297 | Heroes | Commander fourth doctrine Quartermaster | `src/game/commander.js` | M | — | DUPLICATE-of CM-18 | STRETCH | B11 |
| DEC-298 | Heroes | Quartermaster Ultimate Golden Hour | `src/game/commander.js` | M | DEC-297 | DUPLICATE-of CM-19 | STRETCH | B11 |
| DEC-299 | Heroes | Commander commands Rally, Decoy, Snare | `src/game/commander.js` | L | — | DUPLICATE-of CM-16 | STRETCH | B11 |
| DEC-300 | Heroes | Warrior rare perks Chain Attack, Mirror Step, Battle Cry | `src/game/champion.js` | M | — | DUPLICATE-of WR-11 | STRETCH | B11 |
| DEC-301 | Heroes | Warrior epic perk Last Bastion | `src/game/champion.js` | S | — | DUPLICATE-of WR-12 | STRETCH | B11 |
| DEC-302 | Heroes | Warrior captains get names, titles, a signature move | `src/game/champion.js` | M | — | DUPLICATE-of WR-05 | STRETCH | B11 |
| DEC-303 | Heroes | Boss slam telegraphs 0.6 s early | `src/game/champion.js`, `src/game/render3d.js` | M | — | DUPLICATE-of WR-04 | STRETCH | B11 |
| DEC-304 | Heroes | Warrior revive tap-to-hurry | `src/game/champion.js` | S | — | DUPLICATE-of WR-21 | STRETCH | B11 |
| DEC-305 | Heroes | Warrior per-class leaderboard | `functions/api/[[path]].js`, `src/ui/warrior.js` | M | — | DUPLICATE-of WR-16 | STRETCH | B11 |
| DEC-306 | Heroes | Warrior combo step and multiplier near the player | `src/ui/warrior.js` | S | — | DUPLICATE-of WR-02 | STRETCH | B11 |
| DEC-307 | Heroes | Warrior dodge cooldown ring | `src/ui/warrior.js` | S | — | DUPLICATE-of WR-03 | STRETCH | B11 |
| DEC-308 | Heroes | Warrior perk draft rarity colours, recommendation, reroll | `src/ui/warrior.js` | M | — | DUPLICATE-of WR-09 | STRETCH | B11 |
| DEC-309 | Heroes | Achievements per hero class (hold wave 30 as each) | `src/meta/achievements.js` | S | DEC-287 | NEW | STRETCH | B11 |
| DEC-310 | Heroes | Codex: compare Warrior classes, Commander doctrines and Hero classes in one page | `src/meta/codex.js` | S | DEC-287 | NEW | STRETCH | B11 |
| DEC-311 | Meta | `src/meta/shop.js`: weekly rotating Renown shop, 6 items seeded by `weekKey` + `Rng.fork('shop')` — works offline | `src/meta/shop.js`, `src/core/rng.js` | M | DEC-008 | NEW | MUST | B12 |
| DEC-312 | Meta | Shop screen in the Keep: items, prices, days left, owned marks (touch + keyboard) | `src/ui/shop.js`, `src/ui/screens.js` | M | DEC-311 | NEW | MUST | B12 |
| DEC-313 | Meta | Profile `shop` purchase log via migration; purchases go to existing `owned` cosmetics | `src/meta/profile.js`, `src/core/migrate.js` | S | DEC-311, DEC-001 | NEW | MUST | B12 |
| DEC-314 | Meta | Tests: same week → same stock on every device; no duplicates of owned items; Renown never negative | `tests/dec-shop.test.mjs` | S | DEC-313 | NEW | MUST | B12 |
| DEC-315 | Meta | Shop price bands from Wardrobe costs (−15% weekly feature) | `src/meta/shop.js`, `src/data/balance.js` | S | DEC-311 | NEW | STRETCH | B12 |
| DEC-316 | Meta | Eight new tower skins (Brass, Coral, Bonewhite, Skyglass, Soot, Tidewood, Aurora, Gearwork) | `src/meta/achievements.js`, `src/game/render.js`, `src/game/sprites.js` | M | — | NEW | STRETCH | B12 |
| DEC-317 | Meta | 3D material tints for the new tower skins | `src/game/models3d.js` | S | DEC-316 | NEW | STRETCH | B12 |
| DEC-318 | Meta | Six new castle styles (Sky Citadel, Foundry Hold, Drowned Keep, Bell Keep, Lantern Keep, Brass Keep) | `src/meta/achievements.js`, `src/game/castle-art.js`, `src/game/render3d.js` | M | — | NEW | STRETCH | B12 |
| DEC-319 | Meta | Shop stock pool includes the new skins and castles (not in the Wardrobe) | `src/meta/shop.js` | S | DEC-316, DEC-318, DEC-311 | NEW | STRETCH | B12 |
| DEC-320 | Meta | Stage rank badges (Bronze/Silver/Gold) for Gauntlet stages 3/5/8 | `src/meta/achievements.js`, `src/ui/profile.js` | S | — | DUPLICATE-of GA-09 | STRETCH | B12 |
| DEC-321 | Meta | Rank badges for every mode (thresholds in data), shown on mode cards | `src/meta/achievements.js`, `src/ui/modes.js`, `src/ui/local.js` | M | DEC-320 | NEW | STRETCH | B12 |
| DEC-322 | Meta | Personal-best trophy shelf screen (per mode, map, boss) | `src/ui/profile.js` | M | — | NEW | STRETCH | B12 |
| DEC-323 | Meta | Personal best per warlord on the trophy shelf | `src/ui/profile.js` | S | DEC-322 | DUPLICATE-of WF-08 | STRETCH | B12 |
| DEC-324 | Meta | Season Road weekly challenges (3 per week, seeded) worth XP | `src/meta/season.js`, `src/ui/season.js` | M | DEC-008 | NEW | STRETCH | B12 |
| DEC-325 | Meta | Season Road cosmetic rewards at tiers 10/20/30 | `src/meta/season.js` | S | — | NEW | STRETCH | B12 |
| DEC-326 | Meta | Season recap card when a month closes | `src/ui/season.js` | S | — | NEW | STRETCH | B12 |
| DEC-327 | Meta | Tests: weekly challenges deterministic per week; XP caps unchanged | `tests/season-road.test.mjs` | S | DEC-324 | NEW | STRETCH | B12 |
| DEC-328 | Meta | Keep: recommended next purchase by most-played mode | `src/ui/screens.js` | S | — | DUPLICATE-of MT-04 | STRETCH | B12 |
| DEC-329 | Meta | Keep: Renown per hour and time to next node | `src/ui/screens.js` | S | — | DUPLICATE-of MT-05 | STRETCH | B12 |
| DEC-330 | Meta | Weapon perk tree viewer with loadout save | `src/ui/loadout.js` | M | — | DUPLICATE-of MT-06 | STRETCH | B12 |
| DEC-331 | Meta | Named armory presets across modes | `src/ui/loadout.js` | M | — | DUPLICATE-of MT-07 | STRETCH | B12 |
| DEC-332 | Meta | 20 new achievements for low-coverage modes | `src/meta/achievements.js` | M | — | DUPLICATE-of MT-09 | STRETCH | B12 |
| DEC-333 | Meta | "Close to unlocking" achievements on home | `src/ui/home.js` | S | — | DUPLICATE-of MT-11 | STRETCH | B12 |
| DEC-334 | Meta | Overtime orders: tomorrow's first order | `src/meta/quests.js` | S | — | DUPLICATE-of MT-13 | STRETCH | B12 |
| DEC-335 | Meta | Supplies chest preview and streak | `src/ui/supplies.js` | S | — | DUPLICATE-of MT-15 | STRETCH | B12 |
| DEC-336 | Meta | 10 new feat titles with profile display | `src/meta/achievements.js`, `src/ui/profile.js` | S | — | DUPLICATE-of MT-16 | STRETCH | B12 |
| DEC-337 | Meta | Prestige benefit table before prestiging | `src/ui/prestige.js` | S | — | DUPLICATE-of MT-24 | STRETCH | B12 |
| DEC-338 | Meta | Weekly "Your week" insights card | `src/meta/insights.js` | S | — | DUPLICATE-of MT-26 | STRETCH | B12 |
| DEC-339 | Meta | Keep respec: one free node refund per week | `src/meta/profile.js`, `src/ui/screens.js` | M | — | DUPLICATE-of MT-03 | STRETCH | B12 |
| DEC-340 | Meta | Cloud sync of the save to the Realm account | `src/net/api.js`, `functions/api/[[path]].js` | L | DEC-001 | DUPLICATE-of MT-21 | STRETCH | B12 |
| DEC-341 | Meta | Castle art cooldowns and usage stats in the summary | `src/ui/screens.js` | S | — | DUPLICATE-of MT-08 | STRETCH | B12 |
| DEC-342 | Social | `src/game/replay.js`: per-wave input log (build, upgrade, sell, fire, art, boon) with sim-step stamps | `src/game/replay.js`, `src/game/engine.js` | L | DEC-010 | NEW | STRETCH | B13 |
| DEC-343 | Social | Determinism: every mode replays identically from seed + input log | `tests/dec-replay.test.mjs` | L | DEC-342 | DUPLICATE-of TX-10 | STRETCH | B13 |
| DEC-344 | Social | Keep the last 3 replays locally (size cap 200 KB, compressed) | `src/game/replay.js`, `src/meta/profile.js` | M | DEC-342 | NEW | STRETCH | B13 |
| DEC-345 | Social | Replay viewer at 1×/4× for Daily Siege and Classic | `src/ui/play.js`, `src/game/replay.js` | M | DEC-344 | DUPLICATE-of DS-03 | STRETCH | B13 |
| DEC-346 | Social | Optional replay upload with a run submit (one D1 write, size-capped, rate-limited) | `functions/api/[[path]].js`, `migrations/` | M | DEC-344 | NEW | STRETCH | B13 |
| DEC-347 | Social | Spike doc: server re-simulation cost on Workers free CPU limits (doc only, no code) | `docs/REPLAY-SPIKE.md` | S | DEC-342 | NEW | STRETCH | B13 |
| DEC-348 | Social | Clan wars D1 tables (`clan_wars`, `clan_war_scores`) via a new migration file | `migrations/`, `functions/api/[[path]].js` | M | — | NEW | STRETCH | B13 |
| DEC-349 | Social | Server pairs active clans each Friday (lazy on first request, no cron), shared weekend seed | `functions/api/[[path]].js` | M | DEC-348 | NEW | STRETCH | B13 |
| DEC-350 | Social | Clan war score = sum of members' best runs on the seed; validated like Daily | `functions/api/[[path]].js`, `src/game/rules.js` | M | DEC-349 | NEW | STRETCH | B13 |
| DEC-351 | Social | Clan war card: opponent, both totals, time left; fetch on open only | `src/ui/world.js` | M | DEC-350 | NEW | STRETCH | B13 |
| DEC-352 | Social | Winning clan earns a banner cosmetic claimable next week | `functions/api/[[path]].js`, `src/meta/achievements.js` | S | DEC-350 | NEW | STRETCH | B13 |
| DEC-353 | Social | API smoke tests for clan wars: pairing, submit validation, rate limits | `tests/api.smoke.mjs` | M | DEC-350 | DUPLICATE-of TX-17 | STRETCH | B13 |
| DEC-354 | Social | Admin panel lists clan wars and the new boards | `admin/` | S | DEC-348 | DUPLICATE-of TX-18 | STRETCH | B13 |
| DEC-355 | Social | Live co-op spike: `docs/COOP-SPIKE.md` (Durable Object room, intents, cost) — no Worker built | `docs/COOP-SPIKE.md`, `docs/FUTURE.md` | S | — | NEW | STRETCH | B13 |
| DEC-356 | Social | Friends' activity feed | `src/ui/world.js` | M | — | DUPLICATE-of SO-01 | STRETCH | B13 |
| DEC-357 | Social | Allied Towers usage stats | `src/ui/world.js` | S | — | DUPLICATE-of SO-02 | STRETCH | B13 |
| DEC-358 | Social | 10 more clan salutes with filter pass | `src/data/balance.js` | S | — | DUPLICATE-of SO-03 | STRETCH | B13 |
| DEC-359 | Social | Clan weekly goal bar with member contributions | `src/ui/world.js` | S | — | DUPLICATE-of SO-04 | STRETCH | B13 |
| DEC-360 | Social | Clan leaderboard by mode | `functions/api/[[path]].js`, `src/ui/world.js` | M | — | DUPLICATE-of SO-05 | STRETCH | B13 |
| DEC-361 | Social | World Siege damage meter and countdown | `src/ui/world.js` | S | — | DUPLICATE-of SO-06 | STRETCH | B13 |
| DEC-362 | Social | World Siege contribution rank and reward screen | `src/ui/world.js` | S | — | DUPLICATE-of SO-07 | STRETCH | B13 |
| DEC-363 | Social | Daily Rally tomorrow estimate | `src/ui/world.js` | S | — | DUPLICATE-of SO-08 | STRETCH | B13 |
| DEC-364 | Social | Realm map legend and tap-to-inspect | `src/ui/realm.js` | S | — | DUPLICATE-of SO-09 | STRETCH | B13 |
| DEC-365 | Social | Send a friend a seed and mode with a message | `src/ui/world.js`, `functions/api/[[path]].js` | M | — | DUPLICATE-of SO-10 | STRETCH | B13 |
| DEC-366 | Social | Share a run summary as text and a short link | `src/meta/recap.js` | S | — | DUPLICATE-of SO-12 | STRETCH | B13 |
| DEC-367 | Social | Report/block for clan and friend features | `src/ui/world.js`, `functions/api/[[path]].js` | M | — | DUPLICATE-of SO-13 | STRETCH | B13 |
| DEC-368 | Social | Invisible-mode toggle for online status | `src/ui/world.js` | S | — | DUPLICATE-of SO-15 | STRETCH | B13 |
| DEC-369 | Social | "Friends only" filter on every board | `src/ui/world.js` | S | — | DUPLICATE-of SO-16 | STRETCH | B13 |
| DEC-370 | Social | Daily Siege: compare layout efficiency to the day's median | `functions/api/[[path]].js`, `src/ui/local.js` | M | — | DUPLICATE-of DS-11 | STRETCH | B13 |
| DEC-371 | Social | Warfront weekly rank change line | `functions/api/[[path]].js`, `src/ui/modes.js` | S | — | DUPLICATE-of WF-09 | STRETCH | B13 |
| DEC-372 | Mode QoL | Gauntlet carry-over screen between stages | `src/ui/play.js` | M | — | DUPLICATE-of GA-02 | STRETCH | B14 |
| DEC-373 | Mode QoL | Gauntlet auto-suggest build button (`threatProfile` + `autobuild`) | `src/ui/play.js`, `src/game/autobuild.js` | M | — | DUPLICATE-of GA-05 | STRETCH | B14 |
| DEC-374 | Mode QoL | Gauntlet "rebuild last stage layout" | `src/ui/play.js`, `src/game/maps.js` | M | — | DUPLICATE-of GA-06 | STRETCH | B14 |
| DEC-375 | Mode QoL | Gauntlet per-stage best board | `functions/api/[[path]].js` | M | — | DUPLICATE-of GA-08 | STRETCH | B14 |
| DEC-376 | Mode QoL | Gauntlet break skippable/extendable | `src/game/modes.js` | S | — | DUPLICATE-of GA-12 | STRETCH | B14 |
| DEC-377 | Mode QoL | Endurance setup live power summary | `src/ui/modes.js` | S | — | DUPLICATE-of EN-01 | STRETCH | B14 |
| DEC-378 | Mode QoL | Endurance save and name up to 5 layouts per map | `src/meta/profile.js`, `src/ui/modes.js` | M | — | DUPLICATE-of EN-02 | STRETCH | B14 |
| DEC-379 | Mode QoL | Endurance layout short codes (uses DEC short codes) | `src/core/rng.js`, `src/ui/modes.js` | M | DEC-012 | DUPLICATE-of EN-03 | STRETCH | B14 |
| DEC-380 | Mode QoL | Endurance surge preview | `src/ui/play.js` | S | — | DUPLICATE-of EN-05 | STRETCH | B14 |
| DEC-381 | Mode QoL | Endurance surge timeline on summary | `src/ui/screens.js` | S | — | DUPLICATE-of EN-08 | STRETCH | B14 |
| DEC-382 | Mode QoL | Last Stand layout save/share | `src/ui/modes.js` | S | — | DUPLICATE-of LS-01 | STRETCH | B14 |
| DEC-383 | Mode QoL | Last Stand garrison auto-fill | `src/ui/play.js` | S | — | DUPLICATE-of LS-05 | STRETCH | B14 |
| DEC-384 | Mode QoL | Last Stand best-run note | `src/meta/profile.js` | S | — | DUPLICATE-of LS-08 | STRETCH | B14 |
| DEC-385 | Mode QoL | Last Stand survival percentile | `functions/api/[[path]].js` | S | — | DUPLICATE-of LS-11 | STRETCH | B14 |
| DEC-386 | Mode QoL | Sprint early-call one-time tip | `src/ui/play.js` | S | — | DUPLICATE-of SP-03 | STRETCH | B14 |
| DEC-387 | Mode QoL | Sprint build-order checklist | `src/ui/modes.js` | S | — | DUPLICATE-of SP-07 | STRETCH | B14 |
| DEC-388 | Mode QoL | Sprint calm build-timer ring | `src/ui/play.js` | S | — | DUPLICATE-of SP-08 | STRETCH | B14 |
| DEC-389 | Mode QoL | Sprint per-level board shortcuts | `src/ui/screens.js` | S | — | DUPLICATE-of SP-11 | STRETCH | B14 |
| DEC-390 | Mode QoL | Warfront Champion health label and line | `src/ui/play.js` | S | — | DUPLICATE-of WF-04 | STRETCH | B14 |
| DEC-391 | Mode QoL | Warfront squad explanation on prep | `src/ui/modes.js` | S | — | DUPLICATE-of WF-05 | STRETCH | B14 |
| DEC-392 | Mode QoL | Commander reload window tick and bracket | `src/ui/commander.js` | S | — | DUPLICATE-of CM-07 | STRETCH | B14 |
| DEC-393 | Mode QoL | Commander perfect-reload drill | `src/ui/commander.js` | M | — | DUPLICATE-of CM-08 | STRETCH | B14 |
| DEC-394 | Mode QoL | Commander combo meter Fever tick | `src/ui/commander.js` | S | — | DUPLICATE-of CM-09 | STRETCH | B14 |
| DEC-395 | Mode QoL | Commander boss weak-point ring | `src/game/render.js`, `src/game/render3d.js` | S | — | DUPLICATE-of CM-10 | STRETCH | B14 |
| DEC-396 | Mode QoL | Commander engineer queue display and override | `src/ui/commander.js` | M | — | DUPLICATE-of CM-20 | STRETCH | B14 |
| DEC-397 | Mode QoL | Commander engineer log lines | `src/ui/commander.js` | S | — | DUPLICATE-of CM-21 | STRETCH | B14 |
| DEC-398 | Mode QoL | Commander "Counter" build order | `src/game/commander.js`, `src/game/autobuild.js` | M | — | DUPLICATE-of CM-22 | STRETCH | B14 |
| DEC-399 | Mode QoL | Warrior minimap | `src/ui/warrior.js` | M | — | DUPLICATE-of WR-07 | STRETCH | B14 |
| DEC-400 | Mode QoL | Warrior achievements | `src/meta/achievements.js` | S | — | DUPLICATE-of WR-23 | STRETCH | B14 |
| DEC-401 | Mode QoL | Warrior no-WebGL notice | `src/ui/warrior.js` | S | — | DUPLICATE-of WR-24 | STRETCH | B14 |
| DEC-402 | Mode QoL | Trial hints (needs a solver) | `src/game/modes.js`, `src/game/autobuild.js` | L | — | DUPLICATE-of DS-02 | STRETCH | B14 |
| DEC-403 | Mode QoL | Assault army presets | `src/ui/assault.js` | S | — | DUPLICATE-of AS-03 | STRETCH | B14 |
| DEC-404 | Mode QoL | Assault scouting taps | `src/ui/assault.js` | S | — | DUPLICATE-of AS-05 | STRETCH | B14 |
| DEC-405 | Mode QoL | Assault sally timer | `src/ui/assault.js` | S | — | DUPLICATE-of AS-08 | STRETCH | B14 |
| DEC-406 | Mode QoL | Assault: every unit deployable in a bot run (test) | `tests/assault.test.mjs` | S | — | DUPLICATE-of AS-10 | STRETCH | B14 |
| DEC-407 | Mode QoL | Artillery measurement over more seeds (flagged constant only) | `tools/sim.mjs` | S | — | DUPLICATE-of TX-03 | STRETCH | B15 |
| DEC-408 | Mode QoL | Dominion turn summary dialog | `src/ui/dominion.js` | M | — | DUPLICATE-of DM-01 | STRETCH | B15 |
| DEC-409 | Mode QoL | Dominion battle-or-auto remembered | `src/ui/dominion.js` | S | — | DUPLICATE-of DM-06 | STRETCH | B15 |
| DEC-410 | Mode QoL | Dominion province filters | `src/ui/dominion.js` | S | — | DUPLICATE-of DM-07 | STRETCH | B15 |
| DEC-411 | Mode QoL | Dominion tech tree viewer | `src/ui/dominion.js` | M | — | DUPLICATE-of DM-13 | STRETCH | B15 |
| DEC-412 | Mode QoL | Dominion diplomacy attitude bars | `src/ui/dominion.js` | M | — | DUPLICATE-of DM-19 | STRETCH | B15 |
| DEC-413 | Mode QoL | Dominion map legend and border toggle | `src/ui/dommap.js` | S | — | DUPLICATE-of DM-29 | STRETCH | B15 |
| DEC-414 | Mode QoL | Dominion achievements | `src/meta/achievements.js` | S | — | DUPLICATE-of DM-36 | STRETCH | B15 |
| DEC-415 | Mode QoL | Warlord post status ring | `src/ui/commander.js` | S | — | DUPLICATE-of WL-05 | STRETCH | B15 |
| DEC-416 | Mode QoL | Warlord warband warning line | `src/ui/commander.js` | S | — | DUPLICATE-of WL-06 | STRETCH | B15 |
| DEC-417 | Mode QoL | Warlord marshal ability bar and XP | `src/ui/commander.js` | S | — | DUPLICATE-of WL-07 | STRETCH | B15 |
| DEC-418 | Mode QoL | Warlord veterancy chevrons | `src/game/render3d.js` | S | — | DUPLICATE-of WL-13 | STRETCH | B15 |
| DEC-419 | Mode QoL | Warlord palisade bar with repair tag | `src/ui/commander.js` | S | — | DUPLICATE-of WL-15 | STRETCH | B15 |
| DEC-420 | Mode QoL | Warlord Town Bell cooldown ring | `src/ui/commander.js` | S | — | DUPLICATE-of WL-16 | STRETCH | B15 |
| DEC-421 | Mode QoL | Warlord objectives panel | `src/ui/commander.js` | S | — | DUPLICATE-of WL-20 | STRETCH | B15 |
| DEC-422 | Mode QoL | Warlord end-of-stronghold report | `src/ui/commander.js` | S | — | DUPLICATE-of WL-22 | STRETCH | B15 |
| DEC-423 | Mode QoL | Warlord: post builds/tech apply once and persist (test) | `tests/warlord.test.mjs` | S | — | DUPLICATE-of WL-28 | STRETCH | B15 |
| DEC-424 | Mode QoL | Raid 300 s ring on the clock | `src/ui/assault.js` | S | — | DUPLICATE-of RD-07 | STRETCH | B15 |
| DEC-425 | Mode QoL | Raid par time from the bot | `src/ui/assault.js`, `src/game/assault.js` | S | — | DUPLICATE-of RD-08 | STRETCH | B15 |
| DEC-426 | Mode QoL | Sea Siege lane labels | `src/game/render.js` | S | — | DUPLICATE-of SS-02 | STRETCH | B15 |
| DEC-427 | Mode QoL | Sea Siege carrack shelling warning | `src/game/render.js`, `src/game/render3d.js` | M | — | DUPLICATE-of SS-04 | STRETCH | B15 |
| DEC-428 | Mode QoL | Sea Siege fire galley aim line | `src/game/render.js`, `src/game/render3d.js` | S | — | DUPLICATE-of SS-05 | STRETCH | B15 |
| DEC-429 | Mode QoL | Sea Siege one-run and arrows-only feats | `src/meta/achievements.js` | S | — | DUPLICATE-of SS-13 | STRETCH | B15 |
| DEC-430 | Release | Bump `VERSION` to 1.70.0 in `balance.js` and `sw.js` together (cache name rolls) | `src/data/balance.js`, `sw.js` | S | — | NEW | MUST | B15 |
| DEC-431 | Release | `patch-notes/1.70.0.md` and README "December update — v1.70.0" section | `patch-notes/1.70.0.md`, `README.md` | S | DEC-430 | NEW | MUST | B15 |
| DEC-432 | Release | Tick shipped IMPROVEMENTS ids (`[x]`) with file refs; update the header counts | `IMPROVEMENTS.md` | S | DEC-430 | NEW | MUST | B15 |
| DEC-433 | Release | `npm run check` green: syntax, balance sanity, full test suite | `tools/check.mjs` | S | DEC-430 | NEW | MUST | B15 |
| DEC-434 | Release | DESIGN.md tower/foe tables refreshed (it still says 13 towers / 19 foes) | `docs/DESIGN.md` | S | — | NEW | STRETCH | B15 |
| DEC-435 | Release | Flip `DEC_FLAGS` for content that passed sims; leave the rest dark | `src/data/balance.js` | S | DEC-433 | NEW | MUST | B15 |
| DEC-436 | Release | Phone pass: 45 fps at Balanced on two biome maps with every December effect | `tools/fps.mjs` | S | DEC-281 | NEW | STRETCH | B15 |
| DEC-437 | Release | Offline smoke: airplane-mode load, Practice, Forge-a-map code, Shop browse all work | `tests/dec-offline.test.mjs` | S | DEC-433 | NEW | MUST | B15 |

## Batch plan

Each batch is shippable on its own and must leave `npm test` (and `npm run check`) green. Order follows dependencies: no entry depends on a later batch (checked when this file was generated). MUST items sit mostly in B01–B08.

### B01 · Foundations

- **Goal:** Save-migration scaffolding, settings schema, rng helpers, offline and sim-recording harnesses everything later leans on.
- **Entries:** DEC-001–DEC-030 (30 entries; 25 MUST)
- **Save-format impact:** YES: profile v1→v2 and run-save `v` field; fixtures from 1.60/1.66/1.69.2 must load.
- **Sim impact:** None (adds `--json` and the recording log).
- **Server impact:** None (only a test-only short-code validator import).
- **Status (v1.70.0):** shipped DEC-001–024, DEC-028 (MUST) and DEC-029, DEC-030 (STRETCH); DEC-025, DEC-026, DEC-027 deferred. Sim unchanged (avg 48.5 before and after, `docs/sim/RESULTS.md`). For later batches: `qualityCaps(...).decExtras`, `DEC_FLAGS`/`decOn`, `rng.fork`, `shortCode`/`parseShortCode`, `t()`, `SETTINGS_SCHEMA` (add new settings there), `PROFILE_STEPS` (add a step + fixture for any profile shape change), `node tools/modgraph.mjs --write` after adding a module.

### B02 · Controls & input

- **Goal:** Keyboard-only play, rebinding, gamepad — every later feature inherits the input layer.
- **Entries:** DEC-031–DEC-060 (30 entries; 12 MUST)
- **Save-format impact:** Adds `settings.keys` (via the B01 migration path; defaults for old saves).
- **Sim impact:** None.
- **Server impact:** None.
- **Status (v1.70.1):** shipped DEC-031–035, DEC-037, DEC-039–041, DEC-049–051 (all 12 MUST) and DEC-036, DEC-038, DEC-044, DEC-046, DEC-055, DEC-056 (STRETCH; DEC-056 was already in 1.69 and now has a test); DEC-042, 043, 045, 047, 048, 052, 053, 054, 057–060 deferred. Profile v2→v3 adds `settings.keys` (fixture `profile-1.70.0`). Sim unchanged (no balance change). For later batches: actions live in `ACTIONS` in `src/ui/keys.js` (add one there plus a `key.<id>` string in `src/ui/i18n.js`, and a `case` in `PlaySession.keyAction`); look keys up with `actionsFor(e, settings.keys, ctx)`, never `e.key`; game-side cursor actions are `runAction` in `src/ui/cursor.js`; pad intents arrive in `PlaySession.padIntent`; a dialog of choices marks its buttons `data-pick` for 1–9.

### B03 · Accessibility & readability

- **Goal:** Colourblind patterns, text size, high contrast, reduced motion, screen-reader labels.
- **Entries:** DEC-061–DEC-091 (31 entries; 15 MUST)
- **Save-format impact:** Adds a11y settings (colourblind becomes an enum: migration maps `true`→`deuteranopia`).
- **Sim impact:** None.
- **Server impact:** None.
- **Status (v1.70.2):** shipped DEC-061, 062, 065–069, 071–073, 075, 076, 082, 089, 091 (all 15 MUST) and DEC-063, 064, 070, 080, 090 (STRETCH); DEC-074, 077–079, 081, 083–088 deferred. Profile v3→v4 turns `settings.colorblind` into a palette id (`true`→`deuteranopia`; fixture `profile-1.70.1`) and adds `textSize`, `highContrast`, `hints`, `dmgSize`. Sim unchanged (no balance change; the engine's `hit` event only gained the damage `type`). For later batches: colours that carry meaning come from `paletteFor()` / `renderer.pal` in `src/ui/palette.js` (patterns through the cached `patternFor()`, never `createPattern` per frame); gate every hint with `hintOn(settings, 'field'|'tip')` from `src/ui/a11y.js` (renderers: `this.hints !== 'off'`); ask `motionReduced(settings)`, never `settings.reducedMotion`; big flashes go through `FlashGuard` (`src/game/fx.js`); new icon-only controls need an `aria-label` (tips.js shows it); screen-reader lines go through `PlaySession.sr.say()`.

### B04 · In-run clarity

- **Goal:** Stats panel, tower comparison, build filters, synergy and miss hints.
- **Entries:** DEC-092–DEC-123 (32 entries; 13 MUST)
- **Save-format impact:** Only if CL-19 (mid-wave resume) lands: run-save v2 with an old-save test.
- **Sim impact:** None (presentation and read-only counters).
- **Server impact:** None.

### B05 · New towers

- **Goal:** Bell Tower, Alchemist, Lighthouse, Siege Golem, each with sim results.
- **Entries:** DEC-124–DEC-153 (30 entries; 19 MUST)
- **Save-format impact:** Run saves may contain new tower ids: 1.69 saves load unchanged; 1.70 saves restore them (test).
- **Sim impact:** YES: one recorded sim per tower.
- **Server impact:** None (towers are accepted by existing score bounds; confirm `maxScore` margin).

### B06 · Factions & faction bosses

- **Goal:** Undead, Beastmen, Clockwork rosters plus three bosses; Frostfair Winter Watch extras.
- **Entries:** DEC-154–DEC-182 (29 entries; 14 MUST)
- **Save-format impact:** None.
- **Sim impact:** YES: per-faction sims; existing seeds must keep identical waves.
- **Server impact:** None (no new boards).

### B07 · Biomes

- **Goal:** Sky Islands, Clockwork Foundry, Sunken City as map-bound biomes with hazards.
- **Entries:** DEC-183–DEC-206 (24 entries; 10 MUST)
- **Save-format impact:** None.
- **Sim impact:** YES: one sim per biome.
- **Server impact:** `validateRun` refuses biome fields on boards that do not know their rules (`biomeRunReason`).
- **Status (v1.70.6):** shipped all 10 MUST (DEC-183, 184, 186, 188, 189, 190, 191, 198, 199, 203) and STRETCH DEC-185, 187, 192, 193, 194, 197; DEC-195, 196, 200, 201, 202, 204, 205, 206 deferred (reasons in the rows). Seven fields carry a `biome`: Sky (Cloudbridge, Floating Steps, Windspire), Foundry (The Crucible, Gearworks), Sunken (Drowned Plaza, Coral Stairs). No profile or run-save change (the flood is a pure function of seed and wave; a mid-flood save resumes into the same water). Sims in `docs/sim/RESULTS.md` (DEC-199): 50 runs per field at keep 0 within 20% of Meadow (45.3 over the same seeds); the 13 old fields give identical waves before and after. Server: `biomeRunReason` in `src/game/rules.js` refuses a biome field on the Daily, siege, trial and every new-mode board. For later batches: the biome of a map is `map.biome` (`DEC_BIOMES`, `biomeOfMap` in `src/game/biomes.js`); Foundry plating uses existing foes, so the factions batch (B06) can swap the Clockwork roster in for `platingFor`; `floodState(seed, wave)` is the only flood source; draw flood and gust layers through `src/game/biome-draw.js` (cached, pattern-coded).

### B08 · Levels & map generator

- **Goal:** 13 hand-made maps with distinct chokepoints; seeded generator with short share codes.
- **Entries:** DEC-207–DEC-238 (32 entries; 17 MUST)
- **Save-format impact:** Profile stores last forged codes (small list, default empty).
- **Sim impact:** YES: per-map and 50-seed generator sims.
- **Server impact:** YES: validator rejects generated-map runs on ranked boards.
- **Status (v1.70.5):** shipped all 17 MUST (DEC-207, 208, 210, 211, 213, 216, 217, 220–223, 225–228, 233, 234) and STRETCH DEC-209, 215, 218, 224, 229, 230, 231, 238: ten new fields (`DEC_MAPS` in `src/game/maps.js`), `chokepoints(map)`, the Forge (`src/game/mapgen.js`, `src/ui/forge.js`, mode `forge`, Realm only). Deferred: DEC-212, 214, 219, 232, 235, 236, 237 (reasons in the rows). Profile v4→v5 adds `forged` (`profile4to5`, fixture `profile-1.70.4`). Sims in `docs/sim/RESULTS.md` (DEC-222, DEC-233): every field within 20% of Meadow at keep 0 and 2; the 50-seed forge sweep averages the same as Meadow over 50 seeds. Server: `POST runs` refuses map `forge` outside mode `forge` (`generatedRunReason`). For later batches: a map's `look`/`decor` repaint only the first land; B07 can give the sky, foundry and sunken fields their biome rules by id (`cloudbridge`, `windspire`, `steps`, `gearworks`, `crucible`, `drowned`, `coral`).

### B09 · Modes

- **Goal:** Practice, Blind Siege, Mirror Siege, Custom Siege; mode-board duplicates.
- **Entries:** DEC-239–DEC-261 (23 entries; 7 MUST)
- **Save-format impact:** Local bests for new modes under `p.local` (default empty).
- **Sim impact:** YES: tools/modesim.mjs per mode.
- **Server impact:** Only for STRETCH boards (Seed of the day, Hardcore Endurance, Warlord Hard, Daily Blind): new board ids + validation in functions/api/[[path]].js.

### B10 · Graphics

- **Goal:** Day/night, impact particles, castle damage stages, pooling — all behind quality and reduced motion.
- **Entries:** DEC-262–DEC-286 (25 entries; 8 MUST)
- **Save-format impact:** None.
- **Sim impact:** None (visual only; pooling must not change sim results — assert).
- **Server impact:** None.
- **Status (v1.70.4):** shipped DEC-262, 264, 265, 267, 268, 269, 272, 283 (all 8 MUST) and DEC-263, 266, 270, 271, 277, 279, 280, 284 (STRETCH); DEC-273–276, 278, 281, 282, 285, 286 deferred (reasons in the table). No profile change (the new `impactFx` setting arrives through `SETTINGS_SCHEMA` defaults). Sim unchanged (avg 48.5 on main and on the branch, `docs/sim/RESULTS.md`; `tests/dec-gfx.test.mjs` also runs a seeded game with every effect attached and with the old projectile loop, and gets identical results). `DEC_FLAGS.extras3d` is now on (Full only). For later batches: damage stages in `src/game/damage-stages.js` (`castleStage`, `towerStage`, `CASTLE_LOOK`); the day/night curve in `src/game/daynight.js` (`hourForWave`, `sampleDay`, `DayClock`; `Renderer3D.dayNight` gates on `caps.dayNight` and skips Night Siege); 2D impacts `fx.impact(x, y, kind, power)` with `impactKind({ type, tower, poison })`, `fx.muzzle`, `fx.scorch`/`clearScorch`, caps `IMPACT_CAP`/`PART_CAP` (Light: 60 impacts inside the old 140 total); 3D `fx3.impact`, `fx3.torches`, `fx3.clearScorch` (gate on `caps.decExtras`); FX takes `fx.pal` and a presentation-only `fx.rand`; `renderer.highContrast`; `tools/fps.mjs` for frame times.

### B11 · Hero classes

- **Goal:** Classic Hero Mode classes (Ranger/Engineer/Mage) plus Warrior/Commander duplicates.
- **Entries:** DEC-287–DEC-310 (24 entries; 0 MUST)
- **Save-format impact:** Adds `heroClass` via migration.
- **Sim impact:** YES: one sim per class.
- **Server impact:** Only WR-16 (per-warrior board).

### B12 · Meta & cosmetics

- **Goal:** Weekly Renown shop, new skins/castles, rank badges, trophy shelf, Season Road extras.
- **Entries:** DEC-311–DEC-341 (31 entries; 4 MUST)
- **Save-format impact:** YES: `shop` purchase log via migration.
- **Sim impact:** None.
- **Server impact:** None except MT-21 cloud sync (STRETCH).

### B13 · Social, replays & co-op spike

- **Goal:** Weekend clan wars, per-wave replay recording, live co-op spike doc.
- **Entries:** DEC-342–DEC-371 (30 entries; 0 MUST)
- **Save-format impact:** Replays stored under a separate key with a size cap.
- **Sim impact:** Replay determinism test doubles as a sim check.
- **Server impact:** YES: clan-war tables (new migration file), lazy pairing, validation, rate limits; ≤1 D1 write per run.

### B14 · Mode QoL (IMPROVEMENTS)

- **Goal:** Gauntlet, Endurance, Last Stand, Sprint, Warfront, Commander, Warrior, Assault quality of life.
- **Entries:** DEC-372–DEC-406 (35 entries; 0 MUST)
- **Save-format impact:** Endurance/Last Stand layouts saved under `p.layouts` (default empty).
- **Sim impact:** None.
- **Server impact:** GA-08 and LS-11 need board changes.

### B15 · Remaining QoL & release

- **Goal:** Dominion, Warlord, Raid, Sea Siege items, then the 1.70.0 release tasks.
- **Entries:** DEC-407–DEC-437 (31 entries; 6 MUST)
- **Save-format impact:** None beyond earlier batches; final old-save sweep.
- **Sim impact:** Final balance report.
- **Server impact:** None.

## Summary

| Batch | Name | Entries | NEW | DUPLICATE | MUST | STRETCH |
|---|---|---|---|---|---|---|
| B01 | Foundations | 30 | 23 | 7 | 25 | 5 |
| B02 | Controls & input | 30 | 18 | 12 | 12 | 18 |
| B03 | Accessibility & readability | 31 | 19 | 12 | 15 | 16 |
| B04 | In-run clarity | 32 | 14 | 18 | 13 | 19 |
| B05 | New towers | 30 | 30 | 0 | 19 | 11 |
| B06 | Factions & faction bosses | 29 | 29 | 0 | 14 | 15 |
| B07 | Biomes | 24 | 24 | 0 | 10 | 14 |
| B08 | Levels & map generator | 32 | 31 | 1 | 17 | 15 |
| B09 | Modes | 23 | 15 | 8 | 7 | 16 |
| B10 | Graphics | 25 | 20 | 5 | 8 | 17 |
| B11 | Hero classes | 24 | 10 | 14 | 0 | 24 |
| B12 | Meta & cosmetics | 31 | 15 | 16 | 4 | 27 |
| B13 | Social, replays & co-op spike | 30 | 10 | 20 | 0 | 30 |
| B14 | Mode QoL (IMPROVEMENTS) | 35 | 0 | 35 | 0 | 35 |
| B15 | Remaining QoL & release | 31 | 8 | 23 | 6 | 25 |
| **Total** | | **437** | **266** | **171** | **150** | **287** |

Open IMPROVEMENTS items referenced: 170 distinct ids (of 215 open). The rest stay in IMPROVEMENTS.md for a later update.
