'use strict';
// Castle Siege: settings and the castle. The server and every browser run this same file, so both agree on every
// wall and stair. Distances are in metres, y is up. The castle's front wall is at z = 0 and the attackers come from +z.
// A yaw of 0 looks towards +z; a positive pitch looks up.
const Shared = (() => {
  // ---------- Settings you may want to tweak ----------
  const S = {
    maxPlayers: 10, minutes: [6, 8, 10], countdown: 6, between: 12,
    respawn: { att: 6, def: 8, open: 5, each: 1.2 }, safeSeconds: 2.5, gravity: 18, run: 5.4, climb: 2.4, jump: 6.2, tall: 1.8, radius: 0.36, step: 0.5, eye: 1.64,
    fall: { free: 4.2, each: 11 },
    classes: {
      archer: { name: 'Archer', icon: '🏹', health: 100, speed: 1.04, draw: 0.95, wait: 0.35, damage: 36, least: 0.3, speedShot: 52, fire: { wait: 6, burn: 6, seconds: 4 },
        attack: 'Hold to draw your longbow, let go to shoot', special: 'Fire arrow', note: 'Headshots do double damage.' },
      knight: { name: 'Knight', icon: '🛡️', health: 170, speed: 0.95, wait: 0.75, damage: 52, reach: 2.7, arc: 0.85, block: 0.12, blockArc: 1.15,
        attack: 'Swing your sword', special: 'Hold to raise your shield', note: 'A raised shield stops almost everything from the front, and from above.' },
      wizard: { name: 'Wizard', icon: '🔮', health: 95, speed: 1, wait: 1, damage: 14, splash: 1.8, speedShot: 30, ward: { wait: 14, seconds: 4, wide: 2.2, high: 2.6, far: 2 },
        attack: 'Throw an orb of magic', special: 'Magic barrier: stops shots for 4 seconds', note: 'Orbs burst, so aim at the ground between enemies.' },
    },
    head: 2, // how much more a headshot hurts
    shots: { arrow: { gravity: 9, life: 5 }, fire: { gravity: 9, life: 5 }, bolt: { gravity: 6, life: 4 }, great: { gravity: 5, life: 4 }, orb: { gravity: 3, life: 4 }, boulder: { gravity: 12, life: 12 }, rain: { gravity: 9, life: 5 } },
    // Earned powers. Hits on players count `hero` times; on soldiers once.
    powers: { hero: 2, rest: 45, restDragon: 70,
      barrage: { need: 6, warn: 2, seconds: 4, radius: 5, arrows: 120, damage: 24, reach: 90 },
      ogre: { need: 12, seconds: 60, bolts: 3, speed: 4.2, tall: 5, radius: 1.3, reach: 3.6, wait: 1.7, damage: 45, gate: 150, slow: 0.5 },
      horn: { need: 12, seconds: 8, radius: 11, take: 0.5, push: 6 },
      dragon: { need: 10, health: 105, bolt: 65, arrow: 7, orb: 12, high: 9, speed: 15, before: 3.2, line: 36, wide: 3, damage: 28, burn: 10, seconds: 5, after: 4 } },
    gate: { health: 1500, sword: 7, orb: 10, arrow: 1, fix: 40, rebuild: 9, back: 0.35 },
    weak: { health: 650, sword: 2, orb: 7, fix: 25, rebuild: 14, back: 0.4 },
    barricade: { health: 260, sword: 22, orb: 20, build: 4, burn: 12 },
    repair: { reach: 3.4, quiet: 5, weapon: 40 },
    ballista: { health: 160, wait: 5, soldierWait: 9, speedShot: 62, damage: 140, machine: 0.4, pierce: 4, off: 0.03 },
    crossbow: { health: 120, wait: 0.24, bolts: 8, reload: 4, soldierWait: 1.8, speedShot: 56, damage: 20, off: 0.035 },
    mount: { high: 1.75, out: 1.5, turn: 1.58 }, // where bolts leave a mounted weapon
    oil: { heat: 25, splash: 26, burn: 11, lit: 21, seconds: 6, litSeconds: 9, radius: 2.7, slow: 0.45 },
    catapult: { health: 380, wait: 12, scatter: 4, blast: 3.2, damage: 62, gate: 95, weak: 115, weapon: 80, back: 60, flight: 3.1 },
    ram: { health: 520, speed: 1.7, wait: 2.6, damage: 62, crew: 4, back: 60, arrow: 0.15, burn: 9 },
    ladder: { back: 22, raise: 2, push: 1.4 },
    soldiers: { most: 12, wave: 14, health: 48, speed: 3.4, sword: { damage: 13, wait: 1.3, reach: 2 }, bow: { damage: 9, wait: 3.2, speedShot: 40, off: 0.05, sees: 46 } },
    capture: { seconds: 20, radius: 6 },
  };
  const KINDS = Object.keys(S.classes);
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  function random(seed) { // the same seed always gives the same numbers
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---------- Places ----------
  const WALK = 7, GATEHOUSE = 9, TOWER = 10, EDGE = { x: 41, front: 78, back: -47 };
  const PLACES = {
    gate: { x: 0, z: 0.6, wide: 2.4, high: 5 },
    weak: [{ id: 'weakL', x: -19.5 }, { id: 'weakR', x: 19.5 }], // 5 m wide
    ladders: [-23.3, -12.6, 12.6, 23.3],
    throne: { x: 0, y: 0, z: -37 }, throneSeat: { x: 0, z: -42 },
    camp: { x: 0, z: 66 }, forward: { x: 12, z: 36 }, fallBack: { x: 28, z: -12 }, // where each side comes back once the castle is open
    barracks: [{ x: -21, z: -37 }, { x: 21, z: -37 }],
    catapult: { x: -15, z: 57 }, ram: { x: 6, z: 56 },
    ballistae: [{ id: 'balL', x: -32, y: TOWER, z: -0.1 }, { id: 'balR', x: 32, y: TOWER, z: -0.1 }],
    crossbows: [{ id: 'cboL', x: -9.6 - 1.6, y: WALK, z: -1.35 }, { id: 'cboR', x: 9.6 + 1.6, y: WALK, z: -1.35 }],
    oils: [{ id: 'oil0', x: -3.6, y: GATEHOUSE, z: 0.6 }, { id: 'oil1', x: 0, y: GATEHOUSE, z: 0.6 }, { id: 'oil2', x: 3.6, y: GATEHOUSE, z: 0.6 }],
    barricades: [{ id: 'barF', x: 0, z: -27.2, wide: 2.2, turn: 0 }, { id: 'barL', x: -11.2, z: -36.5, wide: 1.3, turn: 1 }, { id: 'barR', x: 11.2, z: -36.5, wide: 1.3, turn: 1 }],
  };
  // Where orders can send the machines.
  const AREAS = {
    gate: { name: 'Gate', x: 0, y: 3, z: 1 }, weakL: { name: 'Left wall', x: 19.5, y: 4, z: 0 }, weakR: { name: 'Right wall', x: -19.5, y: 4, z: 0 },
    towerL: { name: 'Left tower', x: 32, y: 10, z: -2 }, towerR: { name: 'Right tower', x: -32, y: 10, z: -2 }, yard: { name: 'Courtyard', x: 0, y: 1, z: -15 },
  };
  // Left and right are as the attackers see them, and they face -z, so their left is +x... so swap the ids to match.
  AREAS.weakL.x = -19.5; AREAS.weakR.x = 19.5; AREAS.towerL.x = -32; AREAS.towerR.x = 32;

  // ---------- The ground ----------
  function height(x, z) {
    const k = clamp((z - 6) / 14); // flat round the castle
    if (!k) return 0;
    const s = k * k * (3 - 2 * k), road = Math.exp(-((x - Math.sin(z * 0.05) * 3) ** 2) / 30);
    let h = Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.09) * 0.7 + Math.sin(x * 0.045 - z * 0.06) * 0.9 + Math.sin(x * 0.27 + z * 0.21) * 0.14;
    h *= 1 - road * 0.75;
    const side = clamp((Math.abs(x) - 34) / 12); h += side * side * 3.5;
    return h * s;
  }

  // ---------- The castle ----------
  // boxes: {a, b (corners as [x, y, z]), look, id?}. ramps: stairs that rise along x or z from h0 to h1.
  function makeWorld() {
    const boxes = [], ramps = [], props = [];
    const box = (x0, x1, y0, y1, z0, z1, look, o = {}) => { const b = { x0, x1, y0, y1, z0, z1, look, ...o }; boxes.push(b); return b; };
    const ramp = (x0, x1, z0, z1, axis, h0, h1, look, y0 = 0) => ramps.push({ x0, x1, z0, z1, axis, h0, h1, y0, look }); // h0 at the low end of the axis, h1 at the high end
    const { weak, ladders } = PLACES;
    // The front wall, in pieces. The weak pieces can be knocked out.
    const front = (x0, x1, o) => box(x0, x1, 0, WALK, -4, 0, 'wall', o);
    for (const k of [-1, 1]) { const s = (a, b, o) => front(Math.min(k * a, k * b), Math.max(k * a, k * b), o); s(6, 17); s(22, 28); }
    for (const q of weak) front(q.x - 2.5, q.x + 2.5, { id: q.id, weak: true });
    // Its parapet: a low wall with taller teeth, left out where ladders lean.
    const teeth = (x0, x1, y, z0, z1, axis, skip = [], id) => {
      for (let t = x0 + 0.35; t < x1 - 0.5; t += 1.9) {
        const u = Math.min(x1 - 0.05, t + 1.05); if (skip.some((s) => s > t - 0.75 && s < u + 0.75)) continue; // gaps for ladders and weapons
        if (axis === 'x') box(t, u, y + 0.95, y + 1.95, z0, z1, 'tooth', id ? { id } : {}); else box(z0, z1, y + 0.95, y + 1.95, t, u, 'tooth', id ? { id } : {});
      }
    };
    const parapet = (x0, x1, y, id) => { box(x0, x1, y, y + 0.95, -0.55, 0, 'parapet', id ? { id } : {}); teeth(x0, x1, y, -0.55, 0, 'x', [...ladders, ...PLACES.crossbows.flatMap((q) => [q.x - 1.3, q.x, q.x + 1.3])], id); };
    parapet(-17, -9.9, WALK); parapet(9.9, 17, WALK); parapet(-28, -22, WALK); parapet(22, 28, WALK);
    for (const q of weak) parapet(q.x - 2.5, q.x + 2.5, WALK, q.id);
    // The gatehouse, with the passage through it.
    box(-6, -2.4, 0, GATEHOUSE, -6, 1.6, 'block'); box(2.4, 6, 0, GATEHOUSE, -6, 1.6, 'block'); box(-2.4, 2.4, 5, GATEHOUSE, -6, 1.6, 'block', { arch: true });
    box(-6.3, 6.3, GATEHOUSE - 0.5, GATEHOUSE, 1.6, 2.3, 'ledge'); box(-6.3, 6.3, GATEHOUSE, GATEHOUSE + 0.95, 1.75, 2.3, 'parapet');
    for (const x of [-5.4, -1.8, 1.8, 5.4]) box(x - 0.55, x + 0.55, GATEHOUSE + 0.95, GATEHOUSE + 1.95, 1.75, 2.3, 'tooth');
    for (const k of [-1, 1]) box(k > 0 ? 6 : -6.3, k > 0 ? 6.3 : -6, GATEHOUSE, GATEHOUSE + 0.95, 0, 1.75, 'parapet');
    ramp(-9.9, -6, -4, 0, 'x', WALK, GATEHOUSE, 'stair', WALK); ramp(6, 9.9, -4, 0, 'x', GATEHOUSE, WALK, 'stair', WALK);
    parapet(-9.9, -6.3, WALK + 0.9); parapet(6.3, 9.9, WALK + 0.9); box(-9.9, -6.3, WALK, WALK + 0.9, -0.55, 0, 'parapet'); box(6.3, 9.9, WALK, WALK + 0.9, -0.55, 0, 'parapet');
    // Corner towers.
    for (const k of [-1, 1]) {
      const X = (a, b) => [Math.min(k * a, k * b), Math.max(k * a, k * b)], bx = (a, b, ...r) => box(...X(a, b), ...r);
      bx(28, 36, 0, TOWER, -7, 1.4, 'block'); bx(27.8, 36.2, TOWER - 0.5, TOWER, 1.4, 2, 'ledge');
      bx(27.8, 36.2, TOWER, TOWER + 0.95, 1.45, 2, 'parapet'); teeth(...X(27.8, 36.2), TOWER, 1.45, 2, 'x', [28.3, 29.3, 30.2, 31.2, 32, 32.8, 33.8].map((x) => k * x));
      bx(35.6, 36.2, TOWER, TOWER + 0.95, -7, 1.45, 'parapet'); teeth(-7, 1.2, TOWER, ...X(35.6, 36.2), 'z');
      bx(28, 36.2, TOWER, TOWER + 0.95, -7, -6.5, 'parapet'); bx(28, 28.5, TOWER, TOWER + 0.3, 0.1, 1.45, 'parapet'); // low, so that a ballista can reach the gate
      const r = X(24.6, 28); ramp(...r, -4, -0.55, 'x', k > 0 ? WALK : TOWER, k > 0 ? TOWER : WALK, 'stair', WALK);
      bx(28, 28.5, TOWER, TOWER + 0.95, -6.5, -4, 'parapet');
      // side and back walls
      bx(32, 35, 0, WALK, -46, -7, 'wall'); bx(34.5, 35, WALK, WALK + 0.95, -46, -7, 'parapet'); teeth(-46, -7, WALK, ...X(34.5, 35), 'z');
      // Stairs from the courtyard: one by the gatehouse, one near the tower.
      const q = X(6.4, 14.6); ramp(...q, -6.2, -4, 'x', k > 0 ? 0 : WALK, k > 0 ? WALK : 0, 'stair'); bx(14.6, 16.4, 0, WALK, -6.2, -4, 'block');
      ramp(...X(22.2, 24.4), -13.4, -5.6, 'z', 0, WALK, 'stair'); bx(22.2, 24.4, 0, WALK, -5.6, -4, 'block');
    }
    box(-35, 35, 0, WALK, -46, -44.5, 'wall'); box(-35, 35, WALK, WALK + 0.95, -46, -45.5, 'parapet'); teeth(-35, 35, WALK, -46, -45.5, 'x');
    // The keep, with the throne room inside.
    const K = 11, H = 9;
    box(-K, -2.2, 0, H, -27.9, -26.5, 'block'); box(2.2, K, 0, H, -27.9, -26.5, 'block'); box(-2.2, 2.2, 4.6, H, -27.9, -26.5, 'block', { arch: true });
    for (const k of [-1, 1]) {
      const X = (a, b) => [Math.min(k * a, k * b), Math.max(k * a, k * b)], bx = (a, b, ...r) => box(...X(a, b), ...r);
      bx(K - 0.2, K + 1.2, 0, H, -35.2, -26.5, 'block'); bx(K - 0.2, K + 1.2, 0, H, -44.5, -37.8, 'block'); bx(K - 0.2, K + 1.2, 3.2, H, -37.8, -35.2, 'block', { arch: true });
      for (const z of [-31, -35, -39]) bx(6.3, 7.3, 0, 7.6, z - 0.5, z + 0.5, 'column');
    }
    box(-K, K, 0, H, -44.5, -43.4, 'block');
    box(-K - 1.2, K + 1.2, H, H + 0.5, -44.5, -26.5, 'ceiling');
    box(-2.6, 2.6, 0, 0.35, -43.4, -40.4, 'dais'); box(-1.9, 1.9, 0.35, 0.7, -43.4, -41, 'dais'); box(-0.75, 0.75, 0.7, 1.25, -42.7, -41.7, 'throne'); box(-0.75, 0.75, 0.7, 3.2, -42.95, -42.7, 'throne');
    // Courtyard: roofs to shelter under, and cover.
    for (const k of [-1, 1]) {
      const X = (a, b) => [Math.min(k * a, k * b), Math.max(k * a, k * b)], bx = (a, b, ...r) => box(...X(a, b), ...r);
      bx(26, 32, 3.1, 3.3, -29, -18, 'shed'); for (const z of [-28.7, -23.5, -18.3]) bx(26, 26.3, 0, 3.1, z - 0.15, z + 0.15, 'post');
      bx(29.6, 31.6, 0, 1.1, -27.6, -25.4, 'crate'); bx(30.3, 31.7, 0, 1.3, -21, -19.4, 'hay'); bx(27.6, 29, 0, 0.9, -20.6, -19.4, 'crate');
      bx(13, 15.2, 0, 1.3, -17.4, -15.9, 'hay'); bx(5, 6.2, 0, 1.05, -21.6, -20.4, 'crate');
    }
    box(-1.3, 1.3, 0, 0.95, -17.3, -14.7, 'well');
    // The field: wooden screens, rocks and stumps to hide behind.
    const rnd = random(5), g = (x, z) => height(x, z);
    for (const [x, z] of [[-9, 13], [9.5, 15], [-20, 19], [21, 20], [0.5, 25], [-13, 31], [14, 32], [-27, 34], [27, 36], [2, 43]]) box(x - 1.5, x + 1.5, g(x, z) - 0.3, g(x, z) + 1.75, z - 0.18, z + 0.18, 'mantlet');
    for (const [x, z, s] of [[-31, 12, 1.7], [31, 13, 1.5], [-5.5, 36, 1.1], [18, 46, 1.4], [-24, 47, 1.6], [33, 45, 1.9], [-34, 28, 1.8]]) box(x - s, x + s, g(x, z) - 0.6, g(x, z) + s * 1.1, z - s * 0.8, z + s * 0.8, 'rock', { seed: rnd() * 1e4 | 0 });
    for (const x of [-24, -12, 12, 24]) props.push({ look: 'tent', x, z: 71, turn: 0 });
    for (const x of [-24, -12, 12, 24]) box(x - 1.9, x + 1.9, 0, g(x, 71) + 2.2, 69, 73, 'tent');
    const w = { boxes, ramps, props, height, down: new Set(), up: new Set(), ladders: [null, null, null, null], version: 0 };
    // Things that can be there or not: the gate, both weak pieces, and barricades.
    const G = PLACES.gate; box(-G.wide, G.wide, 0, G.high, 0.4, 0.8, 'gate', { id: 'gate' });
    for (const b of PLACES.barricades) { const [a, c] = b.turn ? [0.35, b.wide] : [b.wide, 0.35]; box(b.x - a, b.x + a, 0, 2.1, b.z - c, b.z + c, 'barricade', { id: b.id }); w.down.add(b.id); }
    // Rubble where a weak piece used to be.
    for (const q of weak) { const o = { needs: q.id }; ramps.push({ x0: q.x - 2.5, x1: q.x + 2.5, z0: -2, z1: 3.2, axis: 'z', h0: 1.5, h1: 0, y0: 0, look: 'rubble', ...o }, { x0: q.x - 2.5, x1: q.x + 2.5, z0: -7, z1: -2, axis: 'z', h0: 0, h1: 1.5, y0: 0, look: 'rubble', ...o }); }
    refresh(w);
    return w;
  }
  // Works out which boxes are there now. down: ids that are gone.
  function refresh(w) { w.solid = w.boxes.filter((b) => !b.id || !w.down.has(b.id)); w.slopes = w.ramps.filter((r) => !r.needs || w.down.has(r.needs)); w.version++; index(w); }
  function setDown(w, id, gone) { if (gone) w.down.add(id); else w.down.delete(id); refresh(w); }
  // A grid of 4 m squares, so that only nearby pieces are looked at.
  const CELL = 4, cellOf = (x, z) => Math.floor((x + 60) / CELL) * 100 + Math.floor((z + 60) / CELL);
  function index(w) {
    w.grid = new Map();
    const put = (o, kind) => { for (let x = Math.floor((o.x0 - 0.5 + 60) / CELL); x <= Math.floor((o.x1 + 0.5 + 60) / CELL); x++) for (let z = Math.floor((o.z0 - 0.5 + 60) / CELL); z <= Math.floor((o.z1 + 0.5 + 60) / CELL); z++) { const k = x * 100 + z; let c = w.grid.get(k); if (!c) w.grid.set(k, c = { boxes: [], ramps: [] }); c[kind].push(o); } };
    for (const b of w.solid) put(b, 'boxes'); for (const r of w.slopes) put(r, 'ramps');
  }
  const NONE = { boxes: [], ramps: [] };
  const near = (w, x, z) => w.grid.get(cellOf(x, z)) || NONE;
  const inside = (o, x, z, r = 0) => x > o.x0 - r && x < o.x1 + r && z > o.z0 - r && z < o.z1 + r;
  const rampHeight = (r, x, z) => { const k = r.axis === 'x' ? (x - r.x0) / (r.x1 - r.x0) : (z - r.z0) / (r.z1 - r.z0); return r.h0 + (r.h1 - r.h0) * clamp(k); };
  // The highest thing to stand on that is no more than a step above y.
  function floorAt(w, x, z, y, r = 0) {
    let h = height(x, z); const c = near(w, x, z);
    for (const b of c.boxes) if (b.y1 > h && b.y1 <= y + S.step && inside(b, x, z, r)) h = b.y1;
    for (const q of c.ramps) if (inside(q, x, z)) { const t = rampHeight(q, x, z); if (t > h && t <= y + S.step + 0.12) h = t; }
    return h;
  }
  // Is there a roof overhead?
  const covered = (w, x, y, z) => near(w, x, z).boxes.some((b) => b.y0 > y + 0.5 && inside(b, x, z)) ;

  // The first solid thing between two points: {t (0 to 1), x, y, z, nx, ny, nz, box} or null.
  function rayHit(w, x, y, z, X, Y, Z) {
    const dx = X - x, dy = Y - y, dz = Z - z, len = Math.hypot(dx, dy, dz); let best = null;
    const seen = new Set(), steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (CELL * 0.45)));
    for (let i = 0; i <= steps; i++) {
      const c = near(w, x + dx * i / steps, z + dz * i / steps);
      for (const b of c.boxes) {
        if (seen.has(b)) continue; seen.add(b);
        let t0 = 0, t1 = 1, n = 0, s = 0, miss = false;
        for (const [p, d, lo, hi, axis] of [[x, dx, b.x0, b.x1, 1], [y, dy, b.y0, b.y1, 2], [z, dz, b.z0, b.z1, 3]]) {
          if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { miss = true; break; } continue; }
          let a = (lo - p) / d, e = (hi - p) / d, side = -1; if (a > e) { [a, e] = [e, a]; side = 1; }
          if (a > t0) { t0 = a; n = axis; s = side; } if (e < t1) t1 = e; if (t0 > t1) { miss = true; break; }
        }
        if (!miss && (!best || t0 < best.t)) best = { t: t0, nx: n === 1 ? s : 0, ny: n === 2 ? s : n ? 0 : 1, nz: n === 3 ? s : 0, box: b };
      }
    }
    // Ground and stairs, by walking along the line.
    const many = Math.max(1, Math.ceil(len / 0.25));
    for (let i = 1; i <= many; i++) {
      const t = i / many; if (best && t > best.t) break;
      const px = x + dx * t, py = y + dy * t, pz = z + dz * t; let under = py < height(px, pz);
      if (!under && py < TOWER + 0.3) under = near(w, px, pz).ramps.some((r) => inside(r, px, pz) && py < rampHeight(r, px, pz) && py > r.y0 - 0.1);
      if (under) { best = { t: (i - 0.5) / many, nx: 0, ny: 1, nz: 0, box: null }; break; }
    }
    if (best) { best.x = x + dx * best.t; best.y = y + dy * best.t; best.z = z + dz * best.t; }
    return best;
  }
  const sees = (w, a, b) => !rayHit(w, a.x, a.y, a.z, b.x, b.y, b.z);
  // How a shot flies. Both sides use this, so browsers draw it without being told every step.
  const shotAt = (s, t) => ({ x: s.x + s.vx * t, y: s.y + s.vy * t - S.shots[s.k].gravity * t * t / 2, z: s.z + s.vz * t });
  const aimAt = (yaw, pitch) => ({ x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) });
  // The pitch needed to land a shot of this speed on a target `far` away and `up` higher.
  function lob(speed, gravity, far, up) { const a = speed * speed, root = a * a - gravity * (gravity * far * far + 2 * up * a); return root < 0 ? Math.PI / 4 : Math.atan((a - Math.sqrt(root)) / (gravity * far || 1e-6)); }
  // Where a dragon is, t seconds after it was called. The line is centred on (x, z) and runs along yaw.
  function dragonAt(d, t) {
    const D = S.powers.dragon, off = D.line / 2 + D.before * D.speed; let s = t * D.speed - off; const out = Math.max(0, Math.abs(s) - D.line / 2 - 2), k = d.fled ? Math.max(0, t - d.fled) : 0;
    s += k * k * 3; const side = Math.sin(Math.max(-1, Math.min(1, s / off)) * 1.4) * 5 + k * k * 4;
    return { x: d.x + Math.sin(d.yaw) * s + Math.cos(d.yaw) * side, y: D.high + (d.base || 0) + out * out * 0.022 + out * 0.2 + k * k * 5, z: d.z + Math.cos(d.yaw) * s - Math.sin(d.yaw) * side, s, fire: !d.fled && Math.abs(s) < D.line / 2 };
  }
  const dragonLasts = () => { const D = S.powers.dragon; return (D.line + D.before * D.speed * 2) / D.speed; };
  // The arrows of a barrage: the same on every computer. Each is {at, x, y, z, vx, vy, vz}.
  function barrage(o) { const B = S.powers.barrage, r = random(o.seed), list = []; for (let i = 0; i < B.arrows; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * B.radius, vx = -0.13 * 26, vz = o.from * 9, fall = 1.25; list.push({ at: B.warn - fall + r() * B.seconds, x: o.x + Math.sin(a) * d - vx * fall, y: (o.y || 0) + 26 * fall + 4.5 * fall * fall, z: o.z + Math.cos(a) * d - vz * fall, vx, vy: -26, vz }); } return list.sort((p, q) => p.at - q.at); }
  const holeOpen = (w) => w.down.has('gate') || w.down.has('weakL') || w.down.has('weakR');
  const ladderZ = (y) => 1.9 - 1.75 * clamp(y / (WALK + 1)); // a ladder leans on the wall
  return { S, KINDS, PLACES, AREAS, WALK, GATEHOUSE, TOWER, EDGE, clamp, angle, random, height, makeWorld, setDown, refresh, near, inside, rampHeight, floorAt, covered, rayHit, sees, shotAt, aimAt, lob, dragonAt, dragonLasts, barrage, holeOpen, ladderZ };
})();
if (typeof module !== 'undefined') module.exports = Shared;
