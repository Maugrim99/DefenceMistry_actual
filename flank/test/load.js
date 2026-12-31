'use strict';
// node flank/test/load.js [players] [seconds]: scripted players on a real server, measuring its effort
const http = require('http');
const { WebSocketServer, WebSocket } = require('ws');
const count = +process.argv[2] || 20, seconds = +process.argv[3] || 25, mode = process.argv[4] || 'teams';
const realInterval = global.setInterval, spent = [];
global.setInterval = (f, ms) => realInterval(() => { const t = process.hrtime.bigint(); f(); spent.push(Number(process.hrtime.bigint() - t) / 1e6); }, ms); // times the server's own loop
const game = require('../server')(() => []);
global.setInterval = realInterval;
const { joinAsBot } = require('./online');
const server = http.createServer(game.serve), wss = new WebSocketServer({ server });
wss.on('connection', game.connect);
server.listen(0, () => {
  const bots = Array.from({ length: count }, (_, i) => joinAsBot(WebSocket, `ws://localhost:${server.address().port}`, 'Load' + i));
  setTimeout(() => { bots[0].send({ type: 'choose', goal: 5, mode }); bots.forEach((b) => b.start()); }, 1200);
  setTimeout(() => { spent.length = 0; bots.forEach((b) => { b.bytes = b.updates = 0; }); }, 7000);
  setTimeout(() => {
    spent.sort((a, b) => a - b);
    const mean = spent.reduce((a, b) => a + b, 0) / spent.length, kb = bots.map((b) => b.bytes / 1024 / seconds), ran = Math.min(...bots.map((b) => b.updates)) / seconds;
    console.log(`${count} players: ${mean.toFixed(2)} ms per update on average, 99% under ${spent[Math.floor(spent.length * 0.99)].toFixed(1)} ms; ${ran.toFixed(1)} updates a second; ${(kb.reduce((a, b) => a + b, 0) / count).toFixed(1)} KB/s each, most ${Math.max(...kb).toFixed(1)}`);
    const walls = (b) => (mode === 'build' ? '' : b.world.mask.join('')), same = bots.filter((b) => walls(b) === walls(bots[0])).length, heard = bots.every((b) => b.seq - b.ack < 40);
    console.log(`the same walls everywhere: ${same} of ${count}; steps all heard: ${heard}; shells ${bots[0].seen.shell}, tanks beaten ${bots[0].seen.boom}, stores blown up ${bots[0].seen.blown || 0}`);
    const ok = same >= count - 1 && heard && ran >= 24 && mean < 5 && Math.max(...kb) < 20 && (mode === 'build' || bots[0].seen.boom > 5) && bots.every((b) => b.ws.readyState === 1);
    console.log(ok ? 'all good' : 'FAILED');
    process.exit(ok ? 0 : 1);
  }, 7000 + seconds * 1000);
});
