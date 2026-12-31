'use strict';
// Castle Siege: one shared room at /siege/. The rules are in game.js, the numbers in public/shared.js.
const path = require('path');
const serveFolder = require('../static-files');
const { S } = require('./public/shared');
const { createGame } = require('./game');

const TICK_MS = 50, AWAY_MS = 15000; // someone who drops out mid-match may come back within this time
const PRIVATE = new Set(['place', 'knock', 'ready', 'no']);
let people = [], nextId = 1, game = null, minutes = S.minutes[1], last = 0, ticks = 0, sentVersion = -1; // people: {id, token, name, team, ws, awayTimer}
let lanUrls = () => [];
const online = () => people.filter((p) => p.ws), phase = () => (!game ? 'lobby' : game.phase === 'over' ? 'over' : 'playing');
const raw = (p, text) => { if (p.ws && p.ws.readyState === 1) p.ws.send(text); }, send = (p, msg) => raw(p, JSON.stringify(msg));
function broadcast(msg) { const text = JSON.stringify(msg); for (const p of people) raw(p, text); }
const many = (team) => people.filter((p) => p.team === team).length, r2 = (v) => +v.toFixed(2);

function sendRoom() {
  const list = people.map((p) => ({ id: p.id, name: p.name, team: p.team, online: !!p.ws }));
  for (const p of online()) send(p, { type: 'room', phase: phase(), you: p.id, hostId: online()[0].id, minutes, people: list, urls: lanUrls(), results: game && game.results });
}
const machines = () => ({ ...game.machines.row(), hold: r2(game.hold), men: game.army.carrying() });
function sendWorld(p) {
  send(p, { type: 'world', now: game.time, round: game.round, attackers: game.attackers, seconds: game.seconds, phase: game.phase, nextAt: r2(game.nextAt || 0), rounds: game.rounds, m: machines(), bolts: game.powers.ogre ? game.powers.ogre.bolts : 0,
    pools: game.fires.filter((f) => f.oil).map((f) => ({ id: f.id, x: f.x, z: f.z, until: r2(f.until), lit: !!f.lit })) });
  const h = game.heroes.get(p.id); if (h && h.alive) game.putBack(h, h.mounted ? { mount: h.mounted.id } : {}); if (h) sendMe(p, h);
}
function sendMe(p, h) {
  h.dirty = false; const u = h.using;
  send(p, { type: 'me', kind: h.kind, want: h.want, hp: Math.ceil(h.hp), alive: h.alive, backAt: r2(h.backAt || 0), streak: h.streak, tank: h.tank, orbs: h.orbs, ready: h.ready, kills: h.kills, felled: h.felled, deaths: h.deaths, score: Math.round(h.score), attackAt: r2(h.attackAt || 0), specialAt: r2(h.specialAt || 0), fireAt: r2(h.fireAt || 0), mounted: h.mounted ? h.mounted.id : null, using: u ? { id: u.id, kind: u.kind, at: r2(u.at), long: u.long, waits: !!u.waits } : null });
}
function onGame(type, data, to) {
  if (type === 'over') return sendRoom();
  if (type === 'begin') return people.forEach(sendWorld);
  const msg = { type, at: r2(game ? game.time : 0), ...data }; if (!PRIVATE.has(type)) return broadcast(msg);
  const p = people.find((q) => q.id === to); if (p) send(p, msg);
}
function balance() { // shares everyone out, keeping as many as possible where they are
  while (Math.abs(many(0) - many(1)) > 1) { const big = many(0) > many(1) ? 0 : 1; people.filter((p) => p.team === big).pop().team = 1 - big; }
}
function start() {
  people = online(); if (!people.length) return;
  const next = createGame({ seconds: minutes * 60, emit: (...a) => { if (game === next) onGame(...a); } });
  for (const p of people) next.addPlayer(p.id, p.name, p.team);
  game = next; last = Date.now(); sentVersion = -1; sendRoom(); people.forEach(sendWorld);
}
function tick() {
  if (!game || game.phase === 'over') return;
  const clock = Date.now(), dt = Math.min(0.5, (clock - last) / 1000); last = clock;
  for (let left = dt; left > 0.001; left -= 0.05) game.step(Math.min(0.05, left));
  if (!game || game.phase !== 'play') return;
  ticks++; const msg = { type: 's', now: +game.time.toFixed(3), p: game.snapshot() };
  if (ticks % 2 === 0) { msg.n = game.army.snapshot(); msg.e = game.machines.engines(); } const o = game.powers.row(); if (o) msg.o = o;
  if (game.hold > 0 || ticks % 20 === 0) msg.h = [r2(game.hold), game.contested ? 1 : 0];
  const text = JSON.stringify(msg), v = game.machines.version + game.round * 1e6; let m = null; if (v !== sentVersion && ticks % 2) { sentVersion = v; m = JSON.stringify({ type: 'm', ...machines() }); }
  const top = ticks % 20 ? null : JSON.stringify({ type: 'top', list: game.everyone().sort((a, b) => b.score - a.score).map((h) => [h.id, h.kills, h.felled, h.deaths, Math.round(h.score)]) });
  for (const p of people) {
    if (!p.ws || p.ws.readyState !== 1) continue; const h = game.heroes.get(p.id); if (h && h.dirty) sendMe(p, h); if (m) raw(p, m); if (top) raw(p, top);
    if (p.ws.bufferedAmount < 32 * 1024) raw(p, text); // on a slow connection, skip an update rather than let them queue up
  }
}
setInterval(tick, TICK_MS).unref();

function join(ws, msg) {
  const token = String(msg.token ?? '').slice(0, 64), name = String(msg.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 16); if (!token || !name) return null;
  let p = people.find((q) => q.token === token);
  if (!p && people.length >= S.maxPlayers) { ws.close(4001, 'The game is full.'); return null; }
  if (p) { const old = p.ws; p.ws = ws; clearTimeout(p.awayTimer); if (old) old.close(4000, 'Opened in another tab.'); } // a refresh puts you straight back in
  else {
    let unique = name; for (let i = 2; people.some((q) => q.name.toLowerCase() === unique.toLowerCase()); i++) unique = `${name.slice(0, 13)} ${i}`;
    p = { id: nextId++, token, name: unique, team: many(0) <= many(1) ? 0 : 1, ws, awayTimer: null }; people.push(p); broadcast({ type: 'news', text: `${p.name} joined.` });
    if (phase() === 'playing') game.addPlayer(p.id, p.name, p.team);
  }
  sendRoom(); if (phase() === 'playing') sendWorld(p); return p;
}
function leave(p, ws) {
  if (p.ws !== ws) return; p.ws = null; broadcast({ type: 'news', text: `${p.name} left.` });
  if (online().length) p.awayTimer = setTimeout(() => forget(p), phase() === 'playing' ? AWAY_MS : 4000); else forget(p);
  sendRoom();
}
function forget(p) {
  people = people.filter((q) => q !== p); if (!online().length) { people.forEach((q) => clearTimeout(q.awayTimer)); people = []; game = null; return; }
  if (game) game.drop(p.id); sendRoom();
}
function handle(p, msg) {
  const host = p === online()[0], idle = phase() !== 'playing';
  switch (msg.type) {
    case 'm': if (game) game.move(p.id, msg); return;
    case 'attack': if (game) game.attack(p.id, msg); return;
    case 'special': if (game) game.special(p.id, msg); return;
    case 'use': if (game) game.use(p.id, msg); return;
    case 'unuse': if (game) game.unuse(p.id); return;
    case 'order': if (game && typeof msg.area === 'string') game.order(p.id, msg.area); return;
    case 'power': if (game) game.power(p.id, msg); return;
    case 'choose': if (game) game.choose(p.id, msg.kind); return;
    case 'team': if (idle && (msg.team === 0 || msg.team === 1)) { p.team = msg.team; sendRoom(); } return;
    case 'balance': if (idle && host) { balance(); sendRoom(); } return;
    case 'minutes': if (host && idle && S.minutes.includes(msg.minutes)) { minutes = msg.minutes; sendRoom(); } return;
    case 'start': if (host && idle) start(); return;
  }
}
function connect(ws) {
  let player = null;
  ws.on('message', (data) => { let msg; try { msg = JSON.parse(data); } catch { return; } if (!msg || typeof msg !== 'object') return; if (player) { if (player.ws === ws) handle(player, msg); } else if (msg.type === 'join') player = join(ws, msg); });
  ws.on('close', () => { if (player) leave(player, ws); });
}
module.exports = (getLanUrls) => { lanUrls = () => getLanUrls().map((u) => `${u}/siege/`); return { serve: serveFolder(path.join(__dirname, 'public'), '/siege/'), connect, tick }; };
