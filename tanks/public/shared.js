'use strict';
// Tank Frontier: settings and the maths that both the server and the browser need.
// The whole battlefield fits on one screen. x runs to the right. y is height, so up is positive.
const Shared = (() => {
  // ---------- Settings you may want to tweak ----------
  const S = {
    maxPlayers: 20, minPlayers: 2, minutes: [10, 15, 20], bossAt: 0.6, // the boss drops this far into the match
    world: 1600, column: 4, // the ground has one height for every 4 px
    floor: 40, ceiling: 520,
    gravity: 300, speedPerPower: 6.5, windMax: 55, windSeconds: 30,
    moves: 5, moveLength: 110, moveSpeed: 130, // moves per life, and how far and fast each one goes
    turnRate: 60, lowest: -25, // degrees a second, lowest barrel angle
    health: 100, respawnSeconds: 4, safeSeconds: 4, leaveSeconds: 5,
    fallFree: 130, fallDamage: 0.15, fallMost: 25,
    hearts: 3, healWait: 10, // full heals, and again after each respawn
    defence: { most: 150, perDamage: 0.5, forKill: 15, perVictim: 60, victimSeconds: 300 },
    arsenal: 10, reload: 2.5, // different weapons dealt to each player for the match, and the wait after every shot
    repairEvery: 1, repairBy: 2, // the ground creeps back to its old shape and lifts tanks out of craters
    boss: { health: -110, healthPerPlayer: 265, crowd: 20, volley: 6, // health is the sum of the two: 420 for 2 players, 950 for 4. In a crowd its health grows faster, and every 6 players add a shell
      reward: 300, size: 2.6, drive: 45 },
    points: { player: 50 },
  };
  // blast: radius. damage: at the centre. look: colour and size of the shot. The rest is how it behaves:
  //   count/fan: shells fired side by side. burst: shells one after another. apex: what it breaks into at the top.
  //   land: what happens on the ground (bounce, skip, roll, dig, burn, timer, scatter, strike, march, mines).
  //   gravity, wind, speed: how strongly each applies. dig: crater size compared with the blast.
  const WEAPONS = {
    shell: { name: 'Basic shell', icon: '⚫', note: 'Simple and dependable', blast: 44, damage: 38, look: ['#22223b', 4] },
    big: { name: 'Big one', icon: '💣', note: 'A wide blast, but flies slower', blast: 74, damage: 46, speed: 0.85, look: ['#22223b', 8] },
    triple: { name: 'Triple shot', icon: '🔱', note: 'Three shells side by side', blast: 34, damage: 25, count: 3, fan: 5, look: ['#3b4cc0', 4] },
    five: { name: 'Five fingers', icon: '🖐️', note: 'Five small shells in a wide fan', blast: 30, damage: 21, count: 5, fan: 5, look: ['#5f7bff', 3] },
    shotgun: { name: 'Shotgun', icon: '🧨', note: 'Nine pellets. Short range only', blast: 20, damage: 11, count: 9, fan: 2.4, life: 1.1, look: ['#ffb14a', 3] },
    gatling: { name: 'Gatling gun', icon: '🔫', note: 'Eight quick shots, one after another', blast: 20, damage: 11, burst: 8, look: ['#ffe07a', 3] },
    splitter: { name: 'Splitter', icon: '🎆', note: 'Breaks into five at the top', blast: 34, damage: 24, apex: { n: 5, spread: 38 }, look: ['#d94fd0', 5] },
    hydra: { name: 'Hydra', icon: '🐉', note: 'Splits into three, then into nine', blast: 28, damage: 18, apex: { n: 3, spread: 75, again: { n: 3, spread: 24 } }, look: ['#2fa84f', 6] },
    firework: { name: 'Firework', icon: '🎇', note: 'Bursts in every direction at the top', blast: 32, damage: 24, apex: { n: 8, ring: 150 }, look: ['#ff7ac8', 5] },
    cluster: { name: 'Cluster bomb', icon: '🍇', note: 'Throws out six bomblets where it lands', blast: 34, damage: 22, land: 'scatter', scatter: { n: 6, up: 170, wide: 110, blast: 26, damage: 10 }, look: ['#8a4fd9', 6] },
    fountain: { name: 'Volcano', icon: '🌋', note: 'Erupts straight up and rains down', blast: 30, damage: 20, land: 'scatter', scatter: { n: 8, up: 330, wide: 60, blast: 28, damage: 11 }, look: ['#ff4a1c', 6] },
    bouncer: { name: 'Bouncer', icon: '🏀', note: 'Bounces three times, then explodes', blast: 50, damage: 46, land: 'bounce', bounces: 3, look: ['#ff7b1c', 7] },
    skipper: { name: 'Skipping stone', icon: '🪨', note: 'Explodes at each of four bounces', blast: 38, damage: 26, land: 'skip', bounces: 3, look: ['#6d7488', 6] },
    roller: { name: 'Roller', icon: '🛞', note: 'Rolls downhill until it meets a tank', blast: 52, damage: 46, land: 'roll', look: ['#444c66', 7] },
    bowling: { name: 'Bowling ball', icon: '🎳', note: 'Rolls fast and knocks tanks away', blast: 46, damage: 38, land: 'roll', keep: 1, shove: 240, look: ['#1c2a6b', 9] },
    digger: { name: 'Digger', icon: '⛏️', note: 'Burrows a little, then explodes', blast: 66, damage: 48, land: 'dig', deep: 0.35, look: ['#8a8fa3', 5] },
    deep: { name: 'Deep charge', icon: '🕳️', note: 'Digs far down and leaves a huge pit', blast: 92, damage: 48, land: 'dig', deep: 0.6, dig: 1.15, look: ['#4a4f63', 6] },
    dirt: { name: 'Dirt ball', icon: '🟤', note: 'Buries the target so it can’t move or shoot', blast: 66, damage: 24, dirt: 1.3, look: ['#7a4a24', 9] },
    tower: { name: 'Dirt tower', icon: '🗼', note: 'Raises a tall wall to hide behind', blast: 44, damage: 28, dirt: 4, look: ['#a5672f', 7] },
    air: { name: 'Air strike', icon: '✈️', note: 'Marks a spot for a row of bombs', blast: 36, damage: 25, land: 'strike', strike: { n: 6, wide: 48 }, look: ['#ff3b6b', 5] },
    meteor: { name: 'Meteor shower', icon: '☄️', note: 'Twelve meteors fall around the spot', blast: 32, damage: 22, land: 'strike', strike: { n: 12, wide: 34, wild: true }, look: ['#ff8a1f', 6] },
    napalm: { name: 'Napalm', icon: '🔥', note: 'Sets the ground alight for five seconds', blast: 58, damage: 4.5, land: 'burn', burns: 5, look: ['#ff5a1c', 6] },
    homing: { name: 'Homing missile', icon: '🚀', note: 'Steers to the nearest tank on the way down', blast: 36, damage: 30, homing: true, look: ['#ff3b1c', 5] },
    rail: { name: 'Rail gun', icon: '⚡', note: 'Dead straight. No gravity, no wind', blast: 24, damage: 40, gravity: 0, wind: 0, speed: 1.5, life: 2.2, look: ['#2ee6d6', 4] },
    needle: { name: 'Needle', icon: '🪡', note: 'A tiny blast that hurts a lot', blast: 14, damage: 66, look: ['#c9d3e6', 3] },
    flak: { name: 'Flak shell', icon: '💥', note: 'Goes off by itself close to a tank', blast: 78, damage: 44, near: 58, look: ['#5a5f2e', 5] },
    balloon: { name: 'Balloon bomb', icon: '🎈', note: 'Floats. The wind carries it far', blast: 66, damage: 48, gravity: 0.35, wind: 1, speed: 0.9, look: ['#ff4d5e', 9] },
    anvil: { name: 'Anvil', icon: '🔨', note: 'Drops straight down from the top', blast: 52, damage: 52, speed: 1.2, drop: true, look: ['#3a3f55', 8] },
    boomerang: { name: 'Boomerang', icon: '🪃', note: 'Turns round and comes back', blast: 52, damage: 50, back: 150, wind: 0.3, speed: 1.35, look: ['#c98a2e', 6] },
    twister: { name: 'Corkscrew', icon: '🌀', note: 'Two shells winding round each other', blast: 38, damage: 28, count: 2, fan: 0, twist: 46, look: ['#7a5cff', 5] },
    hammer: { name: 'Air hammer', icon: '👊', note: 'Little damage, but a mighty shove', blast: 88, damage: 24, shove: 420, dig: 0.3, look: ['#9fd8ff', 7] },
    quake: { name: 'Earthquake', icon: '🌍', note: 'The ground gives way over a wide area', blast: 150, damage: 26, dig: 0, sink: 55, look: ['#8a5a2e', 7] },
    leech: { name: 'Leech', icon: '🧛', note: 'Half the damage comes back as your health', blast: 44, damage: 32, leech: 0.5, look: ['#b3203c', 5] },
    glue: { name: 'Glue bomb', icon: '🫧', note: 'The target can’t drive for five seconds', blast: 60, damage: 30, glue: 5, dig: 0.3, look: ['#b8f05a', 7] },
    timer: { name: 'Time bomb', icon: '⏰', note: 'Lies there for two seconds, then a big bang', blast: 92, damage: 50, land: 'timer', fuse: 2, look: ['#e0313f', 8] },
    mines: { name: 'Minefield', icon: '🦔', note: 'Leaves four mines that wait for tanks', blast: 40, damage: 24, land: 'mines', mines: 4, look: ['#22223b', 5] },
    march: { name: 'Chain reaction', icon: '🎢', note: 'Blasts march onward from where it lands', blast: 36, damage: 25, land: 'march', march: 6, look: ['#ff9f1c', 5] },
    boss: { name: 'Boss cannon', icon: '☄️', note: '', blast: 64, damage: 44, reload: 4.5, look: ['#ff3b1c', 11], boss: true },
  };
  const KINDS = Object.keys(WEAPONS).filter((k) => !WEAPONS[k].boss);
  const N = S.world / S.column;
  const inside = (x) => Math.max(20, Math.min(S.world - 20, x)); // tanks stay this far from the edges
  const groundAt = (land, x) => {
    const c = Math.max(0, Math.min(N - 1.001, x / S.column)), i = Math.floor(c), k = c - i;
    return land[i] * (1 - k) + land[i + 1] * k;
  };
  const muzzle = (t, angle, size = 1) => { const a = angle * Math.PI / 180; return { x: t.x + Math.cos(a) * 28 * size, y: t.y + (15 + Math.sin(a) * 28) * size, dx: Math.cos(a), dy: Math.sin(a) }; };
  // The path a shot takes through the air, as positions from where it starts, one every `dt` seconds.
  // Same forces as in game.js. Stops when look(x, y, i) says so.
  function flight(w, dx, dy, speed, wind, dt, look) {
    let x = 0, y = 0, vx = dx * speed, vy = dy * speed, calm = false;
    const turn = -Math.sign(vx) || 1, steps = (w.life || 12) / dt;
    for (let i = 1; i <= steps; i++) {
      const rising = vy > 0;
      if (!calm) vx += wind * (w.wind ?? 1) * dt;
      vy -= S.gravity * (w.gravity ?? 1) * dt;
      if (w.back) vx += turn * w.back * dt;
      x += vx * dt; y += vy * dt;
      if (w.drop && rising && vy <= 0) { vx = 0; vy = -260; calm = true; }
      if (look(x, y, i)) return;
    }
  }
  return { flight, S, WEAPONS, KINDS, N, inside, groundAt, muzzle };
})();
if (typeof module !== 'undefined') module.exports = Shared;
