'use strict';
// Sus Station: serves the game's own page at /sus/ and runs a separate match for every lobby.
// A lobby is created by one player and joined by others with its room code.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const serveFolder = require('./static-files');

const ROOT = path.join(__dirname, 'public', 'sus');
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

// ---------------- lobbies ----------------
const LIMITS = { players: [4, 10], impostors: [1, 3], tasks: [3, 8], killCd: [15, 45], discuss: [0, 60], vote: [15, 120], speed: [0.75, 1.5] };
const DEFAULT_SETTINGS = { map: MAP_IDS[0], players: 8, impostors: 2, tasks: 5, killCd: 25, discuss: 15, vote: 45, speed: 1, confirmEjects: true, sheriff: true, cameras: true, shapeshift: true, chaos: false, powers: false, view: 'top', powerCuts: true, clues: true };
// No I or O, so codes can't be misread as 1 or 0.
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const rooms = new Map();
let nextCid = 1;
let lanUrls = () => [];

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
const isOpen = (c) => c.conn.readyState === 1;
function send(c, obj) { if (isOpen(c)) c.conn.send(JSON.stringify(obj)); }
function broadcastLobby(room) {
  const host = hostCid(room);
  const msg = JSON.stringify({
    type: 'lobby', code: room.code, inGame: room.inGame, settings: room.settings,
    players: [...room.members.values()].map((c) => ({ cid: c.cid, name: c.name, color: c.color, cos: c.cos, host: c.cid === host, playing: c.pid != null, can3d: c.can3d })),
  });
  for (const c of room.members.values()) if (isOpen(c)) c.conn.send(msg);
}

function joinRoom(c, room, msg) {
  c.room = room;
  c.name = cleanName(msg.name, room, c);
  c.color = pickColor(msg.color, room, c);
  c.cos = cleanCos(msg.cos);
  c.can3d = msg.can3d === true;
  room.members.set(c.cid, c);
  send(c, { type: 'welcome', cid: c.cid, code: room.code, urls: lanUrls().map((u) => `${u}/sus/`) });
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
        if (k === 'confirmEjects' || k === 'sheriff' || k === 'cameras' || k === 'shapeshift' || k === 'chaos' || k === 'powers' || k === 'powerCuts' || k === 'clues') room.settings[k] = !!v;
        else if (k === 'view') room.settings.view = v === 'first' ? 'first' : 'top';
        else if (k === 'map') { if (MAP_IDS.includes(v)) room.settings.map = v; }
        else if (LIMITS[k] && Number.isFinite(+v)) room.settings[k] = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], +v));
      }
      return broadcastLobby(room);
    case 'start':
      // First person needs a mouse and 3D graphics on every screen; the lobby shows who is without.
      if (c.cid === hostCid(room) && !room.inGame && !(room.settings.view === 'first' && [...room.members.values()].some((m) => !m.can3d))) startGame(room);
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
      if (c.pid == null || !isOpen(c)) continue;
      const mine = events.filter((e) => e.to == null || e.to === c.pid);
      if (mine.length) send(c, { type: 'ev', list: mine });
      // Events always go out, but a snapshot is only worth sending if the last ones got through: on a
      // slow connection, queueing more would only make that player fall further behind.
      if (c.conn.bufferedAmount < 16 * 1024) send(c, { type: 'snap', s: game.snapshot(c.pid) });
    }
    if (game.state === 'end') {
      room.inGame = false;
      console.log(`[${room.code}] Game over. Back to the lobby.`);
      broadcastLobby(room);
    }
  }
}, TICK_MS);

// ---------------- connections ----------------
function connect(ws) {
  const c = { cid: nextCid++, conn: ws, name: 'Player', color: 0, room: null, pid: null };
  ws.on('message', (data) => onMessage(c, String(data)));
  ws.on('close', () => onClose(c));
}

module.exports = (getLanUrls) => { lanUrls = getLanUrls; return { serve: serveFolder(ROOT, '/sus/'), connect }; };
