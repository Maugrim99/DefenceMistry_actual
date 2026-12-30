'use strict';
// How the boss decides where to drive and when to shoot.
const { S, WEAPONS, muzzle, flight } = require('./public/shared');

// How close a shot at this angle and power comes to the target, ignoring hills in between.
function missBy(g, t, target, kind, angle, power) {
  const w = WEAPONS[kind], m = muzzle(t, angle, g.size(t)), dx = (target.x - m.x), dy = target.y + 9 - m.y;
  let best = Infinity;
  flight(w, m.dx, m.dy, power * S.speedPerPower * (w.speed || 1), g.wind, 0.04, (x, y) => { best = Math.min(best, Math.hypot(x - dx, y - dy)); return y < dy - 60; });
  return best;
}
const nearest = (g, t, reach, wanted) => {
  let best = null, near = reach;
  for (const q of g.tanks.values()) {
    if (q === t || q.hp <= 0 || q.safeUntil > g.time || !wanted(q)) continue;
    const d = Math.abs((q.x - t.x));
    if (d < near) { near = d; best = q; }
  }
  return best;
};
// error: how far off the power may be, as a share. The nearer the target, the less it matters.
function shoot(g, t, target, kind, error, rnd) {
  const w = WEAPONS[kind], right = (target.x - t.x) > 0, turn = (a) => (right ? a : 180 - a);
  let angle = w.back ? 32 + rnd() * 14 : 48 + rnd() * 26, power = 100, miss = Infinity;
  const consider = (a, p) => { const d = missBy(g, t, target, kind, turn(a), p); if (d < miss) { miss = d; angle = a; power = p; } };
  if (w.life) for (let a = S.lowest; a <= 50; a += 2.5) consider(a, 100); // short-lived shots go straight at the target
  else { const a = angle; for (let p = 12; p <= 100; p += 4) consider(a, p); const near = power; for (let p = near - 3; p <= near + 3; p++) consider(a, Math.min(100, p)); }
  if (miss > 70) return false;
  return g.fire(t.id, kind, turn(angle) + (rnd() - 0.5) * 4, power * (1 + (rnd() * 2 - 1) * error));
}
function wander(g, t, target, rnd, close, far) {
  const b = t.brain;
  if (g.time < (b.moveAt || 0)) {
    // stuck against a slope: try the other way
    if (t.dir && g.time - b.checked > 1) { if (Math.abs((t.x - b.x)) < 8) t.dir = -t.dir; b.x = t.x; b.checked = g.time; }
    return;
  }
  b.moveAt = g.time + 1.5 + rnd() * 3; b.x = t.x; b.checked = g.time;
  const away = target ? (target.x - t.x) : 0;
  t.dir = target && Math.abs(away) > far ? Math.sign(away) : target && Math.abs(away) < close ? -Math.sign(away) : [-1, 0, 0, 1][Math.floor(rnd() * 4)];
}
function bossThink(g, t, rnd) {
  const target = nearest(g, t, S.world, (q) => q.kind === 'player');
  wander(g, t, target, rnd, 170, 420);
  const b = t.brain;
  if (!target || !g.ready(t) || g.time < t.reloadAt || g.time < (b.fireAt || 0)) return;
  b.fireAt = g.time + 0.5 + rnd();
  shoot(g, t, target, 'boss', 0.1, rnd);
}
module.exports = { bossThink, shoot };
