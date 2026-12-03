// December biomes (v1.70.6, B07): the rules that belong to a field, not to the wave cycle. Pure: no DOM, no engine, no Math.random.
// Sky Islands (flyers, gusts), the Clockwork Foundry (plated foes) and the Sunken City (the flood) attach to a map through its
// `biome` field (src/game/maps.js). A field with no biome gets none of this, so Daily, weekly and ranked seeds are untouched.
import { DEC_BIOMES, SKY, FOUNDRY, FLOOD } from '../data/balance.js';
import { Rng, seedFor } from '../core/rng.js';
import { MAPS } from './maps.js';

export const BIOME_IDS = Object.keys(DEC_BIOMES);
// The biome a map id belongs to ('sky' | 'foundry' | 'sunken') or null. Reads the definition, so it works before the map is built.
export const biomeOfMap = (mapId) => MAPS[mapId]?.biome || null;
export const biomeInfo = (id) => DEC_BIOMES[id] || null;
// Every map that carries a biome, by biome.
export const biomeMaps = (id) => Object.keys(MAPS).filter((m) => MAPS[m].biome === id);

// ---------- Sky Islands ----------
// Extra planWave options for a sky field: flyers weigh flyBoost times as much. Other fields get {} (so their waves are exactly as before).
export function waveBias(mapId) {
  return biomeOfMap(mapId) === 'sky' ? { flyBoost: SKY.flyBoost } : {};
}
// Gust clock for a sky field: the wave time (seconds) of gust n (1, 2, 3 ...). Pure, no randomness: the gusts are on the clock.
export const gustTime = (n) => n * SKY.gustEvery;

// ---------- Clockwork Foundry ----------
// The plating a foe is forged with: a share of its HP, none before FOUNDRY.from, less on a boss.
export function platingFor(maxHp, wave, boss = false) {
  if (wave < FOUNDRY.from) return 0;
  return maxHp * (boss ? FOUNDRY.bossShield : FOUNDRY.shield);
}

// ---------- Sunken City: the flood ----------
// Epoch k covers waves k*every+1 .. k*every+every. The schedule is a pure function of (seed, basin count, epoch): it draws only
// from Rng.fork streams of the seed, one per epoch, so the same seed gives the same flood on every device, on a resume, and on a
// server that wants to check it.
export const floodEpoch = (wave) => Math.max(0, Math.floor((Math.max(1, wave) - 1) / FLOOD.every));
const memo = new Map();
// The set of flooded basin indexes in epoch k for a field with n basins of the given kind ('roads' floods one road at a time, 'flights' floods
// FLOOD.flights of them). Epoch 0 (and anything before FLOOD.firstEpoch) is dry. Never the same set twice running: the flood always moves.
export function floodedSet(seed, n, kind, epoch) {
  if (n < 2 || epoch < FLOOD.firstEpoch) return [];
  const mk = `${seed}|${n}|${kind}|${epoch}`;
  if (memo.has(mk)) return memo.get(mk);
  if (memo.size > 3000) memo.clear();
  const want = kind === 'roads' ? 1 : Math.min(FLOOD.flights, n - 1);
  const root = new Rng(seedFor(seed, 'flood', kind));
  const prev = epoch > FLOOD.firstEpoch ? floodedSet(seed, n, kind, epoch - 1) : [];
  const rng = root.fork('epoch' + epoch);
  const idx = Array.from({ length: n }, (_, i) => i);
  let pick = [];
  for (let tries = 0; tries < 12; tries++) {
    const order = [...idx]; rng.shuffle(order);
    pick = order.slice(0, want).sort((a, b) => a - b);
    if (!(prev.length === pick.length && prev.every((v, i) => v === pick[i]))) break;
  }
  // a roads field alternates when the draw repeats: with two roads the other one is the only different set
  if (prev.length === pick.length && prev.every((v, i) => v === pick[i])) pick = idx.filter((i) => !prev.includes(i)).slice(0, want);
  memo.set(mk, pick);
  return pick;
}

// The flood on `map` at `wave` for `seed`: { epoch, flooded: [indexes], ids: [basin ids], next: [indexes of the next epoch],
// warn: the next epoch's flood differs and begins on the following wave, left: waves until the flood moves }.
// A field with no basins returns the quiet state (everything empty), so callers need no biome check.
export function floodState(map, seed, wave) {
  const quiet = { epoch: 0, flooded: [], ids: [], next: [], warn: false, left: Infinity, basins: 0 };
  const n = map?.basins?.length || 0;
  if (!n) return quiet;
  const kind = map.basins[0].kind === 'road' ? 'roads' : 'flights';
  const epoch = floodEpoch(wave), flooded = floodedSet(seed, n, kind, epoch);
  const left = FLOOD.every - ((Math.max(1, wave) - 1) % FLOOD.every);   // waves left in this epoch, counting this one
  const next = floodedSet(seed, n, kind, epoch + 1);
  const warn = left <= FLOOD.warnWaves;
  return { epoch, flooded, ids: flooded.map((i) => map.basins[i].id), next, warn, left, basins: n };
}

// Is the plot (key k) drowned in this state? (A silent plot; the tower stays, it just does not fire.)
export function plotFlooded(map, state, k) {
  if (!state?.flooded.length) return false;
  const b = map.plotBasin?.get(k);
  return b !== undefined && state.flooded.includes(b);
}
// Is the road tile (key k) in a flooded basin? (Foes wading it slow down.)
export function tileFlooded(map, state, k) {
  if (!state?.flooded.length) return false;
  for (const i of state.flooded) if (map.basins[i].tiles.includes(k)) return true;
  return false;
}
// The road a spawn takes: in a roads field a flooded road is closed, so its foes take the first dry road. Pure.
export function openRoad(map, state, idx) {
  const n = map.paths.length;
  let i = idx % n;
  if (!state?.flooded.length || map.basins[0]?.kind !== 'road') return i;
  const closed = new Set(state.flooded.map((b) => map.basins[b].road));
  for (let k = 0; k < n && closed.has(i); k++) i = (i + 1) % n;
  return i;
}

// The one line the screen reader and the banner say when the flood moves or is about to.
export function floodLine(map, state, when = 'now') {
  if (!state?.basins) return '';
  const what = (ids) => ids.map((id) => (id.startsWith('road') ? `road ${Number(id.slice(4)) + 1}` : `flight ${Number(id.slice(6)) + 1}`));
  if (when === 'next') {
    const names = what(state.next.map((i) => map.basins[i].id));
    return names.length ? `The water is rising: ${names.join(' and ')} will flood next wave.` : '';
  }
  const names = what(state.ids);
  return names.length ? `The flood is in: ${names.join(' and ')} under water. Towers there are silent.` : 'The water has gone down.';
}
