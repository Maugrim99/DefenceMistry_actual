// The animals and hunters, modelled in code: smooth bodies drawn along a spine, jointed legs, and scaly or leathery skin.
import * as THREE from '/tumble/three/three.module.js';
import { picture } from './surfaces.js';
const { random } = Shared;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DARK = '#14100d', TOOTH = '#efe6c8', HORN = '#d8c9a3', CLAW = '#3a3029';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const tone = new THREE.Color(), other = new THREE.Color();
const blend = (a, b, t) => tone.set(a).lerp(other.set(b), clamp(t)).clone();

// ---------- Skin ----------
// Scales: a pattern of cells that repeats without a seam. Gives both the bumps and the darker gaps between them.
function hideOf(cells, seed, depth, gap) {
  const N = 256, rnd = random(seed), pts = Array.from({ length: cells * cells }, () => [rnd(), rnd(), rnd()]), high = new Float32Array(N * N), shade = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * cells, v = y / N * cells, i = Math.floor(u), j = Math.floor(v); let a = 9, b = 9, who = 0;
    for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const c = pts[((j + q + cells) % cells) * cells + (i + p + cells) % cells], d = Math.hypot(i + p + c[0] - u, j + q + c[1] - v); if (d < a) { b = a; a = d; who = c[2]; } else if (d < b) b = d; }
    const edge = clamp((b - a) / 0.35); high[y * N + x] = Math.sqrt(edge) * depth; shade[y * N + x] = (1 - gap * (1 - edge)) * (0.86 + 0.14 * who);
  }
  const paint = (f, color) => { const t = picture(N, N, (g) => { const d = g.createImageData(N, N); for (let i = 0; i < N * N; i++) { const [r, gr, b] = f(i % N, Math.floor(i / N)); d.data.set([r, gr, b, 255], i * 4); } g.putImageData(d, 0, 0); }, color); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  const at = (x, y) => high[((y + N) % N) * N + (x + N) % N];
  return { map: paint((x, y) => { const s = shade[y * N + x] * 255; return [s, s, s]; }, true), normalMap: paint((x, y) => { const dx = at(x - 1, y) - at(x + 1, y), dy = at(x, y + 1) - at(x, y - 1), l = Math.hypot(dx, dy, 1); return [(dx / l * 0.5 + 0.5) * 255, (-dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255]; }, false) };
}
let hides = null;
const SKIN = { rex: ['scales', 1.4, 0.62], trike: ['plates', 1.1, 0.7], ptero: ['leather', 0.7, 0.6], spear: ['pores', 0.35, 0.62], bow: ['pores', 0.35, 0.62] };
function skinOf(kind) {
  hides ||= { scales: hideOf(18, 1, 1.2, 0.45), plates: hideOf(11, 2, 1.5, 0.4), leather: hideOf(26, 3, 0.7, 0.2), pores: hideOf(30, 4, 0.5, 0.08) };
  const [name, bump, roughness] = SKIN[kind];
  return new THREE.MeshStandardMaterial({ vertexColors: true, ...hides[name], normalScale: new THREE.Vector2(bump, bump), roughness, side: kind === 'ptero' ? THREE.DoubleSide : THREE.FrontSide });
}
export const wildSkin = () => { const m = skinOf('rex'); m.normalScale.setScalar(0.9); return m; };

// ---------- Shapes ----------
// A smooth body along a line of rings: [x, y, z, half width, half height]. tint(t, up): colour, up is 1 on the back and -1 on the belly.
// across: which way the width goes. trim(p, ring): last changes to a point. grain: metres for one repeat of the skin.
function loft(rings, tint, { around = 18, steps = 5, across = [1, 0, 0], trim = null, grain = 0.62, ends = true } = {}) {
  const pos = [], uv = [], col = [], index = [], path = [], X = new THREE.Vector3(...across), P = new THREE.Vector3(), T = new THREE.Vector3(), A = new THREE.Vector3(), U = new THREE.Vector3(), v = new THREE.Vector3();
  const at = (i) => rings[clamp(i, 0, rings.length - 1)];
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < steps + (i === rings.length - 2 ? 1 : 0); k++) { const t = k / steps, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; path.push(b.map((_, n) => { const q = 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t); return n > 2 ? Math.max(0.004, q) : q; })); }
  let along = 0; const girth = Math.max(...rings.map((r) => r[3] + r[4])) * Math.PI, turns = Math.max(1, Math.round(girth / grain));
  path.forEach((r, i) => {
    P.set(r[0], r[1], r[2]); const p = path[Math.max(0, i - 1)], n = path[Math.min(path.length - 1, i + 1)];
    T.set(n[0] - p[0], n[1] - p[1], n[2] - p[2]).normalize(); if (i) along += Math.hypot(r[0] - p[0], r[1] - p[1], r[2] - p[2]);
    A.copy(X).addScaledVector(T, -X.dot(T)).normalize(); U.crossVectors(T, A).normalize();
    for (let k = 0; k <= around; k++) {
      const a = k / around * Math.PI * 2 - Math.PI / 2, up = Math.sin(a); v.copy(P).addScaledVector(A, Math.cos(a) * r[3]).addScaledVector(U, up * r[4]);
      if (trim) trim(v, i / (path.length - 1), up);
      pos.push(v.x, v.y, v.z); uv.push(k / around * turns, along / grain); const c = tone.set(tint(i / (path.length - 1), up, Math.cos(a))); col.push(c.r, c.g, c.b);
      if (i < path.length - 1 && k < around) { const q = i * (around + 1) + k, o = q + around + 1; index.push(q, q + 1, o, q + 1, o + 1, o); }
    }
  });
  if (ends) for (const [i, flip] of [[0, true], [path.length - 1, false]]) { const m = pos.length / 3, s = i * (around + 1); let x = 0, y = 0, z = 0; for (let k = 0; k < around; k++) { x += pos[(s + k) * 3]; y += pos[(s + k) * 3 + 1]; z += pos[(s + k) * 3 + 2]; } pos.push(x / around, y / around, z / around); uv.push(0, 0); col.push(...col.slice(s * 3 + 3, s * 3 + 6)); for (let k = 0; k < around; k++) index.push(...(flip ? [m, s + k + 1, s + k] : [m, s + k, s + k + 1])); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals();
  const N = g.attributes.normal; for (let i = 0; i < path.length; i++) { const a = i * (around + 1), b = a + around; v.set(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); }
  return g;
}
// Joins shapes into one mesh. parts: [geometry, colour or null to keep its own, x, y, z, {rx, ry, rz, sx, sy, sz}]
export function merged(parts) {
  const pos = [], nor = [], col = [], uv = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
  for (const [geo, color, x = 0, y = 0, z = 0, o = {}] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0)), new THREE.Vector3(o.sx || 1, o.sy || 1, o.sz || 1)));
    for (const [list, name] of [[pos, 'position'], [nor, 'normal'], [uv, 'uv']]) for (const v of g.attributes[name].array) list.push(v);
    if (color) { c.set(color); for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b); } else for (const v of g.attributes.color.array) col.push(v);
  }
  const out = new THREE.BufferGeometry();
  for (const [name, list, n] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['uv', uv, 2]]) out.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
  return out;
}
const ball = (r, n = 12) => new THREE.SphereGeometry(r, n, Math.max(6, n - 3)), cone = (r, h, n = 7) => new THREE.ConeGeometry(r, h, n), tube = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
const flat = (color) => () => color;
// A pointed, bent horn or claw through the given points.
const spike = (pts, r, color, tip = color, around = 8) => [loft(pts.map((p, i) => [...p, r * (1 - i / (pts.length - 1)) + 0.004, r * (1 - i / (pts.length - 1)) + 0.004]), (t) => blend(color, tip, t), { around, steps: 3 }), null];
const eyes = (x, y, z, r, iris) => [-1, 1].flatMap((k) => [[ball(r, 10), iris, k * x, y, z], [ball(r * 0.62, 8), DARK, k * (x + r * 0.5), y + r * 0.05, z + r * 0.22, { sx: 0.7, sz: 0.55 }], [ball(r * 0.18, 5), '#ffffff', k * (x + r * 0.9), y + r * 0.35, z + r * 0.35]]);

export function nameTag(name, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = '800 34px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = '#2d2118'; g.lineJoin = 'round'; g.strokeText(name, 128, 34, 240); g.fillStyle = color; g.fillText(name, 128, 34, 240);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, toneMapped: false, fog: false }));
  s.scale.set(3, 0.75, 1);
  const at = new THREE.Vector3(); // close up, the name shrinks so that it never covers the view
  s.near = 1;
  s.onBeforeRender = (r, scene, camera) => { const k = s.near = Math.min(1, at.setFromMatrixPosition(s.matrixWorld).distanceTo(camera.position) / 14); s.scale.set(3 * k, 0.75 * k, 1); };
  return s;
}

// Stone, bronze and steel points for the hunters' weapons.
const METAL = [['#55524f', '#8d8a84'], ['#a8601c', '#ffc05a'], ['#8ba6bd', '#ffffff']];
const point = (tip, z, k = 1) => [loft([[0, 0, z, 0.02 * k, 0.012 * k], [0, 0, z + 0.08, 0.05 * k, 0.012 * k], [0, 0, z + 0.18, 0.036 * k, 0.01 * k], [0, 0, z + 0.32, 0.004, 0.004]], (t, up) => blend(METAL[tip][0], METAL[tip][1], up * 0.5 + 0.5), { around: 8, steps: 2 }), null];
const head3 = (tip, z) => [loft([[0, 0, z, 0.01, 0.01], [0, 0, z + 0.03, 0.034, 0.014], [0, 0, z + 0.13, 0.003, 0.003]], (t, up) => blend(METAL[tip][0], METAL[tip][1], up * 0.5 + 0.5), { around: 6, steps: 2 }), null];
const rockShape = () => merged([[ball(0.42, 7), '#8a8074', 0, 0, 0, { sx: 1.1, sy: 0.85 }], [ball(0.3, 6), '#746b60', 0.2, 0.08, 0.12, { ry: 1 }], [ball(0.28, 6), '#978c7e', -0.2, -0.06, -0.1, { rz: 1 }]]);

// ---------- The five creatures ----------
// Each builder returns {body: Group, move(p, a)}: a = {walk, stride (0 to 1), time, act, k (0 to 1, how far into the act)}.
// In all of them +z is forwards and a joint turned by a positive x swings a hanging limb backwards.
const group = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
const BUILD = {
  hunter(color, add, bow) {
    const skin = bow ? '#a8714a' : '#94603d', deep = bow ? '#7d4f31' : '#6d4228', fur = '#6a4527', pale = '#b08d62', hair = '#1d120c', body = new THREE.Group();
    const flesh = (t, up) => blend(skin, deep, 0.35 - up * 0.3), cloth = (t, up, side) => blend(color, '#1c130d', 0.22 + 0.2 * Math.sin(t * 22 + side * 5) * Math.sin(side * 9) + (up < -0.6 ? 0.1 : 0)), ragged = (p, t) => { if (t < 0.02) p.y -= 0.045 * Math.abs(Math.sin(Math.atan2(p.x, p.z) * 6)); };
    body.add(add([
      [loft([[0, 0.86, 0, 0.15, 0.11], [0, 0.98, 0, 0.155, 0.112], [0, 1.1, 0.005, 0.158, 0.11], [0, 1.27, 0.015, 0.2, 0.135], [0, 1.4, 0, 0.205, 0.11], [0, 1.47, -0.01, 0.12, 0.08], [0, 1.53, 0, 0.062, 0.062], [0, 1.62, 0.015, 0.056, 0.058]], flesh, { around: 16, steps: 3 }), null],
      [loft([[0, 0.6, 0, 0.225, 0.17], [0, 0.75, 0, 0.215, 0.16], [0, 0.92, 0, 0.2, 0.145], [0, 1.02, 0, 0.172, 0.128]], cloth, { around: 24, steps: 3, trim: ragged, ends: false }), null],
      [loft([[0, 0.98, 0, 0.18, 0.135], [0, 1.03, 0, 0.18, 0.135]], flat(fur), { around: 16, steps: 1, ends: false }), null],
      // a hide over one shoulder, held by a strap
      [loft([[0, 1.02, 0, 0.17, 0.125], [0, 1.18, 0.01, 0.192, 0.133], [0, 1.31, 0.012, 0.217, 0.148], [0, 1.425, 0.002, 0.215, 0.122]], cloth, { around: 24, steps: 3, ends: false, trim: (p, t) => { if (t > 0.45) { const cut = smooth(0.45, 1, t); if (p.x < 0.16 - cut * 0.08) p.y -= cut * clamp((0.12 - p.x) * 1.5, 0, 0.3); } } }), null],
      [loft([[0.2, 1.38, -0.09, 0.05, 0.05], [0.225, 1.45, 0, 0.075, 0.075], [0.2, 1.39, 0.1, 0.05, 0.05]], (t) => blend(pale, fur, Math.abs(Math.sin(t * 14))), { around: 10, steps: 3 }), null],
      ...[-3, -2, -1, 0, 1, 2, 3].map((i) => [cone(0.012, 0.055, 5), TOOTH, i * 0.028, 1.365 + Math.abs(i) * 0.014, 0.135 - Math.abs(i) * 0.008, { rx: Math.PI }]),
    ]));
    const head = group(body, 0, 1.63, 0.015);
    head.add(add([
      [loft([[0, -0.06, 0.035, 0.05, 0.05], [0, -0.025, 0.035, 0.072, 0.082], [0, 0.03, 0.022, 0.083, 0.1], [0, 0.09, 0.008, 0.086, 0.108], [0, 0.15, -0.005, 0.076, 0.094], [0, 0.19, -0.01, 0.03, 0.04]], flesh, { around: 16, steps: 3 }), null],
      [ball(0.019, 8), skin, 0, 0.022, 0.128, { sy: 1.5 }], [ball(0.026, 8), deep, 0, -0.022, 0.108, { sx: 1.25, sy: 0.4 }], ...[-1, 1].flatMap((k) => [[ball(0.0125, 8), '#d9d2c4', k * 0.033, 0.058, 0.1025, { sx: 1.3, sy: 0.75 }], [ball(0.0078, 6), DARK, k * 0.034, 0.058, 0.112], [ball(0.018, 6), hair, k * 0.036, 0.083, 0.108, { sx: 1.5, sy: 0.3 }], [ball(0.022, 6), skin, k * 0.088, 0.045, 0, { sx: 0.45, sy: 1.3 }]]),
      [loft([[0, -0.02, -0.075, 0.075, 0.05], [0, 0.06, -0.035, 0.097, 0.088], [0, 0.125, -0.02, 0.1, 0.108], [0, 0.18, -0.02, 0.078, 0.09], [0, 0.215, -0.025, 0.02, 0.025]], (t, up) => blend(hair, '#3a271a', Math.abs(Math.sin(up * 9 + t * 5)) * 0.6), { around: 16, steps: 3 }), null],
      ...Array.from({ length: 11 }, (_, i) => { const a = 1.9 + i * 0.27, x = Math.sin(a) * 0.09, z = Math.cos(a) * 0.09 - 0.02; return spike([[x, 0.12, z], [x * 1.25, 0, z * 1.25 - 0.01], [x * 1.2, -0.14 - (i % 3) * 0.03, z * 1.1]], 0.026, hair, '#3a271a', 5); }),
      [loft([[0, 0.108, 0, 0.099, 0.114], [0, 0.135, 0, 0.099, 0.113]], flat(color), { around: 16, steps: 1, ends: false }), null], spike([[0.08, 0.12, -0.05], [0.12, 0.24, -0.09], [0.13, 0.38, -0.16]], 0.022, '#f1ead8', '#5a4634', 5),
    ]));
    const limb = (k) => {
      const hip = group(body, k * 0.09, 0.9, 0), knee = group(hip, 0, -0.42, 0.005);
      hip.add(add([[loft([[0, 0.05, 0, 0.09, 0.1], [k * 0.01, -0.1, 0.008, 0.088, 0.096], [0, -0.28, 0.005, 0.066, 0.07], [0, -0.44, 0, 0.05, 0.054]], flesh, { around: 12, steps: 3 }), null]]));
      knee.add(add([[loft([[0, 0.03, 0, 0.051, 0.055], [0, -0.1, -0.018, 0.056, 0.063], [0, -0.26, -0.008, 0.04, 0.043], [0, -0.41, 0, 0.034, 0.038]], flesh, { around: 12, steps: 3 }), null], [loft([[0, -0.25, -0.004, 0.05, 0.055], [0, -0.36, 0, 0.047, 0.052], [0, -0.41, 0.01, 0.05, 0.062]], (t) => blend(pale, fur, Math.abs(Math.sin(t * 9))), { around: 10, steps: 2 }), null], [loft([[0, -0.425, -0.06, 0.036, 0.03], [0, -0.43, 0.02, 0.045, 0.042], [0, -0.445, 0.12, 0.05, 0.028], [0, -0.45, 0.175, 0.03, 0.014]], flat(fur), { around: 10, steps: 3 }), null]]));
      return { hip, knee };
    };
    const arm = (k) => {
      const shoulder = group(body, k * 0.215, 1.41, 0), elbow = group(shoulder, k * 0.02, -0.29, 0), hand = group(elbow, 0, -0.27, 0);
      shoulder.add(add([[loft([[0, 0.05, 0, 0.045, 0.05], [k * 0.008, 0, 0, 0.066, 0.068], [k * 0.014, -0.12, 0, 0.055, 0.058], [k * 0.02, -0.3, 0, 0.038, 0.041]], flesh, { around: 10, steps: 3 }), null]]));
      elbow.add(add([[loft([[0, 0.02, 0, 0.038, 0.041], [0, -0.07, 0, 0.043, 0.046], [0, -0.24, 0, 0.027, 0.031]], flesh, { around: 10, steps: 3 }), null], [loft([[0, -0.13, 0, 0.044, 0.047], [0, -0.22, 0, 0.036, 0.04]], (t) => blend(color, fur, 0.35 + Math.sin(t * 20) * 0.3), { around: 10, steps: 3 }), null], [ball(0.042, 8), skin, 0, -0.285, 0.008, { sx: 0.75, sy: 1.15 }], [ball(0.024, 6), skin, -k * 0.02, -0.28, 0.035, { sy: 1.4 }]]));
      return { shoulder, elbow, hand };
    };
    const legs = [limb(-1), limb(1)], arms = [arm(-1), arm(1)], holds = bow ? arms[1] : arms[0]; // positive x is the creature's left; the spear is in the right hand
    const weapon = group(holds.hand, 0, 0, 0); let nocked = null, tips = [];
    if (bow) {
      weapon.add(add([[loft([[0, -0.68, -0.13, 0.012, 0.012], [0, -0.6, -0.08, 0.016, 0.018], [0, -0.34, 0.035, 0.019, 0.024], [0, 0, 0.02, 0.021, 0.028], [0, 0.34, 0.035, 0.019, 0.024], [0, 0.6, -0.08, 0.016, 0.018], [0, 0.68, -0.13, 0.012, 0.012]], (t) => blend('#5d3a1d', '#a5753f', Math.abs(Math.sin(t * 11))), { around: 8, steps: 4 }), null], [tube(0.003, 0.003, 1.3, 4), '#e8dfc8', 0, 0, -0.115], [tube(0.028, 0.028, 0.13, 8), color, 0, 0, 0.022]]));
      nocked = add([[tube(0.008, 0.008, 0.85, 5), '#8a6a42', 0, 0.03, 0.05, { rx: Math.PI / 2 }]]); weapon.add(nocked); tips = [0, 1, 2].map((n) => { const m = add([head3(n, 0.44)]); m.position.set(0, 0.03, 0); nocked.add(m); return m; });
      body.add(add([[loft([[0.1, 1.02, -0.17, 0.05, 0.05], [0.02, 1.28, -0.19, 0.06, 0.06], [-0.05, 1.5, -0.19, 0.065, 0.065]], (t) => blend(fur, '#3f2614', Math.abs(Math.sin(t * 12))), { around: 10, steps: 3 }), null], ...[0, 1, 2, 3].flatMap((i) => [[tube(0.007, 0.007, 0.2, 4), '#8a6a42', -0.05 + (i % 2) * 0.05 - 0.02, 1.58, -0.21 + (i > 1 ? 0.04 : 0), { rz: 0.24 }], [cone(0.022, 0.1, 4), i % 2 ? color : '#efe8d4', -0.075 + (i % 2) * 0.05 - 0.02, 1.68, -0.21 + (i > 1 ? 0.04 : 0), { rz: 0.24 }]])]));
    } else { weapon.add(add([[tube(0.014, 0.017, 1.75, 7), '#7a5630', 0, 0, 0.1, { rx: Math.PI / 2 }], [tube(0.024, 0.024, 0.09, 7), '#cbb489', 0, 0, 0.93, { rx: Math.PI / 2 }], [cone(0.03, 0.16, 5), color, 0, -0.05, 0.84, { rz: Math.PI }]])); tips = [0, 1, 2].map((n) => { const m = add([point(n, 0.94, 1 + n * 0.15)]); weapon.add(m); return m; }); }
    return { body, tag: 2.25, move(p, a) {
      tips.forEach((m, n) => { m.visible = n === Math.min(2, p.stage); });
      const s = Math.sin(a.walk), g = a.stride;
      legs.forEach(({ hip, knee }, i) => {
        const w = Math.sin(a.walk + (i ? Math.PI : 0)), lift = Math.max(0, Math.cos(a.walk + (i ? Math.PI : 0)));
        hip.rotation.x = p.grounded ? w * g * 0.75 - g * 0.12 : i ? -0.9 : 0.15; knee.rotation.x = p.grounded ? 0.08 + lift * g * 1.25 : i ? 1.2 : 0.7;
        if (p.brace) { hip.rotation.x = i ? -0.75 : 0.6; knee.rotation.x = i ? 0.8 : 0.35; }
      });
      let [r, l] = [s * g * -0.65, s * g * 0.65], re = -0.45 - g * 0.4, le = re, want = -0.75; // shoulder and elbow angles, and where the weapon points
      if (bow) {
        want = 0.15; l = -0.35 + s * g * 0.2; le = -0.75;
        if (p.drawing) { l = -1.5; le = -0.04; r = -1.25; re = -1.9; want = 0; }
      } else {
        r = -0.35 - s * g * 0.18; re = -1.1; weapon.visible = p.armed;
        if (p.brace) { r = -0.55; re = -0.85; l = -1; le = -0.6; want = -0.32; }
        if (a.act === 'throw') { const k = smooth(0, 0.55, a.k); r = -2.9 + k * 2.2; re = -0.95 + k * 0.75; want = -0.1; weapon.visible = p.armed && a.k > 0.6; }
      }
      if (a.act === 'swing') { const k = Math.sin(a.k * Math.PI); r = -0.6 - k * 0.95; re = -1.5 + k * 1.35; want = 0; }
      arms[0].shoulder.rotation.set(r, 0, -0.1 - (bow && p.drawing ? 0.55 : 0)); arms[0].elbow.rotation.x = re; arms[1].shoulder.rotation.set(l, 0, 0.1); arms[1].elbow.rotation.x = le;
      weapon.rotation.x = want - holds.shoulder.rotation.x - holds.elbow.rotation.x; if (nocked) { nocked.visible = !!p.drawing; nocked.position.z = p.drawing ? -0.2 : 0; }
      body.rotation.x = p.roll ? a.time * 14 % 6.28 : p.held || p.stunned ? 1.1 : p.brace ? 0.12 : g * 0.13;
      body.rotation.y = p.drawing ? -0.5 : 0; head.rotation.y = p.drawing ? 0.5 : -s * g * 0.05;
      body.position.y = p.roll ? 0.2 : p.held ? 0.5 : p.brace ? -0.12 : Math.abs(Math.cos(a.walk)) * 0.05 * g - g * 0.02 + Math.sin(a.time * 1.6) * 0.004;
      if (p.held) { for (const [i, q] of legs.entries()) { q.hip.rotation.x = Math.sin(a.time * 12 + i * 2) * 0.7; q.knee.rotation.x = 0.6; } for (const [i, q] of arms.entries()) q.shoulder.rotation.x = Math.sin(a.time * 11 + i * 3) - 1; }
    } };
  },

  rex(color, add) {
    const back = '#3d3a20', side = '#6b6236', belly = '#b9a878', body = new THREE.Group();
    // darker above, pale below, with the player's colour in broken stripes
    const hide = (freq, shift = 0, strength = 0.85) => (t, up) => { const c = up > 0 ? blend(side, back, up * 0.95) : blend(side, belly, -up * 1.15), w = Math.sin(t * freq + shift + Math.sin(up * 5) * 0.45); return c.lerp(other.set(color), smooth(0.35, 0.75, w) * smooth(-0.35, 0.25, up) * strength); };
    const plainHide = (t, up) => (up > 0 ? blend(side, back, up * 0.8) : blend(side, belly, -up * 0.6));
    body.add(add([
      [loft([[0, 2.18, -1.45, 0.46, 0.6], [0, 2.17, -0.85, 0.66, 0.84], [0, 2.14, -0.2, 0.76, 0.96], [0, 2.17, 0.45, 0.74, 0.93], [0, 2.34, 0.98, 0.61, 0.76], [0, 2.7, 1.32, 0.47, 0.58], [0, 3.05, 1.58, 0.41, 0.49], [0, 3.24, 1.85, 0.36, 0.42]], hide(26), { around: 26, steps: 6, trim: (p, t, up) => { if (t < 0.55 && up > 0.86) p.y += 0.035; } }), null],
      ...Array.from({ length: 13 }, (_, i) => { const t = i / 12, z = 1.5 - t * 2.9, y = 3.42 - smooth(0, 0.42, t) * 0.38 - smooth(0.4, 1, t) * 0.2; return [cone(0.055, 0.17, 5), back, 0, y, z, { rx: -0.5, sx: 0.6 }]; }),
    ]));
    const head = group(body, 0, 3.22, 1.66);
    head.add(add([
      [loft([[0, 0.02, -0.25, 0.32, 0.38], [0, 0.12, 0.1, 0.42, 0.44], [0, 0.16, 0.42, 0.42, 0.42], [0, 0.13, 0.75, 0.31, 0.35], [0, 0.09, 1.1, 0.27, 0.29], [0, 0.04, 1.38, 0.23, 0.24], [0, -0.02, 1.53, 0.1, 0.12]], (t, up) => hide(17, 1.4, 0.7)(t, up), { around: 22, steps: 5, trim: (p) => { if (p.z > 0.12) p.y = Math.max(p.y, -0.13 - 0.05 * Math.sin((p.z - 0.2) * 4)); } }), null],
      // brows, nostrils, the skin round the eyes
      ...[-1, 1].flatMap((k) => [[loft([[k * 0.3, 0.46, 0.18, 0.07, 0.07], [k * 0.34, 0.52, 0.42, 0.1, 0.09], [k * 0.27, 0.46, 0.68, 0.06, 0.05]], (t) => blend(color, back, 0.35), { around: 8, steps: 3 }), null], [ball(0.1, 10), '#2b2716', k * 0.365, 0.36, 0.45, { sx: 0.6 }], [ball(0.035, 6), DARK, k * 0.115, 0.12, 1.5]]),
      ...eyes(0.4, 0.36, 0.46, 0.068, '#d98a12'),
      ...[-1, 1].flatMap((k) => Array.from({ length: 10 }, (_, i) => { const t = i / 9, z = 0.42 + t * 1.02, x = 0.335 - t * 0.1 - (t > 0.9 ? 0.05 : 0), l = 0.13 + 0.09 * Math.sin(t * 6 + 0.8) ** 2; return spike([[k * x, -0.1, z], [k * x * 1.01, -0.12 - l * 0.6, z - 0.005], [k * x * 0.96, -0.12 - l, z - 0.035]], 0.032, TOOTH, '#cdb98a', 5); })),
      [loft([[0, -0.1, 0.1, 0.27, 0.04], [0, -0.1, 0.8, 0.24, 0.04], [0, -0.08, 1.35, 0.17, 0.03]], flat('#5a2325'), { around: 8, steps: 2 }), null],
    ]));
    const jaw = group(head, 0, -0.12, 0.12);
    jaw.add(add([
      [loft([[0, -0.02, -0.18, 0.31, 0.2], [0, -0.09, 0.2, 0.32, 0.19], [0, -0.09, 0.62, 0.25, 0.15], [0, -0.06, 1, 0.22, 0.13], [0, -0.04, 1.22, 0.13, 0.08]], (t, up) => blend(up > 0.5 ? '#6b2a2c' : side, up > 0.5 ? '#6b2a2c' : belly, -up), { around: 18, steps: 4, trim: (p) => { if (p.z > 0.05) p.y = Math.min(p.y, 0); } }), null],
      [loft([[0, 0.02, 0.15, 0.13, 0.05], [0, 0.03, 0.6, 0.12, 0.05], [0, 0.03, 0.95, 0.06, 0.03]], flat('#a04a50'), { around: 10, steps: 3 }), null],
      ...[-1, 1].flatMap((k) => Array.from({ length: 8 }, (_, i) => { const t = i / 7, z = 0.32 + t * 0.85; return spike([[k * (0.27 - t * 0.12), -0.02, z], [k * (0.265 - t * 0.12), 0.09, z], [k * (0.25 - t * 0.12), 0.15, z - 0.03]], 0.026, TOOTH, '#cdb98a', 5); })),
    ]));
    // the tail is in three pieces so it can swing
    const tails = []; let parent = group(body, 0, 2.18, -1.2);
    const T = [[[0, 0, 0.35, 0.56, 0.72], [0, -0.01, -0.25, 0.46, 0.6], [0, -0.04, -0.75, 0.35, 0.45], [0, -0.05, -1.25, 0.26, 0.33]], [[0, 0, 0.2, 0.28, 0.36], [0, 0, -0.35, 0.21, 0.27], [0, 0.02, -0.95, 0.135, 0.17]], [[0, 0, 0.15, 0.15, 0.19], [0, 0.03, -0.45, 0.09, 0.11], [0, 0.1, -1.1, 0.03, 0.035], [0, 0.13, -1.35, 0.008, 0.008]]];
    T.forEach((rings, i) => { parent.add(add([[loft(rings, hide(i ? 9 : 11, i * 2 + 2), { around: 18, steps: 5 }), null]])); tails.push(parent); if (i < 2) parent = group(parent, 0, i ? 0.02 : -0.045, i ? -0.85 : -1.1); });
    const legs = [-1, 1].map((k) => {
      const hip = group(body, k * 0.52, 2.08, -0.25), knee = group(hip, k * 0.06, -0.98, 0.38), ankle = group(knee, 0, -0.6, -0.55);
      hip.add(add([[loft([[-k * 0.12, 0.42, -0.05, 0.2, 0.34], [k * 0.03, 0.1, 0, 0.33, 0.56], [k * 0.07, -0.4, 0.13, 0.31, 0.47], [k * 0.06, -0.8, 0.31, 0.21, 0.28], [k * 0.06, -1.04, 0.39, 0.15, 0.19]], hide(12, 4, 0.6), { around: 18, steps: 5 }), null]]));
      knee.add(add([[loft([[0, 0.1, 0.03, 0.155, 0.19], [0, -0.13, -0.1, 0.17, 0.24], [0, -0.42, -0.4, 0.115, 0.14], [0, -0.63, -0.57, 0.1, 0.11]], plainHide, { around: 14, steps: 4 }), null]]));
      ankle.add(add([
        [loft([[0, 0.06, -0.02, 0.1, 0.11], [0, -0.2, 0.12, 0.09, 0.1], [0, -0.42, 0.24, 0.12, 0.1], [0, -0.47, 0.34, 0.1, 0.06]], plainHide, { around: 12, steps: 3 }), null],
        ...[-1, 0, 1].flatMap((n) => [[loft([[n * 0.05, -0.4, 0.22, 0.07, 0.07], [n * 0.15, -0.44, 0.48 - Math.abs(n) * 0.05, 0.07, 0.06], [n * 0.2, -0.47, 0.72 - Math.abs(n) * 0.1, 0.05, 0.042]], plainHide, { around: 10, steps: 3 }), null], spike([[n * 0.2, -0.45, 0.68 - Math.abs(n) * 0.1], [n * 0.215, -0.44, 0.8 - Math.abs(n) * 0.1], [n * 0.225, -0.5, 0.9 - Math.abs(n) * 0.1]], 0.04, CLAW, DARK, 6)]),
        spike([[0, -0.32, 0.1], [0, -0.42, 0.02], [0, -0.48, -0.02]], 0.04, CLAW, DARK, 6),
      ]));
      return { hip, knee, ankle };
    });
    const hands = [-1, 1].map((k) => { const s = group(body, k * 0.46, 2.12, 1.12); s.add(add([[loft([[0, 0.08, 0, 0.09, 0.1], [k * 0.05, -0.1, 0.05, 0.075, 0.085], [k * 0.05, -0.26, 0.16, 0.05, 0.055], [k * 0.02, -0.28, 0.36, 0.04, 0.04]], plainHide, { around: 10, steps: 3 }), null], ...[-1, 1].map((n) => spike([[k * 0.02 + n * 0.022, -0.28, 0.35], [k * 0.02 + n * 0.035, -0.32, 0.43], [k * 0.02 + n * 0.035, -0.39, 0.46]], 0.02, CLAW, DARK, 5))])); return s; });
    return { body, tag: 4.6, move(p, a) {
      const g = a.stride, w = a.walk;
      legs.forEach(({ hip, knee, ankle }, i) => { const q = w + (i ? Math.PI : 0), s = Math.sin(q) * g, lift = Math.max(0, Math.cos(q)) * g; hip.rotation.x = s * 0.5 - lift * 0.18; knee.rotation.x = lift * 0.55 - s * 0.1; ankle.rotation.x = -s * 0.38 - lift * 0.5; });
      tails.forEach((t, i) => { t.rotation.y = Math.sin(w * 0.5 + a.time * 0.9 - i * 0.8) * (0.09 + i * 0.05); t.rotation.x = Math.sin(a.time * 0.7 - i) * 0.02 + 0.02; });
      let open = 0.07 + Math.sin(a.time * 1.3) * 0.03, dip = 0.05 + Math.sin(w * 2) * 0.03 * g;
      if (a.act === 'swing') { open = Math.sin(Math.min(1, a.k * 1.8) * Math.PI) * 0.85; dip = Math.sin(a.k * Math.PI) * 0.55; }
      if (a.act === 'roar') { open = 0.72; dip = -0.4 + Math.sin(a.time * 45) * 0.02; }
      jaw.rotation.x = open; head.rotation.set(dip, -Math.sin(w * 0.5) * 0.06, 0); const lean = Math.max(0, dip - 0.1); head.position.z = 1.66 + lean * 0.5; head.position.y = 3.22 - lean * 0.45;
      body.position.y = -0.04 + Math.abs(Math.cos(w)) * 0.09 * g + Math.sin(a.time * 1.1) * 0.012; body.rotation.z = Math.sin(w) * 0.035 * g; body.rotation.x = p.stunned ? 0.25 : a.act === 'swing' ? Math.sin(a.k * Math.PI) * 0.2 : a.act === 'roar' ? -0.06 : 0;
      for (const h of hands) h.rotation.x = -0.15 + Math.sin(w) * 0.1 * g;
    } };
  },

  trike(color, add) {
    const back = '#4a443a', side = '#7b705c', belly = '#b8a98a', body = new THREE.Group();
    const hide = (t, up) => { const c = up > 0 ? blend(side, back, up * 0.9) : blend(side, belly, -up), spot = Math.sin(t * 31 + up * 4) * Math.sin(t * 13 - up * 9); return c.lerp(other.set(color), smooth(0.3, 0.6, spot) * smooth(-0.2, 0.4, up) * 0.6); }, plainHide = (t, up) => blend(side, up > 0 ? back : belly, Math.abs(up) * 0.45 + t * 0.15);
    body.add(add([
      [loft([[0, 0.8, -3.05, 0.03, 0.03], [0, 0.95, -2.5, 0.13, 0.15], [0, 1.2, -1.9, 0.33, 0.38], [0, 1.42, -1.25, 0.68, 0.7], [0, 1.53, -0.5, 0.92, 0.85], [0, 1.5, 0.2, 0.95, 0.86], [0, 1.46, 0.78, 0.77, 0.74], [0, 1.5, 1.2, 0.55, 0.56], [0, 1.52, 1.5, 0.42, 0.45]], hide, { around: 26, steps: 6 }), null],
      ...Array.from({ length: 9 }, (_, i) => [cone(0.07, 0.17, 6), back, 0, [1.97, 2.16, 2.31, 2.38, 2.38, 2.34, 2.2, 1.95, 1.62][i], 0.75 - i * 0.31, { rx: -0.4 }]),
    ]));
    const head = group(body, 0, 1.55, 1.28);
    const frill = (inner) => { // a curved shield with knobs along its rim
      const pos = [], uv = [], col = [], index = [], n = 40, m = 9;
      for (let i = 0; i <= m; i++) for (let k = 0; k <= n; k++) {
        const t = i / m, a = (k / n - 0.5) * 4.3, edge = 1.28 + 0.045 * Math.cos(a * 11) - 0.12 * Math.abs(a) / 2.1, r = 0.3 + (edge - 0.3) * t, x = Math.sin(a) * r * 0.98, up = Math.cos(a) * r, z = -0.1 - t * 0.42 - Math.abs(Math.sin(a)) * t * 0.16 - inner * 0.07 * (1 - t * 0.6);
        pos.push(x, 0.2 + up * 0.94, z); uv.push(a * 0.6, r); const eye = Math.hypot(Math.abs(a) - 0.75, (t - 0.62) * 2.2);
        const c = inner ? blend(side, back, t) : blend(blend(side, back, 0.25), color, smooth(0.3, 0.5, t) * (0.72 + 0.25 * Math.sin(a * 11))); if (!inner) { c.lerp(other.set('#1e1713'), smooth(0.38, 0.3, eye) * 0.85); c.lerp(other.set('#e8d9a8'), smooth(0.2, 0.13, eye)); c.lerp(other.set(HORN), smooth(0.94, 1, t) * 0.7); } col.push(c.r, c.g, c.b);
        if (i < m && k < n) { const q = i * (n + 1) + k, o = q + n + 1; index.push(...(inner ? [q, o, q + 1, q + 1, o, o + 1] : [q, q + 1, o, q + 1, o + 1, o])); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals(); return g;
    };
    head.add(add([
      [loft([[0, 0.02, -0.3, 0.42, 0.44], [0, 0.03, 0.1, 0.48, 0.46], [0, -0.02, 0.5, 0.42, 0.41], [0, -0.12, 0.85, 0.3, 0.33], [0, -0.22, 1.13, 0.2, 0.27], [0, -0.3, 1.32, 0.12, 0.2]], (t, up) => blend(side, up > 0 ? back : belly, Math.abs(up) * 0.7), { around: 20, steps: 5 }), null],
      [loft([[0, -0.2, 1.1, 0.19, 0.25], [0, -0.27, 1.34, 0.13, 0.21], [0, -0.42, 1.52, 0.05, 0.12], [0, -0.56, 1.57, 0.01, 0.02]], (t) => blend('#6d5f48', '#2f281f', t), { around: 14, steps: 4 }), null],
      [frill(0), null], [frill(1), null], ...Array.from({ length: 13 }, (_, i) => { const a = (i / 12 - 0.5) * 3.9, r = 1.3 - 0.12 * Math.abs(a) / 2.1; return [cone(0.075, 0.2, 6), HORN, Math.sin(a) * r * 0.99, 0.2 + Math.cos(a) * r * 0.95, -0.54 - Math.abs(Math.sin(a)) * 0.16, { rz: -a, sz: 0.6 }]; }),
      ...[-1, 1].map((k) => spike([[k * 0.24, 0.34, 0.4], [k * 0.31, 0.62, 0.68], [k * 0.36, 0.82, 1.06], [k * 0.36, 0.93, 1.5]], 0.125, HORN, '#6b5a40', 10)), spike([[0, 0.16, 0.98], [0, 0.36, 1.08], [0, 0.52, 1.2]], 0.1, HORN, '#6b5a40', 9),
      ...[-1, 1].flatMap((k) => [[loft([[k * 0.38, 0.27, 0.3, 0.06, 0.06], [k * 0.43, 0.3, 0.45, 0.075, 0.06], [k * 0.36, 0.24, 0.62, 0.04, 0.04]], flat(back), { around: 8, steps: 3 }), null], [ball(0.04, 6), DARK, k * 0.2, -0.12, 1.08], spike([[k * 0.4, -0.18, 0.12], [k * 0.52, -0.26, 0.06], [k * 0.6, -0.36, -0.02]], 0.085, HORN, '#8a7a5a', 7)]),
      ...eyes(0.425, 0.18, 0.46, 0.056, '#9a6a1c'),
    ]));
    const legs = [[-1, 0.72, 1], [1, 0.72, 1], [-1, -1.0, 0], [1, -1.0, 0]].map(([k, z, front]) => {
      const hip = group(body, k * 0.58, 1.3, z), knee = group(hip, k * 0.04, -0.62, front ? -0.08 : 0.12);
      hip.add(add([[loft([[-k * 0.08, 0.35, 0, 0.2, 0.28], [k * 0.02, 0.02, 0, 0.27, front ? 0.32 : 0.42], [k * 0.05, -0.35, front ? -0.04 : 0.07, 0.23, 0.28], [k * 0.04, -0.66, front ? -0.08 : 0.12, 0.185, 0.2]], hide, { around: 16, steps: 4 }), null]]));
      knee.add(add([[loft([[0, 0.06, 0, 0.185, 0.2], [0, -0.22, front ? 0.03 : -0.05, 0.165, 0.175], [0, -0.48, front ? 0.05 : -0.06, 0.18, 0.19], [0, -0.66, front ? 0.07 : -0.04, 0.225, 0.24], [0, -0.69, front ? 0.07 : -0.04, 0.2, 0.22]], plainHide, { around: 16, steps: 4 }), null], ...[-1, 0, 1].map((n) => [ball(0.075, 8), HORN, n * 0.12, -0.62, (front ? 0.27 : 0.16) - Math.abs(n) * 0.035, { sy: 0.8 }])]));
      return { hip, knee };
    });
    return { body, tag: 3.3, move(p, a) {
      const g = a.stride, w = a.walk * 1.2;
      legs.forEach(({ hip, knee }, i) => { const q = w + (i === 1 || i === 2 ? Math.PI : 0) + (i > 1 ? 0.5 : 0), s = Math.sin(q) * g, lift = Math.max(0, Math.cos(q)) * g; hip.rotation.x = s * 0.48 - lift * 0.1; knee.rotation.x = lift * (i < 2 ? 0.55 : 0.65); });
      head.rotation.x = p.charge ? 0.42 : a.act === 'swing' ? 0.25 - Math.sin(a.k * Math.PI) * 0.75 : Math.sin(a.time * 1.2) * 0.035 + 0.05; head.rotation.y = p.charge ? 0 : Math.sin(a.time * 0.6) * 0.07;
      head.position.z = 1.28 + (a.act === 'swing' ? Math.sin(a.k * Math.PI) * 0.4 : 0);
      body.position.y = Math.abs(Math.cos(w)) * 0.05 * g + Math.sin(a.time * 1.3) * 0.008; body.rotation.x = p.charge ? 0.05 : p.stunned ? 0.2 : Math.sin(w * 2) * 0.012 * g; body.rotation.z = p.stunned ? Math.sin(a.time * 9) * 0.1 : Math.sin(w) * 0.02 * g;
    } };
  },

  ptero(color, add) {
    const back = '#4a3428', side = '#7d5840', belly = '#c9a985', body = new THREE.Group(), hide = (t, up) => (up > 0 ? blend(side, back, up) : blend(side, belly, -up));
    body.add(add([[loft([[0, 0.7, -0.78, 0.03, 0.02], [0, 0.72, -0.55, 0.1, 0.09], [0, 0.76, -0.2, 0.19, 0.19], [0, 0.82, 0.12, 0.22, 0.23], [0, 0.9, 0.36, 0.15, 0.16], [0, 1, 0.55, 0.095, 0.1], [0, 1.09, 0.7, 0.085, 0.09]], hide, { around: 16, steps: 5 }), null]]));
    const head = group(body, 0, 1.1, 0.7);
    head.add(add([
      [loft([[0, 0, -0.12, 0.075, 0.08], [0, 0.03, 0.04, 0.105, 0.115], [0, 0.015, 0.2, 0.085, 0.09], [0, 0, 0.4, 0.05, 0.045]], hide, { around: 14, steps: 4 }), null],
      [loft([[0, 0.02, 0.18, 0.068, 0.055], [0, 0.005, 0.5, 0.042, 0.036], [0, -0.03, 0.98, 0.006, 0.006]], (t) => blend('#c98f3a', '#3a2a1c', t), { around: 10, steps: 4 }), null], [loft([[0, -0.045, 0.14, 0.06, 0.03], [0, -0.045, 0.45, 0.036, 0.018], [0, -0.05, 0.88, 0.005, 0.005]], (t) => blend('#a8742e', '#33251a', t), { around: 10, steps: 4 }), null],
      [loft([[0, 0.09, 0.16, 0.022, 0.03], [0, 0.19, -0.05, 0.028, 0.09], [0, 0.31, -0.38, 0.02, 0.075], [0, 0.4, -0.72, 0.006, 0.012]], (t) => blend(color, '#241812', t * 0.45), { around: 10, steps: 5 }), null],
      ...eyes(0.088, 0.055, 0.1, 0.026, '#e0a21e'),
    ]));
    // wings: skin stretched behind an arm bone, sagging a little between the ribs
    const sail = (k, span, lead, trail, tint) => { const pos = [], uv = [], col = [], index = [], n = 14, m = 7; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const t = i / n, u = j / m, f = lead(t), b = trail(t), z = f + (b - f) * u; pos.push(k * span * t, Math.sin(u * Math.PI) * 0.07 * (1 - t * 0.6) - 0.012 * Math.cos(t * 25) * u, z); uv.push(t * span, z); const c = tint(t, u); col.push(c.r, c.g, c.b); if (i < n && j < m) { const q = i * (m + 1) + j, o = q + m + 1; index.push(...(k > 0 ? [q, q + 1, o, q + 1, o + 1, o] : [q, o, q + 1, q + 1, o, o + 1])); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals(); return g; };
    const membrane = (from) => (t, u) => { const s = from + t; return blend(blend('#8f5f45', '#5b3a2b', u * 0.7), color, smooth(0.35, 0.75, s * 0.55 + u * 0.3 + Math.sin(s * 9) * 0.06) * 0.85).lerp(other.set('#2c1c14'), (Math.sin(s * 21) > 0.93 ? 0.35 : 0) + smooth(0.88, 1, u) * 0.4); };
    const wing = (k) => {
      const inner = group(body, k * 0.16, 0.9, 0.12), outer = group(inner, k * 1.05, 0, 0.3), bone = (rings) => loft(rings, (t) => blend(side, back, t), { around: 8, steps: 4, across: [0, 0, 1] });
      inner.add(add([[sail(k, 1.05, (t) => 0.08 + 0.24 * t, (t) => -0.72 + 0.16 * t + 0.07 * Math.sin(t * Math.PI), membrane(0)), null], [bone([[0, 0, 0.06, 0.07, 0.06], [k * 0.45, 0.02, 0.16, 0.05, 0.045], [k * 1.05, 0, 0.3, 0.045, 0.04]]), null], ...[0, 1, 2].map((n) => spike([[k * 1.03, 0, 0.3], [k * (1.02 + n * 0.03), -0.01, 0.4], [k * (1.02 + n * 0.045), -0.06, 0.45]], 0.016, CLAW, DARK, 5))]));
      outer.add(add([[sail(k, 1.5, (t) => 0.02 - 0.5 * t * t - 0.1 * t, (t) => -0.86 + 0.24 * t + 0.1 * Math.sin(t * Math.PI), membrane(1)), null], [bone([[0, 0, 0, 0.045, 0.04], [k * 0.7, 0.01, -0.3, 0.026, 0.024], [k * 1.5, 0, -0.6, 0.007, 0.007]]), null]]));
      return [inner, outer, k];
    }, wings = [wing(-1), wing(1)];
    const legs = [-1, 1].map((k) => { const l = group(body, k * 0.11, 0.68, -0.28); l.add(add([[loft([[0, 0.05, 0, 0.06, 0.075], [k * 0.03, -0.18, 0.06, 0.04, 0.045], [k * 0.03, -0.38, -0.02, 0.024, 0.027], [k * 0.03, -0.62, 0.02, 0.022, 0.026]], hide, { around: 10, steps: 3 }), null], ...[-1, 0, 1].map((n) => spike([[k * 0.03, -0.62, 0.02], [k * 0.03 + n * 0.05, -0.65, 0.12], [k * 0.03 + n * 0.07, -0.67, 0.2]], 0.02, back, DARK, 5))])); return l; });
    const rock = add([[ball(0.42, 7), '#8a8074', 0, 0, 0, { sx: 1.1, sy: 0.85 }], [ball(0.3, 6), '#746b60', 0.2, 0.08, 0.12]]); rock.position.set(0, 0.02, -0.55); body.add(rock);
    return { body, tag: 1.9, move(p, a) {
      rock.visible = !!p.rock;
      const s = Math.sin(a.walk * 1.4) * a.stride * 0.7;
      legs.forEach((l, i) => { l.rotation.x = p.grounded ? s * (i ? 1 : -1) : 1.15; });
      const beat = p.vy > 0.5 ? Math.sin(a.time * 13) * 0.7 : Math.sin(a.time * 1.7) * 0.05 + 0.08;
      for (const [inner, outer, k] of wings) {
        const up = p.grounded ? 0.35 : p.dive ? -0.1 : beat, out = p.grounded ? 0.5 : p.dive ? 0.1 : (p.vy > 0.5 ? Math.sin(a.time * 13 - 0.9) * 0.5 : -0.12), back1 = p.grounded ? 0.55 : p.dive ? 0.75 : 0, back2 = p.grounded ? 1.75 : p.dive ? 0.7 : 0;
        inner.rotation.z += (k * up - inner.rotation.z) * 0.4; outer.rotation.z += (k * out - outer.rotation.z) * 0.4; inner.rotation.y += (k * back1 - inner.rotation.y) * 0.3; outer.rotation.y += (k * back2 - outer.rotation.y) * 0.3;
      }
      head.rotation.x = a.act === 'swing' ? Math.sin(a.k * Math.PI) * 0.9 : p.grounded ? 0.12 + Math.sin(a.time * 1.4) * 0.05 : -0.05;
      const want = p.grounded ? 0 : p.dive ? 0.8 : Math.max(-0.4, Math.min(0.35, -p.vy * 0.06));
      body.rotation.x += (want - body.rotation.x) * 0.2; body.rotation.z += ((p.grounded ? 0 : -(p.turning || 0) * 0.35) - body.rotation.z) * 0.12;
      if (p.stunned) body.rotation.z = Math.sin(a.time * 10) * 0.2;
    } };
  },
};

const ACT = { swing: 0.4, throw: 0.4, roar: 1.5, peck: 0.4 }, STRIDE = { spear: 1.9, bow: 1.9, rex: 0.8, trike: 1.1, ptero: 1.8 };
const built = new Map(); // shapes are kept, since the same creatures keep coming back
export function createCreature(kind, name, color, mine) {
  const bright = color; color = `#${new THREE.Color(color).lerp(new THREE.Color('#4a4032'), 0.3).getHexString()}`; // paint and dye, not neon
  const mat = skinOf(kind); let part = 0;
  const add = (parts) => { const key = `${kind}${color}${part++}`; if (!built.has(key)) built.set(key, merged(parts)); const m = new THREE.Mesh(built.get(key), mat); m.castShadow = m.receiveShadow = true; return m; };
  const it = kind === 'spear' || kind === 'bow' ? BUILD.hunter(color, add, kind === 'bow') : BUILD[kind](color, add), root = new THREE.Group(), turn = new THREE.Group();
  root.add(turn); turn.add(it.body);
  const tag = mine ? null : nameTag(name, bright);
  if (tag) root.add(tag);
  // a health bar for the others
  const bar = mine ? null : new THREE.Sprite(new THREE.SpriteMaterial({ color: '#3ddc84', depthWrite: false, toneMapped: false, fog: false }));
  if (bar) { bar.center.set(0.5, 0.5); root.add(bar); }
  let walk = Math.random() * 6, act = null, actAt = 0, size = 1, flash = 0, lastYaw = null;
  return {
    root, kind, name, top: () => (tag ? it.tag * size + 0.85 : it.tag * size),
    act(what) { if (what === 'peck' || what === 'chomp') what = 'swing'; if (ACT[what]) { act = what; actAt = performance.now() / 1000; } },
    hurt() { flash = 1; },
    update(p, dt) { // p: a pose from ui.js
      const time = performance.now() / 1000, want = 1 + 0.12 * p.stage;
      size += (want - size) * Math.min(1, dt * 5);
      root.position.set(p.x, p.y, p.z); turn.rotation.y = p.yaw; turn.scale.setScalar(size);
      if (lastYaw != null && dt > 0) { const d = Math.atan2(Math.sin(p.yaw - lastYaw), Math.cos(p.yaw - lastYaw)) / dt; p.turning = Math.max(-2, Math.min(2, d)); }
      lastYaw = p.yaw;
      walk += p.speed * dt * STRIDE[kind] / size;
      let k = act ? (time - actAt) / ACT[act] : 1; if (k >= 1) { act = null; k = 0; }
      it.move(p, { walk, stride: Math.min(1, p.speed / 4), time: calm ? 0 : time, act, k });
      flash = Math.max(0, flash - dt * 4);
      mat.emissive.setRGB(flash * 0.7, flash * 0.06, flash * 0.04);
      mat.color.set(p.slow ? '#9fb4ff' : '#ffffff'); mat.transparent = !!p.safe; mat.opacity = p.safe ? 0.55 + (calm ? 0 : Math.sin(time * 9) * 0.15) : 1;
      if (tag) tag.visible = bar.visible = !p.covered; // no names in the tall grass
      if (tag) tag.position.y = it.tag * size + 0.35;
      if (bar) { bar.position.y = it.tag * size - 0.1; bar.scale.set(1.6 * Math.max(0.02, p.hp) * tag.near, 0.13 * tag.near, 1); bar.material.color.set(p.hp > 0.5 ? '#3ddc84' : p.hp > 0.25 ? '#ffd02e' : '#ff4d5e'); }
    },
    free() { mat.dispose(); if (tag) { tag.material.map.dispose(); tag.material.dispose(); } if (bar) bar.material.dispose(); },
  };
}

// ---------- Mammoths ----------
let herdSkin = null; const herdShapes = [];
export function createMammoth() {
  if (!herdSkin) { herdSkin = skinOf('ptero'); herdSkin.roughness = 0.95; herdSkin.normalScale.setScalar(1.2); }
  let part = 0; const add = (parts) => { const i = part++; const m = new THREE.Mesh(herdShapes[i] ||= merged(parts()), herdSkin); m.castShadow = true; return m; };
  const wool = (t, up) => blend('#8f6038', up > 0 ? '#5c3a22' : '#6a4427', Math.abs(up) * 0.7).lerp(other.set('#c48f58'), 0.5 * Math.max(0, Math.sin(t * 60 + up * 17) * Math.sin(up * 31 + t * 9)));
  const shaggy = (long) => (p, t, up) => { if (up < -0.25) p.y -= long * (-up - 0.25) * (0.45 + 0.55 * Math.abs(Math.sin(p.z * 9 + p.x * 14))); };
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  body.add(add(() => [
    [loft([[0, 1.55, -2, 0.2, 0.3], [0, 1.85, -1.7, 0.72, 0.8], [0, 2.02, -0.9, 0.98, 0.95], [0, 2.15, 0, 1.04, 1.02], [0, 2.45, 0.75, 0.92, 1.05], [0, 2.5, 1.3, 0.62, 0.8]], wool, { around: 40, steps: 7, trim: shaggy(1.1) }), null],
    [loft([[0, 2, -1.95, 0.06, 0.06], [0, 1.5, -2.2, 0.045, 0.045], [0, 1.1, -2.15, 0.09, 0.09], [0, 0.85, -2.1, 0.01, 0.01]], wool, { around: 8 }), null],
  ]));
  const head = group(body, 0, 2.7, 1.4), trunk = group(head, 0, -0.45, 0.72);
  head.add(add(() => [
    [loft([[0, 0.05, -0.45, 0.5, 0.6], [0, 0.22, -0.05, 0.6, 0.72], [0, 0.22, 0.35, 0.5, 0.62], [0, -0.05, 0.62, 0.34, 0.42], [0, -0.3, 0.8, 0.2, 0.24]], wool, { around: 24, trim: shaggy(0.35) }), null],
    [loft([[0, 0.55, -0.4, 0.24, 0.2], [0, 0.88, -0.1, 0.34, 0.24], [0, 0.8, 0.28, 0.2, 0.18]], (t) => blend('#2c1a10', '#5a3820', Math.abs(Math.sin(t * 14))), { around: 14 }), null],
    ...[-1, 1].flatMap((k) => [[loft([[k * 0.5, 0.3, -0.1, 0.05, 0.16], [k * 0.75, 0.15, -0.2, 0.05, 0.26], [k * 0.8, -0.12, -0.2, 0.03, 0.1]], wool, { around: 10 }), null],
      spike([[k * 0.24, -0.35, 0.6], [k * 0.42, -0.95, 1], [k * 0.62, -1.3, 1.65], [k * 0.6, -1.1, 2.3], [k * 0.32, -0.62, 2.55]], 0.14, '#efe4c4', '#d8c08a', 12)]),
    ...eyes(0.4, 0.12, 0.42, 0.05, '#7a4a1c'),
  ]));
  trunk.add(add(() => [[loft([[0, 0.2, 0, 0.24, 0.26], [0, -0.3, 0.14, 0.18, 0.19], [0, -0.9, 0.12, 0.13, 0.13], [0, -1.45, 0.08, 0.095, 0.095], [0, -1.75, 0.24, 0.075, 0.075], [0, -1.78, 0.46, 0.06, 0.06]], (t, up) => blend('#5a3c28', '#33211a', 0.5 + 0.5 * Math.sin(t * 90)), { around: 14 }), null]]));
  const legs = [[-1, 0.75], [1, 0.75], [-1, -1.15], [1, -1.15]].map(([k, z], i) => {
    const hip = group(body, k * 0.55, 1.65, z), knee = group(hip, 0, -0.75, 0);
    part = 3; hip.add(add(() => [[loft([[0, 0.3, 0, 0.36, 0.44], [0, -0.2, 0, 0.34, 0.38], [0, -0.82, 0, 0.27, 0.29]], wool, { around: 14, across: [1, 0, 0] }), null]]));
    part = 4; knee.add(add(() => [[loft([[0, 0.1, 0, 0.27, 0.29], [0, -0.4, 0, 0.24, 0.26], [0, -0.72, 0.02, 0.3, 0.32], [0, -0.9, 0.04, 0.29, 0.31]], wool, { around: 14 }), null], ...[-1, 0, 1].map((n) => [ball(0.08, 7), HORN, n * 0.14, -0.82, 0.3 - Math.abs(n) * 0.05, { sy: 0.7 }])]));
    return { hip, knee, i };
  });
  const bar = new THREE.Sprite(new THREE.SpriteMaterial({ color: '#3ddc84', depthWrite: false, toneMapped: false, fog: false })); bar.position.y = 4.3; bar.visible = false; root.add(bar);
  let walk = Math.random() * 6;
  return { root, body, update(speed, hp, dt) {
    walk += speed * dt * 0.95; const g = calm ? 0.4 : Math.min(1, speed / 6);
    for (const { hip, knee, i } of legs) { const q = walk + [0, Math.PI, 2.6, 5.7][i], lift = Math.max(0, Math.cos(q)); hip.rotation.x = Math.sin(q) * 0.6 * g; knee.rotation.x = lift * 0.75 * g; }
    body.position.y = Math.abs(Math.sin(walk)) * 0.14 * g; body.rotation.x = Math.sin(walk * 2) * 0.035 * g; head.rotation.x = 0.12 + Math.sin(walk * 2 + 1) * 0.08 * g; trunk.rotation.x = -0.35 * g + Math.sin(walk + 1) * 0.22 * g; trunk.rotation.z = Math.sin(walk * 0.7) * 0.15;
    bar.visible = hp < 1; bar.scale.set(2.4 * Math.max(0.02, hp), 0.18, 1); bar.material.color.set(hp > 0.5 ? '#3ddc84' : hp > 0.25 ? '#ffd02e' : '#ff4d5e');
  } };
}

// ---------- The small animals, the crocodile and what lies about ----------
const crocHide = (t, up) => (up > 0 ? blend('#4c4f30', '#272a1a', up * 0.9 + Math.sin(t * 45) * 0.2) : blend('#5d5c3a', '#a9a27c', -up * 1.2));
export const shared = {
  dodo: () => merged([
    [loft([[0, 0.55, -0.46, 0.05, 0.05], [0, 0.5, -0.32, 0.17, 0.17], [0, 0.44, -0.04, 0.26, 0.24], [0, 0.48, 0.2, 0.2, 0.2], [0, 0.64, 0.31, 0.1, 0.11], [0, 0.78, 0.33, 0.085, 0.09]], (t, up) => blend('#7d766c', up > 0 ? '#4e4842' : '#b5aa99', Math.abs(up) * (0.6 + 0.3 * Math.sin(t * 40))), { around: 14 }), null],
    [loft([[0, 0.8, 0.24, 0.07, 0.07], [0, 0.85, 0.35, 0.095, 0.095], [0, 0.82, 0.47, 0.06, 0.06]], flat('#8d8579'), { around: 12 }), null], [loft([[0, 0.83, 0.43, 0.05, 0.055], [0, 0.82, 0.57, 0.045, 0.055], [0, 0.77, 0.68, 0.035, 0.05], [0, 0.7, 0.71, 0.008, 0.01]], (t) => blend('#b89a5a', '#4a3a26', t), { around: 10 }), null],
    ...[-1, 1].flatMap((k) => [[loft([[k * 0.22, 0.5, 0.12, 0.03, 0.08], [k * 0.27, 0.46, -0.06, 0.03, 0.12], [k * 0.22, 0.44, -0.26, 0.01, 0.04]], flat('#57504a'), { around: 8 }), null], [tube(0.028, 0.022, 0.26, 6), '#c4a052', k * 0.1, 0.14, 0], ...[-1, 0, 1].map((n) => spike([[k * 0.1, 0.03, 0], [k * 0.1 + n * 0.04, 0.025, 0.08], [k * 0.1 + n * 0.055, 0.01, 0.15]], 0.018, '#c4a052', '#6b5530', 5)), [ball(0.016, 6), DARK, k * 0.085, 0.88, 0.4]]),
    ...[-1, 0, 1].map((n) => [cone(0.05, 0.22, 6), '#d8d0c0', n * 0.05, 0.66, -0.45, { rx: -0.7, rz: n * 0.4 }]),
  ]),
  compy: () => merged([
    [loft([[0, 0.62, -1, 0.005, 0.005], [0, 0.56, -0.62, 0.03, 0.035], [0, 0.5, -0.25, 0.075, 0.09], [0, 0.49, 0.04, 0.1, 0.12], [0, 0.56, 0.22, 0.065, 0.075], [0, 0.7, 0.32, 0.042, 0.048], [0, 0.8, 0.37, 0.045, 0.05]], (t, up) => { const c = blend('#6f8a4a', up > 0 ? '#3d5230' : '#cfcf9a', Math.abs(up)); return Math.sin(t * 48) > 0.4 && up > 0 ? c.lerp(other.set('#2c3a22'), 0.6) : c; }, { around: 12 }), null],
    [loft([[0, 0.82, 0.32, 0.05, 0.05], [0, 0.84, 0.42, 0.056, 0.056], [0, 0.82, 0.55, 0.035, 0.034], [0, 0.8, 0.64, 0.012, 0.014]], (t, up) => blend('#6f8a4a', up > 0 ? '#3d5230' : '#cfcf9a', Math.abs(up)), { around: 10 }), null],
    ...[-1, 1].flatMap((k) => [[loft([[k * 0.07, 0.5, 0, 0.045, 0.07], [k * 0.08, 0.34, 0.07, 0.03, 0.035], [k * 0.08, 0.19, -0.04, 0.016, 0.018], [k * 0.08, 0.04, 0.02, 0.015, 0.017]], flat('#566f3b'), { around: 8 }), null], ...[-1, 0, 1].map((n) => spike([[k * 0.08, 0.03, 0.02], [k * 0.08 + n * 0.025, 0.02, 0.08], [k * 0.08 + n * 0.035, 0.008, 0.13]], 0.012, '#566f3b', DARK, 5)), [loft([[k * 0.05, 0.54, 0.2, 0.014, 0.014], [k * 0.06, 0.46, 0.27, 0.01, 0.01]], flat('#566f3b'), { around: 6 }), null], [ball(0.016, 6), '#e0b030', k * 0.05, 0.86, 0.44], [ball(0.009, 5), DARK, k * 0.062, 0.86, 0.447]]),
  ]),
  croc: () => merged([
    [loft([[0, 0.12, -4.3, 0.02, 0.05], [0, 0.14, -3.3, 0.14, 0.26], [0, 0.15, -2.3, 0.34, 0.36], [0, 0.17, -1.3, 0.68, 0.46], [0, 0.18, -0.3, 0.8, 0.5], [0, 0.16, 0.45, 0.6, 0.4], [0, 0.17, 0.9, 0.46, 0.33]], crocHide, { around: 22, steps: 6 }), null],
    [loft([[0, 0, 0.7, 0.44, 0.2], [0, -0.01, 1.3, 0.36, 0.13], [0, 0, 2, 0.26, 0.1], [0, 0.01, 2.6, 0.24, 0.09], [0, 0.01, 2.82, 0.1, 0.05]], (t, up) => blend('#5d5c3a', up > 0.4 ? '#7a3336' : '#a9a27c', Math.abs(up)), { around: 14, steps: 4 }), null],
    ...[-1, 1].flatMap((k) => [...Array.from({ length: 15 }, (_, i) => [cone(0.085 - i * 0.0035, 0.2 - i * 0.006, 5), '#22251a', k * (0.26 - Math.max(0, i - 5) * 0.024), 0.62 - Math.max(0, i - 4) * 0.024 - (i === 0 ? 0.1 : 0), 0.3 - i * 0.28, { rx: -0.35, sx: 0.6 }]), ...Array.from({ length: 11 }, (_, i) => spike([[k * (0.35 - i * 0.012), 0.05, 1.05 + i * 0.15], [k * (0.36 - i * 0.012), 0.13, 1.05 + i * 0.15], [k * (0.35 - i * 0.012), 0.2 + (i % 3) * 0.02, 1.05 + i * 0.15]], 0.032, TOOTH, '#cdb98a', 5)),
      ...[[0.3, 1], [-1.35, 1.1]].map(([z, s]) => [loft([[k * 0.55, 0.1, z, 0.17 * s, 0.17 * s], [k * 0.95, 0.02, z + 0.1, 0.13 * s, 0.13 * s], [k * 1.1, -0.25, z + 0.05, 0.1 * s, 0.1 * s], [k * 1.2, -0.33, z + 0.35, 0.12 * s, 0.05 * s]], crocHide, { around: 10, steps: 3, across: [0, 0, 1] }), null])]),
  ]),
  jaw: () => merged([
    [loft([[0, 0.12, -0.2, 0.46, 0.28], [0, 0.18, 0.15, 0.42, 0.26], [0, 0.11, 0.5, 0.32, 0.16], [0, 0.07, 1.1, 0.24, 0.12], [0, 0.07, 1.65, 0.23, 0.13], [0, 0.06, 1.95, 0.1, 0.06]], crocHide, { around: 18, steps: 5, trim: (p) => { p.y = Math.max(p.y, -0.02); } }), null],
    ...[-1, 1].flatMap((k) => [[loft([[k * 0.2, 0.36, -0.12, 0.08, 0.08], [k * 0.23, 0.44, 0.06, 0.12, 0.11], [k * 0.2, 0.33, 0.28, 0.06, 0.06]], crocHide, { around: 10, steps: 3 }), null], [ball(0.075, 10), '#e8b81e', k * 0.29, 0.46, 0.1], [ball(0.05, 8), DARK, k * 0.325, 0.465, 0.125, { sx: 0.45, sz: 0.45 }], [ball(0.05, 8), '#272a1a', k * 0.08, 0.17, 1.8], ...Array.from({ length: 11 }, (_, i) => spike([[k * (0.35 - i * 0.012), 0.02, 0.3 + i * 0.15], [k * (0.36 - i * 0.012), -0.07, 0.3 + i * 0.15], [k * (0.35 - i * 0.012), -0.14 - (i % 3) * 0.025, 0.3 + i * 0.15]], 0.032, TOOTH, '#cdb98a', 5))]),
  ]),
  meat: () => merged([[loft([[0, 0.3, -0.38, 0.05, 0.05], [0, 0.32, -0.26, 0.2, 0.18], [0, 0.32, 0, 0.27, 0.24], [0, 0.31, 0.24, 0.16, 0.15], [0, 0.3, 0.4, 0.06, 0.06]], (t, up) => blend('#8a4526', up > 0 ? '#5a2814' : '#a8643a', Math.abs(up) * 0.7 + Math.sin(t * 30) * 0.15), { around: 14 }), null], [loft([[0, 0.3, 0.32, 0.035, 0.035], [0, 0.3, 0.62, 0.032, 0.032], [0, 0.3, 0.74, 0.05, 0.05]], flat('#e4d9bd'), { around: 8 }), null], [ball(0.055, 8), '#e4d9bd', -0.04, 0.3, 0.77], [ball(0.055, 8), '#e4d9bd', 0.04, 0.3, 0.77]]),
  ...Object.fromEntries([0, 1, 2].flatMap((n) => [
    ['spear' + (n || ''), () => merged([[tube(0.016, 0.019, 1.75, 7), '#7a5630', 0, 0, 0, { rx: Math.PI / 2 }], point(n, 0.84, 1.1 + n * 0.1), [tube(0.028, 0.028, 0.1, 7), '#cbb489', 0, 0, 0.83, { rx: Math.PI / 2 }]])],
    ['arrow' + (n || ''), () => merged([[tube(0.011, 0.011, 0.9, 5), '#8a6a42', 0, 0, 0, { rx: Math.PI / 2 }], head3(n, 0.42), ...[0, 1, 2].map((i) => [new THREE.BoxGeometry(0.004, 0.07, 0.17), '#e8e0cc', Math.sin(i * 2.09) * 0.035, Math.cos(i * 2.09) * 0.035, -0.37, { rz: -i * 2.09 }])])],
  ])),
  rock: rockShape,
};
