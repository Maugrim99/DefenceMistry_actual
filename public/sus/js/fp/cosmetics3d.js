// Everything players can wear, in 3D. Which ids exist is in shared.js (COSMETICS); the colours follow the 2D
// art in cosmetics.js. A person faces +x with feet at y = 0: the helmet is a ball of radius 13 at (1, 39, 0).
// Each builder adds to S, a shape that is part of the body or the head, and can hang moving pieces with
// more(build, pivot, tick): tick gets the piece and { t, dt, moving, walk, dead } every frame.
import { Shape, noise } from './build.js';

const X = 1, Y = 39; // the middle of the helmet
const bolt = (h) => [[1, h], [-3, h * 0.42], [-0.4, h * 0.42], [-2, 0], [3.4, h * 0.6], [0.8, h * 0.6], [3.6, h]];
const star = (n, R, r) => Array.from({ length: n * 2 }, (_, i) => { const a = Math.PI / 2 + i * Math.PI / n, q = i % 2 ? r : R; return [Math.cos(a) * q, Math.sin(a) * q]; });
// On the front of the chest, facing forward.
const FRONT = { ry: Math.PI / 2 };
const flames = (S, n, R, y, h, seed) => {
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.283, k = 0.7 + noise(i, seed) * 0.5, x = Math.cos(a) * R, z = Math.sin(a) * R;
    S.cone(4.4, h * k, '#f0461a', X + x, y + h * k / 2, z, { glow: true, seg: 8 }).cone(3, h * k * 0.72, '#ff9f2e', X + x * 1.12, y + h * k * 0.34, z * 1.12, { glow: true, ink: false, seg: 8 });
  }
};
const tails = (more, x, y, color, lens) => lens.forEach((len, i) => more((S) => S.box(len, 3, 1, color, -len / 2, 0, 0), [x, y - i * 2.4, i ? 1.4 : -1.4], (m, s) => { m.rotation.z = 0.25 + Math.sin(s.t * 5 + i * 1.3) * 0.16; m.rotation.y = Math.sin(s.t * 4 + i) * 0.25; }));

export const HATS = {
  party(S) { S.cone(8.6, 22, '#e8408f', X, 59, 0, { top: '#ff9ccc' }).ring(6.4, 1, '#ffe14d', X, 53, 0, { ink: false }).ring(3.6, 1, '#ffe14d', X, 60, 0, { ink: false }).ball(3, 3, 3, '#ffe14d', X, 70, 0, { seg: 8 }); },
  crown(S) {
    S.post(9.6, 9, 6, '#e6b52c', X, 48, 0, { top: '#ffe680' });
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283, x = X + Math.cos(a) * 8.8, z = Math.sin(a) * 8.8; S.cone(2.7, 7, '#ffd84d', x, 57, z, { seg: 6 }).ball(1.3, 1.3, 1.3, '#fff6c8', x, 61, z, { seg: 6, ink: false }).ball(1.4, 1.4, 1.4, ['#d6303e', '#2f62d6', '#21a04b'][i % 3], X + Math.cos(a) * 9.6, 51, Math.sin(a) * 9.6, { seg: 6, ink: false }); }
  },
  tophat(S) { S.post(14.5, 14.5, 1.6, '#1d1f26', X, 49.5, 0, { seg: 24 }).post(9, 8.4, 17, '#23262f', X, 50.5, 0, { top: '#343947' }).post(8.8, 8.7, 3.4, '#c0392b', X, 52, 0, { ink: false }); },
  beanie(S) { S.dome(13.8, 12, 13.8, '#2bb3a3', X, 43.5, 0).ring(13.4, 2.3, '#1f8a7e', X, 44.5, 0).ball(4.2, 4.2, 4.2, '#f4f6fa', X, 57, 0, { seg: 8 }); for (let i = 0; i < 8; i++) { const a = i / 8 * 3.1416; S.ring(13.9, 0.35, '#24988b', X, 43.5, 0, { rx: Math.PI / 2, ry: a, arc: Math.PI, order: 'YXZ', ink: false }); } },
  chef(S) { S.post(9.4, 9, 8, '#e9eef5', X, 47.5, 0); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; S.ball(6.4, 6, 6.4, '#ffffff', X + Math.cos(a) * 6.4, 59, Math.sin(a) * 6.4, { seg: 10 }); } S.ball(7, 6.4, 7, '#ffffff', X, 63, 0, { seg: 10 }); },
  wizard(S) { S.post(16.5, 16.5, 1.4, '#4a2a8a', X, 49, 0, { seg: 24 }).cone(10, 18, '#5b34a8', X, 59, 0).cyl(0.4, 4.6, 14, '#6a40bd', X - 2.6, 71.5, 0, { rz: 0.45 }).post(9.7, 10, 2.4, '#f2c94c', X, 50.4, 0, { ink: false }); for (const [a, h, r] of [[0, 59, 2.8], [2, 63, 2], [4, 57, 2.4]]) { const q = 10 * (1 - (h - 50) / 18) + 0.6; S.plate(star(5, r, r * 0.45), 0.8, '#ffe38a', X + Math.cos(a) * q, h, Math.sin(a) * q, { ry: Math.PI / 2 - a, ink: false }); } },
  pirate(S) {
    S.dome(13, 11, 13, '#23262f', X, 46, 0);
    S.plate([[-17, 0], [17, 0], [14, 7], [7, 13], [0, 15], [-7, 13], [-14, 7]], 2.4, '#1d1f26', X + 9, 45.5, 0, { ry: Math.PI / 2, rz: 0 }).plate([[-17, 0], [17, 0], [12, 9], [0, 12], [-12, 9]], 2.4, '#1d1f26', X - 9, 45.5, 0, FRONT);
    S.box(1, 1.3, 32, '#d4a017', X + 10.6, 47, 0, { ink: false }).ball(1, 3.4, 3.4, '#f4f6fa', X + 10.6, 54, 0, { seg: 8, ink: false }).box(0.8, 1.2, 11, '#f4f6fa', X + 10.5, 50, 0, { rx: 0.35, ink: false }).box(0.8, 1.2, 11, '#f4f6fa', X + 10.5, 50, 0, { rx: -0.35, ink: false }); for (const s of [-1.3, 1.3]) S.ball(0.6, 1, 0.9, '#1d1f26', X + 11.4, 54.4, s, { seg: 6, ink: false });
  },
  viking(S) {
    S.dome(13.9, 13, 13.9, '#98a3b3', X, 43.5, 0, { top: '#dfe6ee' }).ring(13.5, 2, '#8a6a3a', X, 44.5, 0).box(27, 1.4, 2.6, '#8a6a3a', X, 55.5, 0, { ink: false });
    for (const s of [-1, 1]) S.cyl(2.2, 3.8, 9, '#f4ecd8', X, 49, s * 16, { rx: s * 1.15 }).cyl(0.2, 2.2, 12, '#fffaf0', X, 56.4, s * 21.4, { rx: s * 0.22 });
  },
  headphones(S) { S.ring(15.5, 1.7, '#2b2f38', X, Y, 0, { rz: Math.PI / 2 }); for (const s of [-1, 1]) S.cyl(6.4, 6.4, 4.4, '#e0313f', X, Y, s * 15, { rx: Math.PI / 2 }).cyl(3.4, 3.4, 5.2, '#2b2f38', X, Y, s * 15.4, { rx: Math.PI / 2, ink: false }); },
  propeller(S, more) {
    S.dome(13.7, 11, 13.7, '#e0313f', X, 44, 0);
    ['#f4e04d', '#2f62d6', '#21a04b'].forEach((c, i) => S.dome(13.9, 11.2, 4.6, c, X, 44, 0, { ry: (i + 0.5) * Math.PI / 3, ink: false }));
    S.box(12, 1.6, 15, '#e0313f', X + 15, 44, 0).post(0.8, 0.8, 7, '#5d6576', X, 54, 0);
    more((P) => P.box(22, 0.9, 3.4, '#ffd34d', 0, 0, 0).ball(1.7, 1.7, 1.7, '#5d6576', 0, 0, 0, { seg: 6 }), [X, 61, 0], (m, s) => { m.rotation.y = s.t * (s.moving ? 26 : 9); });
  },
  halo(S, more) { more((P) => P.ring(9.5, 1.4, '#ffe27a', 0, 0, 0, { glow: true }), [X, 60, 0], (m, s) => { m.position.y = 60 + Math.sin(s.t * 2) * 1.2; m.rotation.z = Math.sin(s.t * 1.3) * 0.07; }); },
  horns(S) { for (const s of [-1, 1]) S.cyl(1.7, 3.4, 7, '#d81f30', X + 1, 52, s * 8, { rx: s * 0.5 }).cyl(0.1, 1.7, 7, '#a01522', X + 1, 58, s * 10, { rx: s * 0.1 }); },
  bunny(S, more) { for (const s of [-1, 1]) more((P) => P.ball(2.6, 12, 4.4, '#f7f9fc', 0, 11, 0, { seg: 10 }).ball(1.2, 9, 2.6, '#f5b8cf', 1.7, 11, 0, { seg: 8, ink: false }), [X, 49.5, s * 5], (m, a) => { m.rotation.x = s * 0.2; m.rotation.z = 0.08 + Math.sin(a.t * 2 + s) * 0.04 + (a.moving ? Math.sin(a.walk * 2) * 0.12 : 0); }); },
  flower(S, more) { more((P) => { for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; P.ball(1.1, 2.7, 2.7, '#f7f9fc', 0, Math.cos(a) * 3.6, Math.sin(a) * 3.6, { seg: 8 }); } P.ball(1.8, 2.6, 2.6, '#f4c430', 0.6, 0, 0, { seg: 8 }); }, [X + 5, 50, -7], (m, s) => { m.rotation.x = Math.sin(s.t * 1.5) * 0.15; }); },
  sprout(S, more) { more((P) => { P.post(0.8, 1, 8, '#3f8f3a', 0, 0, 0); for (const s of [-1, 1]) P.ball(1, 2.2, 4.4, '#57c463', 0, 8.6, s * 4, { rx: -s * 0.4, seg: 8 }); }, [X, 51, 0], (m, s) => { m.rotation.x = Math.sin(s.t * 2) * 0.13; m.rotation.z = Math.sin(s.t * 1.6) * 0.09; }); },
  winghelm(S) {
    S.dome(13.9, 13, 13.9, '#e0ae2a', X, 42.5, 0, { top: '#fff0a8' }).ring(13.5, 1.6, '#a87512', X, 43.5, 0).plate(bolt(9), 1.2, '#e0313f', X + 13.4, 43.5, 0, { ry: Math.PI / 2, rz: 0.25 });
    for (const s of [-1, 1]) [[19, 0.95, '#d5dde8'], [16, 0.55, '#eef2f8'], [12, 0.15, '#ffffff']].forEach(([l, a, c], i) => S.ball(l / 2, 3, 1.1, c, X - 3 - Math.cos(a) * l * 0.42, 45 + Math.sin(a) * l * 0.48, s * (14.4 + i * 0.7), { rz: -a, seg: 10 }));
  },
  techhelm(S) {
    S.dome(14.1, 14, 14.1, '#6b7486', X, 41.5, 0, { top: '#c3cad8' }).plate([[-19, 16], [4, 13], [5, 6], [-10, 1]], 2.4, '#4a5263', X - 1, 41.5, 0).ring(13.7, 1.9, '#272c37', X, 43.2, 0, { ink: false });
    S.ring(14.4, 1.1, '#5ff3ff', X, 43.4, 0, { ry: Math.PI / 4, arc: Math.PI / 2, glow: true, ink: false }); for (const s of [-1, 1]) S.cyl(5.4, 5.4, 3, '#5d6576', X - 2, 38, s * 13.4, { rx: Math.PI / 2 }).cyl(2, 2, 3.6, '#5ff3ff', X - 2, 38, s * 13.4, { rx: Math.PI / 2, glow: true, ink: false });
  },
  cowl(S) {
    S.dome(14.4, 14.4, 14.4, '#363b4a', X, 40.5, 0, { top: '#4c5366' }).ball(12.4, 13.4, 14.2, '#2a2e3a', X - 3, 37.6, 0).box(3, 3, 19, '#171a22', X + 12.2, 46.6, 0, { rz: 0.35, ink: false });
    for (const [l, a, z] of [[17, 0.65, 0], [15, 0.42, 4.6], [15, 0.42, -4.6], [12, 0.12, 0]]) S.ball(l / 2, 2, 1.4, '#2a2e3a', X - 7 - Math.cos(a) * l * 0.45, 50 + Math.sin(a) * l * 0.4 - Math.abs(z) * 0.3, z, { rz: -a, seg: 8 });
  },
  tiara(S) { S.ring(13.5, 1.6, '#f2c94c', X, 46, 0, { rz: 0.16 }).plate([[-6, -2], [-3.4, 4.4], [0, 9], [3.4, 4.4], [6, -2]], 1.6, '#f2c94c', X + 12.6, 48.6, 0, { ry: Math.PI / 2 }).ball(1.6, 3, 2.4, '#2f8be0', X + 13.6, 51, 0, { seg: 8 }); for (const s of [-1, 1]) S.ball(1.4, 1.4, 1.4, '#e0313f', X + 11.4, 48, s * 8, { seg: 6 }); },
  flamecrown(S, more) { more((P) => { flames(P, 7, 7.6, 0, 15, 1); flames(P, 3, 2.4, 2, 21, 4); }, [0, 47, 0], (m, s) => { m.scale.y = 1 + Math.sin(s.t * 9) * 0.1; m.rotation.y = Math.sin(s.t * 2.3) * 0.12; }); },
  domino(S, more) { S.ring(12.4, 3, '#1d1f26', X, 40, 0, { scale: [1, 1.7, 1] }); for (const s of [-1, 1]) S.ball(0.9, 1.7, 2.8, '#ffffff', X + 15.6, 40.4, s * 4.4, { ry: -s * 0.3, seg: 8, ink: false }); tails(more, X - 13, 41, '#1d1f26', [10, 8]); },
  headband(S, more) { S.ring(13, 2.2, '#e0313f', X, 46, 0).box(1.4, 5, 9, '#c9d3df', X + 14.6, 46, 0).ring(1.5, 0.4, '#5d6576', X + 15.5, 46, 0, { rz: Math.PI / 2, ink: false }).ball(2.6, 2.8, 3, '#c62834', X - 14, 46, 0, { seg: 8 }); tails(more, X - 14, 46, '#c62834', [15, 11]); },
};

// The torso is a rounded barrel about 14 around, from y = 7 to y = 33.
const band = (S, y, color, r = 14.3, w = 1.5, o) => S.ring(r, w, color, 0, y, 0, { ink: false, ...o });
const belt = (S, color, buckle) => { S.post(14.4, 14.6, 4, color, 0, 11, 0, { seg: 20 }); if (buckle) S.box(1.6, 5, 6, buckle, 14.6, 13, 0); };
const chest = (S, pts, color, y = 22, z = 0, o = {}) => S.plate(pts, 1.6, color, 14, y, z, { ry: Math.PI / 2, ...o });
export const OUTFITS = {
  tie(S) { chest(S, [[-5, 9], [5, 9], [0, -3]], '#f4f6fa', 22, 0, { ink: false }); S.box(2, 3.4, 4, '#d6303e', 14.8, 29, 0); chest(S, [[-1.4, 6], [1.4, 6], [3, -5], [0, -9], [-3, -5]], '#d6303e', 21.6, 0); },
  tuxedo(S) {
    S.post(14.2, 14.8, 20, '#23262f', 0, 9, 0, { seg: 20 }); chest(S, [[-5, 10], [5, 10], [3.4, -11], [-3.4, -11]], '#f4f6fa', 21, 0, { ink: false });
    for (const y of [23, 19, 15]) S.ball(0.8, 0.9, 0.9, '#23262f', 15, y, 0, { seg: 6, ink: false }); for (const s of [-1, 1]) S.cyl(0.4, 3, 5, '#111318', 15, 29.4, s * 2.8, { rx: s * Math.PI / 2 }); S.ball(1.2, 1.4, 1.4, '#c0182c', 15.2, 29.4, 0, { seg: 6 });
  },
  labcoat(S) { S.post(14.3, 15.7, 23, '#f4f6fa', 0, 6, 0, { seg: 20 }); chest(S, [[-3, 9], [3, 9], [1.4, -15], [-1.4, -15]], '#c9d3df', 22, 0, { ink: false }); S.box(1.4, 6, 6, '#e3e9f1', 13, 20, 7, { ry: -0.5 }).box(1, 5, 1, '#2f62d6', 13.4, 24, 6, { ink: false }).box(1, 5, 1, '#d6303e', 12.6, 24, 8, { ink: false }); },
  overalls(S) { S.post(14.2, 14.4, 12, '#3b5ba8', 0, 6, 0, { seg: 20 }); chest(S, [[-6, 6], [6, 6], [7, -5], [-7, -5]], '#3b5ba8', 22); for (const s of [-1, 1]) S.box(26, 1.4, 3, '#3b5ba8', 0, 32, s * 7, { ink: false }).box(1.4, 6, 3, '#3b5ba8', 13.4, 29.6, s * 6, { rz: 0.35, ink: false }).ball(1.2, 1.4, 1.4, '#f2c94c', 15, 27, s * 5, { seg: 6 }).box(1.4, 20, 3, '#3b5ba8', -13.6, 23, s * 6, { ink: false }); },
  scarf(S, more) { S.ring(11.4, 3.2, '#e0313f', 0, 31.5, 0); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + 0.3; S.ball(1.6, 3.6, 1.6, '#f4f6fa', Math.cos(a) * 13.2, 31.5, Math.sin(a) * 13.2, { seg: 6, ink: false }); } more((P) => P.box(2, 15, 6, '#c62834', 0, -7, 0).box(2.4, 2, 6.4, '#f4f6fa', 0, -9, 0, { ink: false }).box(2.4, 2, 6.4, '#f4f6fa', 0, -12.6, 0, { ink: false }), [13, 30, 6], (m, s) => { m.rotation.z = 0.12 + Math.sin(s.t * 2) * 0.05 + (s.moving ? Math.sin(s.walk) * 0.12 : 0); }); },
  stripes(S) { for (const y of [28, 23.6, 19.2, 14.8]) band(S, y, '#ffffff', 13 + (28 - y) * 0.09, 1.7); },
  camo(S) { for (let i = 0; i < 18; i++) { const a = i * 2.4, y = 9 + noise(i) * 20; S.ball(1.4, 2.4 + noise(i, 1) * 2, 3 + noise(i, 2) * 3, i % 2 ? '#3a5226' : '#97a65a', Math.cos(a) * 13.4, y, Math.sin(a) * 13.4, { ry: -a, seg: 8, ink: false }); } },
  starry(S) { S.post(14.2, 14.7, 21, '#1f1450', 0, 8, 0, { seg: 20, top: '#3a2580' }); for (let i = 0; i < 26; i++) { const a = i * 2.4, y = 10 + noise(i) * 18; S.box(1.2, 1.2, 1.2, '#ffffff', Math.cos(a) * 14.4, y, Math.sin(a) * 14.4, { glow: true, ink: false }); } S.plate(star(5, 3.6, 1.6), 1, '#ffe9a8', 14.8, 22, 0, { ry: Math.PI / 2, glow: true, ink: false }); },
  hero_bolt(S) { belt(S, '#ffc21f', '#fff3a0'); chest(S, bolt(19), '#ffd23f', 14); },
  hero_armor(S, more) { S.post(14.8, 15.6, 17, '#6b7486', 0, 13, 0, { seg: 8, top: '#b9c1d0' }); band(S, 14.4, '#2bd4c4', 14.9, 1); band(S, 29.6, '#2bd4c4', 14.2, 1); for (const s of [-1, 1]) S.ball(7, 5.4, 6, '#4b5263', 0, 29, s * 13.4, { seg: 10 }); more((P) => P.cyl(4.4, 4.4, 1.6, '#5ff3ff', 0, 0, 0, { rz: Math.PI / 2, seg: 6, glow: true }).cyl(1.8, 1.8, 2, '#f2feff', 0, 0, 0, { rz: Math.PI / 2, glow: true, ink: false }), [16, 23, 0], (m, s) => m.scale.setScalar(1 + Math.sin(s.t * 4) * 0.08)); },
  hero_knight(S) { S.post(14.2, 14.7, 20, '#2a2e3a', 0, 9, 0, { seg: 20, top: '#3d4352' }); belt(S, '#d9a52b', '#f2c14c'); for (let i = 1; i < 6; i++) S.box(3, 5, 4, '#a87512', Math.cos(i * 1.047) * 15, 13, Math.sin(i * 1.047) * 15, { ry: -i * 1.047 }); chest(S, [[-6, 4], [6, 4], [6, 0], [0, -6], [-6, 0]], '#f2c14c', 24); S.box(1.2, 8, 1.2, '#23262f', 15.2, 23.6, 0, { rx: 0.7, ink: false }); },
  hero_nova(S) { belt(S, '#f2c94c', '#fff0a8'); S.dome(14.6, 9, 14.6, '#dfe6f2', 0, 24.6, 0, { top: '#ffffff' }); band(S, 24.6, '#e0ad2a', 14.4, 1.1); S.plate(star(8, 6, 2.4), 2, '#ffd34d', 14.8, 22.6, 0, { ry: Math.PI / 2 }); },
  hero_flame(S, more) { more((P) => { for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, h = 11 + noise(i, 3) * 10; P.cone(4.4, h, '#e8380f', Math.cos(a) * 13.2, h / 2, Math.sin(a) * 13.2, { glow: true, seg: 8 }).cone(3, h * 0.66, '#ffb03a', Math.cos(a) * 14.4, h * 0.3, Math.sin(a) * 14.4, { glow: true, ink: false, seg: 8 }); } }, [0, 7, 0], (m, s) => { m.scale.y = 1 + Math.sin(s.t * 8) * 0.12; m.rotation.y = Math.sin(s.t * 1.7) * 0.1; }); },
  hero_frost(S) { belt(S, '#9fd3ff', '#eaf8ff'); S.cyl(5.4, 5.4, 1.6, '#1b2a4a', 14, 22, 0, { rz: Math.PI / 2 }); for (let i = 0; i < 3; i++) S.box(1, 8.6, 1.2, '#ffffff', 15.2, 22, 0, { rx: i * Math.PI / 3, ink: false }); for (const s of [-1, 1]) for (const [y, h, a] of [[27, 13, 0.95], [30, 10, 0.5]]) S.cone(2.8, h, '#cdeeff', 0 - (y - 27), y + 4, s * 14, { rx: s * a, seg: 5 }); },
  hero_muscle(S) { belt(S, '#f2c94c', '#ffe27a'); for (const s of [-1, 1]) S.ball(4, 4.6, 6, '#ffffff', 10.4, 24, s * 5.4, { ink: false, seg: 10 }); S.cyl(5, 5, 1.6, '#f2c94c', 14.6, 22.5, 0, { rz: Math.PI / 2 }); S.plate([[-3, -3], [-3, 3], [0, -0.2], [3, 3], [3, -3], [1.8, -3], [1.8, 0.4], [0, -2], [-1.8, 0.4], [-1.8, -3]], 1, '#c0182c', 15.8, 22.6, 0, { ry: Math.PI / 2, ink: false }); },
  hero_ninja(S, more) { for (const s of [-1, 1]) S.ring(15.4, 1.5, '#23262f', 0, 21.4, 0, { rx: s * 0.75, scale: [0.92, 1.6, 1], ink: false }); belt(S, '#c62834'); S.plate(star(4, 4.2, 1.5), 1.2, '#c9d3df', 15.4, 21.6, 0, { ry: Math.PI / 2 }); for (const [z, l] of [[-9, 10], [-6, 8]]) more((P) => P.box(1.2, l, 3, '#c62834', 0, -l / 2, 0), [11, 12, z], (m, s) => { m.rotation.z = Math.sin(s.t * 4 + z) * 0.1; }); },
};

// Worn on the back, held in a hand (hand: true puts it in the raised right hand) or worn on the face.
const cape = (top, bottom, trim, ragged) => (S, more) => more((P) => {
  // three hinged panels make one curved sheet
  for (let i = 0; i < 3; i++) P.box(1.4, 9.6, 22 + i * 3.4, i ? bottom : top, -1.4 - i * 2.4, -4.4 - i * 8.6, 0, { rz: -0.18 - i * 0.1, top: i ? top : null });
  if (trim) P.box(2, 2.2, 29, trim, -8.2, -26.2, 0, { ink: false });
  if (ragged) for (let i = 0; i < 6; i++) P.cone(2.6, 7, bottom, -7.6, -27, -12.5 + i * 5, { rx: Math.PI });
  P.box(3, 3, 22, trim || top, 0.6, 0, 0);
}, [-13.4, 31.5, 0], (m, s) => { m.rotation.z = -(s.moving ? 0.42 + Math.sin(s.walk) * 0.08 : 0.04 + Math.sin(s.t * 1.5) * 0.03); });
export const PROPS = {
  backpack: { hidePack: true, back(S) { S.box(11, 21, 19, '#7a4f28', -18, 21, 0).box(12, 8, 20, '#9c6a3a', -18.2, 29, 0).box(2, 3, 3, '#f2c94c', -24.6, 25, 0).box(4, 9, 13, '#8a5a2f', -24.6, 16, 0); } },
  jetpack: { hidePack: true, back(S, more) { for (const s of [-1, 1]) { S.capsule(5, 14, '#c9d1dc', -18, 24, s * 5.6, { top: '#eef2f7' }).cyl(4, 5.4, 4, '#3a3f4c', -18, 11.6, s * 5.6).post(5.3, 5.3, 2.4, '#e0313f', -18, 26, s * 5.6, { ink: false }); more((P) => P.cone(3.6, 13, '#ff8c28', 0, -6.5, 0, { rx: Math.PI, glow: true, ink: false }).cone(1.9, 8, '#fff2a8', 0, -4, 0, { rx: Math.PI, glow: true, ink: false }), [-18, 9.6, s * 5.6], (m, a) => { m.visible = a.moving && !a.dead; m.scale.y = 0.8 + Math.random() * 0.5; }); } } },
  cape: { back: cape('#e0313f', '#a81c2c') }, capedark: { back: cape('#4a5062', '#23262f', null, true) }, caperoyal: { back: cape('#8a4ce0', '#4c2799', '#f2c94c') }, capefrost: { back: cape('#e2f5ff', '#8fc0e8', '#ffffff') },
  wings: { back(S, more) { for (const s of [-1, 1]) more((P) => { for (const [l, y, a, c] of [[25, 5, 0.5, '#f7f9fc'], [21, 0, 0.15, '#eef2f8'], [15, -4.6, -0.2, '#dfe6f0']]) P.ball(1.4, 3.8, l / 2, c, 0, y + Math.sin(a) * l * 0.4, s * Math.cos(a) * l * 0.5, { rx: -s * a, seg: 10 }); }, [-15, 26, s * 3], (m, a) => { m.rotation.y = s * (0.5 + Math.sin(a.t * (a.moving ? 9 : 3)) * 0.22); }); } },
  tail: { back(S, more, main) { more((P) => P.tube([[0, 0, 0], [-7, -1, 0], [-11, 5, 0], [-10, 13, 0], [-12, 18, 0]], 2, main), [-13, 11, 0], (m, s) => { m.rotation.y = Math.sin(s.t * (s.moving ? 8 : 2.5)) * 0.4; }); } },
  aura: { back(S, more) { more((P) => { for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283, h = 16 + noise(i, 6) * 22; P.cone(2, h, '#ffd63c', Math.cos(a) * 21, 8 + h / 2, Math.sin(a) * 21, { seg: 5, glow: true, ink: false }); } P.ring(21, 1.3, '#ffec8c', 0, 2, 0, { glow: true, ink: false }); }, [0, 0, 0], (m, s) => { m.visible = !s.dead; m.rotation.y = s.t * 1.4; m.scale.set(1, 0.8 + Math.sin(s.t * 14) * 0.12, 1); }); } },
  shades: { face(S) { S.box(2, 1, 21, '#11141c', X + 13.6, 42.4, 0, { ink: false }); for (const s of [-1, 1]) S.box(2, 5.4, 8, '#11141c', X + 13.4, 40.4, s * 5, { ry: -s * 0.24 }).box(0.6, 0.9, 3.4, '#ffffff', X + 14.7, 41.6, s * 5 - 1, { ry: -s * 0.24, ink: false }); } },
  mustache: { face(S) { for (const s of [-1, 1]) S.ball(1.8, 2.1, 4.6, '#c4834a', X + 13.2, 33.4, s * 3.8, { rx: s * 0.3, ry: -s * 0.3, seg: 10 }).ball(1.2, 1.3, 2.2, '#c4834a', X + 11.9, 34, s * 8, { rx: -s * 0.6, seg: 8 }); } },
  shield: { hand: true, hold(S) { S.cyl(10.5, 10.5, 2, '#d5dde8', 6, 0, 0, { rz: Math.PI / 2, seg: 24 }).cyl(8.4, 8.4, 2.4, '#1f7a8c', 6.2, 0, 0, { rz: Math.PI / 2, seg: 24, ink: false }).plate([[-6, 3], [0, -2], [6, 3], [6, -1], [0, -6], [-6, -1]], 0.8, '#f2c94c', 7.8, 0, 0, { ry: Math.PI / 2, ink: false }).ball(1, 1.7, 1.7, '#d5dde8', 7.8, 5, 0, { seg: 8, ink: false }); } },
  hammer: { hand: true, hold(S, more) { S.cyl(1.7, 1.7, 25, '#6b4a2b', 0, 9, 0).box(10, 11, 19, '#9aa3b5', 0, 25, 0, { top: '#e3e9f1' }).box(11, 9, 3, '#5d6576', 0, 25, 9.6).box(11, 9, 3, '#5d6576', 0, 25, -9.6); for (const z of [-4.4, 4.4]) S.box(10.6, 11.6, 1.8, '#5ff3ff', 0, 25, z, { glow: true, ink: false }); more((P) => P.plate(bolt(11), 0.8, '#bff8ff', 0, 0, 0, { glow: true, ink: false }), [0, 31, 9], (m, s) => { m.visible = Math.sin(s.t * 7) > 0.35; m.rotation.y = s.t * 9; }); } },
  balloon: { hand: true, hold(S, more) { more((P) => P.cyl(0.35, 0.35, 34, '#f0f0f0', 0, 17, 0, { ink: false }).ball(8, 9.6, 8, '#ff4f7a', 0, 43, 0).cone(2, 3, '#d93a62', 0, 33, 0).ball(1.4, 2.8, 2, '#ffc3d2', 5, 47, 3.4, { seg: 8, ink: false }), [0, 0, 0], (m, s) => { m.rotation.x = Math.sin(s.t * 1.5) * 0.09; m.rotation.z = Math.sin(s.t * 1.2) * 0.06 + (s.moving ? 0.2 : 0); }); } },
};

// Pets stand on y = 0 facing +x. Each returns nothing; moving parts tick like costume pieces.
const legs = (S, c) => { for (const x of [-5, 4]) for (const z of [-2.6, 2.6]) S.post(1.2, 1.2, 4, c, x, 0, z); };
export const PETS = {
  drone(S, more) { S.box(15, 8, 13, '#c9d3df', 0, 32, 0).ball(3, 3, 5, '#1b2340', 7, 32, 0, { seg: 10 }); for (const x of [-8, 8]) for (const z of [-8, 8]) { S.box(1.6, 1.6, 11, '#5d6576', x * 0.7, 35, z * 0.7, { ry: Math.sign(x * z) * 0.78, ink: false }); more((P) => P.box(11, 0.6, 1.4, '#d8e6ff', 0, 0, 0, { ink: false }), [x, 37.5, z], (m, s) => { m.rotation.y = s.t * 34; }); } more((P) => P.ball(1.3, 1.3, 1.3, '#ff5a5a', 0, 0, 0, { seg: 6, glow: true, ink: false }), [10, 32, 0], (m, s) => { m.visible = Math.sin(s.t * 6) > 0; }); },
  cat(S, more) {
    legs(S, '#d97f2b'); S.ball(9, 5.4, 5.2, '#f5a54a', 0, 7, 0); for (const x of [-4, 0, 3.4]) S.ring(5.1, 0.7, '#d97f2b', x, 7, 0, { rz: Math.PI / 2, ink: false });
    S.ball(5.6, 5.2, 5.6, '#f5a54a', 9, 13, 0); for (const s of [-1, 1]) S.cone(2, 4.6, '#f5a54a', 8.4, 19, s * 3.2, { rx: s * 0.2, seg: 4 }).ball(0.7, 1.3, 1, '#23292f', 14, 13.8, s * 2.2, { seg: 6, ink: false }); S.ball(0.8, 0.7, 0.9, '#f07aa0', 14.6, 12, 0, { seg: 6, ink: false });
    more((P) => P.tube([[0, 0, 0], [-5, 1, 0], [-7, 6, 0], [-6, 11, 0]], 1.3, '#d97f2b'), [-8, 8, 0], (m, s) => { m.rotation.y = Math.sin(s.t * 4) * 0.4; });
  },
  slime(S, more) { more((P) => { P.dome(10, 14, 10, '#6ee678', 0, 0, 0, { top: '#a9f5ae' }).post(10, 10, 0.6, '#4fc25a', 0, 0, 0, { ink: false }); for (const s of [-1, 1]) P.ball(0.9, 1.8, 1.3, '#1b3a1f', 8.6, 6.6, s * 2.8, { seg: 6, ink: false }); P.ball(2, 1.6, 2.4, '#eafff0', 2, 12.2, -3, { seg: 8, ink: false }); }, [0, 0, 0], (m, s) => { const q = s.moving ? Math.sin(s.t * 9) : Math.sin(s.t * 2) * 0.3; m.scale.set(1 + 0.12 * q, 1 - 0.14 * q, 1 + 0.12 * q); m.position.y = s.moving ? Math.max(0, Math.sin(s.t * 9)) * 4 : 0; }); },
  ufo(S, more) { more((P) => { P.ball(12, 3.4, 12, '#b7c0cd', 0, 0, 0, { seg: 18 }).dome(5.6, 6, 5.6, '#8ce6ff', 0, 2, 0).ball(2, 2.2, 2, '#7ce06b', 0, 4.6, 0, { seg: 8, ink: false }); ['#ff5a5a', '#ffe14d', '#4cff8f', '#5ab0ff', '#ff5a5a', '#ffe14d', '#4cff8f', '#5ab0ff'].forEach((c, i) => P.ball(1.1, 1.1, 1.1, c, Math.cos(i * 0.785) * 11, -0.6, Math.sin(i * 0.785) * 11, { seg: 6, glow: true, ink: false })); }, [0, 28, 0], (m, s) => { m.position.y = 28 + Math.sin(s.t * 2.5) * 2.5; m.rotation.y = s.t * 2; m.rotation.z = Math.sin(s.t * 2) * 0.08; }); },
  raccoon(S, more) {
    legs(S, '#3a3f47'); S.ball(9, 5.8, 5.6, '#8e959f', 0, 7.4, 0).ball(6, 5.2, 6, '#9aa1ab', 9, 13, 0).ball(3.2, 2.5, 3, '#eef1f5', 13.4, 11.4, 0, { seg: 10 }).ball(1, 0.9, 1.1, '#1b1d22', 16.6, 11.8, 0, { seg: 6, ink: false });
    for (const s of [-1, 1]) S.cone(2, 4.6, '#6f7680', 8, 19, s * 3.6, { rx: s * 0.2, seg: 5 }).ball(1.6, 2, 2.6, '#23262c', 13.4, 14, s * 2.6, { seg: 8, ink: false }).ball(0.6, 0.9, 0.9, '#ffffff', 15, 14.2, s * 2.4, { seg: 6, ink: false });
    more((P) => { for (let i = 0; i < 5; i++) P.ball(3.4, 3.4, 3.4, i % 2 ? '#c9ced6' : '#3a3f47', -i * 2.6, i * 2.6, 0, { seg: 8 }); }, [-8, 8, 0], (m, s) => { m.rotation.y = Math.sin(s.t * 3) * 0.35; });
  },
  chick(S) { for (const s of [-1, 1]) S.post(0.6, 0.6, 3, '#f58b22', 0, 0, s * 2, { ink: false }).ball(3.4, 2.4, 1.4, '#f4c430', -1, 7.4, s * 6, { seg: 8 }).ball(0.7, 1.1, 0.9, '#23292f', 5.6, 10, s * 2.4, { seg: 6, ink: false }); S.ball(6.8, 6.6, 6.4, '#ffd84d', 0, 8.4, 0).cone(1.6, 4, '#f58b22', 8, 8.6, 0, { rz: -Math.PI / 2, seg: 6 }).cone(1, 4, '#d9a400', -0.4, 16, 0, { rz: 0.3, seg: 5 }); },
};
