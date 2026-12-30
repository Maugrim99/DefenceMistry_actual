'use strict';
// Tumble Crown's rules, without any networking. Each browser moves its own character and reports where
// it is; everything that affects other people (items, shots, shields, tiles, knockouts) is decided here.
const Shared = require('./public/shared');
const { S, TILE, qualifiers, makeCourse, spawnPoint, solidX, tilesUnder } = Shared;

const MAX_SPEED = 17;    // faster than any dive or shove; a longer move than this allows is refused
const MAX_BURST = 17;    // metres that may arrive at once after a network hiccup
const MUZZLE = 1;        // height shots leave from

// emit(type, data, to): `to` is a player id, or null for everybody.
function createGame({ emit = () => {}, rnd = Math.random, rounds = S.rounds } = {}) {
  const players = new Map(); // everyone who started the show
  const g = {
    time: 0, phase: 'intro', // intro | play | results | over
    round: -1, course: null, seed: 0, startAt: 0, until: 0,
    starters: 0, target: 0, boxes: [], tiles: new Map(), shots: [], results: null, winner: null, players,
  };
  let nextShot = 1, bonus = null, decay = 0;

  const inShow = () => [...players.values()].filter((p) => p.in);
  const active = () => inShow().filter((p) => !p.finished && p.outAt == null);
  const rule = () => rounds[g.round];
  const clock = () => g.time - g.startAt;
  const progress = (p) => (g.course.tiles || g.course.beam ? 0 : p.z);

  function addPlayer(id, name) {
    players.set(id, { id, name, in: true, rank: null });
  }

  // ---------- Rounds ----------
  function nextRound() {
    g.round++;
    g.seed = Math.floor(rnd() * 2 ** 31);
    g.course = makeCourse(rule().kind, g.seed);
    const list = inShow();
    g.starters = list.length;
    g.target = rule().kind === 'climb' ? 1 : qualifiers(list.length);
    g.boxes = g.course.boxes.map((b) => ({ ...b, backAt: 0 }));
    g.tiles = new Map();
    g.shots = [];
    g.results = null;
    decay = 0;
    g.phase = 'intro';
    g.startAt = g.time + S.introSeconds;
    g.until = g.startAt;
    // shuffled, so nobody always gets the front row
    const order = list.map((p) => [rnd(), p]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    order.forEach((p, i) => {
      Object.assign(p, {
        ...spawnPoint(g.course, i, order.length), epoch: (p.epoch || 0) + 1, flags: 0, budget: MAX_BURST, checkpoint: 0,
        finished: null, outAt: null, weapon: null, ammo: 0, shield: p.id === bonus, shieldUntil: 0, shieldLeft: 0,
        immuneUntil: 0, slowUntil: 0, firedAt: -9, place: null,
      });
    });
    emit('round', null, null);
    for (const p of order) sendItems(p);
  }

  // Best first. Finishers by time, then whoever is still going, then the knocked out (latest first).
  function standings() {
    const score = (p) => (p.finished != null ? [3, -p.finished] : p.outAt == null ? [2, progress(p)] : [1, p.outAt]);
    return inShow().sort((a, b) => { const x = score(a), y = score(b); return y[0] - x[0] || y[1] - x[1]; });
  }
  function endRound(winner) {
    if (g.phase !== 'play') return;
    g.shots = [];
    const order = standings();
    if (rule().kind === 'climb') return finishShow(winner || order.slice().sort((a, b) => b.y - a.y || b.z - a.z)[0]);
    const survival = !!(g.course.tiles || g.course.beam);
    // Everyone still standing goes through, even if time ran out before enough were knocked out.
    const through = Math.max(g.target, survival ? order.filter((p) => p.outAt == null).length : 0);
    order.forEach((p, i) => {
      p.place = i + 1;
      if (i >= through) { p.in = false; p.rank = i + 1; }
    });
    bonus = order[0] ? order[0].id : null;
    g.results = order.map((p) => ({ id: p.id, through: p.in, took: p.finished }));
    g.phase = 'results';
    g.until = g.time + S.resultSeconds;
    emit('state', null, null);
  }
  function finishShow(winner) {
    g.phase = 'over';
    g.winner = winner ? winner.id : null;
    if (winner) winner.rank = 1;
    g.until = 0;
    emit('state', null, null);
  }
  function checkRound() {
    if (g.phase !== 'play') return;
    const all = inShow(), kind = rule().kind;
    if (kind === 'race') {
      if (all.filter((p) => p.finished != null).length >= Math.min(g.target, all.length)) endRound();
    } else if (kind !== 'climb') {
      // If everyone would go through anyway, play on until the first fall.
      const stop = g.target < g.starters ? g.target : g.starters - 1;
      if (all.filter((p) => p.outAt == null).length <= stop) endRound();
    }
  }
  function drop(id) { // left for good
    const p = players.get(id);
    if (!p || !p.in || g.phase === 'over') return;
    p.in = false;
    const left = inShow();
    if (left.length <= 1) return finishShow(left[0]);
    emit('state', null, null);
    checkRound();
  }

  // ---------- Movement ----------
  function putBack(p, at) {
    p.x = at.x; p.y = at.y; p.z = at.z; p.yaw = 0;
    p.epoch++;
    p.budget = MAX_BURST;
    emit('place', { x: p.x, y: p.y, z: p.z, yaw: 0, epoch: p.epoch }, p.id);
  }
  function move(id, m) {
    const p = players.get(id);
    if (!p || !p.in || g.phase !== 'play' || p.finished != null || p.outAt != null || m.epoch !== p.epoch) return;
    if (![m.x, m.y, m.z, m.yaw].every(Number.isFinite)) return;
    const far = Math.hypot(m.x - p.x, Math.max(0, m.y - p.y), m.z - p.z);
    if (far > p.budget) return putBack(p, { x: p.x, y: p.y, z: p.z });
    p.budget -= far;
    p.x = m.x; p.y = m.y; p.z = m.z; p.yaw = m.yaw; p.flags = m.flags & 7; // 1 on the ground, 2 diving, 4 knocked over
    const c = g.course;

    if (c.checkpoints.length) {
      while (p.checkpoint + 1 < c.checkpoints.length && p.z >= c.checkpoints[p.checkpoint + 1].z && p.y >= c.checkpoints[p.checkpoint + 1].y - 0.5) p.checkpoint++;
      const home = c.checkpoints[p.checkpoint];
      if (p.y < home.y - 9) {
        emit('fell', { id }, null);
        return putBack(p, { x: home.x + (rnd() - 0.5) * 6, y: home.y, z: home.z });
      }
      const atEnd = p.checkpoint === c.checkpoints.length - 1;
      if (c.finish != null && atEnd && p.z >= c.finish) {
        p.finished = clock();
        emit('finished', { id, place: inShow().filter((q) => q.finished != null).length, took: p.finished }, null);
        emit('state', null, null);
        return checkRound();
      }
      if (c.crown && atEnd && Math.hypot(p.x - c.crown.x, p.y + 0.8 - c.crown.y, p.z - c.crown.z) < 1.5) return endRound(p);
    } else if (p.y < c.killY) {
      p.outAt = clock();
      emit('out', { id }, null);
      emit('state', null, null);
      return checkRound();
    }
    takeBoxes(p);
  }

  // ---------- Items ----------
  function sendItems(p) {
    emit('items', { weapon: p.weapon, ammo: p.ammo, shield: p.shield, shieldUntil: p.shieldUntil, shieldLeft: p.shieldLeft }, p.id);
  }
  function takeBoxes(p) {
    g.boxes.forEach((b, i) => {
      if (b.backAt > g.time || Math.hypot(b.x - p.x, b.y - 0.8 - p.y, b.z - p.z) > 1.4) return;
      const full = p.shield || p.shieldUntil > g.time;
      if (full && p.weapon) return;
      b.backAt = g.time + S.boxSeconds;
      emit('box', { i, backAt: b.backAt }, null);
      giveItem(p, full, !!p.weapon);
    });
  }
  function giveItem(p, hasShield, hasWeapon) {
    // 0 for the leader, 1 for whoever is last: the back gets weapons, the front gets shields
    const others = active().filter((q) => q !== p);
    const back = g.course.checkpoints.length && others.length ? others.filter((q) => q.z > p.z).length / others.length : 0.5;
    if (hasWeapon || (!hasShield && rnd() < 0.7 - 0.5 * back)) p.shield = true;
    else {
      let roll = rnd();
      p.weapon = Object.keys(S.weapons).find((k) => (roll -= S.weapons[k].chance) < 0) || 'blaster';
      p.ammo = S.weapons[p.weapon].ammo;
    }
    sendItems(p);
  }
  const playing = (id) => {
    const p = players.get(id);
    return p && p.in && g.phase === 'play' && p.finished == null && p.outAt == null ? p : null;
  };
  function useShield(id) {
    const p = playing(id);
    if (!p || !p.shield) return;
    p.shield = false;
    p.shieldUntil = g.time + S.shieldSeconds;
    p.shieldLeft = S.shieldHits;
    sendItems(p);
  }
  function fire(id, yaw, pitch) {
    const p = playing(id);
    if (!p || !p.weapon || !Number.isFinite(yaw) || !Number.isFinite(pitch)) return;
    if (clock() < S.weaponsLockedFor || g.time - p.firedAt < S.fireGap || p.flags & 4) return;
    const kind = p.weapon, w = S.weapons[kind];
    pitch = Math.max(-1.2, Math.min(1.2, pitch));
    const dx = Math.sin(yaw) * Math.cos(pitch), dy = Math.sin(pitch), dz = Math.cos(yaw) * Math.cos(pitch);
    const shot = {
      id: nextShot++, by: id, kind, x: p.x + dx * 0.7, y: p.y + MUZZLE + dy * 0.7, z: p.z + dz * 0.7,
      vx: dx * w.speed, vy: dy * w.speed + (w.lob || 0), vz: dz * w.speed, dies: g.time + w.life,
    };
    g.shots.push(shot);
    p.firedAt = g.time;
    if (--p.ammo <= 0) { p.weapon = null; p.ammo = 0; }
    emit('shot', { id: shot.id, by: id, kind, x: shot.x, y: shot.y, z: shot.z, vx: shot.vx, vy: shot.vy, vz: shot.vz }, null);
    sendItems(p);
  }

  function insideSolid(s) {
    const c = g.course, t = clock();
    if (c.solids.some((b) => Math.abs(b.z - s.z) < b.d / 2 && Math.abs(b.y - s.y) < b.h / 2 && Math.abs(solidX(b, t) - s.x) < b.w / 2)) return true;
    if (c.cyls.some((q) => s.y < q.y && s.y > q.y - q.h && Math.hypot(s.x - q.x, s.z - q.z) < q.r)) return true;
    return !!c.tiles && c.tiles.some((q, i) => s.y < q.y && s.y > q.y - 0.7 && Math.abs(q.x - s.x) < TILE / 2 && Math.abs(q.z - s.z) < TILE / 2 && !(g.tiles.get(i) <= g.time));
  }
  // The shield sits on the back, so it stops whatever arrives from the rear half.
  function blocked(p, dx, dz) {
    if (p.shieldUntil <= g.time || dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw) <= 0) return false;
    if (--p.shieldLeft <= 0) p.shieldUntil = 0;
    sendItems(p);
    return true;
  }
  function strike(p, kind, dx, dz) {
    const w = S.weapons[kind], len = Math.hypot(dx, dz) || 1;
    if (blocked(p, dx, dz)) return 'blocked';
    p.immuneUntil = g.time + S.immuneSeconds;
    if (w.slow) p.slowUntil = g.time + w.slow;
    p.budget = MAX_BURST;
    emit('hit', { kind, vx: dx / len * w.push, vy: w.lift, vz: dz / len * w.push, stun: w.stun, slow: w.slow || 0 }, p.id);
    return 'hit';
  }
  function stepShots(dt) {
    const targets = active();
    g.shots = g.shots.filter((s) => {
      const w = S.weapons[s.kind], ox = s.x, oy = s.y, oz = s.z;
      s.vy -= w.gravity * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      let victim = null, result = 'miss';
      for (const p of targets) {
        if (p.id === s.by || (p.immuneUntil > g.time && !w.blast)) continue;
        // closest the shot came to them during this step
        const lx = s.x - ox, lz = s.z - oz, k = Math.max(0, Math.min(1, ((p.x - ox) * lx + (p.z - oz) * lz) / (lx * lx + lz * lz || 1)));
        const y = oy + (s.y - oy) * k;
        if (Math.hypot(ox + lx * k - p.x, oz + lz * k - p.z) < 0.8 && y > p.y - 0.3 && y < p.y + S.height + 0.3) { victim = p; s.x = ox + lx * k; s.y = y; s.z = oz + lz * k; break; }
      }
      if (!victim && s.dies > g.time && !insideSolid(s)) return true;
      const hits = [];
      if (w.blast) {
        for (const p of targets) {
          if (p.id === s.by || p.immuneUntil > g.time) continue;
          const direct = p === victim, dx = direct ? s.vx : p.x - s.x, dz = direct ? s.vz : p.z - s.z;
          if (direct || Math.hypot(p.x - s.x, p.y + 0.7 - s.y, p.z - s.z) < w.blast) hits.push([p.id, strike(p, s.kind, dx, dz)]);
        }
      } else if (victim) { result = strike(victim, s.kind, s.vx, s.vz); hits.push([victim.id, result]); }
      emit('boom', { id: s.id, by: s.by, kind: s.kind, x: s.x, y: s.y, z: s.z, hits }, null);
      return false;
    });
  }

  // ---------- Tiles ----------
  function breakTile(i, after) {
    if (g.tiles.has(i)) return;
    g.tiles.set(i, g.time + after);
    emit('tile', { i, at: g.time + after }, null);
  }
  function stepTiles(dt) {
    if (clock() > 0.5) for (const p of active()) if (p.flags & 1) for (const i of tilesUnder(g.course, p.x, p.y, p.z, S.foot)) breakTile(i, S.tileFallsAfter);
    if (clock() < S.tileDecayFrom) return;
    for (decay += dt * 2; decay >= 1; decay--) {
      const left = g.course.tiles.map((_, i) => i).filter((i) => !g.tiles.has(i));
      if (left.length) breakTile(left[Math.floor(rnd() * left.length)], 1.2);
    }
  }

  function step(dt) {
    g.time += dt;
    if (g.phase === 'over') return;
    if (g.phase === 'intro' && g.time >= g.startAt) {
      g.phase = 'play';
      g.until = g.startAt + rule().seconds;
      emit('state', null, null);
    }
    if (g.phase === 'results' && g.time >= g.until) return rounds[g.round + 1] ? nextRound() : finishShow(players.get(bonus));
    if (g.phase !== 'play') return;
    for (const p of active()) p.budget = Math.min(MAX_BURST, p.budget + MAX_SPEED * dt);
    for (let left = dt; left > 1e-6; left -= 0.0125) stepShots(Math.min(left, 0.0125));
    if (g.course.tiles) stepTiles(dt);
    if (g.time >= g.until) endRound();
  }

  function snapshot() {
    return inShow().filter((p) => p.outAt == null).map((p) => [
      p.id, +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(2),
      p.flags | (p.slowUntil > g.time ? 8 : 0) | (p.shieldUntil > g.time ? 16 : 0) | (p.weapon ? 32 : 0),
    ]);
  }
  return Object.assign(g, { addPlayer, start: nextRound, step, move, fire, useShield, drop, snapshot, giveItem, sendItems, rule, clock, active, inShow });
}
module.exports = { createGame };
