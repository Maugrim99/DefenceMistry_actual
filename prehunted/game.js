'use strict';
// The rules of Pre-Hunted, with no networking. server.js passes in what players do and calls step().
// Each player's browser moves their own creature; everything else (hits, food, growth, lava) is decided here.
const { S, KINDS, HUNTERS, sizeOf, healthOf, angle, makeWorld, breakSolid, rockAt, chargeFor, coverAt, floorAt, lavaAt } = require('./public/shared');
const { createPrey } = require('./prey');
const { createVolcano } = require('./volcano');
const { createCrocs } = require('./crocs');
const { createStampede } = require('./stampede');
const { giveAwards } = require('./awards');

const SEEN = 0.1; // players see each other this far in the past, so hits are judged by where targets were then
const SHOT = S.shots;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function createGame({ emit = () => {}, rnd = Math.random, seconds = 600, players: count = 2, seed = Math.floor(rnd() * 1e9) }) {
  const world = makeWorld(seed, count), players = new Map(), items = new Map(), V = S.volcano;
  const g = { time: -S.countdown, seconds, seed, world, players, items, phase: 'play', winner: null, results: null, awards: [], alpha: null, shots: [], eruptsAt: seconds * V.at, standAt: seconds - V.lastStand, bushes: world.bushes.map(() => 0) };
  let nextId = 1000;
  g.newId = () => nextId++;
  g.lava = () => lavaAt(world, g.time, seconds);
  const everyone = () => [...players.values()].filter((p) => !p.gone);
  g.living = () => everyone().filter((p) => p.alive);
  const C = (p) => S.creatures[p.kind];
  g.radiusOf = (p) => C(p).size[0] * sizeOf(p.stage);
  const tall = (p) => C(p).size[1] * sizeOf(p.stage);
  const isHunter = (p) => HUNTERS.includes(p.kind);
  const strength = (p) => (isHunter(p) ? S.tips.damage[p.stage] : 1 + S.stronger * p.stage);
  const tally = (p, what, n = 1) => { p.did[what] = (p.did[what] || 0) + n; }, record = (p, what, n) => { p.did[what] = Math.max(p.did[what] || 0, n); }; // for the awards
  const isBig = (p) => p.kind === 'rex' || p.kind === 'trike';
  const live = () => g.phase === 'play' && g.time >= 0;

  // ---------- Coming to life ----------
  function clearSpot(share, away = []) { // the roomiest of a few random places
    const { edge, next } = g.lava(), far = Math.min(world.R - 3, edge, next) * share;
    let best = { x: 0, z: far * 0.5 }, room = -1;
    for (let i = 0; i < 24; i++) {
      const d = Math.sqrt(rnd()) * far, a = rnd() * 6.28, x = Math.sin(a) * d, z = Math.cos(a) * d;
      if (world.solids.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 2) || world.lakes.some((q) => Math.hypot(q.x - x, q.z - z) < q.shore + 6)) continue;
      const near = Math.min(99, ...away.map((p) => Math.hypot(p.x - x, p.z - z)));
      if (near > room) { room = near; best = { x, z }; }
    }
    return best;
  }
  // Everyone gets all five creatures in a random order before any comes round again.
  function draw(p) {
    const all = everyone().filter((q) => !q.out), rexes = all.filter((q) => q !== p && (q.alive ? q.kind : q.next) === 'rex').length;
    const allowed = (k) => k !== 'rex' || rexes < Math.max(1, Math.floor(all.length / 4));
    if (!p.bag.some(allowed)) {
      const more = KINDS.slice();
      for (let i = more.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [more[i], more[j]] = [more[j], more[i]]; }
      if (more[0] === p.kind) more.push(more.shift());
      p.bag.push(...more.filter((k) => !p.bag.includes(k)));
    }
    const other = p.bag.findIndex((k) => allowed(k) && k !== p.kind); // never the same creature twice running
    return p.bag.splice(other < 0 ? p.bag.findIndex(allowed) : other, 1)[0];
  }
  function spawn(p, kind = p.next || draw(p)) {
    const at = clearSpot(0.85, g.living().filter((q) => q !== p));
    Object.assign(p, {
      kind, next: null, stage: 0, growth: 0, hp: healthOf(kind, 0), alive: true, x: at.x, z: at.z, y: world.height(at.x, at.z), yaw: Math.atan2(-at.x, -at.z), flags: 1, onGround: true,
      spears: S.creatures.spear.spears, emptyAt: 0, attackAt: 0, attackedAt: -9, specialAt: 0, chargeUntil: 0, braceUntil: 0, rollUntil: 0, diveUntil: 0, struck: new Set(), chompAt: 0, ran: 0, rock: false,
      carrying: null, heldBy: null, croc: null, grabUntil: 0, safeUntil: Math.max(0, g.time) + S.safeSeconds, slowUntil: 0, looseUntil: 0, hurtBy: null, hurtAt: -99, trail: [], livesAt: Math.max(0, g.time), scoreAt: p.score,
    });
    p.lives++;
    p.peak = p.groundY = p.y;
    putBack(p);
    tell(p);
  }
  function putBack(p, vx = 0, vy = 0, vz = 0) {
    p.epoch++; p.budget = 6; p.trail.length = 0; stir(p);
    emit('place', { x: p.x, y: p.y, z: p.z, yaw: p.yaw, vx, vy, vz, kind: p.kind, stage: p.stage, epoch: p.epoch }, p.id);
  }
  const tell = (p) => { p.dirty = true; };
  const stir = (p) => { p.stirredAt = g.time; if (p.hidden) { p.hidden = false; p.leftCoverAt = g.time; tell(p); } }; // seen again
  // Whoever stands still in tall grass or ferns disappears. Not in the last stand, or it could end with
  // nobody to be found, and never the Alpha.
  function stepHiding() {
    const { edge } = g.lava(), all = g.living();
    for (const p of all) {
      p.covered = p.id !== g.alpha && S.hide.kinds.includes(p.kind) && g.time < g.standAt && !p.heldBy && p.onGround && p.y < world.height(p.x, p.z) + 0.5 && Math.hypot(p.x, p.z) < edge && !!coverAt(world, p.x, p.z);
      if (!p.covered || all.some((q) => q !== p && Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < S.hide.near + g.radiusOf(q))) stir(p);
      else if (!p.hidden && g.time - p.stirredAt >= S.hide.still) { p.hidden = true; tell(p); }
    }
  }
  // The crown goes to whoever leads, once they have been alive for a while. Taking it needs a clear lead.
  function stepAlpha(dt) {
    const now = players.get(g.alpha), holds = now && now.alive && !now.gone;
    if (holds) tally(now, 'alpha', dt);
    let best = holds ? now : null;
    for (const p of g.living()) if (p !== now && p.score >= S.alpha.points && g.time - p.livesAt >= S.alpha.alive && p.score > (best ? best.score * (best === now ? S.alpha.ahead : 1) : 0)) best = p;
    const id = best ? best.id : null;
    if (id !== g.alpha) { g.alpha = id; emit('alpha', { id }); }
  }
  function addPlayer(id, name) {
    const p = { id, name, bag: [], kind: null, next: null, score: 0, kills: 0, meals: 0, lives: 0, alive: false, out: false, gone: false, hidden: false, covered: false, stirredAt: 0, leftCoverAt: -9, foe: null, did: {}, backAt: 0, epoch: 0, trail: [], best: 0, history: [] };
    players.set(id, p);
    if (g.time > g.standAt) { p.out = true; tell(p); } else spawn(p);
    return p;
  }

  // ---------- Moving ----------
  const pace = (p) => {
    const c = C(p);
    if (g.time < p.looseUntil) return 24;
    if (p.kind === 'trike' && g.time < p.chargeUntil + 0.3) return c.chargeSpeed;
    if (p.kind === 'bow' && g.time < p.rollUntil + 0.3) return c.rollSpeed;
    if (p.kind === 'ptero') return g.time < p.diveUntil + 0.3 ? c.diveSpeed : c.glide + 1;
    return c.speed;
  };
  function move(id, m) {
    const p = players.get(id);
    if (!p || !p.alive || p.heldBy || !live() || m.epoch !== p.epoch || ![m.x, m.y, m.z, m.yaw].every(Number.isFinite)) return false;
    const far = Math.hypot(m.x - p.x, m.z - p.z), floor = floorAt(world, m.x, m.z, Math.max(m.y, p.y), g.radiusOf(p));
    const high = p.kind === 'ptero' ? m.y > world.height(m.x, m.z) + S.creatures.ptero.ceiling + 1.5 : m.y > p.y + 0.05 && g.time > p.looseUntil && m.y > Math.max(floor, p.groundY) + 2.2;
    if (far > p.budget || high || m.y < world.height(m.x, m.z) - 0.8 || Math.hypot(m.x, m.z) > world.R + 0.5) { putBack(p); return false; }
    p.budget -= far;
    if (g.time < p.chargeUntil) p.ran += far;
    if (p.carrying) { p.flown += far; record(p, 'flight', p.flown); }
    if (far > 0.02 || Math.abs(m.y - p.y) > 0.05) stir(p);
    p.x = m.x; p.y = m.y; p.z = m.z; p.yaw = angle(m.yaw); p.flags = m.flags & 15; // 1 on the ground, 2 diving, 4 stunned, 8 drawing the bow
    p.onGround = p.y <= floor + 0.25;
    if (p.onGround) {
      const drop = p.peak - p.y - S.fall.free;
      p.peak = p.groundY = p.y;
      if (drop > 0 && p.kind !== 'ptero') hurt(p, Math.min(S.fall.most, drop * S.fall.each), null, 'fall');
    } else p.peak = Math.max(p.peak, p.y);
    return true;
  }
  function shove(p, vx, vy, vz, stun) {
    if (!p.alive || g.time < p.safeUntil || p.heldBy) return;
    p.looseUntil = g.time + 1; p.chargeUntil = p.diveUntil = 0; p.budget = Math.max(p.budget, 6);
    letGo(p);
    emit('knock', { vx, vy, vz, stun }, p.id);
  }
  // Rolling hunters can't be hit, nor can someone in a crocodile's jaws: blows meant for them reach the crocodile.
  const open = (q) => g.time >= q.safeUntil && g.time >= q.rollUntil && !q.croc;
  const past = (p) => { // where the others saw this player
    for (let i = p.trail.length - 1; i >= 0; i--) if (p.trail[i].t <= g.time - SEEN) return p.trail[i];
    return p;
  };

  // ---------- Damage, death and points ----------
  function score(p, points) { p.score += points; tell(p); }
  // from: {x, z} where the blow came from. how: what did it, for the messages.
  function hurt(t, amount, by, how, from) {
    if (!t.alive || g.phase !== 'play' || g.time < t.safeUntil) return 0;
    if (by && t.kind === 'trike' && from) {
      const side = Math.abs(angle(Math.atan2(from.x - t.x, from.z - t.z) - t.yaw));
      amount *= side < 1.05 ? C(t).frill : side > 2.1 ? C(t).rear : 1;
    }
    const dealt = Math.min(t.hp, amount);
    stir(t);
    t.hp -= dealt;
    if (t.hp < 0.5) t.hp = 0;
    tell(t);
    if (by && by !== t) {
      t.hurtBy = by.id; t.hurtAt = g.time;
      score(by, dealt * (isBig(t) && !isBig(by) ? S.points.bigGame : 1));
      if (g.time - by.leftCoverAt < 1.2) record(by, 'ambush', dealt);
    }
    emit('hit', { id: t.id, by: by ? by.id : null, amount: Math.max(1, Math.round(dealt)), how });
    if (!t.hp) die(t, by, how);
    return dealt;
  }
  function die(t, by, how) {
    if (!by && g.time - t.hurtAt < S.creditSeconds) by = players.get(t.hurtBy) || null;
    const crowned = g.alpha === t.id;
    letGo(t); breakHold(t);
    t.alive = false; t.rock = false;
    if (how === 'croc') tally(t, 'croc'); else if (how === 'mammoth') tally(t, 'trampled'); else if (['lava', 'meteor', 'fire'].includes(how)) tally(t, 'burnt'); t.out = g.time >= g.standAt; t.backAt = g.time + S.respawnSeconds;
    t.history.push({ kind: t.kind, points: t.score - t.scoreAt, seconds: g.time - t.livesAt, stage: t.stage });
    if (by && !by.gone && by !== t) { 
      score(by, (S.points.kill + S.points.stage * t.stage) * (crowned ? S.alpha.times : 1)); by.kills++; if (by.alive) grow(by);
      if (by.foe === t.id) { by.foe = null; score(by, S.revenge); tally(by, 'revenge'); emit('revenge', { id: t.id }, by.id); }
      t.foe = by.id;
    }
    dropMeat(t.x, t.z, 3 + t.stage);
    emit('die', { id: t.id, by: by ? by.id : null, how, kind: t.kind, alpha: crowned || undefined, with: by ? by.kind : null, x: +t.x.toFixed(1), y: +t.y.toFixed(1), z: +t.z.toFixed(1), out: t.out });
    t.stage = 0; t.growth = 0;
    t.next = t.out ? null : draw(t);
    tell(t);
    checkOver();
  }
  function grow(p) {
    p.growth++;
    if (p.stage < 3 && p.growth >= S.grow[p.stage + 1]) {
      const was = healthOf(p.kind, p.stage);
      p.stage++; p.hp += healthOf(p.kind, p.stage) - was; p.best = Math.max(p.best, p.stage);
      emit('grew', { id: p.id, stage: p.stage });
    }
    tell(p);
  }
  function eat(p) {
    p.hp = Math.min(healthOf(p.kind, p.stage), p.hp + healthOf(p.kind, p.stage) * S.meatHeals);
    p.meals++;
    score(p, S.points.meal);
    grow(p);
    emit('ate', { id: p.id });
  }
  function checkOver() {
    const all = everyone(), alive = g.living();
    if (g.phase !== 'play') return;
    if (all.length > 1 && (g.time < g.standAt || alive.length > 1 || all.some((p) => !p.alive && !p.out))) return;
    if (all.length > 1 && alive.length === 1) { score(alive[0], S.points.last); g.survivor = alive[0].id; }
    finish();
  }
  function finish() {
    g.phase = 'over';
    const list = [...players.values()].sort((a, b) => b.score - a.score || b.kills - a.kills);
    g.results = list.map((p) => ({ id: p.id, score: Math.round(p.score), kills: p.kills, meals: p.meals, best: p.best, survivor: p.id === g.survivor }));
    g.awards = giveAwards(list.filter((p) => !p.gone));
    g.winner = list[0] ? list[0].id : null;
    emit('over', {});
  }

  // ---------- Things lying about ----------
  function addItem(k, x, z, lasts) {
    const i = { id: g.newId(), k, x: +x.toFixed(1), z: +z.toFixed(1), dies: g.time + lasts };
    items.set(i.id, i);
    emit('item', { id: i.id, k, x: i.x, z: i.z });
  }
  function dropMeat(x, z, n) {
    for (let i = 0; i < n; i++) { const a = rnd() * 6.28, d = n > 1 ? 0.8 + rnd() * 1.4 : 0; addItem('meat', x + Math.sin(a) * d, z + Math.cos(a) * d, S.meatSeconds); }
  }
  g.dropMeat = dropMeat;
  function removeItem(i) { items.delete(i.id); emit('gone', { id: i.id }); }
  function stepItems() {
    const { edge } = g.lava(), ps = g.living().filter((p) => !p.heldBy);
    for (const i of [...items.values()]) {
      if (g.time > i.dies || Math.hypot(i.x, i.z) > edge) { removeItem(i); continue; }
      for (const p of ps) {
        if (Math.hypot(p.x - i.x, p.z - i.z) > 1.2 + g.radiusOf(p) || p.y - world.height(i.x, i.z) > 2) continue;
        if (i.k === 'meat' && p.kind !== 'trike') { removeItem(i); eat(p); break; }
        if (i.k === 'spear' && p.kind === 'spear' && p.spears < C(p).spears) { removeItem(i); p.spears++; tell(p); break; }
      }
    }
    for (const p of ps) {
      if (p.kind === 'trike') {
        const b = world.bushes.findIndex((q, k) => g.bushes[k] <= g.time && Math.hypot(q.x - p.x, q.z - p.z) < 1.1 + g.radiusOf(p) && Math.hypot(q.x, q.z) < edge);
        if (b >= 0) { g.bushes[b] = g.time + S.bushSeconds; emit('bush', { i: b, until: +g.bushes[b].toFixed(2) }); eat(p); }
      }
      if (p.kind === 'spear' && !p.spears && g.time > p.emptyAt + C(p).newSpear) { p.spears = 1; tell(p); }
    }
  }

  // ---------- Attacks ----------
  const can = (p) => p && p.alive && live() && !p.gone && !(p.flags & 4);
  // The nearest player or animal in front of p.
  function inFront(p, yaw, reach, arc) {
    let best = null, near = Infinity;
    const look = (q, at, r, high) => {
      const dx = at.x - p.x, dz = at.z - p.z, d = Math.hypot(dx, dz) - r;
      if (d > reach * sizeOf(p.stage) || at.y > p.y + tall(p) + 1 || at.y + high < p.y - 1.2) return;
      if (d > 0.6 && Math.abs(angle(Math.atan2(dx, dz) - yaw)) > arc + 0.4 / Math.max(1, d)) return;
      if (d < near) { near = d; best = q; }
    };
    for (const q of g.living()) if (q !== p && open(q) && q.heldBy !== p.id) look(q, past(q), g.radiusOf(q), tall(q));
    for (const a of beasts()) look(a, seenAt(a), a.mammoth ? S.stampede.radius : a.croc ? 1.3 : 0.4, a.mammoth ? S.stampede.tall : 0.9);
    return best;
  }
  // The nearest tree or stone in front of a T. rex breaks for good.
  function smash(p, reach, arc) {
    let best = null, near = reach * sizeOf(p.stage);
    for (const s of world.solids) {
      const dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz) - s.r;
      if (!s.middle && d < near && p.y < s.top && Math.abs(angle(Math.atan2(dx, dz) - p.yaw)) < arc + s.r / Math.max(s.r, d + s.r)) { near = d; best = s; }
    }
    if (!best) return false;
    breakSolid(world, best.id); tally(p, 'smashed');
    emit('broke', { id: best.id, by: p.id });
    return true;
  }
  function strike(p, q, amount, how, from = p) {
    if (!q) return;
    if (q.trail) hurt(q, amount * strength(p), p, how, from); else { hurtBeast(q, amount * strength(p), p); if (!q.mammoth) emit('nip', { x: q.x, z: q.z }); }
  }
  function launch(p, kind, yaw, pitch, speed, damage) {
    const up = tall(p) * 0.78, c = Math.cos(pitch);
    const s = { id: g.newId(), by: p.id, kind, from: { x: p.x, z: p.z }, x: p.x + Math.sin(yaw) * 0.6, y: p.y + up, z: p.z + Math.cos(yaw) * 0.6, vx: Math.sin(yaw) * c * speed, vy: Math.sin(pitch) * speed, vz: Math.cos(yaw) * c * speed, damage, dies: g.time + SHOT[kind].life };
    g.shots.push(s);
    emit('shot', { id: s.id, by: p.id, kind, tip: Math.min(2, p.stage), x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz });
  }
  function attack(id, m) {
    const p = players.get(id);
    if (!can(p) || ![m.yaw, m.pitch].every(Number.isFinite)) return false;
    if (p.heldBy) { // struggling free
      if (g.time - (p.pulledAt || 0) < 0.12) return false;
      p.pulledAt = g.time;
      if (p.croc) g.crocs.struggle(p.croc, p); else players.get(p.heldBy).grabUntil -= 0.3;
      return true;
    }
    if (g.time < p.attackAt || p.braceUntil > g.time || p.chargeUntil > g.time) return false;
    const c = C(p), pitch = clamp(m.pitch, -1.3, 1.3), since = g.time - p.attackedAt;
    p.attackAt = g.time + c.wait; p.attackedAt = g.time; p.safeUntil = Math.min(p.safeUntil, g.time);
    let act = 'swing';
    if (p.kind === 'spear') {
      const close = inFront(p, m.yaw, c.jabReach, c.arc);
      if (close || !p.spears) strike(p, close, p.spears ? c.jab : c.punch, 'spear');
      else {
        launch(p, 'spear', m.yaw, pitch, c.throwSpeed, c.damage);
        if (!--p.spears) p.emptyAt = g.time;
        act = 'throw';
      }
    } else if (p.kind === 'bow') {
      const k = clamp(Math.min(Number(m.power) || 0, since / c.draw), 0, 1);
      launch(p, 'arrow', m.yaw, pitch, c.arrowSpeed * (0.55 + 0.45 * k), c.least + (c.damage - c.least) * k);
      act = 'throw';
    } else if (p.kind === 'ptero' && !p.onGround) {
      if (p.carrying || p.rock) { p.attackAt = g.time; return false; }
      p.diveUntil = g.time + c.dive; p.struck.clear();
      act = 'dive';
    } else if (p.kind === 'rex' && p.stage >= S.chomp.stage && g.time >= p.chompAt) { // the first bite after a wait goes through anything
      const q = inFront(p, p.yaw, c.reach, c.arc), broke = smash(p, c.reach, c.arc);
      if (q || broke) { p.chompAt = g.time + S.chomp.wait; act = 'chomp'; }
      strike(p, q, c.damage * S.chomp.more, 'chomp', null);
    } else strike(p, inFront(p, p.yaw, c.reach, c.arc), p.kind === 'ptero' ? c.peck : c.damage, { rex: 'bite', trike: 'horns', ptero: 'peck' }[p.kind]);
    stir(p);
    emit('act', { id, act });
    tell(p);
    return true;
  }
  function special(id) {
    const p = players.get(id);
    if (!can(p) || p.heldBy) return false;
    const c = C(p);
    if (p.carrying) { release(p); return true; }
    if (p.rock) { if (p.onGround) return false; dropRock(p); return true; }
    if (g.time < p.specialAt) return false;
    if (p.kind === 'trike') {
      if (!p.onGround) return false;
      p.chargeUntil = g.time + chargeFor(p.stage); p.ran = 0; p.struck.clear();
    } else if (p.kind === 'spear') p.braceUntil = g.time + c.brace;
    else if (p.kind === 'bow') p.rollUntil = g.time + c.roll;
    else if (p.kind === 'rex') {
      for (const q of g.living()) if (q !== p && g.time >= q.safeUntil && Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < c.roar * sizeOf(p.stage)) { q.slowUntil = g.time + c.roarSeconds; emit('slow', { seconds: c.roarSeconds }, q.id); }
    } else if (!grab(p)) return pickRock(p);
    p.specialAt = g.time + c.specialWait; p.safeUntil = Math.min(p.safeUntil, g.time);
    stir(p);
    emit('act', { id, act: { trike: 'charge', spear: 'brace', bow: 'roll', rex: 'roar', ptero: 'grab' }[p.kind] });
    tell(p);
    return true;
  }
  function pickRock(p) {
    if (p.stage < S.rock.stage || !rockAt(world, p.x, p.y, p.z)) return false;
    p.rock = true; p.diveUntil = 0; stir(p); tell(p);
    emit('act', { id: p.id, act: 'pick' });
    return true;
  }
  function dropRock(p) { // straight down
    p.rock = false; p.specialAt = g.time + S.rock.wait; tell(p);
    const s = { id: g.newId(), by: p.id, kind: 'rock', from: { x: p.x, z: p.z }, x: p.x, y: p.y - 0.8, z: p.z, vx: 0, vy: -1, vz: 0, dies: g.time + SHOT.rock.life };
    s.blast = S.rock.blast * (1 + S.bigger * (p.stage - S.rock.stage)); g.shots.push(s);
    emit('shot', { id: s.id, by: p.id, kind: 'rock', x: s.x, y: s.y, z: s.z, vx: 0, vy: -1, vz: 0 });
  }
  function rockLands(s, by) {
    let hits = 0; const near = (x, z, r) => 1 - Math.max(0, Math.hypot(x - s.x, z - s.z) - r) / s.blast * 0.7;
    for (const q of g.living()) {
      const at = past(q), k = near(at.x, at.z, g.radiusOf(q));
      if (q === by || k <= 0.3 || !open(q) || q.heldBy || at.y > s.y + 3 || at.y + tall(q) < s.y - 3) continue;
      const a = Math.atan2(at.x - s.x, at.z - s.z); hits++;
      shove(q, Math.sin(a) * S.rock.push * k, 4, Math.cos(a) * S.rock.push * k, 0.4);
      hurt(q, S.rock.damage * k, by, 'rock');
    }
    for (const a of beasts()) { const k = near(a.x, a.z, a.mammoth ? S.stampede.radius : 0.4); if (k > 0.3) hurtBeast(a, S.rock.damage * k, by); }
    record(by, 'bomb', hits);
  }
  function grab(p) {
    if (p.onGround) return false;
    let best = null, near = C(p).grab * sizeOf(p.stage);
    for (const q of g.living()) {
      if (!isHunter(q) || q.heldBy || !open(q)) continue;
      const at = past(q), d = Math.hypot(at.x - p.x, at.y + 1 - p.y, at.z - p.z);
      if (d < near) { near = d; best = q; }
    }
    if (!best) return false;
    p.carrying = best.id; p.flown = 0; p.grabUntil = g.time + C(p).carry; best.heldBy = p.id; best.braceUntil = 0; best.hurtBy = p.id; best.hurtAt = g.time;
    p.diveUntil = 0;
    emit('held', { id: best.id, by: p.id });
    hurt(best, C(p).claws * strength(p), p, 'claws');
    return true;
  }
  function release(p) {
    const q = p && players.get(p.carrying);
    if (!q) return;
    p.carrying = null; q.heldBy = null; q.hurtBy = p.id; q.hurtAt = g.time;
    p.specialAt = Math.max(p.specialAt, g.time + 3); tell(p);
    q.looseUntil = g.time + 2; q.peak = q.groundY = q.y; q.onGround = false;
    emit('held', { id: q.id, by: null });
    if (q.alive) putBack(q, Math.sin(p.yaw) * 6, 0, Math.cos(p.yaw) * 6);
  }
  const letGo = (p) => { if (p.carrying) release(p); if (p.rock) dropRock(p); };
  const breakHold = (p) => { if (p.croc) g.crocs.letGo(p.croc); else if (p.heldBy) release(players.get(p.heldBy)); };
  // A crocodile takes hold of someone, and lets go again.
  g.seize = (p, c) => {
    letGo(p);
    p.croc = c; p.heldBy = c.id; p.braceUntil = p.chargeUntil = p.diveUntil = 0; c.fight = 0;
    emit('held', { id: p.id, by: c.id, croc: true });
  };
  g.freed = (p, c) => {
    p.croc = null; p.heldBy = null; p.safeUntil = g.time + 1.5; p.looseUntil = g.time + 1.5; p.peak = p.groundY = p.y;
    emit('held', { id: p.id, by: null });
    if (!p.alive || !p.hp) return;
    // thrown clear, back towards the shore
    const dx = p.x - c.lake.x, dz = p.z - c.lake.z, d = Math.hypot(dx, dz), a = d > 0.5 ? Math.atan2(dx, dz) : rnd() * 6.28;
    putBack(p, Math.sin(a) * 9, 8, Math.cos(a) * 9);
  };
  g.crocBeaten = (c, by) => {
    if (by) { score(by, S.croc.reward); if (by.alive) grow(by); }
    dropMeat(c.x, c.z, S.croc.meat);
    emit('crocDead', { by: by ? by.id : null, x: +c.x.toFixed(1), z: +c.z.toFixed(1) });
  };
  g.mammothShare = (p, dealt, share) => {
    score(p, S.stampede.reward * share); tally(p, 'mammoth', dealt);
    if (share >= S.stampede.share && p.alive) grow(p);
  };
  // Animals, mammoths and crocodiles are hurt alike.
  const beasts = () => [...g.prey.living(), ...g.crocs.visible(), ...g.herd.living()];
  const seenAt = (a) => (a.mammoth && a.was[0]) || a; // mammoths are fast, so they are hit where the players saw them
  const hurtBeast = (q, amount, by) => (q.mammoth ? g.herd.hurt(q, amount, by) : q.croc ? g.crocs.hurt(q, amount, by) : g.prey.hurt(q, amount));

  // ---------- Every update ----------
  function stepShots(dt) {
    const targets = g.living().map((p) => ({ p, at: past(p), r: g.radiusOf(p) + 0.22, high: tall(p) })), prey = beasts();
    g.shots = g.shots.filter((s) => {
      let end = null, hit = null;
      for (let left = dt; left > 1e-6 && !end; left -= 0.0125) {
        const d = Math.min(left, 0.0125);
        s.vy -= SHOT[s.kind].gravity * d; s.x += s.vx * d; s.y += s.vy * d; s.z += s.vz * d;
        const t = targets.find(({ p, at, r, high }) => p.id !== s.by && p.alive && open(p) && s.y > at.y - 0.2 && s.y < at.y + high + 0.2 && Math.hypot(s.x - at.x, s.z - at.z) < r);
        if (t) { hit = t.p; end = 'hit'; break; }
        const a = prey.find((q) => { const at = seenAt(q); return s.y < q.y + (q.mammoth ? S.stampede.tall : 1.2) && Math.hypot(s.x - at.x, s.z - at.z) < (q.mammoth ? S.stampede.radius + 0.2 : q.croc ? 1.3 : 0.65); });
        if (a) { hit = a; end = 'hit'; break; }
        if (g.time > s.dies || Math.hypot(s.x, s.z) > world.R + 6) end = 'lost';
        else if (s.y < world.height(s.x, s.z) || world.solids.some((q) => s.y < q.top && Math.hypot(q.x - s.x, q.z - s.z) < q.r)) end = 'stuck';
      }
      if (!end) return true;
      emit('shotEnd', { id: s.id, x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2), end, rock: s.kind === 'rock' || undefined });
      if (s.kind === 'spear' && Math.hypot(s.x, s.z) < world.R) addItem('spear', s.x - s.vx * 0.02, s.z - s.vz * 0.02, 25);
      const by = players.get(s.by);
      if (s.kind === 'rock') { if (by && end !== 'lost') rockLands(s, by); return false; }
      if (hit && hit.trail && by) record(by, 'shot', Math.hypot(s.x - s.from.x, s.z - s.from.z));
      if (hit && by) { if (hit.trail) hurt(hit, s.damage * strength(by), by, s.kind, { x: s.x - s.vx, z: s.z - s.vz }); else hurtBeast(hit, s.damage * strength(by), by); }
      return false;
    });
  }
  function stepRush(p) { // a charge or a dive hits whoever is in the way
    const charge = p.kind === 'trike' && g.time < p.chargeUntil, dive = p.kind === 'ptero' && g.time < p.diveUntil;
    if (!charge && !dive) return;
    const c = C(p), size = sizeOf(p.stage), blow = () => Math.min(c.chargeMost, c.chargeDamage + c.chargePerMetre * p.ran); // builds up with every metre
    for (const q of g.living()) {
      if (q === p || p.struck.has(q.id) || q.heldBy || !open(q)) continue;
      const at = past(q), dx = at.x - p.x, dz = at.z - p.z, d = Math.hypot(dx, dz), room = g.radiusOf(p) + g.radiusOf(q);
      if (charge && (d > room + 0.9 || at.y > p.y + tall(p) || at.y + tall(q) < p.y || Math.abs(angle(Math.atan2(dx, dz) - p.yaw)) > 1.3)) continue;
      if (dive && (d > room + 0.9 * size || at.y > p.y + 1.2 || at.y + tall(q) < p.y - 1)) continue;
      p.struck.add(q.id);
      if (charge && q.kind === 'spear' && g.time < q.braceUntil && Math.abs(angle(Math.atan2(-dx, -dz) - q.yaw)) < 1.1) {
        p.chargeUntil = 0;
        shove(p, -Math.sin(p.yaw) * 5, 3, -Math.cos(p.yaw) * 5, 1.2);
        hurt(p, S.creatures.spear.braceDamage * strength(q), q, 'brace'); // straight past the frill
        return;
      }
      if (charge) { shove(q, Math.sin(p.yaw) * 13, 6, Math.cos(p.yaw) * 13, 0.7); hurt(q, blow() * strength(p), p, 'charge', p); p.ran = 0; }
      else { p.diveUntil = Math.min(p.diveUntil, g.time + 0.1); hurt(q, c.damage * strength(p), p, 'dive', p); return; }
    }
    for (const a of beasts()) {
      if (p.struck.has(a.id) || Math.hypot(a.x - p.x, a.z - p.z) > g.radiusOf(p) + (a.mammoth ? S.stampede.radius + 0.6 : 1.2) || Math.abs(a.y - p.y) > (a.mammoth ? 3.6 : 2)) continue;
      p.struck.add(a.id); hurtBeast(a, (charge ? blow() : c.damage) * strength(p), p); if (charge && a.mammoth) p.ran = 0;
    }
  }
  function step(dt) {
    if (g.phase !== 'play') return;
    g.time += dt;
    if (g.time < 0) return;
    for (const p of g.living()) {
      p.trail.push({ t: g.time, x: p.x, y: p.y, z: p.z });
      if (p.trail.length > 8) p.trail.shift();
      const v = pace(p) * 1.25;
      p.budget = Math.min(v * 0.6 + 1, p.budget + v * dt);
      if (p.carrying) {
        const q = players.get(p.carrying);
        if (g.time > p.grabUntil || p.onGround) release(p);
        else { q.x = p.x; q.z = p.z; q.y = Math.max(world.height(p.x, p.z), p.y - 1.9); q.yaw = p.yaw; }
      }
    }
    for (const p of g.living()) stepRush(p);
    stepShots(dt);
    stepItems();
    g.prey.step(dt);
    g.crocs.step(dt);
    g.herd.step(dt);
    g.volcano.step();
    stepAlpha(dt);
    stepHiding();
    for (const p of everyone()) if (!p.alive && !p.out && g.time >= p.backAt) spawn(p);
    if (g.time >= seconds) finish(); else if (g.time >= g.standAt) checkOver();
  }
  function drop(id) { // left for good
    const p = players.get(id);
    if (!p || p.gone) return;
    letGo(p); breakHold(p);
    p.gone = true; p.alive = false;
    for (const q of players.values()) if (q.foe === id) { q.foe = null; tell(q); }
    checkOver();
  }

  const flagsOf = (p) => p.flags | (g.time < p.slowUntil ? 16 : 0) | (g.time < p.safeUntil ? 32 : 0) | (g.time < p.braceUntil ? 64 : 0) | (g.time < p.chargeUntil ? 128 : 0) | (g.time < p.rollUntil ? 256 : 0) | (p.heldBy ? 512 : 0) | (p.kind === 'spear' && p.spears ? 1024 : 0) | (p.carrying ? 2048 : 0) | (p.covered ? 4096 : 0) | (p.rock ? 8192 : 0);
  // Leaves out whoever is hidden; row(p) is for their own eyes only.
  const row = (p) => [p.id, +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(2), flagsOf(p), KINDS.indexOf(p.kind) * 4 + p.stage, Math.ceil(p.hp / healthOf(p.kind, p.stage) * 100)];
  const snapshot = () => g.living().filter((p) => !p.hidden).map(row);

  Object.assign(g, { hurt, shove, clearSpot, addPlayer, spawn, putBack, move, attack, special, step, drop, snapshot, row, draw, grow, eat, launch, addItem });
  g.prey = createPrey(g, rnd, clearSpot);
  g.crocs = createCrocs(g, rnd, emit);
  g.herd = createStampede(g, rnd, emit);
  g.volcano = createVolcano(g, rnd, emit);
  return g;
}
module.exports = { createGame };
