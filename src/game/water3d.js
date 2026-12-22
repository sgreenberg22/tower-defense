// Animated water (and, in the burning lands, lava) for the 3D view: depth tint, drifting ripples, foam along the banks and
// sun glints. One small shader, shared by the pools on the board, the river behind it and the open sea.

const VERT = `
#ifdef TILES
attribute vec4 aBank; attribute vec4 aCorner;
varying vec4 vBank; varying vec4 vCorner; varying vec2 vL;
#endif
#ifdef RIBBON
attribute float aEdge;
varying float vEdge;
#endif
uniform float uTime; uniform float uSwell; uniform vec2 uBoard;
varying vec3 vW;
#include <fog_pars_vertex>
void main() {
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  vec4 w = modelMatrix * p;
  float off = max(max(-w.x, w.x - uBoard.x), max(-w.z, w.z - uBoard.y));
  w.y += uSwell * clamp(off * 0.4 + 0.35, 0.0, 1.0) * (sin(w.x * 0.9 + uTime * 1.3) * 0.4 + sin(w.z * 0.7 - uTime * 1.1) * 0.3 + sin((w.x + w.z) * 0.33 + uTime * 0.6) * 0.3);
  vW = w.xyz;
  #ifdef TILES
    vBank = aBank; vCorner = aCorner; vL = position.xz + 0.5;
  #endif
  #ifdef RIBBON
    vEdge = aEdge;
  #endif
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = `
#ifdef TILES
varying vec4 vBank; varying vec4 vCorner; varying vec2 vL;
#endif
#ifdef RIBBON
varying float vEdge;
#endif
uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam; uniform float uAlpha; uniform float uLava; uniform float uDim;
varying vec3 vW;
#include <fog_pars_fragment>
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 p = vW.xz;
  float a = noise(p * 1.7 + vec2(uTime * 0.22, uTime * 0.13));
  float b = noise(p * 3.1 - vec2(uTime * 0.17, -uTime * 0.21));
  float d = 1.0;   // distance to the nearest bank, in tiles
  float alpha = uAlpha;
  #ifdef TILES
    vec2 l = vL;
    if (vBank.x > 0.5) d = min(d, 1.0 - l.x);
    if (vBank.y > 0.5) d = min(d, l.x);
    if (vBank.z > 0.5) d = min(d, 1.0 - l.y);
    if (vBank.w > 0.5) d = min(d, l.y);
    // dry land touching only at a corner still counts, or the depth would jump from one tile to the next
    if (vCorner.x > 0.5) d = min(d, length(vec2(1.0 - l.x, 1.0 - l.y)));
    if (vCorner.y > 0.5) d = min(d, length(vec2(l.x, 1.0 - l.y)));
    if (vCorner.z > 0.5) d = min(d, length(vec2(1.0 - l.x, l.y)));
    if (vCorner.w > 0.5) d = min(d, length(l));
    // round the outer corners of a pool
    vec2 q = vec2(vBank.x > 0.5 && l.x > 0.5 ? l.x : vBank.y > 0.5 && l.x <= 0.5 ? 1.0 - l.x : 0.0,
                  vBank.z > 0.5 && l.y > 0.5 ? l.y : vBank.w > 0.5 && l.y <= 0.5 ? 1.0 - l.y : 0.0);
    if (q.x > 0.62 && q.y > 0.62) { float r = length(q - 0.62); if (r > 0.38) discard; d = min(d, 0.38 - r); }
  #endif
  #ifdef RIBBON
    d = (1.0 - abs(vEdge)) * 0.8;
  #endif
  float depth = smoothstep(0.0, 0.55, d + (a - 0.5) * 0.22);
  vec3 c = mix(uShallow, uDeep, depth * (0.8 + 0.3 * b));
  float line = 1.0 - smoothstep(0.0, 0.07, abs(a - b));               // wandering ripple lines
  float foam = 1.0 - smoothstep(0.03, 0.075 + 0.025 * sin(uTime * 1.6 + (p.x + p.y) * 3.0), d + (b - 0.5) * 0.08);
  foam = max(foam, (1.0 - smoothstep(0.015, 0.035, abs(d - 0.2 - 0.04 * sin(uTime * 1.6 + p.x * 2.0)))) * step(0.55, a) * 0.6);
  if (uLava > 0.5) {
    float crust = smoothstep(0.38, 0.62, a * 0.6 + b * 0.4);
    c = mix(uShallow * 1.15, uDeep * 0.45, crust);
    c = mix(c, uFoam, line * 0.7 * (1.0 - crust));
    c = mix(c, uFoam, foam * 0.8);
    c *= 0.95 + 0.08 * sin(uTime * 1.3 + p.x + p.y);
  } else {
    c = mix(c, uFoam, line * 0.22);
    float g = noise(p * 9.0 + vec2(uTime * 0.9, -uTime * 0.6)) * noise(p * 6.0 - vec2(uTime * 0.5, uTime * 0.7));
    float glint = smoothstep(0.66, 0.82, g);                             // the low sun catching the water
    c += vec3(1.0, 0.92, 0.7) * glint * 0.9;
    c = mix(c, uFoam, foam);
    alpha = max(alpha, max(foam, glint));
  }
  gl_FragColor = vec4(c * (uLava > 0.5 ? 1.0 : uDim), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// look: the field's water colours [deep, shallow, foam] and whether it is lava. kind: 'tiles' | 'ribbon' | 'sheet'.
export function waterMaterial(THREE, look, kind = 'sheet', { time, dim = { value: 1 }, alpha = 0.95, swell = 0, cols = 0, rows = 0 } = {}) {
  const [deep, shallow, foam] = look.water;
  const u = THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
  Object.assign(u, {
    uTime: time, uDeep: { value: new THREE.Color(deep) }, uShallow: { value: new THREE.Color(shallow) }, uFoam: { value: new THREE.Color(foam) },
    uAlpha: { value: alpha }, uLava: { value: look.lava ? 1 : 0 }, uSwell: { value: swell * 0.022 }, uBoard: { value: new THREE.Vector2(cols, rows) },
  });
  u.uDim = dim;
  return new THREE.ShaderMaterial({
    uniforms: u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: true,
    defines: kind === 'tiles' ? { TILES: 1 } : kind === 'ribbon' ? { RIBBON: 1 } : {},
  });
}

// One instanced sheet over the tiles in `list` ([x, y] pairs), each told which of its sides is a bank.
export function waterTiles(THREE, mat, list, isWet, y = 0.028) {
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), bank = new Float32Array(list.length * 4), corner = new Float32Array(list.length * 4), dry = (x, z) => (isWet(x, z) ? 0 : 1);
  const im = new THREE.InstancedMesh(geo, mat, list.length), mx = new THREE.Matrix4();
  list.forEach(([x, z], i) => {
    bank.set([isWet(x + 1, z) ? 0 : 1, isWet(x - 1, z) ? 0 : 1, isWet(x, z + 1) ? 0 : 1, isWet(x, z - 1) ? 0 : 1], i * 4);
    corner.set([dry(x + 1, z + 1), dry(x - 1, z + 1), dry(x + 1, z - 1), dry(x - 1, z - 1)], i * 4);
    mx.makeTranslation(x + 0.5, y, z + 0.5); im.setMatrixAt(i, mx);
  });
  geo.setAttribute('aBank', new THREE.InstancedBufferAttribute(bank, 4));
  geo.setAttribute('aCorner', new THREE.InstancedBufferAttribute(corner, 4));
  im.renderOrder = 3; im.frustumCulled = false;
  return im;
}
