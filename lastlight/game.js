'use strict';
// The rules of Last Light, with no networking. server.js passes in what players do and calls step().
// Each player's browser moves their own defender; everything else is decided here.
const Sh = require('./public/shared'), { S, WEAPONS, UPGRADES, clamp, makeWorld, setDown, sees } = Sh;
require('fs').readdirSync(require('path').join(__dirname, 'public/maps')).forEach((f) => require(`./public/maps/${f}`));
const { createHorde } = require('./horde'), { createWeapons } = require('./weapons'), { createDefences } = require('./defences'), { createSpecials } = require('./specials'), { createDirector } = require('./director');

function createGame({ emit = () => {}, rnd = Math.random, map = 'market', level = 'normal' }) {
  const world = makeWorld(map), M = world.map, heroes = new Map(), g = { world, heroes, emit, rnd, time: -4, phase: 'move', stage: 0, level: S.levels[level], levelName: level, until: 0, waves: 0, blood: [], later: [], results: null, start: 0 };
  const everyone = () => [...heroes.values()].filter((h) => !h.gone); g.everyone = everyone; let alive = []; g.living = () => alive; const count = () => { alive = everyone().filter((h) => h.alive); };
  g.wait = (s, f) => g.later.push({ at: g.time + s, f }); g.tell = (h) => { h.dirty = true; }; g.holdout = () => M.holdouts[Math.min(g.stage, M.holdouts.length - 1)];
  g.bossScale = () => 0.11 + 0.89 * (Math.max(1, Math.min(10, alive.length)) - 1) / 9;
  const horde = g.horde = createHorde(g); let director; const alarms = [];
  g.hitBuild = (id, n, q) => g.defences.hit(id, n, q); g.buildVersion = () => g.defences.version; g.pathCost = (id) => g.defences.pathCost(id); g.slowAt = (q) => q.slow ?? 1; g.roads = () => g.holdout().roads; g.callMore = (q, n) => director.more(q, n);
  g.lures = () => [...g.weapons.flares.map((f) => ({ x: f.x, y: f.y, z: f.z, late: 2 })), ...alarms.map((a) => ({ x: a.x, y: 0, z: a.z, late: 6 }))];
  g.lureNear = (q) => g.weapons.flares.find((f) => Math.hypot(f.x - q.x, f.z - q.z) < 14 && Math.abs(f.y - q.y) < 2) || null;
  g.smashGlass = (id) => { if (!id || world.down.has(id)) return; setDown(world, id, true); emit('glass', { id }); };
  g.alarm = (b) => { if (alarms.some((a) => a.id === b.alarm) || b.rang) return; b.rang = true; const a = { id: b.alarm, x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 }; alarms.push(a); emit('alarm', { ...a, s: 12 }); horde.noise(a.x, a.z, 60); director.more(a, Math.round(14 * S.crowd(alive.length) * 1.6)); g.wait(12, () => alarms.splice(alarms.indexOf(a), 1)); };
  g.defences = createDefences(g); g.weapons = createWeapons(g); createSpecials(g); director = g.director = createDirector(g);

  // ---------- Coming and going ----------
  g.addPlayer = (id, name) => {
    let h = heroes.get(id); if (h) { h.gone = false; h.name = name; count(); return h; }
    h = { id, name, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, flags: 1, hp: S.health, alive: false, gone: false, guns: {}, weapon: 'side', points: 0, kills: 0, heads: 0, rank: 0, ups: new Set(), pending: [], supplies: S.supplies.start, flares: S.flares, opened: new Set(), offers: {}, epoch: 0, dealt: 0, taken: 0, hurtAt: -99, damage: 0 };
    heroes.set(id, h); if (g.time < 5 && g.stage === 0) enter(h); else h.waiting = true; return h; // late arrivals join at the next holdout
  };
  function enter(h) {
    h.waiting = false; h.alive = true; h.hp = S.health; count(); const mates = alive.filter((q) => q !== h && q.x), s = g.time < 5 ? M.start : mates.length ? { ...mates[0], yaw: mates[0].yaw } : { ...g.holdout().at, yaw: 0 }, i = heroes.size;
    g.weapons.give(h, 'knife'); g.weapons.give(h, 'bow'); g.weapons.give(h, 'pistol'); if (g.stage > 0) g.weapons.give(h, 'smg'); h.yaw = s.yaw; place(h, g.time < 5 ? s.x + ((i % 5) - 2) * 1.3 : s.x, s.y, g.time < 5 ? s.z + Math.floor((i % 10) / 5) * 1.3 : s.z);
  }
  function place(h, x, y, z) { Object.assign(h, { x, y, z, vx: 0, vz: 0, peak: y, fellAt: null }); h.epoch++; emit('place', { x, y, z, yaw: h.yaw, epoch: h.epoch }, h.id); g.tell(h); } g.putBack = (h) => place(h, h.x, h.y, h.z);
  g.drop = (id) => { const h = heroes.get(id); if (h) { h.gone = true; count(); if (g.phase !== 'over' && !alive.length) finish(false); } };
  g.move = (id, m) => {
    const h = heroes.get(id); if (!h || !h.alive || m.epoch !== h.epoch || ![m.x, m.y, m.z, m.yaw, m.pitch].every(Number.isFinite)) return; const dt = clamp(g.time - (h.movedAt ?? g.time - 0.05), 0.03, 0.6);
    if (Math.hypot(m.x - h.x, m.z - h.z) > 1.4 + 14 * dt || m.y - h.y > 2.2 + 8 * dt) return place(h, h.x, h.y, h.z); h.vx = (m.x - h.x) / dt; h.vz = (m.z - h.z) / dt; h.movedAt = g.time; const B = M.bounds;
    h.x = clamp(m.x, B.x0, B.x1); h.z = clamp(m.z, B.z0, B.z1); h.y = Math.max(0, m.y); h.yaw = m.yaw; h.pitch = clamp(m.pitch, -1.55, 1.55); h.flags = m.flags & 0xff; h.throttle = 0;
    if (h.flags & 1) { const f = (h.peak ?? h.y) - h.y; h.peak = h.y; if (f > S.fall.free) g.hurtHero(h, (f - S.fall.free) * S.fall.each, null, 'fall'); } else h.peak = Math.max(h.peak ?? h.y, h.y);
  };
  g.knock = (h, vx, vy, vz, stun) => emit('knock', { vx, vy, vz, stun }, h.id);
  g.hurtHero = (h, n, from, how, at = from) => {
    if (!h.alive || g.phase === 'over' || n <= 0) return; if (h.immortal || h.saved) return; if (h.ups.has('tough')) n *= 0.75; h.hp -= n; h.taken += n; h.hurtAt = g.time; h.owed = (h.owed || 0) + n; g.tell(h);
    if (h.owed >= 1 || h.hp <= 0) { emit('hurt', { n: Math.round(h.owed), how, fx: at ? +(at.x - h.x).toFixed(1) : undefined, fz: at ? +(at.z - h.z).toFixed(1) : undefined }, h.id); h.owed = 0; }
    if (h.hp <= 0) { h.hp = 0; h.alive = false; h.diedAt = g.time; h.using = null; count(); emit('dead', { id: h.id, how, kind: from && from.kind }); g.tell(h); if (!alive.length) g.wait(2.5, () => { if (!alive.length) finish(false); }); }
  };

  // ---------- Kills, ranks and upgrades ----------
  g.onKill = (q, by, how) => { g.lastKill = g.time;
    const p = (S.zombies[q.kind] || { points: 40 }).points; let top = by; if (!top) { let most = 0; for (const [id, n] of q.by) if (n > most) { most = n; top = heroes.get(id); } }
    if (top) { top.kills++; score(top, p); } for (const [id, n] of q.by) { const h = heroes.get(id); if (h && h !== top && n > q.max * 0.25) score(h, p * 0.5); } g.onDeathOf(q); if (q.boss) bossDead(q); void how;
  };
  const share = () => S.share(Math.max(1, everyone().length)); g.nextRank = (h) => (h.rank < 4 ? Math.round(S.ranks[h.rank + 1] * share()) : 0);
  function score(h, n) { h.points += n; g.tell(h); if (h.rank < 4 && h.points >= g.nextRank(h)) { h.rank++; h.supplies = Math.min(S.supplies.most, h.supplies + 50); h.pending.push(choices(h)); emit('rank', { id: h.id, rank: h.rank }); g.tell(h); } }
  // Three upgrades that suit what this player carries.
  function choices(h) { const l = []; for (const [id, u] of Object.entries(UPGRADES)) { if (!u.on) { if (!h.ups.has(id)) l.push({ id }); continue; } for (const slot of u.on) { const gun = h.guns[slot]; if (!gun || gun.ups.has(id) || (id === 'mag' && S.weapons[gun.k].mag < 2) || (id === 'reload' && !S.weapons[gun.k].reload)) continue; l.push({ id, slot, w: gun.k }); } } const out = []; while (out.length < 3 && l.length) { const c = l.splice(Math.floor(rnd() * l.length), 1)[0]; if (!out.some((o) => o.id === c.id)) out.push(c); } return out; }
  g.upgrade = (id, i) => { const h = heroes.get(id), l = h && h.alive && h.pending[0], c = l && l[i]; if (!c) return; if (c.slot) { const u = h.guns[c.slot]; if (!u) return; u.ups.add(c.id); if (u.k !== c.w) c.w = u.k; } else { h.ups.add(c.id); } h.pending.shift(); h.pending = h.pending.map(() => choices(h)); emit('upgraded', { id: c.id, w: c.w }, h.id); g.tell(h); };
  g.top = () => alive.filter((h) => h.points > 0).sort((a, b) => b.points - a.points).slice(0, Math.max(1, Math.ceil(alive.length / 3)));

  // ---------- Crates and other things to use ----------
  g.crates = () => (g.phase === 'over' ? [] : M.holdouts.flatMap((o, s) => (s <= g.stage ? o.crates.map((c, i) => ({ ...c, y: c.y || 0, id: `c${s}${i}` })) : [])));
  const POOL = [['shotgun', 3, 0], ['smg', 3, 0], ['crossbow', 1.5, 0], ['rifle', 3, 1], ['sniper', 2, 1], ['grenade', 2.5, 2]], GOLD = ['auto', 'heavy', 'rocket', 'heavy'];
  function roll(h, gold) { const owned = Object.values(h.guns).map((u) => u.k); if (gold) { const l = GOLD.filter((k) => !owned.includes(k)); return l[Math.floor(rnd() * l.length)] || 'heavy'; } let l = POOL.filter(([k, , r]) => h.rank >= r && !owned.includes(k)); if (!h.guns.main) l = l.filter(([k]) => S.weapons[k].slot === 'main'); if (!l.length) return null; let s = rnd() * l.reduce((a, b) => a + b[1], 0); for (const [k, v] of l) if ((s -= v) < 0) return k; return l[0][0]; }
  g.open = (h, c) => {
    if (c.kind === 'supply') { const key = `${c.id}/${g.stage}/${g.phase === 'hold' ? director.wave : -1}`; if (h.opened.has(key)) return emit('no', { text: 'You have already taken supplies. It refills with the next wave.' }, h.id); h.opened.add(key); h.hp = Math.min(S.health, h.hp + 60); h.supplies = Math.min(S.supplies.most, h.supplies + S.supplies.crate); h.flares = Math.min(5, h.flares + 1); g.weapons.ammo(h, 0.4); emit('got', { kind: 'supply', id: c.id }, h.id); return; }
    if (c.kind === 'gold' && !h.opened.has(c.id) && !g.top().includes(h)) return emit('no', { text: 'Only the top fighters can open gold crates' }, h.id);
    let k = h.offers[c.id]; if (!h.opened.has(c.id)) { h.opened.add(c.id); k = roll(h, c.kind === 'gold'); if (!k) { g.weapons.ammo(h, 0.5); return emit('got', { kind: 'ammo', id: c.id }, h.id); } const old = h.guns[S.weapons[k].slot]; if (old) { h.offers[c.id] = k; g.tell(h); return emit('got', { kind: 'offer', w: k, id: c.id }, h.id); } }
    else if (!k) return; const old = h.guns[S.weapons[k].slot]; const swapped = old && old.k; g.weapons.give(h, k); h.offers[c.id] = swapped || null; emit('got', { kind: 'weapon', w: k, id: c.id }, h.id); g.tell(h);
  };
  const reach = (h, p, r = 2.4) => Math.hypot(p.x - h.x, p.z - h.z) < r && Math.abs((p.y || 0) - h.y) < 1.8;
  g.use = (id, what) => {
    const h = heroes.get(id); if (!h || !h.alive || typeof what !== 'string') return; const c = g.crates().find((q) => q.id === what); if (c) { if (reach(h, c)) g.open(h, c); return; }
    const s = M.slots.find((q) => q.id === what); if (s && !g.defences.all.has(what)) { if (reach(h, s, 3.4)) { if (alive.some((q) => Math.abs(q.x - s.x) < (s.turn ? 0.5 : s.w / 2) && Math.abs(q.z - s.z) < (s.turn ? s.w / 2 : 0.5) && Math.abs(q.y - s.y) < 1.5)) return emit('no', { text: 'Someone is standing in the way' }, h.id); g.defences.board(h, s); } return; } h.using = what;
  };
  g.unuse = (id) => { const h = heroes.get(id); if (h) h.using = null; };
  g.act = (id, m) => { const h = heroes.get(id); if (!h || !h.alive) return; if (m.type === 'shoot') g.weapons.shoot(h, m); else if (m.type === 'reload') g.weapons.reload(h); else if (m.type === 'swap') g.weapons.swap(h, m.slot); else if (m.type === 'build') g.defences.build(h, m); else if (m.type === 'flare') g.weapons.flare(h, Number(m.yaw) || 0, Number(m.pitch) || 0); else if (m.type === 'ready' && g.phase === 'setup') { h.ready = true; g.tell(h); emit('ready', { id: h.id, n: alive.filter((q) => q.ready).length, of: alive.length }); if (alive.every((q) => q.ready) && g.until - g.time > 3) { g.until = g.time + 3; say(); } } };

  // ---------- How the map unfolds ----------
  const inArea = (h, a) => h.x > a.x0 && h.x < a.x1 && h.z > a.z0 && h.z < a.z1 && h.y > a.y0 && h.y < a.y1;
  const say = () => emit('phase', g.state()); g.state = () => ({ phase: g.phase, stage: g.stage, until: +g.until.toFixed(2), wave: director.wave, waves: S.waves.length, dirs: g.dirs || [], down: [...world.down], landed: g.landed || 0 });
  function go(phase, seconds = 0) { g.phase = phase; g.until = seconds ? g.time + seconds : 0; g.phaseAt = g.time; for (const h of everyone()) h.ready = false; }
  function roam() { const o = g.holdout(), k = S.crowd(Math.max(1, alive.length)) * (g.level.special * 0.35 + 0.65); for (const [x, z, r] of o.roam) for (let i = 0; i < Math.round(9 * k); i++) for (let t = 0; t < 8; t++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * r, X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d, y0 = o.roamY || 0, n = horde.paths.nodeAt(X, y0, Z, 0); if (n < 0 || Math.abs(horde.paths.Y[n] - y0) > 0.4 || alive.some((h) => Math.hypot(h.x - X, h.z - Z) < 9)) continue; horde.sleeper(X, horde.paths.Y[n], Z); break; } }
  function begin() { director.calm(); go('move'); g.defences.newHoldout(g.holdout()); roam(); g.dirs = []; }
  function nextHoldout() {
    const o = g.holdout(); if (o.gate) setDown(world, o.gate, true); g.stage++; for (const h of everyone()) { h.supplies = Math.min(S.supplies.most, h.supplies + S.supplies.each); h.flares = Math.min(5, h.flares + 1); g.tell(h); if (h.waiting) enter(h); }
    if (g.stage >= M.holdouts.length) { g.stage = M.holdouts.length - 1; go('omen', 9); director.calm(); emit('cue', { what: 'boss' }); say(); return; } begin(); say();
  }
  function bossDead(q) { if (g.phase !== 'boss') return; emit('bossdead', { x: q.x, y: q.y, z: q.z }); go('escape', S.escape); g.landAt = g.time + 24; g.landed = 0; director.endless(0.8); say(); }
  function finish(won) {
    if (g.phase === 'over') return; const list = everyone(), l = list.map((h) => ({ id: h.id, name: h.name, kills: h.kills, heads: h.heads, points: Math.round(h.points), rank: h.rank, built: h.built || 0, taken: Math.round(h.taken), alive: h.alive && (!won || !!h.saved), at: Math.round(h.diedAt ?? g.time) })).sort((a, b) => b.points - a.points), best = (f, min = 1) => { const w = l.slice().sort((a, b) => f(b) - f(a))[0]; return w && f(w) >= min ? w.name : null; };
    g.phase = 'over'; g.results = { won, stage: g.stage, wave: director.wave, holdout: g.holdout().name, map: M.name, level: g.level.name, time: Math.round(g.time), list: l, awards: [['Most kills', best((p) => p.kills)], ['Best aim', best((p) => p.heads, 5)], ['Master builder', best((p) => p.built, 3)], ['Punching bag', best((p) => p.taken, 80)]].filter((a) => a[1]) }; emit('over', g.results);
  }
  g.finish = finish;
  function phases() {
    const t = g.time, o = g.holdout();
    if (g.phase === 'move') { const n = alive.filter((h) => inArea(h, o.area)).length; if (n >= alive.length && alive.length) { if (g.until - t > 2 || !g.until) g.until = t + 2; } else if (n >= (t - g.phaseAt > S.hurry + 30 ? 1 : Math.ceil(alive.length / 2))) { if (!g.until) { g.until = t + 20; say(); } } else if (g.until) { g.until = 0; say(); }
      if (g.until && t >= g.until) { go('setup', g.level.setup); say(); } else if (t - g.phaseAt > S.hurry && !g.hurried) { g.hurried = true; director.endless(0.3); emit('cue', { what: 'hurry' }); } }
    else if (g.phase === 'setup') { g.hurried = false; director.calm(); if (t >= g.until) { go('dread', S.dread); director.dread(); g.dirs = director.startWave(0); say(); } }
    else if (g.phase === 'dread') { if (t >= g.until) { go('hold'); say(); } }
    else if (g.phase === 'hold') { if (g.until) { if (t >= g.until) { g.until = 0; if (director.wave + 1 >= S.waves.length) { emit('held', { stage: g.stage }); nextHoldout(); } else { g.dirs = director.startWave(director.wave + 1); say(); } } } else if (director.left <= 0 && (horde.list.filter((q) => q.awake).length <= Math.max(3, director.total * 0.06) || g.time - (g.lastKill || 0) > 35)) { g.until = t + (director.wave + 1 >= S.waves.length ? 6 : S.between); emit('waveover', { wave: director.wave }); say(); } }
    else if (g.phase === 'omen') { if (t >= g.until) { go('boss'); const b = M.bossAt, q = horde.fromSpill(M.boss, b); q.climbs = true; g.boss = q; director.endless(0.4); say(); } }
    else if (g.phase === 'escape') { if (!g.landed && t >= g.landAt) { g.landed = 1; say(); } const e = M.exit, inside = alive.filter((h) => Math.hypot(h.x - e.x, h.z - e.z) < e.r && Math.abs(h.y - e.y) < 2); if (g.landed && ((t > g.landAt + 2.5 && inside.length === alive.length && alive.length) || t >= g.until)) { for (const h of inside) h.saved = true; emit('takeoff', {}); g.phase = 'gone'; const won = inside.length > 0; g.wait(won ? 5 : 1, () => finish(won)); } }
  }

  // ---------- Time ----------
  g.step = (dt) => {
    if (g.phase === 'over') return; g.time += dt; for (let i = 0; i < g.later.length; i++) if (g.later[i].at <= g.time) { const [e] = g.later.splice(i--, 1); e.f(); if (g.phase === 'over') return; }
    if (g.time < 0) return; if (!g.begun) { g.begun = true; begin(); say(); }
    if (g.phase !== 'gone') phases(); if (g.phase === 'over') return; g.defences.step(dt); horde.step(dt); g.weapons.step(); director.step(dt);
    for (const h of alive) { if (h.using) { const G = g.defences.gen, b = h.using === 'gen' ? G : g.defences.all.get(h.using); if (!b || !reach(h, b, 3.6) || !g.defences.mend(h, h.using, dt)) h.using = null; } if (h.hp < 40 && g.time - h.hurtAt > 7) { h.hp = Math.min(40, h.hp + 3 * dt); g.tell(h); } }
  };
  g.snapshot = () => alive.map((h) => [h.id, r2(h.x), r2(h.y), r2(h.z), r2(h.yaw), r2(h.pitch), h.flags | (h.reloadAt ? 128 : 0), Math.ceil(h.hp), WEAPONS.indexOf(h.guns[h.weapon] ? h.guns[h.weapon].k : 'knife')]);
  void sees; return g;
}
const r2 = (v) => Math.round(v * 100) / 100;
module.exports = { createGame };
