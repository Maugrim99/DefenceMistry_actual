'use strict';
// How a player moves. Runs in that player's browser (and in the tests); the server checks the result.
const Physics = (() => {
  const { S, WALK, EDGE, PLACES, near, inside, rampHeight, floorAt, ladderZ } = typeof module !== 'undefined' ? require('./shared') : Shared;
  const STEP = 1 / 120;
  const createBody = (o = {}) => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, grounded: true, air: 0, stun: 0, slide: 0, climbing: -1, kind: 'knight', ...o });
  function knock(b, vx, vy, vz, stun) { Object.assign(b, { vx, vy, vz, grounded: false, air: 1, slide: 0.35, climbing: -1 }); b.stun = Math.max(b.stun, stun); }

  // input: {x, z: wanted direction in the world (length up to 1), jump, pace: 1 or less}
  function step(b, input, w, others, dt = STEP) {
    const r = S.radius, m = Math.hypot(input.x, input.z), k = m > 1 ? 1 / m : 1;
    b.stun = Math.max(0, b.stun - dt); b.slide = Math.max(0, b.slide - dt);
    // Ladders: walk into one to climb it, walk away or jump to let go.
    if (b.climbing < 0 && b.stun <= 0 && input.z * k < -0.3) for (const [i, x] of PLACES.ladders.entries()) if (w.ladders[i] && Math.abs(b.x - x) < 0.65 && Math.abs(b.z - ladderZ(b.y)) < 0.55 && b.y < WALK + 0.6) { b.climbing = i; break; }
    if (b.climbing >= 0) {
      if (!w.ladders[b.climbing] || b.stun > 0) b.climbing = -1;
      else if (input.jump) { b.climbing = -1; b.vz = 3; b.vy = 2; b.grounded = false; b.air = 1; input.jump = false; }
      else {
        const go = -input.z * k; b.x += (PLACES.ladders[b.climbing] - b.x) * Math.min(1, dt * 10); b.vx = 0; b.vz = 0; b.vy = go * S.climb; b.y += b.vy * dt; b.grounded = true; b.air = 0;
        if (b.y <= 0) { b.y = 0; if (go < 0) { b.climbing = -1; b.z += 0.6; } }
        else if (b.y >= WALK + 0.98) { b.climbing = -1; b.y = WALK + 1; b.z = -0.2; b.vz = -2.2; b.vy = 0; }
        if (b.climbing >= 0) b.z = ladderZ(b.y);
        return;
      }
    }
    if (b.stun > 0) { if (b.grounded && b.slide <= 0) { const q = Math.exp(-7 * dt); b.vx *= q; b.vz *= q; } }
    else {
      const speed = (b.speed || S.run * S.classes[b.kind].speed) * (input.pace ?? 1), ax = input.x * k * speed - b.vx, az = input.z * k * speed - b.vz, a = Math.hypot(ax, az), grip = (b.grounded ? 48 : 12) * dt;
      if (a > 0) { const q = Math.min(1, grip / a); b.vx += ax * q; b.vz += az * q; }
      if (input.jump && b.air < 0.1) { b.vy = S.jump; b.air = 1; b.grounded = false; input.jump = false; }
    }
    b.vy = Math.max(-30, b.vy - S.gravity * dt);
    const oldY = b.y; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    // Walls: pushed out of the nearest side.
    const c = near(w, b.x, b.z);
    const out = (o) => {
      const cx = Math.max(o.x0, Math.min(o.x1, b.x)), cz = Math.max(o.z0, Math.min(o.z1, b.z)), dx = b.x - cx, dz = b.z - cz, d = Math.hypot(dx, dz);
      if (d >= r) return;
      if (d > 1e-6) { b.x = cx + dx / d * r; b.z = cz + dz / d * r; const into = (b.vx * dx + b.vz * dz) / d; if (into < 0) { b.vx -= into * dx / d; b.vz -= into * dz / d; } return; }
      const s = [b.x - o.x0, o.x1 - b.x, b.z - o.z0, o.z1 - b.z], i = s.indexOf(Math.min(...s));
      if (i === 0) { b.x = o.x0 - r; b.vx = Math.min(0, b.vx); } else if (i === 1) { b.x = o.x1 + r; b.vx = Math.max(0, b.vx); } else if (i === 2) { b.z = o.z0 - r; b.vz = Math.min(0, b.vz); } else { b.z = o.z1 + r; b.vz = Math.max(0, b.vz); }
    };
    const feet = Math.max(b.y, oldY);
    for (const o of c.boxes) {
      if (b.y >= o.y1 - 0.02 || feet + S.step >= o.y1 || b.y + S.tall <= o.y0) continue;
      if (b.vy > 0 && oldY + S.tall <= o.y0 + 0.05 && inside(o, b.x, b.z, r * 0.7)) { b.y = o.y0 - S.tall - 0.001; b.vy = 0; continue; } // a bump on the head
      out(o);
    }
    for (const o of c.ramps) if (inside(o, b.x, b.z, r) && feet + S.step + 0.12 < rampHeight(o, Math.max(o.x0, Math.min(o.x1, b.x)), Math.max(o.z0, Math.min(o.z1, b.z))) && b.y + S.tall > o.y0) out(o);
    for (const o of others || []) { const dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz), over = r + (o.r || r) - d; if (over > 0 && d > 0.01 && Math.abs(o.y - b.y) < 1.7) { const q = Math.min(over, over * 7 * dt); b.x += dx / d * q; b.z += dz / d * q; } }
    b.x = Math.max(-EDGE.x, Math.min(EDGE.x, b.x)); b.z = Math.max(EDGE.back, Math.min(EDGE.front, b.z));
    const floor = floorAt(w, b.x, b.z, feet, r * 0.5), was = b.grounded;
    if (b.y <= floor || (was && b.vy <= 0 && b.y - floor < 0.42)) { b.y = floor; b.vy = 0; b.grounded = true; b.air = 0; } else { b.grounded = false; b.air += dt; }
  }
  return { STEP, createBody, knock, step };
})();
if (typeof module !== 'undefined') module.exports = Physics;
