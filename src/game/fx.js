// Visual effects: particles, floating text, rings, zaps, screen shake. Pure presentation.
import { PALETTES } from '../ui/palette.js';

// Photosensitivity guard (v1.70.2, DEC-082; WCAG 2.3.1): no more than three big flashes in any one second. A flash at least
// FLASH.bigRadius tiles across, the red edge pulse when the horde breaks through and a 3D lightning flare all count; the
// fourth in a second is simply skipped (the sound and the rest of the effect still play).
export const FLASH = { maxPerSec: 3, window: 1, bigRadius: 3 };
export class FlashGuard {
  constructor(max = FLASH.maxPerSec, win = FLASH.window) { this.max = max; this.win = win; this.times = []; }
  // true if a flash may start at `now` (seconds), and then it is counted
  allow(now) {
    const t = this.times;
    while (t.length && now - t[0] >= this.win) t.shift();
    if (t.length >= this.max) return false;
    t.push(now); return true;
  }
}

// ---------- impact particles (v1.70.4, B10 · DEC-265/267/279/280/283) ----------
// Each damage type throws its own small particles where a shot lands: physical sparks (streaks), fire embers (rising
// dots), magic motes (diamonds), frost shards (triangles) and poison drops (falling beads). The shape says the type as
// well as the colour does, and the colour comes from the colourblind palette (renderer.pal.dmg), so the palettes hold.
// They are small and short-lived (a fifth to half a second, at most 0.07 tiles across) so they never hide a foe.
//
// Budgets: the live impact particles are capped per Graphics step (Light 60, DEC-283), and on Light they share the
// 1.70.2 particle cap of 140 with every other 2D particle, so Light never draws more than it did before. Everything is
// pooled: dead particles go to a free list and are reused, the live lists are compacted in place, nothing is allocated
// in a steady frame (DEC-267).
export const IMPACT_CAP = { low: 60, med: 140, high: 180 };
export const PART_CAP = { low: 140, med: 420, high: 420 };
export const SCORCH_CAP = 40;   // ground scorch marks (DEC-280): the oldest gives way, and a new wave clears them
export const IMPACT_KINDS = ['physical', 'fire', 'magic', 'frost', 'poison'];
// per kind: shape, count, speed, life, size, gravity, drag, lift, and which palette token tints it (the second colour is a hot core)
export const IMPACT_STYLE = {
  physical: { shape: 'spark', n: 4, speed: 3.4, life: 0.24, size: 0.05, g: 6, drag: 2.5, lift: 1, tok: 'physical', core: '#fff3c0' },
  fire: { shape: 'ember', n: 4, speed: 1.4, life: 0.45, size: 0.06, g: -2.4, drag: 2, lift: 0.4, tok: 'fire', core: '#ffb347' },
  magic: { shape: 'mote', n: 4, speed: 1.3, life: 0.4, size: 0.065, g: -0.8, drag: 2.2, lift: 0.2, tok: 'magic', core: '#ffffff' },
  frost: { shape: 'shard', n: 4, speed: 2.4, life: 0.34, size: 0.07, g: 5, drag: 1.8, lift: 1.2, tok: 'magic', core: '#e8f9ff' },
  poison: { shape: 'drop', n: 3, speed: 1.2, life: 0.36, size: 0.055, g: 4.5, drag: 1.5, lift: 1, tok: 'poison', core: '#e8ffc0' },
};
// Which kind of impact a landed shot makes: its damage type, read the way the damage numbers read it (palette.dmgKind),
// with frost for the Frost tower's cold and poison for venom.
export function impactKind({ type, tower, poison } = {}) {
  if (tower === 'frost') return 'frost';
  if (poison || tower === 'venom') return 'poison';
  if (type === 'fire') return 'fire';
  if (type === 'magic' || type === 'storm') return 'magic';
  if (type === 'poison') return 'poison';
  return 'physical';
}
// The muzzle flash towers (DEC-279): the guns that fire with powder.
export const MUZZLE = { gatling: { r: 0.16, life: 0.1, reach: 0.36 }, cannon: { r: 0.24, life: 0.14, reach: 0.34 }, artillery: { r: 0.28, life: 0.16, reach: 0.3 } };

// Keeps the live items first in `list` and moves the dead ones to `free`, in place (no new arrays). Order is kept.
function compact(list, free, alive) {
  let w = 0;
  for (let i = 0; i < list.length; i++) { const o = list[i]; if (alive(o)) list[w++] = o; else free.push(o); }
  list.length = w;
}
const partAlive = (p) => p.t < p.life;

export class FX {
  constructor() {
    this.parts = [];
    this.texts = [];
    this.rings = [];
    this.zaps = [];
    this.flashes = [];
    this.imps = [];                 // impact particles (pooled, DEC-265)
    this.muzzles = [];              // muzzle flashes (DEC-279)
    this.scorches = [];             // scorch marks on the ground (DEC-280), a ring of at most SCORCH_CAP
    this.free = { parts: [], texts: [], rings: [], imps: [], muzzles: [] };
    this.shakeT = 0; this.shakeMag = 0;
    this.cap = 420;
    this.impCap = IMPACT_CAP.high;
    this.impacts = true;            // the Impact effects setting (DEC-284), resolved for this Graphics step
    this.decals = true;             // scorch marks: not on Light
    this.quality = 'high';
    this.reduced = false;
    this.shakeOn = true;
    this.pal = null;                // the colourblind palette (renderer.pal); null: the classic colours
    this.rand = Math.random;        // presentation randomness only: never the simulation's Rng (tests pass a seeded one)
    this.clock = 0;                 // seconds of effects time, for the flash guard
    this.flashGuard = new FlashGuard();
    this.stats = { made: 0, reused: 0 };   // pool counters, for tests and the frame probe
  }
  // Graphics step and the Impact effects setting ('auto' | 'on' | 'off'). Auto: on at Balanced and Full, off on Light.
  setQuality(q, impacts = 'auto') {
    this.quality = q === 'low' || q === 'med' ? q : 'high';
    this.cap = PART_CAP[this.quality];
    this.impCap = IMPACT_CAP[this.quality];
    this.impacts = impacts === 'on' || (impacts !== 'off' && this.quality !== 'low');
    this.decals = this.quality !== 'low';
  }
  // Every 2D particle alive now (the Light budget counts them together).
  get live() { return this.parts.length + this.imps.length; }

  burst(x, y, n, opt = {}) {
    if (this.reduced) n = Math.ceil(n / 2);
    const rnd = this.rand, cols = opt.color;
    for (let i = 0; i < n && this.parts.length + (this.quality === 'low' ? this.imps.length : 0) < this.cap; i++) {
      const a = (opt.angle ?? rnd() * Math.PI * 2) + (opt.spread ? (rnd() - 0.5) * opt.spread : 0);
      const sp = (opt.speed || 2) * (0.4 + rnd() * 0.8);
      const p = this.free.parts.pop() || this.made();
      p.x = x; p.y = y; p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp - (opt.lift || 0); p.g = opt.gravity ?? 4;
      p.life = (opt.life || 0.6) * (0.6 + rnd() * 0.6); p.t = 0; p.size = (opt.size || 0.08) * (0.6 + rnd() * 0.8);
      p.color = Array.isArray(cols) ? cols[Math.floor(rnd() * cols.length)] : cols || '#fff';
      p.shape = opt.shape || 'circle'; p.spin = rnd() * 6; p.drag = opt.drag ?? 1.5; p.a = opt.alpha ?? 1;
      this.parts.push(p);
    }
  }
  made() { this.stats.made++; return { x: 0, y: 0, vx: 0, vy: 0, g: 0, life: 0, t: 0, size: 0, color: '', shape: '', spin: 0, drag: 0, a: 1 }; }

  // Impact particles of one damage kind at (x, y). power > 1 for crits and heavy shot (more and faster, never larger).
  impact(x, y, kind = 'physical', power = 1) {
    if (!this.impacts) return 0;
    const st = IMPACT_STYLE[kind] || IMPACT_STYLE.physical, rnd = this.rand;
    let n = Math.min(8, Math.round(st.n * Math.min(2, power)));
    if (this.reduced) n = Math.max(1, Math.round(n / 3));   // Reduced motion: a third of them, and slower
    const sp0 = st.speed * (this.reduced ? 0.4 : 1) * Math.min(1.4, 0.8 + power * 0.2);
    const tint = (this.pal || DEFAULT_PAL).dmg[st.tok] || '#ffffff';
    let made = 0;
    for (let i = 0; i < n; i++) {
      if (this.imps.length >= this.impCap) break;
      if (this.quality === 'low' && this.live >= this.cap) break;   // Light: never more than the 1.70.2 total
      const a = rnd() * Math.PI * 2, sp = sp0 * (0.5 + rnd() * 0.7);
      let p = this.free.imps.pop();
      if (p) this.stats.reused++; else { this.stats.made++; p = { x: 0, y: 0, vx: 0, vy: 0, g: 0, life: 0, t: 0, size: 0, color: '', shape: '', drag: 0, spin: 0 }; }
      p.x = x + (rnd() - 0.5) * 0.12; p.y = y + (rnd() - 0.5) * 0.12;
      p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp * 0.7 - st.lift; p.g = st.g; p.drag = st.drag;
      p.life = st.life * (0.7 + rnd() * 0.5); p.t = 0; p.size = st.size * (0.75 + rnd() * 0.5);
      p.color = i % 2 ? st.core : tint; p.shape = st.shape; p.spin = rnd() * 6;
      this.imps.push(p); made++;
    }
    return made;
  }
  // A muzzle flash at a gun's mouth, pointing along `ang` (DEC-279). Small (never a big flash), and none with Reduced motion.
  muzzle(x, y, ang, type) {
    const m = MUZZLE[type];
    if (!m || this.reduced || !this.impacts || this.muzzles.length >= 24) return false;
    const f = this.free.muzzles.pop() || { x: 0, y: 0, ang: 0, r: 0, t: 0, life: 0 };
    f.x = x + Math.cos(ang) * m.reach; f.y = y + Math.sin(ang) * m.reach; f.ang = ang; f.r = m.r; f.t = 0; f.life = m.life;
    this.muzzles.push(f); return true;
  }
  // A scorch mark where a shell burst (DEC-280). Kept until the next wave; the oldest gives way past SCORCH_CAP.
  scorch(x, y, r = 0.6) {
    if (!this.decals) return;
    let s;
    if (this.scorches.length >= SCORCH_CAP) s = this.scorches.shift(); else s = { x: 0, y: 0, r: 0, rot: 0, t: 0 };
    s.x = x; s.y = y; s.r = Math.min(1.4, Math.max(0.3, r * 0.75)); s.rot = this.rand() * 6.28; s.t = 0;
    this.scorches.push(s);
  }
  clearScorch() { this.scorches.length = 0; }

  text(x, y, str, opt = {}) {
    const texts = this.texts;
    if (texts.length > 60) this.free.texts.push(texts.shift());
    // Keep floating numbers readable when several land on the same spot at once (a boss under fire, a crowded
    // gate): a new one takes the first free line above the ones already there, and when a spot is full the
    // oldest of them gives way. Width is judged from the text, so long lines keep clear of each other too.
    const size = opt.size || 0.32, half = textHalf(str) * size;
    let k = 0, hit = this.clashAt(x, y, size, half);
    while (hit && k < 4) { k++; hit = this.clashAt(x, y - size * 1.05 * k, size, half); }
    if (hit) {   // four lines deep: the ones on the bottom line give way, and the new one starts over there
      let w = 0;
      for (let i = 0; i < texts.length; i++) { const t = texts[i]; if (this.clashes(t, x, y, size, half)) this.free.texts.push(t); else texts[w++] = t; }
      texts.length = w; k = 0;
    }
    y -= size * 1.05 * k;
    const t = this.free.texts.pop() || { x: 0, y: 0, str: '', color: '', size: 0, t: 0, life: 0, vy: 0, bold: false, half: 0 };
    t.x = x; t.y = y; t.str = str; t.color = opt.color || '#fff'; t.size = size; t.t = 0; t.life = opt.life || 0.9; t.vy = opt.vy ?? -1.1; t.bold = !!opt.bold; t.half = textHalf(str);
    texts.push(t);
  }
  clashes(t, x, yy, size, half) { return Math.abs(t.y - yy) < Math.max(size, t.size) * 0.9 && Math.abs(t.x - x) < half + t.half * t.size; }
  clashAt(x, yy, size, half) { for (const t of this.texts) if (this.clashes(t, x, yy, size, half)) return true; return false; }
  ring(x, y, r, color, life = 0.4, width = 0.08) {
    const o = this.free.rings.pop() || { x: 0, y: 0, r: 0, color: '', life: 0, t: 0, width: 0 };
    o.x = x; o.y = y; o.r = r; o.color = color; o.life = life; o.t = 0; o.width = width;
    this.rings.push(o);
  }
  zap(points, color = '#8ef2ff') { this.zaps.push({ points, color, t: 0, life: 0.16, seed: this.rand() * 100 }); }
  flash(x, y, r, color, life = 0.12) {
    if (r >= FLASH.bigRadius && !this.flashGuard.allow(this.clock)) return;   // at most three big flashes a second (DEC-082)
    this.flashes.push({ x, y, r, color, t: 0, life: Math.max(life, 0.3) });   // never a quick blink: at least 0.3s of fade
  }
  shake(mag, t = 0.25) { if (!this.shakeOn || this.reduced) return; this.shakeMag = Math.max(this.shakeMag, Math.min(mag, 0.3) * 0.6); this.shakeT = Math.max(this.shakeT, t); }

  update(dt) {
    this.clock += dt;
    for (const p of this.parts) {
      p.t += dt; p.vy += p.g * dt; p.vx *= 1 - p.drag * dt; p.vy *= 1 - p.drag * dt * 0.5;
      p.x += p.vx * dt; p.y += p.vy * dt; p.spin += dt * 6;
    }
    compact(this.parts, this.free.parts, partAlive);
    for (const p of this.imps) {
      p.t += dt; p.vy += p.g * dt; const d = Math.max(0, 1 - p.drag * dt); p.vx *= d; p.vy *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.spin += dt * 9;
    }
    compact(this.imps, this.free.imps, partAlive);
    for (const m of this.muzzles) m.t += dt;
    compact(this.muzzles, this.free.muzzles, partAlive);
    for (const s of this.scorches) s.t += dt;
    for (const t of this.texts) { t.t += dt; t.y += t.vy * dt; t.vy *= 1 - 2 * dt; }
    compact(this.texts, this.free.texts, partAlive);
    for (const r of this.rings) r.t += dt;
    compact(this.rings, this.free.rings, partAlive);
    for (const z of this.zaps) z.t += dt;
    compact(this.zaps, [], partAlive);
    for (const f of this.flashes) f.t += dt;
    compact(this.flashes, [], partAlive);
    // free lists never grow past what the caps allow
    for (const k in this.free) if (this.free[k].length > 512) this.free[k].length = 512;
    if (this.shakeT > 0) { this.shakeT -= dt; if (this.shakeT <= 0) this.shakeMag = 0; }
  }

  shakeOffset() {
    if (this.shakeT <= 0) return ZERO2;
    const m = this.shakeMag * Math.min(1, this.shakeT * 4);
    return [(this.rand() - 0.5) * m, (this.rand() - 0.5) * m];
  }

  clear() {
    for (const k of ['parts', 'texts', 'rings', 'imps', 'muzzles']) { for (const o of this[k]) this.free[k].push(o); this[k].length = 0; }
    this.zaps.length = 0; this.flashes.length = 0; this.scorches.length = 0; this.shakeT = 0;
  }
}
const ZERO2 = Object.freeze([0, 0]);
const textHalf = (str) => Math.max(0.35, String(str).length * 0.3);
const DEFAULT_PAL = PALETTES.off;

// Kill effect presets (cosmetic).
export const KILL_FX = {
  poof: (fx, x, y, color) => fx.burst(x, y, 8, { color: ['#ffffff', '#e8e8ef', color], speed: 1.8, life: 0.45, size: 0.09, gravity: -0.5 }),
  confetti: (fx, x, y) => fx.burst(x, y, 14, { color: ['#f2b33d', '#3d7bd9', '#d9473b', '#7fb24a', '#c79bff'], speed: 3, life: 0.9, size: 0.07, shape: 'rect', gravity: 5, lift: 2 }),
  sparkle: (fx, x, y) => fx.burst(x, y, 10, { color: ['#fff6c2', '#f5c542', '#ffffff'], speed: 2.4, life: 0.7, size: 0.06, shape: 'star', gravity: -1 }),
  coins: (fx, x, y) => fx.burst(x, y, 12, { color: ['#f2b33d', '#ffe08a', '#c98a1b'], speed: 2.8, life: 0.9, size: 0.08, gravity: 7, lift: 3 }),
  embers: (fx, x, y) => fx.burst(x, y, 14, { color: ['#ffb347', '#e0532f', '#ffd25e'], speed: 2, life: 0.8, size: 0.07, gravity: -2.2 }),
  petals: (fx, x, y) => fx.burst(x, y, 14, { color: ['#ffc2d9', '#ff8fb8', '#ffffff'], speed: 1.8, life: 1.1, size: 0.08, shape: 'rect', gravity: 1.6, lift: 1 }),
  shatter: (fx, x, y) => fx.burst(x, y, 14, { color: ['#e8f9ff', '#9fdcf5', '#ffffff'], speed: 3, life: 0.6, size: 0.08, shape: 'square', gravity: 5, lift: 1 }),
  void: (fx, x, y) => fx.burst(x, y, 12, { color: ['#2b1b4a', '#7a4fd8', '#d8b8ff'], speed: 1.6, life: 0.8, size: 0.09, gravity: -1.2 }),
  spooky: (fx, x, y) => fx.burst(x, y, 14, { color: ['#2b1b3a', '#ff8a1f', '#6b3f9e', '#9dff6b'], speed: 2.4, life: 0.8, size: 0.08, shape: 'star', gravity: -0.8 }),
  leaves: (fx, x, y) => fx.burst(x, y, 14, { color: ['#e0782b', '#b8431f', '#f2b33d', '#8a5a2b'], speed: 2, life: 1.1, size: 0.08, shape: 'rect', gravity: 1.5, lift: 1.2 }),
  snow: (fx, x, y) => fx.burst(x, y, 14, { color: ['#ffffff', '#d7ecff', '#bfe0ff'], speed: 1.8, life: 1, size: 0.07, shape: 'star', gravity: 1 }),
  hearts: (fx, x, y) => fx.burst(x, y, 12, { color: ['#ff7aa8', '#ff3d7f', '#ffd1dc'], speed: 2.2, life: 0.9, size: 0.09, shape: 'star', gravity: -1.4 }),
  bloom: (fx, x, y) => fx.burst(x, y, 14, { color: ['#fff0a8', '#ffc2d9', '#9ce37d'], speed: 2, life: 0.9, size: 0.08, shape: 'rect', gravity: 1.2, lift: 1 }),
  fireworks: (fx, x, y) => fx.burst(x, y, 22, { color: ['#ff5e5e', '#ffd25e', '#5ecbff', '#7fe08a', '#c55eff'], speed: 4, life: 0.7, size: 0.07, shape: 'star', gravity: 2 }),
  lightning: (fx, x, y) => fx.burst(x, y, 12, { color: ['#ffffff', '#9fd8ff', '#ffe96b'], speed: 4.5, life: 0.35, size: 0.06, shape: 'square', gravity: 0 }),
  smoke: (fx, x, y) => fx.burst(x, y, 10, { color: ['#555', '#888', '#bbb'], speed: 1.2, life: 1, size: 0.14, gravity: -1.2 }),
  feathers: (fx, x, y) => fx.burst(x, y, 12, { color: ['#ffffff', '#e8dcc8', '#c98a4b'], speed: 1.6, life: 1.3, size: 0.1, shape: 'rect', gravity: 0.8, lift: 1.4, drag: 2.5 }),
  runes: (fx, x, y) => fx.burst(x, y, 12, { color: ['#9fe7ff', '#c79bff', '#ffffff'], speed: 1.4, life: 0.9, size: 0.09, shape: 'square', gravity: -1.6 }),
  spores: (fx, x, y) => fx.burst(x, y, 16, { color: ['#c8e07a', '#8fbf5a', '#f2f0c0'], speed: 1.2, life: 1.2, size: 0.07, gravity: -0.6, drag: 2 }),
  goldburst: (fx, x, y) => { fx.burst(x, y, 16, { color: ['#ffe08a', '#f2b33d', '#ffffff'], speed: 3.4, life: 0.7, size: 0.08, shape: 'star', gravity: 3, lift: 2 }); fx.ring(x, y, 0.6, 'rgba(255,214,102,0.9)', 0.35, 0.06); },
  crown: (fx, x, y) => { fx.burst(x, y, 16, { color: ['#ffd45a', '#fff1b0', '#b58cff'], speed: 3.2, life: 0.8, size: 0.085, shape: 'star', gravity: 1.5, lift: 2.4 }); fx.ring(x, y, 0.55, 'rgba(255,212,90,0.9)', 0.4, 0.06); },
  eclipse: (fx, x, y) => { fx.burst(x, y, 14, { color: ['#1c1830', '#ffd45a', '#ffffff'], speed: 2.8, life: 0.8, size: 0.09, shape: 'star', gravity: -0.6 }); fx.ring(x, y, 0.7, 'rgba(255,212,90,0.85)', 0.5, 0.07); fx.ring(x, y, 0.35, 'rgba(30,24,48,0.85)', 0.4, 0.1); },
  pixels: (fx, x, y, color) => fx.burst(x, y, 12, { color: [color, '#1e2433', '#ffffff'], speed: 2.6, life: 0.6, size: 0.09, shape: 'square', gravity: 6, lift: 1.5 }),
};
