'use strict';
// What players build, and the generator that keeps the lights on.
const Sh = require('./public/shared'), { S, clamp, angle, near, floorAt, sees, addExtra, removeExtra, sizeOf } = Sh;
const LIMIT = { turret: 1, flame: 1, fence: 2, mine: 4, drum: 3 }, MOST = 10;

function createDefences(g) {
  const w = g.world, H = g.horde, all = new Map(), D = { all, version: 0, dirty: true }; let serial = 1, tick = 0;
  const change = () => { D.version++; D.dirty = true; };
  D.gen = null; D.power = true;
  D.newHoldout = (h) => { D.gen = h.gen ? { ...h.gen, hp: 900, max: 900 } : null; if (!D.power) { D.power = true; g.emit('power', { on: true }); } D.dirty = true; };
  function put(kind, x, y, z, turn, h, o = {}) {
    const B = S.builds[kind] || S.builds.planks, [bw, bd] = o.size || sizeOf(B, turn), max = Math.round((o.health || B.health) * (h.ups.has('builder') ? 1.6 : 1)), id = o.id || `b${serial++}`;
    const b = { id, kind, x, y, z, turn, hp: max, max, by: h, w: bw, d: bd, at: g.time, yaw: h.yaw, pitch: 0, fuel: B.fuel, bullets: B.bullets ? Math.round(B.bullets[h.rank] * (h.ups.has('builder') ? 1.6 : 1)) : 0, readyAt: g.time + 1 }; all.set(id, b);
    if (B.solid) addExtra(w, id, { x0: x - bw / 2, x1: x + bw / 2, y0: y, y1: y + (o.high || B.h), z0: z - bd / 2, z1: z + bd / 2, look: 'built', kind }); g.emit('built', { id, by: h.id, kind }); change(); return b;
  }
  // Can this go here? Gives a reason if not. The browser asks the same questions to colour the outline.
  D.build = (h, m) => {
    const B = Object.hasOwn(S.builds, m.kind) ? S.builds[m.kind] : null, no = (text) => g.emit('no', { text }, h.id); if (!h.alive || !B) return; if (h.rank < B.rank) return no(`Reach rank ${B.rank} first`); if (h.supplies < B.cost) return no('Not enough supplies');
    const x = Number(m.x), z = Number(m.z), turn = m.turn ? 1 : 0; if (!Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(x - h.x, z - h.z) > 5) return no('Too far away');
    const mine = [...all.values()].filter((b) => b.by === h && !b.slot), most = (LIMIT[m.kind] || 99) + (m.kind === 'turret' && h.rank > 3 ? 1 : 0); if (mine.filter((b) => b.kind === m.kind).length >= most) return no(`You can only have ${most} of those`); if (mine.length >= MOST) { const old = mine.filter((b) => !S.builds[b.kind].rank)[0]; if (old) D.remove(old.id); }
    const y = floorAt(w, x, z, h.y + 0.3); if (!D.fits(B, x, y, z, turn)) return no('There is no room there'); h.supplies -= B.cost; h.built = (h.built || 0) + 1; put(m.kind, x, y, z, turn, h); g.tell(h);
  };
  D.fits = (B, x, y, z, turn) => {
    const [bw, bd] = sizeOf(B, turn), x0 = x - bw / 2, x1 = x + bw / 2, z0 = z - bd / 2, z1 = z + bd / 2, G = w.map.bounds; if (x0 < G.x0 || x1 > G.x1 || z0 < G.z0 || z1 > G.z1) return false;
    for (const [a, b] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) if (Math.abs(floorAt(w, a, b, y + 0.2) - y) > 0.35) return false;
    for (const [a, b] of [[x0, z0], [x1, z1]]) for (const o of near(w, a, b).boxes) if (o.x0 < x1 - 0.02 && o.x1 > x0 + 0.02 && o.z0 < z1 - 0.02 && o.z1 > z0 + 0.02 && o.y1 > y + 0.1 && o.y0 < y + B.h) return false;
    for (const o of all.values()) if (Math.abs(o.x - x) < (o.w + bw) / 2 - 0.02 && Math.abs(o.z - z) < (o.d + bd) / 2 - 0.02 && Math.abs(o.y - y) < 1) return false;
    if (B.solid) for (const h of g.living()) if (h.x > x0 - 0.3 && h.x < x1 + 0.3 && h.z > z0 - 0.3 && h.z < z1 + 0.3 && Math.abs(h.y - y) < 1.6) return false; return true;
  };
  D.board = (h, slot) => { if (all.has(slot.id)) return; if (h.supplies < S.slotCost) return g.emit('no', { text: 'Not enough supplies' }, h.id); h.supplies -= S.slotCost; h.built = (h.built || 0) + 1; const b = put('planks', slot.x, slot.y, slot.z, slot.turn, h, { id: slot.id, size: slot.turn ? [0.3, slot.w] : [slot.w, 0.3], health: S.slotHealth, high: 2 }); b.slot = true; g.tell(h); };
  D.remove = (id, how) => { const b = all.get(id); if (!b) return; all.delete(id); removeExtra(w, id); g.emit('broke', { id, how }); change(); };
  D.hit = (id, n, q, by) => {
    const b = all.get(id); if (!b) return; const B = S.builds[b.kind]; b.hp -= n; b.hitAt = g.time; D.dirty = true; if (q && B.shock && !q.boss) { H.hurt(q, B.shock, b.by, 'fence', { push: 4, dx: q.x - b.x, dz: q.z - b.z, force: 3 }); g.emit('zap', { id, x: +q.x.toFixed(1), z: +q.z.toFixed(1) }); }
    if (b.hp > 0) return; D.remove(id, 'broken'); if (b.kind === 'drum') { const o = S.blast.drum; g.weapons.blast(b.x, b.y + 0.5, b.z, o.radius, o.damage, by || b.by, 'drum'); g.weapons.fire(b.x, b.y, b.z, 2.6, 8, by || b.by); }
  };
  D.blasted = (x, y, z, r, by) => { for (const b of [...all.values()]) { const d = Math.hypot(b.x - x, b.y + 0.5 - y, b.z - z); if (d < r && (b.kind === 'drum' || b.kind === 'mine')) g.wait(0.15, () => (b.kind === 'drum' ? D.hit(b.id, 999, null, by) : trip(b))); } };
  function trip(b) { if (!all.has(b.id)) return; D.remove(b.id, 'mine'); const o = S.blast.mine; g.weapons.blast(b.x, b.y + 0.2, b.z, o.radius, o.damage, b.by, 'mine'); }
  // How long a detour a zombie would make rather than break this down, in metres.
  D.pathCost = (id) => { const b = all.get(id); return b ? 4 + b.hp / 60 : 5; };
  D.mend = (h, id, dt) => { const gen = id === 'gen' ? D.gen : null, b = gen || all.get(id); if (!b || b.hp >= b.max) return false; b.hp = Math.min(b.max, b.hp + S.repair * dt * (h.ups.has('builder') ? 1.5 : 1)); D.dirty = true; if (gen && !D.power && gen.hp > gen.max * 0.5) { D.power = true; g.emit('power', { on: true }); } return true; };
  D.step = (dt) => {
    const t = g.time; tick++; for (const q of H.list) q.slow = 1;
    for (const b of [...all.values()]) {
      const B = S.builds[b.kind];
      if (B.slow) { for (const q of H.list) if (Math.abs(q.x - b.x) < b.w / 2 + 0.2 && Math.abs(q.z - b.z) < b.d / 2 + 0.2 && Math.abs(q.y - b.y) < 0.8) { q.slow = Math.min(q.slow, q.boss ? 0.9 : B.slow); H.hurt(q, B.hurt * dt, b.by, b.kind, { part: 'legs', force: 1 }); b.hp -= dt * (q.boss ? 200 : 7); if (tick % 10 === 0) D.dirty = true; } if (b.hp <= 0) D.remove(b.id, 'broken'); }
      else if (b.kind === 'mine') { if (t > b.readyAt && H.list.some((q) => Math.hypot(q.x - b.x, q.z - b.z) < 0.9 && Math.abs(q.y - b.y) < 1)) trip(b); }
      else if (b.kind === 'flame') { const on = b.fuel > 0 && H.list.some((q) => Math.hypot(q.x - b.x, q.z - b.z) < 2.6 && Math.abs(q.y - b.y) < 1.5); if (on !== !!b.on) { b.on = on; D.dirty = true; } if (on) { b.fuel -= dt; if (tick % 5 === 0) for (const q of H.list) if (Math.hypot(q.x - b.x, q.z - b.z) < 2.8 && Math.abs(q.y - b.y) < 1.5) { H.burn(q, b.by); H.hurt(q, 14, b.by, 'fire', { force: 1 }); } if (b.fuel <= 0) D.remove(b.id, 'empty'); } }
      else if (b.kind === 'turret') turret(b, B, t, dt);
    }
    const G = D.gen; if (G && D.power) { for (const q of H.list) if (!q.boss && q.awake && Math.hypot(q.x - G.x, q.z - G.z) < 1.8 && Math.abs(q.y - G.y) < 1 && q.far > 4) { G.hp -= dt * 12; D.dirty = true; } if (G.hp <= 0) { G.hp = 0; D.power = false; g.emit('power', { on: false }); } }
  };
  function turret(b, B, t, dt) {
    if (b.bullets <= 0) { b.firing = false; return; } const eye = { x: b.x, y: b.y + 1.05, z: b.z };
    if (tick % 4 === 0 || !b.foe || b.foe.dead) { b.foe = null; let far = B.range; for (const q of H.list) { const d = Math.hypot(q.x - b.x, q.z - b.z) + Math.abs(q.y - b.y); if (d < far && q.awake && sees(w, eye, { x: q.x, y: q.y + (q.crawls ? 0.3 : 1.1), z: q.z }, (o) => o.extra || o.thin)) { far = d; b.foe = q; } } }
    const q = b.foe; if (!q) { b.firing = false; return; } const y = q.y + (q.crawls ? 0.25 : 1.15) * q.size, want = Math.atan2(q.x - b.x, q.z - b.z), d = Math.hypot(q.x - b.x, q.z - b.z), off = angle(want - b.yaw); b.yaw += clamp(off, -5 * dt, 5 * dt); b.pitch = Math.atan2(y - eye.y, d); b.firing = Math.abs(off) < 0.15;
    if (b.firing) { b.load = (b.load || 0) + dt; while (b.load > B.wait && b.bullets > 0) { b.load -= B.wait; b.bullets--; if (g.rnd() < 0.86 && !q.dead) { H.hurt(q, B.damage * (g.rnd() < 0.15 ? S.head : 1), b.by, 'turret', { dx: Math.sin(b.yaw), dz: Math.cos(b.yaw), push: 1, force: 3 }); if (g.blood.length < 60) g.blood.push([+q.x.toFixed(2), +y.toFixed(2), +q.z.toFixed(2), +Math.sin(b.yaw).toFixed(2), +Math.cos(b.yaw).toFixed(2), 0, q.id]); } } if (tick % 20 === 0) H.noise(b.x, b.z, 30); if (b.bullets <= 0) { g.emit('empty', { id: b.id }); D.dirty = true; } }
  }
  D.row = () => ({ list: [...all.values()].map((b) => [b.id, b.kind, +b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2), b.turn, Math.ceil(b.hp / b.max * 100), b.by.id, b.w, b.d, b.kind === 'flame' ? (b.on ? 1 : 0) : b.bullets]), gen: D.gen ? [D.gen.x, D.gen.y, D.gen.z, Math.ceil(D.gen.hp / D.gen.max * 100)] : null, power: D.power });
  D.turrets = () => { const l = []; for (const b of all.values()) if (b.kind === 'turret') l.push([b.id, +b.yaw.toFixed(2), +b.pitch.toFixed(2), b.firing ? 1 : 0, b.bullets]); return l.length ? l : null; };
  D.clear = () => { for (const id of [...all.keys()]) D.remove(id, 'clear'); };
  return D;
}
module.exports = { createDefences };
