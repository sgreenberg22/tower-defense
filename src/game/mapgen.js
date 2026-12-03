// The Forge (v1.70.5, DEC-225..229): seeded battlefields shared as 8-character codes.
//
// A code (Crockford base32 with a check character, see src/core/rng.js) stands for a 32-bit number. That number seeds
// `Rng(n).fork('map:k')`, which drafts a layout in one of five styles (a serpent, switchbacks, two roads that merge, a
// road that forks and rejoins, two roads that meet at a bridge). Every draft is built and tested before it is accepted:
// the keep is reachable from every spawn, no road touches itself, the routes are neither too short nor too long, flyers
// have a fair distance to fly, the plot count is in band and there is at least one chokepoint the towers can reach. A draft
// that fails is thrown away and the next fork (k + 1) is drawn, so a code always gives the same field: the first draft
// that passes. Nothing here reads the clock, the network or Math.random, so a code is the same field offline, on every device.
import { Rng, shortCode, parseShortCode, hashStr } from '../core/rng.js';
import { buildMapFrom, chokepoints, COLS, ROWS, T } from './maps.js';

export const FORGE = {
  minPlots: 12, maxPlots: 18,   // build plots on the finished field
  minLen: 26, minLenMulti: 20, maxLen: 52,   // road tiles from each spawn to the keep (two roads share the horde, so each may be shorter)
  minFly: 10,                   // straight-line distance a flyer covers from each spawn to the keep
  minHills: 4,                  // hills (raised plots): the 50-seed sweep's weakest fields had three or fewer (DEC-233)
  maxRaw: 3.9,                  // the difficulty score's ceiling: drafts above it were the sweep's outliers (DEC-233)
  stars: [0.35, 1.0, 2.05, 2.55],  // raw score cut-offs for 2, 3, 4 and 5 stars (about a fifth of all codes each)
  attempts: 48,                 // drafts tried before the fallback layouts
  styles: ['serpent', 'switchback', 'merge', 'fork', 'bridge'],
};

// Looks a forged field can wear (the palette of the first land and its scenery). The code picks one.
export const FORGE_LOOKS = [
  { id: 'meadow', name: 'Meadow', look: null, decor: null },
  { id: 'alpine', name: 'Alpine', look: { grass: '#7fb069', grass2: '#6fa05c', path: '#cdbb9a', path2: '#bba985', accent: '#4f7f4a' }, decor: 'alpine' },
  { id: 'desert', name: 'Desert', look: { grass: '#e6c98a', grass2: '#dcbc78', path: '#c79b62', path2: '#b98d54', accent: '#b07a3a' }, decor: 'desert' },
  { id: 'pasture', name: 'Pasture', look: { grass: '#93cf5f', grass2: '#84c052', path: '#e6cf98', path2: '#d6bd84', accent: '#6aa84f' }, decor: 'pasture' },
  { id: 'foundry', name: 'Foundry', look: { grass: '#7a6a5e', grass2: '#6d5e53', path: '#a58e74', path2: '#957f66', accent: '#d9652b' }, decor: 'foundry' },
  { id: 'sunken', name: 'Sunken', look: { grass: '#7fa596', grass2: '#709787', path: '#b9b3a2', path2: '#a8a291', accent: '#3f8f8a' }, decor: 'sunken' },
  { id: 'sky', name: 'Sky', look: { grass: '#a7cf8a', grass2: '#97c17a', path: '#e8d6b0', path2: '#d9c59c', accent: '#f0a6b8' }, decor: 'sky' },
];

// ---- codes ----
// The number a code (or any other seed text) stands for. A malformed code still gives a field: its text is hashed.
export function forgeNumber(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return seed >>> 0;
  const n = parseShortCode(seed);
  return n === null ? hashStr(String(seed)) : n;
}
export const forgeCode = (seed) => shortCode(forgeNumber(seed));
// A fresh code. `rand` is the menu's own randomness (never the run's): Math.random by default.
export const rollCode = (rand = Math.random) => shortCode(Math.floor(rand() * 4294967296) >>> 0);
// "K3M9 XQ2A" for reading aloud; parseShortCode ignores the space.
export const prettyCode = (code) => `${String(code).slice(0, 4)} ${String(code).slice(4)}`;

// ---- drafting ----
const clean = (pts) => {
  const out = [];
  for (const p of pts) { const q = out[out.length - 1]; if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push([p[0], p[1]]); }
  // merge straight runs: a point between two in line is dropped
  for (let i = out.length - 2; i > 0; i--) { const a = out[i - 1], b = out[i], c = out[i + 1]; if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) out.splice(i, 1); }
  return out;
};
const rows = (lo, hi) => { const r = []; for (let y = Math.max(0, lo); y <= Math.min(ROWS - 1, hi); y++) r.push(y); return r; };
// Row far enough (≥ 2) from `y` inside [lo, hi], or null.
function jump(rng, y, lo, hi, min = 2) { const c = rows(lo, hi).filter((r) => Math.abs(r - y) >= min); return c.length ? rng.pick(c) : null; }

// A westward-to-eastward serpent from (x0, y0) to column x1 inside rows [lo, hi]. Returns the points (the last one on x1).
function serpent(rng, x0, y0, x1, lo, hi, step = [2, 4]) {
  const pts = [[x0, y0]]; let x = x0, y = y0;
  while (x1 - x >= 2) {
    let nx = x + rng.int(step[0], step[1]);
    if (nx > x1 || x1 - nx === 1) nx = x1;   // never leave a one-tile gap: two swings side by side would touch
    pts.push([nx, y]); x = nx;
    if (x >= x1) break;
    const ny = jump(rng, y, lo, hi, 3) ?? jump(rng, y, lo, hi, 2);
    if (ny === null) continue;
    pts.push([x, ny]); y = ny;
  }
  return pts;
}

const STYLE = {
  // One road winding east in vertical swings.
  serpent(rng) {
    const cy = rng.int(1, ROWS - 2);
    const pts = serpent(rng, 0, rng.int(1, ROWS - 2), COLS - 3, 0, ROWS - 1, [2, 3]);
    const [lx, ly] = pts[pts.length - 1];
    pts.push([lx, cy], [COLS - 1, cy]);
    return [pts];
  },
  // One road sweeping across the field and back, row after row (two or three hairpins).
  switchback(rng) {
    const sweeps = rng.chance(0.5) ? 3 : 5, gap = sweeps === 5 ? 2 : rng.int(2, 3);
    const span = gap * (sweeps - 1), top = rng.int(0, ROWS - 1 - span);
    const pts = [[0, top]];
    let y = top, east = true;
    for (let s = 0; s < sweeps; s++) {
      const last = s === sweeps - 1;
      const x = last ? COLS - 1 : east ? rng.int(9, sweeps === 5 ? 11 : 13) : rng.int(sweeps === 5 ? 3 : 1, 5);
      pts.push([x, y]);
      if (!last) { y += gap; pts.push([x, y]); }
      east = !east;
    }
    return [pts];
  },
  // Two roads from the west edge, one in each half, merging at a junction; a shared tail runs to the keep.
  merge(rng) {
    const jx = rng.int(7, 11), jy = rng.int(3, ROWS - 4), cy = rng.int(1, ROWS - 2);
    const top = serpent(rng, 0, rng.int(0, Math.max(0, jy - 2)), jx - 2, 0, jy - 2, [2, 3]);
    const bot = serpent(rng, 0, rng.int(Math.min(ROWS - 1, jy + 2), ROWS - 1), jx - 2, jy + 2, ROWS - 1, [2, 3]);
    const into = (h) => { const [lx, ly] = h[h.length - 1]; return [...h, [jx, ly], [jx, jy]]; };
    const tx = rng.int(jx + 2, COLS - 2);
    const tail = cy === jy ? [[COLS - 1, jy]] : [[tx, jy], [tx, cy], [COLS - 1, cy]];
    return [[...into(top), ...tail], [...into(bot), ...tail]];
  },
  // One road that splits round an island and joins again before the keep.
  fork(rng) {
    const sy = rng.int(3, ROWS - 4), sx = rng.int(4, 7), ex = rng.int(sx + 4, Math.min(COLS - 4, sx + 7));
    const up = rng.int(2, sy), dn = rng.int(2, ROWS - 1 - sy), cy = rng.int(1, ROWS - 2);
    const head = serpent(rng, 0, rng.int(0, ROWS - 1), sx - 2, 0, ROWS - 1, [2, 3]);
    const [hx, hy] = head[head.length - 1];
    const lead = [...head, [hx, sy], [sx, sy]];
    const tail = cy === sy ? [[COLS - 1, sy]] : [[ex + 2, sy], [ex + 2, cy], [COLS - 1, cy]];
    const branch = (dy) => [[sx, sy + dy], [ex, sy + dy], [ex, sy]];
    return [[...lead, ...branch(-up), ...tail], [...lead, ...branch(dn), ...tail]];
  },
  // Two roads meet at a bridgehead; the bridge crosses a river (or the void) and one road goes on to the keep.
  bridge(rng) { return STYLE.merge(rng); },
};

// Scenery: hills that watch the road, rocks and ponds away from it, a stretch of mud or slick road now and then.
function dress(rng, paths, style) {
  const road = new Set(), at = (x, y) => y * COLS + x;
  const raster = (p) => { const o = []; for (let i = 0; i < p.length - 1; i++) { const [x0, y0] = p[i], [x1, y1] = p[i + 1]; const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0); let x = x0, y = y0; o.push([x, y]); while (x !== x1 || y !== y1) { x += dx; y += dy; o.push([x, y]); } } return o; };
  const lists = paths.map(raster);
  for (const L of lists) for (const [x, y] of L) road.add(at(x, y));
  const dist = (x, y) => { let d = 99; for (const k of road) d = Math.min(d, Math.max(Math.abs(k % COLS - x), Math.abs(Math.floor(k / COLS) - y))); return d; };
  const free = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (!road.has(at(x, y))) free.push([x, y, dist(x, y)]);
  rng.shuffle(free);
  const cover = (x, y) => { let c = 0; for (const k of road) if (Math.hypot(k % COLS - x, Math.floor(k / COLS) - y) <= 2.5) c++; return c; };
  const high = [], used = new Set();
  const want = rng.int(5, 8);
  for (const [x, y] of [...free].filter(([, , d]) => d <= 2).map(([x, y]) => [x, y, cover(x, y) + rng.next() * 2]).sort((a, b) => b[2] - a[2])) {
    if (high.length >= want) break;
    if (high.some(([hx, hy]) => Math.max(Math.abs(hx - x), Math.abs(hy - y)) < 2)) continue;
    high.push([x, y]); used.add(at(x, y));
  }
  const rocks = [], water = [];
  let rk = rng.int(3, 7);
  for (const [x, y, d] of free) { if (rk <= 0) break; if (d >= 2 && !used.has(at(x, y))) { rocks.push([x, y]); used.add(at(x, y)); rk--; } }
  // ponds: a seed tile and a few neighbours, all off the road's verge
  const ponds = rng.int(1, 2);
  for (let i = 0, made = 0; i < free.length && made < ponds; i++) {
    const [x, y, d] = free[i];
    if (d < 2 || used.has(at(x, y))) continue;
    made++;
    const size = rng.int(2, 4); let cx = x, cy = y;
    for (let s = 0; s < size; s++) {
      if (cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS && !used.has(at(cx, cy)) && !road.has(at(cx, cy)) && dist(cx, cy) >= 2) { water.push([cx, cy]); used.add(at(cx, cy)); }
      const [dx, dy] = rng.pick([[1, 0], [-1, 0], [0, 1], [0, -1]]); cx += dx; cy += dy;
    }
  }
  // The bridge style: a river (or the void, on a sky field) two columns wide across the tail, crossed only by the road.
  if (style === 'bridge') {
    const joinAt = lists[0].findIndex(([x, y]) => lists.every((M) => M.some(([a, b]) => a === x && b === y)));
    const rx = Math.min(COLS - 4, lists[0][Math.max(0, joinAt)][0] + 1);
    for (let y = 0; y < ROWS; y++) for (const x of [rx, rx + 1]) {
      if (road.has(at(x, y)) || water.some(([a, b]) => a === x && b === y)) continue;
      for (const list of [rocks, high]) { const i = list.findIndex(([a, b]) => a === x && b === y); if (i >= 0) list.splice(i, 1); }
      water.push([x, y]);
    }
  }
  // mud or slick road on a straight stretch of the first road, well away from the keep
  const mud = [], slick = [];
  const pick = rng.next();
  if (pick < 0.55) {
    const L = lists[0], len = rng.int(2, 4), from = rng.int(2, Math.max(2, Math.floor(L.length / 2) - len));
    const target = pick < 0.35 ? mud : slick;
    for (let i = from; i < from + len && i < L.length - 4; i++) target.push(L[i]);
  }
  return { high, rocks, water, mud, slick };
}

// The checks a draft must pass. Returns { ok, reasons, map, report }.
export function forgeCheck(def, seed = 'check') {
  const reasons = [];
  const paths = def.paths;
  const inb = ([x, y]) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
  const end = paths[0][paths[0].length - 1];
  for (const p of paths) {
    if (p.length < 2) { reasons.push('empty road'); continue; }
    if (!p.every(inb)) reasons.push('road off the field');
    for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i]; if ((a[0] !== b[0]) === (a[1] !== b[1])) reasons.push('road leg not straight'); }
    const e = p[p.length - 1]; if (e[0] !== end[0] || e[1] !== end[1]) reasons.push('road misses the keep');
    const s = p[0]; if (!(s[0] === 0 || s[1] === 0 || s[0] === COLS - 1 || s[1] === ROWS - 1)) reasons.push('spawn not on an edge');
  }
  if (reasons.length) return { ok: false, reasons, map: null, report: null };
  // tiles of each road, in order
  const lists = paths.map((p) => { const o = []; for (let i = 0; i < p.length - 1; i++) { const [x0, y0] = p[i], [x1, y1] = p[i + 1]; const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0); let x = x0, y = y0; if (!i) o.push([x, y]); while (x !== x1 || y !== y1) { x += dx; y += dy; o.push([x, y]); } } return o; });
  const K = (x, y) => y * COLS + x;
  const share = new Map();
  lists.forEach((L, li) => L.forEach(([x, y]) => { const k = K(x, y); (share.get(k) || share.set(k, new Set()).get(k)).add(li); }));
  // a road never runs into or alongside itself
  lists.forEach((L) => {
    const idx = new Map(); L.forEach(([x, y], i) => { const k = K(x, y); if (idx.has(k)) reasons.push('road crosses itself'); idx.set(k, i); });
    L.forEach(([x, y], i) => { for (const [dx, dy] of [[1, 0], [0, 1]]) { const j = idx.get(K(x + dx, y + dy)); if (j !== undefined && Math.abs(i - j) > 1 && inb([x + dx, y + dy])) reasons.push('road touches itself'); } });
  });
  // two roads only touch where they share the road
  for (let a = 0; a < lists.length; a++) for (let b = a + 1; b < lists.length; b++) {
    const inB = new Set(lists[b].map(([x, y]) => K(x, y)));
    for (const [x, y] of lists[a]) {
      const k = K(x, y), shared = share.get(k).size > 1;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const q = K(x + dx, y + dy);
        if (!inb([x + dx, y + dy]) || !inB.has(q) || q === k) continue;
        if (!shared && share.get(q).size < 2) reasons.push('roads run side by side');
      }
    }
  }
  if (reasons.length) return { ok: false, reasons: [...new Set(reasons)], map: null, report: null };
  // the shape is sound: from here on a failed check still builds and scores the field (the tools show why it was refused)
  const lens = lists.map((L) => L.length - 1);
  if (Math.min(...lens) < (paths.length > 1 ? FORGE.minLenMulti : FORGE.minLen)) reasons.push('road too short');
  if (Math.max(...lens) > FORGE.maxLen) reasons.push('road too long');
  const fly = Math.min(...paths.map((p) => Math.hypot(p[0][0] - end[0], p[0][1] - end[1])));
  if (fly < FORGE.minFly) reasons.push('flyers too close');
  const map = buildMapFrom('forge', def, seed);
  // every spawn reaches the keep over road tiles
  const walk = (s) => { const seen = new Set([K(s[0], s[1])]), q = [s]; while (q.length) { const [x, y] = q.pop(); if (x === end[0] && y === end[1]) return true; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, t = map.tileAt(nx, ny), k = K(nx, ny); if ((t === T.PATH || t === T.CASTLE) && !seen.has(k)) { seen.add(k); q.push([nx, ny]); } } } return false; };
  if (!paths.every((p) => walk(p[0]))) reasons.push('keep unreachable');
  if (map.plots.length < FORGE.minPlots) reasons.push('too few plots');
  if (map.plots.length > FORGE.maxPlots) reasons.push('too many plots');
  const chokes = chokepoints(map);
  if (!chokes.length) reasons.push('no chokepoint');
  const report = forgeReport(def, map, { lens, fly, chokes });
  if (report.hills < FORGE.minHills) reasons.push('too few hills');
  if (report.raw > FORGE.maxRaw) reasons.push('too hard');
  return { ok: !reasons.length, reasons: [...new Set(reasons)], map, report };
}

// What the forge shows on the preview: roads, length, plots, chokepoints, hills and a difficulty score (DEC-229).
// The score (1–5) leans on what the 50-seed sim sweep found decides a forged field (docs/sim/RESULTS.md, DEC-233):
// short roads, more of them, fast road and a near keep make it harder; folds and hills that watch two stretches make it kinder.
export const DIFF_NAMES = ['Gentle', 'Fair', 'Stern', 'Hard', 'Brutal'];
export function forgeReport(def, map, { lens, fly, chokes }) {
  const routes = def.paths.length, minLen = Math.min(...lens);
  const hills = map.plots.filter((p) => p.high).length;
  const folds = chokes.filter((c) => c.kind === 'fold').reduce((s, c) => s + c.tiles, 0);
  const merges = chokes.filter((c) => c.kind !== 'fold').length;
  const slick = (def.slick || []).length, mud = (def.mud || []).length;
  const raw0 = 2.6 + (36 - minLen) * 0.07 + (routes - 1) * 0.3 + slick * 0.12 - mud * 0.1 - Math.min(folds, 14) * 0.06 - merges * 0.2 - hills * 0.1 - (map.plots.length - 16) * 0.15 + (14 - Math.min(fly, 18)) * 0.06;
  const raw = Math.round(raw0 * 100) / 100;   // rounded first, so a code's stars never hang on float noise
  const stars = 1 + FORGE.stars.filter((c) => raw >= c).length;
  const top = chokes[0] || null;
  return { routes, minLen, maxLen: Math.max(...lens), plots: map.plots.length, hills, chokes: chokes.length, top, fly: Math.round(fly * 10) / 10, slick, mud, raw, stars, difficulty: DIFF_NAMES[stars - 1] };
}

// Fallback layouts: hand-checked fields used only if every draft of a code fails (no code in the 1,000-seed test needs
// them, but a code must never come back empty). The code still picks which one and its look.
const FALLBACK = [
  [[[0, 1], [10, 1], [10, 4], [2, 4], [2, 7], [15, 7]]],
  [[[0, 8], [3, 8], [3, 2], [6, 2], [6, 7], [9, 7], [9, 2], [12, 2], [12, 5], [15, 5]]],
  [[[0, 1], [5, 1], [5, 4], [9, 4], [9, 1], [13, 1], [13, 4], [15, 4]], [[0, 8], [5, 8], [5, 4], [9, 4], [9, 7], [13, 7], [13, 4], [15, 4]]],
];

// The finished definition for a code, plus what the preview shows. Cached: a field is drafted once per code per session.
const cache = new Map();
export function forgeField(seed) {
  const n = forgeNumber(seed), code = shortCode(n);
  if (cache.has(n)) return cache.get(n);
  const base = new Rng(n);
  const look = FORGE_LOOKS[base.fork('look').int(0, FORGE_LOOKS.length - 1)];
  let out = null;
  for (let k = 0; k < FORGE.attempts && !out; k++) {
    const rng = base.fork('map:' + k);
    const style = FORGE.styles[rng.int(0, FORGE.styles.length - 1)];
    let paths;
    try { paths = STYLE[style](rng).map(clean); } catch { continue; }
    if (rng.chance(0.5)) paths = paths.map((p) => p.map(([x, y]) => [x, ROWS - 1 - y]));   // mirror top to bottom
    const dressed = dress(rng.fork('dress'), paths, style);
    const sky = style === 'bridge' && look.decor !== 'sky' && rng.chance(0.3);
    const def = { name: `The Forge · ${code}`, paths, ...dressed, look: sky ? FORGE_LOOKS[6].look : look.look, decor: sky ? 'sky' : look.decor, style, attempt: k };
    const res = forgeCheck(def, code);
    if (res.ok) out = { code, n, def, report: res.report, style, look: sky ? 'sky' : look.id, attempt: k };
  }
  if (!out) {
    const paths = FALLBACK[n % FALLBACK.length];
    const dressed = dress(base.fork('fallback'), paths, 'fallback');
    const def = { name: `The Forge · ${code}`, paths, ...dressed, look: look.look, decor: look.decor, style: 'fallback', attempt: -1 };
    const res = forgeCheck(def, code);
    out = { code, n, def, report: res.report, style: 'fallback', look: look.id, attempt: -1 };
  }
  if (cache.size > 48) cache.delete(cache.keys().next().value);
  cache.set(n, out);
  return out;
}
export const forgeDef = (seed) => forgeField(seed).def;

// ---- the server's rule (DEC-234) ----
// A forged field is unranked: the only mode that may carry it is 'forge' (Realm only, no board), and a 'forge' run must be
// on a forged field. Returns the refusal reason, or null.
export function generatedRunReason(run) {
  const gen = String(run?.map || '') === 'forge';
  if (gen && run.mode !== 'forge') return 'forged maps are unranked';
  if (!gen && run?.mode === 'forge') return 'bad map';
  return null;
}

// For tests and tools/sim.mjs: the drafting steps on their own.
export const _forge = { STYLE: (name, rng) => STYLE[name](rng).map(clean), dress: (rng, paths, style) => dress(rng, paths, style), FALLBACK, clearCache: () => cache.clear() };
