'use strict';
// A scripted player for the tests only, never for the real game. It uses the real movement code and the same
// messages as a browser, and aims about as well as an average person.
const { S, HUNTERS, sizeOf, angle, lavaAt, breakSolid, rockAt } = require('../public/shared');
const Physics = require('../public/physics');

// send(message) goes to the server. skill: how far off its aim is, in radians.
function createBot(id, world, seconds, send, rnd = Math.random, skill = 0.045) {
  const b = Physics.createBody(), input = { x: 0, z: 0, jump: false, look: 0 }, bot = { id, body: b, input, epoch: 0, placed: false, held: false };
  let thinkAt = 0, target = null, goal = null, ready = { attack: 0, special: 0 }, drawFrom = 0, side = 1, simulated = null, stuckAt = 0, from = null, detour = 0;
  bot.hear = (type, m) => {
    if (type === 'place') {
      Object.assign(b, Physics.createBody(m.kind, m.stage), { x: m.x, y: m.y, z: m.z, yaw: m.yaw, vx: m.vx, vy: m.vy, vz: m.vz, energy: b.kind === m.kind ? b.energy : 1, slide: m.vx || m.vz ? 0.5 : 0 });
      if (!m.vx && !m.vz) { target = null; ready = { attack: 0, special: 0 }; }
      bot.epoch = m.epoch; bot.placed = true; bot.held = false; simulated = null;
    } else if (type === 'knock') Physics.knock(b, m.vx, m.vy, m.vz, m.stun);
    else if (type === 'slow') b.slow = m.seconds;
    else if (type === 'held' && m.id === id) bot.held = m.by != null;
    else if (type === 'held' && m.by === id) b.carrying = true;
    else if (type === 'held') b.carrying = false;
    else if (type === 'broke') breakSolid(world, m.id);
    else if (type === 'die' && m.id === id) bot.placed = false;
    else if (type === 'grew' && m.id === id) b.stage = m.stage;
  };
  const dist = (o) => Math.hypot(o.x - b.x, o.z - b.z);
  const near = (list, most) => list.reduce((best, o) => (dist(o) < (best ? dist(best) : most) ? o : best), null);
  function go(x, z) { goal = { x, z }; }
  function flee(o, far = 12) { const d = dist(o) || 1, a = Math.atan2(b.x - o.x, b.z - o.z) + side * 0.5; go(b.x + Math.sin(a) * far, b.z + Math.cos(a) * far); return d; }

  // sees: {players: [{id, x, y, z, vx, vz, yaw, kind, stage, hp (share), charging}], prey, meat, spears, bushes: [{x, z, ready}], meteors, spearsLeft}
  const stacks = []; world.solids.forEach((s, i) => { if (s.look === 'stack' && s.step === 0) stacks.push(world.solids.slice(i, i + 3)); });
  // One move towards the top of a stack of stones. True once there.
  bot.climb = (steps) => {
    const here = steps.findIndex((s) => Math.abs(b.y - s.top) < 0.1 && dist(s) < s.r + 0.6);
    if (b.grounded) bot.step = here;
    const on = bot.step ?? -1, next = steps[on + 1];
    if (!next) { goal = null; return true; }
    go(next.x, next.z);
    const gap = dist(next) - next.r;
    if (on < 0 && gap > 1.2) { const low = steps[0], mid = steps[1], a = Math.atan2(low.x - mid.x, low.z - mid.z); if (gap > 2.5) go(low.x + Math.sin(a) * 2.2, low.z + Math.cos(a) * 2.2); }
    if (gap < 0.9 && b.grounded) input.jump = true;
    return false;
  };
  function think(t, sees) {
    const c = S.creatures[b.kind], hunter = HUNTERS.includes(b.kind), lava = lavaAt(world, t, seconds), me = sees.me;
    const foes = sees.players.filter((p) => p.id !== id && !p.safe), air = Physics.flying(b), hurt = me.hp < 0.5;
    if (!target || !foes.some((p) => p.id === target.id) || rnd() < 0.15) {
      // the nearest, preferring the wounded; hunters keep a wary eye on size
      target = foes.reduce((best, p) => { const v = dist(p) * (0.6 + p.hp * 0.4) * (b.kind === 'ptero' && !HUNTERS.includes(p.kind) ? 1.6 : 1); return !best || v < best.v ? { id: p.id, v } : best; }, null);
      if (rnd() < 0.3) side = -side;
    }
    const foe = target && foes.find((p) => p.id === target.id), d = foe ? dist(foe) : 99, big = foe && !HUNTERS.includes(foe.kind) && foe.kind !== 'ptero';
    b.brace = b.brace && t < bot.braceUntil; b.drawing = false; goal = null;
    if (foe) input.look = Math.atan2(foe.x - b.x, foe.z - b.z); else if (goal) input.look = Math.atan2(goal.x - b.x, goal.z - b.z);
    const say = (type, o) => send({ type, ...o }), aimed = () => {
      const speed = b.kind === 'spear' ? c.throwSpeed : c.arrowSpeed, g = b.kind === 'spear' ? 9 : 7, time = d / speed, x = foe.x + foe.vx * time, z = foe.z + foe.vz * time, far = Math.hypot(x - b.x, z - b.z), err = () => (rnd() + rnd() - 1) * skill * 1.6;
      return { yaw: Math.atan2(x - b.x, z - b.z) + err(), pitch: Math.atan2(foe.y + 0.6 * S.creatures[foe.kind].size[1] - b.y - 1.4 + g * time * time / 2, far) + err() * 0.6 };
    };
    const food = b.kind === 'trike' ? near(sees.bushes, 14) : near(sees.meat, foe && d < 8 ? 5 : 14), rush = sees.players.find((p) => p.charging && dist(p) < 11 && Math.abs(angle(Math.atan2(b.x - p.x, b.z - p.z) - p.yaw)) < 0.5);

    if (b.kind === 'spear') {
      if (rush && t > ready.special) { input.look = Math.atan2(rush.x - b.x, rush.z - b.z); say('special'); ready.special = t + c.specialWait; b.brace = true; bot.braceUntil = t + 1.5; return; }
      const mine = !me.spears && near(sees.spears, 16);
      if (mine) go(mine.x, mine.z);
      else if (foe) { if (d < (big ? 9 : 5) && me.spears) flee(foe); else if (d > 14 || !me.spears && d > 2) go(foe.x, foe.z); else go(b.x + Math.cos(input.look) * side * 6, b.z - Math.sin(input.look) * side * 6); }
      if (foe && t > ready.attack && (d < 2.9 || (me.spears && d < 18))) { say('attack', aimed()); ready.attack = t + c.wait + rnd() * 0.4; }
    } else if (b.kind === 'bow') {
      if (foe && (rush || (d < 5 && big)) && t > ready.special) { flee(foe); step1(); say('special'); Physics.startRoll(b, input); ready.special = t + c.specialWait; }
      if (foe) { if (d < 11) flee(foe); else if (d > 24) go(foe.x, foe.z); else go(b.x + Math.cos(input.look) * side * 6, b.z - Math.sin(input.look) * side * 6); }
      if (foe && d < 30 && t > ready.attack) { if (!drawFrom) drawFrom = t; b.drawing = true; if (t - drawFrom > 0.85) { say('attack', { ...aimed(), power: 1 }); drawFrom = 0; b.drawing = false; ready.attack = t + c.wait + rnd() * 0.25; } } else drawFrom = 0;
    } else if (b.kind === 'rex') {
      if (foe) {
        go(foe.x + foe.vx * 0.3, foe.z + foe.vz * 0.3);
        const r = d - S.creatures[foe.kind].size[0];
        if (r < c.reach * 0.9 && Math.abs(angle(input.look - b.yaw)) < 0.7 && t > ready.attack && foe.y < b.y + 4.7) { say('attack', { yaw: b.yaw, pitch: 0 }); ready.attack = t + c.wait + rnd() * 0.3; }
        if (d < 11 && d > 3 && t > ready.special) { say('special'); ready.special = t + c.specialWait; }
      }
    } else if (b.kind === 'trike') {
      if (foe) {
        const facing = Math.abs(angle(input.look - b.yaw));
        go(foe.x, foe.z);
        if (d > 6 && d < 24 && facing < 0.25 && b.grounded && t > ready.special && foe.y < b.y + 2) { say('special'); Physics.startCharge(b); ready.special = t + c.specialWait + rnd(); }
        if (d - S.creatures[foe.kind].size[0] < c.reach * 0.9 && facing < 0.6 && t > ready.attack) { say('attack', { yaw: b.yaw, pitch: 0 }); ready.attack = t + c.wait + rnd() * 0.3; }
      }
    } else { // pterodactyl: climbs, dives, rests out of reach
      const high = b.y - world.height(b.x, b.z);
      if (!air) {
        const danger = near(foes, 9);
        if (b.energy > 0.85 || (danger && b.energy > 0.3)) input.jump = true;
        if (danger) { if (dist(danger) < 2.6 && t > ready.attack) { input.look = Math.atan2(danger.x - b.x, danger.z - b.z); b.yaw = input.look; say('attack', { yaw: b.yaw, pitch: 0 }); ready.attack = t + c.wait; } else flee(danger); }
      } else if (b.rock) { // above somebody, then let go
        if (foe) { const time = Math.sqrt(2 * Math.max(0.5, high) / 22) + 0.1; go(foe.x + foe.vx * time, foe.z + foe.vz * time); input.look = Math.atan2(goal.x - b.x, goal.z - b.z); if (dist(goal) < 2 + rnd() * 1.5) { say('special'); ready.special = t + S.rock.wait; } }
        if (high < 7 && b.energy > 0.1) input.jump = true;
      } else if (b.carrying) { if (high > 13) say('special'); go(0, 0); if (b.energy > 0.15 && rnd() < 0.5) input.jump = true; } else if (b.energy < 0.12 && !(foe && d < 9)) { const p = world.solids.find((s) => s.look === 'pillar' && b.y > s.top + 0.5 && Math.hypot(s.x, s.z) < lava.edge && dist(s) < 25); if (p) go(p.x, p.z); else if (foe) flee(foe, 20); } else if (foe) {
        go(foe.x, foe.z);
        if (b.stage >= S.rock.stage && t > ready.special && !(HUNTERS.includes(foe.kind) && d < 14)) { // fetch a rock on the way
          const s = near(world.solids.filter((q) => q.look !== 'tree'), 16);
          if (s) { go(s.x, s.z); input.look = Math.atan2(s.x - b.x, s.z - b.z); if (rockAt(world, b.x, b.y, b.z)) { say('special'); ready.special = t + 0.5; } else if (b.y < s.top + 1 && b.energy > 0.1) input.jump = true; return step1(); }
        }
        const swoop = HUNTERS.includes(foe.kind) && t > ready.special && d < 16; // coming in low to grab
        if (high < (swoop ? 2.6 : 7) && b.energy > 0.1) input.jump = true;
        if (HUNTERS.includes(foe.kind) && Math.hypot(d, b.y - foe.y - 1) < c.grab * 0.9 && t > ready.special) { say('special'); ready.special = t + 2; }
        const drop = b.y - foe.y - 1, off = Math.abs(angle(input.look - b.yaw));
        if ((!swoop || d > 6) && d < 15 && off < 0.4 && drop > 0.5 && t > ready.attack) {
          const time = Math.hypot(d, drop) / c.diveSpeed, x = foe.x + foe.vx * time, z = foe.z + foe.vz * time, yaw = Math.atan2(x - b.x, z - b.z) + (rnd() + rnd() - 1) * skill * 2, pitch = -Math.atan2(drop, Math.hypot(x - b.x, z - b.z));
          say('attack', { yaw, pitch }); Physics.startDive(b, yaw, pitch); ready.attack = t + c.wait + rnd() * 0.6;
        }
      }
    }
    if (food && (hurt || d > 9) && !air) go(food.x, food.z);
    if (hurt && foe && !food && d < 14 && hunter) flee(foe);
    const inside = Math.min(lava.edge, lava.next) - 4, safe = (q) => Math.hypot(q.x, q.z) < inside;
    if (hunter && !hurt && big && d < 16 && b.grounded | b.y > 1) { const st = stacks.find((q) => q.every((s) => world.solids.includes(s)) && safe(q[2]) && dist(q[0]) < 14); if (st) { const flat = goal; bot.climbs = (bot.climbs || 0) + 1; if (bot.climb(st)) goal = null; else if (!goal) goal = flat; } }
    if (hunter && hurt && !food && d > 9 && t < seconds - S.volcano.lastStand) { // out of sight until somebody comes near
      const q = near(world.covers.filter(safe), 25); if (q) { if (dist(q) > q.r * 0.5) go(q.x, q.z); else { goal = null; if (d > 12) b.drawing = false; } }
    }
    if (!foe && !goal) go(Math.sin(t / 7 + id) * world.R * 0.3, Math.cos(t / 7 + id) * world.R * 0.3);
    if (!foe && goal) input.look = Math.atan2(goal.x - b.x, goal.z - b.z);
    // hazards come first: mammoths, meteors, the water's edge, the lava
    const tusks = !air && near(sees.mammoths || [], 11);
    if (tusks && b.y < tusks.y + 2.6) { const a = tusks.yaw + (angle(Math.atan2(b.x - tusks.x, b.z - tusks.z) - tusks.yaw) > 0 ? 1.3 : -1.3); go(b.x + Math.sin(a) * 9, b.z + Math.cos(a) * 9); }
    const m = sees.meteors.find((q) => dist(q) < S.meteor.blast + 1);
    if (m && !air) flee(m, 9);
    for (const l of world.lakes) if (!air && goal && Math.hypot(b.x - l.x, b.z - l.z) < l.shore + S.croc.reach + 1.5) { // walk round it
      const a = Math.atan2(b.x - l.x, b.z - l.z), way = angle(Math.atan2(goal.x - l.x, goal.z - l.z) - a) > 0 ? 1 : -1;
      if (Math.hypot(goal.x - l.x, goal.z - l.z) < l.shore + 4 || Math.abs(angle(Math.atan2(goal.x - b.x, goal.z - b.z) - a)) > 1.3) go(l.x + Math.sin(a + way * 0.6) * (l.shore + 6), l.z + Math.cos(a + way * 0.6) * (l.shore + 6));
    }
    const out = Math.hypot(b.x, b.z);
    if (out > Math.min(lava.edge, t > lava.at - 6 ? lava.next : lava.edge) - 3) go(0, 0);
    step1();
  }
  function step1() {
    if (!goal || dist(goal) < 0.4) { input.x = input.z = 0; return; }
    let a = Math.atan2(goal.x - b.x, goal.z - b.z);
    // steer round whatever is in the way
    const r = S.creatures[b.kind].size[0] * sizeOf(b.stage);
    if (!Physics.flying(b)) for (const s of world.solids) {
      const dx = s.x - b.x, dz = s.z - b.z, d = Math.hypot(dx, dz), off = angle(Math.atan2(dx, dz) - a), wide = Math.asin(Math.min(1, (s.r + r + 0.3) / Math.max(d, 0.1)));
      if (d < s.r + r + 3.5 && Math.abs(off) < wide) { a += off > 0 ? off - wide : off + wide; break; }
    }
    a += detour;
    input.x = Math.sin(a); input.z = Math.cos(a);
  }
  // Advance to time t (the match clock).
  bot.update = (t, sees) => {
    if (!bot.placed) return;
    b.rock = !!sees.me.rock;
    if (bot.held) { simulated = t; if (rnd() < 0.3) send({ type: 'attack', yaw: 0, pitch: 0 }); return; }
    if (simulated == null || t - simulated > 0.3) simulated = t;
    if (t >= 0 && t >= thinkAt) { thinkAt = t + 0.1; input.jump = false; think(t, sees); }
    if (t > stuckAt) { // hardly moved although it wanted to: try another way for a moment
      detour = from && Math.hypot(input.x, input.z) > 0.1 && Math.hypot(from.x - b.x, from.z - b.z) < 0.5 && b.stun <= 0 && !b.brace ? side * 1.2 : 0;
      if (detour) bot.stuck = (bot.stuck || 0) + 1;
      from = { x: b.x, z: b.z }; stuckAt = t + 1;
    }
    const others = sees.players.filter((p) => p.id !== id).map((p) => ({ x: p.x, y: p.y, z: p.z, r: S.creatures[p.kind].size[0] * sizeOf(p.stage) }));
    while (simulated + Physics.STEP <= t) { if (t >= 0) Physics.step(b, input, world, simulated, seconds, others); simulated += Physics.STEP; }
    if (t >= 0) send({ type: 'm', x: b.x, y: b.y, z: b.z, yaw: b.yaw, flags: (b.grounded ? 1 : 0) | (b.dive > 0 ? 2 : 0) | (b.stun > 0.15 ? 4 : 0) | (b.drawing ? 8 : 0), epoch: bot.epoch });
  };
  return bot;
}
// Runs whole matches without a network, as fast as the computer allows.
function playMatch({ players, seconds, rnd = Math.random, seed, setup }) {
  const { createGame } = require('../game');
  const bots = new Map(), stats = { putBack: 0, by: {}, how: {}, dealt: {}, events: {} };
  let settled = false;
  const g = createGame({ seconds, players, rnd, ...(seed != null ? { seed } : {}), emit: (type, data, to) => {
    if (type === 'place' && settled && bots.has(to) && !data.vx && !data.vz && g.players.get(to).livesAt < g.time - 0.01 && g.time > 0) stats.putBack++;
    stats.events[type] = (stats.events[type] || 0) + 1;
    if (type === 'die') { const k = `${data.with || data.how}>${data.kind}`; stats.by[k] = (stats.by[k] || 0) + 1; }
    if (type === 'hit') stats.how[data.how] = (stats.how[data.how] || 0) + data.amount;
    for (const [id, b] of bots) if (to == null || to === id) b.hear(type, data);
  } });
  for (let id = 1; id <= players; id++) {
    bots.set(id, createBot(id, g.world, seconds, (m) => {
      if (m.type === 'm') g.move(id, m); else if (m.type === 'attack') g.attack(id, m); else if (m.type === 'special') g.special(id);
    }, rnd));
    g.addPlayer(id, 'P' + id);
  }
  if (setup) setup(g);
  settled = true;
  const before = new Map();
  while (g.phase === 'play') {
    g.step(0.05);
    const sees = { players: g.living().map((p) => {
      const was = before.get(p.id) || p, v = { id: p.id, x: p.x, y: p.y, z: p.z, vx: (p.x - was.x) / 0.05, vz: (p.z - was.z) / 0.05, yaw: p.yaw, kind: p.kind, stage: p.stage, hp: p.hp / (S.creatures[p.kind].health * (1 + S.tougher * p.stage)), charging: g.time < p.chargeUntil, safe: g.time < p.safeUntil };
      if (Math.hypot(v.vx, v.vz) > 26) v.vx = v.vz = 0;
      before.set(p.id, { x: p.x, z: p.z });
      return v;
    }), hidden: new Set(g.living().filter((p) => p.hidden).map((p) => p.id)), prey: g.prey.living(), mammoths: g.herd.living(), meat: [...g.items.values()].filter((i) => i.k === 'meat'), spears: [...g.items.values()].filter((i) => i.k === 'spear'), bushes: g.world.bushes.filter((q, i) => g.bushes[i] <= g.time), meteors: g.volcano.meteors };
    for (const [id, b] of bots) { const p = g.players.get(id), v = sees.players.find((q) => q.id === id); if (v) b.update(g.time, { ...sees, players: sees.players.filter((q) => q.id === id || !sees.hidden.has(q.id)), me: { hp: v.hp, spears: p.spears, rock: p.rock } }); }
  }
  stats.stuck = [...bots.values()].reduce((s, b) => s + (b.stuck || 0), 0);
  return { g, bots, stats };
}
module.exports = { createBot, playMatch };
