'use strict';
// Tumble Crown: settings, courses and obstacle movement. The server and every browser run this same
// file, so a course only needs its seed sent and a moving obstacle is in the same place for everyone.
// Directions: y is up, the courses run towards +z, and a yaw of 0 faces +z.
const Shared = (() => {
  // ---------- Settings you may want to tweak ----------
  const S = {
    maxPlayers: 20, minPlayers: 2,
    introSeconds: 5, resultSeconds: 7,
    // movement
    walk: 8, jump: 9.6, gravity: 24, dive: 12.5, diveSeconds: 0.55,
    radius: 0.45, height: 1.5, foot: 0.3, stepUp: 0.35,
    // weapons and shields
    weaponsLockedFor: 5, immuneSeconds: 1.5, fireGap: 0.35, boxSeconds: 6,
    shieldSeconds: 10, shieldHits: 3,
    weapons: {
      blaster: { name: 'Foam blaster', ammo: 3, speed: 38, gravity: 0, life: 1.3, push: 9, lift: 4, stun: 1, chance: 0.45 },
      goo: { name: 'Goo launcher', ammo: 2, speed: 26, gravity: 5, life: 2, push: 0, lift: 0, stun: 0, slow: 3, chance: 0.3 },
      bomb: { name: 'Bounce bomb', ammo: 1, speed: 17, lob: 6, gravity: 18, life: 2.5, push: 11, lift: 8, stun: 0.8, blast: 4.5, chance: 0.25 },
    },
    slowFactor: 0.5,
    // rounds, in the order they are played
    rounds: [
      { kind: 'race', name: 'Obstacle race', goal: 'Reach the finish line!', seconds: 120 },
      { kind: 'tiles', name: 'Falling tiles', goal: 'Tiles vanish after you step on them. Stay up!', seconds: 120 },
      { kind: 'beam', name: 'Spinning beam', goal: 'Jump the beam. Don’t get swept off!', seconds: 90 },
      { kind: 'climb', name: 'Crown climb', goal: 'First to grab the crown wins the show!', seconds: 150 },
    ],
    tileFallsAfter: 0.6, tileDecayFrom: 45, // seconds; from then on tiles also vanish by themselves
  };
  const qualifiers = (n) => Math.min(n, Math.max(2, Math.ceil(n * 2 / 3)));

  function random(seed) { // the same seed always gives the same numbers
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- Courses ----------
  // solids: boxes with their centre at x,y,z and size w,h,d; `move` slides them sideways.
  // cyls: upright cylinders whose top is at y. spinners: bars turning flat. hammers: swinging balls.
  const empty = (kind) => ({ kind, solids: [], cyls: [], spinners: [], hammers: [], checkpoints: [], boxes: [], path: [], tiles: null, beam: null, finish: null, crown: null, killY: -15 });

  function trackCourse(kind, seed) {
    const rnd = random(seed), between = (a, b) => a + rnd() * (b - a), side = () => (rnd() < 0.5 ? -1 : 1);
    const c = empty(kind);
    let z = -10, y = 0;
    const block = (len, w, look, extra) => { // a platform whose top is at y, starting at z
      const s = { x: 0, y: y - 0.5, z: z + len / 2, w, h: 1, d: len, look, ...extra };
      c.solids.push(s);
      c.path.push(c.solids.length - 1);
      z += len;
      return s;
    };
    const pad = (len) => {
      c.checkpoints.push({ x: 0, y, z: z + 1.5 });
      const at = z;
      block(len, 14, 'pad');
      return at;
    };
    const sections = {
      spin() {
        const at = z;
        block(26, 14, 'floor');
        for (const dz of [7, 19]) c.spinners.push({ x: 0, y: y + 0.55, z: at + dz, len: 6, speed: side() * between(1.5, 2.1), phase: between(0, 6), r: 0.3 });
      },
      movers(rise) {
        for (let i = 0; i < 3; i++) {
          z += 2.8; y += rise;
          block(5, 5, 'mover', { move: { amp: between(2.4, 3.4), period: between(4, 5.5), phase: between(0, 6) } });
        }
        z += 2.8; y += rise;
      },
      hammers() {
        const at = z;
        block(27, 5.5, 'floor');
        for (const dz of [6, 13.5, 21]) c.hammers.push({ x: 0, y: y + 7.6, z: at + dz, len: 6.2, amp: 1.05, period: between(2.6, 3.4), phase: between(0, 6), r: 1.1 });
      },
      stones(rise) {
        let last = side();
        for (let i = 0; i < 5; i++) {
          z += 2.4; y += rise;
          last = -last;
          block(3.4, 3.6, 'stone', { x: last * between(0.8, 2.2) });
        }
        z += 2.4; y += rise;
      },
      steps() {
        for (let i = 0; i < 5; i++) { y += 1.2; block(4, 10, 'step'); }
      },
      sweep() {
        const at = z;
        block(26, 12, 'floor');
        for (let i = 0; i < 4; i++) {
          c.solids.push({ x: 0, y: y + 1.2, z: at + 4 + i * 6, w: 5.5, h: 2.4, d: 1, look: 'wall', move: { amp: 3.6, period: between(3.4, 4.6), phase: i * 1.7 + between(0, 1) } });
        }
      },
    };

    block(20, 16, 'start');
    c.checkpoints.push({ x: 0, y: 0, z: -4 });
    let order;
    if (kind === 'race') {
      const all = ['spin', 'movers', 'hammers', 'stones', 'steps', 'sweep'];
      const shuffle = (list) => { list = list.slice(); for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };
      order = [...shuffle(all), ...shuffle(all).slice(0, 2)];
    } else order = ['steps', 'movers', rnd() < 0.5 ? 'hammers' : 'spin', 'stones', 'steps', 'sweep', 'movers', 'steps'];
    const rise = kind === 'climb' ? 0.9 : 0;
    order.forEach((name, i) => {
      sections[name](rise);
      if (i === order.length - 1) return;
      const at = pad(9);
      for (const x of [-4.5, 0, 4.5]) c.boxes.push({ x, y: y + 1, z: at + 6 });
    });
    c.sections = order;
    const end = pad(16);
    if (kind === 'race') c.finish = end + 6;
    else c.crown = { x: 0, y: y + 1.7, z: end + 9 };
    c.length = end + 6;
    return c;
  }

  const TILE = 2.2, FLOOR_DROP = 7;
  function tileCourse() {
    const c = empty('tiles');
    c.tiles = [];
    for (let f = 0; f < 3; f++) for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
      if (Math.hypot(i, j) <= 5.2) c.tiles.push({ x: i * TILE, y: -f * FLOOR_DROP, z: j * TILE, floor: f }); // y is the top
    }
    c.boxes = [{ x: 0, y: 1, z: 0 }, { x: 5 * TILE, y: 1, z: 0 }, { x: -5 * TILE, y: 1, z: 0 }, { x: 0, y: 1 - FLOOR_DROP, z: 0 }];
    c.killY = -2 * FLOOR_DROP - 8;
    return c;
  }
  function beamCourse(seed) {
    const c = empty('beam');
    c.cyls.push({ x: 0, y: 0, z: 0, r: 11, h: 2, look: 'disc' }, { x: 0, y: 3, z: 0, r: 1.4, h: 3, look: 'hub' });
    c.beam = { x: 0, z: 0, len: 11, r: 0.35, dir: random(seed)() < 0.5 ? -1 : 1 };
    c.boxes = [0, 1, 2].map((i) => ({ x: Math.sin(i * 2.094) * 8, y: 1, z: Math.cos(i * 2.094) * 8 }));
    c.killY = -10;
    return c;
  }
  const makeCourse = (kind, seed) => (kind === 'tiles' ? tileCourse() : kind === 'beam' ? beamCourse(seed) : trackCourse(kind, seed));

  function spawnPoint(course, i, n) {
    if (course.tiles || course.beam) {
      const a = i / n * Math.PI * 2, r = 6.6;
      return { x: Math.sin(a) * r, y: 0, z: Math.cos(a) * r, yaw: a + Math.PI };
    }
    return { x: (i % 5 - 2) * 2.6, y: 0, z: 4 - Math.floor(i / 5) * 2.6, yaw: 0 };
  }

  // ---------- Where moving things are, t seconds into the round ----------
  const wave = (m, t) => Math.sin(t / m.period * Math.PI * 2 + m.phase);
  const solidX = (s, t) => (s.move ? s.x + s.move.amp * wave(s.move, t) : s.x);
  const spinnerAngle = (s, t) => s.phase + s.speed * t;
  function hammerAt(m, t) {
    const a = m.amp * wave(m, t);
    return { a, x: m.x + m.len * Math.sin(a), y: m.y - m.len * Math.cos(a), z: m.z, dir: Math.sign(Math.cos(t / m.period * Math.PI * 2 + m.phase)) || 1 };
  }
  // The beam drops in during the first moments, then keeps getting faster.
  function beamAt(b, t) {
    t = Math.max(0, t);
    const speed = 0.9 + 0.027 * t;
    return { angle: b.dir * (0.9 * t + 0.0135 * t * t), speed: b.dir * speed, y: 0.55 + 6 * Math.max(0, 1 - t / 1.5) };
  }

  // ---------- Tiles under someone's feet ----------
  function tilesUnder(course, x, y, z, margin) {
    const out = [], reach = TILE / 2 + margin;
    course.tiles.forEach((q, i) => {
      if (Math.abs(q.y - y) < 0.25 && Math.abs(q.x - x) < reach && Math.abs(q.z - z) < reach) out.push(i);
    });
    return out;
  }
  return { S, TILE, qualifiers, random, makeCourse, spawnPoint, solidX, spinnerAngle, hammerAt, beamAt, tilesUnder };
})();
if (typeof module !== 'undefined') module.exports = Shared;
