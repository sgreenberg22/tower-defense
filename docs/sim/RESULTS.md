# Balance sim results

One row per recorded run of `tools/sim.mjs`, appended by `node tools/simrecord.mjs DEC-0NN [sim args] --note "…"`. Newest last. Do not edit rows by hand.

| Date | Entry | Version | Args | Runs | Waves | Avg | Min | Max | Note |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-01 | DEC-024 | 1.70.0 | `6 meadow --hero` | 6 | 45, 48, 48, 48, 49, 53 | 48.5 | 45 | 53 | v1.70 B01 foundations: no balance change (npm run sim baseline; main 1.69.2 gave 45, 48, 48, 48, 49, 53 avg 48.5) |
| 2026-12-02 | DEC-267 | 1.70.2 | `6 meadow --hero` | 6 | 45, 48, 48, 48, 49, 53 | 48.5 | 45 | 53 | B10 baseline: main (1.70.2) before the graphics batch |
| 2026-12-02 | DEC-267 | 1.70.4 | `6 meadow --hero` | 6 | 45, 48, 48, 48, 49, 53 | 48.5 | 45 | 53 | B10 after: v1.70.4 graphics (pooling, impacts, damage stages, day/night) — identical to main |
