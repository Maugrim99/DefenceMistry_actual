// Builds and animates the creatures from simple shapes. Everything faces +z with its feet at y = 0.
import * as THREE from '/tumble/three/three.module.js';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Joins shapes into one mesh, each in its own colour, so a whole animal costs only a few draws.
// parts: [geometry, colour, x, y, z, {rx, ry, rz, sx, sy, sz}]
export function merged(parts) {
  const pos = [], nor = [], col = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
  for (const [geo, color, x = 0, y = 0, z = 0, o = {}] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    q.setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0));
    g.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(o.sx || 1, o.sy || 1, o.sz || 1)));
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    c.set(color);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
    g.dispose(); geo.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
export const ball = (r, n = 12) => new THREE.SphereGeometry(r, n, Math.max(6, n - 3));
export const cone = (r, h, n = 10) => new THREE.ConeGeometry(r, h, n);
export const tube = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n);
export const block = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const DARK = '#22223b', WHITE = '#fffdf5', BONE = '#f4e6c8';

export function nameTag(name, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = '800 34px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = '#2d2118'; g.lineJoin = 'round'; g.strokeText(name, 128, 34, 240); g.fillStyle = color; g.fillText(name, 128, 34, 240);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false }));
  s.scale.set(3, 0.75, 1);
  const at = new THREE.Vector3(); // close up, the name shrinks so that it never covers the view
  s.near = 1;
  s.onBeforeRender = (r, scene, camera) => { const k = s.near = Math.min(1, at.setFromMatrixPosition(s.matrixWorld).distanceTo(camera.position) / 14); s.scale.set(3 * k, 0.75 * k, 1); };
  return s;
}

// Each builder returns {body: Group, move(p, a)}: a = {walk, stride (0 to 1), time, act, k (0 to 1, how far into the act)}.
const BUILD = {
  hunter(color, add, bow) {
    const skin = '#c98a5e', fur = '#7a4a28', body = new THREE.Group();
    body.add(add([[new THREE.CapsuleGeometry(0.24, 0.42, 4, 10), skin, 0, 1.08, 0], [tube(0.27, 0.36, 0.5), color, 0, 0.88, 0], [tube(0.275, 0.275, 0.09), fur, 0, 1.02, 0], [tube(0.09, 0.3, 0.5), color, 0.08, 1.2, 0, { rz: -0.35 }]]));
    const head = add([[ball(0.21), skin, 0, 0, 0], [ball(0.23), '#2d1b10', 0, 0.06, -0.05], [ball(0.034, 6), DARK, -0.08, 0.02, 0.19], [ball(0.034, 6), DARK, 0.08, 0.02, 0.19], [tube(0.235, 0.235, 0.06), color, 0, 0.09, -0.01], [cone(0.05, 0.28, 6), WHITE, 0.12, 0.28, -0.1, { rz: -0.3 }]]);
    head.position.y = 1.58; body.add(head);
    const legs = [-1, 1].map((k) => { const l = add([[new THREE.CapsuleGeometry(0.1, 0.42, 4, 8), skin, 0, -0.32, 0], [block(0.17, 0.12, 0.28), fur, 0, -0.62, 0.05]]); l.position.set(k * 0.14, 0.68, 0); body.add(l); return l; });
    const arms = [-1, 1].map((k) => { const l = add([[new THREE.CapsuleGeometry(0.075, 0.38, 4, 8), skin, 0, -0.22, 0]]); l.position.set(k * 0.32, 1.36, 0); body.add(l); return l; });
    // positive x is the creature's left; the weapon is in the right hand
    const weapon = bow ? add([[new THREE.TorusGeometry(0.55, 0.035, 6, 14, Math.PI), '#8a5a2b', 0, 0, 0, { rz: -Math.PI / 2, ry: Math.PI / 2 }], [tube(0.008, 0.008, 1.1, 4), WHITE, 0, 0, 0]])
      : add([[tube(0.03, 0.03, 1.9, 6), '#8a5a2b', 0, 0, 0, { rx: Math.PI / 2 }], [cone(0.08, 0.3, 6), '#9aa3ad', 0, 0, 1.05, { rx: Math.PI / 2 }]]);
    const hand = bow ? arms[1] : arms[0];
    weapon.position.set(0, -0.45, 0.05); hand.add(weapon);
    if (bow) body.add(add([[tube(0.09, 0.07, 0.5, 8), fur, 0.05, 1.2, -0.28, { rz: 0.4 }], [cone(0.06, 0.14, 5), color, -0.06, 1.5, -0.28, { rz: 0.4 }]]));
    return { body, tag: 2.25, move(p, a) {
      const s = p.grounded ? Math.sin(a.walk) * a.stride * 0.9 : 0.6;
      legs[0].rotation.x = s; legs[1].rotation.x = -s;
      arms[0].rotation.x = -s * 0.7; arms[1].rotation.x = s * 0.7;
      if (!bow) { arms[0].rotation.x = -0.5 - s * 0.2; weapon.rotation.x = 0.5; weapon.visible = p.armed; }
      if (bow) { arms[1].rotation.x = p.drawing ? -1.5 : -0.7; weapon.rotation.x = p.drawing ? 1.5 : 0.7; if (p.drawing) arms[0].rotation.x = -1.4; }
      if (p.brace) { arms[0].rotation.x = -0.9; weapon.rotation.x = 0.55; }
      if (a.act === 'throw' && !bow) arms[0].rotation.x = -2.9 + a.k * 2.6;
      if (a.act === 'swing') { arms[0].rotation.x = -1.4; weapon.position.z = 0.05 + Math.sin(a.k * Math.PI) * 0.8; } else if (!bow) weapon.position.z = 0.05;
      body.rotation.x = p.roll ? a.time * 14 % 6.28 : p.held || p.stunned ? 1.1 : p.brace ? 0.15 : a.stride * 0.08;
      body.position.y = p.roll ? 0.2 : p.held ? 0.5 : p.brace ? -0.15 : Math.abs(Math.cos(a.walk)) * 0.06 * a.stride;
      if (p.held) for (const l of [...legs, ...arms]) l.rotation.x = Math.sin(a.time * 12 + l.position.x * 9) * 0.8;
    } };
  },
  rex(color, add) {
    const hide = '#6f8f3f', belly = '#d8cf8a', body = new THREE.Group();
    const stripes = [0, 1, 2, 3].map((i) => [new THREE.TorusGeometry(0.83 - i * 0.1, 0.07, 5, 14, Math.PI), color, 0, 2.12 - i * 0.04, 0.5 - i * 0.48, { sx: 0.93 }]);
    body.add(add([[ball(1, 16), hide, 0, 2.05, 0, { sx: 0.82, sy: 0.88, sz: 1.35 }], [ball(0.8, 14), belly, 0, 1.75, 0.2, { sx: 0.82, sy: 0.85, sz: 1.3 }], [tube(0.42, 0.7, 1.1), hide, 0, 2.75, 1.05, { rx: 0.65 }], ...stripes]));
    const head = new THREE.Group(); head.position.set(0, 3.15, 1.35); body.add(head);
    head.add(add([[ball(0.52, 14), hide, 0, 0.12, 0.1, { sx: 0.9, sz: 1 }], [block(0.72, 0.42, 1.15), hide, 0, 0.1, 0.72], [ball(0.38, 10), hide, 0, 0.1, 1.28, { sx: 0.95, sy: 0.6, sz: 0.55 }], [ball(0.13, 8), '#ffd02e', -0.36, 0.34, 0.42], [ball(0.13, 8), '#ffd02e', 0.36, 0.34, 0.42], [ball(0.07, 6), DARK, -0.44, 0.35, 0.49], [ball(0.07, 6), DARK, 0.44, 0.35, 0.49],
      [block(0.2, 0.1, 0.4), color, -0.3, 0.5, 0.4, { rz: 0.3 }], [block(0.2, 0.1, 0.4), color, 0.3, 0.5, 0.4, { rz: -0.3 }], ...[-1, 1].flatMap((k) => [0.35, 0.6, 0.85, 1.1].map((z) => [cone(0.055, 0.2, 5), WHITE, k * 0.31, -0.19, z + 0.05, { rx: Math.PI }]))]));
    const jaw = add([[block(0.6, 0.2, 1.15), '#5d7a33', 0, -0.1, 0.55], [block(0.46, 0.06, 1), '#d9576a', 0, 0.02, 0.55], ...[-1, 1].flatMap((k) => [0.45, 0.75, 1.02].map((z) => [cone(0.045, 0.16, 5), WHITE, k * 0.26, 0.06, z]))]);
    jaw.position.set(0, -0.15, 0.2); head.add(jaw);
    const tail = new THREE.Group(); tail.position.set(0, 2.05, -1); body.add(tail);
    tail.add(add([[cone(0.62, 2.9, 12), hide, 0, -0.05, -1.35, { rx: -Math.PI / 2 }], [new THREE.TorusGeometry(0.42, 0.06, 5, 12), color, 0, -0.03, -0.75], [new THREE.TorusGeometry(0.27, 0.05, 5, 12), color, 0, -0.03, -1.4]]));
    const legs = [-1, 1].map((k) => { const l = add([[new THREE.CapsuleGeometry(0.36, 0.55, 4, 10), hide, 0, -0.35, 0.05, { rx: -0.25 }], [new THREE.CapsuleGeometry(0.19, 0.55, 4, 8), hide, 0, -1.1, -0.08, { rx: 0.3 }], [block(0.46, 0.2, 0.75), '#5d7a33', 0, -1.6, 0.12], [cone(0.07, 0.2, 5), BONE, -0.14, -1.62, 0.55, { rx: Math.PI / 2 }], [cone(0.07, 0.2, 5), BONE, 0.14, -1.62, 0.55, { rx: Math.PI / 2 }]]); l.position.set(k * 0.62, 1.7, 0); body.add(l); return l; });
    for (const k of [-1, 1]) body.add(add([[new THREE.CapsuleGeometry(0.09, 0.3, 4, 6), hide, k * 0.5, 2.15, 1.25, { rx: -0.9 }]]));
    return { body, tag: 4.5, move(p, a) {
      const s = Math.sin(a.walk) * a.stride * 0.6;
      legs[0].rotation.x = s; legs[1].rotation.x = -s;
      tail.rotation.y = Math.sin(a.walk * 0.5 + a.time) * 0.22; head.rotation.y = -Math.sin(a.walk * 0.5) * 0.06;
      let open = 0.1 + Math.sin(a.time * 2) * 0.04, dip = 0;
      if (a.act === 'swing') { open = Math.sin(Math.min(1, a.k * 1.8) * Math.PI) * 0.9; dip = Math.sin(a.k * Math.PI) * 0.55; }
      if (a.act === 'roar') { open = 0.85; dip = -0.35 + Math.sin(a.time * 45) * 0.03; }
      jaw.rotation.x = open; head.rotation.x = dip; head.position.z = 1.35 + Math.max(0, dip) * 0.9; head.position.y = 3.15 - Math.max(0, dip) * 0.9;
      body.position.y = Math.abs(Math.cos(a.walk)) * 0.1 * a.stride; body.rotation.z = Math.sin(a.walk) * 0.035 * a.stride; body.rotation.x = p.stunned ? 0.25 : 0;
    } };
  },
  trike(color, add) {
    const hide = '#8b7bb0', belly = '#cfc3dc', body = new THREE.Group();
    body.add(add([[ball(1, 16), hide, 0, 1.4, -0.25, { sx: 0.95, sy: 0.85, sz: 1.5 }], [ball(0.85, 14), belly, 0, 1.15, -0.15, { sx: 0.95, sy: 0.8, sz: 1.4 }], [cone(0.42, 1.5, 10), hide, 0, 1.25, -2.15, { rx: -Math.PI / 2 - 0.2 }], ...[0, 1, 2, 3].map((i) => [cone(0.16, 0.38, 6), color, 0, 2.25 - Math.abs(i - 1) * 0.1, 0.5 - i * 0.5])]));
    const head = new THREE.Group(); head.position.set(0, 1.5, 1.15); body.add(head);
    head.add(add([[ball(0.62, 14), hide, 0, 0, 0.25, { sz: 1.25, sy: 0.9 }], [cone(0.36, 0.7, 8), hide, 0, -0.18, 1, { rx: Math.PI / 2 + 0.25 }], [cone(0.16, 0.3, 6), BONE, 0, -0.3, 1.32, { rx: Math.PI / 2 + 0.7 }], [new THREE.CylinderGeometry(1.15, 0.8, 0.16, 18), color, 0, 0.45, -0.12, { rx: Math.PI / 2 - 0.35 }], [new THREE.CylinderGeometry(0.9, 0.6, 0.18, 18), hide, 0, 0.43, -0.08, { rx: Math.PI / 2 - 0.35 }],
      ...[0, 1, 2, 3, 4, 5, 6].map((i) => { const t = -1.25 + i * 0.417; return [cone(0.09, 0.24, 5), BONE, Math.sin(t) * 1.14, 0.45 + Math.cos(t) * 1.08, -0.5, { rz: -t }]; }), [cone(0.11, 1.25, 8), BONE, -0.33, 0.55, 1, { rx: 1.2, rz: 0.12 }], [cone(0.11, 1.25, 8), BONE, 0.33, 0.55, 1, { rx: 1.2, rz: -0.12 }], [cone(0.1, 0.45, 7), BONE, 0, 0.22, 1.08, { rx: 0.6 }],
      [ball(0.1, 8), WHITE, -0.5, 0.16, 0.6], [ball(0.1, 8), WHITE, 0.5, 0.16, 0.6], [ball(0.055, 6), DARK, -0.56, 0.17, 0.66], [ball(0.055, 6), DARK, 0.56, 0.17, 0.66]]));
    const legs = [[-1, 0.7], [1, 0.7], [-1, -1], [1, -1]].map(([k, z]) => { const l = add([[tube(0.3, 0.24, 1, 10), hide, 0, -0.45, 0], [tube(0.27, 0.3, 0.16, 10), '#6d5f92', 0, -0.92, 0]]); l.position.set(k * 0.58, 1, z); body.add(l); return l; });
    return { body, tag: 3.3, move(p, a) {
      const s = Math.sin(a.walk * 1.2) * a.stride * 0.55;
      legs[0].rotation.x = legs[3].rotation.x = s; legs[1].rotation.x = legs[2].rotation.x = -s;
      head.rotation.x = p.charge ? 0.35 : a.act === 'swing' ? -Math.sin(a.k * Math.PI) * 0.6 : Math.sin(a.time * 1.5) * 0.04;
      head.position.z = 1.15 + (a.act === 'swing' ? Math.sin(a.k * Math.PI) * 0.45 : 0);
      body.position.y = Math.abs(Math.cos(a.walk * 1.2)) * 0.07 * a.stride; body.rotation.x = p.charge ? 0.06 : p.stunned ? 0.2 : 0; body.rotation.z = p.stunned ? Math.sin(a.time * 9) * 0.1 : 0;
    } };
  },
  ptero(color, add) {
    const hide = '#b5653a', skin = '#e8a06a', body = new THREE.Group();
    body.add(add([[new THREE.CapsuleGeometry(0.26, 0.65, 4, 10), hide, 0, 0.75, -0.05, { rx: Math.PI / 2 - 0.15 }], [tube(0.12, 0.18, 0.4, 8), hide, 0, 0.92, 0.5, { rx: 0.9 }], [cone(0.12, 0.4, 6), hide, 0, 0.7, -0.72, { rx: -Math.PI / 2 }]]));
    const head = add([[ball(0.2, 10), hide, 0, 0, 0, { sz: 1.2 }], [cone(0.12, 0.85, 7), '#ffcf4d', 0, -0.04, 0.55, { rx: Math.PI / 2 }], [cone(0.1, 0.75, 6), color, 0, 0.16, -0.38, { rx: -Math.PI / 2 + 0.45 }], [ball(0.045, 6), DARK, -0.15, 0.06, 0.12], [ball(0.045, 6), DARK, 0.15, 0.06, 0.12]]);
    head.position.set(0, 1.08, 0.68); body.add(head);
    const wing = (k) => { // a flat, slightly bent sheet with a bone along the front
      const inner = new THREE.Group(), outer = new THREE.Group(), sheet = (pts) => { const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x * k, y))); return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }); };
      inner.position.set(k * 0.2, 0.88, 0.1); outer.position.x = k * 1.05;
      inner.add(add([[sheet([[0, 0.28], [1.05, 0.42], [1.05, -0.5], [0, -0.62]]), skin, 0, 0, 0, { rx: Math.PI / 2 }], [tube(0.05, 0.06, 1.08, 6), hide, k * 0.52, 0, 0.35, { rz: Math.PI / 2, ry: -k * 0.13 }]]), outer);
      outer.add(add([[sheet([[0, 0.42], [1.35, -0.25], [0, -0.5]]), color, 0, 0, 0, { rx: Math.PI / 2 }], [tube(0.02, 0.05, 1.5, 6), hide, k * 0.67, 0, 0.08, { rz: Math.PI / 2, ry: k * 0.46 }]]));
      body.add(inner);
      return [inner, outer, k];
    }, wings = [wing(-1), wing(1)];
    const legs = [-1, 1].map((k) => { const l = add([[tube(0.05, 0.04, 0.5, 6), hide, 0, -0.25, 0], [block(0.14, 0.05, 0.24), '#ffcf4d', 0, -0.5, 0.05]]); l.position.set(k * 0.15, 0.54, -0.2); body.add(l); return l; });
    return { body, tag: 1.9, move(p, a) {
      const s = Math.sin(a.walk * 1.4) * a.stride * 0.8;
      for (const l of legs) l.rotation.x = p.grounded ? s * Math.sign(l.position.x) : 1.2;
      const beat = p.vy > 0.5 ? Math.sin(a.time * 15) * 0.75 : Math.sin(a.time * 1.7) * 0.07;
      for (const [inner, outer, k] of wings) {
        const up = p.grounded ? 0.75 : p.dive ? -0.1 : beat, out = p.grounded ? -2.5 : p.dive ? 0 : beat * 0.6;
        inner.rotation.z += (k * up - inner.rotation.z) * 0.4; outer.rotation.z += (k * out - outer.rotation.z) * 0.4;
        inner.rotation.y += ((p.dive ? k * 1.1 : 0) - inner.rotation.y) * 0.3;
      }
      head.rotation.x = a.act === 'swing' ? Math.sin(a.k * Math.PI) * 0.9 : 0;
      const want = p.grounded ? 0 : p.dive ? 0.8 : Math.max(-0.4, Math.min(0.35, -p.vy * 0.06));
      body.rotation.x += (want - body.rotation.x) * 0.2; body.rotation.z += ((p.grounded ? 0 : -(p.turning || 0) * 0.35) - body.rotation.z) * 0.12;
      if (p.stunned) body.rotation.z = Math.sin(a.time * 10) * 0.2;
    } };
  },
};

const ACT = { swing: 0.4, throw: 0.4, roar: 1.5, peck: 0.4 }, STRIDE = { spear: 1.35, bow: 1.35, rex: 0.62, trike: 0.85, ptero: 1.6 };
export function createCreature(kind, name, color, mine) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: kind === 'ptero' ? THREE.DoubleSide : THREE.FrontSide }), geos = [];
  const add = (parts) => { const geo = merged(parts), m = new THREE.Mesh(geo, mat); geos.push(geo); m.castShadow = m.receiveShadow = true; return m; };
  const it = kind === 'spear' || kind === 'bow' ? BUILD.hunter(color, add, kind === 'bow') : BUILD[kind](color, add), root = new THREE.Group(), turn = new THREE.Group();
  root.add(turn); turn.add(it.body);
  const tag = mine ? null : nameTag(name, color);
  if (tag) root.add(tag);
  // a health bar for the others
  const bar = mine ? null : new THREE.Sprite(new THREE.SpriteMaterial({ color: '#3ddc84', depthWrite: false }));
  if (bar) { bar.center.set(0.5, 0.5); root.add(bar); }
  let walk = Math.random() * 6, act = null, actAt = 0, size = 1, flash = 0, lastYaw = null;
  return {
    root, kind,
    act(what) { if (what === 'peck') what = 'swing'; if (ACT[what]) { act = what; actAt = performance.now() / 1000; } },
    hurt() { flash = 1; },
    update(p, dt) { // p: a pose from ui.js
      const time = performance.now() / 1000, want = 1 + 0.12 * p.stage;
      size += (want - size) * Math.min(1, dt * 5);
      root.position.set(p.x, p.y, p.z); turn.rotation.y = p.yaw; turn.scale.setScalar(size);
      if (lastYaw != null && dt > 0) { const d = Math.atan2(Math.sin(p.yaw - lastYaw), Math.cos(p.yaw - lastYaw)) / dt; p.turning = Math.max(-2, Math.min(2, d)); }
      lastYaw = p.yaw;
      walk += p.speed * dt * STRIDE[kind] / size;
      let k = act ? (time - actAt) / ACT[act] : 1; if (k >= 1) { act = null; k = 0; }
      it.move(p, { walk, stride: Math.min(1, p.speed / 4), time: calm ? 0 : time, act, k });
      flash = Math.max(0, flash - dt * 4);
      mat.emissive.setRGB(flash * 0.8, flash * 0.1, flash * 0.1);
      mat.color.set(p.slow ? '#9fb4ff' : '#ffffff'); mat.transparent = !!p.safe; mat.opacity = p.safe ? 0.55 + (calm ? 0 : Math.sin(time * 9) * 0.15) : 1;
      if (tag) tag.position.y = it.tag * size + 0.35;
      if (bar) { bar.position.y = it.tag * size - 0.1; bar.scale.set(1.6 * Math.max(0.02, p.hp) * tag.near, 0.13 * tag.near, 1); bar.material.color.set(p.hp > 0.5 ? '#3ddc84' : p.hp > 0.25 ? '#ffd02e' : '#ff4d5e'); }
    },
    free() { mat.dispose(); geos.forEach((g) => g.dispose()); if (tag) { tag.material.map.dispose(); tag.material.dispose(); } if (bar) bar.material.dispose(); },
  };
}

// The small animals and the crocodile share their shapes, since they all look alike.
export const shared = {
  dodo: () => merged([[ball(0.34, 10), '#8d99ae', 0, 0.45, 0, { sz: 1.15 }], [ball(0.17, 8), '#adb5c4', 0, 0.85, 0.24], [cone(0.09, 0.32, 6), '#e9a23b', 0, 0.8, 0.45, { rx: Math.PI / 2 + 0.3 }], [ball(0.14, 6), WHITE, 0, 0.62, -0.38], [tube(0.03, 0.03, 0.3, 5), '#e9a23b', -0.12, 0.14, 0], [tube(0.03, 0.03, 0.3, 5), '#e9a23b', 0.12, 0.14, 0], [ball(0.03, 5), DARK, -0.12, 0.9, 0.34], [ball(0.03, 5), DARK, 0.12, 0.9, 0.34]]),
  compy: () => merged([[ball(0.2, 8), '#59c47b', 0, 0.48, 0, { sz: 1.5 }], [cone(0.12, 0.7, 7), '#59c47b', 0, 0.5, -0.55, { rx: -Math.PI / 2 }], [tube(0.06, 0.09, 0.3, 6), '#59c47b', 0, 0.66, 0.26, { rx: 0.4 }], [ball(0.12, 8), '#59c47b', 0, 0.82, 0.38, { sz: 1.5 }], [tube(0.035, 0.03, 0.42, 5), '#3d9a5c', -0.1, 0.2, 0], [tube(0.035, 0.03, 0.42, 5), '#3d9a5c', 0.1, 0.2, 0], [ball(0.03, 5), DARK, -0.1, 0.87, 0.44], [ball(0.03, 5), DARK, 0.1, 0.87, 0.44]]),
  croc: () => merged([[ball(0.75, 12), '#4b6b3a', 0, 0.15, -0.3, { sy: 0.5, sz: 2.1 }], [cone(0.5, 2.4, 8), '#4b6b3a', 0, 0.15, -2.7, { rx: -Math.PI / 2, sy: 1 }], [block(0.8, 0.2, 1.7), '#5a7d45', 0, 0.02, 1.7], [ball(0.17, 8), '#ffd02e', -0.27, 0.5, 0.95], [ball(0.17, 8), '#ffd02e', 0.27, 0.5, 0.95], [ball(0.08, 6), DARK, -0.27, 0.53, 1.09], [ball(0.08, 6), DARK, 0.27, 0.53, 1.09],
    ...[0, 1, 2, 3, 4, 5].flatMap((i) => [-0.25, 0.25].map((x) => [cone(0.12, 0.28, 5), '#33502a', x, 0.5 - Math.abs(i - 2) * 0.05, 0.6 - i * 0.5])), ...[-1, 1].flatMap((k) => [1, 1.35, 1.7, 2.05, 2.4].map((z) => [cone(0.055, 0.18, 5), WHITE, k * 0.36, 0.17, z]))]),
  jaw: () => merged([[block(0.78, 0.22, 1.8), '#4b6b3a', 0, 0.1, 0.85], [ball(0.13, 6), '#4b6b3a', 0, 0.24, 1.65], ...[-1, 1].flatMap((k) => [0.35, 0.7, 1.05, 1.4].map((z) => [cone(0.055, 0.18, 5), WHITE, k * 0.36, -0.07, z, { rx: Math.PI }]))]),
  meat: () => merged([[ball(0.32, 10), '#c8553d', 0, 0.35, 0, { sz: 1.25 }], [tube(0.06, 0.06, 0.7, 6), BONE, 0, 0.35, 0.5, { rx: Math.PI / 2 }], [ball(0.1, 6), BONE, -0.06, 0.35, 0.85], [ball(0.1, 6), BONE, 0.06, 0.35, 0.85]]),
  spear: () => merged([[tube(0.03, 0.03, 1.9, 6), '#8a5a2b', 0, 0, 0, { rx: Math.PI / 2 }], [cone(0.09, 0.32, 6), '#9aa3ad', 0, 0, 1.05, { rx: Math.PI / 2 }]]),
  arrow: () => merged([[tube(0.022, 0.022, 0.9, 5), '#8a5a2b', 0, 0, 0, { rx: Math.PI / 2 }], [cone(0.05, 0.16, 5), '#9aa3ad', 0, 0, 0.5, { rx: Math.PI / 2 }], [block(0.16, 0.01, 0.2), WHITE, 0, 0, -0.4]]),
};
