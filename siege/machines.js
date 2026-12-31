'use strict';
// The gate and walls, the castle's weapons, hot oil, repairs, and the attackers' siege machines with their orders.
const Sh = require('./public/shared');
const { S, PLACES, AREAS, WALK, angle, clamp, height, setDown, aimAt, lob, sees, floorAt } = Sh;

function createMachines(g) {
  const w = g.world, m = { version: 0, orders: { att: 'gate', def: null } }, touch = () => { m.version++; }; m.touch = touch;
  const parts = { gate: { hp: S.gate.health, most: S.gate.health, set: S.gate, x: 0, z: 0.6 } }; for (const q of PLACES.weak) parts[q.id] = { hp: S.weak.health, most: S.weak.health, set: S.weak, x: q.x, z: -0.5 }; for (const b of PLACES.barricades) parts[b.id] = { hp: 0, most: S.barricade.health, set: S.barricade, x: b.x, z: b.z, bar: true };
  const weapons = [...PLACES.ballistae.map((b) => ({ ...b, k: 'ballista' })), ...PLACES.crossbows.map((b) => ({ ...b, k: 'crossbow' }))].map((b) => ({ ...b, hp: S[b.k].health, user: null, readyAt: 0, bolts: S.crossbow.bolts, yaw: 0, pitch: 0, hitAt: -99 }));
  const oils = PLACES.oils.map((q) => ({ ...q, readyAt: 0 })); for (const p of Object.values(parts)) p.hitAt = -99;
  Object.assign(m, { parts, weapons, oils, down: (id) => w.down.has(id) });
  let lost = 0; m.harm = () => lost;
  const team = (side) => (side === 'att' ? g.attackers : 1 - g.attackers);

  // ---------- Walls ----------
  function damage(id, amount, by, how) {
    const p = parts[id]; if (!p || w.down.has(id) || p.hp <= 0) return; p.hitAt = g.time; const n = Math.min(p.hp, amount); p.hp -= n; if (!p.bar) lost += n; if (by && by.hero) { g.tally(by, 'smashed', n); by.score += n * 0.15; } touch();
    if (n > 15) g.emit('smash', { id, n: Math.round(n), how }); if (p.hp <= 0) { setDown(w, id, true); g.emit('down', { id, by: by && by.hero ? by.id : null }); for (const u of g.units()) if (id.startsWith('weak') && Math.abs(u.x - p.x) < 2.6 && u.z > -4.2 && u.z < 0.3 && u.y > 5) { g.hurt(u, 30, by, 'rubble'); g.shove(u, 0, 4, 2, 0.6); }
      for (const u of g.units()) { const top = floorAt(w, u.x, u.z, 1.6); if (id.startsWith('weak') && u.y < top && top < 1.6) { u.y = top; if (u.hero) { u.peak = u.groundY = top; g.putBack(u); } } } } // lifted onto the rubble, not buried in it
  }
  m.damage = damage;
  m.shotAt = (id, s) => { const p = parts[id]; if (!p || s.team !== team('att')) return; if (s.k === 'fire' && p.bar) { p.burnUntil = g.time + 8; p.burnBy = s.by; g.emit('flames', { x: p.x, y: 0.4, z: p.z, r: 1.2, s: 8, how: 'bar' }); } if (p.set.arrow) damage(id, p.set.arrow, s.by, s.k); };
  m.splash = (x, y, z, s) => { // an orb bursting
    const mine = s.team === team('att'); if (mine) { for (const [id, p] of Object.entries(parts)) if (!w.down.has(id) && Math.abs(x - p.x) < (id === 'gate' ? 3 : 3.2) && Math.abs(z - p.z) < 1.9 && y < WALK) damage(id, p.set.orb, s.by, 'orb'); for (const q of weapons) if (q.hp > 0 && Math.hypot(q.x - x, q.y + 1 - y, q.z - z) < 2.2) hurtWeapon(q, 18, s.by); } else for (const e of engines()) if (Math.hypot(e.x - x, e.z - z) < e.r + 1.2) e.hurt(s, 26); };
  m.scorch = (x, y, z, r, d) => { if (d.team === team('att')) { for (const q of weapons) if (Math.hypot(q.x - x, q.z - z) < r + 1 && Math.abs(q.y - y) < 3) hurtWeapon(q, 70, d.by); for (const [id, p] of Object.entries(parts)) if (p.bar && !w.down.has(id) && Math.hypot(p.x - x, p.z - z) < r + 1) damage(id, 80, d.by, 'dragon'); } else for (const e of engines()) if (Math.hypot(e.x - x, e.z - z) < r + e.r) e.hurt({ by: d.by, k: 'orb' }, 90); };
  function hurtWeapon(q, n, by) { if (q.hp <= 0) return; q.hp = Math.max(0, q.hp - n); q.hitAt = g.time; touch(); if (!q.hp) { if (q.user && q.user.hero) g.dismount(q.user); q.user = null; g.emit('broken', { id: q.id, by: by && by.hero ? by.id : null }); } }

  // ---------- Weapons on the wall ----------
  const free = (h, x, y, z, r) => Math.hypot(h.x - x, h.z - z) < r && Math.abs(h.y - y) < 1.4;
  m.use = (h, id) => {
    if (g.sideOf(h) !== 'def') return; const q = weapons.find((o) => o.id === id);
    if (q && q.hp > 0) { if (!free(h, q.x, q.y, q.z, 2.6) || (q.user && q.user.hero)) return; if (q.user) q.user.post = null; q.user = h; h.mounted = q; h.using = null; Object.assign(h, standing(q)); h.blocking = false; h.flags = 1; g.tell(h); touch(); g.putBack(h, { mount: q.id }); return; }
    const o = oils.find((p) => p.id === id); if (o) { if (g.time >= o.readyAt && free(h, o.x, o.y, o.z, 2.3)) pour(o, h); return; }
    const part = parts[id], lad = id.startsWith('lad') ? +id.slice(3) : -1, l = w.ladders[lad]; if (l && free(h, PLACES.ladders[lad], WALK, -1, 2.2)) h.using = { id, at: g.time, long: S.ladder.push, kind: 'push' }; else if (part && nearPart(h, id)) h.using = { id, at: g.time, kind: 'mend', shy: true, long: w.down.has(id) ? (part.bar ? S.barricade.build : part.set.rebuild) : 0 }; else if (q && free(h, q.x, q.y, q.z, 2.6)) h.using = { id, at: g.time, kind: 'mend', shy: true, long: 0 }; g.tell(h);
  };
  const nearPart = (h, id) => { const p = parts[id], dx = Math.max(0, Math.abs(h.x - p.x) - (id === 'gate' ? 2.2 : p.bar ? 1.4 : 2.4)), dz = Math.max(0, Math.abs(h.z - p.z) - (id.startsWith('weak') ? 3.6 : 0)); return Math.hypot(dx, dz) < S.repair.reach && h.y < 3; };
  const standing = (q) => ({ x: q.x, y: q.y, z: q.z - 0.95 }); m.standing = standing;
  m.quiet = (id) => { const p = parts[id] || weapons.find((q) => q.id === id); return g.time - p.hitAt >= S.repair.quiet; };
  function stepUsing(dt) {
    for (const h of g.living()) { const u = h.using; if (!u) continue; const t = g.time - u.at;
      if (u.kind === 'push') { const i = +u.id.slice(3), l = w.ladders[i]; if (!l) g.stopUsing(h); else if (t >= u.long) { dropLadder(i, h); g.stopUsing(h); } continue; }
      const p = parts[u.id] || weapons.find((q) => q.id === u.id); if (!p || !m.quiet(u.id)) { u.at = g.time; if (!u.waits) { u.waits = true; g.tell(h); } continue; } if (u.waits) { u.waits = false; g.tell(h); }
      const mended = (n) => { g.tally(h, 'mended', n); h.score += n * 0.12; };
      if (parts[u.id] && w.down.has(u.id)) { const spot = PLACES.barricades.find((b) => b.id === u.id), blocked = g.units().some((q) => (g.sideOf(q) === 'att' ? Math.hypot(q.x - p.x, q.z - p.z) < 5 && q.y < 4 : false) || (Math.abs(q.x - p.x) < (spot ? (spot.turn ? 0.8 : spot.wide + 0.3) : id0(u.id)) && Math.abs(q.z - p.z) < (spot ? (spot.turn ? spot.wide + 0.3 : 0.8) : u.id === 'gate' ? 0.8 : 3.8) && q.y < 6)); if (blocked) { u.at = g.time; continue; }
        if (t >= u.long) { p.hp = p.most * (p.bar ? 1 : p.set.back); setDown(w, u.id, false); mended(p.hp * 0.5); g.emit('up', { id: u.id, by: h.id }); u.at = g.time; u.long = 0; g.tell(h); touch(); } continue; }
      const most = p.most || S[p.k].health; if (p.hp >= most) { g.stopUsing(h); continue; } const n = Math.min(most - p.hp, (p.set ? p.set.fix || 40 : S.repair.weapon) * dt), was = p.hp; p.hp += n; mended(n); if (Math.floor(was / 20) !== Math.floor(p.hp / 20)) touch(); if (p.hp >= most) g.stopUsing(h); }
  }
  const id0 = (id) => (id === 'gate' ? 2.6 : 2.7);
  function pour(o, h) { o.readyAt = g.time + S.oil.heat; const x = o.x, z = 3.4, O = S.oil; touch(); g.emit('oil', { id: o.id, by: h.id }); g.wait(0.75, () => { for (const u of g.foes(h.team)) if (Math.hypot(u.x - x, u.z - z) < O.radius && u.y < 3) g.tally(h, 'oiled', g.hurt(u, O.splash, h, 'oil', { from: { x, z }, above: true })); for (const e of engines()) if (Math.hypot(e.x - x, e.z - z) < O.radius + 1) { e.hurt({ by: h, k: 'oil' }, 45); e.oiled = g.time + O.seconds; } const f = { x, y: height(x, z), z, r: O.radius, until: g.time + O.seconds, team: h.team, by: h, burn: O.burn, how: 'oil', slow: true, oil: true, id: g.newId() }; g.fires.push(f); if (g.powers.ogre && Math.hypot(g.powers.ogre.x - x, g.powers.ogre.z - z) < O.radius + 1) g.powers.slow(4); g.emit('pool', { id: f.id, x, z, until: +f.until.toFixed(2) }); }); }
  m.ignite = (x, y, z, s) => { for (const f of g.fires) if (f.oil && !f.lit && Math.hypot(f.x - x, f.z - z) < f.r + 0.5) { f.lit = true; f.burn = S.oil.lit; f.until = g.time + S.oil.litSeconds; if (s.by && s.by.team === f.team) f.by = s.by; g.emit('lit', { id: f.id, until: +f.until.toFixed(2) }); for (const e of engines()) if (Math.hypot(e.x - f.x, e.z - f.z) < f.r + 1) e.burnUntil = g.time + 9; } };
  // Fires the weapon someone is at.
  function loose(q, by, yaw, pitch, soldier) { const B = S[q.k], a = clamp(angle(yaw), -S.mount.turn, S.mount.turn), p = clamp(pitch, -1.2, 0.7), d = aimAt(a, p); q.yaw = a; q.pitch = p; const O = S.mount, from = { x: q.x + d.x * O.out, y: q.y + O.high + d.y * O.out, z: q.z + d.z * O.out }; if (q.k === 'crossbow') { q.bolts--; q.readyAt = g.time + (q.bolts > 0 ? (soldier ? B.soldierWait : B.wait) : B.reload); if (q.bolts <= 0) { q.bolts = B.bolts; q.reloading = true; } } else q.readyAt = g.time + (soldier ? B.soldierWait : B.wait); touch(); g.emit('loose', { id: q.id, yaw: +a.toFixed(2), pitch: +p.toFixed(2) }); return g.shoot(q.k === 'ballista' ? 'great' : 'bolt', from, d, B.speedShot, by); }
  m.loose = loose; m.fire = (h, yaw, pitch) => { const q = h.mounted; if (q && g.time >= q.readyAt - 0.03) loose(q, h, yaw, pitch); };

  // ---------- Siege machines ----------
  const ram = m.ram = { id: 'ram', ...PLACES.ram, yaw: Math.PI, hp: S.ram.health, alive: true, path: null, target: null, nextAt: 0, r: 1.7, backAt: 0 }, cat = m.cat = { id: 'cat', ...PLACES.catapult, yaw: Math.PI, hp: S.catapult.health, alive: true, nextAt: 5, r: 1.9, backAt: 0 };
  function wreck(e, by) { e.alive = false; e.hp = 0; e.backAt = g.time + S[e === ram ? 'ram' : 'catapult'].back; touch(); if (by && by.hero) { by.score += 80; g.tally(by, 'wrecked'); } g.emit('wreck', { id: e.id, x: +e.x.toFixed(1), z: +e.z.toFixed(1), yaw: +e.yaw.toFixed(2), by: by && by.hero ? by.id : null }); }
  function harm(e, s, n) { if (!e.alive) return; if (e === ram && (s.k === 'arrow' || s.k === 'bolt' || s.k === 'rain' || s.k === 'fire')) n *= S.ram.arrow; if (s.k === 'great') n *= S.ballista.machine; if (s.k === 'fire') { e.burnUntil = g.time + (g.time < (e.oiled || 0) ? 10 : 5); e.burnBy = s.by; } e.hp -= n; touch(); if (e.hp <= 0) wreck(e, s.by); }
  for (const e of [ram, cat]) e.hurt = (s, n) => harm(e, s, n); const engines = () => [ram, cat].filter((e) => e.alive);
  g.targets = (s) => { const l = g.powers.targets(s); if (s.team !== team('att')) { for (const e of engines()) for (const k of e === ram ? [-1.6, 0, 1.6] : [0]) l.push({ id: e.id, x: e.x + Math.sin(e.yaw) * k, y: height(e.x, e.z) + 1.3, z: e.z + Math.cos(e.yaw) * k, r: 1.35, hurt: e.hurt }); } else for (const q of weapons) if (q.hp > 0) l.push({ id: q.id, x: q.x, y: q.y + 1.15, z: q.z + 0.35, r: 0.5, hurt: (o, n) => hurtWeapon(q, n * 0.5, o.by) }); return l; };
  m.slash = (h, yaw, pitch) => { void pitch; if (g.sideOf(h) === 'att') { const x = h.x + Math.sin(yaw) * 1.5, z = h.z + Math.cos(yaw) * 1.5; for (const [id, p] of Object.entries(parts)) { if (w.down.has(id)) continue; const b = w.boxes.find((o) => o.id === id && o.look !== 'parapet' && o.look !== 'tooth'); if (h.y < 3 && x > b.x0 - 0.7 && x < b.x1 + 0.7 && z > b.z0 - 0.7 && z < b.z1 + 0.7) return damage(id, p.set.sword, h, 'sword'); } for (const q of weapons) if (q.hp > 0 && Math.hypot(q.x - x, q.z - z) < 1.6 && Math.abs(q.y - h.y) < 1.5) return hurtWeapon(q, 40, h); } else for (const e of engines()) if (Math.hypot(e.x - h.x, e.z - h.z) < e.r + 1.7) return harm(e, { by: h, k: 'sword' }, S.classes.knight.damage); };
  m.boulder = (s, x, y, z) => { const B = S.catapult; g.blast(x, y, z, B.blast, B.damage, s.by, s.team, 'boulder', 7); for (const [id, p] of Object.entries(parts)) if (!w.down.has(id) && Math.abs(x - p.x) < 2.6 + B.blast * 0.45 && Math.abs(z - p.z) < B.blast + 0.6 && y < 9.5) damage(id, id === 'gate' ? B.gate : p.bar ? 120 : B.weak, s.by, 'boulder'); for (const q of weapons) if (Math.hypot(q.x - x, (q.y + 1 - y) * 0.7, q.z - z) < B.blast + 0.5) hurtWeapon(q, B.weapon, s.by); };
  m.order = (h, area) => { const side = g.sideOf(h); m.orders[side] = area; m.orderAt = g.time; touch(); g.emit('order', { side: side === 'att' ? 0 : 1, area, by: h.id }); };
  const wall = (area) => (area === 'gate' || area === 'weakL' || area === 'weakR' ? area : null);
  function ramGoal() { const want = wall(m.orders.att) || ram.target || 'gate'; if (!w.down.has(want)) return want; return ['gate', 'weakL', 'weakR'].find((id) => !w.down.has(id) && id === ram.target) || null; }
  const WAYS = { gate: [[6.4, 43], [5.4, 31], [3.7, 20], [0, 10], [0, 4.4]], weakR: [[6.4, 43], [5.4, 31], [6, 21], [13, 14], [19.5, 10], [19.5, 3.9]], weakL: [[6.4, 43], [5.4, 31], [-3.5, 22], [-14, 17], [-19.5, 10], [-19.5, 3.9]] };
  function stepRam(dt) {
    if (!ram.alive) { if (g.time >= ram.backAt && ['gate', 'weakL', 'weakR'].some((id) => !w.down.has(id)) && !Sh.holeOpen(w)) Object.assign(ram, { ...PLACES.ram, yaw: Math.PI, hp: S.ram.health, alive: true, path: null, target: null, burnUntil: 0 }), touch(), g.emit('machine', { id: 'ram' }); return; }
    if (g.time < (ram.burnUntil || 0)) { harm(ram, { by: ram.burnBy, k: 'burn' }, S.ram.burn * dt); if (!ram.alive) return; }
    const goal = ramGoal(); if (!goal) { ram.done = true; ram.crew = 0; return; } ram.done = false;
    if (goal !== ram.target) { const full = WAYS[goal], z = ram.z; ram.path = full.filter((q) => q[1] < z + 1 || q[1] < 23); if (ram.target && z < 20) ram.path = [[ram.x * 0.8, 14], ...full.slice(-2)]; ram.target = goal; }
    const crew = ram.crew = Math.min(S.ram.crew, g.soldiers.filter((s) => s.role === 'ram' && Math.hypot(s.x - ram.x, s.z - ram.z) < 3.2).length); if (!crew) return; const next = ram.path[0];
    if (next) { const dx = next[0] - ram.x, dz = next[1] - ram.z, d = Math.hypot(dx, dz), v = S.ram.speed * (0.35 + 0.65 * crew / S.ram.crew) * dt, last = ram.path.length === 1; ram.yaw += clamp(angle((last && d < 4 ? Math.PI : Math.atan2(dx, dz)) - ram.yaw), -0.7 * dt, 0.7 * dt); if (d < v + 0.15) ram.path.shift(); else { ram.x += dx / d * v; ram.z += dz / d * v; } ram.moving = true; if (!ram.path.length) { ram.nextAt = g.time + 1.5; ram.moving = false; } }
    else { ram.yaw += clamp(angle(Math.PI - ram.yaw), -dt, dt); if (g.time >= ram.nextAt) { ram.nextAt = g.time + S.ram.wait * (1.6 - 0.6 * crew / S.ram.crew); g.emit('ram', {}); g.wait(0.35, () => ram.alive && damage(goal, S.ram.damage * (0.4 + 0.6 * crew / S.ram.crew), ram.pusher || null, 'ram')); } }
  }
  function stepCatapult(dt) {
    if (!cat.alive) { if (g.time >= cat.backAt) Object.assign(cat, { hp: S.catapult.health, alive: true, nextAt: g.time + 8, burnUntil: 0 }), touch(), g.emit('machine', { id: 'cat' }); return; }
    if (g.time < (cat.burnUntil || 0)) { harm(cat, { by: cat.burnBy, k: 'burn' }, 8 * dt); if (!cat.alive) return; } const crew = cat.crew = g.soldiers.filter((s) => s.role === 'cat' && Math.hypot(s.x - cat.x, s.z - cat.z) < 3.5).length, t = targetFor(m.orders.att);
    cat.yaw += clamp(angle(Math.atan2(t.x - cat.x, t.z - cat.z) - cat.yaw), -0.4 * dt, 0.4 * dt); if (!crew) { cat.nextAt = Math.max(cat.nextAt, g.time + 2.5); return; } if (g.time < cat.nextAt) return; cat.nextAt = g.time + S.catapult.wait * (crew > 1 ? 1 : 1.7); g.emit('hurl', {});
    const a = g.rnd() * 6.283, off = Math.sqrt(g.rnd()) * S.catapult.scatter * (t.yard ? 1 : 0.75), x = t.x + Math.sin(a) * off, z = t.z + Math.cos(a) * off * 0.4, y = t.y + Math.cos(a * 1.7) * off * 0.4, from = { x: cat.x, y: height(cat.x, cat.z) + 4.2, z: cat.z }, T = S.catapult.flight, G = S.shots.boulder.gravity; g.wait(0.45, () => g.shoot('boulder', from, { x: (x - from.x) / T, y: (y - from.y) / T + G * T / 2, z: (z - from.z) / T }, 1, null, { team: team('att') }));
  }
  function targetFor(area) { const A = AREAS[area] || AREAS.gate; if (area === 'yard') { const u = g.units().filter((q) => g.sideOf(q) === 'def' && q.z < -6 && q.z > -26 && Math.abs(q.x) < 30); if (u.length) { const p = u[Math.floor(g.rnd() * u.length)]; return { x: p.x, y: 0.5, z: p.z, yard: true }; } return { ...A, yard: true }; } if (area && area.startsWith('weak') && w.down.has(area)) return { ...AREAS.yard, yard: true }; if ((!area || area === 'gate') && w.down.has('gate')) return { ...AREAS.yard, yard: true }; return { x: A.x, y: A.y, z: A.z }; }
  // Which ladder places an order means.
  m.ladderSpots = () => ({ gate: [1, 2, 0, 3], weakL: [1, 0, 2, 3], weakR: [2, 3, 1, 0], towerL: [0, 1, 2, 3], towerR: [3, 2, 1, 0], yard: [2, 1, 3, 0] })[m.orders.att || 'gate'];
  m.raise = (i) => { if (w.ladders[i]) return; w.ladders[i] = { at: g.time }; touch(); g.emit('ladder', { i, up: true }); };
  function dropLadder(i, by) { w.ladders[i] = null; m.ladderAt = g.time; touch(); g.emit('ladder', { i, up: false, by: by ? by.id : null }); for (const u of g.units()) if (Math.abs(u.x - PLACES.ladders[i]) < 0.8 && u.z > -0.6 && u.z < 2.6 && u.y > 0.6) { g.shove(u, 0, 4, 1, 0.8); if (!u.hero) g.hurt(u, u.y * 7, by, 'ladder'); } if (by) { by.score += 25; g.tally(by, 'ladders'); } }
  m.ogreGoal = (e) => { const want = wall(m.orders.att), spot = (id) => ({ id, x: parts[id].x, z: id === 'gate' ? 3.9 : 3.3 }); if (!Sh.holeOpen(w) && e.z > -1) return spot(want && !w.down.has(want) ? want : 'gate'); const foes = g.foes(e.team).filter((u) => u.y < 3 && u.z < 6), near = foes.sort((a, b) => g.far(e, a) - g.far(e, b))[0]; if (e.z < -18 && !w.down.has('barF') && Math.hypot(e.x, e.z + 25) < 9) return { id: 'barF', x: 0, z: -24.6 }; return near && Math.abs(near.x) < 26 && near.z > -25 ? { x: near.x, z: near.z } : { x: 0, z: -22 }; };
  m.step = (dt) => { stepUsing(dt); stepRam(dt); stepCatapult(dt); for (const [id, p] of Object.entries(parts)) if (p.bar && g.time < (p.burnUntil || 0) && !w.down.has(id)) damage(id, S.barricade.burn * dt, p.burnBy, 'burn'); };
  const r0 = Math.round, r2 = (v) => +v.toFixed(2);
  m.row = () => ({ v: m.version, parts: Object.fromEntries(Object.entries(parts).map(([id, p]) => [id, r0(p.hp / p.most * 100)])), down: [...w.down], weapons: weapons.map((q) => [q.id, r0(q.hp / S[q.k].health * 100), r2(q.readyAt), q.k === 'crossbow' ? q.bolts : 1, q.user ? q.user.id : 0]), oils: oils.map((o) => r2(o.readyAt)), ladders: w.ladders.map((l) => (l ? 1 : 0)), orders: m.orders, ram: ram.alive ? r0(ram.hp / S.ram.health * 100) : 0, cat: cat.alive ? r0(cat.hp / S.catapult.health * 100) : 0 });
  m.engines = () => [ram.alive ? [r2(ram.x), r2(ram.z), r2(ram.yaw), ram.moving ? 1 : 0] : 0, cat.alive ? [r2(cat.yaw), r2(cat.nextAt)] : 0];
  void lob; void sees; void floorAt; return m;
}
module.exports = { createMachines };
