// December biomes, 3D (v1.70.6, B07): the water over drowned roads and plots (any Graphics step: it is the flood's gameplay
// tell), and the scenery extras that sit behind caps.decExtras (Full graphics, no Reduced motion, no low-power mode):
// floating island undersides and drifting cloud puffs (Sky Islands, DEC-192), pipes and furnace glow (Foundry, DEC-193),
// raised causeways (Sunken City, DEC-194). Pooled: everything is instanced once per world and only toggled afterwards.
// Nothing here flashes: the furnace glow breathes on a 0.4 Hz sine and the clouds drift; Reduced motion freezes both
// (and they are off anyway, since decExtras is). Colours come from the field's own look.
import { T } from './maps.js';
import { shade } from './draw-util.js';

const TAU = Math.PI * 2;
const lcg = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

// The colours of the open ground round a December board, so the field does not float in a meadow.
export function surroundFor(biome) {
  if (biome === 'sky') return { color: '#cfe6f4', textured: false, trees: false, village: false };
  if (biome === 'foundry') return { color: '#4a4039', textured: false, trees: false, village: false };
  if (biome === 'sunken') return { color: '#6f9aa0', textured: true, trees: true, village: false };
  return null;
}

export class Biome3D {
  constructor(THREE, grp, game, { extras = false, B } = {}) {
    this.THREE = THREE; this.group = new THREE.Group(); grp.add(this.group);
    this.biome = game.decBiome; this.extras = extras; this.map = game.map;
    this.parts = {}; this.t = 0; this._key = null;
    const m = game.map, rnd = lcg(0x9e3779b1 ^ (m.cols * 31 + m.rows));
    if (this.biome === 'sunken') this.buildWater(game);
    if (extras) {
      if (this.biome === 'sky') this.buildSky(m, B, rnd);
      else if (this.biome === 'foundry') this.buildFoundry(m, B, rnd);
      else if (this.biome === 'sunken') this.buildCauseways(m, B);
    }
  }

  // ---- Sunken City: water over the basins ----
  // One instanced sheet per basin (road tiles plus plot tiles); update() shows the sheets of the basins that are flooded now.
  buildWater(game) {
    const THREE = this.THREE, m = game.map, cols = m.cols;
    const mat = new THREE.MeshPhongMaterial({ color: '#5fb6c9', transparent: true, opacity: 0.5, shininess: 90, specular: new THREE.Color('#ffffff'), depthWrite: false });
    const rot = new THREE.Matrix4().makeRotationX(-Math.PI / 2), mx = new THREE.Matrix4();
    this.water = (m.basins || []).map((b) => {
      const keys = [...new Set([...b.tiles, ...(b.plots || [])])];
      const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.98, 0.98), mat, keys.length);
      keys.forEach((k, i) => { mx.makeTranslation((k % cols) + 0.5, 0.055, Math.floor(k / cols) + 0.5).multiply(rot); im.setMatrixAt(i, mx); });
      im.visible = false; im.renderOrder = 4; this.group.add(im); return im;
    });
    this.waterMat = mat;
  }

  // ---- Sky Islands (DEC-192): the undersides of the islands and drifting cloud puffs ----
  buildSky(m, B, rnd) {
    const THREE = this.THREE, cols = m.cols, rows = m.rows;
    const land = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const t = m.tileAt(x, y); if (t !== T.WATER) land.push([x, y]); }
    const rock = new THREE.MeshLambertMaterial({ color: new THREE.Color(shade(B.grass, -0.45)), flatShading: true });
    const im = new THREE.InstancedMesh(new THREE.ConeGeometry(0.62, 1, 5), rock, land.length), mx = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0));
    land.forEach(([x, y], i) => {
      // taller under the middle of an island, shallow at its rim
      let nb = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (m.tileAt(x + dx, y + dy) !== T.WATER && x + dx >= 0 && y + dy >= 0 && x + dx < cols && y + dy < rows) nb++;
      const h = 0.5 + nb * 0.45 + rnd() * 0.5;
      mx.compose(new THREE.Vector3(x + 0.5, -0.08 - h / 2, y + 0.5), q, new THREE.Vector3(1, h, 1)); im.setMatrixAt(i, mx);
    });
    this.group.add(im);
    const N = 26, puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.78, flatShading: true }), N);
    this.puffs = { im: puffs, base: [], N };
    for (let i = 0; i < N; i++) {
      const a = rnd() * TAU, r = Math.max(cols, rows) * (0.62 + rnd() * 0.5);
      this.puffs.base.push({ x: cols / 2 + Math.cos(a) * r * 1.1, z: rows / 2 + Math.sin(a) * r * 0.8, y: -1.2 - rnd() * 2.2, s: 1.2 + rnd() * 2.2, sp: 0.15 + rnd() * 0.2, ph: rnd() * TAU });
    }
    this.group.add(puffs);
  }

  // ---- Clockwork Foundry (DEC-193): pipes along the far edge, and a glow over each slag pool ----
  buildFoundry(m, B, rnd) {
    const THREE = this.THREE, cols = m.cols, rows = m.rows;
    const iron = new THREE.MeshLambertMaterial({ color: '#5b5249', flatShading: true });
    const pipes = [];
    for (let i = 0; i < 6; i++) pipes.push({ x: 1 + i * (cols - 2) / 5 + rnd() * 0.6, h: 0.9 + rnd() * 1.3 });
    const riser = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.16, 1, 8), iron, pipes.length), mx = new THREE.Matrix4();
    pipes.forEach((p, i) => { mx.compose(new THREE.Vector3(p.x, p.h / 2, -0.7), new THREE.Quaternion(), new THREE.Vector3(1, p.h, 1)); riser.setMatrixAt(i, mx); });
    this.group.add(riser);
    const run = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, cols + 1, 8), iron); run.rotation.z = Math.PI / 2; run.position.set(cols / 2, 1.1, -0.7); this.group.add(run);
    const run2 = run.clone(); run2.position.set(cols / 2, 0.55, -1.15); this.group.add(run2);
    // furnace glow over every pool of slag (the water tiles of a foundry)
    const slag = []; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (m.tileAt(x, y) === T.WATER) slag.push([x, y]);
    if (slag.length && typeof document !== 'undefined') {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,170,60,0.85)'); gr.addColorStop(0.5, 'rgba(255,90,20,0.35)'); gr.addColorStop(1, 'rgba(255,60,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      this.glowMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0.6 });
      const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.4, 2.4), this.glowMat, slag.length), rot = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
      slag.forEach(([x, y], i) => { mx.makeTranslation(x + 0.5, 0.09, y + 0.5).multiply(rot); im.setMatrixAt(i, mx); });
      im.renderOrder = 5; this.group.add(im);
    }
  }

  // ---- Sunken City (DEC-194): the dry roads stand a little above the water on stone causeways ----
  buildCauseways(m, B) {
    const THREE = this.THREE, cols = m.cols, keys = new Set();
    for (const p of m.paths) for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1], dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
      let x = Math.floor(a.x), y = Math.floor(a.y); const x1 = Math.floor(b.x), y1 = Math.floor(b.y);
      keys.add(y * cols + x); while (x !== x1 || y !== y1) { x += dx; y += dy; keys.add(y * cols + x); }
    }
    const list = [...keys].filter((k) => m.tiles[k] === T.PATH);
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.98, 0.1, 0.98), new THREE.MeshLambertMaterial({ color: new THREE.Color(shade(B.path, -0.18)) }), list.length), mx = new THREE.Matrix4();
    list.forEach((k, i) => { mx.makeTranslation((k % cols) + 0.5, 0.0, Math.floor(k / cols) + 0.5); im.setMatrixAt(i, mx); });
    this.group.add(im);
  }

  // Per frame: which sheets are showing, and the slow drift. `reduced` freezes the motion.
  update(game, dt, reduced) {
    if (!reduced) this.t += dt;
    const t = this.t;
    if (this.water) {
      const st = game.flood(), key = st.ids.join(',');
      if (key !== this._key) { this._key = key; this.water.forEach((im, i) => { im.visible = st.flooded.includes(i); }); }
      if (!reduced) this.waterMat.opacity = 0.5 + 0.05 * Math.sin(t * 1.6);
    }
    if (this.puffs) {
      const mx = this._mx ||= new this.THREE.Matrix4(), q = this._q ||= new this.THREE.Quaternion(), v = this._v ||= new this.THREE.Vector3(), sc = this._sc ||= new this.THREE.Vector3();
      this.puffs.base.forEach((p, i) => {
        v.set(p.x + Math.sin(t * p.sp + p.ph) * 1.5, p.y + Math.sin(t * 0.3 + p.ph) * 0.12, p.z + Math.cos(t * p.sp * 0.7 + p.ph) * 1.2); sc.set(p.s * 1.5, p.s * 0.6, p.s);
        mx.compose(v, q, sc); this.puffs.im.setMatrixAt(i, mx);
      });
      this.puffs.im.instanceMatrix.needsUpdate = true;
    }
    if (this.glowMat) this.glowMat.opacity = 0.55 + 0.1 * Math.sin(t * TAU * 0.4);   // a slow breath, nowhere near the flash limit
  }
  dispose() { /* the world group disposes every mesh, geometry and material in it when the field changes */ }
}
