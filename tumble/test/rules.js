'use strict';
// node tumble/test/rules.js
const { createGame } = require('../game');
const Shared = require('../public/shared');
const Physics = require('../public/physics');
const { createBot } = require('./bot');
const { S } = Shared;
let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log(ok ? 'ok   ' : 'FAIL ', what); };
const run = (g, seconds) => { for (let t = 0; t < seconds; t += 0.05) g.step(0.05); };
const only = (kind) => S.rounds.filter((r) => r.kind === kind);
function show(n, rounds, rnd) {
  const log = [], g = createGame({ rounds, rnd, emit: (type, data, to) => log.push({ type, to, ...data }) });
  for (let i = 1; i <= n; i++) g.addPlayer(i, 'P' + i);
  g.start();
  return { g, log, p: (i) => g.players.get(i), started() { run(g, S.introSeconds + 0.1); return this; } };
}
const put = (p, x, y, z, yaw = 0) => Object.assign(p, { x, y, z, yaw });
const jumpTo = (g, id, x, y, z) => { const p = g.players.get(id); p.budget = 1e9; g.move(id, { x, y, z, yaw: 0, flags: 1, epoch: p.epoch }); };

{ // who goes through
  check([2, 3, 4, 5, 6, 10, 20].map(Shared.qualifiers).join() === '2,2,3,4,4,7,14', 'qualifying numbers');
  let ok = true;
  for (let n = 2; n <= 20; n++) { let left = n; for (let i = 0; i < 3; i++) left = Shared.qualifiers(left); if (left < 2) ok = false; }
  check(ok, 'the final always has at least two players');
}
{ // race
  const { g, log, p } = show(4).started();
  const c = g.course;
  jumpTo(g, 1, 0, c.checkpoints[2].y, c.checkpoints[2].z);
  check(p(1).checkpoint === 2, 'checkpoints are reached');
  const cp = c.checkpoints[p(1).checkpoint];
  g.move(1, { x: 0, y: cp.y - 9.5, z: cp.z, yaw: 0, flags: 0, epoch: p(1).epoch });
  check(p(1).z === cp.z && p(1).y === cp.y && log.at(-1).type === 'place', 'falling returns you to the checkpoint');
  const old = p(1).epoch - 1;
  g.move(1, { x: 0, y: 0, z: 5, yaw: 0, flags: 1, epoch: old });
  check(p(1).z === cp.z, 'late reports from before the fall are ignored');
  g.move(2, { x: 0, y: 0, z: p(2).z + 60, yaw: 0, flags: 1, epoch: p(2).epoch });
  check(p(2).z < 10, 'impossible moves are refused');
  const endY = c.checkpoints.at(-1).y;
  for (const id of [3, 2, 4]) { jumpTo(g, id, 0, endY + 0.1, c.finish + 1); run(g, 0.2); }
  check(g.phase === 'results' && !p(1).in && p(3).in && p(2).in && p(4).in, 'the slowest is knocked out');
  run(g, S.resultSeconds + 0.1);
  check(g.rule().kind === 'tiles' && p(3).shield && !p(2).shield, 'the winner starts the next round with a shield');
}
{ // race runs out of time
  const { g, p } = show(4).started();
  put(p(2), 0, 0, 30); put(p(3), 0, 0, 20); put(p(4), 0, 0, 10); put(p(1), 0, 0, 1);
  run(g, 121);
  check(g.phase === 'results' && !p(1).in && p(2).place === 1, 'out of time: whoever got furthest goes through');
}
{ // weapons and shields
  const arm = (kind) => { const s = show(3).started(); run(s.g, S.weaponsLockedFor); s.g.course.solids.length = 0; s.g.boxes = []; put(s.p(1), 0, 0, 0); put(s.p(2), 0, 0, 10); put(s.p(3), 6, 0, 0); s.p(1).weapon = kind; s.p(1).ammo = S.weapons[kind].ammo; return s; };
  let s = arm('blaster');
  s.g.fire(1, 0, 0); run(s.g, 0.5);
  check(s.log.some((e) => e.type === 'hit' && e.to === 2 && e.vz > 0), 'a shot hits the player ahead');
  s.g.fire(1, 0, 0); run(s.g, 0.5);
  check(s.log.filter((e) => e.type === 'hit').length === 1, 'no second hit straight after the first');
  run(s.g, 1.2); s.g.fire(1, 0, 0); run(s.g, 0.5);
  check(s.log.filter((e) => e.type === 'hit').length === 2 && s.p(1).weapon === null, 'hits again later, then ammo is gone');
  s.g.fire(1, 0, 0);
  check(s.log.filter((e) => e.type === 'shot').length === 3, 'no shooting without ammo');

  s = arm('blaster'); s.p(2).shield = true; s.g.useShield(2);
  s.g.fire(1, 0, 0); run(s.g, 0.5);
  check(!s.log.some((e) => e.type === 'hit') && s.p(2).shieldLeft === 2, 'a shield stops a shot from behind');
  s.p(2).yaw = Math.PI; s.g.fire(1, 0, 0); run(s.g, 0.5);
  check(s.log.some((e) => e.type === 'hit'), 'a shield does not stop a shot from the front');
  s = arm('blaster'); s.p(2).shield = true; s.g.useShield(2);
  for (let i = 0; i < 3; i++) { s.g.fire(1, 0, 0); run(s.g, 0.5); }
  check(s.p(2).shieldUntil === 0 && !s.log.some((e) => e.type === 'hit'), 'a shield breaks after three hits');
  s = arm('blaster'); s.p(2).shield = true; s.g.useShield(2); run(s.g, S.shieldSeconds + 0.1); s.g.fire(1, 0, 0); run(s.g, 0.5);
  check(s.log.some((e) => e.type === 'hit'), 'a shield runs out');

  s = arm('goo'); s.g.fire(1, 0, 0.05); run(s.g, 1);
  check(s.log.some((e) => e.type === 'hit' && e.slow === 3) && s.p(2).slowUntil > s.g.time, 'goo slows');
  s = arm('bomb'); put(s.p(3), 2, 0, 11); s.g.fire(1, 0, 0); run(s.g, 2);
  check(s.log.filter((e) => e.type === 'hit').length === 2, 'a bomb pushes everyone near it');
  s = show(2).started(); s.p(1).weapon = 'blaster'; s.p(1).ammo = 3; s.g.fire(1, 0, 0);
  check(!s.log.some((e) => e.type === 'shot'), 'weapons are locked at the start of a round');
  const kinds = { first: 0, last: 0 };
  s = show(3).started(); put(s.p(1), 0, 0, 9); put(s.p(2), 0, 0, 0); put(s.p(3), 0, 0, 5);
  for (let i = 0; i < 600; i++) for (const [k, id] of [['first', 1], ['last', 2]]) { const q = s.p(id); q.weapon = null; q.shield = false; s.g.giveItem(q, false, false); if (q.weapon) kinds[k]++; }
  check(kinds.last > kinds.first * 1.5, 'the back gets more weapons, the front more shields');
  const b = s.g.boxes[0]; jumpTo(s.g, 3, b.x, b.y - 1, b.z);
  check((s.p(3).weapon || s.p(3).shield) && b.backAt > s.g.time, 'item boxes give an item and disappear for a while');
}
{ // tiles, beam
  const { g, log, p } = show(3, only('tiles')).started();
  for (let i = 1; i <= 3; i++) jumpTo(g, i, p(i).x, 0, p(i).z);
  run(g, 1.5);
  check(log.some((e) => e.type === 'tile') && g.tiles.size >= 3, 'tiles fall after being stepped on');
  jumpTo(g, 2, 0, -40, 0);
  check(g.phase === 'results' && !p(2).in && p(1).in && p(3).in, 'falling off knocks you out');
  const two = show(2, [...only('beam'), ...only('climb')]).started();
  jumpTo(two.g, 1, 0, -20, 0);
  check(two.g.phase === 'results' && two.p(1).in && two.p(2).place === 1, 'with two players nobody is knocked out early');
}
{ // crown
  const { g, p } = show(2, only('climb')).started(), c = g.course.crown;
  g.move(1, { x: c.x, y: c.y - 0.8, z: c.z, yaw: 0, flags: 0, epoch: p(1).epoch });
  check(g.phase === 'play', 'cannot jump straight to the crown');
  jumpTo(g, 2, c.x, c.y - 0.8, c.z);
  check(g.phase === 'over' && g.winner === 2, 'the crown wins the show');
  const late = show(2, only('climb')).started();
  put(late.p(1), 0, 8, 40); run(late.g, 151);
  check(late.g.winner === 1, 'out of time: the highest player wins');
}
{ // leaving
  const { g } = show(3).started();
  g.drop(1); check(g.phase === 'play', 'the show goes on when someone leaves');
  g.drop(2); check(g.phase === 'over' && g.winner === 3, 'the last one left wins');
}
{ // every course can really be finished: a bot plays them with the real physics
  const gaps = [], times = { race: [], climb: [] }, bad = [];
  for (const kind of ['race', 'climb']) for (let seed = 1; seed <= 60; seed++) {
    const c = Shared.makeCourse(kind, seed * 7919), bot = createBot();
    c.path.forEach((i, k) => { if (k) { const a = c.solids[c.path[k - 1]], b = c.solids[i]; gaps.push([b.z - b.d / 2 - a.z - a.d / 2, b.y - a.y]); } });
    bot.place(Shared.spawnPoint(c, 2, 5));
    let cp = 0, t = 0, falls = 0, done = false;
    for (; t < 240 && !done; t += 0.05) {
      bot.advance(c, t, 0.05);
      while (cp + 1 < c.checkpoints.length && bot.b.z >= c.checkpoints[cp + 1].z && bot.b.y >= c.checkpoints[cp + 1].y - 0.5) cp++;
      if (bot.b.y < c.checkpoints[cp].y - 9) { bot.place({ ...c.checkpoints[cp] }); falls++; }
      done = kind === 'race' ? bot.b.z >= c.finish : Math.hypot(bot.b.x - c.crown.x, bot.b.y + 0.8 - c.crown.y, bot.b.z - c.crown.z) < 1.5;
    }
    if (done) times[kind].push(t); else bad.push(`${kind} ${seed} stuck z=${bot.b.z.toFixed(1)} of ${c.length} after ${falls} falls, ${c.sections}`);
  }
  check(gaps.every(([gap, up]) => gap <= 3 && up <= 1.25), 'every gap can be jumped');
  check(!bad.length, 'a bot finishes all 120 generated courses' + (bad.length ? '\n' + bad.slice(0, 8).join('\n') : ''));
  for (const k in times) { times[k].sort((a, b) => a - b); console.log(`      ${k}: ${times[k][0]?.toFixed(0)} to ${times[k].at(-1)?.toFixed(0)} s, middle ${times[k][times[k].length >> 1]?.toFixed(0)} s`); }
}
{ // survival rounds with bots
  for (const kind of ['beam', 'tiles']) {
    const c = Shared.makeCourse(kind, 5), { g, p } = show(2, only(kind)).started(), bot = createBot();
    bot.place(p(1)); let t = 0;
    p(2).z = 500; // out of the way
    while (g.phase === 'play' && t < 130) { bot.advance(g.course, g.clock(), 0.05, (i) => g.tiles.get(i) <= g.time); p(1).budget = 99; g.move(1, { ...bot.b, flags: bot.b.grounded ? 1 : 0, epoch: p(1).epoch }); g.step(0.05); t = g.clock(); }
    console.log(`      ${kind}: a bot alone lasts ${t.toFixed(0)} s, bumped ${bot.b.bumped}`);
    check(t > 12, `${kind} can be survived for a while`);
  }
}
{ // physics
  const c = { solids: [{ x: 0, y: -0.5, z: 0, w: 40, h: 1, d: 40 }], cyls: [], spinners: [], hammers: [] }, b = Physics.createBody();
  Physics.place(b, { x: 0, y: 0, z: -10 });
  let top = 0;
  for (let i = 0; i < 360; i++) { Physics.step(b, { x: 0, z: 1, jump: i === 120 }, c, 0, () => false, []); top = Math.max(top, b.y); }
  check(b.grounded && top > 1.6 && top < 2.1 && b.z > 10, `runs and jumps (${top.toFixed(2)} high)`);
}
console.log(failed ? `\n${failed} FAILED` : '\nall good');
process.exit(failed ? 1 : 0);
