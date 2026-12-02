# Modes

Every mode id the game can start, the leaderboard it ranks on, how its seed is made and how the server checks a run.
`tests/modes.test.mjs` fails when a mode id in `ALL_MODES` (`src/game/modes.js`) has no row here, or a row names a mode
that no longer exists. Add the row in the same commit as the mode.

- **Board**: the `bests.board` ids a run can write (`functions/api/[[path]].js`, `POST runs`). "Realm only" means the run
  feeds kills and waves to the Realm, Rally and World Siege but ranks on no board.
- **Seed**: how the run's seed is chosen. Seeded runs draw only from `src/core/rng.js`, so a seed replays the same waves.
- **Validation**: the check the server runs before it accepts the run: `validateRun` (`src/game/rules.js`), which hands
  the weekly modes to `validateModeRun` (`src/game/modes.js`) and the attack modes to `validateAssaultRun`
  (`src/game/assault.js`).

## Classic (`CLASSIC_MODES`)

| Mode | Board | Seed | Validation |
|---|---|---|---|
| `normal` | `wave`, `score`, `hero` (commander kills), `ascend` (Ascension 1+); head-start runs rank on `wave` by a discounted wave only | `randomSeed()`; "Play this seed again" reuses the last one | `validateRun`: wave cap, kills and score ceilings, at least `MIN_SECONDS_PER_WAVE` per wave |
| `frontier` | as `normal` | `randomSeed()`; the map itself is generated from the run seed | as `normal` |
| `daily` | as `normal`, plus `daily` for the day's seed from wave 1 | `daily-YYYY-MM-DD` on the shared (Central) clock, `dailySetup()` | as `normal`, starts on wave 1, seed must be today's or yesterday's |
| `challenge` | as `normal` | the friend's seed, map and modifiers from the `#c=` link | as `normal`, starts on wave 1 |
| `march` | as `normal` | `randomSeed()` on the province's map | as `normal` |

## Weekly modes (`MODE_IDS`)

| Mode | Board | Seed | Validation |
|---|---|---|---|
| `warfront` | `warfront` (furthest wave), weekly seed only | `weeklySetup('warfront', week)`; another map gives `seed:map` and is practice | `validateModeRun`, starts on wave 1 |
| `gauntlet` | `gauntlet` (furthest wave) | `randomSeed()`; the map changes after each boss | `validateModeRun`, starts on wave 1 |
| `endurance` | `endurance` (longest clock), weekly seed only | `weeklySetup('endurance', week)` | `validateModeRun`, starts on wave 1 |
| `laststand` | `laststand` (longest clock), weekly seed only | `weeklySetup('laststand', week)` | `validateModeRun`, starts on wave 1 |
| `sprint` | `sprint`, `sprint_recruit`, `sprint_veteran`, `sprint_legend` (fastest clear per level), weekly seed only | `weeklySetup('sprint', week)` | `validateModeRun`: clock no faster than `sprintMinSeconds`, starts on wave 1 |

## Local modes (`LOCAL_MODES`)

| Mode | Board | Seed | Validation |
|---|---|---|---|
| `hero` | Realm only | `randomSeed()` | `validateRun` local branch: pace from the start wave |
| `siege` | `siege` (today's puzzle score) | `siege-YYYY-MM-DD`, `siegeSetup()` | `validateRun`: wave ≤ 20, a minimum duration; score ≤ `SIEGE_MAX` |
| `bossrush` | `bossrush` (bosses felled) | `randomSeed()` | `validateRun`: wave on a boss wave, a minimum duration per boss |
| `draft` | Realm only | `randomSeed()` | `validateRun` local branch |
| `night` | Realm only | `randomSeed()` | `validateRun` local branch |
| `duo` | Realm only | `randomSeed()` | `validateRun` local branch |
| `sudden` | Realm only | `randomSeed()` | `validateRun` local branch |
| `boonstorm` | Realm only | `randomSeed()` | `validateRun` local branch |
| `trials` | Realm only | `trial-<id>` (fixed per puzzle) | `validateRun`: wave ≤ 30 |
| `dominion` | Realm only | `dom-<campaign>-<province>-<turn>-<kind>` | `validateRun`: at most 12 waves past the start |
| `warrior` | Realm only | `randomSeed()` | `validateRun` local branch |
| `seasiege` | Realm only | `randomSeed()` | `validateRun` local branch |
| `forge` | Realm only (forged fields are unranked) | the field's 8-character share code (`src/game/mapgen.js`): the code is both the map and the run seed | `validateRun` local branch; `POST runs` also refuses map `forge` in any other mode and mode `forge` on any other map (`generatedRunReason`) |
| `assault` | Realm only | `randomSeed()` | `validateAssaultRun`: strongholds, pace and kill ceilings |
| `raid` | `raid` (today's camp score) | `raid-YYYY-MM-DD`, `raidSetup()` | `validateAssaultRun`; score ≤ `RAID_MAX` |
| `conquest` | Realm only | `conquest-<province>-<randomSeed()>` | `validateAssaultRun` |
| `blitz` | Realm only | `blitz-<week>`, `blitzSetup()` | `validateAssaultRun` |
| `warlord` | Realm only | `randomSeed()` | `validateAssaultRun` |
| `warassault` | Realm only | `randomSeed()` | `validateAssaultRun` |
