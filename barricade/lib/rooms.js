'use strict';
const crypto = require('crypto');
const games = require('../games');

const MAX_ROOMS = 1000;
const RECONNECT_GRACE_MS = 60 * 1000; // keep a dropped player's seat & score this long
const IDLE_ROOM_MS = 6 * 60 * 60 * 1000;
const BOT_NAMES = ['Robo', 'Chip', 'Bleep', 'Pixel', 'Gizmo', 'Sparky', 'Byte', 'Widget', 'Bolt', 'Nano', 'Cog', 'Zappy'];
const COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#6366f1', '#a855f7', '#ec4899', '#64748b'];

const cleanText = (s, max) =>
  String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanName = (s) => cleanText(s, 20) || 'Player';
const cleanColor = (c) => (COLORS.includes(c) ? c : COLORS[Math.floor(Math.random() * COLORS.length)]);

class RateLimiter {
  constructor(limit, ms) {
    this.limit = limit;
    this.ms = ms;
    this.count = 0;
    this.resetAt = 0;
  }
  hit() {
    const now = Date.now();
    if (now > this.resetAt) {
      this.resetAt = now + this.ms;
      this.count = 0;
    }
    return ++this.count <= this.limit;
  }
}

class Room {
  constructor(manager, code, gameId, isPublic) {
    this.manager = manager;
    this.io = manager.io;
    this.code = code;
    this.gameId = gameId;
    this.isPublic = isPublic;
    this.players = new Map();
    this.hostId = null;
    this.lastActive = Date.now();
    const GameClass = games.get(gameId);
    this.meta = GameClass.meta;
    this.game = new GameClass(this);
  }

  get channel() {
    return 'room:' + this.code;
  }

  // computer players count as connected players, so games treat them like anyone else
  connectedPlayers() {
    return [...this.players.values()].filter((p) => p.connected);
  }

  humans() {
    return [...this.players.values()].filter((p) => !p.bot);
  }

  // ---- computer players (only for games whose meta has roomBots: true) ----
  addBot() {
    if (!this.meta.roomBots) return 'This game has its own computer-player setting.';
    if (!['lobby', 'gameover'].includes(this.game.phase)) return 'Add computer players before the game starts.';
    if (this.players.size >= this.meta.maxPlayers) return 'The room is full.';
    const used = new Set([...this.players.values()].map((p) => p.name));
    const base = BOT_NAMES.find((n) => !used.has('🤖 ' + n)) || 'Bot ' + (this.players.size + 1);
    const taken = new Set([...this.players.values()].map((p) => p.color));
    const color = COLORS.find((c) => !taken.has(c)) || COLORS[this.players.size % COLORS.length];
    const bot = {
      id: 'bot-' + crypto.randomUUID(),
      token: null,
      name: '🤖 ' + base,
      color,
      score: 0,
      connected: true,
      socketId: null,
      joinedAt: Date.now(),
      leaveTimer: null,
      bot: true,
    };
    this.players.set(bot.id, bot);
    this.system(`${bot.name} (computer) joined the room`);
    this.sync();
    return null;
  }

  removeBot() {
    if (!['lobby', 'gameover'].includes(this.game.phase)) return 'You can only remove computer players between games.';
    const bots = [...this.players.values()].filter((p) => p.bot).sort((a, b) => b.joinedAt - a.joinedAt);
    if (!bots.length) return 'There are no computer players to remove.';
    this.removePlayer(bots[0].id, 'left');
    return null;
  }

  socketOf(player) {
    return player && player.socketId ? this.io.sockets.sockets.get(player.socketId) : null;
  }

  attach(socket, player) {
    socket.join(this.channel);
    socket.data.roomCode = this.code;
    socket.data.playerId = player.id;
    player.socketId = socket.id;
    player.connected = true;
    clearTimeout(player.leaveTimer);
    player.leaveTimer = null;
  }

  detach(player) {
    const s = this.socketOf(player);
    if (s) {
      s.leave(this.channel);
      if (s.data.roomCode === this.code) {
        s.data.roomCode = null;
        s.data.playerId = null;
      }
    }
    player.socketId = null;
  }

  addPlayer(socket, name, color) {
    const player = {
      id: crypto.randomUUID(),
      token: crypto.randomBytes(16).toString('hex'),
      name,
      color,
      score: 0,
      connected: true,
      socketId: null,
      joinedAt: Date.now(),
      leaveTimer: null,
    };
    this.players.set(player.id, player);
    if (!this.hostId) this.hostId = player.id;
    this.attach(socket, player);
    this.system(`${name} joined the room`);
    this.game.onPlayerJoin?.(player);
    this.sync();
    this.game.onPlayerSync?.(player);
    return player;
  }

  reconnect(socket, player) {
    const wasConnected = player.connected;
    const old = this.socketOf(player);
    if (old && old.id !== socket.id) {
      old.emit('room:kicked', { reason: 'You opened this room in another tab or device.' });
      this.detach(player);
    }
    this.attach(socket, player);
    if (!wasConnected) {
      this.system(`${player.name} reconnected`);
      this.game.onPlayerReconnect?.(player);
    }
    this.reassignHostIfNeeded();
    this.sync();
    this.game.onPlayerSync?.(player);
  }

  disconnectPlayer(player) {
    player.connected = false;
    player.socketId = null;
    this.system(`${player.name} lost connection…`);
    player.leaveTimer = setTimeout(() => this.removePlayer(player.id, 'timeout'), RECONNECT_GRACE_MS);
    this.reassignHostIfNeeded();
    this.game.onPlayerDisconnect?.(player);
    this.sync();
  }

  removePlayer(id, reason = 'left') {
    const p = this.players.get(id);
    if (!p) return;
    clearTimeout(p.leaveTimer);
    this.detach(p);
    this.players.delete(id);
    const verb = reason === 'kicked' ? 'was removed by the host' : 'left the room';
    if (this.humans().length === 0) return this.manager.destroy(this);
    this.system(`${p.name} ${verb}`);
    if (this.hostId === id) this.hostId = null;
    this.reassignHostIfNeeded();
    this.game.onPlayerLeave?.(p);
    this.sync();
  }

  reassignHostIfNeeded() {
    const host = this.players.get(this.hostId);
    if (host && host.connected) return;
    const next = this.connectedPlayers().filter((p) => !p.bot).sort((a, b) => a.joinedAt - b.joinedAt)[0];
    if (next && next.id !== this.hostId) {
      this.hostId = next.id;
      this.system(`${next.name} is now the host`);
    }
  }

  // ---- messaging helpers used by games ----
  system(text, kind = 'system') {
    this.io.to(this.channel).emit('chat', { kind, text });
  }
  chatTo(playerId, msg) {
    this.emitTo(playerId, 'chat', msg);
  }
  emitAll(event, data) {
    this.io.to(this.channel).emit(event, data);
  }
  // for high-frequency real-time snapshots: dropped (not queued) for slow connections
  emitAllVolatile(event, data) {
    this.io.to(this.channel).volatile.emit(event, data);
  }
  emitToVolatile(playerId, event, data) {
    const p = this.players.get(playerId);
    if (p && p.socketId) this.io.to(p.socketId).volatile.emit(event, data);
  }
  emitTo(playerId, event, data) {
    const p = this.players.get(playerId);
    if (p && p.socketId) this.io.to(p.socketId).emit(event, data);
  }
  emitExcept(playerId, event, data) {
    const p = this.players.get(playerId);
    let target = this.io.to(this.channel);
    if (p && p.socketId) target = target.except(p.socketId);
    target.emit(event, data);
  }

  publicPlayers() {
    return [...this.players.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, connected: p.connected, bot: !!p.bot }));
  }

  sync() {
    this.lastActive = Date.now();
    const base = {
      code: this.code,
      gameId: this.gameId,
      game: this.meta,
      hostId: this.hostId,
      isPublic: this.isPublic,
      players: this.publicPlayers(),
    };
    for (const p of this.players.values()) {
      if (!p.connected || !p.socketId) continue;
      this.io.to(p.socketId).emit('room:state', { ...base, you: p.id, state: this.game.getState(p.id) });
    }
  }

  summary() {
    const host = this.players.get(this.hostId);
    return {
      code: this.code,
      gameId: this.gameId,
      gameName: this.meta.name,
      icon: this.meta.icon,
      host: host ? host.name : '',
      players: this.connectedPlayers().length,
      maxPlayers: this.meta.maxPlayers,
      phase: this.game.phase,
    };
  }

  handleChat(player, raw) {
    const text = cleanText(raw, 200);
    if (!text) return;
    this.lastActive = Date.now();
    if (this.game.onChat && this.game.onChat(player, text)) return;
    this.emitAll('chat', { kind: 'chat', from: player.id, name: player.name, color: player.color, text });
  }

  close(reason) {
    for (const p of this.players.values()) {
      const s = this.socketOf(p);
      if (s) s.emit('room:kicked', { reason });
      this.detach(p);
    }
  }

  destroy() {
    this.game.destroy?.();
    for (const p of this.players.values()) clearTimeout(p.leaveTimer);
    this.players.clear();
  }
}

class RoomManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map();
    setInterval(() => this.sweep(), 60 * 1000).unref();
  }

  newCode() {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let c;
    do c = Array.from(crypto.randomBytes(5), (b) => A[b % A.length]).join('');
    while (this.rooms.has(c));
    return c;
  }

  publicList() {
    return [...this.rooms.values()]
      .filter((r) => r.isPublic && r.connectedPlayers().length > 0)
      .map((r) => r.summary())
      .filter((r) => r.players < r.maxPlayers)
      .slice(0, 50);
  }

  destroy(room) {
    room.destroy();
    this.rooms.delete(room.code);
  }

  sweep() {
    const now = Date.now();
    for (const r of [...this.rooms.values()]) {
      if (now - r.lastActive > IDLE_ROOM_MS) {
        r.close('The room was closed after being idle for a long time.');
        this.destroy(r);
      }
    }
  }

  ctx(socket) {
    const room = this.rooms.get(socket.data.roomCode);
    const player = room && room.players.get(socket.data.playerId);
    return room && player ? { room, player } : null;
  }

  leaveCurrent(socket) {
    const c = this.ctx(socket);
    if (c) c.room.removePlayer(c.player.id, 'left');
  }

  handleConnection(socket) {
    const limits = {
      room: new RateLimiter(10, 10000),
      chat: new RateLimiter(10, 5000),
      action: new RateLimiter(150, 1000),
    };
    const reply = (cb, data) => typeof cb === 'function' && cb(data);
    const hostCtx = () => {
      const c = this.ctx(socket);
      return c && c.room.hostId === c.player.id ? c : null;
    };

    socket.on('rooms:list', (cb) => reply(cb, this.publicList()));

    socket.on('room:create', (data, cb) => {
      data = data || {};
      if (!limits.room.hit()) return reply(cb, { error: 'Too many attempts — wait a few seconds.' });
      const gameId = String(data.gameId || '');
      if (!games.get(gameId)) return reply(cb, { error: 'Unknown game.' });
      if (this.rooms.size >= MAX_ROOMS) return reply(cb, { error: 'Server is full, try again later.' });
      this.leaveCurrent(socket);
      const room = new Room(this, this.newCode(), gameId, !!data.isPublic);
      this.rooms.set(room.code, room);
      const p = room.addPlayer(socket, cleanName(data.name), cleanColor(data.color));
      reply(cb, { ok: true, code: room.code, token: p.token });
    });

    socket.on('room:join', (data, cb) => {
      data = data || {};
      if (!limits.room.hit()) return reply(cb, { error: 'Too many attempts — wait a few seconds.' });
      const code = cleanText(data.code, 8).toUpperCase();
      const room = this.rooms.get(code);
      if (!room) return reply(cb, { error: `Room "${code}" doesn't exist (it may have closed).` });

      const token = data.token ? String(data.token) : '';
      const existing = token && [...room.players.values()].find((p) => p.token === token);
      if (existing) {
        const cur = this.ctx(socket);
        if (cur && cur.player !== existing) this.leaveCurrent(socket);
        room.reconnect(socket, existing);
        return reply(cb, { ok: true, code, token: existing.token });
      }
      if (room.players.size >= room.meta.maxPlayers) return reply(cb, { error: 'That room is full.' });
      this.leaveCurrent(socket);
      const p = room.addPlayer(socket, cleanName(data.name), cleanColor(data.color));
      reply(cb, { ok: true, code, token: p.token });
    });

    socket.on('room:leave', () => this.leaveCurrent(socket));

    socket.on('chat', (text) => {
      const c = this.ctx(socket);
      if (!c || !limits.chat.hit()) return;
      c.room.handleChat(c.player, text);
    });

    socket.on('room:start', (cb) => {
      const c = hostCtx();
      if (!c) return reply(cb, { error: 'Only the host can start the game.' });
      const err = c.room.game.start();
      reply(cb, err ? { error: err } : { ok: true });
    });

    socket.on('room:settings', (s) => {
      const c = hostCtx();
      if (!c || !s || typeof s !== 'object') return;
      if (typeof s.isPublic === 'boolean') c.room.isPublic = s.isPublic;
      c.room.game.updateSettings?.(s);
      c.room.sync();
    });

    socket.on('room:bot', (data, cb) => {
      const c = hostCtx();
      if (!c) return reply(cb, { error: 'Only the host can add or remove computer players.' });
      const err = data && data.remove ? c.room.removeBot() : c.room.addBot();
      reply(cb, err ? { error: err } : { ok: true });
    });

    socket.on('room:kick', (playerId) => {
      const c = hostCtx();
      if (!c || playerId === c.player.id) return;
      const target = c.room.players.get(String(playerId));
      if (!target) return;
      const s = c.room.socketOf(target);
      if (s) s.emit('room:kicked', { reason: 'The host removed you from the room.' });
      c.room.removePlayer(target.id, 'kicked');
    });

    socket.on('game:action', (action, cb) => {
      const c = this.ctx(socket);
      if (!c || !action || typeof action !== 'object' || !limits.action.hit()) return;
      c.room.game.onAction?.(c.player, action, (r) => reply(cb, r));
    });

    socket.on('disconnect', () => {
      const c = this.ctx(socket);
      if (c && c.player.socketId === socket.id) c.room.disconnectPlayer(c.player);
    });
  }
}

module.exports = { RoomManager, cleanText };
