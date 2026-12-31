// Every piece of furniture and clutter on the maps as a 3D model, in the colours of its 2D drawing. Each is
// built around the middle of its footprint (W by D map pixels), standing on y = 0 with its front towards +z.
import { THREE, Shape, noise } from './build.js';

const METAL = '#8e97aa', DARK = '#2d3446', INKY = '#1d222d';
const lamps = (S, cols, x0, y, z, step, o = {}) => cols.forEach((c, i) => S.box(2.4, 2.4, 1.2, c, x0 + i * step, y, z, { glow: true, ink: false, ...o }));

const FURNITURE = {
  roundtable(S, W) {
    const r = W / 2 - 6;
    S.post(9, 16, 20, '#5d6374', 0, 0, 0).post(r, r - 4, 5, '#a4adbf', 0, 20, 0, { seg: 32, top: '#c3cbd9' });
    S.ring(r - 7, 0.9, '#6d7587', 0, 25, 0, { ink: false });
  },
  smalltable(S, W) {
    const r = W / 2 - 7;
    S.post(4, 10, 20, '#5d6374', 0, 0, 0).post(r, r - 2, 4, '#a4adbf', 0, 20, 0, { seg: 24, top: '#c3cbd9' });
    S.post(3, 2.4, 6, '#e8eef5', 9, 24, -6).slab(11, 1, 8, '#d6303e', -8, 24, 5, { ry: 0.5 });
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) S.post(6.5, 6.5, 3, '#4b5f80', x * (r + 5), 11, z * (r + 5)).post(1.6, 4, 11, '#3a4051', x * (r + 5), 0, z * (r + 5));
  },
  holotable(S, W, D) {
    S.slab(W - 18, 20, D - 18, '#2b3142', 0, 0, 0).slab(W - 6, 5, D - 8, '#3d4456', 0, 20, 0);
    S.slab(W - 16, 0.8, D - 18, '#1f8f63', 0, 25, 0, { glow: true, ink: false });
    for (let i = 0; i < 6; i++) S.box(9, 4 + noise(i, 3) * 12, 7, '#5dffb8', -W / 2 + 18 + (i % 3) * (W - 36) / 2, 31, i < 3 ? -11 : 11, { glow: true, ink: false });
  },
  crate(S, W, D) {
    const w = W - 10, d = D - 10, h = 44, c = '#6b4824';
    S.slab(w - 4, h - 2, d - 4, '#9c6e3c', 0, 1, 0, { top: '#b17f49' });
    for (const y of [0, h - 6]) { for (const z of [-1, 1]) S.slab(w, 6, 5, c, 0, y, z * (d / 2 - 2.5)); for (const x of [-1, 1]) S.slab(5, 6, d, c, x * (w / 2 - 2.5), y, 0); }
    for (const x of [-1, 1]) for (const z of [-1, 1]) S.slab(5, h, 5, c, x * (w / 2 - 2.5), 0, z * (d / 2 - 2.5));
    const diag = Math.hypot(w, h) - 10, a = Math.atan2(h - 8, w - 8);
    for (const z of [-1, 1]) S.box(diag, 5, 2.5, c, 0, h / 2, z * (d / 2 - 1.4), { rz: a, ink: false });
  },
  engine(S, W, D) {
    const r = W / 2 - 8, L = D - 20;
    S.slab(W - 16, 14, D - 26, '#272b35', 0, 0, 0).cyl(r, r, L, '#6b7386', 0, r + 6, 0, { rx: Math.PI / 2, seg: 24, top: '#8e97aa' });
    for (let i = -2; i <= 2; i++) S.ring(r + 1, 3.4, '#3a3f4c', 0, r + 6, i * L / 5, { rx: Math.PI / 2 });
    for (const z of [-1, 1]) S.ball(r * 0.86, r * 0.86, 11, '#4a5160', 0, r + 6, z * L / 2, { seg: 20 });
    S.box(4, 26, L * 0.55, '#ff8c28', W / 2 - 9, r + 6, 0, { glow: true });
    for (let i = -2; i <= 2; i++) S.box(6, 28, 3, '#272b35', W / 2 - 9, r + 6, i * L * 0.12, { ink: false });
    S.tube([[0, r * 2, -L * 0.3], [0, 92, -L * 0.3], [-W * 0.3, 104, -L * 0.3]], 7, METAL);
  },
  core(S, W, D) {
    const r = Math.min(W, D) / 2 - 12;
    S.slab(W - 4, 16, D - 4, '#2b2a3f', 0, 0, 0).slab(W - 10, 14, D - 10, '#2b2a3f', 0, 88, 0);
    S.post(r, r, 72, '#7af0ff', 0, 16, 0, { glow: true, top: '#8f7bff', seg: 20 });
    for (const y of [26, 52, 78]) S.ring(r + 5, 3, '#4a4870', 0, y, 0);
    for (const x of [-1, 1]) for (const z of [-1, 1]) S.post(4, 4, 74, '#4a4870', x * (W / 2 - 9), 15, z * (D / 2 - 9));
  },
  bed(S, W, D) {
    S.slab(W - 10, 5, D - 24, '#c9d3df', 0, 14, 0).slab(W - 14, 6, D - 28, '#e8eef5', 0, 19, 0);
    S.slab(W - 42, 3, D - 25, '#6aa0d8', 13, 23.5, 0).slab(15, 5, D - 40, '#ffffff', -W / 2 + 17, 25, 0);
    for (const x of [-1, 1]) for (const z of [-1, 1]) S.post(1.8, 1.8, 14, METAL, x * (W / 2 - 9), 0, z * (D / 2 - 16));
    S.slab(3, 28, D - 24, '#aeb9c8', -W / 2 + 5, 8, 0).post(1, 1, 52, METAL, -W / 2 + 6, 0, -D / 2 + 7).ball(4, 6, 3, '#9fd3ff', -W / 2 + 6, 50, -D / 2 + 10);
  },
  monitors(S, W, D) {
    S.slab(W - 8, 24, D * 0.42, '#3a4357', 0, 0, D * 0.24).slab(W - 8, 72, D * 0.28, DARK, 0, 0, -D * 0.28);
    const cols = Math.max(3, Math.round(W / 38)), sw = (W - 16) / cols;
    for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
      const x = -W / 2 + 8 + sw * (c + 0.5), y = 39 + r * 21;
      S.box(sw - 3, 19, 4, INKY, x, y, -D * 0.13).box(sw - 7, 15, 1, ['#2c6f5c', '#3f8f74', '#35806a'][(r + c) % 3], x, y, -D * 0.13 + 2.4, { glow: true, ink: false });
      S.box(3, 6, 0.6, '#c8ffe1', x + (noise(r, c) - 0.5) * sw * 0.5, y - 3, -D * 0.13 + 3.2, { glow: true, ink: false });
    }
    S.slab(W * 0.55, 2, 11, '#8e97aa', 0, 24, D * 0.28, { rx: 0.08 });
    lamps(S, ['#ff5a5a', '#4cff8f', '#ffb84c'], W * 0.34, 25, D * 0.3, 5);
  },
  console(S, W, D) { desk(S, W, D, '#50beff', '#9fe0ff'); },
  desk(S, W, D) { desk(S, W, D, '#50beff', '#9fe0ff'); },
  turret(S, W, D) {
    desk(S, W, D, '#ff5a5a', '#ffc0c0');
    S.post(12, 15, 12, '#4a5160', 0, 24, -6).ball(13, 11, 13, '#5d6576', 0, 40, -6);
    for (const x of [-6, 6]) S.cyl(3, 3.6, 34, METAL, x, 44, -26, { rx: Math.PI / 2 - 0.12 });
  },
  plants(S, W, D) {
    S.slab(W - 6, 16, D - 12, '#5a3d25', 0, 0, 0).slab(W - 12, 2, D - 18, '#3b2716', 0, 15, 0, { ink: false });
    for (let i = 0; i < 9; i++) {
      const x = -W / 2 + 14 + noise(i, W) * (W - 28), z = -D / 2 + 16 + noise(i, 7) * (D - 32), h = 10 + noise(i, 2) * 16, c = ['#3fa34d', '#57c463', '#2e7d3a'][i % 3];
      S.post(1, 1.4, h, '#2e7d3a', x, 16, z, { ink: false }).ball(8, 7, 8, c, x, 16 + h, z, { seg: 8 });
      if (i % 3 === 0) S.ball(2.6, 2.6, 2.6, '#e0313f', x + 5, 18 + h, z + 5, { seg: 6 });
    }
  },
  server(S, W, D) {
    S.slab(W - 8, 78, D - 8, INKY, 0, 0, 0);
    for (const x of [-1, 1]) for (let k = 0; k < Math.round(D / 36); k++) {
      const z = -D / 2 + 22 + k * 36;
      if (z > D / 2 - 14) break;
      for (let i = 0; i < 7; i++) {
        S.box(1, 7, 26, '#2f3747', x * (W / 2 - 3.6), 10 + i * 10, z, { ink: false });
        for (let j = 0; j < 3; j++) S.box(1, 2, 2, noise(i, j, k) < 0.5 ? '#4cff8f' : '#ffb84c', x * (W / 2 - 2.8), 10 + i * 10, z - 8 + j * 5 + noise(j, i) * 6, { glow: true, ink: false });
      }
    }
  },
  shieldgen(S, W) {
    const r = W / 2 - 8;
    S.post(r, r + 3, 12, '#3a355a', 0, 0, 0, { seg: 24 }).post(8, 13, 18, '#544c80', 0, 12, 0);
    S.ball(14, 14, 14, '#a99bff', 0, 46, 0, { glow: true });
    S.ring(22, 1.8, '#c9bfff', 0, 46, 0, { rx: 0.5 }).ring(26, 1.8, '#c9bfff', 0, 46, 0, { rx: -0.7, rz: 0.4 });
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; S.box(r - 8, 2, 3, '#c9bfff', Math.cos(a) * r * 0.62, 12.5, Math.sin(a) * r * 0.62, { ry: -a, glow: true, ink: false }); }
  },
  generator(S, W, D) {
    S.slab(W - 10, 46, D - 14, '#4c4a3a', 0, 0, 0, { top: '#626049' }).slab(W - 20, 8, D - 26, '#33322a', 0, 46, 0);
    S.plate([[3, 16], [-10, -2], [-1, -2], [-5, -17], [10, 3], [1, 3]], 2, '#f2d43c', 0, 25, D / 2 - 6);
    for (const x of [-1, 1]) S.post(5, 5, 46, '#7d7a5e', x * (W / 2 - 14), 54, -8).ring(6, 1.6, '#33322a', x * (W / 2 - 14), 70, -8);
    lamps(S, ['#4cff8f', '#4cff8f', '#ffb84c'], W / 2 - 24, 40, D / 2 - 6.4, 5);
  },
  shuttle(S, W, D) {
    const L = W - 26, r = D * 0.22;
    S.cyl(r, r, L * 0.62, '#dfe5ee', -L * 0.12, r + 10, 0, { rz: Math.PI / 2, seg: 24 });
    S.ball(L * 0.24, r, r, '#eef2f7', L * 0.19, r + 10, 0, { seg: 24 }).ball(L * 0.12, r * 0.5, r * 0.66, '#25446a', L * 0.29, r + 20, 0, { seg: 18 });
    S.box(L * 0.55, 6, r * 2 + 1, '#e0313f', -L * 0.12, r + 8, 0, { ink: false });
    for (const s of [-1, 1]) {
      S.box(L * 0.3, 5, D * 0.28, '#b9c4d4', -L * 0.14, r + 2, s * D * 0.32, { ry: s * 0.25 }).box(20, 24, 4, '#b9c4d4', -L * 0.27, r + 16, s * D * 0.44);
      S.cyl(9, 11, 18, '#5b667a', -L * 0.44, r + 10, s * r * 0.5, { rz: Math.PI / 2 }).cyl(7.5, 7.5, 2, '#ff963c', -L * 0.44 - 10, r + 10, s * r * 0.5, { rz: Math.PI / 2, glow: true, ink: false });
      S.slab(24, 10, 5, '#5b667a', L * 0.1, 0, s * r * 0.6).slab(24, 10, 5, '#5b667a', -L * 0.3, 0, s * r * 0.6);
    }
    S.box(26, 24, 4, '#b9c4d4', -L * 0.34, r * 2 + 16, 0);
  },
  drill(S, W, D) {
    const w = W / 2 - 9, d = D / 2 - 9;
    S.post(20, 20, 1.5, '#0b0f17', 0, 0, 0, { ink: false }).ring(22, 3, '#3a3f4c', 0, 2, 0);
    for (const x of [-1, 1]) for (const z of [-1, 1]) S.tube([[x * w, 0, z * d], [x * w * 0.7, 46, z * d * 0.7], [x * 8, 88, z * 8]], 3.6, '#f2b632');
    for (const z of [-1, 1]) S.slab(w * 2, 5, 5, '#f2b632', 0, 0, z * d); for (const x of [-1, 1]) S.slab(5, 5, d * 2, '#f2b632', x * w, 0, 0);
    S.post(13, 13, 20, METAL, 0, 76, 0).post(4, 4, 46, '#d9dee6', 0, 32, 0);
    for (let i = 0; i < 6; i++) S.ring(8 - i * 0.9, 2.2, '#4a5160', 0, 32 - i * 5, 0, { rx: 0.2 });
    S.cyl(6, 0.5, 30, METAL, 0, 18, 0);
  },
  boulder(S, W, D, snowy) {
    S.rock(1, snowy ? '#6b7584' : '#3d2a24', 0, 14, 0, { scale: [W / 2 - 4, 34, D / 2 - 5], kind: W + D });
    S.rock(1, snowy ? '#5d6675' : '#2e1e19', W * 0.22, 8, D * 0.2, { scale: [W * 0.24, 18, D * 0.24], kind: 2 });
    if (snowy) S.rock(1, '#f4f8fc', 0, 27, -2, { scale: [W * 0.36, 23, D * 0.34], kind: W + D + 1 });
    else for (let i = 0; i < 5; i++) S.box(W * 0.16, 2.4, 3, '#ff6a1a', -W * 0.3 + i * W * 0.14, 12 + noise(i, W) * 16, D * 0.36 + noise(i) * 3, { rz: noise(i, 4) * 2 - 1, glow: true, ink: false });
  },
  mast(S) {
    S.slab(32, 10, 24, '#4a5468', 0, 0, 0).slab(32, 3, 24, '#eef3f8', 0, 10, 0).post(2, 3, 78, METAL, 0, 12, 0);
    S.box(30, 2.4, 2.4, '#5d6576', 0, 82, 0).box(2.4, 2.4, 30, '#5d6576', 0, 78, 0);
    for (const [x, z] of [[15, 0], [-15, 0], [0, 15], [0, -15]]) S.ball(4.5, 4.5, 4.5, '#d9e1ea', x, x ? 82 : 78, z, { seg: 10 });
    S.slab(15, 13, 10, '#e8ecf2', 0, 40, 4).box(9, 5, 1, '#23292f', 0, 47, 9.4).ball(3, 3, 3, '#ff5a5a', 0, 92, 0, { glow: true });
  },
  telescope(S, W, D) {
    const r = Math.min(W, D) * 0.3;
    S.post(r, r + 4, 12, '#3a4256', 0, 0, 0, { seg: 24 }).post(7, 10, 26, '#7d8796', 0, 12, 0);
    const o = { rz: -0.95, ry: 0.6, order: 'YXZ' }, L = W * 0.68, c = Math.cos(0.62), s = Math.sin(0.62), at = (k) => [Math.cos(0.6) * k * c, 50 + k * s, -Math.sin(0.6) * k * c];
    S.cyl(12, 11, L, '#dfe5ee', ...at(0), o).cyl(13.5, 13.5, 9, '#4c5d7a', ...at(-L * 0.12), o).cyl(14, 14, 6, '#4c5d7a', ...at(L * 0.5), o).cyl(11, 11, 1, '#7fc4ff', ...at(L * 0.5 + 3.4), { ...o, glow: true, ink: false }).cyl(5, 5, 12, DARK, ...at(-L * 0.56), o);
  },
  tank(S, W, D) {
    const r = W / 2 - 6, h = Math.min(D - 2 * r, 200);
    if (D > W * 1.3) { S.capsule(r, h - 6, '#3f9a9a', 0, r + 8, 0, { rx: Math.PI / 2 }).cyl(r + 0.6, r + 0.6, 12, '#ffffff', 0, r + 8, 0, { rx: Math.PI / 2, ink: false }).cyl(r + 1, r + 1, 3, '#d6303e', 0, r + 8, 0, { rx: Math.PI / 2, ink: false }); for (const z of [-1, 1]) S.slab(W - 16, 12, 8, '#173a3e', 0, 0, z * (D / 2 - 26)); S.post(5, 5, 8, '#c9d3df', 0, r * 2 + 5, 0); } else {
      S.post(r, r, 60, '#3f9a9a', 0, 6, 0, { seg: 22, top: '#7fd8d6' }).dome(r, 14, r, '#7fd8d6', 0, 66, 0).post(r + 0.6, r + 0.6, 12, '#ffffff', 0, 32, 0, { seg: 22, ink: false }).post(r + 1, r + 1, 3, '#d6303e', 0, 36.5, 0, { seg: 22, ink: false });
      S.post(r - 4, r - 2, 6, '#173a3e', 0, 0, 0).post(5, 5, 8, '#c9d3df', 0, 78, 0);
    }
  },
  furnace(S, W, D) {
    S.slab(W - 8, 62, D - 14, '#4a3a34', 0, 0, -3, { top: '#5d4a42' }).slab(W - 2, 6, D - 8, '#2f2420', 0, 62, -3);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 4; x++) S.box(W / 5, 7, 2, noise(x, y) < 0.5 ? '#5a463e' : '#3f302b', -W * 0.36 + x * W * 0.24 + (y % 2) * 5, 8 + y * 12, D / 2 - 9.4, { ink: false });
    S.box(W * 0.54, 32, 4, '#2f2420', 0, 24, D / 2 - 8).box(W * 0.44, 24, 2, '#ff8a1e', 0, 23, D / 2 - 5.6, { glow: true, top: '#ffe08a' });
    for (let i = -2; i <= 2; i++) S.box(1.8, 26, 1.6, '#2f2420', i * W * 0.09, 23, D / 2 - 4, { ink: false });
    S.post(9, 11, 50, '#2f2420', W / 2 - 20, 66, -8);
  },
  cart(S, W, D) {
    for (const x of [-1, 1]) for (const z of [-1, 1]) S.cyl(7, 7, 4, '#23292f', x * (W / 2 - 18), 7, z * (D / 2 - 12), { rx: Math.PI / 2 });
    S.slab(W - 20, 4, D - 22, '#3d3228', 0, 9, 0);
    for (const z of [-1, 1]) S.box(W - 12, 24, 3, '#6b5a4a', 0, 25, z * (D / 2 - 9), { rx: z * 0.14 }); for (const x of [-1, 1]) S.box(3, 24, D - 18, '#6b5a4a', x * (W / 2 - 8), 25, 0, { rz: -x * 0.14 });
    for (let i = 0; i < 9; i++) S.rock(8 + noise(i, 5) * 4, ['#7d7f86', '#f2c94c', '#ff7a3c', '#5d5f66'][i % 4], (noise(i) - 0.5) * (W - 38), 33 + noise(i, 9) * 5, (noise(i, 2) - 0.5) * (D - 38), { kind: i % 4 });
  },
  lavapool(S, W, D) {
    const n = 22;
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; S.rock(1, noise(i) < 0.5 ? '#2a120c' : '#3a1c12', Math.cos(a) * (W / 2 - 9), 2, Math.sin(a) * (D / 2 - 9), { scale: [15, 7 + noise(i, 3) * 8, 13], kind: i % 5 }); }
    S.add(disc(), '#ff5a14', 0, 3, 0, { scale: [W / 2 - 8, 1, D / 2 - 8], glow: true, ink: false }).add(disc(), '#ff8a26', 0, 3.8, 0, { scale: [W * 0.33, 1, D * 0.32], glow: true, ink: false }).add(disc(), '#ffc24a', 0, 4.5, 0, { scale: [W * 0.17, 1, D * 0.16], glow: true, ink: false });
    for (let i = 0; i < 9; i++) S.rock(1, '#3c140c', (noise(i, 8) - 0.5) * W * 0.62, 4, (noise(i, 6) - 0.5) * D * 0.6, { scale: [9 + noise(i) * 9, 2.6, 6 + noise(i, 1) * 7], kind: i % 4 });
  },
  crystal(S, W, D) {
    const n = Math.max(4, Math.round(W * D / 1600) + 3);
    S.rock(1, '#4a3a5e', 0, 2, 0, { scale: [W / 2 - 6, 8, D / 2 - 6], kind: 1 });
    for (let i = 0; i < n; i++) {
      const x = (noise(i, W) - 0.5) * (W - 26), z = (noise(i, D, 3) - 0.5) * (D - 26), h = 22 + noise(i, 4) * 44, r = 5 + noise(i, 6) * 5, o = { rx: (noise(i, 1) - 0.5) * 0.6, rz: -x * 0.012, seg: 6, glow: true, top: '#ffffff' }, c = ['#8f5cf0', '#4fc3ea', '#a882f0'][i % 3];
      S.cyl(r * 0.8, r, h, c, x, h / 2, z, o);
      S.cyl(0.01, r * 0.8, r * 1.6, '#e6d6ff', x - Math.sin(o.rz) * (h / 2 + r * 0.7), h + r * 0.55, z + Math.sin(o.rx) * (h / 2 + r * 0.7), { ...o, top: null });
    }
  },
  // ---- clutter: one tile each; v picks a colour ----
  barrel(S, W, D, snowy, n) {
    const c = ['#3f6fb5', '#d9a521', '#b8442f'][n || 0];
    S.post(13, 13, 38, c, 0, 0, 0, { seg: 18 });
    for (const y of [2, 13, 26, 37]) S.ring(13.2, 1.3, '#23292f', 0, y, 0, { ink: false });
    S.post(2.4, 2.4, 1.6, '#23292f', 5, 38, 2);
  },
  boxes(S) { crate(S, -5, 0, 2, 24, 20, '#a0703f', 0.1); crate(S, 9, 0, -7, 18, 16, '#8f6236', -0.3); crate(S, -3, 20, 0, 17, 15, '#b8834c', 0.45); },
  locker(S) {
    S.slab(28, 68, 22, '#8593a6', 0, 0, -6, { top: '#a2afc0' });
    for (const x of [-1, 1]) { S.slab(12, 60, 1.4, '#94a2b5', x * 6.8, 4, 5.4); for (let i = 0; i < 3; i++) S.box(7, 1.3, 1, '#3d4654', x * 6.8, 57 - i * 3.4, 6.4, { ink: false }); S.box(1.6, 7, 2, '#d4a017', x * 2.6, 32, 6.8); }
  },
  shelf(S) {
    for (const x of [-1, 1]) S.slab(2.4, 60, 18, '#5a4632', x * 16.5, 0, -8); S.slab(33, 60, 1.6, '#2f251b', 0, 0, -16.4, { ink: false });
    const cols = ['#d6303e', '#2f62d6', '#f2c94c', '#21a04b', '#dde5f2', '#8044d8'];
    for (let r = 0; r < 4; r++) {
      S.slab(33, 2, 18, '#7a5f44', 0, 2 + r * 18.5, -8);
      if (r < 3) for (let x = -14, i = 0; x < 13; i++) { const w = 3 + noise(i, r) * 3; S.slab(w, 9 + noise(i, r, 2) * 5, 11, cols[Math.floor(noise(r, i, 5) * 6)], x + w / 2, 4 + r * 18.5, -8, { ink: false }); x += w + 0.4 + (noise(i, r, 8) < 0.2 ? 5 : 0); }
    }
  },
  plant(S) {
    S.post(9.5, 7, 15, '#8a5a3b', 0, 0, 0).ring(9.6, 1.6, '#a06a46', 0, 15, 0).post(8.6, 8.6, 1, '#3b2716', 0, 14.6, 0, { ink: false }).post(1.4, 2, 14, '#5d7a3a', 0, 15, 0);
    for (let i = 0; i < 9; i++) { const a = i * 2.4, y = 24 + i * 2.6, r = 9 - i * 0.6; S.ball(9 - i * 0.3, 1.8, 4, ['#2e7d3a', '#3fa34d', '#57c463'][i % 3], Math.cos(a) * r, y, Math.sin(a) * r, { ry: -a, rz: 0.5, order: 'YXZ', seg: 8 }); }
  },
  cabinet(S) {
    S.slab(28, 54, 18, '#e8eef5', 0, 0, -8).box(22, 22, 1, '#a9d8ea', 0, 39, 1.5);
    for (let i = 0; i < 4; i++) S.box(3.4, 9, 1.4, ['#d6303e', '#21a04b', '#f2c94c', '#2f62d6'][i], -7.5 + i * 5, 34, 2.4, { ink: false });
    S.box(4, 13, 1.4, '#d6303e', 0, 14, 1.6, { ink: false }).box(13, 4, 1.4, '#d6303e', 0, 14, 1.6, { ink: false });
  },
  watercooler(S) {
    S.slab(17, 30, 17, '#dfe6ee', 0, 0, -5).post(7.5, 8, 15, '#5aaaff', 0, 32, -5).dome(7.5, 5, 7.5, '#8cc6ff', 0, 47, -5).post(3, 5, 3, '#8cc6ff', 0, 29.5, -5, { ink: false });
    S.box(2.6, 3, 3, '#2f62d6', -3.6, 22, 4.4).box(2.6, 3, 3, '#d6303e', 3.6, 22, 4.4).box(12, 1.4, 4, '#9aa7b8', 0, 14, 4.6);
  },
  vending(S) {
    S.slab(34, 72, 24, '#c62834', 0, 0, -6, { top: '#dd4450' }).box(21, 44, 1, '#1b2340', -4, 44, 6.4);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) S.box(3.4, 6.5, 1.4, ['#f2c94c', '#21a04b', '#7ad1ff', '#f58b22'][(r + c) % 4], -11.3 + c * 4.9, 29 + r * 10, 7.2, { glow: true, ink: false });
    S.box(5, 14, 1.2, '#e9eef5', 11.6, 50, 6.6).box(19, 9, 1.2, '#1b2340', -4, 12, 6.6);
  },
  toolbox(S) {
    S.slab(30, 15, 16, '#c62834', 0, 0, 0).box(31, 2, 17, '#8f1626', 0, 11, 0, { ink: false }).box(4, 4, 1.4, '#c9d3df', 0, 11, 8.6);
    S.tube([[-7, 15, 0], [-6, 21, 0], [6, 21, 0], [7, 15, 0]], 1.3, '#3a3f4c').box(16, 1.6, 2.6, '#9aa7b8', 3, 0.9, 14, { ry: 0.5 });
  },
  pipes(S) {
    S.cyl(6, 6, 40, '#8b95a8', 0, 14, -10, { rz: Math.PI / 2 }).cyl(6, 6, 90, '#9aa4b7', 0, 59, -10).ball(8.5, 8.5, 8.5, '#7d8796', 0, 14, -10);
    for (const x of [-15, 15]) S.ring(6.6, 1.6, '#5d6576', x, 14, -10, { rz: Math.PI / 2 });
    S.cyl(1.4, 1.4, 9, METAL, 0, 40, -1, { rx: Math.PI / 2 }).ring(7.5, 1.4, '#d6303e', 0, 40, 4, { rx: Math.PI / 2 }).box(14, 1.6, 1.6, '#d6303e', 0, 40, 4).box(1.6, 14, 1.6, '#d6303e', 0, 40, 4);
  },
  heater(S) {
    S.slab(30, 28, 18, '#b8442f', 0, 3, 0).box(22, 14, 1, '#ff8a3c', 0, 19, 8.8, { glow: true, top: '#ffd08a' });
    for (let i = 0; i < 6; i++) S.box(1.4, 15, 1.4, '#5c1d12', -9.5 + i * 3.8, 19, 9.8, { ink: false }); for (const x of [-11, 11]) S.slab(4, 3, 16, '#3a3f4c', x, 0, 0);
  },
  skis(S) {
    for (const x of [-15, 15]) S.slab(3, 44, 3, '#7a4f28', x, 0, -12); for (const y of [16, 38]) S.box(33, 3, 3, '#7a4f28', 0, y, -10);
    ['#e0313f', '#2f62d6', '#f2c94c', '#21a04b'].forEach((c, i) => S.box(4, 62, 1.6, c, -10 + i * 6.6, 32, -5, { rx: -0.12, rz: (i - 1.5) * 0.05 }).box(1.2, 52, 0.6, '#ffffff', -10 + i * 6.6, 32, -4, { rx: -0.12, rz: (i - 1.5) * 0.05, ink: false }));
  },
  logs(S, W, D, snowy) {
    for (const [x, y] of [[-12, 6], [0, 6], [12, 6], [-6, 16.4], [6, 16.4], [0, 26.8]]) S.cyl(6, 6, 32, '#6b4424', x, y, 0, { rx: Math.PI / 2 }).cyl(4.6, 4.6, 33, '#c4925a', x, y, 0, { rx: Math.PI / 2, ink: false });
    if (snowy) S.ball(9, 3, 15, '#f4f8fc', 0, 32, 0);
  },
  ore(S) {
    for (const [x, z, r, c] of [[-8, 4, 10, '#5d5f66'], [8, 5, 10.5, '#6d6f76'], [-1, -7, 13, '#7d7f86'], [2, 0, 9, '#6d6f76']]) S.rock(r, c, x, r * 0.6 + (r === 9 ? 10 : 0), z, { kind: Math.round(r) % 5 });
    for (let i = 0; i < 9; i++) { const a = i * 0.7; S.box(2.6, 2.6, 2.6, i % 2 ? '#f2c94c' : '#ff7a3c', Math.cos(a) * 11, 8 + noise(i) * 12, Math.sin(a) * 11, { rx: i, ry: i, glow: true, ink: false }); }
  },
  lantern(S) {
    S.post(7, 8, 3, '#2f2420', 0, 0, 0).post(1.6, 1.6, 34, '#2f2420', 0, 3, 0).post(7, 7, 2, '#3a2d29', 0, 36, 0).post(5, 5, 13, '#ffb04a', 0, 38, 0, { glow: true, top: '#fff2b0' }).cone(8, 7, '#3a2d29', 0, 54.5, 0).ring(3, 0.8, '#3a2d29', 0, 59, 0, { rx: Math.PI / 2 });
    for (let i = 0; i < 4; i++) S.post(0.8, 0.8, 13, '#3a2d29', Math.cos(i * 1.57 + 0.78) * 6, 38, Math.sin(i * 1.57 + 0.78) * 6, { ink: false });
  },
};
let round = null;
const disc = () => (round ||= new THREE.CylinderGeometry(1, 1, 1, 28));
function desk(S, W, D, screen, bright) {
  const long = D > W, w = long ? D : W, d = long ? W : D, T = new Shape();
  T.slab(w - 8, 24, d - 12, '#2d3446', 0, 0, 0).box(w - 16, 3, d - 26, '#3a4357', 0, 26, 4, { rx: 0.18 });
  const n = Math.max(1, Math.round(w / 44)), sw = (w - 20) / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 10 + sw * (i + 0.5);
    T.box(sw - 4, 22, 3, '#1d222d', x, 41, -d / 2 + 14, { rx: -0.15 }).box(sw - 9, 17, 1, screen, x, 41, -d / 2 + 16, { rx: -0.15, glow: true, ink: false });
    for (let k = 0; k < 3; k++) T.box((sw - 16) * (0.3 + noise(i, k) * 0.6), 1.6, 0.8, bright, x - 2, 46 - k * 4.6, -d / 2 + 16.9 - k * -0.7, { rx: -0.15, glow: true, ink: false });
    T.box(2, 2, 2, '#ff5a5a', x - 6, 28.6, 8, { glow: true, ink: false }).box(2, 2, 2, '#4cff8f', x, 28.6, 8, { glow: true, ink: false }).box(2, 2, 2, '#ffd36b', x + 6, 28.6, 8, { glow: true, ink: false });
  }
  // A desk that runs down a room faces the room's middle: its screens go against the right-hand side.
  S.put(T, 0, 0, 0, long ? -Math.PI / 2 : 0);
}
function crate(S, x, y, z, w, h, c, ry) {
  const T = new Shape(), e = '#6b4824';
  T.slab(w - 1, h, w - 1, c, 0, 0, 0);
  for (const s of [-1, 1]) { T.box(w, 2.4, 1, e, 0, 1.4, s * w / 2, { ink: false }).box(w, 2.4, 1, e, 0, h - 1.4, s * w / 2, { ink: false }).box(1, 2.4, w, e, s * w / 2, 1.4, 0, { ink: false }).box(1, 2.4, w, e, s * w / 2, h - 1.4, 0, { ink: false }).box(Math.hypot(w, h) - 4, 2.2, 0.8, e, 0, h / 2, s * w / 2, { rz: Math.atan2(h, w), ink: false }); }
  S.put(T, x, y, z, ry);
}

export const PROP_TYPES = Object.keys(FURNITURE);
const made = new Map();
export function prop(type, w = 1, d = 1, v = 0, snowy = false) {
  const key = [type, w, d, v, snowy].join();
  let S = made.get(key);
  if (!S) {
    S = new Shape();
    if (FURNITURE[type]) FURNITURE[type](S, w * 40, d * 40, snowy, v);
    else { console.warn(`No 3D model for "${type}"`); crate(S, 0, 0, 0, 30, 30, '#a0703f', 0); }
    made.set(key, S);
  }
  return S;
}
