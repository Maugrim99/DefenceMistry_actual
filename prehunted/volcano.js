'use strict';
// What the volcano does: lava that burns, meteors, and the fires they leave behind.
const { S } = require('./public/shared');
const M = S.meteor, BURN_EVERY = 0.5;

function createVolcano(g, rnd, emit) {
  const v = { meteors: [], fires: [], nextAt: 20 + rnd() * 20, burnAt: 0, shower: 0 };

  function aimMeteor() {
    const { edge, erupting } = g.lava(), far = Math.min(g.world.R - 2, edge) * (erupting ? 1 : 0.95);
    for (let i = 0; i < 12; i++) {
      const d = Math.sqrt(rnd()) * far, a = rnd() * 6.28, x = Math.sin(a) * d, z = Math.cos(a) * d;
      // never on somebody who has just come back
      if (g.living().some((p) => p.safeUntil > g.time && Math.hypot(p.x - x, p.z - z) < M.clear)) continue;
      drop(x, z);
      return;
    }
  }
  function drop(x, z) {
    const m = { id: g.newId(), x: +x.toFixed(1), z: +z.toFixed(1), at: +(g.time + M.warn).toFixed(2) };
    v.meteors.push(m);
    emit('meteor', m);
  }
  function land(m) {
    const y = g.world.height(m.x, m.z);
    for (const p of g.living()) {
      const dx = p.x - m.x, dz = p.z - m.z, d = Math.max(0, Math.hypot(dx, dz) - g.radiusOf(p) * 0.6);
      if (d > M.blast || p.y - y > 5) continue;
      const k = 1 - d / M.blast * 0.75, len = Math.hypot(dx, dz) || 1;
      g.shove(p, dx / len * M.push * k, 5 * k + 2, dz / len * M.push * k, 0.5);
      g.hurt(p, M.damage * k, null, 'meteor');
    }
    for (const a of g.prey.living()) if (Math.hypot(a.x - m.x, a.z - m.z) < M.blast) g.prey.hurt(a, 99);
    v.fires.push({ x: m.x, z: m.z, until: g.time + M.fireSeconds });
  }

  v.step = () => {
    while (g.time >= v.nextAt) {
      aimMeteor();
      if (g.lava().erupting) v.nextAt += M.every * (0.6 + rnd() * 0.8) / Math.max(1, g.world.players / 6);
      else if (++v.shower < M.shower) v.nextAt += 0.5 + rnd() * 0.7;
      else { v.shower = 0; v.nextAt = Math.min(g.eruptsAt, g.time + M.showerEvery * (0.7 + rnd() * 0.6)); }
    }
    for (const m of v.meteors) if (g.time >= m.at) land(m);
    v.meteors = v.meteors.filter((m) => g.time < m.at);
    v.fires = v.fires.filter((f) => g.time < f.until);
    if (g.time < v.burnAt) return;
    v.burnAt = g.time + BURN_EVERY;
    const { edge } = g.lava();
    for (const p of g.living()) {
      const low = p.y - g.world.height(p.x, p.z) < 0.6;
      if (Math.hypot(p.x, p.z) > edge && (low || p.onGround)) g.hurt(p, S.volcano.burn * BURN_EVERY, null, 'lava');
      else if (low && v.fires.some((f) => Math.hypot(f.x - p.x, f.z - p.z) < M.fire)) g.hurt(p, M.burn * BURN_EVERY, null, 'fire');
    }
  };
  v.drop = drop;
  return v;
}
module.exports = { createVolcano };
