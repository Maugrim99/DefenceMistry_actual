// Everything that grows: tall grass, ferns, trees, bushes and the short grass underfoot.
import * as THREE from '/tumble/three/three.module.js';
import { clock, lavaEdge, picture } from './surfaces.js';
const { random } = Shared;

const PUSHERS = 6;
export const pushers = { value: Array.from({ length: PUSHERS }, () => new THREE.Vector4(0, 0, 0, 0)) }; // x, z, how wide, how flat
export const wither = { value: 0 }; // 1: dried up, as in the last stand
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Leaves ----------
const frond = () => picture(128, 512, (g) => {
  const r = random(5);
  g.lineCap = 'round';
  for (let i = 0; i < 46; i++) { const y = 500 - i * 10.6, long = 60 * Math.sin(Math.PI * Math.min(1, 0.16 + (i / 46) * 0.86)) + 4; for (const k of [-1, 1]) { g.strokeStyle = `hsl(${92 + r() * 22}, ${42 + r() * 14}%, ${25 + r() * 17}%)`; g.lineWidth = 7.5; g.beginPath(); g.moveTo(64, y); g.quadraticCurveTo(64 + k * long * 0.6, y - 13, 64 + k * long, y - 24 - r() * 8); g.stroke(); } }
  g.strokeStyle = '#7d8a44'; g.lineWidth = 5; g.beginPath(); g.moveTo(64, 512); g.lineTo(64, 14); g.stroke();
});
const leaves = () => picture(256, 256, (g) => {
  const r = random(8);
  for (let i = 0; i < 95; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 96; g.save(); g.translate(128 + Math.sin(a) * d, 128 + Math.cos(a) * d); g.rotate(r() * 6.28); g.fillStyle = `hsl(${84 + r() * 30}, ${38 + r() * 18}%, ${20 + i / 95 * 14 + r() * 9}%)`; g.beginPath(); g.moveTo(0, -20); g.quadraticCurveTo(12, -4, 0, 20); g.quadraticCurveTo(-12, -4, 0, -20); g.fill(); g.strokeStyle = 'rgba(210,225,140,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -18); g.lineTo(0, 18); g.stroke(); g.restore(); }
});

// Builds a shape from strips. bend: how much each point gives in the wind, 0 at the root.
function sprouts() {
  const pos = [], nor = [], uv = [], col = [], bend = [], index = [], c = new THREE.Color();
  return {
    // points: [{x, y, z}] along the middle, side: {x, z} across, width(t), soft: a normal for all of it
    strip(points, side, width, tint, soft, give = (t) => t) {
      const base = pos.length / 3, n = points.length - 1;
      points.forEach((p, i) => { const t = i / n, w = width(t) / 2; for (const k of [-1, 1]) { pos.push(p.x + side.x * w * k, p.y + (side.y || 0) * w * k, p.z + side.z * w * k); nor.push(soft.x, soft.y, soft.z); uv.push((k + 1) / 2, t); c.set(tint(t)); col.push(c.r, c.g, c.b); bend.push(give(t)); } });
      for (let i = 0; i < n; i++) { const a = base + i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      for (const [k, v, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3], ['bend', bend, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
      g.setIndex(index);
      return g;
    },
  };
}
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

// Sways in the wind, bends away from whoever walks through, and burns away under the lava.
function material(o, { sway = 0.12, low = false, burns = false, extra = null } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.7, ...o });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { now: clock, edge: lavaEdge, pushers, wither }, extra ? extra.uniforms : {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float bend; uniform float now, edge, wither; uniform vec4 pushers[${PUSHERS}]; varying float vBurnt;\n${extra ? extra.head : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 root = instanceMatrix[3].xyz;
        ${extra ? extra.body : ''}
        ${burns ? 'float gone = step(edge, length(root.xz)); transformed *= 1.0 - gone; transformed.y *= 1.0 - 0.6 * wither;' : ''}
        vBurnt = smoothstep(edge - 3.0, edge, length(root.xz));`)
      .replace('#include <project_vertex>', `
        vec4 mvPosition = vec4(transformed, 1.0);
        ${extra ? 'mvPosition.xyz += root;' : 'mvPosition = instanceMatrix * mvPosition;'}
        ${calm ? '' : `float gust = sin(now * 1.3 + root.x * 0.21 + root.z * 0.17) * 0.6 + sin(now * 2.9 + root.x * 0.7 + position.x) * 0.4 + 0.5; mvPosition.xz += vec2(0.8, 0.5) * gust * bend * bend * ${sway.toFixed(3)};`}
        ${low ? `for (int i = 0; i < ${PUSHERS}; i++) { vec2 off = root.xz - pushers[i].xy; float d = length(off), k = (1.0 - smoothstep(pushers[i].z * 0.45, pushers[i].z, d)) * pushers[i].w; mvPosition.xz += off / max(d, 0.05) * k * bend * 0.8; mvPosition.y -= k * bend * position.y * 0.62; }` : ''}
        vec4 plantAt = modelMatrix * mvPosition; mvPosition = viewMatrix * plantAt;
        gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = plantAt;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBurnt; uniform float wither;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${low ? '' : 'float close = length(vViewPosition); if (close < 11.0 && fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) > smoothstep(3.0, 11.0, close)) discard; // leaves in front of the camera fade'}\n diffuseColor.rgb *= 1.0 - 0.8 * vBurnt; ${burns ? 'diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.5)) * vec3(1.5, 1.05, 0.5), wither);' : ''}`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  m.customProgramCacheKey = () => `plant${sway}${low}${burns}${!!extra}`;
  return m;
}

function tallTuft(rnd) {
  const g = sprouts();
  for (let i = 0; i < 9; i++) {
    const a = rnd() * 6.28, lean = 0.15 + rnd() * 0.5, high = 1.55 + rnd() * 0.75, x = (rnd() - 0.5) * 0.42, z = (rnd() - 0.5) * 0.42, turn = rnd() * 6.28, dry = rnd();
    g.strip([0, 0.4, 0.75, 1].map((t) => ({ x: x + Math.sin(a) * lean * t * t, y: high * (t - t * t * lean * 0.25), z: z + Math.cos(a) * lean * t * t })), { x: Math.sin(turn), z: Math.cos(turn) }, (t) => 0.085 * (1 - t * t) + 0.006, (t) => mix('#24401a', dry > 0.7 ? '#c0ad5e' : '#8fa548', t * 0.95), { x: Math.sin(a) * 0.35, y: 0.93, z: Math.cos(a) * 0.35 });
  }
  return g.geometry();
}
function shortTuft(rnd) {
  const g = sprouts();
  for (let i = 0; i < 5; i++) { const a = rnd() * 6.28, high = 0.2 + rnd() * 0.24, x = (rnd() - 0.5) * 0.4, z = (rnd() - 0.5) * 0.4, turn = rnd() * 6.28; g.strip([0, 0.55, 1].map((t) => ({ x: x + Math.sin(a) * 0.14 * t * t, y: high * t, z: z + Math.cos(a) * 0.14 * t * t })), { x: Math.sin(turn), z: Math.cos(turn) }, (t) => 0.04 * (1 - t) + 0.004, (t) => mix('#3f5a24', '#93a552', t), { x: 0, y: 1, z: 0 }); }
  return g.geometry();
}
// Fronds that arch out from the middle, for ferns and palms.
function fan(rnd, { many, long, rise, fall, wide, tint = ['#ffffff', '#ffffff'], steps = 6, give = 1 }) {
  const g = sprouts();
  for (let i = 0; i < many; i++) {
    const a = i / many * 6.28 * 2.4 + rnd() * 0.5, l = long * (0.75 + rnd() * 0.4), up = rise * (0.5 + rnd() * 0.8), droop = fall * (0.7 + rnd() * 0.5), dx = Math.sin(a), dz = Math.cos(a);
    g.strip(Array.from({ length: steps + 1 }, (_, k) => { const t = k / steps; return { x: dx * l * t * (1 - t * 0.12), y: up * t - droop * t * t, z: dz * l * t * (1 - t * 0.12) }; }), { x: dz, z: -dx, y: 0.18 }, () => wide, (t) => mix(...tint, t), { x: dx * 0.35, y: 0.93, z: dz * 0.35 }, (t) => t * give);
  }
  return g.geometry();
}
// Many cards of leaves over a rounded shape, for broad trees and bushes.
function leafBall(rnd, many, rx, ry, size) {
  const g = sprouts();
  for (let i = 0; i < many; i++) {
    const y = 1 - 1.75 * (i + 0.5) / many, a = i * 2.4 + rnd() * 0.5, r = Math.sqrt(Math.max(0, 1 - y * y)), out = 0.72 + rnd() * 0.32, n = new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r), at = new THREE.Vector3(n.x * rx * out, n.y * ry * out, n.z * rx * out), s = size * (0.75 + rnd() * 0.5);
    const face = n.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.9)).normalize(), u = new THREE.Vector3(0, 1, 0.01).cross(face).normalize(), v = face.clone().cross(u), shade = 0.45 + 0.55 * Math.max(0, (y + 0.9) / 1.9);
    g.strip([-0.5, 0.5].map((t) => ({ x: at.x + v.x * s * t, y: at.y + v.y * s * t, z: at.z + v.z * s * t })), u, () => s, () => new THREE.Color(shade, shade, shade), n.clone().lerp(new THREE.Vector3(0, 1, 0), 0.35).normalize(), () => 0.5);
  }
  return g.geometry();
}

export function createPlants(high) {
  const rnd = random(77), frondMap = frond(), leafMap = leaves();
  frondMap.anisotropy = leafMap.anisotropy = high ? 4 : 1;
  const mats = {
    tall: material({}, { sway: 0.32, low: true, burns: true }), fern: material({ map: frondMap, alphaTest: 0.4 }, { sway: 0.14, low: true, burns: true }),
    palm: material({ map: frondMap, alphaTest: 0.4 }, { sway: 0.35 }), leaf: material({ map: leafMap, alphaTest: 0.45 }, { sway: 0.3 }), berry: new THREE.MeshStandardMaterial({ color: '#c2183a', roughness: 0.35 }),
  };
  const shapes = {
    tall: [tallTuft(rnd), tallTuft(rnd)], short: shortTuft(rnd),
    fern: fan(rnd, { many: 13, long: 1.9, rise: 2.7, fall: 1.7, wide: 0.62, tint: ['#8a9a70', '#ffffff'] }),
    palm: fan(rnd, { many: 17, long: 3.4, rise: 1.7, fall: 2.9, wide: 0.95, steps: 7 }),
    broad: leafBall(rnd, 120, 2.7, 1.55, 1.75), bush: leafBall(rnd, 46, 0.85, 0.62, 0.62),
    berries: (() => { const g = new THREE.SphereGeometry(0.075, 7, 5), many = 9, all = new THREE.BufferGeometry(), pos = [], nor = [], index = []; for (let i = 0; i < many; i++) { const a = i * 2.4, y = 0.35 + rnd() * 0.55, r = 0.78 * Math.sqrt(Math.max(0.05, 1 - ((y - 0.45) / 0.68) ** 2)), base = pos.length / 3; for (let k = 0; k < g.attributes.position.count; k++) { pos.push(g.attributes.position.getX(k) + Math.sin(a) * r, g.attributes.position.getY(k) + y, g.attributes.position.getZ(k) + Math.cos(a) * r); nor.push(g.attributes.normal.getX(k), g.attributes.normal.getY(k), g.attributes.normal.getZ(k)); } index.push(...Array.from(g.index.array, (q) => q + base)); } all.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); all.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); all.setIndex(index); return all; })(),
  };
  shapes.bush.translate(0, 0.45, 0);
  const keep = new Set(Object.values(shapes).flat());

  function many(group, shape, mat, list, place, tint, shadow = true) {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(shape, mat, list.length), q = new THREE.Matrix4(), e = new THREE.Euler(), r = new THREE.Quaternion(), c = new THREE.Color();
    list.forEach((s, i) => { const [x, y, z, turn, sx, sy, lean = 0] = place(s, i); m.setMatrixAt(i, q.compose(new THREE.Vector3(x, y, z), r.setFromEuler(e.set(lean, turn, 0, 'YXZ')), new THREE.Vector3(sx, sy, sx))); if (tint) m.setColorAt(i, c.set(tint(s, i))); });
    m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere();
    group.add(m);
    return m;
  }
  // The places to hide. Every quality setting draws them thick enough to look like cover; who is hidden is up to the server.
  function covers(group, w) {
    const out = [];
    for (const q of w.covers) {
      const r = random(Math.round(q.x * 97 + q.z * 13)), thick = (q.look === 'grass' ? 6.5 : 0.75) * (high ? 1 : 0.5), list = [];
      for (let i = Math.round(Math.PI * q.r * q.r * thick); i > 0; i--) { const d = Math.sqrt(r()) * q.r * 1.04, a = r() * 6.28; const x = q.x + Math.sin(a) * d, z = q.z + Math.cos(a) * d; if (q.look === 'grass' || w.solids.every((s) => Math.hypot(s.x - x, s.z - z) > s.r)) list.push({ x, z, turn: r() * 6.28, s: (0.82 + r() * 0.36) * (1 - 0.35 * Math.max(0, d / q.r - 0.75) * 4 * 0.6), c: r() }); }
      const m = many(group, q.look === 'grass' ? shapes.tall[out.length % 2] : shapes.fern, q.look === 'grass' ? mats.tall : mats.fern, list, (s) => [s.x, w.height(s.x, s.z) - 0.05, s.z, s.turn, s.s * (high || q.look === 'fern' ? 1 : 1.35), s.s], (s) => mix('#c9d6a8', '#fff4cf', s.c), false);
      if (m) out.push(m);
    }
    return out;
  }
  const crowns = new Map(); // tree number → its leaves
  function trees(group, w) {
    crowns.clear();
    const list = w.solids.filter((s) => s.look === 'tree'), palms = list.filter((s, i) => i % 5 < 2), broad = list.filter((s, i) => i % 5 >= 2);
    const palmTops = many(group, shapes.palm, mats.palm, palms, (s) => [s.x + s.lean.x, s.top + 0.15, s.z + s.lean.z, s.turn, 0.9 + s.h * 0.05, 1], (s, i) => mix('#d7e2b0', '#ffffff', (i * 0.37) % 1));
    const broadTops = many(group, shapes.broad, mats.leaf, broad, (s) => [s.x + s.lean.x, s.top + 0.75, s.z + s.lean.z, s.turn, 0.85 + s.h * 0.06, 0.95 + s.h * 0.03], (s, i) => mix('#cfd9a5', '#ffffff', (i * 0.61) % 1));
    palms.forEach((s, i) => crowns.set(s.id, [palmTops, i])); broad.forEach((s, i) => crowns.set(s.id, [broadTops, i]));
    // on the cliffs, only to look at
    const r = random(w.seed + 5), rim = Array.from({ length: high ? 60 : 25 }, () => ({ a: r() * 6.28, s: 0.8 + r() * 0.8, d: w.R + 7.5 + r() * 5 }));
    many(group, shapes.broad, mats.leaf, rim, (s) => { const x = Math.sin(s.a) * s.d, z = Math.cos(s.a) * s.d; return [x, w.cliffTop(s.a % 6.28318, s.d) - 0.2, z, s.a, s.s, s.s * 1.25]; }, null, false);
  }
  function bushes(group, w) {
    const at = (b) => [b.x, b.y, b.z, b.x, 1.2, 1.2];
    return [many(group, shapes.bush, mats.leaf, w.bushes, at, null), many(group, shapes.berries, mats.berry, w.bushes, at, null)].filter(Boolean);
  }
  // Short grass that follows the camera, so there is always some nearby. Its height comes from the same sums as the ground's.
  const SPAN = high ? 46 : 28, field = { middle: { value: new THREE.Vector2() }, waves: { value: [] }, lakes: { value: [] }, R: { value: 50 }, span: { value: SPAN } };
  const fieldMat = material({}, { sway: 0.1, low: true, burns: true, extra: { uniforms: field,
    head: `uniform vec2 middle; uniform vec4 waves[3]; uniform vec3 lakes[3]; uniform float R, span;
      float groundAt(vec2 p) { float h = 1.4; for (int i = 0; i < 3; i++) h += sin(p.x * waves[i].x + p.y * waves[i].y + waves[i].z) * waves[i].w;
        for (int i = 0; i < 3; i++) { float d = length(p - lakes[i].xy) / lakes[i].z; if (d < 1.4) { float k = min(1.0, (1.4 - d) / 0.9), s = k * k * (3.0 - 2.0 * k); h += (-1.4 - h) * s; } } return h; }`,
    body: `vec2 spot = mod(root.xz - middle + span * 0.5, span) - span * 0.5 + middle; float h = groundAt(spot), away = length(spot - middle) / (span * 0.5);
      root = vec3(spot.x, h - 0.03, spot.y); transformed = mat3(instanceMatrix) * transformed * (1.0 - smoothstep(0.65, 1.0, away)) * step(0.62 + root.y * 0.0, h) * step(length(spot), R);` } });
  let lawn = null;
  function grass(group, w) {
    const r = random(3), n = high ? 13000 : 3200;
    lawn = new THREE.InstancedMesh(shapes.short, fieldMat, n); const q = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { const s = 0.7 + r() * 0.8; lawn.setMatrixAt(i, q.makeRotationY(r() * 6.28).scale(new THREE.Vector3(s, s, s)).setPosition(r() * SPAN, 0, r() * SPAN)); }
    lawn.frustumCulled = false; lawn.receiveShadow = true; group.add(lawn);
    field.waves.value = w.waves.map((v) => new THREE.Vector4(...v)); field.lakes.value = [0, 1, 2].map((i) => (w.lakes[i] ? new THREE.Vector3(w.lakes[i].x, w.lakes[i].z, w.lakes[i].r) : new THREE.Vector3(9999, 9999, 1))); field.R.value = w.R;
  }
  // Takes a tree's leaves away and gives back a loose copy that can fall over.
  function fell(id) {
    const at = crowns.get(id); if (!at) return null;
    const [mesh, i] = at, m = new THREE.Matrix4(), copy = new THREE.InstancedMesh(mesh.geometry, mesh.material, 1); crowns.delete(id);
    mesh.getMatrixAt(i, m); copy.setMatrixAt(0, m); copy.castShadow = true; copy.frustumCulled = false;
    mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); mesh.instanceMatrix.needsUpdate = true;
    return copy;
  }
  return {
    fell,
    grow(group, w) { covers(group, w); trees(group, w); grass(group, w); return bushes(group, w); },
    follow(x, z) { field.middle.value.set(x, z); },
    thin() { if (lawn) lawn.count = Math.round(lawn.count / 3); }, // for slow devices
    keeps: (geometry) => keep.has(geometry),
    free() { for (const m of [...Object.values(mats), fieldMat]) m.dispose(); frondMap.dispose(); leafMap.dispose(); keep.forEach((g) => g.dispose()); },
  };
}
