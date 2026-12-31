'use strict';
// What makes special zombies special, and the bosses.
const Sh = require('./public/shared'), { S, DO, clamp, angle, lob, sees, rayHit } = Sh;

function createSpecials(g) {
  const w = g.world, H = g.horde, far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), eye = (q) => ({ x: q.x, y: q.y + 1.5 * q.size, z: q.z }), chest = (h) => ({ x: h.x, y: h.y + 1.2, z: h.z }), seen = (q, h) => sees(w, eye(q), chest(h), (b) => b.thin || b.extra);
  // Stands still for a while to do something; f runs part-way through.
  function act(q, name, long, at, f) { q.do = DO.act; q.until = g.time + long; H.news.push(['act', q.id, name, long]); g.wait(at, () => { if (!q.dead && q.do === DO.act) f(); }); g.wait(long, () => { if (!q.dead && q.do === DO.act) { q.do = q.crawls ? DO.crawl : DO.run; q.stuckAt = g.time; } }); }
  const face = (q, h) => { q.want = Math.atan2(h.x - q.x, h.z - q.z); };
  // Where to throw so that it lands on someone who keeps moving.
  function throwAt(q, h, speed, gravity, up) { const T = far(q, h) / (speed * 0.8), x = h.x + (h.vx || 0) * T * 0.6 - q.x, z = h.z + (h.vz || 0) * T * 0.6 - q.z, d = Math.hypot(x, z), p = lob(speed, gravity, d, h.y + 0.6 - q.y - up), yaw = Math.atan2(x, z) + (g.rnd() - 0.5) * 0.12; return { x: Math.sin(yaw) * Math.cos(p) * speed, y: Math.sin(p) * speed, z: Math.cos(yaw) * Math.cos(p) * speed }; }

  const KIND = {
    spitter(q, h, k, d) { if (d > k.range || d < 3 || !seen(q, h)) return false; q.actAt = g.time + k.every * (0.8 + g.rnd() * 0.5); act(q, 'spit', 1.1, 0.6, () => { const v = throwAt(q, h, 17, S.shots.spit.gravity, 1.6); g.weapons.launch('spit', eye(q), v, null); }); return true; },
    hurler(q, h, k, d) {
      if (d > k.range || d < 6 || !seen(q, h)) return false; const lump = H.list.find((o) => o !== q && !o.boss && !o.crawls && o.kind !== 'brute' && o.kind !== 'hurler' && [DO.run, DO.bite].includes(o.do) && far(o, q) < 5 && Math.abs(o.y - q.y) < 1); if (!lump) return false;
      q.actAt = g.time + k.every * (0.8 + g.rnd() * 0.4); lump.do = DO.stagger; lump.until = g.time + 3; lump.held = q; act(q, 'throw', 1.6, 0.95, () => { if (lump.dead) return; const v = throwAt(q, h, 19, S.gravity, 2.6); lump.x = q.x + Math.sin(q.yaw) * 0.6; lump.z = q.z + Math.cos(q.yaw) * 0.6; lump.y = q.y + 2.4; lump.yaw = q.yaw; H.throwIt(lump, v.x, v.y, v.z); }); return true;
    },
    screamer(q, h, k, d) { if (d > 24 || !seen(q, h)) return false; q.actAt = g.time + 14; act(q, 'scream', 2.4, 1.5, () => { for (const o of H.list) if (far(o, q) < 18) { o.rage = g.time + 8; H.wake(o); } g.callMore(q, Math.ceil(10 * S.crowd(g.living().length) * 2)); }); return true; },
    climber(q, h, k, d) { if (d < 3 || d > 7.5 || !q.direct) return false; q.actAt = g.time + 5 + g.rnd() * 3; const v = throwAt(q, h, 9.5, S.gravity, 0.2); H.throwIt(q, v.x, Math.max(3, v.y), v.z); q.thrown = false; q.leapt = true; q.biteAt = 0; H.news.push(['act', q.id, 'leap', 0.6]); return true; },
    brute(q, h, k, d) { if (d > 2.9 || Math.abs(h.y - q.y) > 1.6) return false; q.actAt = g.time + 1.9; act(q, 'pound', 1.25, 0.6, () => pound(q, 3.1, g.level.bite * k.bite, 7)); return true; },
    butcher(q, h, k, d) {
      const angry = q.hp < q.max * 0.45; q.speed = k.speed * (angry ? 1.3 : 1); q.climbs = true;
      if (q.charge) return true;
      if (d < 3.4 && Math.abs(h.y - q.y) < 2 && g.time >= (q.swingAt || 0)) { q.swingAt = g.time + (angry ? 1.5 : 2.1); act(q, 'cleave', 1.15, 0.55, () => pound(q, 3.9, k.bite, 8)); return true; }
      if (d > 5 && d < 24 && Math.abs(h.y - q.y) < 1.2 && g.time >= (q.chargeAt || 0) && seen(q, h)) { q.chargeAt = g.time + k.every * (angry ? 0.65 : 1); act(q, 'roar', 1.1, 1.05, () => { q.charge = { until: g.time + 2.4, yaw: Math.atan2(h.x - q.x, h.z - q.z), hit: new Set() }; }); return true; }
      return false;
    },
  };
  // Hits everyone in front.
  function pound(q, reach, damage, push) { H.news.push(['pound', q.x, q.y, q.z, q.size]); for (const h of g.living()) { const d = far(h, q); if (d > reach + 0.3 || Math.abs(h.y - q.y) > 2 || (d > 1.2 && Math.abs(angle(Math.atan2(h.x - q.x, h.z - q.z) - q.yaw)) > 1.25)) continue; g.hurtHero(h, damage, q, q.kind); g.knock(h, (h.x - q.x) / (d || 1) * push, 4, (h.z - q.z) / (d || 1) * push, 0.5); } for (const b of [...w.extra.values()]) if (Math.hypot(Math.max(b.x0 - q.x, 0, q.x - b.x1), Math.max(b.z0 - q.z, 0, q.z - b.z1)) < reach * 0.8 && Math.abs(b.y0 - q.y) < 2) g.hitBuild(b.id, q.boss ? 500 : 160, q); }
  // Running in a straight line, through anything the players built.
  function charge(q, dt) {
    const c = q.charge, s = Math.sin(c.yaw), k = Math.cos(c.yaw), sp = S.boss[q.kind].charge; q.do = DO.act; q.until = g.time + 0.3; q.want = c.yaw; q.yaw = c.yaw; const wall = rayHit(w, q.x, q.y + 1, q.z, q.x + s * (sp * dt + q.r), q.y + 1, q.z + k * (sp * dt + q.r), (b) => b.thin || b.extra);
    q.x += s * sp * dt; q.z += k * sp * dt; for (const h of g.living()) if (!c.hit.has(h.id) && far(h, q) < 1.9 && Math.abs(h.y - q.y) < 2) { c.hit.add(h.id); g.hurtHero(h, S.boss[q.kind].bite, q, 'charge'); g.knock(h, s * 11, 5, k * 11, 0.7); } for (const o of H.list) if (o !== q && !o.boss && far(o, q) < 1.5) H.throwIt(o, s * 8 + (o.x - q.x) * 4, 5, k * 8 + (o.z - q.z) * 4);
    for (const b of [...w.extra.values()]) if (q.x > b.x0 - 1.2 && q.x < b.x1 + 1.2 && q.z > b.z0 - 1.2 && q.z < b.z1 + 1.2 && Math.abs(b.y0 - q.y) < 2) g.hitBuild(b.id, 5000, q);
    if (wall || g.time > c.until) { q.charge = null; q.do = DO.stagger; q.until = g.time + (wall ? 2.6 : 0.6); q.shield = wall ? 1.6 : 1; g.wait(2.6, () => { q.shield = 1; }); if (wall) { H.news.push(['crash', q.x, q.y, q.z]); H.news.push(['act', q.id, 'dazed', 2.6]); } }
  }
  g.special = (q, dt) => {
    if (q.charge) { charge(q, dt); return true; } const f = KIND[q.kind]; if (!f || g.time < q.actAt || q.crawls || q.do === DO.smash && q.kind !== 'brute') return false; const h = q.foe; if (!h || !h.alive) return false;
    const k = S.zombies[q.kind] || S.boss[q.kind], did = f(q, h, k, far(q, h)); if (did && q.do === DO.act) face(q, h); return did;
  };
  // Some do one last thing.
  g.onDeathOf = (q) => { if (q.kind === 'bloater') { H.news.push(['splat', q.x, q.y + 1, q.z]); g.weapons.acid(q.x, q.y, q.z, 2.8); for (const h of g.living()) { const d = Math.hypot(h.x - q.x, h.y - q.y, h.z - q.z); if (d < 3) g.hurtHero(h, g.level.bite * 2 * (1 - d / 4), null, 'acid'); } H.blast(q.x, q.y + 0.9, q.z, 2.6, 60, null, 'acid'); } for (const o of H.list) if (o.held === q) { o.held = null; if (o.do === DO.stagger) o.until = 0; } };
  void clamp;
}
module.exports = { createSpecials };
