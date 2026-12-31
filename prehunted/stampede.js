'use strict';
// The mammoths: every so often a herd bursts out from under the cliffs, crosses the valley and leaves on the
// other side, trampling whoever is in the way. They can be hunted, and everyone who helps gets a share.
const { S, WATER, angle } = require('./public/shared');
const M = S.stampede;

function createStampede(g, rnd, emit) {
  const h = { list: [], nextAt: M.first * (0.85 + rnd() * 0.3), comesAt: 0, path: null, last: false };
  if (h.nextAt > g.eruptsAt - 25) h.nextAt = g.eruptsAt - M.rumble;

  // A way across that keeps clear of the lakes.
  function choosePath() {
    let best = null, room = -Infinity;
    for (let i = 0; i < 40; i++) {
      const a = rnd() * 6.28, b = a + Math.PI + (rnd() - 0.5) * 1.6, R = g.world.R - 2.5, from = { x: Math.sin(a) * R, z: Math.cos(a) * R }, to = { x: Math.sin(b) * R, z: Math.cos(b) * R };
      const long = Math.hypot(to.x - from.x, to.z - from.z), dx = (to.x - from.x) / long, dz = (to.z - from.z) / long;
      const free = Math.min(99, ...g.world.lakes.map((l) => { const k = Math.max(0, Math.min(long, (l.x - from.x) * dx + (l.z - from.z) * dz)); return Math.hypot(from.x + dx * k - l.x, from.z + dz * k - l.z) - l.shore; }));
      if (free > room) { room = free; best = { from, dx, dz, long }; }
      if (free > 9) break;
    }
    return best;
  }
  function burst() {
    const { from, dx, dz } = h.path, many = M.herd(g.world.players);
    for (let i = 0; i < many; i++) {
      const lane = ((i % 3) - 1) * 3.6 + (rnd() - 0.5), back = Math.floor(i / 3) * 0.45 + rnd() * 0.2; // back: seconds behind the first
      h.list.push({ mammoth: true, id: g.newId(), lane, startAt: g.time + back, x: from.x + dz * lane, z: from.z - dx * lane, y: 0, yaw: Math.atan2(dx, dz), hp: M.health, dealt: new Map(), struck: new Set(), was: [], side: rnd() < 0.5 ? 1 : -1, slow: 0.93 + rnd() * 0.12 });
    }
    for (const m of h.list) m.y = Math.max(WATER - 0.8, g.world.height(m.x, m.z));
  }

  h.step = (dt) => {
    if (!h.path && !h.last && g.time >= h.nextAt) {
      h.path = choosePath(); h.comesAt = g.time + M.rumble; h.last = g.time >= g.eruptsAt - M.rumble - 0.1;
      emit('rumble', { x: +h.path.from.x.toFixed(1), z: +h.path.from.z.toFixed(1), at: +h.comesAt.toFixed(2) });
    }
    if (h.path && h.comesAt && g.time >= h.comesAt) { h.comesAt = 0; burst(); }
    if (!h.path || h.comesAt) return;
    const { from, dx, dz, long } = h.path, edge = g.lava().edge;
    for (const m of h.list) {
      if (g.time < m.startAt) continue;
      m.was.push({ x: m.x, z: m.z }); if (m.was.length > 3) m.was.shift();
      const along = (m.x - from.x) * dx + (m.z - from.z) * dz, out = Math.hypot(m.x, m.z);
      if (along > long - 1.5 || g.time > m.startAt + long / M.speed * 3 || (along > long / 2 && out > Math.min(g.world.R - 1.6, edge - 0.5))) { m.gone = true; continue; }
      let want = Math.atan2(from.x + dx * (along + 9) + dz * m.lane - m.x, from.z + dz * (along + 9) - dx * m.lane - m.z);
      // round whatever is in the way: the free direction closest to where it wants to go
      const near = g.world.solids.map((s) => ({ a: Math.atan2(s.x - m.x, s.z - m.z), d: Math.hypot(s.x - m.x, s.z - m.z), clear: s.r + M.radius + 0.2 })).filter((s) => s.d < s.clear + 6);
      const free = (a) => near.every((s) => Math.abs(angle(s.a - a)) >= Math.asin(Math.min(1, s.clear / Math.max(s.d, 0.1))) - (s.d < s.clear ? 0.25 : 0));
      if (!free(want)) for (let k = 1; k < 16; k++) { const a = want + m.side * k * 0.15, b = want - m.side * k * 0.15; if (free(a)) { want = a; break; } if (free(b)) { want = b; m.side = -m.side; break; } }
      m.yaw = angle(m.yaw + Math.max(-3.2 * dt, Math.min(3.2 * dt, angle(want - m.yaw))));
      m.x += Math.sin(m.yaw) * M.speed * m.slow * dt; m.z += Math.cos(m.yaw) * M.speed * m.slow * dt;
      for (const s of g.world.solids) { const sx = m.x - s.x, sz = m.z - s.z, d = Math.hypot(sx, sz) || 1, over = s.r + M.radius * 0.8 - d; if (over > 0) { m.x += sx / d * over; m.z += sz / d * over; } }
      for (const o of h.list) if (o !== m) { const sx = m.x - o.x, sz = m.z - o.z, d = Math.hypot(sx, sz) || 1, over = M.radius * 1.7 - d; if (over > 0) { m.x += sx / d * over * 0.3; m.z += sz / d * over * 0.3; } }
      const r = Math.hypot(m.x, m.z), most = g.world.R - 1.4; if (r > most) { m.x *= most / r; m.z *= most / r; }
      m.y = Math.max(WATER - 0.8, g.world.height(m.x, m.z));
      for (const p of g.living()) {
        if (m.struck.has(p.id) || p.heldBy || g.time < p.safeUntil || g.time < p.rollUntil || p.y > m.y + M.tall * 0.8 || Math.hypot(p.x - m.x, p.z - m.z) > M.radius + g.radiusOf(p)) continue;
        m.struck.add(p.id);
        const side = angle(Math.atan2(p.x - m.x, p.z - m.z) - m.yaw) > 0 ? 1 : -1, a = m.yaw + side * 0.7, push = p.kind === 'rex' || p.kind === 'trike' ? 8 : 13;
        g.shove(p, Math.sin(a) * push, 6, Math.cos(a) * push, 0.6);
        g.hurt(p, M.damage, null, 'mammoth');
      }
      for (const a of g.prey.living()) if (Math.hypot(a.x - m.x, a.z - m.z) < M.radius + 0.3) g.prey.hurt(a, 99);
    }
    h.list = h.list.filter((m) => !m.gone && m.hp > 0);
    if (h.list.length) return;
    h.path = null;
    h.nextAt = g.time + M.every * (0.85 + rnd() * 0.3);
    if (h.nextAt > g.eruptsAt - 25) h.nextAt = g.eruptsAt - M.rumble; // the last one runs from the volcano
  };
  h.hurt = (m, amount, by) => {
    if (m.hp <= 0) return;
    const dealt = Math.min(m.hp, amount);
    m.hp -= dealt;
    if (by) m.dealt.set(by, (m.dealt.get(by) || 0) + dealt);
    emit('gored', { id: m.id, by: by ? by.id : null, x: +m.x.toFixed(1), z: +m.z.toFixed(1), amount: Math.round(dealt) });
    if (m.hp > 0.5) return;
    m.hp = 0;
    const helpers = [...m.dealt].filter(([p]) => !p.gone);
    for (const [p, n] of helpers) g.mammothShare(p, n, n / M.health);
    g.dropMeat(m.x, m.z, M.meat);
    emit('mammothDead', { id: m.id, x: +m.x.toFixed(1), z: +m.z.toFixed(1), yaw: +m.yaw.toFixed(1), by: helpers.sort((a, b) => b[1] - a[1]).map(([p]) => p.id) });
  };

  h.living = () => h.list.filter((m) => m.hp > 0 && g.time >= m.startAt);
  h.snapshot = () => h.living().map((m) => [m.id, +m.x.toFixed(1), +m.z.toFixed(1), +m.yaw.toFixed(2), Math.ceil(m.hp / M.health * 100)]);
  return h;
}
module.exports = { createStampede };
