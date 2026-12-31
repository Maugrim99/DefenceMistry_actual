// Builds stone, wood and iron shapes and joins them, so that thousands of pieces are drawn in a few goes.
import * as THREE from '/tumble/three/three.module.js';
const { random } = Shared, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const V = new THREE.Vector3(), N = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), C = new THREE.Color(), NM = new THREE.Matrix3();

export const place = (x = 0, y = 0, z = 0, o = {}) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')).clone(), S.set(o.sx || o.s || 1, o.sy || o.s || 1, o.sz || o.s || 1).clone());
// One batch for each material. uv is in metres, taken from where the piece ends up (or from the piece itself with own: true).
export function createBatch({ keep = false } = {}) { // keep: remember the parts, so they can come apart
  const parts = [], list = new Map(), get = (k) => { if (!list.has(k)) list.set(k, { pos: [], nor: [], uv: [], col: [] }); return list.get(k); };
  function add(mat, geo, m = null, { tint = '#ffffff', own = false, shade = null, turnUv = false } = {}) {
    if (keep) parts.push({ mat, geo, m: m ? m.clone() : new THREE.Matrix4(), o: { tint, own: own || 'part', turnUv } }); const b = get(mat), g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; if (m) NM.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      V.fromBufferAttribute(p, i); N.fromBufferAttribute(n, i); let lx = V.x, ly = V.y, lz = V.z, ax = Math.abs(N.x), ay = Math.abs(N.y), az = Math.abs(N.z);
      if (m) { V.applyMatrix4(m); N.applyMatrix3(NM).normalize(); } if (!own) { lx = V.x; ly = V.y; lz = V.z; ax = Math.abs(N.x); ay = Math.abs(N.y); az = Math.abs(N.z); }
      b.pos.push(V.x, V.y, V.z); b.nor.push(N.x, N.y, N.z);
      // the side a triangle faces is decided for the whole triangle, or the photo would tear
      if (i % 3 === 0) { let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { N.fromBufferAttribute(n, i + k); if (m && !own) N.applyMatrix3(NM); x += Math.abs(N.x); y += Math.abs(N.y); z += Math.abs(N.z); } b.side = own === 'uv' ? 3 : y > x && y > z ? 1 : x > z ? 0 : 2; }
      let a, c; if (b.side === 3) { a = u.getX(i); c = u.getY(i); } else if (b.side === 1) { a = lx; c = lz; } else if (b.side === 0) { a = lz; c = ly; } else { a = lx; c = ly; }
      b.uv.push(turnUv ? c : a, turnUv ? a : c); C.set(tint); const k = shade ? shade(V) : 1; b.col.push(C.r * k, C.g * k, C.b * k); void ax; void ay; void az;
    }
  }
  function meshes(mats, parent, { cast = true } = {}) {
    const out = [];
    for (const [k, b] of list) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3)); const m = new THREE.Mesh(g, mats[k]); m.castShadow = cast; m.receiveShadow = true; m.name = k; parent.add(m); out.push(m); }
    return out;
  }
  return { add, meshes, parts };
}
// A box with worn, rounded edges.
const rounds = new Map();
export function roundBox(w, h, d, r = 0.05, bumps = 0, seed = 1) {
  const key = `${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${r},${bumps},${bumps ? seed : 0}`; if (rounds.has(key)) return rounds.get(key);
  const seg = bumps ? [3, 3, 3].map((q, i) => Math.max(3, Math.min(9, Math.round([w, h, d][i] / 0.35) + 2))) : [3, 3, 3], g = new THREE.BoxGeometry(1, 1, 1, ...seg), p = g.attributes.position, n = g.attributes.normal, rnd = random(seed), f = [rnd() * 9, rnd() * 9, rnd() * 9];
  const ease = (v, size, many) => { const i = Math.round((v + 0.5) * many); return i === 0 ? -size / 2 : i === many ? size / 2 : -size / 2 + r + (size - 2 * r) * (i - 1) / (many - 2); };
  for (let i = 0; i < p.count; i++) {
    const x = ease(p.getX(i), w, seg[0]), y = ease(p.getY(i), h, seg[1]), z = ease(p.getZ(i), d, seg[2]); V.set(x, y, z);
    S.set(clamp(x, -w / 2 + r, w / 2 - r), clamp(y, -h / 2 + r, h / 2 - r), clamp(z, -d / 2 + r, d / 2 - r)); N.copy(V).sub(S); if (N.lengthSq() < 1e-9) N.fromBufferAttribute(n, i); N.normalize(); V.copy(S).addScaledVector(N, r);
    if (bumps) V.addScaledVector(N, (Math.sin(V.x * 4 + f[0]) * Math.sin(V.y * 5 + f[1]) + Math.sin(V.z * 4.5 + f[2]) * 0.7) * bumps);
    p.setXYZ(i, V.x, V.y, V.z); n.setXYZ(i, N.x, N.y, N.z);
  }
  if (bumps) { const keep = n.array.slice(); g.computeVertexNormals(); for (let i = 0; i < n.array.length; i++) n.array[i] = n.array[i] * 0.4 + keep[i] * 0.6; g.normalizeNormals(); }
  rounds.set(key, g); return g;
}
// A rough stone.
const stones = [];
export function rubbleStone(i) {
  i %= 8; if (stones[i]) return stones[i];
  const g = new THREE.IcosahedronGeometry(0.5, 1), p = g.attributes.position, rnd = random(50 + i), cuts = Array.from({ length: 7 }, () => new THREE.Vector4(...new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().toArray(), 0.3 + rnd() * 0.12));
  for (let k = 0; k < p.count; k++) { V.fromBufferAttribute(p, k); for (const c of cuts) { const over = V.x * c.x + V.y * c.y + V.z * c.z - c.w; if (over > 0) { V.x -= c.x * over; V.y -= c.y * over; V.z -= c.z * over; } } p.setXYZ(k, V.x, V.y, V.z); }
  g.computeVertexNormals(); return stones[i] = g;
}
// Turns a flat outline into something solid.
export function slab(points, depth, holes = []) { const s = new THREE.Shape(points.map((p) => new THREE.Vector2(...p))); for (const h of holes) s.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(...p)))); const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); return g; }
export const tube = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n);
// A beam between two points.
export function beam(batch, mat, a, b, w, h = w, o = {}) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B), dir = B.clone().sub(A).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  if (Math.abs(dir.y) < 0.999) { const m = new THREE.Matrix4().lookAt(B, A, new THREE.Vector3(0, 1, 0)); q.setFromRotationMatrix(m); }
  batch.add(mat, o.round ? tube(w / 2, h / 2, len, o.round).rotateX(Math.PI / 2) : roundBox(w, h, len, Math.min(w, h) * 0.12), new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)), { own: true, turnUv: true, ...o });
}
