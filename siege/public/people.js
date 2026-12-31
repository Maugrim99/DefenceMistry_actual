// Everyone on the field: heroes, soldiers and the fallen, drawn where the server says they were a moment ago.
import * as THREE from '/tumble/three/three.module.js';
import { createFighter, shapeOf, B } from './fighters.js';
import { createMotion } from './motion.js';
const { KINDS, floorAt, angle, clamp } = Shared, lerp = (a, b, k) => a + (b - a) * k, SOLDIERS = ['sword', 'spear', 'bowman'], V = new THREE.Vector3();

export function createPeople(scene, world, effects, level, colors) {
  const all = new Map(), fallen = [], spare = new Map(), MOST = [6, 10, 16, 24][level]; let frame = 0;
  const floor = (x, z, y) => floorAt(world, x, z, y + 0.1);
  function take(kit, variant, team, size) { const key = `${kit}${variant}${team}`, l = spare.get(key), f = l && l.pop(); if (f) { f.motion.revive(); f.fighter.setFar(0); f.fighter.root.scale.setScalar(size); f.fighter.root.visible = true; return f; } const fighter = createFighter(kit, variant, colors[team], { size }); scene.add(fighter.root); return { key, fighter, motion: createMotion(fighter) }; }
  function give(a) { a.look.fighter.root.visible = false; for (const s of a.stuck || []) s.removeFromParent(); const l = spare.get(a.look.key) || []; if (l.length > 5) { scene.remove(a.look.fighter.root); a.look.fighter.dispose(); } else { l.push(a.look); spare.set(a.look.key, l); } }
  function make(id, kit, variant, team, size, hero) { const a = { id, kit, team, hero, look: take(kit, variant, team, size), snaps: [], p: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, grounded: true, floor: null }, hp: 100, flags: 1, stuck: [], fresh: true, step: 0 }; a.p.floor = (x, z, y = a.p.y) => floor(x, z, y); all.set(id, a); return a; }
  const remove = (id) => { const a = all.get(id); if (a) { all.delete(id); give(a); } };
  // One line about someone from the server. t: when it was true
  function put(t, r, soldier, teamOf) {
    const [id, x, y, z, yaw, pitch, flags, hp, kind, size = 1] = r, kit = soldier ? SOLDIERS[kind >> 2] : KINDS[kind], variant = soldier ? kind & 3 : 0, team = teamOf(id, flags); let a = all.get(id); if (a && (a.kit !== kit || a.team !== team)) { remove(id); a = null; } if (!a) a = make(id, kit, variant, team, size, !soldier); a.hp = hp; a.seen = t;
    if (soldier && flags & 4 && !(a.flags & 4)) a.look.motion.act('swing', 0.6); a.flags = flags; const l = a.snaps[a.snaps.length - 1]; if (l && Math.hypot(l.x - x, l.z - z) + Math.abs(l.y - y) > 5) a.snaps.length = 0; a.snaps.push({ t, x, y, z, yaw, pitch }); if (a.snaps.length > 14) a.snaps.shift();
  }
  const forget = (t, soldier) => { for (const a of all.values()) if (a.hero === !soldier && !a.mine && a.seen < t) remove(a.id); };
  function where(a, t) { const s = a.snaps; let i = s.length - 1; while (i > 0 && s[i].t > t) i--; const p = s[i], q = s[i + 1] || p, k = q === p ? 0 : clamp((t - p.t) / (q.t - p.t)); return { x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), z: lerp(p.z, q.z, k), yaw: p.yaw + angle(q.yaw - p.yaw) * k, pitch: lerp(p.pitch, q.pitch, k) }; }
  function update(now, wall, dt, cam, me, onStep) {
    frame++; let n = 0;
    for (const a of all.values()) {
      if (a.mine) { a.look.motion.update(a.p, dt, wall, a.eye); continue; } if (!a.snaps.length) continue; const w = where(a, now - (a.hero ? 0.1 : 0.2)), p = a.p, k = 1 - Math.exp(-12 * dt); if (a.fresh) { a.fresh = false; Object.assign(p, w); }
      const vx = (w.x - p.x) / Math.max(dt, 0.004), vz = (w.z - p.z) / Math.max(dt, 0.004); if (Math.hypot(vx, vz) < 14) { p.vx = lerp(p.vx, vx, k); p.vz = lerp(p.vz, vz, k); } const air = !(a.flags & 1); if (p.grounded === false && !air) a.look.motion.land(0.5); Object.assign(p, w, { grounded: !air, climbing: a.flags & 8, drawing: a.flags & 2 ? 1 : 0, block: a.flags & 4 && a.hero ? 1 : 0 });
      V.set(p.x - cam.position.x, p.y + 1 - cam.position.y, p.z - cam.position.z); const d = V.length(), often = d < 16 ? 1 : d < 34 ? 2 : 3; a.d = d; a.wait = (a.wait || 0) + dt; const f = a.look.fighter; f.mesh.castShadow = d < [14, 26, 45, 90][level]; f.setFar(d < [3, 5, 9, 16][level] ? 0 : d < [9, 15, 24, 45][level] ? 1 : 2); if ((frame + n++) % often) { f.root.position.set(p.x, p.y, p.z); continue; } a.look.motion.update(p, a.wait, wall); a.wait = 0;
      const st = Math.floor(a.look.motion.s.walk / Math.PI); if (st !== a.step) { a.step = st; if (d < 22 && !air) onStep(p, d, a); }
    }
    for (let i = fallen.length - 1; i >= 0; i--) { const c = fallen[i]; c.t += dt; if (c.t < 2.6 || c.look.motion.s.dead.air) c.look.motion.update(c.p, dt, wall); else if (c.t > c.life) { c.look.fighter.root.position.y -= dt * 0.35; if (c.t > c.life + 1.6) { give(c); fallen.splice(i, 1); } } } void me;
  }
  // Someone dies: the body stays for a while.
  function die(id, dx, dz, wall) { const a = all.get(id); if (!a) return null; all.delete(id); const f = a.look.fighter; f.setFar(1); f.mesh.castShadow = level > 0; a.look.motion.s.act = null; a.look.motion.die(a.p, dx, dz, wall); for (const n of ['head', 'neck']) f.bones[B[n]].scale.setScalar(1); a.t = 0; a.life = 14 + Math.random() * 8; fallen.push(a); if (fallen.length > MOST) { const o = fallen.shift(); give(o); } return a; }
  // An arrow left in someone.
  function pin(id, x, y, z, v) { const a = all.get(id) || fallen.find((q) => q.id === id); if (!a || a.mine || a.stuck.length > 3) return; const m = new THREE.Mesh(effects.arrowGeo, scene.userData.shaft), b = a.look.fighter.bones[B[y - a.p.y > 1.45 ? 'head' : y - a.p.y > 0.95 ? 'chest' : 'hips']]; b.updateWorldMatrix(true, false); m.position.set(x, y, z); V.set(v.x, v.y, v.z).normalize(); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), V); m.position.addScaledVector(V, 0.16); b.attach(m); a.stuck.push(m); }
    // Built while the castle loads, or the first of each kind would make the picture stop for a moment.
  async function ready() { for (const [kit, n] of [['knight', 1], ['archer', 1], ['wizard', 1], ['sword', 4], ['spear', 4], ['bowman', 4]]) for (let v = 0; v < n; v++) for (const far of [0, 1, 2]) { shapeOf(kit, v, far); await new Promise((r) => setTimeout(r)); } }
  return { ready, all, fallen, put, forget, remove, make, update, die, pin, clear() { for (const id of [...all.keys()]) remove(id); for (const c of fallen.splice(0)) give(c); } };
}
