'use strict';
// Mistrees of Defence: one shared room at /empires/. The rules are in game.js, the numbers in balance.js.
const path = require('path');
const serveFolder = require('../static-files');
const B = require('./balance');
const { createGame, MAP, COUNTRIES } = require('./game');

const MAX_PLAYERS = 20;
const TICK_MS = 250;
const EMPTY_MS = 60000; // a match waits this long if everyone drops out
const COLORS = ['#ff4d5e', '#38a8ff', '#ffd02e', '#3ddc84', '#c07bff', '#ff8f2e', '#2ee6d6', '#ff7ac8', '#a8e05f', '#7d8cff',
  '#e8b27a', '#00b38a', '#ff6b35', '#9fd8ff', '#d94fd0', '#c9c400', '#5f9e6e', '#f3a6a6', '#8a6bff', '#dfe6f5'];
const PRIVATE_NEWS = new Set(['researched', 'blocked', 'held']);

const RULES = {
  type: 'rules', continents: B.continents, units: B.units, research: B.research, diseases: B.diseases, minutes: B.minutes, maxTrait: B.maxTrait,
  peaceSeconds: B.peaceSeconds, industryGain: B.industryGain, industryMax: B.industryMax, points: [0, 1, 2, 3, 4].map(B.designPoints),
  diseaseCost: [B.diseaseCost(0), B.diseaseCost(1) - B.diseaseCost(0)], maxTrades: B.maxTrades, breakFine: B.breakFine,
  fortMax: B.fortMax, fortSeconds: B.fortSeconds, breakShare: B.breakShare, falloutLoss: B.falloutLoss, falloutMost: B.falloutMost, shunGrowth: B.shunGrowth,
  invaders: Object.entries(B.invasion.kinds).map(([kind, { id, name, color }]) => ({ kind, id, name, color })),
};

let people = [], nextId = 1, emptyTimer = null;     // {id, token, name, color, pick, looking, ws}
let game = null, phase = 'lobby', minutes = 30, dev = false, last = 0, ticks = 0, landSent = 0; // lobby | playing | over

const online = () => people.filter((p) => p.ws);
const speed = () => (dev ? 1 : B.matchSeconds / (minutes * 60));
function send(p, msg) { if (p.ws && p.ws.readyState === 1) p.ws.send(JSON.stringify(msg)); }
function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const p of people) if (p.ws && p.ws.readyState === 1) p.ws.send(data);
}
const system = (text) => broadcast({ type: 'chat', text });

let lanUrls = () => [];
function sendRoom() {
  const list = people.map((p) => ({ id: p.id, name: p.name, color: p.color, pick: p.pick, online: !!p.ws, playing: !!game && game.state.players.has(p.id) }));
  for (const p of online()) {
    send(p, { type: 'room', phase, minutes, dev, you: p.id, hostId: online()[0].id, people: list, urls: lanUrls(), winners: phase === 'over' ? game.state.winners : [] });
  }
}
function sendWorld(p) { // everything a browser needs after joining
  if (!game) return;
  send(p, { type: 'land', land: game.landView() });
  sendTick([p]);
  if (phase === 'over') sendHistory([p]);
}
// The course of the match. Only once it is over: it holds everyone's income.
function sendHistory(to) {
  const msg = { type: 'history', speed: speed(), ...game.history() };
  for (const p of to) send(p, msg);
}
function sendTick(to) {
  const view = JSON.stringify({ type: 'tick', speed: phase === 'playing' ? speed() : 0, left: dev ? null : Math.max(0, (B.matchSeconds - game.state.time) / speed()), ...game.publicView() });
  for (const p of to) {
    // On a slow connection, skip an update rather than let them queue up.
    if (!p.ws || p.ws.readyState !== 1 || p.ws.bufferedAmount > 64 * 1024) continue;
    p.ws.send(view);
    const me = game.privateView(p.id);
    if (me) send(p, { type: 'me', ...me, look: p.looking ? game.lookAt(p.id, p.looking) : null });
  }
}

function news(type, data) {
  const msg = { type: 'news', news: type, ...data };
  if (PRIVATE_NEWS.has(type)) { const p = people.find((q) => q.id === data.by); if (p) send(p, msg); } else broadcast(msg);
}

function start() {
  people = online();
  const free = COUNTRIES.map((c) => c.id).filter((id) => !people.some((p) => p.pick === id));
  game = createGame({ news, dev });
  for (const p of people) {
    p.pick ||= free.splice(Math.floor(Math.random() * free.length), 1)[0];
    game.addPlayer(p.id, p.name, p.pick);
  }
  phase = 'playing';
  last = Date.now();
  landSent = 0;
  sendRoom();
  tick();
}
function tick() {
  if (phase !== 'playing') return;
  const now = Date.now();
  let dt = Math.min(2, (now - last) / 1000) * speed();
  last = now;
  if (!online().length) return; // the world holds its breath until someone is back
  for (; dt > 0.001; dt -= 0.5) game.step(Math.min(0.5, dt));
  if (game.state.landVersion !== landSent) {
    landSent = game.state.landVersion;
    broadcast({ type: 'land', land: game.landView() });
  }
  if (game.state.over) return matchOver();
  if (ticks++ % 2 === 0) sendTick(people);
}
setInterval(tick, TICK_MS);

function matchOver() {
  phase = 'over';
  sendTick(people);
  sendHistory(people);
  sendRoom();
}
function reset() {
  game = null;
  phase = 'lobby';
  people = online();
  if (!people.length) dev = false;
  for (const p of people) { p.pick = null; p.looking = null; }
}

function join(ws, msg) {
  const token = String(msg.token ?? '').slice(0, 64), name = String(msg.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 16);
  if (!token || !name) return null;
  let p = people.find((q) => q.token === token);
  if (!p && people.length >= MAX_PLAYERS) { ws.close(4001, 'The game is full.'); return null; }
  let unique = name;
  for (let i = 2; people.some((q) => q !== p && q.name.toLowerCase() === unique.toLowerCase()); i++) unique = `${name} ${i}`;
  clearTimeout(emptyTimer);
  if (p) {
    const old = p.ws;
    p.ws = ws;
    if (old) old.close(4000, 'Opened in another tab.'); else system(`${p.name} is back.`);
  } else {
    p = { id: nextId++, token, name: unique, color: COLORS.find((c) => !people.some((q) => q.color === c)), pick: null, looking: null, ws };
    people.push(p);
    system(`${p.name} joined.`);
  }
  send(p, RULES);
  sendRoom();
  sendWorld(p);
  return p;
}
function leave(p, ws) {
  if (p.ws !== ws) return; // already replaced by a newer connection
  p.ws = null;
  system(phase === 'playing' ? `${p.name} left. Their empire carries on without them.` : `${p.name} left.`);
  if (!game || !game.state.players.has(p.id)) people = people.filter((q) => q !== p);
  if (!online().length) {
    if (phase === 'playing') emptyTimer = setTimeout(reset, EMPTY_MS); else reset();
    return;
  }
  sendRoom();
}

function handle(p, msg) {
  const isHost = p === online()[0];
  switch (msg.type) {
    case 'pick': {
      if (!MAP.has(msg.id) || people.some((q) => q !== p && q.pick === msg.id)) return send(p, { type: 'problem', text: 'That country is taken.' });
      if (phase === 'lobby') { p.pick = msg.id; return sendRoom(); }
      if (phase === 'playing' && !game.state.players.has(p.id)) { // newcomers take a country nobody owns yet
        if (!game.addPlayer(p.id, p.name, msg.id)) return send(p, { type: 'problem', text: 'That country is taken.' });
        p.pick = msg.id;
        system(`${p.name} entered the match with ${MAP.get(msg.id).name}.`);
        sendRoom();
      }
      return;
    }
    case 'minutes':
      if (isHost && phase === 'lobby' && B.minutes.includes(msg.minutes)) { minutes = msg.minutes; sendRoom(); }
      return;
    case 'dev':
      if (isHost && phase === 'lobby') { dev = msg.on === true; sendRoom(); }
      return;
    case 'start': if (isHost && phase === 'lobby') start(); return;
    case 'lobby': if (isHost && phase === 'over') { reset(); sendRoom(); } return;
    case 'end': // a dev match has no time limit, so the host ends it
      if (isHost && dev && phase === 'playing') { if (!game.state.over) game.end(); matchOver(); }
      return;
    case 'invade': // dev matches have no last fifth, so the host sends the invaders
      if (isHost && dev && phase === 'playing' && Array.isArray(msg.kinds)) game.invadeNow(msg.kinds);
      return;
    case 'look':
      p.looking = MAP.has(msg.id) ? msg.id : null;
      if (game && p.looking) send(p, { type: 'look', look: game.lookAt(p.id, p.looking) });
      return;
    case 'order': {
      if (phase !== 'playing' || !msg.order || typeof msg.order !== 'object') return;
      const problem = game.order(p.id, msg.order);
      if (problem) send(p, { type: 'problem', text: problem });
      const me = game.privateView(p.id); // answer at once instead of at the next tick
      if (me) send(p, { type: 'me', ...me, look: p.looking ? game.lookAt(p.id, p.looking) : null });
      return;
    }
    case 'chat': {
      const text = String(msg.text ?? '').trim().slice(0, 160);
      if (text) broadcast({ type: 'chat', from: p.id, text });
    }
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
  lanUrls = () => getLanUrls().map((u) => `${u}/empires/`);
  return { serve: serveFolder(path.join(__dirname, 'public'), '/empires/'), connect };
};
