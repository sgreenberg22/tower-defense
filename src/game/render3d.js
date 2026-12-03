// 3D view (v1): a real perspective camera looking over the battlefield, with the far end sinking toward a horizon.
// Layers, back to front:
//   1. #board3d  - a WebGL scene (Three.js): sky, fogged hills and forests, the map as a textured ground plane, raised stone terraces.
//   2. #board    - the familiar 2D art for towers, foes, troops, shots and effects, drawn upright (billboarded) and scaled by the
//                  camera at every foot point, so everything shrinks toward the horizon and can overlap properly.
// The simulation is untouched: this class is a drop-in for Renderer (same fields, draw(), resize(), toWorld(), pickLoot()).
import { drawPathFlow, upgradeReady, drawUpgradeArrow } from './hints-draw.js';
import { threatClass } from '../ui/palette.js';
import { Renderer, drawRock, drawCursorRings, drawPlotGlyph } from './render.js';
import { drawTreeV2, SEA } from './scenery.js';
import { drawHero } from './sprites.js';
import { CASTLE_SKINS, TOWER_SKINS, heroLook } from './render.js';
import { makeUnits } from './units3d.js';
import { makeKit, buildTowerModel, tickTowerModel, buildCastle, tickCastle, buildParapet } from './models3d.js';
import { Fx3D } from './fx3d.js';
import { CASTLE_LOOK } from './damage-stages.js';
import { DayClock, sampleDay } from './daynight.js';
import { qualityCaps } from './quality.js';
import { Weather3D } from './weather3d.js';
import { TOWERS, TROOPS } from '../data/balance.js';
import { T } from './maps.js';
import { biomeIndex } from './waves.js';
import { drawChampGround } from './champion-draw.js';
import { Biome3D, surroundFor } from './biome3d.js';   // v1.70.6 (B07)
import { drawFloodLayer, drawGustWarn } from './biome-draw.js';
import { INK, TAU, shade, roundRect } from './draw-util.js';

let THREE = null;
// v1.70.4: size curves for the keep's smoke and embers (shared, not made per puff)
const SMOKE3D = (k) => 0.08 + 0.32 * k;
const EMBER3D = (k) => 0.03 * (1 - k);
export async function loadThree() { return THREE || (THREE = await import('../../vendor/three.module.min.js')); }

// Camera presets. pitch = how far the view is tipped below the horizon, fov = vertical field of view, top = where the far edge of the map sits on screen.
export const TILTS = [
  { id: 'horizon', name: 'Horizon', pitch: 18, fov: 50, top: 0.62 },
  { id: 'angled', name: 'Angled', pitch: 30, fov: 46, top: 0.8 },
  { id: 'high', name: 'High', pitch: 46, fov: 42, top: 0.92 },
  { id: 'wall', name: 'Castle wall', wall: true, fov: 72 },   // first person, standing on the battlements: look around and shoot
];

// Your siege engines in an attack, drawn with the horde's own engine models.
const ENGINE_LOOK = { ram: 'ram', tower: 'siegetower', catapult: 'mangonel', bombard: 'mangonel', mantlet: 'pavise' };

const SKIES = [
  { top: '#6fb2ea', horizon: '#e4f2d6' },   // meadow
  { top: '#82bde8', horizon: '#f6e3b0' },   // dunes
  { top: '#9cc7e8', horizon: '#eef7fb' },   // frost
  { top: '#241818', horizon: '#74463a' },   // ash
  { top: '#10151f', horizon: '#3a4660' },   // shadow
];

const LIGHTS = [
  { amb: ['#ffffff', 1.3], sun: ['#fff3dc', 1.5], fog: [38, 190], shadow: 0.3 },     // meadow
  { amb: ['#fff0d0', 1.35], sun: ['#ffe2a8', 1.6], fog: [34, 170], shadow: 0.32 },   // dunes
  { amb: ['#e6f2ff', 1.5], sun: ['#dbeaff', 1.1], fog: [26, 140], shadow: 0.22 },    // frost
  { amb: ['#ffd4c4', 1.0], sun: ['#ff8a50', 1.05], fog: [22, 120], shadow: 0.4 },   // ash
  { amb: ['#9fb0ff', 0.75], sun: ['#8ea0ff', 0.6], fog: [18, 100], shadow: 0.35 },   // shadow
];

const rngOf = (seed) => { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

// ---------- upright sprites with real depth ----------
// The 2D art for foes, troops and so on is drawn into a texture atlas each frame and shown on camera-facing quads inside the
// 3D scene, so towers, hills and sprites hide one another correctly. One instanced draw call; cells are packed by size.
const BB_VERT = `
attribute vec3 iFoot; attribute vec2 iSize; attribute float iFb; attribute vec4 iUV; attribute float iA;
uniform vec3 uRight; uniform vec3 uUp;
varying vec2 vUv; varying float vA;
void main() {
  vec2 c = position.xy;
  vec3 wp = iFoot + uRight * ((c.x - 0.5) * iSize.x) + uUp * ((c.y - iFb) * iSize.y);
  wp += normalize(cameraPosition - wp) * 0.35;           // nudge toward the camera so shadows at the feet are not buried in the ground
  vUv = vec2(mix(iUV.x, iUV.z, c.x), mix(iUV.y, iUV.w, c.y)); vA = iA;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const BB_FRAG = `
uniform sampler2D uMap; varying vec2 vUv; varying float vA;
void main() { vec4 t = texture2D(uMap, vUv); if (t.a < 0.07) discard; gl_FragColor = vec4(t.rgb, t.a * vA); }`;

class Billboards {
  constructor(max, atlasW, label) {
    this.max = max; this.W = atlasW; this.items = []; this.H = 0; this.label = label;
    this.canvas = document.createElement('canvas'); this.canvas.width = atlasW; this.canvas.height = 256; this.ctx = this.canvas.getContext('2d');
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = (n, c) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * c), c); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.aFoot = mk('f', 3); this.aSize = mk('s', 2); this.aFb = mk('b', 1); this.aUV = mk('u', 4); this.aA = mk('a', 1);
    this.geo.setAttribute('iFoot', this.aFoot); this.geo.setAttribute('iSize', this.aSize); this.geo.setAttribute('iFb', this.aFb); this.geo.setAttribute('iUV', this.aUV); this.geo.setAttribute('iA', this.aA);
    this.uniforms = { uMap: { value: null }, uRight: { value: new THREE.Vector3(1, 0, 0) }, uUp: { value: new THREE.Vector3(0, 1, 0) } };
    this.mat = new THREE.ShaderMaterial({ vertexShader: BB_VERT, fragmentShader: BB_FRAG, uniforms: this.uniforms, transparent: true, depthWrite: true, depthTest: true, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(this.geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
    this.tex = null; this.texH = 0;
  }
  begin() { this.items.length = 0; }
  // wx,wz: foot on the ground; lift: height of the foot; wT,hT: box in tiles; fb: foot height as a fraction of the box; ppt: pixels per tile
  add(it) { if (this.items.length < this.max) this.items.push(it); }
  flush(renderer, camera) {
    const items = this.items, W = this.W, pad = 2;
    let k = 1, H = 0, placed;
    const cap = this.cap || (this.cap = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 1024 : 2048);   // phones: a smaller atlas to upload each frame
    for (let attempt = 0; attempt < 7; attempt++) {
      placed = []; let x = 0, y = 0, rowH = 0;
      const order = items.map((it, i) => ({ it, i, pw: Math.max(4, Math.ceil(it.wT * it.ppt * k)) + pad * 2, ph: Math.max(4, Math.ceil(it.hT * it.ppt * k)) + pad * 2 })).sort((a, b) => b.ph - a.ph);
      for (const o of order) {
        if (x + o.pw > W) { x = 0; y += rowH; rowH = 0; }
        o.px = x; o.py = y; x += o.pw; rowH = Math.max(rowH, o.ph); placed.push(o);
      }
      H = y + rowH;
      if (H <= cap) break;
      k *= 0.8;
    }
    // The atlas only ever grows: re-creating a big GPU texture each time a wave's count of health bars changed churned memory on phones.
    const need = Math.max(256, Math.ceil(H / 256) * 256, this.texH);
    if (need !== this.texH) {
      this.tex?.dispose(); this.canvas.height = need; this.texH = need;
      this.tex = new THREE.CanvasTexture(this.canvas); this.tex.generateMipmaps = false; this.tex.minFilter = THREE.LinearFilter; this.tex.magFilter = THREE.LinearFilter;
      this.uniforms.uMap.value = this.tex;
    }
    const ctx = this.ctx; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, need);
    let n = 0;
    for (const o of placed) {
      const it = o.it, ppt = it.ppt * k, cw = o.pw - pad * 2, ch = o.ph - pad * 2, cx0 = o.px + pad, cy0 = o.py + pad;
      ctx.save(); ctx.beginPath(); ctx.rect(cx0, cy0, cw, ch); ctx.clip();
      ctx.setTransform(1, 0, 0, 1, cx0 + cw / 2 - it.ex * ppt, cy0 + ch * (1 - it.fb) - it.ey * ppt);
      it.draw(ppt, ctx);
      ctx.restore();
      this.aFoot.setXYZ(n, it.wx, it.lift || 0, it.wz); this.aSize.setXY(n, cw / ppt, ch / ppt);
      this.aFb.setX(n, it.fb); this.aA.setX(n, it.alpha ?? 1);
      this.aUV.setXYZW(n, cx0 / W, 1 - (cy0 + ch) / need, (cx0 + cw) / W, 1 - cy0 / need);
      n++;
    }
    this.geo.instanceCount = n;
    for (const a of [this.aFoot, this.aSize, this.aFb, this.aUV, this.aA]) a.needsUpdate = true;
    this.tex.needsUpdate = true;
    this.axes(camera);
  }
  axes(camera) {
    camera.updateMatrixWorld(); const e = camera.matrixWorld.elements;
    this.uniforms.uRight.value.set(e[0], e[1], e[2]); this.uniforms.uUp.value.set(e[4], e[5], e[6]);
  }
  dispose() { this.tex?.dispose(); this.geo.dispose(); this.mat.dispose(); }
}

export class Renderer3D extends Renderer {
  constructor(spriteCanvas, glCanvas, tiltIdx = 1) {
    super(spriteCanvas);
    if (!THREE) throw new Error('loadThree() first');
    this.sctx = this.ctx;                   // the sprite layer
    this.glc = glCanvas;
    this.noTall = true;                     // trees and rocks become upright sprites; the ground texture stays flat
    this.splitAim = true;                   // aim reticles go on the ground, not on the sprite layer
    this.tiltIdx = Math.max(0, Math.min(TILTS.length - 1, tiltIdx | 0));
    this.bgTs = 64; this.gts = 40;
    this.ground = document.createElement('canvas'); this.gctx = this.ground.getContext('2d');
    this.R = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: 'high-performance' });
    this.R.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.5, 700);
    this.pickCam = new THREE.PerspectiveCamera(46, 1, 0.5, 700);
    this.vp = new THREE.Matrix4();
    this._p = { x: 0, y: 0, s: 1, sv: 1 };
    this.worldKey = ''; this.world = null; this.tall = []; this.tallKey = '';
    this.amb = new THREE.AmbientLight(0xffffff, 1.35); this.scene.add(this.amb);
    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0x5a7040, 0.7); this.scene.add(this.hemi);   // sky above, grass bounce below: tops lit, sides shaded
    this.sun = new THREE.DirectionalLight(0xfff3dc, 1.4); this.scene.add(this.sun, this.sun.target);
    this.R.shadowMap.type = THREE.PCFSoftShadowMap;
    // If the phone reclaims the GPU (memory pressure, app switch), don't die with a frozen frame: tell the play screen.
    this.lost = false;
    glCanvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; if (this.destroyed) return; try { this.onLost?.(); } catch { /* ignore */ } }, false);   // (our own teardown releases the context too: that is not a loss)
    this.kit = makeKit(THREE); this.U = makeUnits(this.kit); this.um = new Map(); this.bodyless = true;
    this.models = new Map(); this.castleModel = null; this.ghostModel = null;
    this.bb = new Billboards(700, 2048); this.scene.add(this.bb.mesh);
    this.fx3 = new Fx3D(THREE, this.scene, this.kit);   // 3D shot, smoke, fire and debris
    this.weather = new Weather3D(THREE, this.scene, this.kit);   // snow, sand and twisters, embers, mist
    // soft contact shadows under every foe, soldier and troop (one instanced draw)
    this.unitBlobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.kit.tex('blob'), transparent: true, depthWrite: false, opacity: 0.8 }), 600);
    this.unitBlobs.frustumCulled = false; this.unitBlobs.renderOrder = 2; this.unitBlobs.count = 0; this.scene.add(this.unitBlobs);
    this.bbStatic = new Billboards(260, 2048); this.scene.add(this.bbStatic.mesh);
  }

  // Low-power mode for devices that cannot keep up: no shadow maps, 1x resolution, no grass tufts, lighter weather.
  setLowPower(on, game) {
    this.lowPower = !!on;
    this.R.shadowMap.enabled = this.caps.shadows; this.sun.castShadow = this.R.shadowMap.enabled;
    if (this.world) this.world.traverse((o) => { if (o.userData.detail) o.visible = !on; });
    this._size = '';
  }
  // What the Graphics setting allows right now (src/game/quality.js). New 3D extras check this.caps.decExtras.
  get caps() { return qualityCaps(this.quality, { reduced: this.reduced, lowPower: this.lowPower }); }
  setTilt(i, game) { this.tiltIdx = Math.max(0, Math.min(TILTS.length - 1, i | 0)); if (game) this.fit(game); }

  // ---------- sizing ----------
  resize(w, h, dpr, game) {
    // Phones: a 3D frame at 1.5x looks nearly as sharp as 2x for far less GPU memory and fill; low-power mode drops to 1x.
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    dpr = this.lowPower ? 1 : coarse ? Math.min(dpr, 1.5) : dpr;
    // Re-allocating the canvases on every tiny layout change (iOS address bar, toasts) churns GPU memory: skip no-op resizes.
    if (this._size === `${w}|${h}|${dpr}`) { if (game) this.fit(game); return; }
    this._size = `${w}|${h}|${dpr}`;
    this.dpr = dpr; this.w = w; this.h = h; this.vw = w; this.kx = 1;
    for (const c of [this.c, this.glc]) { c.style.width = w + 'px'; c.style.height = h + 'px'; }
    this.c.width = Math.round(w * dpr); this.c.height = Math.round(h * dpr);
    this.R.setPixelRatio(dpr); this.R.setSize(w, h, false);
    this.camera.aspect = this.pickCam.aspect = w / Math.max(1, h);
    if (game) this.fit(game);
  }

  fit(game) {
    this.gmap = game.map;
    this.bgKey = ''; this._bgSeen = '';
    this.worldKey = '';                      // rebuild scenery for the new map
    this.fitCamera(game);
    this.ts = Math.max(8, Math.floor(this.h / (game.map.rows + 2)));   // only used by code that wants a rough tile size
  }

  get isWall() { return !this.chaseOn && !!TILTS[this.tiltIdx].wall; }

  // ---------- Warrior mode: a third-person camera over your warrior's shoulder ----------
  // yaw is the way the camera looks across the map (0 = towards +y); drag turns it, and it swings in behind you as you run.
  setChase(on, game) {
    this.chaseOn = !!on;
    this.chase = this.chase || { yaw: null, pitch: 0.58, dist: 3.3 };
    if (game) this.fit(game);
  }
  chaseBy(dyaw) { if (this.chase) this.chase.yaw = Math.atan2(Math.sin((this.chase.yaw || 0) + dyaw), Math.cos((this.chase.yaw || 0) + dyaw)); }
  // The way the camera looks, as a unit vector on the map (x, y): what "up" on the movement stick means.
  chaseForward() { const y = this.chase?.yaw || 0; return { x: Math.sin(y), y: Math.cos(y) }; }
  fitChase(game, dt = 0, shx = 0, shy = 0) {
    const cam = this.camera, C = game.champ, ch = this.chase, portrait = this.w < this.h * 0.9;
    cam.fov = portrait ? 66 : 56; cam.aspect = this.w / Math.max(1, this.h); cam.updateProjectionMatrix();
    const tx = C ? C.x : game.map.castle.x, ty = C ? C.y : game.map.castle.y;
    if (ch.yaw == null) { const a = C ? C.ang : 0; ch.yaw = Math.atan2(Math.cos(a), Math.sin(a)); }
    if (ch.x === undefined || !dt) { ch.x = tx; ch.y = ty; }
    else { const k = Math.min(1, dt * 9); ch.x += (tx - ch.x) * k; ch.y += (ty - ch.y) * k; }
    let D = ch.dist * (portrait ? 1.22 : 1), P = ch.pitch;
    const fx = Math.sin(ch.yaw), fz = Math.cos(ch.yaw), lift = (C?.air || 0) * 0.5, c = game.map.castle;
    // never put the lens inside the keep: close in and look down more steeply until the camera stands clear of it
    for (let i = 0; i < 12 && Math.hypot(ch.x - fx * D * Math.cos(P) - c.x, ch.y - fz * D * Math.cos(P) - c.y) < 1.9; i++) { D = Math.max(1.5, D - 0.3); P = Math.min(1.05, P + 0.07); }
    ch.dEff = ch.dEff == null || !dt ? D : ch.dEff + (D - ch.dEff) * Math.min(1, dt * 6); ch.pEff = ch.pEff == null || !dt ? P : ch.pEff + (P - ch.pEff) * Math.min(1, dt * 6);
    D = ch.dEff; P = ch.pEff;
    cam.position.set(ch.x - fx * D * Math.cos(P) + shx * 0.25, 0.4 + D * Math.sin(P) + shy * 0.2 + lift, ch.y - fz * D * Math.cos(P));
    cam.lookAt(ch.x + fx * 1.25, 0.5 + lift, ch.y + fz * 1.25); cam.updateMatrixWorld(true);
    this.cam = { chase: true, cx: ch.x, tz: ch.y, D, pitch: P, shift: 0, yaw: ch.yaw };
    this.pickCam.position.copy(cam.position); this.pickCam.quaternion.copy(cam.quaternion); this.pickCam.fov = cam.fov; this.pickCam.aspect = cam.aspect;
    this.pickCam.projectionMatrix.copy(cam.projectionMatrix); this.pickCam.projectionMatrixInverse.copy(cam.projectionMatrixInverse); this.pickCam.updateMatrixWorld(true);
    if (!dt || Math.abs((this._chaseSkyP ?? -9) - P) > 0.03 || this._chaseSkyW !== this.w) { this._chaseSkyP = P; this._chaseSkyW = this.w; this.fitSky(game); }
  }

  // First-person pose: eyes on the battlements, turned toward where the horde comes from; `look` is the player's turn and tilt.
  wallBase(game) {
    const c = game.map.castle, p = game.map.paths[0][0], dx = p.x - c.x, dz = p.y - c.y;
    return Math.atan2(dx, dz);
  }
  lookBy(dyaw, dpitch, game) {
    const L = this.look || (this.look = { yaw: 0, pitch: -0.36 });
    L.yaw = Math.max(-1.9, Math.min(1.9, L.yaw + dyaw)); L.pitch = Math.max(-1.0, Math.min(0.15, L.pitch + dpitch));
    this.fitCamera(game);
  }
  fitWall(game) {
    const cam = this.camera, c = game.map.castle, L = this.look || (this.look = { yaw: 0, pitch: -0.36 });
    cam.fov = TILTS[this.tiltIdx].fov; cam.aspect = this.w / Math.max(1, this.h); cam.updateProjectionMatrix();
    const a = this.wallBase(game) + L.yaw, cp = Math.cos(L.pitch);
    // eyes on the battlements, at the very edge of the wall, so nothing of your own blocks the field
    const b0 = this.wallBase(game), ex = c.x + Math.sin(b0) * 0.15, ez = c.y + Math.cos(b0) * 0.15, ey = 3.7;   // right at the parapet's edge
    cam.position.set(ex, ey, ez);
    cam.lookAt(ex + Math.sin(a) * cp, ey + Math.sin(L.pitch), ez + Math.cos(a) * cp); cam.updateMatrixWorld(true);
    this.cam = { wall: true, cx: c.x, tz: c.y, D: 0, pitch: 0, shift: 0, yaw: 0 };
    this.pickCam.position.copy(cam.position); this.pickCam.quaternion.copy(cam.quaternion); this.pickCam.fov = cam.fov; this.pickCam.aspect = cam.aspect;
    this.pickCam.projectionMatrix.copy(cam.projectionMatrix); this.pickCam.projectionMatrixInverse.copy(cam.projectionMatrixInverse); this.pickCam.updateMatrixWorld(true);
    this.fitSky(game);
  }

  // The foe nearest a screen point (CSS px) within `r` px, judged where it is drawn (so tall and flying foes are hit where they appear).
  pickScreen(game, px, py, r = 46) {
    this.matrices();
    let best = null, bd = r;
    for (const e of game.enemies) {
      if (e.dead || e.burrowT > 0 || !game.isVisible(e)) continue;
      const lift = e.size * 0.45 + (e.air ? 0.5 : 0), p = this.proj(e.x, e.y, lift);
      if (!p) continue;
      const d = Math.hypot(p.x - px, p.y - py) - e.size * 0.35 * p.s;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  fitCamera(game) {
    if (this.chaseOn && game.champ !== undefined) return this.fitChase(game);
    if (TILTS[this.tiltIdx].wall) return this.fitWall(game);
    const { cols, rows } = game.map, tilt = TILTS[this.tiltIdx], cam = this.camera, V = THREE.Vector3;
    // tall phone boards tip further over, so the map is not a thin strip
    const pitch = (tilt.pitch + (this.w < this.h * 0.9 ? 16 : 0)) * Math.PI / 180;
    cam.fov = tilt.fov; cam.aspect = this.w / Math.max(1, this.h); cam.updateProjectionMatrix();
    const yaw = this.yaw || 0;
    const corners = [new V(0, 0, 0), new V(cols, 0, 0), new V(0, 0, rows), new V(cols, 0, rows)];
    const pose = (D, tz) => {
      cam.position.set(cols / 2 + D * Math.cos(pitch) * Math.sin(yaw), D * Math.sin(pitch), tz + D * Math.cos(pitch) * Math.cos(yaw)); cam.lookAt(cols / 2, 0, tz); cam.updateMatrixWorld(true);
      let minX = 9, maxX = -9, minY = 9, maxY = -9;
      for (const c of corners) { const p = c.clone().project(cam); minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
      return { minX, maxX, minY, maxY };
    };
    const top = tilt.top, bottom = -0.97, tz = rows / 2;
    let D = 6;
    for (; D < 220; D += 0.5) { const e = pose(D, tz); if (e.maxX - e.minX <= 1.9 && e.maxY - e.minY <= top - bottom) break; }
    const e = pose(D, tz);
    // a lens shift (not a camera move) lifts the picture so the map's far edge sits at `top`: the scale stays put
    let shift = (top + bottom) / 2 - (e.minY + e.maxY) / 2;   // centred in the free band, so a wide, short board floats mid-screen
    // pinch zoom and pan (see zoomBy/panBy): closer in, looking at a point off the board's centre
    const z = this.zoom || 1, P = this.pan || (this.pan = { x: 0, z: 0 });
    let cx = cols / 2;
    if (z > 1.001) {
      const lim = (n) => n / 2 * (1 - 1 / z) + 0.5;
      P.x = Math.max(-lim(cols), Math.min(lim(cols), P.x)); P.z = Math.max(-lim(rows), Math.min(lim(rows), P.z));
      D /= z; shift /= z; cx += P.x;
      pose(D, tz + P.z);
    } else { P.x = 0; P.z = 0; }
    const tzz = tz + P.z;
    cam.projectionMatrix.elements[9] -= shift; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    if (z > 1.001) { cam.position.set(cx + D * Math.cos(pitch) * Math.sin(yaw), D * Math.sin(pitch), tzz + D * Math.cos(pitch) * Math.cos(yaw)); cam.lookAt(cx, 0, tzz); cam.updateMatrixWorld(true); }
    this.cam = { D, tz: tzz, pitch, cx, shift, yaw };
    this.pickCam.position.copy(cam.position); this.pickCam.quaternion.copy(cam.quaternion); this.pickCam.fov = cam.fov; this.pickCam.aspect = cam.aspect;
    this.pickCam.projectionMatrix.copy(cam.projectionMatrix); this.pickCam.projectionMatrixInverse.copy(cam.projectionMatrixInverse); this.pickCam.updateMatrixWorld(true);
    if (!this.orbiting) this.fitSky(game);
  }

  // Swing the view around the field (radians; 0 = the default view from the south).
  setYaw(y, game) {
    y = Math.max(-1.4, Math.min(1.4, y));
    if (Math.abs(y - (this.yaw || 0)) < 1e-4) return;
    this.yaw = y; this.orbiting = true; this.fitCamera(game);
    clearTimeout(this._skyT); this._skyT = setTimeout(() => { this.orbiting = false; try { this.fitSky(game); } catch {} }, 250);
  }

  // Pinch to zoom (1× to 2.6×) round the point between the fingers, and drag to pan, in the tilted 3D views.
  canZoom() { return !this.isWall && !this.chaseOn; }
  zoomBy(f, px, py, game) {
    if (!this.canZoom()) return;
    const before = this.toWorld(px, py);
    this.zoom = Math.max(1, Math.min(2.6, (this.zoom || 1) * f));
    if (this.zoom < 1.03) this.zoom = 1;
    this.orbiting = true; this.fitCamera(game);
    const after = this.toWorld(px, py);
    if (this.zoom > 1 && before.x > -999 && after.x > -999) { this.pan.x += before.x - after.x; this.pan.z += before.y - after.y; this.fitCamera(game); }
    this.settleSky(game);
  }
  panBy(dx, dy, px, py, game) {
    if (!this.canZoom() || !((this.zoom || 1) > 1)) return;
    const a = this.toWorld(px, py), b = this.toWorld(px + dx, py + dy);
    if (a.x < -999 || b.x < -999) return;
    this.pan.x -= b.x - a.x; this.pan.z -= b.y - a.y;
    this.orbiting = true; this.fitCamera(game); this.settleSky(game);
  }
  resetZoom(game) { this.zoom = 1; this.pan = { x: 0, z: 0 }; this.fitCamera(game); }
  settleSky(game) { clearTimeout(this._skyT); this._skyT = setTimeout(() => { this.orbiting = false; try { this.fitSky(game); } catch {} }, 250); }

  // A horizon haze behind everything, lined up with where the camera's horizon falls on screen.
  fitSky(game) {
    const bi = (game.biomeIdx ? game.biomeIdx() : biomeIndex(game.wave)), S = SKIES[bi] || SKIES[0];
    const far = this.isWall || this.chaseOn ? new THREE.Vector3().setFromMatrixPosition(this.camera.matrixWorld).add(new THREE.Vector3(0, 0, 0).setFromMatrixColumn(this.camera.matrixWorld, 2).multiplyScalar(-1).setY(0).normalize().multiplyScalar(1e5)).project(this.camera) : new THREE.Vector3(this.cam.cx, 0, -1e5).project(this.camera);
    const hy = Math.min(1, Math.max(0, (1 - far.y) / 2));            // 0 = top of screen
    const c = document.createElement('canvas'); c.width = 4; c.height = 256;
    const g = c.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, S.top); grad.addColorStop(Math.max(0.01, Math.min(0.99, hy)), S.horizon); grad.addColorStop(1, S.horizon);
    g.fillStyle = grad; g.fillRect(0, 0, 4, 256);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    this.scene.background?.dispose?.(); this.scene.background = tex;
    this.skyBi = bi;
  }

  // ---------- projection (world tile -> screen px) ----------
  matrices() {
    const cam = this.camera; cam.updateMatrixWorld(true);
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  }

  // Screen position and scale (px per tile) of the tile point (x, y) lifted h tiles off the ground. null when behind the camera.
  proj(x, y, h = 0) {
    const e = this.vp.elements, W = this.w, H = this.h;
    const cx = e[0] * x + e[4] * h + e[8] * y + e[12], cy = e[1] * x + e[5] * h + e[9] * y + e[13], cw = e[3] * x + e[7] * h + e[11] * y + e[15];
    if (cw < 0.05) return null;
    const p = this._p;
    p.x = (cx / cw * 0.5 + 0.5) * W; p.y = (0.5 - cy / cw * 0.5) * H;
    // horizontal scale = d(screen x)/d(world x); depth scale = d(screen y)/d(world z)
    p.s = Math.abs((e[0] * cw - cx * e[3]) / (cw * cw)) * 0.5 * W;
    p.sv = Math.abs((e[9] * cw - cy * e[11]) / (cw * cw)) * 0.5 * H;
    return p;
  }

  toScreen(x, y, h = 0) { this.matrices(); const p = this.proj(x, y, h); return p ? { x: p.x, y: p.y, s: p.s } : null; }

  toWorld(px, py) {
    const nx = px / this.w * 2 - 1, ny = -(py / this.h * 2 - 1), cam = this.pickCam;
    const v = new THREE.Vector3(nx, ny, 0.5).unproject(cam), o = cam.position;
    const dy = v.y - o.y;
    if (dy > -1e-6) return { x: -1000, y: -1000 };
    const t = -o.y / dy;
    return { x: o.x + (v.x - o.x) * t, y: o.z + (v.z - o.z) * t };
  }

  // Hooks used by the 2D drawers: aim every following draw at the projected foot point of (x, y).
  beginItem(x, y, lift = 0) {
    if (this.flat) return true;
    const p = this.proj(x, y, lift), ctx = this.sctx;
    if (!p) { this.ts = 0.001; ctx.setTransform(1, 0, 0, 1, -9999, -9999); return false; }
    this.ts = p.s; this._item = true;
    const d = this.dpr; ctx.setTransform(d, 0, 0, d, p.x * d - x * p.s * d, p.y * d - y * p.s * d);
    return true;
  }
  endItem() { if (this.flat) return; this.sctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); this.ts = this.baseTs; this._item = false; }
  put(x, y, fn, lift = 0) {
    if (!this.beginItem(x, y, lift)) { this.endItem(); return; }
    const p = this._p;
    if (p.x < -160 || p.x > this.w + 160 || p.y < -200 || p.y > this.h + 120) { this.endItem(); return; }
    fn(); this.endItem();
  }

  // ---------- the 3D world ----------
  ensureWorld(game, B) {
    const bi = (game.biomeIdx ? game.biomeIdx() : biomeIndex(game.wave));
    const key = `${game.map.id}|${game.mapSeed || game.seed}|${bi}|${this.theme?.ground ? this.theme.id : ''}|${this.tiltIdx}${game.decBiome ? '|x' + (this.caps.decExtras ? 1 : 0) : ''}`;
    if (key === this.worldKey) return;
    this.worldKey = key;
    this.disposeWorld();
    const m = game.map, cols = m.cols, rows = m.rows, grp = new THREE.Group(), S = SKIES[bi] || SKIES[0];
    const rnd = rngOf(hashStr(key));
    const grass = new THREE.Color(B.grass).multiplyScalar(0.9);
    this.scene.fog = new THREE.Fog(new THREE.Color(S.horizon), 38, 190);
    // the open country around the board
    const sur = surroundFor(game.decBiome);   // v1.70.6: a December field is ringed by its own ground (cloud sea, iron floor, drowned plain), not a meadow
    const big = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshLambertMaterial(sur ? { color: new THREE.Color(sur.color), map: sur.textured ? fieldTexture(THREE, bi) : null } : { color: grass, map: fieldTexture(THREE, bi) }));
    big.rotation.x = -Math.PI / 2; big.position.set(cols / 2, -0.04, rows / 2); grp.add(big);
    // the board itself
    this.mapMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    const mapMesh = new THREE.Mesh(new THREE.PlaneGeometry(cols, rows), this.mapMat);
    mapMesh.rotation.x = -Math.PI / 2; mapMesh.position.set(cols / 2, 0, rows / 2); grp.add(mapMesh);
    this.ovMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false });
    const ov = new THREE.Mesh(new THREE.PlaneGeometry(cols, rows), this.ovMat);
    ov.rotation.x = -Math.PI / 2; ov.position.set(cols / 2, 0.015, rows / 2); grp.add(ov);
    this.ground.width = cols * this.gts; this.ground.height = rows * this.gts;
    this.ovMat.map?.dispose?.(); this.ovTex = new THREE.CanvasTexture(this.ground); this.ovTex.colorSpace = THREE.SRGBColorSpace; this.ovMat.map = this.ovTex; this.ovMat.needsUpdate = true;
    // raised terraces become real blocks
    const highs = []; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (m.tileAt(x, y) === T.HIGH) highs.push([x, y]);
    if (highs.length) {
      const side = new THREE.MeshLambertMaterial({ color: 0xa39a88, map: this.kit.tex('stone') }), topM = new THREE.MeshLambertMaterial({ color: new THREE.Color(shade(B.grass, 0.14)), map: fieldTexture(THREE, bi, 1) });
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.94, 0.45, 0.94), [side, side, topM, side, side, side], highs.length);
      const mx = new THREE.Matrix4();
      highs.forEach(([x, y], i) => { mx.makeTranslation(x + 0.5, 0.225, y + 0.5); im.setMatrixAt(i, mx); });
      grp.add(im);
    }
    // a coast: open sea runs off the board's seaward edges to the horizon
    const sea = m.sea ? seaRects(m) : [];
    const wetAt = (x, z, pad = 0) => sea.some(([x0, z0, x1, z1]) => x > x0 - pad && x < x1 + pad && z > z0 - pad && z < z1 + pad);
    this.seaParts = null;
    addBoardEdge(THREE, grp, this.kit, cols, rows, B, bi, rnd, m, wetAt);
    // terrain detail: a fine grain of blades, pebbles and soil multiplied over the painted board, and 3D grass tufts
    if (typeof document !== 'undefined') {
      const dm = new THREE.MeshBasicMaterial({ map: detailTexture(THREE, cols, rows), transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true, fog: false });
      const det = new THREE.Mesh(new THREE.PlaneGeometry(cols, rows), dm); det.rotation.x = -Math.PI / 2; det.position.set(cols / 2, 0.006, rows / 2); det.renderOrder = 0; grp.add(det);
    }
    if (this.quality !== 'low') { const tufts = grassTufts(THREE, m, bi, B, rnd); tufts.userData.detail = true; tufts.visible = !this.lowPower; grp.add(tufts); }
    // water: a glossy, rippling sheet over the painted pools (it catches the sun; the ripples drift in draw())
    const wet = []; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (m.tileAt(x, y) === T.WATER) wet.push([x, y]);
    this.waterTex = null;
    if (wet.length && typeof document !== 'undefined') {
      this.waterTex = waterTexture(THREE);
      const wm = new THREE.MeshPhongMaterial({ color: m.sea ? (SEA[bi] || SEA[0])[1] : bi === 2 ? '#cfeaff' : bi === 3 ? '#ff8a40' : '#7cc4f0', map: this.waterTex, transparent: true, opacity: m.sea ? 0.32 : bi === 3 ? 0.75 : 0.5, shininess: 90, specular: new THREE.Color('#ffffff'), depthWrite: false, ...(bi === 3 && !m.sea ? { emissive: new THREE.Color('#a03a10'), emissiveIntensity: 0.6 } : {}) });
      const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), wm, wet.length), mx = new THREE.Matrix4(), rot = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
      wet.forEach(([x, y], i) => { mx.makeTranslation(x + 0.5, 0.03, y + 0.5).multiply(rot); im.setMatrixAt(i, mx); });
      im.renderOrder = 3; grp.add(im);
      if (sea.length) { waves(wm, m); this.seaParts = addOcean(THREE, grp, this.kit, m, sea, bi, rnd, wetAt, wm); }
    }
    // mountains and hills far off
    const mtn = new THREE.Color(shade(S.horizon, bi >= 3 ? 0.05 : -0.32)), hill = new THREE.Color(B.grass).multiplyScalar(0.78);
    for (let i = 0; i < (sur && !sur.trees ? 0 : 30); i++) {
      const far = i < 18, h = far ? 14 + rnd() * 26 : 3 + rnd() * 5, r = far ? 10 + rnd() * 16 : 4 + rnd() * 5;
      const geo = far ? new THREE.ConeGeometry(r, h, 5 + Math.floor(rnd() * 3)) : new THREE.SphereGeometry(r, 10, 6, 0, TAU, 0, Math.PI / 2);
      const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: far ? mtn : hill, flatShading: true }));
      const side = rnd() < 0.5 ? -1 : 1;
      if (far) mesh.position.set(cols / 2 + (rnd() - 0.5) * 240, h / 2 - 0.5, -(75 + rnd() * 70));
      else mesh.position.set(cols / 2 + side * (cols / 2 + 18 + rnd() * 60), 0, -10 + rnd() * (rows + 24));
      if (wetAt(mesh.position.x, mesh.position.z, r)) { mesh.geometry.dispose(); mesh.material.dispose(); continue; }
      grp.add(mesh);
    }
    // forests: low-poly pines scattered outside the board
    const N = sur && !sur.trees ? 0 : 340, fol = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 2.6, 6), sway(new THREE.MeshLambertMaterial({ flatShading: true }), 0.006, 'forest'), N);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.2, 0.9, 5), sway(new THREE.MeshLambertMaterial({ color: 0x5b3d24 }), 0.006, 'forest'), N);
    const mx = new THREE.Matrix4(), col = new THREE.Color(), base = new THREE.Color(bi === 2 ? '#d7ecf5' : bi === 3 ? '#3a2a28' : bi === 4 ? '#2a3550' : shade(B.grass, -0.36));
    let n = 0, tries = 0;
    const vil = !(sur && !sur.village) && (sea.length || !m.sea) ? villageSpot(m, wetAt) : null;
    while (n < N && tries++ < 6000) {
      const x = cols / 2 + (rnd() - 0.5) * 150, z = -70 + rnd() * (rows + 80);
      if (x > -5 && x < cols + 5 && z > -5 && z < rows + 5) continue;
      if (wetAt(x, z, 1.5) || (vil && Math.hypot(x - vil.x, z - vil.z) < 7)) continue;
      if (rnd() < 0.45 && z > rows + 2 && Math.abs(x - cols / 2) < cols) continue;     // keep the foreground clear
      const sc = 0.5 + rnd() * 0.7;
      mx.makeScale(sc, sc, sc); mx.setPosition(x, 0.9 * sc + 0.3 * sc, z); fol.setMatrixAt(n, mx);
      mx.makeScale(sc, sc, sc); mx.setPosition(x, 0.45 * sc, z); trunk.setMatrixAt(n, mx);
      col.copy(base).offsetHSL((rnd() - 0.5) * 0.04, 0, (rnd() - 0.5) * 0.08); fol.setColorAt(n, col);
      n++;
    }
    fol.count = trunk.count = n;
    grp.add(fol, trunk);
    // life around the field: a hamlet with a turning windmill and smoking chimneys, birds overhead, cloud shadows drifting by
    this.village = vil ? addVillage(THREE, grp, this.kit, vil, bi, rnd) : null;
    this.birds = addBirds(THREE, grp, m, bi, sea.length > 0);
    this.clouds = addCloudShadows(THREE, grp, cols, rows);
    this.biome3d = game.decBiome ? new Biome3D(THREE, grp, game, { extras: this.caps.decExtras, B }) : null;   // v1.70.6 (DEC-192/193/194): water over the flood always; the scenery extras on Full
    this.fitSky(game);
    // atmosphere: light colour and strength follow the land
    const L = LIGHTS[bi] || LIGHTS[0];
    this.amb.color.set(L.amb[0]); this.amb.intensity = L.amb[1] * 0.55; this.sun.color.set(L.sun[0]); this.sun.intensity = L.sun[1] * 1.25;
    this.hemi.color.set(S.top).lerp(new THREE.Color('#ffffff'), 0.5); this.hemi.groundColor.set(grass).multiplyScalar(0.8); this.hemi.intensity = L.amb[1] * 0.6;
    this.scene.fog.near = L.fog[0]; this.scene.fog.far = L.fog[1];
    this.fogBase = { near: L.fog[0], far: L.fog[1], color: this.scene.fog.color.clone(), sun: this.sun.intensity, hemi: this.hemi.intensity, amb: this.amb.intensity, sunColor: this.sun.color.clone() };
    // sun and shadows
    const cx = cols / 2, cz = rows / 2, R = Math.hypot(cols, rows) / 2 + 3;
    this.sun.position.set(cx - 12, 24, cz + 9); this.sun.target.position.set(cx, 0, cz); this.sunHome = this.sun.position.clone(); this._dnOn = false;
    const shOn = this.caps.shadows;   // Full only: Light and Balanced never draw shadow maps
    this.R.shadowMap.enabled = shOn; this.sun.castShadow = shOn;
    const sc = this.sun.shadow.camera; sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 1; sc.far = 80; sc.updateProjectionMatrix();
    const sm = this.quality === 'high' && this.w > 900 ? 2048 : 1024; this.sun.shadow.mapSize.set(sm, sm); this.sun.shadow.bias = -0.0008; this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(cols, rows), new THREE.ShadowMaterial({ opacity: L.shadow, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.set(cx, 0.008, cz); sh.receiveShadow = true; sh.renderOrder = 1; grp.add(sh);
    this.scene.add(grp); this.world = grp;
    // the castle
    const sk = CASTLE_SKINS[this.cosmetics.castle] || CASTLE_SKINS.stone;
    this.castleModel = buildCastle(this.kit, sk); this.castleSk = sk;
    this.castleModel.g.position.set(m.castle.x, 0, m.castle.y); this.castleModel.g.traverse((o) => { if (o.isMesh) { o.castShadow = !o.userData.noShadow; o.receiveShadow = !o.userData.noShadow; } });
    grp.add(this.castleModel.g);
    // the battlements you stand on in the first-person wall view
    this.parapet = buildParapet(this.kit, sk);
    this.parapet.g.position.set(m.castle.x, 0, m.castle.y); this.parapet.g.rotation.y = this.wallBase(game); this.parapet.g.visible = false;
    grp.add(this.parapet.g);
    // trees and rocks that stand on the board: drawn once into their own atlas
    this.tall = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const t = m.tileAt(x, y);
      if (t === T.TREE || t === T.ROCK) this.tall.push({ x: x + 0.5, y: y + 0.5, kind: t, seed: (((x * 73856093) ^ (y * 19349663)) >>> 0) % 1000 / 1000 });
    }
    this.bbStatic.begin();
    const Bm = this.biome(game), keep = { ctx: null };
    if (this.tall.length) grp.add(boardScenery(THREE, this.tall, bi, B));
    for (const o of this.quality === 'sprites' ? this.tall : []) {
      this.bbStatic.add({ wx: o.x, wz: o.y, lift: 0, wT: 2.2, hT: 2.2, fb: 0.28, ppt: 72, ex: o.x, ey: o.y,
        draw: (ppt, ctx) => { if (o.kind === T.TREE) drawTreeV2(ctx, o.x * ppt, o.y * ppt, ppt, bi, o.seed); else drawRock(ctx, o.x * ppt, o.y * ppt, ppt, Bm); } });
    }
    this.bbStatic.flush(this.R, this.camera);
  }

  // The living scenery: the windmill turns, chimneys smoke, birds wheel overhead, cloud shadows drift, the ocean swells and the
  // lighthouse lamp sweeps round.
  tickLife(game, dt) {
    const V = this.village;
    if (V) {
      V.sails.rotation.z -= dt * 0.9;
      V.smokeT = (V.smokeT || 0) - dt;
      if (V.smokeT <= 0) { V.smokeT = 0.35; const c = V.chimneys[Math.floor(Math.random() * V.chimneys.length)]; this.fx3.smoke.add({ x: c.x + (Math.random() - 0.5) * 0.05, y: c.y, z: c.z, vx: 0.25 + Math.random() * 0.1, vy: 0.45, vz: (Math.random() - 0.5) * 0.1, drag: 0.6, life: 2.6, size: (k) => 0.1 + 0.45 * k, c0: '#cfcac2', c1: '#e8e4dc' }); }
    }
    if (this.birds) tickBirds(this.birds, this.time);
    if (this.clouds) { this.clouds.map.offset.x = (this.time * 0.006) % 1; this.clouds.map.offset.y = (this.time * 0.0035) % 1; }
    const P = this.seaParts;
    if (P) {
      if (P.beam) P.beam.rotation.y = this.time * 0.9;
      if (P.lamp) P.lamp.material.opacity = 0.75 + Math.sin(this.time * 3) * 0.2;
    }
  }

  disposeWorld() {
    if (!this.world) return;
    this.scene.remove(this.world);
    for (const m of this.models.values()) this.scene.remove(m.root); this.models.clear();
    for (const r of this.um.values()) this.dropUnit(r); this.um.clear();
    if (this.ghostModel) { this.scene.remove(this.ghostModel.root); this.ghostModel = null; }
    this.castleModel = null; this.plotSet = null; this.biome3d = null;
    this.world.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach((q) => { q.map?.dispose?.(); q.dispose?.(); }); });
    this.world = null;
  }

  destroy() { this.destroyed = true; this.disposeWorld(); this.fx3.dispose(); this.weather.dispose(); this.bb.dispose(); this.bbStatic.dispose(); this.scene.background?.dispose?.(); this.R.dispose(); this.R.forceContextLoss?.(); }

  // ---------- frame ----------
  draw(game, fx, dt, ui = {}) {
    if (this.lost) return;
    this.time += dt; this.dt = dt; this.fx = fx; this.ui = ui;
    const B = this.biome(game), ts0 = this.baseTs = Math.max(8, Math.floor(this.h / (game.map.rows + 2)));
    this.ensureWorld(game, B);
    const bi = (game.biomeIdx ? game.biomeIdx() : biomeIndex(game.wave));
    if (bi !== this.skyBi) { this.worldKey = ''; this.ensureWorld(game, B); }
    // shake nudges the camera; the pick camera stays put so aiming is steady
    // Reduced motion (DEC-071): no camera shake at all, and a quarter of the 3D particles.
    const caps = this.caps;
    const [shx, shy] = caps.cameraShake ? fx.shakeOffset() : [0, 0];
    this.fx3.particleScale = caps.particleScale;
    const cam = this.camera, c0 = this.cam;
    if (c0.wall) { /* first person: the pose is set by fitWall */ } else if (c0.chase) this.fitChase(game, dt, shx, shy);
    else { cam.position.set(c0.cx + c0.D * Math.cos(c0.pitch) * Math.sin(c0.yaw || 0) + shx * 0.6, c0.D * Math.sin(c0.pitch) + shy * 0.4, c0.tz + c0.D * Math.cos(c0.pitch) * Math.cos(c0.yaw || 0)); cam.lookAt(c0.cx, 0, c0.tz); }
    this.bbStatic.axes(cam);
    if (this.waterTex && !this.reduced) { this.waterTex.offset.x = (this.time * 0.03) % 1; this.waterTex.offset.y = (this.time * 0.018) % 1; }
    if (!this.reduced) { WIND.value = this.time; this.tickLife(game, dt); }
    this.biome3d?.update(game, dt, this.reduced);
    if (this.castleModel) this.castleModel.g.visible = !c0.wall;
    if (this.parapet) this.parapet.g.visible = !!c0.wall;
    this.matrices();

    // ---- ground textures ----
    const sctx = this.sctx, gctx = this.gctx;
    this.ts = this.bgTs; const dprKeep = this.dpr; this.dpr = 1;
    this.buildBg(game);
    this.dpr = dprKeep;
    if (this.bgKey !== this._bgSeen) {
      this._bgSeen = this.bgKey;
      this.mapTex?.dispose();
      this.mapTex = new THREE.CanvasTexture(this.bg); this.mapTex.colorSpace = THREE.SRGBColorSpace;
      this.mapTex.anisotropy = Math.min(8, this.R.capabilities.getMaxAnisotropy());
      this.mapMat.map = this.mapTex; this.mapMat.needsUpdate = true;
    }
    this.ctx = gctx; this.ts = this.gts; this.flat = true;
    gctx.setTransform(1, 0, 0, 1, 0, 0); gctx.clearRect(0, 0, this.ground.width, this.ground.height);
    this.syncPlots(game);
    this.drawGroundLayer(game, fx, dt, ui);
    this.flat = false;
    this.ovTex.needsUpdate = true;

    // ---- solid things: tower models, castle, sprite billboards ----
    this.syncTowers(game);
    if (game.assault) this.syncFortress(game);
    this.updateHero(game, dt);
    if (this.castleModel) {
      tickCastle(this.castleModel, game, this.time, this.castleSk, this.reduced);
      this.castleSmoke3D(game, dt);
    }
    this.ctx = sctx;
    this.syncUnits(game);
    // 3D weather runs on phones too (the flat screen tint is what small screens skip); Reduced motion turns it off
    if (!this.reduced) {
      // the fog and light of the weather show on every setting; its particles only on Full
      this.weather.update(game, dt, !this.caps.weatherFx ? 'off' : this.lowPower ? 'low' : this.w < 700 ? 'med' : 'high');
      const A = this.weather.atmosphere(), F = this.fogBase;
      if (F) {
        this.scene.fog.near = F.near * A.fog; this.scene.fog.far = Math.max(F.near * A.fog + 6, F.far * A.fog);
        this.scene.fog.color.copy(F.color); if (A.tint) { this._tint ||= new THREE.Color(); this.scene.fog.color.lerp(this._tint.set(A.tint), A.amt); }
        this.sun.intensity = F.sun * A.light; this.hemi.intensity = F.hemi * (0.5 + 0.5 * A.light);
      }
      // dust kicked up at the feet of the sandstorm's twisters
      if (Math.random() < dt * 20) for (const f of this.weather.feet()) this.fx3.smoke.add({ x: f.x + (Math.random() - 0.5) * 0.6, y: 0.05, z: f.z + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5) * 1.5, vy: 0.4, vz: (Math.random() - 0.5) * 1.5, drag: 1.5, life: 1, size: (k) => 0.1 + 0.25 * k, c0: '#c8a26a', c1: '#e0c89a' });
    }
    this.dayNight(game, dt, caps);   // v1.70.4 (DEC-262/263): the sun's hour and the night's torches, Full only
    if (game.night && this.fogBase) {
      const F = this.fogBase; this.sun.intensity = F.sun * 0.22; this.sun.color.set('#9fb0ff'); this.amb.intensity = (this._amb0 ??= this.amb.intensity) * 0.35; this.hemi.intensity = F.hemi * 0.3;
      this.scene.fog.color.set('#0b1028'); this.scene.fog.near = F.near * 0.4; this.scene.fog.far = F.far * 0.45;
      this.nightLights(game);
    }
    this.fx3.pal = this.pal;
    this.fx3.projectiles(game); this.fx3.arts(game, dt); this.fx3.update(this.reduced ? dt * 1.5 : dt);
    this.buildBillboards(game, bi);
    this.R.render(this.scene, cam);

    // ---- screen-space layer: bars, labels, shots, effects ----
    this.ts = ts0;
    sctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); sctx.clearRect(0, 0, this.w, this.h);
    this.drawOverlay(game, fx, dt, ui);
  }

  // ---------- v1.70.4 (B10) ----------
  // Smoke from the battered keep (stage 2 up) and embers from its fires (stage 3), from the 3D pools, at a rate per second.
  // The pools keep a quarter of it under Reduced motion. Never so thick that the gate is hidden.
  castleSmoke3D(game, dt) {
    const m = this.castleModel, L = CASTLE_LOOK[m.stage || 0];
    if (!L.smoke || !m.p.smokeAt) return;
    const c = game.map.castle, r = Math.random;
    if (r() < L.smoke * dt) { const a = m.p.smokeAt[r() < 0.5 ? 0 : 1]; this.fx3.smoke.add({ x: c.x + a.x, y: a.y, z: c.y + a.z, vx: 0.15 + r() * 0.1, vy: 0.5, vz: (r() - 0.5) * 0.1, drag: 0.5, life: 2.4, size: SMOKE3D, c0: '#5a5450', c1: '#a8a29a' }); }
    if (L.embers && r() < L.embers * dt) this.fx3.fire.add({ x: c.x - 0.95 + (r() - 0.5) * 0.1, y: 0.95, z: c.y + 0.36, vx: (r() - 0.5) * 0.3, vy: 0.8 + r() * 0.5, vz: 0.1, drag: 1, life: 0.8, size: EMBER3D, c0: '#ffc070', c1: '#902a08' });
  }

  // The day/night cycle (DEC-262) and the night's torches (DEC-263). caps.dayNight: Full graphics without Reduced motion.
  // It only multiplies the biome's own light, and never in Night Siege (which keeps its own darkness and its own rules).
  // Visual only: the engine never reads any of it (tests/dec-gfx.test.mjs).
  dayNight(game, dt, caps) {
    const F = this.fogBase;
    if (!F) return;
    if (!caps.dayNight || game.night) {
      if (this._dnOn) {   // switched off mid-battle: back to the biome's steady light
        this._dnOn = false; this.dayClock = null;
        this.amb.intensity = F.amb; this.sun.color.copy(F.sunColor); if (this.sunHome) this.sun.position.copy(this.sunHome);
        if (this.reduced || !caps.dayNight) { this.sun.intensity = F.sun; this.hemi.intensity = F.hemi; this.scene.fog.color.copy(F.color); }
      }
      this.fx3.torchesOff();
      return;
    }
    this._dnOn = true;
    const t = (this.dayClock ||= new DayClock()).step(game.wave || 1, dt);
    const D = sampleDay(t, this._day ||= { col: [1, 1, 1], fog: [1, 1, 1] });
    const tmp = this._dnCol ||= new THREE.Color();
    this.sun.intensity *= D.sun; this.hemi.intensity *= D.hemi; this.amb.intensity = F.amb * D.amb;   // the weather pass set sun and hemi fresh this frame
    this.sun.color.copy(F.sunColor).lerp(tmp.setRGB(D.col[0], D.col[1], D.col[2]), Math.min(0.85, Math.max(0, (1 - D.sun) * 2.2)));
    if (D.fogAmt > 0) this.scene.fog.color.lerp(tmp.setRGB(D.fog[0], D.fog[1], D.fog[2]), D.fogAmt);
    const tg = this.sun.target.position, R = 27, el = D.elev, az = D.azim;
    this.sun.position.set(tg.x + Math.sin(az) * Math.cos(el) * R, Math.max(4, Math.sin(el) * R), tg.z + Math.cos(az) * Math.cos(el) * R * 0.6 + 6);
    // torches: Full with the December extras on, once dusk sets in
    if (caps.decExtras && D.night > 0.02 && !this.isWall) {
      const list = this._torches || (this._torches = []);
      list.length = 0; this._ti = -1;
      for (const tw of game.towers) if (!tw.ruined && !TOWERS[tw.type]?.trap) list.push(this.torchAt(tw, game));
      const c = game.map.castle;
      list.push(this.torchAt({ cx: c.x - 0.24, cy: c.y + 0.5 }, game, 0.62, 1.6), this.torchAt({ cx: c.x + 0.24, cy: c.y + 0.5 }, game, 0.62, 1.6));
      this.fx3.torches(list, D.night, this.time, this.reduced);
    } else this.fx3.torchesOff();
  }
  torchAt(tw, game, h = 1.05, r = 1.1) {
    const o = (this._tpool ||= []); const i = (this._ti = ((this._ti || 0) + 1) % 80);   // reused records: no allocation per frame
    const rec = o[i] || (o[i] = { x: 0, y: 0, z: 0, r: 0 });
    rec.x = tw.cx + 0.18; rec.z = tw.cy + 0.18; rec.y = h + this.liftOf(game, tw.cx, tw.cy); rec.r = r;
    return rec;
  }

  liftOf(game, x, y) { return game.map.tileAt(Math.floor(x), Math.floor(y)) === T.HIGH ? 0.45 : 0; }

  // Build plots as real stonework: an open plot is a raised flagstone plinth ringed with kerb stones (gold-capped on high ground),
  // a ruined plot a heap of tumbled blocks. Rebuilt only when a plot is claimed, built on or cleared.
  syncPlots(game) {
    const m = game.map;
    if (!m.plots || !this.world || this.quality === 'sprites') { if (this.plotSet) this.plotSet.root.visible = false; return; }
    if (!this.plotSet || this.plotSet.world !== this.world) {
      const N = m.plots.length, stone = this.kit.tex('stone');
      const root = new THREE.Group();
      const plinth = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.36, 0.41, 0.07, 14), new THREE.MeshLambertMaterial({ color: '#c9bfa8', map: stone }), N);
      const inner = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.24, 0.012, 14), new THREE.MeshLambertMaterial({ color: '#a89f8a', map: stone }), N);
      const kerb = new THREE.InstancedMesh(new THREE.BoxGeometry(0.27, 0.065, 0.09), new THREE.MeshLambertMaterial({ color: '#8f8676', map: stone, flatShading: true }), N * 8);
      const cap = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.06, 0), new THREE.MeshLambertMaterial({ color: '#f2b33d', emissive: new THREE.Color('#5a3a00') }), N);
      const rub = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.1, 0), new THREE.MeshLambertMaterial({ color: '#8d8474', map: stone, flatShading: true }), N * 5);
      for (const im of [plinth, inner, kerb, rub]) { im.castShadow = true; im.receiveShadow = true; }
      root.add(plinth, inner, kerb, cap, rub); this.world.add(root);
      this.plotSet = { world: this.world, root, plinth, inner, kerb, cap, rub, key: '' };
      this.drawsPlinths = true;
    }
    const P = this.plotSet; P.root.visible = true;
    let key = game.claimed.size + '|';
    for (const t of game.towers) key += t.x * 37 + t.y + ',';
    if (key === P.key) return;
    P.key = key;
    const mx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
    let a = 0, b = 0, c = 0, d = 0;
    for (const p of m.plots) {
      if (game.towerAt(p.x, p.y)) continue;
      const x = p.x + 0.5, z = p.y + 0.5, y0 = this.liftOf(game, x, z), seed = ((p.x * 73856093) ^ (p.y * 19349663)) >>> 0, r = rngOf(seed);
      if (game.claimed.has(p.k)) {
        mx.makeTranslation(x, y0 + 0.035, z); P.plinth.setMatrixAt(a, mx);
        mx.makeTranslation(x, y0 + 0.072, z); P.inner.setMatrixAt(a++, mx);
        for (let k = 0; k < 8; k++) {
          const an = (k / 8) * TAU + r() * 0.15; e.set(0, -an - Math.PI / 2, 0); q.setFromEuler(e); sc.set(0.9 + r() * 0.25, 1, 1);
          mx.compose(v.set(x + Math.cos(an) * 0.4, y0 + 0.07, z + Math.sin(an) * 0.4), q, sc); P.kerb.setMatrixAt(b++, mx);
        }
        sc.set(1, 1, 1);
        if (p.high) { mx.makeTranslation(x, y0 + 0.13, z); P.cap.setMatrixAt(c++, mx); }
      } else {
        for (let k = 0; k < 5; k++) {
          const an = r() * TAU, dd = k ? 0.12 + r() * 0.2 : 0, s0 = k ? 0.6 + r() * 0.5 : 1.4;
          e.set(r() * 3, r() * 3, r() * 3); q.setFromEuler(e); sc.set(s0, s0 * 0.7, s0);
          mx.compose(v.set(x + Math.cos(an) * dd, y0 + 0.04 * s0, z + Math.sin(an) * dd), q, sc); P.rub.setMatrixAt(d++, mx);
        }
        sc.set(1, 1, 1);
      }
    }
    P.plinth.count = a; P.inner.count = a; P.kerb.count = b; P.cap.count = c; P.rub.count = d;
    for (const im of [P.plinth, P.inner, P.kerb, P.cap, P.rub]) im.instanceMatrix.needsUpdate = true;
  }

  // Keep one 3D model per tower; create, pose and retire them as the game changes.
  syncTowers(game) {
    const live = new Set();
    for (const t of game.towers) {
      if (TOWERS[t.type].trap) continue;
      live.add(t);
      let m = this.models.get(t);
      if (!m) {
        const sk = TOWER_SKINS[this.cosmetics.towerSkin] || TOWER_SKINS.classic;
        m = buildTowerModel(this.kit, t.type, sk);
        if (!m) continue;
        m.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        this.scene.add(m.root); this.models.set(t, m);
      }
      m.root.position.set(t.cx, this.liftOf(game, t.cx, t.cy) - (game.decBiome === 'sunken' && game.towerFlooded(t) ? 0.14 : 0), t.cy);   // a drowned tower sits low in the water
      tickTowerModel(this.kit, m, t, this.time, TOWERS[t.type]);
      const ps = this.popScale(t);   // spring up when built, bounce when upgraded
      if (ps) { m.root.scale.set(ps[0], ps[1], ps[0]); m.popped = true; } else if (m.popped) { m.root.scale.set(1, 1, 1); m.popped = false; }
    }
    for (const [t, m] of this.models) if (!live.has(t)) { this.scene.remove(m.root); this.models.delete(t); }
    // the ghost while placing
    const g = this.ghost;
    if (g && !TOWERS[g.type].trap) {
      if (!this.ghostModel || this.ghostModel.type !== g.type) {
        if (this.ghostModel) this.scene.remove(this.ghostModel.root);
        const sk = TOWER_SKINS[this.cosmetics.towerSkin] || TOWER_SKINS.classic;
        const gm = buildTowerModel(this.kit, g.type, sk);
        if (gm) {
          gm.root.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.55; o.castShadow = false; } });
          this.scene.add(gm.root);
        }
        this.ghostModel = gm;
      }
      if (this.ghostModel) {
        this.ghostModel.root.visible = true;
        this.ghostModel.root.position.set(g.x + 0.5, this.liftOf(game, g.x, g.y), g.y + 0.5);
        tickTowerModel(this.kit, this.ghostModel, { aim: -Math.PI / 2, tier: 1, cx: g.x, cy: g.y }, this.time, TOWERS[g.type]);
      }
    } else if (this.ghostModel) this.ghostModel.root.visible = false;
  }

  // The horde's war camp in an attack: a timber gatehouse with two towers and a palisade at every gate.
  syncFortress(game) {
    const F = game.fortress, key = game.mapSeed + '|' + game.gates.map((g) => g.x.toFixed(2) + ',' + g.y.toFixed(2)).join(';');
    if (this._fortKey !== key) {
      if (this._fort) { this.scene.remove(this._fort.g); this._fort = null; }
      this._fortKey = key;
      const k = this.kit, T = THREE, g = new T.Group(), gates = [];
      for (const gt of game.gates) {
        const p = game.map.paths.find((pp) => Math.hypot(pp[0].x - gt.x, pp[0].y - gt.y) < 0.6) || game.map.paths[0];
        const nx = p[1] ? p[1].x - p[0].x : 1, ny = p[1] ? p[1].y - p[0].y : 0;
        const G = new T.Group(); G.position.set(gt.x, 0, gt.y); G.rotation.y = Math.atan2(nx, ny);
        const body = new T.Group(); G.add(body);
        const wood = '#5a3a2a', dark = '#3a2418', stake = '#6b4a2a';
        body.add(k.box(0.95, 1.05, 0.45, wood, 0, 0, 0), k.box(0.5, 0.62, 0.48, '#241812', 0, 0, 0.01));                 // gatehouse and its gate
        body.add(k.box(1.05, 0.12, 0.55, dark, 0, 1.05, 0));
        for (const sx of [-0.62, 0.62]) body.add(k.cyl(0.2, 0.24, 1.35, wood, 7, sx, 0, 0), k.cone(0.27, 0.36, '#8a2a24', 7, sx, 1.35, 0));
        const parts = [];
        for (let i = -6; i <= 6; i++) if (Math.abs(i) >= 2) parts.push({ geo: new T.CylinderGeometry(0.06, 0.07, 0.8, 5), x: i * 0.17, y: 0.4, z: -Math.abs(i) * 0.03 });   // stakes either side of the gatehouse
        body.add(k.merged('palisade' + parts.length, parts, stake));
        const flag = k.box(0.02, 0.32, 0.42, '#b8233a', 0, 1.6, 0.21); body.add(k.cyl(0.02, 0.02, 0.75, dark, 5, 0, 1.1, 0), flag);
        g.add(G); gates.push({ G, body, flag });
      }
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.scene.add(g); this._fort = { g, gates };
    }
    const fallen = !(F.hp > 0), dmg = F.maxHp ? 1 - F.hp / F.maxHp : 0;
    for (const x of this._fort.gates) {
      x.body.scale.y = fallen ? Math.max(0.25, x.body.scale.y - this.dt * 2) : 1;
      x.body.rotation.z = fallen ? 0.12 : 0;
      x.body.position.x = F.flash > 0 ? (Math.random() - 0.5) * 0.05 : 0;
      x.flag.rotation.x = Math.sin(this.time * 4) * 0.25;
      x.flag.visible = !fallen;
    }
    if (dmg > 0.35 && !fallen && Math.random() < 0.05 * dmg) { const gt = game.gates[0]; this.fx?.burst(gt.x + (Math.random() - 0.5), gt.y - 0.5, 1, { color: ['#555', '#777', '#999'], speed: 0.25, life: 1.2, gravity: -0.9, size: 0.12 }); }
  }

  // ---------- unit models: foes, bosses, soldiers and troops ----------
  // How big a foe stands in 3D. Size grows more slowly than in the classic view, so an ogre is a head or two taller than a
  // grunt and your troops, not a giant beside a tower; ships are measured by their hulls.
  foeScale(e, r) {
    if (e.def?.naval) return e.size * 0.74;
    const base = 0.29 * Math.pow(Math.max(0.1, e.size) / 0.28, 0.72) * (e.boss ? 1.15 : 1);
    return base * (r.u.tag === 'flyer' ? (e.boss ? 0.75 : 0.9) : 1);
  }
  dropUnit(r) { this.scene.remove(r.u.root); for (const m of r.mats) m.dispose(); if (r.mound) { this.scene.remove(r.mound); } }

  unitRec(obj, make, x, y) {
    let r = this.um.get(obj);
    if (r) return r;
    const u = make(), mats = [], cache = new Map();
    u.root.rotation.order = 'YXZ';
    u.root.traverse((o) => {
      if (!o.isMesh) return;
      let m = cache.get(o.material);
      if (!m) { m = o.material.clone(); m.userData.e0 = m.emissive.clone(); m.userData.i0 = m.emissiveIntensity; m.userData.o0 = m.opacity; cache.set(o.material, m); mats.push(m); }
      o.material = m; o.castShadow = false; o.receiveShadow = false;   // units have soft blob shadows; real ones doubled the draw calls of a big wave
    });
    this.scene.add(u.root);
    r = { u, mats, st: { ph: Math.random() * 6, t: 0, moving: false, attack: false, swing: 0, hit: 0 }, lx: x, ly: y, heading: 0, age: 0, flash: false, alpha: 1 };
    u.flapOff = Math.random() * 6;
    this.um.set(obj, r);
    return r;
  }

  poseUnit(r, x, y, lift, scale, o) {
    const { u, st } = r, dt = this.dt;
    const dx = x - r.lx, dy = y - r.ly, moved = Math.hypot(dx, dy);
    if (dt > 0) {
      r.age += dt;
      st.moving = moved > o.eps && !o.still;
      if (st.moving) { st.ph += (moved / o.stride) * Math.PI; const want = -Math.atan2(dy, dx); let d = want - r.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); r.heading += d * Math.min(1, dt * 12); }
      st.hit = o.hit ? 1 : Math.max(0, st.hit - dt * 5);
    }
    r.lx = x; r.ly = y; st.t = this.time + (o.phase || 0); st.attack = !!o.attack; st.swing = o.swing || 0;
    this.U.animate(u, st);
    const pop = o.noPop ? 1 : Math.min(1, r.age / 0.3), pp = pop < 1 ? 1 - Math.pow(1 - pop, 3) * Math.cos(pop * 6) * 0.9 : 1;
    u.root.position.set(x, lift, y); u.root.rotation.y = r.heading; u.root.scale.setScalar(Math.max(0.02, scale * pp));
    const flash = !!o.hit;
    if (flash !== r.flash) { r.flash = flash; for (const m of r.mats) { if (flash) { m.emissive.setRGB(0.55, 0.55, 0.55); m.emissiveIntensity = 1; } else { m.emissive.copy(m.userData.e0); m.emissiveIntensity = m.userData.i0; } } }
    const a = Math.max(0, Math.min(1, o.alpha ?? 1));
    if (Math.abs(a - r.alpha) > 0.01) { r.alpha = a; for (const m of r.mats) { const t = a < 0.995; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; } m.opacity = m.userData.o0 * a; } }
  }

  syncUnits(game) {
    const live = new Set(), fog = game.mod.fog, K = this.kit;
    for (const e of game.enemies) {
      if (e.dead) continue;
      const r = this.unitRec(e, () => this.U.enemy(e), e.x, e.y);
      live.add(e); r.u.root.visible = !(fog && !game.isVisible(e));
      const buried = e.burrowT > 0;
      if (buried) {
        if (!r.mound) { r.mound = K.sph(0.5, '#7a5a3a', 0, 0, 0); r.mound.scale.set(1, 0.45, 0.8); r.mound.castShadow = true; this.scene.add(r.mound); }
        r.mound.visible = r.u.root.visible; r.mound.position.set(e.x, 0, e.y); r.mound.scale.set(e.size * 3, e.size * 1.4, e.size * 2.6);
        r.u.root.visible = false; r.lx = e.x; r.ly = e.y; continue;
      }
      if (r.mound) r.mound.visible = false;
      const fly = e.air ? 0.42 + Math.sin(this.time * 3 + (e.bob || 0)) * 0.05 : 0;
      this.poseUnit(r, e.x, e.y, fly + (e.air ? 0 : this.liftOf(game, e.x, e.y) * 0), this.foeScale(e, r),
        { eps: 0.0004, stride: Math.max(0.05, e.size * 0.9), hit: e.flash > 0, attack: !!e.blocker || !!(e.def && e.def.shoots && e.cd < 0.35) || (e.anchored && e.bcd > (e.def.naval?.bombard?.cd || 4) - 0.5), still: e.stunT > 0, phase: (e.bob || 0) * 3,
          alpha: e.stealthT > 0 ? 0.35 : r.u.ghost ? 0.62 : 1 });
      // a foe held by a soldier turns to fight it
      const b = e.blocker;
      if (b && !b.dead && b.x !== undefined) { r.heading = -Math.atan2(b.y - e.y, b.x - e.x); r.u.root.rotation.y = r.heading; }
      // a ship shows the crew it still carries
      if (r.u.crew) { const n = e.landed ? 0 : (e.cargo?.length || 0); r.u.crew.forEach((c, i) => { c.visible = i < n; }); }
      // the big ones raise dust as they stomp along
      if (!e.air && !e.naval && e.size >= 0.42 && r.st.moving && this.fx3 && !this.reduced) { r.dustT = (r.dustT || 0) - this.dt; if (r.dustT <= 0) { r.dustT = 0.45; this.fx3.dust(e.x, e.y, '#bfae90', false); } }
    }
    for (const c of this.corpses) {
      const r = this.unitRec(c, () => this.U.enemy(c.e), c.e.x, c.e.y);
      live.add(c);
      const k = Math.min(1, c.t / c.life);
      r.heading = r.heading || (c.e.vx < 0 ? Math.PI : 0);
      const e = c.e, scale = this.foeScale(e, r);
      if (r.u.tag === 'ship') {   // a sinking ship lists, settles and slips under
        r.st.sinking = Math.min(1, k * 1.4);
        this.poseUnit(r, e.x, e.y, -k * 0.5, scale, { eps: 1, stride: 1, hit: k < 0.1, noPop: true, alpha: Math.max(0, 1 - k * k * k) });
        continue;
      }
      this.poseUnit(r, e.x, e.y, e.air ? Math.max(0, 0.42 * (1 - k * k * 1.6)) : 0, scale, { eps: 1, stride: 1, hit: k < 0.14, noPop: true, alpha: Math.max(0, 1 - k * k) });
      r.u.root.rotation.x = c.dir * Math.min(1, k * 1.6) * 1.45; r.u.root.position.y -= k * 0.02;
    }
    for (const t of game.towers) for (const so of t.soldiers) {
      if (so.dead) continue;
      const r = this.unitRec(so, () => this.U.soldier(so), so.x, so.y); live.add(so);
      this.poseUnit(r, so.x, so.y, this.liftOf(game, so.x, so.y) * 0, 0.22, { eps: 0.0005, stride: 0.14, swing: so.swing || 0, attack: false, hit: false });
      if (so.target && !so.target.dead) { r.heading = -Math.atan2(so.target.y - so.y, so.target.x - so.x); r.u.root.rotation.y = r.heading; }
    }
    for (const u of game.garrison.units) {
      if (u.state === 'reserve' || u.dead) continue;
      if (u.engine) {   // the attack's siege engines (Assault): borrow the horde's own engine models
        const look = ENGINE_LOOK[u.id] || 'pavise', r = this.unitRec(u, () => this.U.enemy({ type: look, color: '#7a5a3a', gear: 1 }), u.x, u.y); live.add(u);
        this.poseUnit(r, u.x, u.y, 0, look === 'siegetower' ? 0.42 : 0.34, { eps: 0.0005, stride: 0.2, swing: u.swing || 0, hit: u.flash > 0 });
        continue;
      }
      const D = TROOPS[u.kind], r = this.unitRec(u, () => this.U.troop(u), u.x, u.y); live.add(u);
      this.poseUnit(r, u.x, u.y, D.flies ? 0.5 + Math.sin(this.time * 3 + u.slot) * 0.05 : 0, D.slots > 1 ? 0.3 : 0.25,
        { eps: 0.0005, stride: D.flies ? 0.3 : D.speed > 3 ? 0.35 : 0.14, swing: u.swing || 0, attack: !!u.target && u.swing <= 0 && false, hit: u.flash > 0, phase: u.slot });
      const tg = u.target || u.holding;   // a troop squaring up to a foe faces it
      if (tg && !tg.dead && !r.st.moving && tg.x !== undefined) { r.heading = -Math.atan2(tg.y - u.y, tg.x - u.x); r.u.root.rotation.y = r.heading; }
    }
    const C = game.champ;
    if (C && !C.dead) {
      const old = this.um.get(C);
      if (old && old.cid !== C.id) { this.dropUnit(old); this.um.delete(C); }   // changed warrior (the Armory of Arms): build the new figure
      const r = this.unitRec(C, () => this.U.champion(C.id), C.x, C.y); live.add(C); r.cid = C.id;
      const ranged = C.ranged;
      this.poseUnit(r, C.x, C.y, C.air || 0, 0.33, { eps: 0.0004, stride: 0.17, swing: C.swing > 0 && !ranged ? C.swing : 0, attack: ranged && (C.atkT > 0 || C.input.attack), hit: C.flash > 0, noPop: true,
        alpha: C.shieldT > 0 ? (Math.floor(this.time * 12) % 2 ? 0.45 : 1) : 1 });
      r.heading = -C.ang; r.u.root.rotation.y = r.heading;
      // a dodge is a roll: tip the body over for a moment
      r.u.root.rotation.z = C.dodgeT > 0 ? Math.sin((1 - C.dodgeT / 0.28) * Math.PI) * 0.9 : 0;
    }
    for (const [obj, r] of this.um) if (!live.has(obj)) { this.dropUnit(r); this.um.delete(obj); }
    // contact shadows: smaller and fainter for flyers, which hover above theirs
    const bl = this.unitBlobs, mx = this._bm || (this._bm = new THREE.Matrix4());
    let n = 0;
    for (const [obj, r] of this.um) {
      if (n >= 600 || !r.u.root.visible) continue;
      if (r.u.tag === 'ship') continue;   // ships sit in the water: no ground shadow
      const pos = r.u.root.position, sc = r.u.root.scale.x, air = pos.y > 0.15, rad = Math.max(0.12, sc * (r.u.tag === 'quad' || r.u.tag === 'golem' ? 1.7 : 1.15)) * (air ? 0.7 : 1);
      mx.makeScale(rad, 1, rad); mx.setPosition(pos.x, 0.011, pos.z); bl.setMatrixAt(n++, mx);
    }
    bl.count = n; bl.instanceMatrix.needsUpdate = true;
  }

  // Everything that walks, flies or stands as flat art goes into the atlas.
  buildBillboards(game, bi) {
    const bb = this.bb, m = game.map; bb.begin();
    const dpr = this.dpr;
    const ppt = (x, y, lo = 22, hi = 100) => { const p = this.proj(x, y); return p ? Math.max(lo, Math.min(hi, p.s * dpr)) : lo; };
    const add = (x, y, lift, box, fb, fn, extra = {}) => {
      const p = this.proj(x, y, lift); if (!p || p.x < -200 || p.x > this.w + 200 || p.y < -260 || p.y > this.h + 160) return;
      bb.add({ wx: x, wz: y, lift, wT: box, hT: box, fb, ppt: ppt(x, y), ex: x, ey: y, draw: (pp, ctx) => { this.ctx = ctx; this.ts = pp; fn(); this.ctx = this.sctx; }, ...extra });
    };
    const fog = game.mod.fog;
    // the bodies are 3D models (syncUnits); these sprites carry only what floats over them: bars, status rings, stars, ranks
    this.bodyless = true;
    for (const e of game.enemies) {
      if (e.dead || (fog && !game.isVisible(e))) continue;
      const over = e.hp < e.maxHp || e.boss || e.champion || e.shield > 0 || e.vanguard || e.slowT > 0 || e.poisonT > 0 || e.burnT > 0 || e.stunT > 0 || e.enraged || (this.pal.cb && (e.shred > 0 || threatClass(e) !== 'ground'));   // colourblind: class rings and status patterns
      if (over) add(e.x, e.y, 0, Math.max(1.9, e.size * 6), 0.22, () => this.drawEnemy(e, game));
      else this.animState(e, this.dt);
    }
    for (const c of this.corpses) c.t += this.dt;
    this.corpses = this.corpses.filter((c) => c.t < c.life);
    for (const t of game.towers) for (const so of t.soldiers) if (!so.dead && so.hp < so.maxHp) add(so.x, so.y, 0, 1.5, 0.22, () => this.drawSoldier(so));
    for (const u of game.garrison.units) if (u.state !== 'reserve' && !u.dead && (u.hp < u.maxHp || u.rank > 0 || u.flash > 0)) add(u.x, u.y, 0, TROOPS[u.kind].slots > 1 ? 2.4 : 1.9, 0.22, () => this.drawTroop(u));
    // the hero on the gatehouse
    const c = m.castle;
    if (this.castleModel && !this.isWall && !game.champ) {   // in the wall view you are the hero: no figure in front of the lens (and a Warrior is out on the field)
      const sk = this.castleSk, W = game.weapon || {};
      bb.add({ wx: c.x, wz: c.y + 0.05, lift: 1.26 - 0.4, wT: 1.9, hT: 1.9, fb: 0.2, ppt: ppt(c.x, c.y), ex: 0, ey: 0, draw: (pp, ctx) => {
        this.ts = pp; const s = pp * 1.1;
        ctx.lineWidth = pp * 0.035; ctx.strokeStyle = INK;
        drawHero(ctx, s, { aim: !game.enemies ? -0.6 : this.heroAim, t: this.time, pull: this.charge ? this.charge.amount || 0 : 0, kick: this.heroKick, weapon: W.id || 'longbow', ammo: W.ammo ?? 1, ...heroLook(this.cosmetics.hero, sk), hot: (game.combo || 0) >= 10 });
      } });
    }
    bb.flush(this.R, this.camera);
  }

  // Ground-level art: portals, plot foundations, ruins, ranges, zones, selection rings, traps.
  drawGroundLayer(game, fx, dt, ui) {
    const g = this.gctx, ts = this.gts;
    if (game.night) this.drawNightGround(game);
    this.drawPortals(game);
    this.drawPlotsFlat(game, ui);
    if (game.decBiome === 'sunken') drawFloodLayer(this, game);   // v1.70.6: the flooded ground, hatched, with its warning for the next one
    if (game.decBiome === 'sky') drawGustWarn(this, game);
    if (this.hints !== 'off') drawPathFlow(g, ts, game, this.time);   // which way the horde comes, between waves
    for (const f of game.fields) {
      const a = Math.min(1, f.t);
      g.fillStyle = `rgba(255,120,40,${0.3 * a})`; g.beginPath(); g.arc(f.x * ts, f.y * ts, f.r * ts, 0, TAU); g.fill();
      if (Math.random() < 0.3) fx.burst(f.x + (Math.random() - 0.5) * f.r, f.y + (Math.random() - 0.5) * f.r, 1, { color: ['#ffb347', '#e0532f'], speed: 0.4, life: 0.5, gravity: -2, size: 0.06 });
    }
    for (const z of game.zones || []) {
      const a = Math.min(1, z.t, (z.max - z.t) * 3 + 0.3), plague = z.kind === 'plague';
      g.fillStyle = plague ? `rgba(120,200,70,${0.3 * a})` : `rgba(160,150,130,${0.32 * a})`;
      g.beginPath(); g.arc(z.x * ts, z.y * ts, z.r * ts, 0, TAU); g.fill();
      g.strokeStyle = plague ? `rgba(170,240,110,${0.75 * a})` : `rgba(230,220,200,${0.75 * a})`; g.lineWidth = ts * 0.05;
      g.beginPath(); g.arc(z.x * ts, z.y * ts, z.r * ts, 0, TAU); g.stroke();
      if (Math.random() < 0.35) {
        const an = Math.random() * TAU, d = Math.sqrt(Math.random()) * z.r;
        fx.burst(z.x + Math.cos(an) * d, z.y + Math.sin(an) * d, 1, plague ? { color: ['#9be25a', '#5f9b34'], speed: 0.3, life: 0.9, gravity: -1, size: 0.1 } : { color: ['#cfc7b6', '#8a8472'], speed: 0.2, life: 0.4, gravity: -0.5, size: 0.06 });
      }
    }
    for (const v of game.volleys) {
      if (!v.warn) continue;
      const k = 1 - Math.max(0, v.t) / v.warn;
      g.strokeStyle = `rgba(255,90,40,${0.5 + 0.4 * Math.sin(this.time * 14)})`; g.lineWidth = ts * 0.07;
      g.beginPath(); g.arc(v.x * ts, v.y * ts, v.r * ts, 0, TAU); g.stroke();
      g.fillStyle = `rgba(255,90,40,${0.14 + 0.28 * k})`; g.beginPath(); g.arc(v.x * ts, v.y * ts, v.r * ts * k, 0, TAU); g.fill();
    }
    // traps lie flat on the ground
    for (const t of game.towers) if (TOWERS[t.type].trap) this.drawTower(t, game);
    const sel = this.selected;
    if (sel && game.towers.includes(sel)) {
      this.drawRange(sel.cx, sel.cy, sel.stats.range || TOWERS[sel.type].range || 0, sel.stats.minRange, true);
      g.strokeStyle = this.pal.select; g.lineWidth = ts * 0.07; g.beginPath(); g.arc(sel.cx * ts, sel.cy * ts, ts * 0.5, 0, TAU); g.stroke();   // palette token (DEC-065)
      if (sel.type === 'barracks' && sel.rallyPt) {
        const rp = sel.rallyPt; g.strokeStyle = 'rgba(242,179,61,0.9)'; g.lineWidth = ts * 0.05; g.setLineDash([ts * 0.12, ts * 0.08]);
        g.beginPath(); g.arc(rp.x * ts, rp.y * ts, ts * 0.42, 0, TAU); g.stroke(); g.setLineDash([]);
      }
    }
    if (this.ghost) {
      const def = TOWERS[this.ghost.type], hg = game.map.tileAt(this.ghost.x, this.ghost.y) === T.HIGH ? 0.6 : 0;
      this.drawRange(this.ghost.x + 0.5, this.ghost.y + 0.5, def.aura || (def.range ? def.range + hg : 0.6), def.minRange, this.ghost.ok);
      if (def.trap) { g.globalAlpha = 0.6; this.drawTower({ type: this.ghost.type, cx: this.ghost.x + 0.5, cy: this.ghost.y + 0.5, tier: 1, aim: -Math.PI / 2, recoil: 0, soldiers: [], ghost: true, hp: 1, maxHp: 1 }, game); g.globalAlpha = 1; }
      if (!this.ghost.ok) {
        g.strokeStyle = this.pal.bad; g.lineWidth = ts * 0.1; const gx = this.ghost.x * ts, gy = this.ghost.y * ts;
        g.beginPath(); g.moveTo(gx + ts * 0.2, gy + ts * 0.2); g.lineTo(gx + ts * 0.8, gy + ts * 0.8); g.moveTo(gx + ts * 0.8, gy + ts * 0.2); g.lineTo(gx + ts * 0.2, gy + ts * 0.8); g.stroke();
      } else drawPlotGlyph(g, ts, this.ghost.x, this.ghost.y, true, this.pal);   // a tick on a plot you can build on (DEC-063)
    } else if (this.hover && ui.placing === null && !game.over) {
      const h = this.hover;
      if (h.x >= 0 && h.y >= 0 && h.x < game.map.cols && h.y < game.map.rows) {
        g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = ts * 0.06;
        roundRect(g, h.x * ts + 2, h.y * ts + 2, ts - 4, ts - 4, ts * 0.12); g.stroke();
      }
    }
    drawCursorRings(g, ts, this.cursor, this.mark);   // flat on the ground, still (v1.70.1)
    if (game.champ) drawChampGround(g, ts, game, this.time);   // Warrior mode: your ring, swings, frost and the lock
    this.drawAim();
    if (this.charge) {
      const { x, y, amount } = this.charge;
      g.strokeStyle = amount >= 0.95 ? '#f2b33d' : 'rgba(255,255,255,0.9)'; g.lineWidth = ts * 0.08;
      if (amount > 0) { g.beginPath(); g.arc(x * ts, y * ts, ts * (0.5 - 0.2 * amount), -Math.PI / 2, -Math.PI / 2 + TAU * amount); g.stroke(); }
    }
  }

  // Night Siege: darkness over the board with soft pools of light round the castle, the towers' torches and glowing towers.
  drawNightGround(game) {
    const g = this.gctx, ts = this.gts, W = game.map.cols * ts, H = game.map.rows * ts;
    if (!this._night || this._night.width !== W) { this._night = document.createElement('canvas'); this._night.width = W; this._night.height = H; }
    const n = this._night.getContext('2d');
    n.globalCompositeOperation = 'source-over'; n.clearRect(0, 0, W, H); n.fillStyle = 'rgba(6,10,28,0.72)'; n.fillRect(0, 0, W, H);
    n.globalCompositeOperation = 'destination-out';
    const flick = 1 + 0.04 * Math.sin(this.time * 9);
    for (const l of game.lights() || []) {
      const r = l.r * ts * flick, grd = n.createRadialGradient(l.x * ts, l.y * ts, r * 0.15, l.x * ts, l.y * ts, r);
      grd.addColorStop(0, 'rgba(0,0,0,1)'); grd.addColorStop(0.7, 'rgba(0,0,0,0.85)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      n.fillStyle = grd; n.beginPath(); n.arc(l.x * ts, l.y * ts, r, 0, TAU); n.fill();
    }
    n.globalCompositeOperation = 'source-over';
    g.drawImage(this._night, 0, 0);
    // warm light where torches burn
    for (const l of game.lights() || []) { const r = l.r * ts * 0.9, grd = g.createRadialGradient(l.x * ts, l.y * ts, 0, l.x * ts, l.y * ts, r); grd.addColorStop(0, l.glow ? 'rgba(150,170,255,0.16)' : 'rgba(255,190,100,0.16)'); grd.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = grd; g.beginPath(); g.arc(l.x * ts, l.y * ts, r, 0, TAU); g.fill(); }
  }

  // Night Siege: dim the sun to moonlight and hang a few real lights on the castle and the brightest towers.
  nightLights(game) {
    const T = THREE;
    if (!this._nl) { this._nl = Array.from({ length: 8 }, () => { const l = new T.PointLight('#ffbf70', 0, 4, 1.4); this.scene.add(l); return l; }); }
    const L = (game.lights() || []).slice().sort((a, b) => b.r - a.r).slice(0, 8);
    this._nl.forEach((pl, i) => { const l = L[i]; if (!l) { pl.intensity = 0; return; } pl.position.set(l.x, 1.3, l.y); pl.color.set(l.glow ? '#a8b8ff' : '#ffbf70'); pl.distance = l.r * 1.8; pl.intensity = 2.2 * (1 + 0.06 * Math.sin(this.time * 8 + i)); });
  }

  // Plot foundations and ruins as flat top-down art (the ground layer foreshortens them for us).
  drawPlotsFlat(game, ui) {
    const g = this.gctx, ts = this.gts;
    if (!game.map.plots) return;
    const placing = ui.placing && !TOWERS[ui.placing]?.trap, pulse = 0.5 + 0.5 * Math.sin(this.time * 4);
    for (const p of game.map.plots) {
      if (game.towerAt(p.x, p.y)) continue;
      const cx = (p.x + 0.5) * ts, cy = (p.y + 0.5) * ts, open = game.claimed.has(p.k);
      g.lineJoin = 'round';
      if (open) {
        if (placing) { g.fillStyle = `rgba(255,214,102,${0.22 + 0.25 * pulse})`; g.beginPath(); g.arc(cx, cy, ts * 0.5, 0, TAU); g.fill(); }
        if (this.plotSet?.root.visible) { g.fillStyle = 'rgba(40,30,20,0.25)'; g.beginPath(); g.arc(cx + ts * 0.03, cy + ts * 0.04, ts * 0.44, 0, TAU); g.fill(); continue; }   // the 3D plinth stands here; just its footing
        g.strokeStyle = INK; g.lineWidth = ts * 0.05; g.fillStyle = '#9c927f';
        g.beginPath(); g.arc(cx, cy, ts * 0.4, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = '#b4ab97'; g.beginPath(); g.arc(cx, cy, ts * 0.27, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(30,36,51,0.35)'; g.lineWidth = ts * 0.03;
        for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; g.beginPath(); g.moveTo(cx + Math.cos(a) * ts * 0.27, cy + Math.sin(a) * ts * 0.27); g.lineTo(cx + Math.cos(a) * ts * 0.4, cy + Math.sin(a) * ts * 0.4); g.stroke(); }
        if (p.high) { g.fillStyle = '#f2b33d'; g.beginPath(); g.moveTo(cx - ts * 0.08, cy); g.lineTo(cx, cy - ts * 0.09); g.lineTo(cx + ts * 0.08, cy); g.lineTo(cx, cy + ts * 0.09); g.closePath(); g.fill(); }
      } else {
        if (this.plotSet?.root.visible) { g.fillStyle = 'rgba(60,50,40,0.3)'; g.beginPath(); g.arc(cx, cy, ts * 0.36, 0, TAU); g.fill(); continue; }
        g.strokeStyle = INK; g.lineWidth = ts * 0.04; g.fillStyle = '#7d7466';
        g.beginPath(); g.arc(cx, cy, ts * 0.36, 0, TAU); g.fill(); g.stroke();
        for (const [dx, dy, r] of [[-0.18, -0.1, 0.11], [0.14, -0.12, 0.09], [0.02, 0.14, 0.08], [0.2, 0.1, 0.07]]) { g.fillStyle = '#a69d8b'; g.beginPath(); g.arc(cx + dx * ts, cy + dy * ts, r * ts, 0, TAU); g.fill(); }
      }
    }
  }

  // Screen-space UI on top of the scene: bars and pips on towers, claim prices, shots, rings and effects.
  drawOverlay(game, fx, dt, ui) {
    const ctx = this.sctx, m = game.map;
    // claim price tags over ruined plots
    if (m.plots && !game.auto && (game.phase === 'build' || (ui.placing && !TOWERS[ui.placing]?.trap))) {   // Hero Mode's commander claims land itself
      const cost = game.claimCost ? game.claimCost() : 0;
      for (const p of m.plots) {
        if (game.towerAt(p.x, p.y) || game.claimed.has(p.k)) continue;
        const q = this.proj(p.x + 0.5, p.y + 0.5, 0.35); if (!q) continue;
        const ts = Math.min(Math.max(q.s, this.baseTs * 0.7), this.baseTs * 2.5), can = game.gold >= cost, label = '⛁' + cost;
        ctx.font = `800 ${Math.max(9, ts * 0.2)}px "Baloo 2", system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const w = ctx.measureText(label).width + ts * 0.16;
        ctx.fillStyle = can ? 'rgba(30,36,51,0.85)' : 'rgba(30,36,51,0.55)'; roundRect(ctx, q.x - w / 2, q.y - ts * 0.12, w, ts * 0.24, ts * 0.1); ctx.fill();
        ctx.fillStyle = can ? '#ffd666' : '#a9a29a'; ctx.fillText(label, q.x, q.y); ctx.textBaseline = 'alphabetic';
      }
    }
    // tower pips, health bars, jam marks and ally labels
    for (const t of game.towers) {
      if (TOWERS[t.type].trap || t.ghost) continue;
      const lift = this.liftOf(game, t.cx, t.cy);
      this.put(t.cx, t.cy, () => {
        const ts = this.ts;
        ctx.save(); ctx.translate(t.cx * ts, t.cy * ts);
        if (!t.ruined) {
          this.tierPips(t, ts * 0.47);
          if (t.disabledT > 0) {
            ctx.fillStyle = 'rgba(30,36,51,0.55)'; ctx.beginPath(); ctx.arc(0, -ts * 0.75, ts * 0.2, 0, TAU); ctx.fill();
            ctx.strokeStyle = '#f2b33d'; ctx.lineWidth = ts * 0.05; ctx.beginPath(); ctx.moveTo(-ts * 0.07, -ts * 0.88); ctx.lineTo(ts * 0.02, -ts * 0.74); ctx.lineTo(-ts * 0.03, -ts * 0.72); ctx.lineTo(ts * 0.08, -ts * 0.6); ctx.stroke();
          }
        }
        if (t.hp < t.maxHp) this.bar(-ts * 0.3, ts * 0.25, ts * 0.6, t.hp / t.maxHp, '#7fb24a');
        if (!this.isWall && this.hints !== 'off' && upgradeReady(game, t)) drawUpgradeArrow(ctx, ts, this.time, t.uid || 0, -1.75);   // gold arrow: you can afford an upgrade
        if (t.ally) {
          ctx.font = `700 ${Math.max(9, ts * 0.22)}px "Baloo 2", system-ui`; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 3;
          const label = `${t.ally} · ${t.allyWaves}`; ctx.strokeText(label, 0, -ts * 1.4); ctx.fillText(label, 0, -ts * 1.4);
        }
        ctx.restore();
      }, lift);
    }
    for (const t of game.towers) if (t.beam) for (const b of t.beam) this.beam3d(t, b);
    // Arc Fences between linked Tesla Coils.
    if (game.fences && game.fences.length) {
      const now = performance.now() / 1000;
      for (const f of game.fences) {
        if (f.a.ruined || f.b.ruined) continue;
        const pa = this.proj(f.a.cx, f.a.cy, 1.05), A = pa && { x: pa.x, y: pa.y, s: pa.s };   // proj() reuses one object
        const pb = this.proj(f.b.cx, f.b.cy, 1.05), B = pb && { x: pb.x, y: pb.y };
        if (!A || !B) continue;
        const off = f.a.disabledT > 0 || f.b.disabledT > 0, pulse = 0.5 + 0.2 * Math.sin(now * 7 + f.a.uid), n = 6;
        const line = () => { ctx.beginPath(); ctx.moveTo(A.x, A.y); for (let i = 1; i < n; i++) { const k = i / n, j = off ? 0 : Math.sin(now * 23 + i * 1.7 + f.b.uid) * A.s * 0.08; ctx.lineTo(A.x + (B.x - A.x) * k, A.y + (B.y - A.y) * k + j); } ctx.lineTo(B.x, B.y); };
        ctx.lineCap = 'round';
        ctx.strokeStyle = off ? 'rgba(140,160,170,0.3)' : `rgba(47,182,201,${pulse})`; ctx.lineWidth = Math.max(2, A.s * 0.09); line(); ctx.stroke();
        if (!off) { ctx.strokeStyle = `rgba(220,252,255,${pulse + 0.2})`; ctx.lineWidth = Math.max(1, A.s * 0.03); line(); ctx.stroke(); }
      }
    }
    for (const p of game.projectiles) if (!this.fx3.handles(p)) this.put(p.x, p.y, () => this.drawProjectile(p, fx));
    this.drawLoot(dt);
    this.drawTrails(dt);
    this.drawFx3d(fx);
    // Hero Mode aim assist: a gold lock ring with turning ticks round the foe the FIRE button will hit
    const L = this.heroLock;
    if (this.isWall && L && !L.dead) {
      const p = this.proj(L.x, L.y, L.size * 0.45 + (L.air ? 0.5 : 0));
      if (p) {
        const rr = Math.max(14, L.size * 1.25 * p.s), t = this.time * 3;
        ctx.save(); ctx.translate(p.x, p.y);
        ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
        ctx.strokeStyle = '#ffd666'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
        ctx.lineWidth = 3;
        for (let i = 0; i < 4; i++) { const a = t + i * Math.PI / 2; ctx.beginPath(); ctx.moveTo(Math.cos(a) * (rr + 3), Math.sin(a) * (rr + 3)); ctx.lineTo(Math.cos(a) * (rr + 10), Math.sin(a) * (rr + 10)); ctx.stroke(); }
        ctx.restore();
      }
    }
    // Commander Mode: the wave's bounty (a gold purse), a boss's open weak point (a pulsing target), the foe you marked
    if (game.cmdr) {
      for (const e of game.enemies) {
        if (e.dead || !(e.bounty || e.weakT > 0 || e.cmdrMarkT > 0)) continue;
        const p = this.proj(e.x, e.y, e.size * 0.45 + (e.air ? 0.5 : 0));
        if (!p) continue;
        const px = p.x, py = p.y, rr = Math.max(12, e.size * 1.1 * p.s), t = this.time;
        ctx.save(); ctx.translate(px, py); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (e.weakT > 0) {
          const k = 0.5 + 0.5 * Math.sin(t * 12);
          ctx.strokeStyle = `rgba(255,${120 + 80 * k},60,0.95)`; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(0, 0, rr * (0.55 + 0.15 * k), 0, TAU); ctx.stroke();
          ctx.fillStyle = `rgba(255,90,50,${0.35 + 0.3 * k})`; ctx.beginPath(); ctx.arc(0, 0, rr * 0.25, 0, TAU); ctx.fill();
        }
        if (e.cmdrMarkT > 0) {
          ctx.strokeStyle = '#ff4a3a'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 4]); ctx.lineDashOffset = -t * 20;
          ctx.beginPath(); ctx.arc(0, 0, rr * 1.15, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
          ctx.font = `${Math.max(14, rr * 0.7)}px system-ui`; ctx.fillText('🎯', rr * 1.1, -rr * 1.1);
        }
        if (e.bounty) { ctx.font = `${Math.max(16, rr * 0.8)}px system-ui`; ctx.fillText('💰', 0, -rr * 1.6 - Math.sin(t * 4) * 3); }
        ctx.restore();
      }
    }
    // the war camp's health over its main gate (an attack)
    if (game.assault && game.fortress?.hp > 0) {
      const gt = game.gates[0], q = this.proj(gt.x, gt.y, 1.9);
      if (q) {
        const w = Math.max(60, Math.min(160, q.s * 1.3)), f = Math.max(0, Math.min(1, game.fortress.hp / game.fortress.maxHp));
        ctx.fillStyle = INK; ctx.fillRect(q.x - w / 2 - 1, q.y - 1, w + 2, 8); ctx.fillStyle = '#5a2a2a'; ctx.fillRect(q.x - w / 2, q.y, w, 6);
        ctx.fillStyle = this.pal.boss; ctx.fillRect(q.x - w / 2, q.y, w * f, 6);
      }
    }
    // Warrior mode: your arrows and fire bolts in flight
    const C = game.champ;
    if (C && C.shots.length) {
      ctx.save(); ctx.lineCap = 'round';
      for (const sh of C.shots) {
        const a = this.proj(sh.x, sh.y, 0.42), b = this.proj(sh.x - sh.dx * 0.35, sh.y - sh.dy * 0.35, 0.42);
        if (!a || !b) continue;
        if (sh.kind === 'bolt') {
          const r = Math.max(4, a.s * 0.12);
          ctx.fillStyle = 'rgba(255,140,40,0.35)'; ctx.beginPath(); ctx.arc(a.x, a.y, r * 2, 0, TAU); ctx.fill();
          ctx.fillStyle = '#ffd27a'; ctx.beginPath(); ctx.arc(a.x, a.y, r, 0, TAU); ctx.fill();
          ctx.strokeStyle = 'rgba(255,160,60,0.6)'; ctx.lineWidth = r; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(a.x, a.y); ctx.stroke();
        } else {
          ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = Math.max(1.5, a.s * 0.035); ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(a.x, a.y); ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(1, a.s * 0.02); ctx.beginPath(); ctx.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2); ctx.lineTo(a.x, a.y); ctx.stroke();
        }
      }
      ctx.restore();
    }
    if (game.hazard.active > 0 && game.phase === 'wave' && !this.noWeatherFx) {
      const k = game.hazard.kind;
      ctx.fillStyle = k === 'sandstorm' ? 'rgba(230,190,110,0.08)' : k === 'blizzard' ? 'rgba(230,245,255,0.08)' : k === 'meteors' ? 'rgba(255,90,40,0.05)' : 'rgba(40,20,70,0.1)';
      ctx.fillRect(0, 0, this.w, this.h);
    }
  }

  beam3d(t, b) {
    const a = this.proj(t.cx, t.cy, 0.78); if (!a) return;
    const ax = a.x, ay = a.y;
    const e = b.e, c = this.proj(e.x, e.y, e.air ? 0.35 : 0.15); if (!c) return;
    const ctx = this.sctx, k = b.ramp / (t.stats.rampMax || 4), s = c.s;
    ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(255,220,120,${0.35 + 0.3 * k})`; ctx.lineWidth = s * (0.12 + 0.12 * k);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(c.x, c.y); ctx.stroke();
    ctx.strokeStyle = '#fffbe6'; ctx.lineWidth = s * (0.04 + 0.04 * k); ctx.stroke(); ctx.lineCap = 'butt';
  }

  // Effects in screen space: ground rings lie flat (squashed by the camera), particles and words stand up.
  drawFx3d(fx) {
    const ctx = this.sctx;
    if (this._burnAt) { for (const [x, y] of this._burnAt) fx.burst(x, y, 1, { color: ['#ffb347', '#e0532f', '#ffd25e'], speed: 0.5, life: 0.45, gravity: -3, size: 0.07 }); this._burnAt = null; }
    if (this._ember) { for (const [x, y] of this._ember) fx.burst(x, y, 1, { color: ['#ffb347', '#e0532f'], speed: 0.4, life: 0.5, gravity: -2.5, size: 0.05 }); this._ember = null; }
    if (this._smokeAt) { fx.burst(this._smokeAt[0], this._smokeAt[1], 1, { color: ['#888', '#aaa'], speed: 0.3, life: 1, gravity: -1.2, size: 0.12 }); this._smokeAt = null; }
    for (const f of fx.flashes) {
      const p = this.proj(f.x, f.y); if (!p) continue;
      const k = 1 - f.t / f.life, r = Math.max(0.1, f.r * (0.6 + 0.4 * (1 - k)));
      ctx.fillStyle = f.color; ctx.globalAlpha = k * 0.4; ctx.beginPath(); ctx.ellipse(p.x, p.y, r * p.s, r * p.sv, 0, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const r of fx.rings) {
      const p = this.proj(r.x, r.y); if (!p) continue;
      const k = r.t / r.life, rr = Math.max(0.1, r.r * (0.3 + 0.7 * k));
      ctx.strokeStyle = r.color; ctx.globalAlpha = 1 - k; ctx.lineWidth = Math.max(1, r.width * p.s * (1 - k * 0.5));
      ctx.beginPath(); ctx.ellipse(p.x, p.y, rr * p.s, rr * p.sv, 0, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const z of fx.zaps) {
      const k = 1 - z.t / z.life, pts = z.points.map((q) => { const p = this.proj(q.x, q.y, 0.5); return p && { x: p.x, y: p.y, s: p.s }; });
      if (pts.some((q) => !q)) continue;
      ctx.strokeStyle = z.color; ctx.lineWidth = pts[0].s * 0.06 * k; ctx.lineCap = 'round'; ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (i === 0) { ctx.moveTo(p.x, p.y); continue; }
        const q = pts[i - 1], j = p.s * 0.25;
        for (let n = 1; n <= 3; n++) { const f = n / 4; ctx.lineTo(q.x + (p.x - q.x) * f + (Math.random() - 0.5) * j, q.y + (p.y - q.y) * f + (Math.random() - 0.5) * j); }
        ctx.lineTo(p.x, p.y);
      }
      ctx.stroke(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = pts[0].s * 0.02 * k; ctx.stroke();
    }
    for (const q of fx.parts) {
      const p = this.proj(q.x, q.y); if (!p) continue;
      const k = 1 - q.t / q.life, r = Math.min(this.chaseOn ? 26 : Infinity, Math.max(0.5, q.size * p.s * (0.5 + 0.5 * k)));
      ctx.globalAlpha = Math.min(1, k * 1.5); ctx.fillStyle = q.color;
      if (q.shape === 'rect') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(q.spin); ctx.fillRect(-r, -r * 0.5, r * 2, r); ctx.restore(); }
      else if (q.shape === 'square') ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
      else { ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill(); }
    }
    ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    for (const t of fx.texts) {
      const p = this.proj(t.x, t.y, 0.4); if (!p) continue;
      const k = 1 - t.t / t.life, pop = t.t < 0.12 ? 1 + (0.12 - t.t) * 4 : 1, s = Math.min(Math.max(p.s, this.baseTs * 0.8), this.chaseOn ? 72 : Infinity);   // over the shoulder, words close to the lens must not fill the screen
      ctx.globalAlpha = Math.min(1, k * 2);
      ctx.font = `${t.bold ? 800 : 700} ${Math.round(t.size * s * pop)}px "Baloo 2", system-ui`;
      ctx.strokeStyle = INK; ctx.lineWidth = Math.max(2, s * 0.08);
      ctx.strokeText(t.str, p.x, p.y); ctx.fillStyle = t.color; ctx.fillText(t.str, p.x, p.y);
    }
    ctx.globalAlpha = 1;
  }
}


// ---------- scenery helpers for the 3D world ----------
const FIELD = ['#7fae5a', '#d9c48a', '#e9f1f4', '#5a4a44', '#3a4460'];
// A tiling grass (or sand, snow, ash) texture for the open country, so the land round the board is not one flat colour.
function fieldTexture(THREE, bi, rep = 140) {
  if (typeof document === 'undefined') return null;
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), r = rngOf(991 + bi * 31);
  g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 900; i++) { const v = 170 + Math.floor(r() * 85); g.fillStyle = `rgb(${v},${v},${v})`; g.globalAlpha = 0.5; const w = 1 + r() * 2.5; g.fillRect(r() * N, r() * N, w, w * (bi === 2 ? 1 : 2.4)); }
  for (let i = 0; i < 14; i++) { const v = 150 + Math.floor(r() * 40); g.fillStyle = `rgb(${v},${v},${v})`; g.globalAlpha = 0.18; g.beginPath(); g.arc(r() * N, r() * N, 6 + r() * 14, 0, TAU); g.fill(); }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8;
  return t;
}

// The board's rim: a low dressed-stone curb all round, a band of trodden earth outside it, and bushes and boulders dotted along it.
function addBoardEdge(THREE, grp, kit, cols, rows, B, bi, rnd, m = null, wetAt = () => false) {
  const stone = new THREE.MeshLambertMaterial({ color: bi === 3 ? '#6a625c' : bi === 4 ? '#5a6078' : '#b3aa98', map: kit.tex('stone') });
  const earth = new THREE.MeshLambertMaterial({ color: new THREE.Color(shade(B.grass, -0.28)), map: kit.tex('stone') });
  const t = 0.22, h = 0.16;
  // the curb runs along every dry stretch of the edge (a coast has none where the sea meets the board)
  const wet = (x, y) => !!m?.isSea?.(x, y);
  const runs = (len, isWet) => { const out = []; let a = -1; for (let i = 0; i <= len; i++) { const dry = i < len && !isWet(i); if (dry && a < 0) a = i; if (!dry && a >= 0) { out.push([a, i]); a = -1; } } return out; };
  for (const [a, b] of runs(cols, (i) => wet(i, 0))) { const x0 = a - (a === 0 ? t : 0), x1 = b + (b === cols ? t : 0); curbBox(x1 - x0, t, (x0 + x1) / 2, -t / 2); }
  for (const [a, b] of runs(cols, (i) => wet(i, rows - 1))) { const x0 = a - (a === 0 ? t : 0), x1 = b + (b === cols ? t : 0); curbBox(x1 - x0, t, (x0 + x1) / 2, rows + t / 2); }
  for (const [a, b] of runs(rows, (i) => wet(0, i))) curbBox(t, b - a, -t / 2, (a + b) / 2);
  for (const [a, b] of runs(rows, (i) => wet(cols - 1, i))) curbBox(t, b - a, cols + t / 2, (a + b) / 2);
  function curbBox(w, d, x, z) { const curb = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stone); curb.position.set(x, h / 2 - 0.02, z); curb.castShadow = curb.receiveShadow = true; grp.add(curb); }
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(cols + 2.4, rows + 2.4), earth); apron.rotation.x = -Math.PI / 2; apron.position.set(cols / 2, -0.03, rows / 2); apron.receiveShadow = true; grp.add(apron);
  // bushes and boulders along the outside of the curb
  const nB = 70, bush = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.35, 0), new THREE.MeshLambertMaterial({ flatShading: true }), nB);
  const nR = 30, rock = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.3, 0), new THREE.MeshLambertMaterial({ flatShading: true }), nR);
  const mx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  const leaf = new THREE.Color(bi === 2 ? '#cfe3ea' : bi === 3 ? '#4a3a30' : bi === 4 ? '#2f3d5a' : shade(B.grass, -0.3)), grey = new THREE.Color(bi === 3 ? '#3a3432' : '#8d8a84');
  // the near side (towards the default camera) stays almost clear, so nothing hides the castle
  const edgePt = () => {
    for (let k = 0; k < 20; k++) {
      const side = rnd() < 0.08 ? 1 : [0, 2, 3][Math.floor(rnd() * 3)], u = rnd(), off = 0.5 + rnd() * 2.2;
      const p = side === 0 ? [u * cols, -off] : side === 1 ? [u * cols, rows + 0.4 + rnd() * 0.6] : side === 2 ? [-off, u * rows] : [cols + off, u * rows];
      if (!wetAt(p[0], p[1], 0.6)) return p;
    }
    return [-50, -50];
  };
  for (let i = 0; i < nB; i++) {
    const [x, z] = edgePt(), s0 = (0.6 + rnd() * 0.9) * (z > rows ? 0.5 : 1);
    e.set(0, rnd() * TAU, 0); q.setFromEuler(e); sc.set(s0 * (1 + rnd() * 0.4), s0 * 0.8, s0); mx.compose(v.set(x, 0.18 * s0, z), q, sc); bush.setMatrixAt(i, mx);
    col.copy(leaf).offsetHSL((rnd() - 0.5) * 0.05, 0, (rnd() - 0.5) * 0.12); bush.setColorAt(i, col);
  }
  for (let i = 0; i < nR; i++) {
    const [x, z] = edgePt(), s0 = (0.5 + rnd() * 1.1) * (z > rows ? 0.5 : 1);
    e.set(rnd(), rnd() * TAU, rnd()); q.setFromEuler(e); sc.set(s0, s0 * 0.6, s0 * 0.9); mx.compose(v.set(x, 0.1 * s0, z), q, sc); rock.setMatrixAt(i, mx);
    col.copy(grey).offsetHSL(0, 0, (rnd() - 0.5) * 0.15); rock.setColorAt(i, col);
  }
  bush.castShadow = rock.castShadow = true;
  grp.add(bush, rock);
}

// The trees and rocks standing on the board as real low-poly models (instanced: a handful of draw calls for all of them).
// Meadow and dunes get round-topped broadleaves mixed with pines, frost gets snow-capped pines, ash gets bare dead trees,
// the shadow lands get dark violet pines.
function boardScenery(THREE, tall, bi, B) {
  const grp = new THREE.Group();
  const trees = tall.filter((o) => o.kind === T.TREE), rocks = tall.filter((o) => o.kind === T.ROCK);
  const mx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  const lamb = (o = {}) => new THREE.MeshLambertMaterial({ flatShading: true, ...o });
  const lambS = (o = {}) => sway(lamb(o), 0.035, 'tree');
  const n = Math.max(1, trees.length);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.11, 0.6, 6), lambS({ color: bi === 3 ? '#2e2420' : '#6b4a2c' }), n);
  const pine = [0, 1, 2].map((k) => new THREE.InstancedMesh(new THREE.ConeGeometry(0.42 - k * 0.1, 0.55, 7), lambS(), n));
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.36, 1), lambS(), n);
  const snow = new THREE.InstancedMesh(new THREE.ConeGeometry(0.2, 0.25, 7), lambS({ color: '#ffffff' }), n);
  const branch = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.025, 0.04, 0.38, 4), lambS({ color: '#2e2420' }), n * 3);
  const leafBase = new THREE.Color(bi === 2 ? '#3f6a52' : bi === 4 ? '#3c3460' : bi === 1 ? '#7b8a3a' : shade(B.grass, -0.25));
  const hide = new THREE.Matrix4().makeScale(0, 0, 0);
  let nb = 0;
  trees.forEach((o, i) => {
    const s0 = 0.85 + o.seed * 0.45, rot = o.seed * TAU, round = (bi === 0 || bi === 1) && o.seed > 0.45, dead = bi === 3;
    e.set(0, rot, 0); q.setFromEuler(e);
    sc.set(s0, s0 * (dead ? 1.5 : 1), s0); mx.compose(v.set(o.x, 0.3 * s0 * (dead ? 1.5 : 1), o.y), q, sc); trunk.setMatrixAt(i, mx);
    col.copy(leafBase).offsetHSL((o.seed - 0.5) * 0.06, 0, (o.seed - 0.5) * 0.12);
    for (let k = 0; k < 3; k++) {
      if (round || dead) { pine[k].setMatrixAt(i, hide); continue; }
      sc.set(s0, s0, s0); mx.compose(v.set(o.x, (0.55 + k * 0.3) * s0, o.y), q, sc); pine[k].setMatrixAt(i, mx);
      pine[k].setColorAt(i, col.clone().offsetHSL(0, 0, k * 0.04));
    }
    if (round) { sc.set(s0 * 1.1, s0, s0 * 1.1); mx.compose(v.set(o.x, 0.85 * s0, o.y), q, sc); crown.setMatrixAt(i, mx); crown.setColorAt(i, col.clone().offsetHSL(0.02, 0.05, 0.04)); }
    else crown.setMatrixAt(i, hide);
    if (bi === 2 && !round) { sc.set(s0, s0, s0); mx.compose(v.set(o.x, 1.18 * s0, o.y), q, sc); snow.setMatrixAt(i, mx); } else snow.setMatrixAt(i, hide);
    if (dead) for (let k = 0; k < 3; k++) {
      const a = rot + k * 2.1;
      e.set(0.9 * Math.cos(a), 0, 0.9 * Math.sin(a)); q.setFromEuler(e);
      sc.set(s0, s0, s0); mx.compose(v.set(o.x + Math.cos(a) * 0.12 * s0, (0.55 + k * 0.16) * s0, o.y + Math.sin(a) * 0.12 * s0), q, sc); branch.setMatrixAt(nb++, mx);
    }
  });
  for (let k = nb; k < n * 3; k++) branch.setMatrixAt(k, hide);
  const parts = [trunk, ...pine, crown, snow, branch];
  if (!trees.length) parts.forEach((p) => { p.count = 0; });
  // rocks: two or three boulders a tile
  const nr = Math.max(1, rocks.length * 3);
  const rk = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.22, 0), lamb(), nr);
  const grey = new THREE.Color(bi === 3 ? '#4a4240' : bi === 2 ? '#a9b4bc' : bi === 1 ? '#b59a72' : '#8f8c86');
  let ni = 0;
  for (const o of rocks) for (let k = 0; k < 3; k++) {
    const r = rngOf(Math.floor(o.seed * 1e6) + k * 101), s0 = k === 0 ? 1.3 : 0.55 + r() * 0.5;
    e.set(r() * 3, r() * 3, r() * 3); q.setFromEuler(e); sc.set(s0, s0 * 0.75, s0);
    mx.compose(v.set(o.x + (k ? (r() - 0.5) * 0.6 : 0), 0.1 * s0, o.y + (k ? (r() - 0.5) * 0.6 : 0)), q, sc); rk.setMatrixAt(ni, mx);
    rk.setColorAt(ni++, grey.clone().offsetHSL(0, 0, (r() - 0.5) * 0.14));
  }
  if (!rocks.length) rk.count = 0;
  for (const p of [...parts, rk]) { p.castShadow = true; p.receiveShadow = true; if (p.instanceColor) p.instanceColor.needsUpdate = true; p.instanceMatrix.needsUpdate = true; grp.add(p); }
  return grp;
}

// Soft ripples for the water sheet: bright wavy streaks on a mid-grey, tinted by the material.
function waterTexture(THREE) {
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), r = rngOf(4242);
  g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, N, N);
  g.strokeStyle = '#ffffff'; g.lineWidth = 1.6; g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const x = r() * N, y = r() * N, w = 8 + r() * 18;
    g.globalAlpha = 0.35 + r() * 0.4; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 3, x + w, y); g.stroke();
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 1);
  return t;
}

// A fine, tiling grain for the board: short dark blades, pebbles and soil specks around mid-grey, multiplied over the painted map.
function detailTexture(THREE, cols, rows) {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), r = rngOf(7331);
  g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 18; i++) { const v = 222 + Math.floor(r() * 26); g.fillStyle = `rgb(${v},${v},${v})`; g.globalAlpha = 0.5; g.beginPath(); g.ellipse(r() * N, r() * N, 14 + r() * 30, 8 + r() * 18, r() * 3, 0, TAU); g.fill(); }
  g.globalAlpha = 1; g.lineCap = 'round';
  for (let i = 0; i < 700; i++) {
    const x = r() * N, y = r() * N, v = 150 + Math.floor(r() * 80), len = 2 + r() * 4, lean = (r() - 0.5) * 2;
    g.strokeStyle = `rgb(${v},${v},${v})`; g.globalAlpha = 0.55; g.lineWidth = 0.8 + r() * 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + lean, y - len); g.stroke();
  }
  for (let i = 0; i < 160; i++) { const v = 170 + Math.floor(r() * 60); g.fillStyle = `rgb(${v},${v},${v})`; g.globalAlpha = 0.6; g.beginPath(); g.arc(r() * N, r() * N, 0.6 + r() * 1.4, 0, TAU); g.fill(); }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(cols / 2, rows / 2); t.anisotropy = 8;
  return t;
}

// Clumps of 3D grass on the open grass tiles (not on plots, roads or water): each a few leaning blades.
function grassTufts(THREE, m, bi, B, rnd) {
  const blade = new THREE.ConeGeometry(0.018, 0.16, 3).translate(0, 0.08, 0);
  const parts = [];
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; const g = blade.clone().rotateZ(Math.cos(a) * 0.35).rotateX(Math.sin(a) * 0.35).translate(Math.cos(a) * 0.03, 0, Math.sin(a) * 0.03).toNonIndexed(); parts.push(g); }
  const pos = [], nor = [];
  for (const g of parts) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const spots = [];
  for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) {
    if (m.tileAt(x, y) !== T.GRASS || m.plotSet?.has(y * m.cols + x)) continue;
    for (let k = 0; k < 3; k++) spots.push([x + 0.1 + rnd() * 0.8, y + 0.1 + rnd() * 0.8]);
  }
  const im = new THREE.InstancedMesh(geo, sway(new THREE.MeshLambertMaterial({ flatShading: true }), 0.9, 'grass'), Math.max(1, spots.length));
  const mx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  const base = new THREE.Color(bi === 2 ? '#dfeaf0' : bi === 3 ? '#5a4436' : bi === 4 ? '#3c4a6a' : bi === 1 ? '#b9a85a' : shade(B.grass, -0.12));
  spots.forEach(([x, z], i) => {
    const s0 = 0.7 + rnd() * 0.9; e.set(0, rnd() * TAU, 0); q.setFromEuler(e); sc.set(s0, s0 * (0.8 + rnd() * 0.6), s0);
    mx.compose(v.set(x, 0, z), q, sc); im.setMatrixAt(i, mx); im.setColorAt(i, col.copy(base).offsetHSL((rnd() - 0.5) * 0.04, 0, (rnd() - 0.5) * 0.14));
  });
  if (!spots.length) im.count = 0;
  im.receiveShadow = true;
  return im;
}


// ---------- v1.60 · living scenery ----------
// One wind clock for every swaying plant. Each vertex leans by the square of its height above the ground, so trunks barely move,
// crowns and grass tips sway, and a slow gust rolls across the field.
const WIND = { value: 0 };
function sway(mat, amp, key) {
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

// The open sea beyond a coastal board, as rectangles [x0, z0, x1, z1] in world units. Every run of water tiles along an edge
// carries on outwards; a run the length of the whole edge also fills the corners, so a sea side reaches the horizon.
function seaRects(m) {
  const cols = m.cols, rows = m.rows, F = 260, out = [];
  const wet = (x, y) => m.isSea(x, y);
  const runs = (len, isWet) => { const r = []; let a = -1; for (let i = 0; i <= len; i++) { const w = i < len && isWet(i); if (w && a < 0) a = i; if (!w && a >= 0) { r.push([a, i]); a = -1; } } return r; };
  const full = { t: false, b: false, l: false, r: false };
  const E = {
    t: runs(cols, (i) => wet(i, 0)), b: runs(cols, (i) => wet(i, rows - 1)),
    l: runs(rows, (i) => wet(0, i)), r: runs(rows, (i) => wet(cols - 1, i)),
  };
  for (const k of ['t', 'b']) if (E[k].length === 1 && E[k][0][0] === 0 && E[k][0][1] === cols) full[k] = true;
  for (const k of ['l', 'r']) if (E[k].length === 1 && E[k][0][0] === 0 && E[k][0][1] === rows) full[k] = true;
  // full sides first (they own the corners), then the partial runs between them
  if (full.t) out.push([-F, -F, cols + F, 0]);
  if (full.b) out.push([-F, rows, cols + F, rows + F]);
  if (full.l) out.push([-F, full.t ? 0 : -F, 0, full.b ? rows : rows + F]);
  if (full.r) out.push([cols, full.t ? 0 : -F, cols + F, full.b ? rows : rows + F]);
  if (!full.t) for (const [a, b] of E.t) out.push([a === 0 && !full.l ? -F : a, -F, b === cols && !full.r ? cols + F : b, 0]);
  if (!full.b) for (const [a, b] of E.b) out.push([a === 0 && !full.l ? -F : a, rows, b === cols && !full.r ? cols + F : b, rows + F]);
  if (!full.l) for (const [a, b] of E.l) out.push([-F, a, 0, b]);
  if (!full.r) for (const [a, b] of E.r) out.push([cols, a, cols + F, b]);
  // a partial top run that ran into the corner already covers it; clip side runs that would overlap it
  return out.map(([x0, z0, x1, z1]) => [x0, z0, x1, z1]).filter(([x0, z0, x1, z1]) => x1 > x0 && z1 > z0).reduce((acc, r) => {
    // trim overlaps with rectangles already placed (only ever along one axis here)
    for (const q of acc) {
      if (r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]) {
        if (r[1] < q[1] && r[3] > q[1] && r[3] <= q[3]) r[3] = q[1];
        else if (r[3] > q[3] && r[1] >= q[1] && r[1] < q[3]) r[1] = q[3];
        else if (r[0] < q[0] && r[2] > q[0]) r[2] = q[0];
        else if (r[2] > q[2] && r[0] < q[2]) r[0] = q[2];
      }
    }
    if (r[2] > r[0] && r[3] > r[1]) acc.push(r);
    return acc;
  }, []);
}

// The ocean: swelling sheets of deep water to the horizon (UVs in world units, so the ripples run on without a seam), sea stacks
// ringed with surf, and a lighthouse on a rocky islet whose lamp sweeps the water.
function addOcean(THREE, grp, kit, m, rects, bi, rnd, wetAt, sheetM) {
  const C = SEA[bi] || SEA[0];
  // the deep water matches the board's painted open sea exactly (unlit, like the board), and the board's own glossy ripple sheet
  // carries on over it with the same world-aligned ripples, so the coast runs off the board without a seam
  const base = new THREE.MeshBasicMaterial({ color: new THREE.Color(shade(C[0], -0.12)), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  for (const [x0, z0, x1, z1] of rects) {
    const w = x1 - x0, d = z1 - z0, near = Math.min(w, d) < 40;
    const sx = Math.min(120, Math.max(2, Math.ceil(w / (near ? 1 : 2.5)))), sz = Math.min(120, Math.max(2, Math.ceil(d / (near ? 1 : 2.5))));
    const geo = new THREE.PlaneGeometry(w, d, sx, sz), uv = geo.attributes.uv, pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) + x0 + w / 2, -(pos.getY(i) - (z0 + d / 2)));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), base); floor.rotation.x = -Math.PI / 2; floor.position.set(x0 + w / 2, 0, z0 + d / 2); grp.add(floor);
    const sheet = new THREE.Mesh(geo, sheetM); sheet.rotation.x = -Math.PI / 2; sheet.position.set(x0 + w / 2, 0.03, z0 + d / 2); sheet.renderOrder = 3;
    grp.add(sheet);
  }
  // pick spots out at sea near the board (2..22 tiles off it)
  const near = (lo, hi, far = false) => {   // far: on the far half, where the default camera can see it
    for (let k = 0; k < 200; k++) {
      const R = rects[Math.floor(rnd() * rects.length)], x = R[0] + rnd() * (R[2] - R[0]), z = R[1] + rnd() * (R[3] - R[1]);
      const dx = Math.max(0, -x, x - m.cols), dz = Math.max(0, -z, z - m.rows), dd = Math.hypot(dx, dz);
      if (dd >= lo && dd <= hi && wetAt(x, z, -1) && (!far || z < m.rows * 0.75)) return [x, z];
    }
    return null;
  };
  const rockM = new THREE.MeshLambertMaterial({ color: bi === 2 ? '#b8c2c8' : bi >= 3 ? '#3a3638' : '#7d7a74', flatShading: true });
  const foamM = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false });
  const stack = (x, z, s0) => {
    for (let k = 0; k < 3; k++) {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 0), rockM), sk = k ? 0.5 + rnd() * 0.4 : 1;
      r.scale.set(s0 * sk, s0 * sk * (k ? 0.9 : 1.8 + rnd()), s0 * sk); r.rotation.set(rnd(), rnd() * 3, rnd() * 0.3);
      r.position.set(x + (k ? (rnd() - 0.5) * s0 * 1.6 : 0), s0 * sk * 0.3, z + (k ? (rnd() - 0.5) * s0 * 1.6 : 0)); r.castShadow = true; grp.add(r);
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(s0 * 0.55, s0 * 0.95, 14), foamM); ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.02, z); grp.add(ring);
  };
  for (let i = 0; i < 9; i++) { const p = near(2.5, 26, i < 6); if (p) stack(p[0], p[1], 0.35 + rnd() * 0.6); }
  // the lighthouse
  const out = { beam: null, lamp: null };
  const lp = near(3.5, 8, true);
  if (lp) {
    const [x, z] = lp, g = new THREE.Group(); g.position.set(x, 0, z);
    const isle = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 0.5, 9), rockM); isle.position.y = 0.1; g.add(isle);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.9, 18), foamM); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; g.add(ring);
    const white = new THREE.MeshLambertMaterial({ color: '#efe9dc' }), red = new THREE.MeshLambertMaterial({ color: '#b8233a' });
    for (let k = 0; k < 4; k++) { const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.42 - (k + 1) * 0.045, 0.42 - k * 0.045, 0.55, 12), k % 2 ? red : white); seg.position.y = 0.35 + k * 0.55 + 0.275; seg.castShadow = true; g.add(seg); }
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 12), new THREE.MeshLambertMaterial({ color: '#3a3a40' })); gallery.position.y = 2.6; g.add(gallery);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff2b0', transparent: true, opacity: 0.9 })); lamp.position.y = 2.8; g.add(lamp);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.35, 12), red); cap.position.y = 3.1; g.add(cap);
    const beam = new THREE.Group(); beam.position.y = 2.8;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.6, 6, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#fff2b0', transparent: true, opacity: bi === 4 ? 0.14 : 0.05, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    cone.rotation.z = Math.PI / 2; cone.position.x = 3; beam.add(cone); g.add(beam);
    grp.add(g); out.beam = beam; out.lamp = lamp;
  }
  return out;
}

// A gentle swell on the water sheet (world-aligned, so the board's tiles and the open sea rise and fall together; it dies away at
// the board's edge where the shore is).
function waves(mat, m) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      { vec4 wq = modelMatrix * mvPosition;
        float off = max(max(-wq.x, wq.x - ${m.cols.toFixed(1)}), max(-wq.z, wq.z - ${m.rows.toFixed(1)}));
        float k = clamp(off * 0.4 + 0.35, 0.0, 1.0);
        mvPosition.y += (sin(wq.x * 0.9 + uWind * 1.3) * 0.4 + sin(wq.z * 0.7 - uWind * 1.1) * 0.3 + sin((wq.x + wq.z) * 0.33 + uWind * 0.6) * 0.3) * 0.022 * k; }
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;`);
  };
  mat.customProgramCacheKey = () => 'waves';
}

// Where the hamlet goes: beyond the far edge of the board, or beside it when the far side is sea.
function villageSpot(m, wetAt) {
  const cands = [{ x: m.cols * 0.3, z: -6.5, face: 0 }, { x: m.cols * 0.72, z: -6.5, face: 0 }, { x: -6.5, z: m.rows * 0.3, face: Math.PI / 2 }, { x: m.cols + 6.5, z: m.rows * 0.3, face: -Math.PI / 2 }];
  return cands.find((c) => !wetAt(c.x, c.z, 6)) || null;
}

// A small hamlet: timber-and-plaster cottages with thatched or tiled roofs, a stone well, haystacks and a windmill.
function addVillage(THREE, grp, kit, at, bi, rnd) {
  const g = new THREE.Group(); g.position.set(at.x, 0, at.z); g.rotation.y = at.face;
  const wall = new THREE.MeshLambertMaterial({ color: bi === 3 ? '#6a5a50' : bi === 2 ? '#d8d2c6' : '#e6dcc4' });
  const beam = new THREE.MeshLambertMaterial({ color: '#5b3d22' });
  const roofs = [new THREE.MeshLambertMaterial({ color: bi === 2 ? '#e8eef2' : '#b8923a', flatShading: true }), new THREE.MeshLambertMaterial({ color: bi === 2 ? '#dfe7ec' : '#9a4a34', flatShading: true })];
  const stone = new THREE.MeshLambertMaterial({ color: '#9a948a', flatShading: true });
  const chimneys = [];
  const house = (x, z, w, d, h, rot) => {
    const hs = new THREE.Group(); hs.position.set(x, 0, z); hs.rotation.y = rot;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wall); body.position.y = h / 2; body.castShadow = body.receiveShadow = true; hs.add(body);
    for (const sx of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, h, 0.05), beam); b.position.set(sx * w / 2, h / 2, d / 2 + 0.01); hs.add(b); }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.05), beam); lintel.position.set(0, h * 0.62, d / 2 + 0.01); hs.add(lintel);
    const door = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, h * 0.5, 0.03), beam); door.position.set(-w * 0.15, h * 0.25, d / 2 + 0.02); hs.add(door);
    const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.18, h * 0.18, 0.03), new THREE.MeshBasicMaterial({ color: '#f2c46a' })); win.position.set(w * 0.22, h * 0.42, d / 2 + 0.02); hs.add(win);
    const rg = new THREE.CylinderGeometry(0.001, w * 0.78, h * 0.85, 4, 1); rg.rotateY(Math.PI / 4); rg.scale(1, 1, d / w);
    const roof = new THREE.Mesh(rg, roofs[Math.floor(rnd() * 2)]); roof.position.y = h + h * 0.42; roof.castShadow = true; hs.add(roof);
    const ch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.4, 0.14), stone); ch.position.set(w * 0.28, h + 0.45, -d * 0.15); hs.add(ch);
    g.add(hs);
    chimneys.push({ hs, local: new THREE.Vector3(w * 0.28, h + 0.68, -d * 0.15) });
  };
  const spots = [[-3.2, 0.6], [-1.6, -1.2], [0.4, 0.9], [2.2, -0.8], [-0.6, 2.6], [3.4, 1.6], [1.4, -2.8]];
  for (const [x, z] of spots) house(x + (rnd() - 0.5) * 0.5, z + (rnd() - 0.5) * 0.5, 0.9 + rnd() * 0.5, 0.7 + rnd() * 0.3, 0.6 + rnd() * 0.25, (rnd() - 0.5) * 1.2);
  // the well and some haystacks
  const well = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.25, 10), stone); well.position.set(1.2, 0.125, 1.0); g.add(well);
  const wr = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.22, 4), roofs[1]); wr.position.set(1.2, 0.62, 1.0); wr.rotation.y = Math.PI / 4; g.add(wr);
  for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.4, 0.03), beam); p.position.set(1.2 + sx * 0.2, 0.42, 1.0); g.add(p); }
  const hay = new THREE.MeshLambertMaterial({ color: bi === 2 ? '#e8e2d0' : '#d8b45a', flatShading: true });
  for (const [x, z] of [[4.6, -1.6], [5.1, -0.9], [-4.4, 2.2]]) { const h0 = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6, 0, TAU, 0, Math.PI / 2), hay); h0.position.set(x, 0, z); h0.scale.y = 1.3; h0.castShadow = true; g.add(h0); }
  // the windmill: a tapering stone tower, a timber cap and four turning sails
  const mill = new THREE.Group(); mill.position.set(-5.2, 0, -1.4);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 2.2, 10), new THREE.MeshLambertMaterial({ color: bi === 3 ? '#6a6058' : '#d6cdb8' })); tower.position.y = 1.1; tower.castShadow = true; mill.add(tower);
  const capm = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.6, 10), roofs[1]); capm.position.y = 2.5; capm.castShadow = true; mill.add(capm);
  const sails = new THREE.Group(); sails.position.set(0, 2.25, 0.62);
  const sailM = new THREE.MeshLambertMaterial({ color: '#efe6d0', side: THREE.DoubleSide });
  for (let k = 0; k < 4; k++) {
    const arm = new THREE.Group(); arm.rotation.z = (k * Math.PI) / 2;
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.5, 0.04), beam); spar.position.y = 0.75; arm.add(spar);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 1.1), sailM); cloth.position.set(0.18, 0.85, 0.01); arm.add(cloth);
    sails.add(arm);
  }
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), beam); sails.add(hub);
  mill.add(sails); g.add(mill);
  grp.add(g);
  g.updateMatrixWorld(true);
  return { g, sails, chimneys: chimneys.map((c) => c.hs.localToWorld(c.local.clone())) };
}

// Birds: a few loose V-shaped flocks wheeling over the field (gulls over a coast). Each bird is one instanced chevron whose
// wings beat by flipping its height.
function addBirds(THREE, grp, m, bi, coast) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.05, -0.32, 0.12, -0.05, 0, 0, -0.06, 0, 0, 0.05, 0, 0, -0.06, 0.32, 0.12, -0.05], 3));
  geo.computeVertexNormals();
  const flocks = [], N = 3, per = 7;
  const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: coast ? '#f4f4f0' : bi === 2 ? '#3a4048' : '#2a2a30', side: THREE.DoubleSide }), N * per);
  im.frustumCulled = false;
  for (let f = 0; f < N; f++) flocks.push({ cx: m.cols * (0.2 + 0.3 * f), cz: m.rows * (0.3 + 0.2 * f) - 4, R: 6 + f * 4, y: 5.5 + f * 1.2, w: (f % 2 ? -1 : 1) * (0.08 + f * 0.02), a0: f * 2.1 });
  grp.add(im);
  return { im, flocks, per, m4: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), v: new THREE.Vector3(), s: new THREE.Vector3() };
}
function tickBirds(B, t) {
  const { im, flocks, per, m4, q, e, v, s } = B;
  let i = 0;
  for (const F of flocks) {
    const a = F.a0 + t * F.w, hx = Math.cos(a), hz = Math.sin(a), dir = -Math.atan2(hz * Math.sign(F.w), -hx * Math.sign(F.w));
    const tx = -hz * Math.sign(F.w), tz = hx * Math.sign(F.w);   // heading along the circle
    for (let k = 0; k < per; k++) {
      const row = Math.ceil(k / 2), side = k % 2 ? 1 : -1;
      const bx = F.cx + hx * F.R - tx * row * 0.5 + (k ? side * row * 0.45 * tz : 0), bz = F.cz + hz * F.R - tz * row * 0.5 - (k ? side * row * 0.45 * tx : 0);
      const flap = Math.sin(t * 9 + k * 1.3 + F.a0);
      e.set(0, Math.atan2(tx, tz), 0); q.setFromEuler(e); s.set(1, flap, 1);
      m4.compose(v.set(bx, F.y + Math.sin(t * 0.8 + k) * 0.15, bz), q, s); im.setMatrixAt(i++, m4);
    }
    void dir;
  }
  im.instanceMatrix.needsUpdate = true;
}

// Soft cloud shadows sliding across the field (a tiling texture of pale blotches, multiplied over the ground).
function addCloudShadows(THREE, grp, cols, rows) {
  if (typeof document === 'undefined') return null;
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), r = rngOf(9091);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 7; i++) {
    const x = r() * N, y = r() * N, rad = 30 + r() * 40;
    for (const [ox, oy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]]) {
      for (let k = 0; k < 5; k++) {
        const px = x + ox + (r() - 0.5) * rad, py = y + oy + (r() - 0.5) * rad * 0.6, rr = rad * (0.5 + r() * 0.5);
        const gr = g.createRadialGradient(px, py, 0, px, py, rr); gr.addColorStop(0, 'rgba(150,150,160,0.32)'); gr.addColorStop(1, 'rgba(150,150,160,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(px, py, rr, 0, TAU); g.fill();
      }
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set((cols + 40) / 26, (rows + 40) / 26);
  const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true, fog: false });
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(cols + 40, rows + 40), mat); pl.rotation.x = -Math.PI / 2; pl.position.set(cols / 2, 0.022, rows / 2); pl.renderOrder = 2;
  grp.add(pl);
  return mat;
}
