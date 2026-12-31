// How people move: walking with feet that find the ground, aiming, swinging, blocking, climbing, flinching and falling.
import * as THREE from '/tumble/three/three.module.js';
import { reach, clamp, smooth } from './model.js';
import { B, BONE } from './fighters.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), E = new THREE.Euler(), Q = (x, y = 0, z = 0, order = 'YXZ') => new THREE.Quaternion().setFromEuler(E.set(x, y, z, order));
const lerp = (a, b, k) => a + (b - a) * k, FWD = V(0, 0, 1), BACK = V(0, -0.35, -1), t1 = V(), t2 = V(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4();
// Where the hands go in each stance: position in the space of the chest, and how the hand is turned.
// (A turn of -π/2 about x points the forearm forwards and the weapon up.)
const P = {
  knight: { r: [V(-0.27, -0.2, 0.24), Q(-1.15, -0.1, 0.1)], l: [V(0.27, -0.13, 0.2), Q(-0.1, -0.85, 0)] },
  archer: { r: [V(-0.24, -0.36, 0.1), Q(-0.5)], l: [V(0.26, -0.3, 0.22), Q(-0.75, -0.2, 0.25)] },
  wizard: { r: [V(-0.3, -0.1, 0.26), Q(-1.5, 0, 0)], l: [V(0.24, -0.34, 0.16), Q(-0.8, -0.3, 0)] },
  spear: { r: [V(-0.24, -0.2, 0.2), Q(-1.35, 0, 0)], l: [V(0.26, -0.12, 0.2), Q(-0.1, -0.85, 0)] },
};
P.sword = P.knight; P.bowman = P.archer;
const mix = (a, b, k, pos, rot) => { pos.lerpVectors(a[0], b[0], k); rot.slerpQuaternions(a[1], b[1], k); };
// A sword stroke: raised over the shoulder, across the body, and back.
const SWING = [[0, V(-0.27, -0.2, 0.24), Q(-1.15, -0.1, 0.1)], [0.26, V(-0.34, 0.24, 0.02), Q(-2.5, 0.25, 0.25)], [0.52, V(-0.02, -0.02, 0.52), Q(-0.55, 0.75, 0.35)], [0.68, V(0.14, -0.26, 0.4), Q(0.15, 1.15, 0.3)], [1, V(-0.27, -0.2, 0.24), Q(-1.15, -0.1, 0.1)]];
const THRUST = [[0, P.spear.r[0], P.spear.r[1]], [0.3, V(-0.28, -0.12, -0.05), Q(-0.05, 0, 0)], [0.5, V(-0.16, -0.02, 0.52), Q(-0.02, 0.05, 0)], [1, P.spear.r[0], P.spear.r[1]]];
const CAST = [[0, P.wizard.r[0], P.wizard.r[1]], [0.25, V(-0.34, 0.12, 0.04), Q(-1.95, 0, 0)], [0.45, V(-0.16, 0.06, 0.52), Q(-0.75, 0, 0)], [1, P.wizard.r[0], P.wizard.r[1]]];
function along(keys, k, pos, rot) { for (let i = 1; i < keys.length; i++) if (k <= keys[i][0]) { const a = keys[i - 1], b = keys[i], t = smooth(0, 1, (k - a[0]) / (b[0] - a[0])); pos.lerpVectors(a[1], b[1], t); rot.slerpQuaternions(a[2], b[2], t); return; } }

export function createMotion(fighter) {
  const { bones, root, mesh, kit, u, size } = fighter, b = (n) => bones[B[n]], s = { walk: Math.random() * 6, stride: 0, lean: V(), hips: 0, act: null, actAt: 0, draw: 0, block: 0, flinch: V(), flinchV: V(), feet: [0, 0], land: 0, was: V(), flow: V(), yaw: 0, climb: 0, dead: null, turn: 0, crouch: 0 };
  const R = V(), RQ = new THREE.Quaternion(), L = V(), LQ = new THREE.Quaternion(), foot = V(), stance = P[kit];
  const strike = kit === 'spear' ? THRUST : kit === 'wizard' ? CAST : SWING;
  // p: {x, y, z, yaw, pitch, vx, vz (world), grounded, climbing, drawing, block, floor(x, z)}. eye: this is our own body, seen by this camera.
  function update(p, dt, now, eye = null) {
    if (s.dead) return fall(p, dt, now);
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw), f = p.vx * sin + p.vz * cos, side = p.vx * cos - p.vz * sin, speed = Math.hypot(f, side), ease = (k) => 1 - Math.exp(-k * dt);
    root.position.set(p.x, p.y, p.z); root.rotation.y = p.yaw;
    s.stride = lerp(s.stride, p.grounded ? Math.min(1.25, speed / 3.6) : 0.15, ease(10)); const dir = speed > 0.3 ? Math.atan2(side, Math.abs(f) < 0.01 ? 0.01 : f) : 0, long = 0.42 + 0.2 * s.stride; s.walk += speed * dt / (long * 2) * Math.PI * (speed > 0.2 ? 1 : 0);
    s.draw = lerp(s.draw, p.drawing || 0, ease(p.drawing ? 14 : 22)); s.block = lerp(s.block, p.block ? 1 : 0, ease(16)); s.climb = lerp(s.climb, p.climbing ? 1 : 0, ease(10));
    const k = s.act ? (now - s.actAt) / s.act.long : 1; if (k >= 1) s.act = null; const acting = s.act ? k : -1;
    // The hips rise and fall, and drop when the ground is uneven.
    const w = s.walk, g = s.stride, bob = Math.abs(Math.sin(w)) * 0.045 * g, breath = Math.sin(now * 1.7 + s.walk * 0) * 0.004; let low = 0; const spots = [];
    for (const i of [0, 1]) { const ph = w + (i ? Math.PI : 0), c = Math.cos(ph), sn = Math.sin(ph), x0 = i ? 0.1 : -0.1, swing = sn > 0 ? sn : 0, reachOut = c * long * 0.5 * Math.min(1, g * 1.4) * (sn > 0 ? 1 : 1), fx = x0 + Math.sin(dir) * reachOut, fz = Math.cos(dir) * reachOut + (g < 0.1 ? (i ? 0.06 : -0.05) : 0), wx = p.x + (fx * cos + fz * sin) * size, wz = p.z + (-fx * sin + fz * cos) * size; let up = p.grounded && p.floor && !p.climbing ? clamp((p.floor(wx, wz) - p.y) / size, -0.42, 0.42) : 0; s.feet[i] = lerp(s.feet[i], up, ease(18)); up = s.feet[i]; low = Math.min(low, up); spots.push([fx, up + swing * (0.1 + 0.1 * g) * Math.min(1, g * 3), fz, c, sn]); }
    s.hips = lerp(s.hips, low, ease(12)); s.land = Math.max(0, s.land - dt * 3.2); const crouch = 0.035 + 0.05 * g + s.land * 0.16 + (s.block * 0.05) + (acting >= 0 ? 0.03 : 0);
    s.flinchV.addScaledVector(s.flinch, -160 * dt).multiplyScalar(Math.exp(-13 * dt)); s.flinch.addScaledVector(s.flinchV, dt);
    const hips = b('hips'); hips.position.set(Math.sin(w) * 0.02 * g, 0.96 - crouch - bob * 0.5 + bob + s.hips + breath, -0.01 + 0.03 * g * Math.sign(f || 1)); const aimBow = (kit === 'archer' || kit === 'bowman') ? s.draw : 0, pitch = eye ? clamp(p.pitch * 0.25, -0.25, 0.15) : clamp(p.pitch || 0, -0.9, 0.9);
    const run = clamp(f * 0.035, -0.12, 0.2), body = aimBow * -1.15 + (kit === 'knight' || kit === 'sword' || kit === 'spear' ? 0.18 * (1 - s.block) : 0), hipTurn = clamp(speed > 0.4 && f > -0.5 ? dir * 0.35 : 0, -0.5, 0.5) + body * 0.4, strikeTurn = acting >= 0 ? (acting < 0.26 ? acting / 0.26 * 0.35 : acting < 0.6 ? lerp(0.35, -0.5, (acting - 0.26) / 0.34) : lerp(-0.5, 0, (acting - 0.6) / 0.4)) * -1 : 0;
    hips.quaternion.copy(Q(run * 0.5 + s.flinch.z * 0.3, hipTurn, -side * 0.012 + Math.sin(w) * 0.03 * g)); b('spine').quaternion.copy(Q(run * 0.5 - pitch * 0.3 + s.flinch.z, (body - hipTurn) * 0.5 + strikeTurn * 0.5 - Math.sin(w) * 0.05 * g, s.flinch.x - Math.sin(w) * 0.03 * g)); b('chest').quaternion.copy(Q(-pitch * 0.35 + run * 0.4 + breath * 2, (body - hipTurn) * 0.5 + strikeTurn * 0.5 - Math.sin(w) * 0.05 * g, s.flinch.x * 0.7));
    b('neck').quaternion.copy(Q(-pitch * 0.15 - run * 0.5, -body * 0.45 - strikeTurn * 0.5, 0)); b('head').quaternion.copy(Q(-pitch * 0.2 - run * 0.8 + s.flinch.z * 0.4, -body * 0.55 - strikeTurn * 0.4, aimBow * -0.12));
    // Legs.
    q1.copy(hips.quaternion).invert();
    for (const i of [0, 1]) { const [fx, fy, fz, c, sn] = spots[i], A = i ? 'L' : 'R'; let tx = fx, ty = fy + 0.1, tz = fz, tip = sn > 0 ? sn * 0.5 * g : -Math.max(0, c) * 0.18 * g + Math.max(0, -c) * 0.35 * g;
      if (!p.grounded && !p.climbing) { ty = 0.24 + (i ? 0.14 : 0); tz = i ? 0.14 : -0.12; tip = 0.5; } if (s.climb > 0.01) { const q = Math.sin(p.y * 5 + i * Math.PI); ty = lerp(ty, 0.3 + q * 0.17, s.climb); tz = lerp(tz, 0.2, s.climb); tx = lerp(tx, i ? 0.13 : -0.13, s.climb); }
      foot.set(tx, ty, tz).sub(hips.position).applyQuaternion(q1); t1.set(i ? 0.22 : -0.22, 0, 1).applyQuaternion(q1); reach(b('thigh' + A), b('shin' + A), foot, t1, -1, BONE.thigh, BONE.shin); b('foot' + A).quaternion.copy(b('thigh' + A).quaternion).multiply(b('shin' + A).quaternion).invert().multiply(q1.clone()).multiply(Q(tip, (i ? 0.18 : -0.18))); }
    // Arms.
    const lag = Math.sin(w) * g; R.copy(stance.r[0]); RQ.copy(stance.r[1]); L.copy(stance.l[0]); LQ.copy(stance.l[1]); R.z += lag * 0.05; R.y += Math.cos(w * 2) * 0.012 * g; L.z -= lag * 0.05; L.y += breath * 2;
    if (!stance.none && (kit === 'archer' || kit === 'bowman')) { R.z += lag * 0.09; if (s.draw > 0.01) { const pull = smooth(0.25, 1, s.draw), up = smooth(0, 0.35, s.draw); t1.set(0.1, 0.13, 0.56).applyEuler(E.set(0, 1.15, 0)); aim(L, LQ, t1, 0, up); t2.copy(t1).lerp(t1.set(-0.1, 0.17, 0.1), pull); R.lerp(t2, up); RQ.slerp(Q(-1.5, 1.15, 0), up); } }
    if (s.block > 0.01 && (kit === 'knight' || kit === 'sword' || kit === 'spear')) { L.lerp(t1.set(0.05, 0.02 + pitch * 0.12, 0.44), s.block); LQ.slerp(Q(-0.05 - pitch * 0.4, -1.5, 0), s.block); }
    if (acting >= 0) { along(strike, acting, R, RQ); if (kit !== 'wizard') R.y += pitch * 0.12; }
    if (s.climb > 0.01) for (const [pos, rot, i] of [[R, RQ, 0], [L, LQ, 1]]) { t1.set(i ? 0.16 : -0.16, 0.16 + Math.sin(p.y * 5 + (i ? 0 : Math.PI)) * 0.17, 0.32); pos.lerp(t1, s.climb); rot.slerp(Q(-1.9, 0, 0), s.climb); }
    if (eye) return ownArms(p, eye, now, acting, dt);
    t1.set(-0.5, -0.75, -0.55); if (aimBow > 0.3) t1.set(-0.9, 0.35, -0.6); reach(b('armR'), b('foreR'), wrist(R, RQ, -1), t1, 1, BONE.arm, BONE.fore, b('handR'), RQ); t1.set(0.55, -0.75, -0.5); reach(b('armL'), b('foreL'), wrist(L, LQ, 1), t1, 1, BONE.arm, BONE.fore, b('handL'), LQ);
    string(aimBow); cloth(p, dt, now, sin, cos);
  }
  const W1 = V(); const wrist = (to, q, k) => W1.set(k * 0.026, 0.09, 0).applyQuaternion(q).add(to); // the target is the handle; the arm ends at the wrist
  function aim(pos, rot, to, turn, k) { pos.lerp(to, k); rot.slerp(Q(-Math.PI / 2, 1.15 + turn, 0), k); }
  // The string follows the right hand while drawing.
  function string(k) { if (kit !== 'archer' && kit !== 'bowman') return; const st = b('string'), hand = b('handL'); st.scale.setScalar(1); if (k > 0.2) { root.updateWorldMatrix(false, true); t1.set(0.026, -0.09, 0).applyMatrix4(b('handR').matrixWorld); hand.worldToLocal(t1); st.position.set(0, clamp(t1.y - (0.17 - 0.09), 0, 0.62), 0); if (fighter.nocked !== true) fighter.nocked = true; } else { st.position.set(0, 0, 0); fighter.nocked = false; } }
  function cloth(p, dt, now, sin, cos) { const k = 1 - Math.exp(-5 * dt), wx = 0.8 * 0.14, wz = -0.35 * 0.14, bx = -p.vx * 0.075 + wx, bz = -p.vz * 0.075 + wz; t1.set(bx * cos - bz * sin, Math.min(0.28, Math.hypot(p.vx, p.vz) * 0.035) + (p.grounded ? 0 : 0.2), bx * sin + bz * cos); t1.z = Math.min(0.03, t1.z); s.flow.lerp(t1, k); u.flow.value.copy(s.flow); u.hurt.value = Math.max(0, u.hurt.value - dt * 4); }
  // Our own arms, held where the camera can see them.
  const OWN = { knight: { r: [V(0.27, -0.27, -0.48), Q(-0.5, 0.3, 0.1)], l: [V(-0.5, -0.8, -0.6), Q(0, 0, 0)] }, archer: { r: [V(0.2, -0.3, -0.34), Q(-0.2, 0, 0)], l: [V(-0.16, -0.27, -0.5), Q(0, 0, 0.35)] }, wizard: { r: [V(0.32, -0.5, -0.5), Q(-0.5, 0, 0.1)], l: [V(-0.26, -0.36, -0.4), Q(-0.2, 0, 0)] } };
  const OWNSWING = [[0, V(0.27, -0.27, -0.48), Q(-0.5, 0.3, 0.1)], [0.24, V(0.4, 0.08, -0.36), Q(0.35, -0.5, -0.75)], [0.5, V(-0.02, -0.08, -0.56), Q(-1.25, 0.5, 0.6)], [0.68, V(-0.26, -0.3, -0.44), Q(-1.4, 1, 1.1)], [1, V(0.27, -0.27, -0.48), Q(-0.5, 0.3, 0.1)]], OWNCAST = [[0, OWN.wizard.r[0], OWN.wizard.r[1]], [0.25, V(0.34, -0.12, -0.34), Q(0.45, 0, -0.2)], [0.45, V(0.12, -0.16, -0.62), Q(-0.7, 0, 0)], [1, OWN.wizard.r[0], OWN.wizard.r[1]]];
  const UP = Q(Math.PI / 2, Math.PI, 0, 'XYZ'); void UP; const sway = V(), camQ = new THREE.Quaternion(), chestQ = new THREE.Quaternion(), HAND = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(-1, 0, 0), V(0, 0, 1), V(0, 1, 0)));
  function ownArms(p, eye, now, acting, dt) {
    const o = OWN[kit], g = s.stride, w = s.walk; b('head').scale.setScalar(0.0001); b('neck').scale.setScalar(0.0001); root.position.x -= Math.sin(p.yaw) * 0.2; root.position.z -= Math.cos(p.yaw) * 0.2; root.updateWorldMatrix(true, true);
    sway.lerp(t1.set(clamp(-(eye.dx || 0) * 0.6, -0.05, 0.05), clamp((eye.dy || 0) * 0.6, -0.04, 0.04), 0), 1 - Math.exp(-9 * dt)); const bobX = Math.sin(w) * 0.012 * g, bobY = -Math.abs(Math.cos(w)) * 0.014 * g + Math.sin(now * 1.5) * 0.0025 - s.land * 0.05;
    R.copy(o.r[0]); RQ.copy(o.r[1]); L.copy(o.l[0]); LQ.copy(o.l[1]);
    if (kit === 'knight') { LQ.copy(Q(0.15, 0.35, 0.22)); L.lerp(t1.set(-0.12, -0.7, -0.6), s.block); LQ.slerp(Q(0, 0.1, 0), s.block); if (s.block > 0.3) R.y -= 0.04 * s.block; if (acting >= 0) along(OWNSWING, acting, R, RQ); }
    if (kit === 'wizard' && acting >= 0) along(OWNCAST, acting, R, RQ);
    if (kit === 'archer') { const up = smooth(0, 0.3, s.draw), pull = smooth(0.15, 1, s.draw), shake = s.draw > 0.97 ? Math.sin(now * 31) * 0.0012 : 0; L.lerp(t1.set(-0.05 + shake, -0.135, -0.66), up); LQ.slerp(Q(0, 0, 0.24), up); R.lerp(t1.set(0.02, -0.12, lerp(-0.5, -0.17, pull)), up); }
    s.back = lerp(s.back || 0, eye.back || 0, 1 - Math.exp(-12 * dt)); if (s.back > 0.01) { R.z += s.back * 0.42; R.y -= s.back * 0.16; L.z += s.back * 0.3; L.y -= s.back * 0.12; if (acting < 0) RQ.multiply(Q(-0.5 * s.back, 0, 0)); }
    if (s.climb > 0.01) for (const [pos, rot, i] of [[R, RQ, 1], [L, LQ, -1]]) { pos.lerp(t1.set(i * 0.17, -0.1 + Math.sin(p.y * 5 + (i > 0 ? 0 : Math.PI)) * 0.16, -0.42), s.climb); rot.slerp(Q(-0.3, 0, 0), s.climb); }
    const chest = b('chest'); chest.getWorldQuaternion(chestQ).invert(); camQ.copy(eye.camera.quaternion);
    for (const [pos, rot, i] of [[R, RQ, -1], [L, LQ, 1]]) { pos.x += bobX + sway.x; pos.y += bobY + sway.y; t2.copy(pos).applyQuaternion(camQ).add(eye.camera.position); chest.worldToLocal(t2); q1.copy(chestQ).multiply(camQ).multiply(rot);
      if (kit === 'knight' && i > 0) q1.multiply(SHIELD); else q1.multiply(HAND); const A = i < 0 ? 'R' : 'L'; t1.set(i * 0.55, -0.8, -0.35); reach(b('arm' + A), b('fore' + A), wrist(t2, q1, i), t1, 1, BONE.arm, BONE.fore, b('hand' + A), q1.clone()); }
    string(s.draw); cloth(p, dt, now, Math.sin(p.yaw), Math.cos(p.yaw));
  }
  const SHIELD = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(0, 1, 0), V(1, 0, 0))); // the face of the shield looks ahead
  // Falling: away from the blow, limbs trailing, then still.
  function fall(p, dt, now) {
    const d = s.dead, t = now - d.at; d.vy -= 16 * dt; d.y += d.vy * dt; d.x += d.vx * dt; d.z += d.vz * dt; const floor = p.floor ? p.floor(d.x, d.z, d.y) : 0; if (d.y <= floor) { d.y = floor; d.vy = 0; d.vx *= Math.exp(-7 * dt); d.vz *= Math.exp(-7 * dt); d.air = false; } else d.air = d.y > floor + 0.5;
    const k = smooth(0, 1, Math.min(1, (t / 0.75) ** 1.7)), settle = Math.exp(-Math.max(0, t - 0.7) * 6) * Math.sin(Math.max(0, t - 0.7) * 22) * 0.05, a = (k * 1.52 + settle) * (d.air ? 1 : 1);
    root.position.set(d.x, d.y + Math.sin(Math.min(k, 1) * Math.PI) * 0.02 + k * 0.08 * size, d.z); root.rotation.y = d.yaw; q1.setFromAxisAngle(t1.set(Math.cos(d.way), 0, -Math.sin(d.way)), a); mesh.quaternion.copy(q1);
    const loose = d.air ? Math.sin(now * 13) * 0.3 : 0, hips = b('hips'); hips.position.set(0, 0.96 - Math.sin(k * Math.PI) * 0.28, 0); hips.quaternion.copy(Q(0, d.twist * k, 0)); b('spine').quaternion.copy(Q(Math.sin(k * 3.1) * 0.35 + loose * 0.2, d.twist * 0.3 * k, d.bend * k)); b('chest').quaternion.copy(Q(-0.1 * k, 0.1 * k, 0)); b('neck').quaternion.copy(Q(0.2 * k, 0.35 * k * d.side, 0)); b('head').quaternion.copy(Q(0.25 * k, 0.5 * k * d.side, 0));
    for (const i of [0, 1]) { const A = i ? 'L' : 'R', e = i ? 1 : -1; foot.set(e * lerp(0.1, 0.17 + 0.08 * (i === d.odd), k), lerp(0.1, 0.12 + (i === d.odd ? 0.26 : 0.03), k), lerp(0, i === d.odd ? 0.14 : 0, k) + loose * e).sub(hips.position); reach(b('thigh' + A), b('shin' + A), foot, t1.set(e * 0.6, 0, 1), -1, BONE.thigh, BONE.shin); b('foot' + A).quaternion.copy(Q(0.6 * k, e * 0.5 * k)); t2.set(e * lerp(0.28, i === d.odd ? 0.5 : 0.36, k), lerp(-0.25, i === d.odd ? 0.12 : -0.28, k) + loose * 0.4, lerp(0.2, -0.04, k)); reach(b('arm' + A), b('fore' + A), t2, t1.set(e * 0.6, -0.2, -0.5), 1, BONE.arm, BONE.fore, b('hand' + A), Q(-0.4 * (1 - k), 0, e * 0.6 * k)); }
    string(0); u.flow.value.set(0, 0.05 * (1 - k), 0.02); u.hurt.value = Math.max(0, u.hurt.value - dt * 4);
  }
  return { s, update,
    act(what, long = 0.55) { s.act = { what, long }; s.actAt = performance.now() / 1000; }, land(k) { s.land = Math.max(s.land, clamp(k)); },
    hit(yaw, dx, dz, hard = 1) { const sn = Math.sin(yaw), c = Math.cos(yaw); s.flinchV.x -= (dx * c - dz * sn) * 5 * hard; s.flinchV.z += (dx * sn + dz * c) * 5 * hard; u.hurt.value = 0.8; },
    die(p, dx, dz, now) { const l = Math.hypot(dx, dz) || 1, way = Math.atan2(dx / l, dz / l) - p.yaw; s.dead = { at: now, x: p.x, y: p.y, z: p.z, yaw: p.yaw, way, vx: dx / l * 2.2 + (p.vx || 0) * 0.5, vz: dz / l * 2.2 + (p.vz || 0) * 0.5, vy: 1.2, twist: (Math.random() - 0.5) * 0.9, bend: (Math.random() - 0.5) * 0.5, side: Math.random() < 0.5 ? -1 : 1, odd: Math.random() < 0.5 ? 0 : 1 }; },
    revive() { s.dead = null; mesh.quaternion.identity(); b('head').scale.setScalar(1); b('neck').scale.setScalar(1); } };
}
