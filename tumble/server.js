'use strict';
// Tumble Crown: one shared room at /tumble/. The rules are in game.js, the numbers in public/shared.js.
const path = require('path');
const serveFolder = require('../static-files');
const { S } = require('./public/shared');
const { createGame } = require('./game');

const TICK_MS = 50;
const AWAY_MS = 10000; // someone who drops out mid-show may come back within this time
const COLORS = ['#ff5a5f', '#35c3f3', '#ffd02e', '#3ddc84', '#c07bff', '#ff9f1c', '#ff7ac8', '#2ee6d6', '#a8e05f', '#7d8cff',
  '#e8b27a', '#00b38a', '#ff6b35', '#9fd8ff', '#d94fd0', '#c9c400', '#8fbf9f', '#f3a6a6', '#8a6bff', '#f4f4ff'];
// For trying things out: TUMBLE_ROUNDS=beam,climb plays only those rounds.
const ROUNDS = process.env.TUMBLE_ROUNDS ? process.env.TUMBLE_ROUNDS.split(',').map((k) => S.rounds.find((r) => r.kind === k)).filter(Boolean) : S.rounds;

let people = [], nextId = 1, game = null, last = 0; // people: {id, token, name, color, ws, awayTimer}
let lanUrls = () => [];

const online = () => people.filter((p) => p.ws);
const phase = () => (!game ? 'lobby' : game.phase === 'over' ? 'over' : 'playing');
function send(p, msg) { if (p.ws && p.ws.readyState === 1) p.ws.send(JSON.stringify(msg)); }
function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const p of people) if (p.ws && p.ws.readyState === 1) p.ws.send(data);
}
const system = (text) => broadcast({ type: 'news', text });

function sendRoom() {
  const list = people.map((p) => {
    const q = game && game.players.get(p.id);
    return { id: p.id, name: p.name, color: p.color, online: !!p.ws, played: !!q, in: !!q && q.in, finished: q ? q.finished ?? null : null, out: !!q && q.outAt != null };
  });
  for (const p of online()) send(p, { type: 'room', phase: phase(), you: p.id, hostId: online()[0].id, people: list, urls: lanUrls(), needed: S.minPlayers });
}
function showMessage() {
  const { kind, name, goal } = game.rule();
  return {
    type: 'show', phase: game.phase, round: game.round, rounds: ROUNDS.length, kind, name, goal, seed: game.seed, now: game.time, startAt: game.startAt, until: game.until,
    target: game.target, starters: game.starters, results: game.results, winner: game.winner,
    tiles: [...game.tiles], boxes: game.boxes.map((b) => b.backAt),
  };
}
function sendPlace(p) {
  const q = game.players.get(p.id);
  if (q && q.in) { send(p, { type: 'place', x: q.x, y: q.y, z: q.z, yaw: q.yaw, epoch: q.epoch }); game.sendItems(q); }
}
function onGame(type, data, to) {
  if (type === 'round' || type === 'state') {
    sendRoom();
    broadcast(showMessage());
    if (type === 'round') people.forEach(sendPlace);
    return;
  }
  const msg = { type, ...data };
  if (to == null) return broadcast(msg);
  const p = people.find((q) => q.id === to);
  if (p) send(p, msg);
}

function start() {
  people = online();
  if (people.length < S.minPlayers) return;
  game = createGame({ emit: onGame, rounds: ROUNDS });
  for (const p of people) game.addPlayer(p.id, p.name);
  last = Date.now();
  game.start();
}
setInterval(() => {
  if (!game || game.phase === 'over') return;
  const now = Date.now(), dt = Math.min(0.5, (now - last) / 1000);
  last = now;
  game.step(dt);
  if (!game || game.phase === 'over') return;
  const data = JSON.stringify({ type: 's', now: +game.time.toFixed(3), p: game.snapshot() });
  // On a slow connection, skip an update rather than let them queue up.
  for (const p of people) if (p.ws && p.ws.readyState === 1 && p.ws.bufferedAmount < 16 * 1024) p.ws.send(data);
}, TICK_MS);

function join(ws, msg) {
  const token = String(msg.token ?? '').slice(0, 64), name = String(msg.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 16);
  if (!token || !name) return null;
  let p = people.find((q) => q.token === token);
  if (!p && online().length >= S.maxPlayers) { ws.close(4001, 'The game is full.'); return null; }
  if (p) {
    const old = p.ws;
    p.ws = ws;
    clearTimeout(p.awayTimer);
    if (old) old.close(4000, 'Opened in another tab.'); else system(`${p.name} is back.`);
  } else {
    let unique = name;
    for (let i = 2; people.some((q) => q.name.toLowerCase() === unique.toLowerCase()); i++) unique = `${name} ${i}`;
    p = { id: nextId++, token, name: unique, color: COLORS.find((c) => !people.some((q) => q.color === c)) || COLORS[nextId % COLORS.length], ws, awayTimer: null };
    people.push(p);
    system(`${p.name} joined.`);
  }
  sendRoom();
  if (game) { send(p, showMessage()); sendPlace(p); }
  return p;
}
function leave(p, ws) {
  if (p.ws !== ws) return; // already replaced by a newer connection
  p.ws = null;
  system(`${p.name} left.`);
  if (phase() === 'playing' && game.players.has(p.id)) p.awayTimer = setTimeout(() => forget(p), AWAY_MS);
  else forget(p);
  sendRoom();
}
function forget(p) {
  people = people.filter((q) => q !== p);
  if (!online().length) { // an empty room goes back to the lobby
    people.forEach((q) => clearTimeout(q.awayTimer));
    people = [];
    game = null;
    return;
  }
  if (game) game.drop(p.id);
  sendRoom();
}

function handle(p, msg) {
  const isHost = p === online()[0];
  switch (msg.type) {
    case 'm': if (game) game.move(p.id, msg); return;
    case 'fire': if (game) game.fire(p.id, msg.yaw, msg.pitch); return;
    case 'shield': if (game) game.useShield(p.id); return;
    case 'start': if (isHost && phase() !== 'playing') start(); return;
    case 'lobby': if (isHost && phase() === 'over') { game = null; people = online(); sendRoom(); } return;
  }
}

function connect(ws) {
  let player = null;
  ws.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    if (player) { if (player.ws === ws) handle(player, msg); } else if (msg.type === 'join') player = join(ws, msg);
  });
  ws.on('close', () => { if (player) leave(player, ws); });
}

module.exports = (getLanUrls) => {
  lanUrls = () => getLanUrls().map((u) => `${u}/tumble/`);
  return { serve: serveFolder(path.join(__dirname, 'public'), '/tumble/'), connect };
};
