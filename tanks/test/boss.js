'use strict';
// node tanks/test/boss.js: many simulated boss fights, run as fast as the computer allows
// node tanks/test/boss.js 4: only fights with 4 players (2, 4 or 20)
const { createGame } = require('../game');
const { shoot } = require('../boss');
const { S } = require('../public/shared');
let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log(ok ? 'ok   ' : 'FAIL ', what); };
// People who aim about as well as an average player and gather round the boss.
function fight(players, defence, minutes) {
  const g = createGame({ seconds: minutes * 60 }), team = [];
  for (let i = 0; i < players; i++) team.push(g.join('P' + i, '#fff', 'k' + i));
  g.time = g.bossAt - 5;
  for (let i = 0; i < 90; i++) g.step(0.05);
  team.forEach((t) => { t.defence = defence; });
  while (!g.over) {
    g.step(0.05);
    for (const t of team) {
      if (t.hp <= 0 || !g.boss) continue;
      if (t.hp < 40) g.heal(t.id);
      if (g.time >= t.reloadAt && Math.random() < 0.05) shoot(g, t, g.boss, t.weapons[Math.floor(Math.random() * t.weapons.length)], 0.12, Math.random);
    }
  }
  return { won: g.over === 'beaten' ? 1 : 0, seconds: g.time - g.bossAt, out: team.filter((t) => t.out).length / players };
}
for (const [n, tries] of [[2, 40], [4, 24], [20, 12]].filter(([n]) => !process.argv[2] || n === +process.argv[2])) {
  const won = [];
  for (const d of [0, 60, 150]) {
    const r = Array.from({ length: tries }, () => fight(n, d, 10)), avg = (k) => r.reduce((x, y) => x + y[k], 0) / tries;
    won.push(avg('won'));
    console.log(`      ${n} players with ${d} defence: win ${Math.round(avg('won') * 100)}%, ${avg('seconds').toFixed(0)} s, ${Math.round(avg('out') * 100)}% knocked out`);
  }
  check(won[2] >= 0.5, `${n} players who earned full defence have a good chance`);
  check(won[0] < 0.4 && won[0] < won[2] - 0.2, 'and without defence it goes badly');
}
console.log(failed ? `\n${failed} FAILED` : '\nall good');
process.exit(failed ? 1 : 0);
