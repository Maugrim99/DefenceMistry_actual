// The station in 3D, built from the same map the rules use: floors painted with the 2D map's own floor art,
// walls and ceilings, doorways with the room's name over them, windows, and everything people can use.
import { THREE, Shape, scenery, canvasTexture, asTexture, noise } from './build.js';
import { prop } from './props.js';

export const ROOM_H = 104, HALL_H = 86, DOOR_H = 74;
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // north, east, south, west

// ---------- surfaces ----------
function panelArt(rock) {
  return canvasTexture(640, 416, (g, W, H) => {
    if (rock) {
      g.fillStyle = '#a9a29c'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 260; i++) {
        const x = noise(i) * W, y = noise(i, 1) * H, r = 14 + noise(i, 2) * 46, dark = noise(i, 3) < 0.55;
        g.fillStyle = dark ? 'rgba(40,30,28,0.14)' : 'rgba(255,246,235,0.13)';
        for (const ox of [-W, 0, W]) { g.beginPath(); for (let k = 0; k < 7; k++) { const a = k / 7 * 6.283, q = r * (0.7 + noise(i, k, 4) * 0.5); g.lineTo(x + ox + Math.cos(a) * q, y + Math.sin(a) * q * 0.6); } g.fill(); }
      }
      g.strokeStyle = 'rgba(20,14,12,0.4)'; g.lineWidth = 3;
      for (let i = 0; i < 9; i++) { let x = noise(i, 20) * W, y = noise(i, 21) * H; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) g.lineTo(x += (noise(i, k, 22) - 0.5) * 90, y += noise(i, k, 23) * 50); g.stroke(); }
      return;
    }
    const tile = 160, y = (h) => H - h * 4; // four pixels to a map pixel
    g.fillStyle = '#cfd4dc'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#e9edf3'; g.fillRect(0, y(98), W, 40); // the light band along the top
    g.fillStyle = '#aeb5c1'; g.fillRect(0, y(46), W, 46 * 4);
    g.fillStyle = '#4a4f5b'; g.fillRect(0, y(10), W, 40);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, y(46), W, 4); g.fillRect(0, y(98), W, 3); g.fillRect(0, y(10), W, 3);
    g.fillStyle = 'rgba(15,18,26,0.7)'; g.fillRect(0, y(47), W, 5); g.fillRect(0, y(88), W, 5); g.fillRect(0, y(99), W, 5); g.fillRect(0, y(11), W, 5);
    for (let x = 0; x < W; x += tile * 2) {
      g.fillStyle = 'rgba(15,18,26,0.6)'; g.fillRect(x, y(88), 5, 78 * 4);
      g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(x + 5, y(88), 3, 78 * 4);
      g.fillStyle = 'rgba(15,18,26,0.4)';
      for (const h of [82, 53, 40, 17]) for (const ox of [18, tile * 2 - 14]) { g.beginPath(); g.arc(x + ox, y(h), 4.5, 0, 7); g.fill(); }
    }
    // vent slots on every other panel
    g.fillStyle = 'rgba(15,18,26,0.55)'; for (let i = 0; i < 4; i++) g.fillRect(tile * 2 + 90, y(36) + i * 20, 140, 9);
    g.fillStyle = 'rgba(15,18,26,0.05)'; for (let i = 0; i < 60; i++) g.fillRect(noise(i) * W, noise(i, 1) * H, 2, 20 + noise(i, 2) * 60);
  }, { repeat: true });
}
function ceilingArt() {
  return canvasTexture(256, 256, (g) => {
    g.fillStyle = '#b4bac5'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(15,18,26,0.55)'; for (const k of [0, 128]) { g.fillRect(k, 0, 5, 256); g.fillRect(0, k, 256, 5); }
    g.fillStyle = 'rgba(15,18,26,0.2)'; for (let i = 0; i < 5; i++) g.fillRect(150, 150 + i * 18, 82, 8);
    g.fillStyle = 'rgba(255,255,255,0.16)'; for (const k of [5, 133]) { g.fillRect(k, 0, 2, 256); g.fillRect(0, k, 256, 2); }
  }, { repeat: true });
}
// What's outside, all the way round, looked up by direction so it stays infinitely far away.
function skyArt(space) {
  return canvasTexture(2048, 1024, (g, W, H) => {
    const grad = (stops) => { const l = g.createLinearGradient(0, 0, 0, H); stops.forEach(([k, c]) => l.addColorStop(k, c)); g.fillStyle = l; g.fillRect(0, 0, W, H); };
    const blob = (x, y, r, c, a) => { for (const ox of [-W, 0, W]) { const n = g.createRadialGradient(x + ox, y, 0, x + ox, y, r); n.addColorStop(0, `rgba(${c},${a})`); n.addColorStop(1, `rgba(${c},0)`); g.fillStyle = n; g.fillRect(x + ox - r, y - r, r * 2, r * 2); } };
    const ridge = (base, amp, color, seed) => { g.fillStyle = color; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 16) { const a = x / W * 6.2832; g.lineTo(x, base - amp * (0.5 + 0.3 * Math.sin(a * 3 + seed) + 0.2 * Math.sin(a * 7 + seed * 2) + 0.16 * Math.sin(a * 17 + seed * 3) + 0.08 * Math.sin(a * 41 + seed))); } g.lineTo(W, H); g.fill(); };
    if (space === 'snow') {
      grad([[0, '#6f8fb5'], [0.45, '#c6d8ea'], [0.55, '#eef4fa'], [1, '#dfe8f2']]);
      ridge(540, 150, '#a5bad2', 1); ridge(548, 90, '#c3d3e4', 4); ridge(556, 46, '#e6eef6', 2);
      g.fillStyle = 'rgba(255,255,255,0.9)'; for (let i = 0; i < 900; i++) { const r = 1 + noise(i, 2) * 2.4; g.beginPath(); g.arc(noise(i) * W, noise(i, 1) * H, r, 0, 7); g.fill(); }
    } else if (space === 'lava') {
      grad([[0, '#150705'], [0.35, '#3a120a'], [0.5, '#c4461a'], [0.54, '#ffa044'], [0.6, '#3a120a'], [1, '#1a0705']]);
      ridge(550, 170, '#2a0f0a', 2); blob(1500, 390, 170, '255,120,40', 0.7); ridge(560, 90, '#1a0806', 5);
      for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,${120 + noise(i, 3) * 100 | 0},50,${0.4 + noise(i, 4) * 0.6})`; g.fillRect(noise(i) * W, 180 + noise(i, 1) * 500, 2.4, 2.4); }
      g.strokeStyle = '#ff7a24'; g.lineWidth = 7; for (let i = 0; i < 5; i++) { let x = noise(i, 9) * W, y = 590; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) g.lineTo(x += (noise(i, k) - 0.5) * 120, y += 40); g.stroke(); }
    } else {
      grad([[0, '#02030c'], [0.5, '#0a1330'], [1, '#03040d']]);
      for (const [x, y, r, c, a] of [[260, 420, 330, '150,80,230', 0.32], [980, 560, 380, '50,130,240', 0.3], [1650, 380, 300, '230,70,140', 0.26], [1250, 250, 220, '80,60,200', 0.25]]) blob(x, y, r, c, a);
      for (let i = 0; i < 2200; i++) { const r = noise(i, 5) < 0.04 ? 2.2 : 0.6 + noise(i, 2) * 0.9; g.fillStyle = noise(i, 3) < 0.2 ? '#ffdcbe' : noise(i, 3) < 0.45 ? '#aac8ff' : '#ebf2ff'; g.globalAlpha = 0.35 + noise(i, 4) * 0.65; g.beginPath(); g.arc(noise(i) * W, noise(i, 1) * H, r, 0, 7); g.fill(); }
      g.globalAlpha = 1;
      const pl = g.createRadialGradient(1330, 520, 20, 1390, 580, 170); pl.addColorStop(0, '#8fc0ee'); pl.addColorStop(0.5, '#2c4f86'); pl.addColorStop(1, '#0a1530');
      blob(1390, 580, 250, '110,170,255', 0.4); g.fillStyle = pl; g.beginPath(); g.arc(1390, 580, 150, 0, 7); g.fill();
    }
  }, { flat: true });
}
function skyMaterial(space) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { map: { value: skyArt(space) }, scroll: { value: 0 }, dim: { value: 1 } },
    vertexShader: 'varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform sampler2D map; uniform float scroll, dim; varying vec3 vWorld;
      void main() { vec3 d = normalize(vWorld - cameraPosition); vec2 uv = vec2(fract(atan(d.z, d.x) * 0.15915494 + scroll), asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
        gl_FragColor = vec4(textureLod(map, uv, 0.0).rgb * dim, 1.0); #include <colorspace_fragment>
      }`.replace('#include', '\n#include'),
  });
}

// Quads with their own colours at each corner, for the big flat surfaces.
class Quads {
  constructor() { this.p = []; this.n = []; this.c = []; this.uv = []; this.i = []; }
  add(pts, normal, colors, uvs) {
    const b = this.p.length / 3;
    for (let k = 0; k < 4; k++) { this.p.push(...pts[k]); this.n.push(...normal); this.c.push(...colors[k]); this.uv.push(...uvs[k]); }
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  mesh(mat) {
    const g = new THREE.BufferGeometry();
    for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['uv', this.uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    g.setIndex(this.i);
    return new THREE.Mesh(g, mat);
  }
}
// Small signs share one picture, so a map full of them is a single draw.
class Signs {
  constructor() { this.c = document.createElement('canvas'); this.c.width = 1024; this.c.height = 2048; this.g = this.c.getContext('2d'); this.n = 0; this.q = new Quads(); this.known = new Map(); }
  // A plate centred at (x, y, z) facing ry, w wide and w / 8 high.
  add(text, x, y, z, ry, w, fg, bg) {
    const key = text + fg + bg;
    let row = this.known.get(key);
    if (row == null) {
      row = this.n++; this.known.set(key, row);
      const g = this.g, cx = (row % 2) * 512, cy = Math.floor(row / 2) * 64;
      g.fillStyle = bg; g.fillRect(cx, cy, 512, 64); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      let size = 44; do g.font = `700 ${size}px Rajdhani, "Segoe UI", sans-serif`; while (g.measureText(text).width > 480 && --size > 16);
      g.fillText(text, cx + 256, cy + 35);
    }
    const u0 = (row % 2) / 2, v1 = 1 - Math.floor(row / 2) / 32, u1 = u0 + 0.5, v0 = v1 - 1 / 32, c = Math.cos(ry), s = Math.sin(ry), h = w / 16, W = w / 2;
    this.q.add([[x - W * c, y - h, z + W * s], [x + W * c, y - h, z - W * s], [x + W * c, y + h, z - W * s], [x - W * c, y + h, z + W * s]], [s, 0, c], [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
  mesh() { const map = asTexture(this.c); return this.q.mesh(new THREE.MeshLambertMaterial({ map, vertexColors: true, emissive: '#ffffff', emissiveMap: map })); }
}

let shared = null;
const rgb = new THREE.Color();
const col = (css, k = 1) => { rgb.set(css); return [rgb.r * k, rgb.g * k, rgb.b * k]; };

export function buildWorld(MAP, maxTexture) {
  shared ||= { panel: panelArt(false), rock: panelArt(true), ceiling: ceilingArt() };
  const { grid, cols, rows, idx, inb, rooms, roomIndex, theme } = MAP, T = TILE, space = theme.space;
  const group = new THREE.Group(), at = (x, y) => (inb(x, y) ? grid[idx(x, y)] : 0), roomOf = (x, y) => (inb(x, y) ? roomIndex[idx(x, y)] : -1);
  const natural = (ri) => ri >= 0 && /^(rock|snow)$/.test(rooms[ri].pattern), open = (ri) => ri >= 0 && rooms[ri].pattern === 'snow';
  const steel = { stars: '#a9b3c6', snow: '#b9c6d6', lava: '#a08f82' }[space], warm = { stars: '#fff0d2', snow: '#e4f1ff', lava: '#ffc07a' }[space];

  // ---------- floors, walls and ceilings ----------
  const scale = Math.min(1.5, maxTexture / MAP.width), art = MAP.render(true, scale), windows = MAP.ambient.filter((a) => a.kind === 'window').map((a) => ({ ...a }));
  const floor = new Quads(), panel = new Quads(), rock = new Quads(), ceiling = new Quads(), white = [1, 1, 1];
  // Corners and edges of the floor are darker, where the light doesn't reach.
  const shade = (x, y) => { let n = 0; for (const [a, b] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) if (at(x + a, y + b) === 0) n++; return n ? 0.62 : 1; };
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (!at(x, y)) continue;
    const X = x * T, Z = y * T, ri = roomOf(x, y), H = ri >= 0 ? ROOM_H : HALL_H;
    const base = ri >= 0 ? rooms[ri].floor : theme.corridor, wallCol = mixHex(base, steel, natural(ri) ? 0.12 : 0.62), uvAt = (px, pz) => [px / MAP.width, 1 - pz / MAP.height];
    const sh = [shade(x, y), shade(x, y + 1), shade(x + 1, y + 1), shade(x + 1, y)].map((k) => white.map((c) => c * k));
    floor.add([[X, 0, Z], [X, 0, Z + T], [X + T, 0, Z + T], [X + T, 0, Z]], [0, 1, 0], sh, [uvAt(X, Z), uvAt(X, Z + T), uvAt(X + T, Z + T), uvAt(X + T, Z)]);
    if (!open(ri)) {
      const c = col(mixHex(wallCol, '#3a4152', 0.35)), cc = sh.map((k) => c.map((v) => v * (0.4 + 0.6 * k[0])));
      (natural(ri) || (space === 'lava' && ri < 0) ? rock : ceiling).add([[X, H, Z], [X + T, H, Z], [X + T, H, Z + T], [X, H, Z + T]], [0, -1, 0], [cc[0], cc[3], cc[2], cc[1]], [[x / 2, y / 2], [(x + 1) / 2, y / 2], [(x + 1) / 2, (y + 1) / 2], [x / 2, (y + 1) / 2]]);
    }
    DIRS.forEach(([dx, dy], d) => {
      const other = at(x + dx, y + dy), or = roomOf(x + dx, y + dy);
      if (other && (or === ri || (ri < 0 && or >= 0) || ri < 0)) return;
      // from a room into a hallway: only the wall above the doorway
      const from = other ? DOOR_H : 0, natW = natural(ri) || (space === 'lava' && ri < 0), q = natW ? rock : panel;
      // left and right ends of the wall as seen from inside
      const ends = [[[X, Z], [X + T, Z]], [[X + T, Z], [X + T, Z + T]], [[X + T, Z + T], [X, Z + T]], [[X, Z + T], [X, Z]]][d], n = [-dx, 0, -dy];
      const along = [x, y, cols - x, rows - y][d];
      const bands = from ? [[from, H]] : [[0, 14], [14, H - 14], [H - 14, H]], bright = (h) => (h === 0 ? 0.5 : h >= H - 1 ? 0.66 : 1) * [0.94, 1, 0.9, 1][d];
      const lift = natW ? 1.9 : 1; // rock is painted darker than panels
      for (const [h0, h1] of bands) {
        const a = col(wallCol, lift * bright(h0)), b = col(wallCol, lift * bright(h1)), u = along / 4, w = 0.25;
        q.add([[ends[0][0], h0, ends[0][1]], [ends[1][0], h0, ends[1][1]], [ends[1][0], h1, ends[1][1]], [ends[0][0], h1, ends[0][1]]], n, [a, a, b, b], [[u, h0 / 104], [u + w, h0 / 104], [u + w, h1 / 104], [u, h1 / 104]]);
      }
    });
  }
  const surface = (map) => new THREE.MeshLambertMaterial({ map, vertexColors: true });
  const walls = []; // turned see-through by X-ray vision
  group.add(floor.mesh(surface(asTexture(art))));
  for (const [q, map] of [[panel, shared.panel], [rock, shared.rock], [ceiling, shared.ceiling]]) if (q.i.length) { const m = q.mesh(surface(map)); walls.push(m); group.add(m); }

  // ---------- solid things, in blocks so that only those in view are drawn ----------
  const chunks = new Map(), chunk = (x, z) => { const k = `${Math.floor(x / 480)},${Math.floor(z / 480)}`; let s = chunks.get(k); if (!s) chunks.set(k, (s = new Shape())); return s; };
  const signs = new Signs(), snowy = space === 'snow', used = new Set();
  const facing = (x, y) => { const d = DIRS.findIndex(([a, b]) => at(x + a, y + b) === 0); return [0, -Math.PI / 2, Math.PI, Math.PI / 2][Math.max(0, d)]; };
  for (const f of MAP.furniture) chunk((f.x + f.w / 2) * T, (f.y + f.h / 2) * T).put(prop(f.type, f.w, f.h, 0, snowy), (f.x + f.w / 2) * T, 0, (f.y + f.h / 2) * T);
  for (const f of MAP.clutter) chunk(f.x * T, f.y * T).put(prop(f.type, 1, 1, f.v || 0, snowy), (f.x + 0.5) * T, 0, (f.y + 0.5) * T, facing(f.x, f.y));

  // Doorways: a frame and, over it, the name of the room it leads into.
  for (const [dx, dy] of DIRS) for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const door = (a, b) => at(a, b) && roomOf(a, b) < 0 && roomOf(a + dx, b + dy) >= 0 && at(a + dx, b + dy);
    const sx = dy ? 1 : 0, sy = dx ? 1 : 0;
    if (!door(x, y) || (door(x - sx, y - sy) && roomOf(x - sx + dx, y - sy + dy) === roomOf(x + dx, y + dy))) continue;
    let n = 1; while (door(x + sx * n, y + sy * n) && roomOf(x + sx * n + dx, y + sy * n + dy) === roomOf(x + dx, y + dy)) n++;
    const room = rooms[roomOf(x + dx, y + dy)], ry = Math.atan2(-dx, -dy), w = n * T;
    const cx = (x + (dx > 0 ? 1 : 0)) * T + (sx ? w / 2 : 0), cz = (y + (dy > 0 ? 1 : 0)) * T + (sy ? w / 2 : 0), F = new Shape();
    const frame = space === 'lava' ? '#5a4636' : snowy ? '#7d8da3' : '#5d6678';
    for (const s of [-1, 1]) F.slab(5, DOOR_H, 12, frame, s * (w / 2 - 2.5), 0, 0).box(1.4, DOOR_H - 20, 1, '#f2c94c', s * (w / 2 - 2.5), DOOR_H / 2, 6.3, { ink: false }).box(1.4, DOOR_H - 20, 1, '#f2c94c', s * (w / 2 - 2.5), DOOR_H / 2, -6.3, { ink: false });
    F.slab(w, 18, 11, frame, 0, DOOR_H, 0).slab(w - 10, 1.4, 6, '#23292f', 0, 0, 0, { ink: false }).box(w - 16, 1.6, 7, warm, 0, DOOR_H - 0.6, 0, { lamp: true, ink: false });
    chunk(cx, cz).put(F, cx, 0, cz, ry);
    signs.add(room.name.toUpperCase(), cx - dx * 6, DOOR_H + 8, cz - dy * 6, ry, Math.min(w - 8, 92), '#f4f8ff', '#141a28');
    signs.add('HALLWAY', cx + dx * 6, DOOR_H + 8, cz + dy * 6, ry + Math.PI, Math.min(w - 8, 72), '#9fb0c8', '#141a28');
  }

  // Lamps in the ceiling.
  const lamp = (x, z, H, w, d) => chunk(x, z).box(w, 2.4, d, '#4a5160', x, H - 1.2, z).box(w - 4, 1, d - 4, warm, x, H - 2.8, z, { lamp: true, ink: false });
  rooms.forEach((r, ri) => {
    if (open(ri)) return;
    const nx = Math.max(1, Math.round(r.w / 5)), nz = Math.max(1, Math.round(r.h / 5));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) lamp((r.x + r.w * (i + 0.5) / nx) * T, (r.y + r.h * (j + 0.5) / nz) * T, ROOM_H, 58, 16);
  });
  for (const [cx, cy, w, h] of MAP.corridors) { const wide = w >= h, n = Math.max(1, Math.round((wide ? w : h) / 4)); for (let i = 0; i < n; i++) { const x = cx + (wide ? w * (i + 0.5) / n : w / 2), y = cy + (wide ? h / 2 : h * (i + 0.5) / n); if (at(Math.floor(x), Math.floor(y)) && roomOf(Math.floor(x), Math.floor(y)) < 0) lamp(x * T, y * T, HALL_H, wide ? 40 : 14, wide ? 14 : 40); } }

  // Windows, where the 2D map has them.
  const sky = skyMaterial(space), glass = new Quads();
  for (const a of windows) {
    const w = a.n * T - 8, cx = a.x - 6 + a.n * T / 2, z = Math.round((a.y - 10.5) / T + 1) * T, y0 = 40, y1 = 80, S = chunk(cx, z);
    for (let i = 0; i < a.n; i++) used.add(`${Math.floor((a.x) / T) + i},${z / T},0`);
    glass.add([[cx - w / 2, y0, z + 0.7], [cx + w / 2, y0, z + 0.7], [cx + w / 2, y1, z + 0.7], [cx - w / 2, y1, z + 0.7]], [0, 0, 1], [white, white, white, white], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    for (const [bx, by, bw, bh] of [[0, y0, w + 6, 5], [0, y1, w + 6, 5], [-w / 2, 60, 5, 40], [w / 2, 60, 5, 40], ...(a.n > 1 ? [[0, 60, 3, 40]] : [])]) S.box(bw, bh, 5, '#3a4252', cx + bx, by, z + 1.6);
  }
  if (glass.i.length) group.add(glass.mesh(sky));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 24, 16), sky); dome.visible = rooms.some((r, i) => open(i)); group.add(dome);

  // ---------- things to use ----------
  // Which wall (or piece of furniture) a panel hangs on, the way the 2D map draws it whenever it can.
  const boxes = new Map(), INFO = { lights: 'LIGHTS', reactor: 'REACTOR', o2: 'OXYGEN', specimen: 'CONTAINMENT' };
  for (const s of MAP.stations.concat(MAP.sabStations)) {
    const sab = !!INFO[s.type], color = MAP.screenColors[s.type] || '#7ad1ff', S = new Shape();
    let d = DIRS.findIndex(([a, b]) => at(s.tx + a, s.ty + b) === 0); if (d < 0) d = DIRS.findIndex(([a, b]) => at(s.tx + a, s.ty + b) === 2);
    const free = d < 0; if (free) d = 0;
    const [dx, dy] = DIRS[d], solid = at(s.tx + dx, s.ty + dy) === 2, ry = Math.atan2(-dx, -dy);
    used.add(`${s.tx},${s.ty},${d}`); used.add(`${s.tx + (dy ? 1 : 0)},${s.ty + (dx ? 1 : 0)},${d}`); used.add(`${s.tx - (dy ? 1 : 0)},${s.ty - (dx ? 1 : 0)},${d}`);
    const px = s.x + dx * T / 2, pz = s.y + dy * T / 2;
    if (free || solid) S.slab(9, 26, 6, '#3a4152', 0, 0, 4).slab(20, 2, 12, '#23292f', 0, 0, 5);
    const y = free || solid ? 36 : 44;
    S.box(30, 30, 6, sab ? '#4a2f3e' : '#2b3245', 0, y, 3.4).box(24, 16, 1, color, 0, y + 4.5, 6.6, { glow: true, ink: false });
    icon(S, s.type, y + 4.5); S.box(3, 3, 2, '#ff5a5a', -9, y - 9.5, 6.8, { glow: true, ink: false }).box(3, 3, 2, '#4cff8f', -4, y - 9.5, 6.8, { glow: true, ink: false }).box(12, 2, 1.4, '#7d8796', 6, y - 9.5, 6.8, { ink: false });
    chunk(px, pz).put(S, px, 0, pz, ry);
    signs.add((sab ? INFO[s.type] : TASK_INFO[s.type].name).toUpperCase(), px - dx * 1.6, y + 21, pz - dy * 1.6, ry, 50, sab ? '#ffd0d0' : '#eaf2ff', sab ? '#4a1620' : '#1b2436');
    boxes.set(s.id, { x: px, y, z: pz, ry, w: 34, h: 34, d: 4 });
    if (s.type === 'scan') chunk(s.x, s.y).post(22, 24, 2, '#2b3245', s.x + T, 0, s.y + 4, { seg: 24 }).ring(19, 1.2, '#4cffd9', s.x + T, 2.2, s.y + 4, { glow: true, ink: false });
  }
  if (MAP.monitor) { const b = MAP.monitor.box; boxes.set('monitor', { x: b.x + b.w / 2, y: 50, z: b.y + b.h * 0.42, ry: 0, w: b.w - 4, h: 46, d: 3 }); }

  // Decoration on walls nothing else needs.
  const poster = ['TRUST NO ONE', 'REPORT BODIES', 'STAY TOGETHER', 'MIND THE VENTS', 'WATCH YOUR BACK', 'NO RUNNING', 'WASH HANDS'];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (at(x, y)) DIRS.forEach(([dx, dy], d) => {
    if (at(x + dx, y + dy) || used.has(`${x},${y},${d}`) || at(x, y) === 2) return;
    const k = noise(x, y, d + 1), ri = roomOf(x, y), px = (x + 0.5 + dx / 2) * T, pz = (y + 0.5 + dy / 2) * T, ry = Math.atan2(-dx, -dy), S = new Shape();
    if (natural(ri) || (space === 'lava' && ri < 0)) {
      if (k < 0.12) S.post(1.6, 2, 20, '#4a3424', 0, 44, 3).ball(4, 6, 4, '#ffb04a', 0, 68, 4, { glow: true, top: '#fff2b0' });
      else if (k < 0.24) S.rock(1, natural(ri) && snowy ? '#8794a6' : '#3a2a26', 0, 6, 2, { scale: [17, 20, 9], kind: d }); else return;
    } else if (k < 0.1) S.slab(8, 16, 4, '#4a5160', 0, 62, 2).box(6, 12, 2, warm, 0, 70, 4.4, { lamp: true, ink: false });
    else if (k < 0.15) { S.box(26, 18, 3, '#1d222d', 0, 60, 1.6).box(22, 14, 0.8, '#1f5f7a', 0, 60, 3.4, { glow: true, ink: false }); for (let i = 0; i < 5; i++) S.box(2.6, 3 + noise(x, i, y) * 8, 0.6, '#8fe6ff', -8 + i * 4, 55 + noise(x, i, y) * 4, 4, { glow: true, ink: false }); } else if (k < 0.19) S.capsule(4, 14, '#d6303e', 0, 40, 5).post(2, 2, 5, '#23292f', 0, 50, 5).box(3, 2, 6, '#23292f', 0, 55, 7);
    else if (k < 0.24) { S.box(24, 18, 4, '#6d7587', 0, 74, 2); for (let i = 0; i < 4; i++) S.box(20, 1.8, 1, '#23292f', 0, 68 + i * 4, 4.4, { ink: false }); } else if (k < 0.29) { S.box(36, 7, 1.4, '#1b2436', 0, 64, 0.8); signs.add(poster[Math.floor(noise(x, y, 9) * poster.length)], px - dx * 1.8, 64, pz - dy * 1.8, ry, 34, '#ffd646', '#1b2436'); } else if (k < 0.36) S.cyl(2.4, 2.4, 40, '#8e97aa', 0, 92 - (ri < 0 ? 18 : 0), 4, { rz: Math.PI / 2 });
    else return;
    chunk(px, pz).put(S, px, 0, pz, ry);
  });
  const signMesh = signs.mesh(); group.add(signMesh);
  for (const s of chunks.values()) group.add(s.mesh());

  // Moving parts: vent lids, cameras and the emergency button.
  const vents = {}, cams = [];
  const grate = new Shape(), pit = new Shape();
  pit.slab(38, 2.4, 26, '#6c7487', 0, 0, 0).slab(30, 0.6, 18, '#07080c', 0, 2.4, 0, { ink: false });
  grate.box(32, 1.6, 3, '#7c8598', 0, 0, 1.5).box(32, 1.6, 3, '#7c8598', 0, 0, 18.5).box(3, 1.6, 20, '#7c8598', -14.5, 0, 10).box(3, 1.6, 20, '#7c8598', 14.5, 0, 10);
  for (let i = 0; i < 4; i++) grate.box(27, 1.2, 2, '#5a6172', 0, 0, 4.6 + i * 3.6, { ink: false });
  for (const v of MAP.vents) { const m = pit.mesh(), lid = grate.mesh(); m.position.set(v.x, 0, v.y); lid.position.set(0, 3.6, -10); m.add(lid); group.add(m); vents[v.id] = lid; boxes.set(v.id, { x: v.x, y: 2, z: v.y, ry: 0, w: 42, h: 30, d: 3, flat: true }); }
  const camS = new Shape(), led = new Shape();
  camS.box(4, 4, 8, '#2b2f38', 0, 0, -3).box(12, 9, 20, '#c9d3df', 0, -3, 9, { rx: 0.4 }).cyl(4, 4, 3, '#1b2340', 0, -7.4, 19, { rx: Math.PI / 2 + 0.4 }); led.ball(1.8, 1.8, 1.8, '#ff3b3b', 3.6, 2.4, 14, { glow: true, ink: false });
  for (const c of MAP.cams) { const m = camS.mesh(), l = led.mesh(); m.add(l); m.position.set(c.wx, 88, c.ty * T + 7); m.rotation.y = c.aim * 0.7; group.add(m); cams.push({ mesh: m, led: l }); }
  const button = new Shape(); button.post(15, 17, 4, '#3b4150', 0, 0, 0, { seg: 24 }).ring(13, 1.6, '#f2c94c', 0, 4, 0, { ink: false });
  const knob = new Shape(); knob.dome(10, 7, 10, '#e01b2b', 0, 4, 0, { top: '#ff6a6a' });
  const onTable = at(Math.floor(MAP.button.x / T), Math.floor(MAP.button.y / T)) === 2, bm = button.mesh(), km = knob.mesh(); bm.add(km); bm.position.set(MAP.button.x, onTable ? 25 : 0, MAP.button.y); group.add(bm);
  boxes.set('button', { x: MAP.button.x, y: onTable ? 30 : 6, z: MAP.button.y, ry: 0, w: 40, h: 40, d: 2, flat: true });

  group.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
  for (const o of [dome, km, ...Object.values(vents), ...cams.map((c) => c.led)]) o.matrixAutoUpdate = true;
  return {
    group, sky, dome, walls, vents, cams, knob: km, boxes, signs: signMesh.material, heightAt: (x, y) => (MAP.roomAt(x, y) ? ROOM_H : HALL_H),
    dispose() { group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== scenery.lit && o.material !== scenery.glow && o.material !== scenery.ink && o.material !== scenery.lamp) { if (o.material.map && !Object.values(shared).includes(o.material.map)) o.material.map.dispose(); o.material.dispose(); } }); sky.uniforms.map.value.dispose(); },
  };
}

// A simple picture on each panel's screen, so a task can be told from across the room.
function icon(S, type, y) {
  const c = '#10202c', z = 7.4, bar = (w, h, x, dy, rz = 0) => S.box(w, h, 0.6, c, x, y + dy, z, { rz, ink: false }), dot = (r, x, dy) => S.cyl(r, r, 0.6, c, x, y + dy, z, { rx: Math.PI / 2, ink: false });
  const ring = (R, x = 0, dy = 0) => S.ring(R, 0.7, c, x, y + dy, z, { rx: Math.PI / 2, ink: false });
  switch (type) {
    case 'wires': [-4, 0, 4].forEach((d, i) => bar(18, 1.4, 0, d, [0.12, -0.16, 0.06][i])); break;
    case 'swipe': bar(14, 9, 0, 0); break;
    case 'download': bar(2, 8, 0, 2); bar(5, 1.8, -1.6, -2, -0.8); bar(5, 1.8, 1.6, -2, 0.8); bar(12, 1.6, 0, -5.4); break;
    case 'asteroids': ring(5); bar(16, 1, 0, 0); bar(1, 13, 0, 0); break;
    case 'fuel': bar(8, 11, -1.5, 0); bar(1.6, 8, 5, 0); break;
    case 'align': case 'steering': ring(5.4); dot(1.6, 0, 0); break;
    case 'manifolds': for (let i = 0; i < 6; i++) bar(3.6, 3.6, -5 + (i % 3) * 5, i < 3 ? 2.6 : -2.6); break;
    case 'simon': for (let i = 0; i < 4; i++) dot(2.4, i % 2 ? 3.4 : -3.4, i < 2 ? 3.4 : -3.4); break;
    case 'filter': for (let i = 0; i < 4; i++) bar(15, 1.2, 0, 4.5 - i * 3); break;
    case 'divert': case 'lights': bar(6, 2.2, 1, 3, 1.1); bar(6, 2.2, -1, -3, 1.1); bar(6, 1.6, 0, 0); break;
    case 'calibrate': [-6, 0, 6].forEach((d) => ring(2.4, d)); break;
    case 'shields': dot(5, 0, 0.6); break;
    case 'chart': bar(9, 1, -3, 1, 0.5); bar(9, 1, 4, 1, -0.5); dot(1.6, -7, -2); dot(1.6, 0, 3.4); dot(1.6, 8, -1.6); break;
    case 'scan': dot(2.4, 0, 4); bar(6, 7, 0, -2.4); break;
    case 'garbage': bar(8, 8, 0, -1.4); bar(11, 1.4, 0, 4.2); break;
    case 'reactor': for (let i = 0; i < 4; i++) bar(1.8, 7, -4 + i * 2.7, 2 - Math.abs(i - 1.5)); bar(9, 5, 0, -3); break;
    case 'o2': ring(3.6, -3.4); bar(1.4, 8, 4.4, 0); bar(5, 1.4, 4.4, 4); bar(5, 1.4, 4.4, -4); break;
    case 'specimen': for (let i = 0; i < 13; i++) dot(1.5 - i * 0.07, 7 - i * 1.15, Math.cos(i * 0.75) * 3.4); dot(2.5, 7.6, 3.6); break; // a snake
  }
}
