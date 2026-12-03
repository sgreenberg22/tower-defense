# Balance sim results

One row per recorded run of `tools/sim.mjs`, appended by `node tools/simrecord.mjs DEC-0NN [sim args] --note "…"`. Newest last. Do not edit rows by hand.

| Date | Entry | Version | Args | Runs | Waves | Avg | Min | Max | Note |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-01 | DEC-024 | 1.70.0 | `6 meadow --hero` | 6 | 45, 48, 48, 48, 49, 53 | 48.5 | 45 | 53 | v1.70 B01 foundations: no balance change (npm run sim baseline; main 1.69.2 gave 45, 48, 48, 48, 49, 53 avg 48.5) |
| 2026-12-02 | DEC-267 | 1.70.2 | `6 meadow --hero` | 6 | 45, 48, 48, 48, 49, 53 | 48.5 | 45 | 53 | B10 baseline: main (1.70.2) before the graphics batch |
| 2026-12-02 | DEC-267 | 1.70.4 | `6 meadow --hero` | 6 | 45, 48, 48, 48, 49, 53 | 48.5 | 45 | 53 | B10 after: v1.70.4 graphics (pooling, impacts, damage stages, day/night) — identical to main |
| 2026-12-02 | DEC-222 | 1.70.1 | `6 meadow --hero` | 6 | 45, 48, 48, 48, 49, 53 | 48.5 | 45 | 53 | B08 baseline: main's Meadow, keep 0 (npm run sim) |
| 2026-12-02 | DEC-222 | 1.70.1 | `6 switchback --hero` | 6 | 46, 48, 49, 50, 53, 58 | 50.7 | 46 | 58 | B08 new field switchback, keep 0 (Meadow median 48) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 hourglass --hero` | 6 | 48, 49, 49, 50, 50, 53 | 49.8 | 48 | 53 | B08 new field hourglass, keep 0 (Meadow median 48) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 crucible --hero` | 6 | 48, 48, 49, 49, 49, 50 | 48.8 | 48 | 50 | B08 new field crucible, keep 0 (Meadow median 48) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 cloudbridge --hero` | 6 | 37, 47, 48, 49, 50, 54 | 47.5 | 37 | 54 | B08 new field cloudbridge, keep 0 (Meadow median 48) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 drowned --hero` | 6 | 45, 48, 48, 48, 49, 50 | 48 | 45 | 50 | B08 new field drowned, keep 0 (Meadow median 48) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 gearworks --hero` | 6 | 45, 47, 48, 48, 50, 53 | 48.5 | 45 | 53 | B08 new field gearworks, keep 0 (Meadow median 48) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 ring --hero` | 6 | 45, 47, 48, 48, 48, 48 | 47.3 | 45 | 48 | B08 new field ring, keep 0 (Meadow median 48) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 coral --hero` | 6 | 48, 48, 49, 51, 53, 57 | 51 | 48 | 57 | B08 new field coral, keep 0 (Meadow median 48) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 windspire --hero` | 6 | 48, 49, 50, 53, 57, 58 | 52.5 | 48 | 58 | B08 new field windspire, keep 0 (Meadow median 48) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 steps --hero` | 6 | 37, 48, 48, 48, 49, 53 | 47.2 | 37 | 53 | B08 new field steps, keep 0 (Meadow median 48) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 meadow --hero --keep=2` | 6 | 48, 53, 57, 60, 65, 66 | 58.2 | 48 | 66 | B08 baseline: Meadow, keep 2 |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 switchback --hero --keep=2` | 6 | 56, 57, 60, 62, 65, 70 | 61.7 | 56 | 70 | B08 new field switchback, keep 2 (Meadow median 58.5) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 hourglass --hero --keep=2` | 6 | 49, 56, 57, 60, 60, 60 | 57 | 49 | 60 | B08 new field hourglass, keep 2 (Meadow median 58.5) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 crucible --hero --keep=2` | 6 | 49, 56, 60, 65, 65, 66 | 60.2 | 49 | 66 | B08 new field crucible, keep 2 (Meadow median 58.5) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 cloudbridge --hero --keep=2` | 6 | 56, 57, 58, 60, 63, 66 | 60 | 56 | 66 | B08 new field cloudbridge, keep 2 (Meadow median 58.5) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 drowned --hero --keep=2` | 6 | 59, 60, 60, 60, 60, 62 | 60.2 | 59 | 62 | B08 new field drowned, keep 2 (Meadow median 58.5) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 gearworks --hero --keep=2` | 6 | 49, 57, 60, 60, 61, 65 | 58.7 | 49 | 65 | B08 new field gearworks, keep 2 (Meadow median 58.5) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 ring --hero --keep=2` | 6 | 47, 48, 48, 56, 56, 60 | 52.5 | 47 | 60 | B08 new field ring, keep 2 (Meadow median 58.5) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 coral --hero --keep=2` | 6 | 53, 60, 61, 63, 65, 70 | 62 | 53 | 70 | B08 new field coral, keep 2 (Meadow median 58.5) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 windspire --hero --keep=2` | 6 | 53, 56, 56, 57, 60, 62 | 57.3 | 53 | 62 | B08 new field windspire, keep 2 (Meadow median 58.5) |
| 2026-12-02 | DEC-222 | 1.70.3 | `6 steps --hero --keep=2` | 6 | 48, 57, 62, 63, 64, 70 | 60.7 | 48 | 70 | B08 new field steps, keep 2 (Meadow median 58.5) |
| 2026-12-02 | DEC-233 | 1.70.3 | `50 meadow --hero` | 50 | 33, 34, 34, 34, 35, 36, 39, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 45, 45, 46, 46, 46, 47, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 49, 49, 50, 50, 50, 51, 53, 54, 57 | 45.3 | 33 | 57 | B08 sweep baseline: Meadow over 50 run seeds (the wave seed's own spread) |
| 2026-12-02 | DEC-233 | 1.70.3 | `50 --forge --hero` | 50 | 30, 32, 33, 37, 38, 39, 40, 41, 41, 41, 42, 42, 42, 43, 43, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 46, 46, 46, 46, 46, 47, 47, 48, 48, 48, 48, 50, 50, 51, 52, 53, 53, 53, 56, 57, 57, 59, 61 | 45.6 | 30 | 61 | B08 generator sweep: 50 forged fields (sweepCode 0-49), after the validator's outlier bands (hills >= 4, score <= 3.9) |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 meadow --hero` | 6 | 45, 48, 48, 48, 49, 53 | 48.5 | 45 | 53 | B08 after merging main (1.70.4): baseline Meadow, keep 0 (npm run sim) |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 switchback --hero` | 6 | 46, 48, 49, 50, 53, 58 | 50.7 | 46 | 58 | B08 after merge: new field switchback, keep 0 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 hourglass --hero` | 6 | 48, 49, 49, 50, 50, 53 | 49.8 | 48 | 53 | B08 after merge: new field hourglass, keep 0 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 crucible --hero` | 6 | 48, 48, 49, 49, 49, 50 | 48.8 | 48 | 50 | B08 after merge: new field crucible, keep 0 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 cloudbridge --hero` | 6 | 37, 47, 48, 49, 50, 54 | 47.5 | 37 | 54 | B08 after merge: new field cloudbridge, keep 0 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 drowned --hero` | 6 | 45, 48, 48, 48, 49, 50 | 48 | 45 | 50 | B08 after merge: new field drowned, keep 0 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 gearworks --hero` | 6 | 45, 47, 48, 48, 50, 53 | 48.5 | 45 | 53 | B08 after merge: new field gearworks, keep 0 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 ring --hero` | 6 | 45, 47, 48, 48, 48, 48 | 47.3 | 45 | 48 | B08 after merge: new field ring, keep 0 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 coral --hero` | 6 | 48, 48, 49, 51, 53, 57 | 51 | 48 | 57 | B08 after merge: new field coral, keep 0 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 windspire --hero` | 6 | 48, 49, 50, 53, 57, 58 | 52.5 | 48 | 58 | B08 after merge: new field windspire, keep 0 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 steps --hero` | 6 | 37, 48, 48, 48, 49, 53 | 47.2 | 37 | 53 | B08 after merge: new field steps, keep 0 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 meadow --hero --keep=2` | 6 | 48, 53, 57, 60, 65, 66 | 58.2 | 48 | 66 | B08 after merge: baseline Meadow, keep 2 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 switchback --hero --keep=2` | 6 | 56, 57, 60, 62, 65, 70 | 61.7 | 56 | 70 | B08 after merge: new field switchback, keep 2 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 hourglass --hero --keep=2` | 6 | 49, 56, 57, 60, 60, 60 | 57 | 49 | 60 | B08 after merge: new field hourglass, keep 2 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 crucible --hero --keep=2` | 6 | 49, 56, 60, 65, 65, 66 | 60.2 | 49 | 66 | B08 after merge: new field crucible, keep 2 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 cloudbridge --hero --keep=2` | 6 | 56, 57, 58, 60, 63, 66 | 60 | 56 | 66 | B08 after merge: new field cloudbridge, keep 2 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 drowned --hero --keep=2` | 6 | 59, 60, 60, 60, 60, 62 | 60.2 | 59 | 62 | B08 after merge: new field drowned, keep 2 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 gearworks --hero --keep=2` | 6 | 49, 57, 60, 60, 61, 65 | 58.7 | 49 | 65 | B08 after merge: new field gearworks, keep 2 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 ring --hero --keep=2` | 6 | 47, 48, 48, 56, 56, 60 | 52.5 | 47 | 60 | B08 after merge: new field ring, keep 2 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 coral --hero --keep=2` | 6 | 53, 60, 61, 63, 65, 70 | 62 | 53 | 70 | B08 after merge: new field coral, keep 2 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 windspire --hero --keep=2` | 6 | 53, 56, 56, 57, 60, 62 | 57.3 | 53 | 62 | B08 after merge: new field windspire, keep 2 |
| 2026-12-02 | DEC-222 | 1.70.5 | `6 steps --hero --keep=2` | 6 | 48, 57, 62, 63, 64, 70 | 60.7 | 48 | 70 | B08 after merge: new field steps, keep 2 |
| 2026-12-02 | DEC-233 | 1.70.5 | `50 meadow --hero` | 50 | 33, 34, 34, 34, 35, 36, 39, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 45, 45, 46, 46, 46, 47, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 49, 49, 50, 50, 50, 51, 53, 54, 57 | 45.3 | 33 | 57 | B08 after merge: Meadow over 50 run seeds (sweep baseline) |
| 2026-12-02 | DEC-233 | 1.70.5 | `50 --forge --hero` | 50 | 30, 32, 33, 37, 38, 39, 40, 41, 41, 41, 42, 42, 42, 43, 43, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 46, 46, 46, 46, 46, 47, 47, 48, 48, 48, 48, 50, 50, 51, 52, 53, 53, 53, 56, 57, 57, 59, 61 | 45.6 | 30 | 61 | B08 after merge: generator sweep, 50 forged fields (sweepCode 0-49) |
