'use strict';
// How hard is it really? Bots play whole matches, several at once on separate processor cores.
// node balance.js [games=6] [skill=0.5] [levels=easy,normal,hard] [sizes=1,4,10] [map=market]
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads'), os = require('os');
const { random } = require('../public/shared');
function match({ map, level, n, seed, skill, limit = 1500 }) {
  const { createGame } = require('../game'), { createBots } = require('./bot'), rnd = random(seed), log = []; let worst = 0; const how = {}, g = createGame({ map, level, rnd, emit(type, d) { if (type === 'phase') { const k = `${d.phase}${d.stage}${d.phase === 'hold' ? `w${d.wave}` : ''}`; if (!log.length || log[log.length - 1][0] !== k) log.push([k, Math.round(g ? g.time : 0)]); } if (type === 'hurt') how[d.how] = (how[d.how] || 0) + d.n; } });
  const B = createBots(g, n, { skill, rnd }); while (g.phase !== 'over' && g.time < limit) { B.step(0.05); const a = performance.now(); g.step(0.05); worst = Math.max(worst, performance.now() - a); g.horde.kills.length = g.horde.news.length = g.blood.length = 0; }
  const r = g.results || { won: false, stage: g.stage, wave: g.director.wave, list: [] }; return { level, n, won: !!r.won, out: r.list.filter((p) => p.alive).length, stage: r.stage, wave: r.wave, phase: log.length ? log[log.length - 1][0] : '', time: Math.round(g.time), kills: r.list.reduce((a, p) => a + p.kills, 0), ranks: r.list.map((p) => p.rank), worst, log, how, stuck: g.phase !== 'over' };
}
module.exports = { match };
if (!isMainThread) { parentPort.on('message', (job) => { try { parentPort.postMessage(match(job)); } catch (e) { parentPort.postMessage({ error: e.stack, ...job }); } }); }
else if (require.main === module) {
  const [games = 6, skill = 0.5, levels = 'easy,normal,hard', sizes = '1,4,10', map = 'market'] = process.argv.slice(2), jobs = [], done = []; for (const level of levels.split(',')) for (const n of sizes.split(',')) for (let i = 0; i < games; i++) jobs.push({ map, level, n: +n, skill: +skill, seed: i * 101 + n * 7 + level.length });
  const workers = Math.min(jobs.length, Math.max(2, Math.floor(os.cpus().length * 0.6))); jobs.sort((a, b) => b.n - a.n); let left = workers;
  for (let i = 0; i < workers; i++) { const w = new Worker(__filename, { workerData }); const next = () => { const j = jobs.shift(); if (j) w.postMessage(j); else { w.terminate(); if (!--left) report(); } }; w.on('message', (r) => { done.push(r); next(); }); next(); }
  function report() {
    for (const e of done.filter((r) => r.error)) console.log(e.error);
    for (const level of levels.split(',')) for (const n of sizes.split(',')) { const l = done.filter((r) => r.level === level && r.n === +n && !r.error); if (!l.length) continue; const avg = (f) => l.reduce((a, r) => a + f(r), 0) / l.length; console.log(`${level.padEnd(7)}${n.padStart(3)} players  won ${String(Math.round(avg((r) => (r.won ? 100 : 0)))).padStart(3)}%  ${(avg((r) => r.time) / 60).toFixed(1)} min  ${avg((r) => r.kills).toFixed(0)} kills  ranks ${avg((r) => r.ranks.reduce((a, b) => a + b, 0) / (r.ranks.length || 1)).toFixed(1)}  slowest step ${Math.max(...l.map((r) => r.worst)).toFixed(0)} ms  ended at: ${l.map((r) => (r.won ? `won(${r.out})` : r.phase) + (r.stuck ? '!STUCK' : '')).join(' ')}`); if (process.env.HOW) { const t = {}; for (const r of l) for (const [k, v] of Object.entries(r.how)) t[k] = (t[k] || 0) + v / l.length; console.log('   damage', JSON.stringify(t, (k, v) => (typeof v === 'number' ? Math.round(v) : v)), l[0].log.map((e) => e.join('@')).join(' ')); } }
  }
}
