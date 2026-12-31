'use strict';
// Ten players over real connections: does everyone see the same battle? Run: node siege/test/online.js
const assert = require('assert'), http = require('http'), { WebSocketServer, WebSocket } = require('ws');
const rules = require('../game'), create = rules.createGame; let g = null; rules.createGame = (o) => (g = create(o)); // so the test can set scenes up
const Sh = require('../public/shared'), { S, PLACES } = Sh, room = require('../server')(() => ['http://test']), { createBot } = require('./bot');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let done = 0; const ok = (what, name) => { assert(what, name); done++; console.log(`ok  ${name}`); };
function player(port, name) {
  const p = { name, log: [], last: null, room: null, me: null, world: null, place: null, bytes: 0, closed: 0 };
  p.open = () => { const ws = p.ws = new WebSocket(`ws://localhost:${port}`); ws.on('open', () => p.send({ type: 'join', name, token: `token-${name}` })); ws.on('close', (code) => { p.closed = code; }); ws.on('error', () => {});
    ws.on('message', (d) => { p.bytes += d.length; const m = JSON.parse(d); if (m.type === 's') p.last = m; else { if (m.type in p) p[m.type] = m; p.log.push(m); } }); };
  p.send = (m) => p.ws.send(JSON.stringify(m)); p.saw = (t, f = () => true) => p.log.some((m) => m.type === t && f(m)); p.open(); return p;
}
(async () => {
  const server = http.createServer(), wss = new WebSocketServer({ server }); wss.on('connection', room.connect); await new Promise((r) => server.listen(0, r)); const { port } = server.address();
  const all = []; for (let i = 0; i < S.maxPlayers; i++) { all.push(player(port, `P${i + 1}`)); await sleep(20); } await sleep(150);
  ok(all.every((p) => p.room && p.room.people.length === 10), 'ten players share a room');
  ok([0, 1].every((t) => all[0].room.people.filter((q) => q.team === t).length === 5), 'five on each side');
  const extra = player(port, 'Late'); await sleep(150); ok(extra.closed === 4001, 'an eleventh is turned away');
  all[3].send({ type: 'start' }); await sleep(100); ok(!g, 'only the host can start'); all[0].send({ type: 'start' }); await sleep(100);
  all.forEach((p, i) => p.send({ type: 'choose', kind: ['archer', 'knight', 'wizard'][i % 3] })); await sleep((S.countdown + 0.6) * 1000);
  ok(all.every((p) => p.world && p.me && p.me.alive && p.last && p.last.p.length === 10), 'everyone is on the field and sees all ten');
  const hero = (p) => g.heroes.get(p.room.you), kinds = (k, side) => all.find((p) => hero(p).kind === k && (!side || g.sideOf(hero(p)) === side)), everyone = (t, f) => all.every((p) => p.saw(t, f));
  const put = (p, x, z, y = Sh.height(x, z)) => { const h = hero(p); Object.assign(h, { alive: true, hp: S.classes[h.kind].health, x, y, z, peak: y, groundY: y, attackAt: 0, safeUntil: 0 }); g.putBack(h); };
  const a = kinds('archer'); put(a, 5, 40); await sleep(80); a.send({ type: 'm', epoch: a.place.epoch, x: 5.2, y: Sh.height(5.2, 39.9), z: 39.9, yaw: 3, pitch: 0, flags: 1 }); await sleep(180);
  ok(all.every((p) => p.last.p.some((r) => r[0] === a.room.you && Math.abs(r[1] - 5.2) < 0.06)), 'everyone sees a player move');
  a.send({ type: 'm', epoch: a.place.epoch, x: 40, y: 0, z: -20, yaw: 0, pitch: 0, flags: 1 }); await sleep(120); ok(Math.abs(hero(a).x - 5.2) < 0.1, 'a teleport is refused');
  a.send({ type: 'attack', yaw: Math.PI, pitch: 0.1, power: 1 }); await sleep(150); ok(everyone('shot', (m) => m.by === a.room.you), 'everyone sees a shot');
  const need = [['barrage', kinds('archer'), 'barrage'], ['ogre', kinds('knight', 'att'), 'ogre'], ['horn', kinds('knight', 'def'), 'horn'], ['dragon', kinds('wizard'), 'dragon']];
  for (const [power, p, event] of need) { if (!p) throw Error(`nobody can use the ${power}`); put(p, 6, g.sideOf(hero(p)) === 'att' ? 45 : -15); hero(p).ready[power] = true; p.send({ type: 'power', x: 0, z: 20, yaw: 1 }); await sleep(180); ok(everyone(event), `everyone sees the ${power}`); }
  g.machines.damage('weakL', 9999, null, 'ram'); g.machines.damage('gate', 9999, null, 'ram'); await sleep(250); ok(everyone('down', (m) => m.id === 'weakL') && everyone('down', (m) => m.id === 'gate'), 'everyone sees the wall and gate break');
  const b = all[4], id = b.room.you, score = hero(b).score = 321; b.ws.close(); await sleep(300); b.world = null; b.log.length = 0; b.open(); await sleep(300);
  ok(b.room.you === id && b.world && hero(b).score >= score && JSON.stringify(b.world.m).includes('weakL') && g.world.down.has('weakL'), 'a refresh puts you back, with the broken walls');
  // Twenty seconds of ten scripted heroes fighting over the live connections.
  const bots = [...g.heroes.values()].map((h) => createBot(g, h)), was = all.map((p) => p.bytes), step = g.step; let worst = 0, busy = 0, n = 0; g.step = (dt) => { const t = performance.now(); step(dt); for (const q of bots) q.step(dt); const d = performance.now() - t; worst = Math.max(worst, d); busy += d; n++; };
  await sleep(20000); const rate = Math.max(...all.map((p, i) => (p.bytes - was[i]) / 20480)); console.log(`    ${rate.toFixed(0)} KB/s to each player; a step takes ${(busy / n).toFixed(2)} ms, ${worst.toFixed(1)} at worst`); ok(rate < 120 && busy / n < 15, 'light enough for ten players'); g.step = step;
  for (const p of all) p.log.length = 0; g.endRound(false); await sleep(200); ok(everyone('round'), 'everyone hears the round end'); await sleep(S.between * 1000 + 300);
  ok(all.every((p) => p.world.round === 2 && p.world.attackers === 1 && !g.world.down.has('gate')), 'the teams swap, and the castle is whole again');
  await sleep(S.countdown * 1000 + 200); g.endRound(true); await sleep(200); ok(all.every((p) => p.room.phase === 'over' && p.room.results && p.room.results.winner === 1), 'everyone gets the same result');
  all[0].send({ type: 'start' }); await sleep(200); ok(all.every((p) => p.room.phase === 'playing' && p.world.round === 1), 'a new match can start'); void PLACES;
  console.log(`${done} checks passed`); process.exit(0);
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
