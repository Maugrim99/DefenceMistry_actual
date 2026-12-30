// LAN game server: serves the game to browsers on the same network and runs a separate match for
// every lobby. A lobby is created by one player and joined by others with its room code.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const { attachWebSocket } = require('./websocket');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT) || 3000;
const TICK_MS = 50;
const MAX_HUMANS = 10;

// The browser and the server run the very same game rules. Each lobby loads them into its own
// sandbox, so several lobbies can play at once without sharing any state.
const ENGINE_SCRIPTS = ['shared.js', 'map.js', 'nav.js', 'bots.js', 'engine.js']
  .map((file) => new vm.Script(fs.readFileSync(path.join(ROOT, 'js', file), 'utf8'), { filename: file }));
function sandbox() {
  const ctx = vm.createContext({});
  for (const script of ENGINE_SCRIPTS) script.runInContext(ctx);
  return ctx;
}
function createEngine() { return vm.runInContext('Game', sandbox()); }
// The rules' own lists decide which maps and cosmetics clients may ask for.
const SHARED = sandbox();
const MAP_IDS = vm.runInContext('MAP_LIST.map((m) => m.id)', SHARED);
const cleanCos = vm.runInContext('cleanCos', SHARED);

// ---------------- static files ----------------
const PUBLIC = new Set(['index.html', 'js', 'css', 'Sounds']);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.mp3': 'audio/mpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

function serveStatic(req, res) {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch (e) { res.writeHead(400); return res.end(); }
  if (pathname === '/') pathname = '/index.html';
  const rel = path.normalize(pathname).replace(/^[/\\]+/, '');
  const file = path.join(ROOT, rel);
  if (!PUBLIC.has(rel.split(/[/\\]/)[0]) || !file.startsWith(ROOT + path.sep)) { res.writeHead(404); return res.end('Not found'); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Not found'); }
    const headers = { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'Accept-Ranges': 'bytes' };
    // Browsers fetch audio in byte ranges; answering them lets sounds restart from the beginning.
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range) {
      const start = range[1] ? +range[1] : st.size - +range[2];
      const end = range[1] && range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
      if (start >= st.size || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...headers, 'Content-Length': st.size });
    fs.createReadStream(file).pipe(res);
  });
}

// ---------------- lobbies ----------------
const LIMITS = { players: [4, 10], impostors: [1, 3], tasks: [3, 8], killCd: [15, 45], discuss: [0, 60], vote: [15, 120], speed: [0.75, 1.5] };
const DEFAULT_SETTINGS = { map: MAP_IDS[0], players: 8, impostors: 2, tasks: 5, killCd: 25, discuss: 15, vote: 45, speed: 1, confirmEjects: true, sheriff: true, cameras: true, shapeshift: true, chaos: false, powers: false };
// No I or O, so codes can't be misread as 1 or 0.
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const rooms = new Map();
let nextCid = 1;

function newRoomCode() {
  for (;;) {
    let code = '';
    for (let i = 0; i < 4; i++) code += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)];
    if (!rooms.has(code)) return code;
  }
}

function createRoom() {
  const room = { code: newRoomCode(), members: new Map(), settings: { ...DEFAULT_SETTINGS }, inGame: false, game: createEngine() };
  rooms.set(room.code, room);
  return room;
}

// Two friends with the same name would be impossible to tell apart in chat and votes.
function cleanName(n, room, self) {
  const base = String(n || '').replace(/[<>&"]/g, '').trim().slice(0, 12) || 'Player';
  const taken = new Set([...room.members.values()].filter((c) => c !== self).map((c) => c.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) {
    const name = `${base.slice(0, 12 - String(i).length - 1)} ${i}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}
function pickColor(wanted, room, self) {
  const taken = new Set([...room.members.values()].filter((c) => c !== self).map((c) => c.color));
  if (Number.isInteger(wanted) && wanted >= 0 && wanted < 12 && !taken.has(wanted)) return wanted;
  for (let i = 0; i < 12; i++) if (!taken.has(i)) return i;
  return 0;
}
function hostCid(room) {
  return room.members.size ? Math.min(...room.members.keys()) : null;
}
function send(c, obj) { if (c.conn.open) c.conn.send(JSON.stringify(obj)); }
function broadcastLobby(room) {
  const host = hostCid(room);
  const msg = JSON.stringify({
    type: 'lobby', code: room.code, inGame: room.inGame, settings: room.settings,
    players: [...room.members.values()].map((c) => ({ cid: c.cid, name: c.name, color: c.color, cos: c.cos, host: c.cid === host, playing: c.pid != null })),
  });
  for (const c of room.members.values()) if (c.conn.open) c.conn.send(msg);
}

function joinRoom(c, room, msg) {
  c.room = room;
  c.name = cleanName(msg.name, room, c);
  c.color = pickColor(msg.color, room, c);
  c.cos = cleanCos(msg.cos);
  room.members.set(c.cid, c);
  send(c, { type: 'welcome', cid: c.cid, code: room.code, urls: lanUrls() });
  broadcastLobby(room);
}

function startGame(room) {
  const humans = [...room.members.values()].sort((a, b) => a.cid - b.cid);
  for (const c of room.members.values()) c.pid = null;
  humans.forEach((c, i) => { c.pid = i; });
  room.game.start({ ...room.settings, role: 'random' }, humans.map((c) => ({ name: c.name, color: c.color, cos: c.cos })));
  room.inGame = true;
  console.log(`[${room.code}] Game started with ${humans.map((c) => c.name).join(', ')} and ${room.game.players.length - humans.length} bots.`);
  broadcastLobby(room);
}

function onMessage(c, text) {
  let msg;
  try { msg = JSON.parse(text); } catch (e) { return; }
  if (!msg || typeof msg !== 'object') return;
  const room = c.room;
  switch (msg.type) {
    case 'create': {
      if (room) return;
      const r = createRoom();
      joinRoom(c, r, msg);
      console.log(`[${r.code}] ${c.name} created a lobby.`);
      return;
    }
    case 'join': {
      if (room) return;
      const code = String(msg.code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      const r = rooms.get(code);
      if (!r) return send(c, { type: 'joinError', reason: `There's no lobby with the code ${code || '(empty)'}. Check the code and try again.` });
      if (r.members.size >= MAX_HUMANS) return send(c, { type: 'joinError', reason: 'That lobby is full (10 players).' });
      joinRoom(c, r, msg);
      console.log(`[${r.code}] ${c.name} joined.`);
      return;
    }
  }
  if (!room) return;
  switch (msg.type) {
    case 'profile':
      if (msg.name != null) c.name = cleanName(msg.name, room, c);
      if (msg.color != null) c.color = pickColor(msg.color, room, c);
      if (msg.cos != null) c.cos = cleanCos(msg.cos);
      return broadcastLobby(room);
    case 'settings':
      if (c.cid !== hostCid(room) || room.inGame || !msg.settings) return;
      for (const [k, v] of Object.entries(msg.settings)) {
        if (k === 'confirmEjects' || k === 'sheriff' || k === 'cameras' || k === 'shapeshift' || k === 'chaos' || k === 'powers') room.settings[k] = !!v;
        else if (k === 'map') { if (MAP_IDS.includes(v)) room.settings.map = v; }
        else if (LIMITS[k] && Number.isFinite(+v)) room.settings[k] = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], +v));
      }
      return broadcastLobby(room);
    case 'start':
      if (c.cid === hostCid(room) && !room.inGame) startGame(room);
      return;
    case 'cmd':
      if (room.inGame && c.pid != null && msg.cmd) room.game.handle(c.pid, msg.cmd);
      return;
  }
}

function onClose(c) {
  const room = c.room;
  if (!room) return;
  room.members.delete(c.cid);
  console.log(`[${room.code}] ${c.name} left.`);
  if (room.inGame && c.pid != null) {
    room.game.dropHuman(c.pid);
    if (![...room.members.values()].some((x) => x.pid != null)) {
      room.inGame = false;
      room.game.state = 'idle';
    }
  }
  if (!room.members.size) {
    rooms.delete(room.code);
    console.log(`[${room.code}] Lobby closed (everyone left).`);
  } else broadcastLobby(room);
}

// ---------------- game loop ----------------
let last = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  for (const room of rooms.values()) {
    if (!room.inGame) continue;
    const game = room.game;
    game.update(dt);
    const events = game.drain();
    for (const c of room.members.values()) {
      if (c.pid == null || !c.conn.open) continue;
      const mine = events.filter((e) => e.to == null || e.to === c.pid);
      if (mine.length) send(c, { type: 'ev', list: mine });
      // Events always go out, but a snapshot is only worth sending if the last ones got through: on a
      // slow connection, queueing more would only make that player fall further behind.
      if (c.conn.backlog < 16 * 1024) send(c, { type: 'snap', s: game.snapshot(c.pid) });
    }
    if (game.state === 'end') {
      room.inGame = false;
      console.log(`[${room.code}] Game over. Back to the lobby.`);
      broadcastLobby(room);
    }
  }
}, TICK_MS);

// ---------------- startup ----------------
function lanUrls() {
  const urls = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) urls.push(`http://${a.address}:${PORT}`);
  }
  // Home Wi-Fi addresses first; virtual adapters (VPNs, VMs) usually use other ranges.
  const rank = (u) => (/\/\/192\.168\./.test(u) ? 0 : /\/\/10\./.test(u) ? 1 : 2);
  return urls.sort((a, b) => rank(a) - rank(b));
}

const server = http.createServer(serveStatic);
attachWebSocket(server, '/ws', (conn) => {
  const c = { cid: nextCid++, conn, name: 'Player', color: 0, room: null, pid: null };
  conn.on('message', (text) => onMessage(c, text));
  conn.on('close', () => onClose(c));
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\nPort ${PORT} is already in use. Close the other program, or pick another port:`);
    console.error('  PowerShell:  $env:PORT=3001; npm start');
    console.error('  Command Prompt:  set PORT=3001 && npm start\n');
  } else console.error(err);
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
  const urls = lanUrls();
  console.log('\n  Sus Station server is running!\n');
  console.log(`  On this computer:        http://localhost:${PORT}`);
  if (urls.length) {
    console.log(`  Friends on your Wi-Fi:   ${urls[0]}`);
    urls.slice(1).forEach((u) => console.log(`                           ${u}`));
  } else console.log('  (No network connection found, so only this computer can join.)');
  console.log('\n  Open the address, click CREATE LOBBY and share the room code it shows.');
  console.log('  Friends open the same address, click JOIN LOBBY and type the code.');
  console.log('  If Windows asks about the firewall, allow access on private networks.');
  console.log('  Press Ctrl+C to stop the server.\n');
});
