// Draws the whole horde. Every movement is stored in a picture, so the graphics card bends the bodies itself and hundreds
// of zombies cost a few dozen drawing commands. The nearest dead fall as jointed bodies (ragdoll.js).
import * as THREE from '/tumble/three/three.module.js';
import { bodyMaterial } from './model.js';
import { noise } from './surfaces.js';
import { pictures, PHOTO } from './flesh.js';
import { shapeOf } from './bodies.js';
import { bake, write, BONES, ROW, JOINTS } from './pose.js';
import { createRagdolls } from './ragdoll.js';
const { S, DO, ALLKINDS, angle, clamp, floorAt } = Shared, lerp = (a, b, k) => a + (b - a) * k, LOOKS = 8;
const VIEW = 0.16; // zombies are drawn this many seconds in the past, so that they move smoothly between messages
export { VIEW };

const SKIN = `
  attribute vec4 bi, bw, made, iAt, iTurn, iClip, iLook; attribute vec2 skinUv; uniform sampler2D bones, live; uniform float rows, liveRows; uniform vec3 joints[${BONES}];
  varying vec4 vMade; varying vec2 vSkin; varying vec3 vRest; varying vec4 vLook; varying float vHigh, vHide;
  mat4 rowOf(sampler2D t, float i, float y) { float u = (i * 3.0 + 0.5) / ${ROW}.0, d = 1.0 / ${ROW}.0; vec4 a = texture2D(t, vec2(u, y)), b = texture2D(t, vec2(u + d, y)), c = texture2D(t, vec2(u + 2.0 * d, y)); return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0); }
  mat4 boneAt(float i) { if (iClip.x < 0.0) return rowOf(live, i, (-iClip.x - 0.5) / liveRows); mat4 m = rowOf(bones, i, (iClip.x + 0.5) / rows); if (iClip.z > 0.004) m = m * (1.0 - iClip.z) + rowOf(bones, i, (iClip.y + 0.5) / rows) * iClip.z; return m; }
  bool gone(float i, float f) { int g = int(f + 0.5), b = int(i + 0.5); return ((g & 1) != 0 && (b == 4 || b == 17)) || ((g & 2) != 0 && b == 17) || ((g & 4) != 0 && (b == 12 || b == 13)) || ((g & 8) != 0 && (b == 6 || b == 7)); }
  mat4 bend, stand; vec3 restAt;
  void ready() {
    restAt = position; vHide = 0.0; float cut = bi.x; if (iLook.w > 0.5) { if (gone(bi.x, iLook.w)) { restAt = joints[int(bi.x + 0.5) == 13 ? 12 : int(bi.x + 0.5) == 7 ? 6 : int(bi.x + 0.5) == 17 ? 4 : int(bi.x + 0.5)]; vHide = 1.0; cut = bi.x; } }
    bend = boneAt(bi.x) * bw.x + boneAt(bi.y) * bw.y; float sum = bw.x + bw.y; if (bw.z > 0.01) { bend += boneAt(bi.z) * bw.z; sum += bw.z; } bend /= max(0.001, sum);
    float s = sin(iTurn.x), c = cos(iTurn.x), k = iAt.w; stand = mat4(c * k, 0.0, -s * k, 0.0, 0.0, k, 0.0, 0.0, s * k, 0.0, c * k, 0.0, iAt.xyz, 1.0);
    if (abs(iTurn.y) > 0.001) { float a = sin(iTurn.y), b = cos(iTurn.y); stand = stand * mat4(1.0, 0.0, 0.0, 0.0, 0.0, b, a, 0.0, 0.0, -a, b, 0.0, 0.0, 0.0, 0.0, 1.0); }
    bend = stand * bend; }`;

export function createCrowd(scene, world, level, effects) {
  const { texture, rows, clips } = bake(), LIVE = 48, liveData = new Float32Array(LIVE * ROW * 4), live = new THREE.DataTexture(liveData, ROW, LIVE, THREE.RGBAFormat, THREE.FloatType); live.needsUpdate = true;
  const base = bodyMaterial(), own = base.userData.u, u = { bones: { value: texture }, live: { value: live }, rows: { value: rows }, liveRows: { value: LIVE }, joints: { value: JOINTS }, noiseMap: { value: noise } };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { patterns: own.patterns, now: own.now }, pictures);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SKIN}`).replace('#include <beginnormal_vertex>', 'ready(); vec3 objectNormal = normalize(mat3(bend) * normal);').replace('#include <begin_vertex>', 'vec3 transformed = (bend * vec4(restAt, 1.0)).xyz; vMade = made; vSkin = skinUv; vRest = position; vLook = iLook; vHigh = transformed.y - iAt.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray patterns; uniform sampler2D noiseMap; uniform float now; varying vec4 vMade; varying vec2 vSkin; varying vec3 vRest; varying vec4 vLook; varying float vHigh, vHide; vec4 detail, bumps; float gore;' + PHOTO)
      .replace('#include <map_fragment>', `
        float step10 = floor(vLook.z + 0.004), fade = max(0.0, vLook.z - step10), burnt = step10 * 0.1; if (fade > 0.01 && fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) < fade) discard;
        bool glows = vMade.z < -0.5, real = isPhoto(vMade); float sort = floor(vMade.x + 0.5); vec4 colour = vec4(1.0); if (real) { photo(vMade, vSkin, colour, bumps); if (colour.a < 0.35) discard; detail = vec4(bumps.xy, 0.5, 0.9); } else detail = glows ? vec4(0.5, 0.5, 1.0, 1.0) : texture(patterns, vec3(vSkin, floor(vMade.z + 0.5)));
        float seed = vLook.x; vec3 tint = 0.5 + 0.5 * cos(6.283 * (seed * 7.0 + vec3(0.0, 0.33, 0.62))); tint = mix(vec3(dot(tint, vec3(0.33))), tint, 0.32) * mix(0.25, 0.62, fract(seed * 13.7)); if (vMade.w > 0.5) diffuseColor.rgb *= tint;
        // Photo parts: each zombie's clothes are faded and dyed a little differently, and its skin is lighter or darker.
        if (real) diffuseColor.rgb *= 1.25 * colour.rgb * (sort > 0.5 && sort < 1.5 ? mix(vec3(1.0), tint * 2.6, 0.45) : sort < 0.5 ? mix(vec3(0.8, 0.86, 0.78), vec3(1.12, 1.02, 0.98), fract(seed * 5.3)) : vec3(1.0)); else
        diffuseColor.rgb *= detail.a * 1.12;
        // blood on the mouth, chest and hands; dirt everywhere
        vec2 q = vec2(vRest.x + vRest.z * 0.6, vRest.y); float n = texture2D(noiseMap, q * 1.7 + seed * 3.1).r, n2 = texture2D(noiseMap, q * 5.3 + seed * 9.0).g, front = smoothstep(-0.02, 0.08, vRest.z);
        float where = real ? vLook.y * 0.72 : front * (1.1 * smoothstep(0.11, 0.02, distance(vRest.xy, vec2(0.0, 1.59))) + 0.75 * smoothstep(1.02, 1.4, vRest.y) * smoothstep(1.56, 1.42, vRest.y)) + smoothstep(0.98, 0.84, vRest.y) * smoothstep(0.13, 0.17, abs(vRest.x)) * 0.85 + vLook.y;
        gore = clamp(smoothstep(0.62, 0.42, n * 0.65 + n2 * 0.35 + 0.28 - where * 0.32) , 0.0, 1.0); if (glows || sort > 3.5 && real) gore = 0.0; if (real) gore *= smoothstep(0.0, 0.15, vLook.y); if (vHide > 0.02) gore = 1.0;
        diffuseColor.rgb = mix(diffuseColor.rgb * mix(real ? 0.78 : 0.55, 1.0, smoothstep(0.25, 0.6, n)), (real ? vec3(0.07, 0.005, 0.004) : vec3(0.13, 0.008, 0.005)) * (0.5 + n2), gore * (real ? 0.86 : 0.92)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), burnt * (real && burnt < 0.8 ? 0.6 : 0.92));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = real ? clamp(bumps.z, 0.08, 1.0) : clamp(vMade.y + (0.5 - detail.a) * 0.25, 0.05, 1.0); roughnessFactor = mix(roughnessFactor, 0.3 + n2 * 0.3, gore);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = real ? 0.0 : vMade.x * (1.0 - gore);')
      .replace('#include <normal_fragment_maps>', '{ vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vSkin), s1 = dFdy(vSkin); vec3 q1p = cross(q1, normal), q0p = cross(normal, q0); vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y; float det = max(dot(T, T), dot(B, B)), k = det == 0.0 ? 0.0 : inversesqrt(det); vec2 d = (detail.xy * 2.0 - 1.0); normal = normalize(normal + (T * d.x + B * d.y) * k * (real ? 1.5 : 0.9)); }')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n if (real && sort > 3.5 && sort < 4.5 && vHide < 0.5) totalEmissiveRadiance += diffuseColor.rgb * 0.22; if (glows) { totalEmissiveRadiance += diffuseColor.rgb * (vHide > 0.5 ? 0.0 : 1.5 + 0.4 * sin(now * 3.0 + seed * 40.0)); diffuseColor.rgb = vec3(0.0); } totalEmissiveRadiance += vec3(1.0, 0.25, 0.04) * burnt * smoothstep(0.55, 0.75, n2) * (real ? (burnt > 0.8 ? 0.5 : 0.22) : 0.9);');
  };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SKIN}`).replace('#include <begin_vertex>', 'ready(); vec3 transformed = (bend * vec4(restAt, 1.0)).xyz;'); };

  // ---------- One batch for each shape and distance ----------
  const batches = new Map(), MOST = 340;
  function batch(kit, v, far) {
    const key = `${kit}${v}/${far}`; if (batches.has(key)) return batches.get(key); const src = shapeOf(kit, v, far), g = new THREE.InstancedBufferGeometry(), most = kit === 'butcher' ? 4 : kit === 'runner' ? 110 : 60; for (const [a, b] of [['position', 'position'], ['normal', 'normal'], ['color', 'color'], ['made', 'made'], ['skinUv', 'skinUv'], ['skinIndex', 'bi'], ['skinWeight', 'bw']]) g.setAttribute(b, src.attributes[a]);
    const at = ['iAt', 'iTurn', 'iClip', 'iLook'].map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); if (src.index) g.setIndex(src.index); m.customDepthMaterial = depth; m.frustumCulled = false; m.castShadow = level > 0 ? far < [0, 1, 2, 3][level] : false; m.receiveShadow = level > 0; m.visible = false; scene.add(m);
    const b = { m, g, at, n: 0, most }; batches.set(key, b); return b;
  }
  const variantOf = (kind, look) => (kind === 'runner' ? look % LOOKS : 0);
  async function ready(step) { const l = []; for (const k of ALLKINDS) for (let v = 0; v < (k === 'runner' ? LOOKS : 1); v++) for (const f of [0, 1, 2]) l.push([k, v, f]); let i = 0; for (const [k, v, f] of l) { batch(k, v, f); step?.(++i / l.length); await new Promise((r) => setTimeout(r)); } }

  // ---------- What we have been told ----------
  const all = new Map(), bodies = [], ragdolls = createRagdolls(world, liveData, [0, 10, 18, 40][level]), BODIES = [25, 45, 80, 150][level], NAMES = Object.fromEntries(Object.entries(DO).map(([k, v]) => [v, k])); let frame = 0;
  function read(buffer) {
    const d = new DataView(buffer), t = d.getFloat64(1, true); for (let o = 9; o < d.byteLength; o += 12) {
      const id = d.getUint16(o, true), k = d.getUint8(o + 2), f = d.getUint8(o + 3); let a = all.get(id); const s = { t, x: d.getInt16(o + 4, true) / 100, y: d.getInt16(o + 6, true) / 100, z: d.getInt16(o + 8, true) / 100, yaw: d.getUint8(o + 10) / 255 * 6.28318, do: f & 15 };
      if (!a) all.set(id, a = make(id, ALLKINDS[k >> 4], k & 15, d.getUint8(o + 11) / 100)); const l = a.snaps[a.snaps.length - 1]; if (l && Math.hypot(l.x - s.x, l.y - s.y, l.z - s.z) > 7) a.snaps.length = 0; a.snaps.push(s); if (a.snaps.length > 6) a.snaps.shift(); a.flags = f; a.seen = t;
    } for (const a of all.values()) if (a.seen < t - 0.35) all.delete(a.id); return t;
  }
  function make(id, kind, look, size) { const big = ['brute', 'hurler', 'butcher'].includes(kind); return { id, kind, look, size, snaps: [], flags: 0, x: 0, y: 0, z: 0, yaw: 0, speed: 0, clip: null, at: 0, phase: Math.random(), was: null, mix: 1, seed: (id * 0.61803) % 1, blood: 0, hide: 0, big, gait: kind === 'climber' ? 'lope' : kind === 'butcher' || big ? 'stomp' : kind === 'bloater' ? 'waddle' : ['runA', 'runB', 'runC', 'runA', 'runB'][(id + look) % 5], act: null }; }
  function setClip(a, name, wall, mix = 0.14) { if (a.clip === name) return; if (a.clip) { a.was = rowNow(a, wall); a.mixAt = wall; a.mixLong = mix; } a.clip = name; a.at = wall; }
  function rowNow(a, wall) { const c = clips[a.clip]; let k; if (c.metres) k = a.phase % 1; else { k = (wall - a.at) / c.seconds; k = c.loop ? (k + a.seed) % 1 : Math.min(1, k); } return c.row + k * c.n; }
  function pick(a, s, wall) {
    if (a.act && wall < a.act.until) return a.act.name; a.act = null; const d = s.do; if (d === DO.run || d === DO.walk) return a.speed < 0.35 ? 'idle' : a.speed < 1.7 && !a.big ? 'walk' : a.gait;
    if (d === DO.act) return a.kind === 'butcher' && a.speed > 5 ? 'charge' : a.clip || 'idle'; if (d === DO.fall) return a.clip === 'leap' ? 'leap' : 'fall'; return { idle: 'idle', bite: 'bite', climb: 'climb', down: 'down', rise: 'rise', crawl: 'crawl', gnaw: 'gnaw', stagger: 'stagger', smash: 'smash' }[NAMES[d]] || 'idle';
  }
  const act = (id, name, long, wall) => { const a = all.get(id); if (a) { a.act = { name, until: wall + VIEW + long }; a.clip = null; } return a; };
  function hit(id, much) { const a = all.get(id); if (a) a.blood = Math.min(0.9, a.blood + much); }
  // Someone dies: the nearest fall as jointed bodies, others play a fall.
  function die(id, dx, dz, force, part, how, wall, cam) {
    const a = all.get(id); if (!a) return null; all.delete(id); a.t = 0; a.died = wall; a.hide = (a.flags & 64 ? 2 : 0); a.life = 16 + Math.random() * 14; const d = Math.hypot(a.x - cam.position.x, a.z - cam.position.z), low = [DO.crawl, DO.gnaw, DO.down].includes(a.flags & 15); a.blood = 0.7; if (how === 'fire' || a.flags & 16) a.burnt = 9;
    if (part === 1 && a.kind !== 'butcher' && a.kind !== 'brute' && (force > 4 || Math.random() < 0.35)) a.hide |= 1; if (['grenade', 'rocket', 'barrel', 'drum', 'mine'].includes(how) && Math.random() < 0.6) a.hide |= Math.random() < 0.5 ? 4 : 8;
    const from = a.clip ? rowNow(a, wall) : clips.idle.row; a.rag = d < [0, 14, 22, 34][level] && !['butcher'].includes(a.kind) ? ragdolls.start(a, from, texture.image.data, { dx, dz, force, part }) : null; a.dyFrom = a.y;
    if (!a.rag) { const f = Math.sin(a.yaw) * dx + Math.cos(a.yaw) * dz; setClip(a, low ? 'dieG' : force < 1.2 ? 'dieC' : f > 0 ? 'dieF' : 'dieB', wall, 0.1); a.vx = dx * force * 0.35; a.vz = dz * force * 0.35; } bodies.push(a);
    if (bodies.length > BODIES) { const o = bodies.shift(); if (o.rag) ragdolls.stop(o.rag); } return a;
  }

  // ---------- Every frame ----------
  const frustum = new THREE.Frustum(), PM = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 2), REACH = [[4, 11], [7, 18], [10, 26], [15, 40]][level], counts = { shown: 0 };
  function draw(a, wall, cam, fade) {
    ball.center.set(a.x, a.y + a.size * 0.9, a.z); ball.radius = 2.2 * a.size; if (!frustum.intersectsSphere(ball)) { a.shown = false; return; } a.shown = true; const d = ball.center.distanceTo(cam.position) / a.size, b = batch(a.kind, variantOf(a.kind, a.look), a.kind === 'butcher' ? 0 : d < REACH[0] ? 0 : d < REACH[1] ? 1 : 2); if (b.n >= b.most) return; const i = b.n++ * 4; counts.shown++;
    const [P, T, C, L] = b.at.map((q) => q.array); P[i] = a.x; P[i + 1] = a.y; P[i + 2] = a.z; P[i + 3] = a.size; T[i] = a.yaw; T[i + 1] = 0; T[i + 2] = 0; T[i + 3] = 0;
    if (a.rag) { P[i] = a.rag.x; P[i + 1] = a.rag.y; P[i + 2] = a.rag.z; T[i] = a.rag.yaw; C[i] = -(a.rag.row + 1); C[i + 2] = 0; } else { C[i] = rowNow(a, wall); const k = a.was == null ? 0 : 1 - (wall - a.mixAt) / a.mixLong; C[i + 1] = a.was ?? 0; C[i + 2] = k > 0 ? k : 0; if (k <= 0) a.was = null; }
    L[i] = a.seed; L[i + 1] = a.blood; L[i + 2] = Math.min(0.99, fade) + (a.burnt || (a.flags & 16 ? 4 : 0)); L[i + 3] = a.hide | (a.flags & 64 ? 2 : 0) | (a.flags & 32 ? 4 : 0);
  }
  function update(now, wall, dt, cam, onStep) {
    frame++; const t = now - VIEW; counts.shown = 0; for (const b of batches.values()) b.n = 0; frustum.setFromProjectionMatrix(PM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const a of all.values()) {
      const l = a.snaps; if (!l.length) continue; let i = l.length - 1; while (i > 0 && l[i].t > t) i--; const p = l[i], q = l[i + 1] || p, k = q === p ? 0 : clamp((t - p.t) / (q.t - p.t)), x = lerp(p.x, q.x, k), y = lerp(p.y, q.y, k), z = lerp(p.z, q.z, k); if (a.fresh === undefined) { a.fresh = true; a.x = x; a.y = y; a.z = z; a.yaw = p.yaw; }
      const v = Math.hypot(x - a.x, z - a.z) / Math.max(dt, 0.004), up = Math.abs(y - a.y); if (v < 16) a.speed = lerp(a.speed, v, 1 - Math.exp(-9 * dt)); a.x = x; a.y = y; a.z = z; a.yaw += angle(p.yaw + angle(q.yaw - p.yaw) * k - a.yaw) * (1 - Math.exp(-14 * dt)); a.do = p.do;
      setClip(a, pick(a, p, wall), wall); const c = clips[a.clip]; if (c.metres) { const was = Math.floor(a.phase * 2); a.phase += (a.clip === 'climb' ? up : v * dt) / (c.metres * a.size); if (Math.floor(a.phase * 2) !== was && onStep) onStep(a); } draw(a, wall, cam, 0);
    }
    ragdolls.step(dt); if (ragdolls.dirty) { live.needsUpdate = true; ragdolls.dirty = false; }
    for (let i = bodies.length - 1; i >= 0; i--) { const a = bodies[i]; a.t += dt; if (a.t > a.life + 2) { if (a.rag) ragdolls.stop(a.rag); bodies.splice(i, 1); continue; } if (!a.rag) { if (a.t < 1.2) { a.x += a.vx * dt; a.z += a.vz * dt; a.vx *= Math.exp(-3 * dt); a.vz *= Math.exp(-3 * dt); } const f = a.t < 3 ? floorAt(world, a.x, a.z, a.y + 0.2) : a.y; if (a.y > f) { a.fall = (a.fall || 0) + 18 * dt; a.y = Math.max(f, a.y - a.fall * dt); } } draw(a, wall, cam, clamp((a.t - a.life) / 2)); }
    for (const b of batches.values()) { b.m.visible = b.n > 0; b.g.instanceCount = b.n; if (b.n) for (const a of b.at) { a.clearUpdateRanges(); a.addUpdateRange(0, b.n * 4); a.needsUpdate = true; } }
  }
  void effects; void write; void MOST;
  return { ready, read, update, die, act, hit, all, bodies, counts, clips, get triangles() { let n = 0; for (const b of batches.values()) n += b.n * (b.g.index ? b.g.index.count : b.g.attributes.position.count) / 3; return Math.round(n); }, clear() { all.clear(); for (const a of bodies.splice(0)) if (a.rag) ragdolls.stop(a.rag); } };
}
