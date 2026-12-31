'use strict';
// Pre-Hunted: one shared room at /prehunted/. The rules are in game.js, the numbers in public/shared.js.
const path = require('path');
const serveFolder = require('../static-files');
const { S } = require('./public/shared');
const { createGame } = require('./game');

const TICK_MS = 50;
const AWAY_MS = 10000; // someone who drops out mid-match may come back within this time
const COLORS = ['#ff5a5f', '#35c3f3', '#ffd02e', '#3ddc84', '#c07bff', '#ff9f1c', '#ff7ac8', '#2ee6d6', '#a8e05f', '#7d8cff',
  '#e8b27a', '#00b38a', '#ff6b35', '#9fd8ff', '#d94fd0', '#c9c400', '#8fbf9f', '#f3a6a6', '#8a6bff', '#f4f4ff'];
const PRIVATE = new Set(['place', 'knock', 'slow', 'revenge']);

let people = [], nextId = 1, game = null, minutes = S.minutes[1], last = 0, ticks = 0; // people: {id, token, name, color, ws, awayTimer}
let lanUrls = () => [];
const online = () => people.filter((p) => p.ws);
const phase = () => (!game ? 'lobby' : game.phase === 'over' ? 'over' : 'playing');
const raw = (p, text) => { if (p.ws && p.ws.readyState === 1) p.ws.send(text); };
const send = (p, msg) => raw(p, JSON.stringify(msg));
function broadcast(msg) { const text = JSON.stringify(msg); for (const p of people) raw(p, text); }

function sendRoom() {
  const list = people.map((p) => ({ id: p.id, name: p.name, color: p.color, online: !!p.ws, playing: !!game && game.players.has(p.id) }));
  for (const p of online()) send(p, { type: 'room', phase: phase(), you: p.id, hostId: online()[0].id, minutes, people: list, urls: lanUrls(), results: game && game.results, awards: game ? game.awards : [] });
}
const round = (v) => +v.toFixed(2);
function sendWorld(p) {
  send(p, {
    type: 'world', now: game.time, seed: game.seed, players: game.world.players, seconds: game.seconds, bushes: game.bushes.map(round),
    items: [...game.items.values()].map(({ id, k, x, z }) => ({ id, k, x, z })), meteors: game.volcano.meteors, fires: game.volcano.fires, broken: game.world.broken.map((s) => s.id), alpha: game.alpha,
  });
  const q = game.players.get(p.id);
  if (q && q.alive) { game.putBack(q); if (q.heldBy) send(p, { type: 'held', id: q.id, by: q.heldBy, croc: !!q.croc }); }
  if (q) sendMe(p, q);
}
function sendMe(p, q) {
  q.dirty = false;
  send(p, { type: 'me', kind: q.kind, stage: q.stage, growth: q.growth, hp: Math.ceil(q.hp), score: Math.round(q.score), kills: q.kills, alive: q.alive, out: q.out, hidden: q.hidden, next: q.next, backAt: round(q.backAt || 0), spears: q.spears, rock: q.rock, chompAt: round(q.chompAt || 0), foe: q.foe, emptyAt: round(q.emptyAt || 0), attackAt: round(q.attackAt || 0), specialAt: round(q.specialAt || 0), grabUntil: q.carrying ? round(q.grabUntil) : 0 });
}
function onGame(type, data, to) {
  if (type === 'over') return sendRoom();
  const msg = { type, at: round(game.time), ...data };
  if (!PRIVATE.has(type)) return broadcast(msg);
  const p = people.find((q) => q.id === to);
  if (p) send(p, msg);
}

function start() {
  people = online();
  if (people.length < S.minPlayers) return;
  const next = createGame({ seconds: minutes * 60, players: people.length, emit: (...a) => { if (game === next) onGame(...a); } });
  for (const p of people) next.addPlayer(p.id, p.name);
  game = next; last = Date.now();
  sendRoom();
  people.forEach(sendWorld);
}
function tick() {
  if (!game || game.phase === 'over') return;
  const clock = Date.now(), dt = Math.min(0.5, (clock - last) / 1000);
  last = clock;
  for (let left = dt; left > 0.001; left -= 0.05) game.step(Math.min(0.05, left));
  if (!game || game.phase === 'over') return;
  ticks++;
  const msg = { type: 's', now: +game.time.toFixed(3), p: game.snapshot() };
  if (ticks % 2 === 0) msg.a = game.prey.snapshot();
  msg.c = game.crocs.snapshot();
  const herd = game.herd.snapshot(); if (herd.length) msg.h = herd;
  const text = JSON.stringify(msg);
  const top = ticks % 10 ? null : JSON.stringify({ type: 'top', list: [...game.players.values()].filter((p) => !p.gone).sort((a, b) => b.score - a.score).slice(0, 5).map((p) => [p.id, Math.round(p.score)]), left: game.living().length });
  for (const p of people) {
    if (!p.ws || p.ws.readyState !== 1) continue;
    const q = game.players.get(p.id);
    if (q && q.dirty) sendMe(p, q);
    if (top) raw(p, top);
    // On a slow connection, skip an update rather than let them queue up.
    if (p.ws.bufferedAmount < 24 * 1024) raw(p, q && q.hidden && q.alive ? JSON.stringify({ ...msg, p: [...msg.p, game.row(q)] }) : text);
  }
}
setInterval(tick, TICK_MS).unref();

function join(ws, msg) {
  const token = String(msg.token ?? '').slice(0, 64), name = String(msg.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 16);
  if (!token || !name) return null;
  let p = people.find((q) => q.token === token);
  if (!p && online().length >= S.maxPlayers) { ws.close(4001, 'The game is full.'); return null; }
  if (p) { // refresh or reconnect: straight back into the same creature
    const old = p.ws;
    p.ws = ws;
    clearTimeout(p.awayTimer);
    if (old) old.close(4000, 'Opened in another tab.');
  } else {
    let unique = name;
    for (let i = 2; people.some((q) => q.name.toLowerCase() === unique.toLowerCase()); i++) unique = `${name.slice(0, 13)} ${i}`;
    p = { id: nextId++, token, name: unique, color: COLORS.find((c) => !people.some((q) => q.color === c)) || COLORS[nextId % COLORS.length], ws, awayTimer: null };
    people.push(p);
    broadcast({ type: 'news', text: `${p.name} joined.` });
    if (phase() === 'playing') game.addPlayer(p.id, p.name); // latecomers may join until the last stand
  }
  sendRoom();
  if (game && phase() === 'playing') sendWorld(p);
  return p;
}
function leave(p, ws) {
  if (p.ws !== ws) return; // already replaced by a newer connection
  p.ws = null;
  broadcast({ type: 'news', text: `${p.name} left.` });
  // a refresh keeps your place, and the host stays the host
  if (online().length) p.awayTimer = setTimeout(() => forget(p), phase() === 'playing' ? AWAY_MS : 4000);
  else forget(p);
  sendRoom();
}
function forget(p) {
  people = people.filter((q) => q !== p);
  if (!online().length) { // an empty room goes back to the lobby
    people.forEach((q) => clearTimeout(q.awayTimer));
    people = []; game = null;
    return;
  }
  if (game) game.drop(p.id);
  sendRoom();
}
function handle(p, msg) {
  const isHost = p === online()[0];
  switch (msg.type) {
    case 'm': if (game) game.move(p.id, msg); return;
    case 'attack': if (game) game.attack(p.id, msg); return;
    case 'special': if (game) game.special(p.id); return;
    case 'minutes': if (isHost && phase() !== 'playing' && S.minutes.includes(msg.minutes)) { minutes = msg.minutes; sendRoom(); } return;
    case 'start': if (isHost && phase() !== 'playing') start(); return;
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
  lanUrls = () => getLanUrls().map((u) => `${u}/prehunted/`);
  return { serve: serveFolder(path.join(__dirname, 'public'), '/prehunted/'), connect, tick };
};
