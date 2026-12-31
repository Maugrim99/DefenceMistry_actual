// The people of the station in 3D. Everything faces +x with feet at y = 0, the
// same measurements as the 2D characters: a rounded suit, a white helmet with a dark visor and a pack behind.
import { THREE, Shape, materials } from './build.js';
import { HATS, OUTFITS, PROPS, PETS } from './cosmetics3d.js';

const made = new Map(); // shapes, by what they show, shared by everyone who looks the same
const shape = (key, build) => { let s = made.get(key); if (!s) { s = new Shape(); build(s); made.set(key, s); } return s; };
// The same for things with moving parts: the still shape, and each moving part with its pivot and its tick.
const pieces = new Map();
function piece(key, build) {
  let p = pieces.get(key);
  if (!p) { const S = new Shape(), parts = []; build(S, (b, pivot, tick) => { const s = new Shape(); b(s); parts.push([s, pivot, tick]); }); pieces.set(key, p = { S, parts }); }
  return p;
}
const missing = new Set();
function find(table, id, kind) {
  if (!id || id === 'none') return null;
  if (!table[id] && !missing.has(kind + id)) { missing.add(kind + id); console.warn(`No 3D model for the ${kind} "${id}"`); }
  return table[id] || null;
}

// The visor: a patch of a slightly bigger ball, so its edge follows the helmet cleanly.
const onHelmet = (r, a, R) => { const az = 0.92 * r * Math.cos(a), el = 0.66 * r * Math.sin(a); return [1 + R * Math.cos(el) * Math.cos(az), 39 + R * Math.sin(el), R * Math.cos(el) * Math.sin(az)]; };
let visorShape = null;
function visorPatch() {
  if (visorShape) return visorShape;
  const N = 28, M = 7, pos = [], idx = [];
  for (let i = 0; i <= M; i++) for (let j = 0; j < N; j++) pos.push(...onHelmet(i / M, j / N * 6.2832, 13.5 + 1.3 * (1 - (i / M) ** 2)));
  for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) { const a = i * N + j, b = i * N + (j + 1) % N; idx.push(a, a + N, b, b, a + N, b + N); }
  visorShape = new THREE.BufferGeometry(); visorShape.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); visorShape.setIndex(idx); visorShape.computeVertexNormals();
  const n = visorShape.attributes.normal; if (n.getX(N) < 0) { visorShape.setIndex(idx.reverse()); visorShape.computeVertexNormals(); }
  return visorShape;
}
function buildTorso(S, c, ghost, dressed) {
  if (ghost) {
    S.dome(14.5, 16, 14.5, c.main, 0, 18, 0).post(14.5, 13, 10, c.main, 0, 8, 0);
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283; S.cone(5, 9, c.main, Math.cos(a) * 8.6, 4.6, Math.sin(a) * 8.6, { rx: Math.PI }); }
    return;
  }
  S.dome(13.8, 13.6, 13.8, c.main, 0, 20, 0).cyl(13.8, 13.4, 9, c.main, 0, 15.6, 0, { seg: 20 }).ball(13.4, 6, 13.4, c.main, 0, 11.4, 0, { seg: 18 });
  S.ring(9.6, 2.2, '#c9d0da', 0, 31.6, 0);
  if (!dressed) S.ring(14, 0.9, c.dark, 0, 12, 0, { ink: false });
}
function buildChest(S) { // the readout on the front of a plain suit
  S.box(2.4, 8.6, 11, '#3a4152', 13.2, 21, 0).box(0.8, 4.4, 5, '#0f2a30', 14.6, 21.4, -2, { ink: false }).box(0.6, 1, 3.6, '#78ffeb', 15.1, 22.4, -2, { glow: true, ink: false }).box(0.6, 1, 2.4, '#78ffeb', 15.1, 20.6, -2.6, { glow: true, ink: false }).ball(0.8, 0.9, 0.9, '#ff4b4b', 14.8, 22.8, 3.2, { glow: true, seg: 6, ink: false }).ball(0.8, 0.9, 0.9, '#4cff8f', 14.8, 20, 3.2, { glow: true, seg: 6, ink: false });
}
function buildHelmet(S, visor, dead) {
  const [top, bottom, eye] = (visor && Cosmetics.visor(visor)) || ['#0d1830', '#2c4a7a', '#eafcff'];
  S.ball(13, 13, 13, '#e9eef5', 1, 39, 0, { seg: 22 }).add(visorPatch(), bottom, 0, 0, 0, { top, ink: false });
  const rim = Array.from({ length: 25 }, (_, i) => onHelmet(1, i / 24 * 6.2832, 13.4)); S.tube(rim, 1.25, '#aab4c2', { ink: false });
  for (const s of [-1, 1]) {
    S.cyl(4, 4, 3, '#aab4c2', 0, 38, s * 12.8, { rx: Math.PI / 2 });
    if (dead) S.box(0.8, 4.4, 1.1, eye, 15.5, 39.4, s * 3.8, { rx: 0.78, ry: -s * 0.3, ink: false }).box(0.8, 4.4, 1.1, eye, 15.5, 39.4, s * 3.8, { rx: -0.78, ry: -s * 0.3, ink: false });
    else S.ball(0.9, 2.3, 1.7, eye, 14.9, 39.6, s * 3.8, { glow: true, seg: 8, ink: false, ry: -s * 0.3 });
  }
  S.ball(0.8, 1, 2.8, '#ffffff', 13.6, 43.6, -5, { rx: 0.5, seg: 8, ink: false, glow: true });
}

// A flashlight pointing along +x.
function buildTorch(S) { const o = { rz: -Math.PI / 2 }; S.cyl(1.7, 1.7, 9, '#2b2f38', 0, 0, 0, o).cyl(3.1, 2, 4.4, '#f2c94c', 6.4, 0, 0, o).cyl(2.6, 2.6, 0.8, '#fffbe6', 8.7, 0, 0, { ...o, glow: true, ink: false }).box(2.4, 0.8, 1, '#ff5a5a', 1.6, 1.8, 0, { ink: false }); }

// A killer's blood: spatter on the chest, the visor and one glove. Built facing +x like the rest of them.
const splash = (S, r, h, y, a, w, o = {}) => S.ball(0.9, h, w, o.dark ? '#4d0309' : '#8c0713', r * Math.cos(a), y, r * Math.sin(a), { ry: -a, seg: 8, ink: false });
function bloodChest(S) {
  for (const [a, y, h, w, dark] of [[0.12, 25, 3.4, 4.6], [0.42, 21, 4.4, 3.2, 1], [-0.5, 23.5, 2.8, 3.4], [-0.25, 16.5, 2.4, 2, 1], [0.7, 26, 1.7, 1.5], [0.2, 14.6, 1.8, 1.3], [-0.75, 18.5, 1.5, 1.5], [0.45, 14.5, 2.6, 0.9]]) splash(S, y > 23 ? 14.6 : 15, h, y, a, w, { dark });
}
function bloodVisor(S) {
  for (const [r, a, s] of [[0.55, 2.4, 2.1], [0.75, 3.1, 1.2], [0.5, 5.4, 1.5], [0.85, 0.7, 1.3], [0.3, 1.2, 0.8], [0.9, 4.4, 1]]) { const p = onHelmet(r, a, 14.6); S.ball(0.6, s, s, '#8c0713', p[0], p[1], p[2], { ry: -Math.atan2(p[2], p[0] - 1), seg: 8, ink: false }); }
}
function bloodGlove(S) { S.ball(4.2, 3.4, 4, '#8c0713', 0.6, -15.9, 0, { ink: false }).ball(1.3, 3, 1.3, '#4d0309', 3.7, -12, 1.4, { seg: 8, ink: false }); }

// One character. look: { color, cos }. Call update every frame, and dispose when it leaves.
export function createCrew({ color, cos = NO_COS, dead = false, ghost = false }) {
  const c = COLORS[color] || COLORS[0], mats = materials(), root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group();
  const ticks = [], add = (parent, s) => { const m = s.mesh(mats); parent.add(m); return m; };
  const wear = (parent, key, build) => { const p = piece(key, build); add(parent, p.S); for (const [s, pivot, tick] of p.parts) { const m = add(parent, s); m.position.set(...pivot); ticks.push([m, tick]); } };
  root.add(body); body.add(head); head.position.set(0.5, 31, 0);
  const inHead = new THREE.Group(); inHead.position.set(-0.5, -31, 0); head.add(inHead);
  const outfit = ghost ? null : find(OUTFITS, cos.outfit, 'outfit'), hat = find(HATS, cos.hat, 'hat'), gear = ghost ? null : find(PROPS, cos.prop, 'prop');

  add(body, shape(`torso${color}${ghost}${!!outfit}`, (S) => buildTorso(S, c, ghost, !!outfit)));
  const legs = [], arms = [];
  if (!ghost) {
    if (!outfit) add(body, shape('chest', buildChest));
    if (!gear || !gear.hidePack) add(body, shape(`pack${color}`, (S) => S.box(9, 18, 17, c.dark, -16.6, 21, 0).box(3, 11, 12, '#3a4152', -21.6, 21, 0).ball(1, 1.5, 1.5, dead ? '#ff3b3b' : '#58ff9a', -23.4, 24, 0, { glow: true, seg: 6, ink: false })));
    for (const s of [-1, 1]) {
      const leg = add(body, shape(`leg${color}`, (S) => S.capsule(5.6, 4, c.main, 0, -4.6, 0).ball(7, 3.6, 5.6, c.dark, 1.4, -10, 0, { seg: 12 }))); leg.position.set(0, 12.6, s * 6.4); legs.push(leg);
      const arm = new THREE.Group(); add(arm, shape(`arm${color}`, (S) => S.capsule(3.9, 9, c.main, 0, -6, 0).ball(4.7, 4.5, 4.7, c.main, 0, 0, 0).cyl(4.4, 4.4, 2, c.dark, 0, -11.6, 0).ball(4, 4.2, 3.8, '#d4dbe5', 0.4, -15, 0))); arm.position.set(0, 27, s * 14.6); body.add(arm); arms.push(arm);
    }
  }
  if (outfit) wear(body, `outfit${cos.outfit}`, outfit);
  if (gear && gear.back) wear(body, `back${cos.prop}${cos.prop === 'tail' ? color : ''}`, (S, more) => gear.back(S, more, c.main));
  add(inHead, shape(`helm${cos.visor}${dead}`, (S) => buildHelmet(S, cos.visor !== 'none' && cos.visor, dead)));
  if (hat) wear(inHead, `hat${cos.hat}`, hat);
  if (gear && gear.face) add(inHead, shape(`face${cos.prop}`, (S) => gear.face(S)));
  const holding = !!(gear && gear.hand && !dead);
  if (holding) { const h = new THREE.Group(); h.position.set(0.6, -15, 0); h.rotation.z = -1.35; arms[1].add(h); wear(h, `hold${cos.prop}`, gear.hold); }

  let gore = null, bled = 0;
  let mv = 0, light = null, reach = 0; // light: a flashlight in the left hand, made the first time it's needed
  const st = { t: 0, dt: 0, moving: false, walk: 0, dead };
  return {
    root, mats,
    height: Math.max(56, (Cosmetics.height(cos) || 0) + 2),
    // o: { t, dt, moving, walk, lean, alpha }
    update(o) {
      mv += ((o.moving ? 1 : 0) - mv) * Math.min(1, o.dt * 9);
      const swing = Math.sin(o.walk) * mv;
      Object.assign(st, o);
      body.position.y = ghost ? 8 + Math.sin(o.t * 2.4) * 3 : Math.abs(Math.cos(o.walk)) * 1.9 * mv;
      body.rotation.set((o.lean || 0) + (dead ? 0 : Math.sin(o.walk) * 0.05 * mv), 0, -0.07 * mv);
      body.scale.y = dead ? 1 : 1 + Math.sin(o.t * 2.2) * 0.012 * (1 - mv);
      head.rotation.set(0, dead ? 0.3 : Math.sin(o.t * 0.7) * 0.12 * (1 - mv), Math.sin(o.walk * 2) * 0.035 * mv);
      legs.forEach((l, i) => { l.rotation.z = (i ? 1 : -1) * swing * 0.75; l.position.y = 12.6 + Math.max(0, (i ? 1 : -1) * Math.cos(o.walk)) * 2.4 * mv; });
      if (o.torch && !light && arms.length) { light = new THREE.Group(); light.position.set(0.4, -16, 0); light.rotation.z = -1.35; arms[0].add(light); add(light, shape('torch', buildTorch)); }
      if (light) { reach += ((o.torch ? 1 : 0) - reach) * Math.min(1, o.dt * 9); light.visible = reach > 0.3; }
      arms.forEach((a, i) => { const s = i ? 1 : -1; a.rotation.set(-s * (dead ? 0.9 : 0.16), 0, holding && i ? 1.35 + swing * 0.08 : -s * swing * 0.7 + 0.12 + Math.sin(o.t * 1.3 + i) * 0.03); });
      if (light) arms[0].rotation.z += (1.35 + swing * 0.05 - arms[0].rotation.z) * reach;
      bled = o.blood || 0;
      if (bled && !gore && arms.length) {
        gore = materials(0); gore.parts = [[body, 'bloodChest', bloodChest], [inHead, 'bloodVisor', bloodVisor], [arms[1], 'bloodGlove', bloodGlove], [arms[0], 'bloodGlove', bloodGlove]].map(([to, key, build]) => { const m = shape(key, build).mesh(gore); to.add(m); return m; });
      }
      if (gore) { for (const m of gore.parts) m.visible = bled > 0; if (bled) gore.fade(Math.min(0.99, bled * o.alpha)); }
      for (const [m, tick] of ticks) if (tick) tick(m, st);
      mats.fade(ghost ? 0.5 * o.alpha : o.alpha);
    },
    dispose() { root.removeFromParent(); mats.dispose(); if (gore) gore.dispose(); },
  };
}

export function createPet(id, color) {
  if (id === 'minime') { const c = createCrew({ color }); c.root.scale.setScalar(0.45); c.height = 26; return c; }
  const mats = materials(0.5), root = new THREE.Group(), live = [], build = find(PETS, id, 'pet');
  if (build) { const p = piece(`pet${id}`, build); root.add(p.S.mesh(mats)); for (const [s, pivot, tick] of p.parts) { const m = s.mesh(mats); m.position.set(...pivot); root.add(m); live.push([m, tick]); } }
  return {
    root, mats, height: { drone: 44, ufo: 42 }[id] || 24,
    update(o) { for (const [m, tick] of live) tick(m, o); root.position.y = o.moving && !/drone|ufo|slime/.test(id) ? Math.abs(Math.sin(o.t * 10)) * 3 : 0; if (id === 'drone') root.position.y = Math.sin(o.t * 3) * 3; mats.fade(o.alpha); },
    dispose() { root.removeFromParent(); mats.dispose(); },
  };
}

// What the player sees of themselves: gloves at the bottom of the view, with a knife or a gun when it's ready.
export function createHands(color) {
  const c = COLORS[color] || COLORS[0], mats = materials(0.35), root = new THREE.Group();
  const glove = (S, s) => S.capsule(4.4, 14, c.main, -10, -5, s * 1.5, { rz: -1.15 }).cyl(4.8, 4.8, 2.4, c.dark, -3.4, -2, s * 0.6, { rz: -1.15 }).ball(4.6, 4.2, 4.2, '#d4dbe5', 0, 0, 0).ball(1.9, 1.6, 1.8, '#d4dbe5', 1.4, 2.6, -s * 2.6, { seg: 8 });
  const L = shape(`handL${color}`, (S) => glove(S, -1)).mesh(mats), R = new THREE.Group(); root.scale.setScalar(0.92);
  R.add(shape(`handR${color}`, (S) => glove(S, 1)).mesh(mats));
  const knife = shape('knife', (S) => S.cyl(1.5, 1.7, 9, '#23262f', 0.6, 0, 0).box(2, 1.6, 6.4, '#5d6576', 0.6, 5, 0).plate([[-2, 0], [2.2, 0], [2.2, 13], [0.6, 18], [-2, 13]], 0.9, '#dfe6ee', 0.6, 5.6, 0)).mesh(mats);
  const gun = shape('gun', (S) => S.box(12, 3.6, 3, '#4a5160', 6.4, 5, 0).box(3.4, 8, 2.8, '#6b4a2b', 0, 0.6, 0, { rz: 0.2 }).cyl(1.1, 1.1, 5, '#23262f', 14.6, 5.4, 0, { rz: Math.PI / 2 }).box(1.4, 1.6, 1, '#f2c94c', 3, 7.6, 0)).mesh(mats);
  R.add(knife, gun); root.add(L, R);
  const torch = shape('torch', buildTorch).mesh(mats); torch.position.set(1, 2, 0); torch.scale.setScalar(0.72); torch.rotation.set(0, 0.1, 0.04); L.add(torch); let hold = 0;
  // blood on both gloves after a kill
  const red = materials(0), wet = (S, s) => S.ball(3.9, 3.2, 3.9, '#8c0713', 1.1, 1.2, -s * 0.4, { ink: false }).ball(2.6, 1, 1.5, '#4d0309', -3, 3.4, s * 0.8, { rz: 0.3, seg: 8, ink: false }).ball(1.6, 0.8, 1, '#8c0713', -7, 2.6, -s, { rz: 0.4, seg: 8, ink: false });
  const stains = [[L, -1], [R, 1]].map(([to, s]) => { const m = shape(`wet${s}`, (S) => wet(S, s)).mesh(red); to.add(m); return m; });
  let raise = 0, swing = 0;
  return {
    root, strike() { swing = 1; },
    // o: { t, dt, moving, walk, armed: '' | 'knife' | 'gun', near }
    update(o) {
      raise += ((o.armed ? 1 : 0) - raise) * Math.min(1, o.dt * 8); swing = Math.max(0, swing - o.dt * 3.4);
      knife.visible = o.armed === 'knife' || (raise > 0.05 && !gun.visible); gun.visible = o.armed === 'gun' || (raise > 0.05 && !knife.visible);
      if (raise < 0.04 && !o.armed) knife.visible = gun.visible = false;
      const bob = o.moving ? 1 : 0.15, b = Math.sin(o.walk) * bob, cut = Math.sin(swing * Math.PI);
      for (const m of stains) m.visible = o.blood > 0;
      if (o.blood) red.fade(Math.min(0.99, o.blood));
      hold += ((o.torch ? 1 : 0) - hold) * Math.min(1, o.dt * 11); torch.visible = hold > 0.05;
      L.position.set(25 + hold * 3, -13.5 + Math.abs(b) * 0.9 - raise * 2 * (1 - hold) + hold * 1.6, -13 - b * 0.7); L.rotation.set(0, 0, 0.1);
      R.position.set(25 + raise * 2 + cut * 9 + (o.near ? 2 : 0), -13 + raise * 4.4 - Math.abs(b) * 0.9 + (o.near ? Math.sin(o.t * 9) * 0.3 : 0), 13 - raise * 3.6 + b * 0.7 - cut * 11); R.rotation.set(-cut * 0.9, 0, gun.visible ? 0.02 : -raise * 0.35 - cut * 0.7);
    },
    dispose() { root.removeFromParent(); mats.dispose(); red.dispose(); },
  };
}
export const MODELS = { hat: HATS, outfit: OUTFITS, prop: PROPS, pet: { ...PETS, minime: true } };
