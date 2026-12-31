// Constants and helpers shared by the browser and the Node game server.
// The outline colour of all the art: characters, cosmetics and the map's objects.
const INK = '#15161b';

const COLORS = [
  { name: 'Red', main: '#e0313f', dark: '#8f1626' },
  { name: 'Blue', main: '#2f62d6', dark: '#1a367e' },
  { name: 'Green', main: '#21a04b', dark: '#125f2e' },
  { name: 'Pink', main: '#f072c4', dark: '#a53d85' },
  { name: 'Orange', main: '#f58b22', dark: '#a85812' },
  { name: 'Yellow', main: '#f4e04d', dark: '#b39b25' },
  { name: 'Black', main: '#454f59', dark: '#23292f' },
  { name: 'White', main: '#dde5f2', dark: '#8b98b2' },
  { name: 'Purple', main: '#8044d8', dark: '#4a2389' },
  { name: 'Brown', main: '#86592f', dark: '#4e321a' },
  { name: 'Cyan', main: '#3fe3d2', dark: '#20998e' },
  { name: 'Lime', main: '#93f04c', dark: '#58a52a' },
];

const TASK_INFO = {
  wires: { name: 'Fix Wiring', dur: 4 },
  swipe: { name: 'Swipe Card', dur: 3 },
  download: { name: 'Download Data', dur: 6 },
  asteroids: { name: 'Clear Asteroids', dur: 8 },
  fuel: { name: 'Fuel Engine', dur: 4 },
  align: { name: 'Align Engine Output', dur: 3 },
  manifolds: { name: 'Unlock Manifolds', dur: 5 },
  simon: { name: 'Start Reactor', dur: 8 },
  filter: { name: 'Clean O2 Filter', dur: 5 },
  divert: { name: 'Divert Power', dur: 3 },
  calibrate: { name: 'Calibrate Distributor', dur: 5 },
  shields: { name: 'Prime Shields', dur: 3 },
  chart: { name: 'Chart Course', dur: 4 },
  steering: { name: 'Stabilize Steering', dur: 3 },
  scan: { name: 'Submit Scan', dur: 8, visual: true },
  garbage: { name: 'Empty Garbage', dur: 4 },
};

const RANGE = { kill: 85, report: 170, use: 72, vent: 62, button: 118, cam: 80 };
// Chaos mode: after a swing that does nothing, the wait before the next try (seconds).
const SWING_MISS_CD = 8;
// Superpower mode: everyone gets one of these at random, impostors included. dur: how long it lasts in
// seconds (0 = instant); cd: the wait before it can be used again, counted from when it was used.
const POWERS = {
  speed: { name: 'Super Speed', icon: '⚡', label: 'SPEED', dur: 15, cd: 30, desc: 'Run at double speed for 15 seconds.' },
  camo: { name: 'Camouflage', icon: '📦', label: 'CAMO', dur: 60, cd: 25, desc: 'Turn into a crate, barrel or plant for up to a minute, until you move. Nobody can see or target you.' },
  blink: { name: 'Teleport', icon: '🌀', label: 'TELEPORT', dur: 0, cd: 25, desc: 'Pick a room on the map and appear there.' },
  xray: { name: 'X-Ray Vision', icon: '👁', label: 'X-RAY', dur: 20, cd: 35, desc: 'See through walls, and further, for 20 seconds.' },
  shield: { name: 'Force Field', icon: '🛡', label: 'SHIELD', dur: 20, cd: 35, desc: 'A bubble that stops one kill for 20 seconds, and shows you who tried.' },
  decoy: { name: 'Decoy', icon: '🎭', label: 'DECOY', dur: 45, cd: 35, desc: 'Leave a perfect copy of yourself behind for 45 seconds. Whoever attacks it is caught: you\'re told who.' },
  clone: { name: 'Clone Army', icon: '👥', label: 'CLONES', dur: 15, cd: 40, desc: 'Split into four. Three clones run off in different directions for 15 seconds. Nobody knows which one is you.' },
  hypno: { name: 'Hypnosis', icon: '💫', label: 'HYPNOSIS', dur: 0, cd: 0, desc: 'Hypnotize the player next to you. At the next meeting their vote copies yours, and they don\'t know why. Once between meetings.' },
};
// Hypnosis reaches a little further than a knife; clones walk this far at most.
const HYPNO_RANGE = 130;
// Superpower mode: the impostors' kill cooldown is this fraction of the lobby setting (balance tested in bot games).
const POWERS_KILL_CD = 0.75;
const CLONE_COUNT = 3;
const POWER_IDS = Object.keys(POWERS);
const SPEED_BOOST = 1.9;
const XRAY_RANGE = 1.3;
// What a camouflaged player can turn into: props the maps already have lying around.
const CAMO_PROPS = ['boxes', 'barrel', 'plant', 'locker', 'toolbox', 'watercooler', 'cabinet', 'ore', 'lantern', 'heater', 'logs'];
const CAM_OFF_TIME = 30; // seconds a camera stays dark after an impostor switches it off
const SHIFT_TIME = 30; // seconds an impostor's disguise lasts
const VISION = { crew: 280, imp: 390, lightsOff: 0.33 };
const WALK_SPEED = 205;
// First-person matches (settings.view 'first'). A yaw is an angle on the floor plan: 0 looks right (+x), a
// quarter turn looks down (+y). A knife, a gun or hypnosis only reaches someone within AIM of where you look;
// anything within SIGHT of it can be seen (wider than a screen shows, as people glance around).
// To make up for not seeing behind them, everyone sees a little further (range).
const FIRST = { aim: Math.cos(1.05), sight: Math.cos(1.75), range: 1.2 };
function facesPoint(o, x, y, minCos) {
  const dx = x - o.x, dy = y - o.y, d = Math.hypot(dx, dy);
  return d < 14 || (dx * Math.cos(o.yaw) + dy * Math.sin(o.yaw)) / d >= minCos;
}
// Flashlights and blackouts, first-person matches only. The battery lasts drain seconds and fills again in fill.
// In the dark the crew see this fraction (dark) of their usual distance, and the whole of it in a beam.
const TORCH = { drain: 40, fill: 20, beam: Math.cos(0.52), reach: 340, dark: 0.33, cutEvery: [70, 110], cutFor: [15, 20] };
const inBeam = (h, x, y) => !!h.torch && Math.hypot(x - h.x, y - h.y) < TORCH.reach && facesPoint(h, x, y, TORCH.beam);
// Whether anyone's flashlight shines on a spot, with no wall in the way.
const litUp = (holders, x, y) => holders.some((h) => inBeam(h, x, y) && Nav.los(h.x, h.y - 8, x, y - 8));
// Crew clues, first-person matches only: the heart sensor, blood on a killer and the helmet camera (times in seconds).
// near: how far a sensor feels a living person. race: how far it feels a killer's racing heart, and raceT for how
// long after the kill. blood: how long the stains last. flat: how long a sensor flatlines when someone dies nearby.
const CLUES = { near: 400, race: 200, raceT: 20, blood: 10, flat: 2, notice: 220 };
// The shortest way round from angle a to angle b.
function angleTo(a, b) {
  const d = (b - a) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
}

// Lengths of the ejection clips in Sounds/, so the server can time the ejection screen.
const CLIP_LEN = { ejectCrew: 10.1, ejectImp: 4.2 };
function ejectDuration(clip) {
  return clip ? Math.min(12, Math.max(6.2, 0.5 + CLIP_LEN[clip] + 0.4)) : 6.2;
}

// What players can wear, as [id, name]. The server only passes on ids from these lists; the art for
// each one is in cosmetics.js.
const COSMETICS = {
  hat: [['none', 'None'], ['party', 'Party Hat'], ['crown', 'Crown'], ['tophat', 'Top Hat'], ['beanie', 'Beanie'], ['chef', 'Chef Hat'],
    ['wizard', 'Wizard Hat'], ['pirate', 'Pirate Hat'], ['viking', 'Viking Helmet'], ['headphones', 'Headphones'], ['propeller', 'Propeller Cap'],
    ['halo', 'Halo'], ['horns', 'Devil Horns'], ['bunny', 'Bunny Ears'], ['flower', 'Flower'], ['sprout', 'Sprout'],
    ['winghelm', 'Winged Helm'], ['techhelm', 'Tech Helm'], ['cowl', 'Raven Cowl'], ['tiara', 'Hero Tiara'], ['flamecrown', 'Flame Crown'],
    ['domino', 'Hero Mask'], ['headband', 'Ninja Band']],
  outfit: [['none', 'None'], ['tie', 'Shirt & Tie'], ['tuxedo', 'Tuxedo'], ['labcoat', 'Lab Coat'], ['overalls', 'Overalls'], ['scarf', 'Scarf'],
    ['stripes', 'Sailor Stripes'], ['camo', 'Camo'], ['starry', 'Starry Night'],
    ['hero_bolt', 'Lightning Suit'], ['hero_armor', 'Power Armor'], ['hero_knight', 'Night Suit'], ['hero_nova', 'Nova Suit'],
    ['hero_flame', 'Inferno Suit'], ['hero_frost', 'Glacier Suit'], ['hero_muscle', 'Mighty Suit'], ['hero_ninja', 'Shadow Wrap']],
  visor: [['none', 'Classic'], ['gold', 'Gold'], ['rose', 'Rose'], ['emerald', 'Emerald'], ['violet', 'Violet'], ['sunset', 'Sunset'], ['mirror', 'Mirror'],
    ['night', 'Night Lens'], ['arc', 'Arc Blue'], ['ice', 'Frost']],
  prop: [['none', 'None'], ['backpack', 'Backpack'], ['jetpack', 'Jetpack'], ['cape', 'Hero Cape'], ['wings', 'Angel Wings'], ['tail', 'Cat Tail'],
    ['balloon', 'Balloon'], ['shades', 'Shades'], ['mustache', 'Mustache'],
    ['capedark', 'Shadow Cape'], ['caperoyal', 'Royal Cape'], ['capefrost', 'Frost Cape'], ['aura', 'Power Aura'], ['shield', 'Guardian Shield'], ['hammer', 'Storm Hammer']],
  pet: [['none', 'None'], ['minime', 'Mini Me'], ['drone', 'Drone'], ['cat', 'Cat'], ['slime', 'Slime'], ['ufo', 'Tiny UFO'], ['chick', 'Chick'], ['raccoon', 'Raccoon']],
};
const NO_COS = { hat: 'none', outfit: 'none', visor: 'none', prop: 'none', pet: 'none' };
// Complete superhero looks for the wardrobe's Heroes tab, as [id, name, look]. Each look only uses
// pieces from the lists above, so the server accepts it like any other outfit. The pet is kept.
const HERO_SETS = [
  ['volt', 'Volt Runner', { hat: 'winghelm', outfit: 'hero_bolt', visor: 'gold', prop: 'aura' }],
  ['titan', 'Titan Mk-7', { hat: 'techhelm', outfit: 'hero_armor', visor: 'arc', prop: 'jetpack' }],
  ['warden', 'Night Warden', { hat: 'cowl', outfit: 'hero_knight', visor: 'night', prop: 'capedark' }],
  ['nova', 'Nova Queen', { hat: 'tiara', outfit: 'hero_nova', visor: 'rose', prop: 'caperoyal' }],
  ['inferno', 'Inferno', { hat: 'flamecrown', outfit: 'hero_flame', visor: 'sunset', prop: 'none' }],
  ['glacier', 'Glacier', { hat: 'domino', outfit: 'hero_frost', visor: 'ice', prop: 'capefrost' }],
  ['mighty', 'Mighty Max', { hat: 'domino', outfit: 'hero_muscle', visor: 'none', prop: 'cape' }],
  ['viking', 'Storm Viking', { hat: 'viking', outfit: 'hero_bolt', visor: 'arc', prop: 'hammer' }],
  ['ninja', 'Shadow Ninja', { hat: 'headband', outfit: 'hero_ninja', visor: 'night', prop: 'none' }],
  ['guardian', 'Star Guardian', { hat: 'winghelm', outfit: 'hero_nova', visor: 'none', prop: 'shield' }],
];
// The hero set a look matches exactly (ignoring the pet), or null.
function heroSetOf(c) {
  return c ? HERO_SETS.find(([, , s]) => s.hat === c.hat && s.outfit === c.outfit && s.visor === c.visor && s.prop === c.prop) || null : null;
}
// How far a pet can smell an unreported body, through walls, and what to call each pet in a sentence.
const PET_SENSE = 300;
const PET_NOUN = { minime: 'Mini Me', drone: 'drone', cat: 'cat', slime: 'slime', ufo: 'UFO', chick: 'chick', raccoon: 'raccoon' };

// Keeps only known ids, so a bad value from one client never reaches the others.
function cleanCos(c) {
  const out = {};
  for (const k in COSMETICS) out[k] = c && COSMETICS[k].some(([id]) => id === c[k]) ? c[k] : 'none';
  return out;
}
// A random look, mostly hats, for bots and the menu backdrop. Now and then a whole superhero.
function randomCos() {
  const any = (k, chance) => (Math.random() < chance ? COSMETICS[k][1 + Math.floor(Math.random() * (COSMETICS[k].length - 1))][0] : 'none');
  if (Math.random() < 0.15) return { ...HERO_SETS[Math.floor(Math.random() * HERO_SETS.length)][2], pet: any('pet', 0.25) };
  return { hat: any('hat', 0.7), outfit: any('outfit', 0.45), visor: any('visor', 0.3), prop: any('prop', 0.35), pet: any('pet', 0.25) };
}

function maxImpostors(players) { return players <= 6 ? 1 : players <= 8 ? 2 : 3; }

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function lighten(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  const f = (v) => Math.round(Math.max(0, Math.min(255, amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
