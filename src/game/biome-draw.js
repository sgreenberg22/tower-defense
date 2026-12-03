// December biomes, 2D drawing (v1.70.6, B07): the flood layer and its one-wave warning, Sky Islands' gust warning, the silent
// tower's water ring and the Foundry's plating. Everything here is drawn from the renderer's own palette (`r.pal`), the cached
// patterns (`patternFor`), a cached layer for anything that does not change from frame to frame, and an animated edge that
// holds still under Reduced motion. Colour never carries it alone: flooded ground is hatched with wavy lines, a closed road is
// cross-hatched and marked ✕, the coming flood is hatched on the diagonal and dashed, and plating is an eight-sided ring.
import { patternFor, HALO } from '../ui/palette.js';
import { TAU, roundRect } from './draw-util.js';

const hasPath2D = typeof Path2D === 'function';
const newCanvas = (w, h) => {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  return null;
};

// Edge segments (in tiles) of a set of tile keys: only the sides that face a tile outside the set, so a run of tiles gets one outline.
export function edgeSegments(keys, cols) {
  const set = new Set(keys), out = [];
  for (const k of set) {
    const x = k % cols, y = Math.floor(k / cols);
    if (!set.has(k - cols)) out.push([x, y, x + 1, y]);
    if (!set.has(k + cols)) out.push([x, y + 1, x + 1, y + 1]);
    if (x === 0 || !set.has(k - 1)) out.push([x, y, x, y + 1]);
    if (x === cols - 1 || !set.has(k + 1)) out.push([x + 1, y, x + 1, y + 1]);
  }
  return out;
}

// The tiles a flood state touches: the basin's road tiles plus the tiles of the plots that belong to it.
function basinTiles(map, idxs) {
  const keys = new Set();
  for (const i of idxs) { const b = map.basins[i]; for (const k of b.tiles) keys.add(k); for (const k of b.plots || []) keys.add(k); }
  return keys;
}
const alpha = (rgba, a) => rgba.replace(/[\d.]+\)$/, a + ')');

// ---- the flood layer ----
// Built once per (field, tile size, flood state, palette) onto its own canvas; each frame is one drawImage plus the animated edge.
function buildFloodLayer(r, game, st) {
  const m = game.map, ts = r.ts, dpr = r.dpr || 1, cols = m.cols;
  const W = Math.round(cols * ts * dpr), H = Math.round(m.rows * ts * dpr);
  const cv = newCanvas(Math.max(1, W), Math.max(1, H));
  if (!cv) return null;
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const pal = r.pal, hc = !!r.highContrast;
  const wavy = patternFor(g, 'hlines', hc ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.6)');
  const cross = patternFor(g, 'cross', 'rgba(20,28,40,0.75)');
  const diag = patternFor(g, 'diag', hc ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.7)');
  const tile = (k, inset = 0.04) => roundRect(g, (k % cols) * ts + ts * inset, Math.floor(k / cols) * ts + ts * inset, ts * (1 - 2 * inset), ts * (1 - 2 * inset), ts * 0.2);
  const water = alpha(pal.status.slow, hc ? 0.78 : 0.62);
  const marks = [];   // glyph anchors
  for (const i of st.flooded) {
    const b = m.basins[i], closed = b.kind === 'road';
    for (const k of b.tiles) { tile(k); g.fillStyle = water; g.fill(); if (wavy) { g.fillStyle = wavy; g.fill(); } if (closed && cross) { g.fillStyle = cross; g.fill(); } }
    // a drowned plot: a ring of water round the foundation
    for (const k of b.plots || []) {
      const cx = ((k % cols) + 0.5) * ts, cy = (Math.floor(k / cols) + 0.58) * ts;
      g.fillStyle = water; g.beginPath(); g.ellipse(cx, cy, ts * 0.5, ts * 0.34, 0, 0, TAU); g.fill();
      if (wavy) { g.fillStyle = wavy; g.fill(); }
      g.strokeStyle = pal.ok; g.globalAlpha = 0.9; g.lineWidth = Math.max(1.5, ts * 0.03);
      g.beginPath(); g.ellipse(cx, cy, ts * 0.46, ts * 0.3, 0, 0, TAU); g.stroke(); g.globalAlpha = 1;
    }
    const mid = b.tiles[Math.floor(b.tiles.length / 2)];
    marks.push({ x: ((mid % cols) + 0.5) * ts, y: (Math.floor(mid / cols) + 0.5) * ts, g: closed ? '✕' : '≈' });
  }
  // the coming flood: hatched on the diagonal, drawn only on the wave before it arrives
  if (st.warn && st.next.length) {
    for (const i of st.next.filter((j) => !st.flooded.includes(j))) {
      const b = m.basins[i];
      for (const k of [...b.tiles, ...(b.plots || [])]) { tile(k, 0.1); g.fillStyle = 'rgba(255,255,255,0.1)'; g.fill(); if (diag) { g.fillStyle = diag; g.globalAlpha = 0.7; g.fill(); g.globalAlpha = 1; } }
      const mid = b.tiles[Math.floor(b.tiles.length / 2)];
      marks.push({ x: ((mid % cols) + 0.5) * ts, y: (Math.floor(mid / cols) + 0.5) * ts, g: '!', warn: true });
    }
  }
  // glyphs at the middle of each basin, over a dark halo
  g.font = `900 ${Math.max(12, ts * 0.46)}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const mk of marks) {
    g.lineWidth = Math.max(3, ts * 0.08); g.strokeStyle = HALO; g.lineJoin = 'round';
    g.strokeText(mk.g, mk.x, mk.y); g.fillStyle = mk.warn ? pal.mark : pal.ok; g.fillText(mk.g, mk.x, mk.y);
  }
  g.textBaseline = 'alphabetic';
  // edges, as paths for the per-frame dash
  const path = (keys) => {
    if (!hasPath2D || !keys.size) return null;
    const p = new Path2D();
    for (const [x0, y0, x1, y1] of edgeSegments(keys, cols)) { p.moveTo(x0 * ts, y0 * ts); p.lineTo(x1 * ts, y1 * ts); }
    return p;
  };
  const nextOnly = st.warn ? st.next.filter((j) => !st.flooded.includes(j)) : [];
  return { canvas: cv, edge: path(basinTiles(m, st.flooded)), warnEdge: nextOnly.length ? path(basinTiles(m, nextOnly)) : null };
}

export function drawFloodLayer(r, game) {
  if (game.decBiome !== 'sunken') return;
  const st = game.flood();
  if (!st.flooded.length && !(st.warn && st.next.length)) return;
  const ctx = r.ctx, ts = r.ts, m = game.map;
  const key = [m.id, m.transposed ? 'p' : 'l', ts, r.dpr, st.ids.join(','), st.warn ? st.next.join(',') : '-', r.pal.id, r.highContrast ? 1 : 0].join('|');
  if (!r._flood || r._flood.key !== key) r._flood = { key, layer: buildFloodLayer(r, game, st) };
  const L = r._flood.layer;
  if (!L) return;
  ctx.drawImage(L.canvas, 0, 0, m.cols * ts, m.rows * ts);
  // the animated edge (a still dashed edge under Reduced motion)
  const t = r.reduced ? 0 : r.time;
  ctx.save(); ctx.lineCap = 'butt';
  if (L.edge) {
    ctx.setLineDash([ts * 0.2, ts * 0.12]);
    ctx.lineWidth = Math.max(3, ts * 0.085); ctx.strokeStyle = HALO; ctx.globalAlpha = 0.55; ctx.lineDashOffset = -t * ts * 0.6; ctx.stroke(L.edge);
    ctx.lineWidth = Math.max(1.5, ts * 0.04); ctx.strokeStyle = r.pal.ok; ctx.globalAlpha = 1; ctx.stroke(L.edge);
  }
  if (L.warnEdge) {
    ctx.setLineDash([ts * 0.32, ts * 0.16]);
    ctx.lineWidth = Math.max(3, ts * 0.085); ctx.strokeStyle = HALO; ctx.globalAlpha = 0.55; ctx.lineDashOffset = t * ts * 0.7; ctx.stroke(L.warnEdge);
    ctx.lineWidth = Math.max(1.5, ts * 0.045); ctx.strokeStyle = r.pal.mark; ctx.globalAlpha = 1; ctx.stroke(L.warnEdge);
  }
  ctx.restore();
}

// ---- Sky Islands: the gust warning ----
// Wind streaks sweep toward where the flyers came from for the SKY.gustWarn seconds before a gust (still arrows under Reduced motion).
export function drawGustWarn(r, game) {
  if (game.decBiome !== 'sky' || game.phase !== 'wave') return;
  const S = game.sky;
  if (!(S.warned || S.flash > 0)) return;
  const ctx = r.ctx, ts = r.ts, m = game.map;
  const sp = m.spawns[0], c = m.castle;
  let dx = sp.x - c.x; const dy0 = sp.y - c.y, L = Math.hypot(dx, dy0) || 1; dx /= L;
  const dir = dx < 0 ? -1 : 1;   // the way the wind blows: toward the spawn side
  const W = m.cols * ts, H = m.rows * ts, t = r.reduced ? 0 : r.time;
  const a = S.flash > 0 ? Math.min(1, S.flash / 0.5) : 0.75;
  ctx.save(); ctx.lineCap = 'round';
  const n = 7, len = ts * 1.1;
  for (let i = 0; i < n; i++) {
    const row = (i + 0.5) / n, k = r.reduced ? (i * 0.37) % 1 : (t * 0.55 + i * 0.37) % 1;
    const x0 = dir < 0 ? W * (1 - k) : W * k;
    const y0 = H * row + (r.reduced ? 0 : Math.sin(t * 2 + i) * ts * 0.12);
    const x1 = x0 + dir * len;
    ctx.strokeStyle = HALO; ctx.globalAlpha = 0.35 * a; ctx.lineWidth = Math.max(3, ts * 0.09);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.stroke();
    ctx.strokeStyle = r.pal.ok; ctx.globalAlpha = 0.8 * a; ctx.lineWidth = Math.max(1.5, ts * 0.04); ctx.setLineDash([ts * 0.3, ts * 0.12]);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(x1, y0); ctx.lineTo(x1 - dir * ts * 0.16, y0 - ts * 0.1); ctx.moveTo(x1, y0); ctx.lineTo(x1 - dir * ts * 0.16, y0 + ts * 0.1); ctx.stroke();
  }
  ctx.restore();
}

// ---- a silent (drowned) tower, in the tower's local space ----
export function drawSilentTower(ctx, ts, pal, time, reduced) {
  const bob = reduced ? 0 : Math.sin(time * 2.4) * ts * 0.012;
  ctx.save();
  ctx.fillStyle = 'rgba(20,40,60,0.38)'; ctx.beginPath(); ctx.arc(0, -ts * 0.3, ts * 0.46, 0, TAU); ctx.fill();
  ctx.strokeStyle = HALO; ctx.lineWidth = Math.max(3, ts * 0.075); ctx.beginPath(); ctx.ellipse(0, ts * 0.14 + bob, ts * 0.5, ts * 0.24, 0, 0, TAU); ctx.stroke();
  ctx.strokeStyle = pal.ok; ctx.lineWidth = Math.max(1.5, ts * 0.04); ctx.setLineDash([ts * 0.12, ts * 0.08]); ctx.beginPath(); ctx.ellipse(0, ts * 0.14 + bob, ts * 0.5, ts * 0.24, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  ctx.font = `900 ${Math.max(11, ts * 0.34)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, ts * 0.07); ctx.strokeStyle = HALO; ctx.lineJoin = 'round'; ctx.strokeText('≈', 0, -ts * 0.38);
  ctx.fillStyle = pal.ok; ctx.fillText('≈', 0, -ts * 0.38); ctx.textBaseline = 'alphabetic';
  ctx.restore();
}

// ---- the Foundry's plating ----
// An eight-sided ring round the foe (a circle is the bubble shield, an octagon is forged plate) and a short riveted bar.
export function drawPlatingRing(ctx, s, pal, frac) {
  ctx.save();
  const R = s * 1.12, cy = -s * 0.3;
  const path = () => { ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + TAU / 16, x = Math.cos(a) * R, y = cy + Math.sin(a) * R; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.closePath(); };
  ctx.strokeStyle = HALO; ctx.lineWidth = Math.max(3, s * 0.2); ctx.globalAlpha = 0.5; path(); ctx.stroke();
  ctx.globalAlpha = 0.55 + 0.4 * Math.min(1, frac); ctx.strokeStyle = pal.select; ctx.lineWidth = Math.max(1.5, s * 0.1); path(); ctx.stroke();
  ctx.restore();
}
export function drawPlatingBar(ctx, ts, pal, x, y, w, frac) {
  const h = Math.max(3, ts * 0.045), f = Math.max(0, Math.min(1, frac));
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = pal.select; ctx.fillRect(x, y, w * f, h);
  const pat = patternFor(ctx, 'checker', 'rgba(0,0,0,0.45)');
  if (pat) { ctx.fillStyle = pat; ctx.fillRect(x, y, w * f, h); }
}
