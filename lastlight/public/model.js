// Builds bodies: smooth shapes that belong to a skeleton, so that skin, cloth and mail bend with the joints.
import * as THREE from '/tumble/three/three.module.js';
import { clock, wind } from './surfaces.js';
import { pictures, PHOTO } from './flesh.js';
const { random } = Shared;
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, bump = (x, w) => Math.exp(-(x * x) / (w * w));
const tone = new THREE.Color(), other = new THREE.Color();
export const blend = (a, b, t) => tone.set(a).lerp(other.set(b), clamp(t)).clone();

// ---------- What it is made of ----------
// One drawing covers a whole person, so every point says what it is: [metal, rough, pattern, team colour (0 to 1)].
const LAYERS = ['skin', 'cloth', 'mail', 'leather', 'steel', 'wood', 'hair', 'quilt', 'scales', 'hide'], N = 256;
const SIZE = { skin: 0.08, cloth: 0.05, mail: 0.07, leather: 0.16, steel: 0.3, wood: 0.3, hair: 0.08, quilt: 0.16, scales: 0.8, hide: 0.62 }, BUMP = { skin: 0.35, cloth: 0.9, mail: 2.4, leather: 0.8, steel: 0.5, wood: 0.8, hair: 1.6, quilt: 1.8, scales: 1.9, hide: 0.85 };
const patterns = (() => {
  const data = new Uint8Array(N * N * 4 * LAYERS.length), grid = (cells, seed) => { const r = random(seed), g = Array.from({ length: cells * cells }, r); return (u, v) => { u = (u % 1 + 1) % 1 * cells; v = (v % 1 + 1) % 1 * cells; const i = Math.floor(u), j = Math.floor(v), s = (t) => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j), at = (p, q) => g[(q % cells) * cells + p % cells]; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; }; };
  const cellsOf = (cells, seed) => { const r = random(seed), pts = Array.from({ length: cells * cells }, () => [r(), r(), r()]); return (u, v) => { u *= cells; v *= cells; const i = Math.floor(u), j = Math.floor(v); let a = 9, b = 9, who = 0; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const c = pts[((j + q + cells) % cells) * cells + (i + p + cells) % cells], d = Math.hypot(i + p + c[0] - u, j + q + c[1] - v); if (d < a) { b = a; a = d; who = c[2]; } else if (d < b) b = d; } return [clamp((b - a) / 0.3), who]; }; };
  const n8 = grid(8, 1), n24 = grid(24, 2), n64 = grid(64, 3), pores = cellsOf(28, 4), lea = cellsOf(22, 5), sca = cellsOf(14, 6), hid = cellsOf(9, 7), sin = Math.sin, T = Math.PI * 2;
  const F = { // each gives [height, brightness]
    skin: (u, v) => { const [e, w] = pores(u, v); return [Math.sqrt(e) * 0.5 + n64(u, v) * 0.3, 0.9 + 0.1 * e + (w - 0.5) * 0.05]; },
    cloth: (u, v) => { const a = u * 24, b = v * 24, over = (Math.floor(a) + Math.floor(b)) % 2, h = over ? Math.abs(sin(a * Math.PI)) : Math.abs(sin(b * Math.PI)); return [h * 0.8 + n64(u, v) * 0.4, 0.78 + h * 0.18 + n24(u, v) * 0.12]; },
    mail: (u, v) => { let h = 0; for (const [ox, oy] of [[0, 0], [0.5, 0.5]]) { const a = ((u * 8 + ox) % 1) - 0.5, b = ((v * 8 + oy) % 1) - 0.5, r = Math.hypot(a, b * 1.15); h = Math.max(h, bump(r - 0.36, 0.13) * (0.75 + 0.25 * sin(Math.atan2(b, a) + ox * 6))); } return [h, 0.12 + h * 0.95]; },
    leather: (u, v) => { const [e] = lea(u, v); return [Math.sqrt(e) * 0.6 + n8(u, v) * 0.6, 0.72 + e * 0.16 + n8(u, v) * 0.25]; },
    steel: (u, v) => { const dents = n8(u, v) * 1.6 + n24(u, v) * 0.35, scratch = Math.max(0, n64(u * 0.25, v * 3) - 0.72) * 2; return [dents - scratch * 0.7, 0.86 + n8(u, v) * 0.16 - scratch * 0.35 + n64(u, v) * 0.05]; },
    wood: (u, v) => { const g = n24(u * 1, v * 0.125) + n64(u, v * 0.125) * 0.7, l = Math.abs(sin((u * 6 + n8(u, v * 0.25)) * T)); return [g * 0.8, 0.62 + l * 0.2 + g * 0.2]; },
    hair: (u, v) => { const s = n64(u, v * 0.06 + n8(u, v) * 0.03) + n64(u * 2, v * 0.1) * 0.5; return [s, 0.45 + s * 0.45]; },
    quilt: (u, v) => { const a = Math.abs(sin((u + v) * T)), b = Math.abs(sin((u - v) * T)), h = Math.pow(a * b, 0.4); return [h * 1.6 + n64(u, v) * 0.15, 0.6 + 0.4 * h]; },
    scales: (u, v) => { const [e, w] = sca(u, v); return [Math.sqrt(e) * 1.2, (0.5 + 0.5 * e) * (0.82 + 0.18 * w)]; },
    hide: (u, v) => { const [e, w] = hid(u, v), f = n64(u, v); return [Math.sqrt(e) * 0.7 + n24(u, v) * 0.7 + f * 0.25, (0.72 + 0.2 * e) * (0.88 + 0.12 * w) + n8(u, v) * 0.12]; },
  };
  LAYERS.forEach((name, l) => {
    const H = new Float32Array(N * N), at = (x, y) => H[((y + N) % N) * N + (x + N) % N], o = l * N * N * 4;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const [h, s] = F[name](x / N, y / N); H[y * N + x] = h; data[o + (y * N + x) * 4 + 3] = clamp(s) * 255; }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = (at(x - 1, y) - at(x + 1, y)) * BUMP[name], dy = (at(x, y - 1) - at(x, y + 1)) * BUMP[name], i = o + (y * N + x) * 4; data[i] = clamp(dx * 0.5 + 0.5) * 255; data[i + 1] = clamp(dy * 0.5 + 0.5) * 255; data[i + 2] = clamp(H[y * N + x]) * 255; }
  });
  const t = new THREE.DataArrayTexture(data, N, N, LAYERS.length); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
})();
// kind: what a part is made of. Gives [metal, rough, layer, team].
export const stuff = (layer, { metal = 0, rough = 0.85, team = 0 } = {}) => [metal, rough, LAYERS.indexOf(layer), team];
export const MADE = { skin: stuff('skin', { rough: 0.55 }), boil: stuff('skin', { rough: 0.2 }), cloth: stuff('cloth', { rough: 0.95 }), team: stuff('cloth', { rough: 0.95, team: 1 }), mail: stuff('mail', { metal: 0.85, rough: 0.45 }), leather: stuff('leather', { rough: 0.62 }), steel: stuff('steel', { metal: 1, rough: 0.3 }), dull: stuff('steel', { metal: 0.9, rough: 0.52 }), gold: stuff('steel', { metal: 1, rough: 0.28 }), wood: stuff('wood', { rough: 0.7 }), hair: stuff('hair', { rough: 0.75 }), quilt: stuff('quilt', { rough: 0.95 }), quiltTeam: stuff('quilt', { rough: 0.95, team: 1 }), leatherTeam: stuff('leather', { rough: 0.65, team: 1 }), woodTeam: stuff('wood', { rough: 0.6, team: 1 }), glass: stuff('skin', { rough: 0.05 }), scales: stuff('scales', { rough: 0.5 }), hide: stuff('hide', { rough: 0.7 }), horn: stuff('wood', { rough: 0.45 }), glow: [0, 1, -1, 0] };

// team: the colour of whoever this is. flow: which way the wind and the wearer's own movement push loose cloth.
export function bodyMaterial({ side = THREE.FrontSide, thin = 0 } = {}) {
  const u = { patterns: { value: patterns }, teamColor: { value: new THREE.Color('#888') }, flow: { value: new THREE.Vector3() }, now: clock, wind, phase: { value: Math.random() * 9 }, dirt: { value: 0 }, hurt: { value: 0 }, lit: { value: new THREE.Color('#66ccff') }, thin: { value: thin }, sunDir: { value: new THREE.Vector3(0, 1, 0) } };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side }); m.userData.u = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, pictures);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 made; attribute vec2 skinUv; attribute float loose; uniform vec3 flow; uniform float now, phase; varying vec4 vMade; varying vec2 vSkin; varying float vHigh;')
      .replace('#include <begin_vertex>', `vec3 transformed = position; vMade = made; vSkin = skinUv; vHigh = position.y;
        if (loose > 0.0) { float w = sin(now * 3.1 + phase + position.y * 5.0 + position.x * 4.0) * 0.6 + sin(now * 5.3 + phase * 2.0 + position.x * 9.0) * 0.4; transformed += (flow * (0.75 + 0.25 * w) + vec3(0.0, 0.0, w * 0.035)) * loose; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray patterns; uniform vec3 teamColor, lit; uniform float dirt, hurt, thin, now; varying vec4 vMade; varying vec2 vSkin; varying float vHigh; vec4 detail, bumps;' + PHOTO)
      .replace('#include <map_fragment>', `
        bool glows = vMade.z < -0.5, real = isPhoto(vMade); vec4 colour = vec4(1.0); if (real) { photo(vMade, vSkin, colour, bumps); if (colour.a < 0.35) discard; detail = vec4(bumps.xy, 0.5, 0.9); diffuseColor.rgb *= colour.rgb; } else detail = glows ? vec4(0.5, 0.5, 1.0, 1.0) : texture(patterns, vec3(vSkin, floor(vMade.z + 0.5)));
        bool crest = vColor.r > 1.5; if (vMade.w > 0.5) diffuseColor.rgb = crest ? vec3(0.62, 0.5, 0.26) : teamColor * diffuseColor.rgb * 1.6;
        if (!real) diffuseColor.rgb *= detail.a * 1.12;
        float mucky = dirt * smoothstep(0.75, 0.0, vHigh + (detail.z - 0.5) * 0.3); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.035, 0.022), mucky * 0.75);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = real ? clamp(bumps.z, 0.08, 1.0) : clamp(vMade.y + (0.5 - detail.a) * 0.25 + mucky * 0.4, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = real ? 0.0 : vMade.x * (1.0 - mucky * 0.8);')
      .replace('#include <normal_fragment_maps>', `
        { vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vSkin), s1 = dFdy(vSkin); vec3 q1p = cross(q1, normal), q0p = cross(normal, q0); vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y; float det = max(dot(T, T), dot(B, B)), k = det == 0.0 ? 0.0 : inversesqrt(det); vec2 d = (detail.xy * 2.0 - 1.0); normal = normalize(normal + (T * d.x + B * d.y) * k * (real ? 1.5 : 0.9)); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n if (glows) { totalEmissiveRadiance += lit * diffuseColor.rgb * (2.6 + 0.5 * sin(now * 5.0)); diffuseColor.rgb = vec3(0.0); } totalEmissiveRadiance += vec3(0.5, 0.02, 0.01) * hurt; if (thin > 0.0) totalEmissiveRadiance += diffuseColor.rgb * thin;');
  };
  m.customProgramCacheKey = () => 'body' + side;
  return m;
}

// ---------- Shapes ----------
// Collects parts of one body. Each part has a weight function that says which bones it follows.
export const detail = { k: 1 }; // how finely shapes are built: 1 up close, less for people further away
export function createBody() {
  const pos = [], nor = [], uv = [], col = [], made = [], bone = [], weight = [], loose = [], v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  function add(geo, { made: mk = MADE.cloth, color = '#ffffff', at = null, follow, flow = null, grain = null } = {}) {
    if (detail.k < 1) { geo.computeBoundingSphere(); if (geo.boundingSphere.radius < (detail.k < 0.3 ? 0.05 : 0.02)) return; } const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, O = g.attributes.normal, U = g.attributes.uv, K = g.attributes.color; if (at) nm.getNormalMatrix(at);
    const scale = 1 / (SIZE[LAYERS[mk[2]]] || 1); tone.set(color); const base = tone.clone();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i); n.fromBufferAttribute(O, i); if (at) { v.applyMatrix4(at); n.applyMatrix3(nm).normalize(); }
      pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); const s = grain || scale; uv.push(U ? U.getX(i) * s : 0, U ? U.getY(i) * s : 0);
      if (K) col.push(K.getX(i) * base.r, K.getY(i) * base.g, K.getZ(i) * base.b); else col.push(base.r, base.g, base.b); made.push(...mk);
      const w = typeof follow === 'function' ? follow(v) : [[follow, 1]]; w.sort((a, b) => b[1] - a[1]); let sum = 0; for (let k = 0; k < 4; k++) sum += w[k] ? w[k][1] : 0; for (let k = 0; k < 4; k++) { bone.push(w[k] ? w[k][0] : 0); weight.push(w[k] ? w[k][1] / sum : 0); }
      loose.push(flow ? flow(v) : 0);
    }
  }
  function geometry() { const g = new THREE.BufferGeometry(); for (const [k, l, s] of [['position', pos, 3], ['normal', nor, 3], ['skinUv', uv, 2], ['color', col, 3], ['made', made, 4], ['skinWeight', weight, 4], ['loose', loose, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(l, s)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bone, 4)); g.computeBoundingSphere(); return g; }
  return { add, geometry, count: () => pos.length / 9 };
}
// A smooth body along a line of rings: [x, y, z, half width, half depth]. Its uv is in metres.
// tint(t, angle, point): colour. shape(point, t, angle): last changes to a point. half: only part of the way round, as [from, to] in radians.
export function loft(rings, { around = 16, steps = 4, across = [1, 0, 0], tint = null, shape = null, half = null, ends = true, thick = 0 } = {}) {
  if (detail.k < 1) { around = Math.max(6, Math.round(around * detail.k)); steps = Math.max(1, Math.round(steps * detail.k)); if (detail.k < 0.3 && !half) thick = 0; }
  const pos = [], uv = [], col = [], index = [], path = [], X = new THREE.Vector3(...across), P = new THREE.Vector3(), T = new THREE.Vector3(), A = new THREE.Vector3(), U = new THREE.Vector3(), q = new THREE.Vector3(), at = (i) => rings[clamp(i, 0, rings.length - 1)];
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < steps + (i === rings.length - 2 ? 1 : 0); k++) { const t = k / steps, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; path.push(b.map((_, m) => { const r = 0.5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t * t * t); return m > 2 ? Math.max(0.0015, r) : r; })); }
  let along = 0; const from = half ? half[0] : 0, span = half ? half[1] - half[0] : Math.PI * 2, girth = Math.max(...rings.map((r) => r[3] + r[4])) * span / 2, full = !half;
  const layer = (grow, flip) => { along = 0; const base = pos.length / 3; path.forEach((r, i) => {
    P.set(r[0], r[1], r[2]); const p = path[Math.max(0, i - 1)], m = path[Math.min(path.length - 1, i + 1)]; T.set(m[0] - p[0], m[1] - p[1], m[2] - p[2]).normalize(); if (i) along += Math.hypot(r[0] - p[0], r[1] - p[1], r[2] - p[2]);
    A.copy(X).addScaledVector(T, -X.dot(T)).normalize(); U.crossVectors(T, A).normalize();
    for (let k = 0; k <= around; k++) { const a = from + k / around * span; q.copy(P).addScaledVector(A, Math.sin(a) * (r[3] + grow)).addScaledVector(U, -Math.cos(a) * (r[4] + grow)); const t = i / (path.length - 1); if (shape) shape(q, t, a); pos.push(q.x, q.y, q.z); uv.push(k / around * girth, along); const c = tint ? tone.set(tint(t, a, q)) : tone.setRGB(1, 1, 1); col.push(c.r, c.g, c.b);
      if (i < path.length - 1 && k < around) { const s = base + i * (around + 1) + k, o = s + around + 1; if (flip) index.push(s, o, s + 1, s + 1, o, o + 1); else index.push(s, s + 1, o, s + 1, o + 1, o); } }
  }); return base; };
  const b0 = layer(0, false);
  if (thick) { const b1 = layer(-thick, true), w = around + 1, L = path.length - 1; for (let k = 0; k < around; k++) { index.push(b0 + k, b1 + k, b0 + k + 1, b0 + k + 1, b1 + k, b1 + k + 1); const s = L * w + k; index.push(b0 + s, b0 + s + 1, b1 + s, b0 + s + 1, b1 + s + 1, b1 + s); } if (half) for (let i = 0; i < L; i++) for (const k of [0, around]) { const s = i * w + k, o = s + w; if (k) index.push(b0 + s, b1 + s, b0 + o, b0 + o, b1 + s, b1 + o); else index.push(b0 + s, b0 + o, b1 + s, b0 + o, b1 + o, b1 + s); } }
  else if (ends && full) for (const [i, flip] of [[0, true], [path.length - 1, false]]) { const m = pos.length / 3, s = i * (around + 1); let x = 0, y = 0, z = 0; for (let k = 0; k < around; k++) { x += pos[(s + k) * 3]; y += pos[(s + k) * 3 + 1]; z += pos[(s + k) * 3 + 2]; } pos.push(x / around, y / around, z / around); uv.push(0, 0); col.push(...col.slice(s * 3, s * 3 + 3)); for (let k = 0; k < around; k++) index.push(...(flip ? [m, s + k + 1, s + k] : [m, s + k, s + k + 1])); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals();
  if (full) { const O = g.attributes.normal; for (let i = 0; i < path.length; i++) { const a = i * (around + 1), b = a + around; v3.set(O.getX(a) + O.getX(b), O.getY(a) + O.getY(b), O.getZ(a) + O.getZ(b)).normalize(); O.setXYZ(a, v3.x, v3.y, v3.z); O.setXYZ(b, v3.x, v3.y, v3.z); } }
  return g;
}
const v3 = new THREE.Vector3();
// Simple shapes with their uv in metres.
export const sized = (g, w, h) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w, u.getY(i) * h); return g; };
const few = (n, least) => Math.max(least, Math.round(n * detail.k));
export const ball = (r, n = 14, m = 10) => sized(new THREE.SphereGeometry(r, few(n, 6), few(m, 4)), r * 6.28, r * 3.14), rod = (a, b, h, n = 8) => sized(new THREE.CylinderGeometry(a, b, h, few(n, 4)), Math.max(a, b) * 6.28, h), spike = (r, h, n = 7) => sized(new THREE.ConeGeometry(r, h, few(n, 4)), r * 6.28, h);
export const horn = (pts, r, { around = 9, steps = 4, tint = null, tip = 0.004 } = {}) => loft(pts.map((p, i) => { const k = r * (1 - i / (pts.length - 1)) + tip; return [...p, k, k]; }), { around, steps, tint });

// ---------- Two-part limbs ----------
// Turns an upper and a lower bone so that the end of the limb reaches `to` (in the space the upper bone lives in),
// with the elbow or knee pushed towards `pole`. side: 1 for arms, -1 for legs.
const D = new THREE.Vector3(), Uu = new THREE.Vector3(), L = new THREE.Vector3(), Xx = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), W = new THREE.Vector3(), Mx = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion();
export function reach(upper, lower, to, pole, side, l1, l2, end = null, endQ = null) {
  D.copy(to).sub(upper.position); let d = D.length(); const most = (l1 + l2) * 0.998; if (d > most) { D.multiplyScalar(most / d); d = most; } if (d < Math.abs(l1 - l2) + 0.02) d = Math.abs(l1 - l2) + 0.02; D.normalize();
  W.copy(pole).addScaledVector(D, -pole.dot(D)); if (W.lengthSq() < 1e-6) W.set(0, 0, 1); W.normalize();
  const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), s = Math.sqrt(1 - c * c); Uu.copy(D).multiplyScalar(c).addScaledVector(W, s); L.copy(D).multiplyScalar(d).addScaledVector(Uu, -l1).normalize();
  if (side > 0) Xx.crossVectors(D, W); else Xx.crossVectors(W, D); Xx.normalize();
  Y.copy(Uu).negate(); Z.crossVectors(Xx, Y).normalize(); Q1.setFromRotationMatrix(Mx.makeBasis(Xx, Y, Z)); upper.quaternion.copy(Q1);
  Y.copy(L).negate(); Z.crossVectors(Xx, Y).normalize(); Q2.setFromRotationMatrix(Mx.makeBasis(Xx, Y, Z)); lower.quaternion.copy(Q1).invert().multiply(Q2);
  if (end && endQ) end.quaternion.copy(Q2).invert().multiply(endQ);
}
