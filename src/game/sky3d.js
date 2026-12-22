// The sky of the 3D view: a painted dome (gradient, low sun, heaped clouds lit from one side) and three rings of ridges
// that fade into the haze, with a far-off castle and ruins on the nearest one.
import { rngOf } from './flora3d.js';

const TAU = Math.PI * 2;

// An equirectangular painting of the whole sky. The upper half of the canvas is above the horizon.
function skyCanvas(L) {
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), r = rngOf(8128 + L.key.length * 31), hz = H / 2;
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, L.skyTop); grad.addColorStop(0.4, L.skyMid); grad.addColorStop(0.495, L.horizon); grad.addColorStop(0.53, L.haze); grad.addColorStop(1, L.haze);
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  const wrap = (x, fn) => { for (const o of [-W, 0, W]) fn(x + o); };
  const blob = (x, y, rx, ry, col, a0, a1 = 0) => {
    wrap(x, (px) => {
      g.save(); g.translate(px, y); g.scale(1, ry / rx);
      const gr = g.createRadialGradient(0, 0, rx * 0.35, 0, 0, rx);
      gr.addColorStop(0, rgba(col, a0)); gr.addColorStop(1, rgba(col, a1));
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.restore();
    });
  };
  // the low sun, behind the viewer's left shoulder of the far view
  const sx = W * 0.36, sy = hz - 62;
  blob(sx, sy, 190, 120, L.cloudLit, 0.55);
  blob(sx, sy, 34, 34, '#ffffff', 0.95);
  if (L.key === 'shadow') { for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(230,235,255,${0.25 + r() * 0.7})`; g.fillRect(r() * W, r() * hz * 0.85, 1.4, 1.4); } blob(sx, sy, 22, 22, '#e8e4ff', 1, 0.9); }
  // thin high streaks
  for (let i = 0; i < 26; i++) blob(r() * W, 30 + r() * 110, 40 + r() * 80, 3 + r() * 5, L.cloudLit, 0.22 + r() * 0.2);
  // heaped clouds: a flat shaded base, a crown of puffs, and a lit edge towards the sun
  const clouds = [];
  for (let i = 0; i < 17; i++) clouds.push({ x: (i + r() * 0.8) * (W / 17), y: hz - 14 - r() * r() * 110, s: 0.5 + r() * 0.9 });
  clouds.sort((a, b) => a.y - b.y);
  for (const k of clouds) {
    const w = 62 * k.s, lean = ((sx - k.x + W * 1.5) % W) - W / 2 > 0 ? 1 : -1;
    const puffs = [];
    for (let i = 0; i < 11; i++) { const u = (i / 10 - 0.5) * 2; puffs.push([k.x + u * w, k.y - (1 - u * u) * w * (0.22 + r() * 0.28), w * (0.2 + 0.22 * (1 - Math.abs(u)) + r() * 0.08)]); }
    const solid = (dx, dy, f, col, a) => { for (const [x, y, rr] of puffs) blob(x + dx, y + dy, rr * f, rr * f * 0.8, col, a); };
    solid(0, 4, 1.14, L.cloudShade, 0.95);
    solid(lean * 3, -3, 0.98, L.cloudLit, 0.85);
    solid(lean * 7, -9, 0.6, '#ffffff', L.key === 'ash' || L.key === 'shadow' || L.key === 'foundry' ? 0.12 : 0.55);
    blob(k.x, k.y + w * 0.14, w * 1.25, w * 0.12, L.cloudShade, 0.6);
  }
  // over the cloud sea there are clouds below the horizon too
  if (L.floating) for (let i = 0; i < 90; i++) { const y = hz + 14 + r() * r() * 190, x = r() * W, k = 0.3 + (y - hz) / 140; for (let q = 0; q < 5; q++) { const px = x + (q - 2) * 16 * k, rr = (12 + r() * 12) * k; blob(px, y + 4 * k, rr, rr * 0.42, L.cloudShade, 0.55); blob(px, y, rr, rr * 0.4, '#ffffff', 0.9); } }
  // haze swallowing the foot of the sky
  const hazeG = g.createLinearGradient(0, hz - 30, 0, hz + 4);
  hazeG.addColorStop(0, rgba(L.horizon, 0)); hazeG.addColorStop(1, rgba(L.haze, 0.95));
  g.fillStyle = hazeG; g.fillRect(0, hz - 30, W, 36);
  return c;
}

const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };

export class Sky3D {
  constructor(THREE, scene, look, { cols, rows, detail = true }) {
    this.T = THREE; this.scene = scene; this.group = new THREE.Group(); this.group.renderOrder = -10; scene.add(this.group);
    this.tex = new THREE.CanvasTexture(skyCanvas(look)); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.wrapS = THREE.RepeatWrapping;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), new THREE.MeshBasicMaterial({ map: this.tex, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
    this.dome.renderOrder = -10; this.dome.frustumCulled = false; this.group.add(this.dome);
    this.group.add(ridges(THREE, look, cols, rows, detail));
  }
  update(camera, time) {
    this.dome.position.copy(camera.position); this.dome.rotation.y = time * 0.0035;
  }
  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
    this.tex.dispose();
  }
}

// Three rings of mountains (one mesh), coloured by hand so they need no lights or fog.
function ridges(THREE, L, cols, rows, detail) {
  const pos = [], col = [], r = rngOf(55 + L.key.length), c = new THREE.Color(), haze = new THREE.Color(L.haze), cap = new THREE.Color(L.snowcap);
  const cx = cols / 2, cz = rows / 2;
  const tri = (a, b, d, ca, cb, cd) => { pos.push(...a, ...b, ...d); col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cd.r, cd.g, cd.b); };
  const layers = L.floating ? [] : [[215, 13, 34, 2, -2], [160, 8, 23, 1, -2], [112, 3, 12, 0, -2]];
  for (const [R, lo, hi, idx, base] of layers) {
    const n = 150, body = new THREE.Color(L.mountains[idx]), pts = [];
    const ph = r() * 9;
    for (let i = 0; i <= n; i++) {
      const u = (i % n) / n * TAU;
      const peak = Math.abs(Math.sin(u * 9 + ph)) * 0.55 + Math.abs(Math.sin(u * 23 + ph * 2)) * 0.25 + 0.2 * Math.abs(Math.sin(u * 4 + ph * 3));
      const h = lo + (hi - lo) * Math.max(0, Math.min(1, peak + (r() - 0.5) * 0.14));
      pts.push([cx + Math.cos(u) * R, h, cz + Math.sin(u) * R]);
    }
    const foot = body.clone().lerp(haze, 0.75), snowline = lo + (hi - lo) * 0.66;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[i + 1];
      const shadeSide = b[1] > a[1] ? 1.08 : 0.9;
      const ta = c.copy(body).multiplyScalar(shadeSide).clone();
      const ma = [a[0], a[1] * 0.42, a[2]], mb = [b[0], b[1] * 0.42, b[2]];
      tri([a[0], base, a[2]], [b[0], base, b[2]], mb, foot, foot, ta);
      tri([a[0], base, a[2]], mb, ma, foot, ta, ta);
      tri(ma, mb, b, ta, ta, ta); tri(ma, b, a, ta, ta, ta);
      if (idx === 2 && (a[1] > snowline || b[1] > snowline) && !L.floating) {   // snow caps on the far range
        const s = cap.clone().lerp(haze, 0.3), k = 0.992;
        const da = [cx + (a[0] - cx) * k, Math.min(a[1], Math.max(snowline - (i % 2) * 2.4, a[1] * 0.8)), cz + (a[2] - cz) * k], db = [cx + (b[0] - cx) * k, Math.min(b[1], Math.max(snowline - ((i + 1) % 2) * 2.4, b[1] * 0.8)), cz + (b[2] - cz) * k];
        const ea = [da[0], a[1], da[2]], eb = [db[0], b[1], db[2]];
        tri(da, db, eb, s, s, s); tri(da, eb, ea, s, s, s);
      }
    }
  }
  if (L.floating) {   // other islands, adrift in the distance
    const top = new THREE.Color(L.mountains[0]).lerp(new THREE.Color('#7ab85c'), 0.5), rockC = new THREE.Color(L.mountains[0]).lerp(new THREE.Color('#8a6a70'), 0.5);
    for (let i = 0; i < 22; i++) {
      const a = r() * TAU, R = 75 + r() * 110, x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R, y = -22 + r() * 30, w = 4 + r() * 11, n = 9;
      const rim = Array.from({ length: n }, (_, k) => { const b = k / n * TAU, ww = w * (0.75 + r() * 0.45); return [x + Math.cos(b) * ww, y, z + Math.sin(b) * ww]; }), tipP = [x, y - w * 1.3, z], crown = [x, y + w * 0.22, z];
      const fade = Math.min(0.65, R / 300), t1 = top.clone().lerp(haze, fade), k1 = rockC.clone().lerp(haze, fade), k2 = k1.clone().multiplyScalar(0.82);
      for (let k = 0; k < n; k++) { tri(rim[k], rim[(k + 1) % n], crown, t1, t1, t1); tri(rim[k], tipP, rim[(k + 1) % n], k % 2 ? k1 : k2, haze, k % 2 ? k1 : k2); }
    }
  }
  if (detail && !L.floating) {
    // a castle and two ruins on far hilltops, as hazy silhouettes
    const ink = new THREE.Color(L.mountains[0]).multiplyScalar(0.78).lerp(haze, 0.18), roof = new THREE.Color(L.mountains[0]).multiplyScalar(0.6).lerp(haze, 0.15);
    const prism = (x, y, z, w, h, colr, pointed) => {
      const q = [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]].map(([dx, dy]) => [x + dx, y + dy, z]);
      tri(q[0], q[1], q[2], colr, colr, colr); tri(q[0], q[2], q[3], colr, colr, colr);
      if (pointed) tri([x - w * 0.68, y + h, z], [x + w * 0.68, y + h, z], [x, y + h + w * 1.5, z], roof, roof, roof);
      else for (let i = 0; i < 3; i++) { const mx = x - w / 2 + (i + 0.5) * (w / 3), m = w / 7; tri([mx - m, y + h, z], [mx + m, y + h, z], [mx + m, y + h + m * 1.6, z], colr, colr, colr); tri([mx - m, y + h, z], [mx + m, y + h + m * 1.6, z], [mx - m, y + h + m * 1.6, z], colr, colr, colr); }
    };
    const hill = (x, z, w, h) => tri([x - w, -2, z - 0.2], [x + w, -2, z - 0.2], [x, h, z - 0.2], ink, ink, ink);
    const far = (x, z) => [cx + x, cz + z];
    let [x, z] = far(34, -96);
    hill(x, z, 17, 9.5); prism(x, 6, z, 9, 5, ink); prism(x - 5.5, 5, z, 2.6, 9, ink, true); prism(x + 5.5, 5, z, 2.6, 8, ink, true); prism(x + 1, 10, z, 3, 5.5, ink, true);
    [x, z] = far(-44, -92);
    hill(x, z, 12, 7); prism(x - 2, 4.6, z, 2.6, 7, ink); prism(x + 2.4, 4.4, z, 2, 4, ink); prism(x + 0.3, 4.6, z, 2.6, 1.6, ink);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, toneMapped: false }));
  mesh.frustumCulled = false; mesh.renderOrder = -9;
  return mesh;
}
