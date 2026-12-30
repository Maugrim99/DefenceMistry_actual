// Draws the valley. It knows nothing about the network: ui.js tells it where everything is.
import * as THREE from '/tumble/three/three.module.js';
import { createCreature, merged, shared, ball, cone, tube } from './creatures.js';
const { S, WATER, floorAt, random } = Shared;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function picture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h; draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const sky = (...stops) => picture(4, 256, (g) => { const s = g.createLinearGradient(0, 0, 0, 256); stops.forEach((c, i) => s.addColorStop(i / (stops.length - 1), c)); g.fillStyle = s; g.fillRect(0, 0, 4, 256); });
const DAY = { sky: sky('#3f9be8', '#a5dcf5', '#fdf0c8'), fog: '#cfe8dc', light: '#ffffff', ground: '#a7c27c', sun: '#fff1d0' };
const RED = { sky: sky('#3a1626', '#b03a2a', '#ffb35a'), fog: '#c9694a', light: '#ffc4a0', ground: '#8a4a3a', sun: '#ff9a5a' };

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  let ratio = Math.min(devicePixelRatio, 1.75);
  let near = 0;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.1, 500);
  scene.fog = new THREE.Fog(DAY.fog, 60, 230);
  const sky2 = new THREE.HemisphereLight(DAY.light, DAY.ground, 2), sun = new THREE.DirectionalLight(DAY.sun, 2.3);
  sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 110 });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.05;
  scene.add(sky2, sun, sun.target);
  let mood = null;
  function setMood(m) { if (mood === m) return; mood = m; scene.background = m.sky; scene.fog.color.set(m.fog); sky2.color.set(m.light); sky2.groundColor.set(m.ground); sun.color.set(m.sun); }
  setMood(DAY);

  const plain = new THREE.MeshLambertMaterial({ vertexColors: true }), geo = Object.fromEntries(Object.entries(shared).map(([k, f]) => [k, f()]));
  const hot = picture(128, 128, (g) => { g.fillStyle = '#ff5a14'; g.fillRect(0, 0, 128, 128); const r = random(4); for (let i = 0; i < 46; i++) { g.fillStyle = ['#ffb52e', '#ffd95a', '#e03a0c', '#a82408'][i % 4]; g.beginPath(); g.ellipse(r() * 128, r() * 128, 6 + r() * 16, 3 + r() * 7, r() * 3, 0, 7); g.fill(); } });
  hot.wrapS = hot.wrapT = THREE.RepeatWrapping;
  const lavaMat = new THREE.MeshBasicMaterial({ map: hot, fog: false }), warnMat = new THREE.MeshBasicMaterial({ color: '#ff3b1c', transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
  const waterMat = new THREE.MeshLambertMaterial({ color: '#2f9fd6', transparent: true, opacity: 0.78 });
  const markMat = new THREE.MeshBasicMaterial({ color: '#ff2d1a', transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide });

  let world = null, group = null, bushMesh = null, lava = null, warn = null, lavaKey = '', smoke = [], shake = 0, volcanoTop = null;
  const beasts = new Map(), shots = new Map(), items = new Map(), prey = new Map(), crocs = new Map(), meteors = new Map(), fires = [], puffs = [], matrix = new THREE.Matrix4(), hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const puffGeo = new THREE.SphereGeometry(1, 10, 8);
  const drop = (map) => { for (const o of map.values()) scene.remove(o.mesh || o); map.clear(); };

  // A flat ring that lies on the ground, whatever its shape.
  function ring(mat, steps, inner, outer, lift) {
    const around = 96, pos = new Float32Array((around + 1) * (steps + 1) * 3), uv = new Float32Array((around + 1) * (steps + 1) * 2), index = [];
    for (let i = 0; i < around; i++) for (let k = 0; k < steps; k++) { const a = i * (steps + 1) + k, b = a + steps + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(index);
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; group.add(m);
    m.lay = (r0, r1) => {
      for (let i = 0, n = 0; i <= around; i++) { const a = i / around * Math.PI * 2, wavy = Math.sin(a * 9) * 0.35 + Math.sin(a * 23) * 0.2;
        for (let k = 0; k <= steps; k++, n++) { const r = r0 + (r1 - r0) * k / steps + (k ? 0 : wavy), x = Math.sin(a) * r, z = Math.cos(a) * r; pos[n * 3] = x; pos[n * 3 + 1] = Math.max(world.height(x, z), WATER) + lift + wall(r); pos[n * 3 + 2] = z; uv[n * 2] = x / 9; uv[n * 2 + 1] = z / 9; } }
      g.attributes.position.needsUpdate = g.attributes.uv.needsUpdate = true;
    };
    m.lay(inner, outer);
    return m;
  }
  const wall = (r) => { const d = r - world.R; return d < 0 ? 0 : Math.min(16, d * 2.4 + d * d * 0.12); }; // the cliffs round the valley

  function setWorld(w) {
    if (group) { scene.remove(group); group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); }
    for (const b of beasts.values()) { scene.remove(b.root); b.free(); } beasts.clear();
    [shots, items, prey, crocs, meteors].forEach(drop); for (const f of fires) scene.remove(f.mesh); fires.length = 0;
    world = w; lavaKey = ''; group = new THREE.Group(); scene.add(group); setMood(DAY);
    const rnd = random(w.seed + 1);
    // ground
    const rings = 70, around = 120, far = w.R + 14, pos = [], col = [], index = [], c = new THREE.Color(), grass = new THREE.Color('#7fb550'), dark = new THREE.Color('#5f9a45'), sand = new THREE.Color('#e3cf94'), rock = new THREE.Color('#a07a58');
    for (let i = 0; i <= rings; i++) for (let k = 0; k <= around; k++) {
      const r = far * i / rings, a = k / around * Math.PI * 2, x = Math.sin(a) * r, z = Math.cos(a) * r, h = w.height(x, z), y = h + wall(r) + (r > w.R + 1 ? Math.sin(a * 17) * 1.2 + Math.sin(a * 41 + i) * 0.6 : 0);
      pos.push(x, y, z);
      c.copy(grass).lerp(dark, (Math.sin(x * 0.35) * Math.cos(z * 0.31) + 1) / 2).lerp(sand, Math.max(0, Math.min(1, (0.55 - h) / 0.6)));
      if (r > w.R) c.lerp(rock, Math.min(1, (r - w.R) / 1.5)).multiplyScalar(0.85 + 0.15 * Math.sin(y * 2.2));
      col.push(c.r, c.g, c.b);
      if (i < rings && k < around) { const q = i * (around + 1) + k, n = q + around + 1; index.push(q, n, q + 1, q + 1, n, n + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals();
    const land = new THREE.Mesh(g, plain); land.receiveShadow = true; group.add(land);
    for (const l of w.lakes) { const m = new THREE.Mesh(new THREE.CircleGeometry(l.shore + 2.5, 40), waterMat); m.rotation.x = -Math.PI / 2; m.position.set(l.x, WATER, l.z); m.receiveShadow = true; group.add(m); }
    // trees, rocks, pillars, bushes: one draw for each kind
    const many = (list, shape, place) => { if (!list.length) return null; const m = new THREE.InstancedMesh(shape, plain, list.length); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; list.forEach((s, i) => m.setMatrixAt(i, place(s))); group.add(m); return m; };
    const put = (x, y, z, turn, sx, sy, sz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, 0)), new THREE.Vector3(sx, sy, sz));
    const of = (look) => w.solids.filter((s) => s.look === look), trees = of('tree');
    const palm = merged([[tube(0.6, 1, 1, 8), '#8a6238', 0, 0.5, 0], ...[0.2, 0.4, 0.6, 0.8].map((y) => [tube(1.02 - y * 0.4, 1.05 - y * 0.4, 0.03, 8), '#6d4a28', 0, y, 0])]);
    const crown = merged([...Array.from({ length: 8 }, (_, i) => { const a = i / 8 * 6.28; return [ball(1, 7), i % 2 ? '#3f9a4a' : '#56b04f', Math.sin(a) * 1.15, -0.12, Math.cos(a) * 1.15, { ry: a, rx: 0.3, sx: 0.36, sy: 0.1, sz: 1.25 }]; }), [ball(0.4, 8), '#56b04f', 0, 0.05, 0]]);
    many(trees, palm, (s) => put(s.x, s.top - s.h - 0.3, s.z, s.turn, s.r, s.h + 0.3, s.r));
    many(trees, crown, (s) => put(s.x, s.top, s.z, s.turn, 1.15 + s.h * 0.08, 1.15, 1.15 + s.h * 0.08));
    many(of('rock'), merged([[new THREE.DodecahedronGeometry(1, 1), '#97938c', 0, 0, 0]]), (s) => put(s.x, s.top - s.h * 0.62, s.z, s.turn, s.r * 1.1, s.h * 0.68, s.r * 1.1));
    many(of('pillar'), merged([[tube(0.95, 1.08, 1, 10), '#b98a62', 0, 0.5, 0], [tube(1, 1, 0.1, 10), '#8fbf5a', 0, 0.96, 0], ...[0.25, 0.5, 0.75].map((y) => [tube(1.05 - y * 0.06, 1.05 - y * 0.06, 0.05, 10), '#9c7150', 0, y, 0])]), (s) => put(s.x, s.top - s.h - 0.4, s.z, s.turn, s.r, s.h + 0.4, s.r));
    bushMesh = many(w.bushes, merged([[ball(0.6, 9), '#4fa24a', 0, 0.42, 0], [ball(0.45, 8), '#63b757', 0.45, 0.32, 0.15], [ball(0.42, 8), '#3f8f41', -0.4, 0.3, -0.1], ...[[0.2, 0.9, 0.3], [-0.3, 0.75, 0.3], [0.6, 0.6, 0.4], [0, 0.6, 0.6]].map(([x, y, z]) => [ball(0.09, 6), '#ff4d6d', x, y, z])]), (b) => put(b.x, b.y, b.z, b.x, 1.15, 1.15, 1.15));
    // the volcano stands on the rim
    const vx = Math.sin(w.volcano) * (w.R + 40), vz = Math.cos(w.volcano) * (w.R + 40);
    const cone1 = new THREE.Mesh(merged([[tube(9, 42, 52, 22), '#6d4c41', 0, 26, 0], [tube(9.3, 14, 9, 22), '#4e342e', 0, 48, 0], ...[0.4, 2, 3.4, 5].map((a) => [tube(0.8, 1.7, 46, 5), '#ff6a1c', Math.sin(a) * 24, 27, Math.cos(a) * 24, { rx: 0.57 * Math.cos(a) * -1, rz: 0.57 * Math.sin(a) }])]), new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }));
    const glow = new THREE.Mesh(new THREE.CircleGeometry(9, 22), lavaMat); glow.rotation.x = -Math.PI / 2; glow.position.y = 52.2; cone1.add(glow);
    cone1.position.set(vx, -4, vz); group.add(cone1); volcanoTop = { x: vx, y: 50, z: vz };
    smoke = Array.from({ length: 14 }, (_, i) => { const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color: '#77706c', transparent: true, fog: false, depthWrite: false })); group.add(m); return { m, k: i / 14, side: rnd() - 0.5 }; });
    lava = ring(lavaMat, 12, w.R, w.R + 9, 0.14); lava.visible = false; warn = ring(warnMat, 1, w.R - 1, w.R, 0.2); warn.visible = false;
  }

  // ---------- Things that come and go ----------
  function setPlayers(list) { // [{id, kind, name, color, mine}] of everyone who is alive
    for (const [id, b] of beasts) if (!list.some((p) => p.id === id && p.kind === b.kind)) { scene.remove(b.root); b.free(); beasts.delete(id); }
    for (const p of list) if (!beasts.has(p.id)) { const b = createCreature(p.kind, p.name, p.color, p.mine); scene.add(b.root); beasts.set(p.id, b); }
  }
  const model = (k) => { const m = new THREE.Mesh(geo[k], plain); m.castShadow = true; scene.add(m); return m; };
  function addShot(s) { const mesh = model(s.kind); shots.set(s.id, { ...s, mesh, left: S.shots[s.kind].life }); }
  function endShot(e) { const s = shots.get(e.id); if (s) { scene.remove(s.mesh); shots.delete(e.id); } puff(e.x, e.y, e.z, e.end === 'hit' ? '#ffffff' : '#c9b48a', 0.5); }
  function addItem(i) { if (items.has(i.id)) return; const m = model(i.k), y = floorAt(world, i.x, i.z, -99); m.position.set(i.x, Math.max(y, WATER - 0.2), i.z); m.rotation.y = i.id * 1.7; if (i.k === 'spear') { m.rotation.x = 1.1; m.position.y += 0.7; } items.set(i.id, m); }
  function removeItem(id) { const m = items.get(id); if (m) { scene.remove(m); items.delete(id); } }
  function addMeteor(m) {
    if (meteors.has(m.id)) return;
    const mark = new THREE.Mesh(new THREE.CircleGeometry(S.meteor.blast, 32), markMat), y = Math.max(world.height(m.x, m.z), WATER); mark.rotation.x = -Math.PI / 2; mark.position.set(m.x, y + 0.45, m.z);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 1), new THREE.MeshBasicMaterial({ color: '#ff7a1c', fog: false })), tail = new THREE.Mesh(cone(1.1, 7, 10), new THREE.MeshBasicMaterial({ color: '#ffc04a', transparent: true, opacity: 0.6, fog: false }));
    tail.position.set(-1.6, 3.6, 0); tail.rotation.z = 0.42; rock.add(tail);
    const both = new THREE.Group(); both.add(mark, rock); scene.add(both); meteors.set(m.id, { ...m, y, mark, rock, mesh: both });
  }
  function addFire(f) {
    const mesh = new THREE.Group(), y = Math.max(world.height(f.x, f.z), WATER);
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = Math.sqrt(i / 9) * S.meteor.fire, m = new THREE.Mesh(cone(0.45, 1.5, 6), new THREE.MeshBasicMaterial({ color: i % 2 ? '#ffb52e' : '#ff5a14', transparent: true, opacity: 0.85 })); m.position.set(Math.sin(a) * r, 0.6, Math.cos(a) * r); mesh.add(m); }
    mesh.position.set(f.x, y, f.z); scene.add(mesh); fires.push({ ...f, mesh });
  }
  function puff(x, y, z, color, size, life = 0.5) { const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false })); m.position.set(x, y, z); scene.add(m); puffs.push({ m, size, life, age: 0 }); }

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
      if (!c) { const mesh = new THREE.Group(), body = new THREE.Mesh(geo.croc, plain), jaw = new THREE.Mesh(geo.jaw, plain); body.castShadow = true; jaw.position.set(0, 0.2, 0.85); mesh.add(body, jaw); mesh.position.set(x, y, z); scene.add(mesh); crocs.set(id, c = { mesh, jaw, open: 0, ripple: 0 }); }
      const k = Math.min(1, dt * 11), q = c.mesh.position; q.x += (x - q.x) * k; q.z += (z - q.z) * k; q.y += ((state < 2 ? WATER - 0.62 : y + 0.1) - q.y) * k; // only its eyes show while it lurks
      c.mesh.rotation.y += Math.atan2(Math.sin(yaw - c.mesh.rotation.y), Math.cos(yaw - c.mesh.rotation.y)) * k; c.mesh.rotation.z = state === 3 && !calm ? Math.sin(now * 9) * 0.5 : 0;
      c.open += ((state === 2 ? 0.85 : state === 3 ? 0.3 + Math.sin(now * 14) * 0.12 : 0) - c.open) * k; c.jaw.rotation.x = -c.open;
      if (state === 1 || state === 3) { c.ripple -= dt; if (c.ripple < 0) { c.ripple = 0.14; puff(q.x + (Math.random() - 0.5) * 2.2, WATER, q.z + (Math.random() - 0.5) * 2.2, '#e6f8ff', 0.5 + Math.random() * 0.5); } }
    }
    for (const [id, c] of crocs) if (!about.has(id)) { scene.remove(c.mesh); crocs.delete(id); }

    for (const [id, s] of shots) {
      s.vy -= S.shots[s.kind].gravity * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.left -= dt;
      s.mesh.position.set(s.x, s.y, s.z); s.mesh.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz);
      if (s.left < 0) { scene.remove(s.mesh); shots.delete(id); }
    }
    for (const m of items.values()) if (m.geometry === geo.meat) m.rotation.y += dt * 1.2;
    if (bushMesh) { let changed = false; world.bushes.forEach((b, i) => { const eaten = view.bushes[i] > now || Math.hypot(b.x, b.z) > view.lava.edge; if (!!b.eaten !== eaten) { b.eaten = eaten; changed = true; bushMesh.setMatrixAt(i, eaten ? hidden : matrix.makeScale(1.15, 1.15, 1.15).setPosition(b.x, b.y, b.z)); } }); if (changed) bushMesh.instanceMatrix.needsUpdate = true; }

    // lava, meteors, fires, smoke
    const L = view.lava; setMood(L.erupting ? RED : DAY);
    const key = L.erupting ? L.edge.toFixed(1) : ''; if (key !== lavaKey) { lavaKey = key; lava.visible = L.erupting; if (L.erupting) lava.lay(L.edge, world.R + 9); }
    if (!calm) { hot.offset.x = now * 0.012; hot.offset.y = Math.sin(now * 0.2) * 0.05; }
    const soon = L.next < L.edge - 0.5 && (L.moving || L.at - now < S.volcano.warn); if (soon && warn.at !== L.next) { warn.at = L.next; warn.lay(L.next - 0.35, L.next + 0.35); }
    warn.visible = soon; warnMat.opacity = calm ? 0.6 : 0.45 + Math.sin(now * 7) * 0.3;
    for (const [id, m] of meteors) {
      const left = m.at - now;
      if (left <= 0) { scene.remove(m.mesh); m.rock.material.dispose(); m.rock.geometry.dispose(); meteors.delete(id); puff(m.x, m.y + 0.5, m.z, '#ffb52e', S.meteor.blast, 0.7); puff(m.x, m.y + 1.5, m.z, '#5a4038', S.meteor.blast * 0.8, 1.2); addFire({ x: m.x, z: m.z, until: now + S.meteor.fireSeconds }); if (view.landed) view.landed(m); continue; }
      const k = 1 - left / S.meteor.warn; m.mark.scale.setScalar(0.35 + 0.65 * Math.min(1, k * 1.5)); m.rock.position.set(m.x - left * 17, m.y + left * 38, m.z); m.rock.rotation.y += dt * 4;
    }
    markMat.opacity = calm ? 0.45 : 0.4 + Math.sin(now * 14) * 0.15;
    for (let i = fires.length - 1; i >= 0; i--) { const f = fires[i], left = f.until - now; if (left <= 0) { scene.remove(f.mesh); fires.splice(i, 1); continue; } f.mesh.children.forEach((m, n) => { m.scale.set(1, Math.min(1, left) * (calm ? 1 : 0.8 + Math.sin(now * 11 + n * 2) * 0.35), 1); }); }
    for (const s of smoke) { s.k = (s.k + dt * (L.erupting ? 0.16 : 0.05)) % 1; s.m.position.set(volcanoTop.x + s.side * 14 * (1 + s.k) + s.k * 18, volcanoTop.y + s.k * 55, volcanoTop.z + s.side * 9); s.m.scale.setScalar(5 + s.k * 13); s.m.material.opacity = 0.6 * (1 - s.k); s.m.material.color.set(L.erupting && s.k < 0.25 ? '#ff7a2a' : '#77706c'); }
    for (let i = puffs.length - 1; i >= 0; i--) { const p = puffs[i], k = (p.age += dt) / p.life; if (k >= 1) { scene.remove(p.m); p.m.material.dispose(); puffs.splice(i, 1); continue; } p.m.scale.setScalar(p.size * Math.sqrt(k) + 0.05); p.m.material.opacity = 0.7 * (1 - k); }

    const at = view.look, cp = Math.cos(view.pitch), eye = at.y + view.up, want = clearDistance(at, eye, cp, view);
    near = Math.min(want, near + (view.distance - near) * Math.min(1, dt * 5)); const d = near;
    let cx = at.x - Math.sin(view.yaw) * cp * d, cz = at.z - Math.cos(view.yaw) * cp * d; const cr = Math.hypot(cx, cz), limit = world.R + 1.5; if (cr > limit) { cx *= limit / cr; cz *= limit / cr; }
    camera.position.set(cx, Math.max(eye - Math.sin(view.pitch) * d, world.height(cx, cz) + wall(Math.hypot(cx, cz)) + 0.7, WATER + 0.7), cz);
    if (shake > 0) { shake = Math.max(0, shake - dt * 1.8); if (!calm) { camera.position.x += (Math.random() - 0.5) * shake * 0.6; camera.position.y += (Math.random() - 0.5) * shake * 0.6; } }
    camera.lookAt(at.x, eye, at.z);
    sun.position.set(at.x - 22, at.y + 46, at.z - 16); sun.target.position.set(at.x, at.y, at.z);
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
  function lighten() { if (ratio > 1) ratio = 1; else if (sun.castShadow) sun.castShadow = false; else ratio = 0.7; }
  return { setWorld, setPlayers, addShot, endShot, addItem, removeItem, addMeteor, addFire, puff, draw, project, lighten, act: (id, a) => beasts.get(id)?.act(a), hurt: (id) => beasts.get(id)?.hurt(), shake: (v) => { shake = Math.max(shake, v); }, info: renderer.info };
}
