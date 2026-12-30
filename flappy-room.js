'use strict';
// Flap Race: everyone flies the same course at the same time.
// Each browser flies its own bird (so flapping feels instant) and reports where it is;
// this file makes the courses, passes positions around, and keeps time and score.

// ---------- Settings you may want to tweak ----------
const MAX_PLAYERS = 50;
const COUNTDOWN_MS = 3500;
const RACE_MS = 120000;         // longest a race can last
const AFTER_WINNER_MS = 25000;  // time left for the others once someone finishes
const RESULTS_MS = 7000;
const TICK_MS = 66;             // how often positions are sent out
const COIN_POINTS = 10;
const PLACE_POINTS = [1000, 800, 650, 550, 500, 450, 400, 350, 300]; // later finishers get 250
const UNFINISHED_POINTS = 200;  // times how far along the course you got

const SPACING = 330;            // distance between gates
const GROUND = 540;
const TOP_SPEED = 370;          // boosted speed, must match public/flappy.js

const rand = (min, max) => min + Math.random() * (max - min);
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

// Later rounds are longer and harder, and each course gets harder towards its end.
function makeCourse(round) {
  const level = Math.min(round - 1, 5), count = 20 + level * 2;
  const gates = [], items = [], bees = [];
  let lastY = 270;
  for (let i = 0; i < count; i++) {
    const hard = Math.min(1, level * 0.15 + (i / count) * 0.5);
    const gate = { x: 900 + i * SPACING, gap: 215 - 50 * hard, move: 0, pulse: 0, period: rand(2.6, 3.8), phase: rand(0, 6.28) };
    const roll = Math.random(), special = i < 3 ? 0 : 0.2 + 0.4 * hard;
    if (roll < special * 0.6) gate.move = 30 + 35 * hard;
    else if (roll < special) { gate.pulse = 35; gate.gap += 25; }
    const room = gate.gap / 2 + gate.move + gate.pulse / 2 + 40;
    gate.y = clamp(lastY + rand(-170, 170), room, GROUND - room);
    gates.push(gate);

    const middle = gate.x - SPACING / 2, between = (lastY + gate.y) / 2;
    const detour = () => clamp(between + (Math.random() < 0.5 ? -100 : 100), 60, GROUND - 60);
    if (i % 8 === 5) items.push({ k: 'star', x: middle, y: detour() });
    else if (i % 6 === 3) items.push({ k: 'bolt', x: middle, y: detour() });
    else if (i > 3 && Math.random() < 0.15 + 0.4 * hard) {
      bees.push({ x: middle, y: clamp(between, 140, GROUND - 140), move: rand(50, 95), period: rand(2, 3.2), phase: rand(0, 6.28) });
    } else if (i > 0) {
      for (let k = 0; k < 4; k++) items.push({ k: 'coin', x: middle - 75 + k * 50, y: lastY + (gate.y - lastY) * (k + 1) / 5 });
    }
    if (!gate.move && !gate.pulse) items.push({ k: 'coin', x: gate.x, y: gate.y });
    lastY = gate.y;
  }
  return { gates, items, bees, finish: gates.at(-1).x + 400 };
}

function createFlappyRoom(lanUrls) {
  let players = [];   // {id, token, name, score, gained, took, ws, x, y, flags, coins}
  let nextId = 1;
  const game = { phase: 'lobby', round: 0, rounds: 3, course: null, startsAt: 0, endsAt: 0, duration: 0, timer: null, ticker: null };
  // phase: lobby | countdown | playing | reveal | gameover

  const online = () => players.filter(p => p.ws);
  const host = () => online()[0];
  const inGame = () => ['countdown', 'playing', 'reveal'].includes(game.phase);
  function send(p, msg) { if (p.ws && p.ws.readyState === 1) p.ws.send(JSON.stringify(msg)); }
  function broadcast(msg) {
    const data = JSON.stringify(msg);
    for (const p of players) if (p.ws && p.ws.readyState === 1) p.ws.send(data);
  }
  const system = (text, kind = 'info') => broadcast({ type: 'chat', kind, text });

  function sendState() {
    const list = players.map(p => ({
      id: p.id, name: p.name, score: p.score, gained: p.gained, took: p.took,
      guessed: p.took != null, coins: p.coins.size, online: !!p.ws,
    }));
    for (const p of online()) {
      send(p, {
        type: 'state', mode: 'fly', you: p.id, hostId: host().id, phase: game.phase, players: list,
        drawerId: null, round: game.round, rounds: game.rounds, word: null, choices: [],
        remaining: Math.max(0, game.endsAt - Date.now()), duration: game.duration,
      });
    }
  }
  function sendCourse(p) {
    if (!game.course) return;
    send(p, { type: 'course', course: game.course, startsIn: game.startsAt - Date.now(), x: p.x, coins: [...p.coins], done: p.took != null });
  }

  function setPhase(phase, ms, onEnd) {
    clearTimeout(game.timer);
    if (phase !== 'playing') { clearInterval(game.ticker); game.ticker = null; }
    game.phase = phase;
    game.duration = ms || 0;
    game.endsAt = ms ? Date.now() + ms : 0;
    if (ms) game.timer = setTimeout(onEnd, ms);
  }

  function resetBird(p) { Object.assign(p, { x: 0, y: 270, flags: 0, gained: 0, took: null, coins: new Set() }); }

  function startGame() {
    players = online();
    for (const p of players) p.score = 0;
    game.round = 0;
    nextRace();
  }
  function nextRace() {
    if (game.round >= game.rounds) { setPhase('gameover'); return sendState(); }
    game.round++;
    game.course = makeCourse(game.round);
    game.startsAt = Date.now() + COUNTDOWN_MS;
    players.forEach(resetBird);
    setPhase('countdown', COUNTDOWN_MS, startRace);
    players.forEach(sendCourse);
    sendState();
  }
  function startRace() {
    setPhase('playing', RACE_MS, endRace);
    game.ticker = setInterval(() => {
      broadcast({ type: 'birds', list: online().map(p => [p.id, Math.round(p.x), Math.round(p.y), p.flags]) });
    }, TICK_MS);
    sendState();
  }
  function endRace() {
    if (game.phase !== 'playing') return;
    const finished = players.filter(p => p.took != null).sort((a, b) => a.took - b.took);
    for (const p of players) {
      const place = finished.indexOf(p);
      p.gained = p.coins.size * COIN_POINTS + (place >= 0 ? PLACE_POINTS[place] ?? 250
        : Math.round(UNFINISHED_POINTS * clamp(p.x / game.course.finish, 0, 1)));
      p.score += p.gained;
    }
    setPhase('reveal', RESULTS_MS, nextRace);
    sendState();
  }
  function checkAllFinished() {
    if (game.phase === 'playing' && online().every(p => p.took != null)) endRace();
  }

  function handlePosition(p, msg) {
    if (game.phase !== 'playing' || p.took != null || !Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return;
    const seconds = (Date.now() - game.startsAt) / 1000;
    p.x = clamp(msg.x, 0, seconds * TOP_SPEED + 100); // nobody can be further than a permanent boost allows
    p.y = clamp(msg.y, 0, 600);
    p.flags = msg.flags & 15;
    if (p.x < game.course.finish) return;
    p.took = Math.round(seconds * 100) / 100;
    const place = players.filter(q => q.took != null).length;
    system(`${p.name} finished ${place === 1 ? 'first' : `in place ${place}`} (${p.took}s).`, 'good');
    if (place === 1) {
      const left = Math.min(game.endsAt - Date.now(), AFTER_WINNER_MS);
      clearTimeout(game.timer);
      game.timer = setTimeout(endRace, left);
      game.endsAt = Date.now() + left;
      game.duration = left;
    }
    sendState();
    checkAllFinished();
  }

  function join(ws, msg) {
    const token = String(msg.token ?? '').slice(0, 64);
    const name = String(msg.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 16);
    if (!token || !name) return null;
    let p = players.find(q => q.token === token);
    if (!p && online().length >= MAX_PLAYERS) { ws.close(4001, 'The game is full.'); return null; }
    let unique = name;
    for (let i = 2; players.some(q => q !== p && q.name.toLowerCase() === unique.toLowerCase()); i++) unique = `${name} ${i}`;

    if (p) { // refresh or reconnect: carry on from the same spot
      const old = p.ws;
      p.ws = ws;
      p.name = unique;
      if (old) old.close(4000, 'Opened in another tab.');
      else system(`${p.name} is back.`);
    } else { // newcomers can join a race that is already running
      p = { id: nextId++, token, name: unique, score: 0, ws };
      resetBird(p);
      players.push(p);
      system(`${p.name} joined.`);
    }
    send(p, { type: 'welcome', urls: lanUrls(), names: [] });
    sendState();
    if (inGame()) sendCourse(p);
    return p;
  }

  function leave(p, ws) {
    if (p.ws !== ws) return; // already replaced by a newer connection
    p.ws = null;
    system(`${p.name} left.`);
    if (!inGame()) players = players.filter(q => q !== p);
    if (!online().length) {
      players = [];
      game.course = null;
      return setPhase('lobby');
    }
    sendState();
    checkAllFinished();
  }

  function handle(p, msg) {
    const isHost = p === host();
    switch (msg.type) {
      case 'pos': return handlePosition(p, msg);
      case 'coin': {
        const item = game.phase === 'playing' && p.took == null && Number.isInteger(msg.i) && game.course.items[msg.i];
        if (item && item.k === 'coin' && Math.abs(item.x - p.x) < 200) p.coins.add(msg.i);
        return;
      }
      case 'chat': {
        const text = String(msg.text ?? '').trim().slice(0, 120);
        if (text) broadcast({ type: 'chat', kind: 'player', from: p.name, text });
        return;
      }
      case 'settings':
        if (!isHost || inGame() || !Number.isInteger(msg.rounds) || msg.rounds < 1 || msg.rounds > 10) return;
        game.rounds = msg.rounds;
        return sendState();
      case 'start': if (isHost && !inGame()) startGame(); return;
    }
  }

  return { join, leave, handle };
}

module.exports = { createFlappyRoom, makeCourse };
