'use strict';
// Barricade, from GameHub: its page is served at /barricade/. GameHub talks through socket.io; this file
// offers the few parts of it that lib/rooms.js uses on top of this site's own WebSocket server
// (public/io.js is the browser's half), so the rooms, rules and screens are GameHub's own.
const path = require('path');
const crypto = require('crypto');
const games = require('./games');
const { RoomManager } = require('./lib/rooms');
const serveFolder = require('../static-files');

const sockets = new Map();

class Socket {
  constructor(ws) {
    this.ws = ws;
    this.id = crypto.randomUUID();
    this.data = {};
    this.channels = new Set([this.id]);
    this.handlers = new Map();
  }
  on(event, handler) { this.handlers.set(event, handler); }
  join(channel) { this.channels.add(channel); }
  leave(channel) { this.channels.delete(channel); }
  send(message) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(message)); }
  emit(event, ...args) { this.send({ event, args }); }
  receive(raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const handler = msg && msg.event !== 'disconnect' && this.handlers.get(msg.event);
    if (!handler || !Array.isArray(msg.args)) return;
    const args = msg.args.slice(0, 1);
    if (Number.isInteger(msg.ack)) args.push((...reply) => this.send({ ack: msg.ack, args: reply }));
    handler(...args);
  }
}

const to = (channel, skip) => ({
  emit(event, ...args) { for (const s of sockets.values()) if (s.channels.has(channel) && s.id !== skip) s.emit(event, ...args); },
  except: (id) => to(channel, id),
  get volatile() { return this; },
});
const rooms = new RoomManager({ sockets: { sockets }, to });

function connect(ws) {
  const socket = new Socket(ws);
  sockets.set(socket.id, socket);
  rooms.handleConnection(socket);
  ws.on('message', (data) => socket.receive(String(data)));
  ws.on('close', () => {
    sockets.delete(socket.id);
    socket.handlers.get('disconnect')();
  });
}

module.exports = (lanUrls) => {
  const serveFile = serveFolder(path.join(__dirname, 'public'), '/barricade/');
  const json = (res, data) => { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };
  return {
    connect,
    serve(req, res) {
      if (req.url === '/barricade/api/games') return json(res, games.list());
      if (req.url === '/barricade/api/info') return json(res, { lan: lanUrls().slice(0, 3).map((u) => `${u}/barricade/`) });
      serveFile(req, res);
    },
  };
};
