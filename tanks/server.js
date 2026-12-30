'use strict';
// Tank Frontier: one shared battlefield at /tanks/, played in timed matches. The rules are in game.js, the numbers in public/shared.js.
const path = require('path');
const serveFolder = require('../static-files');
const { S } = require('./public/shared');
const { createGame } = require('./game');
const { createScores, keyFor } = require('./scores');

const TICK_MS = 50;
const COLORS = ['#ff5a5f', '#35c3f3', '#ffd02e', '#3ddc84', '#c07bff', '#ff9f1c', '#ff7ac8', '#2ee6d6', '#a8e05f', '#7d8cff', '#e8b27a', '#00b38a', '#ff6b35', '#9fd8ff', '#d94fd0'];
const scores = createScores(process.env.TANKS_SCORES || path.join(__dirname, 'data', 'scores.json'));

let people = [];   // {id, code, key, name, color, ws, tank}; tank is null for those who only watch
let game = null, knockedOut = new Set(), minutes = S.minutes[0], nextId = 1, ticks = 0, last = 0, nextColor = 0;
let lanUrls = () => [];
const online = () => people.filter((p) => p.ws);
const phase = () => (!game ? 'lobby' : game.over ? 'over' : 'playing');

const raw = (p, text) => { if (p.ws && p.ws.readyState === 1) p.ws.send(text); };
const send = (p, msg) => raw(p, JSON.stringify(msg));
function broadcast(msg) {
  const text = JSON.stringify(msg);
  for (const p of people) raw(p, text);
}
function sendRoom() {
  const list = online().map((p) => ({ id: p.id, name: p.name, color: p.color, out: !!p.tank && p.tank.out, playing: !!p.tank }));
  for (const p of online()) send(p, { type: 'room', phase: phase(), you: p.id, hostId: online()[0].id, minutes, people: list, urls: lanUrls(), how: game && game.over, results: game && game.over ? game.results : null });
}

function onGame(type, data) {
  switch (type) {
    case 'points': return scores.points(data.key, data.name, data.points, data.match);
    case 'kill': return scores.kill(data.key, data.name);
    case 'who': if (game) broadcast(whoMessage()); return;
    case 'over': setTimeout(sendRoom, 1500); return; // time to see the last explosion
  }
  const msg = { type, at: +game.time.toFixed(2), ...data };
  broadcast(msg);
  if (data.out) { const p = people.find((q) => q.tank && q.tank.id === data.id); if (p) knockedOut.add(p.code); sendRoom(); }
}
const whoMessage = () => ({ type: 'who', list: [...game.tanks.values()].map((t) => ({ id: t.id, name: t.name, color: t.color, kind: t.kind, max: t.max })) });
function sendMe(p) {
  const t = p.tank;
  if (!t) return send(p, { type: 'me', id: 0, hp: 0, max: 100, defence: 0, hearts: 0, healAt: 0, reloadAt: 0, weapons: [], moves: 0, score: 0, backAt: 0, out: true });
  t.dirty = false;
  send(p, { type: 'me', id: t.id, hp: Math.ceil(t.hp), max: t.max, defence: Math.floor(t.defence), hearts: t.hearts, healAt: t.healAt, reloadAt: t.reloadAt, weapons: t.weapons, moves: t.moves, score: Math.round(t.score), backAt: t.backAt, out: t.out });
}
function sendWorld(p) {
  send(p, { type: 'welcome', at: game.time, wind: game.wind, land: [...game.land], bossAt: game.bossAt, endsAt: game.endsAt });
  send(p, whoMessage());
  sendMe(p);
}
function start() {
  people = online();
  if (people.length < S.minPlayers) return;
  game = null; knockedOut = new Set();
  const next = createGame({ emit: (...a) => { if (game === next) onGame(...a); }, seconds: minutes * 60 });
  for (const p of people) { p.tank = next.join(p.name, p.color, p.key); }
  game = next; last = Date.now();
  sendRoom();
  people.forEach(sendWorld);
}

function tick() {
  const clock = Date.now(), dt = Math.min(0.25, (clock - last) / 1000);
  last = clock;
  if (!game || (game.over && ticks++ % 4)) return;
  for (let left = dt; left > 0.001; left -= 0.05) game.step(Math.min(0.05, left));
  if (!game.over && !game.people().length) { game = null; return sendRoom(); } // all the players left

  const at = +game.time.toFixed(3);
  const tanks = [...game.tanks.values()].filter((t) => t.hp > 0).map((t) => [t.id, Math.round(t.x), Math.round(t.y), Math.round(t.angle), Math.ceil(t.hp), (t.safeUntil > game.time ? 1 : 0) | (t.chute ? 2 : 0) | (game.buried(t) ? 4 : 0) | (t.defence >= 1 ? 8 : 0)]);
  const shots = [...game.shots.values()].map((s) => [s.id, Math.round(s.x), Math.round(s.y), s.kind, s.stage === 'burn' ? 1 : s.stage === 'wait' || s.stage === 'mine' ? 2 : 0]);
  const now = JSON.stringify({ type: 's', at, t: tanks, b: shots });
  const top = ticks % 20 === 0 ? JSON.stringify({ type: 'top', list: visitTop(), bossHp: game.boss ? Math.ceil(game.boss.hp) : 0 }) : null;
  if (!game.over) ticks++;
  for (const p of people) {
    if (!p.ws || p.ws.readyState !== 1) continue;
    if (p.tank && p.tank.dirty) sendMe(p);
    if (top) raw(p, top);
    // On a slow connection, skip an update rather than let them queue up.
    if (p.ws.bufferedAmount < 32 * 1024) raw(p, now);
  }
}
const timer = setInterval(tick, TICK_MS);
timer.unref();
const visitTop = () => game.people().sort((a, b) => b.score - a.score).slice(0, 5).map((t) => [t.id, Math.round(t.score)]);

function join(ws, msg) {
  const code = String(msg.code ?? '').slice(0, 64), name = String(msg.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 16);
  if (code.length < 16 || !name) return null;
  let p = people.find((q) => q.code === code);
  if (p) { // refresh or reconnect: straight back into the same tank
    const old = p.ws;
    p.ws = ws;
    if (game && p.tank) game.comeBack(p.tank.id);
    if (old) old.close(4000, 'Opened in another tab.');
  } else {
    if (online().length >= S.maxPlayers) { ws.close(4001, 'The battlefield is full. Try again in a few minutes.'); return null; }
    let unique = name;
    for (let i = 2; people.some((q) => q.name.toLowerCase() === unique.toLowerCase()); i++) unique = `${name.slice(0, 13)} ${i}`;
    p = { id: nextId++, code, key: keyFor(code), name: unique, color: COLORS[nextColor++ % COLORS.length], ws, tank: null };
    people.push(p);
    broadcast({ type: 'news', text: `${unique} joined.` });
  }
  // Latecomers may join until the boss lands. Whoever was knocked out waits for the next match.
  if (phase() === 'playing' && !game.boss && !knockedOut.has(code) && !(p.tank && game.tanks.has(p.tank.id))) p.tank = game.join(p.name, p.color, p.key);
  sendRoom();
  if (game) sendWorld(p);
  return p;
}
function leave(p, ws) {
  if (p.ws !== ws) return; // already replaced by a newer connection
  p.ws = null;
  if (phase() === 'playing' && p.tank && !p.tank.out && game.tanks.has(p.tank.id)) game.leave(p.tank.id);
  people = people.filter((q) => q.ws || (game && q.tank && game.tanks.has(q.tank.id) && !q.tank.out));
  if (!online().length && phase() !== 'playing') { people = []; game = null; }
  sendRoom();
}
function handle(p, msg) {
  const isHost = p === online()[0];
  switch (msg.type) {
    case 'minutes': if (isHost && phase() !== 'playing' && S.minutes.includes(msg.minutes)) { minutes = msg.minutes; sendRoom(); } return;
    case 'start': if (isHost && phase() !== 'playing') start(); return;
  }
  if (!game || !p.tank) return;
  const id = p.tank.id;
  switch (msg.type) {
    case 'move': game.move(id, msg.dir); return;
    case 'aim': return game.aim(id, msg.angle);
    case 'fire': game.fire(id, msg.kind, msg.angle, msg.power); return;
    case 'heal': game.heal(id); return;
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

// Save the scores when the server is stopped or its window is closed.
process.on('exit', scores.save);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(signal, () => process.exit(0));

module.exports = (getLanUrls) => {
  lanUrls = () => getLanUrls().map((u) => `${u}/tanks/`);
  const serveFile = serveFolder(path.join(__dirname, 'public'), '/tanks/');
  return {
    connect, tick,
    serve(req, res) {
      if (req.url.split('?')[0] !== '/tanks/api/scores') return serveFile(req, res);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(scores.top()));
    },
  };
};
