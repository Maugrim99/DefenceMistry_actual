'use strict';
// Bot-only matches on every map, from above, in first person and in first person without the crew clues: how often
// the crew wins. node sus-test/balance.js [matches]
// Each map and view runs in a process of its own, a few at a time, leaving some of the computer free.
const os = require('os');
const { fork } = require('child_process');
const load = require('./load');
const N = +process.argv[2] || 200;

if (process.argv[3]) {
  const [map, view] = process.argv[3].split(',');
  const { Game } = load();
  let crew = 0, time = 0, kills = 0, eaten = 0, done = 0;
  for (let i = 0; i < N; i++) {
    Game.start({ ...load.SETTINGS, map, view: view === 'top' ? 'top' : 'first', clues: view !== 'noclues' }, []);
    let winner = null;
    for (let k = 0; k < 40000 && !winner; k++) {
      Game.update(0.05);
      for (const e of Game.drain()) { if (e.e === 'end') winner = e.winner; if (e.e === 'kill') { kills++; if (e.how === 'specimen') eaten++; } }
    }
    if (!winner) continue;
    done++; time += Game.time; if (winner === 'crew') crew++;
  }
  console.log(`${map.padEnd(6)} ${view.padEnd(6)} crew wins ${(100 * crew / done).toFixed(0)}%  kills ${(kills / done).toFixed(1)} (${(eaten / done).toFixed(2)} by the specimen)  minutes ${(time / done / 60).toFixed(1)}  (${done} matches)`);
} else {
  const jobs = [];
  for (const map of ['ship', 'frost', 'magma']) for (const view of ['top', 'first', 'noclues']) jobs.push(`${map},${view}`);
  const next = () => { const job = jobs.shift(); if (job) fork(__filename, [String(N), job]).on('exit', next); };
  for (let i = 0; i < Math.max(1, Math.min(6, os.cpus().length - 2)); i++) next();
}
