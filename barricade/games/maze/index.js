'use strict';
// Barricade — race your pawn across the board while blocking opponents with walls.
const L = require('../../public/games/maze/logic.js');

const COLORS = ['#f43f5e', '#3b82f6', '#22c55e', '#f59e0b', '#a855f7', '#14b8a6', '#ec4899', '#f97316', '#06b6d4', '#84cc16', '#eab308', '#6366f1'];

class MazeGame {
  static meta = {
    id: 'maze',
    name: 'Barricade',
    icon: '🧱',
    tagline: 'Race to the crown. Block their path.',
    genre: 'Strategy board game',
    tags: ['👑 Reach the crown', '🧠 Strategy', '🤖 vs Computer'],
    description:
      'Race your pawn to the 👑 crown in the middle of the board while placing walls to slow your rivals down — just never trap anyone completely. 2 to 6 players, or play the computer.',
    minPlayers: 1,
    maxPlayers: 8,
    rules: {
      overview: 'A turn-based strategy race. Everyone starts in their own corner of the board and races to the 👑 crown in the centre, placing bricks (walls) to make rivals take the long way around. The board has one corner per player: a triangle for 3, square for 2 or 4, pentagon for 5 and hexagon for 6.',
      goal: 'Be the first to move your pawn onto the 👑 crown. (In the “Cross the board” mode the board is a plain square and the goal is the opposite edge, marked with your color.)',
      howToPlay: [
        'The host chooses the goal (👑 Reach the crown, or ↕ Cross the board), 2 to 6 players, how many bricks (barricades) each player gets, the computer difficulty, a turn timer, and whether it’s a local game on one device. Empty seats are filled by computer players.',
        'Everyone plays anonymously — names are replaced by a random tag like anon(482). Your own pawn is marked with ★, and the board is turned so your corner is at the bottom.',
        'The board is a flat grid of squares cut into the shape (a square, triangle, pentagon or hexagon) with the 👑 crown square in the middle. Every pawn starts at its own corner on a square tinted in its colour — always the same number of steps from the crown, so the race is fair.',
        'On your turn do ONE thing: move your pawn one square (up, down, left or right), OR place a brick wall.',
        'Walls are two squares long and go in the grooves between squares, horizontally or vertically — including right next to the crown to guard an entrance. Pawns cannot pass through walls. Your walls are drawn in your color.',
        'Bricks per player: the host picks 3, 5, 8, 10, 12, 15 or 20 each, or leaves it on Automatic. Automatic — Crown race: 10 (2 players), 8 (3), 6 (4), 5 (5), 5 (6). Cross the board: 10 (2), 7 (3), 5 (4), 6 (5), 5 (6). The sidebar shows how many bricks everyone has left.',
        'Walls may not overlap or cross another wall, and you may never completely block any player from reaching the crown — there must always be at least one way in.',
        'Jumping: if another pawn is right next to you, you can jump straight over it. If a wall or the board edge is behind that pawn, you may step to either side of it instead.',
        'If the turn timer runs out, your pawn automatically takes one step along its shortest route.',
        'The first pawn to reach the crown wins!',
      ],
      controls: [
        ['Click a glowing square', 'Move your pawn there'],
        ['Hover between squares', 'Preview a wall (green = allowed, red = not allowed)'],
        ['Click between squares', 'Place the wall'],
        ['R', 'Rotate the wall direction while previewing (at the corners)'],
        ['Phone', 'Tap a glowing square to move · tap between squares to preview a wall, tap again to place it'],
      ],
      scoring: [
        'The winner gets +1 point on the room scoreboard.',
        '“Steps to goal” next to each player shows their current shortest route — use it to judge who is ahead.',
      ],
      tips: [
        'Don’t spend all your walls early — they are most powerful when an opponent is close to winning.',
        'Few bricks (3–5) make a fast race; many bricks (15–20) make a slow, tactical maze-building game.',
        'A wall that makes your opponent’s route much longer but yours not at all is a great wall.',
        'In the crown race everyone heads for the same square — walls near the crown slow down several rivals at once, but you need a way in too!',
        'Watch out for long corridors of walls: they can be used against you too!',
        'Computer levels: Easy makes mistakes, Medium plays solid moves, Hard looks several moves ahead.',
      ],
    },
  };

  constructor(room) {
    this.room = room;
    this.settings = { mode: 'crown', players: 2, bricks: 0, level: 2, timer: 60, local: false };
    this.phase = 'lobby';
    this.board = null;
    this.seats = [];
    this.turn = 0;
    this.timer = null;
    this.turnEndsAt = 0;
    this.lastMove = null;
    this.winner = null;
    this.moveCount = 0;
  }

  destroy() {
    clearTimeout(this.timer);
  }

  updateSettings(s) {
    if (this.phase === 'playing') return;
    const st = this.settings;
    { const n = Number(s.players); if (Number.isInteger(n) && n >= L.MIN_PLAYERS && n <= L.MAX_PLAYERS) st.players = n; }
    if (L.MODES.includes(s.mode)) st.mode = s.mode;
    if ([1, 2, 3].includes(Number(s.level))) st.level = Number(s.level);
    if ([0, 30, 60, 90, 120].includes(Number(s.timer))) st.timer = Number(s.timer);
    if ('local' in s) st.local = !!s.local;
    if ('bricks' in s && (Number(s.bricks) === 0 || L.BRICK_CHOICES.includes(Number(s.bricks)))) st.bricks = Number(s.bricks);
  }

  start() {
    if (this.phase === 'playing') return 'The game is already running.';
    const humans = this.room.connectedPlayers().sort((a, b) => a.joinedAt - b.joinedAt);
    if (!humans.length) return 'No players connected.';
    const n = this.settings.players;
    const host = this.room.players.get(this.room.hostId) || humans[0];
    // everyone plays anonymously: a random tag like "anon(482)" instead of their name
    const tags = new Set();
    const anon = () => { let t; do t = 100 + Math.floor(Math.random() * 900); while (tags.has(t)); tags.add(t); return `anon(${t})`; };
    // pawn/wall color = the player's own color when it's free, otherwise an unused color
    const used = [];
    const rgb = (hx) => [1, 3, 5].map((i) => parseInt(hx.slice(i, i + 2), 16));
    const tooClose = (hx) => used.some((u) => { const a = rgb(u); const b = rgb(hx); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 80; });
    const pickColor = (want) => {
      const ok = want && /^#[0-9a-f]{6}$/i.test(want) && !tooClose(want.toLowerCase());
      const c = ok ? want.toLowerCase() : COLORS.find((x) => !tooClose(x)) || COLORS.find((x) => !used.includes(x)) || '#94a3b8';
      used.push(c);
      return c;
    };
    this.seats = [];
    for (let i = 0; i < n; i++) {
      if (this.settings.local) {
        this.seats.push({ name: anon(), color: pickColor(COLORS[i]), owner: host.id, bot: false, level: 0 });
      } else if (humans[i]) {
        this.seats.push({ name: anon(), color: pickColor(humans[i].color), owner: humans[i].id, bot: false, level: 0 });
      } else {
        this.seats.push({ name: anon(), color: null, owner: null, bot: true, level: this.settings.level });
      }
    }
    for (const s of this.seats) if (!s.color) s.color = pickColor(null);
    this.board = L.create(n, this.settings.mode, this.settings.bricks);
    this.turn = 0;
    this.lastMove = null;
    this.winner = null;
    this.moveCount = 0;
    this.phase = 'playing';
    const spectators = this.settings.local ? 0 : Math.max(0, humans.length - n);
    this.room.system(`🧱 Barricade started! ${this.seats.map((s) => s.name).join(' vs ')}${spectators ? ` (${spectators} watching)` : ''}`, 'event');
    this.beginTurn();
    return null;
  }

  beginTurn() {
    clearTimeout(this.timer);
    const seat = this.seats[this.turn];
    if (seat.bot) {
      this.turnEndsAt = 0;
      this.timer = setTimeout(() => this.botPlay(), 550 + Math.random() * 500);
    } else if (this.settings.timer) {
      this.turnEndsAt = Date.now() + this.settings.timer * 1000;
      this.timer = setTimeout(() => this.timeout(), this.settings.timer * 1000);
    } else {
      this.turnEndsAt = 0;
    }
    this.room.sync();
  }

  botPlay() {
    if (this.phase !== 'playing') return;
    const seat = this.seats[this.turn];
    const move = L.aiMove(this.board, this.turn, seat.level || 2);
    this.play(this.turn, move);
  }

  timeout() {
    if (this.phase !== 'playing') return;
    this.room.system(`⏰ ${this.seats[this.turn].name} ran out of time — auto-move.`);
    this.play(this.turn, L.autoStep(this.board, this.turn));
  }

  play(seatIdx, move) {
    const from = { r: this.board.pawns[seatIdx].r, c: this.board.pawns[seatIdx].c };
    const err = L.apply(this.board, seatIdx, move);
    if (err) return err;
    this.lastMove = { seat: seatIdx, ...move, from };
    this.moveCount++;
    this.room.emitAll('game:event', { type: 'played', seat: seatIdx, move: move.type });
    if (L.winner(this.board) === seatIdx) return this.finish(seatIdx);
    this.turn = (this.turn + 1) % this.seats.length;
    this.beginTurn();
    return null;
  }

  finish(seatIdx) {
    clearTimeout(this.timer);
    this.phase = 'gameover';
    this.turnEndsAt = 0;
    const seat = this.seats[seatIdx];
    this.winner = seatIdx;
    const p = seat.owner && !seat.bot && !this.settings.local ? this.room.players.get(seat.owner) : null;
    if (p) p.score += 1;
    this.room.system(`🏆 ${seat.name} wins Barricade in ${this.moveCount} moves!`, 'event');
    this.room.sync();
  }

  onAction(player, a, reply) {
    if (a.type === 'lobby') {
      if (player.id === this.room.hostId && this.phase === 'gameover') { this.phase = 'lobby'; this.room.sync(); }
      return;
    }
    if (a.type === 'resign') {
      if (this.phase !== 'playing') return;
      const mine = this.seats.map((s, i) => (s.owner === player.id && !s.bot ? i : -1)).filter((i) => i >= 0);
      if (!mine.length) return;
      if (this.settings.local || this.seats.length === 2) {
        const other = this.seats.findIndex((s, i) => !mine.includes(i));
        this.room.system(`🏳️ ${this.settings.local ? 'A player' : this.seats[mine[0]].name} resigned.`);
        return this.finish(other >= 0 ? other : 0);
      }
      for (const i of mine) { this.seats[i].bot = true; this.seats[i].level = 2; this.seats[i].name += ' (CPU)'; }
      this.room.system(`🏳️ ${this.seats[mine[0]].name.replace(' (CPU)', '')} resigned — a computer player takes over.`);
      if (mine.includes(this.turn)) this.beginTurn(); else this.room.sync();
      return;
    }
    if (this.phase !== 'playing') return;
    const seat = this.seats[this.turn];
    if (seat.bot || seat.owner !== player.id) return reply({ error: 'It’s not your turn.' });
    let move;
    if (a.type === 'move') move = { type: 'move', r: Number(a.r), c: Number(a.c) };
    else if (a.type === 'wall') move = { type: 'wall', o: a.o === 'v' ? 'v' : 'h', r: Number(a.r), c: Number(a.c) };
    else return;
    if (![move.r, move.c].every(Number.isInteger)) return;
    const err = this.play(this.turn, move);
    if (err) reply({ error: err });
  }

  // a disconnected player's seat is played by the computer until they come back
  onPlayerDisconnect(p) {
    if (this.phase !== 'playing') return;
    let changed = false;
    for (const s of this.seats) if (s.owner === p.id && !s.bot) { s.bot = true; s.level = 2; s.away = true; changed = true; }
    if (changed && this.seats[this.turn].bot) this.beginTurn();
  }
  onPlayerReconnect(p) {
    let changed = false;
    for (const s of this.seats) if (s.owner === p.id && s.away) { s.bot = false; s.away = false; changed = true; }
    if (changed && this.phase === 'playing' && this.seats[this.turn].owner === p.id) this.beginTurn();
  }
  onPlayerLeave(p) {
    for (const s of this.seats) if (s.owner === p.id && s.away) { s.away = false; s.name += ' (CPU)'; }
  }

  getState(pid) {
    const playing = this.phase === 'playing' || this.phase === 'gameover';
    const b = this.board;
    const cur = this.seats[this.turn];
    const myTurn = this.phase === 'playing' && cur && !cur.bot && cur.owner === pid;
    const mySeats = this.seats.map((s, i) => (s.owner === pid && !s.bot ? i : -1)).filter((i) => i >= 0);
    // the room sidebar shows these rows (anonymous names + bricks left) instead of the real player list
    const roster = playing
      ? this.seats.map((s, i) => ({
          name: s.name,
          color: s.color,
          you: s.owner === pid && !s.bot && !this.settings.local,
          sub: `🧱 ${b.pawns[i].walls} brick${b.pawns[i].walls === 1 ? '' : 's'} left`,
          badge: this.winner === i ? '🏆' : this.phase === 'playing' && this.turn === i ? '⏳' : s.away ? '📴' : '',
          active: this.phase === 'playing' && this.turn === i,
        }))
      : null;
    return {
      phase: this.phase,
      settings: this.settings,
      serverNow: Date.now(),
      turnEndsAt: this.turnEndsAt,
      turn: this.turn,
      myTurn,
      mySeats,
      board: playing ? L.clone(b) : null,
      seats: playing ? this.seats.map((s) => ({ name: s.name, color: s.color, bot: s.bot, away: !!s.away })) : [],
      legal: myTurn ? L.pawnMoves(b, this.turn) : [],
      lastMove: this.lastMove,
      winner: this.winner,
      roster,
      badges: {},
    };
  }
}

module.exports = MazeGame;
