'use strict';
// Tank Frontier's rules for one match, without any networking. Everything is decided here; browsers only send wishes.
const { S, WEAPONS, KINDS, N, inside, groundAt, muzzle } = require('./public/shared');
const { bossThink } = require('./boss');

const STEP = 1 / 120; // shots move in steps this small, so they never skip through a tank
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

// emit(type, data, {to, x}): to one tank's owner, to everyone who can see x, or to everybody.
function createGame({ emit = () => {}, rnd = Math.random, seconds = S.minutes[0] * 60 } = {}) {
  const land = new Int16Array(N), original = new Int16Array(N);
  const tanks = new Map(), shots = new Map();
  const g = { time: 0, land, original, tanks, shots, wind: 0, boss: null, bossAt: seconds * S.bossAt, endsAt: seconds, over: null };
  let nextId = 1, windAt = 0, repairAt = S.repairEvery;
  let coming = []; // things that happen a moment later: {at, run}
  const soon = (seconds, run) => coming.push({ at: g.time + seconds, run });
  const dealt = new Map(); // player's key → weapons, so leaving and returning gives the same ones
  const farmed = new Map(); // "who>whom" → {until, got}: limits defence points from one opponent

  const waves = [[1, 45], [2, 50], [3, 32], [5, 15], [9, 5]].map(([n, size]) => [n * (0.8 + rnd() * 0.4), size, rnd() * 6.28]);
  for (let i = 0; i < N; i++) original[i] = land[i] = Math.round(waves.reduce((h, [n, size, p]) => h + size * Math.sin(i / N * 6.28 * n + p), 230));

  const ground = (x) => groundAt(land, x);
  const people = () => [...tanks.values()].filter((t) => t.kind === 'player');
  const size = (t) => (t.kind === 'boss' ? S.boss.size : 1);
  const alive = (t) => t.hp > 0;

  // ---------- Ground ----------
  // Changes columns around x, lets steep loose dirt slide, and tells everyone.
  function reshape(x, reach, change) {
    const middle = Math.round(x / S.column), half = Math.ceil(reach / S.column);
    const from = Math.max(0, middle - half - 14), to = Math.min(N - 1, middle + half + 14), steep = S.column * 2.4;
    for (let i = Math.max(0, middle - half); i <= Math.min(N - 1, middle + half); i++) land[i] = clamp(Math.round(change(land[i], i * S.column - x)), S.floor, S.ceiling);
    for (let pass = 0; pass < 6; pass++) {
      for (let i = from; i < to; i++) {
        const d = land[i] - land[i + 1];
        if (Math.abs(d) > steep) { const move = Math.trunc((d - Math.sign(d) * steep) / 2); land[i] -= move; land[i + 1] += move; }
      }
    }
    if (to >= from) sendLand(from, to - from + 1);
  }
  const sendLand = (from, count) => emit('land', { from, h: [...land.subarray(from, from + count)] }, {});
  const crater = (x, y, r) => reshape(x, r, (h, dx) => {
    if (Math.abs(dx) >= r) return h;
    const half = Math.sqrt(r * r - dx * dx);
    return h - Math.max(0, Math.min(h, y + half) - Math.max(0, y - half)); // dirt above the hole drops into it
  });
  function repair() {
    let from = -1;
    for (let i = 0; i <= N; i++) {
      if (i < N && land[i] !== original[i]) { land[i] += clamp(original[i] - land[i], -S.repairBy, S.repairBy); if (from < 0) from = i; } else if (from >= 0) { sendLand(from, i - from); from = -1; }
    }
  }

  // ---------- Tanks ----------
  function spot(self) { // the roomiest of many random places, so tanks spread out over the screen
    const others = [...tanks.values()].filter((t) => t !== self && alive(t));
    let best = 0, room = -1;
    for (let i = 0; i < 30; i++) {
      const x = 60 + rnd() * (S.world - 120), near = Math.min(S.world, ...others.map((t) => Math.abs(t.x - x) / size(t)));
      if (near > room) { room = near; best = x; }
    }
    return best;
  }
  function deal(key) { // ten different weapons, picked at random
    if (dealt.has(key)) return dealt.get(key);
    const pool = KINDS.slice();
    for (let i = 0; i < S.arsenal; i++) { const j = i + Math.floor(rnd() * (pool.length - i)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const list = pool.slice(0, S.arsenal).sort((a, b) => KINDS.indexOf(a) - KINDS.indexOf(b));
    dealt.set(key, list);
    return list;
  }
  function spawn(t, x = spot(t)) {
    Object.assign(t, { x: inside(x), y: ground(x) + 260, vy: 0, chute: true, fallFrom: 0, angle: rnd() < 0.5 ? 60 : 120, hp: t.max, hearts: t.kind === 'player' ? S.hearts : 0, healAt: 0, stuckUntil: 0, slide: 0, reloadAt: 0, safeUntil: g.time + S.safeSeconds, backAt: 0, dir: 0, moves: t.kind === 'player' ? S.moves : 0, going: 0 });
    t.dirty = true;
  }
  function add(kind, name, color, key) {
    const t = { id: nextId++, kind, name, color, key, weapons: kind === 'player' ? deal(key) : ['boss'], max: S.health, defence: 0, score: 0, kills: 0, out: false, leaving: 0, brain: {} };
    tanks.set(t.id, t);
    return t;
  }
  function join(name, color, key) {
    const t = add('player', name, color, key);
    spawn(t);
    emit('who', null, {});
    return t;
  }
  const leave = (id) => { const t = tanks.get(id); if (t) { t.leaving = g.time + S.leaveSeconds; t.going = 0; } };
  const comeBack = (id) => { const t = tanks.get(id); if (t) t.leaving = 0; };
  function remove(t) {
    tanks.delete(t.id);
    emit('who', null, {});
    checkOver();
  }
  const buried = (t) => ground(t.x) - t.y > 12 * size(t);
  const ready = (t) => alive(t) && !buried(t) && !t.chute;

  // One move: a fixed distance, over any slope. There are only a few, so they are worth saving.
  function move(id, dir) {
    const t = tanks.get(id);
    dir = Math.sign(dir) || 0;
    if (!t || !dir || !ready(t) || t.going || t.slide || t.moves <= 0 || t.stuckUntil > g.time || inside(t.x + dir) === t.x) return false;
    t.moves--; t.going = dir * S.moveLength; t.dirty = true;
    return true;
  }
  function aim(id, angle) { const t = tanks.get(id); if (t && Number.isFinite(angle)) t.angle = clamp(angle, S.lowest, 180 - S.lowest); }
  function heal(id) {
    const t = tanks.get(id);
    if (!t || !alive(t) || t.hearts <= 0 || t.hp >= t.max || g.time < t.healAt) return false;
    t.hearts--; t.hp = t.max; t.healAt = g.time + S.healWait; t.dirty = true;
    emit('healed', { id }, { x: t.x });
    return true;
  }
  function moveTank(t, dt) {
    const floor = ground(t.x);
    if (t.chute) {
      t.y -= 110 * dt;
      if (t.y <= floor) { t.y = floor; t.chute = false; t.vy = 0; }
      return;
    }
    if (t.y > floor + 1 || (t.vy && t.y >= floor - 1)) { // the second part: a hair above the ground still counts as landing
      if (!t.vy) t.fallFrom = t.y;
      t.vy -= S.gravity * 1.6 * dt;
      t.y += t.vy * dt;
      if (t.y > floor) return;
      t.y = floor; t.vy = 0;
      if (t.kind === 'boss') return thud(t);
      const drop = t.fallFrom - floor - S.fallFree;
      if (drop > 0) hurt(t, Math.min(S.fallMost, drop * S.fallDamage), t.pushedBy, false);
      return;
    }
    t.vy = 0;
    if (t.slide && t.y >= floor - 1) { // shoved along the ground
      t.x = inside(t.x + t.slide * dt); t.y = ground(t.x);
      t.slide *= Math.exp(-3 * dt);
      if (Math.abs(t.slide) < 8) t.slide = 0;
      return;
    }
    if (t.y < floor - 1) t.y = Math.min(floor, t.y + 45 * dt); // digging itself out
    else t.y = floor;
    if (buried(t) || t.stuckUntil > g.time) return;
    const way = t.kind === 'boss' ? t.dir * S.boss.drive * dt : Math.sign(t.going) * Math.min(Math.abs(t.going), S.moveSpeed * dt);
    if (!way) return;
    t.x = inside(t.x + way); t.y = ground(t.x);
    t.going = t.kind === 'boss' ? 0 : Math.abs(t.going) - Math.abs(way) < 0.01 ? 0 : t.going - way;
  }

  // ---------- Damage ----------
  // Defence points come only from real opponents, and only so many from the same one.
  function earnDefence(by, victim, amount) {
    if (by.kind !== 'player' || victim.kind !== 'player' || by === victim) return;
    const D = S.defence, key = `${by.key}>${victim.key}`;
    let f = farmed.get(key);
    if (!f || f.until <= g.time) farmed.set(key, f = { until: g.time + D.victimSeconds, got: 0 });
    const got = Math.max(0, Math.min(amount, D.perVictim - f.got, D.most - by.defence));
    f.got += got; by.defence += got; by.dirty = true;
  }
  function score(t, points) {
    if (t.kind !== 'player' || points <= 0) return;
    t.score += points; t.dirty = true;
    emit('points', { key: t.key, name: t.name, points, match: t.score }, {});
  }
  // direct: hit by a shot, rather than hurt by a fall
  function hurt(t, amount, byId, direct = true) {
    if (!alive(t) || t.safeUntil > g.time || g.over) return;
    const by = tanks.get(byId) || null;
    if (by === t && t.kind === 'boss') return; // it doesn't hurt itself
    if (direct && by && by.kind === 'boss') return bossHit(t, amount, by);
    const dealt = Math.min(t.hp, amount);
    t.hp -= dealt;
    if (t.hp < 0.5) t.hp = 0;
    t.dirty = true;
    emit('hurt', { id: t.id, by: byId, amount: Math.round(dealt), absorbed: 0 }, { x: t.x });
    if (by && by !== t) {
      if (t.kind === 'boss') t.damage.set(by.id, (t.damage.get(by.id) || 0) + dealt);
      else score(by, dealt);
      if (direct) earnDefence(by, t, dealt * S.defence.perDamage);
    }
    if (!alive(t)) destroyed(t, by);
  }
  // Defence stops a boss hit completely, even the one that uses it up. Without any, one hit ends your match.
  function bossHit(t, amount, boss) {
    const absorbed = Math.min(t.defence, amount);
    t.dirty = true;
    if (absorbed > 0) {
      t.defence -= absorbed;
      if (t.defence < 1) t.defence = 0;
      return emit('hurt', { id: t.id, by: boss.id, amount: 0, absorbed: Math.max(1, Math.round(absorbed)), broke: t.defence === 0 }, { x: t.x });
    }
    t.hp = 0; t.out = true;
    destroyed(t, boss);
  }
  function destroyed(t, by) {
    t.dir = t.going = 0;
    if (by && by.kind === 'player' && by !== t && t.kind === 'player') {
      score(by, S.points.player);
      earnDefence(by, t, S.defence.forKill);
      by.kills++; emit('kill', { key: by.key, name: by.name }, {});
    }
    emit('destroyed', { id: t.id, by: by && by !== t ? by.id : null, x: Math.round(t.x), y: Math.round(t.y), out: t.out }, {});
    if (t.kind === 'boss') return bossBeaten(t);
    if (t.out) return checkOver();
    t.backAt = g.time + S.respawnSeconds;
  }

  // ---------- Shots ----------
  function launch(by, kind, x, y, vx, vy, extra) {
    const w = WEAPONS[kind], s = { id: nextId++, by, kind, w, x, y, vx, vy, blast: w.blast, damage: w.damage, born: g.time, bounces: w.bounces || 0, apex: w.apex, stage: 'fly', ...extra };
    shots.set(s.id, s);
    return s;
  }
  function fire(id, kind, angle, power) {
    const t = tanks.get(id);
    if (!t || g.over || !ready(t) || g.time < t.reloadAt || !Number.isFinite(angle) || !Number.isFinite(power) || !t.weapons.includes(kind)) return false;
    const w = WEAPONS[kind], n = t.volley || w.count || 1, speed = clamp(power, 5, 100) * S.speedPerPower * (w.speed || 1);
    aim(id, angle);
    t.reloadAt = g.time + (w.reload || S.reload); t.safeUntil = Math.min(t.safeUntil, g.time); t.dirty = true;
    const shell = (turn, extra) => { const m = muzzle(t, t.angle + turn, size(t)); launch(id, kind, m.x, m.y, m.dx * speed, m.dy * speed, extra); };
    for (let i = 0; i < n; i++) shell((i - (n - 1) / 2) * (w.fan ?? 7), w.twist ? { twist: i ? -1 : 1 } : null);
    for (let i = 1; i < (w.burst || 1); i++) soon(i * 0.11, () => { if (tanks.get(id) === t && ready(t)) { shell((rnd() - 0.5) * 3); emit('fired', { id, kind }, { x: t.x }); } });
    emit('fired', { id, kind }, { x: t.x });
    return true;
  }
  const middle = (t) => t.y + 9 * size(t);
  // The blast itself: hurts, shoves and glues whoever is near, then changes the ground.
  function blast(s, r = s.blast, damage = s.damage) {
    const w = s.w;
    emit('boom', { x: Math.round(s.x), y: Math.round(s.y), r, kind: s.kind }, { x: s.x });
    for (const t of [...tanks.values()]) {
      const k = size(t), dx = (t.x - s.x), d = Math.max(0, Math.hypot(dx, middle(t) - s.y) - 15 * k);
      if (d >= r || !alive(t)) continue;
      const near = 1 - 0.65 * d / r, open = t.safeUntil <= g.time, before = t.hp;
      t.pushedBy = s.by;
      if (open && w.shove && t.kind !== 'boss') t.slide = (Math.abs(dx) > 4 ? Math.sign(dx) : Math.sign(s.vx) || 1) * w.shove * near;
      if (open && w.glue && t.id !== s.by) { t.stuckUntil = g.time + w.glue; t.slide = 0; }
      hurt(t, damage * near, s.by);
      const by = tanks.get(s.by);
      if (w.leech && by && by !== t && alive(by)) { by.hp = Math.min(by.max, by.hp + (before - t.hp) * w.leech); by.dirty = true; }
    }
    if (w.dirt) reshape(s.x, r, (h, dx) => (Math.abs(dx) >= r ? h : h + Math.sqrt(r * r - dx * dx) * w.dirt));
    else if (w.dig !== 0) crater(s.x, s.y, r * (w.dig || 0.85));
    if (w.sink) reshape(s.x, r, (h, dx) => (Math.abs(dx) >= r ? h : h - w.sink * (0.5 + Math.cos(dx / r * Math.PI) / 2)));
  }
  function explode(s) { shots.delete(s.id); blast(s); }

  // What a shot does when it touches the ground.
  const LAND = {
    bounce(s) { if (s.bounces-- > 0) bounce(s); else explode(s); },
    skip(s) { if (s.bounces-- > 0) { const { x, y } = s; blast(s); s.x = x; s.y = Math.max(y, ground(x)); bounce(s, 210); } else explode(s); },
    roll(s) { s.stage = 'roll'; s.until = g.time + 4; s.vx *= s.w.keep || 0.5; },
    dig(s) { s.stage = 'dig'; s.until = g.time + s.w.deep; },
    timer(s) { s.stage = 'wait'; s.until = g.time + s.w.fuse; },
    burn(s) { s.stage = 'burn'; s.until = g.time + s.w.burns; s.tick = 0; emit('boom', { x: Math.round(s.x), y: Math.round(s.y), r: 40, kind: s.kind }, { x: s.x }); },
    scatter(s) {
      explode(s);
      const q = s.w.scatter;
      for (let i = 0; i < q.n; i++) launch(s.by, s.kind, s.x, ground(s.x) + 14, ((i + 0.5) / q.n * 2 - 1) * q.wide, q.up * (0.8 + rnd() * 0.4), { part: true, blast: q.blast, damage: q.damage });
    },
    strike(s) {
      shots.delete(s.id);
      emit('marker', { x: Math.round(s.x), y: Math.round(s.y) }, { x: s.x });
      const q = s.w.strike;
      for (let i = 0; i < q.n; i++) soon(0.9 + (q.wild ? rnd() * 1.6 : i * 0.08), () => launch(s.by, s.kind, s.x + (q.wild ? (rnd() - 0.5) * q.n : i - (q.n - 1) / 2) * q.wide, ground(s.x) + 640, 0, -200, { part: true, calm: true }));
    },
    march(s) {
      explode(s);
      const way = Math.sign(s.vx) || 1;
      for (let i = 1; i < s.w.march; i++) soon(i * 0.16, () => { const x = s.x + way * i * 44; if (x > 0 && x < S.world) blast({ ...s, x, y: ground(x) }); });
    },
    mines(s) {
      shots.delete(s.id);
      for (let i = 0; i < s.w.mines; i++) launch(s.by, s.kind, s.x, ground(s.x) + 10, (i - (s.w.mines - 1) / 2) * 55, 120, { part: true, mine: true });
    },
  };
  function bounce(s, least = 0) {
    const slope = (ground(s.x + 6) - ground(s.x - 6)) / 12, n = Math.hypot(slope, 1), nx = -slope / n, ny = 1 / n, into = s.vx * nx + s.vy * ny;
    if (into < 0) { s.vx = (s.vx - 2 * into * nx) * 0.72; s.vy = (s.vy - 2 * into * ny) * 0.72; }
    s.vy = Math.max(s.vy, least);
    s.y = ground(s.x) + 2;
    emit('bounce', {}, { x: s.x });
  }
  function touchGround(s) {
    if (s.mine) { s.stage = 'mine'; s.y = ground(s.x) + 3; s.until = g.time + 25; s.born = g.time; return; }
    if (s.w.land && !s.part) LAND[s.w.land](s); else explode(s);
  }
  // The tank a shot is touching, or coming within `extra` of.
  function touching(s, extra = 0) {
    for (const t of tanks.values()) {
      if (!alive(t) || (t.id === s.by && (extra || (s.stage === 'fly' && g.time - s.born < 0.4)))) continue;
      const k = size(t), dx = Math.abs((t.x - s.x)), reach = 17 * k + extra;
      if (dx < reach && Math.hypot(dx, middle(t) - s.y) < reach) return t;
    }
    return null;
  }
  function nearestFoe(s, reach) {
    let best = null;
    for (const t of tanks.values()) { const d = Math.abs((t.x - s.x)); if (t.id !== s.by && alive(t) && t.safeUntil <= g.time && d < reach) { reach = d; best = t; } }
    return best;
  }
  function split(s) {
    const q = s.apex, ring = q.ring;
    shots.delete(s.id);
    for (let i = 0; i < q.n; i++) {
      const a = i / q.n * Math.PI * 2, side = i - (q.n - 1) / 2;
      launch(s.by, s.kind, s.x, s.y, ring ? s.vx * 0.5 + Math.cos(a) * ring : s.vx + side * q.spread, ring ? Math.sin(a) * ring : 20, { part: true, apex: null, next: q.again ? { at: g.time + 0.55, apex: q.again } : null });
    }
    emit('split', { x: Math.round(s.x), y: Math.round(s.y) }, { x: s.x });
  }
  const STAGE = {
    roll(s, dt) {
      const slope = (ground(s.x + 5) - ground(s.x - 5)) / 10;
      s.vx = clamp(s.vx + (-slope * 420 - s.vx * 0.5) * dt, -300, 300);
      s.x += s.vx * dt; s.y = ground(s.x) + 5;
      if (g.time > s.until || s.x < 5 || s.x > S.world - 5 || touching(s) || (g.time > s.until - 3.6 && Math.abs(s.vx) < 6)) explode(s);
    },
    dig(s, dt) { s.y -= 90 * dt; if (g.time > s.until) explode(s); },
    wait(s) { s.y = ground(s.x) + 5; if (g.time > s.until) explode(s); },
    mine(s) { s.y = ground(s.x) + 3; if (g.time > s.until) shots.delete(s.id); else if (g.time - s.born > 0.7 && touching(s, 12)) explode(s); },
    burn(s, dt) {
      s.y = ground(s.x) + 4;
      if (g.time > s.until) return shots.delete(s.id);
      if ((s.tick -= dt) > 0) return;
      s.tick = 0.5;
      for (const t of [...tanks.values()]) if (alive(t) && Math.hypot((t.x - s.x), middle(t) - s.y) < s.blast + 15 * (size(t) - 1)) hurt(t, s.damage, s.by);
    },
  };
  function moveShot(s, dt) {
    if (s.stage !== 'fly') return STAGE[s.stage](s, dt);
    const w = s.w, rising = s.vy > 0;
    if (!s.calm) s.vx += g.wind * (w.wind ?? 1) * dt;
    s.vy -= S.gravity * (w.gravity ?? 1) * dt;
    if (w.back) { s.turn ??= -Math.sign(s.vx) || 1; s.vx += s.turn * w.back * dt; }
    if (w.homing && !rising) { const t = nearestFoe(s, 420); if (t) s.vx += clamp((t.x - s.x) * 7 - s.vx * 3, -900, 900) * dt; }
    let ox = 0, oy = 0;
    if (s.twist) { // winds round the path the pair is really following
      const v = Math.hypot(s.vx, s.vy) || 1, age = g.time - s.born, now = Math.sin(age * 7) * w.twist * s.twist, was = s.was || 0;
      ox = -s.vy / v * (now - was); oy = s.vx / v * (now - was); s.was = now;
    }
    s.x += s.vx * dt + ox; s.y += s.vy * dt + oy;
    if (rising && s.vy <= 0) {
      if (s.apex) return split(s);
      if (w.drop) { s.vx = 0; s.vy = -260; s.calm = true; }
    }
    if (s.next && g.time >= s.next.at) { s.apex = s.next.apex; return split(s); }
    const age = g.time - s.born;
    if (w.life && age > w.life) return explode(s);
    if (touching(s)) return w.land === 'strike' && !s.part ? LAND.strike(s) : w.land && ['scatter', 'march', 'burn', 'timer'].includes(w.land) && !s.part ? LAND[w.land](s) : explode(s);
    if (w.near && age > 0.4 && touching(s, w.near)) return explode(s);
    if (s.x < 0 || s.x > S.world) { // off the screen: gone for good, unless the wind may bring it back
      if (s.y < ground(s.x) || s.x < -500 || s.x > S.world + 500) shots.delete(s.id);
      return;
    }
    if (s.y <= ground(s.x)) return touchGround(s);
    if (age > 25) shots.delete(s.id);
  }

  // ---------- The boss, and the end of the match ----------
  function summonBoss() {
    const real = people().filter(alive);
    if (!real.length) return;
    const b = add('boss', 'The Colossus', '#7a1f3d', null);
    const n = people().length;
    b.max = Math.round(S.boss.health + S.boss.healthPerPlayer * n * (1 + Math.max(0, n - 4) / S.boss.crowd));
    b.volley = 1 + Math.floor(n / S.boss.volley);
    b.damage = new Map();
    spawn(b, S.world * (0.15 + rnd() * 0.7));
    Object.assign(b, { chute: false, y: ground(b.x) + 900, vy: -1, safeUntil: 0 }); // no parachute for this one
    g.boss = b;
    emit('who', null, {});
    emit('boss', {}, {});
  }
  function thud(b) {
    if (b.landed) return;
    b.landed = true;
    emit('boom', { x: Math.round(b.x), y: Math.round(b.y), r: 110, kind: 'thud' }, { x: b.x });
    crater(b.x, b.y + 50, 90);
  }
  function bossBeaten(b) {
    const parts = [...b.damage].filter(([id]) => tanks.get(id)?.kind === 'player'), total = parts.reduce((sum, [, d]) => sum + d, 0);
    for (const [id, d] of parts) { const t = tanks.get(id); t.share = Math.round(S.boss.reward * d / total); score(t, t.share); }
    finish('beaten');
  }
  // Everyone still in was put out by the boss.
  function checkOver() { if (g.boss && people().length && people().every((t) => t.out)) finish('out'); }
  function finish(how) { // beaten | time | out
    if (g.over) return;
    g.over = how;
    g.results = people().sort((a, b) => b.score - a.score).map((t) => ({ id: t.id, name: t.name, color: t.color, score: Math.round(t.score), kills: t.kills, share: t.share || 0, out: t.out }));
    emit('over', null, {});
  }

  function step(dt) {
    if (g.over) return;
    g.time += dt;
    if (g.time >= windAt) { windAt = g.time + S.windSeconds; g.wind = Math.round((rnd() * 2 - 1) * S.windMax); emit('wind', { wind: g.wind }, {}); }
    if (g.time >= repairAt) { repairAt = g.time + S.repairEvery; repair(); }
    if (!g.boss && g.time >= g.bossAt) summonBoss();
    if (g.time >= g.endsAt) return finish('time');
    for (const t of [...tanks.values()]) {
      if (t.leaving && g.time >= t.leaving) { remove(t); continue; }
      if (!alive(t)) { if (g.time >= t.backAt && !t.leaving && !t.out) spawn(t); continue; }
      if (t.kind === 'boss') bossThink(g, t, rnd);
      moveTank(t, dt);
    }
    const due = coming.filter((c) => c.at <= g.time);
    if (due.length) { coming = coming.filter((c) => c.at > g.time); for (const c of due) c.run(); }
    for (let left = dt; left > 1e-6; left -= STEP) for (const s of [...shots.values()]) if (shots.has(s.id)) moveShot(s, Math.min(left, STEP));
  }
  return Object.assign(g, { step, join, leave, comeBack, remove, move, aim, fire, heal, hurt, spawn, add, ground, people, size, alive, buried, ready, crater, repair, summonBoss, launch });
}
module.exports = { createGame };
