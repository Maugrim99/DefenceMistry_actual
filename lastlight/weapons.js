'use strict';
// Guns, blades, arrows and explosions. The shooter's browser shows the shot at once; what it hit is decided here.
const Sh = require('./public/shared'), { S, clamp, angle, rayHit, shotAt, aimAt, pellets, near, inside } = Sh;

function createWeapons(g) {
  const w = g.world, H = g.horde, shots = [], fires = [], pools = [], flares = [], barrels = new Map(), W = { shots, fires, pools, flares, barrels }; let serial = 1;
  for (const b of w.map.barrels) barrels.set(b.id, { ...b, hp: 55 });
  W.give = (h, k, ammo = true) => { const d = S.weapons[k], old = h.guns[d.slot]; h.guns[d.slot] = { k, mag: d.mag || 0, spare: d.spare === Infinity ? -1 : ammo ? d.spare || 0 : 0, fire: d.fire || 0, ups: old && old.k === k ? old.ups : new Set() }; h.weapon = d.slot; h.reloadAt = 0; g.tell(h); };
  const magOf = (h, u) => Math.round(S.weapons[u.k].mag * (u.ups.has('mag') && S.weapons[u.k].mag > 1 ? 1.6 : 1)); W.magOf = magOf;
  const loud = (h, d, u, reach) => { const n = (u && u.ups.has('quiet') ? 0.34 : 1) * reach; if (n > 0) H.noise(h.x, h.z, n); };
  // Bullets go through what players built, but not through walls.
  const SKIP = (b) => b.thin || b.look === 'fence' || (b.extra && b.kind !== 'drum');
  const blood = (q, x, y, z, d, part) => { if (g.blood.length < 60) g.blood.push([+x.toFixed(2), +y.toFixed(2), +z.toFixed(2), +d.x.toFixed(2), +d.z.toFixed(2), part === 'head' ? 1 : 0, q.id]); };

  W.shoot = (h, m) => {
    if (!h.alive || g.phase === 'over') return; const u = h.guns[h.weapon]; if (!u || u.k !== m.w) return; const d = S.weapons[u.k], t = g.time;
    if (![m.x, m.y, m.z, m.yaw, m.pitch].every(Number.isFinite) || Math.hypot(m.x - h.x, m.z - h.z) > 2.5 || Math.abs(m.y - h.y - 1.5) > 2) return;
    if (t < (h.shotAt || 0) - 0.04) return; if (h.reloadAt && !(d.each && u.mag > 0)) return; if (d.mag && u.mag <= 0) return;
    h.shotAt = t + d.wait * 0.94; h.reloadAt = 0; const pitch = clamp(m.pitch, -1.5, 1.5), at = clamp(Number(m.t) || t, t - 0.45, t), from = { x: m.x, y: m.y, z: m.z }, seed = m.seed >>> 0;
    if (h.weapon === 'knife') return stab(h, d, from, m.yaw, pitch, at);
    if (d.mag) { u.mag--; if (!u.mag && d.reload === 0) refill(h, u); g.tell(h); } h.shotsFired = (h.shotsFired || 0) + 1; loud(h, d, u, d.noise);
    if (d.shot) { const lit = !!m.fire && u.fire > 0; if (lit) u.fire--; const power = d.draw ? clamp(Number(m.power) || 0, 0.25, 1) : 1, v = aimAt(m.yaw, pitch), sp = d.speed * (d.draw ? 0.45 + 0.55 * power : 1); launch(d.shot, from, { x: v.x * sp, y: v.y * sp, z: v.z * sp }, h, { damage: d.damage * power, pierce: d.pierce || 0, lit, blast: d.blast ? d.blast * (u.ups.has('blast') ? 1.35 : 1) : 0, bang: u.ups.has('bang') }); return; }
    g.emit('shot', { by: h.id, w: u.k, x: r2(from.x), y: r2(from.y), z: r2(from.z), yaw: r3(m.yaw), pitch: r3(pitch), seed, k: m.aim ? 0.35 : 1 });
    const dmg = d.damage * (u.ups.has('power') ? 1.3 : 1), tally = new Map(); let shown = 0;
    for (const v of pellets(u.k, m.yaw, pitch, seed, m.aim ? 0.35 : 1)) {
      const wall = rayHit(w, from.x, from.y, from.z, from.x + v.x * d.range, from.y + v.y * d.range, from.z + v.z * d.range, SKIP), far = wall ? wall.t * d.range : d.range; let left = d.pierce || 1, k = 1;
      const tank = barrelAlong(from, v, far); if (wall && wall.box) { if (wall.box.glass) g.smashGlass(wall.box.id); if (wall.box.alarm) g.alarm(wall.box); if (wall.box.kind === 'drum') g.defences.hit(wall.box.id, dmg, null, h); }
      for (const o of H.along(from, v, tank ? tank.t : far, at)) { if (left-- <= 0) break; const n = dmg * k * (o.part === 'head' ? S.head : o.part === 'legs' ? S.legs : 1) * (d.pellets ? 1 - 0.55 * o.t / d.range : 1), e = tally.get(o.q) || { n: 0, part: o.part }; e.n += n; if (o.part === 'head') e.part = 'head'; e.d = v; e.t = o.t; tally.set(o.q, e); if (shown++ < 4) blood(o.q, from.x + v.x * o.t, from.y + v.y * o.t, from.z + v.z * o.t, v, o.part); k *= 0.8; }
      if (tank && left > 0) W.hitBarrel(tank.b, dmg, h);
    }
    for (const [q, e] of tally) { const far = 1 - clamp(e.t / 30) * 0.7; if (e.part === 'head') h.heads++; H.hurt(q, e.n, h, u.k, { part: e.part, dx: e.d.x, dz: e.d.z, push: (d.push || 0.6) * far, force: d.pellets ? 6 * far : u.k === 'sniper' ? 6 : 2.5 }); if (u.ups.has('fire')) H.burn(q, h); }
    if (tally.size) g.emit('mark', { head: [...tally.values()].some((e) => e.part === 'head'), dead: [...tally.keys()].some((q) => q.dead) }, h.id);
  };
  function stab(h, d, from, yaw, pitch, at) {
    g.emit('swing', { by: h.id }); let n = 0, dead = false, head = false; const v = aimAt(yaw, pitch);
    for (const q of H.list.slice().sort((a, b) => dist(a, h) - dist(b, h))) { if (n >= d.most) break; const dd = dist(q, h) - q.r; if (dd > d.reach || Math.abs(q.y - h.y) > 1.7) continue; if (Math.abs(angle(Math.atan2(q.x - h.x, q.z - h.z) - yaw)) > d.arc && dd > 0.6) continue; n++; const hi = pitch > -0.45 && !q.crawls; if (hi) head = true; const sleeping = !q.awake; H.hurt(q, d.damage * (sleeping ? 4 : 1), h, 'knife', { part: hi ? 'head' : 'body', dx: v.x, dz: v.z, push: 2.8, force: 3 }); if (q.dead) dead = true; blood(q, q.x, q.y + 1.3 * q.size, q.z, v, 'body'); }
    void at; if (n) g.emit('mark', { head: false, dead }, h.id); void head;
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  function refill(h, u) { const need = magOf(h, u) - u.mag, n = u.spare < 0 ? need : Math.min(need, u.spare); u.mag += n; if (u.spare > 0) u.spare -= n; g.tell(h); return n; }
  const reloadTime = (u) => S.weapons[u.k].reload * (u.ups.has('reload') ? 0.65 : 1); W.reloadTime = reloadTime;
  W.reload = (h) => { const u = h.guns[h.weapon]; if (!h.alive || !u || !S.weapons[u.k].reload || h.reloadAt || u.mag >= magOf(h, u) || u.spare === 0) return; h.reloadAt = g.time + reloadTime(u); g.emit('reload', { by: h.id, w: u.k }); g.tell(h); };
  W.swap = (h, slot) => { if (h.alive && S.slots.includes(slot) && h.guns[slot] && h.weapon !== slot) { h.weapon = slot; h.reloadAt = 0; h.shotAt = g.time + 0.3; g.tell(h); } };
  W.ammo = (h, share = 0.5) => { for (const u of Object.values(h.guns)) { const d = S.weapons[u.k]; if (u.spare >= 0 && d.most) u.spare = Math.min(d.most, u.spare + Math.ceil(d.most * share)); if (d.fire) u.fire = Math.min(12, u.fire + d.fire); } g.tell(h); };

  // ---------- Things that fly ----------
  function launch(k, from, v, by, o = {}) { const s = { id: serial++, k, x: from.x, y: from.y, z: from.z, vx: v.x, vy: v.y, vz: v.z, at: g.time, by, hit: new Set(), ...o }; s.px = s.x; s.py = s.y; s.pz = s.z; shots.push(s); g.emit('fly', { id: s.id, k, by: by ? by.id : 0, x: r2(s.x), y: r2(s.y), z: r2(s.z), vx: r2(s.vx), vy: r2(s.vy), vz: r2(s.vz), lit: s.lit ? 1 : 0 }); return s; } W.launch = launch;
  W.flare = (h, yaw, pitch) => { if (!h.alive || h.flares <= 0) return; h.flares--; g.tell(h); const v = aimAt(yaw, clamp(pitch + 0.12, -1.4, 1.4)); launch('flare', { x: h.x, y: h.y + 1.5, z: h.z }, { x: v.x * 15, y: v.y * 15, z: v.z * 15 }, h); };
  const done = (s, p, what, on) => { s.done = true; g.emit('land', { id: s.id, x: r2(p.x), y: r2(p.y), z: r2(p.z), what, on }); };
  function stepShots() {
    for (const s of shots) {
      const age = g.time - s.at, p = shotAt(s, age), dx = p.x - s.px, dy = p.y - s.py, dz = p.z - s.pz, len = Math.hypot(dx, dy, dz) || 1e-6, d = { x: dx / len, y: dy / len, z: dz / len }, o = { x: s.px, y: s.py, z: s.pz };
      const wall = rayHit(w, o.x, o.y, o.z, p.x, p.y, p.z, SKIP), far = wall ? wall.t * len : len;
      if (s.k === 'spit' || s.k === 'lump') { // thrown at defenders
        for (const h of g.living()) { const t = clamp(((h.x - o.x) * d.x + (h.y + 1 - o.y) * d.y + (h.z - o.z) * d.z), 0, far); if (Math.hypot(o.x + d.x * t - h.x, (o.y + d.y * t - h.y - 1) * 0.6, o.z + d.z * t - h.z) < 0.6) { g.hurtHero(h, g.level.bite * 1.3, null, 'acid'); splash(s, { x: h.x, y: h.y + 0.05, z: h.z }); break; } }
        if (s.done) continue; if (wall) splash(s, { x: wall.x, y: Math.max(0, wall.ny > 0.5 ? wall.y : Sh.floorAt(w, wall.x + wall.nx * 0.4, wall.z + wall.nz * 0.4, wall.y)), z: wall.z });
      } else if (s.k === 'flare') { if (wall) { const f = { x: wall.x + wall.nx * 0.2, y: Sh.floorAt(w, wall.x + wall.nx * 0.3, wall.z + wall.nz * 0.3, wall.y + 0.1), z: wall.z + wall.nz * 0.2, until: g.time + S.flareSeconds }; flares.push(f); done(s, f, 'flare'); H.noise(f.x, f.z, 18); } }
      else {
        const tank = barrelAlong(o, d, far); const list = H.along(o, d, tank ? tank.t : far, 0);
        if (s.blast) { const q = list.find((e) => e.q.id !== 0); const t = q ? q.t : tank ? tank.t : wall ? far : -1; const bounce = s.k === 'grenade' && !q && !tank && wall && !s.bounced; if (bounce) { s.bounced = true; const v = { x: s.vx, y: s.vy - S.shots.grenade.gravity * age, z: s.vz }, n = v.x * wall.nx + v.y * wall.ny + v.z * wall.nz; Object.assign(s, { x: wall.x + wall.nx * 0.05, y: wall.y + wall.ny * 0.05, z: wall.z + wall.nz * 0.05, vx: (v.x - 2 * n * wall.nx) * 0.45, vy: (v.y - 2 * n * wall.ny) * 0.4, vz: (v.z - 2 * n * wall.nz) * 0.45, at: g.time }); s.px = s.x; s.py = s.y; s.pz = s.z; s.fuse = g.time + 0.7; g.emit('fly', { id: s.id, k: s.k, x: r2(s.x), y: r2(s.y), z: r2(s.z), vx: r2(s.vx), vy: r2(s.vy), vz: r2(s.vz), again: 1 }); continue; } if (t >= 0 || (s.fuse && g.time > s.fuse)) { const m = t >= 0 ? t : 0, e = { x: o.x + d.x * (m - 0.15), y: o.y + d.y * (m - 0.15), z: o.z + d.z * (m - 0.15) }; done(s, e, 'bang'); W.blast(e.x, e.y, e.z, s.blast, s.damage, s.by, s.k); continue; } }
        else {
          for (const e of list) { if (s.hit.has(e.q.id)) continue; s.hit.add(e.q.id); const head = e.part === 'head'; if (head && s.by) s.by.heads++; H.hurt(e.q, s.damage * (head ? S.head : 1), s.by, s.k, { part: e.part, dx: d.x, dz: d.z, push: 3, force: 5 }); blood(e.q, o.x + d.x * e.t, o.y + d.y * e.t, o.z + d.z * e.t, d, e.part); if (s.lit) H.burn(e.q, s.by); if (s.by) g.emit('mark', { head, dead: !!e.q.dead }, s.by.id); if (s.bang) { const b = S.blast.arrow; done(s, e.q, 'bang'); W.blast(o.x + d.x * e.t, o.y + d.y * e.t, o.z + d.z * e.t, b.radius, b.damage, s.by, 'arrow'); break; } if (s.pierce-- <= 0) { done(s, { x: o.x + d.x * e.t, y: o.y + d.y * e.t, z: o.z + d.z * e.t }, 'zombie', e.q.id); break; } }
          if (s.done) continue; if (tank) { done(s, tank.b, 'barrel'); W.hitBarrel(tank.b, s.lit || s.bang ? 999 : 30, s.by); continue; }
          if (wall) { if (wall.box && wall.box.glass) { g.smashGlass(wall.box.id); } else { done(s, wall, s.bang ? 'bang' : 'wall'); if (wall.box && wall.box.kind === 'drum') g.defences.hit(wall.box.id, s.lit ? 999 : 20, null, s.by); if (s.bang) W.blast(wall.x + wall.nx * 0.2, wall.y + wall.ny * 0.2, wall.z + wall.nz * 0.2, S.blast.arrow.radius, S.blast.arrow.damage, s.by, 'arrow'); else if (s.lit && wall.ny > 0.5) W.fire(wall.x, wall.y, wall.z, 0.9, 4, s.by); continue; } }
        }
      }
      s.px = p.x; s.py = p.y; s.pz = p.z; if (age > S.shots[s.k].life) s.done = true;
    }
    for (let i = shots.length - 1; i >= 0; i--) if (shots[i].done) shots.splice(i, 1);
  }
  function splash(s, p) { done(s, p, 'acid'); W.acid(p.x, p.y, p.z, s.k === 'lump' ? 3 : S.acid.radius); }

  // ---------- Barrels, blasts, fire and acid ----------
  function barrelAlong(o, d, far) { let best = null; for (const b of barrels.values()) { const X = o.x - b.x, Z = o.z - b.z, a = d.x * d.x + d.z * d.z; if (a < 1e-8) continue; const e = X * d.x + Z * d.z, q = e * e - a * (X * X + Z * Z - 0.12); if (q < 0) continue; const t = (-e - Math.sqrt(q)) / a, y = o.y + d.y * t; if (t < 0 || t > far || y < b.y || y > b.y + 1) continue; if (!best || t < best.t) best = { b, t }; } return best; }
  W.hitBarrel = (b, n, by) => { if (!barrels.has(b.id)) return; b.hp -= n; if (b.hp > 0) { g.emit('leak', { id: b.id }); return; } barrels.delete(b.id); g.emit('barrel', { id: b.id }); const o = S.blast.barrel; W.blast(b.x, b.y + 0.5, b.z, o.radius, o.damage, by, 'barrel'); W.fire(b.x, b.y, b.z, 3.6, 11, by); };
  W.blast = (x, y, z, radius, damage, by, how) => {
    g.emit('blast', { x: r2(x), y: r2(y), z: r2(z), r: r2(radius), how }); const n = H.blast(x, y, z, radius, damage, by, how, { fire: how === 'barrel' || how === 'drum' }); H.noise(x, z, 55); if (by && n) g.emit('mark', { dead: true }, by.id);
    for (const h of g.living()) { const d = Math.hypot(h.x - x, h.y + 0.9 - y, h.z - z); if (d < radius) g.hurtHero(h, Math.min(60, damage * 0.22) * (1 - d / radius) * (by && by !== h && how !== 'barrel' ? 0.25 : 1), null, 'blast', { x, z }); }
    for (const b of [...barrels.values()]) if (Math.hypot(b.x - x, b.y + 0.5 - y, b.z - z) < radius * 0.8) g.wait(0.12 + g.rnd() * 0.25, () => W.hitBarrel(b, 999, by)); g.defences.blasted(x, y, z, radius, by);
  };
  W.fire = (x, y, z, r, seconds, by) => { fires.push({ x, y, z, r, until: g.time + seconds, by }); g.emit('fire', { x: r2(x), y: r2(y), z: r2(z), r, s: seconds }); };
  W.acid = (x, y, z, r = S.acid.radius) => { pools.push({ x, y, z, r, until: g.time + S.acid.seconds }); g.emit('acid', { x: r2(x), y: r2(y), z: r2(z), r, s: S.acid.seconds }); };
  let hurtAt = 0;
  W.step = () => {
    stepShots(); const t = g.time; for (const l of [fires, pools, flares]) for (let i = l.length - 1; i >= 0; i--) if (l[i].until < t) l.splice(i, 1);
    for (const h of g.living()) if (h.reloadAt && t >= h.reloadAt) { const u = h.guns[h.weapon], d = S.weapons[u.k]; h.reloadAt = 0; if (d.each) { if (u.spare > 0) { u.spare--; u.mag++; } if (u.mag < magOf(h, u) && u.spare > 0) h.reloadAt = t + reloadTime(u); g.tell(h); } else refill(h, u); }
    if (t < hurtAt) return; hurtAt = t + 0.25;
    for (const f of fires) for (const q of H.list) if (Math.abs(q.y - f.y) < 1.5 && Math.hypot(q.x - f.x, q.z - f.z) < f.r) H.burn(q, f.by);
    for (const h of g.living()) { let n = 0; for (const f of fires) if (Math.abs(h.y - f.y) < 1.2 && Math.hypot(h.x - f.x, h.z - f.z) < f.r * 0.85) n = Math.max(n, 9); let a = 0; for (const f of pools) if (Math.abs(h.y - f.y) < 1.2 && Math.hypot(h.x - f.x, h.z - f.z) < f.r) a = S.acid.each; if (n) g.hurtHero(h, n * 0.25, null, 'fire'); if (a) g.hurtHero(h, a * 0.25, null, 'acid'); }
  };
  void near; void inside; return W;
}
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
module.exports = { createWeapons };
