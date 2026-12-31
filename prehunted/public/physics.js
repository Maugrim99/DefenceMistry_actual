'use strict';
// How a player's own creature moves. Runs in that player's browser (and in the tests).
const Physics = (() => {
  const { S, WATER, chargeFor, sizeOf, angle, floorAt, lavaAt } = typeof module !== 'undefined' ? require('./shared') : Shared;
  const STEP = 1 / 120;

  function createBody(kind = 'spear', stage = 0) {
    return { kind, stage, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, grounded: false, air: 0, energy: 1, stun: 0, slow: 0,
      charge: 0, roll: 0, dive: 0, divePitch: 0, brace: false, drawing: false, carrying: false, rock: false, flapped: 0, slide: 0 };
  }
  function knock(b, vx, vy, vz, stun) {
    b.vx = vx; b.vy = vy; b.vz = vz;
    b.stun = Math.max(b.stun, stun);
    b.charge = b.roll = b.dive = 0; b.grounded = false; b.air = 1; b.slide = 0.3;
  }
  // The special moves that change how you move. The server decides whether they are allowed.
  const startCharge = (b) => { b.charge = chargeFor(b.stage); };
  function startRoll(b, input) {
    const m = Math.hypot(input.x, input.z), yaw = m > 0.1 ? Math.atan2(input.x, input.z) : b.yaw;
    b.roll = S.creatures.bow.roll; b.yaw = yaw;
  }
  function startDive(b, yaw, pitch) {
    b.dive = S.creatures.ptero.dive; b.yaw = yaw; b.divePitch = Math.max(-1.3, Math.min(0.1, pitch));
  }
  const flying = (b) => b.kind === 'ptero' && !b.grounded;

  function turnTo(b, yaw, rate) { b.yaw = angle(b.yaw + Math.max(-rate, Math.min(rate, angle(yaw - b.yaw)))); }

  // input: {x, z: wanted direction (length up to 1), jump, look: where the camera points}. others: [{x, y, z, r}] to bump into.
  // t and seconds: the match clock, for the lava.
  function step(b, input, w, t, seconds, others) {
    const dt = STEP, c = S.creatures[b.kind], big = !!c.turn && b.kind !== 'ptero', size = sizeOf(b.stage), r = c.size[0] * size, tall = c.size[1] * size;
    for (const k of ['stun', 'slow', 'charge', 'roll', 'dive', 'flapped', 'slide']) b[k] = Math.max(0, b[k] - dt);
    const want = Math.min(1, Math.hypot(input.x, input.z)), wantYaw = want > 0.1 ? Math.atan2(input.x, input.z) : null;
    const from = Math.hypot(b.x, b.z), inLava = b.grounded && from > lavaAt(w, t, seconds).edge;
    let pace = b.slow > 0 ? 0.5 : 1;
    if (inLava) pace *= S.volcano.slow;
    if (b.grounded && b.y < WATER - 0.15 && b.y < w.height(b.x, b.z) + 0.2) pace *= big ? 0.8 : 0.6;
    if (b.drawing) pace *= 0.45;

    if (b.stun > 0) {
      if (b.grounded && b.slide <= 0) { const k = Math.exp(-6 * dt); b.vx *= k; b.vz *= k; }
    } else if (b.charge > 0) {
      turnTo(b, wantYaw ?? input.look, c.chargeTurn * dt);
      b.vx = Math.sin(b.yaw) * c.chargeSpeed; b.vz = Math.cos(b.yaw) * c.chargeSpeed;
    } else if (b.roll > 0) {
      b.vx = Math.sin(b.yaw) * c.rollSpeed; b.vz = Math.cos(b.yaw) * c.rollSpeed;
    } else if (b.dive > 0) {
      if (b.dive <= dt || b.y - floorAt(w, b.x, b.z, b.y) < 0.9) { b.dive = 0; b.vy = c.swoop; b.divePitch = 0; } // and up again
      const flat = Math.cos(b.divePitch) * c.diveSpeed;
      b.vx = Math.sin(b.yaw) * flat; b.vz = Math.cos(b.yaw) * flat; if (b.dive > 0) b.vy = Math.sin(b.divePitch) * c.diveSpeed;
    } else if (flying(b)) {
      // Wings carry you forward; the camera or the stick steers.
      let heading = input.look;
      if (want > 0.1) { const side = angle(wantYaw - input.look); heading = input.look + Math.max(-1.2, Math.min(1.2, side)) * (Math.abs(side) > 2.2 ? 0 : 1); }
      const back = want > 0.1 && Math.abs(angle(wantYaw - input.look)) > 2.2;
      turnTo(b, heading, c.turn * dt);
      const speed = (back ? 5 : want > 0.1 ? c.glide : c.glide * 0.75) * (b.carrying ? 0.8 : b.rock ? 0.9 : 1) * (b.slow > 0 ? 0.6 : 1), k = Math.min(1, dt * 3);
      b.vx += (Math.sin(b.yaw) * speed - b.vx) * k; b.vz += (Math.cos(b.yaw) * speed - b.vz) * k;
    } else {
      let gx = input.x, gz = input.z, speed = c.speed * pace;
      if (b.brace) speed = 0;
      if (big) { // turns on the spot, then walks the way it faces
        turnTo(b, wantYaw ?? input.look, c.turn * (b.slow > 0 ? 0.7 : 1) * dt);
        const ahead = want > 0.1 ? Math.max(0, Math.cos(angle(wantYaw - b.yaw))) * want : 0;
        gx = Math.sin(b.yaw) * ahead; gz = Math.cos(b.yaw) * ahead;
      } else turnTo(b, b.brace || b.drawing ? input.look : wantYaw ?? b.yaw, 14 * dt);
      const ax = gx * speed - b.vx, az = gz * speed - b.vz, a = Math.hypot(ax, az), grip = (b.grounded ? (big ? 34 : 70) : 22) * dt;
      if (a > 0) { const k = Math.min(1, grip / a); b.vx += ax * k; b.vz += az * k; }
    }

    if (input.jump && b.stun <= 0 && b.charge <= 0 && b.dive <= 0 && !b.brace) {
      if (b.kind === 'ptero') {
        if (b.energy >= c.flapCost && b.flapped <= 0) {
          b.vy = c.flap * (b.carrying ? 0.75 : 1); b.energy -= c.flapCost; b.flapped = 0.25; b.grounded = false; b.air = 1; input.jump = false;
        }
      } else if (b.air < 0.1) { b.vy = big ? 5.5 : 8; b.air = 1; b.grounded = false; input.jump = false; }
    }

    if (b.dive <= 0) {
      b.vy -= S.gravity * dt * (flying(b) && b.vy > 0 ? 0.75 : 1);
      if (flying(b) && b.stun <= 0) b.vy = Math.max(b.vy, b.carrying ? -3 : -1.9); // gliding
    }
    b.vy = Math.max(-30, b.vy);
    const oldY = b.y;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;

    for (const s of w.solids) {
      const dx = b.x - s.x, dz = b.z - s.z;
      if (Math.abs(dx) > s.r + r || Math.abs(dz) > s.r + r || b.y >= s.top - 0.35) continue;
      const d = Math.hypot(dx, dz), over = s.r + r - d;
      if (over <= 0) continue;
      const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0, into = b.vx * nx + b.vz * nz;
      b.x += nx * over; b.z += nz * over;
      if (into < 0) { b.vx -= into * nx; b.vz -= into * nz; if (b.charge > 0 && into < -9) { b.charge = 0; b.stun = 0.8; } }
    }
    for (const o of others || []) {
      const dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz), over = r + o.r - d;
      if (over > 0 && d > 0.01 && Math.abs(o.y - b.y) < tall) { const k = Math.min(over, over * 6 * dt); b.x += dx / d * k; b.z += dz / d * k; }
    }
    const out = Math.hypot(b.x, b.z), most = w.R - r;
    if (out > most) { b.x *= most / out; b.z *= most / out; }

    // the ground; walking downhill keeps your feet on it
    const floor = floorAt(w, b.x, b.z, Math.max(b.y, oldY), r), was = b.grounded;
    if (b.y <= floor || (was && b.vy <= 0 && b.y - floor < 0.3)) {
      b.y = floor; b.vy = 0; b.grounded = true; b.air = 0;
      if (b.dive > 0) { b.dive = 0; b.stun = Math.max(b.stun, 0.25); }
    } else { b.grounded = false; b.air += dt; }
    if (b.kind === 'ptero') {
      b.energy = Math.max(0, Math.min(1, b.energy + (b.grounded ? c.rest : b.vy < 0 ? c.glideRest : 0) * dt));
      const top = w.height(b.x, b.z) + c.ceiling;
      if (b.y > top) { b.y = top; b.vy = Math.min(0, b.vy); }
    }
  }
  return { STEP, createBody, knock, startCharge, startRoll, startDive, flying, step };
})();
if (typeof module !== 'undefined') module.exports = Physics;
