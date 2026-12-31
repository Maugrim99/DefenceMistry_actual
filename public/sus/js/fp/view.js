// The first-person view of a match. It draws what the top-down renderer draws (the same Client state, the same
// rules about what this player may see) from inside the station. render.js hands over to it when the host has
// picked first person, and still draws the screen effects (fear, alarms, arrows) on its own canvas above.
import { THREE, Shape, scenery, materials, canvasTexture, asTexture, noise } from './build.js';
import { prop } from './props.js';
import { buildWorld } from './world.js';
import { createCrew, createPet, createHands, MODELS } from './crew.js';
import { createSnake } from './snake.js';

const EYE = 41, GHOST_EYE = 47, VENT_EYE = 17, FOV = 72, DARK = '#03040a';
const canvas = document.getElementById('view3d');
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 1.5, 6400);
const handScene = new THREE.Scene(), handCam = new THREE.PerspectiveCamera(50, 1, 1, 200);
const v3 = new THREE.Vector3(), tint = new THREE.Color(), dummy = new THREE.Object3D();
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), rand = (a, b) => a + Math.random() * (b - a), easeOut = (v) => 1 - (1 - v) ** 3;
scene.background = new THREE.Color(DARK); scene.fog = new THREE.Fog(DARK, 100, 500);
camera.rotation.order = 'YXZ';

let renderer = null, world = null, worldMap = null, W = 1, H = 1, t = 0, fresh = true, sight = 300;
const hemi = new THREE.HemisphereLight('#eef4ff', '#6d6a78', 2.1), sun = new THREE.DirectionalLight('#ffffff', 1.1), lamp = new THREE.PointLight('#fff2dc', 1, 260, 0);
sun.position.set(0.35, 1, 0.55); scene.add(hemi, sun, lamp);
// Flashlights: the player's own, then the three nearest others. They are always there and only change in
// strength, as adding or taking away a light would make every material start over.
const spots = Array.from({ length: 4 }, () => { const s = new THREE.SpotLight('#fff1d0', 0, 400, 0.6, 0.65, 0); scene.add(s, s.target); return s; });
const handHemi = new THREE.HemisphereLight('#ffffff', '#777788', 2.3), handSun = new THREE.DirectionalLight('#ffffff', 1.4);
handSun.position.set(-0.4, 1, 0.5); handScene.add(handHemi, handSun);

function start() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  resize(W, H, dprNow);
}
let dprNow = 1, drawn = {};
function resize(w, h, dpr) {
  W = w; H = h; dprNow = dpr;
  if (!renderer) return;
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
  for (const c of [camera, handCam]) { c.aspect = w / h; c.updateProjectionMatrix(); }
}
function useWorld() {
  if (worldMap === MAP) return;
  if (world) { scene.remove(world.group); world.dispose(); }
  world = buildWorld(MAP, Math.min(8192, renderer.capabilities.maxTextureSize)); worldMap = MAP; seeThrough = null;
  scene.add(world.group);
  // The snake is made and readied before it's needed, so the game doesn't stop for a moment when it breaks out.
  if (!snake) { snake = createSnake(); scene.add(snake.root); renderer.compile(scene, camera); snake.root.visible = false; }
}
let snake = null;

// ---------- small shared pieces ----------
const soft = canvasTexture(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.5, 'rgba(255,255,255,0.6)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
const flatDisc = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), flatRing = new THREE.RingGeometry(0.88, 1, 40).rotateX(-Math.PI / 2), ball = new THREE.SphereGeometry(1, 20, 14), tube = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
const clear = (color, opacity, o = {}) => new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o });
const shadowMat = clear('#000000', 0.42, { map: soft });

// Names float over heads and hide behind walls with their owner.
const tagPics = new Map();
function tagPicture(text, style) {
  const key = style + text;
  let p = tagPics.get(key);
  if (!p) {
    const c = document.createElement('canvas'), g = c.getContext('2d'), font = '600 40px Inter, "Segoe UI", sans-serif';
    g.font = font; const w = Math.ceil(g.measureText(text).width) + 40; c.width = w; c.height = 60;
    g.fillStyle = 'rgba(4,7,12,0.62)'; rrect(g, 0, 0, w, 60, 16); g.fill();
    if (style === 'mate') { g.fillStyle = 'rgba(255,59,79,0.9)'; g.fillRect(14, 53, w - 28, 4); }
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = { mate: '#ff6b78', mine: '#d7c8ff', ghost: '#d2e1ff', plain: '#f2f5fa' }[style]; g.fillText(text, w / 2, 31);
    tagPics.set(key, p = { map: asTexture(c, { flat: true }), ratio: w / 60 });
  }
  return p;
}

// ---------- everyone and everything that moves ----------
const cast = new Map(); // key -> { look, root, model, a (how visible), seen (frame number) }
let frame = 0;
function member(key, look, make) {
  let e = cast.get(key);
  if (e && e.look !== look) { drop(key, e); e = null; }
  if (!e) {
    const root = new THREE.Group(), model = make();
    root.add(model.root); scene.add(root);
    e = { look, root, model, a: 0, shadow: null, tag: null };
    cast.set(key, e);
  }
  e.seen = frame;
  return e;
}
function drop(key, e) {
  scene.remove(e.root); e.model.dispose();
  if (e.tag) e.tag.material.dispose();
  if (e.beam) e.beam.traverse((o) => { if (o.material) o.material.dispose(); });
  litBy.delete(key);
  if (e.extra) e.extra.traverse((o) => { if (o.material) o.material.dispose(); });
  cast.delete(key);
}
function place(e, x, z, yaw, alpha, shadow = 19) {
  e.root.position.set(x, 0, z); e.model.root.rotation.y = -yaw;
  e.a = alpha; e.yaw3 = yaw; e.root.visible = alpha > 0.01;
  if (shadow && !e.shadow) { e.shadow = new THREE.Mesh(flatDisc, shadowMat); e.shadow.position.y = 0.5; e.shadow.scale.setScalar(shadow); e.root.add(e.shadow); }
  if (e.shadow) e.shadow.visible = alpha > 0.5;
}
function tag(e, text, style, y, alpha) {
  if (!text) { if (e.tag) e.tag.visible = false; return; }
  const key = style + text;
  if (!e.tag) { e.tag = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false })); e.tag.renderOrder = 5; e.root.add(e.tag); }
  if (e.tagKey !== key) { const p = tagPicture(text, style); e.tagKey = key; e.tagRatio = p.ratio; e.tag.material.map = p.map; e.tag.material.needsUpdate = true; }
  const d = Math.hypot(e.root.position.x - camera.position.x, e.root.position.z - camera.position.z), s = 8.5 * Math.max(0.75, d / 210);
  e.tag.visible = true; e.tag.position.set(0, y + s / 2, 0); e.tag.scale.set(s * e.tagRatio, s, 1); e.tag.material.opacity = alpha;
}
// The beam of somebody else's flashlight: a cone of lit dust and a glare at the lens. (len: how far to the first wall)
const coneGeo = (() => {
  const g = new THREE.CylinderGeometry(1, 0.05, 1, 28, 6, true); g.translate(0, 0.5, 0); g.rotateZ(-Math.PI / 2);
  const p = g.attributes.position, c = []; for (let i = 0; i < p.count; i++) { const k = (1 - p.getX(i)) ** 1.7; c.push(k, k * 0.94, k * 0.8); }
  return g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
})();
const lit = []; // everyone holding a light this frame
function beam(e, on, x, z, yaw, alpha) {
  if (!on || alpha < 0.02) { if (e.beam) e.beam.visible = false; return; }
  if (!e.beam) {
    const g = e.beam = new THREE.Group(), glare = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: '#fff3cf', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    const cones = [1, 0.6].map((k) => { const m = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })); m.userData.k = k; return m; });
    g.add(...cones, glare); g.userData = { cones, glare }; e.root.add(g);
  }
  const b = e.beam, len = wallAhead(x, z, yaw), reach = Math.min(len, 230), { cones, glare } = b.userData, c = Math.cos(yaw), s = Math.sin(yaw);
  b.visible = true; b.position.set(c * 24 + s * 14, 25, s * 24 - c * 14); b.rotation.y = -yaw;
  const facing = Math.max(0, (c * (camera.position.x - x) + s * (camera.position.z - z)) / (Math.hypot(camera.position.x - x, camera.position.z - z) || 1));
  // Gentler close up, and with the lights on, so it dazzles without hiding everything.
  const close = clamp((Math.hypot(camera.position.x - x, camera.position.z - z) - 20) / 150), soften = (0.35 + 0.65 * close) * (1 - 0.6 * clamp((Client.lights - TORCH.dark) / (1 - TORCH.dark)));
  for (const m of cones) { m.scale.set(reach, reach * 0.52 * m.userData.k, reach * 0.52 * m.userData.k); m.material.opacity = 0.13 * alpha * (1 - facing * 0.6) * soften; }
  glare.scale.setScalar(12 + (14 + 46 * close) * facing ** 3); glare.material.depthTest = facing < 0.55; // pointed at you it's bigger than they are tall: the floor mustn't cut it off
  glare.material.opacity = alpha * (0.5 + 0.5 * facing) * (0.4 + 0.6 * soften);
  lit.push({ x: x + b.position.x, z: z + b.position.z, yaw, len, alpha, d: Math.hypot(x - camera.position.x, z - camera.position.z) });
}
function wallAhead(x, z, yaw) { const c = Math.cos(yaw), s = Math.sin(yaw); let d = 20; while (d < TORCH.reach && !MAP.blocksVision(x + c * d, z + s * d)) d += 10; return d; }
// A crewmate lying on their back in a pool of blood.
function createBody(look) {
  const crew = createCrew({ ...look, dead: true }), root = new THREE.Group(), blood = clear('#5c0610', 0.85);
  crew.root.rotation.z = Math.PI / 2; crew.root.position.set(24, 13, 0); root.add(crew.root);
  [[0, 0, 31, 24], [-22, 14, 13, 10], [16, -18, 12, 9], [30, 12, 8, 7]].forEach(([x, z, a, b], i) => { const m = new THREE.Mesh(flatDisc, blood); m.position.set(x, 0.6 + i * 0.05, z); m.scale.set(a, 1, b); root.add(m); });
  return { root, height: 26, update(o) { crew.update(o); blood.opacity = 0.85 * o.alpha; }, dispose() { crew.dispose(); blood.dispose(); } };
}
function createCamo(type, v) {
  const mats = materials(0.6), root = prop(type, 1, 1, v, MAP.theme.space === 'snow').mesh(mats), g = new THREE.Group(); g.add(root);
  // Blood gives a hiding killer away: smears on every side of the thing, and drops around it.
  const wet = new THREE.MeshLambertMaterial({ color: '#8c0713', transparent: true, depthWrite: false, side: THREE.DoubleSide }), marks = new THREE.Group(); g.add(marks); marks.visible = false;
  const size = new THREE.Box3().setFromObject(root), mid = size.getCenter(new THREE.Vector3()), half = size.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  for (let i = 0; i < 4; i++) for (const [side, up, a, b] of [[0.1, 0.25, 4.6, 3.2], [-0.35, -0.15, 2.6, 3.8], [0.4, -0.4, 1.8, 1.4]]) {
    const turn = i * Math.PI / 2, wide = i % 2 ? half.x : half.z, deep = (i % 2 ? half.z : half.x) + 0.6, m = new THREE.Mesh(flatDisc, wet);
    m.rotation.set(Math.PI / 2, 0, 0); const face = new THREE.Group(); face.rotation.y = Math.PI / 2 - turn; m.position.set(side * 0.6 * wide, up * half.y, deep - 0.4); m.scale.set(a, 1, b); face.position.copy(mid); face.add(m); marks.add(face);
  }
  for (const [x, z, s] of [[1.25, 0.3, 4], [-0.5, 1.3, 3], [0.7, -1.3, 2.4]]) { const m = new THREE.Mesh(flatDisc, wet); m.position.set(mid.x + x * half.x, 0.8, mid.z + z * half.z); m.scale.set(s, 1, s * 0.8); marks.add(m); }
  return { root: g, height: 40, update(o) { mats.fade(o.alpha); marks.visible = o.blood > 0; wet.opacity = 0.9 * (o.blood || 0) * o.alpha; }, dispose() { mats.dispose(); wet.dispose(); } };
}
// The medical scanner's beam and the force field, added to whoever has them on.
function extras(e, scanning, shield, inside) {
  if (!scanning && !shield) { if (e.extra) e.extra.visible = false; return; }
  if (!e.extra) {
    const g = e.extra = new THREE.Group(), beam = new THREE.Mesh(tube, clear('#4cffd9', 0.16)), rings = [0, 1].map(() => new THREE.Mesh(flatRing, clear('#4cffd9', 0.9)));
    const bubble = new THREE.Mesh(ball, clear('#5fd4ff', 0.2, { side: inside ? THREE.BackSide : THREE.FrontSide })), rim = new THREE.Mesh(ball, clear('#bef5ff', 0.45, { side: THREE.BackSide }));
    beam.scale.set(22, 72, 22); beam.position.y = 36; bubble.scale.set(29, 38, 29); rim.scale.set(30, 39.4, 30); bubble.position.y = rim.position.y = 31;
    g.add(beam, ...rings, bubble, rim); g.userData = { beam, rings, bubble, rim }; e.root.add(g);
  }
  const x = e.extra.userData; e.extra.visible = true;
  x.beam.visible = scanning && !inside; x.rings.forEach((r, i) => { const k = (t * 0.8 + i / 2) % 1; r.visible = scanning; r.position.y = 2 + k * 68; r.scale.setScalar(22); r.material.opacity = 0.9 - k * 0.5; });
  x.bubble.visible = shield; x.rim.visible = shield && !inside; x.bubble.material.opacity = (inside ? 0.09 : 0.18) + 0.05 * Math.sin(t * 5);
}

let fogR = 0;
// How clearly a living player sees something at (x, y): it fades out at the edge of their sight.
// In a blackout, things further off show up while a flashlight is on them, or if they hold one (shining); key
// remembers each one, so a sweeping beam brings it in and out softly.
const litBy = new Map(); let step = 0;
const clarity = (x, y, extra = 0, key = null, shining = false) => {
  const me = Client.me;
  if (!me.alive) return 1;
  const d = Math.hypot(x - me.x, y - me.y), near = clamp((fogR + extra - d) / ((fogR + extra) * 0.22));
  if (!key) return near;
  const full = Client.fullSight() + extra, want = Client.isDark() && near < 1 && d < full && (shining || Client.isLit(x, y)) ? 1 : 0, was = litBy.get(key) || 0, now = was + (want - was) * Math.min(1, step * (want ? 14 : 7));
  litBy.set(key, now);
  return Math.max(near, now * clamp((full - d) / (full * 0.12)));
};
const lookKey = (d) => d.color + JSON.stringify(d.cos);

function drawCast(dt) {
  const me = Client.me, lean = Station.pose.lean, playing = Client.state !== 'intro';
  frame++; step = dt; lit.length = 0;
  for (const p of Client.players) {
    if (p.inVent || (!p.alive && me.alive)) continue;
    const d = Client.display(p), mine = p === me, a = mine ? 1 : p.alive ? clarity(p.x, p.y, 0, `p${p.id}`, p.torch) : 1, o = { torch: p.torch, t: t + p.id * 1.7, dt, moving: p.moving, walk: p.walk, lean: p.alive ? lean : 0, alpha: a, dead: false, blood: Client.bloodOn(p) };
    if (mine) {
      const e = member(`p${p.id}`, 'me', () => ({ root: new THREE.Group(), dispose() {} }));
      place(e, p.x, p.y, 0, 1, 0); extras(e, p.scanning, !!(p.fx & 2), true);
      if (p.alive && p.camo >= 0) ringNow('#78ffa0', p.x, 1, p.y, 26 + Math.sin(t * 4) * 2);
    } else if (p.alive && p.camo >= 0) {
      const type = CAMO_PROPS[p.camo] || 'boxes', e = member(`p${p.id}`, 'camo' + type, () => createCamo(type, p.id % 3));
      place(e, p.x, p.y, 0, a, 0); e.model.update(o); tag(e, !me.alive && d.name, 'plain', 48, 0.8);
      continue;
    } else {
      const e = member(`p${p.id}`, lookKey(d) + p.alive, () => createCrew({ color: d.color, cos: d.cos, ghost: !p.alive }));
      place(e, p.x, p.y, p.yaw, a, p.alive ? 19 : 0); if (a > 0.01) e.model.update(o);
      const mate = Client.role === 'imp' && Client.team.has(p.id);
      tag(e, d.name, mate ? 'mate' : p.alive ? 'plain' : 'ghost', e.model.height + 5, a * (p.alive ? 1 : 0.7));
      extras(e, p.scanning, p.alive && !!(p.fx & 2), false); beam(e, p.torch && p.alive, p.x, p.y, p.yaw, a);
      if (p.alive && p.fx & 1 && p.moving && a > 0.3 && Math.random() < dt * 45) spark(p.x - Math.cos(p.yaw) * 14, rand(8, 48), p.y - Math.sin(p.yaw) * 14 + rand(-6, 6), { color: Math.random() < 0.3 ? '#fff6b0' : '#ffd646', s: 3, life: 0.35, v: [-Math.cos(p.yaw) * 90, 0, -Math.sin(p.yaw) * 90], g: 0, long: true });
    }
    if (p.alive && p.camo < 0 && p.petX != null && d.cos.pet !== 'none') {
      const e = member(`t${p.id}`, d.cos.pet + d.color, () => createPet(d.cos.pet, d.color)), pa = mine ? 1 : clarity(p.petX, p.petY, 0, `t${p.id}`);
      // it looks where it's going, or the way its owner does
      const dx = p.petX - (e.x == null ? p.petX : e.x), dy = p.petY - (e.y == null ? p.petY : e.y); e.x = p.petX; e.y = p.petY;
      const want = p.petMoving && Math.hypot(dx, dy) > 0.15 ? Math.atan2(dy, dx) : p.yaw; e.yaw = e.yaw == null ? want : e.yaw + angleTo(e.yaw, want) * Math.min(1, dt * 7);
      const shiver = p.petAlert > 0.3 ? Math.sin(t * 60) * 0.7 * p.petAlert : 0;
      place(e, p.petX + shiver, p.petY, e.yaw, pa, 9); if (pa > 0.01) e.model.update({ ...o, moving: p.petMoving, alpha: pa });
      tag(e, p.petAlert > 0.3 && '!', 'mate', e.model.height + 4, pa);
    }
  }
  for (const f of Client.fakes) {
    const d = Client.fakeLook(f), mine = f.owner === Client.myId, a = clarity(f.x, f.y, 0, `f${f.fid}`, f.torch) * (mine ? 0.62 : 1), e = member(`f${f.fid}`, lookKey(d), () => createCrew({ color: d.color, cos: d.cos }));
    place(e, f.x, f.y, f.yaw, a); if (a > 0.01) e.model.update({ t: t + f.owner * 1.7, dt, moving: f.moving, walk: f.walk, lean, alpha: a, dead: false, torch: f.torch });
    beam(e, f.torch, f.x, f.y, f.yaw, a);
    tag(e, mine ? `${d.name} · ${f.kind === 'decoy' ? 'decoy' : 'clone'}` : d.name, mine ? 'mine' : Client.role === 'imp' && Client.team.has(f.owner) ? 'mate' : 'plain', e.model.height + 5, a);
    if (mine) ringNow('#c8a0ff', f.x, 1, f.y, 24);
  }
  for (const b of Client.bodies) {
    const a = clarity(b.x, b.y, 30, `b${b.id}`), e = member(`b${b.id}`, 'body', () => createBody({ color: b.color, cos: b.cos }));
    place(e, b.x, b.y, noise(b.x, b.y) * 6.28, a, 0); if (a > 0.01) e.model.update({ t: 0, dt, moving: false, walk: 0, lean: 0, alpha: a, dead: true });
  }
  const s = Client.spec; snake.root.visible = !!s;
  if (s) {
    // Each stretch of it is seen or not on its own: you may only catch the tail going round a corner. In a
    // blackout it's as black as everything else, but its eyes and veins shine.
    const pts = s.body.pts, every = 6, seen = []; for (let i = 0; i < pts.length + every; i += every) { const p = pts[Math.min(i, pts.length - 1)]; seen.push(clarity(p.x, p.y, 20, `spec${i}`, true)); }
    snake.update({ t, body: s.body, dark: 1 - clamp((Client.lights - TORCH.dark) / (1 - TORCH.dark)), alpha: (d) => { const k = Math.min(seen.length - 1.001, d / SNAKE.seg / every), i = Math.floor(k); return seen[i] + (seen[i + 1] - seen[i]) * (k - i); } });
  } else snake.hide();
  slime.forEach((m, i) => { const q = s && s.trail[i]; m.visible = !!q && q.age < 2 && clarity(q.x, q.y) > 0; if (m.visible) { m.position.set(q.x, 0.8, q.y); m.material.opacity = 0.4 * (1 - q.age / 2); } });
  for (const [k, e] of cast) if (e.seen !== frame) drop(k, e);
  return playing;
}
const slime = Array.from({ length: 16 }, () => { const m = new THREE.Mesh(flatDisc, clear('#78ff5a', 0.3)); m.scale.set(11, 1, 9); m.visible = false; scene.add(m); return m; });

// Dashed-looking rings on the floor that only last the frame they're asked for.
const rings = []; let ringN = 0;
function ringNow(color, x, y, z, r) {
  let m = rings[ringN]; if (!m) { m = new THREE.Mesh(flatRing, clear('#ffffff', 0.7)); rings.push(m); scene.add(m); }
  ringN++; m.visible = true; m.material.color.set(color); m.position.set(x, y, z); m.scale.setScalar(r);
}

// ---------- outlines around things to use ----------
const frames = []; let frameN = 0;
const bar = new THREE.BoxGeometry(1, 1, 1);
function outline(id, color, opacity, thick = 1.8) {
  const b = world.boxes.get(id);
  if (!b) return;
  let f = frames[frameN];
  if (!f) { f = new THREE.Group(); f.rotation.order = 'YXZ'; f.userData.mat = clear(color, 1); for (let i = 0; i < 4; i++) f.add(new THREE.Mesh(bar, f.userData.mat)); frames.push(f); scene.add(f); }
  frameN++; f.visible = true; f.userData.mat.color.set(color); f.userData.mat.opacity = opacity;
  f.position.set(b.x, b.y, b.z); f.rotation.set(b.flat ? -Math.PI / 2 : 0, b.ry, 0);
  const w = b.w + thick * 2, h = b.h + thick * 2;
  f.children.forEach((m, i) => { const side = i % 2 ? 1 : -1; if (i < 2) { m.position.set(0, side * (h - thick) / 2, b.d + 1); m.scale.set(w, thick, thick); } else { m.position.set(side * (w - thick) / 2, 0, b.d + 1); m.scale.set(thick, h, thick); } });
}
function outlines() {
  frameN = 0;
  const pulse = 0.55 + 0.45 * Math.sin(t * 5), u = Client.useTarget;
  if (Client.role === 'crew') for (const k of Client.myTasks) if (!k.done) outline(k.station.id, '#ffe23c', pulse);
  if (Client.sab.type) for (const st of MAP.sabStations) if (Client.sabStationActive(st)) outline(st.id, '#ff3c3c', pulse, 2.4);
  if (u && u.kind === 'button') outline('button', '#ff5050', pulse);
  else if (u) outline(u.kind === 'cams' ? 'monitor' : (u.task ? u.task.station : u.station).id, '#ffffff', 1, 3);
  const vt = Client.ventTarget; if (vt && vt.kind === 'vent') outline(vt.vent.id, '#ff5050', 1, 2.4);
  for (let i = frameN; i < frames.length; i++) frames[i].visible = false;
}

// ---------- particles and flashes ----------
const MAXP = 500, bits = [], bitMesh = new THREE.InstancedMesh(bar, new THREE.MeshBasicMaterial(), MAXP);
bitMesh.frustumCulled = false; bitMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); bitMesh.setColorAt(0, tint.set('#fff')); scene.add(bitMesh);
function spark(x, y, z, o) { if (bits.length < MAXP) bits.push({ x, y, z, age: 0, s: 2, life: 0.8, g: 420, r: Math.random() * 6, color: '#ffffff', ...o, v: [...o.v] }); }
function spray(x, y, z, n, color, speed, o = {}) { for (let i = 0; i < n; i++) { const a = rand(0, 6.283), b = rand(-0.4, 1.2), q = speed * rand(0.3, 1); spark(x, y, z, { color: Array.isArray(color) ? color[i % color.length] : color, s: rand(1, 2.6), life: rand(0.4, 1), v: [Math.cos(a) * Math.cos(b) * q, Math.sin(b) * q, Math.sin(a) * Math.cos(b) * q], ...o }); } }
function drawBits(dt) {
  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i]; b.age += dt;
    if (b.age > b.life) { bits.splice(i, 1); continue; }
    b.v[1] -= b.g * dt; b.x += b.v[0] * dt; b.y += b.v[1] * dt; b.z += b.v[2] * dt;
    if (b.y < 1 && b.g) { b.y = 1; b.v[0] *= 0.5; b.v[2] *= 0.5; b.v[1] = Math.abs(b.v[1]) * 0.3; }
  }
  bits.forEach((b, i) => {
    const k = b.s * Math.min(1, (1 - b.age / b.life) * 2);
    dummy.position.set(b.x, b.y, b.z);
    if (b.long) { dummy.lookAt(b.x + b.v[0], b.y + b.v[1], b.z + b.v[2]); dummy.scale.set(k * 0.5, k * 0.5, k * 7); } else { dummy.rotation.set(b.r + b.age * 5, b.r * 2 + b.age * 7, 0); dummy.scale.set(k, k * (b.flat || 1), k); }
    dummy.updateMatrix(); bitMesh.setMatrixAt(i, dummy.matrix); bitMesh.setColorAt(i, tint.set(b.color));
  });
  bitMesh.count = bits.length; bitMesh.instanceMatrix.needsUpdate = true; bitMesh.instanceColor.needsUpdate = true;
}
// Things that play once: each has a length and a step(k) from 0 to 1.
const shows = [];
function show(obj, life, step, end) { scene.add(obj); shows.push({ obj, life, age: 0, step, end }); step(0, obj, 0); }
function drawShows(dt) {
  for (let i = shows.length - 1; i >= 0; i--) {
    const s = shows[i]; s.age += dt; const k = Math.min(1, s.age / s.life);
    if (k < 1) { s.step(k, s.obj, dt); continue; }
    scene.remove(s.obj); s.obj.traverse((o) => { if (o.material && !s.end) o.material.dispose(); }); if (s.end) s.end(); shows.splice(i, 1);
  }
}
const wave = (x, y, z, color, r0, r1, life, up) => show(new THREE.Mesh(up ? ball : flatRing, clear(color, 1)), life, (k, m) => { m.position.set(x, y, z); m.scale.setScalar(r0 + easeOut(k) * (r1 - r0)); m.material.opacity = (1 - k) * (up ? 0.35 : 1); });
const flash = (x, y, z, color, r, life) => show(new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), life, (k, m) => { m.position.set(x, y, z); m.scale.setScalar(r * (1 + k * 0.6)); m.material.opacity = 1 - k; });
const smoke = (x, y, z, color, n) => { for (let i = 0; i < n; i++) { const a = rand(0, 6.283), q = rand(8, 34), u = rand(14, 42), y0 = y + rand(-14, 14), s = rand(16, 26); show(new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color, transparent: true, depthWrite: false })), rand(0.7, 1.2), (k, m) => { const e = easeOut(k); m.position.set(x + Math.cos(a) * q * e, y0 + u * k, z + Math.sin(a) * q * e); m.scale.setScalar(s * (0.7 + e)); m.material.opacity = 0.6 * (1 - k); }); } };
const blade = canvasTexture(256, 256, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(14, 26); g.quadraticCurveTo(190, 60, 242, 230); g.quadraticCurveTo(140, 110, 14, 26); g.fill(); });
function slash(x, y, z, size, turn, delay = 0, color = '#ffffff') {
  // right in the player's face (their own attack), it's drawn a little ahead instead
  const own = Math.hypot(x - Client.me.x, z - Client.me.y) < 60;
  if (own) { camera.getWorldDirection(v3).multiplyScalar(75).add(camera.position); ({ x, y, z } = v3); size = 58; }
  show(new THREE.Sprite(new THREE.SpriteMaterial({ map: blade, color, transparent: true, depthWrite: false, depthTest: false, rotation: turn })), 0.55 + delay, (k, m) => { const q = clamp((k * (0.55 + delay) - delay) / 0.55); m.visible = q > 0; m.position.set(x, y, z); m.scale.setScalar(size * (0.6 + easeOut(Math.min(1, q * 5)) * 0.4)); m.material.opacity = 1 - clamp((q - 0.35) / 0.65); });
}
// Only what this player could see. (They still feel and hear the rest, as from above.)
const sees = (x, y) => !!Client.me && (!Client.me.alive || Client.canSeePoint(x, y, 30));
const fx = {
  strike() { if (hands) hands.strike(); },
  spawn(x, y, victim, dir, how, sx, sy) {
    if (!sees(x, y)) return;
    const c = { knife: '#ff4650', shot: '#ffd250', misfire: '#ff8c28', specimen: '#78ff5a' }[how] || '#ff4650';
    wave(x, 1.4, y, c, 12, 100, 0.5); if (Math.hypot(x - Client.me.x, y - Client.me.y) > 60 || how === 'misfire') flash(x, 26, y, how === 'misfire' ? '#ffb060' : '#ffffff', how === 'misfire' ? 150 : 90, how === 'misfire' ? 0.3 : 0.16);
    if (how === 'specimen') spray(x, 24, y, 40, ['#78ff5a', '#4fd23a', '#c8ff9a'], 220);
    else { spray(x, 32, y, 26, how === 'knife' ? ['#ff5a5a', '#ffd9a0', '#ffffff'] : ['#ffe27a', '#ffb347', '#ffffff'], 260); if (how === 'knife') spray(x, 40, y, 16, ['#bfe6ff', '#eafcff'], 190, { flat: 0.25 }); }
    if (how === 'misfire') smoke(x, 30, y, '#5a5550', 7);
    if (how === 'knife') { slash(x, 30, y, 78, 0); slash(x, 30, y, 78, Math.PI / 2, 0.07, '#ffd0d4'); }
    if (how === 'shot') { const from = new THREE.Vector3(sx, 32, sy), len = from.distanceTo(v3.set(x, 30, y)) || 1, m = new THREE.Mesh(bar, clear('#ffd34d', 1)); show(m, 0.35, (k, o) => { o.position.set((sx + x) / 2, 31, (sy + y) / 2); o.lookAt(x, 30, y); const w = 2.4 * (1 - k); o.scale.set(w, w, len); o.material.opacity = 1 - k; }); }
    if (Client.me.alive && victim) { // the soul leaving
      const soul = createCrew({ color: victim.color, cos: victim.cos, ghost: true });
      show(soul.root, 1.5, (k, o, dt) => { o.position.set(x, easeOut(k) * 60, y); soul.update({ t, dt, moving: false, walk: 0, lean: 0, alpha: Math.sin(k * Math.PI) }); }, () => soul.dispose());
    }
  },
  puff(x, y) { if (sees(x, y)) { smoke(x, 28, y, '#b48cff', 12); spray(x, 30, y, 14, '#e2ccff', 170); wave(x, 28, y, '#be8cff', 8, 48, 0.45, true); } },
  whiff(x, y, tx, ty) { if (sees(x, y)) { if (Math.hypot(x - Client.me.x, y - Client.me.y) < 12 && hands) hands.strike(); slash(x + (tx - x) * 0.7, 32, y + (ty - y) * 0.7, 62, 0.2, 0, '#dfe8ff'); } },
  blink(x, y, color, arrive) {
    if (!sees(x, y)) return;
    show(new THREE.Mesh(tube, clear('#dff6ff', 1)), 0.5, (k, m) => { const w = arrive ? 24 * (1 - k) + 3 : 22 * (1 - easeOut(k)) + 0.1; m.position.set(x, 50, y); m.scale.set(w, 100, w); m.material.opacity = 0.8 * (1 - k); });
    wave(x, 1.4, y, (COLORS[color] || COLORS[0]).main, 14, 52, 0.5); spray(x, 30, y, 18, '#c9f3ff', 190);
  },
  burst(x, y, color) { if (sees(x, y)) { wave(x, 28, y, color, 18, 62, 0.4, true); wave(x, 1.4, y, color, 14, 60, 0.4); spray(x, 30, y, 16, color, 190); } },
  hypno(x, y) { if (!sees(x, y)) return; for (let i = 0; i < 4; i++) show(new THREE.Mesh(flatRing, clear(i % 2 ? '#ff78dc' : '#aa78ff', 1)), 1.5, (k, m) => { m.position.set(x, 62 + i * 2, y); m.rotation.set(Math.sin(t * 5 + i) * 0.5, 0, Math.cos(t * 5 + i) * 0.5); m.scale.setScalar(6 + i * 6 + Math.min(1, k * 4) * 4); m.material.opacity = 0.9 * (1 - clamp((k - 0.65) / 0.35)); }); },
  shieldBreak(x, y) { if (sees(x, y)) { wave(x, 31, y, '#8fe6ff', 28, 70, 0.4, true); spray(x, 32, y, 40, ['#8fe6ff', '#dff9ff', '#5fd4ff'], 300, { flat: 0.2 }); } },
};

// Dust hanging in the air.
const MOTES = 130, SPAN = 420, motes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3)), new THREE.PointsMaterial({ size: 1.3, transparent: true, opacity: 0.5, depthWrite: false, map: soft }));
motes.frustumCulled = false; scene.add(motes);
function drawMotes() {
  const p = motes.geometry.attributes.position, c = camera.position, mod = (a) => ((a % SPAN) + SPAN) % SPAN - SPAN / 2;
  for (let i = 0; i < MOTES; i++) p.setXYZ(i, c.x + mod(noise(i) * SPAN + t * 5 * noise(i, 3) + Math.sin(t * 0.37 + i) * 9 - c.x), 6 + ((noise(i, 1) * 90 + t * 2 * (noise(i, 4) - 0.5) + 900) % 90), c.z + mod(noise(i, 2) * SPAN + t * 3 * noise(i, 5) - c.z));
  p.needsUpdate = true;
  motes.material.color.set({ stars: '#d7e4ff', snow: '#ffffff', lava: '#ffbe82' }[MAP.theme.space] || '#d7e4ff');
}
// A jolt shakes dust, flakes or grit out of the ceiling.
function debris(s) {
  if (!Client.me || !world) return;
  const space = MAP.theme.space;
  for (let i = 0; i < 70 * s; i++) {
    const x = Client.me.x + rand(-260, 260), z = Client.me.y + rand(-260, 260);
    if (MAP.tileAt(x, z) !== 1) continue;
    const hot = space !== 'snow' && Math.random() < 0.14;
    spark(x, world.heightAt(x, z) - 3, z, { color: space === 'snow' ? '#f5faff' : hot ? (space === 'lava' ? '#ff963c' : '#ffd282') : space === 'lava' ? '#7d695f' : '#aab4c3', s: rand(1, 2.6), life: rand(0.9, 1.7), g: 260, v: [rand(-8, 8), 0, rand(-8, 8)] });
  }
}

// ---------- the player ----------
let hands = null, handsFor = -1, bob = 0, punchAmp = 0, punchT = 0, eyeY = EYE, seeThrough = null;
const jump = new THREE.Vector3(), last = { x: 0, y: 0 };
const PUNCH = 0.7;
function punch(a) { punchAmp = Math.max(a, punchT > 0 ? punchAmp : 0); punchT = PUNCH; }

function moveCamera(dt) {
  const me = Client.me, sp = Station.pose, calm = !Station.enabled;
  // A knife attack jumps you to the victim: slide there quickly rather than cutting.
  const dx = last.x - me.x, dy = last.y - me.y, far = Math.hypot(dx, dy);
  if (fresh || far > 260) jump.set(0, 0, 0); else if (far > 40) jump.set(dx, 0, dy);
  jump.multiplyScalar(Math.exp(-dt * 13)); last.x = me.x; last.y = me.y;
  const want = Client.myVent ? VENT_EYE : me.alive ? EYE : GHOST_EYE + Math.sin(t * 1.6) * 2;
  eyeY = fresh ? want : eyeY + (want - eyeY) * Math.min(1, dt * 11);
  bob += ((me.moving && me.alive && !calm ? 1 : 0) - bob) * Math.min(1, dt * 8);
  const shake = KillFX.shakeOffset(dt), yaw = Input.look.yaw, side = Math.sin(me.walk) * 0.9 * bob;
  camera.position.set(me.x + jump.x - Math.sin(yaw) * side + sp.x * 0.14, eyeY - Math.abs(Math.cos(me.walk)) * 1.7 * bob + bob + sp.y * 0.1, me.y + jump.z + Math.cos(yaw) * side);
  camera.rotation.set(Input.look.pitch + shake.y * 0.0022, -yaw - Math.PI / 2 + shake.x * 0.0022, sp.rot * 1.4 + shake.x * 0.0012);
  let zoom = 1;
  if (punchT > 0) { punchT = Math.max(0, punchT - dt); const p = 1 - punchT / PUNCH; zoom += punchAmp * (p < 0.1 ? p / 0.1 : (1 - (p - 0.1) / 0.9) ** 3); }
  if (camera.zoom !== zoom) { camera.zoom = zoom; camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld();
}

function light(dt) {
  const me = Client.me, R = Client.visionRadius(), on = Client.flickerOn(), imp = Client.role === 'imp';
  // In a blackout the light goes, not the air: the fog stays where it was, so a flashlight reaches across a room.
  const far = me.alive ? Client.fullSight() : R;
  fogR = R; sight = fresh ? far : sight + (far - sight) * Math.min(1, dt * 9);
  const xray = Client.powerOn('xray');
  scene.fog.near = me.alive ? sight * 0.7 : 900; scene.fog.far = me.alive ? sight * 2 : 3400;
  scene.fog.color.set(xray ? '#071426' : DARK); scene.background.copy(scene.fog.color);
  const mains = clamp((Client.lights - TORCH.dark) / (1 - TORCH.dark)) * (imp || on ? 1 : 0.1); // 1 when the lights are on, 0 in a blackout
  const floor = !me.alive ? 0.45 : imp ? 0.3 : xray ? 0.3 : 0.035, power = (floor + (1 - floor) * mains) * (1 - Station.pose.dim * 0.75);
  hemi.intensity = 2.55 * power; sun.intensity = 1.25 * power; lamp.intensity = 0.14 + 0.46 * mains; lamp.distance = 170 + 90 * mains; lamp.position.copy(camera.position); lamp.position.y += 12;
  handHemi.intensity = 2.3 * (0.16 + 0.84 * power); handSun.intensity = 1.4 * power;
  scenery.glow.color.setScalar(0.4 + 0.6 * power); scenery.lamp.color.setScalar(0.04 + 0.96 * (1 - Station.pose.dim * 0.75) * mains); world.signs.emissiveIntensity = 0.04 + 0.4 * mains;
  torches(dt, mains);
  world.sky.uniforms.dim.value = 0.4 + 0.6 * power; world.sky.uniforms.scroll.value = MAP.theme.space === 'stars' ? Station.pose.scroll * 0.0022 : 0;
  world.dome.position.copy(camera.position);
  if (seeThrough !== xray) { seeThrough = xray; for (const w of world.walls) { w.material.transparent = xray; w.material.opacity = xray ? 0.2 : 1; w.material.depthWrite = !xray; w.material.needsUpdate = true; w.renderOrder = xray ? 2 : 0; } }
}

// The flashlights themselves. The player's own trails a little behind their eyes, and stutters when nearly flat.
const aim = { yaw: 0, pitch: 0, on: 0 };
function torches(dt, mains) {
  const me = Client.me, look = Input.look, k = fresh ? 1 : Math.min(1, dt * 13), strong = 5.2 - 3.4 * mains;
  aim.yaw += angleTo(aim.yaw, look.yaw) * k; aim.pitch += (look.pitch - aim.pitch) * k; aim.on += ((me.torch ? 1 : 0) - aim.on) * Math.min(1, dt * 22);
  const weak = Client.charge < 0.14 && Math.sin(t * 23) + Math.sin(t * 37.3) > 0.7 + Client.charge * 6 ? 0.25 : 1;
  spots.forEach((s, i) => {
    const o = i ? near3[i - 1] : null;
    if (!i) {
      const c = Math.cos(aim.yaw), n = Math.sin(aim.yaw), p = Math.cos(aim.pitch);
      s.position.set(camera.position.x + n * 9, camera.position.y - 8, camera.position.z - c * 9);
      s.target.position.set(camera.position.x + c * p * 200, camera.position.y + Math.sin(aim.pitch) * 200, camera.position.z + n * p * 200);
      s.intensity = strong * aim.on * weak; s.distance = TORCH.reach * 1.5;
    } else if (o) {
      s.position.set(o.x, 27, o.z); s.target.position.set(o.x + Math.cos(o.yaw) * 100, 20, o.z + Math.sin(o.yaw) * 100);
      s.intensity = strong * 0.8 * o.alpha; s.distance = o.len + 45;
    } else s.intensity = 0;
  });
}
let near3 = [];
function moveStation() {
  for (const id in world.vents) { world.vents[id].visible = id !== Client.myVent; world.vents[id].rotation.x = -Math.sin(clamp(Client.ventAnims[id] || 0) * Math.PI) * 1.2; }
  const cams = !!Client.settings.cameras, watched = Client.camWatch > 0;
  world.cams.forEach((c, i) => { const off = Client.cams[i] > 0; c.mesh.visible = cams; c.led.visible = !off && (watched || Math.sin(t * 5) > -0.3); c.led.scale.setScalar(watched ? 1.5 : 1); });
  const press = Client.useTarget && Client.useTarget.kind === 'button'; world.knob.scale.setScalar(1 + (press ? 0.07 * Math.sin(t * 6) : 0));
}

function draw(dt) {
  if (!renderer) start();
  useWorld();
  t += dt; ringN = 0;
  const me = Client.me;
  moveCamera(dt); fogR = Client.visionRadius(); drawCast(dt); near3 = lit.filter((o) => o.d < 800).sort((a, b) => a.d - b.d).slice(0, 3); light(dt); moveStation(); outlines(); drawBits(dt); drawShows(dt); drawMotes();
  for (let i = ringN; i < rings.length; i++) rings[i].visible = false;
  renderer.clear(); renderer.render(scene, camera); drawn = { ...renderer.info.render };
  const look = Client.display(me);
  if (handsFor !== look.color) { if (hands) hands.dispose(); hands = createHands(look.color); handsFor = look.color; handScene.add(hands.root); }
  if (me.alive && !Client.myVent && me.camo < 0 && Client.state === 'play' && !me.scanning) {
    const near = Client.killCd <= 0 && !!Client.nearestKillTarget(), armed = Client.canSwing() && Client.killCd <= 0 && near ? (Client.sheriff ? 'gun' : 'knife') : '';
    hands.update({ t, dt, moving: me.moving, walk: me.walk, armed, near, torch: me.torch, blood: Client.bloodOn(me) });
    renderer.clearDepth(); renderer.render(handScene, handCam);
  }
  fresh = false;
}
handCam.position.set(0, 0, 0); handCam.rotation.set(0, -Math.PI / 2, 0); // hands are built facing +x, like people

// ---------- the victim's helmet camera ----------
// The last thing a victim saw, in the real room, as small grey video. clip: the engine's helmet clip. s: seconds in.
// Drawn off screen between frames of the match, which sets everything here again for itself.
export const HELMET = { hit: 0.85, down: 1.5, end: 2.9, W: 384, H: 216 };
let tape = null;
function helmet(clip, g, s) {
  if (!renderer) start();
  useWorld();
  const { W: w, H: h, hit, down, end } = HELMET;
  if (!tape) tape = { target: new THREE.WebGLRenderTarget(w, h), cam: new THREE.PerspectiveCamera(84, w / h, 1.5, 3000), raw: new Uint8Array(w * h * 4), reds: new Uint8Array(w * h * 4), pic: new ImageData(w, h), root: new THREE.Group(), key: '' };
  const { target, cam, raw, pic, root } = tape, key = JSON.stringify(clip), wild = clip.look < 0;
  if (tape.key !== key) {
    if (tape.who) tape.who.dispose();
    tape.key = key; tape.body = null; tape.at = 9;
    const p = Client.players[clip.look]; tape.who = p ? createCrew({ color: p.color, cos: p.cos }) : null; if (tape.who) root.add(tape.who.root);
  }
  let dx = clip.kx - clip.x, dy = clip.ky - clip.y, d = Math.hypot(dx, dy); if (d < 4) { dx = 1; dy = 0; d = 1; } dx /= d; dy /= d;
  const from = Math.max(42, Math.min(wild ? 110 : 78, d)), k = clamp(s / hit), fall = clamp((s - hit) / (down - hit)), drop = fall * fall * (3 - 2 * fall), gap = from + (33 - from) * k * k;
  if (tape.who) { // looming closer, then standing over them
    const loom = s < hit ? gap : 33 + 11 * drop; tape.who.root.position.set(clip.x + dx * loom, 0, clip.y + dy * loom); tape.who.root.rotation.y = -Math.atan2(-dy, -dx);
    tape.who.update({ t: s, dt: 0.06, moving: s < hit, walk: s * 11, lean: 0, alpha: 1, dead: false, blood: clip.how === 'knife' && s > hit ? 1 : 0 });
  } else {
    if (!tape.body || s < tape.at) { const b = tape.body = new SnakeBody(clip.x + dx * 330, clip.y + dy * 330, true); for (let i = 0; i < 60; i++) b.step(1 / 30, clip.x + dx * (330 - 220 * i / 60), clip.y + dy * (330 - 220 * i / 60), 1); tape.at = 0; }
    for (let n = Math.min(60, Math.ceil((s - tape.at) * 60)); n > 0; n--) tape.body.step(1 / 60, clip.x + dx * (s < hit * 0.55 ? 95 : 50), clip.y + dy * (s < hit * 0.55 ? 95 : 50), s < hit * 0.55 ? 1 : 3, { x: clip.x, y: clip.y });
    snake.update({ t: s, body: tape.body, dark: clip.dark, alpha: () => 1 });
  }
  const jolt = Math.max(0, 1 - Math.abs(s - hit) / 0.22), shake = () => (Math.random() - 0.5) * (0.012 + jolt * 0.16);
  cam.position.set(clip.x - dx * 6, EYE + (9 - EYE) * drop, clip.y - dy * 6); cam.rotation.order = 'YXZ';
  cam.rotation.set(-0.06 + drop * 0.5 + shake(), -Math.atan2(dy, dx) - Math.PI / 2 + shake(), drop * 0.62 + shake());
  // everything of the match itself stays out of the picture
  const hidden = [...[...cast.values()].map((e) => e.root), ...rings, ...frames, ...slime, ...shows.map((x) => x.obj), bitMesh, motes].filter((o) => o && o.visible); hidden.forEach((o) => { o.visible = false; });
  snake.root.visible = wild; scene.add(root); root.visible = true;
  const dim = clip.dark ? 0.1 : 0.42; hemi.intensity = 2.5 * dim; sun.intensity = 1.2 * dim; lamp.intensity = 0.3; lamp.position.copy(cam.position); scenery.lamp.color.setScalar(clip.dark ? 0.03 : 0.7); scene.fog.near = 120; scene.fog.far = 460; scene.fog.color.set('#000000'); scene.background.set('#000000');
  spots.forEach((l, i) => { l.intensity = i ? 0 : 2.4; }); spots[0].distance = 420; spots[0].position.copy(cam.position); cam.getWorldDirection(v3); spots[0].target.position.copy(cam.position).addScaledVector(v3, 100);
  world.dome.position.copy(cam.position); cam.updateMatrixWorld();
  renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(target, 0, 0, w, h, raw);
  // Once more with the figure blacked out, all but the blood: a red suit has to come out as grey as any other.
  let reds = raw;
  if (tape.who) { const { lit: a, glow: b } = tape.who.mats; reds = tape.reds; a.color.set(0); b.color.set(0); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(target, 0, 0, w, h, reds); a.color.set('#fff'); b.color.set('#fff'); }
  renderer.setRenderTarget(null);
  scene.remove(root); hidden.forEach((o) => { o.visible = true; }); snake.root.visible = !!Client.spec; if (!Client.spec) snake.hide();
  // Grey and grainy, except for red: blood is the one thing the picture is sure about.
  const out = pic.data, lost = clamp((s - end + 0.35) / 0.35), bad = clamp(1 - Math.abs(s - hit) / 0.12) * 0.6 + lost;
  for (let y = 0; y < h; y++) {
    const tear = Math.random() < 0.02 + bad * 0.5 ? Math.floor(Math.random() * 14 * (0.3 + bad)) : 0;
    for (let x = 0; x < w; x++) {
      const i = ((h - 1 - y) * w + Math.min(w - 1, x + tear)) * 4, o = (y * w + x) * 4, R = Math.sqrt(raw[i] / 255), G = Math.sqrt(raw[i + 1] / 255), B = Math.sqrt(raw[i + 2] / 255);
      const grain = (Math.random() - 0.5) * (0.17 + bad), v = (R * 0.35 + G * 0.45 + B * 0.2) * (y % 3 ? 1 : 0.86) * (1 - lost * 0.7) + grain + lost * 0.12, r2 = Math.sqrt(reds[i] / 255), red = clamp((r2 - Math.sqrt(Math.max(reds[i + 1], reds[i + 2]) / 255) * 1.9) * 4) * (1 - lost);
      out[o] = 255 * (v * (1 - red) + red * (0.28 + r2 * 1.1)) + 8 * (1 - red); out[o + 1] = 255 * v * (1 - red * 0.95) + 9 * (1 - red); out[o + 2] = 255 * v * (1 - red * 0.9) + 14 * (1 - red); out[o + 3] = 255;
    }
  }
  g.putImageData(pic, 0, 0);
}

// Where a spot in the station is on screen. front: whether it's ahead of the player at all.
function project(x, y, h = 30) {
  v3.set(x, h, y).applyMatrix4(camera.matrixWorldInverse); const front = v3.z < -1;
  v3.applyMatrix4(camera.projectionMatrix);
  return { x: (v3.x + 1) / 2 * W, y: (1 - v3.y) / 2 * H, front };
}
function reset() { fresh = true; bits.length = 0; for (const s of shows) s.life = 0; punchT = 0; }
// Drop everything belonging to the match just left.
function leave() { for (const [k, e] of cast) drop(k, e); reset(); }

window.FP = { canvas, draw, resize, snap: () => { fresh = true; }, project, punch, debris, fx, reset, leave, helmet, HELMET, MODELS, get stats() { return renderer && { ...drawn, cast: cast.size, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }; }, THREE, scene, camera };
