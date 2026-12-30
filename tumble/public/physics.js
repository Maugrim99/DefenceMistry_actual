'use strict';
// How a player's own character moves. Runs in that player's browser (and in the tests).
const Physics = (() => {
  const { S, TILE, solidX, spinnerAngle, hammerAt, beamAt } = typeof module !== 'undefined' ? require('./shared') : Shared;
  const STEP = 1 / 120;

  const createBody = () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, grounded: false, on: null, air: 0, dive: 0, diveRest: 0, stun: 0, slow: 0, safe: 0, bumped: 0 });

  function place(b, p) {
    Object.assign(b, createBody(), { x: p.x, y: p.y + 0.05, z: p.z, yaw: p.yaw || 0, safe: 1 });
  }
  function knock(b, vx, vy, vz, stun) {
    b.vx = vx; b.vy = vy; b.vz = vz;
    b.stun = Math.max(b.stun, stun);
    b.dive = 0; b.grounded = false; b.on = null; b.air = 1;
  }
  function obstacleKnock(b, vx, vy, vz) {
    if (b.safe > 0) return;
    knock(b, vx, vy, vz, 0.7);
    b.safe = 1; b.bumped++;
  }

  // Lands on, bumps under or is pushed out of a box. (px, py, pz is its centre.)
  function hitBox(b, px, py, pz, w, h, d, oldY, ref) {
    const top = py + h / 2, bottom = py - h / 2;
    if (b.y >= top || b.y + S.height <= bottom) return;
    const nx = Math.max(px - w / 2, Math.min(b.x, px + w / 2)), nz = Math.max(pz - d / 2, Math.min(b.z, pz + d / 2));
    let dx = b.x - nx, dz = b.z - nz;
    const dist = Math.hypot(dx, dz);
    if (dist >= S.radius) return;
    if (b.vy <= 0 && dist < S.foot && oldY >= top - S.stepUp) return land(b, top, ref);
    if (b.vy > 0 && dist < S.foot && oldY + S.height <= bottom + 0.2) { b.y = bottom - S.height; b.vy = 0; return; }
    if (b.y > top - S.stepUp) return; // just slipping off the edge, or a seam between two boxes
    if (dist > 1e-6) { dx /= dist; dz /= dist; push(b, dx, dz, S.radius - dist); return; }
    // the centre is inside: leave by the nearest side
    const gaps = [[b.x - (px - w / 2), -1, 0], [px + w / 2 - b.x, 1, 0], [b.z - (pz - d / 2), 0, -1], [pz + d / 2 - b.z, 0, 1]].sort((p, q) => p[0] - q[0]);
    push(b, gaps[0][1], gaps[0][2], gaps[0][0] + S.radius);
  }
  function push(b, dx, dz, by) {
    b.x += dx * by; b.z += dz * by;
    const into = b.vx * dx + b.vz * dz;
    if (into < 0) { b.vx -= into * dx; b.vz -= into * dz; }
  }
  function land(b, top, ref) { b.y = top; b.vy = 0; b.grounded = true; b.on = ref; b.air = 0; }

  function hitCylinder(b, c, oldY) {
    if (b.y >= c.y || b.y + S.height <= c.y - c.h) return;
    const dx = b.x - c.x, dz = b.z - c.z, dist = Math.hypot(dx, dz);
    if (dist >= c.r + S.radius) return;
    if (b.vy <= 0 && dist < c.r + S.foot && oldY >= c.y - S.stepUp) return land(b, c.y, null);
    if (b.y > c.y - S.stepUp) return;
    push(b, dx / (dist || 1), dz / (dist || 1), c.r + S.radius - dist);
  }

  // A bar turning flat about (x, z). True when it touches the body.
  function hitBar(b, x, y, z, len, r, angle, speed) {
    if (b.y > y + r || b.y + S.height < y - r) return;
    const ax = Math.sin(angle), az = Math.cos(angle), dx = b.x - x, dz = b.z - z;
    const along = Math.max(-len, Math.min(len, dx * ax + dz * az));
    if (Math.hypot(dx - along * ax, dz - along * az) > r + S.radius) return;
    // pushed the way the bar is moving at that point, and a little outwards
    const v = speed * along, kick = Math.sign(v) * Math.max(7, Math.min(12, Math.abs(v))), out = Math.sign(along) * 3;
    obstacleKnock(b, az * kick + ax * out, 6, -ax * kick + az * out);
  }

  // input: {x, z: wanted direction (length up to 1), jump, dive}. t: seconds into the round.
  // gone(i): whether tile i has fallen. others: [{x, y, z}] nearby players to bump into.
  function step(b, input, course, t, gone, others) {
    const dt = STEP;
    for (const k of ['stun', 'slow', 'safe', 'diveRest']) b[k] = Math.max(0, b[k] - dt);
    if (b.dive > 0) { b.dive -= dt; if (b.dive <= 0) b.stun = Math.max(b.stun, 0.12); }

    // ride whatever we are standing on
    if (b.on && b.on.move) b.x += solidX(b.on, t) - solidX(b.on, t - dt);

    const free = b.stun <= 0 && b.dive <= 0;
    if (free) {
      const speed = S.walk * (b.slow > 0 ? S.slowFactor : 1), grip = (b.grounded ? 70 : 28) * dt;
      const ax = input.x * speed - b.vx, az = input.z * speed - b.vz, a = Math.hypot(ax, az);
      if (a > 0) { const k = Math.min(1, grip / a); b.vx += ax * k; b.vz += az * k; }
      if (Math.hypot(input.x, input.z) > 0.1) {
        const want = Math.atan2(input.x, input.z);
        let turn = want - b.yaw;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        b.yaw += turn * Math.min(1, dt * 14);
      }
      if (input.jump && b.air < 0.1) { b.vy = S.jump * (b.slow > 0 ? 0.85 : 1); b.air = 1; b.grounded = false; b.on = null; input.jump = false; }
      if (input.dive && b.diveRest <= 0) {
        b.dive = S.diveSeconds; b.diveRest = 1.3;
        b.vx = Math.sin(b.yaw) * S.dive; b.vz = Math.cos(b.yaw) * S.dive;
        b.vy = Math.max(b.vy, 3.5); b.grounded = false; b.on = null; b.air = 1;
        input.dive = false;
      }
    } else if (b.grounded) { const k = Math.exp(-5 * dt); b.vx *= k; b.vz *= k; }

    b.vy = Math.max(-30, b.vy - S.gravity * dt);
    const oldY = b.y;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    b.grounded = false; b.on = null; b.air += dt;

    for (const s of course.solids) if (Math.abs(s.z - b.z) < s.d / 2 + 1) hitBox(b, solidX(s, t), s.y, s.z, s.w, s.h, s.d, oldY, s);
    if (course.tiles) {
      course.tiles.forEach((q, i) => {
        if (Math.abs(q.x - b.x) < 2 && Math.abs(q.z - b.z) < 2 && Math.abs(q.y - b.y) < 3 && !gone(i)) hitBox(b, q.x, q.y - 0.25, q.z, TILE, 0.5, TILE, oldY, null);
      });
    }
    for (const c of course.cyls) hitCylinder(b, c, oldY);

    for (const s of course.spinners) if (Math.abs(s.z - b.z) < s.len + 1) hitBar(b, s.x, s.y, s.z, s.len, s.r, spinnerAngle(s, t), s.speed);
    if (course.beam && t > 0) {
      const m = beamAt(course.beam, t);
      hitBar(b, course.beam.x, m.y, course.beam.z, course.beam.len, course.beam.r, m.angle, m.speed);
    }
    for (const m of course.hammers) {
      if (Math.abs(m.z - b.z) > m.r + 1) continue;
      const h = hammerAt(m, t), cy = Math.max(b.y + 0.4, Math.min(h.y, b.y + S.height - 0.4));
      if (Math.hypot(h.x - b.x, h.y - cy, h.z - b.z) < m.r + S.radius) obstacleKnock(b, h.dir * 10, 5, Math.sign(b.z - m.z) * 2);
    }
    for (const o of others || []) {
      const dx = b.x - o.x, dz = b.z - o.z, dist = Math.hypot(dx, dz);
      if (dist < S.radius * 2 && dist > 0.01 && Math.abs(o.y - b.y) < S.height) {
        const k = (S.radius * 2 - dist) * 6 * dt; // a gentle shove, never a sudden jump
        b.x += dx / dist * k; b.z += dz / dist * k;
      }
    }
  }
  return { STEP, createBody, place, knock, step };
})();
if (typeof module !== 'undefined') module.exports = Physics;
