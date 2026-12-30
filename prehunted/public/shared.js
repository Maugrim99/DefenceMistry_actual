'use strict';
// Pre-Hunted: settings, the valley and the lava. The server and every browser run this same file, so a
// valley only needs its seed sent. y is up, and a yaw of 0 faces +z. Distances are in metres.
const Shared = (() => {
  // ---------- Settings you may want to tweak ----------
  const S = {
    maxPlayers: 20, minPlayers: 2, minutes: [5, 10, 15],
    respawnSeconds: 4, safeSeconds: 3, countdown: 4,
    gravity: 22, radius: (players) => Math.min(100, 38 + 3.2 * players), // of the valley
    // health; speed and turn (radians a second, for the big ones); size: collision radius and height
    // reach and arc: how far and how wide (radians to either side) the close attack goes. wait: seconds between attacks
    creatures: {
      spear: { name: 'Spear hunter', icon: '🔱', health: 125, speed: 7, size: [0.4, 1.8], damage: 44, wait: 0.9, jab: 20, jabReach: 2.6, arc: 0.8, punch: 10, throwSpeed: 27, spears: 2, newSpear: 6, specialWait: 4, brace: 2.5, braceDamage: 50,
        attack: 'Throw a spear, or jab up close', special: 'Brace: stops a charging triceratops', note: 'Pick your two spears up again after throwing them.' },
      bow: { name: 'Bow hunter', icon: '🏹', health: 110, speed: 7.2, size: [0.4, 1.8], damage: 30, least: 11, wait: 0.35, draw: 0.9, arrowSpeed: 44, specialWait: 3, roll: 0.45, rollSpeed: 13,
        attack: 'Hold to draw the bow, let go to shoot', special: 'Dodge roll: nothing hits you while rolling', note: 'Keep your distance. You are fragile and slow while drawing.' },
      rex: { name: 'T. rex', icon: '🦖', health: 260, speed: 7.4, turn: 2, size: [1.2, 3.8], damage: 40, wait: 1.7, reach: 4.2, arc: 0.85, specialWait: 10, roar: 14, roarSeconds: 2,
        attack: 'Bite whatever is in front of you', special: 'Roar: slows everyone nearby', note: 'You turn slowly, so don’t let them get behind you.' },
      trike: { name: 'Triceratops', icon: '🦏', health: 260, speed: 5.5, turn: 2.8, size: [1.2, 2.4], damage: 25, wait: 0.9, reach: 3.6, arc: 0.8, specialWait: 5, charge: 2, chargeSpeed: 13, chargeTurn: 0.7, chargeDamage: 55, frill: 0.3, rear: 1.25,
        attack: 'Jab with your horns', special: 'Charge straight ahead', note: 'Your frill blocks most damage from the front. Eat bushes, not meat.' },
      ptero: { name: 'Pterodactyl', icon: '🦅', health: 135, speed: 4, glide: 12, turn: 2.6, size: [0.5, 1.2], damage: 60, wait: 1.25, reach: 2.4, arc: 0.9, peck: 12, dive: 0.8, diveSpeed: 22, flap: 7, flapCost: 0.1, rest: 0.3, glideRest: 0.05, swoop: 9, ceiling: 24, specialWait: 6, grab: 3.6, carry: 3, claws: 15,
        attack: 'In the air: dive where you look. On the ground: peck', special: 'Grab a hunter, press again to drop them', note: 'Space flaps. Wings tire, so land to rest.' },
    },
    shots: { spear: { gravity: 9, life: 4 }, arrow: { gravity: 7, life: 3 } },
    fall: { free: 4, each: 8, most: 60 },
    // Stages 0 to 3. grow: the growth needed for each. A meal or a kill gives 1.
    grow: [0, 3, 7, 12], bigger: 0.12, tougher: 0.15, stronger: 0.1, meatHeals: 0.15, meatSeconds: 40, bushSeconds: 20,
    points: { kill: 50, stage: 25, meal: 5, last: 100, bigGame: 1.5 }, creditSeconds: 5, // bigGame: hunters and pterodactyls get more for hurting big dinosaurs
    prey: { most: 22, backAfter: 8, sees: 7, kinds: { dodo: { health: 15, speed: 4.6 }, compy: { health: 10, speed: 5.4 } } },
    // The crocodile in each lake. reach: how far from the water you are safe. warn: seconds of ripples before it lunges.
    // bite: damage a second while it drags you, last: when it gets you under. taps: presses to struggle free. loosens: damage that makes it let go.
    croc: { health: 180, reach: 3.2, strike: 11, warn: 1.1, lunge: 0.9, speed: 15, swim: 4, pace: 3.5, drag: 3.2, bite: 20, last: 75, taps: 14, loosens: 40, rest: 7, backAfter: 40, reward: 50, meat: 4 },
    // The eruption starts this far into the match. The lava closes in step by step and stops `calm` seconds before the end.
    volcano: { at: 0.6, steps: 5, calm: 40, moves: 8, warn: 10, burn: 25, slow: 0.6, share: 0.25, room: (players) => 12 + 1.2 * players, lastStand: 60 },
    meteor: { warn: 2, blast: 5, damage: 80, push: 9, fire: 3, fireSeconds: 4, burn: 12, showerEvery: 60, shower: 5, every: 2.4, clear: 8 },
  };
  const KINDS = Object.keys(S.creatures);
  const HUNTERS = ['spear', 'bow'];
  const sizeOf = (stage) => 1 + S.bigger * stage;
  const healthOf = (kind, stage) => Math.round(S.creatures[kind].health * (1 + S.tougher * stage));
  const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a)); // between -π and π

  function random(seed) { // the same seed always gives the same numbers
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- The valley ----------
  const WATER = -0.3;
  function makeWorld(seed, players) {
    const rnd = random(seed), R = S.radius(players), a = rnd() * 6.28;
    // Lakes, spread round the valley: one or two in a small one, three in a large one.
    const many = players < 4 ? 1 : players < 12 ? 2 : 3, lakes = Array.from({ length: many }, (_, i) => {
      const b = a + i * 6.28 / many + (rnd() - 0.5) * 0.5, d = R * (0.5 + rnd() * 0.12);
      return { x: Math.sin(b) * d, z: Math.cos(b) * d, r: Math.max(8.5, R * (0.15 + rnd() * 0.05)) };
    });
    const waves = [[0.055, 0.7], [0.085, 0.45], [0.14, 0.2]].map(([f, h]) => { const d = rnd() * 6.28; return [Math.sin(d) * f, Math.cos(d) * f, rnd() * 6.28, h]; });
    function height(x, z) {
      let h = 1.4;
      for (const [fx, fz, p, high] of waves) h += Math.sin(x * fx + z * fz + p) * high;
      for (const lake of lakes) {
        const d = Math.hypot(x - lake.x, z - lake.z) / lake.r;
        if (d < 1.4) { const k = Math.min(1, (1.4 - d) / 0.9), s = k * k * (3 - 2 * k); h += (-1.4 - h) * s; }
      }
      return h;
    }
    for (const lake of lakes) { // how far the water reaches, on average
      let sum = 0;
      for (let i = 0; i < 16; i++) { let d = 0; while (height(lake.x + Math.sin(i * 0.3927) * d, lake.z + Math.cos(i * 0.3927) * d) < WATER) d += 0.1; sum += d; }
      lake.shore = sum / 16;
    }
    // Everything solid is an upright cylinder. The gaps between them let even the largest dinosaur through.
    const solids = [], bushes = [];
    const clear = (x, z, r, gap) => lakes.every((q) => Math.hypot(x - q.x, z - q.z) > q.r * 1.4 + r) && solids.every((s) => Math.hypot(s.x - x, s.z - z) > s.r + r + gap);
    function scatter(look, count, size, inner, outer, gap = 4.6) {
      for (let made = 0, tries = 0; made < count && tries < count * 40; tries++) {
        const d = Math.sqrt(inner * inner + rnd() * (outer * outer - inner * inner)) * R, b = rnd() * 6.28, x = Math.sin(b) * d, z = Math.cos(b) * d, { r, h } = size();
        if (d > R - r - 4.5 || !clear(x, z, r, gap)) continue;
        solids.push({ look, x, z, r, h, top: height(x, z) + h, turn: rnd() * 6.28 });
        made++;
      }
    }
    const area = R * R / 2000;
    scatter('pillar', 1, () => ({ r: 2.4, h: 6 }), 0, 0.13); // this one stays above the lava to the end
    scatter('pillar', Math.round(2 + area * 0.7), () => ({ r: 2 + rnd() * 0.8, h: 5.5 + rnd() * 2 }), 0.3, 0.9, 9);
    scatter('rock', Math.round(area * 6), () => ({ r: 0.9 + rnd() * 1.1, h: 1.2 + rnd() * 1.4 }), 0.05, 0.98);
    scatter('tree', Math.round(area * 16), () => ({ r: 0.35 + rnd() * 0.15, h: 4.5 + rnd() * 2.5 }), 0.05, 0.98);
    for (let tries = 0; bushes.length < Math.round(area * 9) && tries < 2000; tries++) {
      const d = Math.sqrt(rnd()) * R * 0.94, b = rnd() * 6.28, x = Math.sin(b) * d, z = Math.cos(b) * d;
      if (clear(x, z, 0.8, 0.6) && bushes.every((q) => Math.hypot(q.x - x, q.z - z) > 5)) bushes.push({ x, z, y: height(x, z) });
    }
    const volcano = rnd() * 6.28;
    return { seed, players, R, lakes, height, solids, bushes, volcano, end: Math.min(R * 0.7, Math.max(R * S.volcano.share, S.volcano.room(players))) };
  }
  // The ground under a spot, or the top of something solid if `y` is above it.
  function floorAt(w, x, z, y, r = 0) {
    let h = w.height(x, z);
    for (const s of w.solids) if (y >= s.top - 0.35 && s.top > h && Math.hypot(s.x - x, s.z - z) < s.r + r * 0.6) h = s.top;
    return h;
  }

  // ---------- The lava ----------
  // edge: outside this distance from the middle everything is lava. next: where it goes. moving, at: whether and when it moves.
  function lavaAt(w, t, seconds) {
    const V = S.volcano, start = seconds * V.at, each = (seconds - V.calm - start) / V.steps, r = (i) => w.R + 1 + (w.end - w.R - 1) * i / V.steps;
    if (t < start) return { edge: r(0), next: r(1), moving: false, at: start, erupting: false };
    const i = Math.min(V.steps, Math.floor((t - start) / each)), k = i === V.steps ? 1 : Math.min(1, (t - start - i * each) / Math.min(V.moves, each * 0.6));
    if (i === V.steps) return { edge: r(i), next: r(i), moving: false, at: Infinity, erupting: true };
    return k < 1 ? { edge: r(i) + (r(i + 1) - r(i)) * k, next: r(i + 1), moving: true, at: start + i * each, erupting: true }
      : { edge: r(i + 1), next: r(Math.min(V.steps, i + 2)), moving: false, at: i + 1 === V.steps ? Infinity : start + (i + 1) * each, erupting: true };
  }

  return { S, KINDS, HUNTERS, WATER, sizeOf, healthOf, angle, random, makeWorld, floorAt, lavaAt };
})();
if (typeof module !== 'undefined') module.exports = Shared;
