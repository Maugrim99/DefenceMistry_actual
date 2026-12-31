'use strict';
// The rules of Flank-T, with no networking. server.js passes in what players do and calls step() 60 times a second.
const { S, ULTS, STILL, DX, DY, BRICK, STEEL, WATER, T, makeWorld, ringOf, inHalf, pieces, far, wallAt, touches, blocked, drive } = require('./public/shared');
const { giveAwards } = require('./awards');
const DT = 1 / 60;

// tanks: [{id, name, side}]. In 'alone' mode every player is a side of their own.
function createGame({ mode = 'teams', map = 0, goal = S.goals[0], seconds = 300, build = false, tanks: list, emit = () => {}, rnd = Math.random }) {
  const world = makeWorld(mode, map, list.length, build), tanks = new Map(), shells = new Map(), growing = new Map(); // growing: cell → when it comes back
  const sides = world.stores.map((s, i) => ({ id: i, stores: 0, kills: 0 }));
  for (const s of world.stores) Object.assign(s, { hp: S.store, up: true, gone: false, backAt: 0, hitAt: -99, safeUntil: 0, healAt: 0, hide: 0, known: false }); // hide: the wall it is disguised as; known: the enemy has seen through it
  const g = { mode, map, goal, seconds, build, building: build, plans: null, time: -S.countdown - (build ? S.build : 0), steps: 0, world, tanks, shells, growing, sides, over: null, sudden: false, results: null, changed: new Map() };
  let nextShell = 1;
  const all = () => [...tanks.values()], living = () => all().filter((t) => t.alive);
  g.living = living;
  const count = (t, k, n = 1) => { t.did[k] = (t.did[k] || 0) + n; };
  const live = () => !g.over && g.time >= 0;
  const mates = (side) => all().filter((t) => t.side === side && !t.away);

  // ---------- Building: before the battle, each team puts up walls in its own half ----------
  if (build) g.plans = sides.map(() => ({ left: pieces(world), dirty: true }));
  const tile = (x, y) => world.base[y * 2 * world.w + x * 2];
  function setTile(x, y, k) { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = (y * 2 + b) * world.w + x * 2 + a; world.base[i] = k; world.mask[i] = k === BRICK || k === STEEL ? 15 : 0; } }
  const under = (s, x, y) => x * T >= s.x && x * T < s.x + s.size && y * T >= s.y && y * T < s.y + s.size;
  // Whether enemies can get from the middle to the store, and tanks from their edge to the middle, without breaking steel.
  function isOpen(side) {
    const s = world.stores[side], from = (world.W - 1) / 2, edge = side ? world.W - 1 : 0, seen = new Set(), todo = [[from, 0]]; let atStore = false, atEdge = false;
    while (todo.length) {
      const [x, y] = todo.pop(), key = y * world.W + x;
      if (y < 0 || y >= world.H || x < Math.min(from, edge) || x > Math.max(from, edge) || seen.has(key)) continue;
      if (under(s, x, y)) { atStore = true; continue; }
      if (tile(x, y) === STEEL || tile(x, y) === WATER) continue;
      seen.add(key); if (x === edge) atEdge = true;
      for (let d = 0; d < 4; d++) todo.push([x + DX[d], y + DY[d]]);
    }
    return atStore && atEdge;
  }
  const SEALED = 'Leave a way to the store without steel or water';
  // Puts a piece on a block: BRICK, STEEL, WATER, 0 to take it away, or 'store' to move the store there. Returns why it can't, if so.
  g.place = (id, x, y, k) => {
    const t = tanks.get(id);
    if (!g.building || !t || t.away || !Number.isInteger(x) || !Number.isInteger(y)) return null;
    const { side } = t, plan = g.plans[side], s = world.stores[side];
    if (!inHalf(world, side, x, y)) return null;
    if (k === 'store') {
      if (!inHalf(world, side, x + 1, y)) x--;
      y = Math.min(y, world.H - 2);
      const was = { x: s.x, y: s.y }, spots = [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]], old = spots.map(([a, b]) => tile(a, b));
      if (was.x === x * T && was.y === y * T) return null;
      spots.forEach(([a, b]) => setTile(a, b, 0)); s.x = x * T; s.y = y * T;
      if (!isOpen(side)) { Object.assign(s, was); spots.forEach(([a, b], i) => setTile(a, b, old[i])); return SEALED; }
      for (const o of old) if (o) plan.left[o]++;
    } else {
      if (![0, BRICK, STEEL, WATER].includes(k) || under(s, x, y)) return null;
      const old = tile(x, y);
      if (old === k) return null;
      if (k && plan.left[k] < 1) return `No ${{ [BRICK]: 'brick', [STEEL]: 'steel', [WATER]: 'water' }[k]} left`;
      setTile(x, y, k);
      if (k !== BRICK && k && !isOpen(side)) { setTile(x, y, old); return SEALED; }
      if (k) plan.left[k]--; if (old) plan.left[old]++;
    }
    plan.dirty = true;
    return null;
  };
  g.disguise = (id, k) => { const t = tanks.get(id); if (g.building && t && [0, BRICK, STEEL].includes(k)) { world.stores[t.side].hide = k; g.plans[t.side].dirty = true; } };
  g.battle = () => { // the curtain goes up on what everybody has built
    if (!g.building) return;
    g.building = false; g.time = -S.countdown;
    for (const s of world.stores) for (const cell of ringOf(world, s)) world.ring.set(cell, s.side);
    emit('battle', {});
  };
  // Whether this side must not be told where the store is
  g.secret = (s, side) => build && s.side !== side && (g.building || (s.hide > 0 && !s.known));

  // ---------- Tanks ----------
  function addTank({ id, name, side }) {
    const t = { id, name, side, alive: false, away: false, x: 0, y: 0, dir: 0, slide: 0, stars: 0, ult: null, ultUntil: 0, shieldUntil: 0, backAt: 0, firing: false, repairing: false, fireAt: 0, repairAt: 0, kills: 0, deaths: 0, stores: 0, did: {} };
    tanks.set(id, t);
    spawn(t);
    return t;
  }
  function spawn(t) {
    const free = world.spawns[t.side].filter((p) => living().every((o) => !touches(p.x, p.y, o)));
    if (!free.length) { t.backAt = g.time + 0.3; return; }
    // away from enemies, and with some luck
    const score = (p) => Math.min(140, ...living().filter((o) => o.side !== t.side).map((o) => Math.hypot(o.x - p.x, o.y - p.y))) + rnd() * 50 - Math.abs(p.y - world.stores[t.side].y) * 0.15;
    const at = free.map((p) => [score(p), p]).sort((a, b) => b[0] - a[0])[0][1];
    const middle = { x: world.wide / 2 - 8 - at.x, y: world.high / 2 - 8 - at.y };
    Object.assign(t, { alive: true, x: at.x, y: at.y, dir: mode === 'teams' || Math.abs(middle.x) > Math.abs(middle.y) ? (middle.x > 0 ? 1 : 3) : middle.y > 0 ? 2 : 0, slide: 0, stars: 0, ult: null, shieldUntil: Math.max(0, g.time) + S.shield, moved: (t.moved || 0) + 1 });
    emit('spawn', { id: t.id, x: at.x, y: at.y });
  }
  // One step, in the direction the player's browser sent.
  g.drive = (id, d) => {
    const t = tanks.get(id);
    if (!t || !t.alive || !live() || !(d >= 0 && d <= 4)) return false;
    drive(t, d, world, living().filter((o) => o !== t && o.ult !== 'ghost'));
    if (t.ult === 'juggernaut') crush(t);
    return true;
  };
  g.hold = (id, firing, repairing) => { const t = tanks.get(id); if (t) { t.firing = !!firing; t.repairing = !!repairing; } };
  function crush(t) {
    for (let qy = Math.floor(t.y / 4); qy * 4 < t.y + T; qy++) for (let qx = Math.floor(t.x / 4); qx * 4 < t.x + T; qx++) if (wallAt(world, qx, qy) === BRICK) { knock(qx, qy); count(t, 'bricks', 0.25); }
  }
  function destroy(t, by, how) {
    if (!t.alive || t.ult === 'juggernaut' || g.time < t.shieldUntil) return false;
    t.alive = false; t.deaths++; t.ult = null; t.stars = 0;
    const mine = mates(t.side).length, theirs = mode === 'teams' ? mates(1 - t.side).length : mine;
    t.backAt = g.time + S.back * Math.max(S.leastBack, Math.min(1, mine / Math.max(1, theirs)));
    if (by && by !== t) {
      by.kills++; sides[by.side].kills++;
      const s = world.stores[by.side];
      if (Math.hypot(t.x + 8 - s.x - s.size / 2, t.y + 8 - s.y - s.size / 2) < 90) count(by, 'defended');
      if (by.alive && by.stars < 3) { by.stars++; by.did.stars = Math.max(by.did.stars || 0, by.stars); }
      by.streak = (by.streak || 0) + 1; by.did.streak = Math.max(by.did.streak || 0, by.streak);
    }
    t.streak = 0;
    emit('boom', { id: t.id, by: by ? by.id : null, how, x: t.x + 8, y: t.y + 8 });
    if (g.sudden) settle();
    return true;
  }

  // ---------- Walls ----------
  function set(cell, m) { if (world.mask[cell] === m) return; world.mask[cell] = m; g.changed.set(cell, m); }
  function knock(qx, qy, until = 0) {
    const cell = (qy >> 1) * world.w + (qx >> 1);
    set(cell, world.mask[cell] & ~(1 << ((qy & 1) * 2 + (qx & 1))));
    g.soon.delete(cell);
    growing.set(cell, until || g.time + (world.ring.has(cell) ? S.ring : world.base[cell] === STEEL ? S.steel : S.brick));
  }
  const inCell = (cell, x, y, size) => { const cx = cell % world.w * 8, cy = Math.floor(cell / world.w) * 8; return x < cx + 8 && x + size > cx && y < cy + 8 && y + size > cy; };
  const inUse = (cell) => living().some((t) => inCell(cell, t.x, t.y, T)) || [...shells.values()].some((s) => inCell(cell, s.x - 2, s.y - 2, 4));
  function stepWalls() {
    for (const [cell, at] of growing) {
      if (g.time < at - S.warn) continue;
      if (g.time < at) { if (!g.soon.has(cell)) { g.soon.add(cell); g.changed.set(cell, world.mask[cell] | 16); } continue; }
      if (world.ring.has(cell) && !world.stores[world.ring.get(cell)].up && !world.stores[world.ring.get(cell)].gone) continue;
      if (inUse(cell)) continue;
      growing.delete(cell); g.soon.delete(cell); set(cell, 15);
    }
  }
  g.soon = new Set();
  // What a shell or beam does to the walls at (x, y), going in direction d: a slice as wide as a tank.
  function chip(x, y, d, steel, by) {
    let hit = null;
    const deep = steel ? 2 : 1, side = DX[d] ? y : x, first = Math.floor((side - 6) / 4), along = Math.floor((DX[d] ? x : y) / 4);
    for (let k = 0; k < deep; k++) for (let i = first; i < first + 4; i++) {
      const a = along + (DX[d] + DY[d]) * k, qx = DX[d] ? a : i, qy = DX[d] ? i : a;
      if (qx < 0 || qy < 0 || qx >= world.w * 2 || qy >= world.h * 2) continue;
      const kind = wallAt(world, qx, qy);
      if (kind === BRICK) { knock(qx, qy); hit = 'brick'; if (by) count(by, 'bricks', 0.25); }
      if (kind === STEEL) { hit ||= 'steel'; if (steel) { for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) knock((qx & ~1) + ox, (qy & ~1) + oy); } }
    }
    return hit;
  }

  // ---------- Shooting ----------
  function fire(t) {
    const cx = t.x + 8, cy = t.y + 8;
    if (t.ult === 'laser') { t.fireAt = g.time + S.laserGap; return beam(t, cx, cy); }
    const mine = [...shells.values()].filter((s) => s.by === t.id).length;
    if (t.ult !== 'barrage' && mine >= (t.stars >= 2 ? 2 : 1)) return;
    t.fireAt = g.time + (t.ult === 'barrage' ? S.barrageGap : t.stars >= 2 ? S.quick : S.gap);
    for (const d of t.ult === 'barrage' ? [0, 1, 2, 3] : [t.dir]) {
      const s = { id: nextShell++, by: t.id, side: t.side, x: cx + DX[d] * 6, y: cy + DY[d] * 6, dir: d, v: t.stars >= 1 || t.ult ? S.fastShell : S.shell, steel: t.stars >= 3 || t.ult === 'juggernaut', left: S.range * T + 2 };
      shells.set(s.id, s);
      count(t, 'shots');
      emit('shell', { id: s.id, by: t.id, x: s.x, y: s.y, d, v: s.v });
    }
  }
  function beam(t, x, y) {
    const d = t.dir; let n = 0;
    for (;;) {
      x += DX[d] * 4; y += DY[d] * 4;
      if (x < 0 || y < 0 || x >= world.wide || y >= world.high) break;
      chip(x, y, d, true, t); n++;
      for (const o of living()) if (o.side !== t.side && Math.abs(o.x + 8 - x) < 10 && Math.abs(o.y + 8 - y) < 10) destroy(o, t, 'laser');
      const s = storeAt(x, y); if (s && s.lastBeam !== t.fireAt) { s.lastBeam = t.fireAt; hitStore(s, t); }
      if (g.over) break;
    }
    emit('laser', { id: t.id, x: t.x + 8, y: t.y + 8, d, n: n * 4 });
  }
  const storeAt = (x, y) => world.stores.find((s) => !s.gone && x >= s.x && x < s.x + s.size && y >= s.y && y < s.y + s.size);
  function hitStore(s, by) {
    if (!s.up || s.side === by.side || s.gone || g.time < s.safeUntil || (by.alive && far(by, s) > S.close * T + 4)) return;
    if (s.hide && !s.known) { s.known = true; emit('found', { side: s.side, x: s.x, y: s.y, size: s.size }); }
    s.hp--; s.hitAt = g.time; s.safeUntil = g.time + S.hits[mode]; s.healAt = g.time + S.heal;
    count(by, 'storeHits');
    if (s.hp > 0) return emit('store', { side: s.side, hp: s.hp, by: by.id, until: +s.safeUntil.toFixed(2) });
    s.up = false; s.backAt = g.time + S.ultimate;
    by.stores++; sides[by.side].stores++;
    for (const [cell, side] of world.ring) if (side === s.side) { set(cell, 0); growing.set(cell, s.backAt); }
    if (by.alive) { by.ult = ULTS[Math.floor(rnd() * ULTS.length)]; by.ultUntil = g.time + S.ultimate; }
    emit('blown', { side: s.side, by: by.id, ult: by.alive ? by.ult : null, until: +by.ultUntil.toFixed(2), total: sides[by.side].stores });
    if (sides[by.side].stores >= goal) finish(by.side); else if (g.sudden) settle();
  }
  function endShell(s, how, x = s.x, y = s.y) { shells.delete(s.id); emit('end', { id: s.id, x: Math.round(x), y: Math.round(y), how }); }
  function stepShells(dt) {
    for (const s of [...shells.values()]) {
      if (!shells.has(s.id)) continue;
      s.x += DX[s.dir] * s.v * dt; s.y += DY[s.dir] * s.v * dt; s.left -= s.v * dt;
      const by = tanks.get(s.by);
      if (s.x < 0 || s.y < 0 || s.x >= world.wide || s.y >= world.high) { endShell(s, 'edge', Math.max(0, Math.min(world.wide, s.x)), Math.max(0, Math.min(world.high, s.y))); continue; }
      const st = storeAt(s.x, s.y);
      if (st) { endShell(s, st.up && st.side !== s.side && g.time >= st.safeUntil ? 'store' : 'steel'); if (by) hitStore(st, by); if (g.over) return; continue; }
      const px = DX[s.dir] ? 0 : 1.9, py = DX[s.dir] ? 1.9 : 0, q = (v) => Math.floor(v / 4);
      if (wallAt(world, q(s.x - px), q(s.y - py)) || wallAt(world, q(s.x + px), q(s.y + py))) { endShell(s, chip(s.x, s.y, s.dir, s.steel, by) || 'brick'); continue; }
      const t = living().find((o) => o.side !== s.side && s.x > o.x - 1 && s.x < o.x + T + 1 && s.y > o.y - 1 && s.y < o.y + T + 1);
      if (t) { const died = destroy(t, by, 'shell'); if (by && died) count(by, 'hits'); endShell(s, died ? 'tank' : 'shield'); if (g.over) return; continue; }
      for (const o of shells.values()) if (o.side !== s.side && Math.abs(o.x - s.x) < 5 && Math.abs(o.y - s.y) < 5) { // two shells that meet are both gone
        if (by) count(by, 'blocked'); const other = tanks.get(o.by); if (other) count(other, 'blocked');
        endShell(o, 'shell'); endShell(s, 'shell'); break;
      }
      if (s.left <= 0 && shells.has(s.id)) endShell(s, 'far');
    }
  }

  // ---------- Repairing ----------
  const nearStore = (t) => { const s = world.stores[t.side], d = (a, lo, hi) => Math.max(lo - a, a - hi, 0); return !s.gone && s.up && Math.hypot(d(t.x + 8, s.x, s.x + s.size), d(t.y + 8, s.y, s.y + s.size)) < S.repairReach + (mode === 'teams' ? 12 : 4); };
  g.canRepair = nearStore;
  function repair(t) {
    if (g.time < t.repairAt || !nearStore(t)) return;
    const broken = [...world.ring].filter(([cell, side]) => side === t.side && world.mask[cell] !== 15 && !inUse(cell)).map(([cell]) => cell);
    if (!broken.length) return;
    const far = (c) => Math.hypot(c % world.w * 8 + 4 - t.x - 8, Math.floor(c / world.w) * 8 + 4 - t.y - 8), cell = broken.reduce((a, b) => (far(b) < far(a) ? b : a));
    t.repairAt = g.time + S.repair;
    growing.delete(cell); g.soon.delete(cell); set(cell, 15); count(t, 'repaired');
    emit('fixed', { id: t.id, cell });
  }

  // ---------- Every step ----------
  g.step = () => {
    if (g.over) return;
    g.steps++; g.time += DT;
    if (g.building && g.time >= -S.countdown) g.battle();
    if (g.time < 0) return;
    for (const t of tanks.values()) {
      if (t.away) continue;
      if (!t.alive) { if (g.time >= t.backAt) spawn(t); continue; }
      if (t.ult && g.time >= t.ultUntil) endUlt(t);
      if (t.repairing) repair(t); else if (t.firing && g.time >= t.fireAt) { fire(t); if (g.over) return; }
    }
    stepShells(DT / 2); if (g.over) return;
    stepShells(DT / 2); if (g.over) return;
    if (g.steps % 6 === 0) stepWalls();
    for (const s of world.stores) if (!s.up && !s.gone && g.time >= s.backAt) { s.up = true; s.hp = S.store; s.safeUntil = g.time + S.fresh[mode]; emit('rebuilt', { side: s.side, until: +s.safeUntil.toFixed(2) }); } else if (s.up && s.hp < S.store && g.time >= s.healAt) { s.hp++; s.healAt = g.time + S.heal; emit('healed', { side: s.side, hp: s.hp }); }
    if (g.time >= seconds && !g.sudden) { settle(); if (!g.over) { g.sudden = true; emit('sudden', {}); } }
  };
  // Time is up: whoever is ahead wins. A tie goes on until a tank or a store breaks it.
  function settle() {
    const [a, b] = sides.filter((s) => mates(s.id).length).sort((p, q) => q.stores - p.stores || q.kills - p.kills);
    if (a && (!b || a.stores !== b.stores || a.kills !== b.kills)) finish(a.id);
  }
  function endUlt(t) {
    const ghost = t.ult === 'ghost';
    t.ult = null;
    const taken = (x, y) => blocked(world, x, y, null) || living().some((o) => o !== t && touches(x, y, o));
    if (!ghost || !taken(t.x, t.y)) return;
    let best = null, near = Infinity; // out of the wall, to the nearest free spot
    for (let y = 0; y <= world.high - T; y += 8) for (let x = 0; x <= world.wide - T; x += 8) { const d = Math.hypot(x - t.x, y - t.y); if (d < near && !taken(x, y)) { near = d; best = { x, y }; } }
    if (best) { t.x = best.x; t.y = best.y; t.moved++; }
  }
  g.endUlt = endUlt;
  function finish(side) {
    if (g.over) return;
    g.over = { side };
    g.results = {
      side, mode, sides: sides.map((s) => ({ ...s })), awards: giveAwards(all()),
      tanks: all().map((t) => ({ id: t.id, side: t.side, kills: t.kills, deaths: t.deaths, stores: t.stores, repaired: t.did.repaired || 0 })).sort((a, b) => b.stores - a.stores || b.kills - a.kills || a.deaths - b.deaths),
    };
    emit('over', g.over);
  }
  g.addTank = addTank;
  // Someone left for good. Alone, their store goes too; a side without players has lost.
  g.leave = (id) => {
    const t = tanks.get(id);
    if (!t || g.over) return;
    t.away = true; t.alive = false;
    if (mode === 'alone') { world.stores[t.side].gone = true; emit('left', { side: t.side }); }
    const still = new Set(all().filter((o) => !o.away).map((o) => o.side));
    if (still.size === 1) finish([...still][0]); else if (g.sudden) settle();
  };
  g.destroy = destroy; g.hitStore = hitStore; g.chip = chip; g.spawn = spawn; g.fire = fire;
  // [id, x, y, direction, flags, stars]; flags: 1 shield, 2 repairing, then the ultimate (1 to 4) times 4
  g.snapshot = () => living().map((t) => [t.id, t.x, t.y, t.dir, (g.time < t.shieldUntil ? 1 : 0) | (t.repairing && nearStore(t) ? 2 : 0) | (ULTS.indexOf(t.ult) + 1) * 4, t.stars]);
  for (const t of list) addTank(t);
  return g;
}
module.exports = { createGame, DT, STILL };
