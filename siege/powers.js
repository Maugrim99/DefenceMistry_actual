'use strict';
// Powers that are earned: arrow barrages, the ogre, the war horn and the dragon.
const { S, PLACES, angle, clamp, floorAt, rayHit, dragonAt, dragonLasts, barrage, sees } = require('./public/shared');
const P = S.powers, METER = { streak: ['barrage', 'archer'], tank: ['ogre', 'knight'], orbs: ['dragon', 'wizard'] };

function createPowers(g) {
  const o = { ogre: null, dragons: [], horns: [], rains: [] }, restUntil = { ogre: [0, 0], dragon: [0, 0] };
  const nameOf = (h, meter) => (meter === 'tank' && g.sideOf(h) === 'def' ? 'horn' : METER[meter][0]);
  // Counts towards a power. A power that is ready waits until it is used.
  g.earn = (h, meter, n) => { if (!h || !h.hero || h.kind !== METER[meter][1]) return; const what = nameOf(h, meter); if (h.ready[what]) return; h[meter] = Math.min(P[what].need, h[meter] + n); if (h[meter] >= P[what].need) { h.ready[what] = true; g.emit('ready', { what }, h.id); } g.tell(h); };
  g.miss = (h) => { if (h.hero && !h.ready.barrage && h.streak) { h.streak = 0; g.tell(h); } };
  g.horned = (u) => o.horns.some((q) => q.team === u.team && g.time < q.until && Math.hypot(q.h.x - u.x, q.h.z - u.z) < P.horn.radius);
  const spend = (h, what, meter) => { h.ready[what] = false; h[meter] = 0; g.tally(h, 'powers'); g.tell(h); };

  o.call = (h, m) => {
    const team = h.team, att = g.sideOf(h) === 'att', busy = (what) => (g.time < restUntil[what][team] ? Math.ceil(restUntil[what][team] - g.time) : 0), no = (text) => g.emit('no', { text }, h.id);
    if (h.kind === 'archer' && h.ready.barrage) {
      if (![m.x, m.z].every(Number.isFinite)) return; const d = Math.hypot(m.x - h.x, m.z - h.z), k = d > P.barrage.reach ? P.barrage.reach / d : 1, x = clamp(h.x + (m.x - h.x) * k, -41, 41), z = clamp(h.z + (m.z - h.z) * k, -46, 78), r = { id: g.newId(), x, z, y: Math.max(0, floorAt(g.world, x, z, 8)), seed: Math.floor(g.rnd() * 1e9), from: att ? -1 : 1, team, at: g.time };
      spend(h, 'barrage', 'streak'); g.tally(h, 'barrages'); for (const a of barrage(r)) g.shoot('rain', a, { x: a.vx, y: a.vy, z: a.vz }, 1, h, { quiet: true, at: g.time + a.at }); g.emit('barrage', { id: r.id, x: +x.toFixed(1), y: +r.y.toFixed(1), z: +z.toFixed(1), seed: r.seed, from: r.from, by: h.id, side: att ? 0 : 1 });
    } else if (h.kind === 'knight' && att && h.ready.ogre) {
      if (o.ogre) return no('An ogre is already on the field'); if (busy('ogre')) return no(`The next ogre needs ${busy('ogre')} more seconds`); spend(h, 'ogre', 'tank'); g.tally(h, 'ogres');
      const x = clamp(h.z > 30 ? h.x : 0, -12, 12), z = 72; o.ogre = { id: g.newId(), team, by: h, x, z, y: floorAt(g.world, x, z, 5), yaw: Math.PI, bolts: 0, until: g.time + P.ogre.seconds, nextAt: g.time + 2.2, slowUntil: 0, state: 'roar', stateAt: g.time, path: null }; g.emit('ogre', { by: h.id, id: o.ogre.id });
    } else if (h.kind === 'knight' && !att && h.ready.horn) { spend(h, 'horn', 'tank'); g.tally(h, 'horns'); o.horns.push({ h, team, until: g.time + P.horn.seconds }); g.emit('horn', { by: h.id }); }
    else if (h.kind === 'wizard' && h.ready.dragon) {
      if (![m.x, m.z, m.yaw].every(Number.isFinite)) return; if (o.dragons.some((d) => d.team === team)) return no('Your dragon is already here'); if (busy('dragon')) return no(`The next dragon needs ${busy('dragon')} more seconds`); spend(h, 'dragon', 'orbs'); g.tally(h, 'dragons');
      const x = clamp(m.x, -36, 36), z = clamp(m.z, -40, 66), d = { id: g.newId(), x, z, yaw: angle(m.yaw), base: floorAt(g.world, x, z, 20) * 0.6, team, by: h, at: g.time, hp: P.dragon.health, last: -99, fled: 0 }; o.dragons.push(d); g.emit('dragon', { id: d.id, x: +x.toFixed(1), z: +z.toFixed(1), yaw: +d.yaw.toFixed(2), base: d.base, by: h.id, side: att ? 0 : 1 });
    }
  };

  // ---------- The ogre ----------
  function ogreEnds(dead) { const e = o.ogre; g.emit('ogreEnd', { dead, x: +e.x.toFixed(1), z: +e.z.toFixed(1) }); o.ogre = null; restUntil.ogre[e.team] = g.time + P.rest; }
  function stepOgre(dt) {
    const e = o.ogre, O = P.ogre; if (!e) return; if (g.time > e.until) return ogreEnds(false); if (g.time < e.stateAt + 2 && e.state === 'roar') return; const w = g.world, reachFoe = () => g.foes(e.team).filter((u) => Math.hypot(u.x - e.x, u.z - e.z) < O.reach + 0.3 && Math.abs(u.y - e.y) < 3.2).sort((a, b) => g.far(e, a) - g.far(e, b))[0];
    const goal = g.machines.ogreGoal(e); let tx = goal.x, tz = goal.z; const hit = goal.id && Math.hypot(e.x - goal.x, e.z - goal.z) < 1.1, foe = reachFoe(), face = foe && !hit ? Math.atan2(foe.x - e.x, foe.z - e.z) : hit ? Math.PI : Math.atan2(tx - e.x, tz - e.z);
    e.yaw += clamp(angle(face - e.yaw), -3 * dt, 3 * dt);
    if ((hit || foe) && g.time >= e.nextAt) { e.nextAt = g.time + O.wait; e.state = 'smash'; e.stateAt = g.time; const target = hit ? goal.id : null; g.wait(0.45, () => { if (o.ogre !== e) return; if (target) g.machines.damage(target, O.gate, e.by, 'ogre');
      const fx = e.x + Math.sin(e.yaw) * 1.9, fz = e.z + Math.cos(e.yaw) * 1.9; for (const u of g.foes(e.team)) { const d = Math.hypot(u.x - fx, u.z - fz); if (d > 2.7 || Math.abs(u.y - e.y) > 3.2 || !sees(w, { x: e.x, y: e.y + 2.4, z: e.z }, { x: u.x, y: u.y + 1.2, z: u.z })) continue; const dx = u.x - e.x, dz = u.z - e.z, l = Math.hypot(dx, dz) || 1; g.hurt(u, O.damage, e.by, 'ogre', { from: e }); if (u.alive) g.shove(u, dx / l * 9, dz / l * 9, 5, 0.5); } }); }
    const busy = g.time < e.stateAt + 0.95 && e.state === 'smash'; if (!hit && !busy && !(foe && Math.hypot(foe.x - e.x, foe.z - e.z) < 2)) {
      e.state = 'run'; const next = g.army.route(e, { x: tx, z: tz, y: 0 }, e); if (next) { tx = next.x; tz = next.z; } const d = Math.hypot(tx - e.x, tz - e.z) || 1, v = O.speed * (g.time < e.slowUntil ? O.slow : 1) * (e.bolts > 1 ? 0.72 : 1) * dt, k = Math.min(1, v / d), x = e.x + (tx - e.x) * k, z = e.z + (tz - e.z) * k;
      if (!rayHit(w, e.x, e.y + 1.4, e.z, x + (tx - e.x) / d, e.y + 1.4, z + (tz - e.z) / d) || (hitBreakable(w, e, tx, tz))) { e.x = x; e.z = z; } else { e.x = x; e.z = z; } e.y += (floorAt(w, e.x, e.z, e.y + 0.6) - e.y) * Math.min(1, dt * 8);
    } else if (!busy) e.state = 'stand';
  }
  const hitBreakable = () => false;
  o.shot = (s) => { const e = o.ogre; if (!e) return; if (s.k === 'great' && s.by && s.by.hero) { e.bolts++; g.tally(s.by, 'ogreBolts'); s.by.score += 40; g.emit('ogreHit', { bolts: e.bolts, x: +s.px.toFixed(2), y: +s.py.toFixed(2), z: +s.pz.toFixed(2), vx: +s.vx.toFixed(1), vy: +s.vy.toFixed(1), vz: +s.vz.toFixed(1) }); if (e.bolts >= P.ogre.bolts) ogreEnds(true); } else if (s.k === 'orb') e.slowUntil = g.time + 1.8; };
  o.slow = (seconds) => { if (o.ogre) o.ogre.slowUntil = Math.max(o.ogre.slowUntil, g.time + seconds); };

  // ---------- The dragon ----------
  o.wound = (d, s) => { if (d.fled) return; const n = s.k === 'great' ? P.dragon.bolt : s.k === 'orb' ? P.dragon.orb : P.dragon.arrow; d.hp -= n; if (s.by && s.by.hero) s.by.score += n; g.emit('dragonHit', { id: d.id }); if (d.hp <= 0) { d.fled = g.time - d.at; g.emit('dragonFlees', { id: d.id, fled: +d.fled.toFixed(2) }); if (s.by) g.tally(s.by, 'drove'); } };
  function stepDragons() {
    for (const d of o.dragons) { const t = g.time - d.at, q = dragonAt(d, t); d.now = q; if (t > dragonLasts() + 1) { d.over = true; restUntil.dragon[d.team] = g.time + P.restDragon; continue; }
      if (q.fire && q.s - d.last > 2.6) { d.last = q.s; const x = d.x + Math.sin(d.yaw) * q.s, z = d.z + Math.cos(d.yaw) * q.s, y = floorAt(g.world, x, z, 40); g.fires.push({ x, y, z, r: P.dragon.wide, until: g.time + P.dragon.seconds, team: d.team, by: d.by, burn: P.dragon.burn, how: 'dragon', lit: true }); g.emit('flames', { x: +x.toFixed(1), y: +y.toFixed(1), z: +z.toFixed(1), r: P.dragon.wide, s: P.dragon.seconds, how: 'dragon' });
        for (const u of g.foes(d.team)) if (Math.hypot(u.x - x, u.z - z) < P.dragon.wide + 0.4 && Math.abs(u.y - y) < 2) g.hurt(u, P.dragon.damage, d.by, 'dragon', { from: { x, z }, above: true }); g.machines.scorch(x, y, z, P.dragon.wide, d); } }
    o.dragons = o.dragons.filter((d) => !d.over); o.horns = o.horns.filter((q) => g.time < q.until && q.h.alive);
  }
  o.step = (dt) => { stepOgre(dt); stepDragons(); };
  // Big things a shot can hit, as balls (high: stretched upwards).
  o.targets = (s) => { const l = [], e = o.ogre; if (e && e.team !== s.team) for (const [y, r] of [[1.2, 0.95], [2.7, 1.25], [4.2, 0.75]]) l.push({ id: e.id, x: e.x, y: e.y + y, z: e.z, r, hurt: (q) => o.shot(q) }); for (const d of o.dragons) if (d.team !== s.team && d.now) for (const k of [-2, 0, 2.2]) l.push({ id: d.id, x: d.now.x + Math.sin(d.yaw) * k, y: d.now.y, z: d.now.z + Math.cos(d.yaw) * k, r: 1.5, hurt: (q) => o.wound(d, q) }); return l; };
  o.row = () => { const e = o.ogre; return e ? [e.id, +e.x.toFixed(2), +e.y.toFixed(2), +e.z.toFixed(2), +e.yaw.toFixed(2), ['stand', 'run', 'smash', 'roar'].indexOf(e.state), e.bolts, +e.stateAt.toFixed(2)] : null; };
  void PLACES; return o;
}
module.exports = { createPowers };
