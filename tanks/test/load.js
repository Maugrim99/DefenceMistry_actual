'use strict';
// node tanks/test/load.js [players] [seconds]: many scripted players on a real server, measuring its effort
const http = require('http'), os = require('os'), path = require('path'), fs = require('fs');
const { WebSocketServer, WebSocket } = require('ws');
const scores = path.join(os.tmpdir(), `tanks-load-${process.pid}.json`);
process.env.TANKS_SCORES = scores;
const count = +process.argv[2] || 20, seconds = +process.argv[3] || 25;
const realInterval = global.setInterval, spent = [];
global.setInterval = (f, ms) => realInterval(() => { const t = process.hrtime.bigint(); f(); spent.push(Number(process.hrtime.bigint() - t) / 1e6); }, ms); // times the server's own loop
const tanks = require('../server')(() => []);
global.setInterval = realInterval;
const { KINDS } = require('../public/shared');
const server = http.createServer(tanks.serve), wss = new WebSocketServer({ server });
wss.on('connection', tanks.connect);
server.listen(0, () => {
  const url = `ws://localhost:${server.address().port}`, bytes = Array(count).fill(0);
  const all = bytes.map((_, i) => {
    const ws = new WebSocket(url);
    let mine = [];
    ws.on('open', () => ws.send(JSON.stringify({ type: 'join', name: 'Load' + i, code: 'code-for-the-load-test-' + i })));
    ws.on('message', (d) => { if (started) bytes[i] += d.length; const m = JSON.parse(d); if (m.type === 'me') mine = m.weapons; if (m.type === 'room' && m.hostId === m.you) host = ws; if (m.type === 's') updates++; });
    realInterval(() => { if (ws.readyState !== 1) return; ws.send(JSON.stringify({ type: 'fire', kind: mine[Math.floor(Math.random() * mine.length)] || KINDS[0], angle: 30 + Math.random() * 120, power: 30 + Math.random() * 60 })); ws.send(JSON.stringify({ type: 'move', dir: Math.random() < 0.5 ? 1 : -1 })); ws.send(JSON.stringify({ type: 'heal' })); }, 800 + i * 7);
    return ws;
  });
  let started = false, host = null, updates = 0;
  setTimeout(() => host.send(JSON.stringify({ type: 'start' })), 1500);
  setTimeout(() => { started = true; spent.length = 0; updates = 0; }, 3000);
  setTimeout(() => {
    spent.sort((a, b) => a - b);
    const mean = spent.reduce((a, b) => a + b, 0) / spent.length, kb = bytes.map((b) => b / 1024 / seconds);
    console.log(`${count} players: ${mean.toFixed(2)} ms per update on average, 99% under ${spent[Math.floor(spent.length * 0.99)].toFixed(1)} ms; ${(kb.reduce((a, b) => a + b, 0) / count).toFixed(1)} KB/s each, most ${Math.max(...kb).toFixed(1)}`);
    const ran = updates / count / seconds; // updates a second reaching each player
    if (ran < 12) console.log(`only ${ran.toFixed(1)} updates a second arrived`);
    const ok = ran >= 12 && mean < 10 && Math.max(...kb) < 30 && all.every((w) => w.readyState === 1);
    console.log(ok ? 'all good' : 'FAILED');
    process.exitCode = ok ? 0 : 1;
    process.on('exit', () => fs.rmSync(scores, { force: true }));
    process.exit();
  }, 3000 + seconds * 1000);
});
