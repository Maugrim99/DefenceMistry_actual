// The players, drawn where the server says they were a moment ago. Our own is drawn from where we really are.
import * as THREE from '/tumble/three/three.module.js';
import { bodyMaterial } from './model.js';
import { shapeOf, skeleton } from './bodies.js';
import { createMotion } from './motion.js';
import { gun } from './guns.js';
const { WEAPONS, floorAt, angle, clamp } = Shared, lerp = (a, b, k) => a + (b - a) * k;
export const COLORS = ['#c8462f', '#3f78c9', '#3f9a55', '#d1a02f', '#8a55c0', '#2fa3a3', '#c9619a', '#7d8790', '#a86a35', '#6f9a2c'];

function createPerson(variant, color) {
  const mat = bodyMaterial(), bones = skeleton(), mesh = new THREE.SkinnedMesh(shapeOf('survivor', variant), mat), root = new THREE.Group(); mesh.add(bones[0]); bones[0].updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4()); mesh.castShadow = mesh.receiveShadow = true; mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.4); mat.userData.u.teamColor.value.set(color).lerp(new THREE.Color('#4c4840'), 0.55).multiplyScalar(0.5); mat.userData.u.dirt.value = 0.9; root.add(mesh);
  return { root, mesh, bones, u: mat.userData.u, setFar(far) { const g = shapeOf('survivor', variant, far); if (mesh.geometry !== g) mesh.geometry = g; }, dispose() { mat.dispose(); mesh.skeleton.dispose(); } };
}
export function createPeople(scene, world, mats, level) {
  const all = new Map(), fallen = [], floor = (x, z, y) => floorAt(world, x, z, y + 0.1);
  function make(id, variant = id) { const look = createPerson(variant % 8, COLORS[id % 10]), a = { id, look, motion: createMotion(look), snaps: [], p: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, grounded: true }, hp: 100, flags: 1, guns: {}, held: null, step: 0, fresh: true }; a.p.floor = (x, z, y = a.p.y) => floor(x, z, y); scene.add(look.root); all.set(id, a); return a; }
  // Puts a weapon in someone's hands.
  function give(a, kind, wall) { if (a.held && a.held.userData.kind === kind) return a.held; if (a.held) a.held.visible = false; if (!a.guns[kind]) { a.guns[kind] = gun(kind, mats); scene.add(a.guns[kind]); } a.held = a.guns[kind]; a.held.traverse((m) => { if (m.isMesh) m.castShadow = !a.mine; }); a.motion.swap(wall); return a.held; }
  function free(a) { scene.remove(a.look.root); for (const g of Object.values(a.guns)) scene.remove(g); a.look.dispose(); }
  const remove = (id) => { const a = all.get(id); if (a) { all.delete(id); free(a); } };
  function put(t, r, wall) { const [id, x, y, z, yaw, pitch, flags, hp, w] = r, a = all.get(id) || make(id); a.hp = hp; a.seen = t; a.flags = flags; if (a.mine) return a; give(a, WEAPONS[w] || 'pistol', wall); const l = a.snaps[a.snaps.length - 1]; if (l && Math.hypot(l.x - x, l.z - z) + Math.abs(l.y - y) > 5) a.snaps.length = 0; a.snaps.push({ t, x, y, z, yaw, pitch }); if (a.snaps.length > 14) a.snaps.shift(); return a; }
  const forget = (t) => { for (const a of all.values()) if (!a.mine && !a.show && a.seen < t) remove(a.id); };
  function update(now, wall, dt, cam, onStep) {
    for (const a of all.values()) {
      const p = a.p; if (a.mine || a.show) { a.motion.update(p, dt, wall, a.held, a.eye); continue; } const s = a.snaps; if (!s.length) continue; const t = now - 0.1; let i = s.length - 1; while (i > 0 && s[i].t > t) i--; const m = s[i], n = s[i + 1] || m, q = n === m ? 0 : clamp((t - m.t) / (n.t - m.t)), w = { x: lerp(m.x, n.x, q), y: lerp(m.y, n.y, q), z: lerp(m.z, n.z, q), yaw: m.yaw + angle(n.yaw - m.yaw) * q, pitch: lerp(m.pitch, n.pitch, q) }; if (a.fresh) { a.fresh = false; Object.assign(p, w); }
      const k = 1 - Math.exp(-12 * dt), vx = (w.x - p.x) / Math.max(dt, 0.004), vz = (w.z - p.z) / Math.max(dt, 0.004); if (Math.hypot(vx, vz) < 14) { p.vx = lerp(p.vx, vx, k); p.vz = lerp(p.vz, vz, k); } const air = !(a.flags & 1); if (p.grounded === false && !air) a.motion.land(0.5); Object.assign(p, w, { grounded: !air, aiming: a.flags & 2, sprint: a.flags & 4, drawing: a.held?.userData.kind === 'bow' && a.flags & 2 ? 1 : 0 }); a.d = Math.hypot(p.x - cam.position.x, p.y + 1 - cam.position.y, p.z - cam.position.z); a.look.setFar(a.d < [3, 6, 11, 18][level] ? 0 : a.d < [10, 18, 30, 50][level] ? 1 : 2); a.motion.update(p, dt, wall, a.held);
      const st = Math.floor(a.motion.s.walk / Math.PI); if (st !== a.step) { a.step = st; if (a.d < 20 && !air) onStep(p, a.d); }
    }
    for (const c of fallen) { c.t += dt; if (c.t < 2.5) c.motion.update(c.p, dt, wall, c.held); }
  }
  function die(id, dx, dz, wall) { const a = all.get(id); if (!a) return null; all.delete(id); a.motion.die(a.p, dx, dz, wall); a.mine = false; a.eye = null; a.t = 0; a.look.mesh.castShadow = level > 0; if (a.held) a.held.visible = false; fallen.push(a); if (fallen.length > 10) free(fallen.shift()); return a; }
  return { all, fallen, make, put, give, forget, remove, update, die, clear() { for (const id of [...all.keys()]) remove(id); for (const c of fallen.splice(0)) free(c); } };
}
