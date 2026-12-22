// Hand-made-looking trees, bushes, rocks, tufts and flowers for the 3D view. Each kind is one geometry with its colours in
// the vertices (dark underside, sunlit crown), drawn instanced; crowns are clumps of soft lobes rather than single balls.
const TAU = Math.PI * 2;

export const rngOf = (seed) => { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// ---------- wind ----------
// One clock for every swaying plant: a vertex leans by the square of its height, so trunks barely move and crowns sway.
export const WIND = { value: 0 };
export function sway(mat, amp, key) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      {
        vec4 wq = modelMatrix * mvPosition;
        float hh = max(0.0, wq.y);
        float gust = 0.55 + 0.45 * sin(uWind * 0.31 + wq.x * 0.045 - wq.z * 0.03);
        float a = hh * hh * ${amp.toFixed(4)} * gust;
        mvPosition.x += sin(uWind * 1.7 + wq.x * 0.6 + wq.z * 0.4) * a;
        mvPosition.z += cos(uWind * 1.3 + wq.x * 0.3 + wq.z * 0.7) * a * 0.6;
      }
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;`);
  };
  mat.customProgramCacheKey = () => 'sway-' + key;
  return mat;
}

// ---------- geometry building ----------
export class Builder {
  constructor(THREE) { this.T = THREE; this.pos = []; this.nor = []; this.col = []; this.c = new THREE.Color(); }
  vert(p, n, c) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(c.r, c.g, c.b); }
  // Any three.js geometry, placed by matrix, coloured by colour(point, normal).
  add(geo, m4, colour, normalOf) {
    const T = this.T, g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal;
    const nm = new T.Matrix3().getNormalMatrix(m4), p = new T.Vector3(), n = new T.Vector3();
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i).applyMatrix4(m4);
      n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      const nn = normalOf ? normalOf(p, n) : n;
      this.vert(p, nn, colour(p, nn));
    }
    if (g !== geo) g.dispose();
    geo.dispose();
    return this;
  }
  at(x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
    const T = this.T;
    return new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));
  }
  // A clump of leaves: a knobbly ball whose shading normals point out from its middle, so it reads soft and painted.
  lobe(x, y, z, r, lo, hi, rnd, { detail = 1, squash = 0.86, rough = 0.2, y0 = y - r, y1 = y + r } = {}) {
    const T = this.T, g = new T.IcosahedronGeometry(r, detail), P = g.attributes.position, seen = new Map();
    for (let i = 0; i < P.count; i++) {
      const k = `${Math.round(P.getX(i) * 99)},${Math.round(P.getY(i) * 99)},${Math.round(P.getZ(i) * 99)}`;
      let s = seen.get(k); if (s === undefined) seen.set(k, (s = 1 + (rnd() - 0.5) * 2 * rough));
      P.setXYZ(i, P.getX(i) * s, P.getY(i) * s, P.getZ(i) * s);
    }
    g.computeVertexNormals();
    const centre = new T.Vector3(x, y, z), a = new T.Color(lo), b = new T.Color(hi), out = new T.Vector3();
    return this.add(g, this.at(x, y, z, 1, squash, 1), (p, n) => {
      const t = Math.max(0, Math.min(1, (p.y - y0) / Math.max(0.001, y1 - y0) * 0.75 + n.y * 0.25 + 0.05));
      return this.c.copy(a).lerp(b, t * t * (3 - 2 * t));
    }, (p, n) => out.copy(p).sub(centre).normalize().lerp(n, 0.35).add({ x: 0, y: 0.18, z: 0 }).normalize());
  }
  cyl(x, y, z, rt, rb, h, color, seg = 6, rx = 0, rz = 0) {
    const c = new this.T.Color(color), dark = c.clone().multiplyScalar(0.6);
    return this.add(new this.T.CylinderGeometry(rt, rb, h, seg, 1, true), this.at(x, y + h / 2, z, 1, 1, 1, rx, 0, rz), (p) => this.c.copy(dark).lerp(c, Math.min(1, Math.max(0, (p.y - y) / h + 0.3))));
  }
  box(x, y, z, w, h, d, color, ry = 0, rz = 0, rx = 0) {
    const c = new this.T.Color(color);
    return this.add(new this.T.BoxGeometry(w, h, d), this.at(x, y + h / 2, z, 1, 1, 1, rx, ry, rz), (p, n) => this.c.copy(c).multiplyScalar(n.y > 0.5 ? 1.12 : 0.86));
  }
  // A skirt of pine boughs: a cone with a ragged, drooping hem.
  bough(y, r, h, lo, hi, rnd, snow) {
    const T = this.T, n = 9, a = new T.Color(lo), b = new T.Color(hi), s = snow ? new T.Color(snow) : null;
    const tip = new T.Vector3(0, y + h, 0), ring = [], nor = new T.Vector3();
    for (let i = 0; i < n * 2; i++) {
      const an = (i / (n * 2)) * TAU + y * 3, rr = r * (i % 2 ? 0.68 : 1) * (0.9 + rnd() * 0.2);
      ring.push(new T.Vector3(Math.cos(an) * rr, y + (i % 2 ? h * 0.14 : -h * 0.06), Math.sin(an) * rr));
    }
    const under = a.clone().multiplyScalar(0.55), heart = new T.Vector3(0, y + h * 0.2, 0);
    const normal = (p) => nor.set(p.x, Math.max(0.05, r * 0.7), p.z).normalize();
    for (let i = 0; i < n * 2; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      this.vert(tip, { x: 0, y: 1, z: 0 }, s || b);
      this.vert(q, normal(q), (i + 1) % 2 ? a : (s ? s : b));
      this.vert(p, normal(p), i % 2 ? a : (s ? s : b));
      for (const v of [heart, p, q]) this.vert(v, { x: 0, y: -0.4, z: 0 }, under);
    }
    return this;
  }
  geometry() {
    const g = new this.T.BufferGeometry();
    g.setAttribute('position', new this.T.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new this.T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new this.T.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

const mix = (THREE, a, b, k) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();
const tone = (THREE, c, l) => '#' + new THREE.Color(c).offsetHSL(0, 0, l).getHexString();

// A broadleaf, about 1.35 tall at scale 1. fine: the close-up version with more facets.
export function broadleaf(THREE, L, variant, fine) {
  const b = new Builder(THREE), r = rngOf(501 + variant * 77), leaf = L.leaf[variant % L.leaf.length];
  const lo = mix(THREE, tone(THREE, leaf, -0.16), '#1c3a5a', 0.25), hi = mix(THREE, tone(THREE, leaf, 0.12), '#ffe27a', 0.2);
  b.cyl(0, 0, 0, 0.055, 0.1, 0.62, L.trunk, 6);
  b.cyl(0.06, 0.34, 0, 0.025, 0.04, 0.3, L.trunk, 5, 0, -0.7);
  const o = { detail: fine ? 1 : 0, y0: 0.45, y1: 1.4, rough: fine ? 0.16 : 0.12 };
  b.lobe(0, 0.92, 0, 0.36, lo, hi, r, o);
  b.lobe(0.27, 0.74, 0.08, 0.24, lo, hi, r, o);
  b.lobe(-0.26, 0.78, -0.06, 0.26, lo, hi, r, o);
  b.lobe(0.02, 0.7, -0.24, 0.22, lo, hi, r, o);
  b.lobe(-0.05, 1.18, 0.05, 0.24, lo, hi, r, o);
  if (fine) b.lobe(0.05, 0.76, 0.27, 0.22, lo, hi, r, o);
  return b.geometry();
}

export function pine(THREE, L, variant, snow) {
  const b = new Builder(THREE), r = rngOf(911 + variant), c = L.pine[variant % L.pine.length];
  const lo = mix(THREE, tone(THREE, c, -0.09), '#16284a', 0.3), hi = mix(THREE, tone(THREE, c, 0.12), '#f0e070', 0.14);
  b.cyl(0, 0, 0, 0.05, 0.09, 0.4, L.trunk, 6);
  const tiers = [[0.24, 0.46, 0.46], [0.5, 0.37, 0.44], [0.76, 0.28, 0.4], [1.02, 0.18, 0.38]];
  tiers.forEach(([y, rad, h], i) => b.bough(y, rad, h, lo, hi, r, snow && (i > 1 ? '#f4f9ff' : null)));
  if (snow) tiers.slice(0, 2).forEach(([y, rad, h]) => b.bough(y + h * 0.42, rad * 0.56, h * 0.6, '#dbeaf8', '#ffffff', r));
  return b.geometry();
}

export function deadTree(THREE, L, ember) {
  const b = new Builder(THREE), c = L.trunk;
  b.cyl(0, 0, 0, 0.05, 0.12, 0.8, c, 6);
  b.cyl(0.02, 0.76, 0, 0.012, 0.05, 0.48, c, 5, 0, -0.25);
  b.cyl(0.02, 0.5, 0, 0.012, 0.04, 0.5, c, 5, 0, -0.95);
  b.cyl(-0.02, 0.64, 0, 0.012, 0.035, 0.42, c, 5, 0.2, 0.85);
  b.cyl(0, 0.4, 0.02, 0.01, 0.03, 0.34, c, 5, 0.9, 0.2);
  if (ember) for (const [x, y, z] of [[0.3, 0.88, 0], [-0.3, 0.92, 0.05], [0.13, 1.24, 0]]) b.add(new THREE.OctahedronGeometry(0.035), b.at(x, y, z), () => new THREE.Color('#ffab3a'), () => new THREE.Vector3(0, 1, 0));
  return b.geometry();
}

export function cactus(THREE) {
  const b = new Builder(THREE), r = rngOf(3), lo = '#3f6a34', hi = '#8ab456';
  const o = { detail: 1, rough: 0.03, y0: 0, y1: 1 };
  b.cyl(0, 0, 0, 0.11, 0.13, 0.82, '#66964a', 9); b.lobe(0, 0.82, 0, 0.112, lo, hi, r, o);
  for (const [s, y] of [[1, 0.42], [-1, 0.3]]) {
    b.cyl(s * 0.16, y, 0, 0.065, 0.065, 0.2, '#66964a', 8, 0, -s * Math.PI / 2 * 0.95);
    b.cyl(s * 0.25, y - 0.01, 0, 0.06, 0.068, 0.3, '#66964a', 8); b.lobe(s * 0.25, y + 0.29, 0, 0.062, lo, hi, r, o);
  }
  b.lobe(0, 0.93, 0, 0.04, '#c83a68', '#ff8ab0', r, { detail: 0 });
  return b.geometry();
}

// December fields: a brass smoke-stack with a cog (Foundry), a broken column (Sunken City).
export function stack(THREE) {
  const b = new Builder(THREE);
  b.cyl(0, 0, 0, 0.24, 0.3, 0.2, '#6a5a50', 8); b.cyl(0, 0.2, 0, 0.13, 0.17, 0.85, '#8a4a34', 10);
  for (const y of [0.34, 0.68, 1.0]) b.cyl(0, y, 0, 0.175, 0.175, 0.06, '#c89440', 10);
  b.cyl(0, 1.05, 0, 0.17, 0.13, 0.14, '#4a3e3a', 10);
  b.add(new THREE.TorusGeometry(0.17, 0.045, 5, 14), b.at(0.27, 0.27, 0.12, 1, 1, 1, 0, 0.5, 0), () => new THREE.Color('#d8a850'));
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.box(0.27 + Math.cos(a) * 0.22 * Math.cos(0.5), 0.245 + Math.sin(a) * 0.22, 0.12 - Math.cos(a) * 0.22 * Math.sin(0.5), 0.06, 0.06, 0.06, '#d8a850', 0.5, a); }
  return b.geometry();
}
export function column(THREE, L) {
  const b = new Builder(THREE), r = rngOf(77);
  b.box(0, 0, 0, 0.48, 0.1, 0.48, '#c4c8b8'); b.cyl(0, 0.1, 0, 0.13, 0.15, 0.78, '#d8dcc8', 10);
  for (const y of [0.1, 0.5]) b.cyl(0, y, 0, 0.165, 0.165, 0.06, '#b4b8a4', 10);
  b.box(0.02, 0.86, 0, 0.3, 0.09, 0.3, '#c4c8b8', 0.3, 0.2);
  b.box(0.27, 0, 0.18, 0.22, 0.16, 0.16, '#b4b8a4', 0.7, 0.3);
  b.lobe(-0.11, 0.14, 0.14, 0.12, tone(THREE, L.moss, -0.15), L.moss, r, { detail: 0 });
  b.lobe(0.1, 0.62, 0.08, 0.08, tone(THREE, L.moss, -0.15), L.moss, r, { detail: 0 });
  return b.geometry();
}

export function bush(THREE, L, variant, bloom) {
  const b = new Builder(THREE), r = rngOf(131 + variant * 13), leaf = L.leaf[variant % L.leaf.length];
  const lo = mix(THREE, tone(THREE, leaf, -0.18), '#1c3a5a', 0.25), hi = mix(THREE, tone(THREE, leaf, 0.1), '#ffe27a', 0.18);
  const o = { detail: 0, y0: 0, y1: 0.45, rough: 0.14 };
  b.lobe(0, 0.17, 0, 0.24, lo, hi, r, o); b.lobe(0.21, 0.11, 0.06, 0.17, lo, hi, r, o); b.lobe(-0.18, 0.12, -0.04, 0.18, lo, hi, r, o);
  if (bloom) for (let i = 0; i < 7; i++) { const a = r() * TAU, d = r() * 0.2; b.lobe(Math.cos(a) * d, 0.27 + r() * 0.1, Math.sin(a) * d, 0.032, bloom, bloom, r, { detail: 0, rough: 0 }); }
  return b.geometry();
}

// A weathered boulder with moss (or snow) on its upward faces, sitting on y = 0.
export function rock(THREE, L, variant) {
  const b = new Builder(THREE), r = rngOf(271 + variant * 19);
  const g = new THREE.DodecahedronGeometry(0.3, 0), P = g.attributes.position, seen = new Map();
  for (let i = 0; i < P.count; i++) {
    const k = `${Math.round(P.getX(i) * 99)},${Math.round(P.getY(i) * 99)},${Math.round(P.getZ(i) * 99)}`;
    let s = seen.get(k); if (!s) seen.set(k, (s = [0.75 + r() * 0.5, 0.55 + r() * 0.45, 0.75 + r() * 0.5]));
    P.setXYZ(i, P.getX(i) * s[0], P.getY(i) * s[1], P.getZ(i) * s[2]);
  }
  g.computeVertexNormals();
  const stone = new THREE.Color(L.rock), moss = new THREE.Color(L.moss), c = new THREE.Color(), up = new THREE.Vector3();
  return b.add(g, b.at(0, 0.11, 0), (p, n) => {
    c.copy(stone).multiplyScalar(0.72 + Math.min(1, Math.max(0, p.y * 2.4)) * 0.38);
    const m = Math.max(0, Math.min(1, (n.y - 0.45) * 2.6));
    return c.lerp(moss, m);
  }, (p, n) => up.copy(n).add({ x: 0, y: 0.1, z: 0 }).normalize()).geometry();
}

// A tuft of blades, dark at the root and light at the tip (9 triangles).
export function tuft(THREE, base, tip) {
  const pos = [], nor = [], col = [], a = new THREE.Color(base), b = new THREE.Color(tip), r = rngOf(17);
  for (let i = 0; i < 9; i++) {
    const an = i * 2.4, d = 0.02 + r() * 0.07, lean = 0.04 + r() * 0.08, h = 0.1 + r() * 0.13, w = 0.02;
    const x = Math.cos(an) * d, z = Math.sin(an) * d, sx = -Math.sin(an) * w, sz = Math.cos(an) * w;
    pos.push(x - sx, 0, z - sz, x + sx, 0, z + sz, x + Math.cos(an) * lean, h, z + Math.sin(an) * lean);
    for (let k = 0; k < 3; k++) nor.push(Math.cos(an) * 0.2, 1, Math.sin(an) * 0.2);
    col.push(a.r, a.g, a.b, a.r, a.g, a.b, b.r, b.g, b.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// A little posy: three flower heads on stems. The petals are white, so each instance's colour paints them.
export function posy(THREE) {
  const pos = [], nor = [], col = [], r = rngOf(29);
  const tri = (p, c) => { pos.push(...p); for (let k = 0; k < 3; k++) { nor.push(0, 1, 0); col.push(...c); } };
  for (const [x, z, h] of [[0, 0, 0.14], [0.09, 0.05, 0.1], [-0.06, 0.08, 0.11]]) {
    tri([x - 0.008, 0, z, x + 0.008, 0, z, x, h, z], [0.12, 0.25, 0.05]);
    const rad = 0.035 + r() * 0.012;
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU, b = (i + 1) / 5 * TAU;
      tri([x, h + 0.008, z, x + Math.cos(b) * rad, h, z + Math.sin(b) * rad, x + Math.cos(a) * rad, h, z + Math.sin(a) * rad], [1, 1, 1]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// A build foundation: a bevelled round of dressed stone with a ring of kerb blocks and a paved centre.
export function foundation(THREE, L) {
  const b = new Builder(THREE), r = rngOf(63), stone = new THREE.Color(L.kerb).lerp(new THREE.Color('#d8ccb0'), 0.35), c = new THREE.Color();
  const profile = [[0.45, 0], [0.43, 0.045], [0.385, 0.07], [0.3, 0.072], [0.285, 0.055]].map(([x, y]) => new THREE.Vector2(x, y));
  const lathe = new THREE.LatheGeometry(profile.reverse(), 16).toNonIndexed(); lathe.computeVertexNormals();
  b.add(lathe, b.at(0, 0, 0), (p) => c.copy(stone).multiplyScalar(p.y < 0.02 ? 0.55 : p.y > 0.065 ? 1.05 : 0.82));
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU, v = 0.82 + r() * 0.3;
    b.box(Math.cos(a) * 0.36, 0.05, Math.sin(a) * 0.36, 0.17 + r() * 0.04, 0.045, 0.085, '#' + c.copy(stone).multiplyScalar(v).getHexString(), -a - Math.PI / 2);
  }
  // paving in the middle, four fitted slabs with dark joints
  b.add(new THREE.CircleGeometry(0.29, 16).rotateX(-Math.PI / 2), b.at(0, 0.052, 0), () => c.copy(stone).multiplyScalar(0.45));
  for (let i = 0; i < 4; i++) b.add(new THREE.CircleGeometry(0.27, 4, i * Math.PI / 2 + 0.05, Math.PI / 2 - 0.1).rotateX(-Math.PI / 2), b.at(0, 0.058 + i * 0.0005, 0), () => c.copy(stone).multiplyScalar(0.78 + (i % 2) * 0.14));
  return b.geometry();
}

// A run of dry-stone wall, 1 long along x: two courses of rough blocks and a row of capstones.
export function dryWall(THREE, L, variant) {
  const b = new Builder(THREE), r = rngOf(401 + variant * 7), c = new THREE.Color();
  const stone = () => '#' + c.set(L.rock).offsetHSL((r() - 0.5) * 0.04, 0, (r() - 0.45) * 0.16).getHexString();
  for (let row = 0; row < 2; row++) for (let x = -0.5 + row * 0.08; x < 0.45;) { const w = 0.15 + r() * 0.13; b.box(x + w / 2, row * 0.095, (r() - 0.5) * 0.03, w - 0.012, 0.09 + r() * 0.012, 0.16 - row * 0.02, stone(), (r() - 0.5) * 0.2); x += w; }
  for (let x = -0.45; x < 0.45; x += 0.13 + r() * 0.05) b.box(x, 0.19, 0, 0.07 + r() * 0.04, 0.055 + r() * 0.04, 0.13, stone(), (r() - 0.5) * 0.4, (r() - 0.5) * 0.4);
  return b.geometry();
}
