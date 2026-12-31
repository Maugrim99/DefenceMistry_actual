'use strict';
// The crocodiles: one lurks in each lake. Come too close to the water and it stalks you unseen, lunges,
// and drags you under. Tap attack to struggle, or have somebody hit it until it lets go.
const { S, WATER, angle } = require('./public/shared');
const K = S.croc;
const HIDDEN = 0, STALK = 1, LUNGE = 2, DRAG = 3, BACK = 4;

function createCrocs(g, rnd, emit) {
  const list = g.world.lakes.map((lake) => ({ croc: true, id: g.newId(), lake, state: HIDDEN, x: lake.x, z: lake.z, y: WATER - 0.6, yaw: rnd() * 6.28, hp: K.health, until: 0, restUntil: 5, target: null, holding: null, hits: 0, wantX: lake.x, wantZ: lake.z }));
  const out = (c, x, z) => Math.hypot(x - c.lake.x, z - c.lake.z) - c.lake.shore; // metres from the waterline, negative in the water
  const prey = (c, p, reach) => p.alive && !p.gone && !p.heldBy && g.time >= p.safeUntil && g.time >= p.rollUntil && out(c, p.x, p.z) < reach && p.y - g.world.height(p.x, p.z) < 1.8;
  const visible = (c) => c.state === LUNGE || c.state === DRAG; // otherwise it is under water: nobody is told where, and nothing hits it

  function swim(c, x, z, speed, dt) { // true on arrival
    const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), step = Math.min(d, speed * dt);
    if (d > 0.05) { c.x += dx / d * step; c.z += dz / d * step; }
    return d - step < 0.05;
  }
  function face(c, yaw, rate) { c.yaw = angle(c.yaw + Math.max(-rate, Math.min(rate, angle(yaw - c.yaw)))); }
  function goBack(c) { c.state = BACK; c.target = null; c.restUntil = g.time + K.rest; }

  function step(dt) {
    const edge = g.lava().edge;
    for (const c of list) {
      const boiled = Math.hypot(c.lake.x, c.lake.z) + c.lake.shore * 0.3 > edge;
      if (boiled || !c.hp) { // gone while its lake is under lava, or until another one moves in
        if (c.holding) letGo(c);
        c.state = HIDDEN;
        if (!boiled && g.time > c.restUntil) { c.hp = K.health; c.x = c.lake.x; c.z = c.lake.z; }
        continue;
      }
      c.y = Math.max(WATER - (visible(c) ? 0.15 : 0.6), g.world.height(c.x, c.z));
      if (c.state === HIDDEN) {
        // cruises about slowly, and drifts towards anyone near the water
        let near = null, best = 9;
        for (const p of g.living()) { const d = out(c, p.x, p.z); if (d < best && p.y - g.world.height(p.x, p.z) < 1.8) { best = d; near = p; } }
        if (near) {
          const dx = near.x - c.lake.x, dz = near.z - c.lake.z, d = Math.hypot(dx, dz) || 1, k = Math.min(d, c.lake.shore * 0.75) / d;
          c.wantX = c.lake.x + dx * k; c.wantZ = c.lake.z + dz * k;
        } else if (rnd() < dt / 5) { const a = rnd() * 6.28, d = rnd() * c.lake.shore * 0.6; c.wantX = c.lake.x + Math.sin(a) * d; c.wantZ = c.lake.z + Math.cos(a) * d; }
        if (Math.hypot(c.wantX - c.x, c.wantZ - c.z) > 0.3) face(c, Math.atan2(c.wantX - c.x, c.wantZ - c.z), 3 * dt);
        swim(c, c.wantX, c.wantZ, near ? K.swim : 1, dt);
        if (near && g.time > c.restUntil && prey(c, near, K.reach) && Math.hypot(near.x - c.x, near.z - c.z) < K.strike) {
          c.state = STALK; c.until = g.time + K.warn; c.target = near;
        }
      } else if (c.state === STALK) {
        face(c, Math.atan2(c.target.x - c.x, c.target.z - c.z), 6 * dt);
        if (g.time < c.until) continue;
        if (!prey(c, c.target, K.reach + 0.8)) { c.state = HIDDEN; c.restUntil = g.time + 1.5; continue; } // backed off in time
        c.state = LUNGE; c.until = g.time + K.lunge; c.hits = 0;
        emit('lunge', { x: +c.x.toFixed(1), z: +c.z.toFixed(1) });
      } else if (c.state === LUNGE) {
        const p = c.target, d = Math.hypot(p.x - c.x, p.z - c.z);
        face(c, Math.atan2(p.x - c.x, p.z - c.z), 9 * dt);
        if (!prey(c, p, K.reach + 1.6) || g.time > c.until) { goBack(c); continue; }
        if (d > 1.1 + g.radiusOf(p)) swim(c, p.x, p.z, K.speed, dt);
        if (Math.hypot(p.x - c.x, p.z - c.z) <= 1.3 + g.radiusOf(p)) {
          c.state = DRAG; c.holding = p; c.target = null; c.pull = K.drag; c.fight = 0; c.biteAt = g.time;
          g.seize(p, c);
        }
      } else if (c.state === DRAG) {
        const p = c.holding;
        c.pull -= dt;
        face(c, Math.atan2(c.lake.x - c.x, c.lake.z - c.z), 5 * dt);
        swim(c, c.lake.x, c.lake.z, K.pace, dt);
        p.x = c.x + Math.sin(c.yaw) * 1.5; p.z = c.z + Math.cos(c.yaw) * 1.5; p.yaw = c.yaw;
        p.y = Math.max(g.world.height(p.x, p.z), WATER - 0.9);
        if (g.time >= c.biteAt) { c.biteAt = g.time + 0.5; g.hurt(p, K.bite * 0.5, null, 'croc'); }
        if (c.holding && c.pull <= 0) { g.hurt(p, K.last, null, 'croc'); if (c.holding) letGo(c); goBack(c); }
      } else if (swim(c, c.lake.x, c.lake.z, K.swim * 1.5, dt)) c.state = HIDDEN;
      else face(c, Math.atan2(c.lake.x - c.x, c.lake.z - c.z), 6 * dt);
    }
  }
  function letGo(c) {
    const p = c.holding;
    c.holding = null;
    if (p) g.freed(p, c);
    goBack(c);
  }
  // Big dinosaurs break free much sooner than hunters do.
  function struggle(c, p) { c.pull = Math.min(c.pull, K.drag); c.fight = (c.fight || 0) + (p.kind === 'rex' || p.kind === 'trike' ? 2 : 1) * (1 + 0.2 * p.stage); if (c.fight >= K.taps) { c.fight = 0; letGo(c); } }
  function hurt(c, amount, by) {
    if (!visible(c) || !c.hp) return;
    c.hp = Math.max(0, c.hp - amount); c.hits += amount;
    if (c.holding && (c.hits >= K.loosens || !c.hp)) letGo(c);
    if (c.hp) return;
    c.state = HIDDEN; c.restUntil = g.time + K.backAfter; c.target = null;
    g.crocBeaten(c, by);
  }
  return { list, step, hurt, struggle, letGo, visible: () => list.filter((c) => c.hp && visible(c)), snapshot: () => list.filter((c) => c.hp && visible(c)).map((c) => [c.id, +c.x.toFixed(1), +c.y.toFixed(1), +c.z.toFixed(1), +c.yaw.toFixed(1), c.state, Math.ceil(c.hp / K.health * 100)]) };
}
module.exports = { createCrocs };
