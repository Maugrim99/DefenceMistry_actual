// The castle, the field and everything that stands still. Its shapes follow the boxes in shared.js, with detail added.
import * as THREE from '/tumble/three/three.module.js';
import { createSurfaces, groundMaterial, clock, wind, noise } from './surfaces.js';
import { createBatch, roundBox, rubbleStone, slab, tube, beam, place } from './build.js';
const { PLACES, WALK, GATEHOUSE, TOWER, height, random, rampHeight } = Shared;

export function createCastle(scene, world, level) {
  const mats = createSurfaces(level), rnd = random(77), root = new THREE.Group(), flames = [], cloths = []; scene.add(root);
  const all = createBatch(), pieces = new Map(); // pieces: what can disappear
  const batchFor = (id) => { if (!id) return all; if (!pieces.has(id)) pieces.set(id, { batch: createBatch({ keep: id === 'gate' || id.startsWith('bar') }), group: new THREE.Group() }); return pieces.get(id).batch; };
  const grey = () => { const v = 0.86 + rnd() * 0.24; return `rgb(${v * 220 | 0},${v * 216 | 0},${v * 210 | 0})`; };
  const plain = (b, mat, top, B) => { // the sides in one surface, the top in another
    const w = b.x1 - b.x0, h = b.y1 - b.y0, d = b.z1 - b.z0, g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), n = g.attributes.normal, side = [], up = [];
    for (let i = 0; i < n.count; i += 3) (n.getY(i) > 0.5 ? up : side).push(i);
    const pick = (l) => { const o = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) { const a = g.attributes[k], s = a.itemSize; o.setAttribute(k, new THREE.Float32BufferAttribute(l.flatMap((i) => [...a.array.slice(i * s, (i + 3) * s)]), s)); } return o; };
    const m = place((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2); B.add(mat, pick(side), m); B.add(top, pick(up), m, { tint: '#b8b4ac' });
  };
  const block = (B, x, y, z, w, h, d, r = 0.05, mat = 'block', tint = grey()) => B.add(mat, roundBox(w, h, d, r), place(x, y, z), { tint });
  // Large corner stones up an edge. sx, sz: which way is outside.
  const corner = (x, z, y0, y1, sx, sz) => { let i = 0; for (let y = y0; y < y1 - 0.2; y += 0.46, i++) { const a = i % 2 ? 0.72 : 0.42, b = i % 2 ? 0.42 : 0.72, h = Math.min(0.44, y1 - y); block(all, x - sx * (a / 2 - 0.05), y + h / 2, z - sz * (b / 2 - 0.05), a, h, b, 0.04); } };
  const slit = (x, y, z, nx, nz) => { // an arrow slit in a stone frame
    const t = nx ? Math.PI / 2 : 0, P = (a, u, o, w, h, d, mat, tint) => all.add(mat, roundBox(w, h, d, 0.02), place(x + (nx ? nx * o : a), y + u, z + (nz ? nz * o : a), { ry: t }), { tint });
    P(0, 0, 0.0, 0.16, 1.3, 0.1, 'dark', '#ffffff'); for (const k of [-1, 1]) P(k * 0.2, 0, 0.02, 0.24, 1.5, 0.12, 'block', '#d8d2c8'); P(0, 0.83, 0.03, 0.75, 0.24, 0.16, 'block', '#d8d2c8'); P(0, -0.8, 0.04, 0.75, 0.18, 0.2, 'block', '#d8d2c8');
  };
  mats.rug = new THREE.MeshStandardMaterial({ map: mats.cloth.map, normalMap: mats.cloth.normalMap, color: '#a01c1c', roughness: 0.95 }); mats.dark = new THREE.MeshBasicMaterial({ color: '#050505' }); mats.gold = new THREE.MeshStandardMaterial({ color: '#c79a3a', metalness: 1, roughness: 0.34 }); mats.hay = new THREE.MeshStandardMaterial({ map: mats.cloth.map, normalMap: mats.cloth.normalMap, color: '#e8c070', roughness: 1, vertexColors: true });

  for (const b of world.boxes) {
    const B = batchFor(b.id), w = b.x1 - b.x0, h = b.y1 - b.y0, d = b.z1 - b.z0, x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, z = (b.z0 + b.z1) / 2;
    if (b.look === 'wall') plain(b, 'wall', 'floor', B);
    else if (b.look === 'block' || b.look === 'ceiling') plain(b, 'block', b.look === 'ceiling' ? 'roof' : 'floor', B);
    else if (b.look === 'tooth') { B.add('wall', roundBox(w, h - 0.12, d, 0.06), place(x, y - 0.06, z), { tint: grey() }); B.add('block', roundBox(w + 0.12, 0.14, d + 0.14, 0.05), place(x, b.y1 - 0.05, z), { tint: grey() }); }
    else if (b.look === 'parapet') B.add('wall', roundBox(w, h, d, 0.04), place(x, y, z));
    else if (b.look === 'ledge') { // carried on stone brackets
      B.add('block', roundBox(w, h, d, 0.05), place(x, y, z)); const n = Math.round(w / 0.95);
      for (let i = 0; i < n; i++) { const u = b.x0 + (i + 0.5) * w / n; B.add('block', roundBox(0.34, 0.42, d * 0.92, 0.07), place(u, b.y0 - 0.2, z - 0.03), { tint: grey() }); B.add('block', roundBox(0.34, 0.4, d * 0.55, 0.07), place(u, b.y0 - 0.55, z - d * 0.22), { tint: grey() }); }
    } else if (b.look === 'column') {
      B.add('block', tube(0.42, 0.45, h - 1, 16), place(x, y, z), { tint: '#cfc8bc' }); for (const [u, s, t] of [[0.2, 1.15, 0.4], [0.55, 1, 0.3], [h - 0.65, 1, 0.3], [h - 0.25, 1.3, 0.5]]) block(B, x, u, z, s, t, s, 0.06);
    } else if (b.look === 'dais') B.add('floor', roundBox(w, h, d, 0.03), place(x, y, z), { tint: '#c9b8a4' });
    else if (b.look === 'post') beam(B, 'planks', [x, 0, z], [x, b.y1, z], 0.26, 0.26);
    else if (b.look === 'crate') crate(B, x, b.y0, z, w, h, d);
    else if (b.look === 'hay') { for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) B.add('hay', roundBox(w / 2 - 0.03, h / 2, d, 0.09, 0.02, i + j * 2), place(b.x0 + w * (i + 0.5) / 2, h * (j + 0.5) / 2, z, { ry: (rnd() - 0.5) * 0.1 }), { tint: grey() }); }
    else if (b.look === 'mantlet') mantlet(B, x, height(x, z), z);
    else if (b.look === 'rock') { const k = b.seed; for (let i = 0; i < 4; i++) B.add('block', rubbleStone(k + i), place(x + (i ? (rnd() - 0.5) * w * 0.7 : 0), b.y0 + h * (i ? 0.35 : 0.5), z + (i ? (rnd() - 0.5) * d * 0.8 : 0), { ry: rnd() * 6, rx: rnd(), sx: w * (i ? 0.7 : 1.2), sy: h * (i ? 0.8 : 1.3), sz: d * (i ? 0.8 : 1.25) }), { tint: '#8d8f88' }); }
  }
  function crate(B, x, y, z, w, h, d) {
    B.add('planks', roundBox(w - 0.08, h - 0.06, d - 0.08, 0.02), place(x, y + h / 2, z), { tint: grey() });
    for (const a of [-1, 1]) for (const c of [-1, 1]) { block(B, x + a * (w / 2 - 0.05), y + h / 2, z + c * (d / 2 - 0.05), 0.12, h, 0.12, 0.015, 'planks', '#a59a88'); for (const u of [0.06, h - 0.06]) { if (a > 0) block(B, x, y + u, z + c * (d / 2 - 0.04), w, 0.12, 0.1, 0.015, 'planks', '#a59a88'); else block(B, x + c * (w / 2 - 0.04), y + u, z, 0.1, 0.12, d, 0.015, 'planks', '#a59a88'); } }
  }
  function mantlet(B, x, y, z) { // a wooden screen on props
    for (let i = 0; i < 7; i++) B.add('planks', roundBox(0.4, 1.75 + rnd() * 0.16, 0.09, 0.02), place(x - 1.26 + i * 0.42, y + 0.85, z + 0.02 + rnd() * 0.02, { rz: (rnd() - 0.5) * 0.03 }), { tint: grey(), turnUv: true });
    for (const u of [0.45, 1.35]) block(B, x, y + u, z + 0.12, 3, 0.16, 0.1, 0.02, 'planks', '#9a8f80');
    for (const k of [-1, 1]) beam(B, 'planks', [x + k * 1.1, y + 1.5, z + 0.15], [x + k * 1.1, y - 0.1, z + 1.1], 0.12);
    B.add('iron', roundBox(3.02, 0.07, 0.03, 0.01), place(x, y + 1.6, z - 0.05)); B.add('iron', roundBox(3.02, 0.07, 0.03, 0.01), place(x, y + 0.3, z - 0.05));
  }

  // ---------- Stairs ----------
  for (const r of world.ramps) {
    if (r.look !== 'stair') continue;
    const along = r.axis === 'x', len = along ? r.x1 - r.x0 : r.z1 - r.z0, rise = Math.abs(r.h1 - r.h0), n = Math.round(rise / 0.22);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, top = r.h0 + (r.h1 - r.h0) * t + rise / n / 2, u = (along ? r.x0 : r.z0) + len * t, low = Math.max(r.y0, top - 1.4), w = along ? len / n + 0.03 : r.x1 - r.x0, d = along ? r.z1 - r.z0 : len / n + 0.03; all.add('floor', roundBox(w, top - low, d, 0.025), place(along ? u : (r.x0 + r.x1) / 2, (top + low) / 2, along ? (r.z0 + r.z1) / 2 : u), { tint: grey() }); }
    if (r.y0 === 0) { const lo = r.h0 < r.h1, a = lo ? 0 : len, pts = lo ? [[0, 0], [len, 0], [len, rise - 0.25], [0.2, 0]] : [[0, 0], [len, 0], [len - 0.2, 0], [0, rise - 0.25]]; void a; const g = slab(pts, (along ? r.z1 - r.z0 : r.x1 - r.x0) - 0.04); all.add('wall', g, along ? place(r.x0, 0, (r.z0 + r.z1) / 2) : place((r.x0 + r.x1) / 2, 0, r.z0, { ry: -Math.PI / 2 })); }
  }

  // ---------- Detail ----------
  for (const k of [-1, 1]) {
    for (const [x, z, sz] of [[28, 1.4, 1], [36, 1.4, 1], [36, -7, -1]]) corner(k * x, z, 0, TOWER - 1, x === 28 ? -k : k, sz);
    corner(k * 6, 1.6, 0, GATEHOUSE - 1, k, 1); corner(k * 6, -6, 0, GATEHOUSE, k, -1); corner(k * 12.2, -26.5, 0, 9, k, 1); corner(k * 12.2, -44.5, 0, 9, k, -1);
    for (const x of [30, 34]) for (const y of [3, 6.6]) slit(k * x, y, 1.42, 0, 1); for (const z of [-4.5, -1]) slit(k * 36.02, 5.5, z, k, 0);
    slit(k * 4.3, 6.2, 1.62, 0, 1); for (const x of [8.5, 12.6, 25]) slit(k * x, 3.6, 0.02, 0, 1);
    for (const x of [9.8, 14.4, 24.9]) { // buttresses
      all.add('block', roundBox(0.95, 3.6, 0.7, 0.06), place(k * x, 1.8, 0.3), { tint: grey() }); all.add('block', roundBox(0.8, 1.9, 0.42, 0.06), place(k * x, 4.4, 0.18), { tint: grey() }); all.add('block', slab([[0, 0], [0.7, 0], [0, 0.55]], 0.95), place(k * x, 3.58, 0, { ry: -Math.PI / 2 }), { tint: grey() });
    }
    all.add('block', roundBox(11, 0.22, 0.2, 0.05), place(k * 11.5, 6.75, 0.05)); all.add('block', roundBox(6, 0.22, 0.2, 0.05), place(k * 25, 6.75, 0.05)); all.add('block', roundBox(11, 0.5, 0.24, 0.08), place(k * 11.5, 0.2, 0.06)); all.add('block', roundBox(6, 0.5, 0.24, 0.08), place(k * 25, 0.2, 0.06));
    for (const z of [-15, -23, -31, -39]) { all.add('wall', roundBox(0.7, 5, 1, 0.08), place(k * 31.8, 2.5, z), { tint: grey() }); all.add('wall', roundBox(0.7, 5, 1, 0.08), place(k * 35.2, 2.5, z), { tint: grey() }); }
    // little towers on the keep, with pointed roofs
    for (const z of [-26.8, -44.2]) { all.add('block', tube(1.75, 1.75, 13.5, 20), place(k * 12.2, 6.75, z)); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; all.add('block', roundBox(0.4, 0.5, 0.5, 0.06), place(k * 12.2 + Math.sin(a) * 1.85, 13.1, z + Math.cos(a) * 1.85, { ry: a }), { tint: grey() }); } cone(k * 12.2, 12.95, z, 2.45, 5); }
    // weak places look it: cracks, newer mortar, props
  }
  function cone(x, y, z, r, h) { const g = new THREE.ConeGeometry(r, h, 20, 5, true), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + h / 2) / h; const k = 1 + 0.12 * (1 - t) ** 3; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); u.setXY(i, u.getX(i) * r * 6.28, t * h * 1.1); } g.computeVertexNormals(); all.add('roof', g, place(x, y + h / 2, z), { own: 'uv' }); all.add('iron', tube(0.03, 0.05, 1.4, 6), place(x, y + h + 0.5, z)); banner(x, y + h + 0.95, z, 0.9, 0.42, 'flag'); }
  // The keep's roof.
  { const w = 12.6, h = 5.6, z0 = -45.2, z1 = -25.9, len = z1 - z0, run = Math.hypot(w, h), g = new THREE.PlaneGeometry(run, len, 12, 18), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { u.setXY(i, p.getY(i), p.getX(i)); p.setZ(i, Math.sin(p.getY(i) * 2.1) * 0.03 - Math.sin((p.getX(i) / run + 0.5) * Math.PI) * 0.12); } g.computeVertexNormals();
    for (const k of [-1, 1]) all.add('roof', g, new THREE.Matrix4().makeTranslation(k * w / 2, 9.45 + h / 2, (z0 + z1) / 2).multiply(new THREE.Matrix4().makeRotationZ(-k * Math.atan2(h, w))).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)), { own: 'uv' });
    for (const z of [-26.9, -44.1]) all.add('wall', slab([[-w + 0.8, 0], [w - 0.8, 0], [0, h - 0.35]], 1), place(0, 9.4, z)); beam(all, 'planks', [0, 9.45 + h, z0], [0, 9.45 + h, z1], 0.3); for (const k of [-1, 1]) for (const z of [z0 + 0.1, z1 - 0.1]) beam(all, 'planks', [k * w, 9.4, z], [0, 9.45 + h, z], 0.14, 0.32);
    all.add('dark', new THREE.CircleGeometry(1.1, 24), place(0, 11.6, -26.38)); for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; all.add('block', roundBox(0.42, 0.34, 0.25, 0.05), place(Math.sin(a) * 1.25, 11.6 + Math.cos(a) * 1.25, -26.35, { rz: -a }), { tint: grey() }); }
  }
  // Rounded arches in the passages.
  const arch = (x, z, half, top, drop, depth, turn) => { const pts = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI; pts.push([Math.cos(a) * half, top - drop + Math.sin(a) * drop * 0.96]); } const g = slab([[half + 0.02, top + 0.02], [half + 0.02, top - drop], ...pts.slice(1, -1), [-half - 0.02, top - drop], [-half - 0.02, top + 0.02]], depth); all.add('block', g, place(x, 0, z, { ry: turn ? Math.PI / 2 : 0 }), { tint: '#cfc9bf' });
    for (const e of [-1, 1]) for (let i = 0; i < 13; i++) { const a = (i + 0.5) / 13 * Math.PI, px = Math.cos(a) * (half + 0.2), py = top - drop + Math.sin(a) * (drop * 0.96 + 0.2), off = e * (depth / 2 + 0.02); all.add('block', roundBox(0.5, half * 0.23, 0.18, 0.04), place(x + (turn ? off : px), py, z + (turn ? -px : off), { ry: turn ? Math.PI / 2 : 0, rz: a }), { tint: grey() }); } };
  arch(0, -2.2, 2.4, 5, 1.3, 7.6, false); arch(0, -27.2, 2.2, 4.6, 1.2, 1.4, false); for (const k of [-1, 1]) arch(k * 11.5, -36.5, 1.3, 3.2, 0.6, 1.4, true);
  // Iron grille hanging above the gate.
  for (let i = -5; i <= 5; i++) { all.add('iron', roundBox(0.09, 1.25, 0.09, 0.02), place(i * 0.42, 4.6, -0.3)); all.add('iron', new THREE.ConeGeometry(0.07, 0.2, 4), place(i * 0.42, 3.88, -0.3, { rx: Math.PI })); } for (const y of [4.3, 4.8]) all.add('iron', roundBox(4.7, 0.09, 0.1, 0.02), place(0, y, -0.3));

  // ---------- Torches, banners and things to live with ----------
  function torch(x, y, z, nx, nz) { all.add('iron', roundBox(0.12, 0.4, 0.05, 0.01), place(x, y - 0.2, z, { ry: nx ? Math.PI / 2 : 0 })); beam(all, 'planks', [x + nx * 0.06, y - 0.35, z + nz * 0.06], [x + nx * 0.3, y + 0.2, z + nz * 0.3], 0.08, 0.08, { round: 7 }); all.add('iron', tube(0.1, 0.07, 0.14, 8), place(x + nx * 0.3, y + 0.2, z + nz * 0.3)); flames.push({ x: x + nx * 0.32, y: y + 0.28, z: z + nz * 0.32, s: 0.5 }); }
  function brazier(x, y, z) { for (let i = 0; i < 3; i++) { const a = i * 2.094; beam(all, 'iron', [x + Math.sin(a) * 0.42, y, z + Math.cos(a) * 0.42], [x + Math.sin(a + 0.5) * 0.24, y + 0.95, z + Math.cos(a + 0.5) * 0.24], 0.05); } all.add('iron', new THREE.CylinderGeometry(0.42, 0.26, 0.34, 14, 1, true), place(x, y + 1, z)); all.add('iron', tube(0.44, 0.44, 0.05, 14), place(x, y + 0.88, z)); for (let i = 0; i < 6; i++) all.add('dark', rubbleStone(i), place(x + Math.sin(i) * 0.16, y + 1.08, z + Math.cos(i * 1.7) * 0.16, { s: 0.24, ry: i })); flames.push({ x, y: y + 1.12, z, s: 1.1 }); }
  for (const k of [-1, 1]) { torch(k * 3.3, 3.6, 1.62, 0, 1); torch(k * 2.42, 2.9, -3.4, -k, 0); torch(k * 8.7, 3.4, -4.02, 0, -1); torch(k * 27.2, 3.2, -4.02, 0, -1); torch(k * 3.4, 3.4, -26.48, 0, 1); torch(k * 12.22, 2.8, -33.6, k, 0); torch(k * 6.28, 3.4, -31, -k, 0); torch(k * 6.28, 3.4, -39, -k, 0); torch(k * 31.98, 3, -31, -k, 0); brazier(k * 3.4, 0, -41.5); brazier(k * 34.6, TOWER, -5.4); brazier(k * 5, GATEHOUSE, -5); brazier(k * 9.5, 0, -13); brazier(k * 7, height(k * 7, 62), 62); brazier(k * 22, height(k * 22, 64), 64); }
  function banner(x, y, z, w, h, kind, o = {}) { cloths.push({ x, y, z, w, h, kind, ...o }); }
  for (const k of [-1, 1]) { banner(k * 4.2, 8.3, 1.72, 1.5, 3.4, 'def'); banner(k * 32, 9.2, 2.02, 2.1, 4.6, 'def'); banner(k * 7.4, 8.6, -26.42, 1.6, 4.6, 'def'); banner(k * 5.7, 7.4, -33, 1.3, 3.8, 'def', { ry: -k * Math.PI / 2 }); banner(k * 5.7, 7.4, -37, 1.3, 3.8, 'def', { ry: -k * Math.PI / 2 }); banner(k * 15, height(k * 15, 60) + 5.3, 60, 1.7, 2.6, 'att', { pole: true }); }
  banner(0, 7.8, -43.35, 3, 5, 'def');
  // The throne, a carpet, long tables.
  { const T = createThrone(); T.position.set(0, 0.7, -42.2); root.add(T); }
  const rug = new THREE.BoxGeometry(2.2, 0.03, 13.4, 8, 1, 40); all.add('rug', rug, place(0, 0.02, -33.8));
  function createThrone() { const B = createBatch(), G = new THREE.Group(); B.add('planks', roundBox(1.5, 0.18, 1, 0.03), place(0, 0.5, 0)); B.add('rug', roundBox(1.2, 0.14, 0.85, 0.06), place(0, 0.63, 0.04)); B.add('planks', roundBox(1.5, 2.6, 0.16, 0.04), place(0, 1.6, -0.55)); B.add('rug', roundBox(1.05, 1.5, 0.1, 0.05), place(0, 1.6, -0.45)); for (const k of [-1, 1]) { B.add('planks', roundBox(0.18, 0.95, 0.18, 0.03), place(k * 0.72, 0.48, 0.42)); B.add('planks', roundBox(0.2, 0.14, 1, 0.04), place(k * 0.72, 1, 0)); B.add('gold', new THREE.SphereGeometry(0.13, 14, 10), place(k * 0.72, 1.12, 0.46)); B.add('gold', roundBox(0.12, 2.9, 0.12, 0.03), place(k * 0.74, 1.7, -0.55)); B.add('gold', new THREE.ConeGeometry(0.14, 0.45, 8), place(k * 0.74, 3.35, -0.55)); } B.add('gold', slab([[-0.7, 0], [0.7, 0], [0.35, 0.35], [0, 0.75], [-0.35, 0.35]], 0.12), place(0, 2.85, -0.55)); B.meshes(mats, G); return G; }
  for (const k of [-1, 1]) { block(all, k * 8.8, 0.85, -31.5, 1.1, 0.1, 5, 0.02, 'planks'); for (const z of [-29.6, -33.4]) block(all, k * 8.8, 0.4, z, 0.9, 0.8, 0.14, 0.02, 'planks'); block(all, k * 7.85, 0.45, -31.5, 0.4, 0.08, 4.6, 0.02, 'planks'); }
  // Sheds: sloping roofs, and work left lying about.
  for (const k of [-1, 1]) {
    for (let i = 0; i < 15; i++) { const z = -28.9 + i * 0.77; all.add('planks', roundBox(6.6, 0.06, 0.74, 0.02), place(k * 28.9, 3.65 + (i % 2) * 0.03, z + 0.05, { rz: k * 0.17 }), { tint: grey() }); }
    for (const z of [-28.7, -23.5, -18.3]) { beam(all, 'planks', [k * 25.8, 3.05, z], [k * 32, 4.1, z], 0.2, 0.24); beam(all, 'planks', [k * 26.15, 2.1, z], [k * 27.2, 3.1, z], 0.12); } beam(all, 'planks', [k * 26.15, 3, -29], [k * 26.15, 3, -18], 0.22, 0.24);
    for (const [x, z] of [[27, -27.8], [27.9, -28.2], [25.2, -30], [17.8, -9.6], [18.7, -9.2], [10.3, -23.8]]) barrel(k * x, z);
    for (let i = 0; i < 9; i++) beam(all, 'planks', [k * (31.5 - i * 0.05), 0.05 + (i % 3) * 0.14, -23.4 + (i / 3 | 0) * 0.17], [k * (28.2 - i * 0.05), 0.05 + (i % 3) * 0.14, -23.3 + (i / 3 | 0) * 0.17], 0.13, 0.13, { round: 7 });
  }
  function barrel(x, z) { const g = new THREE.CylinderGeometry(0.34, 0.34, 0.95, 16, 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.17 * Math.cos(p.getY(i) / 0.95 * Math.PI); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); all.add('planks', g, place(x, 0.475, z, { ry: rnd() * 6 }), { own: true, turnUv: true, tint: grey() }); for (const y of [0.14, 0.36, 0.6, 0.82]) all.add('iron', tube(0.385 - Math.abs(y - 0.48) * 0.09, 0.385 - Math.abs(y - 0.48) * 0.09, 0.05, 16), place(x, y, z)); }
  // The well.
  { for (let r = 0; r < 4; r++) for (let i = 0; i < 14; i++) { const a = (i + r % 2 / 2) / 14 * 6.283; all.add('block', roundBox(0.56, 0.24, 0.34, 0.05), place(Math.sin(a) * 1.12, 0.12 + r * 0.235, -16 + Math.cos(a) * 1.12, { ry: a }), { tint: grey() }); } all.add('dark', new THREE.CircleGeometry(1, 20), place(0, 0.5, -16, { rx: -Math.PI / 2 })); for (const k of [-1, 1]) beam(all, 'planks', [k * 1.15, 0, -16], [k * 1.15, 2.6, -16], 0.18); beam(all, 'planks', [-1.3, 2.1, -16], [1.3, 2.1, -16], 0.14, 0.14, { round: 8 }); for (const k of [-1, 1]) all.add('planks', roundBox(3, 0.08, 1.3, 0.02), place(0, 2.85, -16 + k * 0.55, { rx: k * 0.6 })); all.add('hay', tube(0.03, 0.03, 1.2, 6), place(0.2, 1.5, -16)); }
  // Tents in the attackers' camp, and stakes along the field.
  for (const t of world.props) if (t.look === 'tent') tent(t.x, height(t.x, t.z), t.z);
  function tent(x, y, z) { const g = new THREE.CylinderGeometry(0.05, 2.7, 2.2, 10, 8, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = p.getY(i) / 2.2 + 0.5, a = Math.atan2(p.getX(i), p.getZ(i)), r = 0.06 + Math.max(0, 1 - v) ** 0.75 * 2.4 - Math.abs(Math.sin(a * 5)) * 0.12 * Math.sin(v * 3.1); p.setX(i, Math.sin(a) * r); p.setZ(i, Math.cos(a) * r); } g.computeVertexNormals(); all.add('canvas', g, place(x, y + 2.1, z), { own: true, tint: '#cfc2a4' }); all.add('canvas', new THREE.CylinderGeometry(2.45, 2.5, 1.1, 20, 1, true), place(x, y + 0.5, z), { own: true, tint: '#a88f6a' }); beam(all, 'planks', [x, y, z], [x, y + 3.6, z], 0.1, 0.1, { round: 6 }); }
  mats.canvas = mats.cloth.clone(); mats.canvas.color.set('#ffffff');
  for (let i = 0; i < 26; i++) { const x = -38 + i * 3.05 + (rnd() - 0.5), z = 9 + Math.sin(i * 1.7) * 1.2; if (Math.abs(x) < 7 || PLACES.ladders.some((l) => Math.abs(l - x) < 2) || PLACES.weak.some((q) => Math.abs(q.x - x) < 4)) continue; for (let k = 0; k < 3; k++) { const a = (rnd() - 0.5) * 0.7, X = x + k * 0.4; beam(all, 'planks', [X, height(X, z) - 0.1, z - 0.5], [X + a * 0.6, height(X, z) + 1.25, z + 0.7], 0.12, 0.12, { round: 6 }); } }

  // ---------- Pieces that can break ----------
  const G = batchFor('gate'); gateParts(G);
  function gateParts(B) { for (const k of [-1, 1]) { for (let i = 0; i < 6; i++) B.add('gate', roundBox(0.385, 4.9, 0.2, 0.02), place(k * (0.22 + i * 0.395), 2.45, 0.6), { tint: grey() }); for (const y of [0.7, 2.2, 3.7]) { B.add('iron', roundBox(2.3, 0.2, 0.06, 0.015), place(k * 1.2, y, 0.73)); for (let i = 0; i < 7; i++) B.add('iron', new THREE.SphereGeometry(0.055, 8, 6), place(k * (0.18 + i * 0.35), y, 0.77)); } B.add('iron', new THREE.TorusGeometry(0.16, 0.03, 8, 18), place(k * 0.35, 1.45, 0.78)); } B.add('planks', roundBox(4.6, 0.28, 0.24, 0.03), place(0, 1.6, 0.36)); }
  for (const b of PLACES.barricades) { const B = batchFor(b.id), W = b.wide, turn = b.turn ? Math.PI / 2 : 0, m = (x, y, z, o = {}) => new THREE.Matrix4().makeTranslation(b.x, 0, b.z).multiply(new THREE.Matrix4().makeRotationY(turn)).multiply(place(x, y, z, o));
    for (let i = 0; i < 6; i++) B.add('planks', roundBox(W * 2 + 0.2, 0.28, 0.08, 0.02), m(0, 0.25 + i * 0.34, (i % 2) * 0.1, { rz: (rnd() - 0.5) * 0.14 }), { own: true, tint: grey() }); for (const k of [-0.8, 0, 0.8]) B.add('planks', roundBox(0.18, 2.2, 0.16, 0.03), m(k * W, 1.05, -0.12, { rz: (rnd() - 0.5) * 0.1 }), { own: true, turnUv: true, tint: grey() }); for (const k of [-1, 1]) { const g = tube(0.02, 0.07, 1.5, 7); g.translate(0, 0.75, 0); for (let i = 0; i < 3; i++) B.add('planks', g, m(k * W * (0.25 + i * 0.3), 0.6 + (i % 2) * 0.5, 0.1, { rx: 1.0, ry: k * 0.1 }), { own: true }); } }
  for (const q of PLACES.weak) { const B = batchFor(q.id), r = random(q.x * 10 | 0); B.add('block', roundBox(5, 0.22, 0.2, 0.05), place(q.x, 6.75, 0.05));
    let x = q.x - 1.2, y = 0.3; for (let c = 0; c < 3; c++) { x = q.x - 1.8 + c * 1.6; y = 0.4 + c * 0.6; for (let i = 0; i < 9; i++) { const nx = x + (r() - 0.5) * 1, ny = y + 0.35 + r() * 0.3; beam(B, 'dark', [x, y, 0], [nx, ny, 0], 0.06 * (1 - i / 11) + 0.02, 0.05); x = nx; y = ny; } }
    for (const u of [-1.6, 0.2, 1.9]) beam(B, 'planks', [q.x + u, 4.2, 0.06], [q.x + u * 1.1, 0, 1.3], 0.2); block(B, q.x, 4.2, 0.1, 4.6, 0.24, 0.2, 0.03, 'planks');
    const R = batchFor('rubble-' + q.id), ramp = world.ramps.filter((o) => o.needs === q.id); for (let i = 0; i < (level ? 150 : 80); i++) { const o = ramp[r() < 0.5 ? 0 : 1], px = q.x + (r() - 0.5) * 5.6, pz = o.z0 + r() * (o.z1 - o.z0), h = rampHeight(o, px, pz), s = 0.35 + r() * 0.8; R.add(i % 3 ? 'wall' : 'block', rubbleStone(i), place(px, h - s * 0.32, pz, { rx: r() * 3, ry: r() * 6, s }), { tint: grey() }); }
    for (const k of [-1, 1]) for (let i = 0; i < 16; i++) R.add('wall', rubbleStone(i), place(q.x + k * (2.5 - r() * 0.35), 0.5 + i * 0.42, -3.8 + r() * 3.7, { ry: r() * 6, s: 0.6 + r() * 0.5 }), { tint: grey() }); }

  all.meshes(mats, root);
  for (const [id, p] of pieces) { p.batch.meshes(mats, p.group); p.group.name = id; root.add(p.group); }
  function refresh() { for (const [id, p] of pieces) p.group.visible = id.startsWith('rubble-') ? world.down.has(id.slice(7)) : !world.down.has(id); }
  refresh();

  // ---------- Banners ----------
  // Cloth that hangs or flies, moved by the wind in the graphics card.
  const flagMats = {};
  function flagMaterial(kind) { if (flagMats[kind]) return flagMats[kind]; const m = new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: 0.85, normalMap: mats.cloth.normalMap }); m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { now: clock, wind }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float now; uniform vec2 wind; attribute vec3 hang;').replace('#include <begin_vertex>', `vec3 transformed = position; float ph = hang.z, loose = hang.x; transformed.z += (sin(now * 2.1 + ph + position.y * 1.7) * 0.5 + sin(now * 3.7 + ph * 2.0 + position.x * 2.3 + position.y) * 0.3 + 0.35) * loose * 0.28; transformed.x += sin(now * 1.3 + ph + position.y) * loose * 0.05;`); }; return flagMats[kind] = m; }
  const sides = { def: null, att: null };
  const flagMeshes = [];
  for (const c of cloths) {
    const flag = c.kind === 'flag', side = flag ? 'def' : c.kind, g = new THREE.PlaneGeometry(c.w, c.h, flag ? 12 : 6, flag ? 4 : 14), p = g.attributes.position, hang = []; g.translate(flag ? c.w / 2 : 0, flag ? 0 : -c.h / 2, 0); const ph = rnd() * 6;
    for (let i = 0; i < p.count; i++) { const k = flag ? p.getX(i) / c.w : -p.getY(i) / c.h; hang.push(Math.max(0, k) ** 1.4 * (flag ? 1.2 : 1), k, ph); if (!flag) { const e = Math.abs(p.getX(i)) / (c.w / 2); if (p.getY(i) < -c.h * 0.8) p.setY(i, p.getY(i) + (e < 0.5 ? 0 : 1) * 0 + e * c.h * 0.12); } }
    g.setAttribute('hang', new THREE.Float32BufferAttribute(hang, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, flagMaterial(side)); m.position.set(c.x, c.y, c.z); m.rotation.y = flag ? 0.6 : c.ry || 0; m.castShadow = true; m.receiveShadow = true; root.add(m); flagMeshes.push(m);
    if (!flag) { const B = createBatch(); beam(B, 'planks', [-c.w / 2 - 0.15, 0.02, 0], [c.w / 2 + 0.15, 0.02, 0], 0.08, 0.08, { round: 7 }); if (c.pole) { beam(B, 'planks', [0, -5.6, -0.08], [0, 0.5, -0.08], 0.12, 0.12, { round: 7 }); B.add('gold', new THREE.ConeGeometry(0.09, 0.35, 6), place(0, 0.65, -0.08)); } const o = new THREE.Group(); B.meshes(mats, o); o.position.copy(m.position); o.rotation.copy(m.rotation); root.add(o); }
  }
  // colours: {att, def} for this round; sign: what is painted on the cloth
  function paint(colours, signs) {
    for (const side of ['att', 'def']) { if (sides[side]) sides[side].dispose(); const c = document.createElement('canvas'); c.width = 256; c.height = 512; const g = c.getContext('2d'), base = new THREE.Color(colours[side]).multiplyScalar(0.55); g.fillStyle = `#${base.getHexString()}`; g.fillRect(0, 0, 256, 512); g.strokeStyle = '#c9a545'; g.lineWidth = 9; g.strokeRect(13, 13, 230, 486); g.fillStyle = '#d8b75a'; g.save(); g.translate(128, 215); signs[side](g); g.restore(); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; g.fillRect(Math.random() * 256, Math.random() * 512, 2 + Math.random() * 14, 1 + Math.random() * 4); } const t = sides[side] = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; flagMaterial(side).map = t; flagMaterial(side).needsUpdate = true; }
  }

  // ---------- Land ----------
  const land = groundMaterial(level);
  { const xs = [], zs = [], span = (l, a, b, d) => { for (let v = a; v < b - 1e-6; v += d) l.push(v); }; span(xs, -190, -48, 12); span(xs, -48, 48, level > 1 ? 1 : 1.5); span(xs, 48, 191, 12); span(zs, -150, -50, 12); span(zs, -50, 86, level > 1 ? 1 : 1.5); span(zs, 86, 230, 12);
    const pos = [], kind = [], index = [], far = (x, z) => { const o = Math.max(0, Math.abs(x) - 46, z - 86, -50 - z); return height(x, z) + (o ? Math.min(26, o * 0.12) * (1 + 0.5 * Math.sin(x * 0.05 + z * 0.03)) + Math.sin(x * 0.07) * Math.cos(z * 0.06) * Math.min(5, o * 0.12) : 0); };
    for (const z of zs) for (const x of xs) { pos.push(x, far(x, z) - 0.005, z); const road = Math.exp(-((x - Math.sin(Math.max(0, z) * 0.05) * 3) ** 2) / 9) * (z > -1 ? 1 : 0), worn = Math.exp(-((z - 3) ** 2) / 16) * 0.75, camp = z > 54 && z < 78 && Math.abs(x) < 32 ? 0.6 : 0; kind.push(Math.min(1, Math.max(road, worn, camp)), z < -0.5 && z > -46 && Math.abs(x) < 35 ? 1 : Math.abs(x) < 2.5 && z < 3 && z > -46 ? 1 : 0); }
    const n = xs.length; for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < n - 1; i++) { const q = j * n + i; index.push(q, q + n, q + 1, q + 1, q + n, q + n + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('kindOf', new THREE.Float32BufferAttribute(kind, 2)); g.setIndex(index); g.computeVertexNormals(); const m = new THREE.Mesh(g, land); m.receiveShadow = true; root.add(m); createCastle.far = far; }
  root.add(grass(level)); root.add(forest(level));
  return { root, mats, flames, pieces, refresh, paint };
}

// ---------- Grass and trees ----------
function sway(m, amount) { m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { now: clock, wind, noiseMap: { value: noise } }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float now; uniform vec2 wind; uniform sampler2D noiseMap;').replace('#include <begin_vertex>', `vec3 transformed = position; vec4 root = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float gust = texture2D(noiseMap, root.xz / 40.0 - wind * now * 0.05).r; float bend = position.y * position.y * ${amount.toFixed(3)}; vec3 push = vec3(wind.x, 0.0, wind.y) * (gust * 1.6 + 0.25 * sin(now * 2.6 + root.x * 1.7 + root.z)) * bend; transformed += (inverse(mat3(instanceMatrix)) * push);`); }; m.customProgramCacheKey = () => 'sway' + amount; return m; }
function grass(level) {
  const rnd = random(12), pos = [], nor = [], col = [], blades = [6, 8, 10, 12][level], c = new THREE.Color(), a = new THREE.Color('#2c3516'), b = new THREE.Color('#7f8a44'), dry = new THREE.Color('#b3a062');
  for (let i = 0; i < blades; i++) { const t = rnd() * 6.28, r = rnd() * 0.24, x = Math.sin(t) * r, z = Math.cos(t) * r, w = 0.007 + rnd() * 0.007, h = 0.14 + rnd() * 0.3, lean = 0.08 + rnd() * 0.2, f = rnd() * 6.28, dx = Math.cos(f) * w, dz = -Math.sin(f) * w, lx = Math.sin(f) * lean, lz = Math.cos(f) * lean, tip = b.clone().lerp(dry, rnd() * 0.8);
    const P = (k, s) => { const q = 1 - k * 0.75; return [x + dx * s * q + lx * k * k, h * k, z + dz * s * q + lz * k * k]; }, tri = (...l) => { for (const [k, s] of l) { pos.push(...P(k, s)); nor.push(lx * 0.8, 1, lz * 0.8); c.copy(a).lerp(tip, k); col.push(c.r, c.g, c.b); } };
    tri([0, -1], [0, 1], [0.55, 1]); tri([0, -1], [0.55, 1], [0.55, -1]); tri([0.55, -1], [0.55, 1], [1, 0]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = sway(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }), 0.55), want = [8000, 24000, 48000, 90000][level], group = new THREE.Group(), tiles = new Map(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < want; i++) { const x = (rnd() - 0.5) * 104, z = 3 + rnd() * 84, road = Math.abs(x - Math.sin(z * 0.05) * 3); if (road < 2.6 + rnd() * 2 || (z < 8 && rnd() < 0.7) || (z > 55 && Math.abs(x) < 30 && rnd() < 0.8)) continue; const clump = Math.sin(x * 0.7) * Math.sin(z * 0.6 + x * 0.2); if (clump < -0.2 && rnd() < 0.65) continue; const s = 0.7 + rnd() * 0.8 + clump * 0.25, k = `${Math.floor(x / 26)},${Math.floor(z / 22)}`; if (!tiles.has(k)) tiles.set(k, []); tiles.get(k).push(M.clone().compose(new THREE.Vector3(x, height(x, z) - 0.02, z), q.setFromAxisAngle(up, rnd() * 6.28), new THREE.Vector3(s, s, s))); }
  for (const list of tiles.values()) { const I = new THREE.InstancedMesh(g, m, list.length); list.forEach((x, i) => I.setMatrixAt(i, x)); I.receiveShadow = true; I.computeBoundingSphere(); group.add(I); }
  return group;
}
function forest(level) {
  const rnd = random(31), group = new THREE.Group(), far = createCastle.far, M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  // A pine: drooping, ragged branches round a trunk.
  const make = (seed) => { const r = random(seed), pos = [], nor = [], col = [], c = new THREE.Color(), tri = (A, B, C, shade) => { const u = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A)).normalize(); for (const p of [A, B, C]) { pos.push(p.x, p.y, p.z); const o = new THREE.Vector3(p.x, 1.2, p.z).normalize().lerp(u.y < 0 ? u.clone().negate() : u, 0.35).normalize(); nor.push(o.x, o.y, o.z); c.set('#2a3a1c').multiplyScalar(shade * (0.6 + 0.6 * Math.min(1, Math.hypot(p.x, p.z) / 1.6))); col.push(c.r, c.g, c.b); } };
    for (let y = 1.1; y < 10; y += level > 1 ? 0.42 : 0.6) { const reach = (1 - y / 10.4) * 2.5 + 0.12, n = Math.max(4, Math.round((level > 1 ? 9 : 6) * (1 - y / 14))); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + y * 2.4 + r(), l = reach * (0.75 + r() * 0.4), w = l * 0.32, s = Math.sin(a), k = Math.cos(a), h = y + r() * 0.25, P = (o, side, d) => new THREE.Vector3(s * o + k * side, h - d, k * o - s * side), sh = 0.7 + r() * 0.5; tri(P(0, 0, -0.15), P(l * 0.55, -w, l * 0.22), P(l, 0, l * 0.34), sh); tri(P(0, 0, -0.15), P(l, 0, l * 0.34), P(l * 0.55, w, l * 0.22), sh * 0.9); tri(P(l * 0.2, 0, 0), P(l * 0.8, -w * 0.9, l * 0.42), P(l * 0.8, w * 0.9, l * 0.42), sh * 0.7); } }
    const t = tube(0.05, 0.24, 10, 7).toNonIndexed(); t.translate(0, 5, 0); for (let i = 0; i < t.attributes.position.count; i++) { pos.push(...t.attributes.position.array.slice(i * 3, i * 3 + 3)); nor.push(...t.attributes.normal.array.slice(i * 3, i * 3 + 3)); c.set('#3a2a1e'); col.push(c.r, c.g, c.b); }
    const g = new THREE.BufferGeometry(); for (const [k, v] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, 3)); return g; };
  const m = sway(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.95 }), 0.0016), lists = [[], [], []];
  for (let i = 0; i < [260, 420, 700, 900][level]; i++) { const side = rnd(), x = side < 0.7 ? (rnd() < 0.5 ? -1 : 1) * (44 + rnd() ** 1.5 * 75) : (rnd() - 0.5) * 210, z = side < 0.7 ? -70 + rnd() * 190 : rnd() < 0.72 ? 84 + rnd() * 70 : -56 - rnd() * 60, s = 0.75 + rnd() * 0.8; lists[i % 3].push(M.clone().compose(new THREE.Vector3(x, far(x, z) - 0.2, z), q.setFromAxisAngle(up, rnd() * 6.28), new THREE.Vector3(s, s * (0.9 + rnd() * 0.3), s))); }
  lists.forEach((l, i) => { const I = new THREE.InstancedMesh(make(i + 1), m, l.length); l.forEach((x, k) => I.setMatrixAt(k, x)); I.castShadow = false; I.receiveShadow = false; group.add(I); });
  return group;
}
export { WALK };
