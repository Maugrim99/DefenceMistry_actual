'use strict';
// The small animals: they wander about and run from anyone who comes close. They never fight.
const { S, angle } = require('./public/shared');
const P = S.prey, TYPES = Object.keys(P.kinds);

function createPrey(g, rnd, clearSpot) {
  const list = [], most = Math.min(P.most, 6 + g.world.players);
  const fresh = () => {
    const kind = TYPES[Math.floor(rnd() * TYPES.length)], at = clearSpot(0.95);
    return { id: g.newId(), kind, x: at.x, z: at.z, y: g.world.height(at.x, at.z), yaw: rnd() * 6.28, hp: P.kinds[kind].health, alive: true, backAt: 0, turnAt: 0, going: false };
  };
  for (let i = 0; i < most; i++) list.push(fresh());

  function step(dt) {
    const edge = g.lava().edge, players = g.living();
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.alive) { if (g.time >= a.backAt) list[i] = fresh(); continue; }
      const out = Math.hypot(a.x, a.z);
      if (out > edge) { a.alive = false; a.backAt = g.time + P.backAfter; continue; }
      let threat = null, near = P.sees;
      for (const p of players) { const d = Math.hypot(p.x - a.x, p.z - a.z); if (d < near && p.y - a.y < 9) { near = d; threat = p; } }
      let speed = P.kinds[a.kind].speed;
      if (threat) { a.turnAt = 0; a.want = Math.atan2(a.x - threat.x, a.z - threat.z); } else {
        speed *= 0.35;
        if (g.time > a.turnAt) { a.turnAt = g.time + 1.5 + rnd() * 3; a.going = rnd() < 0.6; a.want = rnd() * 6.28; }
        if (!a.going) speed = 0;
      }
      if (out > Math.min(edge, g.world.R) - 4) { // back towards the middle, but not straight into whoever is there
        const home = Math.atan2(-a.x, -a.z), side = angle(a.want - home);
        if (Math.abs(side) > 1.3) a.want = home + Math.sign(side) * 1.3;
      }
      a.yaw = angle(a.yaw + Math.max(-7 * dt, Math.min(7 * dt, angle(a.want - a.yaw))));
      a.x += Math.sin(a.yaw) * speed * dt; a.z += Math.cos(a.yaw) * speed * dt;
      for (const s of g.world.solids) {
        const dx = a.x - s.x, dz = a.z - s.z, d = Math.hypot(dx, dz), over = s.r + 0.4 - d;
        if (over > 0) { a.x += dx / (d || 1) * over; a.z += dz / (d || 1) * over; if (!threat) a.turnAt = 0; }
      }
      const r = Math.hypot(a.x, a.z), limit = g.world.R - 1;
      if (r > limit) { a.x *= limit / r; a.z *= limit / r; }
      a.y = g.world.height(a.x, a.z);
    }
  }
  function hurt(a, amount) {
    if (!a.alive) return;
    a.hp -= amount;
    if (a.hp > 0) return;
    a.alive = false; a.backAt = g.time + P.backAfter;
    g.dropMeat(a.x, a.z, 1);
  }
  return { list, step, hurt, living: () => list.filter((a) => a.alive), snapshot: () => list.filter((a) => a.alive).map((a) => [a.id, TYPES.indexOf(a.kind), +a.x.toFixed(1), +a.z.toFixed(1), +a.yaw.toFixed(1)]) };
}
module.exports = { createPrey, TYPES };
