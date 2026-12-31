'use strict';
// Connects a scripted test player to a running server, just like a browser would.
const { KINDS, makeWorld, breakSolid } = require('../public/shared');
const { createBot } = require('./bot');
function joinAsBot(WebSocket, url, name) {
  const ws = new WebSocket(url), o = { ws, room: null, me: null, bytes: 0, updates: 0, bot: null, seen: {} };
  const send = (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
  let offset = 0, world = null, seconds = 0, bushes = [], waiting = [], before = new Map(), prey = [];
  const items = new Map(); let meteors = [];
  o.start = () => { if (o.room && o.room.hostId === o.room.you) send({ type: 'start' }); };
  ws.on('open', () => send({ type: 'join', name, token: 'scripted-test-player-' + name }));
  ws.on('error', () => {});
  ws.on('message', (d) => {
    o.bytes += d.length;
    const m = JSON.parse(d), clock = () => performance.now() / 1000 + offset;
    o.seen[m.type] = (o.seen[m.type] || 0) + 1;
    if (m.type === 'room') o.room = m;
    else if (m.type === 'me') o.me = m;
    else if (m.type === 'world') {
      offset = m.now - performance.now() / 1000; world = makeWorld(m.seed, m.players); seconds = m.seconds; o.world = world; m.broken.forEach((id) => breakSolid(world, id)); bushes = m.bushes; items.clear(); m.items.forEach((i) => items.set(i.id, i)); meteors = m.meteors;
      o.bot = createBot(o.room.you, world, seconds, send); waiting.forEach((q) => o.bot.hear(q.type, q)); waiting = [];
    } else if (m.type === 'item') items.set(m.id, m);
    else if (m.type === 'gone') items.delete(m.id);
    else if (m.type === 'bush') bushes[m.i] = m.until;
    else if (m.type === 'meteor') { meteors = meteors.filter((q) => q.at > m.at - 3); meteors.push(m); } else if (m.type === 's' && o.bot && o.me) {
      o.updates++;
      if (m.a) prey = m.a.map(([id, , x, z]) => ({ id, x, z }));
      const players = m.p.map(([id, x, y, z, yaw, flags, form, hp]) => {
        const was = before.get(id), dt = was ? m.now - was.t : 1, v = { id, x, y, z, yaw, kind: KINDS[form >> 2], stage: form & 3, hp: hp / 100, charging: flags & 128, safe: flags & 32, vx: was ? (x - was.x) / dt : 0, vz: was ? (z - was.z) / dt : 0 };
        if (Math.hypot(v.vx, v.vz) > 26) v.vx = v.vz = 0;
        before.set(id, { x, z, t: m.now });
        return v;
      }), mine = players.find((p) => p.id === o.room.you), all = [...items.values()];
      if (mine) o.bot.update(clock(), { players, prey, mammoths: (m.h || []).map(([id, x, z, yaw]) => ({ id, x, z, yaw, y: world.height(x, z) })), meat: all.filter((i) => i.k === 'meat'), spears: all.filter((i) => i.k === 'spear'), bushes: world.bushes.filter((q, i) => bushes[i] <= m.now), meteors: meteors.filter((q) => q.at > m.now), me: { hp: mine.hp, spears: o.me.spears, rock: o.me.rock } });
    } else if (o.bot) o.bot.hear(m.type, m); else if (m.type === 'place') waiting.push(m);
  });
  return o;
}
module.exports = { joinAsBot };
