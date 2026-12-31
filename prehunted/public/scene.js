// Draws the valley. It knows nothing about the network: ui.js tells it where everything is.
import * as THREE from '/tumble/three/three.module.js';
import { createCreature, createMammoth, shared, wildSkin } from './creatures.js';
import { createSurfaces, createSkies, picture, heap, stone, clock, lavaEdge, SUN } from './surfaces.js';
import { createPlants, pushers, wither } from './plants.js';
const { S, WATER, floorAt, random } = Shared;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createScene(canvas, high = true) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
  let ratio = Math.min(devicePixelRatio, high ? 1.75 : 1.25), near = 0, eased = 0;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.1, 500);
  scene.fog = new THREE.Fog('#ffffff', 60, 230);
  const fill = new THREE.HemisphereLight('#ffffff', '#666666', 1), sun = new THREE.DirectionalLight('#ffffff', 3), skies = createSkies(renderer);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(high ? 2048 : 1024);
  const reach = high ? 34 : 24; Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 130 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
  scene.add(fill, sun, sun.target);
  let mood = null;
  function setMood(m) {
    if (mood === m) return;
    mood = m; scene.background = m.background; scene.environment = m.environment; scene.environmentIntensity = m.soft;
    scene.fog.color.set(m.fog); scene.fog.near = m.near; scene.fog.far = m.far; fill.color.set(m.sky); fill.groundColor.set(m.ground); fill.intensity = m.fill; sun.color.set(m.sun); sun.intensity = m.power;
  }
  setMood(skies.day);

  const mats = createSurfaces(high), plants = createPlants(high);
  const plain = wildSkin(), geo = Object.fromEntries(Object.entries(shared).map(([k, f]) => [k, f()]));
  const warnMat = new THREE.MeshBasicMaterial({ color: '#ff3b1c', transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const sprite = (map, color, o = {}) => new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false, ...o }));

  let world = null, group = null, bushMesh = [], lava = null, warn = null, lavaKey = '', smoke = [], embers = null, shake = 0, volcanoTop = null;
  const warmed = []; // kept, so that their shaders stay ready
  const beasts = new Map(), shots = new Map(), items = new Map(), prey = new Map(), crocs = new Map(), meteors = new Map(), fires = [], puffs = [], matrix = new THREE.Matrix4(), hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const herd = new Map(), falling = [], bits = [], spans = new Map(); // spans: where each stone or trunk sits in its merged shape
  // Signs that show through everything: the Alpha's crown, and a mark on whoever you want revenge on.
  const badge = (draw) => { const m = sprite(picture(128, 128, draw, true), '#ffffff', { depthTest: false, fog: false, toneMapped: false }); m.visible = false; m.renderOrder = 9; scene.add(m); return m; };
  const crown = badge((g) => {
    const glow = g.createRadialGradient(64, 64, 8, 64, 64, 62); glow.addColorStop(0, '#ffd84aaa'); glow.addColorStop(1, '#ffb52e00'); g.fillStyle = glow; g.fillRect(0, 0, 128, 128);
    g.beginPath(); for (const [x, y] of [[26, 92], [20, 42], [44, 62], [64, 28], [84, 62], [108, 42], [102, 92]]) g.lineTo(x, y); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = '#5a3200'; g.stroke(); g.fillStyle = '#ffc928'; g.fill(); g.fillStyle = '#fff0a8'; for (const [x, y] of [[20, 40], [64, 27], [108, 40]]) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); } g.fillStyle = '#e23b4e'; for (const x of [44, 64, 84]) { g.beginPath(); g.arc(x, 80, 5, 0, 7); g.fill(); }
  }), grudge = badge((g) => {
    g.lineCap = 'round'; for (const [w, c] of [[20, '#2d0a0a'], [11, '#ff2a38']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.arc(64, 64, 36, 0, 7); g.stroke(); g.beginPath(); for (const [a, b, d, e] of [[64, 12, 64, 40], [64, 88, 64, 116], [12, 64, 40, 64], [88, 64, 116, 64]]) { g.moveTo(a, b); g.lineTo(d, e); } g.stroke(); } g.fillStyle = '#ff2a38'; g.beginPath(); g.arc(64, 64, 8, 0, 7); g.fill();
  });
  function place(m, p, lift, size) { m.visible = !!p; if (!p) return; const k = Math.max(1, camera.position.distanceTo(p) / 16) * size; m.scale.set(k, k, 1); m.position.set(p.x, p.y + lift + k * 0.45, p.z); }
  const aimRing = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 56), new THREE.MeshBasicMaterial({ color: '#ff3b1c', transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); aimRing.add(new THREE.Mesh(new THREE.CircleGeometry(0.08, 20), aimRing.material)); aimRing.rotation.x = -Math.PI / 2; aimRing.visible = false; aimRing.renderOrder = 8; scene.add(aimRing);
  const pads = new THREE.CircleGeometry(1, 24), rings = [];
  const drop = (map) => { for (const o of map.values()) scene.remove(o.mesh || o); map.clear(); };

  // A flat ring that lies on the ground, whatever its shape.
  function ring(mat, steps, inner, outer, lift) {
    const around = 96, pos = new Float32Array((around + 1) * (steps + 1) * 3), uv = new Float32Array((around + 1) * (steps + 1) * 2), index = [];
    for (let i = 0; i < around; i++) for (let k = 0; k < steps; k++) { const a = i * (steps + 1) + k, b = a + steps + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(index);
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; group.add(m);
    m.lay = (r0, r1) => {
      for (let i = 0, n = 0; i <= around; i++) { const a = i / around * Math.PI * 2, wavy = Math.sin(a * 9) * 0.35 + Math.sin(a * 23) * 0.2;
        for (let k = 0; k <= steps; k++, n++) { const r = r0 + (r1 - r0) * k / steps + (k ? 0 : wavy), x = Math.sin(a) * r, z = Math.cos(a) * r; pos[n * 3] = x; pos[n * 3 + 1] = Math.max(world.height(x, z), WATER) + lift + Math.max(0, r - world.R) * 0.35; pos[n * 3 + 2] = z; uv[n * 2] = x / 13; uv[n * 2 + 1] = (z + Math.max(0, r - world.R) * 1.4) / 13; } }
      g.attributes.position.needsUpdate = g.attributes.uv.needsUpdate = true;
    };
    m.lay(inner, outer);
    return m;
  }
  const wall = (r) => { const d = r - world.R - 0.2; return d < 0 ? 0 : Math.min(18, d * 3.6); }; // the cliffs round the valley

  function setWorld(w) {
    if (group) { scene.remove(group); group.traverse((o) => { if (o.geometry && !plants.keeps(o.geometry) && o.geometry !== pads) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); }
    for (const b of beasts.values()) { scene.remove(b.root); b.free(); } beasts.clear();
    [shots, items, prey, crocs, meteors, herd].forEach(drop); for (const f of [...falling, ...bits]) scene.remove(f.m); falling.length = bits.length = 0; spans.clear(); for (const f of fires) scene.remove(f.mesh); fires.length = 0;
    world = w; lavaKey = ''; group = new THREE.Group(); scene.add(group); setMood(skies.day); w.wall = wall; wither.value = 0; eased = 0;
    const rnd = random(w.seed + 1);
    // the ground, out to the foot of the cliffs
    const c = new THREE.Color();
    const sheet = (rings, around, r0, r1, at) => {
      const pos = [], col = [], uv = [], sandy = [], index = [];
      for (let i = 0; i <= rings; i++) for (let k = 0; k <= around; k++) {
        const a = k / around * Math.PI * 2, r = r0 + (r1 - r0) * i / rings, q = at(a % (Math.PI * 2), r, i);
        pos.push(q.x, q.y, q.z); uv.push(q.u, q.v); sandy.push(q.sandy || 0); c.set(q.color || '#ffffff'); col.push(c.r, c.g, c.b);
        if (i < rings && k < around) { const p = i * (around + 1) + k, n = p + around + 1; index.push(p, n, p + 1, p + 1, n, n + 1); }
      }
      const g = new THREE.BufferGeometry(); for (const [k, v, n] of [['position', pos, 3], ['color', col, 3], ['uv', uv, 2], ['sandy', sandy, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); g.setIndex(index); g.computeVertexNormals();
      return g;
    };
    const land = new THREE.Mesh(sheet(90, 140, 0, w.R + 2.5, (a, r) => {
      const x = Math.sin(a) * r, z = Math.cos(a) * r, h = w.height(x, z), under = w.solids.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 0.7);
      return { x, y: h, z, u: x / 4.6, v: z / 4.6, sandy: Math.max(0, Math.min(1.2, (0.75 - h) / 1.05)), color: under ? '#a89a88' : '#ffffff' };
    }), mats.ground); land.receiveShadow = true; group.add(land);
    // cliffs: layers of rock with ledges and gullies
    const p = [rnd() * 6, rnd() * 6, rnd() * 6], around = high ? 340 : 180, top = new THREE.Color('#8f9a5c');
    const cliffs = new THREE.Mesh(sheet(26, around, 0, 1, (a, t, i) => {
      const gully = Math.sin(a * 13 + p[0]) * 0.8 + Math.sin(a * 29 + p[1]) * 0.55 + Math.sin(a * 61 + p[2]) * 0.3, high1 = 15 + Math.sin(a * 5 + p[1]) * 3.2 + Math.sin(a * 17 + p[0]) * 1.3;
      const up = Math.min(1, t * 1.3), ledge = Math.floor(up * 5 + Math.sin(a * 7) * 0.4) * 0.5, r = w.R + 0.35 + up * 3.4 + ledge * 0.55 + gully * 0.75 * Math.sin(Math.min(1, up * 1.6) * 1.57) + Math.max(0, t - 0.77) * 46, x = Math.sin(a) * r, z = Math.cos(a) * r, y = w.height(Math.sin(a) * w.R, Math.cos(a) * w.R) - 0.6 + up * high1 + Math.max(0, t - 0.77) * 6;
      const shade = 0.62 + 0.38 * Math.min(1, up * 2.5) + gully * 0.09;
      return { x, y, z, u: a * w.R / 9, v: t > 0.77 ? r / 9 : y / 9, color: t > 0.8 ? top : c.clone().setRGB(shade * 1.02, shade * 0.97, shade * 0.9) };
    }), mats.cliff); cliffs.receiveShadow = true; cliffs.castShadow = false; group.add(cliffs);
    // water, clear at the edge and dark in the middle
    for (const l of w.lakes) {
      const far = l.shore + 3.5, pos = [], depth = [], index = [], n = 48, m = 14;
      for (let i = 0; i <= m; i++) for (let k = 0; k <= n; k++) { const a = k / n * 6.28319, r = far * i / m, x = l.x + Math.sin(a) * r, z = l.z + Math.cos(a) * r; pos.push(x, WATER, z); depth.push(WATER - w.height(x, z)); if (i < m && k < n) { const q = i * (n + 1) + k, o = q + n + 1; index.push(q, o, q + 1, q + 1, o, o + 1); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(index);
      const pool = new THREE.Mesh(g, mats.water); pool.receiveShadow = true; pool.renderOrder = 1; group.add(pool);
    }
    // stones, pillars and trunks, each kind in one mesh
    const rocks = heap(), pillars = heap(), trunks = heap();
    let tree = 0;
    for (const s of w.solids) {
      const into = s.look === 'tree' ? trunks : s.look === 'pillar' ? pillars : rocks; spans.set(s.id, { heap: into, from: into.size() });
      if (s.look === 'tree') {
        s.lean = { x: (rnd() - 0.5) * 0.7, z: (rnd() - 0.5) * 0.7 }; const palmy = tree++ % 5 < 2, foot = s.top - s.h - 0.4, high1 = s.h + (palmy ? 0.6 : 0.9), kink = rnd() * 6;
        trunks.tube(Array.from({ length: 9 }, (_, i) => { const t = i / 8; return { x: s.x + s.lean.x * t * t, y: foot + high1 * t, z: s.z + s.lean.z * t * t, r: s.r * (palmy ? 0.62 - 0.2 * t + 0.45 * Math.exp(-t * 11) : 0.82 - 0.42 * t + 0.75 * Math.exp(-t * 9)) }; }), 10, 1.5, (a, i) => 1 + (palmy ? (i % 2) * 0.09 : 0.09 * Math.sin(a * 5 + kink) * (1 - i / 9)), (i) => (i === 0 ? '#7a7265' : palmy ? '#fff0d0' : '#f4e9d4'));
      } else if (s.look === 'rock') stone(rocks, s, rnd, { round: 0.13, tint: '#d8d2c6', around: 14 });
      else if (s.look === 'stack') stone(rocks, s, rnd, { round: 0.07, tint: '#f0e6d2', moss: '#8fa05a' });
      else stone(pillars, s, rnd, { wide: 5, round: 0.07, tint: '#fff4e4', around: 20 });
      spans.get(s.id).to = into.size();
    }
    for (const [h, m] of [[rocks, mats.rock], [pillars, mats.cliff], [trunks, mats.bark]]) if (h.any()) { const o = new THREE.Mesh(h.geometry(), m); o.castShadow = o.receiveShadow = true; group.add(o); for (const p of spans.values()) if (p.heap === h) { p.mesh = o; p.heap = null; } }
    w.cliffTop = (a, r) => w.height(Math.sin(a) * w.R, Math.cos(a) * w.R) - 0.6 + 15 + Math.sin(a * 5 + p[1]) * 3.2 + Math.sin(a * 17 + p[0]) * 1.3 + Math.max(0, r - w.R - 7) * 0.13;
    bushMesh = plants.grow(group, w);
    // the volcano stands on the rim
    const vx = Math.sin(w.volcano) * (w.R + 46), vz = Math.cos(w.volcano) * (w.R + 46), hill = heap(), rills = heap(), q = rnd() * 6;
    const slope = (t) => 9 + 38 * (1 - t) ** 1.7, rough = (a, i) => 1 + (0.09 * Math.sin(a * 5 + q) + 0.06 * Math.sin(a * 11 + i * 0.5) + 0.035 * Math.sin(a * 23 - i)) * Math.min(1, (14 - i) / 4);
    hill.tube(Array.from({ length: 15 }, (_, i) => ({ x: 0, y: i / 14 * 54, z: 0, r: slope(i / 14) })), 44, 14, rough, (i, a) => c.clone().setRGB(0.42, 0.36, 0.34).multiplyScalar(0.75 + 0.35 * Math.sin(a * 9 + i) ** 2).lerp(new THREE.Color('#2a1c1a'), i / 14 * 0.6));
    const cone = new THREE.Mesh(hill.geometry(), mats.cliff.clone()); cone.material.fog = false; cone.material.normalScale.setScalar(1.6);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(8.4, 26), mats.lava); glow.rotation.x = -Math.PI / 2; glow.position.y = 53; cone.add(glow);
    for (let n = 0; n < 6; n++) { // streams of lava down the side that faces the valley
      const a0 = w.volcano + Math.PI + (n - 2.5) * 0.42 + rnd() * 0.2, long = 6 + Math.floor(rnd() * 7), pos = [], uv = [], index = [];
      for (let i = 0; i <= long * 3; i++) { const t = 1 - i / 42, ring = t * 14, a = a0 + Math.sin(i * 0.55 + n) * 0.05, wide = (0.075 - i * 0.0011) * (9 / slope(t)) * 1.6; for (const k of [-1, 1]) { const b = a + k * wide, r = slope(t) * rough((b + 12.566) % 6.28319, ring) + 0.55; pos.push(Math.sin(b) * r, t * 54 + 0.25, Math.cos(b) * r); uv.push(k * 0.09 + n, i * 0.12); } if (i) { const v = i * 2; index.push(v - 2, v, v - 1, v - 1, v, v + 1); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); cone.add(new THREE.Mesh(g, mats.lava));
    }
    cone.position.set(vx, -4, vz); group.add(cone); volcanoTop = { x: vx, y: 52, z: vz };
    smoke = Array.from({ length: 22 }, (_, i) => { const m = sprite(mats.soft, '#77706c', { fog: false }); group.add(m); return { m, k: i / 22, side: rnd() - 0.5 }; });
    // embers drift round the camera once it has erupted
    const n = high ? 260 : 90; embers = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, () => rnd() * 40), 3)), new THREE.PointsMaterial({ map: mats.glow, color: '#ff9a3a', size: 0.22, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    embers.frustumCulled = false; embers.visible = false; group.add(embers);
    lava = ring(mats.lava, 12, w.R, w.R + 3, 0.14); lava.visible = false; warn = ring(warnMat, 1, w.R - 1, w.R, 0.2); warn.visible = false;
    // Draw the eruption once while the match loads, so that nothing stutters when it comes.
    const spot = { x: 0, z: 0 }; addMeteor({ id: 'first', ...spot, at: 0 }); addFire({ ...spot, until: 0 }); ringAt(0, 0); puff(0, 0, 0, '#ffffff', 1);
    // the same for creatures, both solid and see-through (as when they have just come back)
    const extras = warmed.length ? [] : ['rex', 'ptero'].flatMap((k) => [true, false].map((safe) => { const b = createCreature(k, ' ', '#888888', true); b.update({ x: 0, y: 1, z: 0, yaw: 0, speed: 0, vy: 0, stage: 0, hp: 1, grounded: true, safe }, 0.01); scene.add(b.root); return b; }));
    lava.visible = warn.visible = embers.visible = true; setMood(skies.red); camera.position.set(0, 30, 30); camera.lookAt(0, 0, 0); renderer.render(scene, camera);
    lava.visible = warn.visible = embers.visible = false; setMood(skies.day); for (const b of extras) { scene.remove(b.root); warmed.push(b); } scene.remove(meteors.get('first').mesh); meteors.delete('first');
  }

  // ---------- Things that come and go ----------
  function setPlayers(list) { // [{id, kind, name, color, mine}] of everyone who is alive
    // someone out of sight keeps their model, ready for when they step out of the grass
    for (const [id, b] of beasts) if (list.some((p) => p.id === id && p.kind !== b.kind) || (++b.idle > 40 && !list.some((p) => p.id === id))) { scene.remove(b.root); b.free(); beasts.delete(id); }
    for (const p of list) if (!beasts.has(p.id)) { const b = createCreature(p.kind, p.name, p.color, p.mine); scene.add(b.root); beasts.set(p.id, b); }
  }
  const model = (k) => { const m = new THREE.Mesh(geo[k], plain); m.castShadow = true; scene.add(m); return m; };
  function addShot(s) { const mesh = model(s.kind + (s.tip || '')); shots.set(s.id, { ...s, mesh, left: S.shots[s.kind].life }); }
  function endShot(e) { const s = shots.get(e.id); if (s) { scene.remove(s.mesh); shots.delete(e.id); if (s.kind === 'rock') { shatter(e.x, e.y + 0.3, e.z, 9, 0.35); puff(e.x, e.y + 0.6, e.z, '#b8a58a', 3, 0.8); puff(e.x, e.y + 0.3, e.z, '#8f8270', 4.2, 0.6); return; } } puff(e.x, e.y, e.z, e.end === 'hit' ? '#ffffff' : '#c9b48a', 0.5); }
  function addItem(i) { if (items.has(i.id)) return; const m = model(i.k), y = floorAt(world, i.x, i.z, -99); m.position.set(i.x, Math.max(y, WATER - 0.2), i.z); m.rotation.y = i.id * 1.7; if (i.k === 'spear') { m.rotation.x = 1.1; m.position.y += 0.7; } items.set(i.id, m); }
  function removeItem(id) { const m = items.get(id); if (m) { scene.remove(m); items.delete(id); } }
  // Pieces that fly about and settle.
  function shatter(x, y, z, n, size, away = null) { for (let i = 0; i < n; i++) { const m = new THREE.Mesh(geo.rock, plain), a = away == null ? Math.random() * 6.28 : away + (Math.random() - 0.5) * 2, v = 2 + Math.random() * 6; m.position.set(x, y + Math.random(), z); m.scale.setScalar(size * (0.5 + Math.random())); m.castShadow = true; scene.add(m); bits.push({ m, vx: Math.sin(a) * v, vy: 3 + Math.random() * 6, vz: Math.cos(a) * v, left: 2 + Math.random() * 1.5, spin: Math.random() * 9 }); } }
  // A tree or stone is bitten through: what is left is a stump or rubble. quiet: it happened before we came.
  function smash(s, quiet, by) {
    const span = spans.get(s.id), base = s.top - s.h, tree = s.look === 'tree', away = by ? Math.atan2(s.x - by.x, s.z - by.z) : 0;
    if (span?.mesh) {
      const p = span.mesh.geometry.attributes.position, n = span.mesh.geometry.attributes.normal;
      for (let i = span.from; i < span.to; i++) { const most = base + (tree ? 0.55 : 0.14) + 0.22 * Math.abs(Math.sin(p.getX(i) * 7.3 + p.getZ(i) * 5.1 + (tree ? 0 : i * 1.7))); if (p.getY(i) > most) { if (tree) { p.setX(i, s.x + (p.getX(i) - s.x) * 0.4); p.setZ(i, s.z + (p.getZ(i) - s.z) * 0.4); } p.setY(i, most); n.setXYZ(i, 0, 1, 0); } }
      p.needsUpdate = n.needsUpdate = true;
    }
    const leaves = tree && plants.fell(s.id);
    if (quiet) { leaves?.dispose(); return; }
    if (!tree) { shatter(s.x, base + s.h * 0.5, s.z, 10, 0.45 + s.r * 0.25, away); puff(s.x, base + s.h * 0.4, s.z, '#b8a58a', 1.2 + s.r * 1.3, 0.9); puff(s.x, base + s.h, s.z, '#9a8c78', s.r * 1.5, 1.2); return; }
    // the trunk topples away from the T. rex
    const m = new THREE.Group(), log = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 0.5, s.r * 0.75, s.h, 9), new THREE.MeshStandardMaterial({ color: '#6b523a', roughness: 1 })), turn = new THREE.Group();
    log.position.y = s.h / 2; log.castShadow = true; leaves.position.set(-s.x, -base, -s.z); m.position.set(s.x, base + 0.5, s.z); m.rotation.y = away; turn.rotation.y = -away; turn.add(log, leaves); const tip = new THREE.Group(); tip.add(turn); m.add(tip); scene.add(m);
    falling.push({ m, tip, leaves, log, age: 0 }); puff(s.x, base + 1, s.z, '#c9a878', 1.4, 0.6);
  }
  function fallen(e) { const at = herd.get(e.id); if (at) { herd.delete(e.id); falling.push({ m: at.mesh, tip: at.it.body, side: true, age: 0, lie: at }); } }
  function addMeteor(m) {
    if (meteors.has(m.id)) return;
    const y = Math.max(world.height(m.x, m.z), WATER);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 1), new THREE.MeshStandardMaterial({ color: '#3a2620', emissive: '#ff4a0c', emissiveIntensity: 2.2, roughness: 1, fog: false }));
    const both0 = [[0, 5.5, '#ff8a3a', 0.9], [1.4, 4.2, '#ff7a2a', 0.7], [3, 3.3, '#ff5a1c', 0.5], [5, 2.6, '#c0401c', 0.35], [7.5, 2.2, '#80301c', 0.22]].map(([far, size, color, opacity]) => { const m = sprite(mats.glow, color, { opacity, fog: false, blending: THREE.AdditiveBlending }); m.scale.setScalar(size); m.position.set(-0.41 * far, 0.91 * far, 0); return m; });
    const both = new THREE.Group(); const fall = new THREE.Group(); fall.add(rock, ...both0); both.add(fall); scene.add(both); meteors.set(m.id, { ...m, y, rock, fall, mesh: both });
  }
  function addFire(f) {
    const mesh = new THREE.Group(), y = Math.max(world.height(f.x, f.z), WATER);
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = Math.sqrt(i / 9) * S.meteor.fire * 0.85, m = sprite(mats.flame, i % 2 ? '#ffd9a0' : '#ff9a5a', { blending: THREE.AdditiveBlending }); m.center.set(0.5, 0.08); m.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); mesh.add(m); }
    mesh.position.set(f.x, y, f.z); scene.add(mesh); fires.push({ ...f, mesh });
  }
  function ringAt(x, z) { const m = new THREE.Mesh(pads, new THREE.MeshBasicMaterial({ map: mats.ripple, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, WATER + 0.05, z); m.renderOrder = 2; scene.add(m); rings.push({ m, age: 0 }); }
  function puff(x, y, z, color, size, life = 0.5) { const m = sprite(mats.soft, color); m.position.set(x, y, z); scene.add(m); puffs.push({ m, size, life, age: 0 }); }

  // view: {now, look: {x, y, z}, up, distance, yaw, pitch, beasts: Map(id → pose), prey: [[id, kind, x, z, yaw]], crocs, lava, bushes}
  function draw(view, dt) {
    const w = canvas.clientWidth, h = canvas.clientHeight, size = renderer.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h || renderer.getPixelRatio() !== ratio) { renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 74 : 62; camera.updateProjectionMatrix(); }
    if (!world) return renderer.render(scene, camera);
    const now = view.now;
    for (const [id, b] of beasts) { const p = view.beasts.get(id); b.root.visible = !!p; if (p) b.update(p, dt); }

    const seen = new Set();
    for (const [id, kind, x, z, yaw] of view.prey) {
      seen.add(id);
      let m = prey.get(id); if (!m) { m = model(kind ? 'compy' : 'dodo'); m.position.set(x, 0, z); m.rotation.y = yaw; prey.set(id, m); }
      const k = Math.min(1, dt * 9), dx = (x - m.position.x) * k, dz = (z - m.position.z) * k, speed = Math.hypot(dx, dz) / Math.max(dt, 0.001);
      m.position.x += dx; m.position.z += dz; m.rotation.y += Math.atan2(Math.sin(yaw - m.rotation.y), Math.cos(yaw - m.rotation.y)) * k;
      m.position.y = world.height(m.position.x, m.position.z) + (calm ? 0 : Math.abs(Math.sin(now * 12 + id)) * Math.min(0.16, speed * 0.04));
    }
    for (const [id, m] of prey) if (!seen.has(id)) { puff(m.position.x, m.position.y + 0.5, m.position.z, '#fff6d8', 0.9); scene.remove(m); prey.delete(id); }
    const about = new Set();
    for (const [id, x, y, z, yaw, state] of view.crocs) {
      about.add(id);
      let c = crocs.get(id);
      if (!c) { const mesh = new THREE.Group(), body = new THREE.Mesh(geo.croc, plain), jaw = new THREE.Mesh(geo.jaw, plain); body.castShadow = true; jaw.position.set(0, 0.2, 0.85); mesh.add(body, jaw); mesh.position.set(x, WATER - 1.3, z); mesh.rotation.y = yaw; scene.add(mesh); crocs.set(id, c = { mesh, jaw, open: 0, ripple: 0 }); }
      const k = Math.min(1, dt * 11), q = c.mesh.position; q.x += (x - q.x) * k; q.z += (z - q.z) * k; q.y += (y + 0.1 - q.y) * k;
      c.mesh.rotation.y += Math.atan2(Math.sin(yaw - c.mesh.rotation.y), Math.cos(yaw - c.mesh.rotation.y)) * k; c.mesh.rotation.z = state === 3 && !calm ? Math.sin(now * 9) * 0.5 : 0;
      c.open += ((state === 2 ? 0.85 : state === 3 ? 0.3 + Math.sin(now * 14) * 0.12 : 0) - c.open) * k; c.jaw.rotation.x = -c.open;
      if (state === 3) { c.ripple -= dt; if (c.ripple < 0) { c.ripple = 0.2; ringAt(q.x + (Math.random() - 0.5) * 1.6, q.z + (Math.random() - 0.5) * 1.6); puff(q.x + (Math.random() - 0.5) * 2.2, WATER + 0.1, q.z + (Math.random() - 0.5) * 2.2, '#e6f8ff', 0.3 + Math.random() * 0.4); } }
    }
    for (const [id, c] of crocs) if (!about.has(id) && (c.mesh.position.y -= dt * 2.4) < WATER - 1.4) { scene.remove(c.mesh); crocs.delete(id); } // sinks out of sight

    // mammoths
    const running = new Set(view.herd.map((q) => q[0]));
    for (const [id, x, z, yaw, hp] of view.herd) {
      let c = herd.get(id);
      if (!c) { const it = createMammoth(); scene.add(it.root); it.root.position.set(x, 0, z); herd.set(id, c = { it, mesh: it.root, x, z, dust: 0 }); }
      const speed = Math.min(13, Math.hypot(x - c.x, z - c.z) / Math.max(dt, 0.001)); c.speed = (c.speed ?? 11) + (speed - (c.speed ?? 11)) * Math.min(1, dt * 6); c.x = x; c.z = z;
      c.mesh.position.set(x, Math.max(WATER - 0.8, world.height(x, z)), z); c.mesh.rotation.y = yaw; c.it.update(c.speed, hp / 100, dt);
      if ((c.dust -= dt) < 0) { c.dust = 0.16 + Math.random() * 0.1; puff(x - Math.sin(yaw) * 2, c.mesh.position.y + 0.5, z - Math.cos(yaw) * 2, '#c4ab82', 1 + Math.random() * 0.6, 0.9); }
    }
    for (const [id, c] of herd) if (!running.has(id)) { puff(c.x, c.mesh.position.y + 1.5, c.z, '#c4ab82', 3.5, 1); scene.remove(c.mesh); herd.delete(id); }
    for (let i = falling.length - 1; i >= 0; i--) {
      const f = falling[i]; f.age += dt; const k = Math.min(1, (f.age / (f.side ? 0.7 : 1.1)) ** 2), sink = Math.max(0, f.age - 3.5);
      if (f.side) { f.tip.rotation.z = k * 1.45; f.tip.position.y = k * 0.7 - sink * 1.1; } else { f.tip.rotation.x = k * 1.5; f.tip.position.y = -sink * 1.2; }
      if (sink > 2) { scene.remove(f.m); if (f.leaves) { f.leaves.dispose(); f.log.geometry.dispose(); f.log.material.dispose(); } falling.splice(i, 1); }
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i], q = b.m.position, low = world.height(q.x, q.z) + 0.1; b.vy -= 20 * dt; q.x += b.vx * dt; q.y += b.vy * dt; q.z += b.vz * dt; b.m.rotation.x += b.spin * dt; b.m.rotation.z += b.spin * 0.7 * dt;
      if (q.y < low) { q.y = low; b.vy *= -0.3; b.vx *= 0.5; b.vz *= 0.5; b.spin *= 0.4; }
      if ((b.left -= dt) < 0.4) b.m.scale.multiplyScalar(Math.max(0, 1 - dt * 7)); if (b.left < 0) { scene.remove(b.m); bits.splice(i, 1); }
    }
    aimRing.visible = !!view.drop; if (view.drop) { aimRing.position.set(view.drop.x, view.drop.y + 0.15, view.drop.z); aimRing.scale.set(view.drop.r, view.drop.r, 1); }

    for (const [id, s] of shots) {
      s.vy -= S.shots[s.kind].gravity * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.left -= dt;
      s.mesh.position.set(s.x, s.y, s.z); s.mesh.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz);
      if (s.left < 0) { scene.remove(s.mesh); shots.delete(id); }
    }
    for (const m of items.values()) if (m.geometry === geo.meat) m.rotation.y += dt * 1.2;
    { const changed = []; world.bushes.forEach((b, i) => { const eaten = view.bushes[i] > now || Math.hypot(b.x, b.z) > view.lava.edge; if (!!b.eaten !== eaten) { b.eaten = eaten; changed.push([i, eaten, b]); } });
      // an eaten bush loses its berries; a burnt one goes altogether
      if (changed.length) bushMesh.forEach((m, k) => { for (const [i, eaten, b] of changed) m.setMatrixAt(i, eaten && (k || Math.hypot(b.x, b.z) > view.lava.edge) ? hidden : matrix.makeRotationY(b.x).scale(new THREE.Vector3(1.2, 1.2, 1.2)).setPosition(b.x, b.y, b.z)); m.instanceMatrix.needsUpdate = true; }); }
    // grass bends round whoever is nearest
    const nearby = [...view.beasts.values()].filter((p) => p.y - world.height(p.x, p.z) < 1.5).map((p) => ({ p, d: Math.hypot(p.x - view.look.x, p.z - view.look.z) })).sort((a, b) => a.d - b.d);
    pushers.value.forEach((v, i) => { const q = nearby[i]; if (q) { const big = q.p.kind === 'rex' || q.p.kind === 'trike'; v.set(q.p.x, q.p.z, big ? 3 : 1.35, big ? 1 : 0.85); } else v.set(0, 0, 0, 0); });

    // lava, meteors, fires, smoke
    const L = view.lava; setMood(L.erupting ? skies.red : skies.day); lavaEdge.value = L.erupting ? L.edge : 1e6; clock.value = calm ? 0 : now;
    eased += ((view.last ? 1 : 0) - eased) * Math.min(1, dt); wither.value = eased; plants.follow(view.look.x + Math.sin(view.yaw) * 9, view.look.z + Math.cos(view.yaw) * 9);
    const key = L.erupting ? L.edge.toFixed(1) : ''; if (key !== lavaKey) { lavaKey = key; lava.visible = L.erupting; if (L.erupting) lava.lay(L.edge, world.R + 3); }
    if (embers) { embers.visible = L.erupting && !calm; if (embers.visible) { const a = embers.geometry.attributes.position; for (let i = 0; i < a.count; i++) { const wrap = (v, m, w) => ((v - m) % w + w * 1.5) % w - w / 2 + m; a.setXYZ(i, wrap(a.getX(i) + dt * (1.4 + (i % 5) * 0.3), view.look.x, 40), ((a.getY(i) + dt * (0.9 + (i % 7) * 0.22)) % 16 + 16) % 16, wrap(a.getZ(i) + dt * (0.5 + (i % 3) * 0.4), view.look.z, 40)); } a.needsUpdate = true; embers.position.y = view.look.y - 3; } }
    for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i], k = (r.age += dt) / 1.6; if (k >= 1) { scene.remove(r.m); r.m.material.dispose(); rings.splice(i, 1); } else { r.m.scale.setScalar(0.5 + k * 3.4); r.m.material.opacity = 0.75 * (1 - k); } }
    const soon = L.next < L.edge - 0.5 && (L.moving || L.at - now < S.volcano.warn); if (soon && warn.at !== L.next) { warn.at = L.next; warn.lay(L.next - 0.35, L.next + 0.35); }
    warn.visible = soon; warnMat.opacity = calm ? 0.6 : 0.45 + Math.sin(now * 7) * 0.3;
    for (const [id, m] of meteors) {
      const left = m.at - now;
      if (left <= 0) { scene.remove(m.mesh); m.rock.material.dispose(); m.rock.geometry.dispose(); meteors.delete(id); puff(m.x, m.y + 0.5, m.z, '#ffb52e', S.meteor.blast, 0.7); puff(m.x, m.y + 1.5, m.z, '#5a4038', S.meteor.blast * 0.8, 1.2); addFire({ x: m.x, z: m.z, until: now + S.meteor.fireSeconds }); if (view.landed) view.landed(m); continue; }
      m.fall.position.set(m.x - left * 17, m.y + left * 38, m.z); m.rock.rotation.y += dt * 4;
    }
    for (let i = fires.length - 1; i >= 0; i--) { const f = fires[i], left = f.until - now; if (left <= 0) { scene.remove(f.mesh); fires.splice(i, 1); continue; } f.mesh.children.forEach((m, n) => { m.scale.set(1.5, 2.3 * Math.min(1, left) * (calm ? 1 : 0.8 + Math.sin(now * 11 + n * 2) * 0.25), 1); }); }
    for (const s of smoke) { s.k = (s.k + dt * (L.erupting ? 0.16 : 0.05)) % 1; s.m.position.set(volcanoTop.x + s.side * 14 * (1 + s.k) + s.k * 18, volcanoTop.y + s.k * 55, volcanoTop.z + s.side * 9); s.m.scale.setScalar(16 + s.k * 42); s.m.material.opacity = 0.75 * Math.min(1, s.k * 8) * (1 - s.k); s.m.material.rotation = s.side * 5; s.m.material.color.set(L.erupting && s.k < 0.25 ? '#ff7a2a' : '#77706c'); }
    for (let i = puffs.length - 1; i >= 0; i--) { const p = puffs[i], k = (p.age += dt) / p.life; if (k >= 1) { scene.remove(p.m); p.m.material.dispose(); puffs.splice(i, 1); continue; } p.m.scale.setScalar(p.size * 2.6 * Math.sqrt(k) + 0.05); p.m.material.opacity = 0.9 * (1 - k); }

    const at = view.look, cp = Math.cos(view.pitch), eye = at.y + view.up, want = clearDistance(at, eye, cp, view);
    near = Math.min(want, near + (view.distance - near) * Math.min(1, dt * 5)); const d = near;
    let cx = at.x - Math.sin(view.yaw) * cp * d, cz = at.z - Math.cos(view.yaw) * cp * d; const cr = Math.hypot(cx, cz), limit = world.R + 1.5; if (cr > limit) { cx *= limit / cr; cz *= limit / cr; }
    camera.position.set(cx, Math.max(eye - Math.sin(view.pitch) * d, world.height(cx, cz) + wall(Math.hypot(cx, cz)) + 0.7, WATER + 0.7), cz);
    if (shake > 0) { shake = Math.max(0, shake - dt * 1.8); if (!calm) { camera.position.x += (Math.random() - 0.5) * shake * 0.6; camera.position.y += (Math.random() - 0.5) * shake * 0.6; } }
    camera.lookAt(at.x, eye, at.z);
    camera.updateMatrixWorld(); const above = (id) => beasts.get(id)?.top() || 0, chief = view.beasts.get(view.alpha), foe = view.beasts.get(view.foe); place(crown, chief, above(view.alpha), chief === view.me ? 0.7 : 1.15); place(grudge, foe, above(view.foe) + (foe === chief ? 1.1 * Math.max(1, foe ? camera.position.distanceTo(foe) / 16 : 1) : 0), 0.95);
    sun.position.set(at.x, at.y, at.z).add(SUN).addScaledVector(SUN, 0.35); sun.target.position.set(at.x, at.y, at.z);
    renderer.render(scene, camera);
  }
  // how far back the camera can go before a trunk, rock or pillar would stand between it and the player
  function clearDistance(at, eye, cp, view) {
    const bx = -Math.sin(view.yaw), bz = -Math.cos(view.yaw); let d = view.distance;
    for (const s of world.solids) {
      const x = s.x - at.x, z = s.z - at.z, along = x * bx + z * bz, r = s.r + 0.35, off = Math.abs(x * bz - z * bx);
      if (along < 0 || off > r || Math.hypot(x, z) < r) continue;
      const far = (along - Math.sqrt(r * r - off * off)) / cp;
      if (far < d && eye - Math.sin(view.pitch) * far < s.top) d = Math.max(1.6, far);
    }
    return d;
  }
  const project = (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(camera); return v.z < 1 ? { x: (v.x + 1) / 2 * canvas.clientWidth, y: (1 - v.y) / 2 * canvas.clientHeight } : null; };
  // For slow devices: sharpness first, then shadows.
  let thinned = false;
  function lighten() { if (ratio > 1) ratio = 1; else if (!thinned) { thinned = true; plants.thin(); } else if (sun.castShadow) sun.castShadow = false; else ratio = 0.7; }
  return { setWorld, setPlayers, addShot, endShot, addItem, removeItem, addMeteor, addFire, smash, fallen, puff, draw, project, lighten, act: (id, a) => beasts.get(id)?.act(a), hurt: (id) => beasts.get(id)?.hurt(), shake: (v) => { shake = Math.max(shake, v); }, info: renderer.info };
}
