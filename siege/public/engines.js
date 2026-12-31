// The castle's weapons and the attackers' machines, with parts that move and come apart.
import * as THREE from '/tumble/three/three.module.js';
import { createBatch, roundBox, rubbleStone, slab, tube, beam, place } from './build.js';
const { S, PLACES, WALK, GATEHOUSE, height, ladderZ, clamp, angle } = Shared, lerp = (a, b, k) => a + (b - a) * k;
const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };

export function createEngines(scene, mats) {
  const root = new THREE.Group(); scene.add(root); mats.oil ||= new THREE.MeshStandardMaterial({ color: '#120c06', roughness: 0.08, metalness: 0.2, envMapIntensity: 1.6 }); mats.rope ||= Object.assign(mats.hay.clone(), {}); mats.rope.color.set('#a08a5c'); mats.hideCloth ||= Object.assign(mats.cloth.clone(), {}); mats.hideCloth.color.set('#6a4a30');
  const part = (parent, f, keep = false) => { const B = createBatch({ keep }), g = new THREE.Group(); f(B); B.meshes(mats, g); parent.add(g); g.parts = B.parts; return g; };
  const wood = (B, a, b, w, h = w, o = {}) => beam(B, 'planks', a, b, w, h, { tint: '#b7a58e', ...o }), iron = (B, x, y, z, w, h, d, o = {}) => B.add('iron', roundBox(w, h, d, 0.012), place(x, y, z, o));
  function wheel(B, x, y, z, r, w = 0.14) { B.add('planks', tube(r, r, w, 22).clone().rotateZ(Math.PI / 2), place(x, y, z), { own: true, tint: '#a8957c' }); B.add('iron', new THREE.TorusGeometry(r, 0.035, 6, 26).rotateY(Math.PI / 2), place(x, y, z)); B.add('iron', tube(0.1, 0.1, w + 0.1, 10).clone().rotateZ(Math.PI / 2), place(x, y, z)); for (let i = 0; i < 3; i++) B.add('planks', roundBox(w + 0.05, r * 1.8, 0.1, 0.02), place(x, y, z, { rx: i * Math.PI / 3 }), { tint: '#8d7a62' }); }

  // ---------- Ballistae and mounted crossbows ----------
  const weapons = new Map();
  function weapon(q, big) {
    const k = big ? 1 : 0.62, H = S.mount.high - 0.12, g = new THREE.Group(); g.position.set(q.x, q.y, q.z); root.add(g);
    part(g, (B) => { if (big) { for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.785; wood(B, [Math.sin(a) * 0.75, 0.05, Math.cos(a) * 0.75], [0, H - 0.35, 0], 0.16); } for (const u of [0, 1]) wood(B, u ? [-0.65, 0.14, 0] : [0, 0.14, -0.65], u ? [0.65, 0.14, 0] : [0, 0.14, 0.65], 0.14); } else { for (let i = 0; i < 3; i++) { const a = i * 2.094; wood(B, [Math.sin(a) * 0.4, 0.04, Math.cos(a) * 0.4], [0, H - 0.3, 0], 0.09); } } B.add('iron', tube(0.13 * k + 0.03, 0.17 * k + 0.03, 0.4, 14), place(0, H - 0.3, 0)); });
    const turn = new THREE.Group(), tip = new THREE.Group(); turn.position.y = H; g.add(turn); turn.add(tip);
    const L = big ? 1.35 : 0.85, back = big ? -0.75 : -0.5;
    part(tip, (B) => { for (const e of [-1, 1]) wood(B, [e * 0.085 * k, 0, back], [e * 0.085 * k, 0, L], 0.1 * k, 0.16 * k + 0.02); iron(B, 0, 0.02, L * 0.6, 0.3 * k, 0.2 * k, 0.1); iron(B, 0, -0.02, 0, 0.3 * k, 0.2 * k, 0.22);
      for (const e of [-1, 1]) { B.add('rope', tube(0.1 * k, 0.1 * k, 0.44 * k, 12), place(e * 0.27 * k, 0.02, L * 0.72)); B.add('iron', tube(0.13 * k, 0.13 * k, 0.05, 12), place(e * 0.27 * k, 0.25 * k, L * 0.72)); B.add('iron', tube(0.13 * k, 0.13 * k, 0.05, 12), place(e * 0.27 * k, -0.21 * k, L * 0.72)); } wood(B, [-0.44 * k, 0.29 * k, L * 0.72], [0.44 * k, 0.29 * k, L * 0.72], 0.18 * k, 0.08 * k); wood(B, [-0.44 * k, -0.25 * k, L * 0.72], [0.44 * k, -0.25 * k, L * 0.72], 0.18 * k, 0.08 * k);
      B.add('iron', tube(0.05, 0.05, 0.42 * k + 0.12, 10).clone().rotateZ(Math.PI / 2), place(0, -0.02, back + 0.12)); for (const e of [-1, 1]) for (let i = 0; i < 2; i++) wood(B, [e * (0.25 * k + 0.04), -0.02 - (i ? 0 : 0.24 * k), back + 0.12 - (i ? 0.24 * k : 0)], [e * (0.25 * k + 0.04), -0.02 + (i ? 0 : 0.24 * k), back + 0.12 + (i ? 0.24 * k : 0)], 0.05, 0.05, { round: 6 }); });
    const arms = [-1, 1].map((e) => { const a = part(tip, (B) => { const pts = [[0, 0, 0], [0.34, 0, 0.05], [0.66, 0, 0.02], [0.95, 0, -0.06]]; for (let i = 0; i < 3; i++) wood(B, pts[i].map((v) => v * k), pts[i + 1].map((v) => v * k), (0.13 - i * 0.025) * k, (0.12 - i * 0.02) * k, { round: 7 }); iron(B, 0.95 * k, 0, -0.06 * k, 0.06, 0.1 * k, 0.06); }); a.position.set(e * 0.27 * k, 0.02, L * 0.72); if (e < 0) a.scale.x = -1; return a; });
    const strings = [0, 1].map(() => { const m = new THREE.Mesh(tube(0.012, 0.012, 1, 5).clone().rotateX(Math.PI / 2), mats.rope); tip.add(m); return m; });
    const bolt = part(tip, (B) => boltParts(B, big ? 1.5 : 0.75, big ? 0.03 : 0.014)); bolt.position.set(0, 0.11 * k, big ? 0.55 : 0.35);
    const A = new THREE.Vector3(), N = new THREE.Vector3(); let shownYaw = 0, shownPitch = 0;
    return { q, big, group: g, tip, firedAt: -9, yaw: 0, pitch: 0, hp: 100, update(now, dt) {
      const dead = this.hp <= 0, K = 1 - Math.exp(-dt * 12); shownYaw += angle(this.yaw - shownYaw) * K; shownPitch += ((dead ? -0.5 : this.pitch) - shownPitch) * K; turn.rotation.y = shownYaw; tip.rotation.set(-shownPitch, 0, dead ? 0.35 : 0); const since = now - this.firedAt, load = big ? 3.6 : 0.16, pull = dead ? 0 : since < 0.05 ? 1 - since / 0.05 : ease((since - (big ? 1.1 : 0.06)) / load);
      for (const [i, a] of arms.entries()) a.rotation.y = (i ? 1 : -1) * (0.18 + pull * 0.62); bolt.visible = pull > 0.96; tip.position.z = since < 0.35 ? -Math.sin(Math.min(1, since / 0.35) * Math.PI) * 0.07 * k : 0; N.set(0, 0.07 * k, lerp(L * 0.6, back + 0.35, pull));
      for (const [i, s] of strings.entries()) { A.set(0.95 * k, 0, -0.06 * k); if (!i) A.x *= -1; A.applyAxisAngle(UP, arms[i].rotation.y).add(arms[i].position); s.position.copy(A).add(N).multiplyScalar(0.5); s.scale.z = A.distanceTo(N); s.quaternion.setFromUnitVectors(FWD, A.sub(N).normalize()); s.visible = !dead; } } };
  }
  const UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1);
  for (const q of PLACES.ballistae) weapons.set(q.id, weapon(q, true)); for (const q of PLACES.crossbows) weapons.set(q.id, weapon(q, false));

  // ---------- Cauldrons ----------
  const pots = new Map(PLACES.oils.map((o) => {
    const g = new THREE.Group(); g.position.set(o.x, GATEHOUSE, 1.1); root.add(g);
    part(g, (B) => { for (const e of [-1, 1]) { wood(B, [e * 0.72, 0, 0], [e * 0.72, 1.5, 0], 0.13); wood(B, [e * 0.72, 0, -0.5], [e * 0.72, 0.8, 0], 0.09); iron(B, e * 0.72, 1.36, 0, 0.18, 0.12, 0.18); } for (let i = 0; i < 5; i++) wood(B, [-0.4 + i * 0.05, 0.05 + (i % 2) * 0.09, -0.3 + i * 0.14], [0.4 - i * 0.06, 0.06 + (i % 2) * 0.09, 0.25 - i * 0.12], 0.09, 0.09, { round: 7, tint: '#4a3a2c' }); });
    const pot = new THREE.Group(); pot.position.y = 1.34; g.add(pot);
    part(pot, (B) => { const pts = [[0.02, -0.98], [0.2, -0.95], [0.38, -0.82], [0.47, -0.6], [0.47, -0.36], [0.42, -0.2], [0.46, -0.14], [0.43, -0.13], [0.38, -0.2], [0.4, -0.4], [0.3, -0.75], [0.01, -0.85]].map((p) => new THREE.Vector2(...p)), l = new THREE.LatheGeometry(pts, 28); B.add('iron', l, null, { tint: '#6b6b70' }); for (const e of [-1, 1]) wood(B, [e * 0.46, -0.32, 0], [e * 0.62, 0, 0], 0.05, 0.05, { round: 6 }); B.add('iron', tube(0.045, 0.045, 1.5, 9).clone().rotateZ(Math.PI / 2), place(0, 0, 0)); wood(B, [0.62, 0, 0], [0.62, 0.1, -0.7], 0.06); });
    const top = new THREE.Mesh(new THREE.CircleGeometry(0.4, 24).rotateX(-Math.PI / 2), mats.oil); top.position.y = -0.27; pot.add(top); return [o.id, { o, pot, top, pouredAt: -99, readyAt: 0, update(now) { const t = now - this.pouredAt, k = t < 0.7 ? ease(t / 0.7) : t < 1.7 ? 1 : 1 - ease((t - 1.7) / 1.2); this.pouring = t > 0.35 && t < 1.7; pot.rotation.x = k * 1.75; top.visible = t > 3 || t < 0.5; top.position.y = -0.27 - 0.3 * clamp((this.readyAt - now) / S.oil.heat); } }];
  }));

  // ---------- The ram ----------
  function ram() {
    const g = new THREE.Group(); root.add(g);
    const frame = part(g, (B) => {
      for (const e of [-1, 1]) { wood(B, [e * 0.95, 0.62, -2.2], [e * 0.95, 0.62, 2.2], 0.2, 0.24); wood(B, [e * 0.95, 1.95, -2.25], [e * 0.95, 1.95, 2.25], 0.16, 0.18); for (const z of [-2, -0.7, 0.7, 2]) wood(B, [e * 0.95, 0.6, z], [e * 0.95, 1.95, z], 0.15); for (const z of [-2, 0.7]) wood(B, [e * 0.95, 0.7, z], [e * 0.95, 1.85, z + 1.2], 0.1); }
      for (const z of [-2.1, 0, 2.1]) { wood(B, [-1, 0.62, z], [1, 0.62, z], 0.16); for (const e of [-1, 1]) wood(B, [e * 1.02, 1.95, z], [0, 2.75, z], 0.13); wood(B, [-0.9, 1.98, z], [0.9, 1.98, z], 0.12); } wood(B, [0, 2.76, -2.4], [0, 2.76, 2.4], 0.14);
      for (const e of [-1, 1]) for (let i = 0; i < 12; i++) B.add('planks', roundBox(0.38, 0.05, 1.42, 0.015).clone().rotateY(Math.PI / 2), place(e * 0.62, 2.4 + (i % 2) * 0.015, -2.2 + i * 0.4, { rz: -e * 0.665 }), { own: true, tint: ['#8d7d68', '#7c6c58', '#9a8a72'][i % 3] });
      for (const e of [-1, 1]) for (const [z, w, s] of [[-1.3, 1.5, 0.3], [0.5, 1.7, 0.1], [1.7, 1.1, 0.35]]) B.add('hideCloth', roundBox(1.05, 0.035, w, 0.016), place(e * (0.6 + s * 0.2), 2.45 - s * 0.14, z, { rz: -e * 0.665, ry: s * 0.4 }), { own: true });
      for (const e of [-1, 1]) for (const z of [-1.5, 1.5]) wheel(B, e * 1.18, 0.46, z, 0.46);
    }, true);
    const log = part(g, (B) => { wood(B, [0, 0, -2.3], [0, 0, 2.1], 0.4, 0.44, { round: 14, tint: '#8a7357' }); B.add('iron', new THREE.ConeGeometry(0.24, 0.6, 12).rotateX(Math.PI / 2), place(0, 0, 2.5)); B.add('iron', tube(0.27, 0.25, 0.34, 14).clone().rotateX(Math.PI / 2), place(0, 0, 2.05)); for (const z of [-1.4, 0, 1.3]) B.add('iron', tube(0.235, 0.235, 0.09, 14).clone().rotateX(Math.PI / 2), place(0, 0, z)); }, true); log.position.y = 1.15;
    const ropes = [-1.4, 1.3].flatMap((z) => [-1, 1].map((e) => { const m = new THREE.Mesh(tube(0.02, 0.02, 1, 5).clone(), mats.rope); m.userData = { z, e }; g.add(m); return m; })), a = new THREE.Vector3(), b = new THREE.Vector3();
    return { group: g, parts: [...frame.parts, ...log.parts.map((p) => ({ ...p, m: new THREE.Matrix4().makeTranslation(0, 1.15, 0).multiply(p.m) }))], hitAt: -9, update(now) { const t = now - this.hitAt, swing = t < 0 || t > 1.6 ? 0 : t < 0.35 ? lerp(-0.75, 0.85, (t / 0.35) ** 2) : 0.85 * Math.exp(-(t - 0.35) * 2.4) * Math.cos((t - 0.35) * 4.4); const pre = t > 1.6 ? 0 : 0; log.position.z = swing + pre; log.position.y = 1.15 + swing * swing * 0.1; for (const r of ropes) { a.set(r.userData.e * 0.25, 1.95, r.userData.z); b.set(r.userData.e * 0.18, log.position.y + 0.12, r.userData.z + log.position.z); r.position.copy(a).add(b).multiplyScalar(0.5); r.scale.y = a.distanceTo(b); r.quaternion.setFromUnitVectors(UP, a.sub(b).normalize()); } } };
  }
  // ---------- The catapult ----------
  function catapult() {
    const g = new THREE.Group(); root.add(g);
    const frame = part(g, (B) => {
      for (const e of [-1, 1]) { wood(B, [e * 0.85, 0.55, -2.1], [e * 0.85, 0.55, 1.7], 0.24, 0.28); wood(B, [e * 0.85, 0.6, 0.6], [e * 0.85, 2.35, 0.6], 0.22); wood(B, [e * 0.85, 0.6, 1.6], [e * 0.85, 2.1, 0.65], 0.15); wood(B, [e * 0.85, 0.6, -0.7], [e * 0.85, 1.9, 0.55], 0.13); for (const z of [-1.5, 1.2]) wheel(B, e * 1.12, 0.48, z, 0.48, 0.15); B.add('iron', tube(0.24, 0.24, 0.09, 14).clone().rotateZ(Math.PI / 2), place(e * 1, 1, 0.1)); }
      for (const z of [-2, -0.9, 1.6]) wood(B, [-0.95, 0.55, z], [0.95, 0.55, z], 0.18); wood(B, [-1, 2.3, 0.6], [1, 2.3, 0.6], 0.26, 0.24); B.add('hideCloth', tube(0.2, 0.2, 1, 12).clone().rotateZ(Math.PI / 2), place(0, 2.24, 0.42)); B.add('rope', tube(0.2, 0.2, 1.7, 14).clone().rotateZ(Math.PI / 2), place(0, 1, 0.1)); B.add('planks', tube(0.09, 0.09, 1.95, 9).clone().rotateZ(Math.PI / 2), place(0, 0.85, -1.9), { tint: '#8a7357' }); for (const e of [-1, 1]) for (let i = 0; i < 2; i++) wood(B, [e * 1.02, 0.85 - (i ? 0 : 0.42), -1.9 - (i ? 0.42 : 0)], [e * 1.02, 0.85 + (i ? 0 : 0.42), -1.9 + (i ? 0.42 : 0)], 0.05, 0.05, { round: 6 });
    }, true);
    const arm = part(g, (B) => { wood(B, [0, -0.25, 0], [0, 2.85, 0], 0.2, 0.17); for (const y of [0.6, 1.2, 1.8, 2.4]) B.add('rope', tube(0.135, 0.135, 0.14, 10), place(0, y, 0)); B.add('planks', new THREE.SphereGeometry(0.42, 18, 8, 0, 6.283, Math.PI / 2, Math.PI / 2).rotateX(Math.PI / 2), place(0, 3.1, 0.26), { own: true, tint: '#8d7a62' }); B.add('iron', new THREE.TorusGeometry(0.42, 0.03, 6, 22), place(0, 3.1, 0.26)); }, true); arm.position.set(0, 1, 0.1);
    const stone = new THREE.Mesh(rubbleStone(3), mats.block); stone.scale.setScalar(0.72); stone.position.set(0, 3.1, 0.3); arm.add(stone); stone.castShadow = true;
    return { group: g, parts: [...frame.parts, ...arm.parts.map((p) => ({ ...p, m: new THREE.Matrix4().compose(new THREE.Vector3(0, 1, 0.1), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -1.2), new THREE.Vector3(1, 1, 1)).multiply(p.m) }))], hurledAt: -9, update(now) { const t = now - this.hurledAt, down = -1.42; arm.rotation.x = t < 0.2 ? down : t < 0.45 ? lerp(down, 0.02, ((t - 0.2) / 0.25) ** 2) : t < 1.4 ? 0.02 - Math.abs(Math.sin((t - 0.45) * 9)) * 0.12 * Math.exp(-(t - 0.45) * 4) : lerp(0, down, ease((t - 1.6) / 5)); stone.visible = t < 0.45 || t > 8; g.rotation.x = t > 0.42 && t < 0.9 ? -Math.sin((t - 0.42) / 0.48 * Math.PI) * 0.035 : 0; } };
  }
  const R = ram(), C = catapult(); C.group.position.set(PLACES.catapult.x, height(PLACES.catapult.x, PLACES.catapult.z), PLACES.catapult.z);

  // ---------- Ladders ----------
  const LONG = Math.hypot(8.4, ladderZ(0) - ladderZ(8)); const ladder = () => { const g = part(root, (B) => { for (const e of [-1, 1]) wood(B, [e * 0.32, -0.1, 0], [e * 0.32, LONG + 0.3, 0], 0.09, 0.1, { round: 8, tint: '#9a8766' }); for (let i = 0; i < 21; i++) wood(B, [-0.36, 0.3 + i * 0.4, 0], [0.36, 0.3 + i * 0.4, 0], 0.055, 0.055, { round: 7, tint: '#a8957c' }); }); g.visible = false; return g; };
  const LEAN = Math.atan2(ladderZ(0) - ladderZ(8), 8);
  const ladders = PLACES.ladders.map((x, i) => ({ i, mesh: ladder(), up: false, at: -9, downAt: -99, update(now) { const m = this.mesh; m.position.set(x, 0, ladderZ(0)); if (this.up) { m.visible = true; const k = clamp((now - this.at) / 0.8); m.rotation.x = lerp(1.35, -LEAN, 1 - (1 - k) ** 2 * 1) + (k < 1 ? 0 : Math.sin((now - this.at - 0.8) * 24) * 0.02 * Math.exp(-(now - this.at - 0.8) * 6)); } else { const t = now - this.downAt; m.visible = t < 7; m.rotation.x = Math.min(1.5, -LEAN + 0.08 * t + t * t * 0.75); if (t > 5) m.position.y = -(t - 5) * 0.2; } } }));
  const carried = [ladder(), ladder()], cA = new THREE.Vector3();
  // two people carry a ladder between them: a and b are where they are
  function carry(pairs) { carried.forEach((m, i) => { const p = pairs[i]; m.visible = !!p; if (!p) return; const [a, b] = p; cA.set(a.x - b.x, a.y - b.y, a.z - b.z); if (cA.lengthSq() < 0.7) cA.set(Math.sin(a.yaw || 0), 0, Math.cos(a.yaw || 0)); cA.normalize(); m.position.set((a.x + b.x) / 2, (a.y + b.y) / 2 + 1.18, (a.z + b.z) / 2).addScaledVector(cA, -LONG / 2); m.quaternion.setFromUnitVectors(UP, cA); }); }
  void slab; void WALK;
  return { root, weapons, pots, ram: R, cat: C, ladders, carry, update(now, dt) { for (const w of weapons.values()) w.update(now, dt); for (const p of pots.values()) p.update(now); R.update(now); C.update(now); for (const l of ladders) l.update(now); } };
}
export function boltParts(B, long, r, o = {}) { B.add('planks', tube(r, r, long, 7).clone().rotateX(Math.PI / 2), place(0, 0, 0), { own: true, tint: o.tint || '#a08c6c' }); B.add('iron', new THREE.ConeGeometry(r * 2.6, r * 11, 4).rotateX(Math.PI / 2), place(0, 0, long / 2 + r * 4)); for (let i = 0; i < 3; i++) B.add('planks', roundBox(r * 0.4, r * 5, long * 0.16, r * 0.1), place(Math.sin(i * 2.094) * r * 2.6, Math.cos(i * 2.094) * r * 2.6, -long * 0.42, { rz: -i * 2.094 }), { tint: '#5c5040' }); }
