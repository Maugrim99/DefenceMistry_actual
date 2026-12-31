// Things that break: the real parts of gates, barricades and machines, and stones, falling and coming to rest.
import * as THREE from '/tumble/three/three.module.js';
import { createBatch, rubbleStone } from './build.js';
const { floorAt, near } = Shared, UP = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), v = new THREE.Vector3(), a = new THREE.Vector3(), M = new THREE.Matrix4(), box = new THREE.Box3();

export function createDebris(scene, mats, world, level) {
  const root = new THREE.Group(); scene.add(root); const bits = [], MOST = [60, 110, 170, 240][level]; let onLand = () => {};
  const stoneMeshes = [0, 3, 5].map((k) => { const B = createBatch(), g = new THREE.Group(); B.add('wall', rubbleStone(k), null, { own: true }); const src = B.meshes(mats, g)[0], m = new THREE.InstancedMesh(src.geometry, mats[k === 5 ? 'block' : 'wall'], Math.ceil(MOST / 2)); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; root.add(m); return m; });
  const add = (b) => { bits.push(Object.assign(b, { rest: 0, at: performance.now() / 1000 })); if (bits.length > MOST) drop(bits.shift()); }; const drop = (b) => { if (b.mesh) { root.remove(b.mesh); b.mesh.geometry.dispose(); } };
  // parts: from createBatch({keep}). where: the matrix of the thing that breaks. push(centre, velocity) sets how each part flies.
  function shatter(parts, where, push, share = 1) {
    const list = parts.filter((p) => { p.geo.computeBoundingBox(); p.size ||= p.geo.boundingBox.getSize(new THREE.Vector3()).length(); return p.size > 0.45; }); const step = Math.max(1, list.length * share / 45);
    for (let i = 0; i < list.length; i += step) { const p = list[Math.floor(i)], B = createBatch(), g = new THREE.Group(), geo = p.geo.clone(); geo.computeBoundingBox(); geo.boundingBox.getCenter(v); geo.translate(-v.x, -v.y, -v.z); B.add(p.mat, geo, null, { ...p.o, own: p.o.own === 'part' ? true : p.o.own }); const mesh = B.meshes(mats, g)[0]; M.copy(where).multiply(p.m).multiply(new THREE.Matrix4().makeTranslation(v.x, v.y, v.z)); M.decompose(mesh.position, mesh.quaternion, mesh.scale); root.add(mesh);
      geo.computeBoundingBox(); const s = geo.boundingBox.getSize(new THREE.Vector3()).multiply(mesh.scale).multiplyScalar(0.5), vel = new THREE.Vector3(), spin = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(7); push(mesh.position, vel, spin); add({ mesh, p: mesh.position, r: mesh.quaternion, half: s, vel, spin, life: 26 + Math.random() * 10 }); }
  }
  function stones(x, y, z, many, spread, speed, size = 0.5, dir = null, life = 22) { many = Math.round(many * [0.4, 0.7, 1, 1.4][level]); for (let i = 0; i < many; i++) { const s = size * (0.35 + Math.random() ** 2 * 0.9), vel = new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed * 0.8, (Math.random() - 0.5) * speed); if (dir) vel.addScaledVector(dir, 0.5 + Math.random()); add({ kind: i % 3, s, p: new THREE.Vector3(x + (Math.random() - 0.5) * spread[0], y + (Math.random() - 0.5) * spread[1], z + (Math.random() - 0.5) * spread[2]), r: new THREE.Quaternion().random(), half: new THREE.Vector3(s, s, s).multiplyScalar(0.38), vel, spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(12), life: life * (0.7 + Math.random() * 0.6) }); } }
  function update(dt) {
    dt = Math.min(dt, 0.05); for (const m of stoneMeshes) m.count = 0;
    for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.age = (b.age || 0) + dt; if (b.age > b.life + 2) { drop(b); bits.splice(i, 1); continue; }
      if (b.rest < 0.4) { b.vel.y -= 16 * dt; const steps = b.vel.length() * dt > 0.4 ? 2 : 1; for (let k = 0; k < steps; k++) { b.p.addScaledVector(b.vel, dt / steps); wallOff(b); } const sp = b.spin.length(); if (sp > 0.01) { q.setFromAxisAngle(a.copy(b.spin).multiplyScalar(1 / sp), sp * dt); b.r.premultiply(q); }
        // how far the part reaches down, the way it is turned now
        let low = 0; for (const [axis, h] of [[v.set(1, 0, 0), b.half.x], [new THREE.Vector3(0, 1, 0), b.half.y], [new THREE.Vector3(0, 0, 1), b.half.z]]) low += Math.abs(axis.applyQuaternion(b.r).y) * h;
        const floor = floorAt(world, b.p.x, b.p.z, b.p.y - low + 0.4); if (b.p.y - low < floor) { b.p.y = floor + low; const hit = -b.vel.y; if (hit > 3.5 && !b.landed) { b.landed = true; onLand(b, hit); } b.vel.y = hit > 1.2 ? hit * 0.28 : 0; b.vel.x *= 0.72; b.vel.z *= 0.72; b.spin.multiplyScalar(0.62); settle(b, dt); if (Math.abs(b.vel.y) < 0.5 && Math.hypot(b.vel.x, b.vel.z) < 0.25) b.rest += dt; else b.rest = 0; } }
      const sink = b.age > b.life ? (b.age - b.life) * b.half.length() * 0.7 : 0; if (b.mesh) { b.mesh.position.copy(b.p); if (sink) { b.mesh.position.y -= sink; b.p.y = b.mesh.position.y + sink; } } else { const m = stoneMeshes[b.kind]; if (m.count < m.instanceMatrix.count) { M.compose(v.set(b.p.x, b.p.y - sink, b.p.z), b.r, a.setScalar(b.s)); m.setMatrixAt(m.count++, M); } } }
    for (const m of stoneMeshes) m.instanceMatrix.needsUpdate = true;
  }
  // Long, flat parts end up lying on their widest side.
  function settle(b, dt) { const h = b.half, least = h.x < h.y && h.x < h.z ? 0 : h.y < h.z ? 1 : 2; if (b.s) return; v.set(+(least === 0), +(least === 1), +(least === 2)).applyQuaternion(b.r); if (v.y < 0) v.negate(); q.setFromUnitVectors(v, UP); b.r.slerp(q.multiply(b.r), Math.min(1, dt * 9)); }
  function wallOff(b) { for (const o of near(world, b.p.x, b.p.z).boxes) if (b.p.x > o.x0 && b.p.x < o.x1 && b.p.z > o.z0 && b.p.z < o.z1 && b.p.y < o.y1 - 0.25 && b.p.y > o.y0) { const s = [b.p.x - o.x0, o.x1 - b.p.x, b.p.z - o.z0, o.z1 - b.p.z], i = s.indexOf(Math.min(...s)); if (i < 2) { b.p.x = i ? o.x1 : o.x0; b.vel.x *= -0.3; } else { b.p.z = i === 3 ? o.z1 : o.z0; b.vel.z *= -0.3; } } }
  void box; return { shatter, stones, update, clear() { for (const b of bits.splice(0)) drop(b); }, set onLand(f) { onLand = f; }, get count() { return bits.length; } };
}
