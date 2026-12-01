// Gamepads (v1.70.1, DEC-040/041/044/046). The Gamepad API is polled from the battle's own frame loop, so a controller
// costs nothing outside a run and nothing at all until one has been seen. Everything here is pure apart from the
// navigator / window it is handed, so tests drive it with a mocked navigator.getGamepads.
//
// Standard mapping (https://w3c.github.io/gamepad/#remapping): 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 Back/View,
// 9 Start/Menu, 12–15 D-pad up, down, left, right; axes 0/1 the left stick.
export const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
// Button → intent. Intents share names with keyboard actions (src/ui/keys.js) where they mean the same thing.
export const PAD_MAP = {
  [PAD.UP]: 'up', [PAD.DOWN]: 'down', [PAD.LEFT]: 'left', [PAD.RIGHT]: 'right',
  [PAD.A]: 'confirm', [PAD.B]: 'cancel', [PAD.X]: 'upgrade', [PAD.Y]: 'sell',
  [PAD.START]: 'pause', [PAD.BACK]: 'startWave', [PAD.LB]: 'slower', [PAD.RB]: 'faster', [PAD.LT]: 'prevTower', [PAD.RT]: 'nextTower',
};
export const PAD_TUNE = { press: 0.5, stick: 0.55, delay: 380, every: 140 };
const REPEATS = new Set(['up', 'down', 'left', 'right']);

// A plain snapshot of one gamepad: pressed buttons and its axes. null for an empty slot.
export function readPad(gp) {
  if (!gp || gp.connected === false) return null;
  const buttons = Array.from(gp.buttons || [], (b) => (typeof b === 'object' && b ? !!b.pressed || (b.value || 0) >= PAD_TUNE.press : (b || 0) >= PAD_TUNE.press));
  return { index: gp.index ?? 0, id: String(gp.id || ''), buttons, axes: Array.from(gp.axes || [], (a) => Number(a) || 0) };
}

// The intents held on a snapshot: buttons, with the left stick folded into the four directions.
export function heldIntents(snap) {
  const held = new Set();
  if (!snap) return held;
  snap.buttons.forEach((on, i) => { if (on && PAD_MAP[i]) held.add(PAD_MAP[i]); });
  const [ax = 0, ay = 0] = snap.axes, k = PAD_TUNE.stick;
  if (Math.abs(ax) >= k && Math.abs(ax) >= Math.abs(ay)) held.add(ax < 0 ? 'left' : 'right');
  else if (Math.abs(ay) >= k) held.add(ay < 0 ? 'up' : 'down');
  return held;
}

// What fired between two polls: a press fires once; a held direction repeats after `delay` ms, then every `every` ms.
// `rep` (intent → next repeat time) is carried between calls by the caller.
export function padIntents(prevHeld, held, now, rep) {
  const out = [];
  for (const it of held) {
    if (!prevHeld.has(it)) { out.push(it); if (REPEATS.has(it)) rep[it] = now + PAD_TUNE.delay; continue; }
    if (REPEATS.has(it) && rep[it] != null && now >= rep[it]) { out.push(it); rep[it] = now + PAD_TUNE.every; }
  }
  for (const it of Object.keys(rep)) if (!held.has(it)) delete rep[it];
  return out;
}

// Reads the first connected controller each frame. `nav` is navigator (or a test double).
export class PadReader {
  constructor(nav = globalThis.navigator) {
    this.nav = nav;
    this.held = new Set(); this.rep = {};
    this.live = this.pads().length > 0;   // no controller seen yet: poll() returns at once
    this.used = false;                     // a button was pressed this run
    this.pad = null;
  }
  pads() {
    try { const list = this.nav && typeof this.nav.getGamepads === 'function' ? this.nav.getGamepads() : null; return list ? Array.from(list).filter((g) => g && g.connected !== false) : []; } catch { return []; }
  }
  // The intents that fired since the last poll.
  poll(now) {
    if (!this.live) return [];
    const gp = this.pads()[0] || null;
    this.pad = gp;
    const held = heldIntents(readPad(gp));
    const out = padIntents(this.held, held, now, this.rep);
    this.held = held;
    if (out.length) this.used = true;
    return out;
  }
  connected() { this.live = true; }
  disconnected() { this.live = this.pads().length > 0; this.held = new Set(); this.rep = {}; return !this.live; }
}

// DEC-046: losing the controller in the middle of a wave pauses the battle (only if it was being used).
export function pauseOnPadLoss({ phase, paused, over, used }) { return !!used && phase === 'wave' && !paused && !over; }

// DEC-044: a short rumble through the Gamepad vibration actuator. Strength 0..1 by haptic kind, off with the Vibration setting.
const RUMBLE = { tap: [40, 0.15, 0.3], build: [50, 0.2, 0.35], upgrade: [70, 0.25, 0.4], art: [80, 0.35, 0.5], hit: [60, 0.3, 0.4], leak: [120, 0.6, 0.4],
  clear: [140, 0.3, 0.5], boss: [320, 0.8, 0.6], bossDown: [300, 0.7, 0.7], record: [260, 0.4, 0.7], reward: [200, 0.3, 0.6], achievement: [160, 0.3, 0.6], gameOver: [380, 0.9, 0.6] };
export function rumbleSpec(kind) { const r = RUMBLE[kind]; return r ? { duration: r[0], strongMagnitude: r[1], weakMagnitude: r[2] } : null; }
export function rumble(gp, kind) {
  const spec = rumbleSpec(kind), act = gp && gp.vibrationActuator;
  if (!spec || !act || typeof act.playEffect !== 'function') return false;
  try { const p = act.playEffect(act.type || 'dual-rumble', { startDelay: 0, ...spec }); p?.catch?.(() => {}); return true; } catch { return false; }
}

// DEC-042 (in a run): a controller moves through the open dialog's buttons. Given the dialog's focusable elements and the
// focused one, the element a direction moves to (wrapping), or null.
export function focusStep(list, active, dir) {
  if (!list.length) return null;
  const i = list.indexOf(active);
  if (i < 0) return list[0];
  const d = dir === 'up' || dir === 'left' ? -1 : 1;
  return list[(i + d + list.length) % list.length];
}
