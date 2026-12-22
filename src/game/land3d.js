// The country around the battlefield: rolling ground that the board sits in, a river, patchwork fields and hedges, woods,
// and the dressing that replaces a hard board edge (dry-stone wall fragments, boulders, bushes, tufts and flowers).
// Everything is instanced: about a dozen draw calls for the lot. Built from a seeded generator; visual only.
import { Builder, rngOf, sway, broadleaf, pine, deadTree, cactus, stack, column, bush, rock, tuft, posy, dryWall } from './flora3d.js';
import { countryTile } from './ground3d.js';
import { waterMaterial } from './water3d.js';
import { shade } from './draw-util.js';

const TAU = Math.PI * 2;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function valueNoise(seed) {
  const h = (x, y) => { let n = (x * 374761393 + y * 668265263 + seed) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  return (x, y) => { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); return (h(ix, iy) * (1 - u) + h(ix + 1, iy) * u) * (1 - v) + (h(ix, iy + 1) * (1 - u) + h(ix + 1, iy + 1) * u) * v; };
}

// An instanced mesh filled from a list of [x, y, z, scale, spin, tint, stretch].
function place(THREE, grp, geo, mat, list, shadows = false) {
  if (!list.length) { geo.dispose(); mat.dispose(); return null; }
  const im = new THREE.InstancedMesh(geo, mat, list.length), mx = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3(), white = new THREE.Color(1, 1, 1);
  list.forEach(([x, y, z, sc, spin = 0, tint = white, sy = 1], i) => {
    q.setFromAxisAngle(up, spin); mx.compose(v.set(x, y, z), q, s.set(sc, sc * sy, sc)); im.setMatrixAt(i, mx); im.setColorAt(i, tint);
  });
  im.castShadow = shadows; im.receiveShadow = shadows; im.frustumCulled = false;
  grp.add(im);
  return im;
}

export function buildLand(THREE, grp, { map: m, look: L, quality, wetAt, village, time, dim, rnd }) {
  const cols = m.cols, rows = m.rows, low = quality === 'low', full = quality === 'high';
  const dens = low ? 0.35 : full ? 1 : 0.65;
  const noise = valueNoise(4211), n2 = valueNoise(977);
  const floating = !!L.floating, drowned = !!L.drowned, built = L.key === 'foundry';
  const outside = (x, z) => Math.hypot(Math.max(0, -x, x - cols), Math.max(0, -z, z - rows));
  const seaNear = m.sea ? (x, z) => wetAt(x, z, 2) : () => false;
  // the river winding behind the field
  const river = !floating && !drowned && !built && !m.sea;
  const riverZ = (x) => -15 + Math.sin(x * 0.17) * 1.7 + Math.sin(x * 0.061 + 2) * 2.4;
  const flat = (x, z) => (village ? 1 - smooth(4.5, 7.5, Math.hypot(x - village.x, z - village.z)) : 0);
  const height = (x, z) => {
    const d = outside(x, z);
    if (d <= 0.6) return -0.012;
    let h = (noise(x * 0.11, z * 0.11) - 0.42) * 2.6 * smooth(2.5, 12, d) + (n2(x * 0.035, z * 0.035) - 0.3) * 9 * smooth(16, 60, d);
    h += (noise(x * 0.7, z * 0.7) - 0.5) * 0.16 * smooth(0.7, 2.5, d);
    h += smooth(0.6, 1.3, d) * (1 - smooth(1.4, 2.8, d)) * 0.1;                       // a low grassy bank round the field
    h *= 1 - flat(x, z);
    if (z > rows) h = Math.min(h, 0.05 + d * 0.015) * (h > 0 ? 0.6 : 1);              // nothing rises between you and the field
    h = Math.max(h, -0.3);
    if (river) h = h * smooth(1.4, 4, Math.abs(z - riverZ(x))) - (1 - smooth(0.6, 1.5, Math.abs(z - riverZ(x)))) * 0.34;
    return h - 0.012;
  };

  // ---------- the ground ----------
  const fieldCols = L.fields.map((c) => new THREE.Color(c)), base = new THREE.Color(L.grass);
  const rel = (c, k = 1) => [c.r / base.r * k, c.g / base.g * k, c.b / base.b * k];   // vertex colour = wanted / painted
  const fieldAt = (x, z) => {   // patchwork beyond the river or the hamlet
    if (L.key === 'ash' || built || floating) return null;
    const u = (x + Math.sin(z * 0.13) * 2) / 7.5, v = (z + Math.sin(x * 0.11) * 2) / 5.5;
    if (z > -13.5 && Math.abs(x - cols / 2) < cols / 2 + 13) return null;
    if (outside(x, z) < 11) return null;
    const i = Math.floor(u), j = Math.floor(v), k = Math.abs(Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) % 9;
    if (k >= fieldCols.length) return null;
    return { c: fieldCols[k], row: k < 3, u: u - i, v: v - j, i, j };
  };
  if (!floating) {
    const xs = [], zs = [];
    const axis = (arr, lo, hi) => { for (let x = lo - 150; x < lo - 34; x += 9) arr.push(x); for (let x = lo - 34; x < hi + 34; x += low ? 1.9 : full ? 1.25 : 1.6) arr.push(x); for (let x = hi + 34; x <= hi + 150; x += 9) arr.push(x); };
    axis(xs, 0, cols); axis(zs, -8, rows - 8 + 0.001);
    const nx = xs.length, nz = zs.length, pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
    const tmp = new THREE.Color(), sand = new THREE.Color(L.dry).lerp(new THREE.Color(L.dirt), 0.35), dirt = new THREE.Color(L.dirt), hi = new THREE.Color(L.grass3), lo = new THREE.Color(L.grass2);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = xs[i], z = zs[j], o = (j * nx + i) * 3;
      let y = height(x, z);
      if (m.sea && wetAt(x, z, 0.35)) y = -0.7;
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
      uv[(j * nx + i) * 2] = x / 8; uv[(j * nx + i) * 2 + 1] = -z / 8;
      const d = outside(x, z), far = smooth(0.5, 3, d), w = noise(x * 0.19 + 7, z * 0.19);
      tmp.copy(base).lerp(w > 0.5 ? hi : lo, Math.min(1, Math.abs(w - 0.5) * 2.6) * far);
      let k = 1 + (n2(x * 0.3, z * 0.3) - 0.5) * 0.16 * far + Math.max(-0.1, Math.min(0.14, y * 0.05));
      const f = fieldAt(x, z);
      if (f) { tmp.copy(f.c).lerp(base, 0.3); if (f.u < 0.09 || f.v < 0.12) { tmp.lerp(lo, 0.6); k *= 0.82; } else if (f.row && Math.floor((z + x * 0.2) * 1.5) % 2) k *= 0.88; }
      if (river) { const r = Math.abs(z - riverZ(x)); if (r < 2) tmp.lerp(sand, (1 - smooth(1, 2, r))); }
      if (m.sea) { let near = wetAt(x, z, 1.1); if (near) { tmp.copy(sand).lerp(new THREE.Color('#f0d8a0'), 0.55); k = wetAt(x, z, 0.3) ? 0.8 : 1.05; } }
      if (L.key === 'foundry' && d > 0.8) { const plate = (Math.floor(x / 2.5) + Math.floor(z / 2.5)) % 2; tmp.lerp(dirt, plate ? 0.35 : 0.05); if (Math.abs(x % 2.5) < 0.4 || Math.abs(z % 2.5) < 0.4) k *= 0.8; }
      if (drowned && d > 0.7 + noise(x * 0.45, z * 0.45 + 9) * 2.4) y = -0.6, pos[o + 1] = y;
      const c3 = rel(tmp, k);
      col[o] = c3[0]; col[o + 1] = c3[1]; col[o + 2] = c3[2];
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const tex = new THREE.CanvasTexture(countryTile(L)); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8;
    const land = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, vertexColors: true }));
    land.receiveShadow = true; land.frustumCulled = false; grp.add(land);
  }

  // ---------- the river (or, round a drowned city, the flood itself) ----------
  if (river) {
    const pos = [], edge = [], idx = [];
    const n = 90;
    for (let i = 0; i <= n; i++) {
      const x = cols / 2 - 80 + i * 160 / n, z = riverZ(x), w = 1.15 + noise(x * 0.2, 3) * 0.5;
      pos.push(x, -0.14, z - w, x, -0.14, z + w); edge.push(-1, 1);
      if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1)); geo.setIndex(idx);
    const water = new THREE.Mesh(geo, waterMaterial(THREE, L, 'ribbon', { time, dim, cols, rows })); water.renderOrder = 3; water.frustumCulled = false; grp.add(water);
    // a humpbacked stone bridge
    const b = new Builder(THREE), bx = cols * 0.55, bz = riverZ(bx);
    for (let i = -4; i <= 4; i++) { const y = 0.34 * (1 - (i / 4.6) ** 2); b.box(bx, y - 0.12, bz + i * 0.4, 1.0, 0.16, 0.42, i % 2 ? L.kerb : shade(L.kerb, -0.12)); for (const s of [-1, 1]) b.box(bx + s * 0.52, y, bz + i * 0.4, 0.12, 0.2, 0.42, shade(L.kerb, -0.25)); }
    const br = new THREE.Mesh(b.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })); br.castShadow = br.receiveShadow = true; grp.add(br);
  }
  if (drowned) {
    const sea = new THREE.Mesh(new THREE.RingGeometry(1, 2, 4), waterMaterial(THREE, L, 'sheet', { time, dim, alpha: 0.9, cols, rows }));
    const geo = new THREE.BufferGeometry(), o = 0.5, F = 200;
    const q = (x0, z0, x1, z1) => [x0, 0, z0, x0, 0, z1, x1, 0, z0, x1, 0, z0, x0, 0, z1, x1, 0, z1];
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...q(-F, -F, F, -o), ...q(-F, rows + o, F, F), ...q(-F, -o, -o, rows + o), ...q(cols + o, -o, F, rows + o)], 3));
    sea.geometry.dispose(); sea.geometry = geo; sea.position.y = -0.1; sea.renderOrder = 3; sea.frustumCulled = false; grp.add(sea);
  }

  // ---------- planting ----------
  const tint = (v = 0.16) => { const k = 1 - v / 2 + rnd() * v; return new THREE.Color(k * (0.96 + rnd() * 0.08), k, k * (0.94 + rnd() * 0.1)); };
  const free = (x, z, pad = 1) => !wetAt(x, z, pad) && !(river && Math.abs(z - riverZ(x)) < 1.5 + pad * 0.4) && !(village && Math.hypot(x - village.x, z - village.z) < 6.4) && !(drowned && outside(x, z) > 2) && !floating;
  const lambert = (o = {}) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });

  // woods: clumped by noise, thinned near the field and kept out of the foreground
  const kinds = L.key === 'ash' ? [() => deadTree(THREE, L, true), () => deadTree(THREE, L, false), () => deadTree(THREE, L, false)]
    : L.key === 'frost' || L.key === 'shadow' ? [() => pine(THREE, L, 0, L.key === 'frost'), () => pine(THREE, L, 1, L.key === 'frost'), () => broadleaf(THREE, L, 2)]
      : L.key === 'dunes' ? [() => cactus(THREE), () => broadleaf(THREE, L, 2), () => rock(THREE, L, 4)]
        : L.key === 'foundry' ? [() => stack(THREE), () => stack(THREE), () => deadTree(THREE, L, false)]
          : L.key === 'sunken' ? [() => column(THREE, L), () => broadleaf(THREE, L, 0), () => broadleaf(THREE, L, 2)]
            : [() => broadleaf(THREE, L, 0), () => broadleaf(THREE, L, 1), () => pine(THREE, L, 0)];
  const woods = [[], [], []];
  const want = Math.round((L.key === 'dunes' || built ? 90 : 360) * dens);
  for (let n = 0, tries = 0; n < want && tries < 9000; tries++) {
    const x = cols / 2 + (rnd() - 0.5) * 130, z = -62 + rnd() * (rows + 74), d = outside(x, z);
    if (d < 3.2 || !free(x, z, 1.5) || (z > rows && Math.abs(x - cols / 2) < cols * 0.85)) continue;
    const wood = noise(x * 0.14 + 31, z * 0.14);
    if (wood < 0.5 && rnd() > 0.08) continue;
    if (fieldAt(x, z) && rnd() < 0.85) continue;
    const k = noise(x * 0.09, z * 0.09 + 50) > 0.55 ? 2 : rnd() < 0.5 ? 0 : 1;
    woods[k].push([x, height(x, z) - 0.03, z, 0.7 + rnd() * 0.75 + (d > 20 ? 0.35 : 0), rnd() * TAU, tint(0.3)]);
    n++;
  }
  woods.forEach((list, k) => place(THREE, grp, kinds[k](), sway(lambert(), 0.02, 'wood'), list));

  // everything low: bushes, boulders, walls, tufts, flowers
  const bushes = [[], []], rocks = [[], []], walls = [], tufts = [], flowers = [];
  const around = (u, off) => {   // a point `off` tiles outside the board, u in 0..1 round its rim
    const P = 2 * (cols + rows), s = u * P;
    if (s < cols) return [s, -off, 0]; if (s < cols + rows) return [cols + off, s - cols, Math.PI / 2];
    if (s < 2 * cols + rows) return [2 * cols + rows - s, rows + off, 0]; return [-off, P - s, Math.PI / 2];
  };
  if (!floating) {
    // dry-stone wall fragments, with gaps, along the back and sides; only stubs in front
    const P = 2 * (cols + rows);
    for (let s = rnd() * 2; s < P;) {
      const run = 1 + Math.floor(rnd() * 3), front = s >= cols + rows && s < 2 * cols + rows;
      if (!front || rnd() < 0.35) for (let i = 0; i < (front ? 1 : run); i++) {
        const [x, z, rot] = around(((s + i) % P) / P, 0.55 + Math.sin(s) * 0.12);
        const nearKeep = Math.hypot(x - m.castle.x, z - m.castle.y) < 2.2;
        if (!nearKeep && free(x, z, 0.3)) walls.push([x, height(x, z) - 0.02, z, 1, rot + (rnd() - 0.5) * 0.16, tint(0.14), front ? 0.7 : 1]);
      }
      s += run + 1.2 + rnd() * 3.5;
    }
    // boulders and bushes heaped against the rim, bigger clumps at the corners
    const rim = Math.round((cols + rows) * 2.1 * Math.max(0.5, dens));
    for (let i = 0; i < rim; i++) {
      const u = (i + rnd() * 0.8) / rim, off = 0.35 + rnd() * rnd() * 2.2, [x, z] = around(u, off), front = z > rows + 0.2;
      if (!free(x, z, 0.3) || Math.hypot(x - m.castle.x, z - m.castle.y) < 1.9) continue;
      const corner = Math.min(Math.abs(x), Math.abs(x - cols)) + Math.min(Math.abs(z), Math.abs(z - rows)) < 2.2;
      const s0 = (0.45 + rnd() * 0.6) * (corner ? 1.45 : 1) * (front ? 0.62 : 1);
      if (rnd() < 0.45) rocks[i % 2].push([x, height(x, z) - 0.04, z, s0, rnd() * TAU, tint(0.2), 0.8 + rnd() * 0.4]);
      else bushes[i % 2].push([x, height(x, z) - 0.04, z, s0, rnd() * TAU, tint(0.22)]);
    }
    // hedgerows between the far fields, and odd bushes across the country
    for (let i = 0, n = 0; i < 4000 && n < 240 * dens; i++) {
      const x = cols / 2 + (rnd() - 0.5) * 90, z = -46 + rnd() * 38, f = fieldAt(x, z);
      if (!f || !free(x, z, 1) || !(f.u < 0.09 || f.v < 0.11)) continue;
      bushes[0].push([x, height(x, z) - 0.05, z, 0.9 + rnd() * 0.5, rnd() * TAU, tint(0.2)]); n++;
    }
    for (let i = 0, n = 0; i < 3000 && n < 90 * dens; i++) {
      const x = cols / 2 + (rnd() - 0.5) * (cols + 30), z = -12 + rnd() * (rows + 22), d = outside(x, z);
      if (d < 1.8 || !free(x, z, 0.5)) continue;
      (rnd() < 0.3 ? rocks : bushes)[n % 2].push([x, height(x, z) - 0.05, z, (0.35 + rnd() * 0.6) * (z > rows ? 0.7 : 1), rnd() * TAU, tint(0.22)]); n++;
    }
    // tufts and flower drifts: thick by the rim and across the foreground
    const nt = Math.round((built ? 450 : 2100) * dens);
    for (let i = 0, n = 0; i < nt * 3 && n < nt; i++) {
      let x, z;
      if (i % 3 === 0) [x, z] = around(rnd(), 0.02 + rnd() * rnd() * 1.6);
      else if (i % 3 === 1) { x = cols / 2 + (rnd() - 0.5) * (cols + 12); z = rows + 0.15 + rnd() * rnd() * 7; }
      else { x = -9 + rnd() * (cols + 18); z = -9 + rnd() * (rows + 18); }
      if (outside(x, z) <= 0 || !free(x, z, 0.15)) continue;
      tufts.push([x, height(x, z), z, (0.6 + rnd() * 0.75) * (z > rows ? 0.72 : 1), rnd() * TAU, tint(0.3)]); n++;
    }
    const nf = Math.round((L.key === 'ash' || built ? 0 : L.key === 'dunes' || L.key === 'frost' ? 120 : 520) * dens), petals = L.flowers.map((c) => new THREE.Color(c));
    for (let i = 0; i < nf;) {
      const front = rnd() < 0.6;
      let cx, cz; if (front) { cx = cols / 2 + (rnd() - 0.5) * (cols + 10); cz = rows + 0.3 + rnd() * rnd() * 5; } else[cx, cz] = around(rnd(), 0.3 + rnd() * 2.5);
      const c = petals[Math.floor(rnd() * petals.length)], k = 3 + Math.floor(rnd() * 7);
      for (let j = 0; j < k; j++, i++) {
        const x = cx + (rnd() - 0.5) * 0.9, z = cz + (rnd() - 0.5) * 0.7;
        if (outside(x, z) > 0.05 && free(x, z, 0.1)) flowers.push([x, height(x, z), z, 0.8 + rnd() * 0.6, rnd() * TAU, c]);
      }
    }
  }
  const flat2 = () => lambert({ flatShading: true });
  bushes.forEach((list, k) => place(THREE, grp, bush(THREE, L, k, k && L.key !== 'ash' && !built ? L.flowers[k] || L.flowers[0] : null), sway(lambert(), 0.05, 'bush'), list, k === 1));
  rocks.forEach((list, k) => place(THREE, grp, rock(THREE, L, k), flat2(), list, true));
  place(THREE, grp, dryWall(THREE, L, 0), flat2(), walls, true);
  for (const im of [
    place(THREE, grp, tuft(THREE, shade(L.grass2, -0.14), shade(L.grass3, 0.12)), sway(lambert({ side: THREE.DoubleSide }), 0.9, 'tuft'), tufts),
    place(THREE, grp, posy(THREE), sway(lambert(), 0.9, 'posy'), flowers),
  ]) if (im) im.userData.detail = true;   // hidden in low-power mode
  return { height, riverZ: river ? riverZ : null };
}
