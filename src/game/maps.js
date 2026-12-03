// Map definitions + seeded procedural generator. Landscape grid is 16×10; portrait play transposes it.
import { Rng, seedFor } from '../core/rng.js';
import { PLOTS, FLOOD } from '../data/balance.js';
import { forgeDef, forgeCode } from './mapgen.js';

export const T = { GRASS: 0, PATH: 1, ROCK: 2, WATER: 3, HIGH: 4, CASTLE: 5, TREE: 6 };
export const COLS = 16, ROWS = 10;

export const MAPS = {
  meadow: {
    name: 'Meadow Pass', desc: 'One winding road. A good place to learn.', unlock: null,
    paths: [[[0, 2], [4, 2], [4, 7], [9, 7], [9, 2], [13, 2], [13, 6], [15, 6]]],
    high: [[2, 4], [6, 4], [7, 4], [11, 4], [11, 5], [6, 9]],
    rocks: [[1, 8], [15, 0], [0, 9], [7, 0]],
    water: [[15, 9], [14, 9], [15, 8]],
  },
  wilds: {
    name: 'The Wilds', desc: 'A new open moor every run. The keep stands at the far end; the foes cross wherever the ground lets them. No roads, only scattered high ground to build on, and you learn the trails by watching.', unlock: { wave: 20, label: 'Reach wave 20 on any map' }, procedural: true,
    paths: [[[0, 5], [15, 5]]],
  },
  twin: {
    name: 'Twin Rivers', desc: 'Two roads converge on the bridge.', unlock: { wave: 15, label: 'Reach wave 15 on any map' },
    paths: [
      [[0, 1], [5, 1], [5, 4], [8, 4], [8, 5], [12, 5], [12, 7], [15, 7]],
      [[0, 8], [3, 8], [3, 6], [8, 6], [8, 5], [12, 5], [12, 7], [15, 7]],
    ],
    high: [[2, 3], [6, 2], [10, 3], [10, 7], [14, 5], [6, 8]],
    rocks: [[0, 4], [15, 0], [11, 9]],
    water: [[10, 0], [10, 1], [11, 0], [9, 9], [10, 9], [9, 8]],
  },
  cross: {
    name: 'Crossroads Keep', desc: 'Three fronts. Spread thin or fall.', unlock: { wave: 25, label: 'Reach wave 25 on any map' },
    paths: [
      [[0, 7], [3, 7], [3, 5], [7, 5], [9, 5], [9, 8], [13, 8], [13, 5], [15, 5]],
      [[7, 0], [7, 5], [9, 5], [9, 8], [13, 8], [13, 5], [15, 5]],
      [[11, 0], [11, 2], [13, 2], [13, 5], [15, 5]],
    ],
    high: [[5, 3], [5, 7], [11, 6], [15, 3], [1, 5]],
    rocks: [[0, 0], [15, 9], [4, 0]],
    water: [[0, 9], [1, 9], [6, 9]],
  },
  frontier: {
    name: 'The Frontier', desc: 'A new road every run, drawn by the dice.', unlock: { wave: 10, label: 'Reach wave 10 on any map' }, procedural: true,
  },
  // ---- v1.8 · The Wild Marches
  coil: {
    name: "Serpent's Coil", desc: 'The road coils around the keep. Towers inside see every loop, but flyers cut straight across.', unlock: { wave: 20, label: 'Reach wave 20 on any map' },
    paths: [[[0, 1], [14, 1], [14, 8], [2, 8], [2, 3], [11, 3], [11, 6], [6, 6]]],
    high: [[6, 4], [9, 5], [4, 5], [13, 4], [8, 9]],
    rocks: [[0, 9], [15, 9], [15, 0]],
    water: [[0, 4], [0, 5], [1, 5]],
  },
  bog: {
    name: 'Bogwater Ford', desc: 'Two roads wade through deep mud that slows every walker, but the ford holds few dry plots.', unlock: { wave: 30, label: 'Reach wave 30 on any map' },
    paths: [
      [[0, 2], [5, 2], [5, 6], [10, 6], [10, 2], [15, 2]],
      [[7, 9], [7, 6], [10, 6], [10, 2], [15, 2]],
    ],
    mud: [[5, 3], [5, 4], [5, 5], [10, 3], [10, 4], [10, 5], [7, 8], [7, 7]],
    high: [[3, 4], [8, 4], [12, 4], [2, 0]],
    rocks: [[15, 9], [0, 9]],
    water: [[0, 5], [1, 5], [0, 6], [1, 6], [2, 6], [12, 8], [13, 8], [13, 9], [14, 9], [14, 7], [7, 0], [8, 0]],
  },
  spine: {
    name: "Dragon's Spine", desc: 'Three roads, and a ridge of high ground between them that watches two at once.', unlock: { wave: 40, label: 'Reach wave 40 on any map' },
    paths: [
      [[0, 2], [12, 2], [12, 5], [15, 5]],
      [[0, 7], [12, 7], [12, 5], [15, 5]],
      [[7, 0], [7, 2], [12, 2], [12, 5], [15, 5]],
    ],
    high: [[2, 4], [4, 5], [6, 4], [8, 5], [10, 4], [14, 3], [14, 7]],
    rocks: [[0, 0], [0, 9], [15, 0], [15, 9]],
    water: [[4, 9], [5, 9], [9, 9], [10, 0]],
  },
  // ---- v1.24 · Hard ground: more mouths to feed, uneven roads
  hive: {
    name: 'The Hollow Hive', desc: 'HARD · Six roads from four edges squeeze into one gullet. Every group comes from somewhere new.', unlock: { wave: 35, label: 'Reach wave 35 on any map' }, hard: true,
    paths: [
      [[0, 1], [6, 1], [6, 4], [10, 4], [10, 5], [15, 5]],
      [[0, 8], [6, 8], [6, 6], [10, 6], [10, 5], [15, 5]],
      [[3, 0], [3, 3], [8, 3], [8, 5], [15, 5]],
      [[3, 9], [3, 7], [8, 7], [8, 5], [15, 5]],
      [[12, 0], [12, 5], [15, 5]],
      [[12, 9], [12, 5], [15, 5]],
    ],
    high: [[1, 5], [5, 5], [7, 2], [7, 8], [10, 2], [10, 8], [14, 3], [14, 7]],
    rocks: [[0, 4], [0, 6], [15, 0], [15, 9]],
    water: [[5, 0], [6, 0], [5, 9], [6, 9], [14, 1], [14, 8]],
  },
  fork: {
    name: 'Triple Fork', desc: 'HARD · Three roads of different lengths, all arriving at once on the same stretch. Foes pick the gap you left.', unlock: { wave: 45, label: 'Reach wave 45 on any map' }, hard: true,
    paths: [
      [[0, 5], [15, 5]],
      [[0, 0], [14, 0], [14, 3], [8, 3], [8, 5], [15, 5]],
      [[0, 9], [11, 9], [11, 7], [5, 7], [5, 5], [15, 5]],
      [[7, 0], [7, 3], [8, 3], [8, 5], [15, 5]],
    ],
    mud: [[14, 1], [14, 2], [11, 8]],
    high: [[3, 3], [6, 2], [10, 2], [3, 7], [13, 7], [8, 8], [12, 3], [2, 1]],
    rocks: [[0, 3], [0, 7], [15, 1], [15, 8]],
    water: [[1, 2], [2, 2], [1, 8], [2, 8], [13, 9], [14, 9]],
  },
  ravine: {
    name: 'Shattered Ravine', desc: 'HARD · A lake splits the field. Two long roads, and a short back road down the keep wall.', unlock: { wave: 55, label: 'Reach wave 55 on any map' }, hard: true,
    paths: [
      [[0, 0], [7, 0], [7, 4], [12, 4], [12, 8], [15, 8]],
      [[0, 9], [5, 9], [5, 6], [9, 6], [9, 8], [12, 8], [15, 8]],
      [[15, 0], [15, 8]],
    ],
    mud: [[7, 1], [7, 2], [7, 3], [5, 7], [5, 8]],
    high: [[9, 2], [3, 3], [10, 6], [13, 6], [3, 7], [13, 2]],
    rocks: [[0, 4], [0, 5], [14, 9], [15, 9]],
    water: [[2, 2], [3, 2], [4, 2], [2, 3], [3, 3], [4, 3], [3, 4], [10, 0], [11, 0], [10, 1]],
  },
  // ---- v1.48 · Five new fields. `slick` road tiles (ice, wet stone, volcanic glass) hurry every walker along.
  hamlet: {
    name: 'Hamlet Hill', desc: 'A switchback road climbs past a hilltop hamlet, so most towers watch two stretches of it. A kind second field.', unlock: { wave: 5, label: 'Reach wave 5 on any map' },
    paths: [[[0, 1], [10, 1], [10, 4], [2, 4], [2, 8], [15, 8]]],
    high: [[5, 2], [8, 3], [6, 6], [11, 6], [13, 6], [12, 2], [4, 6]],
    rocks: [[15, 0], [0, 9], [14, 4]],
    water: [[0, 5], [0, 6], [1, 6]],
  },
  frostmere: {
    name: 'Frostmere', desc: 'Two roads meet beside a frozen mere. Foes slide fast over the ice, so the short road across the lake is the dangerous one.', unlock: { wave: 18, label: 'Reach wave 18 on any map' },
    paths: [
      [[0, 1], [11, 1], [11, 5], [15, 5]],
      [[0, 8], [6, 8], [6, 5], [11, 5], [15, 5]],
    ],
    slick: [[7, 5], [8, 5], [9, 5], [10, 5], [4, 1], [5, 1], [6, 1]],
    high: [[3, 3], [4, 6], [9, 4], [13, 3], [13, 7], [8, 2]],
    rocks: [[15, 0], [0, 4], [15, 9]],
    water: [[7, 6], [8, 6], [9, 6], [7, 7], [8, 7], [9, 7], [7, 3], [8, 3], [9, 3], [10, 7]],
  },
  bridge: {
    name: "King's Bridge", desc: 'Three roads from the west, one stone bridge over the river. Hold the bridge, but the far bank has little room to build.', unlock: { wave: 28, label: 'Reach wave 28 on any map' },
    paths: [
      [[0, 4], [12, 4], [12, 7], [15, 7]],
      [[0, 1], [5, 1], [5, 4], [12, 4], [12, 7], [15, 7]],
      [[0, 8], [5, 8], [5, 4], [12, 4], [12, 7], [15, 7]],
    ],
    high: [[3, 2], [3, 6], [7, 2], [10, 6], [14, 5], [10, 2], [7, 6]],
    rocks: [[15, 0], [0, 6], [14, 9]],
    water: [[8, 0], [8, 1], [8, 2], [8, 3], [8, 5], [8, 6], [8, 7], [8, 8], [8, 9], [9, 9], [9, 0]],
  },
  mirror: {
    name: 'Mirror Vale', desc: 'The keep stands in the middle of the vale and the foes come at it from three sides at once. Nothing guards your back.', unlock: { wave: 38, label: 'Reach wave 38 on any map' },
    paths: [
      [[0, 2], [4, 2], [4, 5], [8, 5]],
      [[15, 7], [11, 7], [11, 5], [8, 5]],
      [[13, 0], [13, 3], [8, 3], [8, 5]],
    ],
    slick: [[13, 7], [14, 7]],
    high: [[2, 4], [6, 3], [6, 7], [10, 4], [13, 5], [10, 8], [2, 0], [10, 1]],
    rocks: [[0, 9], [15, 0], [15, 9]],
    water: [[0, 7], [1, 7], [1, 8], [14, 2], [15, 2]],
  },
  cinder: {
    name: 'The Cinder Road', desc: 'HARD · Five roads cross the ash fields. The straight road down the middle is volcanic glass and terribly fast; the long ones are slow but many.', unlock: { wave: 60, label: 'Reach wave 60 on any map' }, hard: true,
    paths: [
      [[0, 5], [15, 5]],
      [[0, 0], [3, 0], [3, 2], [10, 2], [10, 5], [15, 5]],
      [[0, 9], [3, 9], [3, 7], [10, 7], [10, 5], [15, 5]],
      [[7, 0], [7, 2], [10, 2], [10, 5], [15, 5]],
      [[7, 9], [7, 7], [10, 7], [10, 5], [15, 5]],
    ],
    slick: [[2, 5], [3, 5], [4, 5], [5, 5], [6, 5]],
    mud: [[3, 1], [3, 8], [10, 3], [10, 6]],
    high: [[1, 3], [5, 3], [5, 6], [12, 3], [12, 7], [8, 4], [13, 4]],
    rocks: [[0, 2], [0, 7], [15, 0], [15, 9]],
    water: [[12, 0], [13, 0], [12, 9], [13, 9]],
  },
};
// ---- v1.60 · Sea Siege: coastal fields. `sea` rectangles [x0, y0, x1, y1] are open water; `lanes` are the sea routes the
// horde's ships sail, from the edge of the map to a beach; each lands its cargo at the start of land path `land`.
// These fields are only played in Sea Siege (seaOnly), so the other modes' rotations never meet a ship.
Object.assign(MAPS, {
  harbour: {
    name: 'Saltwick Harbour', desc: 'The keep stands inland of a busy harbour. Ships sail in from the east and land their crews on two beaches; sink them at sea and their crews drown with them.', seaOnly: true,
    paths: [
      [[10, 1], [7, 1], [7, 3], [4, 3], [4, 4], [0, 4]],
      [[10, 8], [8, 8], [8, 6], [4, 6], [4, 4], [0, 4]],
    ],
    sea: [[11, 0, 15, 9], [10, 3, 10, 6]],
    lanes: [
      { pts: [[15, 9], [12, 9], [12, 2], [11, 2], [11, 1]], land: 0 },
      { pts: [[15, 0], [13, 0], [13, 7], [11, 7], [11, 8]], land: 1 },
      { pts: [[15, 2], [14, 2], [14, 4], [11, 4]], land: 0, bombard: true },
    ],
    high: [[9, 2], [9, 7], [6, 2], [6, 7], [2, 3], [2, 5], [9, 4], [14, 6]],
    rocks: [[0, 0], [0, 9], [5, 9]],
    water: [[1, 8], [2, 8], [1, 9]],
  },
  cliffs: {
    name: 'Cliffwatch', desc: 'HARD · A fortress on the cliffs above the sea. Ships sail the whole length of the coast below your towers to land at the far coves, and war carracks anchor under the keep to shell its walls.', seaOnly: true, hard: true,
    paths: [
      [[1, 6], [1, 3], [5, 3], [5, 1], [10, 1], [10, 4], [13, 4], [13, 5], [15, 5]],
      [[8, 6], [8, 4], [10, 4], [13, 4], [13, 5], [15, 5]],
    ],
    sea: [[0, 7, 15, 9]],
    lanes: [
      { pts: [[15, 8], [1, 8], [1, 7]], land: 0 },
      { pts: [[15, 9], [10, 9], [10, 7], [8, 7]], land: 1 },
      { pts: [[15, 9], [14, 9], [14, 7]], land: 1, bombard: true },
    ],
    high: [[3, 5], [6, 5], [11, 6], [3, 1], [8, 2], [12, 2], [15, 7], [6, 1]],
    rocks: [[0, 0], [15, 0], [0, 1]],
    water: [],
  },
  rivermouth: {
    name: 'Rivermouth Lighthouse', desc: 'A lighthouse guards the river mouth. Two fleets sail in from the east and a third anchors off the point to shell your keep; the lighthouse plot sees the whole estuary.', seaOnly: true,
    paths: [
      [[9, 1], [6, 1], [6, 3], [3, 3], [3, 5], [0, 5]],
      [[9, 8], [6, 8], [6, 6], [3, 6], [3, 5], [0, 5]],
    ],
    sea: [[10, 0, 15, 9], [9, 4, 9, 5]],
    lanes: [
      { pts: [[15, 2], [11, 2], [11, 1], [10, 1]], land: 0 },
      { pts: [[15, 7], [11, 7], [11, 8], [10, 8]], land: 1 },
      { pts: [[15, 4], [11, 4], [10, 4]], land: 0, bombard: true },
    ],
    high: [[8, 4], [8, 3], [5, 2], [5, 7], [2, 4], [2, 6], [8, 6], [7, 5]],
    rocks: [[0, 0], [0, 9], [1, 9]],
    water: [],
  },
  skerry: {
    name: 'Gull Point', desc: 'HARD · The keep stands at the end of a narrow point with the sea to the north and south. Ships hug both shores and land crews behind your towers.', seaOnly: true,
    paths: [
      [[2, 1], [2, 3], [6, 3], [6, 4], [15, 4]],
      [[2, 8], [2, 6], [6, 6], [6, 4], [15, 4]],
    ],
    sea: [[0, 0, 15, 0], [0, 9, 15, 9]],
    lanes: [
      { pts: [[15, 0], [2, 0]], land: 0 },
      { pts: [[15, 9], [2, 9]], land: 1 },
      { pts: [[0, 0], [14, 0]], land: 0, bombard: true },
    ],
    high: [[9, 3], [9, 5], [12, 3], [12, 5], [4, 4], [1, 4]],
    rocks: [],
    water: [],
  },
});
// Every tile of the field except `land` (and the roads, which buildMap never floods).
function reef(land) { const keep = new Set(land.map(([x, y]) => y * 16 + x)), out = []; for (let y = 0; y < 10; y++) for (let x = 0; x < 16; x++) if (!keep.has(y * 16 + x)) out.push([x, y]); return out; }
// ---- v1.70.5 · December fields (B08). Each one is built around a different chokepoint, named in `choke` (the description's
// last line says where to hold). `look` repaints the first land (waves 1–25) the way a Realm theme does, and `decor` picks the
// scenery painted in place of trees, ponds and props (src/game/scenery.js): sky islands float over an open void (the pond
// tiles), foundry slag glows where the ponds would be, and the sunken city stands in the sea. Rules are the classic ones:
// void and slag are unbuildable like water, conveyors are slick road, flooded streets are mud. The waves are the classic
// biome cycle, so none of these fields changes a seeded run on any other map.
Object.assign(MAPS, {
  switchback: {
    name: 'Switchback Pass', desc: 'A mountain road drops into the valley in three tight hairpins. One hill stands inside the bends.', unlock: { wave: 8, label: 'Reach wave 8 on any map' },
    choke: 'Hold the hill inside the hairpins: from there one tower sees all three bends.',
    paths: [[[0, 2], [9, 2], [9, 4], [5, 4], [5, 6], [9, 6], [9, 8], [15, 8]]],
    high: [[7, 5], [7, 3], [11, 5], [3, 4], [12, 7], [2, 1]],
    rocks: [[13, 0], [14, 0], [15, 0], [15, 1], [14, 1], [0, 9], [1, 9], [0, 8], [12, 2], [11, 0]],
    water: [[15, 4], [14, 4], [14, 5], [13, 5], [15, 3]],
    look: { grass: '#7fb069', grass2: '#6fa05c', path: '#cdbb9a', path2: '#bba985', accent: '#4f7f4a' }, decor: 'alpine',
  },
  hourglass: {
    name: 'Hourglass', desc: 'Two roads cross the sands, squeeze through one narrow neck between the rocks, then fork round a dune and meet again at the gate.', unlock: { wave: 12, label: 'Reach wave 12 on any map' },
    choke: 'Hold the neck at mid-field: every foe walks it, one tile wide.',
    paths: [
      [[0, 1], [5, 1], [5, 4], [9, 4], [9, 1], [13, 1], [13, 4], [15, 4]],
      [[0, 8], [5, 8], [5, 4], [9, 4], [9, 7], [13, 7], [13, 4], [15, 4]],
    ],
    high: [[7, 3], [7, 5], [11, 4], [3, 3], [3, 6], [11, 2], [11, 6], [15, 6]],
    rocks: [[6, 2], [8, 2], [6, 6], [8, 6], [7, 1], [7, 7], [0, 4], [15, 0], [15, 9]],
    water: [[1, 4], [2, 4], [1, 5], [2, 5]],
    look: { grass: '#e6c98a', grass2: '#dcbc78', path: '#c79b62', path2: '#b98d54', accent: '#b07a3a' }, decor: 'desert',
  },
  crucible: {
    name: 'The Crucible', desc: 'A foundry road runs round a furnace island and doubles back beneath it. Slag pools glow where nothing can be built.', unlock: { wave: 16, label: 'Reach wave 16 on any map' },
    choke: 'Hold the furnace island: its plots cover both legs of the U-turn.',
    paths: [[[0, 3], [12, 3], [12, 6], [4, 6], [4, 8], [15, 8]]],
    high: [[5, 4], [10, 5], [2, 7], [14, 5], [9, 1], [7, 7]],
    rocks: [[0, 0], [15, 0], [0, 9], [14, 2]],
    water: [[7, 4], [8, 4], [7, 5], [8, 5], [1, 5], [2, 5], [1, 6], [13, 0], [14, 0], [15, 1]],
    slick: [[13, 8], [12, 8]],
    look: { grass: '#7a6a5e', grass2: '#6d5e53', path: '#a58e74', path2: '#957f66', accent: '#d9652b' }, decor: 'foundry', biome: 'foundry',
  },
  cloudbridge: {
    name: 'Cloudbridge', desc: 'Two islands float apart above the clouds, joined by one long sky bridge. Walkers must cross it; flyers simply cut across the void.', unlock: { wave: 22, label: 'Reach wave 22 on any map' },
    choke: 'Hold the bridge: both roads meet at its west end and it is the only way over.',
    paths: [
      [[0, 1], [4, 1], [4, 3], [1, 3], [1, 5], [12, 5], [12, 8], [14, 8], [14, 2], [15, 2]],
      [[0, 9], [2, 9], [2, 7], [4, 7], [4, 5], [12, 5], [12, 8], [14, 8], [14, 2], [15, 2]],
    ],
    high: [[7, 3], [8, 7], [3, 4], [13, 4], [13, 7], [11, 3], [3, 8]],
    rocks: [[0, 0], [15, 9]],
    water: [[5, 0], [6, 0], [7, 0], [8, 0], [9, 0], [10, 0], [5, 1], [6, 1], [7, 1], [8, 1], [9, 1], [10, 1], [5, 2], [6, 2], [7, 2], [8, 2], [9, 2], [10, 2],
      [5, 3], [6, 3], [8, 3], [9, 3], [10, 3], [5, 4], [6, 4], [7, 4], [8, 4], [9, 4], [10, 4], [5, 6], [6, 6], [7, 6], [8, 6], [9, 6], [10, 6],
      [5, 7], [6, 7], [7, 7], [9, 7], [10, 7], [5, 8], [6, 8], [7, 8], [8, 8], [9, 8], [10, 8], [5, 9], [6, 9], [7, 9], [8, 9], [9, 9], [10, 9], [11, 0], [4, 9]],
    look: { grass: '#a7cf8a', grass2: '#97c17a', path: '#e8d6b0', path2: '#d9c59c', accent: '#f0a6b8' }, decor: 'sky', biome: 'sky',
  },
  drowned: {
    name: 'Drowned Plaza', desc: 'Two streets of a sunken city cross in the old plaza. The low streets are flooded and slow, the high ones dry and quick.', unlock: { wave: 26, label: 'Reach wave 26 on any map' },
    choke: 'Hold the plaza where the two streets cross: its four corner plots watch both.',
    paths: [
      [[0, 2], [8, 2], [8, 8], [13, 8], [13, 5], [15, 5]],
      [[0, 9], [2, 9], [2, 6], [11, 6], [11, 5], [15, 5]],
    ],
    mud: [[3, 6], [4, 6], [5, 6], [9, 8], [10, 8], [11, 8], [2, 7], [2, 8]],
    high: [[7, 5], [9, 5], [7, 7], [9, 7], [4, 3], [12, 3], [14, 7]],
    rocks: [[15, 0], [0, 5]],
    water: [[0, 0], [1, 0], [0, 1], [4, 8], [5, 8], [4, 9], [5, 9], [6, 9], [14, 0], [13, 0], [15, 9], [15, 8], [11, 2], [12, 2], [12, 1]],
    look: { grass: '#7fa596', grass2: '#709787', path: '#b9b3a2', path2: '#a8a291', accent: '#3f8f8a' }, decor: 'sunken', biome: 'sunken', flood: 'roads',
  },
  gearworks: {
    name: 'Gearworks', desc: 'Two iron conveyors carry the horde in fast, then merge at a single gate just before the keep.', unlock: { wave: 32, label: 'Reach wave 32 on any map' },
    choke: 'Hold the gate: the conveyors merge there, three tiles from the keep, and nowhere sooner.',
    paths: [
      [[0, 1], [8, 1], [8, 3], [11, 3], [11, 5], [15, 5]],
      [[0, 8], [3, 8], [3, 6], [11, 6], [11, 5], [15, 5]],
    ],
    slick: [[1, 1], [2, 1], [3, 1], [4, 1], [5, 6], [6, 6], [7, 6], [8, 6]],
    high: [[6, 3], [9, 5], [13, 4], [13, 6], [5, 4], [1, 6], [10, 1], [6, 8]],
    rocks: [[15, 0], [0, 4], [15, 9], [12, 9]],
    water: [[1, 3], [2, 3], [13, 1], [14, 1], [9, 8], [10, 8]],
    look: { grass: '#8a8f96', grass2: '#7c8188', path: '#b0a48e', path2: '#a1957f', accent: '#e0a030' }, decor: 'foundry', biome: 'foundry',
  },
  ring: {
    name: "Shepherd's Ring", desc: 'The keep stands on a green island inside a ring road. Two flocks of raiders enter from opposite sides and walk the ring in opposite directions.', unlock: { wave: 34, label: 'Reach wave 34 on any map' },
    choke: 'Hold the island inside the ring: inner plots see two sides of it, and both roads meet at the gate below the keep.',
    paths: [
      [[0, 5], [3, 5], [3, 1], [12, 1], [12, 8], [8, 8], [8, 5]],
      [[15, 4], [12, 4], [12, 1], [3, 1], [3, 8], [8, 8], [8, 5]],
    ],
    high: [[5, 3], [10, 3], [5, 6], [10, 6], [1, 3], [14, 6], [7, 0]],
    rocks: [[0, 0], [15, 9], [0, 9]],
    water: [[14, 0], [15, 0], [15, 1], [1, 8], [0, 8]],
    look: { grass: '#93cf5f', grass2: '#84c052', path: '#e6cf98', path2: '#d6bd84', accent: '#6aa84f' }, decor: 'pasture',
  },
  windspire: {
    name: 'Windspire', desc: 'The horde drops out of the storm onto a spire in the middle of the field and spirals out to the keep. Walkers take the long way round; flyers dive straight at it.', unlock: { wave: 42, label: 'Reach wave 42 on any map' },
    choke: 'Hold the eye of the spiral: the plots between the loops see three turns of the road.',
    paths: [[[8, 3], [6, 3], [6, 6], [10, 6], [10, 1], [4, 1], [4, 8], [12, 8], [12, 4], [15, 4]]],
    high: [[7, 5], [9, 4], [5, 2], [11, 7], [11, 2], [5, 7], [2, 4], [14, 6]],
    rocks: [[8, 4]],
    water: [[0, 0], [1, 0], [0, 1], [15, 9], [14, 9], [15, 8], [0, 9], [0, 8], [15, 0], [14, 0], [2, 9]],
    look: { grass: '#9bb7c9', grass2: '#8eaabd', path: '#d9d2c2', path2: '#c9c1b0', accent: '#5a7fa8' }, decor: 'sky', biome: 'sky',
  },
  coral: {
    name: 'Coral Stairs', desc: 'A drowned causeway steps down across the reef in five flights. Each flight crosses open water; each landing is a dry plot.', unlock: { wave: 36, label: 'Reach wave 36 on any map' },
    choke: 'Hold the flights: the causeway crosses the reef with water on both sides, and the landings either side cover each one.',
    paths: [[[0, 0], [3, 0], [3, 2], [6, 2], [6, 4], [9, 4], [9, 6], [12, 6], [12, 8], [15, 8]]],
    mud: [[3, 1], [6, 3], [9, 5], [12, 7]],
    // landings above and below each flight, and sandbanks off the outer corners of the steps
    high: [[4, 1], [7, 3], [10, 5], [13, 7], [4, 3], [7, 5], [10, 7], [7, 1], [10, 3], [13, 5], [2, 3], [5, 5], [8, 7], [11, 9]],
    rocks: [[15, 0]],
    // the reef: water everywhere but the causeway, its landings, the camp's beach and the keep's shore
    water: reef([[0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [0, 3], [4, 1], [4, 3], [7, 3], [7, 5], [10, 5], [10, 7], [13, 7], [13, 9], [14, 9], [15, 9], [14, 7], [15, 7], [15, 6],
      [7, 1], [10, 3], [13, 5], [2, 3], [5, 5], [8, 7], [11, 9], [7, 0], [11, 3], [14, 5], [1, 4], [4, 6]]),
    look: { grass: '#d9c79a', grass2: '#cdb98a', path: '#b7ab93', path2: '#a69a82', accent: '#e07a6a' }, decor: 'reef', biome: 'sunken', flood: 'flights',
  },
  steps: {
    name: 'Floating Steps', desc: 'Three small islands drift in a line, joined by two narrow bridges. Little room to build on each, but every foe crosses both bridges.', unlock: { wave: 48, label: 'Reach wave 48 on any map' },
    choke: 'Hold both bridges: two chokepoints in a row, one on each crossing.',
    paths: [[[0, 1], [2, 1], [2, 7], [7, 7], [7, 2], [13, 2], [13, 7], [15, 7]]],
    high: [[3, 5], [6, 5], [8, 4], [12, 4], [1, 8], [14, 4], [9, 8], [1, 3]],
    rocks: [[0, 9]],
    water: [[4, 0], [5, 0], [4, 1], [5, 1], [4, 2], [5, 2], [4, 3], [5, 3], [4, 4], [5, 4], [4, 5], [5, 5], [4, 6], [5, 6], [4, 8], [5, 8], [4, 9], [5, 9],
      [10, 0], [11, 0], [10, 1], [11, 1], [10, 3], [11, 3], [10, 4], [11, 4], [10, 5], [11, 5], [10, 6], [11, 6], [10, 7], [11, 7], [10, 8], [11, 8], [10, 9], [11, 9], [15, 0], [6, 0], [9, 9]],
    look: { grass: '#8fcf9a', grass2: '#80c08b', path: '#e3d2a8', path2: '#d3c194', accent: '#7ab8d8' }, decor: 'sky', biome: 'sky',
  },
});
// The December fields, in unlock order. They join MAP_ORDER (the battlefield picker, the Codex, Hero and the local modes),
// but no seeded rotation: Daily, weekly, Gauntlet and Warfront pools are fixed lists in their own modules.
export const DEC_MAPS = ['switchback', 'hourglass', 'crucible', 'cloudbridge', 'drowned', 'gearworks', 'ring', 'coral', 'windspire', 'steps'];
// The Forge (v1.70.5): seeded fields from an 8-character share code (src/game/mapgen.js). Never in a rotation or on a board.
MAPS.forge = {
  name: 'The Forge', desc: 'A field forged from a share code: the same code gives the same field and the same waves on every device, even offline. Forged fields are unranked.',
  unlock: null, procedural: true, generated: true, choke: 'Every forged field has at least one chokepoint; the forge marks it on the preview.',
};
export const isGeneratedMap = (id) => !!MAPS[id]?.generated;
export const SEA_MAPS = ['harbour', 'cliffs', 'rivermouth', 'skerry'];
export const MAP_ORDER = ['meadow', 'hamlet', 'frontier', 'wilds', 'twin', 'frostmere', 'coil', 'cross', 'bridge', 'bog', 'mirror', 'spine', 'hive', 'fork', 'ravine', 'cinder', ...DEC_MAPS];
export const NEW_MAPS = ['hamlet', 'frostmere', 'bridge', 'mirror', 'cinder'];   // v1.48: they join the shared rotations from NEW_MAPS_FROM
export const MUD_SLOW = 0.6;
export const SLICK_FAST = 1.3;   // walkers on slick road (ice, wet stone, volcanic glass) move this much faster

function genFrontier(seed) {
  const rng = new Rng(seedFor(seed, 'frontier'));
  let y = rng.int(1, ROWS - 2);
  let x = 0;
  const pts = [[0, y]];
  while (x < COLS - 3) {
    x = Math.min(COLS - 3, x + rng.int(2, 4));
    pts.push([x, y]);
    if (x >= COLS - 3) break;
    let ny;
    do { ny = rng.int(1, ROWS - 2); } while (Math.abs(ny - y) < 2);
    pts.push([x, ny]);
    y = ny;
  }
  pts.push([COLS - 1, y]);
  const paths = [pts];
  // Sometimes a second road from the top or bottom joins a vertical segment.
  if (rng.chance(0.45) && pts.length > 4) {
    const joinIdx = 1 + 2 * rng.int(0, Math.floor((pts.length - 3) / 2));
    const j = pts[joinIdx];
    const nxt = pts[joinIdx + 1];
    if (nxt && nxt[0] === j[0] && j[0] > 1) {
      // Enter from the edge on the far side so the stub flows in the same direction as the road.
      const fromTop = nxt[1] > j[1];
      const sy = fromTop ? 0 : ROWS - 1;
      if (Math.abs(sy - j[1]) >= 2) paths.push([[j[0], sy], ...pts.slice(joinIdx)]);
    }
  }
  return { name: 'The Frontier', paths, high: [], rocks: [], water: [], random: true };
}

// The Wilds: the keep stands at the east end of an open moor and the foes cross it by routes nobody paved. Three to four trails
// wander in from the west edge (hidden: no road is drawn), the field is littered with boulders, ponds and thickets, and the
// build plots land wherever the ground favors them. Every run is a new field.
function genWilds(seed) {
  const rng = new Rng(seedFor(seed, 'wilds'));
  const cy = rng.int(3, ROWS - 4);
  const lanes = rng.chance(0.55) ? 3 : 4, paths = [];
  const rows = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]; rng.shuffle(rows);
  const starts = [];
  for (const r of rows) { if (starts.length < lanes && starts.every((q) => Math.abs(q - r) >= 2)) starts.push(r); }
  for (const y0 of starts) {
    const pts = [[0, y0]]; let x = 0, y = y0;
    while (x < COLS - 3) {
      x = Math.min(COLS - 3, x + rng.int(2, 4)); pts.push([x, y]);
      if (x >= COLS - 3) break;
      let ny; let guard = 0;
      do { ny = rng.int(0, ROWS - 1); guard++; } while (Math.abs(ny - y) < 2 && guard < 20);
      pts.push([x, ny]); y = ny;
    }
    pts.push([COLS - 3, cy]); pts.push([COLS - 1, cy]);
    // drop repeated points so rasterize never stalls on a zero-length leg
    const clean = pts.filter((q, i) => i === 0 || q[0] !== pts[i - 1][0] || q[1] !== pts[i - 1][1]);
    // the last leg may need a vertical jog: split it so every leg is straight
    const out = [clean[0]];
    for (let i = 1; i < clean.length; i++) {
      const a = out[out.length - 1], b = clean[i];
      if (a[0] !== b[0] && a[1] !== b[1]) out.push([b[0], a[1]]);
      out.push(b);
    }
    paths.push(out);
  }
  return { name: 'The Wilds', paths, high: [], rocks: [], water: [], random: true, hidden: true, scatter: true };
}

function rasterize(p) {
  const tiles = [];
  for (let i = 0; i < p.length - 1; i++) {
    const [x0, y0] = p[i], [x1, y1] = p[i + 1];
    const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0);
    let x = x0, y = y0;
    tiles.push([x, y]);
    while (x !== x1 || y !== y1) { x += dx; y += dy; tiles.push([x, y]); }
  }
  return tiles;
}

// Every coordinate of a map definition, stretched by whole tiles: a Warrior's field is a bigger country (roads s times as long).
function scaleDef(def, s) {
  const pts = (l) => (l || []).map(([x, y]) => [x * s, y * s]);
  const blocks = (l) => (l || []).flatMap(([x, y]) => { const o = []; for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) o.push([x * s + i, y * s + j]); return o; });
  return { ...def, paths: def.paths.map(pts), high: pts(def.high), rocks: blocks(def.rocks), water: blocks(def.water), mud: (def.mud || []).flatMap(([x, y]) => blocks([[x, y]])), slick: (def.slick || []).flatMap(([x, y]) => blocks([[x, y]])), scaled: s };
}

export function buildMap(id, seed = 'x', portrait = false, scale = 1) {
  if (id === 'forge') seed = forgeCode(seed);   // a forged field reads its code, however it was typed
  const def = id === 'frontier' ? genFrontier(seed) : id === 'wilds' ? genWilds(seed) : id === 'forge' ? forgeDef(seed) : MAPS[id];
  return buildMapFrom(id, def, seed, portrait, scale);
}

// Builds a field from a definition (buildMap's work; the Forge also uses it to test a layout before it is accepted).
export function buildMapFrom(id, def, seed = 'x', portrait = false, scale = 1) {
  const sc = Math.max(1, scale | 0);
  if (sc > 1) def = scaleDef(def, sc);
  const cols = COLS * sc, rows = ROWS * sc;
  const tiles = new Uint8Array(cols * rows);
  const idx = (x, y) => y * cols + x;
  const pathTileLists = def.paths.map(rasterize);
  for (const list of pathTileLists) for (const [x, y] of list) tiles[idx(x, y)] = T.PATH;
  const last = def.paths[0][def.paths[0].length - 1];
  tiles[idx(last[0], last[1])] = T.CASTLE;
  for (const [x, y] of def.high || []) if (tiles[idx(x, y)] === T.GRASS) tiles[idx(x, y)] = T.HIGH;
  for (const [x, y] of def.rocks || []) if (tiles[idx(x, y)] === T.GRASS) tiles[idx(x, y)] = T.ROCK;
  for (const [x, y] of def.water || []) if (tiles[idx(x, y)] === T.GRASS) tiles[idx(x, y)] = T.WATER;
  const seaMask = def.sea ? new Uint8Array(cols * rows) : null;
  for (const [x0, y0, x1, y1] of def.sea || []) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (tiles[idx(x, y)] === T.GRASS || tiles[idx(x, y)] === T.WATER) { tiles[idx(x, y)] = T.WATER; seaMask[idx(x, y)] = 1; }
  // sea lanes: never painted as road, but they count when plots are placed (towers must be able to reach the ships)
  const laneMask = def.lanes ? new Uint8Array(cols * rows) : null;
  if (laneMask) for (const L of def.lanes) for (const [x, y] of rasterize(L.pts)) if (x >= 0 && y >= 0 && x < cols && y < rows) laneMask[idx(x, y)] = 1;

  const rng = new Rng(seedFor(seed, id, 'decor'));
  const nearPath = (x, y, d) => {
    for (let yy = y - d; yy <= y + d; yy++) for (let xx = x - d; xx <= x + d; xx++) {
      if (xx < 0 || yy < 0 || xx >= cols || yy >= rows) continue;
      const t = tiles[idx(xx, yy)]; if (t === T.PATH || t === T.CASTLE) return true;
    }
    return false;
  };
  if (def.random) {
    const free = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (tiles[idx(x, y)] === T.GRASS) free.push([x, y]);
    rng.shuffle(free);
    let hi = rng.int(5, 8), rk = rng.int(4, 7), wt = rng.int(2, 4);
    if (def.scatter) { hi = rng.int(10, 14); rk = rng.int(9, 13); wt = rng.int(4, 8); }
    hi *= sc; rk *= sc; wt *= sc;
    for (const [x, y] of free) {
      if (hi > 0 && nearPath(x, y, 1)) { tiles[idx(x, y)] = T.HIGH; hi--; continue; }
      if (rk > 0 && !nearPath(x, y, 1)) { tiles[idx(x, y)] = T.ROCK; rk--; continue; }
      if (wt > 0 && !nearPath(x, y, 1)) { tiles[idx(x, y)] = T.WATER; wt--; continue; }
    }
  }
  // Trees on far-from-road tiles: decoration that blocks building, keeping maps readable.
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (tiles[idx(x, y)] === T.GRASS && (def.scatter ? !nearPath(x, y, 0) && rng.chance(0.16) : !nearPath(x, y, 2) && rng.chance(0.45))) tiles[idx(x, y)] = T.TREE;
  }

  // Mud: road tiles that slow ground foes (engine) and are drawn as dark wet patches (renderer).
  const mud = new Uint8Array(cols * rows);
  for (const [x, y] of def.mud || []) if (tiles[idx(x, y)] === T.PATH) mud[idx(x, y)] = 1;
  // Slick road: the opposite of mud, ice or glass that hurries every walker along.
  const slick = new Uint8Array(cols * rows);
  for (const [x, y] of def.slick || []) if (tiles[idx(x, y)] === T.PATH) slick[idx(x, y)] = 1;
  let map = {
    id, name: def.name, cols, rows, tiles, mud: (def.mud || []).length ? mud : null, slick: (def.slick || []).length ? slick : null,
    paths: def.paths.map((p) => p.map(([x, y]) => ({ x: x + 0.5, y: y + 0.5 }))),
    castle: { x: last[0] + 0.5, y: last[1] + 0.5 }, hidden: !!def.hidden, scale: sc,
    biome: def.biome || null, floodKind: def.flood || null,   // v1.70.6 (B07): the December biome this field's rules come from
    look: def.look || null, decor: def.decor || null,   // v1.70.5: the field's own palette and scenery (drawing only)
    sea: !!def.sea, seaMask, laneMask, lanes: def.lanes ? def.lanes.map((L) => ({ pts: L.pts.map(([x, y]) => ({ x: x + 0.5, y: y + 0.5 })), land: L.land | 0, bombard: !!L.bombard })) : null,
  };
  if (portrait) map = transpose(map);
  finalize(map);
  return map;
}

function transpose(m) {
  const flip = (src) => { const out = new Uint8Array(m.cols * m.rows); for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) out[x * m.rows + y] = src[y * m.cols + x]; return out; };
  const tiles = flip(m.tiles);
  return {
    ...m, cols: m.rows, rows: m.cols, tiles, mud: m.mud ? flip(m.mud) : null, slick: m.slick ? flip(m.slick) : null, laneMask: m.laneMask ? flip(m.laneMask) : null, seaMask: m.seaMask ? flip(m.seaMask) : null,
    paths: m.paths.map((p) => p.map(({ x, y }) => ({ x: y, y: x }))),
    lanes: m.lanes ? m.lanes.map((L) => ({ ...L, pts: L.pts.map(({ x, y }) => ({ x: y, y: x })) })) : null,
    castle: { x: m.castle.y, y: m.castle.x }, transposed: true,
  };
}

function finalize(map) {
  // Cumulative distance along each path for progress-based targeting.
  map.pathLen = map.paths.map((p) => {
    const cum = [0];
    for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y));
    return cum;
  });
  map.spawns = map.paths.map((p) => p[0]);
  map.tileAt = (x, y) => (x < 0 || y < 0 || x >= map.cols || y >= map.rows ? T.ROCK : map.tiles[y * map.cols + x]);
  map.isSea = (x, y) => !!map.seaMask && x >= 0 && y >= 0 && x < map.cols && y < map.rows && map.seaMask[y * map.cols + x] === 1;
  map.onLane = (x, y) => !!map.laneMask && x >= 0 && y >= 0 && x < map.cols && y < map.rows && map.laneMask[y * map.cols + x] === 1;
  map.lanes?.forEach((L) => { let s = 0; L.len = 0; for (let i = 1; i < L.pts.length; i++) { s += Math.hypot(L.pts[i].x - L.pts[i - 1].x, L.pts[i].y - L.pts[i - 1].y); } L.len = s; });
  // Rally points: buildable tiles covering the most road within 1.6 tiles (+10% fire rate).
  const scores = [];
  for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.cols; x++) {
    const t = map.tileAt(x, y);
    if (t !== T.GRASS && t !== T.HIGH) continue;
    let c = 0;
    for (let yy = y - 2; yy <= y + 2; yy++) for (let xx = x - 2; xx <= x + 2; xx++) {
      if ((map.tileAt(xx, yy) === T.PATH || map.onLane(xx, yy)) && Math.hypot(xx - x, yy - y) <= 1.6) c++;
    }
    scores.push({ x, y, c });
  }
  scores.sort((a, b) => b.c - a.c);
  map.rally = new Set(scores.slice(0, 5).filter((s) => s.c >= 5).map((s) => s.y * map.cols + s.x));
  map.coverage = new Map(scores.map((s) => [s.y * map.cols + s.x, s.c]));
  // Build plots: stone foundations hugging the road, never touching each other.
  // High ground always earns a plot if it watches the road. Best plots come first (the first few start open).
  const reach = (x, y, r) => {
    let c = 0;
    for (let yy = y - 3; yy <= y + 3; yy++) for (let xx = x - 3; xx <= x + 3; xx++) if ((map.tileAt(xx, yy) === T.PATH || map.onLane(xx, yy)) && Math.hypot(xx - x, yy - y) <= r) c++;
    return c;
  };
  const cand = scores.map((s) => ({ ...s, r: reach(s.x, s.y, 2.5), hi: map.tileAt(s.x, s.y) === T.HIGH }))
    .filter((s) => s.c >= 2 || (s.hi && s.r >= 3))
    .map((s) => ({ ...s, score: s.c + s.r * 0.35 + (s.hi ? 3 : 0) }))
    .sort((a, b) => b.score - a.score || a.y - b.y || a.x - b.x);
  const plots = [];
  for (const c of cand) {
    if (plots.length >= PLOTS.max * (map.scale > 1 ? 1.7 : 1)) break;
    if (plots.some((p) => Math.max(Math.abs(p.x - c.x), Math.abs(p.y - c.y)) < 2)) continue;
    plots.push({ x: c.x, y: c.y, k: c.y * map.cols + c.x, high: map.tileAt(c.x, c.y) === T.HIGH });
  }
  // Open plots spread along the road: alternate between the spawn half and the castle half.
  const cx = map.castle.x, cy = map.castle.y;
  const byCastle = [...plots].sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
  const open = [];
  const near = byCastle.slice(0, Math.ceil(plots.length / 2)), far = byCastle.slice(Math.ceil(plots.length / 2));
  const rank = (list) => list.sort((a, b) => plots.indexOf(a) - plots.indexOf(b));
  rank(near); rank(far);
  while (open.length < Math.min(PLOTS.open, plots.length)) {
    const n = near.shift(); if (n) open.push(n);
    if (open.length >= PLOTS.open) break;
    const f = far.shift(); if (f) open.push(f);
    if (!n && !f) break;
  }
  map.plots = plots;
  map.plotSet = new Set(plots.map((p) => p.k));
  // Raised ground that did not become a plot is just grass, so every platform you see is buildable.
  for (let i = 0; i < map.tiles.length; i++) if (map.tiles[i] === T.HIGH && !map.plotSet.has(i)) map.tiles[i] = T.GRASS;
  map.startPlots = open.map((p) => p.k);
  // v1.70.6 (B07): a sunken field's flood basins (empty on every other field)
  const fl = floodBasins(map);
  map.basins = fl.basins; map.plotBasin = fl.plotBasin;
}

// ---- Flood basins (v1.70.6, B07 · DEC-188) ----
// The parts of a Sunken City field the flood can take. A `roads` field (Drowned Plaza) has one basin per road: the stretch only that
// road walks. A `flights` field (Coral Stairs) has one basin per causeway flight: the road tiles round each stretch of shallows.
// Every plot belongs to the basin it is clearly nearest to (within FLOOD.reach tiles) or to none; when its basin is flooded the plot
// goes silent. Built from the finished (landscape or portrait) field, so a transposed field floods the same plots. Pure.
export function pathTiles(p) {
  const out = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1], dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
    let x = Math.floor(a.x), y = Math.floor(a.y); const x1 = Math.floor(b.x), y1 = Math.floor(b.y);
    if (!i) out.push([x, y]);
    while (x !== x1 || y !== y1) { x += dx; y += dy; out.push([x, y]); }
  }
  return out;
}
export function floodBasins(map) {
  const none = { basins: [], plotBasin: new Map() };
  if (map.biome !== 'sunken' || !map.floodKind || !map.plots) return none;
  const cols = map.cols, key = (x, y) => y * cols + x;
  const cx = Math.floor(map.castle.x), cy = Math.floor(map.castle.y);
  let basins = [];
  if (map.floodKind === 'roads' && map.paths.length > 1) {
    const sets = map.paths.map((p) => new Set(pathTiles(p).map(([x, y]) => key(x, y))));
    basins = map.paths.map((p, i) => ({
      id: 'road' + i, kind: 'road', road: i,
      tiles: [...sets[i]].filter((k) => sets.every((s, j) => j === i || !s.has(k)) && Math.hypot(k % cols - cx, Math.floor(k / cols) - cy) > 2.5),
    }));
  } else if (map.floodKind === 'flights' && map.mud) {
    // the shallows, grouped by touching; each group's flight takes in the road tiles within FLOOD.flightSpan of it
    const mud = []; for (let y = 0; y < map.rows; y++) for (let x = 0; x < cols; x++) if (map.mud[key(x, y)]) mud.push([x, y]);
    const seen = new Set(), groups = [];
    for (const [x, y] of mud) {
      if (seen.has(key(x, y))) continue;
      const grp = [], todo = [[x, y]]; seen.add(key(x, y));
      while (todo.length) { const [qx, qy] = todo.pop(); grp.push([qx, qy]); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = qx + dx, ny = qy + dy; if (nx >= 0 && ny >= 0 && nx < cols && ny < map.rows && map.mud[key(nx, ny)] && !seen.has(key(nx, ny))) { seen.add(key(nx, ny)); todo.push([nx, ny]); } } }
      groups.push(grp);
    }
    groups.sort((a, b) => a[0][0] - b[0][0] || a[0][1] - b[0][1]);
    const span = FLOOD.flightSpan;
    basins = groups.map((grp, i) => {
      const tiles = new Set();
      for (const [mx, my] of grp) for (let yy = Math.floor(my - span); yy <= Math.ceil(my + span); yy++) for (let xx = Math.floor(mx - span); xx <= Math.ceil(mx + span); xx++) {
        if (xx < 0 || yy < 0 || xx >= cols || yy >= map.rows) continue;
        if (map.tileAt(xx, yy) === T.PATH && Math.hypot(xx - mx, yy - my) <= span) tiles.add(key(xx, yy));
      }
      return { id: 'flight' + i, kind: 'flight', road: null, tiles: [...tiles] };
    });
  }
  basins = basins.filter((b) => b.tiles.length);
  if (basins.length < 2) return none;
  // a plot floods with the basin it is clearly nearest to
  const plotBasin = new Map();
  for (const p of map.plots) {
    const d = basins.map((b) => b.tiles.reduce((m, k) => Math.min(m, Math.hypot(p.x - (k % cols), p.y - Math.floor(k / cols))), Infinity));
    const best = Math.min(...d), at = d.indexOf(best);
    if (best <= FLOOD.reach && d.filter((v) => v - best < 0.5).length === 1) plotBasin.set(p.k, at);
  }
  basins.forEach((b, i) => { b.plots = [...plotBasin].filter(([, bi]) => bi === i).map(([k]) => k); });
  return { basins, plotBasin };
}

// ---- Chokepoints (v1.70.5, DEC-220) ----
// Where the horde can be held: road tiles that every route walks (a min-cut of one tile in the road network) and where
// towers on nearby plots get more out of their range than on an ordinary stretch. The kinds:
//   merge: the routes meet here (a junction, a bridgehead, a gate): one tile carries every foe
//   split: one road forks into two (the last tile every foe shares)
//   cross: two routes cross and part again
//   neck:  the road runs between water, void, slag or rock on both sides (a bridge, a causeway, a pass)
//   fold:  the road comes back past itself within tower reach (a hairpin, a U-turn, a spiral)
// Tiles in the last stretch before the keep and next to a spawn do not count (nothing is gained there).
// Returns clusters, best first: { kind, x, y, tiles, plots } with x, y a tile of the cluster and plots the build plots within
// reach of it. A cluster no plot can reach is left out.
export function chokepoints(map, { r = 3 } = {}) {
  const tilesOf = (p) => { const out = []; for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1], dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y); let x = Math.floor(a.x), y = Math.floor(a.y); const x1 = Math.floor(b.x), y1 = Math.floor(b.y); out.push([x, y]); while (x !== x1 || y !== y1) { x += dx; y += dy; if (x !== x1 || y !== y1) out.push([x, y]); } } const e = p[p.length - 1]; out.push([Math.floor(e.x), Math.floor(e.y)]); return out; };
  const lists = map.paths.map(tilesOf), n = lists.length, cols = map.cols;
  const key = (x, y) => y * cols + x;
  const count = new Map();
  for (const L of lists) for (const k of new Set(L.map(([x, y]) => key(x, y)))) count.set(k, (count.get(k) || 0) + 1);
  const all = (k) => count.get(k) === n;
  const cx = map.castle.x - 0.5, cy = map.castle.y - 0.5;
  const spawns = map.paths.map((p) => [Math.floor(p[0].x), Math.floor(p[0].y)]);
  const gap = Math.ceil(2 * r) + 2;
  const plots = map.plots || [];
  const found = new Map();   // tile key -> kind
  lists.forEach((L) => {
    L.forEach(([x, y], i) => {
      const k = key(x, y);
      if (!all(k) || found.has(k)) return;
      if (Math.hypot(x - cx, y - cy) <= 2.5 || spawns.some(([sx, sy]) => Math.hypot(x - sx, y - sy) < 2)) return;
      let kind = null;
      const prev = L[i - 1], next = L[i + 1];
      if (n > 1) {
        const pin = prev && !all(key(prev[0], prev[1])), nin = next && !all(key(next[0], next[1]));
        kind = pin && nin ? 'cross' : pin ? 'merge' : nin ? 'split' : null;
      }
      // a neck: the road runs straight between two tiles nothing can stand on (water, the void, slag, rock)
      if (!kind && prev && next && (prev[0] === next[0] || prev[1] === next[1])) {
        const px = prev[0] === next[0] ? 1 : 0, py = 1 - px, blocked = (t) => t === T.WATER || t === T.ROCK;
        if (x + px < cols && y + py < map.rows && x - px >= 0 && y - py >= 0 && blocked(map.tileAt(x + px, y + py)) && blocked(map.tileAt(x - px, y - py))) kind = 'neck';
      }
      if (!kind) for (let j = 0; j < L.length; j++) if (Math.abs(i - j) > gap && Math.hypot(L[j][0] - x, L[j][1] - y) <= r) { kind = 'fold'; break; }
      if (kind) found.set(k, kind);
    });
  });
  // Cluster neighbouring tiles of the same kind, and count the plots that reach each cluster.
  const seen = new Set(), out = [];
  for (const [k, kind] of found) {
    if (seen.has(k)) continue;
    const tiles = [], todo = [k]; seen.add(k);
    while (todo.length) {
      const t = todo.pop(); tiles.push(t);
      const x = t % cols, y = Math.floor(t / cols);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = key(x + dx, y + dy); if (x + dx >= 0 && x + dx < cols && found.get(q) === kind && !seen.has(q)) { seen.add(q); todo.push(q); } }
    }
    const near = plots.filter((p) => tiles.some((t) => Math.hypot(p.x - t % cols, p.y - Math.floor(t / cols)) <= r)).length;
    if (!near) continue;
    const mid = tiles[Math.floor(tiles.length / 2)];
    out.push({ kind, x: mid % cols, y: Math.floor(mid / cols), tiles: tiles.length, plots: near });
  }
  return out.sort((a, b) => b.plots - a.plots || b.tiles - a.tiles || a.y - b.y || a.x - b.x);
}

// Is (x,y) a place a tower could ever stand? Traps go on the road, towers on plots (open or ruined).
export function isBuildable(map, x, y, trap = false) {
  if (trap) return !map.hidden && map.tileAt(x, y) === T.PATH;   // no traps on trails nobody can see
  return !!map.plotSet && map.plotSet.has(y * map.cols + x);
}
