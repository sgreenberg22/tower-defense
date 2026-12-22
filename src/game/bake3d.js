// Model baking for the 3D view: the many small static parts of a tower, the keep or a warrior are merged into one mesh per
// surface texture (colours go into the vertices, with a soft darkening towards the ground). More detail, far fewer draw
// calls. Anything the model animates (named in its parts list) stays its own object. Geometry is cached by what went into
// it, so twenty identical grunts share one set of buffers.

const cache = new Map();   // signature -> BufferGeometry
const mats = new Map();    // bucket -> material

// Let go of every shared buffer (the renderer is being torn down).
export function clearBakeCache() {
  for (const g of cache.values()) g.dispose();
  for (const m of mats.values()) m.dispose();
  cache.clear(); mats.clear();
}

// Every Object3D named in a model's part list (following arrays and nested part records, e.g. a mounted rider).
export function partsOf(THREE, rec, out = new Set(), depth = 0) {
  if (!rec || depth > 4) return out;
  for (const v of Object.values(rec)) {
    if (!v || typeof v !== 'object') continue;
    if (v instanceof THREE.Object3D) out.add(v);
    else if (Array.isArray(v)) { for (const q of v) if (q instanceof THREE.Object3D) out.add(q); else partsOf(THREE, q, out, depth + 1); }
    else partsOf(THREE, v, out, depth + 1);
  }
  return out;
}

const plain = (o) => o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material) && o.material.isMeshLambertMaterial && !o.material.transparent && o.visible;

function material(THREE, map, glow) {
  const key = (map ? map.uuid : '-') + (glow ? 'g' : '');
  let m = mats.get(key);
  if (!m) {
    m = glow ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, map });
    mats.set(key, m);
  }
  return m;
}

// Merge the static meshes under `group` (in the group's own space), then do the same for every group or kept part inside it.
// ao: [bottom brightness, height over which it fades to 1], measured from the model's ground.
export function bake(THREE, group, keep = new Set(), { ao = [0.62, 0.45], glow = true, cache: keepGeo = true } = {}, baseY = 0) {
  const found = [], deeper = [];
  const visit = (o, parent) => {
    for (const c of o.children) {
      c.updateMatrix();
      const m = parent ? new THREE.Matrix4().multiplyMatrices(parent, c.matrix) : c.matrix.clone();
      const em = c.isMesh && c.material.emissive && c.material.emissiveIntensity > 0 && c.material.emissive.getHex() > 0;
      if (keep.has(c) || !plain(c) || (em && !glow) || c.userData.noBake) { deeper.push([c, m]); continue; }
      found.push({ o: c, m, glow: em }); visit(c, m);
    }
  };
  visit(group, null);
  const buckets = new Map();
  for (const f of found) {
    const map = f.glow ? null : f.o.material.map || null, key = (map ? map.uuid : '-') + (f.glow ? 'g' : '');
    let b = buckets.get(key); if (!b) buckets.set(key, (b = { map, glow: f.glow, parts: [] }));
    b.parts.push(f);
  }
  // detach (children of a merged mesh that were not merged themselves move up to the group)
  for (const [c, m] of deeper) if (c.parent !== group) { m.decompose(c.position, c.quaternion, c.scale); group.add(c); }
  for (const f of found) f.o.removeFromParent();
  for (const [key, b] of buckets) {
    let sig = key + '|' + baseY.toFixed(2) + ao.join(',');
    for (const f of b.parts) {
      const c = f.o.material.color, e = f.o.material.emissive, el = f.m.elements;
      sig += `;${f.o.geometry.uuid.slice(0, 8)},${c.getHex()}${f.glow ? ',' + e.getHex() : ''}`;
      for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14]) sig += ',' + Math.round(el[i] * 500);
    }
    let geo = keepGeo && cache.get(sig);
    if (!geo) { geo = merge(THREE, b.parts, ao, baseY); if (keepGeo) cache.set(sig, geo); }
    const mesh = new THREE.Mesh(geo, material(THREE, b.map, b.glow));
    mesh.castShadow = !b.glow; mesh.receiveShadow = !b.glow; mesh.userData.baked = true;
    group.add(mesh);
  }
  for (const [c, m] of deeper) if (c.children.length) bake(THREE, c, keep, { ao, glow, cache: keepGeo }, baseY + m.elements[13]);
  return group;
}

function merge(THREE, parts, ao, baseY) {
  const pos = [], nor = [], uv = [], col = [], nm = new THREE.Matrix3(), v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
  for (const f of parts) {
    const src = f.o.geometry, g = src.index ? src.toNonIndexed() : src;
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    nm.getNormalMatrix(f.m);
    c.copy(f.o.material.color);
    if (f.glow) c.lerp(f.o.material.emissive, 0.35).multiplyScalar(1.12);
    const flip = f.m.determinant() < 0;
    for (let i = 0; i < P.count; i++) {
      const j = flip ? i - (i % 3) + [0, 2, 1][i % 3] : i;
      v.fromBufferAttribute(P, j).applyMatrix4(f.m); pos.push(v.x, v.y, v.z);
      n.fromBufferAttribute(N, j).applyMatrix3(nm).normalize(); nor.push(n.x, n.y, n.z);
      if (U) uv.push(U.getX(j), U.getY(j)); else uv.push(0, 0);
      let k = 1;
      if (!f.glow) { const t = Math.max(0, Math.min(1, (v.y + baseY) / ao[1])); k = ao[0] + (1 - ao[0]) * t * (2 - t); }
      col.push(c.r * k, c.g * k, c.b * k);
    }
    if (g !== src) g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
