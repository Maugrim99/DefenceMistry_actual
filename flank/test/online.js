'use strict';
// Connects a scripted test player to a running server, just like a browser would.
const { ULTS, makeWorld } = require('../public/shared');
const { createBrain } = require('./bot');
function joinAsBot(WebSocket, url, name, role = null) {
  const ws = new WebSocket(url), o = { ws, room: null, world: null, bytes: 0, updates: 0, seen: {}, mine: null, idle: false };
  const send = (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
  let brain = null, seq = 0, who = new Map(), timer = null, now = 0, tanks = [], at = 0;
  o.send = send; o.start = () => { if (o.room && o.room.hostId === o.room.you) send({ type: 'start' }); };
  ws.on('open', () => send({ type: 'join', name, token: 'scripted-test-player-' + name }));
  ws.on('error', () => {}); ws.on('close', () => clearInterval(timer));
  ws.on('message', (d) => {
    o.bytes += d.length;
    const m = JSON.parse(d); o.seen[m.type] = (o.seen[m.type] || 0) + 1;
    if (o.log) o.log.push(m);
    if (m.type === 'room') o.room = m;
    else if (m.type === 'who') who = new Map(m.who.map((q) => [q[0], q]));
    else if (m.type === 'world') {
      const w = makeWorld(m.mode, m.map, m.players, m.build); if (m.base) [...m.base].forEach((c, i) => { w.base[i] = +c; }); o.last = m; [...m.mask].forEach((c, i) => { w.mask[i] = parseInt(c, 16); }); w.stores.forEach((s, i) => Object.assign(s, m.stores[i], m.stores[i].secret ? { x: -9999, y: -9999, gone: true } : {}));
      who = new Map(m.who.map((q) => [q[0], q])); o.world = w; seq = 0; at = performance.now(); const me = who.get(o.room.you); brain = me ? createBrain(me[0], me[2], Math.random, role) : null;
      if (m.build && m.now < -4 && o.builds !== false && me) { // any old walls, a disguise, and ready
        const X = (w.W - 1) / 2, any = (n) => Math.floor(Math.random() * n), spots = (n) => Array.from({ length: n }, () => [(me[2] ? X + 1 : 1) + any(X - 1), any(w.H)]);
        send({ type: 'place', k: 'store', l: spots(1) }); send({ type: 'disguise', k: 1 + any(2) }); for (const k of [1, 1, 2, 3]) send({ type: 'place', k, l: spots(12) }); send({ type: 'ready', on: true });
      }
      clearInterval(timer); timer = setInterval(() => { // the same steps a browser sends
        const n = Math.min(30, Math.floor((performance.now() - at) * 0.06)); if (!brain || n < 1) return; at += n / 0.06;
        const mine = tanks.find((t) => t.id === o.room.you); if (mine) brain.think({ time: now, me: mine, tanks, w }); else { brain.dir = 4; brain.fire = false; }
        send({ type: 'i', g: seq, s: String(o.idle ? 4 : brain.dir).repeat(n), f: brain.fire && !o.idle ? 1 : 0, r: brain.repair ? 1 : 0 }); seq += n;
      }, 33);
    } else if (m.type === 'w' && o.world) { for (let i = 0; i < m.l.length; i += 2) o.world.mask[m.l[i]] = m.l[i + 1] & 15; } else if (m.type === 'e' && o.world) {
      for (const [k, e] of m.l) { o.seen[k] = (o.seen[k] || 0) + 1; const s = o.world.stores[e.side]; if (k === 'blown') s.up = false; else if (k === 'rebuilt') s.up = true; else if (k === 'left') s.gone = true; else if (k === 'found') { Object.assign(s, { x: e.x, y: e.y, gone: false }); } }
    } else if (m.type === 's') { o.updates++; now = m.now; o.ack = m.y && m.y[0]; o.seq = seq; tanks = m.t.map(([id, x, y, dir, flags, stars]) => ({ id, x, y, dir, stars, ult: ULTS[(flags >> 2) - 1] || null, side: (who.get(id) || [])[2], hidden: flags >> 2 === 3 })); o.tanks = tanks; }
  });
  return o;
}
module.exports = { joinAsBot };
