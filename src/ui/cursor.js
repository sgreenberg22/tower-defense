// The keyboard and gamepad plot cursor (v1.70.1, DEC-034..037, DEC-041). Pure: it reads and changes the Game, never the
// page, so a keyboard-only or controller-only run is played headless in tests/dec-input.test.mjs with the same code the
// battle uses. src/ui/play.js turns each outcome into what the player sees (menus, panels, notes).
//
// State `st`: { cursor: {x,y}|null, placing: towerId|null, selected: tower|null, target: foe|null, sticky: bool }.
import { TOWERS, TOWER_ORDER, TIER, PLOTS } from '../data/balance.js';
import { isBuildable } from '../game/maps.js';

// The tiles the cursor stops on: every build plot (open or ruined), or the road when a trap is being placed.
export function cursorTiles(game, trap = false) {
  const m = game.map;
  if (!trap) return m.plots.map((p) => ({ x: p.x, y: p.y }));
  const out = [];
  for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) if (isBuildable(m, x, y, true)) out.push({ x, y });
  return out;
}

// Where the cursor first appears: the free open plot nearest the keep (else any plot nearest it).
export function cursorStart(game, trap = false) {
  const c = game.map.castle, tiles = cursorTiles(game, trap);
  if (!tiles.length) return null;
  const d = (p) => Math.hypot(p.x + 0.5 - c.x, p.y + 0.5 - c.y);
  const free = trap ? tiles : tiles.filter((p) => game.plotOpen(p.x, p.y) && !game.towerAt(p.x, p.y));
  return { ...(free.length ? free : tiles).reduce((a, b) => (d(b) < d(a) ? b : a)) };
}

// The next tile from `from` in direction (dx,dy): the nearest one ahead, favouring tiles in line with the press.
// No tile that way: the cursor stays where it is.
export function cursorStep(tiles, from, dx, dy) {
  let best = null, bs = Infinity;
  for (const t of tiles) {
    const vx = t.x - from.x, vy = t.y - from.y;
    const along = vx * dx + vy * dy;
    if (along <= 0) continue;
    const side = Math.abs(vx * dy - vy * dx);
    if (side > along * 2.5 + 1) continue;   // well off to the side: that is another direction
    const s = along + side * 2;
    if (s < bs || (s === bs && (t.y < best.y || (t.y === best.y && t.x < best.x)))) { bs = s; best = t; }
  }
  return best ? { x: best.x, y: best.y } : { x: from.x, y: from.y };
}

const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export const isDir = (a) => Object.prototype.hasOwnProperty.call(DIRS, a);

export function moveCursor(game, st, action) {
  const [dx, dy] = DIRS[action];
  const trap = !!(st.placing && TOWERS[st.placing]?.trap);
  const tiles = cursorTiles(game, trap);
  if (!st.cursor || !tiles.some((p) => p.x === st.cursor.x && p.y === st.cursor.y)) st.cursor = cursorStart(game, trap);
  else st.cursor = cursorStep(tiles, st.cursor, dx, dy);
  return st.cursor;
}

// Why a tower cannot go on a tile, in words (the same reasons a tap gets), or null when it can.
export function buildRefusal(game, id, x, y) {
  if (game.canBuild(id, x, y)) return null;
  const trap = !!TOWERS[id]?.trap;
  if (!trap && game.isRuin(x, y) && !game.towerAt(x, y)) return 'Claim this ruin first';
  if (!isBuildable(game.map, x, y, trap)) return trap ? 'Traps go on the road' : 'Build on a stone plot';
  if (game.towerAt(x, y)) return 'A tower stands here';
  if (trap && game.trapCount() >= PLOTS.trapCap) return `Only ${PLOTS.trapCap} traps at a time`;
  if (game.towerCapReached(id)) return `Limit: ${game.towerCap(id)} ${TOWERS[id].name}s in this mode`;
  if (game.puzzle && game.started) return 'The siege has begun';
  if (game.puzzle) return 'Not enough supply points';
  if (game.locked()) return 'The board is set for this run';
  if (!game.isTowerUnlocked(id)) return `${TOWERS[id].name} becomes available on wave ${TOWERS[id].unlockWave}`;
  if (game.gold < game.buildCost(id)) return 'Not enough gold';
  return 'Cannot build here now';
}

// Towers the player could pick right now, in build-bar order.
export function pickableTowers(game) {
  return TOWER_ORDER.filter((id) => game.isTowerKnown(id) && game.isTowerUnlocked(id) && !game.towerCapReached(id));
}
export function cycleTower(game, current, dir = 1) {
  const list = pickableTowers(game);
  if (!list.length) return null;
  const i = list.indexOf(current);
  return list[i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length];
}

// Foes the keyboard can target, nearest the gate first (the most urgent). Hidden and buried foes are skipped.
export function targetsByUrgency(game) {
  const c = game.map.castle;
  return game.enemies.filter((e) => !e.dead && !(e.burrowT > 0) && game.isVisible(e))
    .sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
}
// The first press takes the most urgent foe; each further press the next one along (wrapping).
export function nextTarget(game, current) {
  const list = targetsByUrgency(game);
  if (!list.length) return null;
  const i = current ? list.indexOf(current) : -1;
  return i < 0 ? list[0] : list[(i + 1) % list.length];
}
export const aimPoint = (e) => ({ x: e.x, y: e.y - e.size * 0.35 - (e.air ? 0.35 : 0) });

// The tower under the cursor, else the selected one.
export function actTower(game, st) {
  const t = st.cursor ? game.towerAt(st.cursor.x, st.cursor.y) : null;
  if (t && !t.ally) return t;
  return st.selected && game.towers.includes(st.selected) ? st.selected : null;
}

// One keyboard or gamepad action against the game. Returns { did, ... } for the caller to show:
//  move · build (tower) · cant (why) · select (tower) · menu (x,y: an empty plot, no tower picked) · claim (x,y) · pick (id)
//  upgrade (tower) · spec (tower: tier 4 wants a choice) · sell (tower: the caller sells, with its confirm and undo)
//  start · fire (charge) · target (foe) · none
export function runAction(game, st, action, opts = {}) {
  if (isDir(action)) { const c = moveCursor(game, st, action); return c ? { did: 'move', cursor: c } : { did: 'none' }; }
  switch (action) {
    case 'confirm': {
      if (!st.cursor) { st.cursor = cursorStart(game, !!(st.placing && TOWERS[st.placing]?.trap)); return st.cursor ? { did: 'move', cursor: st.cursor } : { did: 'none' }; }
      const { x, y } = st.cursor;
      if (st.placing) {
        const why = buildRefusal(game, st.placing, x, y);
        if (why) return { did: 'cant', why, x, y };
        const built = game.build(st.placing, x, y);
        if (!built) return { did: 'cant', why: 'Cannot build here now', x, y };
        if (!st.sticky && !game.freeSetup()) st.placing = null;
        st.selected = st.placing ? null : built;
        return { did: 'build', tower: built };
      }
      const t = game.towerAt(x, y);
      if (t) { st.selected = t; return { did: 'select', tower: t }; }
      if (game.isRuin(x, y)) return { did: 'claim', x, y };
      if (game.plotOpen(x, y)) return { did: 'menu', x, y };
      return { did: 'none' };
    }
    case 'upgrade': {
      const t = actTower(game, st);
      if (!t || game.free) return { did: 'none' };
      if (t.tier === TIER.max - 1) return { did: 'spec', tower: t };
      return game.upgrade(t) ? { did: 'upgrade', tower: t } : { did: 'cant', why: game.gold < game.upgradeCost(t) ? 'Not enough gold' : 'Cannot upgrade now', tower: t };
    }
    case 'sell': { const t = actTower(game, st); return t && !game.free ? { did: 'sell', tower: t } : { did: 'none' }; }
    case 'startWave': return game.phase === 'build' && !game.over ? { did: 'start' } : { did: 'none' };
    case 'nextTower': case 'prevTower': {
      const id = cycleTower(game, st.placing, action === 'nextTower' ? 1 : -1);
      if (!id) return { did: 'none' };
      st.placing = id;
      return { did: 'pick', id };
    }
    case 'target': {
      st.target = nextTarget(game, st.target && !st.target.dead ? st.target : null);
      return st.target ? { did: 'target', foe: st.target } : { did: 'none' };
    }
    case 'fire': {
      if (game.phase !== 'wave' || game.over) return { did: 'none' };
      if (!st.target || st.target.dead || !game.isVisible(st.target)) st.target = nextTarget(game, null);
      if (!st.target) return { did: 'none' };
      const p = aimPoint(st.target);
      return game.heroFire(p.x, p.y, opts.charge || 0, 0.9) ? { did: 'fire', foe: st.target } : { did: 'cant', why: 'Reloading' };
    }
    default: {
      const m = /^tower(\d+)$/.exec(action);
      if (m) {
        const id = TOWER_ORDER[Number(m[1]) - 1];
        if (!id) return { did: 'none' };
        st.placing = st.placing === id ? null : id;
        return { did: 'pick', id: st.placing };
      }
      return { did: 'none' };
    }
  }
}
