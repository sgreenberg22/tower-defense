// Battlefield scenery, painted once into the background cache: meadow, cobbled roads with stone curbs,
// enemy war-camps where the roads begin, and medieval props (haystacks, barrels, carts, banners, gravestones).
import { INK, TAU, roundRect, shade } from './draw-util.js';
import { T } from './maps.js';

const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
};
// Curb stones by land: meadow, dunes, frostlands, ashlands, shadowfen.
const CURB = ['#a39b8c', '#c4a574', '#9fb2c4', '#6f564c', '#6b6a8a'];

// A soft round shadow with a feathered edge. Light comes from the top left everywhere on the field, so shadows lean right and down.
export function softShadow(g, x, y, rx, ry, a = 0.34) {
  g.save(); g.translate(x, y); g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx);
  gr.addColorStop(0, `rgba(14,24,18,${a})`); gr.addColorStop(0.65, `rgba(14,24,18,${a * 0.7})`); gr.addColorStop(1, 'rgba(14,24,18,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.restore();
}
function blotch(g, x, y, r, col, a) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba(col, a)); gr.addColorStop(0.6, rgba(col, a * 0.55)); gr.addColorStop(1, rgba(col, 0));
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}
// What grows or lies on each land's ground besides its base colour: warm and cool washes for the painted look.
const WASH = [['#d8e86a', '#2f7a58'], ['#ffe2a0', '#c08a48'], ['#ffffff', '#8fb4d8'], ['#a8705a', '#2e2426'], ['#8aa06a', '#2a2a52']];

// ---------- ground ----------
export function paintGround(g, m, ts, B, bi, rnd, width = null) {
  const W = width || m.cols * ts, H = m.rows * ts, tiles = (W / ts) * m.rows;
  const [warm, cool] = WASH[bi] || WASH[0];
  g.fillStyle = B.grass; g.fillRect(0, 0, W, H);
  // broad washes of colour first, then smaller patches: a painted field rather than a flat fill
  for (let i = 0; i < Math.round(tiles * 0.14) + 4; i++) blotch(g, rnd() * W, rnd() * H, ts * (2 + rnd() * 2.6), i % 2 ? warm : cool, i % 2 ? 0.2 : 0.17);
  for (let i = 0; i < Math.round(tiles * 0.8); i++) {
    const light = rnd() < 0.38;
    blotch(g, rnd() * W, rnd() * H, ts * (0.45 + rnd() * 1.1), light ? shade(B.grass, 0.1) : B.grass2, light ? 0.6 : 0.9);
  }
  // grain
  const dot = Math.max(1, ts * 0.028);
  for (const [col, n] of [[rgba(shade(B.grass, -0.3), 0.35), tiles * 9], [rgba(shade(B.grass, 0.3), 0.35), tiles * 7]]) {
    g.fillStyle = col;
    for (let i = 0; i < n; i++) g.fillRect(rnd() * W, rnd() * H, dot, dot);
  }
  const grassy = bi !== 1 && bi !== 3 && !NO_FLOWERS.has(m.decor);
  if (grassy) {   // tufts: a dark foot, then blades that catch the light
    g.lineCap = 'round';
    const dark = shade(B.grass, -0.26), lit = shade(B.grass, bi === 2 ? 0.5 : 0.22);
    g.lineWidth = Math.max(1, ts * 0.028);
    for (let i = 0; i < tiles * 1.7; i++) {
      const x = rnd() * W, y = rnd() * H, k = ts * (0.05 + rnd() * 0.06), lean = (rnd() - 0.5) * k;
      g.strokeStyle = dark; g.beginPath(); g.moveTo(x - k * 0.6, y); g.quadraticCurveTo(x - k * 0.6, y - k, x - k + lean, y - k * 1.5); g.moveTo(x + k * 0.5, y); g.quadraticCurveTo(x + k * 0.5, y - k, x + k + lean, y - k * 1.3); g.stroke();
      g.strokeStyle = lit; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, y - k * 1.2, x + lean, y - k * 2); g.stroke();
    }
    g.lineCap = 'butt';
  }
  // small stones everywhere, each with its own little shadow
  for (let i = 0; i < tiles * 0.35; i++) {
    const x = rnd() * W, y = rnd() * H, r = ts * (0.028 + rnd() * 0.035);
    g.fillStyle = 'rgba(16,24,20,0.28)'; g.beginPath(); g.ellipse(x + r * 0.5, y + r * 0.45, r * 1.15, r * 0.75, 0, 0, TAU); g.fill();
    g.fillStyle = bi === 3 ? '#6a5a55' : bi === 2 ? '#c3d4e2' : bi === 1 ? '#c9a878' : '#a9ad96'; g.beginPath(); g.ellipse(x, y, r, r * 0.72, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.ellipse(x - r * 0.25, y - r * 0.25, r * 0.45, r * 0.25, 0, 0, TAU); g.fill();
  }
  if (m.decor) paintDecorGround(g, m, ts, B, bi, rnd, W, H);
  if (bi === 1 && !m.decor) {   // wind ripples
    g.lineWidth = Math.max(1, ts * 0.028);
    for (let i = 0; i < tiles * 0.45; i++) {
      const x = rnd() * W, y = rnd() * H, w = ts * (0.25 + rnd() * 0.45);
      g.strokeStyle = 'rgba(150,104,44,0.2)'; g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x, y - ts * 0.1, x + w, y); g.stroke();
      g.strokeStyle = 'rgba(255,240,200,0.35)'; g.beginPath(); g.moveTo(x - w * 0.9, y + ts * 0.04); g.quadraticCurveTo(x, y - ts * 0.05, x + w * 0.9, y + ts * 0.04); g.stroke();
    }
  } else if (bi === 2) {   // drifts and glints
    for (let i = 0; i < tiles * 0.2; i++) { const x = rnd() * W, y = rnd() * H, r = ts * (0.3 + rnd() * 0.5); softShadow(g, x + r * 0.2, y + r * 0.2, r, r * 0.45, 0.07); blotch(g, x, y, r * 0.8, '#ffffff', 0.55); }
    g.fillStyle = '#ffffff';
    for (let i = 0; i < tiles * 1.2; i++) g.fillRect(rnd() * W, rnd() * H, dot, dot);
  } else if (bi === 3) {   // cracked crust with a glow in the seams
    g.lineCap = 'round';
    for (let i = 0; i < tiles * 0.16; i++) {
      let x = rnd() * W, y = rnd() * H; const pts = [[x, y]];
      for (let k = 0; k < 3; k++) { x += (rnd() - 0.5) * ts * 0.8; y += (rnd() - 0.5) * ts * 0.6; pts.push([x, y]); }
      for (const [col, w] of [['rgba(24,12,10,0.55)', 0.07], ['rgba(255,110,40,0.6)', 0.022]]) { g.strokeStyle = col; g.lineWidth = ts * w; g.beginPath(); pts.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); }
    }
    g.lineCap = 'butt';
  } else if (bi === 4) {   // fen mushrooms
    for (let i = 0; i < tiles * 0.14; i++) {
      const x = rnd() * W, y = rnd() * H, r = ts * (0.04 + rnd() * 0.03);
      blotch(g, x, y, r * 4, '#8affd8', 0.14);
      g.fillStyle = '#d8d2c0'; g.fillRect(x - r * 0.25, y - r * 0.2, r * 0.5, r * 1.1);
      g.fillStyle = rnd() < 0.5 ? '#8a6ac0' : '#57a89a'; g.beginPath(); g.ellipse(x, y - r * 0.2, r, r * 0.7, 0, Math.PI, TAU); g.fill();
    }
  }
  // wildflowers on the meadow, in little drifts
  if (bi === 0 && !NO_FLOWERS.has(m.decor)) {
    const cols = ['#fff7ee', '#ffd84e', '#ff8fb0', '#c4a2ff'];
    for (let i = 0; i < tiles * 0.22; i++) {
      const x = rnd() * W, y = rnd() * H, c = cols[Math.floor(rnd() * cols.length)], n = 2 + Math.floor(rnd() * 5);
      for (let k = 0; k < n; k++) {
        const fx = x + (rnd() - 0.5) * ts * 0.55, fy = y + (rnd() - 0.5) * ts * 0.35, r = ts * (0.022 + rnd() * 0.014);
        g.fillStyle = 'rgba(20,50,20,0.35)'; g.beginPath(); g.arc(fx + r * 0.5, fy + r * 0.8, r, 0, TAU); g.fill();
        g.fillStyle = c; for (let p = 0; p < 4; p++) { g.beginPath(); g.arc(fx + Math.cos(p * TAU / 4) * r * 0.75, fy + Math.sin(p * TAU / 4) * r * 0.6, r * 0.7, 0, TAU); g.fill(); }
        g.fillStyle = '#d98a14'; g.beginPath(); g.arc(fx, fy, r * 0.5, 0, TAU); g.fill();
      }
    }
  }
}

// ---------- roads ----------
function eachPath(m, fn) { for (const p of m.paths) fn(p); }
function strokePaths(g, m, ts, w, style, dash = []) {
  g.lineCap = dash.length ? 'butt' : 'round'; g.lineJoin = 'round';
  g.strokeStyle = style; g.lineWidth = w; g.setLineDash(dash);
  eachPath(m, (p) => { g.beginPath(); p.forEach((pt, i) => (i ? g.lineTo(pt.x * ts, pt.y * ts) : g.moveTo(pt.x * ts, pt.y * ts))); g.stroke(); });
  g.setLineDash([]); g.lineCap = 'butt';
}
// a scratch canvas the size of the one being painted, sharing its scale
function layerLike(g) {
  const c = document.createElement('canvas'); c.width = g.canvas.width; c.height = g.canvas.height;
  const L = c.getContext('2d'), k = g.getTransform().a; L.setTransform(k, 0, 0, k, 0, 0);
  return { c, L, k };
}
// Walk a road in steps; fn(x, y, ux, uy) in pixels.
function alongPaths(m, ts, step, fn) {
  eachPath(m, (p) => {
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
      for (let u = 0; u < len; u += step) fn((a.x + ux * u) * ts, (a.y + uy * u) * ts, ux, uy);
    }
  });
}

export function paintRoads(g, m, ts, B, bi, rnd) {
  if (m.hidden) return;   // open country: foes cross the grass on trails that are never drawn
  const curb = CURB[bi] || CURB[0];
  // the road is sunk into the field: a feathered shadow, then a shoulder of bare earth
  for (const [w, a] of [[1.34, 0.07], [1.24, 0.1], [1.14, 0.12]]) strokePaths(g, m, ts, ts * w, `rgba(20,26,14,${a})`);
  strokePaths(g, m, ts, ts * 1.08, rgba(shade(B.path, -0.48), 0.75));
  // kerb stones with a lit upper edge
  strokePaths(g, m, ts, ts * 1.0, shade(curb, -0.5));
  g.save(); g.translate(-ts * 0.012, -ts * 0.025); strokePaths(g, m, ts, ts * 0.97, shade(curb, 0.34), [ts * 0.2, ts * 0.05]); g.restore();
  strokePaths(g, m, ts, ts * 0.95, curb, [ts * 0.2, ts * 0.05]);
  strokePaths(g, m, ts, ts * 0.82, shade(curb, -0.55));
  // cobbled bed, built on its own layer so the stones stay inside the road
  const { c: layer, L, k } = layerLike(g);
  strokePaths(L, m, ts, ts * 0.77, shade(B.path, -0.34));
  L.globalCompositeOperation = 'source-atop';
  const tones = [B.path, B.path2, shade(B.path, 0.1), shade(B.path, -0.08), shade(B.path2, 0.07), shade(B.path2, -0.1)];
  eachPath(m, (p) => {
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, nx = -uy, ny = ux, rot = Math.atan2(uy, ux);
      for (let row = -2; row <= 2; row++) {
        const off = (row + 5) % 2 ? 0.11 : 0;
        for (let u = -0.1 + off; u < len + 0.1; u += 0.22) {
          const cx = (a.x + ux * u + nx * row * 0.165) * ts + (rnd() - 0.5) * ts * 0.035, cy = (a.y + uy * u + ny * row * 0.165) * ts + (rnd() - 0.5) * ts * 0.035;
          const rw = ts * (0.09 + rnd() * 0.022), rh = ts * (0.066 + rnd() * 0.02), an = rot + (rnd() - 0.5) * 0.5, tone = tones[Math.floor(rnd() * tones.length)];
          L.fillStyle = 'rgba(50,30,14,0.5)'; L.beginPath(); L.ellipse(cx + ts * 0.012, cy + ts * 0.022, rw, rh, an, 0, TAU); L.fill();
          L.fillStyle = tone; L.beginPath(); L.ellipse(cx, cy, rw * 0.96, rh * 0.94, an, 0, TAU); L.fill();
          L.fillStyle = 'rgba(255,246,220,0.3)'; L.beginPath(); L.ellipse(cx - ts * 0.022, cy - ts * 0.022, rw * 0.5, rh * 0.36, an, 0, TAU); L.fill();
        }
      }
    }
  });
  // worn pale down the middle where ten thousand boots have gone
  for (const [w, a] of [[0.5, 0.08], [0.34, 0.09], [0.18, 0.08]]) strokePaths(L, m, ts, ts * w, rgba(shade(B.path, 0.5), a));
  // the far kerb throws a shadow onto the bed: the road shape minus itself nudged down and right
  const sh = layerLike(g);
  strokePaths(sh.L, m, ts, ts * 0.78, 'rgba(24,14,6,0.45)');
  sh.L.globalCompositeOperation = 'destination-out';
  sh.L.translate(ts * 0.055, ts * 0.085); strokePaths(sh.L, m, ts, ts * 0.78, '#000');
  L.drawImage(sh.c, 0, 0, sh.c.width / k, sh.c.height / k);
  L.globalCompositeOperation = 'source-over';
  g.drawImage(layer, 0, 0, layer.width / k, layer.height / k);
  // grass (or sand, snow, ash) creeping over the kerb
  g.lineCap = 'round'; g.lineWidth = Math.max(1, ts * 0.03);
  const blade = [shade(B.grass, -0.18), B.grass, shade(B.grass, 0.18)];
  alongPaths(m, ts, 0.17, (x, y, ux, uy) => {
    for (const s of [-1, 1]) {
      if (rnd() > 0.45) continue;
      const d = ts * (0.51 + rnd() * 0.07), bx = x - uy * s * d + (rnd() - 0.5) * ts * 0.1, by = y + ux * s * d + (rnd() - 0.5) * ts * 0.1, h = ts * (0.05 + rnd() * 0.07);
      // the path's own inner corners are road, not verge: leave them clean
      if (m.tileAt(Math.floor(bx / ts), Math.floor(by / ts)) === T.PATH) continue;
      g.strokeStyle = blade[Math.floor(rnd() * 3)];
      g.beginPath(); g.moveTo(bx - h * 0.7, by - h); g.lineTo(bx, by); g.lineTo(bx + h * 0.1, by - h * 1.4); g.moveTo(bx, by); g.lineTo(bx + h * 0.8, by - h * 0.9); g.stroke();
    }
  });
  g.lineCap = 'butt';
}

// ---------- ponds ----------
// Neighbouring water tiles are painted as one pool: a bank of wet earth, a shallow rim, deep water and a line of foam on the
// edges that meet land. (A coast is paintSea's job, and the December fields have their own water.)
const POND = [['#8a7a4a', '#63c0cf', '#2f7fae'], ['#c29a5c', '#5fd0c4', '#1f8c9a'], ['#dbe8f0', '#cdeefa', '#8fc4e4'], ['#2a1a18', '#ff9a2a', '#d8481a'], ['#3a3450', '#4a8a8a', '#232c56']];
export function paintPonds(g, m, ts, B, bi, rnd) {
  const wet = (x, y) => x >= 0 && y >= 0 && x < m.cols && y < m.rows && m.tileAt(x, y) === T.WATER && !m.isSea?.(x, y);
  const tiles = [];
  for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) if (wet(x, y)) tiles.push([x, y]);
  if (!tiles.length) return;
  const [bank, shallow, deep] = POND[bi] || POND[0];
  const pool = (inset, fill) => {
    g.fillStyle = fill; g.beginPath();
    const i = inset * ts, s = ts - i * 2, r = Math.max(2, ts * 0.34 - i * 0.5);
    for (const [x, y] of tiles) {
      const X = x * ts + i, Y = y * ts + i;
      g.moveTo(X + r, Y); g.arcTo(X + s, Y, X + s, Y + s, r); g.arcTo(X + s, Y + s, X, Y + s, r); g.arcTo(X, Y + s, X, Y, r); g.arcTo(X, Y, X + s, Y, r); g.closePath();
      if (wet(x + 1, y)) g.rect(X + s / 2, Y, ts, s);
      if (wet(x, y + 1)) g.rect(X, Y + s / 2, s, ts);
      if (wet(x + 1, y) && wet(x, y + 1) && wet(x + 1, y + 1)) g.rect(X + s / 2, Y + s / 2, ts, ts);
    }
    g.fill();
  };
  pool(-0.07, 'rgba(14,30,18,0.2)');
  pool(-0.02, bank);
  pool(0.06, shade(shallow, -0.25));
  pool(0.09, shallow);
  for (const [x, y] of tiles) blotch(g, (x + 0.55) * ts, (y + 0.58) * ts, ts * 0.62, deep, 0.95);
  g.lineCap = 'round';
  for (const [x, y] of tiles) {
    // foam, or the hot rim of lava, along the shore
    g.strokeStyle = bi === 3 ? 'rgba(255,226,130,0.85)' : 'rgba(255,255,255,0.75)'; g.lineWidth = ts * 0.04;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      if (wet(x + dx, y + dy)) continue;
      const mx = (x + 0.5 + dx * 0.34) * ts, my = (y + 0.5 + dy * 0.34) * ts, px = Math.abs(dy) * ts * 0.2, py = Math.abs(dx) * ts * 0.2;
      g.beginPath(); g.moveTo(mx - px, my - py); g.quadraticCurveTo(mx + dx * ts * 0.07, my + dy * ts * 0.07, mx + px, my + py); g.stroke();
    }
    if (bi !== 3 && rnd() < 0.3) {   // a lily pad, or a floe on the ice
      const lx = (x + 0.3 + rnd() * 0.4) * ts, ly = (y + 0.3 + rnd() * 0.4) * ts, r = ts * (0.08 + rnd() * 0.05);
      g.fillStyle = bi === 2 ? '#ffffff' : '#4f9a48'; g.beginPath(); g.moveTo(lx, ly); g.arc(lx, ly, r, 0.5, TAU); g.fill();
      if (bi === 0 && rnd() < 0.5) { g.fillStyle = '#ffc4d8'; g.beginPath(); g.arc(lx, ly, r * 0.35, 0, TAU); g.fill(); }
    }
    if (rnd() < 0.55 && bi !== 3) {   // reeds on a bank
      const side = [[-1, 0], [1, 0], [0, -1], [0, 1]].find(([dx, dy]) => !wet(x + dx, y + dy));
      if (side) {
        const rx = (x + 0.5 + side[0] * 0.44) * ts, ry = (y + 0.5 + side[1] * 0.44) * ts;
        g.strokeStyle = bi === 2 ? '#9a9a7a' : '#4f7a2e'; g.lineWidth = ts * 0.03;
        for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(rx + i * ts * 0.035, ry + ts * 0.05); g.quadraticCurveTo(rx + i * ts * 0.04, ry - ts * 0.1, rx + i * ts * 0.07, ry - ts * (0.18 + rnd() * 0.08)); g.stroke(); }
      }
    }
  }
  g.lineCap = 'butt';
}

// ---------- the enemy's war camp, behind every spawn ----------
export function paintCamps(g, m, ts, B, bi) {
  for (const sp of m.spawns) {
    const cx = sp.x * ts, cy = sp.y * ts;
    // trampled earth
    g.fillStyle = 'rgba(40,28,20,0.28)'; g.beginPath(); g.ellipse(cx, cy + ts * 0.1, ts * 0.62, ts * 0.34, 0, 0, TAU); g.fill();
    // a tent and a skull banner, set to whichever side has room and open grass
    const cand = [[0.15, -0.95], [0.15, 0.95], [0.95, -0.2], [-0.95, -0.2], [0.95, 0.6], [0.9, -0.7]];
    let pick = null;
    for (const [ox, oy] of cand) {
      const tx = Math.floor(sp.x + ox), ty = Math.floor(sp.y + oy);
      if (tx >= 0 && ty >= 0 && tx < m.cols && ty < m.rows && m.tileAt(tx, ty) === T.GRASS && !m.plotSet?.has(ty * m.cols + tx)) { pick = [ox, oy]; break; }
    }
    if (pick) {
      const tx = cx + pick[0] * ts, ty = cy + pick[1] * ts;
      tent(g, tx, ty, ts, bi);
      banner(g, tx + (pick[0] >= 0 ? ts * 0.42 : -ts * 0.42), ty + ts * 0.08, ts);
    }
    // sharpened stakes either side of the road mouth
    for (const sgn of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const ox = sp.x < 1 ? ts * (0.05 + i * 0.16) : 0, oy = sp.x < 1 ? sgn * ts * 0.58 : 0;
        const sx = cx + ox + (sp.x < 1 ? 0 : sgn * ts * (0.5 + i * 0.16)), sy = cy + oy + (sp.x < 1 ? 0 : ts * 0.05 + i * ts * 0.02);
        stake(g, sx, sy, ts);
      }
    }
  }
}
function stake(g, x, y, ts) {
  g.fillStyle = '#6b4a2e'; g.strokeStyle = INK; g.lineWidth = ts * 0.03;
  g.beginPath(); g.moveTo(x - ts * 0.04, y + ts * 0.1); g.lineTo(x - ts * 0.04, y - ts * 0.16); g.lineTo(x, y - ts * 0.24); g.lineTo(x + ts * 0.04, y - ts * 0.16); g.lineTo(x + ts * 0.04, y + ts * 0.1); g.closePath(); g.fill(); g.stroke();
}
function tent(g, x, y, ts, bi) {
  const col = ['#5b3a3a', '#7a5a3a', '#4a5a6a', '#3a2a2a', '#3a3350'][bi] || '#5b3a3a';
  g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.ellipse(x, y + ts * 0.2, ts * 0.42, ts * 0.12, 0, 0, TAU); g.fill();
  g.fillStyle = col; g.strokeStyle = INK; g.lineWidth = ts * 0.04; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(x - ts * 0.4, y + ts * 0.2); g.lineTo(x, y - ts * 0.36); g.lineTo(x + ts * 0.4, y + ts * 0.2); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = shade(col, -0.35); g.beginPath(); g.moveTo(x - ts * 0.09, y + ts * 0.2); g.lineTo(x, y - ts * 0.04); g.lineTo(x + ts * 0.09, y + ts * 0.2); g.closePath(); g.fill();
  g.fillStyle = '#b8233a'; g.beginPath(); g.moveTo(x - ts * 0.2, y + ts * 0.0); g.lineTo(x, y - ts * 0.36); g.lineTo(x + ts * 0.02, y - ts * 0.3); g.lineTo(x - ts * 0.12, y + ts * 0.02); g.closePath(); g.fill();
  g.strokeStyle = INK; g.beginPath(); g.moveTo(x, y - ts * 0.36); g.lineTo(x, y - ts * 0.5); g.stroke();
}
function banner(g, x, y, ts) {
  g.strokeStyle = INK; g.lineWidth = ts * 0.04; g.beginPath(); g.moveTo(x, y + ts * 0.18); g.lineTo(x, y - ts * 0.55); g.stroke();
  g.fillStyle = '#2a1a22'; g.beginPath(); g.moveTo(x, y - ts * 0.55); g.lineTo(x + ts * 0.3, y - ts * 0.5); g.lineTo(x + ts * 0.24, y - ts * 0.4); g.lineTo(x + ts * 0.3, y - ts * 0.28); g.lineTo(x, y - ts * 0.3); g.closePath(); g.fill(); g.lineWidth = ts * 0.03; g.stroke();
  g.fillStyle = '#e9e1cf'; g.beginPath(); g.arc(x + ts * 0.11, y - ts * 0.43, ts * 0.05, 0, TAU); g.fill();
  g.fillStyle = '#2a1a22'; for (const dx of [-0.02, 0.02]) { g.beginPath(); g.arc(x + ts * (0.11 + dx), y - ts * 0.44, ts * 0.012, 0, TAU); g.fill(); }
}

// ---------- props ----------
function haystack(g, x, y, ts) {
  g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(x, y + ts * 0.18, ts * 0.3, ts * 0.09, 0, 0, TAU); g.fill();
  g.fillStyle = '#d9b95a'; g.strokeStyle = INK; g.lineWidth = ts * 0.035; g.beginPath(); g.moveTo(x - ts * 0.26, y + ts * 0.18); g.quadraticCurveTo(x - ts * 0.26, y - ts * 0.2, x, y - ts * 0.24); g.quadraticCurveTo(x + ts * 0.26, y - ts * 0.2, x + ts * 0.26, y + ts * 0.18); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(120,80,20,0.55)'; g.lineWidth = ts * 0.02;
  for (const dx of [-0.12, 0, 0.12]) { g.beginPath(); g.moveTo(x + dx * ts, y - ts * 0.12); g.lineTo(x + dx * ts * 1.3, y + ts * 0.16); g.stroke(); }
}
function barrels(g, x, y, ts) {
  g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(x, y + ts * 0.18, ts * 0.3, ts * 0.08, 0, 0, TAU); g.fill();
  for (const [dx, dy, k] of [[-0.12, 0.02, 1], [0.14, 0.06, 0.85]]) {
    const bx = x + dx * ts, by = y + dy * ts, w = ts * 0.15 * k, hh = ts * 0.2 * k;
    g.fillStyle = '#8a5a2c'; g.strokeStyle = INK; g.lineWidth = ts * 0.032;
    g.beginPath(); g.moveTo(bx - w * 0.85, by - hh); g.quadraticCurveTo(bx - w * 1.25, by, bx - w * 0.85, by + hh); g.lineTo(bx + w * 0.85, by + hh); g.quadraticCurveTo(bx + w * 1.25, by, bx + w * 0.85, by - hh); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = '#3a2a1a'; g.lineWidth = ts * 0.028; g.beginPath(); g.moveTo(bx - w * 1.1, by - hh * 0.45); g.lineTo(bx + w * 1.1, by - hh * 0.45); g.moveTo(bx - w * 1.1, by + hh * 0.45); g.lineTo(bx + w * 1.1, by + hh * 0.45); g.stroke();
    g.fillStyle = '#a97a44'; g.beginPath(); g.ellipse(bx, by - hh, w * 0.85, hh * 0.28, 0, 0, TAU); g.fill(); g.strokeStyle = INK; g.lineWidth = ts * 0.028; g.stroke();
  }
}
function fence(g, x, y, ts) {
  g.strokeStyle = INK; g.lineWidth = ts * 0.035;
  g.fillStyle = '#9a7449';
  g.fillRect(x - ts * 0.34, y - ts * 0.04, ts * 0.68, ts * 0.05); g.strokeRect(x - ts * 0.34, y - ts * 0.04, ts * 0.68, ts * 0.05);
  g.fillRect(x - ts * 0.34, y + ts * 0.07, ts * 0.68, ts * 0.05); g.strokeRect(x - ts * 0.34, y + ts * 0.07, ts * 0.68, ts * 0.05);
  for (const dx of [-0.3, 0, 0.3]) { g.fillStyle = '#7a5a36'; g.fillRect(x + dx * ts - ts * 0.03, y - ts * 0.14, ts * 0.06, ts * 0.3); g.strokeRect(x + dx * ts - ts * 0.03, y - ts * 0.14, ts * 0.06, ts * 0.3); }
}
function cart(g, x, y, ts) {
  g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(x, y + ts * 0.2, ts * 0.36, ts * 0.08, 0, 0, TAU); g.fill();
  g.fillStyle = '#8a5a2c'; g.strokeStyle = INK; g.lineWidth = ts * 0.035;
  g.beginPath(); g.moveTo(x - ts * 0.3, y - ts * 0.1); g.lineTo(x + ts * 0.3, y - ts * 0.1); g.lineTo(x + ts * 0.24, y + ts * 0.1); g.lineTo(x - ts * 0.24, y + ts * 0.1); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#d9b95a'; g.beginPath(); g.ellipse(x, y - ts * 0.12, ts * 0.24, ts * 0.08, 0, Math.PI, 0); g.fill(); g.stroke();
  g.fillStyle = '#5b3a1a'; g.beginPath(); g.arc(x - ts * 0.12, y + ts * 0.14, ts * 0.1, 0, TAU); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(x + ts * 0.3, y); g.lineTo(x + ts * 0.5, y + ts * 0.12); g.stroke();
}
function postBanner(g, x, y, ts, col) {
  g.strokeStyle = INK; g.lineWidth = ts * 0.04; g.beginPath(); g.moveTo(x, y + ts * 0.22); g.lineTo(x, y - ts * 0.36); g.stroke();
  g.fillStyle = col; g.lineWidth = ts * 0.03; g.beginPath(); g.moveTo(x, y - ts * 0.36); g.lineTo(x + ts * 0.22, y - ts * 0.3); g.lineTo(x + ts * 0.17, y - ts * 0.2); g.lineTo(x + ts * 0.22, y - ts * 0.1); g.lineTo(x, y - ts * 0.14); g.closePath(); g.fill(); g.stroke();
}
function gravestone(g, x, y, ts) {
  g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(x, y + ts * 0.16, ts * 0.2, ts * 0.06, 0, 0, TAU); g.fill();
  g.fillStyle = '#9a9aa8'; g.strokeStyle = INK; g.lineWidth = ts * 0.035;
  g.beginPath(); g.moveTo(x - ts * 0.13, y + ts * 0.16); g.lineTo(x - ts * 0.13, y - ts * 0.06); g.arc(x, y - ts * 0.06, ts * 0.13, Math.PI, 0); g.lineTo(x + ts * 0.13, y + ts * 0.16); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(30,36,51,0.5)'; g.lineWidth = ts * 0.025; g.beginPath(); g.moveTo(x, y - ts * 0.12); g.lineTo(x, y + ts * 0.04); g.moveTo(x - ts * 0.05, y - ts * 0.06); g.lineTo(x + ts * 0.05, y - ts * 0.06); g.stroke();
}
function deadTree(g, x, y, ts) {
  g.strokeStyle = INK; g.lineCap = 'round';
  g.lineWidth = ts * 0.1; g.beginPath(); g.moveTo(x, y + ts * 0.2); g.lineTo(x, y - ts * 0.15); g.stroke();
  g.strokeStyle = '#5a4838'; g.lineWidth = ts * 0.06; g.beginPath(); g.moveTo(x, y + ts * 0.2); g.lineTo(x, y - ts * 0.15); g.moveTo(x, y - ts * 0.05); g.lineTo(x + ts * 0.16, y - ts * 0.24); g.moveTo(x, y - ts * 0.1); g.lineTo(x - ts * 0.15, y - ts * 0.26); g.stroke();
  g.lineCap = 'butt';
}
function crate(g, x, y, ts) {
  g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(x, y + ts * 0.18, ts * 0.26, ts * 0.07, 0, 0, TAU); g.fill();
  g.fillStyle = '#a97a44'; g.strokeStyle = INK; g.lineWidth = ts * 0.035;
  g.fillRect(x - ts * 0.2, y - ts * 0.06, ts * 0.26, ts * 0.24); g.strokeRect(x - ts * 0.2, y - ts * 0.06, ts * 0.26, ts * 0.24);
  g.fillRect(x + ts * 0.03, y - ts * 0.16, ts * 0.2, ts * 0.2); g.strokeRect(x + ts * 0.03, y - ts * 0.16, ts * 0.2, ts * 0.2);
  g.strokeStyle = 'rgba(30,36,51,0.45)'; g.lineWidth = ts * 0.02; g.beginPath(); g.moveTo(x - ts * 0.2, y - ts * 0.06); g.lineTo(x + ts * 0.06, y + ts * 0.18); g.stroke();
}

const PROPS = [
  [haystack, 3, [0, 1]], [barrels, 3, [0, 1, 2, 3]], [fence, 3, [0, 1, 2]], [cart, 1, [0, 1, 3]], [crate, 2, [0, 1, 2, 3, 4]],
  [(g, x, y, ts) => postBanner(g, x, y, ts, '#b8233a'), 2, [0, 1, 2]], [(g, x, y, ts) => postBanner(g, x, y, ts, '#3a2a3a'), 2, [3, 4]],
  [gravestone, 3, [3, 4]], [deadTree, 3, [1, 3, 4]],
];

export function paintProps(g, m, ts, B, bi, rnd) {
  const cx = m.castle.x, cy = m.castle.y;
  const wide = (x, y) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < 2.6;
  const bag = [];
  if (m.decor && DECOR_PROPS[m.decor]) { for (const [fn, w] of DECOR_PROPS[m.decor]) for (let i = 0; i < w; i++) bag.push(fn); }
  else for (const [fn, w, lands] of PROPS) if (lands.includes(bi)) for (let i = 0; i < w; i++) bag.push(fn);
  if (!bag.length) return;
  for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) {
    if (m.tileAt(x, y) !== T.GRASS || m.plotSet?.has(y * m.cols + x) || wide(x, y)) continue;
    if (rnd() > 0.055) continue;
    // keep a tile of breathing room from the road so plots and traps read clearly
    let nearRoad = false;
    for (let dy = -1; dy <= 1 && !nearRoad; dy++) for (let dx = -1; dx <= 1; dx++) if (m.tileAt(x + dx, y + dy) === T.PATH) { nearRoad = true; break; }
    if (nearRoad && rnd() < 0.7) continue;
    const fn = bag[Math.floor(rnd() * bag.length)];
    fn(g, (x + 0.5 + (rnd() - 0.5) * 0.3) * ts, (y + 0.55 + (rnd() - 0.5) * 0.2) * ts, ts);
  }
}

// ---------- trees ----------
// A clump of leaves: a dark under-shape for the outline, lit lobes on top, then dabs where the sun catches.
function crown(g, cx, cy, ts, k, lobes, col, outline) {
  g.fillStyle = outline; g.beginPath();
  for (const [dx, dy, r] of lobes) { const x = cx + dx * ts * k, y = cy + dy * ts * k, rr = r * ts * k + ts * 0.028; g.moveTo(x + rr, y); g.arc(x, y, rr, 0, TAU); }
  g.fill();
  for (const [dx, dy, r] of lobes) {
    const x = cx + dx * ts * k, y = cy + dy * ts * k, rr = r * ts * k;
    const gr = g.createRadialGradient(x - rr * 0.45, y - rr * 0.5, rr * 0.1, x, y, rr * 1.15);
    gr.addColorStop(0, shade(col, 0.34)); gr.addColorStop(0.55, col); gr.addColorStop(1, shade(col, -0.24));
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill();
  }
  g.fillStyle = rgba(shade(col, 0.55), 0.75);
  for (const [dx, dy, r] of lobes) for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(cx + (dx - r * 0.5 + i * r * 0.3) * ts * k, cy + (dy - r * 0.45 + (i % 2) * r * 0.25) * ts * k, ts * 0.03 * k, ts * 0.018 * k, -0.6, 0, TAU); g.fill(); }
}
export function drawTreeV2(g, cx, cy, ts, bi, r) {
  const k = 0.95 + r * 0.32;
  softShadow(g, cx + ts * 0.16, cy + ts * 0.28, ts * 0.46 * k, ts * 0.19 * k, 0.42);
  g.lineJoin = 'round';
  if (bi === 1) {            // saguaro
    const col = '#5f9a3a', arm = (x, y, w, h) => {
      g.fillStyle = shade(col, -0.45); roundRect(g, x - ts * 0.025, y - ts * 0.025, w + ts * 0.05, h + ts * 0.05, Math.min(w, h) / 2 + ts * 0.02); g.fill();
      const gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, shade(col, 0.28)); gr.addColorStop(0.5, col); gr.addColorStop(1, shade(col, -0.25));
      g.fillStyle = gr; roundRect(g, x, y, w, h, Math.min(w, h) / 2); g.fill();
    };
    arm(cx - ts * 0.25, cy - ts * 0.02, ts * 0.18, ts * 0.09); arm(cx - ts * 0.25, cy - ts * 0.2, ts * 0.09, ts * 0.22);
    arm(cx + ts * 0.07, cy - ts * 0.14, ts * 0.19, ts * 0.09); arm(cx + ts * 0.18, cy - ts * 0.34, ts * 0.09, ts * 0.25);
    arm(cx - ts * 0.1, cy - ts * 0.42, ts * 0.2, ts * 0.7);
    if (r > 0.6) { g.fillStyle = '#ff8fa8'; g.beginPath(); g.arc(cx, cy - ts * 0.43, ts * 0.045, 0, TAU); g.fill(); }
    return;
  }
  const pine = bi === 2 || bi === 4 || (bi === 0 && r > 0.55);
  g.fillStyle = '#4a2e1a'; g.fillRect(cx - ts * 0.065, cy + ts * 0.02, ts * 0.13, ts * 0.29);
  g.fillStyle = '#8a5c34'; g.fillRect(cx - ts * 0.045, cy + ts * 0.02, ts * 0.045, ts * 0.27);
  if (pine) {
    const col = bi === 2 ? '#3f7a62' : bi === 4 ? '#51427a' : '#2f7044';
    for (let i = 0; i < 4; i++) {
      const w = ts * (0.4 - i * 0.075) * k, yy = cy + ts * 0.06 - ts * i * 0.155 * k;
      const tier = (grow) => { g.beginPath(); g.moveTo(cx - w - grow, yy + ts * 0.05 + grow); g.quadraticCurveTo(cx - w * 0.25, yy - ts * 0.08, cx, yy - ts * 0.27 * k - grow); g.quadraticCurveTo(cx + w * 0.25, yy - ts * 0.08, cx + w + grow, yy + ts * 0.05 + grow); g.quadraticCurveTo(cx, yy + ts * 0.14 + grow, cx - w - grow, yy + ts * 0.05 + grow); g.closePath(); g.fill(); };
      g.fillStyle = shade(col, -0.5); tier(ts * 0.028);
      const gr = g.createLinearGradient(cx - w, yy - ts * 0.2, cx + w, yy + ts * 0.1);
      gr.addColorStop(0, shade(col, 0.3)); gr.addColorStop(0.5, col); gr.addColorStop(1, shade(col, -0.28));
      g.fillStyle = gr; tier(0);
      if (bi === 2) {   // snow resting on each bough
        g.fillStyle = '#f4faff'; g.beginPath(); g.moveTo(cx - w * 0.72, yy + ts * 0.01); g.quadraticCurveTo(cx - w * 0.2, yy - ts * 0.08, cx, yy - ts * 0.26 * k); g.quadraticCurveTo(cx + w * 0.15, yy - ts * 0.1, cx + w * 0.4, yy - ts * 0.04); g.quadraticCurveTo(cx, yy - ts * 0.05, cx - w * 0.72, yy + ts * 0.01); g.closePath(); g.fill();
      }
    }
    return;
  }
  const leaf = ['#55973c', '#55973c', '#dcecf4', '#66504a', '#4a3d6b'][bi] || '#55973c';
  crown(g, cx, cy - ts * 0.02, ts, k, [[-0.18, -0.04, 0.2], [0.19, -0.05, 0.19], [0.02, -0.26, 0.23], [0.01, -0.06, 0.2]], leaf, shade(leaf, -0.52));
  if (bi === 0 && r < 0.14) { g.fillStyle = '#e8453c'; for (const [dx, dy] of [[-0.16, -0.1], [0.12, -0.22], [0.2, -0.02]]) { g.beginPath(); g.arc(cx + dx * ts * k, cy + dy * ts * k, ts * 0.033, 0, TAU); g.fill(); } }
}

// ---------- the coast (Sea Siege) ----------
// Sea colours by land: meadow, dunes, frostlands, ashlands, shadowfen (deep, shallow, sand).
export const SEA = [
  ['#1f5f8c', '#4fa6c8', '#e6d3a0'], ['#1d6a86', '#52b3c2', '#ecd7a2'], ['#3f6d8c', '#93c4da', '#dfe4e6'],
  ['#2c3436', '#5d6a66', '#6b5a50'], ['#232a52', '#4a5a8a', '#8d86a0'],
];
// Open water painted as one body: deep blue darkening away from shore, a shallow band, wet sand and a line of surf on every
// beach, scattered wave crests, faint sea lanes (where the ships will sail) and a timber landing stage where each lane beaches.
export function paintSea(g, m, ts, B, bi, rnd) {
  const C = SEA[bi] || SEA[0], cols = m.cols, rows = m.rows;
  const wet = (x, y) => x < 0 || y < 0 || x >= cols || y >= rows ? null : m.isSea(x, y);
  // distance to land (in tiles, capped) for each water tile
  const D = new Float32Array(cols * rows).fill(9), Q = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (!wet(x, y)) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => wet(x + dx, y + dy) === false)) { D[y * cols + x] = 0; Q.push([x, y]); }
  }
  for (let i = 0; i < Q.length; i++) {
    const [x, y] = Q[i], d = D[y * cols + x];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (wet(nx, ny) && D[ny * cols + nx] > d + 1) { D[ny * cols + nx] = d + 1; Q.push([nx, ny]); } }
  }
  // the water itself
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (!wet(x, y)) continue;
    const d = Math.min(4, D[y * cols + x]);
    g.fillStyle = shade(C[0], 0.16 - d * 0.07); g.fillRect(x * ts - 0.5, y * ts - 0.5, ts + 1, ts + 1);
  }
  // soften the steps between depths
  for (let i = 0; i < cols * rows * 0.9; i++) {
    const x = rnd() * cols, y = rnd() * rows; if (!wet(Math.floor(x), Math.floor(y))) continue;
    const r = ts * (0.6 + rnd() * 1.1), gr = g.createRadialGradient(x * ts, y * ts, 0, x * ts, y * ts, r);
    gr.addColorStop(0, rgba(rnd() < 0.5 ? shade(C[0], 0.1) : shade(C[0], -0.12), 0.35)); gr.addColorStop(1, rgba(C[0], 0));
    g.fillStyle = gr; g.beginPath(); g.arc(x * ts, y * ts, r, 0, TAU); g.fill();
  }
  // shore: wet sand on the land side, a pale shallow band and surf on the water side
  const edges = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (wet(x, y) !== false) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (wet(x + dx, y + dy)) edges.push([x, y, dx, dy]);
  }
  const band = (x, y, dx, dy, w0, w1, c0, c1) => {   // a gradient strip along the tile edge facing (dx, dy)
    const ex = (x + 0.5 + dx * 0.5) * ts, ey = (y + 0.5 + dy * 0.5) * ts;
    const gr = g.createLinearGradient(ex - dx * w0 * ts, ey - dy * w0 * ts, ex + dx * w1 * ts, ey + dy * w1 * ts);
    gr.addColorStop(0, c0); gr.addColorStop(1, c1); g.fillStyle = gr;
    const ax = Math.min(ex - dx * w0 * ts, ex + dx * w1 * ts), ay = Math.min(ey - dy * w0 * ts, ey + dy * w1 * ts);
    if (dx) g.fillRect(ax, y * ts - ts * 0.08, (w0 + w1) * ts, ts * 1.16); else g.fillRect(x * ts - ts * 0.08, ay, ts * 1.16, (w0 + w1) * ts);
  };
  for (const [x, y, dx, dy] of edges) band(x, y, dx, dy, 0.5, 0.0, rgba(C[2], 0), rgba(C[2], 0.95));
  for (const [x, y, dx, dy] of edges) band(x, y, dx, dy, 0.0, 0.7, rgba(C[1], 0.85), rgba(C[1], 0));
  g.lineCap = 'round';
  for (const [x, y, dx, dy] of edges) {
    for (const [off, a, w] of [[0.06, 0.9, 0.05], [0.22, 0.45, 0.035]]) {
      g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = ts * w; g.beginPath();
      for (let i = 0; i <= 6; i++) {
        const u = -0.05 + i / 6 * 1.1, wob = Math.sin((x + y) * 3.1 + i * 1.7) * 0.04;
        const px = dx ? (x + 0.5 + dx * (0.5 + off + wob)) : x + u, py = dy ? (y + 0.5 + dy * (0.5 + off + wob)) : y + u;
        if (i) g.lineTo(px * ts, py * ts); else g.moveTo(px * ts, py * ts);
      }
      g.stroke();
    }
    // pebbles and shells on the sand
    if (rnd() < 0.6) { g.fillStyle = rnd() < 0.5 ? '#f4efe4' : shade(C[2], -0.25); g.beginPath(); g.ellipse((x + 0.5 + dx * 0.32 + (rnd() - 0.5) * 0.5 * (dy ? 1 : 0)) * ts, (y + 0.5 + dy * 0.32 + (rnd() - 0.5) * 0.5 * (dx ? 1 : 0)) * ts, ts * 0.04, ts * 0.028, rnd(), 0, TAU); g.fill(); }
  }
  // wave crests out on the open water
  for (let i = 0; i < cols * rows * 0.5; i++) {
    const x = rnd() * cols, y = rnd() * rows, t = Math.floor(x), u = Math.floor(y);
    if (!wet(t, u) || D[u * cols + t] < 1) continue;
    const w = ts * (0.12 + rnd() * 0.16);
    g.strokeStyle = `rgba(255,255,255,${0.25 + rnd() * 0.3})`; g.lineWidth = ts * 0.03;
    g.beginPath(); g.moveTo(x * ts - w, y * ts); g.quadraticCurveTo(x * ts, y * ts - w * 0.45, x * ts + w, y * ts); g.stroke();
  }
  // the sea lanes: a faint dotted wake where the ships will sail, with marker buoys at the turns
  for (const L of m.lanes || []) {
    g.setLineDash([ts * 0.12, ts * 0.18]); g.strokeStyle = L.bombard ? 'rgba(255,120,90,0.28)' : 'rgba(255,255,255,0.26)'; g.lineWidth = ts * 0.05;
    g.beginPath(); L.pts.forEach((p, i) => (i ? g.lineTo(p.x * ts, p.y * ts) : g.moveTo(p.x * ts, p.y * ts))); g.stroke(); g.setLineDash([]);
    for (let i = 1; i < L.pts.length - 1; i++) buoy(g, L.pts[i].x * ts + ts * 0.3, L.pts[i].y * ts - ts * 0.3, ts, L.bombard);
  }
  g.lineCap = 'butt';
}
function buoy(g, x, y, ts, red) {
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(x, y + ts * 0.06, ts * 0.09, ts * 0.04, 0, 0, TAU); g.fill();
  g.fillStyle = red ? '#c8432e' : '#e8c24a'; g.strokeStyle = INK; g.lineWidth = ts * 0.025;
  g.beginPath(); g.moveTo(x - ts * 0.06, y + ts * 0.05); g.lineTo(x, y - ts * 0.12); g.lineTo(x + ts * 0.06, y + ts * 0.05); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.ellipse(x, y + ts * 0.06, ts * 0.11, ts * 0.04, 0, 0, Math.PI); g.stroke();
}

// Landing beaches instead of war camps on a coast: a timber landing stage running out into the water where each road starts,
// with mooring posts and a heap of horde gear on the sand.
export function paintLandings(g, m, ts, B, bi) {
  for (const sp of m.spawns) {
    const x = Math.floor(sp.x), y = Math.floor(sp.y);
    const dir = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => m.isSea(x + dx, y + dy));
    if (!dir) continue;
    const [dx, dy] = dir, cx = sp.x * ts, cy = sp.y * ts;
    // planks out over the water
    g.save(); g.translate(cx, cy); g.rotate(Math.atan2(dy, dx));
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(ts * 0.25, -ts * 0.16, ts * 0.95, ts * 0.38);
    for (let i = 0; i < 7; i++) {
      g.fillStyle = i % 2 ? '#8a6238' : '#9c7344'; g.strokeStyle = INK; g.lineWidth = ts * 0.02;
      g.fillRect(ts * (0.25 + i * 0.13), -ts * 0.2, ts * 0.12, ts * 0.4); g.strokeRect(ts * (0.25 + i * 0.13), -ts * 0.2, ts * 0.12, ts * 0.4);
    }
    for (const s of [-1, 1]) for (const u of [0.4, 1.12]) { g.fillStyle = '#5b3d22'; g.beginPath(); g.arc(ts * u, s * ts * 0.23, ts * 0.05, 0, TAU); g.fill(); g.stroke(); }
    g.restore();
    // a skull banner on the beach behind it
    banner(g, cx - dx * ts * 0.1 + dy * ts * 0.42, cy - dy * ts * 0.1 + dx * ts * 0.42, ts);
  }
}

// ---------- December fields (v1.70.5): each map's own scenery ----------
// `m.decor` names the field's look: sky islands over an open void, a foundry with slag pools, a sunken city, a coral reef,
// an alpine pass, a desert and a sheep pasture. Painted once into the background cache like everything above, so a field's
// scenery costs nothing per frame. A tile of water is the void, the slag or the sea depending on the field.
const NO_FLOWERS = new Set(['foundry', 'sunken', 'reef', 'desert']);
function paintDecorGround(g, m, ts, B, bi, rnd, W, H) {
  const d = m.decor;
  if (d === 'foundry') {   // riveted iron floor plates
    g.strokeStyle = 'rgba(20,16,14,0.22)'; g.lineWidth = Math.max(1, ts * 0.025);
    for (let x = 0; x <= W; x += ts * 2) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y <= H; y += ts * 2) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.fillStyle = 'rgba(255,235,200,0.25)';
    for (let x = ts * 0.2; x < W; x += ts) for (let y = ts * 0.2; y < H; y += ts) if (rnd() < 0.5) { g.beginPath(); g.arc(x, y, ts * 0.03, 0, TAU); g.fill(); }
    // soot stains
    for (let i = 0; i < (W / ts) * m.rows * 0.08; i++) { const x = rnd() * W, y = rnd() * H, r = ts * (0.4 + rnd() * 0.8), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(20,14,12,0.25)'); gr.addColorStop(1, 'rgba(20,14,12,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  } else if (d === 'sunken') {   // the old plaza's flagstones under moss
    g.strokeStyle = 'rgba(40,60,56,0.22)'; g.lineWidth = Math.max(1, ts * 0.02);
    for (let y = 0; y < H; y += ts * 0.5) for (let x = ((y / (ts * 0.5)) % 2) * ts * 0.35; x < W; x += ts * 0.7) g.strokeRect(x, y, ts * 0.7, ts * 0.5);
    g.fillStyle = 'rgba(90,140,90,0.35)';
    for (let i = 0; i < (W / ts) * m.rows * 1.2; i++) { g.beginPath(); g.ellipse(rnd() * W, rnd() * H, ts * (0.08 + rnd() * 0.12), ts * 0.05, rnd() * 3, 0, TAU); g.fill(); }
  } else if (d === 'desert') {   // wind ripples in the sand
    g.strokeStyle = 'rgba(150,100,40,0.22)'; g.lineWidth = Math.max(1, ts * 0.03);
    for (let i = 0; i < (W / ts) * m.rows * 0.7; i++) { const x = rnd() * W, y = rnd() * H, w = ts * (0.3 + rnd() * 0.4); g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x, y - ts * 0.08, x + w, y); g.stroke(); }
  } else if (d === 'alpine') {   // scree and patches of old snow
    for (let i = 0; i < (W / ts) * m.rows * 0.5; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(120,120,110,0.5)' : 'rgba(170,165,150,0.5)'; g.beginPath(); g.arc(rnd() * W, rnd() * H, ts * (0.03 + rnd() * 0.03), 0, TAU); g.fill(); }
    for (let i = 0; i < (W / ts) * m.rows * 0.05; i++) { const x = rnd() * W, y = rnd() * H; g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.ellipse(x, y, ts * (0.25 + rnd() * 0.3), ts * 0.12, rnd(), 0, TAU); g.fill(); }
  } else if (d === 'reef') {   // wet sand and shells
    g.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < (W / ts) * m.rows * 0.6; i++) { g.beginPath(); g.arc(rnd() * W, rnd() * H, ts * 0.025, 0, TAU); g.fill(); }
  } else if (d === 'sky') {   // a light breeze over the island grass
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = Math.max(1, ts * 0.025); g.lineCap = 'round';
    for (let i = 0; i < (W / ts) * m.rows * 0.15; i++) { const x = rnd() * W, y = rnd() * H, w = ts * (0.3 + rnd() * 0.5); g.beginPath(); g.moveTo(x - w, y); g.bezierCurveTo(x - w * 0.3, y - ts * 0.1, x + w * 0.3, y + ts * 0.1, x + w, y); g.stroke(); }
    g.lineCap = 'butt';
  }
}

// Water on a December field: the open void under a sky island, foundry slag, the sea over a sunken city, a reef lagoon,
// a glacier stream or an oasis. Returns false when the field keeps ordinary ponds.
export function paintDecorWater(g, m, x, y, ts, rnd) {
  const d = m.decor, X = x * ts, Y = y * ts, cx = X + ts / 2, cy = Y + ts / 2;
  const wetAt = (a, b) => a < 0 || b < 0 || a >= m.cols || b >= m.rows || m.tileAt(a, b) === T.WATER;
  if (d === 'sky') {
    // the drop: pale sky, with the earth underside of an island hanging from the tile above
    const gr = g.createLinearGradient(X, Y, X, Y + ts);
    gr.addColorStop(0, '#cfe6f7'); gr.addColorStop(1, '#e7f2fb');
    g.fillStyle = gr; g.fillRect(X - 0.5, Y - 0.5, ts + 1, ts + 1);
    if (!wetAt(x, y - 1)) {   // an island's underside
      g.fillStyle = '#8a6a4a'; g.strokeStyle = INK; g.lineWidth = ts * 0.03;
      g.beginPath(); g.moveTo(X, Y); g.lineTo(X + ts, Y); g.lineTo(X + ts * 0.8, Y + ts * 0.22); g.lineTo(X + ts * 0.55, Y + ts * (0.3 + rnd() * 0.12)); g.lineTo(X + ts * 0.3, Y + ts * 0.2); g.lineTo(X + ts * 0.1, Y + ts * 0.26); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#6d5238'; g.beginPath(); g.moveTo(X + ts * 0.35, Y + ts * 0.05); g.lineTo(X + ts * 0.55, Y + ts * 0.25); g.lineTo(X + ts * 0.7, Y + ts * 0.06); g.closePath(); g.fill();
    }
    if (rnd() < 0.45) {   // a passing cloud
      const k = 0.6 + rnd() * 0.5, ox = cx + (rnd() - 0.5) * ts * 0.4, oy = cy + ts * 0.15;
      g.fillStyle = 'rgba(255,255,255,0.9)';
      for (const [dx, dy, r] of [[-0.18, 0, 0.16], [0, -0.06, 0.2], [0.2, 0, 0.15]]) { g.beginPath(); g.arc(ox + dx * ts * k, oy + dy * ts * k, r * ts * k, 0, TAU); g.fill(); }
    }
    // the island's edge: a lip of grass over the drop on each side
    g.strokeStyle = 'rgba(30,36,51,0.35)'; g.lineWidth = ts * 0.04;
    for (const [dx, dy, ax, ay, bx, by] of [[1, 0, 1, 0, 1, 1], [-1, 0, 0, 0, 0, 1], [0, 1, 0, 1, 1, 1]]) if (!wetAt(x + dx, y + dy)) { g.beginPath(); g.moveTo(X + ax * ts, Y + ay * ts); g.lineTo(X + bx * ts, Y + by * ts); g.stroke(); }
    return true;
  }
  if (d === 'foundry') {
    // slag: molten orange under a cracked black crust, brightest in the middle of the pool
    g.fillStyle = '#ff7a1a'; g.fillRect(X - 0.5, Y - 0.5, ts + 1, ts + 1);
    const gr = g.createRadialGradient(cx, cy, ts * 0.04, cx, cy, ts * 0.6); gr.addColorStop(0, '#ffe38a'); gr.addColorStop(0.55, '#ff9a2a'); gr.addColorStop(1, '#d2441a');
    g.fillStyle = gr; g.fillRect(X - 0.5, Y - 0.5, ts + 1, ts + 1);
    g.fillStyle = 'rgba(40,22,18,0.85)';
    for (let i = 0; i < 4; i++) {   // floating crust plates
      const px = X + rnd() * ts, py = Y + rnd() * ts, r = ts * (0.08 + rnd() * 0.1);
      g.beginPath(); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU, rr = r * (0.7 + rnd() * 0.5); if (k) g.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr); else g.moveTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr); } g.closePath(); g.fill();
    }
    // a scorched rim where the slag meets the floor
    g.strokeStyle = 'rgba(30,18,14,0.9)'; g.lineWidth = ts * 0.07;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!wetAt(x + dx, y + dy)) { g.beginPath(); if (dx) { const ex = X + (dx > 0 ? ts : 0); g.moveTo(ex, Y); g.lineTo(ex, Y + ts); } else { const ey = Y + (dy > 0 ? ts : 0); g.moveTo(X, ey); g.lineTo(X + ts, ey); } g.stroke(); }
    return true;
  }
  if (d === 'sunken' || d === 'reef') {
    // open sea, one body: deeper away from the shore, with ripples (and coral heads on the reef)
    let shore = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!wetAt(x + dx, y + dy)) shore++;
    g.fillStyle = shore ? (d === 'reef' ? '#4cc2c4' : '#3d8f9a') : (d === 'reef' ? '#2f9fb3' : '#2c6f80');
    g.fillRect(X - 0.5, Y - 0.5, ts + 1, ts + 1);
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = ts * 0.035;
    g.beginPath(); g.arc(cx - ts * 0.15 + rnd() * ts * 0.1, cy, ts * 0.12, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    if (d === 'reef' && rnd() < 0.5) {
      const col = ['#ff8a7a', '#ffb35c', '#e86aa6'][Math.floor(rnd() * 3)];
      g.fillStyle = col; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(cx + (rnd() - 0.5) * ts * 0.5, cy + (rnd() - 0.5) * ts * 0.5, ts * 0.05, 0, TAU); g.fill(); }
    }
    if (d === 'sunken' && rnd() < 0.18) {   // the top of a drowned column
      g.fillStyle = 'rgba(200,196,180,0.75)'; g.beginPath(); g.ellipse(cx, cy, ts * 0.16, ts * 0.1, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(30,36,51,0.4)'; g.lineWidth = ts * 0.02; g.stroke();
    }
    // foam where the sea meets dry stone
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = ts * 0.04;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!wetAt(x + dx, y + dy)) { g.beginPath(); if (dx) { const ex = X + (dx > 0 ? ts : 0) - dx * ts * 0.06; g.moveTo(ex, Y + ts * 0.1); g.lineTo(ex, Y + ts * 0.9); } else { const ey = Y + (dy > 0 ? ts : 0) - dy * ts * 0.06; g.moveTo(X + ts * 0.1, ey); g.lineTo(X + ts * 0.9, ey); } g.stroke(); }
    return true;
  }
  if (d === 'alpine' || d === 'desert') {
    // a glacier stream, or an oasis ringed with reeds
    g.fillStyle = d === 'alpine' ? '#a9dcef' : '#3fb5a8';
    roundRect(g, X + ts * 0.04, Y + ts * 0.04, ts * 0.92, ts * 0.92, ts * 0.3); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = ts * 0.04;
    g.beginPath(); g.arc(cx - ts * 0.12, cy, ts * 0.12, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    if (d === 'desert') { g.strokeStyle = '#4f7f2a'; g.lineWidth = ts * 0.035; for (let i = 0; i < 3; i++) { const a = rnd() * TAU, px = cx + Math.cos(a) * ts * 0.4, py = cy + Math.sin(a) * ts * 0.4; g.beginPath(); g.moveTo(px, py); g.lineTo(px + ts * 0.02, py - ts * 0.18); g.stroke(); } }
    else { g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.ellipse(cx + ts * 0.15, cy + ts * 0.15, ts * 0.12, ts * 0.05, 0.3, 0, TAU); g.fill(); }
    return true;
  }
  return false;
}

// What stands where a tree would on a December field.
export function drawDecorTree(g, cx, cy, ts, decor, r, bi) {
  g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.ellipse(cx + ts * 0.05, cy + ts * 0.3, ts * 0.3, ts * 0.1, 0, 0, TAU); g.fill();
  g.strokeStyle = INK; g.lineWidth = ts * 0.04; g.lineJoin = 'round';
  if (decor === 'foundry') {
    if (r < 0.5) {   // a smokestack
      g.fillStyle = '#6a4a3c'; g.fillRect(cx - ts * 0.12, cy - ts * 0.4, ts * 0.24, ts * 0.68); g.strokeRect(cx - ts * 0.12, cy - ts * 0.4, ts * 0.24, ts * 0.68);
      g.fillStyle = '#3a2a24'; g.fillRect(cx - ts * 0.15, cy - ts * 0.46, ts * 0.3, ts * 0.08); g.strokeRect(cx - ts * 0.15, cy - ts * 0.46, ts * 0.3, ts * 0.08);
      g.strokeStyle = 'rgba(30,36,51,0.35)'; g.lineWidth = ts * 0.02; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(cx - ts * 0.12, cy - ts * 0.4 + i * ts * 0.16); g.lineTo(cx + ts * 0.12, cy - ts * 0.4 + i * ts * 0.16); g.stroke(); }
      g.fillStyle = 'rgba(70,70,74,0.55)'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(cx + ts * (0.05 + i * 0.1), cy - ts * (0.55 + i * 0.12), ts * (0.08 + i * 0.03), 0, TAU); g.fill(); }
    } else gear(g, cx, cy - ts * 0.05, ts * 0.28, r);
    return;
  }
  if (decor === 'sunken') {   // a broken column, its foot in the moss
    g.fillStyle = '#c9c3ae'; g.fillRect(cx - ts * 0.12, cy - ts * (0.2 + r * 0.25), ts * 0.24, ts * (0.48 + r * 0.25)); g.strokeRect(cx - ts * 0.12, cy - ts * (0.2 + r * 0.25), ts * 0.24, ts * (0.48 + r * 0.25));
    g.strokeStyle = 'rgba(30,36,51,0.35)'; g.lineWidth = ts * 0.02; for (const dx of [-0.05, 0.03]) { g.beginPath(); g.moveTo(cx + dx * ts, cy - ts * (0.18 + r * 0.25)); g.lineTo(cx + dx * ts, cy + ts * 0.26); g.stroke(); }
    g.fillStyle = '#d8d2bc'; g.strokeStyle = INK; g.lineWidth = ts * 0.035; g.fillRect(cx - ts * 0.18, cy + ts * 0.22, ts * 0.36, ts * 0.08); g.strokeRect(cx - ts * 0.18, cy + ts * 0.22, ts * 0.36, ts * 0.08);
    g.fillStyle = '#5f9a5a'; g.beginPath(); g.ellipse(cx - ts * 0.08, cy + ts * 0.18, ts * 0.12, ts * 0.05, 0, 0, TAU); g.fill();
    return;
  }
  if (decor === 'reef') {   // a coral fan
    const col = r < 0.33 ? '#ff7f6e' : r < 0.66 ? '#ffb057' : '#e46aa4';
    g.strokeStyle = col; g.lineCap = 'round';
    const branch = (x, y, a, len, depth) => { const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len; g.lineWidth = ts * 0.05 * (depth + 1) / 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); if (depth > 0) { branch(x2, y2, a - 0.45, len * 0.7, depth - 1); branch(x2, y2, a + 0.45, len * 0.7, depth - 1); } };
    branch(cx, cy + ts * 0.25, -Math.PI / 2, ts * 0.22, 2);
    g.lineCap = 'butt';
    return;
  }
  if (decor === 'desert') {   // a saguaro, or a dry thorn bush
    if (r < 0.6) {
      g.fillStyle = '#6f9a45';
      roundRect(g, cx - ts * 0.09, cy - ts * 0.4, ts * 0.18, ts * 0.68, ts * 0.09); g.fill(); g.stroke();
      roundRect(g, cx + ts * 0.06, cy - ts * 0.12, ts * 0.2, ts * 0.08, ts * 0.04); g.fill(); g.stroke();
      roundRect(g, cx + ts * 0.18, cy - ts * 0.3, ts * 0.08, ts * 0.22, ts * 0.04); g.fill(); g.stroke();
      roundRect(g, cx - ts * 0.24, cy - ts * 0.02, ts * 0.17, ts * 0.08, ts * 0.04); g.fill(); g.stroke();
      roundRect(g, cx - ts * 0.24, cy - ts * 0.2, ts * 0.08, ts * 0.2, ts * 0.04); g.fill(); g.stroke();
    } else {
      g.strokeStyle = '#7a5a36'; g.lineWidth = ts * 0.03;
      for (let i = 0; i < 7; i++) { const a = -Math.PI * (0.15 + i * 0.1); g.beginPath(); g.moveTo(cx, cy + ts * 0.2); g.lineTo(cx + Math.cos(a) * ts * 0.3, cy + ts * 0.2 + Math.sin(a) * ts * 0.3); g.stroke(); }
    }
    return;
  }
  if (decor === 'sky') {   // a blossom tree, light as the air it grows in
    g.fillStyle = '#7a5a46'; g.fillRect(cx - ts * 0.04, cy, ts * 0.08, ts * 0.28); g.strokeRect(cx - ts * 0.04, cy, ts * 0.08, ts * 0.28);
    const pink = r < 0.5 ? '#f6b8cc' : '#fbe3ec', deep = r < 0.5 ? '#e48aa8' : '#f3c0d2';
    g.fillStyle = pink;
    for (const [dx, dy, rr] of [[-0.15, -0.08, 0.17], [0.15, -0.08, 0.17], [0, -0.2, 0.2]]) { g.beginPath(); g.arc(cx + dx * ts, cy + dy * ts, rr * ts, 0, TAU); g.fill(); g.stroke(); }
    g.beginPath(); g.arc(cx - ts * 0.15, cy - ts * 0.08, 0.15 * ts, 0, TAU); g.arc(cx + ts * 0.15, cy - ts * 0.08, 0.15 * ts, 0, TAU); g.arc(cx, cy - ts * 0.2, 0.18 * ts, 0, TAU); g.fill();
    g.fillStyle = deep; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(cx + (Math.sin(r * 40 + i * 2) * 0.2) * ts, cy - ts * (0.1 + 0.05 * i), ts * 0.035, 0, TAU); g.fill(); }
    return;
  }
  if (decor === 'pasture') {   // a hedgerow bush
    g.fillStyle = '#4f8f3a';
    for (const [dx, dy, rr] of [[-0.18, 0.05, 0.16], [0.18, 0.05, 0.16], [0, -0.06, 0.2]]) { g.beginPath(); g.arc(cx + dx * ts, cy + dy * ts, rr * ts, 0, TAU); g.fill(); g.stroke(); }
    g.beginPath(); g.arc(cx - ts * 0.18, cy + ts * 0.05, 0.14 * ts, 0, TAU); g.arc(cx + ts * 0.18, cy + ts * 0.05, 0.14 * ts, 0, TAU); g.arc(cx, cy - ts * 0.06, 0.18 * ts, 0, TAU); g.fill();
    g.fillStyle = r < 0.5 ? '#ffffff' : '#ff9ab8'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(cx + (i - 1) * ts * 0.14, cy - ts * (0.02 + (i % 2) * 0.1), ts * 0.03, 0, TAU); g.fill(); }
    return;
  }
  // alpine: a tall pine with snow on its shoulders
  drawTreeV2(g, cx, cy, ts, 2, r);
}
function gear(g, cx, cy, R, r) {
  g.fillStyle = r < 0.75 ? '#8d8a84' : '#b08d4a'; g.strokeStyle = INK; g.lineWidth = R * 0.12;
  g.beginPath();
  for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, rr = i % 2 ? R * 0.78 : R; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.8); }
  g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#3a3432'; g.beginPath(); g.ellipse(cx, cy, R * 0.28, R * 0.22, 0, 0, TAU); g.fill();
}
// Props of the December fields.
function sheep(g, x, y, ts) {
  g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(x, y + ts * 0.14, ts * 0.2, ts * 0.06, 0, 0, TAU); g.fill();
  g.strokeStyle = INK; g.lineWidth = ts * 0.03;
  g.fillStyle = '#3a3432'; g.fillRect(x - ts * 0.1, y + ts * 0.02, ts * 0.04, ts * 0.12); g.fillRect(x + ts * 0.06, y + ts * 0.02, ts * 0.04, ts * 0.12);
  g.fillStyle = '#f4f1ea'; for (const [dx, dy] of [[-0.08, 0], [0.04, -0.03], [0.1, 0.02], [-0.02, 0.04]]) { g.beginPath(); g.arc(x + dx * ts, y + dy * ts, ts * 0.09, 0, TAU); g.fill(); }
  g.beginPath(); g.ellipse(x, y, ts * 0.17, ts * 0.11, 0, 0, TAU); g.stroke();
  g.fillStyle = '#3a3432'; g.beginPath(); g.ellipse(x + ts * 0.19, y - ts * 0.04, ts * 0.06, ts * 0.05, 0, 0, TAU); g.fill();
}
function anvil(g, x, y, ts) {
  g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(x, y + ts * 0.16, ts * 0.24, ts * 0.06, 0, 0, TAU); g.fill();
  g.fillStyle = '#4a4a50'; g.strokeStyle = INK; g.lineWidth = ts * 0.03;
  g.beginPath(); g.moveTo(x - ts * 0.22, y - ts * 0.08); g.lineTo(x + ts * 0.14, y - ts * 0.08); g.lineTo(x + ts * 0.24, y - ts * 0.02); g.lineTo(x + ts * 0.06, y); g.lineTo(x + ts * 0.06, y + ts * 0.08); g.lineTo(x + ts * 0.12, y + ts * 0.14); g.lineTo(x - ts * 0.14, y + ts * 0.14); g.lineTo(x - ts * 0.08, y + ts * 0.08); g.lineTo(x - ts * 0.08, y); g.closePath(); g.fill(); g.stroke();
}
function amphora(g, x, y, ts) {
  g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(x, y + ts * 0.16, ts * 0.14, ts * 0.05, 0, 0, TAU); g.fill();
  g.fillStyle = '#c07a4a'; g.strokeStyle = INK; g.lineWidth = ts * 0.03;
  g.beginPath(); g.moveTo(x - ts * 0.04, y - ts * 0.2); g.quadraticCurveTo(x - ts * 0.16, y, x - ts * 0.04, y + ts * 0.16); g.lineTo(x + ts * 0.04, y + ts * 0.16); g.quadraticCurveTo(x + ts * 0.16, y, x + ts * 0.04, y - ts * 0.2); g.closePath(); g.fill(); g.stroke();
}
function crystal(g, x, y, ts) {
  g.fillStyle = 'rgba(0,0,0,0.15)'; g.beginPath(); g.ellipse(x, y + ts * 0.14, ts * 0.16, ts * 0.05, 0, 0, TAU); g.fill();
  g.strokeStyle = INK; g.lineWidth = ts * 0.025;
  for (const [dx, h, c] of [[-0.07, 0.3, '#b9e4ff'], [0.06, 0.22, '#e0c8ff']]) { g.fillStyle = c; g.beginPath(); g.moveTo(x + dx * ts - ts * 0.05, y + ts * 0.12); g.lineTo(x + dx * ts, y + ts * 0.12 - h * ts); g.lineTo(x + dx * ts + ts * 0.05, y + ts * 0.12); g.closePath(); g.fill(); g.stroke(); }
}
function cairn(g, x, y, ts) {
  g.strokeStyle = INK; g.lineWidth = ts * 0.025;
  for (const [dy, w] of [[0.1, 0.14], [0, 0.1], [-0.08, 0.07]]) { g.fillStyle = '#9a968c'; g.beginPath(); g.ellipse(x, y + dy * ts, w * ts, w * ts * 0.6, 0, 0, TAU); g.fill(); g.stroke(); }
}
function bones(g, x, y, ts) {
  g.fillStyle = '#efe6d2'; g.strokeStyle = INK; g.lineWidth = ts * 0.025;
  g.beginPath(); g.ellipse(x, y, ts * 0.1, ts * 0.08, 0, 0, TAU); g.fill(); g.stroke();
  g.fillStyle = '#3a3432'; for (const dx of [-0.035, 0.035]) { g.beginPath(); g.arc(x + dx * ts, y - ts * 0.01, ts * 0.018, 0, TAU); g.fill(); }
  g.strokeStyle = '#efe6d2'; g.lineWidth = ts * 0.035; g.beginPath(); g.moveTo(x - ts * 0.2, y + ts * 0.12); g.lineTo(x + ts * 0.18, y + ts * 0.06); g.stroke();
}
function starfish(g, x, y, ts) {
  g.fillStyle = '#ff9a5a'; g.strokeStyle = INK; g.lineWidth = ts * 0.02; g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? ts * 0.04 : ts * 0.11; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  g.closePath(); g.fill(); g.stroke();
}
const DECOR_PROPS = {
  foundry: [[anvil, 3], [crate, 2], [barrels, 3], [(g, x, y, ts) => gear(g, x, y, ts * 0.14, 0.2), 2]],
  sunken: [[amphora, 3], [(g, x, y, ts) => drawDecorTree(g, x, y, ts * 0.6, 'sunken', 0.2), 2], [barrels, 1]],
  reef: [[starfish, 3], [amphora, 1], [(g, x, y, ts) => drawDecorTree(g, x, y, ts * 0.6, 'reef', 0.8), 2]],
  sky: [[crystal, 3], [(g, x, y, ts) => postBanner(g, x, y, ts, '#f08aa8'), 2], [(g, x, y, ts) => postBanner(g, x, y, ts, '#7ab8d8'), 1]],
  alpine: [[cairn, 3], [(g, x, y, ts) => postBanner(g, x, y, ts, '#b8233a'), 1], [fence, 1], [crate, 1]],
  desert: [[bones, 3], [amphora, 2], [(g, x, y, ts) => postBanner(g, x, y, ts, '#c9752a'), 1]],
  pasture: [[sheep, 6], [haystack, 3], [fence, 3], [cart, 1]],
};

// A foundry's slick road: an iron conveyor belt, its chevrons pointing the way the road runs (from the road's own points).
export function paintConveyor(g, m, x, y, ts) {
  let dir = [1, 0];
  for (const p of m.paths) for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], minX = Math.min(a.x, b.x) - 0.5, maxX = Math.max(a.x, b.x) + 0.5, minY = Math.min(a.y, b.y) - 0.5, maxY = Math.max(a.y, b.y) + 0.5;
    if (x + 0.5 > minX && x + 0.5 < maxX && y + 0.5 > minY && y + 0.5 < maxY) { dir = [Math.sign(b.x - a.x), Math.sign(b.y - a.y)]; break; }
  }
  const X = x * ts, Y = y * ts, cx = X + ts / 2, cy = Y + ts / 2, horiz = dir[0] !== 0;
  g.fillStyle = '#3a3a40'; g.strokeStyle = INK; g.lineWidth = ts * 0.04;
  if (horiz) { g.fillRect(X - 0.5, cy - ts * 0.36, ts + 1, ts * 0.72); g.beginPath(); g.moveTo(X, cy - ts * 0.36); g.lineTo(X + ts, cy - ts * 0.36); g.moveTo(X, cy + ts * 0.36); g.lineTo(X + ts, cy + ts * 0.36); g.stroke(); }
  else { g.fillRect(cx - ts * 0.36, Y - 0.5, ts * 0.72, ts + 1); g.beginPath(); g.moveTo(cx - ts * 0.36, Y); g.lineTo(cx - ts * 0.36, Y + ts); g.moveTo(cx + ts * 0.36, Y); g.lineTo(cx + ts * 0.36, Y + ts); g.stroke(); }
  // rollers, then the chevrons
  g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = ts * 0.03;
  for (let k = 0; k < 4; k++) { const u = (k + 0.5) / 4; g.beginPath(); if (horiz) { g.moveTo(X + u * ts, cy - ts * 0.3); g.lineTo(X + u * ts, cy + ts * 0.3); } else { g.moveTo(cx - ts * 0.3, Y + u * ts); g.lineTo(cx + ts * 0.3, Y + u * ts); } g.stroke(); }
  g.strokeStyle = '#f2b33d'; g.lineWidth = ts * 0.07; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const off of [-0.2, 0.2]) {
    const tipX = cx + dir[0] * (off + 0.1) * ts, tipY = cy + dir[1] * (off + 0.1) * ts, bx = cx + dir[0] * (off - 0.08) * ts, by = cy + dir[1] * (off - 0.08) * ts, nx = -dir[1] * ts * 0.17, ny = dir[0] * ts * 0.17;
    g.beginPath(); g.moveTo(bx + nx, by + ny); g.lineTo(tipX, tipY); g.lineTo(bx - nx, by - ny); g.stroke();
  }
  g.lineCap = 'butt';
}
