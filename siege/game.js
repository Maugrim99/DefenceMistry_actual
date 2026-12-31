'use strict';
// The rules of Castle Siege, with no networking. server.js passes in what players do and calls step().
// Each player's browser moves their own hero; everything else is decided here.
const Sh = require('./public/shared');
const { S, KINDS, PLACES, WALK, EDGE, angle, clamp, makeWorld, floorAt, rayHit, sees, shotAt, aimAt, holeOpen } = Sh;
const { createMachines } = require('./machines');
const { createSoldiers } = require('./soldiers');
const { createPowers } = require('./powers');
const SEEN = 0.1; // players see each other this far in the past, so hits are judged by where targets were then

function createGame({ emit = () => {}, rnd = Math.random, seconds = 480 }) {
  const heroes = new Map(), g = { heroes, time: -S.countdown, seconds, round: 1, attackers: 0, phase: 'play', world: makeWorld(), shots: [], wards: [], fires: [], results: null, rounds: [], soldiers: [], emit, rnd, later: [] };
  let nextId = 1000; g.newId = () => nextId++;
  g.sideOf = (u) => (u.team === g.attackers ? 'att' : 'def'); g.live = () => g.phase === 'play' && g.time >= 0;
  const everyone = () => [...heroes.values()].filter((h) => !h.gone); g.everyone = everyone; g.living = () => everyone().filter((h) => h.alive);
  g.units = () => [...g.living(), ...g.soldiers]; g.foes = (team) => g.units().filter((u) => u.team !== team);
  const C = (h) => S.classes[h.kind], tell = (h) => { h.dirty = true; }; g.tell = tell;
  const tally = (h, what, n = 1) => { if (h && h.did) h.did[what] = (h.did[what] || 0) + n; }; g.tally = tally;
  g.wait = (s, f) => g.later.push({ at: g.time + s, f, round: g.round });
  const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z); g.far = far;

  // ---------- Coming and going ----------
  function addPlayer(id, name, team) {
    const h = { id, name, team, kind: 'knight', want: 'knight', alive: false, gone: false, epoch: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, hp: 0, backAt: g.time + 0.1, trail: [], kills: 0, felled: 0, deaths: 0, score: 0, did: {}, streak: 0, tank: 0, orbs: 0, ready: {}, using: null, mounted: null, hero: true, flags: 1, tall: S.tall, r: 0.4 };
    heroes.set(id, h); tell(h); return h;
  }
  function choose(id, kind) { const h = heroes.get(id); if (h && KINDS.includes(kind)) { h.want = kind; if (h.alive && g.time < 0) spawn(h); tell(h); } }
  function setTeam(id, team) { const h = heroes.get(id); if (h) h.team = team; }
  function spawn(h) {
    const att = g.sideOf(h) === 'att', b = PLACES.barracks[(h.id + h.deaths) % 2], open = g.time > 0 && holeOpen(g.world), F = att ? PLACES.forward : PLACES.fallBack, x = open ? (h.id % 2 ? F.x : -F.x) + (rnd() - 0.5) * 5 : att ? (rnd() - 0.5) * 14 : b.x + (rnd() - 0.5) * 5, z = open ? F.z + rnd() * 3 : att ? 65 + rnd() * 3 : b.z + (rnd() - 0.5) * 6;
    Object.assign(h, { kind: h.want, alive: true, x, z, y: floorAt(g.world, x, z, 3), yaw: att ? Math.PI : 0, pitch: 0, flags: 1, attackAt: 0, specialAt: 0, fireAt: 0, blocking: false, safeUntil: Math.max(0, g.time) + S.safeSeconds, using: null, mounted: null, slowUntil: 0, burnUntil: 0, burnBy: null, looseUntil: 0, hurtBy: null, hurtAt: -99, trail: [] });
    h.hp = C(h).health; h.peak = h.groundY = h.y; putBack(h); tell(h);
  }
  function putBack(h, o = {}) { h.epoch++; h.budget = 5; h.trail.length = 0; emit('place', { x: h.x, y: h.y, z: h.z, yaw: h.yaw, kind: h.kind, epoch: h.epoch, ...o }, h.id); }
  g.putBack = putBack;

  // ---------- Moving ----------
  function move(id, m) {
    const h = heroes.get(id); if (!h || !h.alive || g.phase !== 'play' || m.epoch !== h.epoch || ![m.x, m.y, m.z, m.yaw, m.pitch].every(Number.isFinite)) return false;
    if (h.mounted) { h.yaw = angle(m.yaw); h.pitch = clamp(m.pitch, -1.5, 1.5); return true; }
    const d = Math.hypot(m.x - h.x, m.z - h.z), w = g.world, floor = floorAt(w, m.x, m.z, Math.max(m.y, h.y), 0.2), climbing = !!(m.flags & 8) && PLACES.ladders.some((x, i) => w.ladders[i] && Math.abs(x - m.x) < 1) && m.z < 4 && m.z > -1.5;
    const high = !climbing && m.y > h.y + 0.05 && g.time > h.looseUntil && m.y > Math.max(floor, h.groundY) + 1.6, through = d > 0.01 && rayHit(w, h.x, Math.max(h.y, m.y) + 1.1, h.z, m.x, Math.max(h.y, m.y) + 1.1, m.z);
    if (d > h.budget || high || through || m.y < Sh.height(m.x, m.z) - 0.6 || Math.abs(m.x) > EDGE.x + 0.3 || m.z > EDGE.front + 0.3 || m.z < EDGE.back - 0.3) { putBack(h); h.refused = (h.refused || 0) + 1; return false; }
    h.budget -= d; h.vx = (m.x - h.x) / 0.05; h.vz = (m.z - h.z) / 0.05; Object.assign(h, { x: m.x, y: m.y, z: m.z, yaw: angle(m.yaw), pitch: clamp(m.pitch, -1.5, 1.5), flags: m.flags & 15 }); // 1 on the ground, 2 drawing, 4 blocking, 8 climbing
    if (h.kind === 'knight') h.blocking = !!(m.flags & 4); const ground = h.y <= floor + 0.2 || climbing;
    if (ground) { const drop = h.peak - h.y - S.fall.free; h.peak = h.groundY = h.y; if (drop > 0) hurt(h, drop * S.fall.each, null, 'fall'); } else h.peak = Math.max(h.peak, h.y);
    if (climbing) h.peak = h.groundY = h.y; if (h.using && d > 0.12) stopUsing(h); return true;
  }
  function shove(u, dx, dz, up, stun = 0.25) { if (!u.alive || (u.hero && g.time < u.safeUntil)) return; if (u.hero) { if (u.mounted) return; u.looseUntil = g.time + 1; u.budget = Math.max(u.budget, 7); emit('knock', { vx: dx, vy: up, vz: dz, stun }, u.id); } else g.army.knock(u, dx, dz, up, stun); }
  g.shove = shove; const past = (u) => { for (let i = u.trail.length - 1; i >= 0; i--) if (u.trail[i].t <= g.time - (u.hero ? SEEN : SEEN * 2)) return u.trail[i]; return u; }; g.past = past;

  // ---------- Damage ----------
  // o: {head, from: {x, z}, above, steady (burning and the like: can't be blocked and doesn't earn anything)}
  function hurt(u, amount, by, how, o = {}) {
    if (!u.alive || g.phase !== 'play' || (g.time < 0 && how !== 'fall') || (u.hero && g.time < u.safeUntil) || (by && by.team === u.team)) return 0;
    if (g.horned(u)) amount *= S.powers.horn.take; let blocked = false;
    if (u.hero && u.kind === 'knight' && u.blocking && !o.steady && how !== 'fall' && !u.mounted) { const a = o.from ? Math.abs(angle(Math.atan2(o.from.x - u.x, o.from.z - u.z) - u.yaw)) : 9; if (o.above || a < C(u).blockArc) { blocked = true; amount *= how === 'ogre' || how === 'boulder' || how === 'great' ? 0.4 : C(u).block; } }
    if (u.hero && u.kind === 'knight' && by && !o.steady) g.earn(u, 'tank', by.hero ? S.powers.hero : 1);
    const dealt = Math.min(u.hp, amount); u.hp -= dealt; if (u.hp < 0.5) u.hp = 0; if (u.hero) { tell(u); stopUsing(u, true); }
    if (by) { u.hurtBy = by; u.hurtAt = g.time; if (by.hero) { by.score += dealt * (u.hero ? 1 : 0.4); tally(by, 'damage', dealt); if (blocked) tally(u, 'blocked', 1); } }
    emit('hit', { id: u.id, by: by ? by.id : null, n: Math.max(1, Math.round(dealt)), how, head: o.head || undefined, blocked: blocked || undefined, fx: o.from ? +(o.from.x - u.x).toFixed(1) : undefined, fz: o.from ? +(o.from.z - u.z).toFixed(1) : undefined });
    if (!u.hp) die(u, by, how, o); return dealt;
  }
  g.hurt = hurt;
  function die(u, by, how, o) {
    if (!by && g.time - (u.hurtAt || -99) < 5) by = u.hurtBy; u.alive = false; const from = o.from || by || { x: u.x, z: u.z };
    if (u.hero) { u.deaths++; stopUsing(u); dismount(u); u.blocking = false; const R = S.respawn; // once the castle is open, defenders wait longer, and longer still in a big team
      u.backAt = g.time + (g.sideOf(u) === 'def' && holeOpen(g.world) ? Math.max(R.def, R.open + R.each * everyone().filter((p) => p.team === u.team).length) : R[g.sideOf(u)]); if (u.kind === 'archer') u.streak = Math.min(u.streak, u.ready.barrage ? 99 : u.streak); tell(u); } else g.army.gone(u);
    if (by && by.hero && by !== u) { if (u.hero) { by.kills++; by.score += 60; if (o.head) tally(by, 'headKills'); } else { by.felled++; by.score += 8; } tell(by); }
    emit('die', { id: u.id, by: by ? by.id : null, how, dx: +(u.x - from.x).toFixed(1), dz: +(u.z - from.z).toFixed(1), head: o.head || undefined, hero: !!u.hero || undefined });
  }
  function burn(u, seconds, by) { u.burnUntil = Math.max(u.burnUntil || 0, g.time + seconds); u.burnBy = by; } g.burn = burn;
  // Everyone hurt by something that bursts.
  function blast(x, y, z, radius, damage, by, team, how, push = 0) { const hit = []; for (const u of g.units()) { if (u.team === team) continue; const dx = u.x - x, dz = u.z - z, dy = u.y + 0.9 - y, d = Math.hypot(dx, dy * 0.8, dz); if (d > radius + 0.4 || !sees(g.world, { x, y: y + 0.25, z }, { x: u.x, y: u.y + 1.1, z: u.z })) continue; const k = 1 - clamp(d / (radius + 0.4)) * 0.6; hurt(u, damage * k, by, how, { from: { x, z } }); hit.push(u); if (push) shove(u, dx / (d || 1) * push * k, dz / (d || 1) * push * k, push * 0.6 * k, 0.3); } return hit; }
  g.blast = blast;

  // ---------- Shots ----------
  function shoot(k, from, dir, speed, by, o = {}) {
    const s = { id: g.newId(), k, x: from.x, y: from.y, z: from.z, vx: dir.x * speed, vy: dir.y * speed, vz: dir.z * speed, at: g.time, by, team: by ? by.team : o.team, done: 0, px: from.x, py: from.y, pz: from.z, hit: new Set(), ...o };
    g.shots.push(s); if (!o.quiet) emit('shot', { id: s.id, k, by: by ? by.id : null, x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2), vx: +s.vx.toFixed(2), vy: +s.vy.toFixed(2), vz: +s.vz.toFixed(2), side: s.team === g.attackers ? 0 : 1 }); return s;
  }
  g.shoot = shoot;
  function land(s, x, y, z, what, id) { s.over = true; if (!s.quiet) emit('land', { id: s.id, x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2), what, on: id }); }
  function stepShots() {
    for (const s of g.shots) {
      const t = g.time - s.at; if (t < 0) continue; const p = shotAt(s, t), ax = s.px, ay = s.py, az = s.pz, dx = p.x - ax, dy = p.y - ay, dz = p.z - az, len = Math.hypot(dx, dy, dz); if (len < 1e-6) continue;
      const wall = rayHit(g.world, ax, ay, az, p.x, p.y, p.z), list = []; if (wall) list.push({ t: wall.t, kind: 'wall', wall });
      for (const w of g.wards) if (w.team !== s.team && s.k !== 'boulder') { const nx = Math.sin(w.yaw), nz = Math.cos(w.yaw), a = (ax - w.x) * nx + (az - w.z) * nz, b = (p.x - w.x) * nx + (p.z - w.z) * nz; if (a * b < 0) { const q = a / (a - b), hx = ax + dx * q, hy = ay + dy * q, hz = az + dz * q; if (Math.abs((hx - w.x) * nz - (hz - w.z) * nx) < S.classes.wizard.ward.wide && hy > w.y - 0.3 && hy < w.y + S.classes.wizard.ward.high) list.push({ t: q, kind: 'ward' }); } }
      const pad = s.k === 'orb' ? 0.22 : s.k === 'great' ? 0.18 : s.k === 'boulder' ? 0.6 : s.k === 'rain' ? 0.35 : 0.06;
      for (const u of g.units()) { if (u.team === s.team || s.hit.has(u.id) || (u.hero && g.time < u.safeUntil)) continue; const q = s.quiet ? u : past(u); if (Math.abs(q.x - ax) > len + 2 || Math.abs(q.z - az) > len + 2) continue;
        const flat = dx * dx + dz * dz, k = clamp(flat > 1e-9 ? ((q.x - ax) * dx + (q.z - az) * dz) / flat : 0), hy = ay + dy * k - q.y, d = Math.hypot(ax + dx * k - q.x, az + dz * k - q.z), size = u.size || 1;
        // a steep shot passes many heights near the body, so take the highest that touches
        const top = Math.min(hy + (s.quiet ? 1.2 : 0), 1.85 * size); if (!s.quiet && d < 0.2 * size + pad && top > 1.47 * size && hy < 1.87 * size + pad) list.push({ t: k, kind: 'unit', u, head: true }); else if (d < 0.36 * size + pad && hy > (s.quiet ? -1.4 : -0.1) && hy < 1.62 * size + pad) list.push({ t: k, kind: 'unit', u }); }
      for (const e of g.targets(s)) { const cx = e.x - ax, cy = e.y - ay, cz = e.z - az, k = clamp((cx * dx + cy * dy + cz * dz) / (len * len)), d = Math.hypot(ax + dx * k - e.x, (ay + dy * k - e.y) / (e.high || 1), az + dz * k - e.z); if (d < e.r + pad && !s.hit.has(e.id)) list.push({ t: k, kind: 'thing', e }); }
      list.sort((a, b) => a.t - b.t);
      for (const h of list) { const x = ax + dx * h.t, y = ay + dy * h.t, z = az + dz * h.t; strike(s, h, x, y, z); if (s.over) break; }
      s.px = p.x; s.py = p.y; s.pz = p.z; if (!s.over && (t > S.shots[s.k].life || p.y < -8)) { s.over = true; missed(s); }
    }
    g.shots = g.shots.filter((s) => !s.over);
  }
  const missed = (s) => { if (s.aimed && s.by && !s.landed) g.miss(s.by); };
  const DAMAGE = { arrow: (s) => s.damage, fire: (s) => s.damage, bolt: () => S.crossbow.damage, great: () => S.ballista.damage, rain: () => S.powers.barrage.damage, orb: () => S.classes.wizard.damage };
  function strike(s, h, x, y, z) {
    if (s.k === 'orb') { land(s, x, y, z, h.kind, h.u?.id); const near = blast(x, y, z, S.classes.wizard.splash, S.classes.wizard.damage * 0.75, s.by, s.team, 'orb', 2.2); if (h.u && h.u.alive) { hurt(h.u, S.classes.wizard.damage * 0.45, s.by, 'orb', { from: { x: s.x, z: s.z } }); if (!near.includes(h.u)) near.push(h.u); } if (near.length) g.earn(s.by, 'orbs', near.some((u) => u.hero) ? S.powers.hero : 1); if (h.e) h.e.hurt(s, S.classes.wizard.damage); g.machines.splash(x, y, z, s); return; }
    if (s.k === 'boulder') { land(s, x, y, z, h.kind); g.machines.boulder(s, x, y, z); return; }
    if (h.kind === 'wall') { land(s, x, y, z, 'wall'); if (h.wall.box && h.wall.box.id) g.machines.shotAt(h.wall.box.id, s); if (s.k === 'fire') g.machines.ignite(x, y, z, s); missed(s); return; }
    if (h.kind === 'ward') { land(s, x, y, z, 'ward'); return; }
    if (h.kind === 'thing') { land(s, x, y, z, 'thing', h.e.id); h.e.hurt(s, DAMAGE[s.k](s)); return; }
    const u = h.u; s.hit.add(u.id); s.landed = true; let n = DAMAGE[s.k](s); if (h.head && s.k !== 'great') n *= S.head; hurt(u, n, s.by, s.k, { head: h.head, from: { x: s.x, z: s.z }, above: s.quiet }); if (s.k === 'fire') burn(u, S.classes.archer.fire.seconds, s.by);
    if (s.aimed && h.head) { tally(s.by, 'heads'); g.earn(s.by, 'streak', u.hero ? S.powers.hero : 1); } if (s.k === 'great') { shove(u, s.vx * 0.12, s.vz * 0.12, 3, 0.4); if (s.hit.size < S.ballista.pierce) return; } land(s, x, y, z, 'unit', u.id);
  }

  // ---------- What heroes do ----------
  function attack(id, m) {
    const h = heroes.get(id); if (!h || !h.alive || !g.live() || ![m.yaw, m.pitch].every(Number.isFinite)) return;
    const dir = aimAt(m.yaw, clamp(m.pitch, -1.5, 1.5)), eye = { x: h.x, y: h.y + S.eye, z: h.z }; if (h.mounted) return g.machines.fire(h, m.yaw, m.pitch);
    if (g.time < h.attackAt || h.blocking || h.flags & 8) return; h.safeUntil = Math.min(h.safeUntil, g.time); const c = C(h); h.attackAt = g.time + c.wait * 0.92; stopUsing(h);
    if (h.kind === 'archer') { const p = clamp(+m.power || 0, c.least, 1), fire = !!m.fire && g.time >= h.fireAt; if (fire) h.fireAt = g.time + c.fire.wait * 0.95; shoot(fire ? 'fire' : 'arrow', eye, dir, c.speedShot * (0.5 + 0.5 * p), h, { damage: c.damage * (0.25 + 0.75 * p), aimed: true }); }
    else if (h.kind === 'wizard') { emit('swing', { id }); shoot('orb', eye, dir, c.speedShot, h); }
    else { emit('swing', { id }); g.wait(0.2, () => h.alive && slash(h, m.yaw, m.pitch)); }
  }
  function slash(h, yaw, pitch) {
    const c = C(h), eye = { x: h.x, y: h.y + 1.3, z: h.z }; let many = 0;
    for (const u of g.foes(h.team).sort((a, b) => far(h, a) - far(h, b))) { const q = past(u), d = far(h, q); if (d > c.reach + 0.4 || Math.abs(q.y - h.y) > 1.7 || (d > 0.6 && Math.abs(angle(Math.atan2(q.x - h.x, q.z - h.z) - yaw)) > c.arc) || !sees(g.world, eye, { x: q.x, y: q.y + 1.2, z: q.z })) continue; hurt(u, c.damage * (many ? 0.6 : 1), h, 'sword', { from: h }); if (u.alive && g.horned(h)) shove(u, Math.sin(yaw) * S.powers.horn.push, Math.cos(yaw) * S.powers.horn.push, 2.5); if (++many > 2) return; }
    if (!many) g.machines.slash(h, yaw, pitch);
  }
  function special(id, m) {
    const h = heroes.get(id); if (!h || !h.alive || !g.live() || h.mounted || h.kind !== 'wizard' || g.time < h.specialAt || !Number.isFinite(m.yaw)) return; const W = C(h).ward; h.specialAt = g.time + W.wait * 0.97;
    const w = { id: g.newId(), x: h.x + Math.sin(m.yaw) * W.far, y: h.y, z: h.z + Math.cos(m.yaw) * W.far, yaw: angle(m.yaw), until: g.time + W.seconds, team: h.team }; g.wards.push(w); emit('ward', { id: w.id, x: +w.x.toFixed(2), y: +w.y.toFixed(2), z: +w.z.toFixed(2), yaw: +w.yaw.toFixed(2), until: +w.until.toFixed(2), side: h.team === g.attackers ? 0 : 1 });
  }
  // Holding E. what: the id of a weapon, wall, barricade or ladder.
  function use(id, m) { const h = heroes.get(id); if (!h || !h.alive || !g.live()) return; if (h.mounted) return dismount(h); if (typeof m.what === 'string') g.machines.use(h, m.what.slice(0, 12)); }
  function stopUsing(h, shaken = false) { if (h.using && (!shaken || h.using.shy)) { h.using = null; tell(h); } } g.stopUsing = stopUsing;
  function dismount(h) { if (!h.mounted) return; const w = h.mounted; h.mounted = null; w.user = null; g.machines.touch(); if (h.alive) putBack(h); tell(h); } g.dismount = dismount;
  function unuse(id) { const h = heroes.get(id); if (h) stopUsing(h); }
  function order(id, area) { const h = heroes.get(id); if (h && Object.hasOwn(Sh.AREAS, area) && g.time - (h.orderAt || -9) > 1) { h.orderAt = g.time; g.machines.order(h, area); } }

  // ---------- The round ----------
  g.hold = 0; g.best = 0; g.breached = false;
  function stepRound(dt) {
    const C0 = S.capture, T = PLACES.throne, inside = (h) => far(h, T) < C0.radius && h.y < 2 && Math.abs(h.x) < 11, att = g.living().filter((h) => g.sideOf(h) === 'att' && inside(h)), def = g.living().filter((h) => g.sideOf(h) === 'def' && inside(h)); const was = g.hold;
    if (!g.breached && holeOpen(g.world)) { g.breached = true; emit('breach', {}); }
    if (att.length > def.length) { g.hold = Math.min(C0.seconds, g.hold + dt); for (const h of att) { tally(h, 'throne', dt); h.score += dt * 5; } } else if (!att.length) g.hold = Math.max(0, g.hold - dt * 0.6);
    g.contested = att.length > 0 && def.length >= att.length; g.best = Math.max(g.best, g.hold); if (was === 0 && g.hold > 0) emit('throne', {});
    if (g.hold >= C0.seconds) endRound(true); else if (g.time >= g.seconds) endRound(false);
  }
  function endRound(captured) {
    const r = { attackers: g.attackers, captured, time: Math.round(g.time), hold: +g.best.toFixed(1), breached: g.breached, gate: Math.round(g.machines.harm()) }; r.rank = captured ? 1e6 - r.time : r.breached ? 1e4 + r.hold * 100 : r.gate; g.rounds.push(r);
    if (g.round === 1) { g.phase = 'between'; g.nextAt = g.time + S.between; emit('round', { ...r, next: S.between }); } else finish();
  }
  function finish() {
    g.phase = 'over'; const [a, b] = g.rounds, rank = [0, 0]; for (const r of g.rounds) rank[r.attackers] = r.rank; void a; void b; const winner = rank[0] === rank[1] ? null : rank[0] > rank[1] ? 0 : 1, list = [...heroes.values()].sort((p, q) => q.score - p.score);
    const best = (what, title, text, least = 1) => { const h = list.filter((p) => !p.gone && (p.did[what] || 0) >= least).sort((p, q) => q.did[what] - p.did[what])[0]; return h ? { id: h.id, title, text: text(Math.round(h.did[what])) } : null; };
    g.results = { winner, rounds: g.rounds, players: list.map((h) => ({ id: h.id, name: h.name, team: h.team, kills: h.kills, felled: h.felled, deaths: h.deaths, score: Math.round(h.score) })),
      awards: [best('heads', 'Eagle eye', (n) => `${n} headshots`, 3), best('blocked', 'The wall', (n) => `blocked ${n} hits`, 5), best('mended', 'Master builder', (n) => `repaired ${n} points of damage`, 60), best('oiled', 'Boiling point', (n) => `${n} damage with hot oil`, 40), best('ogreBolts', 'Giant slayer', (n) => `${n} bolts into ogres`), best('dragons', 'Dragon lord', (n) => `called ${n} dragon${n > 1 ? 's' : ''}`), best('smashed', 'Wrecker', (n) => `${n} damage to the castle`, 150), best('throne', 'Throne taker', (n) => `${n} seconds at the throne`, 5)].filter(Boolean).slice(0, 5) };
    emit('over', {});
  }
  function begin() {
    Object.assign(g, { time: -S.countdown, phase: 'play', world: makeWorld(), shots: [], wards: [], fires: [], soldiers: [], later: [], hold: 0, best: 0, breached: false });
    g.machines = createMachines(g); g.army = createSoldiers(g); g.powers = createPowers(g); for (const h of everyone()) { Object.assign(h, { streak: 0, tank: 0, orbs: 0, ready: {}, mounted: null, using: null, hurtBy: null }); spawn(h); }
  }
  function step(dt) {
    if (g.phase === 'over') return; g.time += dt; if (g.phase === 'between') { if (g.time >= g.nextAt) { g.round = 2; g.attackers = 1 - g.attackers; begin(); emit('begin', {}); } return; }
    for (const h of everyone()) { if (!h.alive) { if (g.time >= h.backAt) spawn(h); continue; } const slow = g.time < h.slowUntil ? S.oil.slow : 1; h.budget = Math.min(4, h.budget + (g.time < h.looseUntil ? 22 : S.run * 1.35 * Math.max(slow, 0.7)) * dt); }
    for (const l of g.later.filter((q) => q.at <= g.time)) if (l.round === g.round) l.f(); g.later = g.later.filter((q) => q.at > g.time);
    if (g.time >= 0) { g.machines.step(dt); g.army.step(dt); g.powers.step(dt); stepShots(); stepFires(dt); } if (g.phase !== 'play') return;
    for (const u of g.units()) { u.trail.push({ t: g.time, x: u.x, y: u.y, z: u.z }); if (u.trail.length > 8) u.trail.shift(); } g.wards = g.wards.filter((w) => g.time < w.until); if (g.time >= 0) stepRound(dt);
  }
  // Burning ground, and people on fire. Dealt in small bites, twice a second.
  let biteAt = 0; function stepFires() {
    g.fires = g.fires.filter((f) => g.time < f.until); if (g.time < biteAt && biteAt - g.time < 1) return; biteAt = g.time + 0.5;
    for (const u of g.units()) { let worst = null; for (const f of g.fires) if (f.team !== u.team && Math.hypot(u.x - f.x, u.z - f.z) < f.r && Math.abs(u.y - f.y) < 1.4) { if (f.slow) u.slowUntil = g.time + 0.7; if (!worst || f.burn > worst.burn) worst = f; } if (worst) { const n = hurt(u, worst.burn * 0.5, worst.by, worst.how, { steady: true }); if (worst.how === 'oil') tally(worst.by, 'oiled', n); if (worst.lit) burn(u, 1.5, worst.by); } if (u.alive && g.time < (u.burnUntil || 0) && !worst) hurt(u, S.classes.archer.fire.burn * 0.5, u.burnBy, 'burn', { steady: true }); }
  }
  // Flags: 1 on the ground, 2 drawing, 4 blocking, 8 climbing, 16 just arrived, 32 war horn, 64 burning, 128 slowed, 256 at a weapon
  const flagsOf = (h) => h.flags | (g.time < h.safeUntil ? 16 : 0) | (g.horned(h) ? 32 : 0) | (g.time < h.burnUntil ? 64 : 0) | (g.time < h.slowUntil ? 128 : 0) | (h.mounted ? 256 : 0), f2 = (v) => Math.round(v * 100) / 100;
  g.row = (h) => [h.id, f2(h.x), f2(h.y), f2(h.z), f2(h.yaw), f2(h.pitch), flagsOf(h), Math.ceil(h.hp / C(h).health * 100), KINDS.indexOf(h.kind)];
  g.snapshot = () => g.living().map(g.row);
  begin(); void WALK;
  return Object.assign(g, { addPlayer, choose, setTeam, spawn, move, attack, special, use, unuse, order, power: (id, m) => { const h = heroes.get(id); if (h && h.alive && g.live()) g.powers.call(h, m); }, drop: (id) => { const h = heroes.get(id); if (h) { stopUsing(h); h.alive = false; dismount(h); h.gone = true; } }, step, endRound, SEEN });
}
module.exports = { createGame };
