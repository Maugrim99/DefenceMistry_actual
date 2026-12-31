// Building blocks for the first-person view: shapes put together from simple solids, each with its own colour,
// merged into one mesh with the same dark ink outline as the 2D art. Sizes are map pixels (a tile is 40), y is
// up, and the map's y runs along z. Models face +x when they are people and +z when they are furniture.
import * as THREE from '/tumble/three/three.module.js';
export { THREE };

const tint = new THREE.Color(), tint2 = new THREE.Color();
const euler = new THREE.Euler(), quat = new THREE.Quaternion(), matrix = new THREE.Matrix4(), normalM = new THREE.Matrix3();
const v = new THREE.Vector3(), scaleV = new THREE.Vector3(), posV = new THREE.Vector3();

// Unit solids, made once per shape.
const unit = new Map();
const geo = (key, make) => { let g = unit.get(key); if (!g) unit.set(key, (g = make())); return g; };

export class Shape {
  constructor() { this.lit = part(); this.glow = part(); this.lamp = part(); }
  // o: rotation rx, ry, rz; top (a second colour towards the top); glow (shines, unaffected by light); lamp (the same,
  // but it goes out in a blackout); ink: false for no outline.
  add(g, color, x = 0, y = 0, z = 0, o = {}) {
    const out = o.lamp ? this.lamp : o.glow ? this.glow : this.lit;
    const s = o.scale || [1, 1, 1];
    matrix.compose(posV.set(x, y, z), quat.setFromEuler(euler.set(o.rx || 0, o.ry || 0, o.rz || 0, o.order || 'XYZ')), scaleV.set(s[0], s[1], s[2]));
    normalM.getNormalMatrix(matrix);
    const p = g.attributes.position, n = g.attributes.normal, base = out.pos.length / 3;
    if (!g.boundingBox) g.computeBoundingBox();
    const y0 = g.boundingBox.min.y, yh = g.boundingBox.max.y - y0 || 1;
    tint.set(color); if (o.top) tint2.set(o.top);
    const smooth = g.userData.smooth || (g.userData.smooth = smoothNormals(g));
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = o.top ? (v.y - y0) / yh : 0;
      v.applyMatrix4(matrix); out.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(normalM).normalize(); out.nor.push(v.x, v.y, v.z);
      if (o.ink === false) out.ink.push(0, 0, 0);
      else { v.set(smooth[i * 3], smooth[i * 3 + 1], smooth[i * 3 + 2]).applyMatrix3(normalM).normalize(); out.ink.push(v.x, v.y, v.z); }
      out.col.push(o.top ? tint.r + (tint2.r - tint.r) * k : tint.r, o.top ? tint.g + (tint2.g - tint.g) * k : tint.g, o.top ? tint.b + (tint2.b - tint.b) * k : tint.b);
    }
    const flip = s[0] * s[1] * s[2] < 0;
    const push = (a, b, c) => (flip ? out.idx.push(base + a, base + c, base + b) : out.idx.push(base + a, base + b, base + c));
    if (g.index) for (let i = 0; i < g.index.count; i += 3) push(g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2));
    else for (let i = 0; i < p.count; i += 3) push(i, i + 1, i + 2);
    return this;
  }
  box(w, h, d, color, x, y, z, o = {}) { return this.add(geo('box', () => new THREE.BoxGeometry(1, 1, 1)), color, x, y, z, { ...o, scale: [w, h, d] }); }
  // Standing on y rather than centred on it.
  slab(w, h, d, color, x, y, z, o) { return this.box(w, h, d, color, x, y + h / 2, z, o); }
  ball(rx, ry, rz, color, x, y, z, o = {}) { const n = o.seg || 14; return this.add(geo('ball' + n, () => new THREE.SphereGeometry(1, n, Math.ceil(n * 0.7))), color, x, y, z, { ...o, scale: [rx, ry, rz] }); }
  dome(rx, ry, rz, color, x, y, z, o = {}) { return this.add(geo('dome', () => new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2)), color, x, y, z, { ...o, scale: [rx, ry, rz] }); }
  cyl(rt, rb, h, color, x, y, z, o = {}) { const n = o.seg || 16; return this.add(geo(`cyl${rt},${rb},${h},${n}`, () => new THREE.CylinderGeometry(rt, rb, h, n)), color, x, y, z, o); }
  post(rt, rb, h, color, x, y, z, o) { return this.cyl(rt, rb, h, color, x, y + h / 2, z, o); }
  cone(r, h, color, x, y, z, o) { return this.cyl(0.01, r, h, color, x, y, z, o); }
  capsule(r, len, color, x, y, z, o = {}) { return this.add(geo(`cap${r},${len}`, () => new THREE.CapsuleGeometry(r, len, 5, 12)), color, x, y, z, o); }
  // A ring lying flat; turn it with rx or rz. arc in radians.
  ring(R, r, color, x, y, z, o = {}) { const arc = o.arc || Math.PI * 2; return this.add(geo(`ring${R},${r},${arc}`, () => { const g = new THREE.TorusGeometry(R, r, 7, Math.max(8, Math.ceil(arc * 4)), arc); g.rotateX(Math.PI / 2); return g; }), color, x, y, z, { ...o, scale: o.scale || [1, 1, 1] }); }
  // A tube through points.
  tube(pts, r, color, o = {}) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    return this.add(new THREE.TubeGeometry(curve, pts.length * 4, r, 7), color, 0, 0, 0, o);
  }
  // A flat outline of [x, y] points, d thick, standing up in the xy plane.
  plate(pts, d, color, x, y, z, o) {
    const s = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2);
    return this.add(g, color, x, y, z, o);
  }
  rock(r, color, x, y, z, o = {}) {
    const g = geo('rock' + (o.kind || 0), () => {
      const b = new THREE.IcosahedronGeometry(1, 1), p = b.attributes.position;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const h = Math.sin(v.x * 12.9 + v.y * 78.2 + v.z * 37.7 + (o.kind || 0) * 9.1) * 43758.5, k = 0.82 + 0.3 * (h - Math.floor(h));
        p.setXYZ(i, v.x * k, v.y * k, v.z * k);
      }
      b.computeVertexNormals(); return b;
    });
    return this.add(g, color, x, y, z, { ...o, scale: o.scale ? o.scale.map((s) => s * r) : [r, r, r] });
  }
  // Another shape's parts, moved: used to place props in rooms.
  put(other, x, y, z, ry = 0) {
    matrix.makeRotationY(ry).setPosition(x, y, z);
    normalM.getNormalMatrix(matrix);
    for (const k of ['lit', 'glow', 'lamp']) {
      const a = other[k], b = this[k], base = b.pos.length / 3;
      for (let i = 0; i < a.pos.length; i += 3) {
        v.set(a.pos[i], a.pos[i + 1], a.pos[i + 2]).applyMatrix4(matrix); b.pos.push(v.x, v.y, v.z);
        v.set(a.nor[i], a.nor[i + 1], a.nor[i + 2]).applyMatrix3(normalM); b.nor.push(v.x, v.y, v.z);
        v.set(a.ink[i], a.ink[i + 1], a.ink[i + 2]).applyMatrix3(normalM); b.ink.push(v.x, v.y, v.z);
        b.col.push(a.col[i], a.col[i + 1], a.col[i + 2]);
      }
      for (const i of a.idx) b.idx.push(base + i);
    }
    return this;
  }
  get empty() { return !this.lit.idx.length && !this.glow.idx.length && !this.lamp.idx.length; }
  geometry() { return (this.made ||= { lit: buffer(this.lit), glow: buffer(this.glow), lamp: buffer(this.lamp) }); }
  // A drawable copy. The geometry is made once and shared by every copy.
  mesh(mats = scenery) {
    const g = this.geometry(), group = new THREE.Group();
    for (const k of ['lit', 'glow', 'lamp']) {
      if (!g[k]) continue;
      group.add(new THREE.Mesh(g[k], mats[k] || mats.glow));
      if (mats !== scenery) { const d = new THREE.Mesh(g[k], mats.depth); d.renderOrder = 10; group.add(d); }
      const ink = new THREE.Mesh(g[k], mats.ink); ink.userData.ink = true; group.add(ink);
    }
    return group;
  }
}
const part = () => ({ pos: [], nor: [], ink: [], col: [], idx: [] });
function buffer(p) {
  if (!p.idx.length) return null;
  const g = new THREE.BufferGeometry(), set = (n, a) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3));
  set('position', p.pos); set('normal', p.nor); set('ink', p.ink); set('color', p.col); g.setIndex(p.idx);
  return g;
}
// The average direction at each corner, so outlines don't split along hard edges.
function smoothNormals(g) {
  const p = g.attributes.position, n = g.attributes.normal, sum = new Map(), key = (i) => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), s = sum.get(k) || [0, 0, 0]; s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i); sum.set(k, s); }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const s = sum.get(key(i)), l = Math.hypot(...s) || 1; for (let k = 0; k < 3; k++) out[i * 3 + k] = s[k] / l; }
  return out;
}

// A set of materials. Each character has its own set, so it can fade on its own.
export function materials(ink = 0.7) {
  const m = {
    lit: new THREE.MeshLambertMaterial({ vertexColors: true }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    ink: new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }),
  };
  m.ink.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 ink;')
      .replace('#include <begin_vertex>', `vec3 transformed = position + ink * ${ink.toFixed(2)};`);
  };
  m.ink.customProgramCacheKey = () => 'ink' + ink;
  // While something is see-through, its nearest surfaces are marked first, so its insides don't show.
  m.depth = new THREE.MeshBasicMaterial({ colorWrite: false, visible: false });
  m.fade = (a) => { const t = a < 0.995; m.depth.visible = t; for (const k of ['lit', 'glow', 'ink']) { m[k].opacity = a; if (m[k].transparent !== t) { m[k].transparent = t; m[k].needsUpdate = true; } } };
  m.dispose = () => { m.lit.dispose(); m.glow.dispose(); m.ink.dispose(); m.depth.dispose(); };
  return m;
}
export const scenery = materials(0.6);
scenery.lamp = new THREE.MeshBasicMaterial({ vertexColors: true });

export function canvasTexture(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return asTexture(c, o);
}
export function asTexture(c, o = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (o.flat) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  return t;
}
// The same "random" number for the same seeds every time.
export function noise(a, b = 0, c = 0) { const n = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return n - Math.floor(n); }
