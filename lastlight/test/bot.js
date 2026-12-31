'use strict';
// Computer players for the tests. They move, aim, build and open crates through the same calls that real players use, with human-like delays and misses.
const Sh = require('../public/shared'), { S, DO, angle, clamp, floorAt, sees, near, lob } = Sh;

// skill: 0 (new to shooters) to 1 (very good).
function createBots(g, n, { skill = 0.5, rnd = Math.random } = {}) {
  const bots = [], P = g.horde.paths, fields = new Map(), w = g.world, dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  for (let i = 1; i <= n; i++) { g.addPlayer(i, `Bot ${i}`); bots.push({ id: i, h: g.heroes.get(i), i, aimAt: 0, shootAt: 0, foe: null, thinkAt: 0, dir: null, done: new Set(), built: -1, stamina: 4, skill: clamp(skill + (rnd() - 0.5) * 0.3) }); }
  function field(goal) { const key = `${goal.x.toFixed(1)},${goal.y || 0},${goal.z.toFixed(1)}/${[...w.down]}`; let f = fields.get(key); if (!f) { f = P.makeField(); P.search(f, [{ x: goal.x, y: goal.y || 0, z: goal.z }], false); fields.set(key, f); } return f; }
  const wall = (x, z, y) => near(w, x, z).boxes.some((b) => !b.thin && b.y1 > y + 0.55 && b.y0 < y + 1.6 && x > b.x0 - 0.3 && x < b.x1 + 0.3 && z > b.z0 - 0.3 && z < b.z1 + 0.3);
  function go(h, x, z, dt, speed) { // one step in a straight line, sliding along walls
    const dx = x - h.x, dz = z - h.z, d = Math.hypot(dx, dz); if (d < 0.05) return; const m = Math.min(d, speed * dt), sx = dx / d * m, sz = dz / d * m; for (const [a, b] of [[sx, sz], [sx, 0], [0, sz]]) { const X = h.x + a, Z = h.z + b; if ((a || b) && !wall(X, Z, h.y)) { h.X = X; h.Z = Z; return; } }
  }
  function walk(b, goal, dt, speed) { const h = b.h, a = P.nodeAt(h.x, h.y, h.z); if (a < 0) return false; const f = field(goal); let q = f.next[a]; if (q < 0) { go(h, goal.x, goal.z, dt, speed); return dist(h, goal) < 1; } const up = P.Y[q] - h.y; for (let i = 0; i < 1; i++) { const e = f.next[q]; if (e >= 0 && Math.abs(P.Y[e] - P.Y[q]) < 0.4 && Math.abs(up) < 0.4) q = e; } go(h, P.X[q], P.Z[q], dt, speed); if (Math.abs(up) > 0.55) { h.X = P.X[q]; h.Z = P.Z[q]; h.Y = P.Y[q]; } return false; }
  function crateGoal(b) { const h = b.h, hold = g.phase === 'hold' || g.phase === 'boss' ? `/${g.director.wave}` : ''; let best = null, far = g.phase === 'hold' ? (h.hp < 55 ? 14 : 0) : 60; for (const c of g.crates()) { if (!c.id.startsWith(`c${g.stage}`) && g.phase !== 'boss') continue; const k = c.kind === 'supply' ? `${c.id}/${g.stage}/${g.phase === 'hold' ? g.director.wave : -1}` : c.id; if (b.done.has(k + hold) || (c.kind === 'gold' && !g.top().includes(h)) || (c.kind === 'supply' && h.opened.has(k))) continue; const d = dist(h, c); if (d < far) { far = d; best = { ...c, k: k + hold }; } } return best; }
  const WORTH = { pistol: 0, smg: 3, shotgun: 3, rifle: 5, sniper: 2, auto: 6, heavy: 7, grenade: 4, rocket: 5, bow: 0, crossbow: 2 };
  function openIt(b, c) { b.done.add(c.k); const h = b.h; g.use(b.id, c.id); const o = h.offers[c.id]; if (o) { const u = h.guns[S.weapons[o].slot]; if (!u || WORTH[o] > WORTH[u.k]) g.use(b.id, c.id); } }
  function construct(b) { // one thing a second, on the side the horde comes from
    const h = b.h, o = g.holdout(), l = ['turret', 'fence', 'steel', 'spikes', 'wire', 'sandbags', 'planks'].filter((k) => S.builds[k].rank <= h.rank && S.builds[k].cost <= h.supplies); if (!l.length) return; const door = w.map.slots.find((s) => dist(s, h) < 3 && Math.abs(s.y - h.y) < 1 && !g.defences.all.has(s.id)); if (door) return g.use(b.id, door.id);
    const k = l[0] === 'turret' ? 'turret' : l[Math.floor(rnd() * l.length)], r = o.roads[Math.floor(rnd() * o.roads.length)], a = Math.atan2(r.to.x - h.x, r.to.z - h.z) + (rnd() - 0.5); g.act(b.id, { type: 'build', kind: k, x: h.x + Math.sin(a) * 2.6, z: h.z + Math.cos(a) * 2.6, turn: Math.abs(Math.sin(a)) > 0.7 ? 1 : 0 });
  }
  function fight(b, t) {
    const h = b.h, eye = { x: h.x, y: h.y + S.eye, z: h.z }; if (t > b.aimAt) { // choose who to shoot
      b.aimAt = t + 0.25 + (1 - b.skill) * 0.25; let best = null, score = 1e9; for (const q of g.horde.list) { const d = dist(q, h) + Math.abs(q.y - h.y) * 1.5; if (d > 40 || (!q.awake && d > 12)) continue; const s = d * (q === b.foe ? 0.7 : 1) * (q.kind === 'runner' ? 1 : d > 7 ? 0.7 : 1) * (q.boss ? 1.4 : 1); if (s < score && sees(w, eye, { x: q.x, y: q.y + (q.crawls ? 0.3 : 1.3) * q.size, z: q.z }, (o) => o.extra || o.thin || o.look === 'fence')) { score = s; best = q; } } if (best !== b.foe) { b.foe = best; b.shootAt = Math.max(b.shootAt, t + 0.32 - b.skill * 0.18); }
    }
    const q = b.foe; if (!q || q.dead || t < b.shootAt) return; const d = dist(q, h), crowd = g.horde.list.filter((o) => dist(o, q) < 3.5).length, main = h.guns.main, big = h.guns.heavy; let slot = 'side';
    if (big && big.mag + big.spare > 0 && d > 7 && (crowd > 5 || q.hp > 400)) slot = 'heavy'; else if (main && main.mag + Math.max(0, main.spare) > 0 && (d < (S.weapons[main.k].pellets ? 14 : 40))) slot = 'main'; if (h.weapon !== slot) { g.act(b.id, { type: 'swap', slot }); b.shootAt = t + 0.35; return; }
    const u = h.guns[slot], W = S.weapons[u.k]; if (u.mag <= 0) { if (d < 1.9) { g.act(b.id, { type: 'swap', slot: 'knife' }); } else g.act(b.id, { type: 'reload' }); if (h.weapon !== 'knife') { b.shootAt = t + 0.1; return; } } else if (h.reloadAt && !(W.each && u.mag > 0)) return;
    const head = rnd() < 0.15 + b.skill * 0.45 && !q.crawls, wide = (0.045 - b.skill * 0.032) * (1 + 3 / (d + 1)) * (W.auto ? 1.25 : 1), err = () => (rnd() + rnd() - 1) * wide, y = q.y + (q.crawls ? 0.25 : head ? 1.6 : 1.15) * q.size, lead = W.speed ? d / W.speed : 0, X = q.x + q.vx * lead - eye.x, Z = q.z + q.vz * lead - eye.z, flat = Math.hypot(X, Z); let pitch = Math.atan2(y - eye.y, flat); if (W.shot) pitch = lob(W.speed, S.shots[W.shot].gravity, flat, y - eye.y);
    const yaw = Math.atan2(X, Z) + err(); h.yaw = yaw; g.act(b.id, { type: 'shoot', w: h.guns[h.weapon].k, x: eye.x, y: eye.y, z: eye.z, yaw, pitch: pitch + err(), seed: Math.floor(rnd() * 4e9), t, aim: d > 8, fire: 0, power: 1 }); b.shootAt = t + Math.max(W.wait, W.auto ? (rnd() < 0.12 ? 0.35 : W.wait) : 0.3 - b.skill * 0.12);
  }
  // Steps away from teeth, towards room, without leaving the place that must be held.
  function dodge(b, home, keep) {
    const h = b.h, close = g.horde.list.filter((q) => q.awake && Math.abs(q.y - h.y) < 2 && dist(q, h) < 7.5); let danger = 0; for (const q of close) danger += 1 / (0.5 + dist(q, h)) ** 2; if (danger < 0.06 && !g.weapons.pools.some((f) => dist(f, h) < f.r + 0.5) && !g.weapons.fires.some((f) => dist(f, h) < f.r + 0.5)) return null;
    let best = null, least = 1e9; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, s = Math.sin(a), c = Math.cos(a); let k = 0; for (const m of [0.7, 1.5, 2.6, 3.8]) { const x = h.x + s * m, z = h.z + c * m; if (wall(x, z, h.y) || Math.abs(floorAt(w, x, z, h.y) - h.y) > 0.6) { k += (4.5 - m) * 0.4; break; } for (const q of close) k += 0.5 / (0.35 + Math.hypot(q.x - x, q.z - z)) ** 2 * (q.crawls ? 0.5 : 1); for (const f of [...g.weapons.pools, ...g.weapons.fires]) if (Math.hypot(f.x - x, f.z - z) < f.r + 0.4) k += 1.5; } const out = Math.max(0, Math.hypot(h.x + s * 3 - home.x, h.z + c * 3 - home.z) - keep); k += out * 0.12 + rnd() * 0.25 * (1.2 - b.skill); if (b.dir !== null && Math.abs(angle(a - b.dir)) < 0.5) k -= 0.12; if (k < least) { least = k; best = a; } } return best;
  }
  function step(dt) {
    const t = g.time; if (t < 0) return;
    for (const b of bots) {
      const h = b.h; if (!h.alive) continue; h.X = h.x; h.Z = h.z; h.Y = undefined; const o = g.holdout(), ph = g.phase, keep = ph === 'boss' || ph === 'omen' ? 12 : 9, slow = S.weapons[h.guns[h.weapon]?.k]?.slow || 1, run = S.run * slow * (h.ups.has('legs') ? 1.08 : 1);
      const at = ph === 'escape' ? w.map.exit : { x: o.at.x + Math.sin(b.i * 2.4) * 2.6, y: o.at.y || 0, z: o.at.z + Math.cos(b.i * 2.4) * 2.6 }; if (h.pending.length && rnd() < dt) g.upgrade(b.id, Math.floor(rnd() * 3));
      if (t > b.thinkAt) { b.thinkAt = t + 0.12 + (1 - b.skill) * 0.16; b.dir = ph === 'move' && !g.horde.list.some((q) => q.awake && dist(q, h) < 4) ? null : dodge(b, at, ph === 'escape' ? 3 : keep); const c = ph === 'setup' || ph === 'hold' || (ph === 'move' && dist(h, at) < 14) ? crateGoal(b) : null; b.crate = c; }
      if (b.dir !== null) { const fast = b.stamina > 0 && b.skill > 0.25; b.stamina = clamp(b.stamina + (fast ? -dt : dt * 0.6), -1, 4); go(h, h.x + Math.sin(b.dir) * 2, h.z + Math.cos(b.dir) * 2, dt, fast ? run * 1.2 : run); if (h.X === h.x && h.Z === h.z) b.dir = rnd() * 6.28; }
      else { b.stamina = Math.min(4, b.stamina + dt * 0.6); if (b.crate) { if (dist(h, b.crate) < 2.1 && Math.abs((b.crate.y || 0) - h.y) < 1.7) { openIt(b, b.crate); b.crate = null; } else walk(b, b.crate, dt, run); } else if (dist(h, at) > (ph === 'move' || ph === 'escape' ? 1.4 : 4) || Math.abs(h.y - at.y) > 1.5) walk(b, at, dt, run); }
      if (ph === 'setup' && !b.crate && t > (b.buildAt || 0)) { b.buildAt = t + 1.2; construct(b); }
      if (t > (b.lookAt || 0)) { b.lookAt = t + 2; b.loose = b.wx !== undefined && Math.hypot(h.x - b.wx, h.z - b.wz) < 0.15 && dist(h, b.crate || at) > 2 ? t + 0.7 : 0; b.way = rnd() * 6.28; b.wx = h.x; b.wz = h.z; } if (b.loose > t) { h.Y = undefined; h.X = h.x; h.Z = h.z; go(h, h.x + Math.sin(b.way) * 2, h.z + Math.cos(b.way) * 2, dt, run); }
      const y = h.Y ?? floorAt(w, h.X, h.Z, h.y + 0.15), y2 = h.y - y > 0.6 ? Math.max(y, h.y - 6 * dt) : y; g.move(b.id, { epoch: h.epoch, x: h.X, y: y2, z: h.Z, yaw: h.yaw, pitch: h.pitch, flags: y2 > y + 0.05 ? 0 : 1 }); fight(b, t);
    }
  }
  return { bots, step };
}
module.exports = { createBots };
