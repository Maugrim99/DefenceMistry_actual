'use strict';
// Last Light: one shared room at /lastlight/. The rules are in game.js, the numbers in public/shared.js.
const path = require('path');
const serveFolder = require('../static-files');
const { S, maps } = require('./public/shared');
const { createGame } = require('./game');

const TICK_MS = 50, AWAY_MS = 20000; // someone who drops out mid-match may come back within this time
const PRIVATE = new Set(['place', 'knock', 'no', 'hurt', 'mark', 'got', 'upgraded']);
let people = [], nextId = 1, game = null, map = Object.keys(maps)[0], level = 'normal', last = 0, ticks = 0; // people: {id, token, name, ws, awayTimer}
let lanUrls = () => [];
const online = () => people.filter((p) => p.ws), phase = () => (!game ? 'lobby' : game.phase === 'over' ? 'over' : 'playing');
const raw = (p, data) => { if (p.ws && p.ws.readyState === 1) p.ws.send(data); }, send = (p, msg) => raw(p, JSON.stringify(msg));
function broadcast(msg) { const text = JSON.stringify(msg); for (const p of people) raw(p, text); }

function sendRoom() {
  const list = people.map((p) => ({ id: p.id, name: p.name, online: !!p.ws })), all = Object.keys(maps);
  for (const p of online()) send(p, { type: 'room', phase: phase(), you: p.id, hostId: online()[0].id, map, maps: all, level, people: list, urls: lanUrls(), results: phase() === 'over' ? game.results : null });
}
function sendWorld(p) {
  const W = game.weapons, t = game.time;
  send(p, { type: 'world', now: t, map: game.world.name, level: game.levelName, state: game.state(), builds: game.defences.row(), crates: game.crates(), barrels: [...W.barrels.keys()], fires: W.fires.map((f) => ({ x: f.x, y: f.y, z: f.z, r: f.r, s: f.until - t })), pools: W.pools.map((f) => ({ x: f.x, y: f.y, z: f.z, r: f.r, s: f.until - t })), flares: W.flares.map((f) => ({ x: f.x, y: f.y, z: f.z, s: f.until - t })) });
  const h = game.heroes.get(p.id); if (h && h.alive) game.putBack(h); if (h) sendMe(p, h);
}
function sendMe(p, h) {
  h.dirty = false; const guns = {}; for (const [slot, u] of Object.entries(h.guns)) guns[slot] = { k: u.k, mag: u.mag, most: game.weapons.magOf(h, u), spare: u.spare, fire: u.fire, ups: [...u.ups] };
  send(p, { type: 'me', hp: Math.ceil(h.hp), alive: h.alive, waiting: !!h.waiting, guns, weapon: h.weapon, reloadAt: +(h.reloadAt || 0).toFixed(2), reload: h.reloadAt ? game.weapons.reloadTime(h.guns[h.weapon]) : 0, points: Math.round(h.points), rank: h.rank, next: game.nextRank(h), ups: [...h.ups], pending: h.pending[0] || null, more: h.pending.length, supplies: h.supplies, flares: h.flares, offers: h.offers, opened: [...h.opened], ready: !!h.ready, top: game.top().includes(h) });
}
function onGame(type, data, to) {
  if (type === 'over') return sendRoom();
  const msg = { type, at: +(game ? game.time : 0).toFixed(3), ...data }; if (type === 'phase') msg.crates = game.crates(); if (!PRIVATE.has(type)) return broadcast(msg);
  const p = people.find((q) => q.id === to); if (p) send(p, msg);
}
function start() {
  people = online(); if (!people.length) return; let next; next = createGame({ map, level, emit: (...a) => { if (game === next && next) onGame(...a); } });
  for (const p of people) next.addPlayer(p.id, p.name); game = next; last = Date.now(); sendRoom(); people.forEach(sendWorld);
}
function tick() {
  if (!game || game.phase === 'over') return;
  const clock = Date.now(), dt = Math.min(0.25, (clock - last) / 1000); last = clock; for (let left = dt; left > 0.001; left -= 0.05) game.step(Math.min(0.05, left));
  if (!game || game.phase === 'over') return; ticks++; const H = game.horde, msg = { type: 's', now: +game.time.toFixed(3), p: game.snapshot() };
  if (H.kills.length) msg.k = H.kills.splice(0); if (H.news.length) msg.w = H.news.splice(0).map((e) => e.map((v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v))); if (game.blood.length) msg.b = game.blood.splice(0); const tu = game.defences.turrets(); if (tu) msg.t = tu;
  if (game.boss && !game.boss.dead) msg.o = [Math.ceil(game.boss.hp / game.boss.max * 1000) / 10, game.boss.id]; if (ticks % 10 === 0) msg.n = [H.list.filter((q) => q.awake).length, Math.max(0, game.director.left)];
  const text = JSON.stringify(msg), horde = ticks % 2 ? null : H.pack(), built = game.defences.dirty && ticks % 4 === 1 ? JSON.stringify({ type: 'builds', ...game.defences.row() }) : null; if (built) game.defences.dirty = false;
  const top = ticks % 20 ? null : JSON.stringify({ type: 'top', list: game.everyone().sort((a, b) => b.points - a.points).map((h) => [h.id, h.kills, h.heads, Math.round(h.points), h.rank, h.alive ? Math.ceil(h.hp) : 0]) });
  for (const p of people) {
    if (!p.ws || p.ws.readyState !== 1) continue; const h = game.heroes.get(p.id); if (h && h.dirty) sendMe(p, h); if (built) raw(p, built); if (top) raw(p, top); raw(p, text);
    if (horde && p.ws.bufferedAmount < 64 * 1024) raw(p, horde); // on a slow connection, skip an update rather than let them queue up
  }
}
// Timers on Windows run late, so look often and keep to the clock.
let due = 0; setInterval(() => { const now = Date.now(); if (now < due) return; due = Math.max(due + TICK_MS, now - TICK_MS); tick(); }, 10).unref();

function join(ws, msg) {
  const token = String(msg.token ?? '').slice(0, 64), name = String(msg.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 16); if (!token || !name) return null;
  let p = people.find((q) => q.token === token);
  if (!p && people.length >= S.maxPlayers) { ws.close(4001, 'The game is full.'); return null; }
  if (p) { const old = p.ws; p.ws = ws; clearTimeout(p.awayTimer); if (old) old.close(4000, 'Opened in another tab.'); } // a refresh puts you straight back in
  else {
    let unique = name; for (let i = 2; people.some((q) => q.name.toLowerCase() === unique.toLowerCase()); i++) unique = `${name.slice(0, 13)} ${i}`;
    // someone who left and came back gets the same life, or lack of one
    const old = game && phase() === 'playing' ? [...game.heroes.values()].find((h) => h.token === token) : null; p = { id: old ? old.id : nextId++, token, name: unique, ws, awayTimer: null }; people.push(p); broadcast({ type: 'news', text: `${p.name} joined.` });
  }
  if (phase() === 'playing') game.addPlayer(p.id, p.name).token = token; sendRoom(); if (phase() === 'playing') sendWorld(p); return p;
}
function leave(p, ws) {
  if (p.ws !== ws) return; p.ws = null; broadcast({ type: 'news', text: `${p.name} left.` });
  if (game) { const h = game.heroes.get(p.id); if (h) h.token = p.token; } if (online().length) p.awayTimer = setTimeout(() => forget(p), phase() === 'playing' ? AWAY_MS : 4000); else p.awayTimer = setTimeout(() => forget(p), phase() === 'playing' ? 8000 : 0); sendRoom();
}
function forget(p) {
  if (p.ws) return; people = people.filter((q) => q !== p); if (game) game.drop(p.id); if (!online().length) { people.forEach((q) => clearTimeout(q.awayTimer)); people = []; game = null; return; } sendRoom();
}
const ACTS = new Set(['shoot', 'reload', 'swap', 'build', 'flare', 'ready']);
function handle(p, msg) {
  const host = p === online()[0], idle = phase() !== 'playing'; if (game && ACTS.has(msg.type)) return game.act(p.id, msg);
  switch (msg.type) {
    case 'm': if (game) game.move(p.id, msg); return;
    case 'use': if (game) game.use(p.id, msg.what); return;
    case 'unuse': if (game) game.unuse(p.id); return;
    case 'upgrade': if (game) game.upgrade(p.id, msg.i); return;
    case 'map': if (host && idle && Object.hasOwn(maps, msg.map)) { map = msg.map; sendRoom(); } return;
    case 'level': if (host && idle && Object.hasOwn(S.levels, msg.level)) { level = msg.level; sendRoom(); } return;
    case 'start': if (host && idle) start(); return;
    case 'stop': if (host && !idle) game.finish(false); return;
  }
}
function connect(ws) {
  let player = null;
  ws.on('message', (data) => { let msg; try { msg = JSON.parse(data); } catch { return; } if (!msg || typeof msg !== 'object') return; if (player) { if (player.ws === ws) handle(player, msg); } else if (msg.type === 'join') player = join(ws, msg); });
  ws.on('close', () => { if (player) leave(player, ws); });
}
module.exports = (getLanUrls) => { lanUrls = () => getLanUrls().map((u) => `${u}/lastlight/`); return { serve: serveFolder(path.join(__dirname, 'public'), '/lastlight/'), connect, tick, get game() { return game; } }; };
