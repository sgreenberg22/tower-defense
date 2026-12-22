// The painted board as the 3D view sees it: brush-dabbed turf, raised cobbles with kerb stones and worn verges, soft shade
// under everything that stands, and an edge that melts into the open country. Painted once per field.
// Also the matching tile that covers the land beyond the board, so there is no seam.
import { TAU, roundRect, shade } from './draw-util.js';
import { paintProps, paintSea, paintCamps, paintLandings } from './scenery.js';
import { T } from './maps.js';
import { rngOf } from './flora3d.js';

const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// Turf over a W × H area. `each` draws one mark and, when `tile` is set, repeats it across the edges so the result tiles.
function turf(g, W, H, ts, L, rnd, tile = false) {
  g.fillStyle = L.grass; g.fillRect(0, 0, W, H);
  const tiles = (W / ts) * (H / ts);
  const each = (x, y, r, fn) => {
    if (!tile) return fn(x, y);
    for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) if (x + ox > -r && x + ox < W + r && y + oy > -r && y + oy < H + r) fn(x + ox, y + oy);
  };
  const soft = (x, y, r, col, a) => each(x, y, r, (px, py) => {
    const gr = g.createRadialGradient(px, py, 0, px, py, r); gr.addColorStop(0, rgba(col, a)); gr.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr; g.fillRect(px - r, py - r, r * 2, r * 2);
  });
  // broad washes of light and shade
  for (let i = 0; i < tiles * 0.55; i++) {
    const pick = rnd(), col = pick < 0.42 ? L.grass2 : pick < 0.8 ? L.grass3 : L.dry;
    soft(rnd() * W, rnd() * H, ts * (0.6 + rnd() * 1.5), col, pick < 0.8 ? 0.75 : 0.42);
  }
  // brush dabs
  const tones = [L.grass, L.grass2, L.grass3, shade(L.grass, 0.1), shade(L.grass2, -0.1)];
  g.globalAlpha = 0.5;
  for (let i = 0; i < tiles * 26; i++) {
    const x = rnd() * W, y = rnd() * H, rx = ts * (0.035 + rnd() * 0.07), ry = rx * (0.35 + rnd() * 0.3), a = -0.5 + rnd(), col = tones[Math.floor(rnd() * tones.length)];
    each(x, y, rx, (px, py) => { g.fillStyle = col; g.beginPath(); g.ellipse(px, py, rx, ry, a, 0, TAU); g.fill(); });
  }
  g.globalAlpha = 1; g.lineCap = 'round';
  const kind = L.key;
  if (kind === 'dunes') {   // wind ripples
    g.lineWidth = ts * 0.035;
    for (let i = 0; i < tiles * 2.2; i++) {
      const x = rnd() * W, y = rnd() * H, w = ts * (0.25 + rnd() * 0.45);
      each(x, y, w, (px, py) => {
        g.strokeStyle = rgba(L.grass2, 0.8); g.beginPath(); g.moveTo(px - w / 2, py); g.quadraticCurveTo(px, py - ts * 0.09, px + w / 2, py + ts * 0.02); g.stroke();
        g.strokeStyle = rgba(L.grass3, 0.8); g.beginPath(); g.moveTo(px - w / 2, py - ts * 0.035); g.quadraticCurveTo(px, py - ts * 0.125, px + w / 2, py - ts * 0.015); g.stroke();
      });
    }
  } else if (kind === 'ash' || kind === 'foundry') {   // cracked earth, with embers in the cracks
    for (let i = 0; i < tiles * 0.7; i++) {
      let x = rnd() * W, y = rnd() * H, a = rnd() * TAU; const pts = [[x, y]];
      for (let k = 0; k < 4; k++) { a += (rnd() - 0.5) * 1.6; x += Math.cos(a) * ts * 0.17; y += Math.sin(a) * ts * 0.17; pts.push([x, y]); }
      const hot = kind === 'ash' && rnd() < 0.3;
      each(pts[0][0], pts[0][1], ts, (px, py) => {
        const dx = px - pts[0][0], dy = py - pts[0][1];
        g.beginPath(); pts.forEach(([qx, qy], n) => (n ? g.lineTo(qx + dx, qy + dy) : g.moveTo(qx + dx, qy + dy)));
        if (hot) { g.strokeStyle = 'rgba(255,100,20,0.35)'; g.lineWidth = ts * 0.085; g.stroke(); g.strokeStyle = '#ffb24a'; g.lineWidth = ts * 0.022; g.stroke(); }
        else { g.strokeStyle = 'rgba(20,12,10,0.55)'; g.lineWidth = ts * 0.024; g.stroke(); }
      });
    }
  } else {   // blades of grass, or frosted stubble: a dark stroke and a light tip
    for (let i = 0; i < tiles * (kind === 'frost' ? 3 : 8); i++) {
      const x = rnd() * W, y = rnd() * H, len = ts * (0.07 + rnd() * 0.09), lean = (rnd() - 0.5) * len * 0.8;
      each(x, y, len, (px, py) => {
        g.lineWidth = ts * 0.024;
        g.strokeStyle = rgba(shade(L.grass2, -0.22), 0.55); g.beginPath(); g.moveTo(px, py); g.lineTo(px + lean, py - len); g.stroke();
        g.strokeStyle = rgba(shade(L.grass3, 0.2), 0.65); g.beginPath(); g.moveTo(px + ts * 0.025, py - len * 0.25); g.lineTo(px + lean + ts * 0.035, py - len * 0.95); g.stroke();
      });
    }
  }
  // pebbles
  for (let i = 0; i < tiles * 1.4; i++) {
    const x = rnd() * W, y = rnd() * H, r = ts * (0.016 + rnd() * 0.03), a = rnd() * 3;
    each(x, y, r * 2, (px, py) => {
      g.fillStyle = 'rgba(20,20,30,0.3)'; g.beginPath(); g.ellipse(px + r * 0.4, py + r * 0.5, r, r * 0.75, a, 0, TAU); g.fill();
      g.fillStyle = L.rock; g.beginPath(); g.ellipse(px, py, r, r * 0.75, a, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.3)'; g.beginPath(); g.ellipse(px - r * 0.25, py - r * 0.25, r * 0.45, r * 0.3, a, 0, TAU); g.fill();
    });
  }
  // flowers in drifts (or frost sparkle, or glow-caps)
  const n = kind === 'ash' || kind === 'foundry' ? 0 : tiles * (kind === 'dunes' ? 0.08 : 0.36);
  for (let i = 0; i < n; i++) {
    const cx = rnd() * W, cy = rnd() * H, col = L.flowers[Math.floor(rnd() * L.flowers.length)], m = 2 + Math.floor(rnd() * 5);
    for (let k = 0; k < m; k++) {
      const x = cx + (rnd() - 0.5) * ts * 0.6, y = cy + (rnd() - 0.5) * ts * 0.4, r = ts * (0.018 + rnd() * 0.016);
      each(x, y, r * 3, (px, py) => {
        if (kind === 'shadow') soft(px, py, r * 4, col, 0.35);
        g.fillStyle = col; for (let q = 0; q < 4; q++) { g.beginPath(); g.arc(px + Math.cos(q * 1.57) * r * 0.7, py + Math.sin(q * 1.57) * r * 0.7, r * 0.6, 0, TAU); g.fill(); }
        g.fillStyle = kind === 'frost' ? '#ffffff' : '#e89a20'; g.beginPath(); g.arc(px, py, r * 0.45, 0, TAU); g.fill();
      });
    }
  }
  g.lineCap = 'butt';
}

// The square of open country that repeats beyond the board: the same turf, 8 tiles to a side.
export function countryTile(L, ts = 64) {
  const c = canvas(512, 512);
  turf(c.getContext('2d'), 512, 512, ts, L, rngOf(1977), true);
  return c;
}

function roads(g, m, ts, L, rnd) {
  if (m.hidden) return;
  const each = (fn) => m.paths.forEach(fn);
  const stroke = (w, style, dash = [], ox = 0, oy = 0, ctx = g, off = 0) => {
    ctx.lineCap = dash.length ? 'butt' : 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = style; ctx.lineWidth = w; ctx.setLineDash(dash); ctx.lineDashOffset = off;
    each((p) => { ctx.beginPath(); p.forEach((pt, i) => (i ? ctx.lineTo(pt.x * ts + ox, pt.y * ts + oy) : ctx.moveTo(pt.x * ts + ox, pt.y * ts + oy))); ctx.stroke(); });
    ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.lineCap = 'butt';
  };
  // points scattered along both sides of the road
  const verge = (dist, spread, every, fn) => each((p) => {
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
      for (let u = 0; u < len; u += every) for (const s of [-1, 1]) { const d = (dist + (rnd() - 0.5) * spread) * s; fn((a.x + ux * (u + rnd() * every) - uy * d) * ts, (a.y + uy * (u + rnd() * every) + ux * d) * ts); }
    }
  });
  // trodden earth spilling into the grass
  verge(0.52, 0.16, 0.2, (x, y) => { const r = ts * (0.09 + rnd() * 0.12), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba(L.dirt, 0.75)); gr.addColorStop(1, rgba(L.dirt, 0)); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); });
  stroke(ts * 1.06, 'rgba(20,14,30,0.22)', [], ts * 0.035, ts * 0.06);
  // kerb stones: a shadowed course, the stones, and a lit upper edge
  stroke(ts * 1.0, shade(L.kerb, -0.5));
  const dash = [ts * 0.21, ts * 0.028, ts * 0.15, ts * 0.028, ts * 0.27, ts * 0.028];
  stroke(ts * 0.97, shade(L.kerb, -0.14), dash);
  stroke(ts * 0.93, shade(L.kerb, 0.04), dash, -ts * 0.012, -ts * 0.022);
  stroke(ts * 0.88, shade(L.kerb, 0.22), dash, -ts * 0.008, -ts * 0.016);
  stroke(ts * 0.84, shade(L.kerb, -0.05), dash);
  stroke(ts * 0.77, shade(L.path2, -0.3));
  // cobbles, kept inside the road by painting them on their own layer
  const layer = canvas(g.canvas.width, g.canvas.height), q = layer.getContext('2d');
  stroke(ts * 0.75, shade(L.path2, -0.22), [], 0, 0, q);
  q.globalCompositeOperation = 'source-atop';
  const tones = [L.path, L.path, L.path2, shade(L.path, 0.1), shade(L.path, -0.09), shade(L.path2, 0.12)];
  each((p) => {
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, ang = Math.atan2(uy, ux);
      for (let row = -2; row <= 2; row++) {
        for (let u = -0.3 + (row & 1 ? 0.085 : 0); u < len + 0.3; u += 0.17) {
          const cx = (a.x + ux * u - uy * row * 0.148) * ts + (rnd() - 0.5) * ts * 0.028, cy = (a.y + uy * u + ux * row * 0.148) * ts + (rnd() - 0.5) * ts * 0.028;
          const w = ts * (0.135 + rnd() * 0.035), h = ts * (0.118 + rnd() * 0.022), rot = ang + (rnd() - 0.5) * 0.35;
          const tone = tones[Math.floor(rnd() * tones.length)];
          const stone = (ox, oy, k, col) => { q.save(); q.translate(cx + ox, cy + oy); q.rotate(rot); q.fillStyle = col; roundRect(q, -w * k / 2, -h * k / 2, w * k, h * k, h * k * 0.42); q.fill(); q.restore(); };
          stone(ts * 0.012, ts * 0.022, 1.04, 'rgba(40,24,20,0.42)');
          stone(0, 0, 1, shade(tone, -0.06));
          stone(-ts * 0.008, -ts * 0.012, 0.76, shade(tone, 0.07));
          stone(-ts * 0.022, -ts * 0.03, 0.3, shade(tone, 0.2));
        }
      }
    }
  });
  q.globalCompositeOperation = 'source-over';
  g.drawImage(layer, 0, 0);
  // the worn middle, and two cart ruts
  stroke(ts * 0.36, rgba(shade(L.path, 0.25), 0.2));
  stroke(ts * 0.055, 'rgba(50,30,20,0.14)', [ts * 0.6, ts * 0.4], 0, -ts * 0.14);
  stroke(ts * 0.055, 'rgba(50,30,20,0.14)', [ts * 0.5, ts * 0.5], 0, ts * 0.14);
  // moss and tufts creeping over the kerbs, loose stones kicked out
  g.lineCap = 'round';
  verge(0.45, 0.1, 0.3, (x, y) => {
    if (rnd() < 0.4) { g.fillStyle = L.kerb; g.beginPath(); g.ellipse(x, y, ts * 0.032, ts * 0.024, rnd() * 3, 0, TAU); g.fill(); return; }
    g.lineWidth = ts * 0.028;
    for (let k = -2; k <= 2; k++) { g.strokeStyle = k % 2 ? L.grass3 : L.grass2; g.beginPath(); g.moveTo(x + k * ts * 0.018, y); g.lineTo(x + k * ts * 0.038, y - ts * (0.07 + rnd() * 0.06)); g.stroke(); }
  });
  g.lineCap = 'butt';
}

function shadeSpot(g, x, y, rx, ry, a) {
  g.save(); g.translate(x, y); g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, rx * 0.25, 0, 0, rx); gr.addColorStop(0, `rgba(14,18,44,${a})`); gr.addColorStop(1, 'rgba(14,18,44,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.restore();
}

// Repaint `bg` (which already holds the classic painting of this field, ts pixels to a tile) for the 3D view.
export function paintBoard3D(bg, m, ts, B, bi, L) {
  const g = bg.getContext('2d'), W = m.cols * ts, H = m.rows * ts, rnd = rngOf(1234 + bi * 99 + m.cols);
  // tiles whose classic painting carries a rule the player must still read (mud, slick road, a December field's water)
  const keep = [];
  for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) {
    const i = y * m.cols + x, water = m.tileAt(x, y) === T.WATER;
    if (m.mud?.[i] || m.slick?.[i] || (water && m.decor && !m.isSea?.(x, y))) keep.push([x, y]);
  }
  let old = null;
  if (keep.length) { old = canvas(bg.width, bg.height); old.getContext('2d').drawImage(bg, 0, 0); }
  const k = bg.width / W;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, bg.width, bg.height); g.setTransform(k, 0, 0, k, 0, 0);
  turf(g, W, H, ts, L, rnd);
  if (m.sea) paintSea(g, m, ts, B, bi, rnd);
  paintProps(g, m, ts, B, bi, rnd);
  // pools: a damp rim, then the bed the water lies on
  const pool = (x, y) => m.tileAt(x, y) === T.WATER && !m.isSea?.(x, y) && !m.decor;
  for (const [grow, col] of [[0.14, rgba(L.dirt, 0.55)], [0.07, shade(L.dirt, -0.1)], [0, L.water[0]]]) {
    for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) if (pool(x, y)) {
      g.fillStyle = col; roundRect(g, (x - grow) * ts, (y - grow) * ts, ts * (1 + grow * 2), ts * (1 + grow * 2), ts * 0.34); g.fill();
    }
  }
  // the roads are drawn at canvas pixel scale so their cobble layer lines up
  g.setTransform(1, 0, 0, 1, 0, 0);
  roads(g, m, ts * k, L, rnd);
  g.setTransform(k, 0, 0, k, 0, 0);
  if (old) for (const [x, y] of keep) g.drawImage(old, x * ts * k, y * ts * k, ts * k, ts * k, x * ts, y * ts, ts, ts);
  // soft shade under trees, rocks and terraces
  for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) {
    const t = m.tileAt(x, y), cx = (x + 0.5) * ts, cy = (y + 0.5) * ts;
    if (t === T.TREE) shadeSpot(g, cx + ts * 0.12, cy + ts * 0.1, ts * 0.7, ts * 0.55, 0.55);
    else if (t === T.ROCK) shadeSpot(g, cx + ts * 0.08, cy + ts * 0.08, ts * 0.62, ts * 0.46, 0.5);
    else if (t === T.HIGH) shadeSpot(g, cx + ts * 0.12, cy + ts * 0.14, ts * 0.85, ts * 0.8, 0.5);
  }
  shadeSpot(g, m.castle.x * ts + ts * 0.3, m.castle.y * ts + ts * 0.25, ts * 2.1, ts * 1.3, 0.45);
  if (m.sea) paintLandings(g, m, ts, B, bi); else paintCamps(g, m, ts, B, bi);
  // melt the rim of the board into the land around it
  if (!m.sea) {
    g.globalCompositeOperation = 'destination-out';
    const bite = (x, y) => { const r = ts * (0.1 + rnd() * 0.3), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(0,0,0,0.95)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
    if (!L.floating) {
      for (let x = 0; x <= W; x += ts * 0.11) { bite(x, rnd() * ts * 0.08); bite(x, H - rnd() * ts * 0.08); }
      for (let y = 0; y <= H; y += ts * 0.11) { bite(rnd() * ts * 0.08, y); bite(W - rnd() * ts * 0.08, y); }
    }
    g.globalCompositeOperation = 'source-over';
  }
  // the sky shows through the gaps between floating islands
  if (L.floating) for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) if (m.tileAt(x, y) === T.WATER) g.clearRect(x * ts - 0.5, y * ts - 0.5, ts + 1, ts + 1);
  // rally pennants by their plots
  for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) {
    if (!(m.rally.has(y * m.cols + x) && m.plotSet?.has(y * m.cols + x))) continue;
    const cx = (x + 0.5) * ts, cy = (y + 0.5) * ts;
    g.strokeStyle = '#2a2030'; g.lineWidth = ts * 0.04; g.beginPath(); g.moveTo(cx + ts * 0.36, cy + ts * 0.2); g.lineTo(cx + ts * 0.36, cy - ts * 0.3); g.stroke();
    g.fillStyle = '#f2b33d'; g.beginPath(); g.moveTo(cx + ts * 0.36, cy - ts * 0.3); g.lineTo(cx + ts * 0.52, cy - ts * 0.23); g.lineTo(cx + ts * 0.36, cy - ts * 0.15); g.closePath(); g.fill(); g.stroke();
  }
}
