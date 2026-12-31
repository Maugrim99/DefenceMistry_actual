'use strict';
// Last Light: settings, and how a world of boxes and stairs works. The server and every browser run this same file.
// Distances are in metres, y is up. A yaw of 0 looks towards +z; a positive pitch looks up.
const Shared = (() => {
  // ---------- Settings you may want to tweak ----------
  const S = {
    maxPlayers: 10, gravity: 18, run: 5.4, sprint: 6.6, stamina: { seconds: 4, rest: 6 }, jump: 6, tall: 1.8, radius: 0.34, step: 0.5, eye: 1.64, health: 100,
    fall: { free: 4.5, each: 10 },
    levels: {
      easy: { name: 'Easy', most: 160, speed: 4.6, bite: 6, health: 0.8, special: 0.5, setup: 60, waves: 0.75 },
      normal: { name: 'Normal', most: 240, speed: 5.4, bite: 9, health: 1, special: 1, setup: 45, waves: 1.1 },
      hard: { name: 'Hard', most: 300, speed: 6.2, bite: 13, health: 1.1, special: 1.5, setup: 35, waves: 0.95 },
    },
    // How big the horde is for this many living players, compared with a full group.
    crowd: (n) => 0.13 + 0.87 * (Math.max(1, Math.min(10, n)) - 1) / 9,
    dread: 15, waves: [0.6, 1, 1.45], stages: [0.7, 1, 1.25], between: 9, escape: 60, hurry: 75,
    // slot: main, side, silent, heavy, knife. noise: how far away zombies hear it. spread in radians.
    weapons: {
      knife: { name: 'Knife', slot: 'knife', damage: 75, wait: 0.42, reach: 2.2, arc: 0.75, most: 3, noise: 0 },
      pistol: { name: 'Pistol', slot: 'side', damage: 36, wait: 0.15, mag: 14, spare: Infinity, reload: 1.3, spread: 0.01, noise: 24, range: 70, kick: 0.012 },
      bow: { name: 'Bow', slot: 'silent', shot: 'arrow', damage: 110, wait: 0.35, draw: 0.75, speed: 48, mag: 1, spare: 40, most: 60, fire: 6, reload: 0, noise: 2, pierce: 2 },
      crossbow: { name: 'Crossbow', slot: 'silent', shot: 'bolt', damage: 210, wait: 0.2, speed: 66, mag: 1, spare: 30, most: 45, fire: 8, reload: 1.25, noise: 3, pierce: 5, zoom: 50 },
      shotgun: { name: 'Pump shotgun', slot: 'main', damage: 17, pellets: 10, wait: 0.7, mag: 7, spare: 42, most: 84, reload: 0.42, each: true, spread: 0.055, noise: 42, range: 32, kick: 0.05, push: 4 },
      smg: { name: 'SMG', slot: 'main', damage: 22, wait: 0.075, auto: true, mag: 36, spare: 216, most: 432, reload: 1.7, spread: 0.024, noise: 32, range: 60, kick: 0.009 },
      rifle: { name: 'Assault rifle', slot: 'main', damage: 34, wait: 0.1, auto: true, mag: 30, spare: 180, most: 360, reload: 2, spread: 0.014, noise: 42, range: 95, kick: 0.013, pierce: 2, zoom: 50 },
      sniper: { name: 'Sniper rifle', slot: 'main', damage: 260, wait: 1, mag: 6, spare: 36, most: 60, reload: 2.4, spread: 0.0008, noise: 55, range: 160, kick: 0.06, pierce: 8, zoom: 18 },
      auto: { name: 'Auto shotgun', slot: 'main', gold: true, damage: 17, pellets: 9, wait: 0.27, auto: true, mag: 16, spare: 80, most: 160, reload: 2.3, spread: 0.06, noise: 44, range: 30, kick: 0.035, push: 3.5 },
      heavy: { name: 'Heavy machine gun', slot: 'main', gold: true, damage: 38, wait: 0.075, auto: true, mag: 120, spare: 360, most: 600, reload: 4, spread: 0.02, noise: 50, range: 100, kick: 0.011, pierce: 3, slow: 0.82 },
      grenade: { name: 'Grenade launcher', slot: 'heavy', shot: 'grenade', damage: 190, blast: 4.2, wait: 0.55, speed: 24, mag: 4, spare: 12, most: 20, reload: 2.4, noise: 50, kick: 0.05 },
      rocket: { name: 'Rocket launcher', slot: 'heavy', gold: true, shot: 'rocket', damage: 420, blast: 5.6, wait: 0.5, speed: 42, mag: 1, spare: 6, most: 9, reload: 2.4, noise: 70, kick: 0.09 },
    },
    slots: ['main', 'side', 'silent', 'heavy', 'knife'], head: 2.6, legs: 0.7,
    shots: { arrow: { gravity: 9, life: 5 }, bolt: { gravity: 5, life: 4 }, grenade: { gravity: 13, life: 2.2 }, rocket: { gravity: 0.6, life: 4 }, spit: { gravity: 12, life: 5 }, flare: { gravity: 14, life: 6 }, lump: { gravity: 13, life: 6 } },
    burn: { each: 26, seconds: 4.5 },
    // Kill points open ranks. These numbers are for a full group; smaller groups meet more zombies each, so theirs are higher.
    ranks: [0, 12, 32, 62, 105], share: (n) => S.crowd(n) / Math.max(1, n) / 0.1, rankNames: ['Survivor', 'Fighter', 'Veteran', 'Slayer', 'Legend'],
    supplies: { start: 100, each: 90, most: 260, crate: 30 },
    // Things to build. solid ones block the way and have health. w and d are the sizes across and along.
    builds: {
      sandbags: { name: 'Sandbags', rank: 0, cost: 15, health: 700, w: 2.4, d: 0.7, h: 0.95, solid: true },
      planks: { name: 'Wooden barricade', rank: 0, cost: 20, health: 800, w: 2.4, d: 0.4, h: 1.9, solid: true },
      wire: { name: 'Barbed wire', rank: 0, cost: 15, health: 260, w: 3, d: 1.2, h: 0.8, slow: 0.35, hurt: 9 },
      spikes: { name: 'Spikes', rank: 0, cost: 20, health: 360, w: 2.4, d: 1.1, h: 0.9, slow: 0.5, hurt: 65 },
      drum: { name: 'Oil drum', rank: 0, cost: 25, health: 30, w: 0.7, d: 0.7, h: 1, solid: true },
      steel: { name: 'Steel barricade', rank: 1, cost: 35, health: 2600, w: 2.4, d: 0.4, h: 2, solid: true },
      mine: { name: 'Mine', rank: 1, cost: 20, health: 999, w: 0.5, d: 0.5, h: 0.12 },
      fence: { name: 'Electric fence', rank: 2, cost: 45, health: 1100, w: 3, d: 0.3, h: 2, solid: true, shock: 45 },
      flame: { name: 'Flame trap', rank: 3, cost: 60, health: 500, w: 1, d: 1, h: 0.25, fuel: 24 },
      turret: { name: 'Gun turret', rank: 2, cost: 80, health: 450, w: 0.9, d: 0.9, h: 1.25, solid: true, range: 26, wait: 0.11, damage: 26, bullets: [100, 100, 100, 175, 250] },
    },
    slotHealth: 1100, slotCost: 8, repair: 130, blast: { drum: { damage: 260, radius: 4.8 }, barrel: { damage: 420, radius: 7 }, mine: { damage: 260, radius: 4 }, arrow: { damage: 90, radius: 2.4 } },
    flares: 3, flareSeconds: 14,
    zombies: {
      runner: { hp: 60, speed: 1, points: 1, bite: 1 }, riot: { hp: 120, speed: 0.92, points: 2, bite: 1.1, helmet: 170 }, climber: { hp: 55, speed: 1.12, points: 2, bite: 1.1, climbs: true },
      bloater: { hp: 170, speed: 0.62, size: 1.12, points: 3, bite: 0.8, r: 0.5 }, spitter: { hp: 85, speed: 0.85, points: 3, bite: 0.8, range: 20, every: 4 }, screamer: { hp: 75, speed: 1.05, points: 4, bite: 0.7 },
      hurler: { hp: 520, speed: 0.72, size: 1.32, points: 8, bite: 2.2, r: 0.55, range: 26, every: 6 }, brute: { hp: 1000, speed: 0.86, size: 1.5, points: 10, bite: 3, r: 0.65, breaks: 160 },
    },
    boss: { butcher: { name: 'The Butcher', hp: 60000, speed: 4, size: 2.35, r: 1.1, bite: 38, charge: 12, every: 9 } },
    acid: { radius: 2.4, seconds: 7, each: 11 },
  };
  const KINDS = Object.keys(S.zombies), ALLKINDS = [...KINDS, ...Object.keys(S.boss)], WEAPONS = Object.keys(S.weapons), BUILDS = Object.keys(S.builds);
  // What a zombie is doing. The numbers travel over the network.
  const DO = { idle: 0, run: 1, bite: 2, climb: 3, fall: 4, down: 5, rise: 6, crawl: 7, gnaw: 8, stagger: 9, act: 10, smash: 11, walk: 12 };
  // Rank-up choices. on: which weapon slots it improves (none: the player).
  const UPGRADES = {
    mag: { name: 'Extended magazine', text: '60% more bullets before reloading', on: ['main', 'side'] }, reload: { name: 'Quick hands', text: 'Reload 35% faster', on: ['main', 'side', 'silent', 'heavy'] },
    power: { name: 'Hollow points', text: '30% more damage', on: ['main', 'side'] }, fire: { name: 'Incendiary shells', text: 'Bullets set zombies on fire', on: ['main'] }, bang: { name: 'Explosive tips', text: 'Arrows and bolts explode', on: ['silent'] },
    quiet: { name: 'Suppressor', text: 'Guns are heard from a third as far', on: ['main', 'side'] }, blast: { name: 'Bigger blast', text: 'Explosions reach 35% further', on: ['heavy'] },
    tough: { name: 'Body armour', text: 'Take 25% less damage' }, legs: { name: 'Light feet', text: 'Run 8% faster, sprint twice as long' }, builder: { name: 'Engineer', text: 'What you build is 60% tougher and turrets hold 60% more bullets' },
  };

  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  function random(seed) { // the same seed always gives the same numbers
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---------- A world ----------
  // boxes: solid blocks {x0..z1, look, id?}. ramps: stairs rising along x or z from h0 to h1. Anything with an id can be taken away and put back.
  const maps = {};
  function makeWorld(name) {
    const w = { name, boxes: [], ramps: [], props: [], down: new Set(), extra: new Map(), version: 0 };
    w.box = (x0, x1, y0, y1, z0, z1, look, o = {}) => { const b = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0, y1, z0: Math.min(z0, z1), z1: Math.max(z0, z1), look, ...o }; w.boxes.push(b); return b; };
    w.ramp = (x0, x1, z0, z1, axis, h0, h1, look, o = {}) => { const r = { x0, x1, z0, z1, axis, h0, h1, y0: Math.min(h0, h1), look, ...o }; w.ramps.push(r); return r; };
    w.prop = (kind, x, y, z, turn = 0, o = {}) => { const p = { kind, x, y, z, turn, ...o }; w.props.push(p); return p; };
    w.map = maps[name](w); index(w); return w;
  }
  // A grid of 4 m squares, so that only nearby pieces are looked at.
  const CELL = 4, OFF = 200, cellOf = (x, z) => Math.floor((x + OFF) / CELL) * 1000 + Math.floor((z + OFF) / CELL);
  function each(o, f) { for (let x = Math.floor((o.x0 - 0.5 + OFF) / CELL); x <= Math.floor((o.x1 + 0.5 + OFF) / CELL); x++) for (let z = Math.floor((o.z0 - 0.5 + OFF) / CELL); z <= Math.floor((o.z1 + 0.5 + OFF) / CELL); z++) f(x * 1000 + z); }
  function putIn(w, o, kind) { each(o, (k) => { let c = w.grid.get(k); if (!c) w.grid.set(k, c = { boxes: [], ramps: [] }); c[kind].push(o); }); }
  function takeOut(w, o) { each(o, (k) => { const c = w.grid.get(k), i = c ? c.boxes.indexOf(o) : -1; if (i >= 0) c.boxes.splice(i, 1); }); }
  function index(w) { w.grid = new Map(); for (const b of w.boxes) if (!b.id || !w.down.has(b.id)) putIn(w, b, 'boxes'); for (const r of w.ramps) putIn(w, r, 'ramps'); for (const b of w.extra.values()) putIn(w, b, 'boxes'); w.version++; }
  function setDown(w, id, gone) { if (w.down.has(id) === gone) return; if (gone) w.down.add(id); else w.down.delete(id); index(w); }
  // Things players build. They come and go often, so the grid is changed in place.
  function addExtra(w, id, b) { removeExtra(w, id); b.id = id; b.extra = true; w.extra.set(id, b); putIn(w, b, 'boxes'); w.version++; }
  function removeExtra(w, id) { const b = w.extra.get(id); if (!b) return; w.extra.delete(id); takeOut(w, b); w.version++; }
  const NONE = { boxes: [], ramps: [] };
  const near = (w, x, z) => w.grid.get(cellOf(x, z)) || NONE;
  const inside = (o, x, z, r = 0) => x > o.x0 - r && x < o.x1 + r && z > o.z0 - r && z < o.z1 + r;
  const rampHeight = (r, x, z) => { const k = r.axis === 'x' ? (x - r.x0) / (r.x1 - r.x0) : (z - r.z0) / (r.z1 - r.z0); return r.h0 + (r.h1 - r.h0) * clamp(k); };
  // The highest thing to stand on that is no more than a step above y.
  function floorAt(w, x, z, y, r = 0) {
    let h = 0; const c = near(w, x, z);
    for (const b of c.boxes) if (b.y1 > h && b.y1 <= y + S.step && inside(b, x, z, r)) h = b.y1;
    for (const q of c.ramps) if (inside(q, x, z)) { const t = rampHeight(q, x, z); if (t > h && t <= y + S.step + 0.12) h = t; }
    return h;
  }
  const covered = (w, x, y, z) => near(w, x, z).boxes.some((b) => b.y0 > y + 0.5 && !b.glass && inside(b, x, z));

  // The first solid thing between two points: {t (0 to 1), x, y, z, nx, ny, nz, box} or null. skip(box): true to look through it.
  let stamp = 0;
  function rayHit(w, x, y, z, X, Y, Z, skip = null) {
    const dx = X - x, dy = Y - y, dz = Z - z, len = Math.hypot(dx, dy, dz); let bt = 2, bn = 0, bs = 0, bb = null; const mine = ++stamp, steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (CELL * 0.45))), slopes = []; let lastC = null;
    for (let i = 0; i <= steps; i++) {
      if (i / steps > bt + 1 / steps) break; const c = near(w, x + dx * i / steps, z + dz * i / steps); if (c === lastC) continue; lastC = c;
      for (const r of c.ramps) if (!slopes.includes(r)) slopes.push(r);
      for (const b of c.boxes) {
        if (b.stamp === mine) continue; b.stamp = mine; if (skip && skip(b)) continue;
        let t0 = 0, t1 = 1, n = 0, s = 0;
        if (Math.abs(dx) < 1e-9) { if (x < b.x0 || x > b.x1) continue; } else { let a = (b.x0 - x) / dx, e = (b.x1 - x) / dx, g = -1; if (a > e) { const q = a; a = e; e = q; g = 1; } if (a > t0) { t0 = a; n = 1; s = g; } if (e < t1) t1 = e; if (t0 > t1) continue; }
        if (Math.abs(dy) < 1e-9) { if (y < b.y0 || y > b.y1) continue; } else { let a = (b.y0 - y) / dy, e = (b.y1 - y) / dy, g = -1; if (a > e) { const q = a; a = e; e = q; g = 1; } if (a > t0) { t0 = a; n = 2; s = g; } if (e < t1) t1 = e; if (t0 > t1) continue; }
        if (Math.abs(dz) < 1e-9) { if (z < b.z0 || z > b.z1) continue; } else { let a = (b.z0 - z) / dz, e = (b.z1 - z) / dz, g = -1; if (a > e) { const q = a; a = e; e = q; g = 1; } if (a > t0) { t0 = a; n = 3; s = g; } if (e < t1) t1 = e; if (t0 > t1) continue; }
        if (t0 < bt) { bt = t0; bn = n; bs = s; bb = b; }
      }
    }
    if (dy < 0 && y >= 0 && Y < 0) { const t = -y / dy; if (t < bt) { bt = t; bn = 2; bs = 1; bb = null; } }
    if (slopes.length) { const many = Math.max(1, Math.ceil(len / 0.25)); for (let i = 1; i <= many; i++) { const t = i / many; if (t > bt) break; const px = x + dx * t, py = y + dy * t, pz = z + dz * t; if (slopes.some((r) => { if (!inside(r, px, pz)) return false; const h = rampHeight(r, px, pz); return py < h && py > h - 0.45; })) { bt = (i - 0.5) / many; bn = 2; bs = 1; bb = null; break; } } }
    if (bt > 1) return null;
    return { t: bt, x: x + dx * bt, y: y + dy * bt, z: z + dz * bt, nx: bn === 1 ? bs : 0, ny: bn === 2 ? bs : bn ? 0 : 1, nz: bn === 3 ? bs : 0, box: bb };
  }
  const sees = (w, a, b, skip = null) => !rayHit(w, a.x, a.y, a.z, b.x, b.y, b.z, skip);
  // How a shot flies. Both sides use this, so browsers draw it without being told every step.
  const shotAt = (s, t) => ({ x: s.x + s.vx * t, y: s.y + s.vy * t - S.shots[s.k].gravity * t * t / 2, z: s.z + s.vz * t });
  const aimAt = (yaw, pitch) => ({ x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) });
  // The pitch needed to land a shot of this speed on a target `far` away and `up` higher.
  function lob(speed, gravity, far, up) { const a = speed * speed, root = a * a - gravity * (gravity * far * far + 2 * up * a); return root < 0 ? Math.PI / 4 : Math.atan((a - Math.sqrt(root)) / (gravity * far || 1e-6)); }
  // Where each bullet of a shot goes. Shooter and server work this out from the same seed.
  function pellets(weapon, yaw, pitch, seed, k = 1) { const W = S.weapons[weapon], r = random(seed), out = []; for (let i = 0; i < (W.pellets || 1); i++) { const a = r() * 6.283, d = Math.sqrt(r()) * (W.spread || 0) * k; out.push(aimAt(yaw + Math.sin(a) * d / Math.max(0.3, Math.cos(pitch)), pitch + Math.cos(a) * d)); } return out; }
  // Where a built thing sits. turn 0: wide along x; 1: wide along z.
  const sizeOf = (b, turn) => (turn % 2 ? [b.d, b.w] : [b.w, b.d]);
  return { S, KINDS, ALLKINDS, WEAPONS, BUILDS, DO, UPGRADES, maps, clamp, angle, random, makeWorld, setDown, addExtra, removeExtra, near, inside, rampHeight, floorAt, covered, rayHit, sees, shotAt, aimAt, lob, pellets, sizeOf };
})();
if (typeof module !== 'undefined') module.exports = Shared;
