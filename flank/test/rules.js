'use strict';
// node flank/test/rules.js
const { createGame } = require('../game'), { playMatch, randomBuild } = require('./bot');
const { S, MAPS, ULTS, UP, RIGHT, DOWN, LEFT, STILL, BRICK, STEEL, WATER, TREES, ICE, T, DX, DY, makeWorld, blocked, touches, drive } = require('../public/shared');
let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log(ok ? 'ok   ' : 'FAIL ', what); };
const near = (a, b, by = 0.1) => Math.abs(a - b) <= by;
// An empty field with the given sides, tanks at rest far apart, past the countdown and the shields.
function empty(sides = [0, 1], { mode = 'teams', seconds = 600, goal = 3, rnd } = {}) {
  const log = [], g = createGame({ mode, map: 0, goal, seconds, rnd, tanks: sides.map((side, i) => ({ id: i + 1, name: 'P' + i, side })), emit: (type, d) => log.push({ type, ...d }) });
  g.world.base.fill(0); g.world.mask.fill(0); g.world.ring.clear(); g.time = 10;
  const t = [...g.tanks.values()]; t.forEach((o, i) => Object.assign(o, { x: 160 + i * 32, y: 32, dir: UP, shieldUntil: 0 }));
  const wall = (cx, cy, k = BRICK, w = 1, h = 1) => { for (let y = cy; y < cy + h; y++) for (let x = cx; x < cx + w; x++) { g.world.base[y * g.world.w + x] = k; g.world.mask[y * g.world.w + x] = k === BRICK || k === STEEL ? 15 : 0; } };
  const at = (o, x, y, dir) => Object.assign(o, { x, y, dir }), go = (id, d, n) => { for (let i = 0; i < n; i++) g.drive(id, d); }, run = (s) => { for (let i = 0; i < s * 60; i++) g.step(); }, shoot = (id, s = 0.02) => { g.hold(id, true); run(s); g.hold(id, false); };
  return { g, t, log, wall, at, go, run, shoot, cell: (x, y) => g.world.mask[y * g.world.w + x] };
}

{ // maps
  let odd = 0, shut = 0, trapped = 0, seen = 0;
  for (let m = 0; m < MAPS.length; m++) for (const [mode, n] of [['teams', 2], ['teams', 9], ['teams', 20], ['alone', 2], ['alone', 3], ['alone', 4], ['alone', 5], ['alone', 6], ['alone', 7], ['alone', 8]]) {
    const w = makeWorld(mode, m, n); seen++;
    if (w.stores.length !== (mode === 'teams' ? 2 : n) || w.spawns.length !== w.stores.length) odd++;
    if (mode === 'teams') for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) if (w.base[y * w.w + x] !== w.base[y * w.w + w.w - 1 - x]) odd++;
    // from every starting place a tank that can break bricks gets to every store
    const open = (x, y) => !blocked(w, x * 8, y * 8, 'juggernaut'), done = new Uint8Array(w.w * w.h), todo = [];
    const s0 = w.spawns[0][0]; todo.push([s0.x / 8, s0.y / 8]); done[s0.y / 8 * w.w + s0.x / 8] = 1;
    while (todo.length) { const [x, y] = todo.pop(); for (let d = 0; d < 4; d++) { const nx = x + DX[d], ny = y + DY[d], i = ny * w.w + nx; if (nx < 0 || ny < 0 || nx >= w.w - 1 || ny >= w.h - 1 || done[i] || !open(nx, ny)) continue; done[i] = 1; todo.push([nx, ny]); } }
    for (const p of w.spawns.flat()) { if (!done[p.y / 8 * w.w + p.x / 8]) shut++; if (blocked(w, p.x, p.y, null) || ![0, 1, 2, 3].some((d) => !blocked(w, p.x + DX[d] * 8, p.y + DY[d] * 8, null))) trapped++; }
    for (const s of w.stores) if (!done[Math.round(s.y / 8) * w.w + Math.round((s.x - T) / 8)] && !done[Math.round(s.y / 8) * w.w + Math.round((s.x + s.size) / 8)]) shut++;
  }
  check(!odd, `${seen} maps: a store for everyone, and both sides alike`); check(!shut, 'every store and starting place can be reached'); check(!trapped, 'nobody starts trapped');
}
{ // driving
  let { g, t: [a, b], wall, at, go } = empty();
  at(a, 160, 160, UP); go(1, RIGHT, 30); check(a.x === 190 && a.dir === RIGHT, 'a pixel a step'); go(1, DOWN, 1); check(a.x === 192 && a.y === 161, 'turning lines up with the half blocks');
  at(a, 189, 160, RIGHT); wall(22, 23, STEEL, 2, 1); wall(26, 23, STEEL, 2, 1); go(1, DOWN, 12); check(a.x === 192 && a.y === 172, 'and slips into a gap');
  at(a, 160, 200, RIGHT); wall(24, 25, BRICK, 2, 2); go(1, RIGHT, 60); check(a.x === 24 * 8 - T, 'bricks stop a tank'); g.chip(24 * 8 + 1, 208, RIGHT, false); go(1, RIGHT, 60); check(a.x === 24 * 8 - T + 4, 'and let it on a slice at a time');
  at(a, 160, 60, RIGHT); at(b, 200, 60, UP); go(1, RIGHT, 60); check(a.x === 200 - T, 'tanks stop each other'); go(1, LEFT, 5); check(a.x < 184, 'and can drive apart');
  at(a, 0, 0, UP); go(1, UP, 9); go(1, LEFT, 9); check(a.x === 0 && a.y === 0, 'nobody leaves the field');
  wall(30, 10, WATER, 2, 2); at(a, 30 * 8 - T - 4, 80, RIGHT); go(1, RIGHT, 30); check(a.x === 30 * 8 - T, 'water stops a tank'); wall(30, 14, TREES, 2, 2); at(a, 220, 112, RIGHT); go(1, RIGHT, 30); check(a.x === 250, 'trees do not');
  wall(20, 30, ICE, 12, 2); at(a, 170, 240, RIGHT); go(1, RIGHT, 10); const x = a.x; go(1, STILL, 60); check(a.x === x + S.slide, 'ice makes it slide'); at(a, 300, 80, RIGHT); go(1, RIGHT, 5); go(1, STILL, 5); check(a.x === 305, 'the ground does not');
  g.time = -1; check(!g.drive(1, UP), 'nobody moves in the countdown');
}
{ // shells and walls
  let { g, t: [a, b], wall, at, run, shoot, cell, log } = empty();
  at(a, 160, 160, RIGHT); at(b, 300, 32, UP); wall(26, 20, BRICK, 2, 2); shoot(1); check(g.shells.size === 1, 'fires'); g.hold(1, true); run(0.05); check(g.shells.size === 1, 'one shell in the air at a time'); g.hold(1, false); run(0.4);
  check(cell(26, 20) === 10 && cell(26, 21) === 10 && cell(27, 20) === 15, 'takes a slice off the bricks'); shoot(1); run(0.4); check(cell(26, 20) === 0, 'then the next');
  run(17); check(cell(26, 20) === 0 && !g.changed.has(20 * g.world.w + 99), 'gone for a while'); g.changed.clear(); run(1.4); check(g.changed.get(20 * g.world.w + 26) & 16, 'it flickers just before it returns'); run(2); check(cell(26, 20) === 15 && cell(26, 21) === 15, 'and grows back after 20 s');
  g.chip(26 * 8 + 1, 168, RIGHT, true); at(b, 200, 160, UP); run(25); check(cell(26, 20) === 0, 'but never on top of a tank'); at(b, 300, 32, UP); run(0.3); check(cell(26, 20) === 15, 'only once there is room');
  wall(26, 26, STEEL, 2, 2); at(a, 160, 208, RIGHT); shoot(1); run(0.5); check(cell(26, 26) === 15 && log.some((m) => m.how === 'steel'), 'steel holds'); a.stars = 3; shoot(1); run(0.5); check(cell(26, 26) === 0, 'until three stars'); run(29); check(cell(26, 26) === 0, ''); run(2); check(cell(26, 26) === 15, 'steel takes 30 s');
  wall(26, 6, WATER, 2, 2); at(a, 184, 48, RIGHT); at(b, 228, 48, UP); a.stars = 0; shoot(1); run(0.8); check(!b.alive, 'shells cross water');
}
{ // tanks against tanks
  let { g, t: [a, b, c], at, run, shoot, log } = empty([0, 1, 0]);
  at(a, 160, 160, RIGHT); at(b, 222, 160, LEFT); at(c, 190, 160, UP); shoot(1); run(0.6); check(c.alive && !b.alive && a.stars === 1 && a.kills === 1, 'shells pass teammates, beat an enemy and win a star');
  check(near(b.backAt - g.time, 2.4, 0.3) || b.backAt > g.time, 'who waits'); run(3.1); check(b.alive && b.shieldUntil > g.time, 'and comes back with a shield'); at(b, 222, 160, LEFT); shoot(1); run(0.5); check(b.alive, 'which holds');
  b.shieldUntil = 0; at(c, 400, 20, UP); at(b, 260, 160, LEFT); a.stars = b.stars = 0; g.hold(1, true); g.hold(2, true); run(0.02); g.hold(1, false); g.hold(2, false); run(0.4); check(a.alive && b.alive && log.filter((m) => m.type === 'end' && m.how === 'shell').length === 2, 'two shells that meet cancel out');
  a.stars = 0; shoot(1); check([...g.shells.values()][0].v === S.shell, 'slow at first'); run(1); b.alive = true; b.x = 20; b.y = 200; a.stars = 1; at(a, 60, 160, RIGHT); shoot(1); check([...g.shells.values()].pop().v === S.fastShell, 'one star: faster shells');
  const most = (n) => { let m = 0; g.hold(1, true); for (let i = 0; i < n; i++) { g.step(); m = Math.max(m, [...g.shells.values()].filter((s) => s.by === 1).length); } return m; }; check(most(40) === 1, 'still one at a time'); a.stars = 2; check(most(40) === 2, 'two stars: two shells'); g.hold(1, false);
  a.stars = 3; g.destroy(a, b, 'shell'); check(a.stars === 0 && b.stars >= 1, 'stars are lost with the tank');
  const few = empty([0, 1, 1, 1, 1]); few.g.destroy(few.t[0], few.t[1], 'shell'); few.g.destroy(few.t[1], few.t[2], 'x'); check(near(few.t[0].backAt - 10, 1.5) && near(few.t[1].backAt - 10, 3), 'a smaller team comes back faster');
}
{ // stores
  const make = (u = 0) => { const e = empty([0, 1], { rnd: () => (u + 0.5) / 4 }); const s = e.g.world.stores[1]; e.at(e.t[0], s.x - 60, s.y + 8, RIGHT); e.at(e.t[1], 160, 32, UP); return { ...e, s }; };
  let { g, t: [a], s, run, shoot, log } = make();
  shoot(1); run(0.6); check(s.hp === 2 && log.some((m) => m.type === 'store'), 'a store takes a hit'); shoot(1); run(0.6); check(s.hp === 2, 'the next one counts only after a pause'); run(S.hits.teams); shoot(1); run(0.6); check(s.hp === 1, 'like this'); run(S.heal + 0.2); check(s.hp === 2, 'left alone, it mends');
  const own = g.world.stores[0]; a.x = own.x + 60; a.y = own.y + 8; a.dir = LEFT; shoot(1); run(0.6); check(own.hp === 3, 'your own store is safe from you');
  a.x = s.x - 40; s.hp = 1; s.safeUntil = 0; g.hitStore(s, a); check(!s.up && a.ult === ULTS[0] && a.stores === 1 && g.sides[0].stores === 1, 'blown up: a point and an ultimate'); g.hitStore(s, a); check(g.sides[0].stores === 1, 'only once'); run(9.8); check(a.ult && !s.up, 'for ten seconds'); run(0.4); check(!a.ult && s.up && s.hp === 3 && s.safeUntil > g.time + 20, 'then the store is back, safe for a while');
  for (let i = 0; i < 2; i++) { s.up = true; s.hp = 1; s.safeUntil = 0; g.hitStore(s, a); } check(g.over && g.over.side === 0 && g.results.tanks[0].id === 1 && g.results.awards.length, 'three of them win the match');
  // the bricks round a store
  const r = createGame({ map: 0, tanks: [{ id: 1, name: 'A', side: 0 }, { id: 2, name: 'B', side: 1 }] }), q = r.world.stores[0], cell = [...r.world.ring].find(([, x]) => x === 0)[0], go = (n) => { for (let i = 0; i < n * 60; i++) r.step(); }; r.time = 10;
  const t = r.tanks.get(1); Object.assign(t, { x: q.x - 32, y: q.y + 8, shieldUntil: 1e9 }); const cx = cell % r.world.w * 8, cy = Math.floor(cell / r.world.w) * 8; r.chip(cx + 1, cy + 6, RIGHT, true); check(r.world.mask[cell] === 0, 'its bricks break'); go(25); check(r.world.mask[cell] === 0, 'and take longer to grow back'); go(17); check(r.world.mask[cell] === 15, 'but do');
  const hurt = () => [...r.world.ring].filter(([c, x]) => x === 0 && r.world.mask[c] !== 15).length; r.chip(q.x - 15, q.y + 10, RIGHT, true); r.chip(q.x - 15, q.y + 26, RIGHT, true); const was = hurt(); r.hold(1, true, true); go(1.1); check(was > 2 && was - hurt() === 3 && !r.shells.size && r.snapshot()[0][4] & 2, `repairing puts back two bricks a second, and you cannot shoot meanwhile (${was} broken)`);
  t.x = 200; go(1); const now = hurt(); go(2); check(hurt() === now, 'only next to your own store'); q.hp = 1; Object.assign(r.tanks.get(2), { x: q.x - 40, y: q.y }); r.hitStore(q, r.tanks.get(2)); check([...r.world.ring].every(([c, x]) => x || !r.world.mask[c]), 'the explosion clears them'); go(10.4); check(hurt() === 0, 'and they return with the store');
}
{ // ultimates
  const give = (u, sides = [0, 1, 1]) => { const e = empty(sides); Object.assign(e.t[0], { ult: u, ultUntil: 20 }); return e; };
  let { g, t: [a, b], wall, at, go, run, shoot, cell } = give('juggernaut'); at(a, 160, 160, RIGHT); wall(24, 20, BRICK, 2, 2); go(1, RIGHT, 40); check(a.x === 220 && cell(24, 20) === 0, 'a juggernaut is faster and crushes bricks'); g.destroy(a, b, 'shell'); check(a.alive, 'nothing hurts it'); wall(32, 20, STEEL, 2, 2); go(1, RIGHT, 60); check(a.x === 240, 'steel still stops it');
  ({ g, t: [a, b], wall, at, go, run, shoot, cell } = give('laser')); const c = g.tanks.get(3); at(a, 100, 160, RIGHT); at(b, 200, 160, UP); at(c, 300, 164, UP); wall(20, 20, STEEL, 1, 2); wall(30, 20, BRICK, 1, 2); shoot(1); check(!b.alive && !c.alive && !cell(20, 20) && !cell(30, 20) && a.kills === 2, 'a laser goes through everything in line');
  ({ g, t: [a, b], wall, at, go, run } = give('ghost')); wall(24, 20, STEEL, 6, 2); at(a, 160, 160, RIGHT); go(1, RIGHT, 40); check(a.x === 200, 'a ghost drives into walls'); a.ultUntil = 0; g.step(); check(!a.ult && !blocked(g.world, a.x, a.y, null) && Math.hypot(a.x - 200, a.y - 160) < 30, `and is put beside them when its time is up (${a.x}, ${a.y})`);
  ({ g, t: [a, b], at, run, shoot } = give('barrage')); at(a, 160, 120, RIGHT); shoot(1); check(g.shells.size === 4 && new Set([...g.shells.values()].map((s) => s.dir)).size === 4, 'a barrage goes all four ways'); g.hold(1, true); let most = 0; for (let i = 0; i < 40; i++) { g.step(); most = Math.max(most, g.shells.size); } check(most > 4, 'without waiting');
}
{ // range
  let { g, t: [a, b], at, run, shoot, log } = empty(); at(a, 160, 160, RIGHT); at(b, 160 + T + S.range * T - 2, 160, UP); shoot(1); run(1); check(!b.alive, 'a shell reaches a tank three blocks away');
  ({ g, t: [a, b], at, run, shoot, log } = empty()); at(a, 160, 160, RIGHT); at(b, 160 + T + S.range * T + 8, 160, UP); shoot(1); run(1); check(b.alive && !g.shells.size && log.some((m) => m.how === 'far'), 'and falls short of one further off'); a.stars = 3; shoot(1); run(1); check(b.alive, 'stars do not change that');
  const s = g.world.stores[1]; at(a, s.x - T - 70, s.y + 8, RIGHT); a.stars = 0; shoot(1); run(1); check(s.hp === 3, 'a store far away is safe from shells'); Object.assign(a, { ult: 'laser', ultUntil: 99, fireAt: 0 }); shoot(1); run(1); check(s.hp === 3, 'and from the laser'); at(a, s.x - T - S.close * T, s.y + 8, RIGHT); shoot(1); check(s.hp === 2, 'but not from three blocks');
}
{ // building
  const make = () => { const log = [], g = createGame({ build: true, tanks: [0, 1, 0].map((side, i) => ({ id: i + 1, name: 'P' + i, side })), emit: (type, d) => log.push({ type, ...d }) }); return { g, log, w: g.world, kind: (x, y) => g.world.base[y * 2 * g.world.w + x * 2] }; };
  let { g, w, kind, log } = make(); const left = g.plans[0].left, [, b0, s0, w0] = left, X = (w.W - 1) / 2;
  check(w.base.every((k) => !k) && b0 > 40 && s0 >= 10 && w0 >= 8, `an empty field and so many pieces a team: ${b0} brick, ${s0} steel, ${w0} water`);
  g.place(1, 5, 2, BRICK); g.place(1, 5, 3, STEEL); check(kind(5, 2) === BRICK && kind(5, 3) === STEEL && left[1] === b0 - 1 && left[2] === s0 - 1, 'pieces are used up'); g.place(3, 5, 2, WATER); g.place(1, 5, 3, 0); check(kind(5, 2) === WATER && left[1] === b0 && left[2] === s0 && left[3] === w0 - 1, 'a teammate can change them, and they come back');
  g.place(1, X + 1, 2, BRICK); g.place(1, X, 2, BRICK); g.place(1, 0, 2, BRICK); g.place(2, 5, 6, BRICK); g.place(1, 1.5, 2, BRICK); g.place(1, 4, 4, 9); check(w.base.filter((k) => k === BRICK).length === 0, 'only in your own half, and nothing silly');
  for (let i = 0; i < 60; i++) g.place(1, 6 + i % 4, Math.floor(i / 4), BRICK); check(left[1] >= 0 && g.place(1, 3, 0, STEEL) === null, 'never more than you have');
  ({ g, w, kind, log } = make()); const s = w.stores[0], sx = s.x / T, sy = s.y / T, said = []; for (let y = -1; y < 3; y++) for (let x = -1; x < 3; x++) if (x < 0 || y < 0 || x > 1 || y > 1) said.push(g.place(1, sx + x, sy + y, STEEL)); check(said.some(Boolean), 'steel cannot seal off the store');
  ({ g, w, kind, log } = make()); const wall = []; for (let y = 0; y < w.H; y++) wall.push(g.place(1, 8, y, y % 2 ? STEEL : WATER)); check(wall.some(Boolean), 'nor a line across the half');
  g.place(1, 4, 4, BRICK); const n = g.plans[0].left[1]; g.place(1, 4, 4, 'store'); check(w.stores[0].x === 64 && w.stores[0].y === 64 && kind(4, 4) === 0 && g.plans[0].left[1] === n + 1, 'the store moves, and what was there comes back'); g.place(1, X - 1, 0, 'store'); check(w.stores[0].x === (X - 2) * T, 'but stays inside the half'); g.place(1, 4, 4, 'store');
  check(!g.drive(1, UP), 'nobody drives while building'); g.disguise(1, STEEL); g.place(1, 6, 4, BRICK); check(g.secret(w.stores[1], 0) && !g.secret(w.stores[1], 1), 'the other half is secret');
  for (let i = 0; i < 60 * (S.build + 1); i++) g.step(); check(!g.building && g.time < 0 && g.time > -S.countdown && log.some((m) => m.type === 'battle') && w.ring.size === 4, 'after two minutes the battle starts, and bricks beside the store belong to it'); check(g.place(1, 9, 9, BRICK) === null && !kind(9, 9), 'and building is over');
  check(g.secret(w.stores[0], 1) && !g.secret(w.stores[1], 0), 'only a disguised store stays secret'); g.time = 10; const foe = g.tanks.get(2); Object.assign(foe, { x: 64, y: 64 + 32 + 30, dir: UP }); for (let i = 0; i < 60; i++) { g.hold(2, i < 2); g.step(); } check(w.stores[0].hp === 2 && log.some((m) => m.type === 'found') && !g.secret(w.stores[0], 1), 'until it is hit');
  for (let i = 0; i < 12; i++) { ({ g, w } = make()); randomBuild(g); g.battle(); const seen = new Set(), todo = [w.spawns[0][0], w.spawns[1][0]]; const go = (p) => { const list = [p]; seen.clear(); while (list.length) { const q = list.pop(), k = q.x + ',' + q.y; if (seen.has(k) || blocked(w, q.x, q.y, 'juggernaut')) continue; seen.add(k); for (let d = 0; d < 4; d++) list.push({ x: q.x + DX[d] * 8, y: q.y + DY[d] * 8 }); } return w.spawns.flat().every((p2) => seen.has(p2.x + ',' + p2.y)) && w.stores.every((q) => [...seen].some((k) => { const [x, y] = k.split(',').map(Number); return (x + 8 > q.x && x + 8 < q.x + q.size && (y + T === q.y || y === q.y + q.size)) || (y + 8 > q.y && y + 8 < q.y + q.size && (x + T === q.x || x === q.x + q.size)); })); }; if (!go(todo[0])) { check(false, 'every built field can be crossed'); break; } if (i === 11) check(true, 'every built field can be crossed'); }
}
{ // how a match ends
  let e = empty([0, 1], { seconds: 12 }); e.g.sides[1].stores = 1; e.g.sides[0].kills = 9; e.run(2.1); check(e.g.over && e.g.over.side === 1, 'on time: the most stores'); e = empty([0, 1], { seconds: 12 }); e.g.sides[0].kills = 2; e.run(2.1); check(e.g.over.side === 0, 'then the most tanks');
  e = empty([0, 1], { seconds: 12 }); e.run(3); check(!e.g.over && e.g.sudden, 'a tie goes on'); e.g.destroy(e.t[0], e.t[1], 'shell'); check(e.g.over && e.g.over.side === 1, 'until the next tank or store');
  e = empty([0, 1, 2], { mode: 'alone', seconds: 12 }); e.g.sides[0].stores = e.g.sides[1].stores = 1; e.run(3); e.g.destroy(e.t[0], e.t[2], 'shell'); check(e.g.sudden && !e.g.over, 'alone, someone who was behind does not win by breaking nothing'); e.g.destroy(e.t[2], e.t[1], 'shell'); check(e.g.over && e.g.over.side === 1, 'but one of those who were level does');
  e = empty([0, 1, 1]); e.g.leave(2); check(!e.g.over, 'someone leaving does not end it'); e.g.leave(3); check(e.g.over.side === 0, 'an empty side does');
  e = empty([0, 1, 2], { mode: 'alone' }); e.g.leave(3); check(!e.g.over && e.g.world.stores[2].gone, 'alone, your store goes with you'); e.g.leave(1); check(e.g.over.side === 1, 'and the last one wins');
}
{ // whole matches keep their promises
  let bad = 0, over = 0, inside = 0;
  for (const [mode, players, map] of [['teams', 8, 1], ['alone', 6, 4], ['teams', 14, 5], ['alone', 8, 2]]) {
    let n = 0; const { g } = playMatch({ mode, players, map, seconds: 90 }); if (g.over) over++;
    for (const t of g.living()) { n++; if (!t.ult && blocked(g.world, t.x, t.y, null)) inside++; } for (let i = 0; i < g.world.mask.length; i++) if (g.world.mask[i] && g.world.base[i] !== BRICK && g.world.base[i] !== STEEL) bad++; if (g.living().some((p) => g.living().some((o) => o !== p && !o.ult && !p.ult && touches(p.x, p.y, o) && Math.abs(o.x - p.x) < 10 && Math.abs(o.y - p.y) < 10))) bad++;
  }
  check(over === 4 && !bad && !inside, `four whole matches: nobody inside a wall or another tank (${bad}, ${inside})`);
}
{ // the browser and the server move a tank exactly alike
  const w = makeWorld('teams', 1, 4), v = makeWorld('teams', 1, 4), a = { x: 0, y: 32, dir: 1, slide: 0, ult: null }, b = { ...a }; let same = true, x = 7; for (let i = 0; i < 9000; i++) { if (i % 23 === 0) x = (x * 73 + 11) % 97; drive(a, x % 5, w, []); drive(b, x % 5, v, []); same &&= a.x === b.x && a.y === b.y; } check(same && (a.x || a.y), 'the same steps lead to the same place');
}
console.log(failed ? `\n${failed} FAILED` : '\nall good'); process.exit(failed ? 1 : 0);
