// Draws the 3D world. It knows nothing about the network: ui.js tells it where everything is.
import * as THREE from './three/three.module.js';
const { TILE, solidX, spinnerAngle, hammerAt, beamAt } = Shared;

const PALETTE = ['#ff8fb8', '#ffc857', '#7ddf9a', '#7cc8ff', '#c7a2ff', '#ffa36b'];
const SHOT_LOOK = { blaster: ['#ff8a1f', 0.2], goo: ['#6be04a', 0.32], bomb: ['#5b3df0', 0.42] };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function picture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const repeat = (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
const checker = repeat(picture(64, 64, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#e4e4ee'; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32); }));
const stripes = repeat(picture(64, 64, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#ff4d6d'; g.beginPath(); for (const x of [-64, 0, 64]) { g.moveTo(x, 64); g.lineTo(x + 32, 64); g.lineTo(x + 96, 0); g.lineTo(x + 64, 0); } g.fill(); }));
const flag = repeat(picture(64, 64, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#22223b'; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32); }));
const question = picture(128, 128, (g) => { g.fillStyle = '#ffd02e'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#fff'; g.lineWidth = 12; g.strokeRect(6, 6, 116, 116); g.fillStyle = '#fff'; g.font = '800 92px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 64, 70); });

const paint = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m; };
function box(w, h, d, mat, unit = 4) { // the pattern keeps its size whatever the box measures
  const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv;
  const sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) { const [u, v] = sizes[i >> 2]; uv.setXY(i, uv.getX(i) * u / unit, uv.getY(i) * v / unit); }
  return mesh(geo, mat);
}

// ---------- Characters ----------
const GEO = {
  body: new THREE.CapsuleGeometry(0.46, 0.55, 6, 18), face: new THREE.SphereGeometry(0.3, 18, 14), eye: new THREE.SphereGeometry(0.06, 8, 8),
  arm: new THREE.CapsuleGeometry(0.11, 0.24, 4, 8), leg: new THREE.CapsuleGeometry(0.14, 0.12, 4, 8),
  shield: new THREE.SphereGeometry(0.95, 20, 12, 0, Math.PI), gun: new THREE.CylinderGeometry(0.11, 0.15, 0.65, 10),
};
const WHITE = paint('#fff7ef'), BLACK = paint('#22223b'), GUN = paint('#ff8a1f'), GOO = new THREE.Color('#6be04a');
function nameTag(name) {
  const t = picture(256, 64, (g) => {
    g.font = '800 34px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 8; g.strokeStyle = '#2b1f4b'; g.lineJoin = 'round'; g.strokeText(name, 128, 34, 240); g.fillStyle = '#fff'; g.fillText(name, 128, 34, 240);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false }));
  s.scale.set(2.8, 0.7, 1); s.position.y = 2.1;
  return s;
}
function createBean(name, color, mine) {
  const root = new THREE.Group(), lean = new THREE.Group(), mat = paint(color), base = new THREE.Color(color);
  lean.position.y = 0.75;
  root.add(lean);
  lean.add(mesh(GEO.body, mat));
  const face = mesh(GEO.face, WHITE, 0, 0.3, 0.27); face.scale.set(1, 0.85, 0.8); lean.add(face);
  for (const x of [-0.11, 0.11]) lean.add(mesh(GEO.eye, BLACK, x, 0.34, 0.5));
  const arms = [-1, 1].map((k) => { const a = mesh(GEO.arm, mat, k * 0.52, 0, 0); lean.add(a); return a; });
  const legs = [-1, 1].map((k) => { const l = mesh(GEO.leg, mat, k * 0.2, -0.6, 0); lean.add(l); return l; });
  // half a bubble covering the back
  const shield = new THREE.Mesh(GEO.shield, new THREE.MeshBasicMaterial({ color: '#48d9ff', transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
  shield.rotation.y = Math.PI; shield.visible = false; lean.add(shield);
  const gun = mesh(GEO.gun, GUN, -0.5, 0.05, 0.4); gun.rotation.x = Math.PI / 2; gun.visible = false; lean.add(gun);
  const tag = mine ? null : nameTag(name);
  if (tag) root.add(tag);
  let walk = Math.random() * 6, tilt = 0;
  return {
    root,
    update(p, dt) { // p: {x, y, z, yaw, speed, grounded, dive, stun, slow, shield, armed}
      root.position.set(p.x, p.y, p.z);
      lean.rotation.y = p.yaw;
      walk += p.speed * dt * 1.7;
      const swing = p.grounded ? Math.sin(walk) * Math.min(1, p.speed / 5) : 0.8;
      legs[0].rotation.x = swing; legs[1].rotation.x = p.grounded ? -swing : -0.4;
      const up = p.dive || p.stun ? -2.8 : p.grounded ? 0 : -2.2;
      arms[0].rotation.set(up - swing * 0.8, 0, -0.4); arms[1].rotation.set(up + swing * 0.8, 0, 0.4);
      const want = p.dive ? 1.35 : p.stun ? 1.5 + (calm ? 0 : Math.sin(walk + performance.now() / 90) * 0.35) : p.grounded ? Math.min(0.2, p.speed * 0.02) : 0.1;
      tilt += (want - tilt) * Math.min(1, dt * 12);
      lean.rotation.order = 'YXZ';
      lean.rotation.x = tilt; lean.rotation.z = p.grounded ? Math.sin(walk) * 0.05 : 0;
      lean.position.y = 0.75 + (p.grounded ? Math.abs(Math.cos(walk)) * 0.06 * Math.min(1, p.speed / 4) : 0) - (tilt > 0.8 ? 0.2 : 0);
      mat.color.copy(base); if (p.slow) mat.color.lerp(GOO, 0.7);
      shield.visible = !!p.shield; gun.visible = !!p.armed;
      if (p.shield) shield.material.opacity = 0.38 + Math.sin(performance.now() / 160) * 0.1;
    },
    free() { mat.dispose(); shield.material.dispose(); if (tag) { tag.material.map.dispose(); tag.material.dispose(); } },
  };
}

function crownMesh() {
  const g = new THREE.Group(), gold = new THREE.MeshPhongMaterial({ color: '#ffc400', emissive: '#a86400', shininess: 90 });
  g.add(mesh(new THREE.CylinderGeometry(0.62, 0.55, 0.4, 20, 1, true), Object.assign(gold, { side: THREE.DoubleSide })));
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.add(mesh(new THREE.ConeGeometry(0.2, 0.55, 8), gold, Math.sin(a) * 0.58, 0.42, Math.cos(a) * 0.58)); g.add(mesh(new THREE.SphereGeometry(0.09, 8, 8), paint(PALETTE[i]), Math.sin(a) * 0.58, 0.74, Math.cos(a) * 0.58)); }
  return g;
}

// ---------- The world ----------
export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  let ratio = Math.min(devicePixelRatio, 1.75);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.1, 400);
  scene.background = picture(4, 256, (g) => { const s = g.createLinearGradient(0, 0, 0, 256); s.addColorStop(0, '#4aa8ff'); s.addColorStop(0.6, '#a9dcff'); s.addColorStop(1, '#ffd9ec'); g.fillStyle = s; g.fillRect(0, 0, 4, 256); });
  scene.fog = new THREE.Fog('#bfe3ff', 70, 230);
  scene.add(new THREE.HemisphereLight('#ffffff', '#d9b8ff', 2.1));
  const sun = new THREE.DirectionalLight('#fff3dc', 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 90 });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  const beans = new Map(), shots = new Map(), puffs = [];
  let world = null, course = null, moving = [], tileMesh = null, boxMeshes = [], shake = 0;
  const matrix = new THREE.Matrix4(), puffGeo = new THREE.SphereGeometry(1, 10, 8), puffLife = 0.5;

  function clearWorld() {
    if (world) {
      scene.remove(world);
      world.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); if (o.isInstancedMesh) o.dispose(); });
    }
    for (const m of shots.values()) scene.remove(m.mesh);
    shots.clear();
    moving = []; tileMesh = null; boxMeshes = [];
  }
  function setCourse(c, seed) {
    clearWorld();
    course = c;
    world = new THREE.Group();
    scene.add(world);
    const colors = PALETTE.slice(seed % PALETTE.length).concat(PALETTE.slice(0, seed % PALETTE.length));
    c.solids.forEach((s, i) => {
      const color = s.look === 'pad' || s.look === 'start' ? '#fff3fa' : s.look === 'wall' ? '#ffffff' : s.look === 'mover' ? '#ffd76a' : colors[i % colors.length];
      const m = box(s.w, s.h, s.d, paint(color, { map: s.look === 'wall' ? stripes : checker }), s.look === 'wall' ? 2 : 4);
      m.position.set(s.x, s.y, s.z);
      world.add(m);
      if (s.move) moving.push((t) => { m.position.x = solidX(s, t); });
    });
    for (const q of c.cyls) world.add(mesh(new THREE.CylinderGeometry(q.r, q.r, q.h, 48), paint(q.look === 'hub' ? '#ff8fb8' : '#c7a2ff'), q.x, q.y - q.h / 2, q.z));
    const bar = (len, r) => { const m = mesh(new THREE.CylinderGeometry(r, r, len * 2, 14), paint('#fff', { map: stripes })); m.rotation.x = Math.PI / 2; const g = new THREE.Group(); g.add(m); world.add(g); return g; };
    for (const s of c.spinners) {
      const g = bar(s.len, s.r);
      g.position.set(s.x, s.y, s.z);
      world.add(mesh(new THREE.CylinderGeometry(0.45, 0.55, 1.1, 16), paint('#7d5cff'), s.x, s.y, s.z));
      moving.push((t) => { g.rotation.y = spinnerAngle(s, t); });
    }
    if (c.beam) { const g = bar(c.beam.len, c.beam.r); moving.push((t) => { const m = beamAt(c.beam, t); g.rotation.y = m.angle; g.position.y = m.y; }); }
    for (const h of c.hammers) {
      const wood = paint('#7d5cff');
      for (const x of [-7.6, 7.6]) world.add(mesh(new THREE.CylinderGeometry(0.22, 0.22, 11, 10), wood, h.x + x, h.y - 5.3, h.z));
      const top = mesh(new THREE.CylinderGeometry(0.22, 0.22, 15.6, 10), wood, h.x, h.y, h.z); top.rotation.z = Math.PI / 2; world.add(top);
      const arm = new THREE.Group();
      arm.position.set(h.x, h.y, h.z);
      arm.add(mesh(new THREE.CylinderGeometry(0.12, 0.12, h.len, 8), paint('#ffffff'), 0, -h.len / 2, 0), mesh(new THREE.SphereGeometry(h.r, 22, 16), paint('#ff5a7a'), 0, -h.len, 0));
      world.add(arm);
      moving.push((t) => { arm.rotation.z = hammerAt(h, t).a; });
    }
    if (c.finish != null) {
      const y = c.checkpoints.at(-1).y, posts = paint('#ffd02e');
      for (const x of [-7, 7]) world.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 6, 12), posts, x, y + 3, c.finish));
      const banner = box(14, 1.5, 0.3, paint('#fff', { map: flag }), 1.5); banner.position.set(0, y + 5.6, c.finish);
      const line = box(14, 0.04, 1.5, paint('#fff', { map: flag }), 1.5); line.position.set(0, y + 0.02, c.finish);
      world.add(banner, line);
    }
    if (c.crown) { const g = crownMesh(); g.position.set(c.crown.x, c.crown.y, c.crown.z); g.scale.setScalar(1.3); world.add(g); moving.push((t) => { g.rotation.y = t * 1.5; g.position.y = c.crown.y + Math.sin(t * 2) * 0.12; }); }
    if (c.tiles) {
      tileMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(TILE - 0.1, 0.5, TILE - 0.1), paint('#fff'), c.tiles.length);
      tileMesh.castShadow = tileMesh.receiveShadow = true; tileMesh.frustumCulled = false;
      c.tiles.forEach((q, i) => tileMesh.setColorAt(i, new THREE.Color(colors[q.floor]).multiplyScalar((Math.round(q.x / TILE) + Math.round(q.z / TILE)) % 2 ? 0.9 : 1)));
      world.add(tileMesh);
    }
    boxMeshes = c.boxes.map((b) => { const m = mesh(new THREE.BoxGeometry(0.95, 0.95, 0.95), paint('#fff', { map: question, emissive: '#553300' }), b.x, b.y, b.z); world.add(m); return m; });
    // clouds around and below
    const clouds = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }), 160);
    const rnd = Shared.random(seed + 1), length = c.length || 30, low = c.tiles ? c.killY - 4 : -14;
    for (let i = 0; i < 160; i += 4) {
      const under = i % 8 === 0, x = under ? (rnd() - 0.5) * 120 : (rnd() < 0.5 ? -1 : 1) * (35 + rnd() * 50), y = under ? low - rnd() * 6 : rnd() * 40, z = rnd() * (length + 100) - 50;
      for (let k = 0; k < 4; k++) { const s = 2.5 + rnd() * 3; clouds.setMatrixAt(i + k, matrix.makeScale(s * 1.4, s * 0.7, s).setPosition(x + k * 3.4 - 5, y + rnd() * 1.5, z + rnd() * 3)); }
    }
    clouds.frustumCulled = false;
    world.add(clouds);
  }

  // ---------- Players, shots, puffs ----------
  function setPlayers(list) { // [{id, name, color, mine}]
    for (const [id, b] of beans) if (!list.some((p) => p.id === id && p.color === b.color && p.name === b.name)) { scene.remove(b.root); b.free(); beans.delete(id); }
    for (const p of list) if (!beans.has(p.id)) { const b = Object.assign(createBean(p.name, p.color, p.mine), { color: p.color, name: p.name }); b.root.visible = false; scene.add(b.root); beans.set(p.id, b); }
  }
  function addShot(s) {
    const [color, size] = SHOT_LOOK[s.kind], m = mesh(new THREE.SphereGeometry(size, 12, 10), paint(color, { emissive: color, emissiveIntensity: 0.35 }), s.x, s.y, s.z);
    scene.add(m);
    shots.set(s.id, { ...s, mesh: m, gravity: Shared.S.weapons[s.kind].gravity, left: Shared.S.weapons[s.kind].life + 0.5 });
  }
  function boom(e) {
    const s = shots.get(e.id);
    if (s) { scene.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose(); shots.delete(e.id); }
    const blocked = e.hits.some((h) => h[1] === 'blocked');
    puff(e.x, e.y, e.z, blocked ? '#48d9ff' : SHOT_LOOK[e.kind][0], e.kind === 'bomb' ? Shared.S.weapons.bomb.blast : 1.1);
  }
  function puff(x, y, z, color, size) {
    const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    m.position.set(x, y, z);
    scene.add(m);
    puffs.push({ m, size, age: 0 });
  }

  // view: {t, now, look: {x, y, z}, yaw, pitch, beans: Map(id → pose), tiles: Map(i → fall time), boxes: [time each is back]}
  function draw(view, dt) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const size = renderer.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h || renderer.getPixelRatio() !== ratio) { renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 74 : 62; camera.updateProjectionMatrix(); }
    if (!course) return renderer.render(scene, camera);
    for (const f of moving) f(view.t);
    for (const [id, b] of beans) { const p = view.beans.get(id); b.root.visible = !!p; if (p) b.update(p, dt); }
    boxMeshes.forEach((m, i) => { m.visible = !(view.boxes[i] > view.now); m.rotation.y = view.now * 1.6; m.position.y = course.boxes[i].y + Math.sin(view.now * 2.5 + i) * 0.12; });
    if (tileMesh) {
      course.tiles.forEach((q, i) => {
        const at = view.tiles.get(i), left = at == null ? 9 : at - view.now;
        const fall = left < 0 ? 12 * left * left : 0, wobble = left < 0.6 && left > 0 && !calm ? Math.sin(view.now * 60 + i) * 0.06 : 0, s = Math.max(0.0001, left < 0 ? 1 + left * 1.6 : left < 1.2 ? 0.93 : 1);
        tileMesh.setMatrixAt(i, matrix.makeScale(s, s, s).setPosition(q.x + wobble, q.y - 0.25 - fall - (left < 0.6 && left > 0 ? 0.08 : 0), q.z));
      });
      tileMesh.instanceMatrix.needsUpdate = true;
    }
    for (const [id, s] of shots) {
      s.vy -= s.gravity * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.left -= dt;
      s.mesh.position.set(s.x, s.y, s.z);
      if (s.left < 0) { scene.remove(s.mesh); shots.delete(id); }
    }
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i]; p.age += dt;
      const k = p.age / puffLife;
      if (k >= 1) { scene.remove(p.m); p.m.material.dispose(); puffs.splice(i, 1); continue; }
      p.m.scale.setScalar(p.size * Math.sqrt(k) + 0.05); p.m.material.opacity = 0.7 * (1 - k);
    }
    const L = view.look, cp = Math.cos(view.pitch), dist = view.distance || 7.5;
    camera.position.set(L.x - Math.sin(view.yaw) * cp * dist, L.y + 1.7 - Math.sin(view.pitch) * dist, L.z - Math.cos(view.yaw) * cp * dist);
    if (shake > 0 && !calm) { shake = Math.max(0, shake - dt * 2); camera.position.x += (Math.random() - 0.5) * shake * 0.5; camera.position.y += (Math.random() - 0.5) * shake * 0.5; }
    camera.lookAt(L.x, L.y + 1.7, L.z);
    sun.position.set(L.x - 14, L.y + 34, L.z - 10); sun.target.position.set(L.x, L.y, L.z + 6);
    renderer.render(scene, camera);
  }
  const project = (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(camera); return v.z < 1 ? { x: (v.x + 1) / 2 * canvas.clientWidth, y: (1 - v.y) / 2 * canvas.clientHeight } : null; };
  // For slow devices: sharpness first, then shadows.
  function lighten() { if (ratio > 1) ratio = 1; else if (sun.castShadow) sun.castShadow = false; else ratio = 0.7; }
  return { setCourse, setPlayers, addShot, boom, puff, draw, project, lighten, shake: (v) => { shake = v; } };
}
