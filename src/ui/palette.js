// Colour tokens and pattern overlays (v1.70.2, DEC-061/062/064/065). Every colour that carries meaning in a run (health
// bars, foe class rings, damage numbers, the wave strip, selection and range rings) is read from here, in 2D and in 3D.
//
// The Colorblind setting picks a palette: 'off' (the classic look), 'deuteranopia', 'protanopia' or 'tritanopia'. The three
// colourblind palettes are built from the Okabe-Ito set (lightened where a token must stand out on the darkest ground), and
// they never rely on colour alone: a health bar's middle and low bands carry a pattern, each foe class has its own ring
// shape, each status (slow, poison, burn, shred) its own pattern, and each damage type its own glyph on the number.
//
// Patterns are tiny tiles turned into CanvasPatterns once per canvas and colour, then reused every frame (no per-frame
// allocation on phones). The tables are plain data so tests can check contrast and that no two classes share a pattern.
import { INK } from '../game/draw-util.js';

export const CB_MODES = ['off', 'deuteranopia', 'protanopia', 'tritanopia'];
// A save from before 1.70.2 stored true/false: true meant the blue/orange palette, i.e. deuteranopia.
export function cbMode(v) { if (v === true) return 'deuteranopia'; return CB_MODES.includes(v) ? v : 'off'; }

// Okabe-Ito (Wong 2011): orange, sky blue, bluish green, yellow, blue, vermillion, reddish purple.
export const OKABE_ITO = { orange: '#E69F00', sky: '#56B4E9', green: '#009E73', yellow: '#F0E442', blue: '#0072B2', vermillion: '#D55E00', purple: '#CC79A7' };

const base = {
  hpHigh: '#7fb24a', hpMid: '#f2b33d', hpLow: '#d9473b', boss: '#d9473b', champion: '#ffd666', track: '#5a2a2a',
  select: '#f2b33d', ok: '#ffffff', bad: '#d9473b', mark: '#ff8a5c',
  threat: { boss: '#e0584c', air: '#6fb2ff', armour: '#d7b25a', ground: '#ffffff' },
  dmg: { physical: '#ffdcd6', magic: '#e6d0ff', fire: '#ffc08a', poison: '#c9f29a', crit: '#ffd25e', hero: '#ffffff' },
  status: { slow: 'rgba(127,211,242,0.35)', poison: 'rgba(130,210,70,0.38)', burn: 'rgba(255,140,60,0.32)', shred: 'rgba(200,200,210,0.3)' },
};
// Red–green colour blindness (deuteranopia and protanopia): blue, yellow and orange, told apart by lightness and pattern.
const redGreen = {
  hpHigh: OKABE_ITO.sky, hpMid: OKABE_ITO.yellow, hpLow: OKABE_ITO.orange, boss: OKABE_ITO.orange, champion: '#fff2a8', track: '#2a2340',
  select: OKABE_ITO.yellow, ok: '#ffffff', bad: OKABE_ITO.orange, mark: '#f5a3d0',
  threat: { boss: OKABE_ITO.orange, air: '#7cc7f0', armour: OKABE_ITO.yellow, ground: '#ffffff' },   // flyers: a lighter sky blue, for the Shadowfen roads
  dmg: { physical: '#ffffff', magic: '#9fd4f5', fire: '#ffc766', poison: '#f6ee8a', crit: OKABE_ITO.yellow, hero: '#ffffff' },
  status: { slow: 'rgba(86,180,233,0.45)', poison: 'rgba(240,228,66,0.42)', burn: 'rgba(230,159,0,0.42)', shred: 'rgba(255,255,255,0.32)' },
};
export const PALETTES = {
  off: { id: 'off', cb: false, ...base },
  deuteranopia: { id: 'deuteranopia', cb: true, ...redGreen },
  protanopia: { id: 'protanopia', cb: true, ...redGreen, hpLow: '#f0a830', boss: '#f0a830', bad: '#f0a830', threat: { ...redGreen.threat, boss: '#f0a830' } },   // protans see long-wave red darker: a lighter orange
  // Blue–yellow colour blindness: cyan, pink and red, which stay apart for tritans.
  tritanopia: {
    id: 'tritanopia', cb: true, ...redGreen,
    hpHigh: '#4fd1d9', hpMid: '#f5a3d0', hpLow: '#ff6a4d', boss: '#ff6a4d', champion: '#ffffff', select: '#ffffff', bad: '#ff9a80', mark: '#ffd0c4',
    threat: { boss: '#ff9a80', air: '#4fd1d9', armour: '#f5a3d0', ground: '#ffffff' },
    dmg: { physical: '#ffffff', magic: '#a8eef2', fire: '#ffb3a0', poison: '#f8c8e2', crit: '#ff9a80', hero: '#ffffff' },
    status: { slow: 'rgba(79,209,217,0.42)', poison: 'rgba(245,163,208,0.42)', burn: 'rgba(255,106,77,0.4)', shred: 'rgba(255,255,255,0.32)' },
  },
};
export const paletteFor = (mode) => PALETTES[cbMode(mode)];
// The dark outline drawn under every token that sits on the field (so it reads on snow as well as on the fen).
export const HALO = '#000000';   // black: the only halo dark enough for the mid-tone roads of the Ashlands and the Shadowfen

// ---------- patterns and shapes ----------
// Threat classes: the wave strip and the ring at a foe's feet. Each has its own ring shape and its own pattern.
export const THREAT_STYLE = {
  boss: { ring: 'ticks', pattern: 'cross', word: 'boss' },
  air: { ring: 'dashed', pattern: 'dots', word: 'flyers' },
  armour: { ring: 'double', pattern: 'hlines', word: 'armoured' },
  ground: { ring: 'none', pattern: 'none', word: 'ground foes' },
};
export function threatClass(e) {
  if (!e) return 'ground';
  if (e.boss) return 'boss';
  if (e.air) return 'air';
  if (e.def?.armored || e.armored || (e.armor || 0) >= 30) return 'armour';
  return 'ground';
}
// Damage types: a pattern for the status it leaves and a glyph on its floating number (physical needs none: it is the plain one).
export const DMG_STYLE = {
  physical: { pattern: 'diag', glyph: '' },
  magic: { pattern: 'dots', glyph: '✦' },
  fire: { pattern: 'cross', glyph: '▲' },
  poison: { pattern: 'checker', glyph: '●' },
};
export const dmgKind = (type) => (type === 'magic' || type === 'storm' ? 'magic' : type === 'fire' ? 'fire' : type === 'poison' ? 'poison' : 'physical');
// Status overlays on a foe take the pattern of the damage type behind them.
export const STATUS_STYLE = { slow: 'magic', poison: 'poison', burn: 'fire', shred: 'physical' };
// Health bar bands: high is plain, middle is dotted, low is striped (so the band reads without its colour).
export const BAR_STYLE = { high: 'none', mid: 'dots', low: 'diag' };
export const hpBand = (f) => (f > 0.5 ? 'high' : f > 0.25 ? 'mid' : 'low');

// Tile drawers for each pattern id, on an 8×8 tile.
export const PATTERN_TILES = {
  diag: (c) => { c.lineWidth = 1.6; c.beginPath(); c.moveTo(-2, 10); c.lineTo(10, -2); c.moveTo(-2, 2); c.lineTo(2, -2); c.moveTo(6, 10); c.lineTo(10, 6); c.stroke(); },
  dots: (c) => { c.beginPath(); c.arc(2, 2, 1.3, 0, Math.PI * 2); c.arc(6, 6, 1.3, 0, Math.PI * 2); c.fill(); },
  cross: (c) => { c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, 0); c.lineTo(8, 8); c.moveTo(8, 0); c.lineTo(0, 8); c.stroke(); },
  hlines: (c) => { c.fillRect(0, 1, 8, 1.6); c.fillRect(0, 5, 8, 1.6); },
  checker: (c) => { c.fillRect(0, 0, 4, 4); c.fillRect(4, 4, 4, 4); },
};

const TILE = 8;
const caches = new WeakMap();   // canvas context → Map(id|colour → CanvasPattern)
let tileMaker = () => {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(TILE, TILE);
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = TILE; c.height = TILE; return c; }
  return null;
};
export function setTileMaker(fn) { tileMaker = fn; }   // tests
// The cached CanvasPattern for a pattern id in a colour on this context (made the first time, then reused). null: no pattern.
export function patternFor(ctx, id, color) {
  if (!ctx || !PATTERN_TILES[id]) return null;
  let m = caches.get(ctx);
  if (!m) { m = new Map(); caches.set(ctx, m); }
  const key = id + '|' + color;
  if (m.has(key)) return m.get(key);
  let pat = null;
  const tile = tileMaker();
  if (tile && typeof ctx.createPattern === 'function') {
    const c = tile.getContext('2d');
    c.fillStyle = color; c.strokeStyle = color;
    PATTERN_TILES[id](c);
    pat = ctx.createPattern(tile, 'repeat');
  }
  m.set(key, pat);
  return pat;
}

// The ring at a foe's feet for its class (colourblind palettes only): a dashed ring for flyers, a double ring for armour,
// a ring with four ticks for bosses. Drawn over a dark halo. (ctx at the foe's feet; r in pixels.)
export function drawClassRing(ctx, cls, r, pal, lw) {
  const st = THREAT_STYLE[cls];
  if (!st || st.ring === 'none') return;
  const col = pal.threat[cls];
  const ring = (rr, w, c) => { ctx.lineWidth = w; ctx.strokeStyle = c; ctx.beginPath(); ctx.ellipse(0, 0, rr, rr * 0.42, 0, 0, Math.PI * 2); ctx.stroke(); };
  ctx.save();
  if (st.ring === 'dashed') ctx.setLineDash([lw * 2.2, lw * 1.6]);
  ring(r, lw * 2.2, HALO); ring(r, lw, col);
  if (st.ring === 'double') { ring(r * 0.74, lw * 2.2, HALO); ring(r * 0.74, lw, col); }
  ctx.setLineDash([]);
  if (st.ring === 'ticks') {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.lineWidth = lw * 2.4; ctx.strokeStyle = HALO; ctx.beginPath(); ctx.moveTo(dx * r * 0.8, dy * r * 0.34); ctx.lineTo(dx * r * 1.25, dy * r * 0.52); ctx.stroke();
      ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------- contrast (WCAG 2) ----------
export function luminance(hex) {
  const n = parseInt(String(hex).replace('#', '').slice(0, 6), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
export function contrast(a, b) { const la = luminance(a), lb = luminance(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); }
// A token on the field reads if it contrasts 3:1 with the ground, or if it contrasts 3:1 with its dark halo and the halo does with the ground.
export function readsOn(token, ground, halo = HALO) { return contrast(token, ground) >= 3 || (contrast(token, halo) >= 3 && contrast(halo, ground) >= 3); }
// The opaque tokens of a palette drawn straight on the field (rings, marks, damage numbers), always over a HALO outline.
// Translucent status tints carry patterns instead, and the health bars sit on their own dark track (barTokens).
export function fieldTokens(pal) {
  return { select: pal.select, ok: pal.ok, bad: pal.bad, mark: pal.mark,
    ...Object.fromEntries(Object.entries(pal.threat).map(([k, v]) => ['threat.' + k, v])), ...Object.fromEntries(Object.entries(pal.dmg).map(([k, v]) => ['dmg.' + k, v])) };
}
export const barTokens = (pal) => ({ hpHigh: pal.hpHigh, hpMid: pal.hpMid, hpLow: pal.hpLow, boss: pal.boss, champion: pal.champion });
