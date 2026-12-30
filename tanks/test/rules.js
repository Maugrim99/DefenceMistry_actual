'use strict';
// node tanks/test/rules.js
const fs = require('fs'), os = require('os'), path = require('path');
const { createGame } = require('../game');
const { createScores, keyFor } = require('../scores');
const { S, WEAPONS, KINDS, N, inside } = require('../public/shared');
let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log(ok ? 'ok   ' : 'FAIL ', what); };
const run = (g, s) => { for (let t = 0; t < s; t += 0.05) g.step(0.05); };
// a flat, windless world with tanks at the given places, landed and no longer spawn-protected
function world(...places) {
  const log = [], g = createGame({ seconds: 1e9, emit: (type, data, where) => log.push({ type, ...data, to: where.to }) });
  g.land.fill(300); g.original.fill(300);
  const t = places.map((x, i) => { const p = g.join('P' + i, '#fff', 'key' + i); return settle(g, p, x); });
  g.step(0.01); g.wind = 0;
  return { g, t, log };
}
function settle(g, p, x) { Object.assign(p, { x, y: g.ground(x), chute: false, safeUntil: 0 }); return p; }
const bomb = (g, by, x, y = 300, kind = 'shell') => { g.launch(by, kind, x, y + 1, 0, -50, { born: -9 }); g.step(0.05); };

{ // ground
  const { g } = world();
  g.crater(500, 300, 40);
  check(g.ground(500) < 270 && g.ground(600) === 300, 'a blast digs a crater');
  g.launch(-1, 'dirt', 1000, 301, 0, -50); g.step(0.05);
  check(g.ground(1000) > 340, 'dirt builds a hill');
  g.crater(2, 300, 40); g.crater(S.world - 2, 300, 40);
  check(g.ground(0) < 300 && g.ground(S.world) < 300, 'craters at the edges of the screen');
  let steep = 0; for (let i = 0; i < N; i++) steep = Math.max(steep, i + 1 < N ? Math.abs(g.land[i] - g.land[i + 1]) : 0);
  check(steep < 30, 'loose dirt slides instead of standing as a wall');
  for (let i = 0; i < 100; i++) g.repair();
  check(Math.abs(g.ground(500) - 300) < 1, 'the ground repairs itself');
}
{ // moves
  const { g, t: [a] } = world(500);
  g.crater(500, 300, 90); run(g, 2); const low = a.y;
  check(low < 230, 'a crater under a tank takes it down');
  check(g.move(a.id, 1) && a.moves === 4, 'a move'); check(!g.move(a.id, 1) && a.moves === 4, 'one at a time');
  run(g, 1.5); check(Math.abs(a.x - 500 - S.moveLength) < 1 && a.y > low + 40, 'goes its full length and climbs out of the crater');
  a.x = 500; a.y = g.ground(500); for (let i = 0; i < 70; i++) { g.repair(); run(g, 0.1); }
  check(a.y > 290 && a.hp === 100 && !g.buried(a), 'the ground lifts a tank out of a crater without burying it');
  a.x = 800; for (let i = 0; i < 4; i++) { g.move(a.id, i % 2 ? 1 : -1); run(g, 1.2); }
  check(a.moves === 0 && !g.move(a.id, 1), 'five moves and no more');
  g.hurt(a, 999, null); run(g, S.respawnSeconds + 0.2); check(a.moves === 5, 'respawning brings them back');
  settle(g, a, inside(0)); check(!g.move(a.id, -1) && a.moves === 5, 'no move is wasted against the edge'); settle(g, a, 60); g.move(a.id, -1); run(g, 1.2); check(a.x === 20, 'tanks stay on the screen');
  settle(g, a, 1500); g.wind = 0; a.weapons[0] = 'shell'; g.fire(a.id, 'shell', 45, 90); run(g, 6); check(!g.shots.size, 'shots that leave the screen are gone');
  const { g: h, t: [b] } = world(400);
  h.land.fill(60); h.original.fill(60); b.y = 420; run(h, 3);
  check(b.hp < 100 && b.hp >= 75, 'a long fall hurts a little');
}
{ // damage
  const { g, t: [a, b] } = world(500, 900);
  bomb(g, a.id, 900); const direct = 100 - b.hp; b.hp = 100; settle(g, b, 900); g.land.fill(300); b.y = 300;
  bomb(g, a.id, 940); const near = 100 - b.hp;
  check(direct > near && near > 5, `closer blasts hurt more (${direct.toFixed(0)} against ${near.toFixed(0)})`);
  b.hp = 100; bomb(g, a.id, 1100);
  check(b.hp === 100, 'a far miss does nothing');
  b.safeUntil = g.time + 4; b.x = 900; bomb(g, a.id, 900);
  check(b.hp === 100, 'new arrivals are protected');
  const before = a.score; bomb(g, a.id, 500);
  check(a.hp < 100 && a.score === before, 'your own shots hurt you and score nothing');
}
{ // firing and the arsenal
  const { g, t: [a, b] } = world(600, 1000);
  check(a.weapons.length === 10 && new Set(a.weapons).size === 10 && a.weapons.every((k) => KINDS.includes(k)), 'everyone gets ten different weapons');
  const [one, two] = a.weapons, other = KINDS.find((k) => !a.weapons.includes(k));
  check(g.fire(a.id, one, 45, 50), 'fires'); run(g, S.reload - 0.2); check(!g.fire(a.id, two, 45, 50), 'no shot within 2.5 seconds, whatever the weapon');
  run(g, 0.3); check(g.fire(a.id, one, 45, 50), 'and then again');
  a.reloadAt = 0; check(!g.fire(a.id, other, 45, 50) && !g.fire(a.id, 'boss', 45, 50) && !g.fire(a.id, '__proto__', 1, 1), 'only your own weapons');
  let shots = 0; for (let i = 0; i < 30; i++) { a.reloadAt = 0; a.hp = 100; settle(g, a, a.x); if (g.fire(a.id, one, 60, 80)) shots++; } check(shots === 30, 'without ever running out');
  const mine = a.weapons.join(); g.hurt(a, 999, b.id); run(g, S.respawnSeconds + 0.2); check(a.weapons.join() === mine, 'respawning keeps your weapons');
  g.remove(a); check(g.join('P0', '#fff', 'key0').weapons.join() === mine, 'and so does leaving and coming back');
  const many = createGame({}); const used = new Set(); for (let i = 0; i < 20; i++) many.join('p' + i, '#fff', 'k' + i).weapons.forEach((k) => used.add(k)); check(used.size > 30, 'players get different sets');
}
{ // what the special ones do
  const drop = (kind, x = 1000) => { const w = world(600, 1000); w.g.launch(w.t[0].id, kind, x, 340, 0, -50, { born: -9 }); run(w.g, 0.4); return { g: w.g, a: w.t[0], b: w.t[1] }; };
  let w = drop('dirt'); check(w.g.buried(w.b), 'a dirt ball buries its target'); run(w.g, 4); check(!w.g.buried(w.b), 'which then digs itself out');
  w = drop('glue'); const x = w.b.x; check(!w.g.move(w.b.id, 1), 'glue holds a tank still'); run(w.g, 7); w.g.move(w.b.id, 1); run(w.g, 1); check(w.b.x > x + 20, 'but not for ever');
  w = drop('hammer', 980); run(w.g, 1.5); check(w.b.x > 1040, 'an air hammer shoves');
  w = world(600, 1000); w.t[0].hp = 40; w.g.launch(w.t[0].id, 'leech', 1000, 340, 0, -50, { born: -9 }); run(w.g, 0.4); check(w.t[0].hp > 50, 'a leech gives health back');
  w = drop('quake'); check(w.g.ground(1050) < 280, 'an earthquake sinks the ground');
  w = world(600, 1000); w.g.launch(w.t[0].id, 'mines', 1300, 320, 0, -50); run(w.g, 3); check(w.g.shots.size === 4, 'mines lie in wait'); w.t[1].x = [...w.g.shots.values()][1].x; w.t[1].y = w.g.ground(w.t[1].x); run(w.g, 0.2); check(w.t[1].hp < 100, 'and go off under a tank');
}
{ // defence points
  const { g, t: [a, b, c] } = world(500, 900, 1300), D = S.defence;
  g.hurt(b, 40, a.id);
  check(a.defence === 20, 'hitting a real player earns 1 defence point per 2 damage');
  g.hurt(b, 60, a.id);
  check(a.defence === D.perVictim, 'the same opponent gives at most 60');
  run(g, S.respawnSeconds + 1); settle(g, b, 900); g.hurt(b, 50, a.id);
  check(a.defence === D.perVictim, 'and not again straight after respawning');
  a.defence = 145; g.hurt(c, 80, a.id);
  check(a.defence === D.most, 'never more than 150');
  a.defence = 50; g.hurt(a, 30, c.id);
  check(a.hp === 70 && a.defence === 50, 'they do not stop other players');
  a.defence = 80; g.hurt(a, 500, c.id); run(g, S.respawnSeconds + 0.2);
  check(a.hp === 100 && a.defence === 80, 'they survive being destroyed');
}
{ // heals
  const { g, t: [a, b] } = world(500, 900);
  check(!g.heal(a.id) && a.hearts === 3, 'no heal is wasted at full health');
  g.hurt(a, 63, b.id); check(g.heal(a.id) && a.hp === 100 && a.hearts === 2, 'a heal fills health to the maximum');
  g.hurt(a, 10, b.id); check(!g.heal(a.id), 'there is a wait between heals');
  for (let i = 0; i < 2; i++) { run(g, S.healWait + 0.1); a.hp = 20; g.heal(a.id); }
  run(g, S.healWait + 0.1); a.hp = 20;
  check(a.hearts === 0 && !g.heal(a.id) && a.hp === 20, 'three heals and no more');
  g.hurt(a, 50, b.id); check(!g.heal(a.id), 'a destroyed tank cannot heal');
  run(g, S.respawnSeconds + 0.1); check(a.hearts === 3 && a.hp === 100, 'respawning brings all three back');
}
{ // the boss
  const { g, t: [a, b, c], log } = world(500, 900, 1300);
  g.summonBoss(); const boss = g.boss; boss.brain.fireAt = 1e9;
  check(boss.y > g.ground(boss.x) + 800 && !boss.chute, 'the boss drops from the sky');
  run(g, 4); check(Math.abs(boss.y - g.ground(boss.x)) < 2 && log.some((e) => e.kind === 'thud'), 'and lands with a crash');
  check(boss.max === S.boss.health + 3 * S.boss.healthPerPlayer, 'its health grows with the number of players');
  for (const t of [a, b, c]) t.safeUntil = 0;
  g.hurt(boss, 44, boss.id); check(boss.hp === boss.max, 'the boss is not hurt by its own shots');
  a.defence = 50; g.hurt(a, 44, boss.id);
  check(a.hp === 100 && a.defence === 6 && !a.out, 'defence absorbs a boss hit');
  g.hurt(a, 44, boss.id);
  check(a.hp === 100 && a.defence === 0 && !a.out && log.at(-1).broke, 'also the hit that uses it up');
  g.hurt(a, 1, boss.id);
  check(a.hp === 0 && a.out, 'with no defence left, a single boss hit destroys you');
  run(g, S.respawnSeconds + 2); check(a.hp === 0 && !g.fire(a.id, 'shell', 45, 50) && !g.heal(a.id), 'and you are out for the rest of the match');
  b.hp = 100; g.hurt(b, 30, c.id); check(b.hp === 70 && !b.out, 'hits from players still use health');
  b.pushedBy = boss.id; g.hurt(b, 10, boss.id, false); check(b.hp === 60 && !b.out, 'a fall is not a boss hit');
  g.hurt(b, 500, c.id); run(g, S.respawnSeconds + 0.2); check(b.hp === 100, 'and being destroyed by a player means respawning');
  const before = [a, b, c].map((t) => t.score); g.hurt(boss, boss.max * 0.75, a.id); g.hurt(boss, boss.max, b.id);
  check(a.score - before[0] === 225 && b.score - before[1] === 75, 'the boss reward is shared by damage done, also by those knocked out');
  check(g.over === 'beaten' && g.results.length === 3 && log.at(-1).type === 'over', 'beating the boss ends the match');
}
{ // the course of a match
  const mk = (seconds) => { const g = createGame({ seconds }); const t = [g.join('A', '#fff', 'a'), g.join('B', '#fff', 'b')]; return { g, t }; };
  for (const m of S.minutes) {
    const { g } = mk(m * 60); g.time = m * 60 * 0.6 - 1; g.step(0.05); const early = !!g.boss; run(g, 1.1);
    check(!early && g.boss && [...g.tanks.values()].filter((t) => t.kind !== 'player').length === 1, `${m} minutes: one boss, at ${m * 0.6}:00`);
  }
  let { g, t } = mk(600); g.time = 599; g.summonBoss(); g.boss.brain.fireAt = 1e9; run(g, 1.1);
  check(g.over === 'time', 'time runs out: the match ends');
  ({ g, t } = mk(600)); g.summonBoss(); t.forEach((x) => { x.safeUntil = 0; g.hurt(x, 5, g.boss.id); });
  check(g.over === 'out', 'everyone knocked out: the match ends');
  ({ g, t } = mk(600)); check(t[0].x > 0 && t[1].x < S.world && Math.abs(t[0].x - t[1].x) > 200, 'players land spread over the screen');
}
{ // leaving
  const { g, t: [a, b] } = world(500, 900);
  g.leave(a.id); run(g, 3); check(g.tanks.has(a.id), 'a tank stays for a moment after its player leaves');
  run(g, 3); check(!g.tanks.has(a.id), 'and then goes');
}
{ // scores
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tanks-')), file = path.join(dir, 'data', 'scores.json');
  let s = createScores(file); s.points(keyFor('secret-a'), 'Ann', 120, 120); s.points(keyFor('secret-b'), 'Ann', 40, 40); s.kill(keyFor('secret-a'), 'Ann'); s.save();
  check(!fs.readFileSync(file, 'utf8').includes('secret'), 'private codes are not written down');
  s = createScores(file); const top = s.top();
  check(top.length === 2 && top[0].best === 120 && top[0].kills === 1 && top[1].best === 40, 'scores survive a restart, and the same name is not the same player');
  fs.writeFileSync(file, '{"players": [{'); const warn = console.warn; console.warn = () => {}; s = createScores(file); console.warn = warn;
  check(s.top().length === 0 && fs.readdirSync(path.dirname(file)).some((f) => f.includes('damaged')), 'a damaged file is set aside');
  fs.rmSync(dir, { recursive: true });
}
console.log(failed ? `\n${failed} FAILED` : '\nall good');
process.exit(failed ? 1 : 0);
