'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WebSocketServer } = require('ws');
const akinator = require('./akinator-engine');
const { createFlappyRoom } = require('./flappy-room');
// These games have their own pages and connections.
const OWN_PAGES = {
  sus: require('./sus-station')(lanUrls),
  barricade: require('./barricade/server')(lanUrls),
  empires: require('./empires/server')(lanUrls),
  tumble: require('./tumble/server')(lanUrls),
  tanks: require('./tanks/server')(lanUrls),
  prehunted: require('./prehunted/server')(lanUrls),
  flank: require('./flank/server')(lanUrls),
  siege: require('./siege/server')(lanUrls),
  lastlight: require('./lastlight/server')(lanUrls),
};

// ---------- Settings you may want to tweak ----------
const PORT = Number(process.env.PORT) || 3000;
const WORDS_FILE = process.env.WORDS_FILE || path.join(__dirname, 'words.txt');
const CHOICES = 3;              // words offered to the drawer
const REVEAL_MS = 5000;         // pause showing the answer between turns
const HINTS_AT = [0.5, 0.75];   // fraction of the turn at which a letter hint appears
const MAX_PLAYERS = 20;

// The two party games share turns, chat and scoring; these are the differences.
// halfTime: seconds after which a correct guess is worth half of MAX_POINTS.
const MAX_POINTS = 1000;
const MODES = {
  draw: {
    items: () => loadWords(), file: 'words.txt', noun: 'word', leader: 'drawer',
    chooseMs: 15000, rounds: 3, turnTime: 80, halfTime: 10,
    begin: name => `${name} is drawing now.`,
  },
  aki: {
    items: () => loadCharacters(), file: 'characters.txt', noun: 'character', leader: 'thinker',
    chooseMs: 45000, rounds: 2, turnTime: 180, halfTime: 30,
    begin: name => `${name} has thought of a character. Ask away!`,
  },
};
// The longer it takes, the fewer points: 1000 at once, 500 at halfTime, 250 at three times that.
const pointsFor = (seconds, halfTime) => Math.round(MAX_POINTS * halfTime / (halfTime + seconds));

// ---------- Words ----------
const normalize = s => s.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
let lastGoodWords = [];

// Re-read for every turn, so edits to words.txt apply without a restart.
function loadWords() {
  try {
    const seen = new Set();
    const words = [];
    for (const line of fs.readFileSync(WORDS_FILE, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
      const word = line.trim().replace(/\s+/g, ' ');
      const key = normalize(word);
      if (word.startsWith('#') || !key || seen.has(key)) continue;
      seen.add(key);
      words.push(word);
    }
    if (words.length) lastGoodWords = words;
    else console.warn('words.txt has no words in it.');
  } catch (err) {
    console.warn(`Could not read ${WORDS_FILE}: ${err.message}`);
  }
  return lastGoodWords;
}

let lastGoodCharacters = [];
function loadCharacters() {
  try {
    const names = akinator.load().characters.map(c => c.name);
    if (names.length) lastGoodCharacters = names;
  } catch (err) {
    console.warn(`Could not read characters.txt: ${err.message}`);
  }
  return lastGoodCharacters;
}

// ---------- Matching character names ----------
const tokens = s => s.normalize('NFD').toLowerCase().replace(/\p{M}|['’.]/gu, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// "Tom (Tom and Jerry)" is answered by "Tom"; "Virat Kohli" by "Kohli".
const shortName = name => name.replace(/\(.*?\)/g, ' ').trim() || name;
function nameMatches(text, name) {
  const guess = normalize(text), last = tokens(shortName(name)).at(-1) || '';
  return guess === normalize(name) || guess === normalize(shortName(name)) || (last.length >= 4 && guess === last);
}
// "Is it Batman?" is a guess, not a question.
function questionNames(text, name) {
  const bare = text.replace(/^\s*(is|are|am)\s+(it|he|she|this|they|you|(your|the)\s+character)\s+/i, '');
  if (nameMatches(bare, name)) return true;
  const full = tokens(shortName(name));
  return full.join('').length >= 4 && ` ${tokens(text).join(' ')} `.includes(` ${full.join(' ')} `);
}

// ---------- Rooms: one per party game ----------
function createRoom(mode) {
  const cfg = MODES[mode];

  function pickChoices() {
    const all = cfg.items();
    let pool = all.filter(w => !game.used.has(normalize(w)));
    if (pool.length < CHOICES) { game.used.clear(); pool = all.slice(); }
    const out = [];
    while (out.length < CHOICES && pool.length) {
      out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
    return out;
  }

  let players = [];   // {id, token, name, score, gained, guessed, ws}
  let nextId = 1;
  const game = {
    phase: 'lobby',   // lobby | choosing | playing | reveal | gameover
    rounds: cfg.rounds, turnTime: cfg.turnTime, round: 0,
    drawerId: null, word: null, choices: [], revealed: new Set(),
    drawn: new Set(), used: new Set(), ops: [], endsAt: 0, duration: 0, startedAt: 0, timers: [],
    questions: [], nextQuestion: 1,   // Akinator only: {id, by, from, text, answer}
  };

  const online = () => players.filter(p => p.ws);
  const drawer = () => players.find(p => p.id === game.drawerId);
  const host = () => online()[0];
  const knowsWord = p => p.id === game.drawerId || p.guessed;
  const inGame = () => ['choosing', 'playing', 'reveal'].includes(game.phase);

  function send(p, msg) { if (p.ws && p.ws.readyState === 1) p.ws.send(JSON.stringify(msg)); }
  function broadcast(msg, filter = () => true) { for (const p of players) if (filter(p)) send(p, msg); }
  const system = (text, kind = 'info') => broadcast({ type: 'chat', kind, text });

  function maskedWord() {
    return Array.from(game.word)
      .map((c, i) => (/[\p{L}\p{N}]/u.test(c) && !game.revealed.has(i) ? '_' : c)).join('');
  }

  function sendState() {
    const list = players.map(p => ({
      id: p.id, name: p.name, score: p.score, gained: p.gained, took: p.took, guessed: p.guessed, online: !!p.ws,
    }));
    for (const p of online()) {
      let word = null;
      if (game.phase === 'reveal') word = game.word;
      // Only people who know the word ever receive it; everyone else gets blanks.
      if (game.phase === 'playing') {
        // Akinator shows the blanks only once the first hint is due.
        word = knowsWord(p) ? game.word : mode === 'draw' || game.revealed.size ? maskedWord() : null;
      }
      send(p, {
        type: 'state', mode, you: p.id, hostId: host()?.id, phase: game.phase, players: list,
        drawerId: game.drawerId, round: game.round, rounds: game.rounds, turnTime: game.turnTime,
        remaining: Math.max(0, game.endsAt - Date.now()), duration: game.duration, word,
        choices: game.phase === 'choosing' && p.id === game.drawerId ? game.choices : [],
      });
    }
  }

  function clearTimers() { game.timers.forEach(clearTimeout); game.timers = []; }
  function setPhase(phase, ms, onEnd) {
    clearTimers();
    game.phase = phase;
    game.endsAt = ms ? Date.now() + ms : 0;
    game.duration = ms || 0;
    if (ms) game.timers.push(setTimeout(onEnd, ms));
  }
  function clearCanvas() { game.ops = []; broadcast({ type: 'ops', ops: [] }); }

  function startGame() {
    if (online().length < 2) return system('You need at least 2 players to start.', 'warn');
    if (!cfg.items().length) return system(`Nothing to play with. Add some lines to ${cfg.file} first.`, 'warn');
    players = online();
    for (const p of players) p.score = p.gained = 0;
    game.round = 1;
    game.drawn.clear();
    nextTurn();
  }

  function nextTurn() {
    if (online().length < 2) return endGame('Not enough players left.');
    let next = online().find(p => !game.drawn.has(p.id));
    if (!next) {
      if (game.round >= game.rounds) return endGame();
      game.round++;
      game.drawn.clear();
      next = online()[0];
    }
    game.drawn.add(next.id);
    game.drawerId = next.id;
    game.word = null;
    game.revealed.clear();
    for (const p of players) { p.guessed = false; p.gained = 0; p.took = null; }
    game.questions = [];
    sendQuestions();
    game.choices = pickChoices();
    clearCanvas();
    setPhase('choosing', cfg.chooseMs, () => chooseWord(game.choices[0]));
    sendState();
  }

  function chooseWord(word) {
    if (game.phase !== 'choosing' || !word) return;
    game.word = word;
    game.used.add(normalize(word));
    const ms = game.turnTime * 1000;
    game.startedAt = Date.now();
    setPhase('playing', ms, () => endTurn("Time's up!"));
    for (const f of HINTS_AT) game.timers.push(setTimeout(revealLetter, ms * f));
    system(cfg.begin(drawer().name));
    sendQuestions();
    sendState();
  }

  function revealLetter() {
    const letters = Array.from(game.word);
    const hidden = letters.map((_, i) => i)
      .filter(i => /[\p{L}\p{N}]/u.test(letters[i]) && !game.revealed.has(i));
    if (hidden.length <= 2) return; // never give away very short words
    game.revealed.add(hidden[Math.floor(Math.random() * hidden.length)]);
    sendState();
  }

  function endTurn(reason) {
    if (game.phase !== 'playing') return;
    const d = drawer();
    const guessers = players.filter(p => p.id !== game.drawerId && (p.ws || p.guessed));
    if (d && guessers.length) {
      // The drawer or thinker earns the average of what the guessers earned.
      d.gained = Math.round(guessers.reduce((sum, p) => sum + p.gained, 0) / guessers.length);
      d.score += d.gained;
    }
    system(`${reason} The ${cfg.noun} was "${game.word}".`);
    setPhase('reveal', REVEAL_MS, nextTurn);
    sendState();
  }

  function endGame(reason) {
    if (reason) system(reason, 'warn');
    setPhase('gameover');
    game.drawerId = null;
    game.word = null;
    sendState();
  }

  function checkAllGuessed() {
    if (game.phase !== 'playing') return;
    const guessers = online().filter(p => p.id !== game.drawerId);
    if (guessers.length && guessers.every(p => p.guessed)) endTurn('Everyone got it!');
  }

  // True when the strings differ by a single typo.
  function isClose(a, b) {
    if (Math.abs(a.length - b.length) > 1 || b.length < 4) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    const [x, y] = [a.slice(i), b.slice(i)];
    return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) ||
      (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
  }

  function correctGuess(p) {
    const seconds = (Date.now() - game.startedAt) / 1000;
    p.guessed = true;
    p.took = Math.round(seconds * 10) / 10;
    p.gained = pointsFor(seconds, cfg.halfTime);
    p.score += p.gained;
    system(`${p.name} guessed the ${cfg.noun} in ${p.took}s! +${p.gained}`, 'good');
    sendState();
    checkAllGuessed();
  }

  // ---------- Akinator questions ----------
  const ANSWERS = ['Yes', 'No', 'Sort of', "Don't know"];
  const MEANS = { Yes: 'yes', No: 'no', 'Sort of': 'probably', "Don't know": 'unknown' };
  // Based only on answers everyone can see, so suggestions never give the character away.
  function suggestions() {
    if (mode !== 'aki' || game.phase !== 'playing') return [];
    const known = game.questions.filter(q => q.tag);
    try {
      return akinator.suggest(known.filter(q => q.answer).map(q => [q.tag, MEANS[q.answer]]), known.map(q => q.tag), 5);
    } catch (err) {
      console.warn(`Could not read characters.txt: ${err.message}`);
      return [];
    }
  }
  function sendQuestions(to) {
    const msg = {
      type: 'questions', suggestions: suggestions(),
      list: game.questions.map(({ id, by, from, text, answer }) => ({ id, by, from, text, answer })),
    };
    if (to) send(to, msg); else broadcast(msg);
  }
  function handleAsk(p, msg) {
    if (mode !== 'aki' || game.phase !== 'playing' || knowsWord(p)) return;
    // A tapped suggestion arrives as a tag; its wording comes from characters.txt.
    const picked = msg.tag ? suggestions().find(q => q.tag === msg.tag) : null;
    if (msg.tag && !picked) return; // someone else just asked it
    const text = picked ? picked.text : String(msg.text ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
    if (!text) return;
    if (!picked && questionNames(text, game.word)) return correctGuess(p);
    if (game.questions.some(q => q.by === p.id && !q.answer)) {
      return send(p, { type: 'chat', kind: 'warn', text: 'Wait for an answer to your last question first.' });
    }
    if (game.questions.length >= 200) return;
    game.questions.push({ id: game.nextQuestion++, by: p.id, from: p.name, text, tag: picked?.tag, answer: null });
    sendQuestions();
  }
  function handleAnswer(p, msg) {
    const q = game.questions.find(x => x.id === msg.id);
    if (game.phase !== 'playing' || p.id !== game.drawerId || !q || !ANSWERS.includes(msg.answer)) return;
    q.answer = msg.answer; // may be changed later, in case of a misclick
    sendQuestions();
  }

  function handleChat(p, raw) {
    const text = String(raw ?? '').trim().slice(0, 120);
    if (!text) return;
    const msg = { type: 'chat', kind: 'player', from: p.name, text };
    if (game.phase !== 'playing') return broadcast(msg);
    // People who know the word can only talk to each other, so they can't spoil it.
    if (knowsWord(p)) return broadcast({ ...msg, kind: 'secret' }, knowsWord);

    const guess = normalize(text);
    const answer = normalize(game.word);
    if (mode === 'aki' ? nameMatches(text, game.word) : guess === answer) return correctGuess(p);
    if (isClose(guess, answer)) {
      send(p, msg);
      return send(p, { type: 'chat', kind: 'warn', text: `"${text}" is very close!` });
    }
    broadcast(msg);
  }

  // ---------- Drawing ----------
  const num = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
  const validColor = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  const validPoints = a => Array.isArray(a) && a.length >= 2 && a.length <= 2000 &&
    a.length % 2 === 0 && a.every(v => num(v, -2000, 3000));

  function handleDraw(p, op) {
    if (mode !== 'draw' || game.phase !== 'playing' || p.id !== game.drawerId || !op) return;
    const last = game.ops[game.ops.length - 1];
    let clean;
    if (op.k === 'stroke' && validColor(op.color) && num(op.size, 1, 80) && validPoints(op.pts)) {
      clean = { k: 'stroke', color: op.color, size: op.size, pts: op.pts };
      game.ops.push({ ...clean, pts: op.pts.slice() });
    } else if (op.k === 'more' && last?.k === 'stroke' && validPoints(op.pts)) {
      clean = { k: 'more', pts: op.pts };
      last.pts.push(...op.pts);
    } else if (op.k === 'fill' && validColor(op.color) && num(op.x, 0, 799) && num(op.y, 0, 599)) {
      clean = { k: 'fill', color: op.color, x: op.x, y: op.y };
      game.ops.push(clean);
    } else if (op.k === 'clear') {
      clean = { k: 'clear' };
      game.ops.push(clean);
    } else if (op.k === 'undo') {
      clean = { k: 'undo' };
      game.ops.pop();
    } else return;
    broadcast({ type: 'draw', op: clean }, q => q !== p);
  }

  // ---------- Connections ----------
  function join(ws, msg) {
    const token = String(msg.token ?? '').slice(0, 64);
    const name = String(msg.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 16);
    if (!token || !name) return null;

    let p = players.find(q => q.token === token);
    if (!p && online().length >= MAX_PLAYERS) {
      ws.close(4001, 'The game is full.');
      return null;
    }
    const taken = n => players.some(q => q !== p && q.name.toLowerCase() === n.toLowerCase());
    let unique = name;
    for (let i = 2; taken(unique); i++) unique = `${name} ${i}`;

    if (p) { // refresh or reconnect: keep the score
      const old = p.ws;
      p.ws = ws;
      p.name = unique;
      if (old) old.close(4000, 'Opened in another tab.');
      else system(`${p.name} is back.`);
    } else {
      p = { id: nextId++, token, name: unique, score: 0, gained: 0, took: null, guessed: false, ws };
      players.push(p);
      system(`${p.name} joined.`);
    }
    send(p, { type: 'welcome', urls: lanUrls(), names: mode === 'aki' ? loadCharacters().map(shortName) : [] });
    send(p, { type: 'ops', ops: game.ops });
    sendQuestions(p);
    sendState();
    return p;
  }

  function leave(p, ws) {
    if (p.ws !== ws) return; // already replaced by a newer connection
    p.ws = null;
    system(`${p.name} left.`);
    if (!inGame()) players = players.filter(q => q !== p);
    if (!online().length) {
      clearTimers();
      players = [];
      Object.assign(game, { phase: 'lobby', drawerId: null, word: null, ops: [], questions: [], endsAt: 0 });
      return;
    }
    if (inGame() && online().length < 2) return endGame('Not enough players left.');
    if (p.id === game.drawerId) {
      if (game.phase === 'choosing') return nextTurn();
      if (game.phase === 'playing') return endTurn(`The ${cfg.leader} left.`);
    }
    checkAllGuessed();
    sendState();
  }

  function handle(p, msg) {
    const isHost = p === host();
    switch (msg.type) {
      case 'chat': return handleChat(p, msg.text);
      case 'draw': return handleDraw(p, msg.op);
      case 'ask': return handleAsk(p, msg);
      case 'answer': return handleAnswer(p, msg);
      case 'choose': {
        if (p.id !== game.drawerId) return;
        if (mode === 'draw' || msg.text == null) return chooseWord(game.choices[msg.index]);
        const own = String(msg.text).trim().replace(/\s+/g, ' ').slice(0, 40);
        if (normalize(shortName(own))) chooseWord(own);
        return;
      }
      case 'settings':
        if (!isHost || inGame()) return;
        if (Number.isInteger(msg.rounds) && num(msg.rounds, 1, 10)) game.rounds = msg.rounds;
        if (Number.isInteger(msg.turnTime) && num(msg.turnTime, 20, 600)) game.turnTime = msg.turnTime;
        return sendState();
      case 'start': if (isHost && !inGame()) startGame(); return;
    }
  }

  return { join, leave, handle };
}
const rooms = { draw: createRoom('draw'), aki: createRoom('aki'), fly: createFlappyRoom(lanUrls) };

// ---------- Web server ----------
const FILES = {
  '/': ['index.html', 'text/html'],
  '/akinator.js': ['akinator.js', 'text/javascript'],
  '/client.js': ['client.js', 'text/javascript'],
  '/flappy.js': ['flappy.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'],
};
function akinatorApi(req, res, action) {
  // Requiring JSON stops other websites from posting here through a player's browser.
  if (!/^application\/json/.test(req.headers['content-type'] || '')) { res.writeHead(415); return res.end(); }
  let body = '';
  req.setEncoding('utf8');
  req.on('data', d => { body += d; if (body.length > 20000) req.destroy(); });
  req.on('end', () => {
    let status = 200, out;
    try { out = action(Object(JSON.parse(body))); } catch (err) {
      console.warn(`Akinator: ${err.message}`);
      status = 500;
      out = { type: 'error', text: 'Something went wrong. Check characters.txt on the host PC.' };
    }
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(out));
  });
}
const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/akinator/next') return akinatorApi(req, res, akinator.next);
  if (req.method === 'POST' && req.url === '/akinator/teach') return akinatorApi(req, res, akinator.teach);
  const address = req.url.split('?')[0];
  const folder = address.split('/')[1];
  if (Object.hasOwn(OWN_PAGES, folder)) {
    if (address !== `/${folder}`) return OWN_PAGES[folder].serve(req, res);
    res.writeHead(302, { Location: `/${folder}/` });
    return res.end();
  }
  const file = FILES[address];
  if (!file) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(path.join(__dirname, 'public', file[0]), (err, data) => {
    if (err) { res.writeHead(500); return res.end('Error'); }
    res.writeHead(200, { 'Content-Type': `${file[1]}; charset=utf-8`, 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });
wss.on('error', () => {}); // reported by the http server handler below
wss.on('connection', (ws, req) => {
  let player = null, room = null;
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  for (const [folder, game] of Object.entries(OWN_PAGES)) if (req.url === `/${folder}/ws`) return game.connect(ws);
  ws.on('message', data => {
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    if (!player) {
      if (msg.type !== 'join') return;
      room = Object.hasOwn(rooms, msg.mode) ? rooms[msg.mode] : rooms.draw;
      player = room.join(ws, msg);
      return;
    }
    if (player.ws === ws) room.handle(player, msg);
  });
  ws.on('close', () => { if (player) room.leave(player, ws); });
});
// Drop phones that went to sleep or lost Wi-Fi.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 15000);

function lanUrls() {
  // Home Wi-Fi addresses first; virtual adapters (VPNs, VMs) usually use other ranges.
  const rank = a => (a.startsWith('192.168.') ? 0 : a.startsWith('10.') ? 1 : 2);
  return Object.entries(os.networkInterfaces())
    .filter(([name]) => !/vethernet|virtualbox|vmware|docker/i.test(name))
    .flatMap(([, addrs]) => addrs)
    .filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
    .sort((a, b) => rank(a.address) - rank(b.address))
    .map(a => `http://${a.address}:${PORT}`);
}

server.on('error', err => {
  console.error(err.code === 'EADDRINUSE'
    ? `Port ${PORT} is already in use. Is the game already running?` : err.message);
  process.exit(1);
});
server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  ${loadWords().length} words and ${loadCharacters().length} characters loaded`);
  console.log(`\n  On this PC:     http://localhost:${PORT}`);
  for (const url of lanUrls()) console.log(`  Friends (LAN):  ${url}`);
  console.log('\n  Press Ctrl+C to stop.\n');
});
