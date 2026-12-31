'use strict';
// node flank/test/balance.js [mode] [players] [matches] [seconds]: scripted players fight whole matches
const { playMatch } = require('./bot'), { MAPS, S } = require('../public/shared');
const build = process.argv[2] === 'build', mode = build ? 'teams' : process.argv[2] || 'teams', players = +process.argv[3] || 6, matches = +process.argv[4] || 24, seconds = +process.argv[5] || 300;
const wins = Array(8).fill(0), how = { stores: 0, time: 0 }, ults = {}, ev = {}, byMap = {}; let long = 0, left = 0, kills = 0, blown = 0;
for (let i = 0; i < matches; i++) {
  const { g, events, log } = playMatch({ build, mode, players, map: i % MAPS.length, seconds });
  if (g.over) wins[g.over.side]++;
  const most = Math.max(...g.sides.map((s) => s.stores)); how[most >= g.goal ? 'stores' : 'time']++; long += g.time; blown += log.length;
  (byMap[MAPS[i % MAPS.length].name] ||= []).push(Math.round(g.time));
  const all = [...g.world.base].filter((k) => k === 1 || k === 2).length, now = [...g.world.mask].filter((m) => m === 15).length; left += now / all; kills += g.sides.reduce((s, x) => s + x.kills, 0);
  for (const l of log) if (l.ult) { const u = ults[l.ult] ||= { n: 0 }; u.n++; }
  for (const [k, n] of Object.entries(events)) ev[k] = (ev[k] || 0) + n;
}
const per = (n) => (n / matches).toFixed(1);
console.log(`${build ? 'build' : mode}, ${players} players, ${matches} matches of up to ${seconds} s: wins ${wins.slice(0, mode === 'teams' ? 2 : players).join(' ')}; ended by stores ${how.stores}, by time ${how.time}; average ${Math.round(long / matches)} s; stores blown up ${per(blown)}, tanks beaten ${per(kills)}, repairs ${per(ev.fixed || 0)}; walls standing at the end ${Math.round(left / matches * 100)}%; ultimates ${Object.entries(ults).map(([k, u]) => `${k} ${u.n}`).join(', ')}`);
console.log('  lengths', JSON.stringify(byMap));
