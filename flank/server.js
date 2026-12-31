'use strict';
// Flank-T: one shared room at /flank/. The rules are in game.js, the numbers in public/shared.js.
const path = require('path');
const serveFolder = require('../static-files');
const { S, MAPS, T } = require('./public/shared');
const { createGame, DT } = require('./game');

const TICK_MS = 10, SEND_MS = 30; // Windows rounds timers up, so ask for a little more often than needed
const AWAY_MS = 10000; // someone who drops out mid-match may come back within this time
const MOST_STEPS = 20;  // how far a player's steps may run ahead after a hiccup

// people: {id, token, name, side, ws, awayTimer, steps: [[direction, fire, repair]], ack, budget}
let people = [], nextId = 1, game = null, last = 0, sentAt = 0, owed = 0, ticks = 0, events = [], scoreText = '', revealed = false;
let choice = { mode: 'teams', map: -1, minutes: S.minutes[1], goal: S.goals[0] }; // map -1: surprise me
let lanUrls = () => [];
const online = () => people.filter((p) => p.ws);
const phase = () => (!game ? 'lobby' : game.over ? 'over' : 'playing');
const raw = (p, text) => { if (p.ws && p.ws.readyState === 1) p.ws.send(text); };
const send = (p, msg) => raw(p, JSON.stringify(msg));
function broadcast(msg) { const text = JSON.stringify(msg); for (const p of people) raw(p, text); }
const round = (v) => +v.toFixed(3);

function sendRoom() {
  const list = people.map((p) => ({ id: p.id, name: p.name, side: p.side, online: !!p.ws, playing: !!game && game.tanks.has(p.id) }));
  for (const p of online()) send(p, { type: 'room', phase: phase(), you: p.id, hostId: online()[0].id, ...choice, people: list, urls: lanUrls(), results: game && game.results });
}
const who = () => [...game.tanks.values()].map((t) => [t.id, t.name, t.side, t.away ? 1 : 0]);
const scores = () => ({ type: 'score', sides: game.sides.map((s) => [s.stores, s.kills]), tanks: [...game.tanks.values()].map((t) => [t.id, t.kills, t.stores, t.alive ? 0 : round(t.backAt)]) });
function sendWorld(p) {
  const { world: w } = game;
  p.steps = []; p.ack = 0; p.budget = 0;
  // In a match with building, nobody is told what the other team has hidden: during the building all of it, later the disguised store.
  const side = game.tanks.get(p.id)?.side ?? null, base = [...w.base], mask = [...w.mask];
  if (game.building) base.forEach((k, i) => { const x = i % w.w; if (side == null || (side ? x < w.w / 2 : x >= w.w / 2)) base[i] = mask[i] = 0; });
  else for (const s of w.stores) if (game.secret(s, side)) for (let y = s.y / 8; y < (s.y + s.size) / 8; y++) for (let x = s.x / 8; x < (s.x + s.size) / 8; x++) { base[y * w.w + x] = s.hide; mask[y * w.w + x] = 15; }
  send(p, {
    type: 'world', now: round(game.time), mode: game.mode, map: game.map, players: w.players, goal: game.goal, seconds: game.seconds, sudden: game.sudden,
    build: game.build, base: game.build ? base.join('') : undefined, mask: mask.map((m) => m.toString(16)).join(''), soon: [...game.soon],
    stores: w.stores.map((s) => (game.secret(s, side) ? { secret: true, hp: S.store, up: true, gone: false, backAt: 0, safeUntil: 0 } : { x: s.x, y: s.y, size: s.size, hide: s.hide, known: s.known, hp: s.hp, up: s.up, gone: s.gone, backAt: round(s.backAt), safeUntil: round(s.safeUntil) })),
    shells: [...game.shells.values()].map((s) => ({ id: s.id, by: s.by, x: round(s.x), y: round(s.y), d: s.dir, v: s.v })),
    ults: [...game.tanks.values()].filter((t) => t.ult).map((t) => [t.id, t.ult, round(t.ultUntil)]), who: who(),
  });
  send(p, scores());
  if (game.building) { sendPlan(p); sendReady(); }
}
// What your own team has built so far: a digit for each block
function sendPlan(p) {
  const t = game.tanks.get(p.id); if (!t) return;
  const { world: w } = game, s = w.stores[t.side]; let tiles = '';
  for (let y = 0; y < w.H; y++) for (let x = 0; x < w.W; x++) tiles += (x < w.W / 2 ? 0 : 1) === t.side ? w.base[y * 2 * w.w + x * 2] : 0;
  send(p, { type: 'plan', tiles, left: game.plans[t.side].left, store: [s.x / T, s.y / T], hide: s.hide });
}
const builders = () => people.filter((p) => p.ws && game.tanks.has(p.id));
function sendReady() { broadcast({ type: 'ready', ids: builders().filter((p) => p.ready).map((p) => p.id), of: builders().length }); }
function checkReady() {
  if (!game || !game.building) return;
  if (builders().length && builders().every((p) => p.ready)) game.battle(); else sendReady();
}

function start() {
  people = online();
  if (people.length < S.minPlayers || (choice.mode === 'alone' && people.length > S.maxAlone)) return;
  if (choice.mode !== 'alone') { // never two teams of very different sizes
    for (;;) {
      const a = people.filter((p) => p.side === 0), b = people.filter((p) => p.side === 1), [big, side] = a.length > b.length ? [a, 1] : [b, 0];
      if (Math.abs(a.length - b.length) < 2) break;
      big[big.length - 1].side = side;
    }
  }
  events = []; scoreText = ''; owed = 0;
  const map = choice.map >= 0 ? choice.map : Math.floor(Math.random() * MAPS.length);
  let next = null; next = createGame({
    mode: choice.mode === 'alone' ? 'alone' : 'teams', build: choice.mode === 'build', map, goal: choice.goal, seconds: choice.minutes * 60,
    tanks: people.map((p, i) => ({ id: p.id, name: p.name, side: choice.mode === 'alone' ? i : p.side })),
    emit: (type, d) => { if (type === 'battle') revealed = true; else if (game === next) events.push([type, d]); },
  });
  game = next; last = performance.now(); revealed = false;
  people.forEach((p) => { p.ready = false; });
  sendRoom();
  people.forEach(sendWorld);
}

function tick() {
  if (!game || game.over) return;
  const clock = performance.now(), dt = Math.min(0.25, (clock - last) / 1000);
  last = clock; owed += dt;
  for (const p of people) {
    p.budget = Math.min(MOST_STEPS, p.budget + dt * 60);
    let fire = false, repair = false, n = 0;
    while (p.steps.length && p.budget >= 1) {
      const [d, f, r] = p.steps.shift();
      p.budget--; p.ack++; n++;
      fire ||= f; repair = r;
      game.drive(p.id, d);
    }
    if (n) game.hold(p.id, fire, repair);
  }
  for (; owed >= DT && !game.over; owed -= DT) game.step();
  if (clock - sentAt < SEND_MS && !game.over) return;
  sentAt = clock; ticks++;
  if (revealed) { revealed = false; events = []; people.forEach(sendWorld); return; }
  if (game.building && ticks % 2) game.plans.forEach((plan, side) => { if (plan.dirty) { plan.dirty = false; people.filter((p) => game.tanks.get(p.id)?.side === side).forEach(sendPlan); } });

  const now = round(game.time);
  if (events.length) { broadcast({ type: 'e', at: now, l: events }); events = []; }
  if (game.changed.size) { broadcast({ type: 'w', l: [...game.changed].flat() }); game.changed.clear(); }
  if (ticks % 3 === 0 || game.over) { const text = JSON.stringify(scores()); if (text !== scoreText) { scoreText = text; for (const p of people) raw(p, text); } }
  const text = `{"type":"s","now":${now},"t":${JSON.stringify(game.snapshot().map(([id, x, y, ...more]) => [id, Math.round(x), Math.round(y), ...more]))}`;
  for (const p of people) {
    // On a slow connection, skip an update rather than let them queue up.
    if (!p.ws || p.ws.readyState !== 1 || p.ws.bufferedAmount > 16 * 1024) continue;
    const t = game.tanks.get(p.id);
    raw(p, t ? `${text},"y":${JSON.stringify([p.ack, t.x, t.y, t.dir, t.slide, t.alive ? 1 : 0, t.moved])}}` : text + '}');
  }
  if (game.over) sendRoom();
}
setInterval(tick, TICK_MS).unref();

const smaller = () => (people.filter((p) => p.side === 0).length > people.filter((p) => p.side === 1).length ? 1 : 0);
function join(ws, msg) {
  const token = String(msg.token ?? '').slice(0, 64), name = String(msg.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 12);
  if (token.length < 16 || !name) return null;
  let p = people.find((q) => q.token === token);
  if (!p && online().length >= S.maxPlayers) { ws.close(4001, 'The game is full.'); return null; }
  if (p) { // refresh or reconnect: straight back into the same tank
    const old = p.ws;
    p.ws = ws;
    clearTimeout(p.awayTimer);
    if (old) old.close(4000, 'Opened in another tab.');
  } else {
    let unique = name;
    for (let i = 2; people.some((q) => q.name.toLowerCase() === unique.toLowerCase()); i++) unique = `${name.slice(0, 9)} ${i}`;
    p = { id: nextId++, token, name: unique, side: smaller(), ws, awayTimer: null, steps: [], ack: 0, budget: 0 };
    people.push(p);
    broadcast({ type: 'news', text: `${p.name} joined` });
    if (phase() === 'playing' && game.mode === 'teams') { // latecomers join the smaller team; alone, they watch until the next match
      const size = (side) => [...game.tanks.values()].filter((t) => t.side === side && !t.away).length;
      p.side = size(0) > size(1) ? 1 : 0;
      game.addTank({ id: p.id, name: p.name, side: p.side });
      broadcast({ type: 'who', who: who() });
    }
  }
  sendRoom();
  if (game && !game.over) sendWorld(p);
  return p;
}
function leave(p, ws) {
  if (p.ws !== ws) return; // already replaced by a newer connection
  p.ws = null; p.steps = [];
  if (game) game.hold(p.id, false, false);
  checkReady();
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
  broadcast({ type: 'news', text: `${p.name} left` });
  if (phase() === 'playing' && game.tanks.has(p.id)) { game.leave(p.id); broadcast({ type: 'who', who: who() }); }
  sendRoom();
}
function handle(p, msg) {
  if (msg.type === 'i') { // steps: one digit each, 0 to 3 for a direction and 4 for standing still
    if (typeof msg.s !== 'string' || !game || msg.g !== p.ack + p.steps.length) return; // left over from before a refresh or an earlier match
    for (const c of msg.s.slice(0, 60)) p.steps.push([c >= '0' && c <= '4' ? +c : 4, !!msg.f, !!msg.r]);
    while (p.steps.length > 60) { p.steps.shift(); p.ack++; }
    return;
  }
  if (phase() === 'playing') {
    if (!game.building || !game.tanks.has(p.id)) return;
    if (msg.type === 'place' && Array.isArray(msg.l)) for (const at of msg.l.slice(0, 40)) { const why = Array.isArray(at) && game.place(p.id, at[0], at[1], msg.k); if (why) { send(p, { type: 'no', text: why }); break; } }
    if (msg.type === 'disguise') game.disguise(p.id, msg.k);
    if (msg.type === 'ready') { p.ready = !!msg.on; checkReady(); }
    return;
  }
  if (msg.type === 'side' && (msg.side === 0 || msg.side === 1)) { p.side = msg.side; return sendRoom(); }
  if (p !== online()[0]) return;
  if (msg.type === 'start') return start();
  if (msg.type === 'shuffle') { [...people].map((q) => [Math.random(), q]).sort((a, b) => a[0] - b[0]).forEach(([, q], i) => { q.side = i % 2; }); return sendRoom(); }
  if (msg.type !== 'choose') return;
  if (msg.mode === 'teams' || msg.mode === 'alone' || msg.mode === 'build') choice.mode = msg.mode;
  if (Number.isInteger(msg.map) && msg.map >= -1 && msg.map < MAPS.length) choice.map = msg.map;
  if (S.minutes.includes(msg.minutes)) choice.minutes = msg.minutes;
  if (S.goals.includes(msg.goal)) choice.goal = msg.goal;
  sendRoom();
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
  lanUrls = () => getLanUrls().map((u) => `${u}/flank/`);
  return { serve: serveFolder(path.join(__dirname, 'public'), '/flank/'), connect, tick };
};
