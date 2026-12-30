'use strict';
// node prehunted/test/balance.js [players] [matches] [seconds]: scripted players fight whole matches; how does each creature do?
const { playMatch } = require('./bot');
const { KINDS } = require('../public/shared');
const players = +process.argv[2] || 10, matches = +process.argv[3] || ({ 4: 30, 10: 12, 20: 6 }[players] || 6), seconds = +process.argv[4] || 300;
const sum = Object.fromEntries(KINDS.map((k) => [k, { lives: 0, points: 0, seconds: 0 }])), by = {}, how = {};
let putBack = 0, stuck = 0, ended = 0, best = 0;
for (let i = 0; i < matches; i++) {
  const { g, stats } = playMatch({ players, seconds });
  for (const p of g.players.values()) { if (p.alive) p.history.push({ kind: p.kind, points: p.score - p.scoreAt, seconds: g.time - p.livesAt }); for (const h of p.history) { const s = sum[h.kind]; s.lives++; s.points += h.points; s.seconds += h.seconds; } best = Math.max(best, p.best); }
  for (const [k, n] of Object.entries(stats.by)) by[k] = (by[k] || 0) + n;
  for (const [k, n] of Object.entries(stats.how)) how[k] = (how[k] || 0) + n;
  putBack += stats.putBack; stuck += stats.stuck; ended += g.time;
}
const all = Object.values(sum), average = all.reduce((s, x) => s + x.points, 0) / all.reduce((s, x) => s + x.lives, 0);
let ok = true;
const check = (good, what) => { if (!good) ok = false; console.log(good ? 'ok   ' : 'FAIL ', what); };
for (const k of KINDS) {
  const s = sum[k], share = s.points / s.lives / average, kills = KINDS.map((q) => by[`${k}>${q}`] || 0), deaths = KINDS.map((q) => by[`${q}>${k}`] || 0);
  console.log(`      ${k}: ${s.lives} lives of ${(s.seconds / s.lives).toFixed(0)} s, ${Math.round(share * 100)}% of the average points; kills/deaths ${KINDS.map((q, i) => `${q} ${kills[i]}/${deaths[i]}`).join(', ')}`);
  check(share > 0.65 && share < 1.4, `${k} is neither far too strong nor too weak`);
}
console.log(`      other deaths: ${Object.entries(by).filter(([k]) => !KINDS.includes(k.split('>')[0])).map((x) => x.join(' ')).join(', ')}; matches ended after ${Math.round(ended / matches)} s; largest stage ${best}`);
check(best === 3, 'someone grows all the way');
check(putBack <= matches, `the server hardly ever refuses a normal move (${putBack} times)`);
console.log(ok ? '\nall good' : '\nFAILED');
process.exitCode = ok ? 0 : 1;
if (process.env.JSON_OUT) console.log(JSON.stringify({ players, matches, seconds, sum, by, how, putBack, stuck, ended, best }));
